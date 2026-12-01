import { useEffect, type RefObject } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { prefiereMenosMovimiento } from "./format";

/** Revela con un ligero ascenso los hijos [data-rev] de un contenedor al entrar en pantalla. */
export function useRevelar(ref: RefObject<HTMLElement>, deps: unknown[] = []) {
  useEffect(() => {
    if (!ref.current || prefiereMenosMovimiento()) return;
    const els = Array.from(ref.current.querySelectorAll<HTMLElement>("[data-rev]"));
    const ctx = gsap.context(() => {
      els.forEach((el) => {
        gsap.from(el, {
          y: 28,
          opacity: 0,
          duration: 0.9,
          ease: "expo.out",
          delay: Number(el.dataset.rev || 0) * 0.08,
          scrollTrigger: { trigger: el, start: "top 88%", once: true },
        });
      });
      // títulos con máscara: cada palabra sube desde abajo
      ref.current!.querySelectorAll<HTMLElement>("[data-mask]").forEach((el) => {
        gsap.from(el.querySelectorAll(".mask > span"), {
          yPercent: 110,
          duration: 1,
          ease: "expo.out",
          stagger: 0.06,
          scrollTrigger: { trigger: el, start: "top 85%", once: true },
        });
      });
      // barras que crecen desde su origen
      ref.current!.querySelectorAll<HTMLElement>("[data-crece]").forEach((el) => {
        gsap.from(el, {
          scaleX: 0,
          duration: 1.1,
          ease: "expo.out",
          delay: Number(el.dataset.crece || 0) * 0.06,
          scrollTrigger: { trigger: el, start: "top 92%", once: true },
        });
      });
    }, ref);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/** Divide un texto en palabras con máscara para animarlas. */
export function palabras(texto: string) {
  return texto.split(" ").map((p, i, arr) => (
    <span className="mask" key={i}>
      <span>
        {p}
        {i < arr.length - 1 ? " " : ""}
      </span>
    </span>
  ));
}

export function refrescarScroll() {
  requestAnimationFrame(() => ScrollTrigger.refresh());
}
