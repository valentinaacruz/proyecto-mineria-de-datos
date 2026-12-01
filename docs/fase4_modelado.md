# Fase 4 de CRISP-DM: modelado

**Proyecto:** Trayectorias de participación electoral en México: segmentación de secciones electorales 2009–2024
**Versión:** 1.0 (30 de noviembre de 2026)
**Scripts:** `src/fase4/` · **Resultados:** `resultados/fase4/`

Este documento cubre las cuatro tareas de la fase 4 de CRISP-DM 1.0 (Chapman et al., 2000): selección de técnicas (§1), diseño de la prueba (§2), construcción de los modelos (§3 a §5) y evaluación de los modelos (§6). La evaluación del negocio, la descripción de los perfiles y el despliegue están en la fase 5 ([`docs/fase5_evaluacion_despliegue.md`](fase5_evaluacion_despliegue.md)).

---

## Resumen

| # | Resultado | Consecuencia |
|---|---|---|
| 1 | **Cuatro algoritmos con un protocolo común:** K-means sobre la forma sin nivel, K-means con DTW sobre la trayectoria centrada, mezcla de gaussianas y Ward sobre la forma. Mismas secciones, misma muestra, mismas 20 réplicas bootstrap y mismos 20 nulos | Los modelos se comparan con la misma vara y se pueden combinar sin volver a correrlos |
| 2 | **Solo el K-means sin nivel cumple T1, T2, T4 y T5 en todos los k** (T2 de 0.72 a 0.90). La regla de la fase 1 le asigna k = 7 | Es la tipología base que evalúa la fase 5 |
| 3 | **Ningún modelo cumple T3 junto con los demás criterios.** T3 favorece a los modelos que agrupan por nivel (fase 3, §7.6) | T3 solo elige k dentro de cada modelo |
| 4 | **Ward no es estable** (T2 de 0.22 a 0.26) y **DBSCAN no encuentra grupos separados**: a lo más dos regiones densas con ≥ 5% de las secciones, frente a una en los nulos | Los datos forman un continuo (riesgo R1) |
| 5 | **El ensamble por coasociación no cumple T2 y T4 en ningún k** (T2 de 0.47 a 0.60) | Se usa como capa de robustez (índice de estabilidad por sección), no como tipología |
| 6 | **Los algoritmos coinciden poco entre sí** (ARI de 0.15 a 0.41 con el mismo k) | Las conclusiones se apoyan en las variables de forma, no en los cortes (T7) |

---

## 1. Selección de técnicas

La propuesta comprometía tres algoritmos (fase 1, M2): K-means sobre las variables de forma, Ward y K-means con DTW sobre la trayectoria. El equipo acordó que **cada integrante probara un modelo distinto y que al final se combinaran en un ensamble** (fase 3, §6.1). Por eso se agregó un cuarto modelo, la mezcla de gaussianas, que asigna pertenencias graduales y sirve si los grupos se traslapan, y un diagnóstico de densidad con DBSCAN.

| Modelo | Autor | Entrada | Por qué esa entrada |
|---|---|---|---|
| K-means | Leonardo Negrete | `forma_sin_nivel` (5 variables z) | Ataca el riesgo R2: el nivel es el 67% de la varianza y, con él, los grupos serían «alto, medio, bajo» |
| K-means con DTW | Abraham Nava | Trayectoria centrada (6 elecciones) | Agrupa la serie misma, sin resumirla en variables |
| Mezcla de gaussianas | Valentina Cruz | `forma` (6 variables z) | Admite grupos elípticos y de tamaños distintos, y da la probabilidad de pertenencia |
| Ward | José Julián Pérez | `forma` (6 variables z) | Jerárquico: un solo árbol sirve para todos los k |
| DBSCAN y HDBSCAN (diagnóstico) | Valentina Cruz | Las tres entradas | Prueba directa del continuo: buscan grupos separados por zonas de baja densidad |

## 2. Diseño de la prueba

Todos los modelos usan el contrato de `src/modelado.py` (fase 3, §6): `ajustar(X, k, semilla)` devuelve una etiqueta por sección y `evaluar_modelo()` calcula, para k = 4 a 7:

- **T1:** silueta en la muestra fija de 8,000 secciones contra el percentil 95 de 20 nulos normales con la misma media y covarianza.
- **T2:** ARI medio entre la partición completa y 20 réplicas bootstrap que remuestrean los 2,461 municipios.
- **T3:** η² de la participación observada de 2021 y 2024 con grupos formados en la ventana 2009–2018, contra grupos al azar y contra los estados agrupados en k regiones.
- **T4 y T5:** grupo menor (% de la lista nominal) y η² del logaritmo de la lista nominal.

Cada modelo se ajusta 42 veces por k (1 completo, 20 nulos, 20 réplicas y 1 ventana) y entrega sus particiones (`particiones.csv.gz`), sus métricas (`metricas.csv`) y su ficha (`ficha.json`) en `resultados/fase4/modelos/<modelo>/`. La k de cada modelo se elige con la regla de la fase 1: entre los k que cumplen T2 y T4, el de mejor T3. La búsqueda de hiperparámetros es libre, pero se fija con criterios propios del modelo y nunca con T1–T5.

## 3. Los cuatro modelos

En las tablas, ✔ indica que se cumple el criterio. La silueta de T1 está en el espacio propio de cada modelo.

### 3.1 K-means sobre la forma sin nivel

`src/fase4/k_means_forma_sin_nivel.py` · Lloyd con k-means++, sobre las 60,934 secciones, sin submuestra.

- **Inicios.** `n_init` = 50, el menor valor con el que 20 semillas dan particiones casi idénticas (ARI mínimo ≥ 0.95 en todos los k; `estabilidad_inicializacion.csv`). Con un solo inicio, k = 5 era inestable (ARI mínimo de 0.48).
- **Diagnósticos de apoyo** (no eligen k): el estadístico *gap* frente a los nulos señala k = 6 (`gap_nulo.csv`); el codo está en `inercia_por_k.csv`; la clasificación de núcleo y frontera por sección (razón d1/d2) está en `nucleo_frontera.csv.gz`.

| k | T1: silueta / p95 del nulo | T2: ARI bootstrap | T3: R² medio | T4: grupo menor (% LN) | T5: η² | Cumple T2 y T4 |
|---|---|---|---|---|---|---|
| 4 | 0.211 / 0.149 ✔ | 0.896 ✔ | 0.034 ✘ | 16.27 ✔ | 0.006 ✔ | sí |
| 5 | 0.183 / 0.145 ✔ | 0.790 ✔ | 0.031 ✘ | 10.86 ✔ | 0.015 ✔ | sí |
| 6 | 0.172 / 0.142 ✔ | 0.831 ✔ | 0.035 ✘ | 8.94 ✔ | 0.020 ✔ | sí |
| 7 | 0.174 / 0.139 ✔ | 0.723 ✔ | 0.039 ✘ | 6.94 ✔ | 0.025 ✔ | sí |

**k elegido: 7.** Los cuatro k cumplen T2 y T4, y k = 7 tiene el mejor T3. La ventaja es pequeña, pero no es ruido: frente a k = 6, k = 7 tiene el mejor T3 en el 88% de 1,000 réplicas por municipios (fase 5).

### 3.2 K-means con DTW sobre la trayectoria centrada

`src/fase4/k_means_dtw.py` · Baricentros DBA ajustados en 5,000 secciones y asignación DTW exacta a todas.

- **Banda de Sakoe-Chiba de radio 1.** Con seis puntos fijos, un DTW sin restricción puede alinear una intermedia con una presidencial (riesgo R8); la banda conserva el orden de las elecciones.
- **Distancia.** La silueta y la asignación usan un núcleo propio de DTW, verificado contra `tslearn.cdist_dtw` (diferencia máxima 0) al inicio de cada corrida. Las siluetas de T1 y de los nulos se calculan con la misma distancia.
- **Tiempo.** Es el modelo más lento (52 minutos); se corre un k por proceso, con puntos de control.

| k | T1: silueta / p95 del nulo | T2: ARI bootstrap | T3: R² medio | T4: grupo menor (% LN) | T5: η² | Cumple T2 y T4 |
|---|---|---|---|---|---|---|
| 4 | 0.204 / 0.160 ✔ | 0.665 ✔ | 0.045 ✘ | 9.48 ✔ | 0.005 ✔ | sí |
| 5 | 0.160 / 0.161 ✘ | 0.541 ✘ | 0.052 ✘ | 7.78 ✔ | 0.011 ✔ | no |
| 6 | 0.175 / 0.144 ✔ | 0.572 ✘ | 0.049 ✘ | 6.18 ✔ | 0.014 ✔ | no |
| 7 | 0.154 / 0.131 ✔ | 0.452 ✘ | 0.054 ✘ | 5.34 ✔ | 0.024 ✔ | no |

**k elegido: 4**, el único que cumple T2.

### 3.3 Mezcla de gaussianas sobre la forma

`src/fase4/mezcla_gaussiana.py` · EM con covarianza completa, 5 inicios; cada sección va al componente de mayor probabilidad posterior.

- **Especificación.** La covarianza completa tiene el menor BIC en todos los k de 2 a 10, frente a la diagonal, la compartida y la esférica (`seleccion_bic.csv`). Se eligió por BIC, antes de la evaluación común, para no ajustar el modelo a la vara con la que se evalúa.
- **Pertenencias.** La probabilidad máxima media va de 0.80 (k = 4) a 0.73 (k = 7), y entre el 19% y el 29% de las secciones tiene una probabilidad máxima menor que 0.6 (`incertidumbre.csv`). Las probabilidades de cada componente están en `pertenencias.csv.gz`.

| k | T1: silueta / p95 del nulo | T2: ARI bootstrap | T3: R² medio | T4: grupo menor (% LN) | T5: η² | Cumple T2 y T4 |
|---|---|---|---|---|---|---|
| 4 | 0.096 / 0.123 ✘ | 0.589 ✘ | 0.066 ✘ | 17.12 ✔ | 0.015 ✔ | no |
| 5 | 0.109 / 0.111 ✘ | 0.659 ✔ | 0.057 ✘ | 11.93 ✔ | 0.017 ✔ | sí |
| 6 | 0.105 / 0.102 ✔ | 0.603 ✔ | 0.114 ✘ | 9.68 ✔ | 0.037 ✔ | sí |
| 7 | 0.101 / 0.105 ✘ | 0.480 ✘ | 0.146 ✔ | 4.87 ✘ | 0.042 ✔ | no |

**k elegido: 6**, que cumple T2 y T4 y tiene mejor T3 que k = 5. Su T1 se cumple por apenas 0.003. La silueta penaliza los componentes elípticos y traslapados de la mezcla, porque no optimiza distancias euclidianas.

### 3.4 Ward sobre la forma

`src/fase4/ward_forma.py` · Enlace de Ward exacto sobre las 60,934 secciones con `fastcluster.linkage_vector` (cadena de vecinos más cercanos, memoria lineal).

- **Por qué exacto.** La fase 1 (§4.2) advertía que Ward no escala con la matriz de distancias completa (~1,860 millones de pares), y el contrato permitía ajustarlo en una submuestra y asignar el resto al centroide más cercano. El algoritmo de memoria lineal forma el árbol completo en unos 10 segundos. La variante con submuestra (`sensibilidad_submuestra.csv`) da T2 de 0.40 a 0.61 sin un patrón claro según el tamaño de la submuestra, y se parece más a K-means (ARI de 0.40 a 0.77). Se entregó la versión exacta para no elegir el tamaño de la submuestra después de ver T2.
- **Verificación.** Coincide con `scipy.cluster.hierarchy.linkage(method="ward")` en 3,000 secciones (ARI = 1 para k = 4 a 7).

| k | T1: silueta / p95 del nulo | T2: ARI bootstrap | T3: R² medio | T4: grupo menor (% LN) | T5: η² | Cumple T2 y T4 |
|---|---|---|---|---|---|---|
| 4 | 0.083 / 0.066 ✔ | 0.219 ✘ | 0.037 ✘ | 13.47 ✔ | 0.006 ✔ | no |
| 5 | 0.080 / 0.053 ✔ | 0.246 ✘ | 0.079 ✘ | 8.06 ✔ | 0.009 ✔ | no |
| 6 | 0.084 / 0.045 ✔ | 0.255 ✘ | 0.085 ✘ | 3.76 ✘ | 0.017 ✔ | no |
| 7 | 0.082 / 0.041 ✔ | 0.258 ✘ | 0.202 ✔ | 3.76 ✘ | 0.017 ✔ | no |

**Sin k elegido**: ningún k cumple T2. Los cortes superiores del árbol cambian al remuestrear municipios, algo coherente con datos que forman un continuo.

## 4. Diagnóstico de densidad (DBSCAN y HDBSCAN)

`src/fase4/dbscan_densidad.py` · Resultados en `resultados/fase4/dbscan/`.

DBSCAN no recibe k: encuentra los grupos separados por zonas de baja densidad y marca el resto como ruido. Si hubiera perfiles naturales, debería separarlos para algún par de parámetros y separarlos mejor que en los nulos. Por eso es un diagnóstico y no un miembro del ensamble: forzarlo a k grupos daría un grupo con casi todas las secciones y otros diminutos.

- **Barrido.** En las tres entradas, `min_samples` de 6, 12, 25, 50 y 100 y `eps` en los percentiles 5 a 95 de la distancia al vecino número `min_samples` (50 configuraciones por entrada), más HDBSCAN. El mismo `eps` se aplica a los nulos.
- **Resultado.** Ninguna entrada muestra más de dos regiones densas con al menos 5% de las secciones; los nulos muestran una. No hay grupos separados por zonas vacías.
- **Modos densos** (`modos_densos.csv`). La segunda región densa de la trayectoria centrada tiene el 5.5% de la lista nominal y un vaivén invertido: vota más en las intermedias que en las presidenciales. Está sobrerrepresentada en Nuevo León (10.4 veces su peso), Sonora, Colima, Jalisco y Querétaro. Cuatro de ellos eligieron gubernatura en las intermedias de 2015 y 2021, lo que es consistente con el efecto de las elecciones locales concurrentes.

## 5. Ensambles y árbol explicativo

### 5.1 Ensamble por coasociación (el del equipo)

`src/fase4/ensamble_coasociacion.py` · Detalle en [`resultados/fase4/ensamble/LEEME.md`](../resultados/fase4/ensamble/LEEME.md).

Entran las particiones que cumplen T2 y T4: DTW con k = 4, K-means con k = 4 a 7 y mezcla de gaussianas con k = 5 y 6; cada modelo pesa un tercio. La coasociación se calcula en la muestra de 8,000 secciones, se agrupa con enlace promedio y se extiende a todas las secciones con tablas de contingencia. Cada sección recibe un índice de estabilidad: su coasociación media con su grupo.

**Ningún k cumple T2 y T4** (T2 de 0.47 a 0.60; el enlace promedio deja un grupo residual de 2.5% a 3.5% de la lista nominal). Un consenso por *one-hot*, evaluado con una regla fijada antes de ver su T2, elimina el grupo residual, pero su T2 sigue entre 0.50 y 0.54. Por esa regla, el ensamble se usa como **capa de robustez**: su índice dice qué secciones agrupa igual la mayoría de los modelos. La fase 5 lo combina con la frontera del K-means para clasificar núcleo y frontera.

### 5.2 Ensamble por *bagging* (comparación)

`src/fase4/ensamble_bagging.py` · Detalle en [`resultados/fase4/ensamble_v1_julian/LEEME.md`](../resultados/fase4/ensamble_v1_julian/LEEME.md).

Construye el consenso con las 140 particiones de las réplicas bootstrap. En k = 4 cumple T1, T4 y su propia prueba de estabilidad (0.69), pero esa prueba compara mitades de réplicas que ya se usaron para construirlo, así que no es comparable con el T2 de los modelos. Además, no se reprodujo entre máquinas y reproduce sobre todo al K-means (ARI de 0.71). Se conserva como punto de comparación.

### 5.3 Árbol explicativo (M3)

`src/fase4/arbol_cart.py` · Primera versión sobre el ensamble por *bagging* (k = 4), en `resultados/fase4/arbol/`. Mostró que los perfiles siguen mucho la geografía estatal (V de Cramér de 0.51). El árbol que evalúa T6 sobre la tipología base está en la fase 5 (§2.3).

## 6. Evaluación de los modelos y elección de la tipología base

- **Concordancia (T7).** El ARI entre los cuatro modelos con el mismo k va de 0.15 a 0.41; el par más cercano es K-means y mezcla de gaussianas, y el más lejano a los demás es DTW. Con un ARI medio menor que 0.3, las conclusiones se apoyan en las variables de forma y no en las fronteras entre grupos.
- **Umbrales originales y vigentes.** Ninguna de las 20 combinaciones de modelo y k (incluido el ensamble) cumple T1 a T5, ni con la referencia original de T3 (32 entidades) ni con la vigente (k regiones).
- **Tipología base.** El K-means sobre la forma sin nivel es el único modelo que cumple T1, T2, T4 y T5 en todos los k, y es más estable que cualquier consenso. Se adopta con k = 7 y k = 6 como sensibilidad. La fase 5 lo evalúa y describe los siete perfiles.

## 7. Reproducibilidad

Desde la raíz del repositorio, con los datos de la fase 3 generados:

```
uv run src/fase4/k_means_forma_sin_nivel.py --estabilidad   # fija n_init
uv run src/fase4/k_means_forma_sin_nivel.py                 # ~4 min
uv run src/fase4/k_means_forma_sin_nivel.py --diagnosticos
uv run src/fase4/k_means_dtw.py                             # ~52 min, un k por vez con puntos de control
uv run src/fase4/mezcla_gaussiana.py --bic
uv run src/fase4/mezcla_gaussiana.py                        # ~5 min
uv run src/fase4/ward_forma.py                              # ~7 min (requiere fastcluster)
uv run src/fase4/dbscan_densidad.py                         # ~26 min
uv run src/fase4/dbscan_densidad.py --perfiles
uv run src/fase4/ensamble_coasociacion.py
```

Cada script acepta `--prueba` (2 réplicas y 2 nulos, sin guardar) y no reemplaza una entrega existente sin `--sobrescribir`. Todos usan la semilla 20261118.

## Referencias

- Chapman, P. et al. (2000). *CRISP-DM 1.0: Step-by-step data mining guide*. SPSS.
- Ester, M., Kriegel, H.-P., Sander, J. y Xu, X. (1996). A density-based algorithm for discovering clusters in large spatial databases with noise. *KDD-96*, 226–231.
- Fred, A. L. N. y Jain, A. K. (2005). Combining multiple clusterings using evidence accumulation. *IEEE Transactions on Pattern Analysis and Machine Intelligence*, 27(6), 835–850.
- Petitjean, F., Ketterlin, A. y Gançarski, P. (2011). A global averaging method for dynamic time warping, with applications to clustering. *Pattern Recognition*, 44(3), 678–693.
- Sakoe, H. y Chiba, S. (1978). Dynamic programming algorithm optimization for spoken word recognition. *IEEE Transactions on Acoustics, Speech, and Signal Processing*, 26(1), 43–49.
- Strehl, A. y Ghosh, J. (2002). Cluster ensembles: A knowledge reuse framework for combining multiple partitions. *Journal of Machine Learning Research*, 3, 583–617.
- Ward, J. H. (1963). Hierarchical grouping to optimize an objective function. *Journal of the American Statistical Association*, 58(301), 236–244.
