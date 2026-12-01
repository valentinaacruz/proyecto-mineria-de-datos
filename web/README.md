# PULSO ELECTORAL

Inteligencia territorial para comprender la evolución de la participación ciudadana en México.
Experiencia web sobre los resultados del proyecto *Trayectorias de participación electoral en México: segmentación de secciones electorales 2009–2024*.

- **Recorrido** (`#/`): historia guiada en 8 escenas. Tecla **P** = modo presentación (→ / ← avanzan, **F** pantalla completa, **Esc** sale).
- **Explorar** (`#/explorar`): perfiles y trayectorias, mapa y búsqueda de sección, contexto y árbol, metodología.

```
cd web
npm install
npm run dev        # desarrollo  → http://localhost:5173
npm run build      # sitio estático en dist/
npm run preview    # sirve dist/ → http://localhost:4173
npm run datos      # regenera public/data desde el repositorio del proyecto (ver abajo)
```

---

## 1. Auditoría (qué hay en el repositorio y qué usa el sitio)

| Tema | Hallazgo |
|---|---|
| Stack del proyecto | Python (pandas, scikit-learn, tslearn, geopandas) con `uv`; CRISP-DM documentado en `docs/`. No había frontend. |
| Resultados definitivos | Fase 5 (commit `189a2ac`, fusionado en `main` desde `feat/evaluacion-despliegue`): tipología base **K-means sobre la forma sin nivel, k = 7**, con el ensamble de coasociación como capa de robustez. `resultados/fase5/` trae el paquete de despliegue (sección → perfil, perfiles, curvas, contexto, entidades, composición municipal, árbol T6, hipótesis). |
| Datos locales no versionados | `data/processed/secciones_2021.parquet` y `municipios_2021.parquet` (EPSG:6372), `cruce_municipios_ine_inegi.csv`, `fase3/tabla_analitica.parquet`. Sirven para centroides, mapa municipal, nombres y para re-ajustar el árbol. |
| Nombres de perfiles | Nombres de trabajo adoptados por el equipo (`docs/fase5_evaluacion_despliegue.md` §3.5). No pasaron la prueba de nombre ciego (N3); el sitio lo dice en cada ficha. |
| No listo para integrar | Estrategia por perfil (N2), prueba de nombre ciego (N3), elección final k = 7 vs. k = 6, umbral de núcleo (0.60). Se muestran como decisiones abiertas, no como resultados. |

### Discrepancias documentadas

1. La rama local `feat/ensamble_v1_julian` tiene un ensamble con k = 4: es una primera versión superada. El sitio usa la tipología de la fase 5.
2. H5 sin tendencia: la primera corrida de fase 5 tenía un error (grupos 1 y 2). El commit `189a2ac` lo corrige: se cumple débilmente en los grupos 2, 4 y 6. El sitio usa la versión corregida.
3. Fase 5 §3.4 pide verificar los nombres de entidad (⚑): coinciden con los nombres de los archivos de cartografía del repositorio (`data/raw/cartografia/NN_NOMBRE.zip`).
4. `composicion_municipal_k7.csv` tiene 2,461 municipios; 2,452 tienen polígono en el marco 2021 y se dibujan. Los 9 restantes siguen en los datos.
5. T6: el equipo adoptó el texto de la fase 1 como criterio oficial, así que **T6 no se cumple** (0.290 contra 0.302). El azar balanceado se muestra como lectura complementaria.

### Qué se re-calculó (y cómo se verificó)

- **Árbol CART de T6**: se re-ajusta con los mismos parámetros y variables del script de fase 5 para obtener el tamaño y la composición de cada nodo. `construir_datos.py` **falla si las reglas no son idénticas** a `reglas_arbol_t6.txt` o si la importancia de `pct_computadora` difiere.
- **Promedio nacional de contexto** (línea de referencia): media ponderada por lista nominal, con la misma fórmula que `contexto_k7.csv` (el script verifica que reproduce el grupo 0).
- **Notas del mapa por año**: dispersión y % de secciones a más de 10 puntos del país, calculadas en el navegador con las 60,934 trayectorias.

Todo lo demás se lee tal cual de `resultados/`.

---

## 2. Dirección creativa

**Concepto: el pulso.** La participación late: sube en presidenciales, baja en intermedias. El sitio usa ese latido como metáfora y como mecánica: las 60,934 secciones son partículas reales que laten, se reordenan y se agrupan. La animación siempre representa un dato (posición real, trayectoria real, perfil real).

| Elemento | Decisión |
|---|---|
| Paleta | La de la presentación de la expo (identidad INE): tinta `#16112F`, rosa `#E4007C`, morado `#6C5AD6`, lila `#B4A6F2`, gris `#BDBAC8`, papel `#F4F1FA`. |
| Perfiles | 7 colores con lógica semántica: cálidos para los que **pierden terreno** (`#E4007C`, `#BA1800`, `#BB7F00`), morado/azul para los **urbanos de presidenciales fuertes** (`#8354EE`, `#2A9CFF`), fríos para los **que suben** (`#007A99`, `#00BA6D`). Validados (modo oscuro, todos los pares): separación para daltonismo ΔE ≥ 8.5, visión normal ≥ 15.9. El rojo ladrillo queda bajo 3:1 de contraste, por eso cada perfil lleva siempre etiqueta visible. |
| Participación relativa | Divergente rosa (debajo del país) · gris · lila (arriba). |
| Tipografía | Archivo Black (titulares, cifras) · Inter (texto) · IBM Plex Mono (datos, metadatos). Autoalojadas: funcionan sin internet. |
| Forma | El rombo del emblema del INE como marcador, viñeta y cargador. Sin tarjetas redondeadas ni vidrio: filetes de 1 px, bloques planos, composiciones asimétricas. |
| Movimiento | Entradas con «latido» (expo-out), títulos con máscara, barras que crecen desde el origen, transiciones de partículas escalonadas de oeste a este. `prefers-reduced-motion` elimina todo. |

### Estructura narrativa y respaldo de cada escena

| # | Escena | Experiencia | Fuente |
|---|---|---|---|
| 01 | Inicio | Polvo que se condensa en el mapa de México; anillo de pulso | `tipologia_final_secciones` + polígonos de sección |
| 02 | El problema | Dos líneas planas (mismo promedio, +5.5 y +5.3) se despliegan en trayectorias opuestas | `curvas_medias_k7`, `perfiles_k7` |
| 03 | 15 años | Barras nacionales → zigzag → histograma relativo → **el mapa late elección por elección** | `nacional_por_eleccion`, `r_2009…r_2024` |
| 04 | Siete perfiles | Mapa por perfil → plano vaivén × tendencia (el continuo) → constelación (núcleo al centro, frontera al borde) → explorador de fichas con comparación | `perfiles_k7`, `contexto_k7`, `distribucion_entidad_k7`, robustez |
| 05 | Territorio | Mapa con zoom: secciones o municipios, filtros, búsqueda «tu sección», ficha con trayectoria | `composicion_municipal_k7`, sección → perfil |
| 06 | Qué lo acompaña | Importancia, árbol como cuatro preguntas con composición real de cada nodo, precisión honesta, comparador de contexto | árbol T6 re-ajustado y verificado, `resumen_evaluacion_fase5` |
| 07 | Hallazgos | Seis cifras con su límite; usos; estrategias como **propuestas no evaluadas**; «lo que este análisis no dice» | fase 5 |
| 08 | Metodología | Flujo, cascada del universo, criterios T1–T7, modelos, robustez, límites, hipótesis, fuentes | fases 1–5 |

---

## 3. Arquitectura técnica

| Capa | Elección | Por qué |
|---|---|---|
| App | Vite + React 18 + TypeScript | Estático, rápido, sin servidor; compatible con GitHub Pages. Enrutado por *hash*. |
| Partículas | Three.js con un `ShaderMaterial` propio (`src/gl/Escenario.ts`) | 60,934 puntos en una sola llamada de dibujo; las cuatro disposiciones y los modos de color viven en atributos y se interpolan en la GPU. Respaldo Canvas 2D sin WebGL2 (`Escenario2D.ts`). |
| Scroll | GSAP + ScrollTrigger | Pasos discretos con transiciones animadas (funcionan igual con scroll, teclado y modo presentación). Contenedores *sticky* en CSS. |
| Gráficas y mapa | D3 (escalas, formas, zoom, quadtree) sobre SVG y Canvas 2D | Control total del estilo; el mapa territorial dibuja 61 k puntos o 2.4 k municipios con *hit-testing* por quadtree y `isPointInPath`. |
| Geometría | TopoJSON simplificado con mapshaper (municipios + estados con bordes compartidos) | 674 kB (196 kB comprimido). |

```
datos/construir_datos.py   genera public/data desde el repositorio (uv)
public/data/               resumen.json · secciones_geo.bin · secciones_attr.bin · mapa.topo.json
src/data/                  tipos, carga con progreso, decodificación de binarios
src/gl/                    Escenario (WebGL), respaldo 2D, Stage (zonas y pasos de scroll)
src/components/            Nav, Trayectoria, ExploradorPerfiles, ExploradorTerritorio, Arbol, Pie
src/scenes/                las 8 escenas del recorrido
src/explore/               modo exploración
src/lib/                   perfiles (nombres, colores, descripciones), formato, movimiento
```

**Estrategia de datos.** Solo `resumen.json` (350 kB) y `secciones_geo.bin` (305 kB: posición y perfil) bloquean la portada. Trayectorias, robustez y búsqueda (`secciones_attr.bin`, 1.6 MB) y el mapa municipal se cargan en segundo plano. Los binarios son columnas tipadas (Uint16/Int16/Uint8) sin parseo.

**Móvil.** Encuadres propios para pantallas verticales (mapa arriba, texto abajo), etiquetas compactas en la constelación, panel de filtros como hoja inferior, mapa que no secuestra el scroll (dos dedos para mover; libre en modo exploración), densidad de píxeles limitada.

---

## 4. Despliegue

Sitio 100 % estático. Para GitHub Pages:

1. `npm run build` y publicar `web/dist/`, o usar el flujo `.github/workflows/pages.yml` en la raíz del repositorio: construye `web/` y publica en cada push a `main` que toque `web/`. En *Settings → Pages* hay que elegir **Source: GitHub Actions**.
2. **`public/data/` debe versionarse**: el flujo no tiene acceso a los datos crudos del proyecto.
3. `base: "./"` en `vite.config.ts` y el enrutado por hash hacen que funcione en `usuario.github.io/<repo>/` sin configuración extra.

Regenerar datos (desde `web/`; necesita `data/processed/` del repositorio, que no se versiona, y la rama de fase 5 disponible en `origin`):

```
npm run datos
```

## 5. Interpretación responsable

Los perfiles describen secciones electorales, no personas. Las relaciones con el contexto son asociaciones ecológicas de un solo corte. Los nombres son de trabajo. Las estrategias son propuestas sin evaluar. Nada de esto es un juicio sobre la calidad de las elecciones.
