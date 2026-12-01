# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "pyarrow", "scikit-learn", "tslearn", "joblib", "numba"]
# ///
"""Modelo K-means con DTW (Dynamic Time Warping, baricentros DBA) sobre trayectorias electorales centradas.

Uso (desde la raíz del repo):
    uv run src/fase4/k_means_dtw.py --perfil        # mide tiempos y proyecta la corrida completa (~3 min)
    uv run src/fase4/k_means_dtw.py --humo          # prueba toda la tubería con 1 réplica y 1 nulo, no guarda nada
    uv run src/fase4/k_means_dtw.py                 # corrida completa: un k por vez, con checkpoint; guarda al final
    uv run src/fase4/k_means_dtw.py --k 6           # solo ese k (queda en checkpoint)
    uv run src/fase4/k_means_dtw.py --unir          # junta los checkpoints ya calculados y guarda
    uv run src/fase4/k_means_dtw.py --prueba        # 2 réplicas y 2 nulos: NO guarda y sus T1/T2 no sirven para reportar
Banderas extra: --sobrescribir (permite reemplazar resultados/fase4/modelos/<NOMBRE>/).
"""
import os
import pickle
import shutil
import sys
import time
import warnings
from pathlib import Path

import numba as nb
import numpy as np
import pandas as pd
from joblib import Parallel, delayed

warnings.filterwarnings("ignore", message="h5py not installed")

from tslearn.clustering import TimeSeriesKMeans  # noqa: E402
from tslearn.metrics import cdist_dtw  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # ANTES de importar modelado (vive en src/)
from modelado import K_RANGO, MODELOS, Resultado, evaluar_modelo, guardar_modelo  # noqa: E402

NOMBRE = "k_means_dtw"
AUTOR = "Abraham Nava"          # <- cámbialo: la corrida completa se detiene si sigue así
ALGORITMO = "K-means con Dynamic Time Warping (DBA)"
ENTRADA = "trayectoria_centrada"
PARAMETROS = {
    "n_init": 5,                   # reinicios; se corren en paralelo y se queda el de menor inercia
    "max_iter": 25,
    "max_iter_barycenter": 30,     # tslearn: 100 por defecto
    "tol": 1e-4,                   # tslearn: 1e-6 por defecto
    "n_submuestra": 5000,          # series con las que se ajustan los baricentros (la asignación usa las 60,934)
    "metric_params": {"global_constraint": "sakoe_chiba", "sakoe_chiba_radius": 1},
}
NOTAS = (
    "Trayectorias electorales centradas; DTW con banda Sakoe-Chiba radio=1; baricentros DBA ajustados sobre una "
    "submuestra aleatoria (mejor de n_init reinicios en paralelo) y asignación DTW exacta a todas las secciones. "
    "La matriz de distancias DTW (silueta) y la asignación usan un kernel numba verificado contra "
    "tslearn.cdist_dtw (diferencia máxima 0) al inicio de cada corrida. Corrido un k por proceso con checkpoint."
)

_MP = PARAMETROS["metric_params"]
RADIO = _MP["sakoe_chiba_radius"]
AQUI = Path(__file__).resolve().parent


# ------------------------------------------------------------------ DTW (kernel numba)
@nb.njit
def _dtw(a, b, r, prev, cur):
    """DTW con banda Sakoe-Chiba |i-j| <= r entre dos series de igual longitud. Igual que tslearn: raíz de la suma."""
    L = a.shape[0]
    for j in range(L + 1):
        prev[j] = np.inf
    prev[0] = 0.0
    for i in range(1, L + 1):
        for j in range(L + 1):
            cur[j] = np.inf
        for j in range(max(1, i - r), min(L, i + r) + 1):
            d = a[i - 1] - b[j - 1]
            m = prev[j - 1]
            if prev[j] < m:
                m = prev[j]
            if cur[j - 1] < m:
                m = cur[j - 1]
            cur[j] = d * d + m
        prev, cur = cur, prev
    return np.sqrt(prev[L])


@nb.njit(parallel=True)
def _cdist(A, B, r):
    n, L = A.shape
    k = B.shape[0]
    D = np.empty((n, k))
    for i in nb.prange(n):
        prev = np.empty(L + 1)
        cur = np.empty(L + 1)
        for j in range(k):
            D[i, j] = _dtw(A[i], B[j], r, prev, cur)
    return D


def _plano(A):
    A = A[:, :, 0] if A.ndim == 3 else A
    return np.ascontiguousarray(A, dtype=np.float64)


def DISTANCIA(A: np.ndarray) -> np.ndarray:
    """Matriz DTW n×n (silueta de T1). Simétrica, diagonal 0."""
    A = _plano(A)
    return _cdist(A, A, RADIO)


def _asignar(X: np.ndarray, centroides: np.ndarray) -> np.ndarray:
    """Centroide DTW más cercano para cada serie. Un centroide con NaN (grupo vacío) nunca gana."""
    D = _cdist(_plano(X), _plano(centroides), RADIO)
    D[np.isnan(D)] = np.inf
    return D.argmin(axis=1)


def verificar_kernel(X: np.ndarray, n: int = 200) -> None:
    """Compara el kernel con tslearn en n series reales. Si no coincide, no tiene caso seguir."""
    A = _plano(X[:n])
    ref = cdist_dtw(A[:, :, None], global_constraint=_MP["global_constraint"], sakoe_chiba_radius=RADIO)
    dif = float(np.abs(ref - DISTANCIA(A)).max())
    cruz = float(np.abs(cdist_dtw(A[:, :, None], A[:7, :, None], global_constraint=_MP["global_constraint"],
                                  sakoe_chiba_radius=RADIO) - _cdist(A, A[:7].copy(), RADIO)).max())
    print(f"verificación del kernel DTW vs tslearn: dif. máx = {max(dif, cruz):.1e}", flush=True)
    if max(dif, cruz) > 1e-8:
        sys.exit("el kernel numba NO coincide con tslearn: no se corre nada")


# ------------------------------------------------------------------ Modelo
def _un_ajuste(X_sub: np.ndarray, k: int, semilla: int):
    m = TimeSeriesKMeans(
        n_clusters=k, metric="dtw", metric_params=_MP, n_init=1,
        max_iter=PARAMETROS["max_iter"], max_iter_barycenter=PARAMETROS["max_iter_barycenter"],
        tol=PARAMETROS["tol"], random_state=semilla, n_jobs=1,
    ).fit(X_sub[:, :, None])
    return m.inertia_, m.cluster_centers_[:, :, 0]


def ajustar(X: np.ndarray, k: int, semilla: int) -> np.ndarray:
    X = _plano(X)
    n_sub = min(PARAMETROS["n_submuestra"], len(X))
    idx = np.random.default_rng(semilla).choice(len(X), size=n_sub, replace=False)
    semillas = [int(s.generate_state(1)[0]) for s in np.random.SeedSequence(semilla).spawn(PARAMETROS["n_init"])]
    n_jobs = max(1, min(PARAMETROS["n_init"], (os.cpu_count() or 2) - 1))
    res = Parallel(n_jobs=n_jobs)(delayed(_un_ajuste)(X[idx], k, s) for s in semillas)
    centroides = min(res, key=lambda r: r[0])[1]            # el reinicio con menor inercia
    return _asignar(X, centroides)


# ------------------------------------------------------------------ Checkpoints
def correr(k, ckpt, **kw):
    f = ckpt / f"k{k}.pkl"
    if f.exists():
        print(f"k={k}: ya calculado, se reutiliza", flush=True)
        return
    res = evaluar_modelo(ajustar, ENTRADA, k_rango=(k,), **kw)
    ckpt.mkdir(exist_ok=True)
    tmp = f.with_name(f.name + ".tmp")
    tmp.write_bytes(pickle.dumps(res))
    tmp.replace(f)                                          # escritura atómica


def unir(ckpt, ks):
    rs = [pickle.loads((ckpt / f"k{k}.pkl").read_bytes()) for k in ks]
    met = pd.concat([r.metricas for r in rs], ignore_index=True)
    part = pd.concat([r.particiones for r in rs], axis=1)
    ok = met[met.T2_cumple & met.T4_cumple]                 # misma regla que evaluar_modelo
    if len(ok):
        k_el, nota = int(ok.sort_values("T3_R2_medio").k.iloc[-1]), "regla de la fase 1: cumple T2 y T4, mejor T3"
    else:
        k_el, nota = None, "ningún k cumple T2 y T4: el modelo no tiene k elegido (se reporta igual)"
    return Resultado(ENTRADA, part, met, k_el, nota, round(sum(r.segundos for r in rs), 1))


# ------------------------------------------------------------------ Perfil
def perfil():
    from sklearn.metrics import silhouette_score
    from modelado import N_NULOS, N_REPLICAS, cargar_entrada, muestra
    X = cargar_entrada(ENTRADA).to_numpy()
    pos = muestra()
    print(f"forma de X: {X.shape} · núcleos lógicos: {os.cpu_count()} · hilos numba: {nb.get_num_threads()}")
    verificar_kernel(X)
    _asignar(X[:50], X[:4])                                 # compila antes de medir
    t = time.time(); e = ajustar(X, 4, 1);          t_aj = time.time() - t
    print(f"ajustar k=4 (n_init={PARAMETROS['n_init']}, n_sub={PARAMETROS['n_submuestra']}): {t_aj:6.1f} s")
    t = time.time(); D = DISTANCIA(X[pos]);         t_d = time.time() - t
    print(f"DISTANCIA {len(pos)}²:                       {t_d:6.1f} s")
    t = time.time(); silhouette_score(D, e[pos], metric="precomputed"); t_s = time.time() - t
    print(f"silueta precalculada:                    {t_s:6.1f} s")
    n_aj = len(K_RANGO) * (1 + N_REPLICAS + N_NULOS + 1)
    n_d = len(K_RANGO) * (1 + N_NULOS)
    total = n_aj * t_aj + n_d * (t_d + t_s)
    print(f"\nproyección de la corrida completa: {n_aj} ajustes + {n_d} matrices ≈ {total / 60:.0f} min "
          f"(más ~10-15% de métricas de los demás pasos)")


# ------------------------------------------------------------------ Main
if __name__ == "__main__":
    a = sys.argv
    if "--perfil" in a:
        perfil()
        sys.exit()

    humo, prueba, unir_solo = "--humo" in a, "--prueba" in a, "--unir" in a
    real = not (humo or prueba)
    if real and AUTOR == "Tu Nombre Apellido":
        sys.exit("Edita AUTOR en el archivo antes de la corrida completa.")
    if real and (MODELOS / NOMBRE).exists() and "--sobrescribir" not in a:
        sys.exit(f"{MODELOS / NOMBRE} ya existe. Respáldalo o usa --sobrescribir.")

    from modelado import cargar_entrada
    verificar_kernel(cargar_entrada(ENTRADA).to_numpy())

    ks = [int(a[a.index("--k") + 1])] if "--k" in a else ([4] if humo else list(K_RANGO))
    kw = {"distancia": DISTANCIA}
    if prueba:
        kw |= {"n_replicas": 2, "n_nulos": 2}
    if humo:
        kw |= {"n_replicas": 1, "n_nulos": 1}
    ckpt = AQUI / (".ckpt_humo" if humo else ".ckpt_prueba" if prueba else ".ckpt_dtw")
    if humo:
        shutil.rmtree(ckpt, ignore_errors=True)             # el humo siempre corre de verdad

    if not unir_solo:
        for k in ks:
            correr(k, ckpt, **kw)
        if "--k" in a:
            sys.exit()
    res = unir(ckpt, ks)
    print(res.metricas.to_string(index=False))
    print("k elegido:", res.k_elegido, "·", res.nota_k)
    if humo:
        guardar_modelo("zz_humo", res, autor=AUTOR, algoritmo=ALGORITMO, parametros=PARAMETROS)
        shutil.rmtree(MODELOS / "zz_humo")                  # no dejar basura en el repo
        print("HUMO OK: la tubería completa funciona (estos números no son resultados).")
    elif not prueba:
        guardar_modelo(NOMBRE, res, autor=AUTOR, algoritmo=ALGORITMO, parametros=PARAMETROS, notas=NOTAS)
