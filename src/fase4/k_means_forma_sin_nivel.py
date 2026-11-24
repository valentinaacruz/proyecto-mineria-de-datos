# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "pyarrow", "scikit-learn"]
# ///
"""Modelo K-means (Lloyd, k-means++) sobre las variables de forma SIN el nivel (fase 1, M2 a).

Uso (desde la raíz del repo), en este orden:
    uv run src/fase4/k_means_forma_sin_nivel.py --estabilidad   # 1) ARI entre semillas por n_init; fija n_init (no usa T1-T5)
    uv run src/fase4/k_means_forma_sin_nivel.py --prueba        # 2) 2 réplicas y 2 nulos: NO guarda y sus T1/T2 no sirven para reportar
    uv run src/fase4/k_means_forma_sin_nivel.py                 # 3) corrida completa (20 réplicas y 20 nulos) y guarda la entrega
    uv run src/fase4/k_means_forma_sin_nivel.py --diagnosticos  # 4) gap frente al nulo, núcleo/frontera, centroides, codo
Banderas extra: --sobrescribir (permite reemplazar resultados/fase4/modelos/<NOMBRE>/).

Por qué esta entrada: ward_forma y mezcla_gaussiana_forma usan «forma» y k_means_dtw usa la trayectoria centrada.
«forma_sin_nivel» (5 variables z, sin el nivel) es la que no usa nadie, y es la que ataca el riesgo R2: el 67% de la
varianza de las trayectorias es nivel (fase 2, resumen 5), así que con el nivel dentro los grupos tienden a ser «alto,
medio, bajo». Por lo mismo T3 será bajo sin que el modelo sea peor (fase 3, §7.6): T3 sirve para elegir k dentro de un
modelo, no para comparar modelos entre sí.

Por qué sin submuestra: son 60,934 x 5 variables; sklearn ajusta todo en segundos, así que no hay hiperparámetro de
tamaño de submuestra que se pueda escoger después de ver T2 (misma razón que ward_forma).

Cómo se fija n_init (regla escrita ANTES de ver T1-T5): --estabilidad ajusta K-means completo con 20 semillas
(np.random.SeedSequence(SEMILLA).spawn(20)) para cada k y cada n_init en (1, 5, 10, 20, 50) y mide el ARI entre todos
los pares de semillas. Se toma el menor n_init con ARI mínimo >= 0.95 en todos los k; si ninguno lo logra, el mayor (50).
Ese ARI entre semillas NO es el T2 del contrato (T2 remuestrea municipios y compara contra la partición completa).

Diagnósticos (solo apoyo; no cambian la regla de elección de k de la fase 1 ni los umbrales T1-T7):
  - gap_nulo.csv: estadístico de brecha (Tibshirani et al., 2001) contra los MISMOS nulos de T1 (modelado.nulo).
  - nucleo_frontera.csv.gz / nucleo_frontera_resumen.csv: razón d1/d2 de cada sección (distancia a su centroide entre
    distancia al segundo centroide más cercano). Cerca de 1 = sección de frontera. El corte 0.8 del resumen es solo
    descriptivo, no es un criterio del proyecto. Es el análogo en K-means de las pertenencias suaves de la mezcla.
  - centroides.csv e inercia_por_k.csv (codo).
"""
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import adjusted_rand_score

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from modelado import (ENTRADAS, K_RANGO, MODELOS, N_NULOS, SEMILLA, cargar_entrada, evaluar_modelo,  # noqa: E402
                      guardar_modelo, nulo, tabla, validar_particiones)

NOMBRE = "k_means_forma_sin_nivel"
AUTOR = "Leonardo Negrete Mancera"
ALGORITMO = "K-means (Lloyd, k-means++) con sklearn"
ENTRADA = "forma_sin_nivel"
DISTANCIA = None                     # euclidiana, la misma con la que K-means forma los grupos
CARPETA = MODELOS / NOMBRE

N_INIT_CANDIDATOS = (1, 5, 10, 20, 50)
N_SEMILLAS = 20
UMBRAL_ARI_SEMILLAS = 0.95           # regla de n_init, fijada de antemano
UMBRAL_FRONTERA = 0.8                # solo descriptivo
N_INIT_PRUEBA = 10                   # solo para --prueba si todavía no existe estabilidad_inicializacion.csv
MARCA_DIAG = " [Diagnósticos]"

PARAMETROS = {"init": "k-means++", "n_init": None, "max_iter": 500, "tol": 1e-4, "algorithm": "lloyd",
              "submuestra": None,
              "regla_n_init": f"menor n_init de {N_INIT_CANDIDATOS} con ARI mínimo entre {N_SEMILLAS} semillas >= "
                              f"{UMBRAL_ARI_SEMILLAS} en todos los k (estabilidad_inicializacion.csv); si ninguno, el mayor"}


# ------------------------------------------------------------------ Modelo
def _km(k: int, semilla: int, n_init: int | None = None) -> KMeans:
    return KMeans(n_clusters=k, init=PARAMETROS["init"], n_init=n_init or PARAMETROS["n_init"],
                  max_iter=PARAMETROS["max_iter"], tol=PARAMETROS["tol"], algorithm=PARAMETROS["algorithm"],
                  random_state=semilla)


def ajustar(X: np.ndarray, k: int, semilla: int) -> np.ndarray:
    """K-means con TODAS las filas. Usa la semilla recibida (el contrato la deriva por réplica)."""
    return _km(k, semilla).fit_predict(X)


# ------------------------------------------------------------------ Estabilidad entre semillas -> n_init
def estabilidad() -> None:
    X = cargar_entrada(ENTRADA).to_numpy()
    semillas = [int(s.generate_state(1)[0]) for s in np.random.SeedSequence(SEMILLA).spawn(N_SEMILLAS)]
    filas, t0 = [], time.time()
    for k in K_RANGO:
        for n_init in N_INIT_CANDIDATOS:
            etiq, inercias = [], []
            for s in semillas:
                m = _km(k, s, n_init).fit(X)
                etiq.append(m.labels_)
                inercias.append(m.inertia_)
            aris = [adjusted_rand_score(etiq[i], etiq[j]) for i in range(N_SEMILLAS) for j in range(i + 1, N_SEMILLAS)]
            inercias = np.array(inercias)
            filas.append({"k": k, "n_init": n_init, "n_semillas": N_SEMILLAS,
                          "ARI_medio": round(float(np.mean(aris)), 4), "ARI_min": round(float(np.min(aris)), 4),
                          "inercia_media": round(float(inercias.mean()), 2),
                          "inercia_cv_pct": round(float(inercias.std() / inercias.mean() * 100), 4)})
            print(f"  k={k} n_init={n_init:>2}: ARI medio {filas[-1]['ARI_medio']:.4f} · mín {filas[-1]['ARI_min']:.4f} "
                  f"· CV inercia {filas[-1]['inercia_cv_pct']:.4f}% ({time.time() - t0:.0f} s)", flush=True)
    tab = pd.DataFrame(filas)
    CARPETA.mkdir(parents=True, exist_ok=True)
    tab.to_csv(CARPETA / "estabilidad_inicializacion.csv", index=False)
    n, cumple = n_init_elegido()
    print(f"\nn_init elegido por la regla: {n} ({'cumple' if cumple else 'ningún candidato cumple; se usa el mayor'})")


def n_init_elegido(permitir_defecto: bool = False) -> tuple[int, bool]:
    f = CARPETA / "estabilidad_inicializacion.csv"
    if not f.exists():
        if permitir_defecto:
            print(f"AVISO: no existe {f.name}; --prueba usa n_init={N_INIT_PRUEBA} (la entrega final exige --estabilidad antes)")
            return N_INIT_PRUEBA, False
        sys.exit(f"falta {f}: corre primero  uv run src/fase4/{Path(__file__).name} --estabilidad")
    peor = pd.read_csv(f).groupby("n_init").ARI_min.min()
    ok = peor[peor >= UMBRAL_ARI_SEMILLAS]
    return (int(ok.index.min()), True) if len(ok) else (int(max(N_INIT_CANDIDATOS)), False)


# ------------------------------------------------------------------ Notas de la ficha
def notas(met: pd.DataFrame, k_el, n_init: int, regla_cumple: bool) -> str:
    t1 = ", ".join(f"k={int(r.k)}: {r.silueta_propio:.3f} vs {r.T1_silueta_nulo_p95:.3f}" for r in met.itertuples())
    t2 = ", ".join(f"k={int(r.k)}: {r.T2_ARI_medio:.2f}" for r in met.itertuples())
    t4 = ", ".join(f"k={int(r.k)}: {r.T4_min_pct_LN:.1f}%" for r in met.itertuples())
    t3 = ", ".join(f"k={int(r.k)}: {r.T3_R2_medio:.3f}" for r in met.itertuples())
    regla = (f"n_init={n_init}: " + ("menor candidato con ARI mínimo >= 0.95 entre 20 semillas en todos los k"
                                     if regla_cumple else "ningún candidato alcanzó ARI mínimo 0.95; se usa el mayor")
             + " (estabilidad_inicializacion.csv; ese ARI no es el T2 del contrato).")
    return (f"K-means (Lloyd, k-means++) con sklearn sobre forma_sin_nivel (5 variables z, sin el nivel), ajustado con las "
            f"60,934 secciones, sin submuestra. {regla} Silueta real vs p95 del nulo (T1): {t1}. T2 (ARI bootstrap por "
            f"municipios): {t2}. T4 (grupo más chico, % LN): {t4}. k elegido: {k_el}. T3 (R² medio 2021 y 2024): {t3}. "
            f"Advertencia: T3 favorece a los modelos que agrupan por nivel (fase 3, §7.6); este modelo no usa el nivel, así "
            f"que un T3 bajo no lo hace peor, y T3 solo sirve para elegir k dentro del modelo.")


# ------------------------------------------------------------------ Diagnósticos
def _dispersion(X: np.ndarray, e: np.ndarray) -> float:
    """W: suma de cuadrados dentro de los grupos (con la media de cada grupo)."""
    return float(sum(((X[e == g] - X[e == g].mean(axis=0)) ** 2).sum() for g in np.unique(e)))


def _q(x: np.ndarray, p: float) -> float:
    return round(float(np.quantile(x, p)), 3)


def diagnosticos() -> None:
    if not (CARPETA / "ficha.json").exists():
        sys.exit(f"falta la entrega en {CARPETA}: corre antes la corrida completa")
    X = cargar_entrada(ENTRADA).to_numpy()
    cols = ENTRADAS[ENTRADA][2]
    part = pd.read_csv(CARPETA / "particiones.csv.gz").set_index("sid")
    validar_particiones(part)
    T = tabla()
    assert part.index.equals(T.index), "particiones y tabla analítica no tienen las mismas secciones en el mismo orden"
    n, ln = len(X), T.LN_2024.to_numpy(float)
    tss = float(((X - X.mean(axis=0)) ** 2).sum())

    # 1) gap frente al nulo (mismos nulos que T1)
    nulos = [nulo(X, i) for i in range(N_NULOS)]
    filas = []
    for k in K_RANGO:
        lw = np.log(_dispersion(X, part[f"k{k}"].to_numpy()))
        lwn = np.array([np.log(_dispersion(Xn, ajustar(Xn, k, SEMILLA))) for Xn in nulos])
        filas.append({"k": k, "log_W_real": round(lw, 4), "log_W_nulo_media": round(float(lwn.mean()), 4),
                      "gap": round(float(lwn.mean() - lw), 4),
                      "s_k": round(float(lwn.std() * np.sqrt(1 + 1 / N_NULOS)), 4)})
        print(f"  gap k={k}: {filas[-1]['gap']:.4f} (s_k {filas[-1]['s_k']:.4f})", flush=True)
    gap = pd.DataFrame(filas)
    gap["gap_menos_siguiente"] = (gap.gap - (gap.gap.shift(-1) - gap.s_k.shift(-1))).round(4)
    gap.to_csv(CARPETA / "gap_nulo.csv", index=False)

    # 2) núcleo y frontera (con el ajuste reproducido con la misma semilla de la entrega)
    nf = pd.DataFrame({"sid": part.index})
    res_filas, cent_filas, cod_filas = [], [], []
    for k in K_RANGO:
        e = part[f"k{k}"].to_numpy()
        m = _km(k, SEMILLA).fit(X)
        assert (m.labels_ == e).all(), (f"k={k}: el ajuste reproducido no coincide con particiones.csv.gz "
                                        "(¿otra versión de sklearn o n_init distinto al de la entrega?)")
        C = m.cluster_centers_
        D = np.sqrt(((X[:, None, :] - C[None]) ** 2).sum(axis=2))
        assert (D.argmin(axis=1) == e).all(), f"k={k}: algún centroide más cercano no coincide con la etiqueta"
        d1 = D[np.arange(n), e]
        D[np.arange(n), e] = np.inf
        d2 = D.min(axis=1)
        razon = d1 / d2
        nf[f"k{k}_d1"], nf[f"k{k}_razon"] = d1.round(3), razon.round(3)
        front = razon >= UMBRAL_FRONTERA
        grupos = [(g, e == g) for g in range(k)] + [("todos", np.ones(n, bool))]
        for g, msk in grupos:
            fila = {"k": k, "grupo": g, "n_secciones": int(msk.sum()), "pct_secciones": round(msk.mean() * 100, 2),
                    "pct_LN_2024": round(ln[msk].sum() / ln.sum() * 100, 2)}
            fila.update({c: (round(float(C[g, j]), 3) if g != "todos" else np.nan) for j, c in enumerate(cols)})
            fila.update({"razon_p25": _q(razon[msk], .25), "razon_p50": _q(razon[msk], .50),
                         "razon_p75": _q(razon[msk], .75), "razon_p90": _q(razon[msk], .90),
                         "pct_secciones_razon_ge_0_8": round(front[msk].mean() * 100, 2),
                         "pct_LN_razon_ge_0_8": round(ln[msk & front].sum() / ln[msk].sum() * 100, 2)})
            res_filas.append(fila)
            if g != "todos":
                cent_filas.append({"k": k, "grupo": g, **{c: round(float(C[g, j]), 3) for j, c in enumerate(cols)}})
        w = _dispersion(X, e)
        cod_filas.append({"k": k, "inercia": round(w, 2), "log_W": round(float(np.log(w)), 4),
                          "pct_varianza_entre_grupos": round((1 - w / tss) * 100, 2)})
        print(f"  núcleo/frontera k={k}: {res_filas[-1]['pct_LN_razon_ge_0_8']:.1f}% de la LN con razón >= {UMBRAL_FRONTERA}",
              flush=True)
    nf.to_csv(CARPETA / "nucleo_frontera.csv.gz", index=False, compression="gzip")
    resumen = pd.DataFrame(res_filas)
    resumen.to_csv(CARPETA / "nucleo_frontera_resumen.csv", index=False)
    pd.DataFrame(cent_filas).to_csv(CARPETA / "centroides.csv", index=False)
    pd.DataFrame(cod_filas).to_csv(CARPETA / "inercia_por_k.csv", index=False)
    agregar_notas(gap, resumen)


def agregar_notas(gap: pd.DataFrame, resumen: pd.DataFrame) -> None:
    """Agrega a las notas de la ficha lo que dicen el gap y la frontera. Es idempotente (reemplaza lo anterior)."""
    ok = gap[gap.gap_menos_siguiente >= 0]
    regla = (f"k={int(ok.k.iloc[0])}" if len(ok) else "ningún k entre 4 y 6")
    g = ", ".join(f"k={int(r.k)}: {r.gap:.3f}" for r in gap.itertuples())
    todos = resumen[resumen.grupo == "todos"]
    f = ", ".join(f"k={int(r.k)}: {r.pct_LN_razon_ge_0_8:.1f}%" for r in todos.itertuples())
    texto = (f"{MARCA_DIAG} Gap frente a los nulos de T1 (apoyo, no elige k): {g}; el criterio de Tibshirani "
             f"(menor k con gap_k >= gap_k+1 − s_k+1) señala {regla}. % de la lista nominal 2024 en frontera "
             f"(razón d1/d2 >= {UMBRAL_FRONTERA}, descriptivo): {f}. Detalle por grupo en nucleo_frontera_resumen.csv.")
    ruta = CARPETA / "ficha.json"
    d = json.loads(ruta.read_text())
    d["notas"] = d["notas"].split(MARCA_DIAG)[0] + texto
    ruta.write_text(json.dumps(d, indent=1, ensure_ascii=False))
    print("notas de ficha.json actualizadas con gap y frontera")


# ------------------------------------------------------------------ Main
if __name__ == "__main__":
    a = sys.argv
    if "--estabilidad" in a:
        estabilidad()
        sys.exit()
    prueba = "--prueba" in a            # corrida rápida para revisar que todo funcione; no guarda nada
    PARAMETROS["n_init"], regla_ok = n_init_elegido(permitir_defecto=prueba)
    if "--diagnosticos" in a:
        diagnosticos()
        sys.exit()
    if not prueba and (CARPETA / "ficha.json").exists() and "--sobrescribir" not in a:
        sys.exit(f"{CARPETA} ya tiene una entrega. Respáldala o usa --sobrescribir.")
    t = time.time()
    res = evaluar_modelo(ajustar, ENTRADA, distancia=DISTANCIA, **({"n_replicas": 2, "n_nulos": 2} if prueba else {}))
    print(f"evaluación común: {time.time() - t:.0f} s")
    pd.set_option("display.width", 250)
    print(res.metricas.to_string(index=False))
    print("k elegido:", res.k_elegido, "·", res.nota_k)
    if not prueba:
        guardar_modelo(NOMBRE, res, autor=AUTOR, algoritmo=ALGORITMO, parametros=PARAMETROS,
                       notas=notas(res.metricas, res.k_elegido, PARAMETROS["n_init"], regla_ok))
