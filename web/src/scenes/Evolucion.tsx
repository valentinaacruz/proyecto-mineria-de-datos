import { useEffect, useMemo, useRef, useState } from "react";
import { select, scaleLinear, scaleBand, line, easeExpOut, easeCubicInOut, bin, quantileSorted } from "d3";
import { useDatos } from "../data/DataContext";
import { useStage, usePasos, useZona } from "../gl/Stage";
import { num, pct, pp, prefiereMenosMovimiento } from "../lib/format";
import { DIVERGENTE } from "../lib/perfiles";

const ANIOS = [2009, 2012, 2015, 2018, 2021, 2024];
const PRES = new Set([2012, 2018, 2024]);

function Nacional() {
  const { res, attr } = useDatos();
  const ref = useRef<HTMLElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [paso, setPaso] = useState(0);
  usePasos(ref, setPaso);
  const W = 760, H = 500, m = { t: 40, r: 20, b: 50, l: 50 };
  const nac = res.nacional;
  const x = useMemo(() => scaleBand<number>().domain(ANIOS).range([m.l, W - m.r]).padding(0.38), []);
  const y = useMemo(() => scaleLinear().domain([0, 70]).range([H - m.b, m.t]), []);

  // distribución de 2024 (participación relativa de cada sección)
  const hist = useMemo(() => {
    if (!attr) return null;
    const v = Array.from(attr.r[5]);
    const ord = [...v].sort((a, b) => a - b);
    const bins = bin().domain([-36, 36]).thresholds(48)(v.filter((d) => d >= -36 && d < 36));
    return { bins, q1: quantileSorted(ord, 0.25)!, q3: quantileSorted(ord, 0.75)!, n: v.length };
  }, [attr]);
  const hx = useMemo(() => scaleLinear().domain([-36, 36]).range([m.l, W - m.r]), []);
  const hy = useMemo(() => {
    const mx = hist ? Math.max(...hist.bins.map((b) => b.length)) : 1;
    return scaleLinear().domain([0, mx]).range([H - m.b, m.t + 40]);
  }, [hist]);

  useEffect(() => {
    if (!svg.current) return;
    const dur = prefiereMenosMovimiento() ? 0 : 1000;
    const s = select(svg.current);
    s.selectAll<SVGRectElement, (typeof nac)[0]>(".col")
      .data(nac)
      .transition()
      .duration(dur)
      .delay((_, i) => (paso === 0 ? i * 90 : 0))
      .ease(easeExpOut)
      .attr("y", (d) => (paso >= 2 ? y(0) : y(d.participacion)))
      .attr("height", (d) => (paso >= 2 ? 0 : y(0) - y(d.participacion)));
    s.selectAll(".col-v").transition().duration(dur / 2).style("opacity", paso >= 2 ? 0 : 1);
    s.select(".sierra").transition().duration(dur).ease(easeCubicInOut).style("opacity", paso === 1 ? 1 : 0).attr("stroke-dashoffset", paso === 1 ? 0 : 1600);
    s.selectAll(".brecha").transition().duration(dur / 2).style("opacity", paso === 1 ? 1 : 0);
    s.select(".g-nac").transition().duration(dur / 2).style("opacity", paso >= 2 ? 0 : 1);
    s.select(".g-hist").transition().duration(dur).style("opacity", paso >= 2 ? 1 : 0);
    s.selectAll<SVGRectElement, unknown>(".hb")
      .transition()
      .duration(dur)
      .delay((_, i) => (paso >= 2 ? i * 12 : 0))
      .ease(easeExpOut)
      .attr("y", function () {
        return paso >= 2 ? Number(this.dataset.y) : H - m.b;
      })
      .attr("height", function () {
        return paso >= 2 ? Number(this.dataset.h) : 0;
      });
  }, [paso, hist]);

  const sierra = line<(typeof nac)[0]>()
    .x((d) => x(d.anio)! + x.bandwidth() / 2)
    .y((d) => y(d.participacion))(nac);
  const brechas = nac.slice(1).map((d, i) => ({ a: nac[i], b: d, dif: Math.abs(d.participacion - nac[i].participacion) }));

  return (
    <section className="escena oscuro scrolly" id="evolucion" ref={ref} style={{ padding: 0 }}>
      <div className="scrolly-fijo">
        <div className="nac-graf">
          <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={"Participación nacional por elección: " + nac.map((d) => `${d.anio}, ${pct(d.participacion)}`).join("; ")}>
            <g className="g-nac">
              <g className="eje">
                {[0, 20, 40, 60].map((t) => (
                  <g key={t}>
                    <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} stroke="rgba(244,241,250,0.1)" />
                    <text x={m.l - 10} y={y(t) + 4} textAnchor="end">
                      {t}%
                    </text>
                  </g>
                ))}
                {nac.map((d) => (
                  <text key={d.anio} x={x(d.anio)! + x.bandwidth() / 2} y={H - 22} textAnchor="middle">
                    {d.anio}
                  </text>
                ))}
                {nac.map((d) => (
                  <text key={d.anio + "t"} x={x(d.anio)! + x.bandwidth() / 2} y={H - 8} textAnchor="middle" fontSize={9.5} opacity={0.8}>
                    {PRES.has(d.anio) ? "PRESIDENCIAL" : "INTERMEDIA"}
                  </text>
                ))}
              </g>
              {nac.map((d) => (
                <rect key={d.anio} className="col" x={x(d.anio)} width={x.bandwidth()} y={y(0)} height={0} fill={PRES.has(d.anio) ? "#B4A6F2" : "#E4007C"} />
              ))}
              {nac.map((d) => (
                <text key={d.anio + "v"} className="col-v" x={x(d.anio)! + x.bandwidth() / 2} y={y(0) - 18} textAnchor="middle" fill={PRES.has(d.anio) ? "#16112F" : "#F4F1FA"} fontFamily="Archivo Black" fontSize={22}>
                  {num(d.participacion, 1)}
                </text>
              ))}
              <path className="sierra" d={sierra!} fill="none" stroke="#F4F1FA" strokeWidth={2.5} strokeDasharray="1600" strokeDashoffset={1600} style={{ opacity: 0 }} />
              {brechas.map((b, i) => (
                <text
                  key={i}
                  className="brecha"
                  x={(x(b.a.anio)! + x(b.b.anio)!) / 2 + x.bandwidth() / 2}
                  y={y(Math.max(b.a.participacion, b.b.participacion)) - 40}
                  textAnchor="middle"
                  fontFamily="IBM Plex Mono"
                  fontSize={12}
                  fill="#CFC8E8"
                  style={{ opacity: 0 }}
                >
                  {num(b.dif, 1)} pts
                </text>
              ))}
            </g>
            <g className="g-hist" style={{ opacity: 0 }}>
              {hist &&
                hist.bins.map((b, i) => {
                  const mid = ((b.x0 ?? 0) + (b.x1 ?? 0)) / 2;
                  const t = Math.max(-1, Math.min(1, mid / 14));
                  const col = t < 0 ? DIVERGENTE.abajo : DIVERGENTE.arriba;
                  const op = 0.35 + 0.65 * Math.abs(t);
                  return (
                    <rect
                      key={i}
                      className="hb"
                      x={hx(b.x0 ?? 0) + 1}
                      width={Math.max(1, hx(b.x1 ?? 0) - hx(b.x0 ?? 0) - 2)}
                      y={H - m.b}
                      height={0}
                      data-y={hy(b.length)}
                      data-h={H - m.b - hy(b.length)}
                      fill={Math.abs(mid) < 1.6 ? DIVERGENTE.medio : col}
                      opacity={op}
                    />
                  );
                })}
              <line x1={hx(0)} x2={hx(0)} y1={m.t + 10} y2={H - m.b} stroke="#F4F1FA" strokeDasharray="5 5" />
              <text x={hx(0)} y={m.t} textAnchor="middle" fill="#F4F1FA" fontFamily="IBM Plex Mono" fontSize={12}>
                EL PAÍS = 0
              </text>
              <g className="eje">
                {[-30, -20, -10, 0, 10, 20, 30].map((t) => (
                  <text key={t} x={hx(t)} y={H - 22} textAnchor="middle">
                    {t > 0 ? "+" + t : t < 0 ? "−" + -t : "0"}
                  </text>
                ))}
                <text x={hx(-36)} y={H - 4}>
                  ← vota menos que el país
                </text>
                <text x={hx(36)} y={H - 4} textAnchor="end">
                  vota más que el país →
                </text>
              </g>
            </g>
          </svg>
        </div>
      </div>
      <div className="scrolly-pasos">
        <div className="paso" data-beat>
          <div className="paso-c">
            <p className="ceja">03 · Quince años</p>
            <p className="grande">Seis elecciones federales, de 2009 a 2024.</p>
            <p className="sub">
              La participación nacional pasó de {pct(nac[0].participacion)} en 2009 a {pct(nac[5].participacion)} en 2024. Pero no avanza en línea recta.
            </p>
          </div>
        </div>
        <div className="paso" data-beat>
          <div className="paso-c">
            <p className="grande">El país late en ciclos de tres años.</p>
            <p className="sub">
              Sube en las presidenciales y baja en las intermedias. Ese latido se ha suavizado: la diferencia entre una intermedia y la presidencial siguiente pasó de{" "}
              {num(brechas[0].dif, 1)} puntos (2009→2012) a {num(brechas[4].dif, 1)} (2021→2024).
            </p>
            <p className="nota">Participación = votaron / (votaron + no votaron), con los conteos censales del INE.</p>
          </div>
        </div>
        <div className="paso" data-beat>
          <div className="paso-c">
            <p className="grande">Para comparar lugares, quitamos el latido del país.</p>
            <p className="sub">
              A cada sección le restamos la participación nacional de esa elección. Así, 0 es «igual que el país». En 2024 la mitad de las secciones quedó entre{" "}
              {hist ? `${pp(hist.q1, 1)} y ${pp(hist.q3, 1)}` : "—"} puntos.
            </p>
            <p className="nota">Distribución de las {num(res.meta.N)} secciones analizadas, 2024.</p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Pulso() {
  const { res, attr } = useDatos();
  const { esc, setCapa } = useStage();
  const ref = useRef<HTMLElement>(null);
  const [anio, setAnio] = useState(0);
  const actual = useRef(0);
  const aplicar = (i: number) => {
    actual.current = i;
    setAnio(Math.min(i, 5));
    if (!esc) return;
    setCapa("ninguna");
    esc.ir("mapa", "derecha", 1.6);
    esc.resaltar(-1);
    esc.color("anio", 1);
    esc.anio(Math.min(i, 5), 1.1);
  };
  usePasos(ref, aplicar, [esc]);
  useZona(ref, "pulso", () => aplicar(actual.current));
  const nac = res.nacional;
  // notas calculadas con los datos: dispersión entre secciones y secciones lejos del país
  const stats = useMemo(() => {
    if (!attr) return null;
    return attr.r.map((v) => {
      let s = 0, s2 = 0, lejos = 0;
      for (let i = 0; i < v.length; i++) {
        s += v[i];
        s2 += v[i] * v[i];
        if (Math.abs(v[i]) > 10) lejos++;
      }
      const m = s / v.length;
      return { de: Math.sqrt(s2 / v.length - m * m), lejos: (lejos / v.length) * 100 };
    });
  }, [attr]);
  const g4 = res.grupos[4].curva[4], g6 = res.grupos[6].curva[4];
  const nota = (i: number) => {
    if (!stats) return "";
    const st = stats[i];
    const base = i === 0
      ? `Intermedia, el punto de partida. Las secciones se reparten con una dispersión de ${num(st.de, 1)} puntos alrededor del país.`
      : PRES.has(ANIOS[i])
      ? `Presidencial: el mapa se empareja. La dispersión entre secciones baja a ${num(st.de, 1)} puntos.`
      : `Intermedia: las diferencias se abren. La dispersión entre secciones sube a ${num(st.de, 1)} puntos.`;
    const extra = i === 4 ? ` Es el año pico de los dos perfiles en alza (${pp(g4)} y ${pp(g6)}).` : "";
    return `${base} ${pct(st.lejos, 0)} de las secciones quedó a más de 10 puntos del país.${extra}`;
  };
  return (
    <section className="scrolly" ref={ref} aria-label="El mapa de la participación, elección por elección">
      <div className="scrolly-fijo">
        <div className="anio-hud" aria-live="polite">
          <div>
            <div className="a">{ANIOS[anio]}</div>
            <div className="t">{PRES.has(ANIOS[anio]) ? "Presidencial" : "Intermedia"}</div>
            <div className="p">Participación nacional {pct(nac[anio].participacion)}</div>
          </div>
          <div>
            <div className="leyenda-div">
              <span>Debajo del país</span>
              <span className="barra" />
              <span>Arriba</span>
            </div>
            <div className="anio-linea" role="group" aria-label="Elegir elección">
              {ANIOS.map((a, i) => (
                <button key={a} className={i === anio ? "on" : ""} onClick={() => aplicar(i)}>
                  {a}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="scrolly-pasos">
        {ANIOS.map((a, i) => (
          <div className="paso" key={a} data-beat>
            <div className="paso-c">
              {i === 0 && <p className="ceja">El mapa late</p>}
              <p className="grande anio-paso">{a}</p>
              <p className="sub">{nota(i)}</p>
              {i === 0 && (
                <p className="nota">
                  Cada punto es una sección. Rosa: votó menos que el país en esa elección; lila: votó más. La intensidad crece con la diferencia (saturada a ±14 puntos).
                </p>
              )}
            </div>
          </div>
        ))}
        <div className="paso" data-beat>
          <div className="paso-c">
            <p className="grande">Debajo del ruido hay patrones.</p>
            <p className="sub">
              Cada sección cambia de color elección tras elección, pero no al azar: hay lugares que suben, otros que bajan y otros que solo se encienden en un tipo
              de elección.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Evolucion() {
  return (
    <>
      <Nacional />
      <Pulso />
    </>
  );
}
