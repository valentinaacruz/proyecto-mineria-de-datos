import { useEffect, useMemo, useRef, useState } from "react";
import { select, scaleLinear, scalePoint, line, curveMonotoneX, easeCubicInOut } from "d3";
import { useDatos } from "../data/DataContext";
import { usePasos } from "../gl/Stage";
import { PERFILES } from "../lib/perfiles";
import { pp, prefiereMenosMovimiento } from "../lib/format";

const ANIOS = [2009, 2012, 2015, 2018, 2021, 2024];
const A = 2; // Intermedias fuertes, brecha joven
const B = 6; // Alza fuerte y volátil

export function Problema() {
  const { res } = useDatos();
  const ref = useRef<HTMLElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [paso, setPaso] = useState(0);
  usePasos(ref, setPaso);
  const ga = res.grupos[A], gb = res.grupos[B];
  const W = 760, H = 520, m = { t: 30, r: 150, b: 46, l: 50 };
  const x = useMemo(() => scalePoint<number>().domain(ANIOS).range([m.l, W - m.r]).padding(0.1), []);
  const y = useMemo(() => scaleLinear().domain([-10, 18]).range([H - m.b, m.t]), []);
  const gen = useMemo(() => line<number>().x((_, i) => x(ANIOS[i])!).y((v) => y(v)).curve(curveMonotoneX), [x, y]);

  useEffect(() => {
    if (!svg.current) return;
    const dur = prefiereMenosMovimiento() ? 0 : 1300;
    const s = select(svg.current);
    [ga, gb].forEach((g, k) => {
      const plano = g.curva.map(() => g.forma.nivel);
      const vals = paso === 0 ? plano : g.curva;
      s.select(`.l${k}`).transition().duration(dur).ease(easeCubicInOut).attr("d", gen(vals));
      s.selectAll(`.p${k}`)
        .data(vals)
        .transition()
        .duration(dur)
        .ease(easeCubicInOut)
        .attr("cy", (v) => y(v as number));
    });
    s.selectAll(".anota").transition().duration(dur / 2).style("opacity", paso >= 2 ? 1 : 0);
    s.selectAll(".prom").transition().duration(dur / 2).style("opacity", paso === 0 ? 1 : 0.0);
    s.selectAll(".serie-g").transition().duration(dur / 2).style("opacity", paso >= 3 ? 0.35 : 1);
  }, [paso, gen, y, ga, gb]);

  const ca = PERFILES[A].color, cb = PERFILES[B].color;
  return (
    <section className="escena claro scrolly" id="problema" ref={ref} style={{ padding: 0 }}>
      <div className="scrolly-fijo">
        <div className="problema-graf">
          <svg
            ref={svg}
            viewBox={`0 0 ${W} ${H}`}
            role="img"
            aria-label={`Dos perfiles con promedio casi igual: ${PERFILES[A].nombre} promedia ${pp(ga.forma.nivel)} puntos sobre el país y ${PERFILES[B].nombre} ${pp(gb.forma.nivel)}. Sus trayectorias son opuestas: el primero baja de ${pp(ga.curva[0])} en 2009 a ${pp(ga.curva[5])} en 2024; el segundo sube de ${pp(gb.curva[0])} a ${pp(gb.curva[5])}.`}
          >
            {[2009, 2015, 2021].map((a) => (
              <rect key={a} x={x(a)! - 26} y={m.t} width={52} height={H - m.t - m.b} fill="rgba(22,17,47,0.05)" />
            ))}
            <g className="eje">
              {[-10, -5, 0, 5, 10, 15].map((t) => (
                <g key={t}>
                  <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#16112F" : "rgba(22,17,47,0.1)"} strokeDasharray={t === 0 ? "5 5" : undefined} />
                  <text x={m.l - 10} y={y(t) + 4} textAnchor="end">
                    {t > 0 ? "+" + t : t < 0 ? "−" + -t : "0"}
                  </text>
                </g>
              ))}
              {ANIOS.map((a) => (
                <text key={a} x={x(a)} y={H - 16} textAnchor="middle">
                  {a}
                </text>
              ))}
              <text x={m.l + 6} y={y(0) + 16}>
                promedio del país = 0
              </text>
            </g>
            {[ga, gb].map((g, k) => (
              <g className="serie-g" key={k}>
                <path className={"l" + k} d={gen(g.curva.map(() => g.forma.nivel)) ?? undefined} fill="none" stroke={k ? cb : ca} strokeWidth={6} strokeLinecap="round" />
                {g.curva.map((_, i) => (
                  <circle key={i} className={"p" + k} cx={x(ANIOS[i])} cy={y(g.forma.nivel)} r={6} fill={k ? cb : ca} stroke="#F4F1FA" strokeWidth={2} />
                ))}
              </g>
            ))}
            <g className="prom">
              <text x={W - m.r + 8} y={y(ga.forma.nivel) - 8} fontSize={15} fontWeight={800} fill="#16112F">
                {pp(ga.forma.nivel)} y {pp(gb.forma.nivel)}
              </text>
              <text x={W - m.r + 8} y={y(ga.forma.nivel) + 12} fontSize={12} fill="#4A4560">
                promedio 2009–2024
              </text>
            </g>
            <g className="anota" style={{ opacity: 0 }}>
              <text x={x(2009)! + 10} y={y(ga.curva[0]) - 16} fontSize={14} fontWeight={800} fill="#16112F">
                {pp(ga.curva[0])} en 2009
              </text>
              <text x={W - m.r + 8} y={y(ga.curva[5]) + 5} fontSize={13} fontWeight={700} fill="#16112F">
                se enfría: {pp(ga.curva[5])}
              </text>
              <text x={x(2009)! + 10} y={y(gb.curva[0]) + 26} fontSize={14} fontWeight={800} fill="#16112F">
                {pp(gb.curva[0])} en 2009
              </text>
              <text x={x(2021)! - 8} y={y(gb.curva[4]) - 16} fontSize={13} fontWeight={700} fill="#16112F" textAnchor="end">
                pico {pp(gb.curva[4])} en 2021
              </text>
              <text x={W - m.r + 8} y={y(gb.curva[5]) - 4} fontSize={13} fontWeight={700} fill="#16112F">
                despierta: {pp(gb.curva[5])}
              </text>
            </g>
          </svg>
        </div>
      </div>
      <div className="scrolly-pasos">
        <div className="paso" data-beat>
          <div className="paso-c">
            <p className="ceja">02 · El problema</p>
            <p className="grande">Dos grupos de secciones. El mismo promedio.</p>
            <p className="sub">
              Las secciones del perfil <b style={{ color: "#16112F" }}>{PERFILES[A].nombre}</b> votan, en promedio, {pp(ga.forma.nivel)} puntos por encima del país. Las
              de <b style={{ color: "#16112F" }}>{PERFILES[B].nombre}</b>, {pp(gb.forma.nivel)}. Con un promedio parecen iguales.
            </p>
          </div>
        </div>
        <div className="paso" data-beat>
          <div className="paso-c">
            <p className="grande">Su historia es opuesta.</p>
            <p className="sub">Si desplegamos las seis elecciones, una línea baja y la otra sube. Mismo promedio, direcciones contrarias.</p>
          </div>
        </div>
        <div className="paso" data-beat>
          <div className="paso-c">
            <p className="grande">Uno se enfría. El otro despierta.</p>
            <p className="sub">
              El primero pasó de {pp(ga.curva[0])} a {pp(ga.curva[5])} puntos frente al país. El segundo, de {pp(gb.curva[0])} a {pp(gb.curva[5])}, con un pico de{" "}
              {pp(gb.curva[4])} en 2021. Una misma campaña no les serviría a los dos.
            </p>
          </div>
        </div>
        <div className="paso" data-beat>
          <div className="paso-c">
            <p className="grande">Por eso agrupamos trayectorias, no promedios.</p>
            <p className="sub">
              Para formar los perfiles dejamos fuera el nivel a propósito: dos secciones con el mismo ritmo quedan juntas aunque una vote más que la otra. Lo que
              cuenta es cómo se mueven.
            </p>
            <p className="nota">Curvas: promedio de cada perfil, ponderado por lista nominal. Participación relativa al país, en puntos porcentuales.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
