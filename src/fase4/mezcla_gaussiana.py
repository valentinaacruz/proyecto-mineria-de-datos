# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "pyarrow", "scikit-learn"]
# ///
"""Modelo de mezclas gaussianas (GMM) sobre las variables de forma (cuarto modelo candidato, fase 3 §6.5).

Uso (desde la raíz del repo):
    uv run src/fase4/mezcla_gaussiana.py --bic        # selección de la especificación por BIC (no usa T1-T5)
    uv run src/fase4/mezcla_gaussiana.py --prueba     # 2 réplicas y 2 nulos: NO guarda y sus T1/T2 no sirven para reportar
    uv run src/fase4/mezcla_gaussiana.py              # corrida completa (20 réplicas y 20 nulos) y guarda la entrega
Banderas extra: --sobrescribir (permite reemplazar resultados/fase4/modelos/<NOMBRE>/).

Por qué una mezcla gaussiana:
  - K-means supone grupos esféricos del mismo tamaño. La mezcla estima la media, la covarianza y el peso de cada
    componente, así que admite grupos elípticos, inclinados y de tamaños distintos.
  - Da pertenencias graduales (la probabilidad posterior de cada componente). Si los datos son un continuo (riesgo
    R1), dice qué secciones quedan claramente en un perfil y cuáles están en la frontera entre dos. Las pertenencias
    se guardan aparte (pertenencias.csv.gz) porque el contrato solo pide etiquetas duras.
  - En el trabajo previo (hackathon INE 2026) la mezcla conservó más información predictiva que K-means con el mismo
    número de segmentos (R² medio 0.29 frente a 0.21) y fue igual de estable entre ventanas (0.69 frente a 0.68).

Especificación (elegida con --bic, ANTES de correr la evaluación común; seleccion_bic.csv):
  - covariance_type="full": tiene el menor BIC en todos los k de 2 a 10, en «forma» y en «forma_sin_nivel». La
    selección usa un criterio propio del modelo (verosimilitud penalizada), no T1-T5, para no ajustar el modelo a la vara
    con la que se evalúa.
  - k: lo fija la regla de la fase 1 (4 a 7), igual que para los demás modelos. El BIC sigue bajando hasta k = 10 en los
    datos reales y sube desde k = 2 en el nulo normal: los datos no son una sola normal (asimetrías y colas), pero eso
    no implica grupos separados. Por eso el BIC no se usa para elegir k.
  - Etiqueta dura = componente de mayor probabilidad posterior (regla de Bayes).
"""
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.mixture import GaussianMixture

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from modelado import K_RANGO, MODELOS, SEMILLA, cargar_entrada, evaluar_modelo, guardar_modelo, nulo  # noqa: E402

NOMBRE = "mezcla_gaussiana_forma"
AUTOR = "Cruz Mendoza Valentina Ayelen"
ALGORITMO = "Mezcla de gaussianas (EM, covarianza completa), etiqueta = máxima probabilidad posterior"
ENTRADA = "forma"
PARAMETROS = {"covariance_type": "full", "n_init": 5, "max_iter": 500, "tol": 1e-3, "reg_covar": 1e-6,
              "init_params": "kmeans", "seleccion": "covariance_type por BIC (seleccion_bic.csv)"}
DISTANCIA = None                     # euclidiana, como K-means y Ward sobre la misma entrada
NOTAS = ""                           # se completa al final con el resumen de la corrida (ver notas())


def _modelo(k: int, semilla: int) -> GaussianMixture:
    p = {c: PARAMETROS[c] for c in ("covariance_type", "n_init", "max_iter", "tol", "reg_covar", "init_params")}
    return GaussianMixture(n_components=k, random_state=semilla, **p)


def ajustar(X: np.ndarray, k: int, semilla: int) -> np.ndarray:
    return _modelo(k, semilla).fit(X).predict(X)


def seleccion_bic(k_max: int = 10) -> pd.DataFrame:
    """BIC por tipo de covarianza y k en los datos reales y en un nulo normal (misma media y covarianza)."""
    filas = []
    for entrada in ("forma", "forma_sin_nivel"):
        X = cargar_entrada(entrada).to_numpy()
        Xn = nulo(X, 0)
        for cov in ("full", "diag", "tied", "spherical"):
            for k in range(1, k_max + 1):
                g = GaussianMixture(k, covariance_type=cov, n_init=2, random_state=SEMILLA).fit(X)
                gn = GaussianMixture(k, covariance_type=cov, n_init=2, random_state=SEMILLA).fit(Xn)
                filas.append({"entrada": entrada, "covarianza": cov, "k": k, "BIC": round(g.bic(X)),
                              "BIC_nulo": round(gn.bic(Xn)), "convergio": bool(g.converged_)})
            print(f"{entrada} {cov}: listo", flush=True)
    tab = pd.DataFrame(filas)
    tab["mejor_cov_en_k"] = tab.groupby(["entrada", "k"]).BIC.transform("min").eq(tab.BIC)
    return tab


def pertenencias(X: np.ndarray, particiones: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Probabilidades posteriores de la partición completa para cada k y su resumen de incertidumbre. Verifica que el
    argmax de las probabilidades sea la etiqueta entregada en particiones (mismo ajuste, misma semilla)."""
    cols, filas = {}, []
    for k in K_RANGO:
        g = _modelo(k, SEMILLA).fit(X)
        P = g.predict_proba(X)
        assert (P.argmax(axis=1) == particiones[f"k{k}"].to_numpy()).all(), f"k={k}: pertenencias y etiquetas no coinciden"
        for j in range(k):
            cols[f"k{k}_p{j}"] = np.round(P[:, j] * 1000).astype("int16")      # milésimas enteras, ahorra espacio
        pmax = P.max(axis=1)
        orden = np.sort(P, axis=1)
        filas.append({"k": k, "pmax_media": round(float(pmax.mean()), 3), "pmax_mediana": round(float(np.median(pmax)), 3),
                      "pct_pmax_menor_0.6": round(float((pmax < 0.6).mean() * 100), 1),
                      "pct_pmax_mayor_0.9": round(float((pmax > 0.9).mean() * 100), 1),
                      "margen_medio_1o_2o": round(float((orden[:, -1] - orden[:, -2]).mean()), 3),
                      "entropia_media_norm": round(float((-(P * np.log(np.clip(P, 1e-12, 1))).sum(1) / np.log(k)).mean()), 3),
                      "pesos_componentes": "/".join(f"{w:.3f}" for w in np.sort(g.weights_)[::-1]),
                      "BIC": round(g.bic(X))})
    return pd.DataFrame(cols), pd.DataFrame(filas)


def notas(met: pd.DataFrame, inc: pd.DataFrame, k_el) -> str:
    t2 = f"{met.T2_ARI_medio.min():.2f}-{met.T2_ARI_medio.max():.2f}"
    t1 = ", ".join(f"k={int(r.k)}: {r.silueta_propio:.3f} vs {r.T1_silueta_nulo_p95:.3f}" for r in met.itertuples())
    pm = f"{inc.pmax_media.min():.2f}-{inc.pmax_media.max():.2f}"
    m = met.set_index("k")
    k_sil = int(m.silueta_propio.idxmax())
    k_t2 = int(m.T2_ARI_medio.idxmax())
    sil = (f"La silueta no se usa para elegir k (fase 1 §3.3): solo entra en T1, contra el nulo. Si se eligiera por "
           f"silueta máxima saldría k={k_sil} ({m.silueta_propio[k_sil]:.3f}), pero las siluetas van de "
           f"{m.silueta_propio.min():.3f} a {m.silueta_propio.max():.3f}, muy por debajo de 0.25 y del orden del nulo "
           f"({m.T1_silueta_nulo_p95.min():.3f}-{m.T1_silueta_nulo_p95.max():.3f}); además la GMM no optimiza "
           f"distancias euclidianas, así que la silueta penaliza sus componentes elípticos y traslapados. ")
    if k_el is not None and k_sil != k_el:
        sil += (f"A considerar para el ensamble: k={k_sil} tiene la mejor silueta y el mejor T2 "
                f"({m.T2_ARI_medio[k_t2]:.3f})" if k_sil == k_t2 else f"A considerar para el ensamble: k={k_sil} tiene la mejor silueta")
        sil += (f"; k={k_el} queda elegido por la regla porque gana en T3 ({m.T3_R2_medio[k_sil]:.3f} frente a "
                f"{m.T3_R2_medio[k_el]:.3f}), aunque su T2 ({m.T2_ARI_medio[k_el]:.3f}) queda justo en el umbral de 0.60. ")
    return (f"GMM con covarianza completa (elegida por BIC frente a diag, tied y spherical en todos los k; "
            f"seleccion_bic.csv), {PARAMETROS['n_init']} inicios por ajuste, etiqueta = máxima probabilidad posterior. "
            f"T2 (ARI bootstrap): {t2}. Silueta real vs p95 del nulo (T1): {t1}. k elegido: {k_el}. " + sil +
            f"Pertenencia máxima media {pm} (incertidumbre.csv); las probabilidades de cada k están en "
            f"pertenencias.csv.gz (milésimas enteras, mismo orden de secciones que particiones.csv.gz).")


if __name__ == "__main__":
    carpeta = MODELOS / NOMBRE
    if "--bic" in sys.argv:
        tab = seleccion_bic()
        print(tab.pivot_table(index=["entrada", "k"], columns="covarianza", values="BIC").to_string())
        carpeta.mkdir(parents=True, exist_ok=True)
        tab.to_csv(carpeta / "seleccion_bic.csv", index=False)
        sys.exit()
    prueba = "--prueba" in sys.argv         # corrida rápida para revisar que todo funcione; no guarda nada
    if not prueba and (carpeta / "ficha.json").exists() and "--sobrescribir" not in sys.argv:
        sys.exit(f"{carpeta} ya tiene una entrega. Respáldala o usa --sobrescribir.")
    t = time.time()
    res = evaluar_modelo(ajustar, ENTRADA, distancia=DISTANCIA, **({"n_replicas": 2, "n_nulos": 2} if prueba else {}))
    print(f"evaluación común: {time.time() - t:.0f} s")
    X = cargar_entrada(ENTRADA).to_numpy()
    P, inc = pertenencias(X, res.particiones)
    pd.set_option("display.width", 250)
    print(res.metricas.to_string(index=False))
    print(inc.to_string(index=False))
    print("k elegido:", res.k_elegido, "·", res.nota_k)
    if not prueba:
        guardar_modelo(NOMBRE, res, autor=AUTOR, algoritmo=ALGORITMO, parametros=PARAMETROS,
                       notas=notas(res.metricas, inc, res.k_elegido))
        P.insert(0, "sid", res.particiones.index)
        P.to_csv(carpeta / "pertenencias.csv.gz", index=False, compression="gzip")
        inc.to_csv(carpeta / "incertidumbre.csv", index=False)
