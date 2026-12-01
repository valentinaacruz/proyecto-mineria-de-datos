# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "pyarrow", "scikit-learn", "matplotlib"]
# ///
"""Agrupamiento por densidad (DBSCAN y HDBSCAN): ¿hay grupos separados por zonas de baja densidad?

Uso (desde la raíz del repo):
    uv run src/fase4/dbscan_densidad.py            # barrido completo (~26 min) → resultados/fase4/dbscan/
    uv run src/fase4/dbscan_densidad.py --rapido   # solo «forma» y una rejilla corta, para revisar que corre
    uv run src/fase4/dbscan_densidad.py --perfiles # después del barrido: describe los modos densos → modos_densos.csv

Por qué es un diagnóstico y no una entrega para el ensamble:
  - DBSCAN no recibe k. Encuentra los grupos que estén separados por regiones de baja densidad y marca el resto como
    ruido. Es la prueba más directa del riesgo R1 (los datos son un continuo): si hay perfiles naturales, DBSCAN debería
    separarlos para algún par (eps, min_samples) y separarlos mejor que en datos sin grupos.
  - El contrato de la fase 4 (fase 3 §6.4) pide k de 4 a 7 grupos que cubran todas las secciones. Si DBSCAN solo
    encuentra un núcleo denso, forzarlo a k grupos (p. ej. quedarse con los k más grandes y asignar el ruido al núcleo
    más cercano) daría un grupo con casi todas las secciones y k-1 grupos diminutos: no cumpliría T4 (≥ 5% de la lista
    nominal por grupo) y metería al ensamble una partición degenerada. Este script mide si ese es el caso; por eso
    guarda en `grupos_5pct` cuántos grupos tienen al menos el 5% de las secciones.

Diseño del barrido (igual en los datos reales y en el nulo de T1, normal multivariante con la misma covarianza):
  - Entradas: las tres del contrato («forma», «forma_sin_nivel», «trayectoria_centrada»).
  - min_samples: 6, 12 (= 2 × dimensiones, regla de Sander et al., 1998), 25, 50 y 100.
  - eps: los percentiles 5 a 95 de la distancia al min_samples-ésimo vecino (gráfica k-distancia) de los datos reales.
    Se usa el mismo eps en el nulo para comparar densidades con la misma vara.
  - HDBSCAN (Campello et al., 2013) con allow_single_cluster=True. Con el valor por defecto no puede devolver un único
    grupo y, si no hay ninguna división estable, marca 100% de ruido. Con la opción activada devuelve el grupo más
    persistente, que puede ser solo el núcleo más denso. Lo que importa es si encuentra dos o más grupos grandes y si
    los datos reales se comportan distinto del nulo.

Salidas (resultados/fase4/dbscan/): barrido_dbscan.csv, hdbscan.csv, kdistancia.csv, resumen.json, fig/densidad.png y
(con --perfiles) modos_densos.csv.
"""
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import DBSCAN, HDBSCAN
from sklearn.neighbors import NearestNeighbors

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from comun import carpeta  # noqa: E402
from modelado import ENTRADAS, cargar_entrada, nulo  # noqa: E402

RAPIDO = "--rapido" in sys.argv
ENTRADAS_DIAG = ["forma"] if RAPIDO else list(ENTRADAS)
MIN_SAMPLES = (12,) if RAPIDO else (6, 12, 25, 50, 100)
PERCENTILES_EPS = (25, 50, 75) if RAPIDO else tuple(range(5, 100, 10))
HDB_MCS = (300,) if RAPIDO else (100, 300, 1000, 3000)
HDB_MIN_SAMPLES = 25
OUT = carpeta("fase4", "dbscan")


def resumen(etiquetas: np.ndarray) -> dict:
    n = len(etiquetas)
    validas = etiquetas[etiquetas >= 0]
    tam = np.sort(np.bincount(validas))[::-1] if len(validas) else np.array([0])
    tam = tam[tam > 0] if tam.any() else np.array([0])
    return {"grupos": int((tam > 0).sum()), "pct_ruido": round(float((etiquetas < 0).mean() * 100), 2),
            "pct_mayor": round(float(tam[0] / n * 100), 2),
            "pct_segundo": round(float(tam[1] / n * 100), 3) if len(tam) > 1 else 0.0,
            "grupos_1pct": int((tam >= 0.01 * n).sum()), "grupos_5pct": int((tam >= 0.05 * n).sum())}


def kdist(A: np.ndarray, m: int) -> np.ndarray:
    """Distancia de cada punto a su m-ésimo vecino (contándose a sí mismo, como min_samples en DBSCAN)."""
    return NearestNeighbors(n_neighbors=m).fit(A).kneighbors(A)[0][:, -1]


def main():
    t0 = time.time()
    filas, filas_h, filas_k = [], [], []
    for entrada in ENTRADAS_DIAG:
        X = cargar_entrada(entrada).to_numpy()
        datos = {"real": X, "nulo": nulo(X, 0)}
        for ms in MIN_SAMPLES:
            kd = {d: kdist(A, ms) for d, A in datos.items()}
            for d in datos:
                filas_k.append({"entrada": entrada, "min_samples": ms, "datos": d,
                                **{f"p{q}": round(float(np.percentile(kd[d], q)), 4) for q in (5, 25, 50, 75, 95)}})
            for q in PERCENTILES_EPS:
                eps = float(np.percentile(kd["real"], q))
                for d, A in datos.items():
                    filas.append({"entrada": entrada, "min_samples": ms, "eps_percentil": q, "eps": round(eps, 4),
                                  "datos": d, **resumen(DBSCAN(eps=eps, min_samples=ms).fit_predict(A))})
            print(f"{entrada} min_samples={ms}: listo ({time.time() - t0:.0f} s)", flush=True)
        for mcs in HDB_MCS:
            for d, A in datos.items():
                lab = HDBSCAN(min_cluster_size=mcs, min_samples=HDB_MIN_SAMPLES, allow_single_cluster=True,
                              copy=True).fit_predict(A)
                filas_h.append({"entrada": entrada, "min_cluster_size": mcs, "min_samples": HDB_MIN_SAMPLES,
                                "datos": d, **resumen(lab)})
            print(f"{entrada} HDBSCAN min_cluster_size={mcs}: listo ({time.time() - t0:.0f} s)", flush=True)
    B, H, K = pd.DataFrame(filas), pd.DataFrame(filas_h), pd.DataFrame(filas_k)
    sufijo = "_rapido" if RAPIDO else ""
    B.to_csv(OUT / f"barrido_dbscan{sufijo}.csv", index=False)
    H.to_csv(OUT / f"hdbscan{sufijo}.csv", index=False)
    K.to_csv(OUT / f"kdistancia{sufijo}.csv", index=False)

    res = {}
    for entrada, g in B.groupby("entrada"):
        r, n = g[g.datos == "real"], g[g.datos == "nulo"]
        res[entrada] = {
            "configuraciones_dbscan": int(len(r)),
            "max_grupos_5pct_real": int(r.grupos_5pct.max()), "max_grupos_5pct_nulo": int(n.grupos_5pct.max()),
            "max_grupos_1pct_real": int(r.grupos_1pct.max()), "max_grupos_1pct_nulo": int(n.grupos_1pct.max()),
            "max_pct_segundo_grupo_real": float(r.pct_segundo.max()),
            "max_pct_segundo_grupo_nulo": float(n.pct_segundo.max()),
            "hdbscan": H[H.entrada == entrada].drop(columns="entrada").to_dict("records"),
        }
    res["segundos"] = round(time.time() - t0, 1)
    (OUT / f"resumen{sufijo}.json").write_text(json.dumps(res, indent=1, ensure_ascii=False))
    pd.set_option("display.width", 200)
    print(B.to_string(index=False))
    print(H.to_string(index=False))
    print(json.dumps({e: {k: v for k, v in d.items() if k != "hdbscan"} for e, d in res.items() if e != "segundos"},
                     indent=1))
    if not RAPIDO:
        figura(B)


def figura(B: pd.DataFrame) -> None:
    """Por entrada: % de secciones en el grupo mayor y en ruido según eps, datos reales frente al nulo (min_samples=12)."""
    import matplotlib.pyplot as plt
    from graficas import CAT, GRIS, guardar
    fig, ejes = plt.subplots(1, len(ENTRADAS_DIAG), figsize=(4.2 * len(ENTRADAS_DIAG), 3.4), sharey=True)
    for ax, entrada in zip(np.atleast_1d(ejes), ENTRADAS_DIAG):
        g = B[(B.entrada == entrada) & (B.min_samples == 12)]
        for d, estilo in (("real", "-"), ("nulo", ":")):
            s = g[g.datos == d]
            ax.plot(s.eps_percentil, s.pct_mayor, estilo, color=CAT[0], label=f"grupo mayor ({d})")
            ax.plot(s.eps_percentil, s.pct_ruido, estilo, color=CAT[1], label=f"ruido ({d})")
            ax.plot(s.eps_percentil, s.pct_segundo, estilo, color=GRIS, label=f"segundo grupo ({d})")
        ax.set_title(entrada)
        ax.set_xlabel("eps (percentil de la distancia al 12.º vecino)")
    np.atleast_1d(ejes)[0].set_ylabel("% de secciones")
    np.atleast_1d(ejes)[0].legend(fontsize=7.5, ncol=3, loc="upper left", bbox_to_anchor=(0, -0.2))
    fig.suptitle("DBSCAN: un solo núcleo denso, como en datos sin grupos (min_samples = 12).\nEl núcleo real es más "
                 "denso, pero nunca aparece un segundo grupo grande", x=0.01, y=1.08, ha="left", fontweight="bold")
    guardar(fig, carpeta("fase4", "dbscan", "fig") / "densidad.png")


def perfiles() -> None:
    """Describe los modos densos que aparecen en los datos reales y no en el nulo (requiere barrido_dbscan.csv y
    hdbscan.csv). Por entrada se toma la configuración de DBSCAN con el segundo grupo más grande y la de HDBSCAN con
    el grupo más grande, si superan al nulo; se reajustan y se describe cada grupo con ≥ 1% de las secciones."""
    from comun import ENTIDADES
    from modelado import tabla
    B, H = pd.read_csv(OUT / "barrido_dbscan.csv"), pd.read_csv(OUT / "hdbscan.csv")
    T = tabla()
    F = cargar_entrada("forma")
    C = cargar_entrada("trayectoria_centrada")
    clave = ["entrada", "min_samples", "eps_percentil"]
    filas = []
    for entrada in B.entrada.unique():
        X = cargar_entrada(entrada).to_numpy()
        b = B[B.entrada == entrada].pivot_table(index=clave[1:], columns="datos", values="pct_segundo")
        b = b[b.real > 2 * b.nulo].sort_values("real")
        h = H[H.entrada == entrada].pivot_table(index="min_cluster_size", columns="datos", values="pct_mayor")
        h = h[h.real > 2 * h.nulo].sort_values("real")
        configs = []
        if len(b) and b.real.iloc[-1] >= 1:
            ms, q = b.index[-1]
            eps = float(B[(B.entrada == entrada) & (B.min_samples == ms) & (B.eps_percentil == q)].eps.iloc[0])
            configs.append((f"DBSCAN min_samples={ms} eps={eps:.3f} (p{q})", DBSCAN(eps=eps, min_samples=int(ms))))
        if len(h) and h.real.iloc[-1] >= 1:
            mcs = int(h.index[-1])
            configs.append((f"HDBSCAN min_cluster_size={mcs}", HDBSCAN(min_cluster_size=mcs, min_samples=HDB_MIN_SAMPLES,
                                                                       allow_single_cluster=True, copy=True)))
        for nombre, modelo in configs:
            lab = modelo.fit_predict(X)
            for g, n in pd.Series(lab[lab >= 0]).value_counts().items():
                if n < 0.01 * len(X):
                    continue
                m = lab == g
                ent = T.entidad[m].value_counts(normalize=True) * 100
                # solo entidades con secciones en el grupo (las demás darían NaN y quedaban primero al invertir el orden)
                sobre = (T.entidad[m].value_counts(normalize=True) / T.entidad.value_counts(normalize=True)).dropna().sort_values(ascending=False)
                filas.append({"entrada": entrada, "configuracion": nombre, "grupo": int(g), "secciones": int(n),
                              "pct_secciones": round(n / len(X) * 100, 2),
                              "pct_LN_2024": round(T.LN_2024[m].sum() / T.LN_2024.sum() * 100, 2),
                              "pct_imputadas": round(float((T.n_imputadas[m] > 0).mean() * 100), 1),
                              **{f"pct_{t}": round(float((T.tipo_seccion[m] == t).mean() * 100), 1)
                                 for t in ("urbana", "mixta", "rural")},
                              **{c: round(float(F[c][m].mean()), 2) for c in F.columns},
                              **{c: round(float(C[c][m].mean()), 2) for c in C.columns},
                              "entidades_principales_pct": "; ".join(f"{ENTIDADES[e]} {p:.1f}" for e, p in ent.head(5).items()),
                              "entidades_sobrerrepresentadas": "; ".join(f"{ENTIDADES[e]} ×{r:.1f}"
                                                                          for e, r in sobre.head(5).items())})
            print(f"{entrada} · {nombre}: listo", flush=True)
    tab = pd.DataFrame(filas)
    tab.to_csv(OUT / "modos_densos.csv", index=False)
    pd.set_option("display.width", 250)
    print(tab.drop(columns=["entidades_sobrerrepresentadas"]).to_string(index=False))


if __name__ == "__main__":
    if "--perfiles" in sys.argv:
        perfiles()
    else:
        main()
