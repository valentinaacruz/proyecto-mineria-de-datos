import { useRef } from "react";
import { useDatos } from "../data/DataContext";
import { PERFILES } from "../lib/perfiles";
import { num, pct } from "../lib/format";
import { useRevelar, palabras } from "../lib/motion";

export function Hallazgos() {
  const { res } = useDatos();
  const ref = useRef<HTMLElement>(null);
  const ref2 = useRef<HTMLElement>(null);
  useRevelar(ref);
  useRevelar(ref2);
  const G = res.grupos;
  const suma = (ids: number[], k: "pct_ln" | "ln") => ids.reduce((a, i) => a + G[i][k], 0);
  const pierde = suma([0, 1, 2], "pct_ln"), pierdeLn = suma([0, 1, 2], "ln");
  const inter = suma([1, 2], "pct_ln"), pres = suma([3, 5], "pct_ln"), sube = suma([4, 6], "pct_ln");
  const ev = res.evaluacion;
  const menor = [...G].sort((a, b) => a.pct_ln - b.pct_ln)[0];
  const pe = (i: number) => pct(G[i].contexto.pct_pobreza_extrema, 1);

  const items = [
    {
      cifra: "7",
      t: "No hay un solo México electoral: hay siete trayectorias.",
      d: `Cada perfil reúne al menos ${pct(menor.pct_ln, 1)} de la lista nominal analizada (el menor: ${PERFILES[menor.id].nombre}). Ninguno es un nicho: todos tienen tamaño para una estrategia propia.`,
      c: "Los perfiles son regiones de un continuo: sirven para planear, no son categorías naturales con fronteras nítidas.",
    },
    {
      cifra: pct(pierde, 1),
      t: "de la lista nominal vive en secciones que pierden terreno frente al país.",
      d: `${num(pierdeLn / 1e6, 1)} millones de personas en tres perfiles con tendencia negativa: ${PERFILES[0].nombre}, y los dos de intermedias fuertes. Algunas aún votan por encima del promedio, pero cada elección se alejan un poco más.`,
      c: "Es la tendencia que define a esos perfiles, no una prueba independiente: al descontarla, el deterioro adicional es de alrededor de un punto o menos. El análisis no dice por qué ocurre.",
    },
    {
      cifra: pct(inter, 1),
      t: "vota relativamente más en las intermedias. Otro " + pct(pres, 1) + " se enciende en las presidenciales.",
      d: "El ciclo nacional no se vive igual en todas partes. Los dos perfiles de intermedias fuertes y los dos urbanos de presidenciales fuertes reaccionan en sentidos opuestos al mismo calendario electoral.",
      c: "En el trabajo previo con estos datos, el vaivén por sí solo resultó poco persistente por territorio; aquí describe a los perfiles junto con su tendencia.",
    },
    {
      cifra: pct(sube, 1),
      t: "está en perfiles en alza, donde el contexto tiene más carencias.",
      d: `Los dos perfiles que más subieron tienen ${pe(4)} y ${pe(6)} de población en pobreza extrema, frente a ${pe(5)}–${pe(2)} en los perfiles mayoritariamente urbanos.`,
      c: "Es una asociación ecológica de un solo corte (censo 2020): describe secciones, no personas, y no implica causa.",
    },
    {
      cifra: num(ev.T6.exactitud_balanceada_cv, 2),
      t: "El contexto acompaña a los perfiles, pero no los determina.",
      d: `Con 36 variables del censo y de pobreza, el árbol acierta ${pct(ev.T6.exactitud_balanceada_cv * 100, 0)} de forma balanceada en estados que no vio, frente a ${pct(ev.T6.azar_balanceado_1_sobre_k * 100, 0)} del azar. Saber cómo es una sección ayuda; no basta para saber cómo vota.`,
      c: `No alcanza el criterio T6 que fijó la fase 1 (${num(ev.T6.umbral_T6_texto_fase1_mayoritaria_mas_10pp, 3)}). Por eso la tipología se basa en la trayectoria del voto, no en el contexto.`,
    },
    {
      cifra: pct(ev.robustez.pct_LN["Núcleo"], 1),
      t: "de la lista nominal es núcleo: su perfil se confirma por dos caminos.",
      d: `Al repetir el modelo sin las ${num(ev.sensibilidad_sin_imputar.k7.secciones_con_imputacion)} secciones con datos estimados, la concordancia fue de ${num(ev.sensibilidad_sin_imputar.k7.ARI_entrega_vs_refit_sin_imputar, 3)} sobre 1 y ningún perfil cambió su peso más de 0.6 puntos.`,
      c: "El tamaño del núcleo depende del umbral de estabilidad (0.60, una propuesta del equipo); con 0.70 sería menor. Las secciones de frontera deben leerse con cautela.",
    },
  ];

  return (
    <>
      <section className="escena oscuro" id="hallazgos" ref={ref} aria-labelledby="hall-tit">
        <div className="cab-escena">
          <div>
            <p className="ceja" data-rev>
              07 · Hallazgos
            </p>
            <h2 className="h-escena" id="hall-tit" data-mask data-beat>
              {palabras("Lo que el promedio no muestra")}
            </h2>
          </div>
          <p className="lead" data-rev="1">
            Seis hallazgos, cada uno con su cifra y con su límite. Todo sale de los resultados de evaluación del proyecto.
          </p>
        </div>
        <div className="hallazgos">
          {items.map((h, i) => (
            <article className="hallazgo" key={i} data-beat>
              <span className="n">{String(i + 1).padStart(2, "0")}</span>
              <div className="cifra" data-rev>
                {h.cifra}
              </div>
              <div data-rev="1">
                <h3>{h.t}</h3>
                <p>{h.d}</p>
                <p className="cuidado">{h.c}</p>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="escena claro" ref={ref2} aria-labelledby="apl-tit">
        <div className="cab-escena">
          <div>
            <p className="ceja" data-rev>
              Aplicaciones
            </p>
            <h2 className="h-escena" id="apl-tit" data-mask data-beat>
              {palabras("Qué decisiones puede informar")}
            </h2>
          </div>
          <p className="lead" data-rev="1">
            Una tipología por sección permite planear según cómo se mueve cada lugar, no solo según cuánto vota. Estas son las decisiones que puede apoyar.
          </p>
        </div>
        <div className="usos">
          {[
            ["Focalizar por sección, no por estado", "La base sección → perfil permite dirigir la educación cívica a los lugares con cada patrón, incluso dentro de un mismo municipio."],
            ["Planear la intermedia de 2027", "Distinguir dónde la participación se apaga en intermedias de dónde se enciende permite calibrar recordatorios y mensajes para ese tipo de elección."],
            ["Priorizar el estudio de campo", "Los perfiles que pierden terreno señalan dónde conviene investigar las causas antes de intervenir: el análisis describe, no explica."],
            ["Darle a cada junta su mapa", "La composición municipal muestra la mezcla de perfiles de cada municipio, útil para las juntas locales y distritales."],
            ["Medir con honestidad", "Separar núcleo y frontera evita generalizar: una sección de frontera no debe tratarse como caso típico de su perfil."],
            ["Actualizar después de cada elección", "Con los conteos de 2027 se pueden repetir las fases de preparación a evaluación y ver si los perfiles se sostienen."],
          ].map(([t, d], i) => (
            <div className="uso" key={i} data-rev={i % 2}>
              <i className="rombo" />
              <div>
                <h4>{t}</h4>
                <p>{d}</p>
              </div>
            </div>
          ))}
        </div>

        <p className="ceja" style={{ marginTop: 56 }} data-rev>
          Estrategias propuestas para discutir
        </p>
        <div className="aplic" data-beat>
          {[
            { v: "Recuperar", ids: [0, 2, 1], q: pierde, d: "Reconectar a las secciones que se alejan: cercanía y mensajes sobre lo que se decide en lo local." },
            { v: "Activar", ids: [3, 5], q: pres, d: "Llevar a la intermedia a quien sí vota en presidenciales: recordatorios y explicar qué se elige en 2027." },
            { v: "Sostener", ids: [4, 6], q: sube, d: "Cuidar la participación que ya crece: casillas cercanas, buena logística y materiales en lenguas indígenas." },
          ].map((e, i) => (
            <div key={e.v} data-rev={i}>
              <p className="quien">
                {pct(e.q, 1)} de la lista nominal · {e.ids.length} perfiles
              </p>
              <h4>{e.v}</h4>
              <p>{e.d}</p>
              <div style={{ display: "flex", gap: 6, marginTop: 14 }}>
                {e.ids.map((g) => (
                  <i key={g} className="rombo" style={{ background: PERFILES[g].color }} title={PERFILES[g].nombre} />
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="nota" style={{ marginTop: 12 }}>
          Son propuestas de trabajo del equipo para discutir con quien diseña la promoción del voto. No se evaluaron: este análisis no demuestra que alguna funcione.
          La estrategia por perfil (criterio N2) sigue pendiente.
        </p>

        <div className="no-dice" data-rev>
          <h4>Lo que este análisis no dice</h4>
          <ul>
            <li>No explica por qué una sección vota como vota: las relaciones con el contexto son asociaciones.</li>
            <li>No describe personas: el perfil es de la sección, no de quien vive en ella.</li>
            <li>No evalúa campañas ni intervenciones, ni sirve para juzgar la calidad de una elección.</li>
            <li>Los nombres de los perfiles son de trabajo: todavía no pasan la prueba de nombre ciego.</li>
          </ul>
        </div>
      </section>
    </>
  );
}
