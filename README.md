# Trayectorias de participación electoral en México (2009–2024)

Proyecto final de Minería de Datos. Segmentación de secciones electorales por su trayectoria de participación, con la metodología CRISP-DM y los Conteos Censales de Participación Ciudadana del INE.

Equipo: Cruz Mendoza Valentina Ayelen, Nava Villavicencio Abraham, Negrete Mancera Leonardo y Pérez Bustamante José Julián.

**Resultado:** una tipología de siete perfiles de trayectoria para 60,934 secciones electorales (88.7% de la lista nominal de 2024), con una medida de robustez por sección y una composición por municipio. Los resultados se exploran en el sitio **[Pulso Electoral](https://valentinaacruz.github.io/proyecto-mineria-de-datos/)**.

## Estado por fase

| Fase CRISP-DM | Documento | Estado |
|---|---|---|
| 1. Comprensión del negocio | [`docs/fase1_comprension_negocio.md`](docs/fase1_comprension_negocio.md) | Versión 3: criterios de éxito T1–T7 y referencia de T3 ajustada |
| 2. Comprensión de los datos | [`docs/fase2_comprension_datos.md`](docs/fase2_comprension_datos.md) · notebook [`notebooks/fase2_comprension_datos.ipynb`](notebooks/fase2_comprension_datos.ipynb) | Completa |
| 3. Preparación de los datos | [`docs/fase3_preparacion_datos.md`](docs/fase3_preparacion_datos.md) | Completa: universo de 5 de 6 elecciones y contrato común para la fase 4 (§6) |
| 4. Modelado | [`docs/fase4_modelado.md`](docs/fase4_modelado.md) | Completa: cuatro algoritmos, diagnóstico de densidad y ensamble; tipología base = K-means sobre la forma sin nivel, k = 7 |
| 5. Evaluación | [`docs/fase5_evaluacion_despliegue.md`](docs/fase5_evaluacion_despliegue.md) | Completa: T6, T7, prueba sin imputar, hipótesis, robustez y perfiles |
| 6. Despliegue | [`resultados/fase5/`](resultados/fase5/) · sitio [`web/`](web/) | Paquete sección → perfil y composición municipal; sitio publicado en GitHub Pages |

## Estructura

```
docs/                 documentos de cada fase
notebooks/            la fase 2 calculada paso a paso desde los datos crudos, con gráficas y explicaciones
src/comun.py          rutas y definiciones compartidas (participación, elecciones, bandas de edad)
src/graficas.py       estilo y paleta de las figuras
src/modelado.py       contrato común de la fase 4: entradas, evaluación T1–T5, entrega y lectura de modelos
src/fase2/            scripts de la fase 2, numerados en orden de ejecución
src/fase3/            scripts de la fase 3 (selección, limpieza, variables, contexto, formato e insumos de la fase 4)
src/fase4/            un script por modelo, el diagnóstico de densidad, los ensambles y el árbol explicativo
src/fase5/            evaluación integral, paquete de despliegue y mapa municipal
resultados/fase2/     tablas (csv), figuras (png) y resúmenes (json) que cita el documento de la fase 2
resultados/fase3/     ídem para la fase 3
resultados/fase4/     modelos/ (la entrega de cada modelo, con su LEEME), dbscan/, ensamble/, ensamble_v1_julian/ y arbol/
resultados/fase5/     tipología final por sección, perfiles, contexto, composición municipal, hipótesis y resumen
web/                  sitio Pulso Electoral (Vite + React); ver web/README.md
data/raw/             descargas oficiales (no se versiona; se regenera con 01_descargar.py)
data/processed/       bases de trabajo en Parquet (no se versiona; se regenera con 02_construir_bases.py)
```

## Cómo reproducir

Requiere [uv](https://docs.astral.sh/uv/). Cada script declara sus dependencias, así que no hay que crear entornos a mano. Todos los procesos aleatorios usan la semilla 20261118. Desde la raíz del repositorio:

```
# Fase 2 (~15 min; descarga 0.46 GB)
uv run src/fase2/01_descargar.py
uv run src/fase2/02_construir_bases.py
uv run src/fase2/03_describir_calidad.py
uv run src/fase2/04_explorar.py
uv run src/fase2/05_comparar_coneval.py

# Fase 3 (< 10 s)
uv run src/fase3/01_seleccionar_limpiar.py
uv run src/fase3/02_construir_variables.py
uv run src/fase3/03_integrar_contexto.py
uv run src/fase3/04_formatear.py
uv run src/fase3/05_preparar_modelado.py

# Fase 4 (los comandos de cada modelo y sus tiempos están en docs/fase4_modelado.md, §7)
uv run src/fase4/k_means_forma_sin_nivel.py
uv run src/fase4/k_means_dtw.py
uv run src/fase4/mezcla_gaussiana.py
uv run src/fase4/ward_forma.py
uv run src/fase4/dbscan_densidad.py && uv run src/fase4/dbscan_densidad.py --perfiles
uv run src/fase4/ensamble_coasociacion.py

# Fase 5 (~2 min)
uv run src/fase5/Evaluacion_despliegue.py
uv run src/fase5/figura_mapa_municipal.py
```

Los scripts de la fase 4 aceptan `--prueba` (2 réplicas y 2 nulos, sin guardar) y no reemplazan una entrega existente sin `--sobrescribir`.

**Sitio web.** Desde `web/`: `npm install`, `npm run datos` (regenera `public/data/` desde `resultados/` en `main`) y `npm run dev`. Se publica en GitHub Pages en cada cambio a `web/` en `main`. Detalles en [`web/README.md`](web/README.md).

**Notebook.** Hace los cálculos de la fase 2 desde cero (descarga los datos si faltan), explicados paso a paso. La ejecución completa tarda unos 15 minutos:

```
uv run --with jupyter --with pandas --with pyarrow --with openpyxl --with matplotlib --with jinja2 \
       --with geopandas --with scikit-learn --with requests jupyter lab notebooks/
```
