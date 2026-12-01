import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { select, zoom, zoomIdentity, quadtree, type ZoomBehavior, type ZoomTransform } from "d3";
import { useDatos, useMapa } from "../data/DataContext";
import { buscarSeccion } from "../data/load";
import { PERFILES, ORDEN } from "../lib/perfiles";
import { num, pct, pp } from "../lib/format";
import { Trayectoria } from "./Trayectoria";

type Capa = "secciones" | "municipios";
type Rob = "todas" | "nucleo" | "frontera";
type Hover = { tipo: "sec" | "mun"; i: number; x: number; y: number } | null;

const ROB_TXT = [
  { t: "Núcleo", d: "Ubicación firme: el modelo y el consenso de métodos coinciden en su perfil." },
  { t: "Estable en el consenso", d: "El consenso de métodos la ubica con firmeza; para el modelo está cerca de otro perfil." },
  { t: "Estable en el modelo", d: "El modelo la ubica con claridad; el consenso de métodos es menos firme." },
  { t: "Frontera", d: "Está entre dos perfiles. Léase como un caso intermedio, no típico." },
];
const TIPO_TXT = ["urbana", "mixta", "rural"];

export function ExploradorTerritorio({ ruedaLibre = false }: { ruedaLibre?: boolean }) {
  const { res, geo, attr } = useDatos();
  const mapa = useMapa();
  const cont = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const tRef = useRef<ZoomTransform>(zoomIdentity);
  const zRef = useRef<ZoomBehavior<HTMLCanvasElement, unknown> | null>(null);
  const raf = useRef(0);
  const [capa, setCapa] = useState<Capa>("secciones");
  const [perf, setPerf] = useState<Set<number>>(() => new Set(ORDEN));
  const [rob, setRob] = useState<Rob>("todas");
  const [ent, setEnt] = useState(0);
  const [hover, setHover] = useState<Hover>(null);
  const [fija, setFija] = useState<number | null>(null);
  const [panel, setPanel] = useState(false);
  const [bEnt, setBEnt] = useState(9);
  const [bSec, setBSec] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const tam = useRef({ w: 800, h: 600, s: 1, ox: 0, oy: 0 });

  const soloUno = perf.size === 1 ? [...perf][0] : -1;
  const pasa = useCallback(
    (i: number) => {
      if (!perf.has(geo.grupo[i])) return false;
      if (attr && rob !== "todas") {
        const r = attr.robustez[i];
        if (rob === "nucleo" && r !== 0) return false;
        if (rob === "frontera" && r !== 3) return false;
      }
      if (ent && attr && attr.entidad[i] !== ent) return false;
      return true;
    },
    [perf, rob, ent, attr, geo],
  );

  const qt = useMemo(() => quadtree<number>().x((i) => geo.x[i]).y((i) => geo.y[i]).addAll(Array.from({ length: geo.n }, (_, i) => i)), [geo]);
  const maxShare = useMemo(() => (soloUno >= 0 ? Math.max(...res.municipios.map((m) => m.p[soloUno] ?? 0)) : 100), [soloUno, res]);

  const dibujar = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const c = cv.current;
      if (!c) return;
      const ctx = c.getContext("2d")!;
      const pr = Math.min(devicePixelRatio || 1, 2);
      const { w, h, s, ox, oy } = tam.current;
      const t = tRef.current;
      ctx.setTransform(pr, 0, 0, pr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const K = t.k * s;
      const mundo = () => ctx.setTransform(pr * K, 0, 0, pr * K, pr * (t.x + t.k * ox), pr * (t.y + t.k * oy));
      if (mapa && capa === "municipios") {
        mundo();
        mapa.municipios.forEach((pol) => {
          const m = res.municipios[pol.i];
          let color: string, a: number;
          if (soloUno >= 0) {
            color = PERFILES[soloUno].color;
            a = Math.max(0.04, (m.p[soloUno] ?? 0) / maxShare);
          } else {
            color = perf.has(m.dom) ? PERFILES[m.dom].color : "#5B5675";
            a = perf.has(m.dom) ? 0.2 + 0.8 * Math.max(0, (m.pdom - 30) / 70) : 0.12;
          }
          if (ent && m.ent !== ent) a *= 0.18;
          ctx.globalAlpha = a;
          ctx.fillStyle = color;
          ctx.fill(pol.path);
        });
        ctx.globalAlpha = 0.25;
        ctx.strokeStyle = "#16112F";
        ctx.lineWidth = 0.6 / K;
        mapa.municipios.forEach((pol) => ctx.stroke(pol.path));
        ctx.globalAlpha = 1;
      }
      if (mapa) {
        mundo();
        ctx.strokeStyle = "rgba(244,241,250,0.32)";
        ctx.lineWidth = 0.9 / K;
        mapa.estados.forEach((pol) => ctx.stroke(pol.path));
        if (ent) {
          const e = mapa.estados.find((p) => p.e === ent);
          if (e) {
            ctx.strokeStyle = "#F4F1FA";
            ctx.lineWidth = 1.8 / K;
            ctx.stroke(e.path);
          }
        }
      }
      if (capa === "secciones") {
        ctx.setTransform(pr, 0, 0, pr, 0, 0);
        const r = Math.max(1.1, Math.min(5, 1.15 * Math.sqrt(t.k)));
        const a = t.k < 2 ? 0.8 : 0.92;
        // primero las que no pasan el filtro, muy tenues, para conservar la silueta del país
        ctx.fillStyle = "rgba(244,241,250,0.07)";
        for (let i = 0; i < geo.n; i++) {
          if (pasa(i)) continue;
          const x = t.x + t.k * (ox + geo.x[i] * s), y = t.y + t.k * (oy + geo.y[i] * s);
          if (x < -5 || y < -5 || x > w + 5 || y > h + 5) continue;
          ctx.fillRect(x - 0.5, y - 0.5, 1, 1);
        }
        ctx.globalAlpha = a;
        for (const g of ORDEN) {
          if (!perf.has(g)) continue;
          ctx.fillStyle = PERFILES[g].color;
          for (let i = 0; i < geo.n; i++) {
            if (geo.grupo[i] !== g || !pasa(i)) continue;
            const x = t.x + t.k * (ox + geo.x[i] * s), y = t.y + t.k * (oy + geo.y[i] * s);
            if (x < -5 || y < -5 || x > w + 5 || y > h + 5) continue;
            ctx.fillRect(x - r / 2, y - r / 2, r, r);
          }
        }
        ctx.globalAlpha = 1;
      }
      // sección señalada
      const marca = fija ?? (hover?.tipo === "sec" ? hover.i : null);
      if (marca !== null) {
        ctx.setTransform(pr, 0, 0, pr, 0, 0);
        const x = t.x + t.k * (ox + geo.x[marca] * s), y = t.y + t.k * (oy + geo.y[marca] * s);
        ctx.strokeStyle = "#F4F1FA";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y - 10);
        ctx.lineTo(x + 10, y);
        ctx.lineTo(x, y + 10);
        ctx.lineTo(x - 10, y);
        ctx.closePath();
        ctx.stroke();
      }
      if (hover?.tipo === "mun" && mapa) {
        const pol = mapa.municipios.find((p) => p.i === hover.i);
        if (pol) {
          mundo();
          ctx.strokeStyle = "#F4F1FA";
          ctx.lineWidth = 2 / K;
          ctx.stroke(pol.path);
        }
      }
    });
  }, [mapa, capa, perf, rob, ent, hover, fija, pasa, soloUno, maxShare, geo, res]);

  // tamaño y zoom
  useEffect(() => {
    const c = cv.current, box = cont.current;
    if (!c || !box) return;
    const medir = () => {
      const w = box.clientWidth, h = box.clientHeight, pr = Math.min(devicePixelRatio || 1, 2);
      c.width = w * pr;
      c.height = h * pr;
      const pad = 24;
      const s = Math.min((w - pad * 2) / geo.w, (h - pad * 2) / geo.h);
      tam.current = { w, h, s, ox: (w - geo.w * s) / 2, oy: (h - geo.h * s) / 2 };
      dibujar();
    };
    const ro = new ResizeObserver(medir);
    ro.observe(box);
    const z = zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([1, 80])
      .filter((e: Event & { button?: number; ctrlKey?: boolean; metaKey?: boolean; touches?: TouchList }) => {
        if (e.type === "wheel") return ruedaLibre || !!e.ctrlKey || !!e.metaKey;
        if (e.type === "touchstart") return ruedaLibre || (e.touches?.length ?? 0) > 1;
        return !e.button;
      })
      .on("zoom", (e) => {
        tRef.current = e.transform;
        dibujar();
      });
    zRef.current = z;
    select(c).call(z);
    return () => {
      ro.disconnect();
      select(c).on(".zoom", null);
    };
  }, [geo, ruedaLibre]);

  useEffect(() => {
    dibujar();
  }, [dibujar]);

  const aMundo = (px: number, py: number) => {
    const t = tRef.current, { s, ox, oy } = tam.current;
    return { x: ((px - t.x) / t.k - ox) / s, y: ((py - t.y) / t.k - oy) / s };
  };

  const buscarEn = (px: number, py: number): Hover => {
    const { x, y } = aMundo(px, py);
    if (capa === "municipios" && mapa) {
      const ctx = cv.current!.getContext("2d")!;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      let hit: number | null = null;
      for (const pol of mapa.municipios) {
        const [x0, y0, x1, y1] = pol.bbox;
        if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        if (ctx.isPointInPath(pol.path, x, y)) {
          hit = pol.i;
          break;
        }
      }
      ctx.restore();
      return hit === null ? null : { tipo: "mun", i: hit, x: px, y: py };
    }
    const radio = 12 / (tRef.current.k * tam.current.s);
    let mejor = -1, md = radio * radio;
    qt.visit((nodo, x0, y0, x1, y1) => {
      if (!("length" in nodo)) {
        let n: typeof nodo | undefined = nodo;
        while (n) {
          const i = n.data;
          const dx = geo.x[i] - x, dy = geo.y[i] - y, d = dx * dx + dy * dy;
          if (d < md && pasa(i)) {
            md = d;
            mejor = i;
          }
          n = n.next;
        }
      }
      return x0 > x + radio || x1 < x - radio || y0 > y + radio || y1 < y - radio;
    });
    return mejor < 0 ? null : { tipo: "sec", i: mejor, x: px, y: py };
  };

  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const r = cv.current!.getBoundingClientRect();
    setHover(buscarEn(e.clientX - r.left, e.clientY - r.top));
  };
  const onClick = (e: React.MouseEvent) => {
    const r = cv.current!.getBoundingClientRect();
    const h = buscarEn(e.clientX - r.left, e.clientY - r.top);
    if (h?.tipo === "sec") {
      setFija(h.i);
      setHover(null);
    } else setHover(h);
  };

  const irA = (x0: number, y0: number, x1: number, y1: number, kMax = 40) => {
    const { w, h, s, ox, oy } = tam.current;
    const bw = (x1 - x0) * s, bh = (y1 - y0) * s;
    const k = Math.min(kMax, 0.85 / Math.max(bw / w, bh / h));
    const cx = ox + ((x0 + x1) / 2) * s, cy = oy + ((y0 + y1) / 2) * s;
    const t = zoomIdentity.translate(w / 2 - k * cx, h / 2 - k * cy).scale(k);
    select(cv.current!).transition().duration(900).call(zRef.current!.transform, t);
  };

  const elegirEntidad = (e: number) => {
    setEnt(e);
    if (!e) {
      select(cv.current!).transition().duration(800).call(zRef.current!.transform, zoomIdentity);
      return;
    }
    const pol = mapa?.estados.find((p) => p.e === e);
    if (pol) irA(...pol.bbox);
  };

  const buscar = (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!attr) {
      setMsg("Cargando las secciones… intenta en un momento.");
      return;
    }
    const n = parseInt(bSec, 10);
    if (!n) {
      setMsg("Escribe el número de sección que aparece en tu credencial.");
      return;
    }
    const i = buscarSeccion(attr, bEnt, n);
    if (i < 0) {
      setMsg(
        `La sección ${n} de ${res.entidades[String(bEnt)].nom} no está entre las ${num(res.meta.N)} analizadas: puede ser nueva (2024), tener lista nominal menor a 200 o no tener historia suficiente.`,
      );
      return;
    }
    setMsg(null);
    setFija(i);
    setPanel(false);
    const d = 0.004;
    irA(geo.x[i] - d, geo.y[i] - d, geo.x[i] + d, geo.y[i] + d, 30);
  };

  const zoomBtn = (f: number) => select(cv.current!).transition().duration(400).call(zRef.current!.scaleBy, f);

  const alternar = (g: number) =>
    setPerf((p) => {
      const n = new Set(p);
      if (n.has(g)) n.delete(g);
      else n.add(g);
      return n.size === 0 ? new Set(ORDEN) : n;
    });

  return (
    <div className="territorio">
      <aside className={"terr-panel" + (panel ? " abierto" : "")} aria-label="Filtros del mapa">
        <button className="chip cerrar-panel" onClick={() => setPanel(false)}>
          Cerrar ✕
        </button>
        <div className="terr-grupo">
          <h3>Busca una sección</h3>
          <form className="buscar" onSubmit={buscar}>
            <label className="campo">
              <span className="sr-only">Entidad</span>
              <select value={bEnt} onChange={(e) => setBEnt(Number(e.target.value))}>
                {Object.entries(res.entidades).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.nom}
                  </option>
                ))}
              </select>
            </label>
            <label className="campo">
              <span className="sr-only">Número de sección</span>
              <input inputMode="numeric" pattern="[0-9]*" placeholder="Sección" value={bSec} onChange={(e) => setBSec(e.target.value.replace(/\D/g, ""))} />
            </label>
            <button className="btn sec" type="submit" style={{ justifyContent: "center" }}>
              Buscar
            </button>
          </form>
          {msg && (
            <p className="nota" role="status" style={{ margin: "8px 0 0" }}>
              {msg}
            </p>
          )}
          <p className="nota" style={{ margin: "8px 0 0" }}>
            El número de sección aparece en la credencial para votar. El perfil describe a la sección, no a quien vive en ella.
          </p>
        </div>
        <div className="terr-grupo">
          <h3>Vista</h3>
          <div className="seg" role="group" aria-label="Capa">
            <button aria-pressed={capa === "secciones"} onClick={() => setCapa("secciones")}>
              Secciones
            </button>
            <button aria-pressed={capa === "municipios"} onClick={() => setCapa("municipios")}>
              Municipios
            </button>
          </div>
        </div>
        <div className="terr-grupo">
          <h3>Perfiles {perf.size < 7 && <button className="chip" style={{ minHeight: 0, padding: "2px 8px", marginLeft: 6 }} onClick={() => setPerf(new Set(ORDEN))}>todos</button>}</h3>
          <div className="filtro-perfiles" role="group" aria-label="Filtrar perfiles">
            {ORDEN.map((g) => (
              <button key={g} className={"chip" + (perf.has(g) ? "" : " off")} aria-pressed={perf.has(g)} onClick={() => alternar(g)} onDoubleClick={() => setPerf(new Set([g]))}>
                <i className="rombo" style={{ background: PERFILES[g].color }} />
                {PERFILES[g].nombre}
                <span className="pct">{pct(res.grupos[g].pct_ln, 1)}</span>
              </button>
            ))}
          </div>
          <p className="nota" style={{ margin: "6px 0 0" }}>
            Pulsa para ocultar o mostrar; doble clic para ver solo uno.
          </p>
        </div>
        {capa === "secciones" && (
          <div className="terr-grupo">
            <h3>Robustez</h3>
            <div className="seg" role="group" aria-label="Robustez">
              {(["todas", "nucleo", "frontera"] as Rob[]).map((r) => (
                <button key={r} aria-pressed={rob === r} onClick={() => setRob(r)}>
                  {r === "todas" ? "Todas" : r === "nucleo" ? "Núcleo" : "Frontera"}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="terr-grupo">
          <h3>Entidad</h3>
          <label className="campo">
            <span className="sr-only">Entidad</span>
            <select value={ent} onChange={(e) => elegirEntidad(Number(e.target.value))}>
              <option value={0}>Todo el país</option>
              {Object.entries(res.entidades).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.nom}
                </option>
              ))}
            </select>
          </label>
        </div>
      </aside>

      <div className="terr-mapa" ref={cont} style={{ touchAction: ruedaLibre ? "none" : "pan-y" }}>
        <canvas
          ref={cv}
          onPointerMove={onMove}
          onPointerLeave={() => setHover((h) => (h && h.tipo === "mun" ? h : null))}
          onClick={onClick}
          role="img"
          aria-label="Mapa interactivo de México con las secciones electorales coloreadas por perfil. Usa los filtros y la búsqueda para explorar."
        />
        <button className="chip abrir-panel on" onClick={() => setPanel(true)}>
          Filtros y búsqueda
        </button>
        <div className="mapa-ctrl">
          <button onClick={() => zoomBtn(2)} aria-label="Acercar">+</button>
          <button onClick={() => zoomBtn(0.5)} aria-label="Alejar">−</button>
          <button onClick={() => elegirEntidad(0)} aria-label="Ver todo el país" style={{ fontSize: 13 }}>⌂</button>
        </div>
        <div className="mapa-leyenda">
          {capa === "secciones" ? (
            <>Cada punto es una sección electoral. {rob === "nucleo" ? "Solo núcleo." : rob === "frontera" ? "Solo frontera." : ""}</>
          ) : soloUno >= 0 ? (
            <>
              Parte de la lista nominal del municipio en <b>{PERFILES[soloUno].nombre}</b>
              <div className="rampa" style={{ background: `linear-gradient(90deg, rgba(91,86,117,.3), ${PERFILES[soloUno].color})` }} />
              <span className="mono">0% — {pct(maxShare, 0)}</span>
            </>
          ) : (
            <>Color: perfil con más lista nominal en el municipio. Intensidad: qué tanto domina (30% a 100%). Elige un solo perfil para ver su peso en cada municipio.</>
          )}
          <div className="nota" style={{ marginTop: 4 }}>
            {ruedaLibre ? "Rueda o pellizco para acercar" : "Ctrl + rueda o dos dedos para acercar"} · arrastra para mover
          </div>
        </div>
        {hover && hover.tipo === "mun" && <TooltipMunicipio i={hover.i} x={hover.x} y={hover.y} />}
        {hover && hover.tipo === "sec" && attr && fija === null && <TooltipSeccion i={hover.i} x={hover.x} y={hover.y} />}
        {fija !== null && attr && <TarjetaSeccion i={fija} cerrar={() => setFija(null)} />}
      </div>
    </div>
  );
}

function posTT(x: number, y: number) {
  return { left: x + 16, top: y + 16, transform: `translate(${x > 420 ? "calc(-100% - 32px)" : "0"}, ${y > 300 ? "calc(-100% - 32px)" : "0"})` };
}

function TooltipMunicipio({ i, x, y }: { i: number; x: number; y: number }) {
  const { res } = useDatos();
  const m = res.municipios[i];
  return (
    <div className="mapa-tt" style={posTT(x, y)}>
      <h4>{m.nom}</h4>
      <div className="sub">
        {res.entidades[String(m.ent)].nom} · {num(m.ln)} en lista nominal (secciones analizadas)
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 700 }}>
        <i className="rombo" style={{ background: PERFILES[m.dom].color }} />
        {PERFILES[m.dom].nombre} · {pct(m.pdom, 0)}
      </div>
      <div className="comp-barra" aria-hidden="true">
        {ORDEN.filter((g) => m.p[g] > 0).map((g) => (
          <i key={g} style={{ flex: m.p[g], background: PERFILES[g].color }} />
        ))}
      </div>
      <div style={{ fontSize: 11.5, color: "#4A4560" }}>
        Mezcla de perfiles por lista nominal · núcleo {pct(m.nucleo, 0)}
      </div>
    </div>
  );
}

function TooltipSeccion({ i, x, y }: { i: number; x: number; y: number }) {
  const { res, geo, attr } = useDatos();
  if (!attr) return null;
  const g = geo.grupo[i];
  const m = res.municipios[attr.mun[i]];
  return (
    <div className="mapa-tt" style={posTT(x, y)}>
      <h4>Sección {attr.seccion[i]}</h4>
      <div className="sub">
        {m?.nom}, {res.entidades[String(attr.entidad[i])].abr} · {TIPO_TXT[attr.tipo[i]]}
      </div>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 700 }}>
        <i className="rombo" style={{ background: PERFILES[g].color }} />
        {PERFILES[g].nombre}
      </div>
      <div style={{ fontSize: 11.5, color: "#4A4560", marginTop: 4 }}>
        {ROB_TXT[attr.robustez[i]].t} · 2024: {pp(attr.r[5][i], 0)} pts vs. país · clic para ver su historia
      </div>
    </div>
  );
}

function TarjetaSeccion({ i, cerrar }: { i: number; cerrar: () => void }) {
  const { res, geo, attr } = useDatos();
  if (!attr) return null;
  const g = geo.grupo[i];
  const m = res.municipios[attr.mun[i]];
  const vals = attr.r.map((r) => r[i]);
  const lo = Math.min(-10, ...vals, ...res.grupos[g].curva) - 2;
  const hi = Math.max(10, ...vals, ...res.grupos[g].curva) + 2;
  return (
    <div className="tarjeta-seccion" style={{ ["--c" as string]: PERFILES[g].color }} role="dialog" aria-label={`Sección ${attr.seccion[i]}`}>
      <button className="cerrar" onClick={cerrar} aria-label="Cerrar">
        ×
      </button>
      <h4>Sección {attr.seccion[i]}</h4>
      <div className="sub">
        {m?.nom}, {res.entidades[String(attr.entidad[i])].nom} · {TIPO_TXT[attr.tipo[i]]} · {num(attr.ln[i])} en lista nominal
      </div>
      <div className="perfil">
        <i className="rombo" style={{ background: PERFILES[g].color }} />
        {PERFILES[g].nombre}
      </div>
      <p style={{ fontSize: 12.5, margin: "6px 0 4px", color: "#4A4560" }}>
        <b style={{ color: "#16112F" }}>{ROB_TXT[attr.robustez[i]].t}.</b> {ROB_TXT[attr.robustez[i]].d}
      </p>
      <div className="claro">
        <Trayectoria
          claro
          alto={190}
          etiquetaFinal={false}
          dominio={[lo, hi]}
          series={[
            { id: "perfil", valores: res.grupos[g].curva, color: "#6A667B", etiqueta: "Su perfil (promedio)", peso: "normal", punteada: true },
            { id: "sec", valores: vals, color: PERFILES[g].color, etiqueta: "Esta sección", peso: "fuerte" },
          ]}
          descripcion={`Trayectoria de la sección: ${vals.map((v, k) => `${2009 + 3 * k}: ${pp(v)}`).join(", ")}`}
        />
      </div>
      <p className="nota">
        Línea sólida: esta sección; punteada: el promedio de su perfil. Puntos sobre la participación nacional.
        {attr.imputadas[i] > 0 && ` ${attr.imputadas[i]} elección estimada con el modelo de imputación (sin dato en los conteos).`} Describe a la sección, no a
        las personas que viven en ella.
      </p>
    </div>
  );
}
