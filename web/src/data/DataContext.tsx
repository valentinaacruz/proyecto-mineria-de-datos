import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { cargarAttr, cargarGeo, cargarMapa, cargarResumen, type Poligono } from "./load";
import type { Attr, Geo, Resumen } from "./types";

interface Datos {
  res: Resumen;
  geo: Geo;
  attr: Attr | null;
}

const Ctx = createContext<Datos | null>(null);

export function useDatos(): Datos {
  const d = useContext(Ctx);
  if (!d) throw new Error("useDatos fuera de DataProvider");
  return d;
}

export function useMapa() {
  const [m, setM] = useState<{ municipios: Poligono[]; estados: Poligono[] } | null>(null);
  useEffect(() => {
    let vivo = true;
    cargarMapa().then((x) => vivo && setM(x));
    return () => {
      vivo = false;
    };
  }, []);
  return m;
}

export function DataProvider({ children, onProgreso, onListo }: {
  children: ReactNode;
  onProgreso: (p: number) => void;
  onListo: () => void;
}) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    Promise.all([cargarResumen(), cargarGeo((c, t) => onProgreso(c / t))])
      .then(([res, geo]) => {
        if (!vivo) return;
        setDatos({ res, geo, attr: null });
        onListo();
        // atributos por sección en segundo plano (trayectorias, robustez, búsqueda)
        cargarAttr().then((attr) => vivo && setDatos((d) => (d ? { ...d, attr } : d)));
        // la geometría municipal se pide temprano para que el explorador abra sin espera
        cargarMapa();
      })
      .catch((e) => setError(String(e)));
    return () => {
      vivo = false;
    };
  }, []);

  if (error)
    return (
      <div style={{ padding: 40 }}>
        <p className="ceja">Error de carga</p>
        <p>{error}</p>
      </div>
    );
  if (!datos) return null;
  return <Ctx.Provider value={datos}>{children}</Ctx.Provider>;
}
