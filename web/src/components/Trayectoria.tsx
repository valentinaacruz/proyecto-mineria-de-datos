import { useEffect, useMemo, useRef, useState } from "react";
import { select, scaleLinear, scalePoint, line, curveMonotoneX, easeCubicInOut } from "d3";
import { pp } from "../lib/format";
import { prefiereMenosMovimiento } from "../lib/format";

export interface Serie {
  id: string;
  valores: number[];
  color: string;
  etiqueta: string;
  peso?: "fuerte" | "normal" | "tenue";
  punteada?: boolean;
}

const ANIOS = [2009, 2012, 2015, 2018, 2021, 2024];
const INTERMEDIAS = new Set([2009, 2015, 2021]);

export function Trayectoria({
  series,
  dominio = [-14, 18],
  alto = 300,
  ancho = 640,
  etiquetaFinal = true,
  claro = false,
  descripcion,
}: {
  series: Serie[];
  dominio?: [number, number];
  alto?: number;
  ancho?: number;
  etiquetaFinal?: boolean;
  claro?: boolean;
  descripcion: string;
}) {
  const m = { t: 14, r: etiquetaFinal ? 150 : 16, b: 34, l: 40 };
  const x = useMemo(() => scalePoint<number>().domain(ANIOS).range([m.l, ancho - m.r]).padding(0.15), [ancho, m.l, m.r]);
  const y = useMemo(() => scaleLinear().domain(dominio).range([alto - m.b, m.t]).nice(), [dominio[0], dominio[1], alto]);
  const gen = useMemo(() => line<number>().x((_, i) => x(ANIOS[i])!).y((v) => y(v)).curve(curveMonotoneX), [x, y]);
  const g = useRef<SVGGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const reducido = prefiereMenosMovimiento();
  const tinta = claro ? "#16112F" : "#F4F1FA";
  const tenue = claro ? "rgba(22,17,47,0.16)" : "rgba(244,241,250,0.16)";

  useEffect(() => {
    if (!g.current) return;
    const sel = select(g.current)
      .selectAll<SVGPathElement, Serie>("path.serie")
      .data(series, (d) => d.id);
    sel.exit().transition().duration(reducido ? 0 : 400).style("opacity", 0).remove();
    const nuevo = sel
      .enter()
      .append("path")
      .attr("class", "serie")
      .attr("fill", "none")
      .attr("stroke-linecap", "round")
      .attr("stroke-linejoin", "round")
      .attr("d", (d) => gen(d.valores.map(() => 0)))
      .style("opacity", 0);
    nuevo
      .merge(sel)
      .transition()
      .duration(reducido ? 0 : 900)
      .ease(easeCubicInOut)
      .attr("d", (d) => gen(d.valores))
      .attr("stroke", (d) => (d.peso === "tenue" ? tenue : d.color))
      .attr("stroke-width", (d) => (d.peso === "fuerte" ? 4 : d.peso === "tenue" ? 1.5 : 2.5))
      .attr("stroke-dasharray", (d) => (d.punteada ? "4 5" : null))
      .style("opacity", 1);
    // las series fuertes al frente
    select(g.current)
      .selectAll<SVGPathElement, Serie>("path.serie")
      .sort((a, b) => (a.peso === "tenue" ? 0 : a.peso === "fuerte" ? 2 : 1) - (b.peso === "tenue" ? 0 : b.peso === "fuerte" ? 2 : 1));
  }, [series, gen, reducido, tenue]);

  const visibles = series.filter((s) => s.peso !== "tenue");
  const ticks = y.ticks(5);

  const mover = (e: React.PointerEvent<SVGRectElement>) => {
    const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * ancho;
    let mejor = 0, dist = Infinity;
    ANIOS.forEach((a, i) => {
      const d = Math.abs(x(a)! - px);
      if (d < dist) {
        dist = d;
        mejor = i;
      }
    });
    setHover(mejor);
  };

  // etiquetas finales sin choques
  const finales = visibles
    .map((s) => ({ s, y: y(s.valores[5]) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < finales.length; i++) if (finales[i].y - finales[i - 1].y < 15) finales[i].y = finales[i - 1].y + 15;

  return (
    <div className="tray">
      <svg viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label={descripcion}>
        {ANIOS.filter((a) => INTERMEDIAS.has(a)).map((a) => (
          <rect key={a} x={x(a)! - 22} y={m.t} width={44} height={alto - m.t - m.b} fill={claro ? "rgba(22,17,47,0.05)" : "rgba(244,241,250,0.04)"} />
        ))}
        <g className="eje">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={m.l} x2={ancho - m.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? tinta : tenue} strokeWidth={t === 0 ? 1.2 : 1} strokeDasharray={t === 0 ? "5 5" : undefined} opacity={t === 0 ? 0.6 : 1} />
              <text x={m.l - 8} y={y(t) + 4} textAnchor="end">
                {t > 0 ? "+" + t : t < 0 ? "−" + Math.abs(t) : "0"}
              </text>
            </g>
          ))}
          {ANIOS.map((a) => (
            <text key={a} x={x(a)} y={alto - 12} textAnchor="middle">
              {a}
              <tspan fontSize={9} dx={3} opacity={0.75}>
                {INTERMEDIAS.has(a) ? "I" : "P"}
              </tspan>
            </text>
          ))}
          <text x={m.l + 4} y={y(0) - 5} textAnchor="start" opacity={0.85}>
            país = 0
          </text>
        </g>
        <g ref={g} />
        {visibles.map((s) => (
          <circle key={s.id + "c"} cx={x(2024)} cy={y(s.valores[5])} r={s.peso === "fuerte" ? 5 : 3.5} fill={s.color} style={{ transition: "cy 0.9s cubic-bezier(.65,0,.35,1)" }} />
        ))}
        {etiquetaFinal &&
          finales.map(({ s, y: yy }) => (
            <text key={s.id + "t"} x={ancho - m.r + 12} y={yy + 4} fontSize={11.5} fill={tinta} fontWeight={s.peso === "fuerte" ? 700 : 500} style={{ transition: "y 0.9s" }}>
              {s.etiqueta.length > 22 ? s.etiqueta.slice(0, 21) + "…" : s.etiqueta} {pp(s.valores[5])}
            </text>
          ))}
        {hover !== null && (
          <g pointerEvents="none">
            <line x1={x(ANIOS[hover])} x2={x(ANIOS[hover])} y1={m.t} y2={alto - m.b} stroke={tinta} strokeOpacity={0.4} />
            {visibles.map((s) => (
              <circle key={s.id + "h"} cx={x(ANIOS[hover])} cy={y(s.valores[hover])} r={5} fill={s.color} stroke={claro ? "#F4F1FA" : "#16112F"} strokeWidth={2} />
            ))}
          </g>
        )}
        <rect x={m.l} y={m.t} width={ancho - m.l - m.r} height={alto - m.t - m.b} fill="transparent" onPointerMove={mover} onPointerLeave={() => setHover(null)} />
      </svg>
      {hover !== null && visibles.length > 0 && (
        <div
          className="tt"
          style={{
            left: `${(x(ANIOS[hover])! / ancho) * 100}%`,
            top: 0,
            transform: hover > 3 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
          }}
        >
          <div className="mono" style={{ fontSize: 11, marginBottom: 4 }}>
            {ANIOS[hover]} · {INTERMEDIAS.has(ANIOS[hover]) ? "intermedia" : "presidencial"}
          </div>
          {visibles.map((s) => (
            <div className="tt-fila" key={s.id}>
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <i className="rombo" style={{ background: s.color, width: 8, height: 8 }} />
                {s.etiqueta.length > 24 ? s.etiqueta.slice(0, 23) + "…" : s.etiqueta}
              </span>
              <b>{pp(s.valores[hover])}</b>
            </div>
          ))}
          <div style={{ fontSize: 11, opacity: 0.7, marginTop: 4 }}>puntos sobre la participación nacional</div>
        </div>
      )}
    </div>
  );
}
