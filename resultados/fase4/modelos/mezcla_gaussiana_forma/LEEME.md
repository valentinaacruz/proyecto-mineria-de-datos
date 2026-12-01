# Mezcla de gaussianas sobre la forma (Valentina Cruz)

**k elegido: 6** (cumple T2 y T4; T1 por 0.003). Detalle en [`docs/fase4_modelado.md`](../../../../docs/fase4_modelado.md), §3.3.

- **Entrada:** `forma`, las seis variables de forma estandarizadas, con el nivel.
- **Algoritmo:** EM con covarianza completa y 5 inicios; cada sección va al componente de mayor probabilidad posterior. La covarianza completa se eligió por BIC frente a la diagonal, la compartida y la esférica, antes de la evaluación común.
- **Regenerar:** `uv run src/fase4/mezcla_gaussiana.py --bic` y luego sin banderas (unos 5 minutos).

| Archivo | Contenido |
|---|---|
| `particiones.csv.gz` | Etiquetas por sección para k = 4 a 7, réplicas bootstrap y ventana 2009–2018 |
| `metricas.csv` | T1 a T5, silueta y Davies-Bouldin por k |
| `ficha.json` | Parámetros, semilla, k elegido y notas |
| `seleccion_bic.csv` | BIC por tipo de covarianza, k de 2 a 10 y entrada |
| `pertenencias.csv.gz` | Probabilidad de cada componente por sección y k (en milésimas enteras) |
| `incertidumbre.csv` | Probabilidad máxima, margen y entropía por k |

| k | T1: silueta / p95 del nulo | T2 | T4: grupo menor (% LN) | Probabilidad máxima media |
|---|---|---|---|---|
| 4 | 0.096 / 0.123 | 0.589 | 17.12 | 0.80 |
| 5 | 0.109 / 0.111 | 0.659 | 11.93 | 0.78 |
| 6 | 0.105 / 0.102 | 0.603 | 9.68 | 0.75 |
| 7 | 0.101 / 0.105 | 0.480 | 4.87 | 0.73 |
