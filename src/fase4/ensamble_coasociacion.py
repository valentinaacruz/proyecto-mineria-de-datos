# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "pyarrow", "scikit-learn", "scipy"]
# ///
"""Ensamble de la fase 4 por matriz de coasociación ponderada (Fred y Jain, 2005), docs/fase3_preparacion_datos.md §6.5.

Uso (desde la raíz del repo):
    uv run src/fase4/ensamble_coasociacion.py --prueba        # muestra de 2,000, 2 réplicas y 2 nulos: NO guarda
    uv run src/fase4/ensamble_coasociacion.py                 # corrida completa; escribe resultados/fase4/ensamble/
Banderas extra:
    --sobrescribir      permite reemplazar resultados/fase4/ensamble/
    --bagging RUTA      particiones.csv.gz del ensamble por bagging de Julián (rama feat/ensamble_v1_julian) para
                        medir el ARI contra él; si no se da o no existe, esa comparación se omite.

Diseño (fijado antes de ver los resultados del consenso)
  1. Miembros. De cada metricas.csv se toman las particiones (modelo, k) que cumplen T2 y T4 con la evaluación común
     (fase 3 §6.5). Peso IGUAL por modelo, repartido entre sus particiones seleccionadas, para que el modelo con más k
     válidas no domine. No se pondera por T3: favorece a los modelos que agrupan por nivel (fase 3 §7.6).
  2. Principal. Coasociación ponderada C(a, b) = Σ_j w_j · [L_j(a) = L_j(b)] sobre la muestra fija (modelado.muestra),
     una sola matriz con todas las particiones seleccionadas, enlace promedio (scipy) sobre 1 − C, cortada en k = 4..7.
     C se redondea a 10 decimales antes del enlace: tiene muchos empates y así el desempate no depende del orden de las
     sumas en cada máquina (la versión por bagging no se reproducía entre máquinas).
  3. Extensión. Para cada sección y cada grupo g del consenso, la coasociación media con las secciones de g en la
     muestra se calcula con una tabla de contingencia por miembro (grupo del miembro × grupo del consenso), sin formar
     la matriz de 60,934². Las secciones fuera de la muestra van al grupo de mayor coasociación media; las de la
     muestra conservan la etiqueta del enlace.
  4. Índice de estabilidad por sección = coasociación media con su propio grupo (sin contarse a sí misma): la fracción
     ponderada de miembros que la ponen con sus vecinos de grupo. Margen = diferencia con el segundo grupo.
  5. Evaluación del consenso, con la misma vara que los miembros:
     - T2: el mismo consenso en cada réplica con las columnas boot_k*_r* de los miembros (todas cubren las mismas
       secciones porque las réplicas son comunes) y ARI contra el principal en las secciones de la réplica.
     - T3: el mismo consenso con las columnas ventana_k* y el cálculo de modelado.evaluar_modelo (η² de r_2021 y r_2024
       observados; cumple si supera al azar y a los estados agrupados en k regiones).
     - T4 y T5: directos.
     - T1: no se traslada directo (cada miembro tiene su nulo en su espacio). Silueta del consenso en el espacio común
       (forma) contra el p95 de la silueta de K-means sobre los 20 nulos de forma (modelado.nulo). K-means es el que más
       silueta le saca a un nulo, así que es la referencia más exigente; se anotan también los p95 de GMM y Ward.
     - Regla de k (fase 1 §3.3): entre los k que cumplen T2 y T4, el de mejor T3 (T3 solo decide dentro del ensamble).
  6. Sensibilidad y verificaciones: las 16 particiones (4 modelos × k = 4..7, peso igual por modelo); consenso por
     one-hot (K-means sobre las etiquetas concatenadas, escaladas por √w, que cubre las 60,934 secciones: la distancia
     al cuadrado entre dos secciones es 2·(1 − C)); dejar un modelo fuera a la vez; ARI contra cada miembro.
"""
import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from modelado import (K_RANGO, N_NULOS, N_REPLICAS, RES, SEMILLA, UMBRAL_T2, UMBRAL_T4, UMBRAL_T5,  # noqa: E402
                      _ari, cargar_entrada, concordancia, eta2, internas, leer_modelos, muestra, nulo,
                      regiones_estados, tabla, validar_particiones)

NOMBRE = "ensamble"
AUTOR = "Leonardo Negrete Mancera"
CARPETA = RES / "fase4" / NOMBRE          # fuera de modelos/: leer_modelos() no lo toma como miembro
N_INIT_NULO = 10                          # K-means sobre los nulos de forma (T1)
N_INIT_ONEHOT = 20
DECIMALES_C = 10
UMBRAL_ESTABLE = 0.5                      # solo descriptivo: núcleo si la estabilidad es >= 0.5


# ---------------------------------------------------------------- Miembros
def seleccionar(modelos: dict, todos: bool = False) -> tuple[list[dict], pd.DataFrame]:
    """Particiones (modelo, k) del ensamble con su peso. todos=True: las 16 (sensibilidad)."""
    sel, filas = [], []
    for nombre, d in modelos.items():
        m = d["metricas"].set_index("k")
        ok = [k for k in K_RANGO if todos or (bool(m.loc[k, "T2_cumple"]) and bool(m.loc[k, "T4_cumple"]))]
        for k in K_RANGO:
            filas.append({"modelo": nombre, "entrada": d["ficha"]["entrada"], "k": k,
                          "T2_ARI_medio": m.loc[k, "T2_ARI_medio"], "T4_min_pct_LN": m.loc[k, "T4_min_pct_LN"],
                          "seleccionada": k in ok})
        sel += [{"modelo": nombre, "k": k} for k in ok]
    n_mod = len({s["modelo"] for s in sel})
    for s in sel:
        s["peso"] = 1 / n_mod / sum(t["modelo"] == s["modelo"] for t in sel)
    tab = pd.DataFrame(filas)
    pesos = {(s["modelo"], s["k"]): s["peso"] for s in sel}
    tab["peso"] = [round(pesos.get((r.modelo, r.k), 0.0), 4) for r in tab.itertuples()]
    return sel, tab


def etiquetas(modelos: dict, sel: list[dict], columna: str) -> list[tuple[np.ndarray, float]]:
    """[(etiquetas de la partición, peso)]; columna es un patrón con {k}, p. ej. 'k{k}', 'ventana_k{k}', 'boot_k{k}_r03'."""
    return [(modelos[s["modelo"]]["particiones"][columna.format(k=s["k"])].to_numpy().astype(int), s["peso"])
            for s in sel]


# ---------------------------------------------------------------- Coasociación y consenso
def _una_caliente(L: np.ndarray, w: float) -> np.ndarray:
    A = np.zeros((len(L), int(L.max()) + 1))
    A[np.arange(len(L)), L] = np.sqrt(w)
    return A


def coasociacion(miembros: list[tuple[np.ndarray, float]], idx: np.ndarray) -> np.ndarray:
    A = np.hstack([_una_caliente(L[idx], w) for L, w in miembros])
    C = np.round(A @ A.T, DECIMALES_C)
    np.fill_diagonal(C, 1.0)
    return C


def consenso(miembros: list[tuple[np.ndarray, float]], pos: np.ndarray, k_rango=K_RANGO) -> dict[int, dict]:
    """Coasociación en la muestra, enlace promedio, corte en cada k y extensión a las secciones cubiertas.

    Las secciones cubiertas son las que tienen etiqueta (>= 0) en todos los miembros: todas en la partición completa y
    en la ventana; las de la réplica en las columnas boot. Fuera de ellas el grupo queda en −1.
    """
    from scipy.cluster.hierarchy import fcluster, linkage
    from scipy.spatial.distance import squareform
    cubre = np.all([L >= 0 for L, _ in miembros], axis=0)
    assert all(((L >= 0) == cubre).all() for L, _ in miembros), "los miembros no cubren las mismas secciones"
    idx = pos[cubre[pos]]
    W = sum(w for _, w in miembros)
    D = 1.0 - coasociacion(miembros, idx) / W
    np.fill_diagonal(D, 0.0)
    Z = linkage(squareform(np.clip(D, 0, None), checks=False), method="average")
    del D
    n, en_muestra = len(cubre), np.zeros(len(cubre), bool)
    en_muestra[idx] = True
    out = {}
    for k in k_rango:
        g_m = fcluster(Z, k, criterion="maxclust") - 1
        kg = int(g_m.max()) + 1
        tam = np.bincount(g_m, minlength=kg).astype(float)
        S = np.zeros((n, kg))
        for L, w in miembros:
            t = np.zeros((int(L.max()) + 1, kg))
            np.add.at(t, (L[idx], g_m), 1.0)
            S[cubre] += w / W * (t / tam)[L[cubre]]
        g = np.full(n, -1)
        g[cubre] = S[cubre].argmax(axis=1)
        acuerdo = float((g[idx] == g_m).mean())
        g[idx] = g_m
        # sin contarse a sí misma: en la muestra la sección aporta 1 a la suma de su propio grupo
        S_m = S[idx]
        r = np.arange(len(idx))
        S_m[r, g_m] = np.where(tam[g_m] > 1, (S_m[r, g_m] * tam[g_m] - 1.0) / np.maximum(tam[g_m] - 1, 1), 0.0)
        S[idx] = S_m
        propio = np.full(n, np.nan)
        propio[cubre] = S[cubre, g[cubre]]
        otro = S.copy()
        otro[np.flatnonzero(cubre), g[cubre]] = -np.inf
        margen = np.full(n, np.nan)
        margen[cubre] = propio[cubre] - otro[cubre].max(axis=1)
        out[k] = {"grupo": g, "estabilidad": propio, "margen": margen, "acuerdo_muestra": acuerdo}
    return out


def renumerar(g: np.ndarray, peso: np.ndarray) -> np.ndarray:
    """Grupos del de más lista nominal (0) al de menos; −1 se conserva."""
    s = pd.Series(peso[g >= 0]).groupby(g[g >= 0]).sum().sort_values(ascending=False)
    mapa = {v: i for i, v in enumerate(s.index)} | {-1: -1}
    return pd.Series(g).map(mapa).to_numpy()


def pct_min(g: np.ndarray, ln: np.ndarray) -> float:
    return round(float((pd.Series(ln).groupby(g).sum() / ln.sum() * 100).min()), 2)


def onehot_kmeans(miembros: list[tuple[np.ndarray, float]], k: int, semilla: int = SEMILLA) -> np.ndarray:
    """K-means sobre las etiquetas concatenadas (escaladas por √w) de las secciones cubiertas; −1 fuera de ellas."""
    from sklearn.cluster import KMeans
    cubre = np.all([L >= 0 for L, _ in miembros], axis=0)
    X = np.hstack([_una_caliente(L[cubre], w) for L, w in miembros])
    g = np.full(len(cubre), -1)
    g[cubre] = KMeans(k, n_init=N_INIT_ONEHOT, random_state=semilla).fit_predict(X)
    return g


# ---------------------------------------------------------------- Principal
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--prueba", action="store_true", help="muestra de 2,000, 2 réplicas y 2 nulos; no guarda")
    ap.add_argument("--sobrescribir", action="store_true", help="reemplaza resultados/fase4/ensamble/")
    ap.add_argument("--bagging", type=Path, default=None, help="particiones.csv.gz del ensamble por bagging (Julián)")
    args = ap.parse_args()
    if not args.prueba and CARPETA.exists() and not args.sobrescribir:
        sys.exit(f"{CARPETA} ya existe; usa --sobrescribir para reemplazarla")
    t0 = time.time()
    log = lambda s: print(f"  {s} ({time.time() - t0:.0f} s)", flush=True)  # noqa: E731
    n_rep, n_nul = (2, 2) if args.prueba else (N_REPLICAS, N_NULOS)

    modelos = leer_modelos()
    T = tabla()
    for m, d in modelos.items():
        assert d["particiones"].index.equals(T.index), f"{m}: particiones fuera del orden canónico"
    F = cargar_entrada("forma").to_numpy()
    pos = muestra(2_000) if args.prueba else muestra()
    ln, log_ln = T.LN_2024.to_numpy(float), T.log_LN_2024.to_numpy()
    obj = {a: (T[f"r_{a}"].to_numpy(), ~T[f"imputado_{a}"].to_numpy()) for a in (2021, 2024)}
    r2_ent = {a: eta2(y[m], T.entidad.to_numpy()[m]) for a, (y, m) in obj.items()}
    rng = np.random.default_rng(SEMILLA)

    sel, tab_miembros = seleccionar(modelos)
    sel16, _ = seleccionar(modelos, todos=True)
    print(tab_miembros[tab_miembros.seleccionada].to_string(index=False))
    ks_miembro = {k: sorted({s["modelo"] for s in sel if s["k"] == k}) for k in K_RANGO}

    # Principal
    princ = consenso(etiquetas(modelos, sel, "k{k}"), pos)
    for k in K_RANGO:
        princ[k]["grupo"] = renumerar(princ[k]["grupo"], ln)
    log(f"principal ({len(sel)} particiones)")
    part = pd.DataFrame(index=T.index)
    for k in K_RANGO:
        part[f"k{k}"] = princ[k]["grupo"]

    # T3: ventana 2009-2018
    vent = consenso(etiquetas(modelos, sel, "ventana_k{k}"), pos)
    for k in K_RANGO:
        part[f"ventana_k{k}"] = renumerar(vent[k]["grupo"], ln)
    log("ventana 2009-2018")

    # T2: el mismo consenso en cada réplica
    aris = {k: [] for k in K_RANGO}
    for r in range(1, n_rep + 1):
        rep = consenso(etiquetas(modelos, sel, f"boot_k{{k}}_r{r:02d}"), pos)
        for k in K_RANGO:
            g = rep[k]["grupo"]
            part[f"boot_k{k}_r{r:02d}"] = g
            c = g >= 0
            aris[k].append(_ari(g[c], princ[k]["grupo"][c]))
        log(f"réplica {r}")

    # Evaluación por k
    p95_ref = {m: modelos[m]["metricas"].set_index("k").T1_silueta_nulo_p95 for m in modelos
               if modelos[m]["ficha"]["entrada"] == "forma"}
    filas = []
    from sklearn.cluster import KMeans
    for k in K_RANGO:
        g, ev = princ[k]["grupo"], part[f"ventana_k{k}"].to_numpy()
        fila = {"k": k, "grupos": int(len(np.unique(g))), "miembros_en_esta_k": " ".join(ks_miembro[k]) or "-",
                "n_modelos_en_esta_k": len(ks_miembro[k])}
        fila.update({f"{m}_comun": round(v, 4) for m, v in internas(F, g, pos).items()})
        sil_nulo = []
        for i in range(n_nul):
            Xn = nulo(F, i)
            sil_nulo.append(internas(Xn, KMeans(k, n_init=N_INIT_NULO, random_state=SEMILLA).fit_predict(Xn),
                                     pos)["silueta"])
        fila["T1_silueta_nulo_p95_kmeans_forma"] = round(float(np.percentile(sil_nulo, 95)), 4)
        fila["T1_cumple"] = bool(fila["silueta_comun"] > fila["T1_silueta_nulo_p95_kmeans_forma"])
        for m, s in p95_ref.items():
            fila[f"T1_ref_p95_{m}"] = float(s.get(k, np.nan))
        fila["T2_ARI_medio"] = round(float(np.mean(aris[k])), 4)
        fila["T2_ARI_min"] = round(float(np.min(aris[k])), 4)
        fila["T2_cumple"] = bool(fila["T2_ARI_medio"] >= UMBRAL_T2)
        reg = regiones_estados(T, k)
        niv = pd.qcut(T.nivel_v, k, labels=False).to_numpy()
        for a, (y, msk) in obj.items():
            fila[f"T3_R2_{a}"] = round(eta2(y[msk], ev[msk]), 4)
            fila[f"T3_R2_{a}_azar"] = round(float(np.mean([eta2(y[msk], rng.permutation(ev[msk])) for _ in range(20)])), 4)
            fila[f"T3_R2_{a}_regiones"] = round(eta2(y[msk], reg[msk]), 4)
            fila[f"T3_R2_{a}_ref_32_entidades"] = round(r2_ent[a], 4)
            fila[f"T3_R2_{a}_ref_cuantiles_nivel"] = round(eta2(y[msk], niv[msk]), 4)
        fila["T3_cumple"] = bool(all(fila[f"T3_R2_{a}"] > max(fila[f"T3_R2_{a}_azar"], fila[f"T3_R2_{a}_regiones"])
                                     for a in obj))
        fila["T3_R2_medio"] = round((fila["T3_R2_2021"] + fila["T3_R2_2024"]) / 2, 4)
        fila["T3_ARI_ventana_vs_principal"] = round(_ari(ev, g), 4)
        fila["T4_min_pct_LN"] = pct_min(g, ln)
        fila["T4_cumple"] = bool(fila["T4_min_pct_LN"] >= UMBRAL_T4)
        fila["T5_eta2_logLN"] = round(eta2(log_ln, g), 4)
        fila["T5_cumple"] = bool(fila["T5_eta2_logLN"] < UMBRAL_T5)
        est, mar = princ[k]["estabilidad"], princ[k]["margen"]
        fila["estabilidad_media_LN"] = round(float(np.average(est, weights=ln)), 4)
        fila[f"pct_LN_estabilidad_lt_{UMBRAL_ESTABLE}"] = round(float(ln[est < UMBRAL_ESTABLE].sum() / ln.sum() * 100), 2)
        fila["pct_LN_margen_lt_0.1"] = round(float(ln[mar < 0.1].sum() / ln.sum() * 100), 2)
        fila["acuerdo_enlace_extension_muestra"] = round(princ[k]["acuerdo_muestra"], 4)
        filas.append(fila)
        log(f"k={k} evaluado")
    met = pd.DataFrame(filas)
    ok = met[met.T2_cumple & met.T4_cumple]
    if len(ok):
        k_el, nota_k = int(ok.sort_values("T3_R2_medio").k.iloc[-1]), "regla de la fase 1: cumple T2 y T4, mejor T3"
    else:
        k_el, nota_k = None, "ningún k cumple T2 y T4: el consenso no tiene k elegido (se reporta igual)"

    # (c) ARI contra cada modelo entregado (concordancia() del contrato, T7)
    conc = []
    for k in K_RANGO:
        parts = {"consenso": princ[k]["grupo"]} | {m: d["particiones"][f"k{k}"].to_numpy() for m, d in modelos.items()}
        fila = concordancia(parts).loc["consenso"]
        for m, d in modelos.items():
            ke = d["ficha"]["k_elegido"]
            conc.append({"k_consenso": k, "modelo": m, "es_miembro_en_esta_k": m in ks_miembro[k],
                         "es_miembro_en_alguna_k": any(s["modelo"] == m for s in sel), "ARI_misma_k": fila[m],
                         "k_elegido_modelo": ke,
                         "ARI_k_elegido_modelo": round(_ari(princ[k]["grupo"], d["particiones"][f"k{ke}"]), 3) if ke else None})
    conc = pd.DataFrame(conc)

    # Sensibilidad: las 16 particiones
    s16 = consenso(etiquetas(modelos, sel16, "k{k}"), pos)
    sens = pd.DataFrame([{"k": k, "ARI_vs_principal": round(_ari(s16[k]["grupo"], princ[k]["grupo"]), 4),
                          "T4_min_pct_LN": pct_min(s16[k]["grupo"], ln),
                          "estabilidad_media_LN": round(float(np.average(s16[k]["estabilidad"], weights=ln)), 4)}
                         for k in K_RANGO])
    log("sensibilidad 16 particiones")

    # (a) One-hot, evaluado con T1-T5 igual que el principal. Regla fijada ANTES de ver su T2 (28-nov-2026): si
    # cumple T2 y T4 en algún k, pasa a ser el principal del ensamble (k con la regla de la fase 1) y se compara de
    # igual a igual con el mejor miembro; si no, el ensamble queda como capa de robustez.
    princ_m = etiquetas(modelos, sel, "k{k}")
    vent_m = etiquetas(modelos, sel, "ventana_k{k}")
    part_oh = pd.DataFrame(index=T.index)
    oh = []
    km_t2 = modelos["k_means_forma_sin_nivel"]["metricas"].set_index("k").T2_ARI_medio
    for k in K_RANGO:
        g = renumerar(onehot_kmeans(princ_m, k), ln)
        part_oh[f"k{k}"] = g
        ev = renumerar(onehot_kmeans(vent_m, k), ln)
        part_oh[f"ventana_k{k}"] = ev
        a_r = []
        for r in range(1, n_rep + 1):
            gb = onehot_kmeans(etiquetas(modelos, sel, f"boot_k{{k}}_r{r:02d}"), k, SEMILLA + r)
            part_oh[f"boot_k{k}_r{r:02d}"] = gb
            c = gb >= 0
            a_r.append(_ari(gb[c], g[c]))
        fila = {"k": k, "ARI_vs_principal": round(_ari(g, princ[k]["grupo"]), 4)}
        fila.update({f"{m}_comun": round(v, 4) for m, v in internas(F, g, pos).items()})
        fila["T1_silueta_nulo_p95_kmeans_forma"] = met.set_index("k").loc[k, "T1_silueta_nulo_p95_kmeans_forma"]
        fila["T1_cumple"] = bool(fila["silueta_comun"] > fila["T1_silueta_nulo_p95_kmeans_forma"])
        fila["T2_ARI_medio"] = round(float(np.mean(a_r)), 4)
        fila["T2_ARI_min"] = round(float(np.min(a_r)), 4)
        fila["T2_cumple"] = bool(fila["T2_ARI_medio"] >= UMBRAL_T2)
        reg = regiones_estados(T, k)
        for a, (y, msk) in obj.items():
            fila[f"T3_R2_{a}"] = round(eta2(y[msk], ev[msk]), 4)
            fila[f"T3_R2_{a}_azar"] = round(float(np.mean([eta2(y[msk], rng.permutation(ev[msk])) for _ in range(20)])), 4)
            fila[f"T3_R2_{a}_regiones"] = round(eta2(y[msk], reg[msk]), 4)
        fila["T3_cumple"] = bool(all(fila[f"T3_R2_{a}"] > max(fila[f"T3_R2_{a}_azar"], fila[f"T3_R2_{a}_regiones"])
                                     for a in obj))
        fila["T3_R2_medio"] = round((fila["T3_R2_2021"] + fila["T3_R2_2024"]) / 2, 4)
        fila["T4_min_pct_LN"] = pct_min(g, ln)
        fila["T4_cumple"] = bool(fila["T4_min_pct_LN"] >= UMBRAL_T4)
        fila["T5_eta2_logLN"] = round(eta2(log_ln, g), 4)
        fila["T5_cumple"] = bool(fila["T5_eta2_logLN"] < UMBRAL_T5)
        fila["T4_principal"] = met.set_index("k").loc[k, "T4_min_pct_LN"]
        fila["T2_principal"] = met.set_index("k").loc[k, "T2_ARI_medio"]
        fila["T2_k_means_forma_sin_nivel"] = float(km_t2.get(k, np.nan))
        fila["ARI_vs_k_means_forma_sin_nivel"] = round(_ari(g, modelos["k_means_forma_sin_nivel"]["particiones"][f"k{k}"]), 4)
        oh.append(fila)
    oh = pd.DataFrame(oh)
    ok_oh = oh[oh.T2_cumple & oh.T4_cumple]
    k_oh = int(ok_oh.sort_values("T3_R2_medio").k.iloc[-1]) if len(ok_oh) else None
    log("one-hot evaluado")

    # (b) Dejar un modelo fuera
    luf = []
    for fuera in sorted({s["modelo"] for s in sel}):
        resto = [dict(s) for s in sel if s["modelo"] != fuera]
        n_mod = len({s["modelo"] for s in resto})
        for s in resto:
            s["peso"] = 1 / n_mod / sum(t["modelo"] == s["modelo"] for t in resto)
        c = consenso(etiquetas(modelos, resto, "k{k}"), pos)
        for k in K_RANGO:
            luf.append({"modelo_fuera": fuera, "k": k, "ARI_vs_principal": round(_ari(c[k]["grupo"], princ[k]["grupo"]), 4),
                        "T4_min_pct_LN": pct_min(c[k]["grupo"], ln)})
    luf = pd.DataFrame(luf)
    log("dejar uno fuera")

    # Comparación con el ensamble por bagging (Julián)
    bag = None
    if args.bagging and args.bagging.exists():
        B = pd.read_csv(args.bagging).set_index("sid")
        assert B.index.equals(T.index), "la partición por bagging no está en el orden canónico"
        bag = pd.DataFrame([{"k": k, "ARI_vs_principal": round(_ari(B[f"k{k}"], princ[k]["grupo"]), 4),
                             "T4_min_pct_LN_bagging": pct_min(B[f"k{k}"].to_numpy(), ln)} for k in K_RANGO])

    # Perfiles descriptivos (medias z de forma ponderadas por LN; los nombres son de la fase 5)
    Fdf = cargar_entrada("forma")
    perf = []
    for k in K_RANGO:
        g, est = princ[k]["grupo"], princ[k]["estabilidad"]
        for grp in range(int(g.max()) + 1):
            m = g == grp
            fila = {"k": k, "grupo": grp, "secciones": int(m.sum()), "pct_LN": round(ln[m].sum() / ln.sum() * 100, 2)}
            fila.update({c: round(float(np.average(Fdf[c].to_numpy()[m], weights=ln[m])), 3) for c in Fdf.columns})
            fila["estabilidad_media"] = round(float(np.average(est[m], weights=ln[m])), 3)
            fila[f"pct_LN_nucleo_est_ge_{UMBRAL_ESTABLE}"] = round(float(ln[m & (est >= UMBRAL_ESTABLE)].sum() / ln[m].sum() * 100), 1)
            perf.append(fila)
    perf = pd.DataFrame(perf)

    # Reporte en consola
    pd.set_option("display.width", 200)
    print(met[["k", "n_modelos_en_esta_k", "silueta_comun", "T1_silueta_nulo_p95_kmeans_forma", "T1_cumple",
               "T2_ARI_medio", "T2_cumple", "T3_R2_medio", "T3_cumple", "T4_min_pct_LN", "T4_cumple", "T5_eta2_logLN",
               "estabilidad_media_LN"]].to_string(index=False))
    print(f"k elegido: {k_el} ({nota_k})")
    print("ARI contra miembros:\n" + conc.pivot(index="modelo", columns="k_consenso", values="ARI_misma_k").to_string())
    print("sensibilidad 16:\n" + sens.to_string(index=False))
    print("one-hot:\n" + oh[["k", "ARI_vs_principal", "silueta_comun", "T1_cumple", "T2_ARI_medio", "T2_ARI_min",
                             "T2_cumple", "T3_R2_medio", "T3_cumple", "T4_min_pct_LN", "T4_cumple", "T5_eta2_logLN",
                             "T2_k_means_forma_sin_nivel", "ARI_vs_k_means_forma_sin_nivel"]].to_string(index=False))
    print(f"k elegido del one-hot: {k_oh}")
    print("dejar uno fuera:\n" + luf.pivot(index="modelo_fuera", columns="k", values="ARI_vs_principal").to_string())
    if bag is not None:
        print("bagging (Julián):\n" + bag.to_string(index=False))
    if args.prueba:
        print("--prueba: no se guarda nada; T1 y T2 con 2 nulos y 2 réplicas no sirven para reportar")
        return

    # Guardado
    CARPETA.mkdir(parents=True, exist_ok=True)
    for f in CARPETA.iterdir():              # se borran los archivos, no la carpeta (Windows la bloquea si está abierta)
        if f.is_file() and f.suffix != ".md":    # LEEME.md se escribe a mano y se conserva
            f.unlink()
    part = part.astype("int8")
    validar_particiones(part)
    part.reset_index().to_csv(CARPETA / "particiones.csv.gz", index=False, compression="gzip")
    est = pd.DataFrame(index=T.index)
    for k in K_RANGO:
        est[f"estabilidad_k{k}"] = princ[k]["estabilidad"].round(3)
        est[f"margen_k{k}"] = princ[k]["margen"].round(3)
    est.reset_index().to_csv(CARPETA / "indice_estabilidad.csv.gz", index=False, compression="gzip")
    met.to_csv(CARPETA / "metricas.csv", index=False, encoding="utf-8")
    tab_miembros.to_csv(CARPETA / "miembros.csv", index=False, encoding="utf-8")
    conc.to_csv(CARPETA / "concordancia_miembros.csv", index=False, encoding="utf-8")
    sens.to_csv(CARPETA / "sensibilidad_16.csv", index=False, encoding="utf-8")
    oh.to_csv(CARPETA / "verificacion_onehot.csv", index=False, encoding="utf-8")
    part_oh = part_oh.astype("int8")
    validar_particiones(part_oh)
    part_oh.reset_index().to_csv(CARPETA / "particiones_onehot.csv.gz", index=False, compression="gzip")
    luf.to_csv(CARPETA / "dejar_uno_fuera.csv", index=False, encoding="utf-8")
    perf.to_csv(CARPETA / "perfiles.csv", index=False, encoding="utf-8")
    if bag is not None:
        bag.to_csv(CARPETA / "comparacion_bagging.csv", index=False, encoding="utf-8")

    mt = met.set_index("k")
    ari_mod = conc[conc.es_miembro_en_alguna_k].ARI_misma_k
    entre = [concordancia({m: d["particiones"][f"k{k}"].to_numpy() for m, d in modelos.items()}).to_numpy()
             for k in K_RANGO]
    entre = np.concatenate([a[np.triu_indices_from(a, 1)] for a in entre])
    dominante = conc.loc[conc[conc.es_miembro_en_alguna_k].ARI_misma_k.idxmax()]
    chico = perf.loc[perf.groupby("k").pct_LN.idxmin()]
    notas = [
        f"Miembros: las particiones que cumplen T2 y T4 en la evaluación común ({len(sel)}): "
        + "; ".join(f"{s['modelo']} k={s['k']} (peso {s['peso']:.3f})" for s in sel)
        + ". Peso igual por modelo; no se pondera por T3. Ward queda fuera porque no cumple T2 en ninguna k.",
        f"k={K_RANGO[-1]} solo tiene {mt.loc[K_RANGO[-1], 'n_modelos_en_esta_k']} modelo con partición en esa k "
        f"({mt.loc[K_RANGO[-1], 'miembros_en_esta_k']}): el corte en 7 de la matriz común es más fino que casi todos "
        "los miembros y se reporta solo con esa advertencia.",
        f"Los cuatro modelos concuerdan poco entre sí (ARI de {entre.min():.2f} a {entre.max():.2f} en la misma k). "
        "El consenso es difuso: estabilidad media "
        f"ponderada por LN de {mt.estabilidad_media_LN.min():.2f} a {mt.estabilidad_media_LN.max():.2f} y entre "
        f"{mt[f'pct_LN_estabilidad_lt_{UMBRAL_ESTABLE}'].min():.0f}% y "
        f"{mt[f'pct_LN_estabilidad_lt_{UMBRAL_ESTABLE}'].max():.0f}% de la LN con estabilidad < {UMBRAL_ESTABLE}. "
        "Es un resultado honesto, coherente con el riesgo R1 (continuo): los perfiles se presentan como núcleos con "
        "frontera (indice_estabilidad.csv.gz) y las conclusiones se apoyan en las variables de forma (T7 < 0.3).",
        f"ARI del consenso contra sus miembros: de {ari_mod.min():.2f} a {ari_mod.max():.2f} "
        f"(concordancia_miembros.csv); el más alto es {dominante.modelo} en k={dominante.k_consenso} "
        f"({dominante.ARI_misma_k:.2f}). Un modelo con una sola partición seleccionada aporta bloques nítidos con todo su "
        "peso (1/3) y marca el corte en su k; con dos modelos (dejar_uno_fuera.csv) el corte en esa k reproduce casi "
        "esa partición.",
        "T4: en cada k el enlace promedio deja un grupo residual chico ("
        + ", ".join(f"k={int(r.k)}: {r.pct_LN:.1f}% de la LN, {int(r.secciones):,} secciones" for r in chico.itertuples())
        + "); por eso ningún k cumple T4. El consenso por one-hot sí cumple T4 en todos los k "
        f"({oh.T4_min_pct_LN.min():.1f}% como mínimo) con ARI de {oh.ARI_vs_principal.min():.2f} a "
        f"{oh.ARI_vs_principal.max():.2f} contra el principal: el fallo de T4 depende del método de corte.",
        "Consenso one-hot evaluado con T1-T5 (verificacion_onehot.csv, particiones_onehot.csv.gz). Regla fijada antes "
        "de ver su T2: si cumple T2 y T4 en algún k, pasa a ser el principal del ensamble. T2 del one-hot: "
        + ", ".join(f"k={r.k}: {r.T2_ARI_medio:.3f}" for r in oh.itertuples())
        + (f". Cumple T2 y T4; su k por la regla de la fase 1 es {k_oh}." if k_oh else
           ". No cumple T2 y T4 en ningún k: el ensamble queda como capa de robustez y no como tipología."),
        "T2 del consenso: " + ", ".join(f"k={k}: {v:.3f}" for k, v in mt.T2_ARI_medio.items()) + " "
        f"(umbral {UMBRAL_T2}). Es la misma prueba que la de los miembros; no se redondea a favor del umbral.",
        "La mezcla gaussiana y Ward usan la entrada forma (incluye el nivel), así que el consenso hereda algo de "
        "agrupar por nivel; K-means sin nivel y DTW no lo usan. El T1 de la mezcla gaussiana es débil (solo cumple en "
        "k=6, por 0.003).",
        "T1 del consenso: silueta en forma contra el p95 de K-means en los nulos de forma (la referencia más exigente; "
        "se anotan los p95 de GMM y Ward). No es el mismo T1 de los miembros, que se mide en su propio espacio.",
        "T2 del consenso: el mismo consenso en cada réplica (columnas boot de los miembros) contra el principal; es "
        "comparable con el T2 de los miembros. T3 usa ventana_k* y solo sirve para elegir k dentro del ensamble.",
        "Enlace promedio sobre 1 − coasociación: puede dejar grupos pequeños; verificacion_onehot.csv da el T4 de un "
        "consenso alternativo que no tiene esa tendencia.",
        "La coasociación se redondea a 10 decimales antes del enlace para que los empates se rompan igual en "
        "cualquier máquina.",
    ]
    if bag is not None:
        notas.append("ARI contra el ensamble por bagging de Julián (rama feat/ensamble_v1_julian): "
                     + ", ".join(f"k={r.k}: {r.ARI_vs_principal:.2f}" for r in bag.itertuples())
                     + " (comparacion_bagging.csv).")
    ficha = {"nombre": NOMBRE, "autor": AUTOR,
             "algoritmo": "coasociación ponderada (Fred y Jain, 2005) sobre la muestra fija, enlace promedio (scipy) "
                          "y extensión por tablas de contingencia",
             "miembros": [{**s, "peso": round(s["peso"], 4)} for s in sel], "peso": "igual por modelo, repartido entre "
             "sus particiones seleccionadas", "n_muestra": int(len(pos)), "n_replicas": n_rep, "n_nulos_T1": n_nul,
             "semilla": SEMILLA, "k_elegido": k_el, "nota_k": nota_k,
             "k_validos_T2_T4": [int(k) for k in ok.k],
             "onehot": {"regla": "fijada antes de ver su T2: si cumple T2 y T4 en algún k, pasa a ser el principal",
                        "k_validos_T2_T4": [int(k) for k in ok_oh.k], "k_elegido": k_oh},
             "segundos": round(time.time() - t0, 1),
             "evaluacion": {"T1": "silueta en forma vs p95 de K-means en los 20 nulos de forma",
                            "T2": "consenso en cada réplica (boot_k*_r* de los miembros) vs principal; ARI medio",
                            "T3": "consenso de ventana_k*; η² de r_2021 y r_2024 observados vs azar y regiones",
                            "T4_T5": "directos"},
             "notas": notas}
    (CARPETA / "ficha.json").write_text(json.dumps(ficha, indent=1, ensure_ascii=False), encoding="utf-8")
    for f in sorted(CARPETA.iterdir()):
        print(f"  {f.name:32s} {f.stat().st_size / 1e6:6.2f} MB")
    print(f"guardado en {CARPETA}")


if __name__ == "__main__":
    main()
