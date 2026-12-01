import { feature, mesh } from "topojson-client";
import type { Topology, GeometryCollection } from "topojson-specification";
import type { Attr, Geo, Resumen } from "./types";

const BASE = import.meta.env.BASE_URL + "data/";

type Progreso = (cargado: number, total: number) => void;

async function bajar(nombre: string, progreso?: Progreso): Promise<ArrayBuffer> {
  const res = await fetch(BASE + nombre);
  if (!res.ok) throw new Error(`No se pudo cargar ${nombre} (${res.status})`);
  const total = Number(res.headers.get("content-length")) || 0;
  if (!progreso || !res.body || !total) return res.arrayBuffer();
  const lector = res.body.getReader();
  const trozos: Uint8Array[] = [];
  let cargado = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    trozos.push(value);
    cargado += value.length;
    progreso(cargado, total);
  }
  const out = new Uint8Array(cargado);
  let o = 0;
  for (const t of trozos) {
    out.set(t, o);
    o += t.length;
  }
  return out.buffer;
}

let pResumen: Promise<Resumen> | null = null;
export function cargarResumen(): Promise<Resumen> {
  return (pResumen ??= fetch(BASE + "resumen.json").then((r) => {
    if (!r.ok) throw new Error("No se pudo cargar resumen.json");
    return r.json();
  }));
}

let pGeo: Promise<Geo> | null = null;
export function cargarGeo(progreso?: Progreso): Promise<Geo> {
  return (pGeo ??= Promise.all([cargarResumen(), bajar("secciones_geo.bin", progreso)]).then(([res, buf]) => {
    const n = res.meta.N;
    const { w, h } = res.meta.extension;
    const qx = new Uint16Array(buf, 0, n);
    const qy = new Uint16Array(buf, 2 * n, n);
    const grupo = new Uint8Array(buf, 4 * n, n);
    const x = new Float32Array(n);
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      x[i] = (qx[i] / 65535) * w;
      y[i] = (qy[i] / 65535) * h;
    }
    return { n, x, y, grupo, w, h };
  }));
}

let pAttr: Promise<Attr> | null = null;
export function cargarAttr(progreso?: Progreso): Promise<Attr> {
  return (pAttr ??= Promise.all([cargarResumen(), bajar("secciones_attr.bin", progreso)]).then(([res, buf]) => {
    const n = res.meta.N;
    const campo = (nombre: string) => {
      const c = res.meta && res.layout_attr.find((l) => l.campo === nombre);
      if (!c) throw new Error("campo " + nombre);
      return c;
    };
    const u16 = (nombre: string) => new Uint16Array(buf, campo(nombre).offset, n);
    const u8 = (nombre: string) => new Uint8Array(buf, campo(nombre).offset, n);
    const f32 = (nombre: string) => {
      const c = campo(nombre);
      const src = new Int16Array(buf, c.offset, n);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = src[i] / c.escala;
      return out;
    };
    const entidad = u8("entidad");
    const seccion = u16("seccion");
    const sid = new Uint32Array(n);
    for (let i = 0; i < n; i++) sid[i] = entidad[i] * 10000 + seccion[i];
    return {
      seccion,
      mun: u16("mun"),
      ln: u16("ln"),
      r: res.meta.anios.map((a) => f32("r_" + a)),
      zv: f32("z_vaiven"),
      zt: f32("z_tendencia"),
      entidad,
      robustez: u8("robustez"),
      tipo: u8("tipo"),
      imputadas: u8("imputadas"),
      sid,
    };
  }));
}

export interface Poligono {
  i: number; // índice en resumen.municipios (o clave de entidad para estados)
  e: number;
  path: Path2D;
  bbox: [number, number, number, number];
}

let pTopo: Promise<Topology> | null = null;
const cargarTopo = () => (pTopo ??= fetch(BASE + "mapa.topo.json").then((r) => r.json()));

/** Fronteras estatales (cada arco una vez) como segmentos [x0, y0, x1, y1, …] en coordenadas normalizadas. */
let pContornos: Promise<Float32Array> | null = null;
export function cargarContornos() {
  return (pContornos ??= cargarTopo().then((topo) => {
    const m = mesh(topo, topo.objects.estados as GeometryCollection) as GeoJSON.MultiLineString;
    const out: number[] = [];
    m.coordinates.forEach((linea) => {
      for (let j = 1; j < linea.length; j++) out.push(linea[j - 1][0], linea[j - 1][1], linea[j][0], linea[j][1]);
    });
    return new Float32Array(out);
  }));
}

let pMapa: Promise<{ municipios: Poligono[]; estados: Poligono[] }> | null = null;
export function cargarMapa() {
  return (pMapa ??= cargarTopo()
    .then((topo: Topology) => {
      const aPoligonos = (capa: string): Poligono[] => {
        const fc = feature(topo, topo.objects[capa] as GeometryCollection) as unknown as GeoJSON.FeatureCollection;
        return fc.features.map((f) => {
          const path = new Path2D();
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          const anillo = (r: number[][]) => {
            r.forEach(([x, y], j) => {
              if (j === 0) path.moveTo(x, y);
              else path.lineTo(x, y);
              if (x < x0) x0 = x;
              if (y < y0) y0 = y;
              if (x > x1) x1 = x;
              if (y > y1) y1 = y;
            });
            path.closePath();
          };
          const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
          if (g.type === "Polygon") g.coordinates.forEach(anillo);
          else g.coordinates.forEach((p) => p.forEach(anillo));
          const p = (f.properties ?? {}) as { i?: number; e: number };
          return { i: p.i ?? p.e, e: p.e, path, bbox: [x0, y0, x1, y1] as [number, number, number, number] };
        });
      };
      return { municipios: aPoligonos("municipios"), estados: aPoligonos("estados") };
    }));
}

/** Busca una sección por entidad y número (búsqueda binaria sobre sid ordenado). */
export function buscarSeccion(attr: Attr, entidad: number, seccion: number): number {
  const objetivo = entidad * 10000 + seccion;
  let lo = 0, hi = attr.sid.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    const v = attr.sid[m];
    if (v === objetivo) return m;
    if (v < objetivo) lo = m + 1;
    else hi = m - 1;
  }
  return -1;
}
