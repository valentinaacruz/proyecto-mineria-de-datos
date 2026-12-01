# K-means sobre la forma sin nivel (Leonardo Negrete)

**Tipología base del proyecto, con k = 7** (k = 6 como sensibilidad). Es el único modelo que cumple T1, T2, T4 y T5 en todos los k. Detalle en [`docs/fase4_modelado.md`](../../../../docs/fase4_modelado.md), §3.1.

- **Entrada:** `forma_sin_nivel`, las cinco variables de forma estandarizadas sin el nivel (vaivén, tendencia, log de la volatilidad, brecha joven y brecha de género).
- **Algoritmo:** K-means de Lloyd con k-means++ y 50 inicios, sobre las 60,934 secciones.
- **Regenerar:** `uv run src/fase4/k_means_forma_sin_nivel.py --estabilidad`, luego sin banderas (unos 4 minutos) y después con `--diagnosticos`.

| Archivo | Contenido |
|---|---|
| `particiones.csv.gz` | Etiquetas por sección para k = 4 a 7, las 20 réplicas bootstrap (`boot_k*_r*`, −1 si la sección no está en la réplica) y la ventana 2009–2018 (`ventana_k*`) |
| `metricas.csv` | T1 a T5, silueta y Davies-Bouldin por k |
| `ficha.json` | Parámetros, semilla, k elegido y notas |
| `estabilidad_inicializacion.csv` | ARI entre 20 semillas para cada `n_init`; fija `n_init` = 50 |
| `gap_nulo.csv` | Estadístico *gap* frente a los nulos (señala k = 6) |
| `inercia_por_k.csv` | Inercia por k (codo) |
| `centroides.csv` | Centroides de cada k en unidades z |
| `nucleo_frontera.csv.gz`, `nucleo_frontera_resumen.csv` | Razón d1/d2 por sección y resumen por grupo (frontera si d1/d2 ≥ 0.8) |

| k | T1: silueta / p95 del nulo | T2 | T4: grupo menor (% LN) |
|---|---|---|---|
| 4 | 0.211 / 0.149 | 0.896 | 16.27 |
| 5 | 0.183 / 0.145 | 0.790 | 10.86 |
| 6 | 0.172 / 0.142 | 0.831 | 8.94 |
| 7 | 0.174 / 0.139 | 0.723 | 6.94 |
