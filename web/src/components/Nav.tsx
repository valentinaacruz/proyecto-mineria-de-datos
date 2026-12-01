import { useEffect, useRef, useState } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import type { Ruta } from "../App";

export const ESCENAS = [
  { id: "inicio", t: "Inicio" },
  { id: "problema", t: "El problema" },
  { id: "evolucion", t: "15 años" },
  { id: "perfiles", t: "Siete perfiles" },
  { id: "relieve", t: "Relieve 3D" },
  { id: "territorio", t: "Territorio" },
  { id: "explicacion", t: "Qué lo acompaña" },
  { id: "hallazgos", t: "Hallazgos" },
  { id: "metodologia", t: "Metodología" },
];

/** Siguiente/anterior «tiempo» del recorrido: elementos con [data-beat] en orden del documento. */
function irBeat(dir: 1 | -1) {
  const beats = Array.from(document.querySelectorAll<HTMLElement>("[data-beat]"));
  const y = window.scrollY;
  const off = (b: HTMLElement) => (b.classList.contains("paso") || b.id === "inicio" ? 0 : document.body.classList.contains("presentacion") ? 40 : 96);
  const tops = beats.map((b) => b.getBoundingClientRect().top + y - off(b));
  let destino: number | undefined;
  if (dir > 0) destino = tops.find((t) => t > y + 12);
  else destino = [...tops].reverse().find((t) => t < y - 12);
  if (destino === undefined) return;
  const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: destino, behavior: reducido ? "auto" : "smooth" });
}

export function Nav({ ruta }: { ruta: Ruta }) {
  const [activa, setActiva] = useState("inicio");
  const [claro, setClaro] = useState(false);
  const [presentando, setPresentando] = useState(false);
  const [beat, setBeat] = useState({ i: 0, n: 0 });
  const progreso = useRef<HTMLDivElement>(null);
  const enRecorrido = ruta.vista === "recorrido";

  // escena activa, fondo claro bajo la barra y barra de progreso
  useEffect(() => {
    if (!enRecorrido) return;
    const triggers: ScrollTrigger[] = [];
    const t = setTimeout(() => {
      ESCENAS.forEach((e) => {
        const el = document.getElementById(e.id);
        if (!el) return;
        triggers.push(
          ScrollTrigger.create({
            trigger: el,
            start: "top 45%",
            end: "bottom 45%",
            onToggle: (s) => s.isActive && setActiva(e.id),
          }),
        );
      });
      document.querySelectorAll<HTMLElement>(".claro").forEach((el) => {
        triggers.push(
          ScrollTrigger.create({
            trigger: el,
            start: "top 40px",
            end: "bottom 40px",
            onToggle: (s) => setClaro(s.isActive),
          }),
        );
      });
      triggers.push(
        ScrollTrigger.create({
          start: 0,
          end: "max",
          onUpdate: (s) => {
            if (progreso.current) progreso.current.style.transform = `scaleX(${s.progress})`;
            const beats = Array.from(document.querySelectorAll<HTMLElement>("[data-beat]"));
            const y = window.scrollY + 20;
            let i = 0;
            beats.forEach((b, j) => {
              if (b.getBoundingClientRect().top + window.scrollY <= y) i = j;
            });
            setBeat({ i: i + 1, n: beats.length });
          },
        }),
      );
    }, 600);
    return () => {
      clearTimeout(t);
      triggers.forEach((x) => x.kill());
    };
  }, [enRecorrido]);

  // modo presentación: teclado y clase en <body>
  useEffect(() => {
    document.body.classList.toggle("presentacion", presentando && enRecorrido);
    if (presentando) {
      const beats = Array.from(document.querySelectorAll<HTMLElement>("[data-beat]"));
      const y = window.scrollY + 20;
      const i = beats.filter((b) => b.getBoundingClientRect().top + window.scrollY <= y).length;
      setBeat({ i: Math.max(1, i), n: beats.length });
    }
    const tecla = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if (!enRecorrido) return;
      if (e.key === "p" || e.key === "P") {
        setPresentando((v) => !v);
        return;
      }
      if (!presentando) return;
      if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) {
        e.preventDefault();
        irBeat(1);
      } else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) {
        e.preventDefault();
        irBeat(-1);
      } else if (e.key === "Escape") {
        setPresentando(false);
      } else if (e.key === "f" || e.key === "F") {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen?.();
      }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [presentando, enRecorrido]);

  const ir = (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    const reducido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY, behavior: reducido ? "auto" : "smooth" });
  };

  return (
    <>
      {enRecorrido && <div className="progreso" ref={progreso} aria-hidden="true" />}
      <header className={"nav" + (claro && enRecorrido ? " sobre-claro" : "") + (enRecorrido ? "" : " solida")}>
        <a className="nav-marca" href="#/" aria-label="Pulso Electoral, inicio" onClick={() => enRecorrido && ir("inicio")}>
          <span className="rombo" aria-hidden="true" />
          <span>PULSO ELECTORAL</span>
        </a>
        {enRecorrido && (
          <nav aria-label="Escenas">
            <ul className="nav-escenas">
              {ESCENAS.map((e, i) => (
                <li key={e.id}>
                  <button className={activa === e.id ? "activa" : ""} onClick={() => ir(e.id)} aria-current={activa === e.id ? "step" : undefined}>
                    <span className="n">{String(i + 1).padStart(2, "0")}</span>
                    <span className="t">{e.t}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="nav-modos">
          {enRecorrido && (
            <button className="presentar" onClick={() => setPresentando(true)} title="Modo presentación (tecla P)">
              Presentar
            </button>
          )}
          <a href="#/" className={enRecorrido ? "on" : ""} aria-current={enRecorrido ? "page" : undefined}>
            Recorrido
          </a>
          <a href="#/explorar" className={!enRecorrido ? "on" : ""} aria-current={!enRecorrido ? "page" : undefined}>
            Explorar
          </a>
        </div>
      </header>
      {presentando && enRecorrido && (
        <div className="hud" role="toolbar" aria-label="Controles de presentación">
          <span>
            {String(beat.i).padStart(2, "0")} / {String(beat.n).padStart(2, "0")}
          </span>
          <button onClick={() => irBeat(-1)} aria-label="Anterior">
            ←
          </button>
          <button onClick={() => irBeat(1)} aria-label="Siguiente">
            →
          </button>
          <button onClick={() => setPresentando(false)} aria-label="Salir del modo presentación" title="Esc">
            ✕
          </button>
        </div>
      )}
    </>
  );
}
