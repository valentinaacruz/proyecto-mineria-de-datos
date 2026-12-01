import { useRef } from "react";
import { useDatos } from "../data/DataContext";
import { useStage, usePasos, useZona } from "../gl/Stage";
import { ExploradorPerfiles } from "../components/ExploradorPerfiles";
import { num, pct } from "../lib/format";
import { useRevelar, palabras } from "../lib/motion";

export function Perfiles() {
  const { res } = useDatos();
  const { esc, setCapa } = useStage();
  const ref = useRef<HTMLElement>(null);
  const exp = useRef<HTMLElement>(null);
  const actual = useRef(0);
  const ev = res.evaluacion;
  const nucleo = ev.robustez.pct_LN["Núcleo"];

  const aplicar = (i: number) => {
    actual.current = i;
    if (!esc) return;
    esc.resaltar(-1);
    if (i === 0) {
      setCapa("ninguna");
      esc.ir("mapa", "derecha", 1.6);
      esc.color("perfil", 1.4);
    } else if (i === 1) {
      setCapa(esc.attrListo ? "forma" : "ninguna");
      esc.color("perfil", 0.6);
      esc.ir(esc.attrListo ? "forma" : "mapa", "derecha", 2.4);
    } else if (i === 2) {
      setCapa(esc.attrListo ? "constelacion" : "ninguna");
      esc.color("perfil", 0.6);
      esc.ir(esc.attrListo ? "constelacion" : "mapa", "derecha", 2.6);
    } else {
      setCapa("ninguna");
      esc.color("perfil", 0.6);
      esc.ir("mapa", "derecha", 2.4);
    }
  };
  usePasos(ref, aplicar, [esc, esc?.attrListo]);
  useZona(ref, "perfiles", () => aplicar(actual.current));
  useRevelar(exp);

  return (
    <>
      <section className="scrolly" id="perfiles" ref={ref} aria-label="Los siete perfiles">
        <div className="scrolly-fijo" />
        <div className="scrolly-pasos">
          <div className="paso" data-beat>
            <div className="paso-c">
              <p className="ceja">04 · Los siete perfiles</p>
              <p className="grande">Siete formas de moverse.</p>
              <p className="sub">
                Agrupamos las {num(res.meta.N)} trayectorias por su forma: tendencia, vaivén entre presidenciales e intermedias, volatilidad y brechas de edad y
                género. El resultado son siete perfiles; cada color es uno.
              </p>
            </div>
          </div>
          <div className="paso" data-beat>
            <div className="paso-c">
              <p className="grande">No son islas: es un continuo.</p>
              <p className="sub">
                Aquí cada sección se ubica por su vaivén y su tendencia. Los colores se mezclan en los bordes: los perfiles son regiones de un continuo, no
                categorías naturales.
              </p>
              <p className="sub">
                Hay más estructura que en datos simulados sin grupos (silueta {num(ev.tipologia_base.T1_silueta, 3)} frente a {num(ev.tipologia_base.T1_p95_nulo, 3)}),
                pero las fronteras dependen del método: cuatro algoritmos coinciden poco entre sí (concordancia media {num(ev.T7_por_k["7"].ARI_medio, 2)}).
              </p>
            </div>
          </div>
          <div className="paso" data-beat>
            <div className="paso-c">
              <p className="grande">Un núcleo firme y una frontera.</p>
              <p className="sub">
                Cada disco es un perfil; su tamaño, el número de secciones. Al centro están las secciones del núcleo: el modelo y el consenso de métodos coinciden
                en su perfil ({pct(nucleo, 1)} de la lista nominal). En el borde, las que están entre dos perfiles.
              </p>
              <p className="nota">La cifra de cada disco es su parte de la lista nominal analizada.</p>
            </div>
          </div>
          <div className="paso" data-beat>
            <div className="paso-c">
              <p className="grande">Y cada perfil tiene su geografía.</p>
              <p className="sub">Los perfiles no se reparten al azar por el país. Abajo puedes recorrerlos uno por uno.</p>
            </div>
          </div>
        </div>
      </section>
      <section className="escena oscuro" ref={exp} id="perfiles-explorar" aria-labelledby="perf-tit">
        <div className="cab-escena">
          <div>
            <p className="ceja" data-rev>
              Explorador de perfiles
            </p>
            <h2 className="h-escena" id="perf-tit" data-mask data-beat>
              {palabras("Elige un perfil")}
            </h2>
          </div>
          <p className="lead" data-rev="1">
            Su trayectoria, la forma que lo define, el contexto de sus secciones y dónde está. Los nombres describen el rasgo dominante; son de trabajo.
          </p>
        </div>
        <div data-rev="2">
          <ExploradorPerfiles />
        </div>
      </section>
    </>
  );
}
