# Ensamble por bagging: primera versión (José Julián)

Esta es una versión aparte, en la rama `feat/ensamble_v1_julian`. El ensamble del equipo sigue a cargo de Leonardo (fase 3, §6.1), y esta versión no lo sustituye: sirve como punto de comparación. Se regenera con `uv run src/fase4/ensamble_bagging.py`; el método está explicado al inicio del script.

## Qué se hizo

- **Miembros.** Entraron los modelos que cumplen T2 y T4 en la evaluación común, que es la regla de la fase 3, §6.5:
  - K-means DTW con k=4;
  - K-means sobre la forma sin nivel con k de 4 a 7;
  - mezcla gaussiana con k=5 y 6.

  Ward quedó fuera porque no cumple T2 en ninguna k (`miembros.csv`).
- **Bagging.** Se usaron las 20 particiones bootstrap que ya traía cada entrega, sin volver a correr ningún modelo. Con ellas se calculó la matriz de coasociación de la muestra fija de 8,000 secciones, en la que cada modelo pesa lo mismo. El consenso se obtuvo con enlace promedio y se extendió a las 60,934 secciones.
- **Evaluación.**
  - T2: ARI entre los consensos de las bolsas 1–10 y 11–20.
  - T3: consenso de las particiones de la ventana 2009–2018, sin bagging, igual que se midió en cada miembro.
  - T1: silueta en el espacio `forma`, contra el percentil 95 de K-means en los nulos de `forma`.

## Resultado

| k | T1 | T2 | T3 | T4 | T5 |
|---|---|---|---|---|---|
| **4 (elegido)** | ✔ 0.164 > 0.127 | ✔ 0.69 | ✘ 0.023 | ✔ 15.3% | ✔ |
| 5–7 | ✘ | ✘ | ✘ | ✘ (grupos de 1 a 3%) | ✔ |

Los perfiles de k=4 están en `perfiles.csv`; las variables están en unidades z y ponderadas por la lista nominal.

| Grupo | % LN | Rasgo principal | Certeza |
|---|---|---|---|
| 0 | 38% | Vaivén alto entre intermedias y presidenciales, poca volatilidad | 0.51 |
| 1 | 30% | Tendencia a la baja y brecha de género alta | 0.46 |
| 2 | 17% | Tendencia al alza y volatilidad alta | 0.62 |
| 3 | 15% | Nivel alto, sin vaivén y brecha juvenil alta | 0.64 |

## Cómo leerlo

- **El consenso se parece sobre todo al K-means de forma sin nivel.** El ARI con ese modelo es 0.71; con la mezcla gaussiana, 0.41, y con el DTW, 0.32 (`concordancia.csv`). Por eso los grupos se distinguen por forma y poco por nivel: el nivel medio va de −0.30 a +0.43 z, y ningún grupo corresponde a la «abstención crónica» de la hipótesis H4.
- **T3 no se cumple, y lo mismo pasa con todos los miembros elegibles.** T3 favorece a las tipologías que agrupan por nivel (fase 3, §7.6).
- **La certeza es moderada.** Una sección coincide con su grupo en promedio el 53% de las veces, y el 12.7% de la lista nominal tiene un margen menor a 0.1 sobre el segundo grupo. Las columnas `certeza_k*` y `margen_k*` de `particiones.csv.gz` dicen qué secciones son núcleo y cuáles frontera. Esto es coherente con que los datos formen un continuo (riesgo R1).
- **Sensibilidad con Ward** (`../ensamble_v1_julian_con_ward/`). T2 sube a 0.78, pero la partición de k=4 casi no cambia: el ARI con la versión sin Ward es 0.92. Excluir a Ward no cambia la conclusión.

## Pendiente

- Probar otro corte de la coasociación, como Ward o K-medoides, solo como sensibilidad. Con eso se sabría si k de 5 a 7 fallan T4 por culpa del enlace promedio o por los datos.
- Las piezas que siguen en la fase 4 (el árbol CART y T6, las fichas de los perfiles y las pruebas de H1 a H5) dependen de qué partición adopte el equipo.
