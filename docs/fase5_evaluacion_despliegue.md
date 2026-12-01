# Fase 5 de CRISP-DM: evaluación y despliegue de la tipología

**Proyecto:** Trayectorias de participación electoral en México: segmentación de secciones electorales 2009–2024
**Script:** `src/fase5/Evaluacion_despliegue.py` · **Resultados:** `resultados/fase5/`
**Autor:** Abraham Nava Villavicencio · **Asistencia:** Claude (Anthropic), en el diseño del script de evaluación y en la redacción
**Versión:** borrador 1 (30 de noviembre de 2026). Las decisiones marcadas con ⚑ siguen abiertas.

Este documento cubre la parte de la fase 5 que corresponde a la **evaluación integral y al paquete de despliegue de la tipología base**: el K-means sobre la forma sin nivel (Leonardo) con k = 7, más la capa de robustez que aporta el ensamble de coasociación. Reúne las validaciones que comprometieron las fases 1 y 3 para esta fase: T6, T7, la prueba sin imputar, las hipótesis H1, H4 y H5 y el reporte con los umbrales v1 y vigentes. **No incluye** los nombres definitivos de los perfiles, la estrategia por perfil (N2), la prueba de nombre ciego (N3) ni el informe final. Todas las cifras salen de `resultados/fase5/` y de las entregas de la fase 4.

---

## Resumen

| # | Resultado | Consecuencia |
|---|---|---|
| 1 | **La tipología base cumple T1, T2, T4 y T5 con k = 7** (silueta 0.174 contra 0.139 del nulo; ARI bootstrap 0.72; grupo menor 6.9% de la lista nominal; η² del tamaño 0.025). No cumple T3 | T3 es esperable que falle en un modelo sin nivel (fase 3, §7.6); no es un defecto del modelo |
| 2 | **Ningún modelo ni k cumple los cinco criterios T1–T5, ni con los umbrales v1 ni con los vigentes** (0 de 20 combinaciones). T3 cambia de veredicto en 2 de 20 filas, y en ambas fallan otros criterios | El cambio de la referencia de T3 (32 entidades → k regiones) no altera ninguna conclusión |
| 3 | **T6 no se cumple:** exactitud balanceada de 0.290 con validación cruzada por entidad, contra 0.302 que pide el texto de la fase 1 (clase mayoritaria + 10 pp), por 1.2 pp. Con el azar balanceado (1/k + 10 pp = 0.243) sí se cumpliría, y se conserva como lectura complementaria | El equipo adoptó el texto de la fase 1 como veredicto oficial. El contexto caracteriza los perfiles de forma moderada, no los predice |
| 4 | **T7: el ARI medio entre los cuatro algoritmos es 0.29, 0.27, 0.27 y 0.23** para k = 4 a 7 | Menor que 0.3 en todos los k: las conclusiones se apoyan en las variables de forma y no en cortes rígidos (fase 1) |
| 5 | **Robustez:** 53.5% de la lista nominal es núcleo (estable en el K-means y en el ensamble) y 36.7% cae en la frontera del K-means. La parte del ensamble depende mucho del umbral: con 0.5, 0.6 y 0.7 queda como estable el 94.0%, 77.3% y 46.9% de la lista nominal | La etiqueta «núcleo» no es una frontera natural; su umbral es una propuesta (⚑) |
| 6 | **Sin las 7,884 secciones imputadas** el modelo apenas cambia: ARI de 0.955 (piso de ruido de 0.982), centroides desplazados a lo más 0.09 desviaciones estándar y entre 97.1% y 99.2% de las secciones conservan su grupo | La imputación municipal no distorsiona los perfiles de forma apreciablemente |
| 7 | **H1 y H4 no se sostienen. H5:** `cambio_ajustado` crudo es negativo en los grupos 0, 1 y 2 (44.5% de la lista nominal), pero casi todo es la tendencia (el efecto se reduce entre 79% y 97% al quitarla). Sin la tendencia, el criterio de H5 se cumple en los grupos 2, 4 y 6, con efectos de alrededor de 1 pp y por márgenes estrechos | H5 se sostiene solo débilmente y no en un único grupo (⚑) |
| 8 | **Siete perfiles descritos** por forma, curva media, contexto y geografía, con nombres de trabajo adoptados por el equipo | La estrategia por perfil y la prueba de nombre ciego siguen pendientes (N2, N3) |
| 9 | **Paquete de despliegue:** tabla sección → perfil (clave `sid`), perfiles, curvas, contexto, distribución por entidad y composición municipal | Queda lista para el mapa municipal y la consulta por sección (N4) |

---

## 1. Alcance, insumos y criterios

### 1.1 Qué se evalúa

La recomendación del ensamble (LEEME del ensamble, §5) es usar como **tipología base** el K-means sobre `forma_sin_nivel` (5 variables z, sin el nivel), con k = 7 elegido por la regla de la fase 1 (entre los k que cumplen T2 y T4, el de mejor T3) y k = 6 como sensibilidad. El ensamble de coasociación no cumple los criterios como consenso; se usa como **capa de robustez**.

### 1.2 Insumos

| Insumo | Origen |
|---|---|
| Tabla analítica (60,934 secciones × 84 columnas) | Fase 3, `tabla_analitica.parquet` |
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
| Hipótesis H1, H4 y H5 (`cambio_ajustado`) | Fase 1, §3.2; fase 3, §3.1 | 2.7 |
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

**Sobre la elección de k = 7.** La regla de la fase 1 la determina: los cuatro k (4 a 7) cumplen T2 y T4, y k = 7 tiene el mejor T3 (0.0386). Conviene tener presente que T3 sube solo ligeramente con k (0.0338, 0.0306, 0.0347 y 0.0386 para k = 4 a 7), que k = 7 tiene el T2 más bajo de los cuatro (0.90, 0.79, 0.83 y 0.72) y que el criterio de Tibshirani que reporta la ficha del modelo señala k = 6. Por eso se mantiene k = 6 como sensibilidad (§2.6) y el equipo decidirá cuál presenta (⚑).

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

Cada sección tiene dos indicadores:

- **Frontera del K-means:** razón d1/d2 ≥ 0.8 entre la distancia al grupo más cercano y al segundo más cercano (centroides = medias de cada grupo). El script reproduce la cifra de la ficha del modelo (36.65% de la lista nominal, contra 36.6%), y el centroide más cercano coincide con la etiqueta entregada en el 99.93% de las secciones.
- **Estabilidad del ensamble:** índice de coasociación media con su propio grupo del consenso (`estabilidad_k7`), considerada «estable» si es ≥ 0.60. **Ninguna fase fija ese umbral: es una propuesta de este script (⚑).**

| Clasificación | Secciones | Lista nominal |
|---|---|---|
| Núcleo (no frontera y estable en el ensamble) | 52.11% | 53.45% |
| Estable solo en el ensamble | 23.57% | 23.79% |
| Estable solo en el K-means (no frontera, poco estable en el ensamble) | 10.07% | 9.89% |
| Frontera (frontera y poco estable en el ensamble) | 14.26% | 12.86% |

**Sensibilidad al umbral del ensamble.**

| Umbral de estabilidad | Secciones estables | Lista nominal estable |
|---|---|---|
| 0.50 | 92.93% | 93.95% |
| 0.60 (usado) | 75.67% | 77.25% |
| 0.70 | 44.09% | 46.94% |

La parte del ensamble cambia 31 puntos entre 0.6 y 0.7: **no hay una frontera natural en 0.60** y el tamaño del núcleo depende de esa decisión.

**Salvedades.** (a) `estabilidad_k7` mide la coherencia con los grupos del **consenso**, que coinciden con los del K-means k = 7 solo con ARI 0.41, y en k = 7 solo el K-means aporta una partición (LEEME del ensamble, §3.1 y §3.3); el cruce con el K-means es por eso una aproximación. (b) La robustez va con la regularidad: el grupo 5, de menor volatilidad, es el más robusto (66.76% de su lista nominal es núcleo) y el grupo 4, de mayor volatilidad después del 6, el menos (27.79%).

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

**Operacionalización.** La fase 1 enuncia las hipótesis; el script las convierte en criterios medibles. Estas operacionalizaciones son **propuestas de este trabajo** (no las fija ninguna fase), quedaron escritas en el script antes de ver los resultados y no se modificaron después.

| Hipótesis | Criterio en el script |
|---|---|
| Grupo «estable» | Jaccard medio ≥ 0.75 con su mejor grupo en las 20 réplicas bootstrap de K-means k = 7 (Hennig, 2007) |
| H1 | Grupo estable con mediana de nivel ≥ P75 y mediana de volatilidad ≤ la mediana global |
| H4 | Grupo estable con mediana de nivel ≤ P25 y \|media de tendencia\| ≤ 0.25 desviaciones estándar |
| H5 | IC95 de la media de `cambio_ajustado` < 0 y peso en el peor quintil ≥ 1.5 veces su peso en la lista nominal |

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

Cuatro grupos son estables (1, 2, 3 y 5); los grupos 0, 4 y 6 no lo son. **Ningún grupo cumple H1 ni H4.** Los valores de P25 y P75 del nivel y de la mediana global de volatilidad que usó el script están en `resumen_evaluacion_fase5.json` (`umbrales_H1_H4`). ⚑ Falta copiarlos aquí para señalar qué condición no cumple cada grupo. Como el nivel no entra al agrupamiento, estas dos hipótesis, que exigen niveles extremos, solo pueden cumplirse por la relación entre la forma y el nivel.

**H5.** `cambio_ajustado` es el nivel de 2018–2024 menos el esperado por regresión a la media desde 2009–2015 (pp). Se evalúa solo con las 53,050 secciones sin imputar, porque el nivel de 2009–2015 de las imputadas es contrafactual (fase 3, §2.1). Los intervalos son de 1,000 remuestreos de municipios.

| Grupo | `cambio_ajustado` crudo: media [IC95] | Peso en el peor quintil / peso en la lista nominal (crudo) | Sin la tendencia: media [IC95] | Peso en el peor quintil / peso en la lista nominal (residuo) |
|---|---|---|---|---|
| 0 | −6.464 [−7.196, −5.695] | 2.180 | −0.179 [−0.594, 0.226] | 0.973 |
| 1 | −5.768 [−6.343, −5.166] | 2.036 | −0.887 [−1.239, −0.528] | 1.396 |
| 2 | −4.868 [−5.394, −4.337] | 1.822 | −1.041 [−1.391, −0.660] | **1.512** |
| 3 | 3.676 [2.969, 4.400] | 0.106 | 1.251 [0.681, 1.779] | 0.592 |
| 4 | 3.555 [3.050, 4.091] | 0.232 | −1.236 [−1.663, −0.833] | **1.677** |
| 5 | 1.469 [0.593, 2.219] | 0.224 | 1.130 [0.619, 1.554] | 0.412 |
| 6 | 10.153 [9.620, 10.661] | 0.032 | −0.939 [−1.321, −0.554] | **1.601** |

- **Con `cambio_ajustado` crudo, H5 se cumple en los grupos 0, 1 y 2**, que suman el 44.47% de la lista nominal y son los de tendencia negativa (−1.77, −1.29 y −1.00). No está concentrado en un solo grupo.
- **Es casi todo la tendencia.** `cambio_ajustado` correlaciona 0.873 con la tendencia (fase 3, §3.1) y la tendencia entra al agrupamiento, así que un grupo de caída lo tiene casi por construcción. Al quitarla, la media de los grupos 0, 1 y 2 se reduce 97%, 85% y 79%, y en el grupo 0 el intervalo incluye al cero. Quedan efectos de alrededor de 1 pp o menos.
- **Sin la tendencia, el criterio se cumple en los grupos 2, 4 y 6** (IC95 del residuo < 0 y peso en el peor quintil del residuo ≥ 1.5 veces su peso en la lista nominal): 1.512, 1.677 y 1.601. Quedan fuera el grupo 1 (residuo significativamente negativo, pero con 1.396) y el grupo 0 (el intervalo incluye al cero, 0.973).
- **El resultado es frágil.** El grupo 2 pasa por 0.012 y el grupo 1 se queda a 0.104 del umbral de 1.5. Ese umbral es una propuesta fijada antes de ver los resultados y no se ajusta después de verlos. Los efectos son pequeños (residuos de −0.94 a −1.24 pp), y de los tres grupos solo el 2 es estable (Jaccard 0.774); los grupos 4 y 6 tienen 0.606 y 0.698.
- **Los grupos 4 y 6** tienen un cambio crudo positivo (3.56 y 10.15) y un residuo negativo: mejoran algo menos de lo que su tendencia, alta, implicaría. No es un deterioro en el sentido de H5.
- **Lectura.** H5 no se concentra en un solo grupo y, descontada la tendencia, se sostiene solo de forma débil. Esta tabla es la de la segunda corrida: la primera calculó la sobrerrepresentación de la versión sin tendencia con el peor quintil de `cambio_ajustado` (error del script, ya corregido), y su veredicto para los grupos 1 y 2 no es válido y no debe citarse. Los promedios y los intervalos no cambiaron entre las dos corridas.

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

Las cuatro entidades con más lista nominal de cada grupo (% de la lista nominal del grupo; nombres según la clave de entidad del INE, ⚑ verificar contra el catálogo del repositorio):

| Grupo | Cuatro entidades principales | Suman |
|---|---|---|
| 0 | México 20.45 · Jalisco 14.03 · Guanajuato 10.26 · Veracruz 7.87 | 52.6% |
| 1 | México 22.62 · Guanajuato 15.58 · San Luis Potosí 8.33 · Veracruz 7.00 | 53.5% |
| 2 | Nuevo León 20.51 · Jalisco 17.45 · México 10.32 · San Luis Potosí 6.45 | 54.7% |
| 3 | Ciudad de México 15.03 · Chihuahua 8.67 · Puebla 8.13 · México 6.58 | 38.4% |
| 4 | Veracruz 16.11 · Guerrero 12.37 · Michoacán 10.90 · Puebla 10.61 | 50.0% |
| 5 | Ciudad de México 28.05 · México 22.52 · Baja California 7.90 · Puebla 5.57 | 64.0% |
| 6 | Chiapas 19.53 · Michoacán 15.32 · Puebla 13.89 · Guerrero 10.25 | 59.0% |

Los perfiles tienen un fuerte componente geográfico, sobre todo el 5 (la mitad de su lista nominal está en dos entidades) y el 6, lo que concuerda con la V de Cramér de 0.51 que el árbol de Julián encontró entre perfiles y entidad (LEEME del ensamble, §4). El grupo 3 es el más repartido. La validación de T6 por entidad evita que el árbol memorice la geografía, pero no elimina que el contexto y la región vayan juntos.

### 3.5 Nombres de trabajo

**El equipo adoptó estos nombres de trabajo para poder referirse a los grupos** (los propuso Claude a partir de las variables de forma y del contexto). **No pasaron la prueba de nombre ciego (N3) ni tienen estrategia asociada (N2)**, y pueden cambiarse.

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

| Grupo | Núcleo (% de su lista nominal) | Frontera del K-means (%) | Estabilidad media del ensamble | Jaccard bootstrap |
|---|---|---|---|---|
| 0 | 47.15 | 36.38 | 0.711 | 0.699 |
| 1 | 55.61 | 38.34 | 0.687 | 0.828 |
| 2 | 60.37 | 32.99 | 0.694 | 0.774 |
| 3 | 52.54 | 38.72 | 0.653 | 0.804 |
| 4 | 27.79 | 46.43 | 0.590 | 0.606 |
| 5 | 66.76 | 31.49 | 0.681 | 0.859 |
| 6 | 60.06 | 37.79 | 0.672 | 0.698 |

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

1. **Error del script, corregido.** La primera corrida calculó el peor quintil de H5 con `cambio_ajustado` también para la versión sin tendencia. El script se corrigió y se volvió a correr; los resultados de §2.7 son los de la segunda corrida. El veredicto de la primera corrida para H5 sin tendencia (grupos 1 y 2) no es válido.
2. **Criterios propios.** Las operacionalizaciones de H1, H4 y H5 y el umbral de núcleo (0.60) son propuestas de este trabajo; se fijaron antes de ver los resultados y no se cambiaron. H1 y H4 son criterios estrictos y podrían definirse de otra forma.
3. **T6 no se cumple con el texto de la fase 1** (§2.3); se reporta además la referencia del azar balanceado como lectura complementaria.
4. **El índice del ensamble es una aproximación** para los grupos del K-means (§2.5).
5. **Los perfiles se describen con los mismos datos que los forman.** No hay una validación externa; T3 con la ventana 2009–2018 es la única prueba temporal y falla.
6. **k = 7 contra k = 6.** La regla de la fase 1 elige k = 7, pero con el T2 más bajo y un grupo de 6.9% de la lista nominal; k = 6 queda como sensibilidad y la prueba sin imputar da resultados parecidos (ARI 0.957).
7. **Nombres provisionales y geografía.** Los nombres son de trabajo; el componente geográfico de los perfiles es fuerte.
8. **Prueba sin imputar** solo para el K-means, no para el ensamble.

---

## 6. Decisiones abiertas ⚑

1. **Umbral de núcleo del ensamble:** 0.60 es una propuesta y el resultado es sensible a él (§2.5).
2. **Operacionalizaciones de H1, H4 y H5:** son propuestas de este trabajo y H5 sin tendencia pasa por márgenes estrechos (1.512 contra 1.5 en el grupo 2; 1.396 en el grupo 1, que no pasa). Si el equipo quiere otros criterios, debe registrarlo en la tabla de versiones y reconocer que ya se vieron los resultados.
3. **k = 7 o k = 6** para el informe final (fase 1: N1 pide entre 4 y 7 perfiles; N2, fusionar los que lleven la misma estrategia).
4. **Estrategia por perfil (N2) y prueba de nombre ciego (N3)**, y si los nombres de trabajo pasan a ser definitivos.
5. **Nombres de entidad** de §3.4: verificar contra el catálogo.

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
