# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "pyarrow", "scikit-learn"]
# ///
"""Árbol CART explicativo (fase 1, M3) y criterio T6, para cualquier partición de la fase 4.

Pregunta de negocio 3: ¿qué características demográficas y territoriales distinguen a cada tipo? El árbol predice el
grupo de cada sección con variables de CONTEXTO (no con las variables con que se formaron los grupos) y se limita a
profundidad 4 para que sus reglas se puedan leer.

Uso (desde la raíz del repo):
    uv run src/fase4/arbol_cart.py                                   # ensamble v1, k=4
    uv run src/fase4/arbol_cart.py --particion resultados/fase4/modelos/k_means_forma_sin_nivel/particiones.csv.gz \
        --columna k7 --nombre k_means_forma_sin_nivel_k7
Escribe resultados/fase4/arbol/<nombre>/.

Diseño (fijado en la fase 1 §3.3 y la fase 3 §4.3 y §6.6)
  - Entradas: los 29 indicadores del ECEG 2020, % en pobreza extrema y % con ingreso inferior a la línea de pobreza
    (CONEVAL 2020), tipo de sección, log de la lista nominal 2024 y su crecimiento anual. Sin coordenadas ni entidad:
    el árbol memorizaría la geografía en lugar de explicarla.
  - T6: exactitud balanceada en validación cruzada AGRUPADA POR ENTIDAD (dejando fuera un estado a la vez: 32 pliegues),
    con profundidad ≤ 4. Cumple si supera a la clase mayoritaria en 10 puntos o más. Con exactitud balanceada, predecir
    siempre la clase mayoritaria da 1/k (25% con k=4), así que el umbral es 1/k + 0.10.
  - class_weight="balanced", coherente con la métrica: sin él, el árbol ignora los grupos chicos.
  - min_samples_leaf = 1% de las secciones, para que cada regla cubra un número de secciones con peso de estrategia.
  - Se reportan las profundidades 1 a 4 como apoyo; la del árbol final es 4 (el máximo permitido), salvo que una menor
    tenga la misma exactitud en la validación cruzada (diferencia < 1 punto), en cuyo caso se usa la menor, más legible.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from modelado import RES, SEMILLA, tabla  # noqa: E402

RAIZ = Path(__file__).resolve().parents[2]
ECEG = ["escolaridad_promedio", "pct_analfabeta", "pct_sin_escolaridad", "pct_lengua_indigena", "pct_nacio_otra_entidad",
        "pct_otra_entidad_2015", "pct_sin_derechohabiencia", "pct_imss", "pct_seguro_popular", "pct_piso_tierra",
        "pct_sin_drenaje", "pct_agua_fuera", "pct_sin_electricidad", "pct_refrigerador", "pct_lavadora", "pct_internet",
        "pct_computadora", "pct_celular", "pct_automovil", "pct_un_dormitorio", "ocupantes_por_vivienda", "tasa_pea",
        "pct_desocupada", "pct_60_mas", "pct_0_14", "pct_jefatura_femenina", "pct_afro", "pct_discapacidad",
        "log_poblacion"]
OTRAS = ["pct_pobreza_extrema", "pct_ingreso_inferior_lp", "log_LN_2024", "crecimiento_LN_anual_pct"]
PROFUNDIDADES = (1, 2, 3, 4)
UMBRAL_T6 = 0.10


def entradas(T: pd.DataFrame) -> pd.DataFrame:
    X = T[ECEG + OTRAS].astype(float).copy()
    for t in ("urbana", "mixta", "rural"):
        X[f"seccion_{t}"] = (T.tipo_seccion == t).astype(float)
    return X


def validar(X, y, grupos, profundidad, min_hoja):
    """Exactitud balanceada y exactitud simple en validación cruzada dejando fuera una entidad a la vez."""
    from sklearn.metrics import balanced_accuracy_score
    from sklearn.model_selection import LeaveOneGroupOut
    from sklearn.tree import DecisionTreeClassifier
    pred = np.empty_like(y)
    for tr, te in LeaveOneGroupOut().split(X, y, grupos):
        m = DecisionTreeClassifier(max_depth=profundidad, min_samples_leaf=min_hoja, class_weight="balanced",
                                   random_state=SEMILLA).fit(X[tr], y[tr])
        pred[te] = m.predict(X[te])
    por_entidad = pd.DataFrame({"g": grupos, "ok": pred == y}).groupby("g").ok.mean()
    return balanced_accuracy_score(y, pred), float((pred == y).mean()), pred, por_entidad


def hojas(modelo, nombres: list[str], y: np.ndarray, ln: np.ndarray, X: np.ndarray) -> pd.DataFrame:
    """Una fila por hoja: la regla completa, el grupo que predice, cuántas secciones y qué tan pura es."""
    t = modelo.tree_
    reglas = {0: []}
    for nodo in range(t.node_count):
        if t.children_left[nodo] != -1:
            f, u = nombres[t.feature[nodo]], t.threshold[nodo]
            reglas[t.children_left[nodo]] = reglas[nodo] + [f"{f} <= {u:.3g}"]
            reglas[t.children_right[nodo]] = reglas[nodo] + [f"{f} > {u:.3g}"]
    hoja = modelo.apply(X)
    filas = []
    for h in np.unique(hoja):
        en = hoja == h
        pred = int(modelo.classes_[t.value[h][0].argmax()])
        filas.append({"hoja": int(h), "grupo_predicho": pred, "secciones": int(en.sum()),
                      "pct_LN": round(ln[en].sum() / ln.sum() * 100, 2),
                      "pureza": round(float((y[en] == pred).mean()), 3),
                      "regla": " y ".join(reglas[h])})
    return pd.DataFrame(filas).sort_values(["grupo_predicho", "pct_LN"], ascending=[True, False])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--particion", default="resultados/fase4/ensamble_v1_julian/particiones.csv.gz")
    ap.add_argument("--columna", default="k4")
    ap.add_argument("--nombre", default="ensamble_v1_julian_k4")
    args = ap.parse_args()
    from sklearn.metrics import confusion_matrix
    from sklearn.tree import DecisionTreeClassifier, export_text

    T = tabla()
    p = pd.read_csv(RAIZ / args.particion, usecols=["sid", args.columna]).set_index("sid")[args.columna]
    assert p.index.equals(T.index), "la partición no está en el orden canónico de la tabla analítica"
    Xdf = entradas(T)
    X, y, grupos, ln = Xdf.to_numpy(), p.to_numpy().astype(int), T.entidad.to_numpy(), T.LN_2024.to_numpy(float)
    k = len(np.unique(y))
    min_hoja = int(round(0.01 * len(y)))
    base_bal, base_simple = 1 / k, float(pd.Series(y).value_counts(normalize=True).max())
    umbral = base_bal + UMBRAL_T6
    print(f"{args.nombre}: {len(y):,} secciones, k={k}, {X.shape[1]} variables; umbral T6 = {umbral:.3f}")

    filas, preds, entidades = [], {}, {}
    for d in PROFUNDIDADES:
        bal, simple, pred, por_ent = validar(X, y, grupos, d, min_hoja)
        preds[d], entidades[d] = pred, por_ent
        filas.append({"profundidad": d, "exactitud_balanceada_cv": round(bal, 4),
                      "base_balanceada_clase_mayoritaria": round(base_bal, 4), "umbral_T6": round(umbral, 4),
                      "T6_cumple": bool(bal >= umbral), "exactitud_simple_cv": round(simple, 4),
                      "base_simple_clase_mayoritaria": round(base_simple, 4),
                      "peor_entidad_exactitud": round(float(por_ent.min()), 4),
                      "mejor_entidad_exactitud": round(float(por_ent.max()), 4)})
        print(f"  profundidad {d}: exactitud balanceada {bal:.3f} (simple {simple:.3f})", flush=True)
    met = pd.DataFrame(filas)
    mejor = met.exactitud_balanceada_cv.max()
    d_final = int(met.loc[met.exactitud_balanceada_cv >= mejor - 0.01, "profundidad"].min())

    modelo = DecisionTreeClassifier(max_depth=d_final, min_samples_leaf=min_hoja, class_weight="balanced",
                                    random_state=SEMILLA).fit(X, y)
    nombres = list(Xdf.columns)
    carpeta = RES / "fase4" / "arbol" / args.nombre
    carpeta.mkdir(parents=True, exist_ok=True)
    met.to_csv(carpeta / "metricas.csv", index=False)
    (carpeta / "reglas.txt").write_text(export_text(modelo, feature_names=nombres, show_weights=False, decimals=3))
    hojas(modelo, nombres, y, ln, X).to_csv(carpeta / "hojas.csv", index=False)
    pd.Series(modelo.feature_importances_, index=nombres, name="importancia").sort_values(ascending=False).round(4) \
        .to_csv(carpeta / "importancias.csv")
    cm = pd.DataFrame(confusion_matrix(y, preds[d_final]), index=[f"real_{c}" for c in range(k)],
                      columns=[f"pred_{c}" for c in range(k)])
    cm.to_csv(carpeta / "confusion_cv.csv")
    entidades[d_final].rename("exactitud_cv").round(4).to_csv(carpeta / "exactitud_por_entidad.csv")
    fila = met.set_index("profundidad").loc[d_final]
    ficha = {"particion": args.particion, "columna": args.columna, "k": k, "variables": nombres,
             "profundidad_final": d_final, "min_samples_leaf": min_hoja, "class_weight": "balanced",
             "validacion": "LeaveOneGroupOut por entidad (32 pliegues)",
             "exactitud_balanceada_cv": float(fila.exactitud_balanceada_cv), "umbral_T6": round(umbral, 4),
             "T6_cumple": bool(fila.T6_cumple), "semilla": SEMILLA}
    (carpeta / "ficha.json").write_text(json.dumps(ficha, indent=1, ensure_ascii=False))
    print(met.to_string(index=False))
    print(f"profundidad final {d_final}; T6 {'cumple' if fila.T6_cumple else 'NO cumple'}; guardado en {carpeta}")


if __name__ == "__main__":
    main()
