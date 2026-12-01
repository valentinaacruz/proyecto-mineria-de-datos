# Ward sobre la forma (José Julián Pérez)

**Sin k elegido:** ningún k cumple T2 (ARI de 0.22 a 0.26). Detalle en [`docs/fase4_modelado.md`](../../../../docs/fase4_modelado.md), §3.4.

- **Entrada:** `forma`, las seis variables de forma estandarizadas, con el nivel.
- **Algoritmo:** enlace de Ward exacto sobre las 60,934 secciones con `fastcluster.linkage_vector` (memoria lineal, unos 10 segundos por árbol). Un mismo árbol se corta en k = 4 a 7. Se verificó contra `scipy` en 3,000 secciones.
- **Regenerar:** `uv run src/fase4/ward_forma.py` (unos 7 minutos); la variante con submuestra, con `--sensibilidad`.

| Archivo | Contenido |
|---|---|
| `particiones.csv.gz` | Etiquetas por sección para k = 4 a 7, réplicas bootstrap y ventana 2009–2018 |
| `metricas.csv` | T1 a T5, silueta y Davies-Bouldin por k |
| `ficha.json` | Parámetros, semilla y notas |
| `sensibilidad_submuestra.csv` | Variante con submuestra y centroide más cercano: T2 de 0.40 a 0.61, más parecida a K-means |

| k | T1: silueta / p95 del nulo | T2 | T4: grupo menor (% LN) |
|---|---|---|---|
| 4 | 0.083 / 0.066 | 0.219 | 13.47 |
| 5 | 0.080 / 0.053 | 0.246 | 8.06 |
| 6 | 0.084 / 0.045 | 0.255 | 3.76 |
| 7 | 0.082 / 0.041 | 0.258 | 3.76 |
