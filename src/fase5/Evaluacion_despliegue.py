# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "pyarrow", "scikit-learn", "numpy", "scipy"]
# ///
"""Fase 5: evaluación integral y despliegue de la tipología (K-means sobre la forma sin nivel, k = 7).

Cumple con:
  - T6   árbol CART (profundidad <= 4), validación cruzada agrupada por entidad, con las variables de contexto de
         la fase 3 (§6.6). Se reporta contra la clase mayoritaria + 10 pp (texto de la fase 1) y contra 1/k + 10 pp.
  - T7   concordancia (ARI) entre los algoritmos entregados.
  - Prueba sin imputar: el modelo se repite en las 53,050 secciones sin celdas imputadas (fase 3, §2.2 y §6.6).
  - H1, H4 y H5 sobre los grupos finales (H5 con `cambio_ajustado`, fase 3 §3.1).
  - Umbrales v1 frente a vigentes (fase 1, §3.3, regla 3).
  - Paquete de despliegue: sección -> perfil, perfiles, curvas medias, contexto, composición municipal (N1-N4).
Los criterios marcados con (propuesta) no los fijó ninguna fase: son valores de este script, visibles en las
constantes de arriba. Si se cambian, hay que anotarlo en la tabla de versiones de la fase 1.

Uso (desde la raíz del repo):
    uv run src/fase5/Evaluacion_despliegue.py            # corrida completa; escribe resultados/fase5/
    uv run src/fase5/Evaluacion_despliegue.py --prueba   # menos remuestreos y reinicios; no escribe nada
"""
import json
import sys
import warnings
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.optimize import linear_sum_assignment
from sklearn.cluster import KMeans
from sklearn.metrics import adjusted_rand_score, balanced_accuracy_score, confusion_matrix
from sklearn.model_selection import GroupKFold
from sklearn.tree import DecisionTreeClassifier, export_text

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))   # ANTES de importar modelado (vive en src/)
from modelado import MODELOS, SEMILLA, cargar_entrada, tabla  # noqa: E402

warnings.filterwarnings("ignore", message="y_pred contains classes not in y_true")

PRUEBA = "--prueba" in sys.argv
RES = MODELOS.parents[1]                       # resultados/
DIR_ENSAMBLE = RES / "fase4" / "ensamble"
DIR_SALIDA = RES / "fase5"

MODELO_BASE = "k_means_forma_sin_nivel"
K_BASE, K_SENS = 7, 6                          # k elegido por la regla de la fase 1 y k de sensibilidad
ELECCIONES = (2009, 2012, 2015, 2018, 2021, 2024)
R_COLS = [f"r_{a}" for a in ELECCIONES]
RC_COLS = [f"rc_{a}" for a in ELECCIONES]
ID_COLS = ["entidad", "mun_ine", "mun_inegi", "distrito_federal_2024", "tipo_seccion", "LN_2024"]
FORMA_COLS = ["nivel", "tendencia", "vaiven", "volatilidad", "brecha_joven", "brecha_genero", "cambio_ajustado"]
CONTEXTO_EXTRA = ["pct_pobreza_extrema", "pct_ingreso_inferior_lp", "log_LN_2024", "crecimiento_LN_anual_pct"]

# --- Robustez (capa del ensamble + frontera del K-means). Ninguna fase fija el umbral de núcleo (propuesta).
# Umbral de acuerdo del ensamble = regla de mayoría: con un índice >= 0.5, la mayoría ponderada de las particiones agrupa a
# la sección con su grupo. Sustituye al 0.60 de la primera versión, que no tenía justificación: la distribución del índice
# no tiene un valle, la coasociación al azar es 0.24 y el núcleo conserva su perfil en las réplicas bootstrap igual con 0.5
# (91.5%) que con 0.60 (91.9%). Validación del equipo; la cifra con 0.60 se sigue reportando en la sensibilidad.
UMBRAL_NUCLEO = 0.50                           # estabilidad del ensamble >= 0.5 -> acuerdo mayoritario entre algoritmos
UMBRALES_NUCLEO = (0.50, 0.60, 0.70)           # sensibilidad que se reporta
RAZON_FRONTERA = 0.8                           # d1/d2 >= 0.8 -> frontera del K-means (ficha de k_means_forma_sin_nivel)
FRONTERA_FICHA = {6: 36.0, 7: 36.6}            # % de la lista nominal en frontera que reporta esa ficha (verificación)
SECCIONES_SIN_IMPUTAR = 53_050                 # fase 3, resumen #1
# --- T6
ARBOL = dict(max_depth=4, min_samples_leaf=200, class_weight="balanced", random_state=SEMILLA)
MARGEN_T6 = 0.10                               # +10 pp sobre la referencia (fase 1, T6)
# --- Hipótesis (propuesta de operacionalización de la fase 1, §3.2)
N_BOOT = 100 if PRUEBA else 1000               # remuestreos de municipios para los intervalos de H5
JACCARD_ESTABLE = 0.75                         # un grupo es «estable» si su Jaccard medio en las réplicas >= 0.75 (Hennig)
H4_TENDENCIA_MAX_DE = 0.25                     # H4 «sin tendencia»: |media| <= 0.25 desviaciones estándar de la tendencia
# H5: un grupo cumple si el IC95 de su media es < 0 y el IC95 de su sobrerrepresentación en el peor quintil (peso del grupo
# en el peor quintil / su peso en la lista nominal) queda sobre 1. En la versión sin tendencia se exige además una caída
# real (IC95 del cambio ajustado < 0). Sustituye al umbral fijo de 1.5 de la primera versión, que no tenía referencia,
# no medía la incertidumbre y separaba grupos cuyos intervalos se traslapan. El resultado con 1.5 se sigue reportando.
H5_SOBRERREPRESENTACION_ORIGINAL = 1.5


# ---------------------------------------------------------------- Utilidades
def leer_json(ruta: Path) -> dict:
    """Las fichas escritas en Windows pueden estar en cp1252 (guardar_modelo usa la codificación del sistema)."""
    b = ruta.read_bytes()
    try:
        return json.loads(b.decode("utf-8"))
    except UnicodeDecodeError:
        return json.loads(b.decode("cp1252"))


def pond(v, w) -> float:
    return float(np.average(np.asarray(v, dtype=float), weights=w))


def guardar(obj, nombre: str) -> None:
    if PRUEBA:
        return
    ruta = DIR_SALIDA / nombre
    if isinstance(obj, pd.DataFrame):
        if nombre.endswith(".gz"):
            obj.to_csv(ruta, index=False, compression="gzip", encoding="utf-8")
        else:
            obj.to_csv(ruta, index=False, encoding="utf-8")
    elif isinstance(obj, str):
        ruta.write_text(obj, encoding="utf-8")
    else:
        ruta.write_text(json.dumps(obj, indent=2, ensure_ascii=False, default=_json), encoding="utf-8")


def _json(o):
    if isinstance(o, (np.integer,)):
        return int(o)
    if isinstance(o, (np.floating,)):
        return None if np.isnan(o) else float(o)
    if isinstance(o, (np.bool_,)):
        return bool(o)
    raise TypeError(type(o))


def columnas_contexto() -> list[str]:
    """Lista blanca de la fase 3, §6.6: 29 indicadores del ECEG, 2 de pobreza, log LN y crecimiento (+ tipo de sección)."""
    dic = pd.read_csv(RES / "fase3" / "tablas" / "diccionario_tabla_analitica.csv")
    eceg = dic.loc[dic.origen == "ECEG 2020", "columna"].tolist()
    assert len(eceg) == 29, f"se esperaban 29 indicadores del ECEG y hay {len(eceg)}"
    return eceg + CONTEXTO_EXTRA


# ---------------------------------------------------------------- Insumos
def cargar_insumos():
    T = tabla()
    X = cargar_entrada("forma_sin_nivel")
    part = pd.read_csv(MODELOS / MODELO_BASE / "particiones.csv.gz").set_index("sid")
    estab = pd.read_csv(DIR_ENSAMBLE / "indice_estabilidad.csv.gz").set_index("sid")
    ficha = leer_json(MODELOS / MODELO_BASE / "ficha.json")
    for nombre, obj in (("matriz forma_sin_nivel", X), ("particiones del K-means", part), ("índice de estabilidad", estab)):
        assert obj.index.equals(T.index), f"{nombre}: las secciones (sid y orden) no coinciden con la tabla analítica"
    assert ficha["k_elegido"] == K_BASE, f"la ficha dice k_elegido={ficha['k_elegido']}, no {K_BASE}"
    return T, X, part, estab, ficha


def leer_entregas(T: pd.DataFrame) -> dict[str, dict]:
    """Todas las entregas de resultados/fase4/modelos/ (ficha, métricas y particiones k4..k7)."""
    out = {}
    for f in sorted(MODELOS.glob("*/ficha.json")):
        d = f.parent
        p = pd.read_csv(d / "particiones.csv.gz", usecols=lambda c: c == "sid" or c in {"k4", "k5", "k6", "k7"}).set_index("sid")
        assert p.index.equals(T.index), f"{d.name}: las secciones no coinciden con la tabla analítica"
        out[d.name] = {"ficha": leer_json(f), "metricas": pd.read_csv(d / "metricas.csv"), "particiones": p}
    return out


# ---------------------------------------------------------------- Robustez
def frontera_kmeans(X: np.ndarray, y: np.ndarray):
    """Centroides = medias de cada grupo; razón d1/d2 (distancia al grupo más cercano / al segundo más cercano)."""
    grupos = np.unique(y)
    C = np.vstack([X[y == g].mean(axis=0) for g in grupos])
    D = np.sqrt(((X[:, None, :] - C[None, :, :]) ** 2).sum(axis=2))
    orden = np.sort(D, axis=1)
    acuerdo = float((grupos[D.argmin(axis=1)] == y).mean())
    return C, orden[:, 0] / orden[:, 1], acuerdo


def construir_tabla(T, X, part, estab, razon) -> pd.DataFrame:
    df = T[ID_COLS].copy()                                      # el índice es `sid`; se escribe como columna
    df["grupo_k7"] = part[f"k{K_BASE}"].astype(int).to_numpy()
    df["grupo_k6_sensibilidad"] = part[f"k{K_SENS}"].astype(int).to_numpy()
    for c in X.columns:                                         # z_vaiven, z_tendencia, ... (ya traen el prefijo)
        df[c] = X[c].to_numpy()
    for c in FORMA_COLS + ["n_imputadas"] + R_COLS + RC_COLS:
        df[c] = T[c].to_numpy()
    df["estabilidad_ensamble"] = estab[f"estabilidad_k{K_BASE}"].to_numpy()
    df["margen_ensamble"] = estab[f"margen_k{K_BASE}"].to_numpy()
    df["razon_d1_d2"] = razon
    df["frontera_kmeans"] = razon >= RAZON_FRONTERA
    df["estable_ensamble"] = df["estabilidad_ensamble"] >= UMBRAL_NUCLEO
    km_ok, en_ok = ~df["frontera_kmeans"], df["estable_ensamble"]
    df["clasificacion_robustez"] = np.select(
        [km_ok & en_ok, km_ok & ~en_ok, ~km_ok & en_ok],
        ["Núcleo", "Estable solo en K-means", "Estable solo en el ensamble"], default="Frontera")
    return df


def resumen_robustez(df: pd.DataFrame, acuerdo: float) -> dict:
    ln = df["LN_2024"].to_numpy(float)
    cat = df["clasificacion_robustez"]
    sens = {}
    for u in UMBRALES_NUCLEO:
        m = (df["estabilidad_ensamble"] >= u).to_numpy()
        sens[f"{u:.2f}"] = {"pct_secciones": round(float(m.mean() * 100), 2), "pct_LN": round(float(ln[m].sum() / ln.sum() * 100), 2)}
    pct_front = float(ln[df["frontera_kmeans"].to_numpy()].sum() / ln.sum() * 100)
    return {
        "umbral_estable_ensamble": UMBRAL_NUCLEO, "razon_frontera_kmeans": RAZON_FRONTERA,
        "pct_secciones": (cat.value_counts(normalize=True) * 100).round(2).to_dict(),
        "pct_LN": (df.groupby(cat)["LN_2024"].sum() / ln.sum() * 100).round(2).to_dict(),
        "sensibilidad_umbral_ensamble": sens,
        "pct_LN_frontera_kmeans": round(pct_front, 2), "pct_LN_frontera_kmeans_ficha": FRONTERA_FICHA[K_BASE],
        "acuerdo_centroide_mas_cercano_vs_etiqueta": round(acuerdo, 5),
    }


# ---------------------------------------------------------------- Despliegue (N1-N4)
def perfiles(df: pd.DataFrame) -> pd.DataFrame:
    ln = df["LN_2024"].to_numpy(float)
    cols = [c for c in df.columns if c.startswith("z_")] + FORMA_COLS + ["estabilidad_ensamble", "razon_d1_d2"]
    filas = []
    for g, pos in df.groupby("grupo_k7").indices.items():
        sub, w = df.iloc[pos], ln[pos]
        fila = {"grupo_k7": int(g), "secciones": len(pos), "pct_secciones": round(len(pos) / len(df) * 100, 2),
                "pct_LN": round(float(w.sum() / ln.sum() * 100), 2),
                "pct_nucleo_LN": round(pond(sub["clasificacion_robustez"] == "Núcleo", w) * 100, 2),
                "pct_frontera_kmeans_LN": round(pond(sub["frontera_kmeans"], w) * 100, 2),
                "pct_secciones_imputadas": round(float((sub["n_imputadas"] > 0).mean() * 100), 2)}
        fila.update({c: round(pond(sub[c], w), 4) for c in cols})
        filas.append(fila)
    return pd.DataFrame(filas).sort_values("grupo_k7")


def curvas_medias(df: pd.DataFrame) -> pd.DataFrame:
    ln = df["LN_2024"].to_numpy(float)
    filas = []
    for g, pos in df.groupby("grupo_k7").indices.items():
        fila = {"grupo_k7": int(g), "pct_LN": round(float(ln[pos].sum() / ln.sum() * 100), 2)}
        fila.update({c: round(pond(df.iloc[pos][c], ln[pos]), 3) for c in R_COLS + RC_COLS})
        filas.append(fila)
    return pd.DataFrame(filas).sort_values("grupo_k7")


def contexto_por_grupo(df: pd.DataFrame, T: pd.DataFrame) -> pd.DataFrame:
    """Medias del contexto ponderadas por lista nominal y composición por tipo de sección (M4)."""
    ln = df["LN_2024"].to_numpy(float)
    ctx = columnas_contexto()
    filas = []
    for g, pos in df.groupby("grupo_k7").indices.items():
        sub, w = T.iloc[pos], ln[pos]
        fila = {"grupo_k7": int(g)}
        fila.update({c: round(pond(sub[c].astype("float64"), w), 4) for c in ctx})
        for tipo in sorted(T["tipo_seccion"].unique()):
            fila[f"pct_LN_{tipo}"] = round(pond(sub["tipo_seccion"] == tipo, w) * 100, 2)
        filas.append(fila)
    return pd.DataFrame(filas).sort_values("grupo_k7")


def distribucion_entidad(df: pd.DataFrame) -> pd.DataFrame:
    """% de la lista nominal de cada grupo que está en cada entidad."""
    t = df.groupby(["grupo_k7", "entidad"])["LN_2024"].sum().unstack(fill_value=0)
    return (t.div(t.sum(axis=1), axis=0) * 100).round(2).rename(columns=lambda e: f"entidad_{int(e):02d}").reset_index()


def composicion_municipal(df: pd.DataFrame) -> pd.DataFrame:
    """Base del mapa municipal (N4): % de la lista nominal de cada municipio en cada grupo."""
    t = df.groupby(["mun_ine", "grupo_k7"])["LN_2024"].sum().unstack(fill_value=0)
    total = t.sum(axis=1)
    pct = (t.div(total, axis=0) * 100).round(2)
    out = pct.rename(columns=lambda g: f"pct_LN_grupo_{int(g)}")
    out.insert(0, "LN_2024", total)
    out.insert(1, "grupo_dominante", t.idxmax(axis=1).astype(int))
    out.insert(2, "pct_dominante", pct.max(axis=1))
    out["pct_LN_nucleo"] = (df.assign(_n=(df["clasificacion_robustez"] == "Núcleo") * df["LN_2024"])
                            .groupby("mun_ine")["_n"].sum() / total * 100).round(2)
    return out.reset_index()


# ---------------------------------------------------------------- T6
def evaluar_t6(T: pd.DataFrame, y: np.ndarray) -> tuple[dict, str, pd.DataFrame]:
    ctx = columnas_contexto()
    X = pd.concat([T[ctx].astype("float64"), pd.get_dummies(T["tipo_seccion"], prefix="tipo", dtype=float)], axis=1)
    grupos = T["entidad"].to_numpy()
    k = int(y.max()) + 1
    mayoritaria = float(np.bincount(y).max() / len(y))
    oof, folds = np.empty(len(y), dtype=int), []
    for tr, te in GroupKFold(n_splits=5).split(X, y, groups=grupos):
        clf = DecisionTreeClassifier(**ARBOL).fit(X.iloc[tr], y[tr])
        oof[te] = clf.predict(X.iloc[te])
        folds.append(balanced_accuracy_score(y[te], oof[te]))
    bal = float(np.mean(folds))
    final = DecisionTreeClassifier(**ARBOL).fit(X, y)                  # mismo árbol que se evaluó
    imp = pd.Series(final.feature_importances_, index=X.columns).sort_values(ascending=False).head(10)
    recall = pd.DataFrame(confusion_matrix(y, oof, labels=range(k), normalize="true"),
                          index=[f"grupo_{g}" for g in range(k)], columns=[f"pred_{g}" for g in range(k)]).round(3)
    umbral_lit, umbral_bal = mayoritaria + MARGEN_T6, 1 / k + MARGEN_T6
    res = {
        "n_variables_contexto": int(X.shape[1]), "variables": list(X.columns),
        "parametros_arbol": ARBOL, "validacion": "GroupKFold(5) agrupado por entidad",
        "exactitud_balanceada_cv": round(bal, 4), "exactitud_balanceada_por_fold": [round(float(f), 4) for f in folds],
        "desviacion_entre_folds": round(float(np.std(folds)), 4),
        "clase_mayoritaria": round(mayoritaria, 4), "azar_balanceado_1_sobre_k": round(1 / k, 4),
        "umbral_T6_texto_fase1_mayoritaria_mas_10pp": round(umbral_lit, 4), "T6_cumple_texto_fase1": bool(bal >= umbral_lit),
        "umbral_T6_balanceado_1_sobre_k_mas_10pp": round(umbral_bal, 4), "T6_cumple_balanceado": bool(bal >= umbral_bal),
        "top_variables": imp.round(4).to_dict(),
        "recall_por_grupo_fuera_de_muestra": {f"grupo_{g}": float(recall.iloc[g, g]) for g in range(k)},
    }
    return res, export_text(final, feature_names=list(X.columns), max_depth=4), recall.reset_index(names="grupo")


# ---------------------------------------------------------------- Sensibilidad sin imputar
def sensibilidad_sin_imputar(T, X, y, ficha, k: int, n_init: int) -> tuple[dict, pd.DataFrame]:
    """Repite el K-means (mismos parámetros que la ficha) solo en las secciones sin celdas imputadas."""
    p = ficha["parametros"]
    sin = (T["n_imputadas"].to_numpy() == 0)
    assert int(sin.sum()) == SECCIONES_SIN_IMPUTAR, f"se esperaban {SECCIONES_SIN_IMPUTAR:,} secciones sin imputar y hay {int(sin.sum()):,}"
    Xa, ln = X.to_numpy(), T["LN_2024"].to_numpy(float)

    def km(Xm, semilla):
        return KMeans(n_clusters=k, init=p["init"], n_init=n_init, max_iter=p["max_iter"], tol=p["tol"],
                      algorithm=p["algorithm"], random_state=semilla).fit(Xm)

    ref = km(Xa, SEMILLA)                                              # ¿la entrega se reproduce con los parámetros de la ficha?
    a, b = km(Xa[sin], SEMILLA), km(Xa[sin], SEMILLA + 1)
    C_all = np.vstack([Xa[y == g].mean(axis=0) for g in range(k)])
    dist = np.sqrt(((C_all[:, None, :] - a.cluster_centers_[None, :, :]) ** 2).sum(axis=2))
    fila_g, col_j = linear_sum_assignment(dist)                        # empareja grupos entrega <-> grupos sin imputar
    inv = np.empty(k, dtype=int)
    inv[col_j] = fila_g
    mapeada = inv[a.labels_]
    yo, lno = y[sin], ln[sin]
    ari, piso = adjusted_rand_score(yo, a.labels_), adjusted_rand_score(a.labels_, b.labels_)
    grupos = []
    for g in range(k):
        m_ent, m_ref = yo == g, mapeada == g
        grupos.append({
            "grupo": g, "desplazamiento_centroide_DE": round(float(dist[g, col_j[g]]), 4),
            "pct_secciones_que_conservan_grupo": round(float((mapeada[m_ent] == g).mean() * 100), 2),
            "pct_LN_total": round(float(ln[y == g].sum() / ln.sum() * 100), 2),
            "pct_LN_sin_imputar_entrega": round(float(lno[m_ent].sum() / lno.sum() * 100), 2),
            "pct_LN_sin_imputar_refit": round(float(lno[m_ref].sum() / lno.sum() * 100), 2),
            "pct_secciones_del_grupo_imputadas": round(float((~sin[y == g]).mean() * 100), 2)})
    res = {"k": k, "n_init": n_init, "secciones_totales": int(len(T)), "secciones_sin_imputar": int(sin.sum()),
           "secciones_con_imputacion": int((~sin).sum()),
           "ARI_entrega_vs_refit_completo": round(adjusted_rand_score(y, ref.labels_), 4),
           "ARI_entrega_vs_refit_sin_imputar": round(float(ari), 4),
           "ARI_piso_de_ruido_dos_semillas_sin_imputar": round(float(piso), 4),
           "desplazamiento_maximo_centroide_DE": round(float(dist[fila_g, col_j].max()), 4)}
    return res, pd.DataFrame(grupos)


# ---------------------------------------------------------------- Hipótesis H1, H4, H5
def estabilidad_por_grupo(part: pd.DataFrame, y: np.ndarray, k: int) -> np.ndarray:
    """Jaccard medio (sobre las réplicas bootstrap) de cada grupo con su mejor réplica (Hennig, 2007)."""
    cols = [c for c in part.columns if c.startswith(f"boot_k{k}_r")]
    jac = []
    for c in cols:
        b = part[c].to_numpy()
        m = b >= 0
        kb = int(b.max()) + 1
        M = np.bincount(y[m] * kb + b[m], minlength=k * kb).reshape(k, kb).astype(float)
        J = M / (M.sum(axis=1)[:, None] + M.sum(axis=0)[None, :] - M)
        jac.append(np.nan_to_num(J).max(axis=1))
    return np.mean(jac, axis=0)


def boot_h5(v, g, ln, mun, k, n_boot, rng) -> tuple[np.ndarray, np.ndarray]:
    """Por remuestreo de municipios (respeta la dependencia espacial, como T2): media ponderada por grupo y
    sobrerrepresentación de cada grupo en el peor quintil de v. El quintil se recalcula en cada réplica con los pesos de
    multiplicidad de las secciones. Usa un solo sorteo por réplica, así que las medias no cambian respecto a la versión
    que solo calculaba medias."""
    _, mid = np.unique(mun, return_inverse=True)
    M = int(mid.max()) + 1
    orden = np.argsort(v, kind="stable")
    medias, sobre = np.empty((n_boot, k)), np.empty((n_boot, k))
    for i in range(n_boot):
        mult = np.bincount(rng.integers(0, M, M), minlength=M)[mid]
        w = mult * ln
        acum = np.cumsum(mult[orden])
        corte = v[orden][np.searchsorted(acum, 0.2 * acum[-1])]
        q = v <= corte
        with np.errstate(invalid="ignore", divide="ignore"):
            peso = np.bincount(g, weights=w, minlength=k)
            medias[i] = np.bincount(g, weights=w * v, minlength=k) / peso
            peso_q = np.bincount(g[q], weights=w[q], minlength=k)
            sobre[i] = (peso_q / peso_q.sum()) / (peso / peso.sum())
    return medias, sobre


def evaluar_hipotesis(T, df, part, y, k) -> tuple[dict, pd.DataFrame]:
    ln = df["LN_2024"].to_numpy(float)
    jac = estabilidad_por_grupo(part, y, k)
    p25, p75 = np.percentile(T["nivel"], [25, 75])
    mediana_vol, sd_tend = float(T["volatilidad"].median()), float(T["tendencia"].std())
    filas = []
    for g in range(k):
        s = T[y == g]
        estable = bool(jac[g] >= JACCARD_ESTABLE)
        filas.append({"grupo": g, "jaccard_medio": round(float(jac[g]), 3), "estable": estable,
                      "mediana_nivel": round(float(s["nivel"].median()), 3), "mediana_volatilidad": round(float(s["volatilidad"].median()), 3),
                      "media_tendencia": round(float(s["tendencia"].mean()), 3),
                      "H1_candidato": bool(estable and s["nivel"].median() >= p75 and s["volatilidad"].median() <= mediana_vol),
                      "H4_candidato": bool(estable and s["nivel"].median() <= p25 and abs(s["tendencia"].mean()) <= H4_TENDENCIA_MAX_DE * sd_tend)})
    tab = pd.DataFrame(filas)
    # H5 sobre las secciones sin imputar: el nivel 2009-2015 de las imputadas es contrafactual (fase 3, §2.1)
    obs = (T["n_imputadas"].to_numpy() == 0)
    yo, lo = y[obs], ln[obs]
    cambio = T["cambio_ajustado"].to_numpy(float)[obs]
    tend = T["tendencia"].to_numpy(float)[obs]
    b1, b0 = np.polyfit(tend, cambio, 1)
    resid = cambio - (b0 + b1 * tend)
    rng = np.random.default_rng(SEMILLA)
    mun = T["mun_ine"].to_numpy()[obs]
    
    caida_real = None
    for nombre, v in (("cambio_ajustado", cambio), ("residuo_sin_tendencia", resid)):
        quintil = v <= np.percentile(v, 20)
        punto = np.array([np.average(v[yo == g], weights=lo[yo == g]) for g in range(k)])
        bt, bs = boot_h5(v, yo, lo, mun, k, N_BOOT, rng)
        lo_ci, hi_ci = np.nanpercentile(bt, [2.5, 97.5], axis=0)
        s_lo, s_hi = np.nanpercentile(bs, [2.5, 97.5], axis=0)
        q = (lo[quintil & (yo == g)].sum() / lo[quintil].sum() for g in range(k))
        peso = (lo[yo == g].sum() / lo.sum() for g in range(k))
        sobre = np.array([a / b for a, b in zip(q, peso)])
        tab[f"{nombre}_media"], tab[f"{nombre}_ic95_inf"], tab[f"{nombre}_ic95_sup"] = punto.round(3), lo_ci.round(3), hi_ci.round(3)
        tab[f"{nombre}_sobrerrepresentacion_peor_quintil"] = sobre.round(3)
        tab[f"{nombre}_sobrerrepresentacion_ic95_inf"] = s_lo.round(3)
        tab[f"{nombre}_sobrerrepresentacion_ic95_sup"] = s_hi.round(3)
        candidato = (hi_ci < 0) & (s_lo > 1)
        if nombre == "cambio_ajustado":
            caida_real = hi_ci < 0
        else:                                   # más allá de la tendencia, pero solo en grupos cuya participación cayó
            candidato = candidato & caida_real
        tab[f"H5_candidato_{nombre}"] = candidato
        tab[f"H5_candidato_{nombre}_umbral_original"] = (hi_ci < 0) & (sobre >= H5_SOBRERREPRESENTACION_ORIGINAL)
    # H3 (jóvenes ausentes) sobre los grupos, con la misma prueba que H5: IC95 de la brecha joven media < 0 e IC95 de la
    # sobrerrepresentación en su peor quintil > 1. La brecha es la de 18-34 menos 55-74 años relativa a la nacional
    # (negativa = los jóvenes se rezagan más que en el país); solo usa elecciones observadas, así que se evalúan todas
    # las secciones salvo la de brecha imputada. Generador propio para no alterar los intervalos de H5.
    okb = ~T["brecha_imputada"].to_numpy().astype(bool)
    vb, yb, lb = T["brecha_joven"].to_numpy(float)[okb], y[okb], ln[okb]
    bt, bs = boot_h5(vb, yb, lb, T["mun_ine"].to_numpy()[okb], k, N_BOOT, np.random.default_rng(SEMILLA))
    lo_b, hi_b = np.nanpercentile(bt, [2.5, 97.5], axis=0)
    s_lo_b, s_hi_b = np.nanpercentile(bs, [2.5, 97.5], axis=0)
    q_b = vb <= np.percentile(vb, 20)
    tab["brecha_joven_media"] = np.array([np.average(vb[yb == g], weights=lb[yb == g]) for g in range(k)]).round(3)
    tab["brecha_joven_ic95_inf"], tab["brecha_joven_ic95_sup"] = lo_b.round(3), hi_b.round(3)
    tab["brecha_joven_sobrerrepresentacion_peor_quintil"] = np.array(
        [(lb[q_b & (yb == g)].sum() / lb[q_b].sum()) / (lb[yb == g].sum() / lb.sum()) for g in range(k)]).round(3)
    tab["brecha_joven_sobrerrepresentacion_ic95_inf"], tab["brecha_joven_sobrerrepresentacion_ic95_sup"] = s_lo_b.round(3), s_hi_b.round(3)
    tab["H3_candidato"] = (hi_b < 0) & (s_lo_b > 1)
    res = {
        "operacionalizacion (propuesta)": {"grupo_estable": f"Jaccard medio >= {JACCARD_ESTABLE}",
                                           "H1": "estable, mediana de nivel >= P75 y mediana de volatilidad <= mediana",
                                           "H4": f"estable, mediana de nivel <= P25 y |media de tendencia| <= {H4_TENDENCIA_MAX_DE} DE",
                                           "H5": "IC95 de la media < 0 e IC95 de la sobrerrepresentación en el peor quintil de la misma "
                                                 "variable > 1; en la versión sin tendencia, además IC95 del cambio ajustado < 0 (caída real)",
                                           "H5_umbral_original": f"IC95 de la media < 0 y sobrerrepresentación puntual >= {H5_SOBRERREPRESENTACION_ORIGINAL}",
                                           "H3": "IC95 de la brecha joven media < 0 e IC95 de la sobrerrepresentación en su peor quintil > 1 "
                                                 "(misma prueba que H5)"},
        "umbrales_H1_H4": {"nivel_P25": round(float(p25), 3), "nivel_P75": round(float(p75), 3), "volatilidad_mediana": round(mediana_vol, 3),
                   "tendencia_DE": round(sd_tend, 3), "H4_tendencia_maxima_abs": round(H4_TENDENCIA_MAX_DE * sd_tend, 3)},
        "H1_se_sostiene": bool(tab["H1_candidato"].any()), "H1_grupos": tab.loc[tab["H1_candidato"], "grupo"].tolist(),
        "H4_se_sostiene": bool(tab["H4_candidato"].any()), "H4_grupos": tab.loc[tab["H4_candidato"], "grupo"].tolist(),
        "H5_se_sostiene_cambio_ajustado": bool(tab["H5_candidato_cambio_ajustado"].any()),
        "H5_grupos_cambio_ajustado": tab.loc[tab["H5_candidato_cambio_ajustado"], "grupo"].tolist(),
        "H5_se_sostiene_sin_tendencia": bool(tab["H5_candidato_residuo_sin_tendencia"].any()),
        "H5_grupos_sin_tendencia": tab.loc[tab["H5_candidato_residuo_sin_tendencia"], "grupo"].tolist(),
        "H5_grupos_cambio_ajustado_umbral_original": tab.loc[tab["H5_candidato_cambio_ajustado_umbral_original"], "grupo"].tolist(),
        "H5_grupos_sin_tendencia_umbral_original": tab.loc[tab["H5_candidato_residuo_sin_tendencia_umbral_original"], "grupo"].tolist(),
        "H3_se_sostiene_en_grupos": bool(tab["H3_candidato"].any()), "H3_grupos": tab.loc[tab["H3_candidato"], "grupo"].tolist(),
        "H3_secciones_evaluadas": int(okb.sum()),
        "nota_H3": "La persistencia de la brecha joven (fase 3, r = 0.54) ya sostiene H3 como rasgo. Aquí se prueba si se concentra "
                   "en algún grupo. Los efectos son pequeños frente a la brecha nacional (unos −22 pp): ver brecha_joven_media.",
        "H5_secciones_evaluadas": int(obs.sum()), "H5_correlacion_cambio_vs_tendencia": round(float(np.corrcoef(cambio, tend)[0, 1]), 3),
        "nota_H5": "cambio_ajustado correlaciona con la tendencia (fase 3, §3.1) y la tendencia entra al agrupamiento: la versión "
                   "sin_tendencia prueba si el deterioro se concentra más allá de lo que la tendencia ya implica, y solo cuenta "
                   "grupos cuya participación cayó (un grupo que sube menos de lo que su tendencia implica no se deteriora).",
    }
    return res, tab


# ---------------------------------------------------------------- Umbrales v1 / vigentes y T7
def umbrales_v1_vs_vigentes(entregas: dict[str, dict]) -> pd.DataFrame:
    """Fase 1, §3.3 (regla 3): el único umbral que cambió es T3 (v1: 32 entidades; v3: k regiones)."""
    filas = []
    fuentes = {n: e["metricas"] for n, e in entregas.items()}
    ens = DIR_ENSAMBLE / "metricas.csv"
    if ens.exists():
        fuentes["ensamble_coasociacion"] = pd.read_csv(ens)
    for nombre, m in fuentes.items():
        k_el = entregas[nombre]["ficha"].get("k_elegido") if nombre in entregas else None
        for _, r in m.iterrows():
            t3 = lambda ref: all(r[f"T3_R2_{a}"] > max(r[f"T3_R2_{a}_azar"], r[f"T3_R2_{a}_{ref}"]) for a in (2021, 2024))  # noqa: E731
            v1, v3 = t3("ref_32_entidades"), t3("regiones")
            otros = [bool(r.get(c, False)) for c in ("T1_cumple", "T2_cumple", "T4_cumple", "T5_cumple")]
            filas.append({"modelo": nombre, "k": int(r["k"]), "k_elegido": k_el,
                          "T1": otros[0], "T2": otros[1], "T4": otros[2], "T5": otros[3],
                          "T3_v1_32_entidades": v1, "T3_v3_regiones": v3,
                          "T3_v3_coincide_con_metricas": bool(v3 == bool(r.get("T3_cumple", v3))),
                          "cumple_todo_v1": all(otros) and v1, "cumple_todo_vigentes": all(otros) and v3})
    out = pd.DataFrame(filas)
    out["k_elegido"] = out["k_elegido"].astype("Int64")
    return out


def concordancia_t7(entregas: dict[str, dict]) -> tuple[pd.DataFrame, dict]:
    nombres, filas = list(entregas), []
    for k in (4, 5, 6, 7):
        for i, a in enumerate(nombres):
            for b in nombres[i + 1:]:
                filas.append({"k": k, "modelo_a": a, "modelo_b": b,
                              "ARI": round(adjusted_rand_score(entregas[a]["particiones"][f"k{k}"], entregas[b]["particiones"][f"k{k}"]), 4)})
    df = pd.DataFrame(filas)
    por_k = {int(k): {"ARI_medio": round(float(g["ARI"].mean()), 4), "ARI_minimo": float(g["ARI"].min()), "ARI_maximo": float(g["ARI"].max()),
                      "pct_pares_menor_0_3": round(float((g["ARI"] < 0.3).mean() * 100), 1)} for k, g in df.groupby("k")}
    return df, por_k


# ---------------------------------------------------------------- Programa
def main() -> None:
    if not PRUEBA:
        DIR_SALIDA.mkdir(parents=True, exist_ok=True)
    n_init_sens = 3 if PRUEBA else None
    print("1. Cargando insumos (fase 3, K-means base, índice de estabilidad del ensamble)...", flush=True)
    T, X, part, estab, ficha = cargar_insumos()
    y = part[f"k{K_BASE}"].astype(int).to_numpy()
    y6 = part[f"k{K_SENS}"].astype(int).to_numpy()

    print("2. Tipología final y capa de robustez (núcleo / frontera)...", flush=True)
    C, razon, acuerdo = frontera_kmeans(X.to_numpy(), y)
    df = construir_tabla(T, X, part, estab, razon)
    robustez = resumen_robustez(df, acuerdo)
    if abs(robustez["pct_LN_frontera_kmeans"] - FRONTERA_FICHA[K_BASE]) > 1.0:
        print(f"   AVISO: la frontera calculada ({robustez['pct_LN_frontera_kmeans']}% de la LN) no coincide con la ficha "
              f"({FRONTERA_FICHA[K_BASE]}%): revisar la definición de d1/d2.", flush=True)
    guardar(df.reset_index(), "tipologia_final_secciones.csv.gz")

    print("3. Perfiles, curvas medias, contexto y composición municipal...", flush=True)
    perf = perfiles(df)
    guardar(perf, "perfiles_k7.csv")
    guardar(curvas_medias(df), "curvas_medias_k7.csv")
    guardar(contexto_por_grupo(df, T), "contexto_k7.csv")
    guardar(distribucion_entidad(df), "distribucion_entidad_k7.csv")
    guardar(composicion_municipal(df), "composicion_municipal_k7.csv")

    print("4. T6: árbol CART con validación cruzada por entidad...", flush=True)
    t6, reglas, recall = evaluar_t6(T, y)
    guardar(reglas, "reglas_arbol_t6.txt")
    guardar(recall, "t6_recall_por_grupo.csv")

    print("5. Sensibilidad en las secciones sin imputar (k=7 y k=6)...", flush=True)
    sens7, sens_grupos = sensibilidad_sin_imputar(T, X, y, ficha, K_BASE, n_init_sens or ficha["parametros"]["n_init"])
    sens6, _ = sensibilidad_sin_imputar(T, X, y6, ficha, K_SENS, n_init_sens or ficha["parametros"]["n_init"])
    guardar(sens_grupos, "sensibilidad_sin_imputar_grupos_k7.csv")

    print("6. Hipótesis H1, H4 y H5...", flush=True)
    hip, hip_tab = evaluar_hipotesis(T, df, part, y, K_BASE)
    guardar(hip_tab, "hipotesis_por_grupo_k7.csv")

    print("7. Umbrales v1 frente a vigentes y T7...", flush=True)
    entregas = leer_entregas(T)
    umbrales = umbrales_v1_vs_vigentes(entregas)
    guardar(umbrales, "umbrales_v1_vs_vigentes.csv")
    t7_df, t7 = concordancia_t7(entregas)
    guardar(t7_df, "t7_concordancia_pares.csv")

    mb = entregas[MODELO_BASE]["metricas"].set_index("k").loc[K_BASE]
    resumen = {
        "tipologia_base": {"modelo": MODELO_BASE, "autor": ficha["autor"], "k_elegido": K_BASE, "k_sensibilidad": K_SENS,
                           "T1_silueta": float(mb["silueta_propio"]), "T1_p95_nulo": float(mb["T1_silueta_nulo_p95"]),
                           "T2_ARI_medio": float(mb["T2_ARI_medio"]), "T4_min_pct_LN": float(mb["T4_min_pct_LN"]),
                           "T5_eta2_logLN": float(mb["T5_eta2_logLN"]), "T3_R2_medio": float(mb["T3_R2_medio"])},
        "robustez": robustez, "T6": t6, "sensibilidad_sin_imputar": {"k7": sens7, "k6": sens6},
        "hipotesis": hip, "T7_por_k": t7, "umbrales_v1_vs_vigentes_resumen": {
            "modelos_y_k": int(len(umbrales)),
            "T3_distinto_entre_v1_y_v3": int((umbrales["T3_v1_32_entidades"] != umbrales["T3_v3_regiones"]).sum()),
            "cumplen_todo_v1": int(umbrales["cumple_todo_v1"].sum()), "cumplen_todo_vigentes": int(umbrales["cumple_todo_vigentes"].sum()),
            "T3_recalculado_no_coincide_con_metricas": int((~umbrales["T3_v3_coincide_con_metricas"]).sum())},
        "prueba": PRUEBA}
    guardar(resumen, "resumen_evaluacion_fase5.json")

    print("\n--- PERFILES (k=7, ponderados por lista nominal) ---")
    print(perf[["grupo_k7", "secciones", "pct_LN", "pct_nucleo_LN", "pct_frontera_kmeans_LN", "nivel", "tendencia", "vaiven",
                "volatilidad", "cambio_ajustado"]].to_string(index=False))
    print("\n--- RESUMEN ---")
    print(json.dumps({k: v for k, v in resumen.items() if k != "T6"}, indent=1, ensure_ascii=False, default=_json))
    print("T6:", json.dumps({k: v for k, v in t6.items() if k not in ("variables", "top_variables")}, indent=1, ensure_ascii=False, default=_json))
    print("   variables mas usadas por el arbol:", t6["top_variables"])
    if PRUEBA:
        print("\n(--prueba: no se escribió nada; los números no son resultados)")
    else:
        print(f"\nResultados en {DIR_SALIDA}")


if __name__ == "__main__":
    main()
