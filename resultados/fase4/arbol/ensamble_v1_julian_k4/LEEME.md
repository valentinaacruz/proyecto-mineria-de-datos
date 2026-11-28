# Árbol CART sobre el ensamble v1 (k=4)

Este árbol corresponde a la meta M3 de la fase 1: busca qué características de contexto distinguen a cada perfil. Se regenera con `uv run src/fase4/arbol_cart.py`. El script recibe cualquier partición con `--particion` y `--columna`, así que sirve igual para el ensamble que adopte el equipo.

**Entradas.** El árbol usa 36 variables:
- los 29 indicadores del ECEG 2020;
- la pobreza extrema y el ingreso inferior a la línea de pobreza (CONEVAL 2020);
- el tipo de sección;
- el log de la lista nominal y su crecimiento.

No usa la entidad ni coordenadas.

## T6: cumple

| Profundidad | Exactitud balanceada (validación cruzada por entidad) | Umbral (1/k + 10 pp) |
|---|---|---|
| 1 | 0.416 | 0.35 |
| 2 | 0.425 | 0.35 |
| **3 (final)** | **0.448** | 0.35 |
| 4 | 0.440 | 0.35 |

La validación deja fuera un estado a la vez, así que el árbol siempre se prueba en estados que no vio. Se eligió la profundidad 3: la 4 no mejora y se lee peor.

## Qué dicen las reglas (`hojas.csv`)

- **El primer corte es el acceso a internet en la vivienda: 53%.** Esta variable funciona como indicador de qué tan urbana y conectada es la sección, y concentra el 54% de la importancia del árbol. Le siguen el ingreso inferior a la línea de pobreza (16%) y la pobreza extrema (14%).
- **Grupo 0 (vaivén alto, 38% de la lista nominal).** Secciones con internet, de pobreza por ingreso media y con pocos niños. La regla principal acierta en el 76% de las secciones que cubre.
- **Grupo 2 (al alza y volátil).** Secciones con poco internet y pobreza extrema mayor al 10%, rurales o no.
- **Grupos 1 (a la baja) y 3 (nivel alto y constante).** Comparten las reglas de poco internet y poca pobreza extrema, y el contexto casi no los separa: la pureza de esas hojas va de 27% a 54%.

## Advertencia: los perfiles siguen mucho la geografía estatal

- **La asociación entre el perfil y el estado es fuerte.** La V de Cramér es de 0.51. El 57% de las secciones cae en el perfil dominante de su estado, y el 76% en el de su municipio. Ejemplos: Ciudad de México tiene el 96% de sus secciones en el grupo 0, Campeche el 83% en el grupo 3 y Guerrero el 76% en el grupo 2.
- **Por eso el árbol falla más donde el perfil del estado no corresponde a su sociodemografía** (`exactitud_por_entidad.csv`). Acierta solo el 5% en Campeche, el 15% en Nuevo León y el 18% en Sonora, contra el 81% en Ciudad de México.
- **Una explicación probable es el calendario electoral local.** El vaivén entre intermedias y presidenciales depende de si coinciden elecciones locales; el análisis de densidad de la mezcla gaussiana encontró un patrón de vaivén invertido en estados con gubernatura concurrente con las intermedias. Esa variable no está en la tabla analítica: es la decisión abierta 4 de la fase 3, §7. Agregarla probablemente explicaría buena parte de lo que el contexto sociodemográfico no explica.
