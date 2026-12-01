# Diagnóstico de densidad: DBSCAN y HDBSCAN (Valentina Cruz)

Prueba directa del riesgo de continuo: ¿hay grupos separados por zonas de baja densidad? **No.** Ninguna entrada muestra más de dos regiones densas con al menos 5% de las secciones; los nulos muestran una. Detalle en [`docs/fase4_modelado.md`](../../../docs/fase4_modelado.md), §4.

No es un miembro del ensamble: DBSCAN no recibe k, y forzarlo a k grupos daría un grupo con casi todas las secciones y otros diminutos.

- **Barrido:** las tres entradas del contrato; `min_samples` de 6, 12, 25, 50 y 100; `eps` en los percentiles 5 a 95 de la distancia k-vecino de los datos reales, aplicado igual a los nulos. Además, HDBSCAN.
- **Regenerar:** `uv run src/fase4/dbscan_densidad.py` (unos 26 minutos) y después `--perfiles` (menos de un minuto).

| Archivo | Contenido |
|---|---|
| `barrido_dbscan.csv` | Grupos, ruido, grupo mayor y segundo grupo por entrada, parámetros y datos (reales o nulos) |
| `hdbscan.csv` | Lo mismo con HDBSCAN |
| `kdistancia.csv` | Percentiles de la distancia k-vecino que definen `eps` |
| `modos_densos.csv` | Descripción de las regiones densas que aparecen en los datos y no en los nulos: tamaño, forma media, tipo de sección y entidades sobrerrepresentadas |
| `resumen.json` | Resumen por entrada |
| `fig/densidad.png` | Grupo mayor, segundo grupo y ruido según `eps`, datos reales frente a nulos |

La segunda región densa de la trayectoria centrada (5.5% de la lista nominal) tiene un vaivén invertido: vota más en las intermedias que en las presidenciales. Está sobrerrepresentada en entidades que eligen gubernatura en años de intermedia.
