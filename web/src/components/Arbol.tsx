import { useEffect, useMemo, useRef, useState } from "react";
import { select, scaleLinear, easeCubicInOut } from "d3";
import { gsap } from "gsap";
import { useDatos } from "../data/DataContext";
import type { NodoArbol } from "../data/types";
import { PERFILES, ORDEN } from "../lib/perfiles";
import { VARIABLES, num, pct, valorVariable, prefiereMenosMovimiento } from "../lib/format";

function pregunta(n: NodoArbol): string {
  if (n.var === "tipo_rural") return "¿Es una sección rural?";
  if (n.var === "tipo_urbana") return "¿Es una sección urbana?";
  const meta = VARIABLES[n.var!];
  const etq = meta?.etiqueta ?? n.var;
  return `¿${etq}: más de ${valorVariable(n.var!, n.umbral!, meta?.tipo === "valor" ? 1 : 0)}?`;
}
function corto(n: NodoArbol, si: boolean): string {
  if (n.var === "tipo_rural") return si ? "rural" : "no rural";
  const meta = VARIABLES[n.var!];
  const v = valorVariable(n.var!, n.umbral!, meta?.tipo === "valor" ? 1 : 0);
  return `${meta?.corto ?? n.var} ${si ? ">" : "≤"} ${v}`;
}

/** Recorrido del árbol CART de T6 como una serie de preguntas. */
export function Arbol() {
  const { res } = useDatos();
  const nodos = res.arbol.nodos;
  const [ruta, setRuta] = useState<{ id: number; si?: boolean }[]>([{ id: 0 }]);
  const caja = useRef<HTMLDivElement>(null);
  const actual = nodos[ruta[ruta.length - 1].id];

  useEffect(() => {
    if (!caja.current || prefiereMenosMovimiento()) return;
    const q = gsap.utils.selector(caja.current);
    gsap.fromTo(q("[data-a]"), { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, stagger: 0.05, ease: "expo.out" });
  }, [ruta]);

  const responder = (si: boolean) => {
    if (actual.hoja) return;
    // el árbol divide en «≤ umbral» (rama si) y «> umbral» (rama no); la pregunta es «¿más de…?»
    const sig = si ? actual.no! : actual.si!;
    setRuta((r) => [...r.slice(0, -1), { id: actual.id, si }, { id: sig }]);
  };
  const ir = (id: number) => {
    // reconstruye la ruta desde la raíz
    const padre = new Map<number, { p: number; si: boolean }>();
    nodos.forEach((n) => {
      if (!n.hoja) {
        padre.set(n.si!, { p: n.id, si: false });
        padre.set(n.no!, { p: n.id, si: true });
      }
    });
    const r: { id: number; si?: boolean }[] = [{ id }];
    let c = id;
    while (padre.has(c)) {
      const { p, si } = padre.get(c)!;
      r.unshift({ id: p, si });
      c = p;
    }
    setRuta(r);
  };

  const comp = ORDEN.map((g) => ({ g, v: actual.pct_ln[g] })).filter((d) => d.v > 0);
  const top = [...comp].sort((a, b) => b.v - a.v)[0];

  return (
    <div className="arbol" ref={caja}>
      <ArbolMini actual={actual.id} enRuta={new Set(ruta.map((r) => r.id))} ir={ir} />
      <ol className="migas" aria-label="Camino recorrido">
        {ruta.slice(0, -1).map((r) => (
          <li key={r.id}>{corto(nodos[r.id], !!r.si)}</li>
        ))}
        {ruta.length === 1 && <li>Todas las secciones</li>}
      </ol>
      {!actual.hoja ? (
        <>
          <p className="ceja" data-a style={{ marginBottom: 0 }}>
            Pregunta {ruta.length} de 4
          </p>
          <p className="arbol-preg" data-a>
            {pregunta(actual)}
          </p>
          <div className="arbol-btns" data-a>
            <button className="btn" onClick={() => responder(true)}>
              Sí
            </button>
            <button className="btn sec" onClick={() => responder(false)}>
              No
            </button>
            {ruta.length > 1 && (
              <button className="chip" onClick={() => setRuta([{ id: 0 }])}>
                Reiniciar
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="ceja" data-a style={{ marginBottom: 0 }}>
            Fin del camino
          </p>
          <p className="arbol-preg" data-a>
            El árbol asigna este camino a <span style={{ color: PERFILES[actual.clase].color === "#BA1800" ? "#FF6A4D" : PERFILES[actual.clase].color }}>{PERFILES[actual.clase].nombre}</span>
          </p>
          <p data-a style={{ margin: "0 0 14px", color: "var(--muted)" }}>
            Pero solo {pct(actual.pct_ln[actual.clase], 0)} de la lista nominal de estas secciones pertenece a ese perfil: el contexto inclina, no decide.
          </p>
          <div className="arbol-btns" data-a>
            <button className="btn sec" onClick={() => setRuta([{ id: 0 }])}>
              Recorrer otro camino
            </button>
          </div>
        </>
      )}
      <div data-a style={{ marginTop: 22 }}>
        <p className="bloque-t" style={{ marginBottom: 4 }}>
          <span>Quién está aquí</span>
          <span className="der">
            {num(actual.n)} secciones · {num(actual.ln / 1e6, 1)} M en lista nominal
          </span>
        </p>
        <div className="comp-nodo" role="img" aria-label={"Composición por perfil: " + comp.map((d) => `${PERFILES[d.g].nombre} ${pct(d.v, 0)}`).join(", ")}>
          {ORDEN.map((g) => (
            <i key={g} style={{ flexGrow: actual.pct_ln[g], background: PERFILES[g].color }} title={`${PERFILES[g].nombre}: ${pct(actual.pct_ln[g], 1)}`} />
          ))}
        </div>
        <p className="nota" style={{ margin: 0 }}>
          El más común: <b style={{ color: "var(--paper)" }}>{PERFILES[top.g].nombre}</b> ({pct(top.v, 0)} de la lista nominal).
        </p>
      </div>
    </div>
  );
}

function ArbolMini({ actual, enRuta, ir }: { actual: number; enRuta: Set<number>; ir: (id: number) => void }) {
  const { res } = useDatos();
  const nodos = res.arbol.nodos;
  // posiciones: hojas en orden, nodos internos al centro de sus hijos
  const pos = useMemo(() => {
    const p = new Map<number, { x: number; y: number }>();
    let hoja = 0;
    const visitar = (id: number, d: number): number => {
      const n = nodos[id];
      if (n.hoja) {
        const x = hoja++;
        p.set(id, { x, y: d });
        return x;
      }
      const a = visitar(n.si!, d + 1), b = visitar(n.no!, d + 1);
      const x = (a + b) / 2;
      p.set(id, { x, y: d });
      return x;
    };
    visitar(0, 0);
    return { p, hojas: hoja };
  }, [nodos]);
  const W = 640, H = 150;
  const X = (x: number) => 16 + (x / (pos.hojas - 1)) * (W - 32);
  const Y = (y: number) => 14 + y * ((H - 28) / 4);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="arbol-mini" role="img" aria-label="Mapa del árbol de decisión: 16 caminos posibles; el camino actual está resaltado." style={{ marginBottom: 14, width: "100%", height: "auto" }}>
      {nodos
        .filter((n) => !n.hoja)
        .flatMap((n) => [n.si!, n.no!].map((h) => ({ a: n.id, b: h })))
        .map(({ a, b }) => {
          const pa = pos.p.get(a)!, pb = pos.p.get(b)!;
          const on = enRuta.has(a) && enRuta.has(b);
          return <line key={a + "-" + b} x1={X(pa.x)} y1={Y(pa.y)} x2={X(pb.x)} y2={Y(pb.y)} stroke={on ? "#F4F1FA" : "rgba(244,241,250,0.18)"} strokeWidth={on ? 2.2 : 1} />;
        })}
      {nodos.map((n) => {
        const q = pos.p.get(n.id)!;
        const r = n.hoja ? 7 : 5;
        const on = enRuta.has(n.id);
        return (
          <g key={n.id} transform={`translate(${X(q.x)},${Y(q.y)})`} style={{ cursor: "pointer" }} onClick={() => ir(n.id)}>
            <rect x={-r} y={-r} width={r * 2} height={r * 2} transform="rotate(45)" fill={n.hoja ? PERFILES[n.clase].color : on ? "#F4F1FA" : "#4A4560"} stroke={n.id === actual ? "#F4F1FA" : "none"} strokeWidth={2.5} opacity={on || n.hoja ? 1 : 0.8} />
            <title>{n.hoja ? `Camino hacia ${PERFILES[n.clase].nombre} (${num(n.n)} secciones)` : pregunta(n)}</title>
          </g>
        );
      })}
    </svg>
  );
}

export function Importancia() {
  const { res } = useDatos();
  const items = Object.entries(res.arbol.importancia).slice(0, 8);
  const max = items[0][1];
  return (
    <div role="list" aria-label="Importancia de las variables en el árbol">
      {items.map(([k, v], i) => (
        <div className="imp-fila" role="listitem" key={k}>
          <span>{VARIABLES[k]?.etiqueta ?? k}</span>
          <span>
            <i className="imp-barra" data-crece={i} style={{ display: "block", width: `${(v / max) * 100}%` }} />
          </span>
          <span className="v">{pct(v * 100, 1)}</span>
        </div>
      ))}
    </div>
  );
}

const VARS_CTX = ["pct_computadora", "pct_internet", "escolaridad_promedio", "pct_pobreza_extrema", "pct_ingreso_inferior_lp", "pct_lengua_indigena", "pct_imss", "pct_LN_urbana"];

/** Gráfica de puntos: los siete perfiles sobre una variable de contexto, con transición al cambiarla. */
export function ComparaContexto() {
  const { res } = useDatos();
  const [v, setV] = useState("pct_computadora");
  const svg = useRef<SVGSVGElement>(null);
  const W = 760, fila = 34, m = { t: 30, r: 70, b: 10, l: 290 };
  const H = m.t + fila * 7 + m.b;
  const valores = res.grupos.map((g) => g.contexto[v]);
  const ref = res.contexto_referencia[v];
  const lo = Math.min(...valores, ref), hi = Math.max(...valores, ref);
  const x = scaleLinear().domain([lo - (hi - lo) * 0.1, hi + (hi - lo) * 0.1]).range([m.l, W - m.r]);

  useEffect(() => {
    if (!svg.current) return;
    const d = prefiereMenosMovimiento() ? 0 : 800;
    const s = select(svg.current);
    ORDEN.forEach((g) => {
      s.select(`.pt${g}`).transition().duration(d).ease(easeCubicInOut).attr("transform", `translate(${x(res.grupos[g].contexto[v])},0)`);
      s.select(`.ln${g}`).transition().duration(d).ease(easeCubicInOut).attr("x2", x(res.grupos[g].contexto[v]));
    });
    s.select(".ref").transition().duration(d).ease(easeCubicInOut).attr("transform", `translate(${x(ref)},0)`);
  }, [v]);

  return (
    <div>
      <div className="ctx-chips" role="group" aria-label="Variable de contexto">
        {VARS_CTX.map((k) => (
          <button key={k} className="chip" aria-pressed={v === k} onClick={() => setV(k)}>
            {VARIABLES[k].corto}
          </button>
        ))}
      </div>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${VARIABLES[v].etiqueta} por perfil: ` + ORDEN.map((g) => `${PERFILES[g].nombre} ${valorVariable(v, res.grupos[g].contexto[v])}`).join("; ") + `. País: ${valorVariable(v, ref)}`}>
        <g className="ref">
          <line y1={m.t - 14} y2={H - m.b} stroke="#16112F" strokeDasharray="4 4" />
          <text y={m.t - 18} textAnchor="middle" fontSize={11} fontFamily="IBM Plex Mono" fill="#16112F">
            PAÍS {valorVariable(v, ref)}
          </text>
        </g>
        {ORDEN.map((g, i) => {
          const y = m.t + i * fila + fila / 2;
          return (
            <g key={g}>
              <text x={m.l - 14} y={y + 4} textAnchor="end" fontSize={13} fill="#16112F" fontWeight={600}>
                {PERFILES[g].nombre}
              </text>
              <line className={"ln" + g} x1={m.l} x2={m.l} y1={y} y2={y} stroke="rgba(22,17,47,0.18)" strokeWidth={2} />
              <g className={"pt" + g} transform={`translate(${m.l},0)`}>
                <rect x={-8} y={y - 8} width={16} height={16} transform={`rotate(45 0 ${y})`} fill={PERFILES[g].color} stroke="#F4F1FA" strokeWidth={2} />
                <text x={14} y={y + 4} fontSize={12} fontFamily="IBM Plex Mono" fill="#16112F">
                  {valorVariable(v, res.grupos[g].contexto[v])}
                </text>
              </g>
            </g>
          );
        })}
      </svg>
      <p className="nota">
        {VARIABLES[v].etiqueta}. Fuente: {VARIABLES[v].fuente}. Promedios ponderados por lista nominal; describen a las secciones, no a sus votantes.
      </p>
    </div>
  );
}
