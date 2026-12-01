import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Escenario, webglDisponible } from "./Escenario";
import { Escenario2D } from "./Escenario2D";
import { useDatos } from "../data/DataContext";
import { prefiereMenosMovimiento } from "../lib/format";

export type IEscenario = Pick<Escenario, "ir" | "color" | "anio" | "resaltar" | "setVisible" | "centrosConstelacion" | "aPantalla" | "setAttr" | "dispose" | "attrListo" | "onResize">;
export type Capa = "ninguna" | "forma" | "constelacion";

interface StageCtx {
  esc: IEscenario | null;
  setZona: (id: string, activa: boolean) => void;
  setCapa: (c: Capa) => void;
  version: number;
}
const Ctx = createContext<StageCtx | null>(null);
export const useStage = () => useContext(Ctx)!;

export function StageProvider({ children }: { children: ReactNode }) {
  const { geo, attr } = useDatos();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [esc, setEsc] = useState<IEscenario | null>(null);
  const zonas = useRef(new Set<string>());
  const [visible, setVisible] = useState(false);
  const [capa, setCapa] = useState<Capa>("ninguna");
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!canvas.current) return;
    const e: IEscenario = webglDisponible()
      ? new Escenario(canvas.current, geo, prefiereMenosMovimiento())
      : (new Escenario2D(canvas.current, geo) as unknown as IEscenario);
    e.onResize = () => setVersion((v) => v + 1);
    setEsc(e);
    return () => e.dispose();
  }, [geo]);

  useEffect(() => {
    if (esc && attr && !esc.attrListo) {
      esc.setAttr(attr);
      setVersion((v) => v + 1);
    }
  }, [esc, attr]);

  const setZona = useCallback(
    (id: string, activa: boolean) => {
      if (activa) zonas.current.add(id);
      else zonas.current.delete(id);
      const v = zonas.current.size > 0;
      setVisible(v);
      esc?.setVisible(v);
    },
    [esc],
  );

  return (
    <Ctx.Provider value={{ esc, setZona, setCapa, version }}>
      <div className={"escenario" + (visible ? " visible" : "")} aria-hidden="true">
        <canvas ref={canvas} />
      </div>
      <CapaEtiquetas esc={esc} capa={visible ? capa : "ninguna"} version={version} />
      {children}
    </Ctx.Provider>
  );
}

import { PERFILES } from "../lib/perfiles";
import { pct } from "../lib/format";

function CapaEtiquetas({ esc, capa, version }: { esc: IEscenario | null; capa: Capa; version: number }) {
  const { res } = useDatos();
  if (!esc || !esc.attrListo) return <div className="capa-etiquetas" />;
  if (capa === "constelacion") {
    const centros = esc.centrosConstelacion("derecha");
    return (
      <div className="capa-etiquetas visible" data-v={version}>
        {centros.map((c) => {
          const p = PERFILES[c.g];
          const movil = window.innerWidth < 820;
          const arriba = movil ? c.y < window.innerHeight * 0.26 : c.y < window.innerHeight * 0.48;
          return (
            <div
              key={c.g}
              className="et-const"
              style={movil ? { left: c.x, top: c.y - 9, width: 60 } : { left: c.x, top: arriba ? c.y - c.r - 46 : c.y + c.r + 8 }}
            >
              <b style={movil ? { fontSize: 13 } : undefined}>{pct(res.grupos[c.g].pct_ln, 0)}</b>
              {!movil && p.nombre}
            </div>
          );
        })}
      </div>
    );
  }
  if (capa === "forma") {
    const L = 3.2;
    const a = esc.aPantalla("forma", "derecha", -L, 0);
    const b = esc.aPantalla("forma", "derecha", L, 0);
    const c = esc.aPantalla("forma", "derecha", 0, -L);
    const d = esc.aPantalla("forma", "derecha", 0, L);
    return (
      <div className="capa-etiquetas visible" data-v={version}>
        <div className="linea-eje" style={{ left: a.x, top: a.y, width: b.x - a.x, height: 1 }} />
        <div className="linea-eje" style={{ left: c.x, top: c.y, width: 1, height: d.y - c.y }} />
        <div className="eje-forma" style={{ left: b.x - 4, top: b.y + 8, transform: "translateX(-100%)" }}>
          {window.innerWidth < 820 ? "Presid. →" : "Presidenciales más fuertes →"}
        </div>
        <div className="eje-forma" style={{ left: a.x + 4, top: a.y + 8 }}>
          {window.innerWidth < 820 ? "← Interm." : "← Intermedias más fuertes"}
        </div>
        <div className="eje-forma" style={{ left: c.x + 10, top: c.y + 2 }}>
          ↑ Gana terreno
        </div>
        <div className="eje-forma" style={{ left: d.x + 10, top: d.y - 18 }}>
          ↓ Pierde terreno
        </div>
      </div>
    );
  }
  return <div className="capa-etiquetas" />;
}

/** Marca una sección del recorrido como zona que muestra el escenario. */
export function useZona(ref: RefObject<HTMLElement>, id: string, alEntrar?: () => void, start = "top 55%", end = "bottom 45%") {
  const { setZona, esc } = useStage();
  const cb = useRef(alEntrar);
  cb.current = alEntrar;
  useEffect(() => {
    if (!ref.current || !esc) return;
    const st = ScrollTrigger.create({
      trigger: ref.current,
      start,
      end,
      onToggle: (s) => {
        setZona(id, s.isActive);
        if (s.isActive) cb.current?.();
      },
    });
    return () => {
      st.kill();
      setZona(id, false);
    };
  }, [esc, setZona, id, start, end]);
}

/** Llama a onPaso(i) cuando el paso i del scrollytelling pasa por el centro de la pantalla. */
export function usePasos(ref: RefObject<HTMLElement>, onPaso: (i: number) => void, deps: unknown[] = []) {
  const cb = useRef(onPaso);
  cb.current = onPaso;
  useEffect(() => {
    if (!ref.current) return;
    const pasos = Array.from(ref.current.querySelectorAll<HTMLElement>(".paso"));
    // en el teléfono la tarjeta entra desde abajo: el paso se activa en cuanto la tarjeta asoma
    const linea = window.matchMedia("(max-width: 820px)").matches ? "72%" : "60%";
    const sts = pasos.map((p, i) =>
      ScrollTrigger.create({
        trigger: p,
        start: "top " + linea,
        end: "bottom " + linea,
        onToggle: (s) => s.isActive && cb.current(i),
      }),
    );
    return () => sts.forEach((s) => s.kill());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
