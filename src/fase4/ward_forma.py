# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "pyarrow", "scikit-learn", "scipy", "fastcluster"]
# ///
"""Modelo jerárquico aglomerativo con enlace de Ward sobre las variables de forma (fase 1, M2 b).

Uso (desde la raíz del repo):
    uv run src/fase4/ward_forma.py              # corrida completa (20 réplicas y 20 nulos) y guarda la entrega
    uv run src/fase4/ward_forma.py --prueba     # 2 réplicas y 2 nulos: NO guarda y sus T1/T2 no sirven para reportar
    uv run src/fase4/ward_forma.py --sensibilidad   # variante con submuestra + centroide (contrato §6.4), ver abajo
Banderas extra: --sobrescribir (permite reemplazar resultados/fase4/modelos/<NOMBRE>/).

Por qué Ward exacto y no una submuestra: la fase 1 (§4.2) y la fase 3 (§6.4) advierten que Ward no escala a 60,934
secciones con la matriz de distancias completa (~1,860 millones de pares, ~15 GB). fastcluster.linkage_vector calcula el
mismo enlace de Ward con el algoritmo de la cadena de vecinos más cercanos guardando solo los vectores (memoria O(n·d)),
así que el árbol se forma con TODAS las secciones en ~10 s y no hace falta asignar a nadie a un centroide.

Un mismo árbol sirve para todas las k: se corta en k grupos. evaluar_modelo() llama a ajustar() una vez por k con los
mismos datos, así que el árbol se guarda en caché por (datos, semilla) y se forman 42 árboles en lugar de 168.

Por qué se entrega la versión exacta y no la de submuestra + centroide más cercano (sugerida en el contrato, §6.4):
  - Es Ward tal cual, sin un hiperparámetro (el tamaño de la submuestra) que se pueda escoger después de ver T2.
  - La asignación al centroide más cercano equivale a un paso de K-means: la partición se acerca a la de K-means y
    aporta menos diversidad al ensamble (ARI con K-means en sensibilidad_submuestra.csv).
  - La variante queda como análisis de sensibilidad (--sensibilidad), con las mismas 20 réplicas.
"""
import hashlib
import sys
import time
from pathlib import Path

import fastcluster
import numpy as np
from scipy.cluster.hierarchy import fcluster, linkage

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from modelado import MODELOS, cargar_entrada, evaluar_modelo, guardar_modelo  # noqa: E402

NOMBRE = "ward_forma"
AUTOR = "José Julián Pérez Bustamante"
ALGORITMO = "Jerárquico aglomerativo, enlace de Ward (exacto, fastcluster.linkage_vector)"
ENTRADA = "forma"
PARAMETROS = {"enlace": "ward", "metrica": "euclidiana", "submuestra": None, "corte": "maxclust"}
DISTANCIA = None                     # euclidiana, la misma con la que Ward forma el árbol
NOTAS = (
    "Ward exacto sobre las 60,934 secciones (sin submuestra ni asignación posterior): fastcluster.linkage_vector usa "
    "la cadena de vecinos más cercanos con memoria O(n·d). El árbol se corta en k grupos con fcluster(maxclust). Se "
    "verifica al inicio que coincide con scipy.cluster.hierarchy.linkage(method='ward') en 3,000 secciones (ARI = 1 "
    "para k = 4 a 7). Ward es determinista: la semilla no cambia el resultado, solo distingue las llamadas en caché. "
    "Ningún k cumple T2 (ARI bootstrap 0.22-0.26): los cortes superiores del árbol cambian al remuestrear municipios, "
    "consistente con datos que forman un continuo (riesgo R1). La variante con submuestra y centroide más cercano "
    "(contrato §6.4) da 0.40-0.61 sin patrón por tamaño y se parece más a K-means: ver sensibilidad_submuestra.csv."
)

_CACHE: dict[tuple, np.ndarray] = {}


def _arbol(X: np.ndarray, semilla: int) -> np.ndarray:
    """Matriz de enlace de Ward de X. Se guarda en caché para no recalcularla en cada k."""
    X = np.ascontiguousarray(X, dtype=np.float64)
    clave = (X.shape, semilla, hashlib.blake2b(X.tobytes(), digest_size=16).hexdigest())
    if clave not in _CACHE:
        _CACHE[clave] = fastcluster.linkage_vector(X, method="ward")
    return _CACHE[clave]


def _cortar(Z: np.ndarray, k: int) -> np.ndarray:
    e = fcluster(Z, k, criterion="maxclust") - 1          # fcluster numera desde 1
    return e.astype(int)


def ajustar(X: np.ndarray, k: int, semilla: int) -> np.ndarray:
    return _cortar(_arbol(X, semilla), k)


def ajustar_submuestra(n_sub: int):
    """Variante del contrato (fase 3 §6.4), solo para la sensibilidad: Ward sobre n_sub secciones al azar y el resto
    al centroide más cercano."""
    def ajustar_sub(X: np.ndarray, k: int, semilla: int) -> np.ndarray:
        idx = np.random.default_rng(semilla).choice(len(X), size=min(n_sub, len(X)), replace=False)
        es = ajustar(X[idx], k, semilla)
        cent = np.vstack([X[idx][es == g].mean(axis=0) for g in range(k)])
        return ((X[:, None, :] - cent[None]) ** 2).sum(axis=2).argmin(axis=1)
    return ajustar_sub


def sensibilidad(tamanos=(5_000, 10_000, 20_000, 30_000)) -> None:
    """T2 y T4 de la variante con submuestra (20 réplicas, sin nulos) y su ARI con Ward exacto y con K-means."""
    import pandas as pd
    from sklearn.cluster import KMeans
    from sklearn.metrics import adjusted_rand_score
    from modelado import SEMILLA
    X = cargar_entrada(ENTRADA).to_numpy()
    filas = []
    for n_sub in tamanos:
        f = ajustar_submuestra(n_sub)
        met = evaluar_modelo(f, ENTRADA, n_nulos=0, verbose=False).metricas
        for _, m in met.iterrows():
            k = int(m.k)
            e = f(X, k, SEMILLA)
            filas.append({"variante": f"submuestra_{n_sub}", "k": k, "T2_ARI_medio": m.T2_ARI_medio,
                          "T4_min_pct_LN": m.T4_min_pct_LN, "silueta_propio": m.silueta_propio,
                          "ARI_vs_ward_exacto": round(adjusted_rand_score(e, ajustar(X, k, SEMILLA)), 4),
                          "ARI_vs_kmeans": round(adjusted_rand_score(
                              e, KMeans(k, n_init=10, random_state=SEMILLA).fit_predict(X)), 4)})
        print(f"submuestra {n_sub}: listo", flush=True)
    tab = pd.DataFrame(filas)
    print(tab.to_string(index=False))
    tab.to_csv(MODELOS / NOMBRE / "sensibilidad_submuestra.csv", index=False)


def verificar(X: np.ndarray, n: int = 3000) -> None:
    """fastcluster contra scipy en n secciones reales. Si no da la misma partición, no se corre nada."""
    from sklearn.metrics import adjusted_rand_score
    A = np.ascontiguousarray(X[:n], dtype=np.float64)
    Zf, Zs = fastcluster.linkage_vector(A, method="ward"), linkage(A, method="ward")
    ari = min(adjusted_rand_score(_cortar(Zf, k), _cortar(Zs, k)) for k in range(4, 8))
    print(f"verificación fastcluster vs scipy (Ward, {n} secciones): ARI mínimo k=4..7 = {ari:.4f}", flush=True)
    if ari < 1:
        sys.exit("fastcluster no coincide con scipy: no se corre nada")


if __name__ == "__main__":
    if "--sensibilidad" in sys.argv:         # después de la corrida completa: escribe sensibilidad_submuestra.csv
        sensibilidad()
        sys.exit()
    prueba = "--prueba" in sys.argv         # corrida rápida para revisar que todo funcione; no guarda nada
    if not prueba and (MODELOS / NOMBRE).exists() and "--sobrescribir" not in sys.argv:
        sys.exit(f"{MODELOS / NOMBRE} ya existe. Respáldalo o usa --sobrescribir.")
    verificar(cargar_entrada(ENTRADA).to_numpy())
    t = time.time()
    res = evaluar_modelo(ajustar, ENTRADA, distancia=DISTANCIA, **({"n_replicas": 2, "n_nulos": 2} if prueba else {}))
    print(f"árboles de Ward formados: {len(_CACHE)} · {time.time() - t:.0f} s")
    print(res.metricas.to_string(index=False))
    print("k elegido:", res.k_elegido, "·", res.nota_k)
    if not prueba:
        guardar_modelo(NOMBRE, res, autor=AUTOR, algoritmo=ALGORITMO, parametros=PARAMETROS, notas=NOTAS)
