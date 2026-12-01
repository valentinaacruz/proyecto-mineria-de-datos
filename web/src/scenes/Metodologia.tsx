import { useRef } from "react";
import { useDatos } from "../data/DataContext";
import { PERFILES } from "../lib/perfiles";
import { num, pct } from "../lib/format";
import { useRevelar, palabras } from "../lib/motion";

const MODELOS: Record<string, { n: string; d: string }> = {
  k_means_dtw: { n: "K-means con DTW", d: "Trayectoria centrada, distancia con alineación temporal" },
  k_means_forma_sin_nivel: { n: "K-means, forma sin nivel", d: "Cinco variables de forma, sin el nivel (base)" },
  mezcla_gaussiana_forma: { n: "Mezcla gaussiana", d: "Grupos probabilísticos sobre la forma" },
  ward_forma: { n: "Jerárquico de Ward", d: "Aglomerativo sobre la forma" },
  ensamble_coasociacion: { n: "Ensamble de coasociación", d: "Consenso de los cuatro; capa de robustez" },
};

export function Metodologia({ compacto = false }: { compacto?: boolean }) {
  const { res } = useDatos();
  const ref = useRef<HTMLElement>(null);
  useRevelar(ref);
  const ev = res.evaluacion;
  const tb = ev.tipologia_base;
  const cas = res.cascada;
  const modelos = Object.keys(MODELOS).map((m) => {
    const filas = res.umbrales_modelos.filter((f) => f.modelo === m);
    const ok = filas.filter((f) => f.T1 && f.T2 && f.T4 && f.T5).map((f) => f.k);
    const t3 = filas.filter((f) => f.T3_v3_regiones).map((f) => f.k);
    const ke = filas[0]?.k_elegido;
    return { m, ok, t3, ke };
  });
  const rob = ev.robustez;
  const crit = [
    ["T1", "Hay estructura más allá de un continuo", `Silueta ${num(tb.T1_silueta, 3)} vs. ${num(tb.T1_p95_nulo, 3)} (percentil 95 de datos sin grupos)`, true],
    ["T2", "Estabilidad al remuestrear municipios", `ARI ${num(tb.T2_ARI_medio, 2)} (mínimo 0.60)`, true],
    ["T3", "Validez temporal (2009–2018 → 2021 y 2024)", `R² ${num(tb.T3_R2_medio, 3)}: no supera a las regiones. Esperable sin el nivel`, false],
    ["T4", "Tamaño útil de cada grupo", `Grupo menor ${pct(tb.T4_min_pct_LN, 1)} de la lista nominal (mínimo 5%)`, true],
    ["T5", "No es un artefacto del tamaño", `η² ${num(tb.T5_eta2_logLN, 3)} (máximo 0.10)`, true],
    ["T6", "Árbol explicativo con contexto", `Exactitud balanceada ${num(ev.T6.exactitud_balanceada_cv, 3)} contra ${num(ev.T6.umbral_T6_texto_fase1_mayoritaria_mas_10pp, 3)} que pide la fase 1 (criterio oficial). Frente al azar balanceado (${num(ev.T6.umbral_T6_balanceado_1_sobre_k_mas_10pp, 3)}) sí se cumpliría`, false],
    ["T7", "Concordancia entre algoritmos", `ARI medio ${num(ev.T7_por_k["7"].ARI_medio, 2)} con k = 7: menor que 0.3, las conclusiones se apoyan en las variables de forma`, null],
  ] as const;

  const lim = [
    ["Los perfiles se describen con los mismos datos que los forman.", " No hay validación externa; la única prueba temporal (T3) no se cumple."],
    ["Las relaciones con el contexto son ecológicas y de un solo corte (2020).", " Describen secciones, no personas, y no implican causa."],
    ["Siete o seis perfiles.", ` La regla fijada de antemano elige k = 7: su ventaja en validez temporal se sostiene en el 88% de las réplicas, aunque es el k menos estable de los cuatro (ARI ${num(tb.T2_ARI_medio, 2)}). k = 6 queda como sensibilidad.`],
    ["El núcleo usa una regla de mayoría (0.5).", ` La mayoría ponderada de los modelos debe agrupar a la sección igual; con 0.50, 0.60 y 0.70 hay acuerdo en el ${pct(rob.sensibilidad_umbral_ensamble["0.50"].pct_LN, 0)}, ${pct(rob.sensibilidad_umbral_ensamble["0.60"].pct_LN, 0)} y ${pct(rob.sensibilidad_umbral_ensamble["0.70"].pct_LN, 0)} de la lista nominal. Lo que más distingue a las secciones robustas es la frontera del K-means.`],
    ["El árbol explicativo no alcanza el criterio T6.", " Queda 1.2 puntos debajo de lo que pedía la fase 1: el contexto caracteriza los perfiles, no los predice."],
    ["Nombres provisionales.", " No pasaron la prueba de nombre ciego (N3) ni tienen estrategia evaluada (N2)."],
    ["Componente geográfico fuerte.", " Algunos perfiles se concentran en pocas entidades; el contexto y la región van juntos."],
    ["La lista nominal incluye a personas que ya no viven en la sección.", " Eso infla la abstención donde hay emigración; es un sesgo conocido que estos datos no corrigen."],
    ["Las secciones creadas en 2024 y las muy pequeñas quedan fuera.", ` El universo cubre ${pct(cas[cas.length - 1].pct_ln, 1)} de la lista nominal de 2024.`],
  ];

  return (
    <section className={"escena oscuro-2 metodo"} id={compacto ? undefined : "metodologia"} ref={ref} aria-labelledby="met-tit">
      {!compacto && (
        <div className="cab-escena">
          <div>
            <p className="ceja" data-rev>
              09 · Metodología y transparencia
            </p>
            <h2 className="h-escena" id="met-tit" data-mask data-beat>
              {palabras("Cómo llegamos aquí")}
            </h2>
          </div>
          <p className="lead" data-rev="1">
            Datos públicos, criterios fijados antes de ver los resultados y cada límite a la vista. Todas las cifras de este sitio se regeneran desde el repositorio.
          </p>
        </div>
      )}

      <div className="flujo" data-rev>
        {[
          ["Datos", "Conteos censales del INE 2009–2024, censo 2020 por sección (ECEG) y pobreza municipal del CONEVAL."],
          ["Universo", `${num(cas[0].secciones)} secciones → ${num(res.meta.N)} con historia suficiente y lista nominal ≥ 200.`],
          ["Forma", "Participación relativa al país; tendencia, vaivén, volatilidad y brechas de edad y género. El nivel queda fuera."],
          ["Modelos", "Cuatro algoritmos con las mismas entradas y la misma evaluación, más un ensamble como capa de robustez."],
          ["Evaluación", "Criterios T1–T7 fijados de antemano, prueba sin datos imputados, hipótesis y robustez por sección."],
        ].map(([t, d], i) => (
          <div key={t}>
            <span className="n">{String(i + 1).padStart(2, "0")}</span>
            <h4>{t}</h4>
            <p>{d}</p>
          </div>
        ))}
      </div>

      <div className="metodo-grid">
        <div data-rev>
          <h3>Del total al universo analizado</h3>
          {cas.map((c, i) => (
            <div className={"cascada-fila" + (i === cas.length - 1 ? " final" : "")} key={i}>
              <span>{c.criterio}</span>
              <span>
                <i className="cascada-barra" data-crece={i} style={{ display: "block", width: `${(c.secciones / cas[0].secciones) * 100}%` }} />
              </span>
              <span className="v">{num(c.secciones)}</span>
            </div>
          ))}
          <p className="nota">
            {pct(cas[cas.length - 1].pct_ln, 1)} de la lista nominal de 2024 ({num(cas[cas.length - 1].ln_millones, 1)} millones). 7,884 secciones tienen una elección
            estimada con un modelo sección + municipio × elección (error de 4.3 puntos al predecir valores conocidos).
          </p>
        </div>

        <div data-rev="1">
          <h3>Criterios de la tipología base (K-means, k = 7)</h3>
          <div className="tabla-scroll">
            <table className="tabla">
              <thead>
                <tr>
                  <th></th>
                  <th>Pregunta</th>
                  <th>Resultado</th>
                  <th>¿Cumple?</th>
                </tr>
              </thead>
              <tbody>
                {crit.map(([k, q, r, ok]) => (
                  <tr key={k}>
                    <td className="mono">{k}</td>
                    <td>{q}</td>
                    <td>{r}</td>
                    <td className={ok === true ? "ok" : ok === false ? "no" : ""}>{ok === true ? "Sí" : ok === false ? "No" : "Se reporta"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div data-rev>
          <h3>Modelos comparados</h3>
          <div className="tabla-scroll">
            <table className="tabla">
              <thead>
                <tr>
                  <th>Modelo</th>
                  <th>k propuesto</th>
                  <th>k que cumplen T1, T2, T4 y T5</th>
                </tr>
              </thead>
              <tbody>
                {modelos.map((m) => (
                  <tr key={m.m}>
                    <td>
                      <b>{MODELOS[m.m].n}</b>
                      <br />
                      <span className="nota">{MODELOS[m.m].d}</span>
                    </td>
                    <td className="num">{m.ke ?? "—"}</td>
                    <td className="num">{m.ok.length ? m.ok.join(", ") : "ninguno"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="nota">
            Ninguna combinación de modelo y k (0 de 20) cumple los cinco criterios T1–T5: T3 es el que nadie cumple junto con los demás. La tipología base es la que
            recomendó el ensamble y eligió la regla fijada en la fase 1.
          </p>
        </div>

        <div data-rev="1">
          <h3>Robustez por sección</h3>
          <table className="tabla">
            <thead>
              <tr>
                <th>Clase</th>
                <th style={{ textAlign: "right" }}>Secciones</th>
                <th style={{ textAlign: "right" }}>Lista nominal</th>
              </tr>
            </thead>
            <tbody>
              {["Núcleo", "Estable solo en el ensamble", "Estable solo en K-means", "Frontera"].map((k) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td className="num">{pct(rob.pct_secciones[k], 1)}</td>
                  <td className="num">{pct(rob.pct_LN[k], 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="nota">
            Sin las secciones imputadas, el modelo se reproduce con ARI {num(ev.sensibilidad_sin_imputar.k7.ARI_entrega_vs_refit_sin_imputar, 3)} (piso de ruido{" "}
            {num(ev.sensibilidad_sin_imputar.k7.ARI_piso_de_ruido_dos_semillas_sin_imputar, 3)}); los centroides se mueven a lo más{" "}
            {num(ev.sensibilidad_sin_imputar.k7.desplazamiento_maximo_centroide_DE, 2)} desviaciones estándar.
          </p>
        </div>

        <div data-rev>
          <h3>Límites del estudio</h3>
          <ol className="lim">
            {lim.map(([b, t], i) => (
              <li key={i}>
                <b>{b}</b>
                {t}
              </li>
            ))}
          </ol>
        </div>

        <div data-rev="1">
          <h3>Hipótesis puestas a prueba</h3>
          <table className="tabla">
            <tbody>
              <tr>
                <td className="mono">H1</td>
                <td>Un perfil estable de participación alta y constante</td>
                <td className="no">No se sostiene</td>
              </tr>
              <tr>
                <td className="mono">H4</td>
                <td>Un perfil estable de abstención crónica</td>
                <td className="no">No se sostiene</td>
              </tr>
              <tr>
                <td className="mono">H5</td>
                <td>Deterioro más allá de la regresión a la media</td>
                <td>Se sostiene: en los tres perfiles que pierden terreno, sobre todo en el de descenso sostenido, aunque casi todo es su tendencia</td>
              </tr>
            </tbody>
          </table>
          <p className="nota">
            Operacionalizaciones propuestas por el equipo y validadas después de la primera evaluación: H5 exige que la sobrerrepresentación en el peor quintil sea significativa y, sin la tendencia, que la participación realmente haya caído. Más allá de la tendencia, el deterioro adicional se ubica en {res.evaluacion.hipotesis.H5_grupos_sin_tendencia.map((g: number) => PERFILES[g].nombre).join(" y ")}, con efectos de alrededor de 1 punto. H1 y H4 existen como rasgos de nivel, no como perfiles estables.
          </p>

          <h3 style={{ marginTop: 36 }}>Fuentes y reproducibilidad</h3>
          <ul className="lim" style={{ listStyle: "none" }}>
            <li>INE, Conteos Censales de Participación Ciudadana 2009–2024 (DECEyEC).</li>
            <li>INE-INEGI, Estadísticas Censales a Escalas Geoelectorales 2020.</li>
            <li>CONEVAL, medición de la pobreza municipal 2020.</li>
            <li>INE, marco geoelectoral (cartografía seccional, corte 2021).</li>
            <li>
              Resultados: rama <span className="mono">{res.meta.repo_rama.replace("origin/", "")}</span> @ <span className="mono">{res.meta.commit}</span> · semilla{" "}
              {res.meta.semilla}. El árbol del sitio se re-ajustó con los mismos parámetros y reproduce exactamente las reglas publicadas.
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}
