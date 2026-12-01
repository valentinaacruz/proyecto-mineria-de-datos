import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { useDatos } from "../data/DataContext";
import { useStage, useZona } from "../gl/Stage";
import { num, millones, prefiereMenosMovimiento } from "../lib/format";

export function Hero({ listo }: { listo: boolean }) {
  const { res } = useDatos();
  const { esc, setCapa } = useStage();
  const ref = useRef<HTMLElement>(null);
  const yaEntro = useRef(false);

  // entrada cinematográfica: el polvo se condensa en el territorio
  useEffect(() => {
    if (!listo || !esc || yaEntro.current) return;
    yaEntro.current = true;
    esc.color("neutro", 0);
    esc.ir("mapa", "hero", 3.6);
    if (prefiereMenosMovimiento() || !ref.current) return;
    const q = gsap.utils.selector(ref.current);
    const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
    tl.from(q(".hero-tit .mask > span"), { yPercent: 110, duration: 1.3, stagger: 0.12 }, 0.35)
      .from(q(".hero-desc, .hero-intro"), { y: 24, opacity: 0, duration: 1, stagger: 0.1 }, 0.9)
      .from(q(".hero-cifras > div"), { y: 20, opacity: 0, duration: 0.9, stagger: 0.08 }, 1.15)
      .from(q(".hero-ctas > *"), { y: 16, opacity: 0, duration: 0.8, stagger: 0.08 }, 1.35)
      .from(q(".hero-pie"), { opacity: 0, duration: 1.2 }, 2.4);
    // cifras que cuentan hacia arriba
    q("[data-cuenta]").forEach((el: HTMLElement) => {
      const fin = Number(el.dataset.cuenta);
      const dec = Number(el.dataset.dec || 0);
      const suf = el.dataset.suf || "";
      const o = { v: 0 };
      tl.to(o, { v: fin, duration: 2.2, ease: "power3.out", onUpdate: () => (el.textContent = num(o.v, dec) + suf) }, 1.2);
    });
  }, [listo, esc]);

  useZona(ref, "hero", () => {
    if (!yaEntro.current) return;
    setCapa("ninguna");
    esc?.ir("mapa", "hero", 1.8);
    esc?.color("neutro");
    esc?.resaltar(-1);
  }, "top 55%", "bottom 35%");

  const ln = res.meta.ln_total;
  return (
    <section className="hero" id="inicio" ref={ref} data-beat aria-labelledby="hero-tit">
      <div className="hero-c">
        <p className="ceja">Inteligencia territorial · México 2009–2024</p>
        <h1 className="display hero-tit" id="hero-tit">
          <span className="mask">
            <span>Pulso</span>
          </span>
          <br />
          <span className="mask l2">
            <span>Electoral</span>
          </span>
        </h1>
        <p className="hero-desc">Cómo ha cambiado la participación ciudadana, sección por sección, a lo largo de seis elecciones federales.</p>
        <p className="hero-intro">
          Un promedio por estado o por elección esconde historias opuestas. Seguimos la trayectoria completa de cada sección electoral y encontramos
          siete formas distintas de moverse.
        </p>
        <div className="hero-cifras">
          <div>
            <b data-cuenta={res.meta.N}>{num(res.meta.N)}</b>
            <span>secciones electorales, cada punto del mapa</span>
          </div>
          <div>
            <b data-cuenta={ln / 1e6} data-dec="1" data-suf=" M">
              {millones(ln)}
            </b>
            <span>personas en su lista nominal de 2024</span>
          </div>
          <div>
            <b>6</b>
            <span>elecciones federales: 2009 a 2024</span>
          </div>
        </div>
        <div className="hero-ctas">
          <a className="btn" href="#problema" onClick={(e) => {
            e.preventDefault();
            document.getElementById("problema")?.scrollIntoView({ behavior: prefiereMenosMovimiento() ? "auto" : "smooth" });
          }}>
            Comenzar el recorrido
          </a>
          <a className="btn sec" href="#/explorar">
            Explorar los datos
          </a>
        </div>
      </div>
      <div className="hero-pie">
        <span>
          <span className="flecha">↓</span>&nbsp; Desliza<span className="presentar-tecla"> · o pulsa <b>P</b> para presentar</span>
        </span>
        <span className="hero-leyenda">Cada punto es una sección electoral real, en su ubicación. Datos: INE, conteos censales de participación.</span>
      </div>
    </section>
  );
}
