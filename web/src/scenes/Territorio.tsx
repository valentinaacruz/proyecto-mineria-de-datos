import { useRef } from "react";
import { ExploradorTerritorio } from "../components/ExploradorTerritorio";
import { useRevelar, palabras } from "../lib/motion";
import { useDatos } from "../data/DataContext";
import { num } from "../lib/format";

export function Territorio() {
  const { res } = useDatos();
  const ref = useRef<HTMLElement>(null);
  useRevelar(ref);
  return (
    <section className="escena oscuro" id="territorio" ref={ref} aria-labelledby="terr-tit" style={{ paddingBottom: 0, paddingLeft: 0, paddingRight: 0 }}>
      <div className="cab-escena" style={{ padding: "0 var(--pad)" }}>
        <div>
          <p className="ceja" data-rev>
            05 · Exploración territorial
          </p>
          <h2 className="h-escena" id="terr-tit" data-mask data-beat>
            {palabras("Cada sección en su lugar")}
          </h2>
        </div>
        <p className="lead" data-rev="1">
          {num(res.meta.N)} secciones y {num(res.municipios.length)} municipios. Busca tu sección, filtra perfiles y compara la mezcla de cada municipio.
        </p>
      </div>
      <ExploradorTerritorio />
    </section>
  );
}
