# K-means con DTW sobre la trayectoria centrada (Abraham Nava)

**k elegido: 4**, el único que cumple T2 (0.665). Detalle en [`docs/fase4_modelado.md`](../../../../docs/fase4_modelado.md), §3.2.

- **Entrada:** la trayectoria centrada (participación relativa menos el nivel de la sección) en las seis elecciones.
- **Algoritmo:** K-means con *Dynamic Time Warping* y banda de Sakoe-Chiba de radio 1, para no alinear una intermedia con una presidencial. Baricentros DBA ajustados en 5,000 secciones y asignación DTW exacta a todas. La silueta y la asignación usan un núcleo propio de DTW, verificado contra `tslearn.cdist_dtw`.
- **Regenerar:** `uv run src/fase4/k_means_dtw.py` (unos 52 minutos; un k por vez con puntos de control, que se juntan con `--unir`).

| Archivo | Contenido |
|---|---|
| `particiones.csv.gz` | Etiquetas por sección para k = 4 a 7, réplicas bootstrap y ventana 2009–2018 |
| `metricas.csv` | T1 a T5, silueta y Davies-Bouldin por k |
| `ficha.json` | Parámetros, semilla, k elegido y notas |

| k | T1: silueta / p95 del nulo | T2 | T4: grupo menor (% LN) |
|---|---|---|---|
| 4 | 0.204 / 0.160 | 0.665 | 9.48 |
| 5 | 0.160 / 0.161 | 0.541 | 7.78 |
| 6 | 0.175 / 0.144 | 0.572 | 6.18 |
| 7 | 0.154 / 0.131 | 0.452 | 5.34 |
