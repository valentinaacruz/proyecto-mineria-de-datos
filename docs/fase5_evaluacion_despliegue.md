# Fase 5 de CRISP-DM: evaluación y despliegue de la tipología

**Proyecto:** Trayectorias de participación electoral en México: segmentación de secciones electorales 2009–2024
**Script:** `src/fase5/Evaluacion_despliegue.py` · **Resultados:** `resultados/fase5/`
**Versión:** 2.1 (30 de noviembre de 2026). Aplica los criterios que el equipo validó para el umbral de núcleo (§2.5) y para H5 (§2.7), y corrige erratas de la versión 2.0.

Este documento cubre la parte de la fase 5 que corresponde a la **evaluación integral y al paquete de despliegue de la tipología base**: el K-means sobre la forma sin nivel con k = 7, más la capa de robustez que aporta el ensamble de coasociación. Reúne las validaciones que comprometieron las fases 1 y 3 para esta fase: T6, T7, la prueba sin imputar, las hipótesis H1, H4 y H5 y el reporte con los umbrales v1 y vigentes. **no incluye** la estrategia por perfil (N2), la prueba de nombre ciego (N3) ni el informe final. Todas las cifras salen de `resultados/fase5/` y de las entregas de la fase 4.

---

## Resumen

| # | Resultado | Consecuencia |
|---|---|---|
| 1 | **La tipología base cumple T1, T2, T4 y T5 con k = 7** (silueta 0.174 contra 0.139 del nulo; ARI bootstrap 0.72; grupo menor 6.9% de la lista nominal; η² del tamaño 0.025). No cumple T3 | T3 es esperable que falle en un modelo sin nivel (fase 3, §7.6); no es un defecto del modelo |
| 2 | **Ningún modelo ni k cumple los cinco criterios T1–T5, ni con los umbrales v1 ni con los vigentes** (0 de 20 combinaciones). T3 cambia de veredicto en 2 de 20 filas, y en ambas fallan otros criterios | El cambio de la referencia de T3 (32 entidades → k regiones) no altera ninguna conclusión |
| 3 | **T6 no se cumple:** exactitud balanceada de 0.290 con validación cruzada por entidad, contra 0.302 que pide el texto de la fase 1 (clase mayoritaria + 10 pp), por 1.2 pp. Con el azar balanceado (1/k + 10 pp = 0.243) sí se cumpliría, y se conserva como lectura complementaria | El equipo adoptó el texto de la fase 1 como veredicto oficial. El contexto caracteriza los perfiles de forma moderada, no los predice |
| 4 | **T7: el ARI medio entre los cuatro algoritmos es 0.29, 0.27, 0.27 y 0.23** para k = 4 a 7 | Menor que 0.3 en todos los k: las conclusiones se apoyan en las variables de forma y no en cortes rígidos (fase 1) |
| 5 | **Robustez:** 61.3% de la lista nominal es núcleo (fuera de la frontera del K-means y con acuerdo mayoritario en el ensamble) y 36.7% cae en la frontera del K-means. El umbral de acuerdo es 0.5, regla de mayoría; sustituye al 0.60 de la versión 2.0, con el que el núcleo era 53.5% | Lo que distingue a las secciones robustas es sobre todo la frontera del K-means: fuera de ella el perfil se conserva en el 91% de las réplicas bootstrap y en ella en el 69% |
| 6 | **Sin las 7,884 secciones imputadas** el modelo apenas cambia: ARI de 0.955 (piso de ruido de 0.982), centroides desplazados a lo más 0.09 desviaciones estándar y entre 97.1% y 99.2% de las secciones conservan su grupo | La imputación municipal no distorsiona los perfiles de forma apreciablemente |
| 7 | **H1 y H4 no se sostienen como grupos estables; existen como rasgo de nivel. H3 se sostiene, pero difusa:** la brecha joven negativa aparece en cuatro grupos con efectos pequeños, y el rasgo distintivo es el contrario (grupos 2 y 6). **H5 se sostiene:** con `cambio_ajustado`, en los grupos 0, 1 y 2 (44.5% de la lista nominal), y el grupo 0 reúne la mitad del peor quintil. Casi todo es la tendencia (el efecto se reduce entre 79% y 97% al quitarla); más allá de ella queda alrededor de 1 pp en los grupos 1 y 2 | El deterioro se concentra en el perfil de descenso sostenido, pero es sobre todo su propia tendencia |
| 8 | **Siete perfiles descritos** por forma, curva media, contexto y geografía, con nombres de trabajo adoptados por el equipo | La estrategia por perfil (N2) está en el reporte final, §7.2; la prueba de nombre ciego (N3) sigue pendiente |
| 9 | **Paquete de despliegue:** tabla sección → perfil (clave `sid`), perfiles, curvas, contexto, distribución por entidad y composición municipal | Queda lista para el mapa municipal y la consulta por sección (N4) |

---

## 1. Alcance, insumos y criterios

### 1.1 Qué se evalúa

La recomendación del ensamble (LEEME del ensamble, §5) es usar como **tipología base** el K-means sobre `forma_sin_nivel` (5 variables z, sin el nivel), con k = 7 elegido por la regla de la fase 1 (entre los k que cumplen T2 y T4, el de mejor T3) y k = 6 como sensibilidad. El ensamble de coasociación no cumple los criterios como consenso; se usa como **capa de robustez**.

### 1.2 Insumos

| Insumo | Origen |
|---|---|
| Tabla analítica (60,934 secciones × 84 columnas: 83 variables y la clave `sid`) | Fase 3, `tabla_analitica.parquet` |
| Matriz `forma_sin_nivel` | Fase 3 |
| Particiones, métricas y ficha de `k_means_forma_sin_nivel` | Fase 4, Leonardo |
| Índice de estabilidad y margen por sección | Fase 4, ensamble de coasociación (Leonardo) |
| Particiones y métricas de los demás modelos (DTW, mezcla gaussiana, Ward) | Fase 4 |
| Diccionario de la tabla analítica | Fase 3 |

El script comprueba que todas las entradas traen las mismas 60,934 secciones en el mismo orden (por `sid`).

### 1.3 Criterios comprometidos y dónde se evalúan

| Compromiso | Fuente | Sección |
|---|---|---|
| T1–T5 y umbrales v1 frente a vigentes | Fase 1, §3.3 (regla 3) | 2.1 y 2.2 |
| T6: árbol CART (profundidad ≤ 4), validación cruzada agrupada por entidad | Fase 1, §3.3 | 2.3 |
| T7: concordancia entre algoritmos | Fase 1, §3.3 | 2.4 |
| Robustez: núcleo y frontera | LEEME del ensamble, §5 | 2.5 |
| Repetir el agrupamiento con las 53,050 secciones sin imputar | Fase 3, §2.2 y §6.6 | 2.6 |
| Hipótesis H1, H3, H4 y H5 (`cambio_ajustado`, `brecha_joven`) | Fase 1, §3.2; fase 3, §3.1 | 2.7 |
| Descripción de los perfiles (M4) y paquete de despliegue | Fase 1 | 3 y 4 |

---

## 2. Evaluación de resultados

### 2.1 Criterios T1–T5 de la tipología base (k = 7)

| Criterio | Resultado | Umbral | |
|---|---|---|---|
| T1 estructura | silueta 0.1737 | > 0.1386 (percentil 95 del nulo) | ✔ |
| T2 estabilidad | ARI bootstrap 0.7225 | ≥ 0.60 | ✔ |
| T3 validez temporal | R² medio 0.0386 (2021: 0.0483; 2024: 0.0289) | mayor que el azar y que las regiones (0.0971 y 0.1329) | ✘ |
| T4 tamaño | grupo menor 6.94% de la lista nominal | ≥ 5% | ✔ |
| T5 no es el tamaño | η² del log de la lista nominal 0.0251 | < 0.10 | ✔ |

**Sobre la elección de k = 7.** La regla de la fase 1 la determina: los cuatro k (4 a 7) cumplen T2 y T4, y k = 7 tiene el mejor T3 (0.0386). Conviene tener presente que T3 sube solo ligeramente con k (0.0338, 0.0306, 0.0347 y 0.0386 para k = 4 a 7), que k = 7 tiene el T2 más bajo de los cuatro (0.90, 0.79, 0.83 y 0.72) y que el criterio de Tibshirani que reporta la ficha del modelo señala k = 6. Por eso se mantiene k = 6 como sensibilidad (§2.6). El equipo eligió k = 7, porque su ventaja en T3 se sostiene en el 88% de las réplicas bootstrap (§5, punto 6).

### 2.2 Umbrales v1 frente a vigentes

El único umbral que cambió entre la versión 1 y la vigente es el de T3: la referencia pasó de las 32 entidades a los estados agrupados en k regiones (fase 1, §3.3, regla 3). El script recalcula T3 con ambas referencias a partir de las métricas de cada entrega (el recálculo con la referencia vigente coincide en las 20 filas con el `T3_cumple` original).

| Modelo | k que cumplen T1, T2, T4 y T5 | T3 con v1 | T3 con la referencia vigente | ¿Cumple los cinco? |
|---|---|---|---|---|
| K-means DTW | 4 | ningún k | ningún k | no |
| K-means forma sin nivel | 4, 5, 6 y 7 | ningún k | ningún k | no |
| Mezcla gaussiana | 6 | ningún k | k = 7 | no |
| Ward | ninguno | ningún k | k = 7 | no |
| Ensamble de coasociación | ninguno | ningún k | ningún k | no |

**Lectura.** T3 cambia de veredicto en solo dos de las 20 combinaciones (mezcla gaussiana y Ward con k = 7), que además fallan T2 o T4. Para los modelos sin nivel el veredicto de T3 es el mismo con las dos referencias. T3 es el criterio que ningún modelo cumple junto con los demás, y los que lo cumplen con la referencia vigente fallan otros.

### 2.3 T6: árbol explicativo

**Diseño.** Árbol CART de profundidad máxima 4 (`min_samples_leaf` = 200, pesos balanceados por clase) que predice el grupo de k = 7 con **36 variables de contexto**: los 29 indicadores del ECEG, `pct_pobreza_extrema`, `pct_ingreso_inferior_lp`, `log_LN_2024`, `crecimiento_LN_anual_pct` y tres indicadoras del tipo de sección (lista de la fase 3, §6.6). La validación es `GroupKFold` de 5 folds **agrupado por entidad**, de modo que cada fold se evalúa en entidades que el árbol no vio. Las reglas que se muestran salen del mismo árbol que se evaluó, ajustado con todas las secciones.

| | Valor |
|---|---|
| Exactitud balanceada por fold | 0.2844 · 0.3031 · 0.2312 · 0.3242 · 0.3056 |
| **Exactitud balanceada media** | **0.2897** (desviación entre folds 0.0319) |
| Clase mayoritaria | 0.2021 |
| Azar de la exactitud balanceada (1/k) | 0.1429 |
| Umbral del texto de la fase 1 (clase mayoritaria + 10 pp) | 0.3021 → **no se cumple**, por 1.2 pp (3 de 5 folds lo superan) |
| Umbral con el azar balanceado (1/k + 10 pp) | 0.2429 → **se cumple** |

**Sobre las dos referencias.** El texto de la fase 1 pide «clase mayoritaria + 10 pp», que es una proporción de aciertos simple, mientras que el criterio se mide con exactitud balanceada, cuyo azar es 1/k. El script calcula y reporta las dos antes de ver el resultado. La fase 1 no permite mover un umbral porque una solución no lo alcance, así que **el equipo adoptó el texto de la fase 1 como veredicto oficial: T6 no se cumple** (0.290 contra 0.302). La referencia del azar balanceado (0.243, que sí se cumple) se conserva como lectura complementaria.

**Qué distingue el contexto.** El árbol separa sobre todo por un gradiente socioeconómico: `pct_computadora` explica por sí sola el 51.6% de la importancia y la primera división es `pct_computadora ≤ 0.31`; le siguen `escolaridad_promedio` (9.4%), `pct_ingreso_inferior_lp` (8.9%), `pct_pobreza_extrema` (8.4%), `pct_imss` (5.5%) y `pct_seguro_popular` (4.7%).

| Grupo | Recall fuera de muestra | Se confunde sobre todo con |
|---|---|---|
| 0 | 0.253 | 5 (0.298), 1 (0.156) |
| 1 | 0.451 | 4 (0.182), 6 (0.131) |
| 2 | **0.096** | repartido: 0 (0.175), 1 (0.183), 5 (0.179) |
| 3 | 0.429 | 5 (0.204), 0 (0.180) |
| 4 | 0.247 | 1 (0.219), 6 (0.200), 0 (0.166) |
| 5 | 0.305 | 3 (0.305), 0 (0.282) |
| 6 | 0.242 | 4 (0.261), 1 (0.194) |

El grupo 2 tiene un recall menor que el azar (1/7 = 0.143): el contexto no lo identifica. Los grupos 1, 3 y 5 y los grupos 4 y 6 se distinguen entre sí por el contexto en general, pero se confunden dentro de cada conjunto. **Lectura:** el contexto caracteriza los perfiles en términos generales (0.29 contra un azar de 0.14) y no permite predecirlos individualmente, lo que concuerda con que la tipología se base en la forma de la trayectoria y no en el contexto.

### 2.4 T7: concordancia entre algoritmos

ARI entre las particiones de los cuatro modelos entregados (K-means DTW, K-means forma sin nivel, mezcla gaussiana y Ward), con el mismo k:

| k | ARI medio | Mínimo | Máximo | Pares con ARI < 0.3 |
|---|---|---|---|---|
| 4 | 0.294 | 0.251 | 0.368 | 66.7% |
| 5 | 0.270 | 0.176 | 0.391 | 66.7% |
| 6 | 0.269 | 0.182 | 0.413 | 66.7% |
| 7 | 0.234 | 0.154 | 0.346 | 66.7% |

Pares con k = 7: DTW–K-means 0.171, DTW–mezcla 0.183, DTW–Ward 0.154, K-means–mezcla 0.346, K-means–Ward 0.233 y mezcla–Ward 0.319. El modelo menos concordante con los demás es DTW (0.15 a 0.28), y los más cercanos son K-means y mezcla gaussiana (0.35 a 0.41).

**Consecuencia (fase 1).** Con un ARI medio menor que 0.3 en todos los k, las conclusiones se apoyan en las variables de forma y no en cortes rígidos. Por eso la descripción de los perfiles (§3) se hace con las variables continuas y la capa de robustez distingue el núcleo de la frontera.

### 2.5 Robustez: núcleo y frontera

Cada sección tiene dos indicadores, que miden cosas distintas:

- **Frontera del K-means:** razón d1/d2 ≥ 0.8 entre la distancia al grupo más cercano y al segundo más cercano (centroides = medias de cada grupo). Mide si el perfil de la sección es estable dentro del modelo. El script reproduce la cifra de la ficha del modelo (36.65% de la lista nominal, contra 36.6%), y el centroide más cercano coincide con la etiqueta entregada en el 99.93% de las secciones.
- **Acuerdo en el ensamble:** índice de coasociación media con su propio grupo del consenso (`estabilidad_k7`). Mide el acuerdo entre algoritmos. Se considera que hay acuerdo si el índice es ≥ 0.5: la mayoría ponderada de las particiones de los modelos agrupa a la sección con su grupo.

**Cambio de umbral respecto a la versión 2.0.** El umbral de acuerdo era 0.60, una propuesta de este script sin referencia. El equipo lo validó y lo sustituyó por 0.5, la regla de mayoría, por cuatro razones:

1. La distribución del índice tiene una sola masa, sin un valle que sugiera un corte natural.
2. La coasociación esperada al azar es de 0.24, así que cualquier umbral entre 0.5 y 0.7 queda muy por encima de ella.
3. El índice casi no predice si una sección conserva su perfil en las réplicas bootstrap del K-means (correlación de Spearman de 0.19); la frontera del K-means sí (0.56). Fuera de la frontera, el perfil se conserva en el 91% de las réplicas; en ella, en el 69%.
4. Mover el umbral cambia el tamaño del núcleo, pero no su calidad: el núcleo conserva su perfil en el 91.5% de las réplicas con 0.5 y en el 91.9% con 0.60.

El cambio se decidió después de ver los resultados, así que también se reporta la cifra con 0.60: el núcleo era el 53.45% de la lista nominal.

| Clasificación (umbral 0.5) | Secciones | Lista nominal |
|---|---|---|
| Núcleo (no frontera y con acuerdo en el ensamble) | 59.88% | 61.35% |
| Estable solo en el ensamble (frontera del K-means, con acuerdo) | 33.05% | 32.60% |
| Estable solo en el K-means (no frontera, sin acuerdo) | 2.30% | 2.00% |
| Frontera (frontera y sin acuerdo) | 4.77% | 4.05% |

Los nombres de las clases se conservan porque el sitio web los usa.

**Sensibilidad al umbral del ensamble.**

| Umbral de acuerdo | Secciones con acuerdo | Lista nominal con acuerdo |
|---|---|---|
| 0.50 (usado) | 92.93% | 93.95% |
| 0.60 (versión 2.0) | 75.67% | 77.25% |
| 0.70 | 44.09% | 46.94% |

Como el 94% de la lista nominal tiene acuerdo mayoritario, lo que distingue a las secciones robustas es sobre todo la frontera del K-means.

**Salvedades.** (a) `estabilidad_k7` mide la coherencia con los grupos del **consenso**, que coinciden con los del K-means k = 7 solo con ARI 0.41, y en k = 7 solo el K-means aporta una partición (LEEME del ensamble, §3.1 y §3.3); el cruce con el K-means es por eso una aproximación. (b) La robustez va con la regularidad: el grupo 5, de menor volatilidad, es el más robusto (67.49% de su lista nominal es núcleo) y el grupo 4, de mayor volatilidad después del 6, el menos (42.29%).

### 2.6 Prueba sin las secciones imputadas

La fase 3 (§2.2) dejó la obligación de repetir el agrupamiento solo con las **53,050 secciones sin celdas imputadas** y comparar con las 60,934 completas. El script repite el K-means con los mismos parámetros de la ficha (`k-means++`, `n_init` = 50, Lloyd, 500 iteraciones) y compara.

| | k = 7 | k = 6 |
|---|---|---|
| Secciones sin imputar / con imputación | 53,050 / 7,884 | 53,050 / 7,884 |
| ARI entre la entrega y su repetición con las 60,934 | **1.000** | **1.000** |
| ARI entre la entrega (en las 53,050) y la repetición sin imputar | 0.9554 | 0.9573 |
| Piso de ruido (dos semillas, sin imputar) | 0.9820 | 0.9908 |
| Desplazamiento máximo de un centroide (desviaciones estándar) | 0.0934 | 0.0710 |

La primera fila confirma que la partición entregada se reproduce exactamente con los parámetros de la ficha.

Detalle por grupo (k = 7):

| Grupo | Desplazamiento del centroide (DE) | Conservan su grupo | % lista nominal (completo) | % (sin imputar, entrega) | % (sin imputar, repetición) | Secciones imputadas |
|---|---|---|---|---|---|---|
| 0 | 0.053 | 97.08% | 23.41 | 23.61 | 23.56 | 12.22% |
| 1 | 0.036 | 97.11% | 7.66 | 7.72 | 7.50 | 12.29% |
| 2 | 0.056 | 98.58% | 13.40 | 13.11 | 13.11 | 14.92% |
| 3 | 0.050 | 99.16% | 19.57 | 19.35 | 19.57 | 14.54% |
| 4 | 0.067 | 97.18% | 9.64 | 9.47 | 9.57 | 14.19% |
| 5 | 0.048 | 98.08% | 19.37 | 19.94 | 19.72 | 9.34% |
| 6 | 0.093 | 98.35% | 6.94 | 6.81 | 6.97 | 14.50% |

**Lectura.** La repetición sin imputar difiere de la entrega algo más (0.955) que dos repeticiones entre sí (0.982), lo esperable porque la entrega sí usó las imputadas. Aun así los centroides se mueven menos de 0.1 desviaciones estándar, entre 97.1% y 99.2% de las secciones conservan su grupo y el peso de cada grupo en la lista nominal cambia a lo más 0.6 puntos. **La imputación municipal no distorsiona los perfiles de forma apreciablemente.** Las imputadas se reparten de forma desigual: 12.94% del total, pero 9.34% en el grupo 5 y 14.92% en el grupo 2. Es una descripción; no se probó la causa.

### 2.7 Hipótesis H1, H4 y H5

**Operacionalización.** La fase 1 enuncia las hipótesis; el script las convierte en criterios medibles. Estas operacionalizaciones son **propuestas de este trabajo**: no las fija ninguna fase. El equipo las validó después de la versión 2.0; el criterio de H5 cambió y la versión anterior se sigue reportando.

| Hipótesis | Criterio en el script |
|---|---|
| Grupo «estable» | Jaccard medio ≥ 0.75 con su mejor grupo en las 20 réplicas bootstrap de K-means k = 7. Es el umbral de Hennig (2007) para un grupo válido y estable; entre 0.60 y 0.75 indica un patrón real con pertenencia dudosa |
| H1 | Grupo estable con mediana de nivel ≥ P75 y mediana de volatilidad ≤ la mediana global |
| H4 | Grupo estable con mediana de nivel ≤ P25 y \|media de tendencia\| ≤ 0.25 desviaciones estándar |
| H5 | IC95 de la media < 0 e IC95 de la sobrerrepresentación en el peor quintil de la misma variable > 1. En la versión sin tendencia, además, IC95 de `cambio_ajustado` < 0 (caída real). En la versión 2.0 se pedía una sobrerrepresentación puntual ≥ 1.5 |

**Estabilidad por grupo y H1 y H4.**

| Grupo | Jaccard medio | Estable | Mediana de nivel | Mediana de volatilidad | Media de tendencia |
|---|---|---|---|---|---|
| 0 | 0.699 | no | −1.613 | 4.701 | −1.564 |
| 1 | 0.828 | sí | 3.278 | 4.469 | −1.173 |
| 2 | 0.774 | sí | 6.209 | 4.219 | −0.804 |
| 3 | 0.804 | sí | 0.219 | 4.155 | 1.131 |
| 4 | 0.606 | no | 2.708 | 6.993 | 1.872 |
| 5 | 0.859 | sí | 0.449 | 2.014 | 0.515 |
| 6 | 0.698 | no | 4.835 | 9.058 | 3.809 |

Cuatro grupos son estables (1, 2, 3 y 5); el 5 es muy estable en la escala de Hennig (≥ 0.85). Los grupos 0, 4 y 6 indican un patrón real con pertenencia dudosa; el 4 se disuelve (Jaccard ≤ 0.5) en 8 de las 20 réplicas y el 6 en 7.

**Ningún grupo cumple H1 ni H4, y el resultado no depende del requisito de estabilidad.** Los umbrales son P25 = −4.58 y P75 = 7.26 pp de nivel, mediana de volatilidad de 4.27 y tendencia máxima de 0.507 pp por elección. La mediana de nivel más alta, la del grupo 2, está en el percentil 71; la más baja, la del grupo 0, en el 36. Como el nivel no entra al agrupamiento, estas hipótesis, que exigen niveles extremos, solo podrían cumplirse por la relación entre forma y nivel.

Para comprobarlo se repitió la prueba con la mezcla de gaussianas, que sí agrupa con el nivel. Ahí aparecen grupos con ambos patrones: uno de nivel alto y volatilidad baja con k = 6 (10.8% de la lista nominal, nivel en el percentil 82) y uno de nivel bajo sin tendencia con k = 5 (29.1%, percentil 20). Ninguno es estable: sus Jaccard son 0.70 y 0.64. A nivel de sección, el 10.9% de la lista nominal tiene nivel alto y volatilidad baja y el 6.6% nivel bajo sin tendencia, y el cuartil de nivel persiste entre 2009–2015 y 2018–2024 (59% y 61%, frente a 25% al azar). **H1 y H4 describen rasgos de nivel, no formas de trayectoria;** para localizarlos hay que cruzar el perfil con el nivel, que la tabla de despliegue incluye.

**H3.** La fase 3 ya mostró que la brecha joven persiste (r = 0.54 entre 2009–2015 y 2018–2024), así que H3 se sostiene como rasgo. Aquí se prueba si se concentra en algún grupo, con la misma prueba que H5: IC95 de la brecha media < 0 e IC95 de la sobrerrepresentación en su peor quintil > 1. La brecha es la de 18–34 menos 55–74 años relativa a la nacional; negativa significa que los jóvenes se rezagan más que en el país. Se evalúan 60,933 secciones (todas, salvo la de brecha imputada).

| Grupo | Brecha joven media (pp) [IC95] | Sobrerrepresentación en su peor quintil [IC95] | H3 |
|---|---|---|---|
| 0 | −1.790 [−2.135, −1.469] | 1.681 [1.550, 1.852] | sí |
| 1 | −1.872 [−2.292, −1.481] | 2.044 [1.845, 2.238] | sí |
| 2 | +7.784 [7.376, 8.295] | 0.001 [0.000, 0.003] | no |
| 3 | +1.920 [1.372, 2.492] | 0.361 [0.284, 0.443] | no |
| 4 | −1.714 [−1.959, −1.489] | 1.647 [1.476, 1.813] | sí |
| 5 | −0.657 [−1.064, −0.206] | 1.134 [1.001, 1.261] | sí, al límite |
| 6 | +7.169 [6.840, 7.510] | 0.012 [0.005, 0.020] | no |

- **H3 se cumple en los grupos 0, 1, 4 y 5**, que suman el 60.1% de la lista nominal. No se concentra: los efectos son pequeños (de −0.7 a −1.9 pp, a lo más 0.3 desviaciones estándar) frente a una brecha nacional de unos −22 pp, y el grupo 5 pasa por 0.001.
- **El rasgo distintivo es el contrario.** En los grupos 2 y 6 los jóvenes se rezagan mucho menos que en el país (+7.8 y +7.2 pp, unas 1.2 desviaciones estándar), y casi no tienen secciones en el peor quintil. Es la base del foco en jóvenes como multiplicadores de sus estrategias (reporte final, §7.2).

**H5.** `cambio_ajustado` es el nivel de 2018–2024 menos el esperado por regresión a la media desde 2009–2015 (pp). Se evalúa solo con las 53,050 secciones sin imputar, porque el nivel de 2009–2015 de las imputadas es contrafactual (fase 3, §2.1). Los intervalos son de 1,000 remuestreos de municipios; el peor quintil se recalcula en cada réplica.

| Grupo | `cambio_ajustado`: media [IC95] | Sobrerrepresentación en su peor quintil [IC95] | Sin la tendencia: media [IC95] | Sobrerrepresentación en su peor quintil [IC95] |
|---|---|---|---|---|
| 0 | −6.464 [−7.196, −5.695] | **2.180 [1.995, 2.347]** | −0.179 [−0.594, 0.226] | 0.973 [0.807, 1.155] |
| 1 | −5.768 [−6.343, −5.166] | **2.036 [1.798, 2.303]** | −0.887 [−1.239, −0.528] | **1.396 [1.164, 1.645]** |
| 2 | −4.868 [−5.394, −4.337] | **1.822 [1.554, 2.085]** | −1.041 [−1.391, −0.660] | **1.512 [1.284, 1.735]** |
| 3 | 3.676 [2.969, 4.400] | 0.106 [0.057, 0.176] | 1.251 [0.681, 1.779] | 0.592 [0.375, 0.801] |
| 4 | 3.555 [3.050, 4.091] | 0.232 [0.153, 0.323] | −1.236 [−1.663, −0.833] | 1.677 [1.418, 1.958] |
| 5 | 1.469 [0.593, 2.219] | 0.224 [0.117, 0.374] | 1.130 [0.619, 1.554] | 0.412 [0.256, 0.610] |
| 6 | 10.153 [9.620, 10.661] | 0.032 [0.014, 0.058] | −0.939 [−1.321, −0.554] | 1.601 [1.393, 1.827] |

- **Con `cambio_ajustado`, H5 se cumple en los grupos 0, 1 y 2**, que suman el 44.47% de la lista nominal y son los de tendencia negativa (−1.77, −1.29 y −1.00). El resultado no depende del umbral: los tres cumplen con cualquier valor fijo entre 1.25 y 1.75. El grupo 0 tiene el 23% de la lista nominal, pero reúne la mitad (51.5%) del peor quintil.
- **Es casi todo la tendencia.** `cambio_ajustado` correlaciona 0.873 con la tendencia (fase 3, §3.1), y la tendencia entra al agrupamiento, así que un grupo de caída lo tiene casi por construcción. Al quitarla, la media de los grupos 0, 1 y 2 se reduce 97%, 85% y 79%, y en el grupo 0 el intervalo incluye al cero.
- **Sin la tendencia, el criterio se cumple en los grupos 1 y 2**, con efectos de alrededor de 1 pp. Los grupos 4 y 6 también están sobrerrepresentados, pero su cambio crudo es positivo (3.56 y 10.15): mejoran algo menos de lo que su tendencia implicaría, y eso no es un deterioro en el sentido de H5.
- **Cambio respecto a la versión 2.0.** Con el umbral puntual de 1.5, la versión sin tendencia señalaba los grupos 2, 4 y 6. El umbral se sustituyó por el intervalo por tres razones: no tenía referencia, no medía la incertidumbre (el resto de la evaluación usa intervalos bootstrap) y separaba los grupos 1 y 2, cuyos intervalos se traslapan casi por completo. Además se exigió una caída real, que es lo que H5 llama deterioro. El resultado con 1.5 sigue en `hipotesis_por_grupo_k7.csv` (columnas `*_umbral_original`).
- **Lectura.** H5 se sostiene: el deterioro se concentra en el perfil de descenso sostenido, aunque casi toda la caída es su propia tendencia. Más allá de ella, el deterioro adicional es pequeño y se ubica en los grupos de intermedias fuertes (1 y 2). Una corrida anterior calculó la sobrerrepresentación de la versión sin tendencia con el peor quintil de `cambio_ajustado` (error del script, ya corregido); sus resultados no deben citarse.

---

## 3. Los siete perfiles (M4)

Los perfiles describen **secciones electorales**, no personas, y las asociaciones con el contexto son descriptivas. Las medias están ponderadas por lista nominal. Los números de grupo son etiquetas arbitrarias del K-means.

### 3.1 Forma de la trayectoria

Unidades en puntos porcentuales relativos a la participación nacional de cada elección. El vaivén es presidenciales menos intermedias (descontada la tendencia): un valor positivo indica presidenciales relativamente más fuertes. La brecha joven es 18–34 menos 55–74, y la de género, mujeres menos hombres, ambas relativas a la nacional.

| Grupo | % lista nominal | Secciones | Nivel | Tendencia | Vaivén | Volatilidad | Brecha joven | Brecha género | `cambio_ajustado` |
|---|---|---|---|---|---|---|---|---|---|
| 0 | 23.41 | 11,609 | −2.78 | −1.77 | 0.35 | 5.08 | −1.79 | 0.24 | −6.52 |
| 1 | 7.66 | 5,360 | 2.88 | −1.29 | −6.00 | 4.71 | −1.87 | 9.05 | −5.74 |
| 2 | 13.40 | 8,593 | 5.48 | −1.00 | −7.32 | 4.55 | 7.78 | −0.82 | −5.08 |
| 3 | 19.57 | 12,315 | −1.31 | 1.04 | 4.49 | 4.60 | 1.92 | −3.84 | 3.47 |
| 4 | 9.64 | 6,979 | 1.97 | 1.85 | −4.26 | 7.46 | −1.71 | 2.32 | 3.52 |
| 5 | 19.37 | 11,388 | −1.19 | 0.39 | 4.69 | 2.04 | −0.66 | −1.06 | 1.33 |
| 6 | 6.94 | 4,690 | 5.33 | 3.87 | −3.06 | 9.60 | 7.17 | −0.77 | 9.96 |

### 3.2 Curvas medias (participación relativa, pp)

| Grupo | 2009 | 2012 | 2015 | 2018 | 2021 | 2024 |
|---|---|---|---|---|---|---|
| 0 | 3.17 | −1.21 | −1.96 | −4.45 | −7.41 | −4.82 |
| 1 | 9.00 | 1.14 | 8.31 | −0.99 | 2.27 | −2.43 |
| 2 | 11.34 | 2.67 | 12.36 | 0.49 | 5.21 | 0.80 |
| 3 | −5.40 | −0.05 | −6.89 | 1.58 | 0.05 | 2.85 |
| 4 | −3.20 | −1.13 | 3.38 | 2.29 | 9.33 | 1.12 |
| 5 | −3.73 | 0.05 | −4.48 | 1.64 | −2.97 | 2.36 |
| 6 | −7.28 | 0.96 | 5.86 | 7.78 | 16.18 | 8.46 |

Las elecciones presidenciales son 2012, 2018 y 2024. Los grupos 1 y 2 tienen el diente de sierra de las intermedias fuertes (2009, 2015, 2021 por encima de las presidenciales vecinas); los grupos 3 y 5, el contrario. Los grupos 4 y 6 suben hasta 2021 y bajan en 2024.

### 3.3 Contexto (ECEG 2020 y pobreza municipal)

| Grupo | Escolaridad (años) | Computadora | Internet | Pobreza extrema (%) | Lengua indígena | Lista nominal urbana / mixta / rural (%) |
|---|---|---|---|---|---|---|
| 0 | 9.30 | 0.331 | 0.497 | 7.40 | 0.045 | 70.23 / 14.72 / 15.05 |
| 1 | 7.63 | 0.148 | 0.246 | 12.53 | 0.099 | 28.76 / 14.92 / 56.32 |
| 2 | 9.38 | 0.350 | 0.491 | 7.73 | 0.058 | 57.55 / 19.14 / 23.31 |
| 3 | 11.30 | 0.526 | 0.670 | 6.21 | 0.028 | 88.16 / 7.88 / 3.96 |
| 4 | 8.12 | 0.192 | 0.299 | 16.01 | 0.118 | 42.71 / 21.53 / 35.75 |
| 5 | 10.58 | 0.474 | 0.652 | 5.05 | 0.019 | 92.08 / 5.34 / 2.58 |
| 6 | 7.96 | 0.186 | 0.273 | 19.46 | 0.182 | 42.96 / 23.45 / 33.59 |

(La proporción de hogares con computadora, internet y la población de lengua indígena van de 0 a 1.) El contexto completo (33 variables) está en `contexto_k7.csv`.

### 3.4 Geografía

Las cuatro entidades con más lista nominal de cada grupo (% de la lista nominal del grupo; los nombres se verificaron contra el catálogo de entidades de `src/comun.py`):

| Grupo | Cuatro entidades principales | Suman |
|---|---|---|
| 0 | México 20.45 · Jalisco 14.03 · Guanajuato 10.26 · Veracruz 7.87 | 52.6% |
| 1 | México 22.62 · Guanajuato 15.58 · San Luis Potosí 8.33 · Veracruz 7.00 | 53.5% |
| 2 | Nuevo León 20.51 · Jalisco 17.45 · México 10.32 · San Luis Potosí 6.45 | 54.7% |
| 3 | Ciudad de México 15.03 · Chihuahua 8.67 · Puebla 8.13 · México 6.58 | 38.4% |
| 4 | Veracruz 16.11 · Guerrero 12.37 · Michoacán 10.90 · Puebla 10.61 | 50.0% |
| 5 | Ciudad de México 28.05 · México 22.52 · Baja California 7.90 · Puebla 5.57 | 64.0% |
| 6 | Chiapas 19.53 · Michoacán 15.32 · Puebla 13.89 · Guerrero 10.25 | 59.0% |

Los perfiles tienen un fuerte componente geográfico, sobre todo el 5 (la mitad de su lista nominal está en dos entidades) y el 6, con una V de Cramér de 0.385 entre perfil y entidad; el 38.6% de las secciones pertenece al perfil dominante de su estado. La versión por *bagging* del ensamble (k = 4) tenía una asociación aún mayor, de 0.51 (LEEME del ensamble, §4). El grupo 3 es el más repartido. La validación de T6 por entidad evita que el árbol memorice la geografía, pero no elimina que el contexto y la región vayan juntos.

### 3.5 Nombres de trabajo

**El equipo adoptó estos nombres de trabajo para poder referirse a los grupos** (los propuso Claude a partir de las variables de forma y del contexto). **No han pasado la prueba de nombre ciego (N3)** y pueden cambiarse. La estrategia de cada perfil (N2) está en el reporte final (§7.2).

| Grupo | Nombre de trabajo | Rasgos que lo definen |
|---|---|---|
| 0 | Descenso sostenido | Tendencia −1.77, nivel −2.78; la curva baja de 3.2 (2009) a −4.8 (2024), con un mínimo de −7.4 en 2021. Es el grupo más grande (23.4%) |
| 1 | Intermedias fuertes, brecha de género | Vaivén −6.00; brecha de género +9.05; 56% de su lista nominal es rural |
| 2 | Intermedias fuertes, brecha joven | Vaivén −7.32; brecha joven +7.78; nivel +5.48 |
| 3 | Presidenciales fuertes, urbano, en alza | Vaivén +4.49, tendencia +1.04; 88% de su lista nominal es urbana; contexto de mayor escolaridad y acceso a computadora |
| 4 | Alza volátil con pico en 2021 | Tendencia +1.85, volatilidad 7.46; pico de 9.3 en 2021; contexto rural y de mayor pobreza; el menos robusto (27.8% núcleo) |
| 5 | Regular, presidenciales fuertes, urbano | Volatilidad 2.04 (la menor); vaivén +4.69; 92% urbano; el más robusto (66.8% núcleo) |
| 6 | Alza fuerte y volátil | Tendencia +3.87, volatilidad 9.60; sube de −7.3 (2009) a 16.2 (2021); el mayor porcentaje de pobreza extrema y lengua indígena |

Robustez y estabilidad por grupo:

| Grupo | Núcleo, umbral 0.5 (% de su lista nominal) | Frontera del K-means (%) | Estabilidad media del ensamble | Jaccard bootstrap |
|---|---|---|---|---|
| 0 | 63.29 | 36.38 | 0.711 | 0.699 |
| 1 | 61.24 | 38.34 | 0.687 | 0.828 |
| 2 | 63.54 | 32.99 | 0.694 | 0.774 |
| 3 | 60.73 | 38.72 | 0.653 | 0.804 |
| 4 | 42.29 | 46.43 | 0.590 | 0.606 |
| 5 | 67.49 | 31.49 | 0.681 | 0.859 |
| 6 | 61.73 | 37.79 | 0.672 | 0.698 |

---

## 4. Despliegue

### 4.1 Paquete de resultados (`resultados/fase5/`)

| Archivo | Contenido |
|---|---|
| `tipologia_final_secciones.csv.gz` | Una fila por sección (clave `sid`): identificadores (`entidad`, `mun_ine`, `mun_inegi`, `distrito_federal_2024`, `tipo_seccion`, `LN_2024`), `grupo_k7` y `grupo_k6_sensibilidad`, variables z de la forma, variables de forma originales y `cambio_ajustado`, participación relativa de 2009 a 2024 (`r_*` y `rc_*`), `n_imputadas`, índice y margen del ensamble, razón d1/d2, `frontera_kmeans` y `clasificacion_robustez` |
| `perfiles_k7.csv` | Perfil por grupo (tabla 3.1 y robustez) |
| `curvas_medias_k7.csv` | Curvas medias por grupo, relativas y centradas |
| `contexto_k7.csv` | 33 variables de contexto y tipo de sección por grupo |
| `distribucion_entidad_k7.csv` | % de la lista nominal de cada grupo por entidad |
| `composicion_municipal_k7.csv` | % de la lista nominal de cada municipio en cada grupo, grupo dominante y % de núcleo (base del mapa municipal) |
| `resumen_evaluacion_fase5.json` | Resultados de todos los criterios |
| `reglas_arbol_t6.txt`, `t6_recall_por_grupo.csv` | Reglas del árbol de T6 y recall fuera de muestra |
| `sensibilidad_sin_imputar_grupos_k7.csv` | Prueba sin imputar, por grupo |
| `hipotesis_por_grupo_k7.csv` | Estabilidad por grupo y H1, H4 y H5 |
| `umbrales_v1_vs_vigentes.csv`, `t7_concordancia_pares.csv` | Criterios por modelo y k con ambas referencias; ARI por par de modelos |

### 4.2 Uso previsto

- **Consulta por sección:** unir por `sid` y leer `grupo_k7`, `clasificacion_robustez` y la razón d1/d2. Una sección en frontera no debe describirse con la etiqueta de su grupo como si fuera un caso típico.
- **Mapa municipal:** `composicion_municipal_k7.csv` por `mun_ine`, que da la mezcla de perfiles de cada municipio y no un solo perfil por municipio.
- **Descripción de perfiles:** con las variables continuas de §3 y no con los cortes, como pide T7.

### 4.3 Interpretación responsable

Los perfiles resumen patrones de participación de las **secciones electorales**; no describen personas ni permiten inferir comportamientos individuales. Las asociaciones con el contexto (ECEG 2020 y pobreza municipal) son descriptivas y de un solo corte. Los perfiles no deben leerse como juicios sobre la calidad de las elecciones.

### 4.4 Mantenimiento

La tipología es reproducible con la semilla 20261118. Al agregar una elección habría que repetir las fases 3 a 5: la forma, el nivel y la tendencia cambian, y con ellos los grupos y su robustez.

---

## 5. Revisión del proceso y limitaciones

1. **Error del script, corregido.** Una corrida anterior calculó el peor quintil de H5 con `cambio_ajustado` también para la versión sin tendencia. El script se corrigió y se volvió a correr; sus resultados no deben citarse.
2. **Criterios propios, validados.** Las operacionalizaciones de H1, H4 y H5 y el umbral de núcleo son propuestas de este trabajo. El equipo las validó: el Jaccard ≥ 0.75 se conservó por ser el umbral de Hennig; el umbral de núcleo pasó de 0.60 a 0.5 (regla de mayoría) y el de H5, de 1.5 puntual a un intervalo sobre 1 con caída real. Los dos cambios se decidieron después de ver los resultados, y los resultados anteriores se siguen reportando (§2.5 y §2.7).
3. **T6 no se cumple con el texto de la fase 1** (§2.3); se reporta además la referencia del azar balanceado como lectura complementaria.
4. **El índice del ensamble es una aproximación** para los grupos del K-means (§2.5).
5. **Los perfiles se describen con los mismos datos que los forman.** No hay una validación externa; T3 con la ventana 2009–2018 es la única prueba temporal y falla.
6. **k = 7 contra k = 6.** La regla de la fase 1 elige k = 7 y su ventaja en T3 no es ruido: frente a k = 6 la diferencia es de +0.004 (IC95 de −0.0004 a +0.010), y k = 7 tiene el mejor T3 en el 88% de 1,000 réplicas por municipios. k = 6 es k = 7 sin el grupo 4, que se reparte entre otros grupos; queda como sensibilidad, y la prueba sin imputar da resultados parecidos (ARI 0.957).
7. **Nombres provisionales y geografía.** Los nombres son de trabajo; el componente geográfico de los perfiles es fuerte.
8. **Prueba sin imputar** solo para el K-means, no para el ensamble.

---

## 6. Decisiones del equipo

1. **Umbral de núcleo del ensamble:** 0.5, regla de mayoría (§2.5).
2. **Operacionalizaciones de H1, H4 y H5:** se conservan el Jaccard ≥ 0.75 y los criterios de H1 y H4; H5 usa el intervalo de la sobrerrepresentación sobre 1 y exige caída real en la versión sin tendencia (§2.7).
3. **k = 7** para el informe final, con k = 6 como sensibilidad (§5, punto 6).
4. **Estrategia por perfil (N2):** cada perfil tiene una estrategia distinta, definida por objetivo, foco y canal (reporte final, §7.2), así que no se fusiona ninguno. **Sigue pendiente** la prueba de nombre ciego (N3) y decidir si los nombres de trabajo pasan a ser definitivos.

---

## 7. Reproducibilidad

Desde la raíz del repositorio, con los resultados de las fases 3 y 4 ya generados:

```
uv run src/fase5/Evaluacion_despliegue.py --prueba    # menos remuestreos; no escribe nada
uv run src/fase5/Evaluacion_despliegue.py             # corrida completa; escribe resultados/fase5/
```

El script lee la tabla analítica, la entrega del K-means, el índice del ensamble y las entregas de todos los modelos de `resultados/fase4/modelos/`. Se detiene si las secciones no coinciden en `sid` y orden, si la ficha no dice k = 7 o si el número de secciones sin imputar no es 53,050. Los remuestreos usan la semilla 20261118; repetir la corrida con los mismos insumos da los mismos resultados. Dependencias: `pandas`, `pyarrow`, `scikit-learn`, `numpy` y `scipy`.

## Referencias

- Chapman, P. et al. (2000). *CRISP-DM 1.0: Step-by-step data mining guide*. SPSS.
- Breiman, L., Friedman, J., Olshen, R. y Stone, C. (1984). *Classification and Regression Trees*. Wadsworth.
- Hennig, C. (2007). Cluster-wise assessment of cluster stability. *Computational Statistics & Data Analysis*, 52(1), 258–271.
- Hubert, L. y Arabie, P. (1985). Comparing partitions. *Journal of Classification*, 2, 193–218.
