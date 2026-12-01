import { useEffect, useMemo, useRef, useState } from "react";
import { gsap } from "gsap";
import { useDatos } from "../data/DataContext";
import { PERFILES, ORDEN, FAMILIAS, type Familia } from "../lib/perfiles";
import { num, pct, pp, valorVariable, VARIABLES, prefiereMenosMovimiento } from "../lib/format";
import { Trayectoria, type Serie } from "./Trayectoria";

const FORMA = [
  { k: "tendencia", z: "tendencia", t: "Tendencia", s: "pp por elección", u: "" },
  { k: "vaiven", z: "vaiven", t: "Vaivén", s: "presidenciales − intermedias", u: "" },
  { k: "volatilidad", z: "log_volatilidad", t: "Volatilidad", s: "altibajos entre elecciones", u: "" },
  { k: "brecha_joven", z: "brecha_joven", t: "Brecha joven", s: "18–34 vs. 55–74, frente al país", u: "" },
  { k: "brecha_genero", z: "brecha_genero", t: "Brecha de género", s: "mujeres − hombres, frente al país", u: "" },
] as const;

const CONTEXTO = ["escolaridad_promedio", "pct_computadora", "pct_internet", "pct_pobreza_extrema", "pct_lengua_indigena", "pct_LN_urbana"];

export function ExploradorPerfiles({ inicial = 0 }: { inicial?: number }) {
  const { res, geo } = useDatos();
  const [sel, setSel] = useState(inicial);
  const [comparar, setComparar] = useState(false);
  const [comp, setComp] = useState<number[]>([]);
  const ficha = useRef<HTMLDivElement>(null);
  const grande = useRef<HTMLElement>(null);
  const g = res.grupos[sel];
  const p = PERFILES[sel];

  // transición de la ficha al cambiar de perfil
  useEffect(() => {
    if (!ficha.current || prefiereMenosMovimiento()) return;
    const q = gsap.utils.selector(ficha.current);
    gsap.fromTo(q("[data-anim]"), { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, stagger: 0.04, ease: "expo.out", overwrite: true });
    gsap.fromTo(q(".ficha-nombre .mask > span"), { yPercent: 105 }, { yPercent: 0, duration: 0.8, stagger: 0.04, ease: "expo.out", overwrite: true });
    gsap.fromTo(q(".forma-barra, .ent-barra"), { scaleX: 0 }, { scaleX: 1, duration: 0.8, ease: "expo.out", stagger: 0.03, overwrite: true });
    if (grande.current) {
      const o = { v: 0 };
      const fin = res.grupos[sel].pct_ln;
      gsap.to(o, { v: fin, duration: 1, ease: "power3.out", onUpdate: () => grande.current && (grande.current.textContent = pct(o.v, 1)) });
    }
  }, [sel]);

  const elegir = (id: number) => {
    if (comparar) {
      setComp((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= 2 ? [...c.slice(1), id] : [...c, id]));
      return;
    }
    setSel(id);
  };

  const series: Serie[] = useMemo(() => {
    const visibles = new Set([sel, ...(comparar ? comp : [])]);
    const base: Serie[] = ORDEN.filter((i) => !visibles.has(i)).map((i) => ({
      id: "g" + i,
      valores: res.grupos[i].curva,
      color: PERFILES[i].color,
      etiqueta: PERFILES[i].nombre,
      peso: "tenue" as const,
    }));
    const fuertes = [...visibles].map((i) => ({
      id: "g" + i,
      valores: res.grupos[i].curva,
      color: PERFILES[i].color,
      etiqueta: PERFILES[i].corto,
      peso: i === sel ? ("fuerte" as const) : ("normal" as const),
    }));
    return [...base, ...fuertes];
  }, [sel, comp, comparar]);

  // dominio de cada variable de contexto: mínimo/máximo entre perfiles y referencia
  const dominios = useMemo(() => {
    const d: Record<string, [number, number]> = {};
    CONTEXTO.forEach((v) => {
      const vals = res.grupos.map((x) => x.contexto[v]).concat(res.contexto_referencia[v]);
      const lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.08;
      d[v] = [lo - pad, hi + pad];
    });
    return d;
  }, [res]);

  const familias: Familia[] = ["pierde", "presidencial", "sube"];

  return (
    <div className="explorador">
      <div className="lista-perfiles" role="group" aria-label="Elegir perfil">
        {familias.map((f) => (
          <div key={f}>
            <p className="familia-t">{FAMILIAS[f].nombre}</p>
            {ORDEN.filter((i) => PERFILES[i].familia === f).map((i) => {
              const activo = comparar ? comp.includes(i) || i === sel : i === sel;
              return (
                <button
                  key={i}
                  className="btn-perfil"
                  aria-pressed={activo}
                  style={{ ["--c" as string]: PERFILES[i].color }}
                  onClick={() => elegir(i)}
                >
                  <i className="rombo" style={{ background: PERFILES[i].color }} />
                  <span>
                    {PERFILES[i].nombre}
                    {comparar && comp.includes(i) && <span className="comp">VS</span>}
                  </span>
                  <span className="pct">{pct(res.grupos[i].pct_ln, 1)}</span>
                </button>
              );
            })}
          </div>
        ))}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="chip" aria-pressed={comparar} onClick={() => { setComparar((v) => !v); setComp([]); }}>
            {comparar ? "Terminar comparación" : "Comparar trayectorias"}
          </button>
        </div>
        {comparar && <p className="nota" style={{ margin: 0 }}>Elige hasta dos perfiles más para superponer sus curvas a la de {p.corto}.</p>}
      </div>

      <div className="ficha" ref={ficha} aria-live="polite">
        <div className="ficha-cab">
          <div>
            <p className="ceja" data-anim style={{ marginBottom: 6 }}>
              <span>{FAMILIAS[p.familia].nombre}</span>
            </p>
            <h3 className="ficha-nombre" style={{ borderLeft: `6px solid ${p.color}`, paddingLeft: 16 }}>
              {p.nombre.split(" ").map((w, i) => (
                <span className="mask" key={sel + "-" + i}>
                  <span>{w}&nbsp;</span>
                </span>
              ))}
            </h3>
            <p className="ficha-desc" data-anim>
              {p.descripcion}
            </p>
            <p data-anim style={{ margin: "12px 0 0" }}>
              <span className="tag">Nombre de trabajo adoptado · sin prueba de nombre ciego</span>
            </p>
          </div>
          <div className="ficha-big" data-anim>
            <b ref={grande}>{pct(g.pct_ln, 1)}</b>
            <span>de la lista nominal analizada</span>
          </div>
        </div>

        <div className="kpis" data-anim>
          <div className="kpi">
            <b>{num(g.secciones)}</b>
            <span>secciones electorales</span>
          </div>
          <div className="kpi">
            <b>{num(g.ln / 1e6, 1)} M</b>
            <span>personas en lista nominal 2024</span>
          </div>
          <div className="kpi">
            <b>{pct(g.robustez.nucleo, 0)}</b>
            <span>de su lista nominal es núcleo (ubicación firme)</span>
          </div>
          <div className="kpi">
            <b>{num(g.robustez.jaccard, 2)}</b>
            <span>estabilidad al remuestrear{g.robustez.estable ? " · estable" : " · bajo 0.75"}</span>
          </div>
        </div>

        <div className="ficha-grid">
          <div className="bloque">
            <p className="bloque-t">
              <span>Trayectoria 2009–2024</span>
              <span className="der">puntos sobre la participación nacional · I = intermedia</span>
            </p>
            <Trayectoria
              series={series}
              alto={300}
              descripcion={`Trayectoria media del perfil ${p.nombre}: ${g.curva.map((v, i) => `${2009 + 3 * i}: ${pp(v)}`).join(", ")}. En gris, los otros seis perfiles.`}
            />
            <p className="bloque-t" style={{ marginTop: 28 }}>
              <span>Forma de la trayectoria</span>
              <span className="der">barra: frente al resto de las secciones (z)</span>
            </p>
            {FORMA.map((f) => {
              const z = g.z[f.z as keyof typeof g.z];
              const w = Math.min(Math.abs(z), 2) / 2 * 50;
              return (
                <div className="forma-fila" key={f.k} data-anim>
                  <span className="et">
                    {f.t}
                    <small>{f.s}</small>
                  </span>
                  <span className="forma-pista" aria-hidden="true">
                    <i className="forma-barra" style={{ background: p.color, left: z < 0 ? `${50 - w}%` : "50%", width: `${w}%`, transformOrigin: z < 0 ? "100% 50%" : "0 50%" }} />
                  </span>
                  <span className="v">{f.k === "volatilidad" ? num(g.forma.volatilidad, 1) : pp(g.forma[f.k as keyof typeof g.forma], 1)}</span>
                </div>
              );
            })}
            <p className="nota" style={{ marginTop: 10 }}>
              Las cinco variables con las que se formaron los perfiles. El nivel promedio ({pp(g.forma.nivel)}) quedó fuera del agrupamiento.
            </p>
          </div>

          <div className="bloque">
            <p className="bloque-t">
              <span>Contexto de sus secciones</span>
              <span className="der">▮ promedio del país</span>
            </p>
            {CONTEXTO.map((v) => {
              const [lo, hi] = dominios[v];
              const pos = (val: number) => `${((val - lo) / (hi - lo)) * 100}%`;
              return (
                <div className="ctx-fila" key={v} data-anim>
                  <span className="et">{VARIABLES[v]?.corto ?? v}</span>
                  <span className="ctx-pista" aria-hidden="true">
                    <i className="l" />
                    {res.grupos.map((x) => (
                      <i key={x.id} className="o" style={{ left: pos(x.contexto[v]), background: PERFILES[x.id].color }} />
                    ))}
                    <i className="ref" style={{ left: pos(res.contexto_referencia[v]) }} />
                    <i className="sel" style={{ left: pos(g.contexto[v]), background: p.color }} />
                  </span>
                  <span className="v">{valorVariable(v, g.contexto[v], v === "escolaridad_promedio" ? 1 : 0).replace(" años", " a")}</span>
                </div>
              );
            })}
            <p className="nota" style={{ marginTop: 8 }}>
              Censo 2020 por sección (ECEG) y pobreza municipal (CONEVAL), ponderados por lista nominal. Describen a la sección, no a sus votantes.
            </p>

            <p className="bloque-t" style={{ marginTop: 26 }}>
              <span>Dónde está</span>
              <span className="der">% de su lista nominal</span>
            </p>
            <MiniMapa grupo={sel} />
            {g.entidades.slice(0, 4).map((e, i) => (
              <div className="ent-fila" key={e.ent} data-anim>
                <span>{res.entidades[String(e.ent)].nom}</span>
                <span>
                  <i className="ent-barra" style={{ display: "block", width: `${(e.pct / g.entidades[0].pct) * 100}%`, background: p.color, opacity: 1 - i * 0.15 }} />
                </span>
                <span className="v">{pct(e.pct, 1)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function MiniMapa({ grupo }: { grupo: number }) {
  const { geo } = useDatos();
  const c = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = c.current;
    if (!cv) return;
    const dibujar = () => {
      const w = cv.clientWidth, h = cv.clientHeight, pr = Math.min(devicePixelRatio || 1, 2);
      cv.width = w * pr;
      cv.height = h * pr;
      const ctx = cv.getContext("2d")!;
      ctx.setTransform(pr, 0, 0, pr, 0, 0);
      const s = Math.min(w / geo.w, h / geo.h) * 0.98;
      const ox = (w - geo.w * s) / 2, oy = (h - geo.h * s) / 2;
      ctx.fillStyle = "rgba(244,241,250,0.13)";
      for (let i = 0; i < geo.n; i++) if (geo.grupo[i] !== grupo) ctx.fillRect(ox + geo.x[i] * s, oy + geo.y[i] * s, 1, 1);
      ctx.fillStyle = PERFILES[grupo].color;
      for (let i = 0; i < geo.n; i++) if (geo.grupo[i] === grupo) ctx.fillRect(ox + geo.x[i] * s - 0.5, oy + geo.y[i] * s - 0.5, 1.8, 1.8);
    };
    dibujar();
    if (!prefiereMenosMovimiento()) gsap.fromTo(cv, { opacity: 0.2 }, { opacity: 1, duration: 0.7 });
    window.addEventListener("resize", dibujar);
    return () => window.removeEventListener("resize", dibujar);
  }, [grupo, geo]);
  return <canvas ref={c} className="minimapa" role="img" aria-label={`Ubicación de las secciones del perfil ${PERFILES[grupo].nombre}`} />;
}
