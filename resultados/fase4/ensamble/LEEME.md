# Ensamble de la fase 4: coasociación ponderada (Leonardo)

Este es el ensamble del equipo que la fase 3 (§6.1 y §6.5) dejó a cargo de Leonardo. Se regenera con `uv run src/fase4/ensamble_coasociacion.py`. El método completo está explicado al inicio del script y las advertencias quedaron en `ficha.json`.

## Resumen

- **Qué es.** Es un consenso de los modelos del equipo que cumplen T2 y T4. Mide qué tan seguido dos secciones quedan en el mismo grupo en los distintos modelos (matriz de coasociación) y agrupa esa matriz.
- **Resultado.** Ningún k cumple a la vez T2 y T4, así que el consenso no tiene k elegido. Una variante (el consenso por one-hot) arregla el tamaño de los grupos, pero sigue sin ser estable.
- **Recomendación.** La tipología base del proyecto es el K-means sobre la forma sin nivel, que cumple T1, T2, T4 y T5 en todos los k. El ensamble se usa como **capa de robustez**: dice qué secciones son núcleo para cualquier algoritmo y cuáles son frontera.

## 1. Por qué se presenta este ensamble

Hay dos versiones del ensamble: esta y la de Julián (`feat/ensamble_v1_julian`, carpeta `ensamble_v1_julian/`). Se presenta esta como la del equipo por cuatro razones:

1. **Es la que describe la fase 3 (§6.5).** Combina las particiones completas de los miembros y evalúa el consenso aplicándolo en cada réplica (`boot_k*_r*`) y en la ventana (`ventana_k*`).
2. **Su T2 se puede comparar con el de los modelos.** Es la misma prueba que pasó cada miembro: el consenso de cada réplica bootstrap contra el consenso completo. Así, «cumple» o «no cumple» significan lo mismo para todos.
3. **Es reproducible.** Dos corridas completas dieron archivos idénticos. La coasociación tiene muchos empates; se redondea a 10 decimales antes del enlace para que los empates se rompan igual en cualquier máquina.
4. **Está verificada desde varios ángulos.** Tiene un consenso alternativo (one-hot), la prueba de quitar un modelo a la vez, la sensibilidad con las 16 particiones y la concordancia con cada modelo y con el ensamble de Julián.

Se presenta aunque no cumpla los criterios. **Su valor está en que la evaluación es honesta y comparable**, y su resultado es informativo: combinar modelos que coinciden poco no produce una tipología más estable que el mejor de ellos.

## 2. Cómo se construyó

### 2.1 Miembros y pesos

Entran las particiones (modelo, k) que cumplen T2 y T4 en la evaluación común. Se leen de cada `metricas.csv`, sin recalcular nada (`miembros.csv`).

| Modelo | Entrada | k que entran | Peso de cada partición | Peso del modelo |
|---|---|---|---|---|
| K-means DTW (Abraham) | trayectoria centrada | 4 | 0.333 | 1/3 |
| K-means forma sin nivel (Leonardo) | forma sin nivel | 4, 5, 6, 7 | 0.083 | 1/3 |
| Mezcla gaussiana (Valentina) | forma | 5, 6 | 0.167 | 1/3 |
| Ward (Julián) | forma | — | — | fuera: no cumple T2 en ningún k |

- **Peso igual por modelo**, repartido entre sus particiones. Así el K-means, que aporta cuatro k, no domina por número.
- **No se pondera por T3**, porque T3 favorece a los modelos que agrupan por nivel (fase 3 §7.6).

### 2.2 Pasos

1. **Matriz de coasociación.** Se calcula sobre la muestra fija de 8,000 secciones (`modelado.muestra`). Para cada par se suman los pesos de las particiones que lo ponen en el mismo grupo: 1 si todos los modelos los juntan, 0 si ninguno. Por ejemplo, un par que DTW junta, que el K-means junta en k=4 y 5 y que la mezcla gaussiana junta solo en k=5 vale 0.333 + 0.083 + 0.083 + 0.167 = 0.67.
2. **Agrupamiento de la matriz.** Se usa enlace promedio (scipy) sobre 1 − coasociación y el árbol se corta en k = 4 a 7. Es **una sola matriz** para todos los k.
3. **Extensión a las 60,934 secciones.** Se calcula la coasociación media de cada sección con cada grupo del consenso, mediante una tabla de contingencia por miembro (grupo del miembro × grupo del consenso). No se forma la matriz completa de unos 1,860 millones de pares. Cada sección va al grupo con el que tiene mayor coasociación.
4. **Índice de estabilidad por sección** (`indice_estabilidad.csv.gz`). Es la coasociación media con su propio grupo: la fracción ponderada de miembros que la ponen con sus vecinos de grupo. Va de 0 a 1; un valor alto indica núcleo y uno bajo, frontera. También se guarda el margen sobre el segundo grupo.

### 2.3 Cómo se evaluó (la misma vara que los miembros)

| Criterio | Cómo |
|---|---|
| T1 | Silueta del consenso en el espacio común (`forma`) contra el percentil 95 de K-means en los 20 nulos de `forma`. Es la referencia más exigente; se anotan también los p95 de la mezcla gaussiana y de Ward. Esta referencia se tomó de Julián |
| T2 | El mismo consenso se repite en cada una de las 20 réplicas, con las columnas `boot_k*_r*` de los miembros, y se compara con el consenso completo (ARI medio) |
| T3 | El mismo consenso con las columnas `ventana_k*`; R² de la participación observada en 2021 y 2024 contra el azar y contra los estados agrupados en k regiones |
| T4 y T5 | Directos sobre la partición |
| Regla de k | La de la fase 1: entre los k que cumplen T2 y T4, el de mejor T3. T3 no se usa para comparar con otros modelos |

## 3. Resultados

### 3.1 Consenso principal (`metricas.csv`)

| k | Modelos con partición en esa k | T1: silueta / p95 nulo | T2 | T3 medio | T4: grupo mínimo (% LN) | T5 | Estabilidad media | % LN con estabilidad < 0.5 |
|---|---|---|---|---|---|---|---|---|
| 4 | 2 | 0.059 / 0.127 ✘ | 0.599 ✘ | 0.024 ✘ | 3.5 ✘ | 0.005 ✔ | 0.52 | 46% |
| 5 | 2 | 0.075 / 0.124 ✘ | 0.473 ✘ | 0.042 ✘ | 2.7 ✘ | 0.014 ✔ | 0.56 | 28% |
| 6 | 2 | 0.042 / 0.122 ✘ | 0.531 ✘ | 0.045 ✘ | 2.7 ✘ | 0.014 ✔ | 0.62 | 10% |
| 7 | 1 ⚠ | 0.054 / 0.122 ✘ | 0.543 ✘ | 0.049 ✘ | 2.5 ✘ | 0.022 ✔ | 0.68 | 6% |

- **T4.** En cada k, el enlace promedio deja un grupo residual chico: de 1,500 a 2,300 secciones, es decir, del 2.5% al 3.5% de la lista nominal. Los demás grupos son grandes.
- **T2.** En k=4 queda en 0.599, al borde del umbral de 0.60. No se redondea a favor.
- **T1.** Falla en todos los k. Es esperable, porque DTW y el K-means sin nivel no agrupan en el espacio `forma`.
- **k=7.** Solo el K-means tiene una partición en esa k, así que ese corte es más fino que casi todos los miembros. Se reporta solo con esa advertencia.

### 3.2 Consenso por one-hot (`verificacion_onehot.csv`)

Es K-means sobre las etiquetas de los miembros concatenadas y escaladas por √peso. La distancia al cuadrado entre dos secciones equivale a 2·(1 − coasociación), así que es el mismo consenso con otro método de corte. Se evaluó con T1 a T5 bajo una **regla fijada antes de ver su T2**: si cumplía T2 y T4 en algún k, pasaba a ser el principal.

| k | T2 | T4: grupo mínimo (% LN) | T1 | ARI contra el principal |
|---|---|---|---|---|
| 4 | 0.539 ✘ | 16.4 ✔ | ✘ | 0.61 |
| 5 | 0.497 ✘ | 12.2 ✔ | ✘ | 0.52 |
| 6 | 0.528 ✘ | 10.8 ✔ | ✘ | 0.56 |
| 7 | 0.529 ✘ | 8.9 ✔ | ✘ | 0.69 |

El one-hot elimina el grupo residual, así que **el fallo de T4 venía del enlace promedio**. Pero T2 sigue debajo de 0.60, así que **la inestabilidad no viene del método de corte**: viene de combinar modelos que coinciden poco. Por la regla fijada, el ensamble queda como capa de robustez.

### 3.3 Concordancia y verificaciones

**ARI del consenso contra cada modelo** (`concordancia_miembros.csv`):

| Modelo | k=4 | k=5 | k=6 | k=7 |
|---|---|---|---|---|
| K-means DTW | **0.62** | 0.35 | 0.26 | 0.24 |
| K-means forma sin nivel | 0.52 | 0.50 | 0.34 | 0.41 |
| Mezcla gaussiana | 0.43 | **0.53** | 0.40 | 0.37 |
| Ward (no es miembro) | 0.34 | 0.28 | 0.27 | 0.24 |

**Dejar un modelo fuera y sensibilidad** (ARI contra el principal; `dejar_uno_fuera.csv`, `sensibilidad_16.csv`):

| Variante | k=4 | k=5 | k=6 | k=7 |
|---|---|---|---|---|
| Sin DTW | 0.56 | 0.64 | 0.44 | 0.53 |
| Sin K-means | 0.62 | 0.49 | 0.70 | 0.62 |
| Sin mezcla gaussiana | 0.62 | 0.51 | 0.62 | 0.64 |
| Las 16 particiones, con Ward | 0.58 | 0.40 | 0.39 | 0.45 |

El consenso cambia bastante al quitar cualquier modelo o al agregar Ward. Esa es otra señal de que no hay una estructura común firme.

**Un efecto de la regla de pesos que hay que conocer.** DTW entra con una sola partición, así que pone todo su tercio en un solo corte nítido. En cambio, el K-means reparte su tercio entre cuatro particiones anidadas y queda más difuso. Por eso DTW marca el consenso en k=4 (ARI de 0.62). Cuando quedan dos modelos, el corte en k=4 reproduce casi la partición de DTW.

## 4. Diferencias con el ensamble de Julián

Los dos ensambles comparten casi todo el diseño: los mismos miembros, peso igual por modelo, enlace promedio y la misma extensión por tablas de contingencia. **La diferencia de fondo es qué particiones entran a la matriz.**

| | Este ensamble | Ensamble de Julián |
|---|---|---|
| Tipo | Consenso de las particiones completas | *Bagging* de agrupamientos: consenso de las particiones de las réplicas |
| Particiones en la matriz | 7 (`k4..k7` de los miembros) | 140 (las mismas 7 × 20 réplicas, `boot_k*_r*`) |
| T2 | Cada réplica contra el consenso completo, **la misma prueba que los miembros** | Consenso de las réplicas 1–10 contra el de las 11–20. Las réplicas ya se usaron para construir el consenso, así que esta prueba **no se compara** con el T2 de los miembros |
| Reproducibilidad | Corridas idénticas | Al volver a correrlo en otra máquina, su T2 pasó de 0.689 a 0.628 en k=4 y el veredicto se invirtió en k=5 y 6 (0.436 → 0.634 y 0.558 → 0.701). En k=7 la partición cambió (ARI 0.77 entre corridas) |
| T1 | Contra los nulos de K-means en `forma` (referencia tomada de Julián) | La misma |
| Verificaciones | One-hot con T1–T5, dejar uno fuera, 16 particiones, concordancia | Sensibilidad con Ward |
| Formato de las particiones | El del contrato (`k*`, `ventana_k*`, `boot_k*_r*`) | `k*`, certeza y margen |
| Corre en Windows con el Python actual | Sí, solo con scipy | Requiere Python 3.12 (`fastcluster` no tiene binario para 3.15) y falla al escribir `ficha.json` por la codificación |
| Resultado en k=4 | Falla T1, T2 y T4 | Cumple T1 (0.164), T4 (15.3%) y su propia versión de T2 |
| Modelo al que más se parece | DTW (ARI 0.62) | K-means sin nivel (ARI 0.71) |

La concordancia entre los dos ensambles es media: el ARI va de 0.47 a 0.61 según el k (`comparacion_bagging.csv`).

**Por qué dan resultados tan distintos.** Cada uno tiene un peso implícito que no aparece en la regla de «peso igual por modelo»:

- **En este ensamble** pesa más el modelo con menos particiones, porque aporta bloques más nítidos. Por eso domina DTW.
- **En el de Julián** pesa más el modelo más estable. En las réplicas, la mezcla gaussiana (T2 de 0.60) y DTW (0.66) cambian mucho, así que su coasociación se diluye. El K-means sin nivel (T2 de 0.90) da casi siempre los mismos bloques. El *bagging* termina ponderando por estabilidad y reproduce sobre todo al K-means, y de ahí también hereda su silueta en `forma`.

**Lo que conservamos del trabajo de Julián:**

- La fusión de las cuatro entregas (commit `43bd271`), que es la base de esta rama.
- La referencia de T1.
- El hallazgo de su árbol CART: los perfiles siguen mucho la geografía estatal (V de Cramér de 0.51), probablemente por el calendario de elecciones locales (decisión abierta 4 de la fase 3, §7).

## 5. Qué se concluye

1. **Ningún consenso supera los criterios que sí cumple su mejor miembro.** El K-means sobre la forma sin nivel tiene T2 de 0.72 a 0.90 y cumple T4 en todos los k. Los consensos no pasan de 0.60.
2. **Los modelos coinciden poco entre sí** (ARI de 0.15 a 0.41 en la misma k). Con datos que parecen un continuo (riesgo R1), combinarlos produce un consenso difuso: pocos núcleos claros y mucha frontera. Es un resultado honesto, no un error.
3. **Uso propuesto.**
   - La tipología base es el K-means sobre la forma sin nivel. Su k sale de la regla de la fase 1 (k=7), con k=6 como sensibilidad.
   - El índice de estabilidad de este ensamble se cruza con el núcleo y la frontera del K-means para señalar qué secciones son robustas entre algoritmos.
   - Como T7 < 0.3, las conclusiones se apoyan en las variables de forma y no en los cortes.

## 6. Advertencias y lo que no se pudo verificar

- **Herencia del nivel.** La mezcla gaussiana y Ward usan la entrada `forma`, que incluye el nivel, así que el consenso hereda algo de agrupar por nivel. El K-means sin nivel y DTW no lo usan.
- **T1 de la mezcla gaussiana.** Es débil: solo cumple en k=6, y por 0.003.
- **T1 del consenso.** Es un sustituto, porque los nulos de `forma` no son los nulos propios de cada miembro.
- **Reproducibilidad entre máquinas.** Solo se comprobó en una máquina (Windows, Python 3.15, scipy 1.18). El redondeo de la coasociación está pensado para que sea igual en cualquier otra.
- **Comparación con el *bagging*.** Usa la partición que Julián subió a su rama, que difiere un poco de una corrida nueva.

## 7. Archivos

| Archivo | Contenido |
|---|---|
| `particiones.csv.gz` | Consenso principal en el formato del contrato: `k4..k7`, `ventana_k*` y `boot_k*_r*` (−1 = fuera de la réplica) |
| `particiones_onehot.csv.gz` | Lo mismo para el consenso por one-hot |
| `indice_estabilidad.csv.gz` | `estabilidad_k*` y `margen_k*` por sección |
| `metricas.csv` | T1–T5 del consenso principal por k, con las referencias |
| `verificacion_onehot.csv` | T1–T5 del one-hot y su comparación con el principal y con el K-means |
| `miembros.csv` | Las 16 particiones posibles, cuáles entraron y con qué peso |
| `concordancia_miembros.csv` | ARI del consenso contra cada modelo, en la misma k y en el k elegido del modelo |
| `dejar_uno_fuera.csv`, `sensibilidad_16.csv`, `comparacion_bagging.csv` | Verificaciones |
| `perfiles.csv` | Medias z de las variables de forma ponderadas por la lista nominal, por grupo (descriptivo; los nombres son de la fase 5) |
| `ficha.json` | Parámetros, regla de k, resultado del one-hot y notas |

**Para regenerar** (desde la raíz del repo; la comparación con el *bagging* es opcional):

```
uv run src/fase4/ensamble_coasociacion.py --prueba
uv run src/fase4/ensamble_coasociacion.py --sobrescribir --bagging <ruta a ensamble_v1_julian/particiones.csv.gz>
```
