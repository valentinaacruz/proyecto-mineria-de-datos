import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { DataProvider } from "./data/DataContext";
import Recorrido from "./scenes/Recorrido";
import Explorar from "./explore/Explorar";
import { Nav } from "./components/Nav";

gsap.registerPlugin(ScrollTrigger);

export type Ruta = { vista: "recorrido" } | { vista: "explorar"; pestana: string };

function leerRuta(): Ruta {
  const h = window.location.hash.replace(/^#\/?/, "");
  if (h.startsWith("explorar")) return { vista: "explorar", pestana: h.split("/")[1] || "perfiles" };
  return { vista: "recorrido" };
}

export default function App() {
  const [ruta, setRuta] = useState<Ruta>(leerRuta);
  const [listo, setListo] = useState(false);
  const barra = useRef<HTMLElement>(null);

  useEffect(() => {
    const f = () => {
      const r = leerRuta();
      setRuta((prev) => {
        if (prev.vista !== r.vista) window.scrollTo(0, 0);
        return r;
      });
    };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);

  return (
    <>
      <a className="saltar" href="#contenido">
        Saltar al contenido
      </a>
      <div className={"cargador" + (listo ? " fuera" : "")} aria-hidden={listo}>
        <div className="cargador-c" role="status">
          <div className="cargador-rombo" />
          <span>Cargando 60,934 secciones</span>
          <div className="cargador-barra">
            <i ref={barra} style={{ transform: "scaleX(0)" }} />
          </div>
        </div>
      </div>
      <DataProvider
        onProgreso={(p) => {
          if (barra.current) barra.current.style.transform = `scaleX(${p})`;
        }}
        onListo={() => setTimeout(() => setListo(true), 250)}
      >
        <Nav ruta={ruta} />
        {ruta.vista === "recorrido" ? <Recorrido listo={listo} /> : <Explorar pestana={ruta.pestana} />}
      </DataProvider>
    </>
  );
}
