import { useEffect } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { StageProvider } from "../gl/Stage";
import { Hero } from "./Hero";
import { Problema } from "./Problema";
import { Evolucion } from "./Evolucion";
import { Perfiles } from "./Perfiles";
import { Territorio } from "./Territorio";
import { Relieve } from "./Relieve";
import { Explicacion } from "./Explicacion";
import { Hallazgos } from "./Hallazgos";
import { Metodologia } from "./Metodologia";
import { Pie } from "../components/Pie";
import { useDatos } from "../data/DataContext";

export default function Recorrido({ listo }: { listo: boolean }) {
  const { attr } = useDatos();
  // al cargar los atributos cambia la altura de algunos bloques: recalcular disparadores
  useEffect(() => {
    const t = setTimeout(() => ScrollTrigger.refresh(), 300);
    return () => clearTimeout(t);
  }, [attr]);
  // cualquier cambio de altura (fuentes, mapa, explorador) recalcula los disparadores
  useEffect(() => {
    let t = 0;
    let alto = document.body.scrollHeight;
    const ro = new ResizeObserver(() => {
      if (Math.abs(document.body.scrollHeight - alto) < 4) return;
      alto = document.body.scrollHeight;
      clearTimeout(t);
      t = window.setTimeout(() => ScrollTrigger.refresh(), 200);
    });
    ro.observe(document.body);
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, []);
  // en el teléfono la tarjeta de cada paso queda pegada abajo mientras se lee; cuando su paso termina
  // y sube hacia la gráfica (mitad superior), se desvanece para no taparla
  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add("(max-width: 820px)", () => {
      const sts = Array.from(document.querySelectorAll<HTMLElement>(".scrolly-pasos .paso")).map((paso) => {
        const card = paso.querySelector<HTMLElement>(".paso-c");
        return ScrollTrigger.create({
          trigger: paso,
          start: "top bottom",
          end: () => `bottom ${Math.round(window.innerHeight * 0.55 + (card?.offsetHeight ?? 0) + 14)}px`,
          onToggle: (s) => card?.classList.toggle("fuera", !s.isActive),
        });
      });
      return () => sts.forEach((s) => s.kill());
    });
    return () => mm.revert();
  }, []);
  return (
    <StageProvider>
      <main id="contenido">
        <Hero listo={listo} />
        <Problema />
        <Evolucion />
        <Perfiles />
        <Relieve />
        <Territorio />
        <Explicacion />
        <Hallazgos />
        <Metodologia />
      </main>
      <Pie />
    </StageProvider>
  );
}
