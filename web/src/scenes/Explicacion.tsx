import { useRef } from "react";
import { useDatos } from "../data/DataContext";
import { Arbol, ComparaContexto, Importancia } from "../components/Arbol";
import { useRevelar, palabras } from "../lib/motion";
import { num, pct } from "../lib/format";

export function Explicacion() {
  const { res } = useDatos();
  const ref = useRef<HTMLElement>(null);
  useRevelar(ref);
  const t6 = res.evaluacion.T6;
  const imp = res.arbol.importancia.pct_computadora;
  return (
    <section className="escena claro" id="explicacion" ref={ref} aria-labelledby="exp-tit">
      <div className="cab-escena">
        <div>
          <p className="ceja" data-rev>
            07 · ¿Qué acompaña a cada perfil?
          </p>
          <h2 className="h-escena" id="exp-tit" data-mask data-beat>
            {palabras("El contexto inclina, no decide")}
          </h2>
        </div>
        <p className="lead" data-rev="1">
          Entrenamos un árbol de decisión con {t6.n_variables_contexto} características del censo 2020 y de pobreza municipal para ver cuáles acompañan a cada perfil.
          Son asociaciones: no dicen por qué una sección vota como vota.
        </p>
      </div>

      <div className="explica-grid">
        <div data-rev>
          <p className="ceja">La señal más fuerte</p>
          <h3 className="h-bloque" style={{ marginBottom: 14 }}>
            Viviendas con computadora: {pct(imp * 100, 0)} de lo que separa el árbol
          </h3>
          <p style={{ color: "#4A4560", margin: "0 0 18px" }}>
            Le siguen la escolaridad, el ingreso y la pobreza extrema. El contexto se ordena en un gradiente socioeconómico: en un extremo, los dos perfiles urbanos de
            presidenciales fuertes; en el otro, los dos perfiles en alza y el de intermedias fuertes con brecha de género, los más rurales.
          </p>
          <Importancia />
          <p className="nota" style={{ marginTop: 10 }}>
            Importancia de cada variable en el árbol (reducción de impureza). Árbol CART de profundidad 4, con pesos balanceados por perfil.
          </p>

          <div className="precision" data-rev>
            <div>
              <b>{pct(t6.exactitud_balanceada_cv * 100, 0)}</b>
              <span>de aciertos (balanceados) en estados que el árbol no vio</span>
            </div>
            <div>
              <b>{pct(t6.azar_balanceado_1_sobre_k * 100, 0)}</b>
              <span>acertaría el azar con siete perfiles</span>
            </div>
            <div>
              <b>{pct(t6.clase_mayoritaria * 100, 0)}</b>
              <span>el perfil más común; el criterio pedía superarlo por 10 puntos</span>
            </div>
          </div>
          <p className="nota" style={{ marginTop: 14 }}>
            Validación cruzada agrupada por entidad (5 bloques). El resultado ({num(t6.exactitud_balanceada_cv, 3)}) supera al azar balanceado más 10 puntos (
            {num(t6.umbral_T6_balanceado_1_sobre_k_mas_10pp, 3)}) pero queda 1.2 puntos debajo del criterio literal de la fase 1 ({num(t6.umbral_T6_texto_fase1_mayoritaria_mas_10pp, 3)}).
            El equipo adoptó el criterio de la fase 1 como oficial: <b>T6 no se cumple</b>. La comparación con el azar se conserva como lectura complementaria.
          </p>
        </div>
        <div data-rev="1">
          <p className="ceja">Recorre el árbol</p>
          <h3 className="h-bloque" style={{ marginBottom: 14 }}>
            Cuatro preguntas sobre una sección
          </h3>
          <Arbol />
        </div>
      </div>

      <div className="ctxcomp" data-rev>
        <div className="cab-escena" style={{ marginBottom: 24 }}>
          <div>
            <p className="ceja">Compara</p>
            <h3 className="h-bloque">Los siete perfiles, variable por variable</h3>
          </div>
          <p className="lead" style={{ fontSize: 17 }}>
            Cambia de variable y observa cómo se reordenan. La línea punteada es el promedio de todas las secciones analizadas.
          </p>
        </div>
        <ComparaContexto />
      </div>
    </section>
  );
}
