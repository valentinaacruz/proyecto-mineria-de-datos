# /// script
# requires-python = ">=3.11"
# dependencies = ["pandas", "pyarrow", "numpy", "shapely", "scikit-learn"]
# ///
"""
Construye los datos que consume PULSO ELECTORAL a partir de los resultados del repositorio.

Fuentes (nada se inventa ni se re-estima, salvo el árbol de T6, que se re-ajusta con
los mismos parámetros y se verifica contra las reglas publicadas):

  * Resultados de la fase 5 en la rama del repositorio (por defecto origin/feat/evaluacion-despliegue):
      resultados/fase5/*.csv, *.json, *.txt  y  resultados/fase2/tablas/nacional_por_eleccion.csv
  * Archivos locales no versionados del repositorio (los genera src/fase2 y src/fase3):
      data/processed/secciones_2021.parquet     (polígonos de sección, EPSG:6372)
      data/processed/municipios_2021.parquet    (polígonos municipales, EPSG:6372)
      data/processed/cruce_municipios_ine_inegi.csv (nombres de municipio)
      data/processed/fase3/tabla_analitica.parquet  (contexto para el árbol)

Salidas en public/data/:
  resumen.json            todo lo agregado (perfiles, curvas, contexto, criterios, árbol…)
  secciones_geo.bin       x, y (Uint16) y grupo (Uint8) de las 60,934 secciones
  secciones_attr.bin      atributos por sección (ver «layout» en resumen.json)
  municipios.geojson      polígonos municipales proyectados y normalizados (se simplifican con mapshaper)

Uso:
  cd web && uv run datos/construir_datos.py          # --repo por defecto: la raíz del repositorio
"""
from __future__ import annotations

import argparse
import io
import json
import subprocess
from pathlib import Path

import numpy as np
import pandas as pd
import shapely
from sklearn.tree import DecisionTreeClassifier, export_text

AQUI = Path(__file__).resolve().parent
SALIDA = AQUI.parent / "public" / "data"
ANIOS = [2009, 2012, 2015, 2018, 2021, 2024]
K = 7

# Catálogo de entidades del INE (clave 01–32). Coincide con los nombres de los
# archivos de cartografía del repositorio (data/raw/cartografia/NN_NOMBRE.zip).
ENTIDADES = {
    1: ("Aguascalientes", "AGS"), 2: ("Baja California", "BC"), 3: ("Baja California Sur", "BCS"),
    4: ("Campeche", "CAMP"), 5: ("Coahuila", "COAH"), 6: ("Colima", "COL"), 7: ("Chiapas", "CHIS"),
    8: ("Chihuahua", "CHIH"), 9: ("Ciudad de México", "CDMX"), 10: ("Durango", "DGO"),
    11: ("Guanajuato", "GTO"), 12: ("Guerrero", "GRO"), 13: ("Hidalgo", "HGO"), 14: ("Jalisco", "JAL"),
    15: ("México", "MEX"), 16: ("Michoacán", "MICH"), 17: ("Morelos", "MOR"), 18: ("Nayarit", "NAY"),
    19: ("Nuevo León", "NL"), 20: ("Oaxaca", "OAX"), 21: ("Puebla", "PUE"), 22: ("Querétaro", "QRO"),
    23: ("Quintana Roo", "QROO"), 24: ("San Luis Potosí", "SLP"), 25: ("Sinaloa", "SIN"),
    26: ("Sonora", "SON"), 27: ("Tabasco", "TAB"), 28: ("Tamaulipas", "TAMPS"), 29: ("Tlaxcala", "TLAX"),
    30: ("Veracruz", "VER"), 31: ("Yucatán", "YUC"), 32: ("Zacatecas", "ZAC"),
}
ROBUSTEZ = ["Núcleo", "Estable solo en el ensamble", "Estable solo en K-means", "Frontera"]
TIPOS = ["urbana", "mixta", "rural"]


def git_show(repo: Path, rama: str, ruta: str) -> bytes:
    return subprocess.run(["git", "-C", str(repo), "show", f"{rama}:{ruta}"],
                          check=True, capture_output=True).stdout


def csv(repo, rama, ruta, **kw) -> pd.DataFrame:
    datos = git_show(repo, rama, ruta)
    if ruta.endswith(".gz"):
        return pd.read_csv(io.BytesIO(datos), compression="gzip", **kw)
    return pd.read_csv(io.BytesIO(datos), **kw)


def r(x, n=3):
    return None if x is None or (isinstance(x, float) and np.isnan(x)) else round(float(x), n)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", default=str(AQUI.parents[2]))  # raíz del repositorio (web/datos → ../..)
    ap.add_argument("--rama", default="origin/feat/evaluacion-despliegue")
    a = ap.parse_args()
    repo, rama = Path(a.repo).resolve(), a.rama
    SALIDA.mkdir(parents=True, exist_ok=True)
    commit = subprocess.run(["git", "-C", str(repo), "rev-parse", "--short", rama],
                            check=True, capture_output=True, text=True).stdout.strip()
    print(f"repo {repo} · rama {rama} @ {commit}")

    F5 = "resultados/fase5/"
    tip = csv(repo, rama, F5 + "tipologia_final_secciones.csv.gz").sort_values("sid").reset_index(drop=True)
    perf = csv(repo, rama, F5 + "perfiles_k7.csv")
    curv = csv(repo, rama, F5 + "curvas_medias_k7.csv")
    ctx = csv(repo, rama, F5 + "contexto_k7.csv")
    dist_ent = csv(repo, rama, F5 + "distribucion_entidad_k7.csv")
    comp = csv(repo, rama, F5 + "composicion_municipal_k7.csv")
    hip = csv(repo, rama, F5 + "hipotesis_por_grupo_k7.csv")
    recall = csv(repo, rama, F5 + "t6_recall_por_grupo.csv")
    t7 = csv(repo, rama, F5 + "t7_concordancia_pares.csv")
    umbr = csv(repo, rama, F5 + "umbrales_v1_vs_vigentes.csv")
    sinimp = csv(repo, rama, F5 + "sensibilidad_sin_imputar_grupos_k7.csv")
    res5 = json.loads(git_show(repo, rama, F5 + "resumen_evaluacion_fase5.json"))
    reglas_txt = git_show(repo, rama, F5 + "reglas_arbol_t6.txt").decode()
    nac = csv(repo, rama, "resultados/fase2/tablas/nacional_por_eleccion.csv")
    cascada = csv(repo, rama, "resultados/fase3/tablas/cascada_universo.csv")
    N = len(tip)
    assert N == 60934, N

    # ------------------------------------------------------------ geometría
    sec = pd.read_parquet(repo / "data/processed/secciones_2021.parquet")
    mun = pd.read_parquet(repo / "data/processed/municipios_2021.parquet")
    mun_geom = shapely.from_wkb(mun.geometry.values)
    minx, miny, maxx, maxy = shapely.total_bounds(mun_geom)
    span = max(maxx - minx, maxy - miny)
    W, H = (maxx - minx) / span, (maxy - miny) / span          # extensión normalizada (≤ 1)

    def norm_xy(x, y):
        return (x - minx) / span, (maxy - y) / span            # y hacia abajo, como en pantalla

    sec = sec.set_index("sid").loc[tip.sid]
    cen = shapely.centroid(shapely.from_wkb(sec.geometry.values))
    # punto dentro del polígono si el centroide cae fuera (secciones en forma de U)
    fuera = ~shapely.contains(shapely.from_wkb(sec.geometry.values), cen)
    cen[fuera] = shapely.point_on_surface(shapely.from_wkb(sec.geometry.values[fuera]))
    cx, cy = norm_xy(shapely.get_x(cen), shapely.get_y(cen))
    qx = np.round(cx / W * 65535).astype(np.uint16)
    qy = np.round(cy / H * 65535).astype(np.uint16)
    print(f"centroides: {fuera.sum()} secciones usan point_on_surface")

    # ------------------------------------------------------------ municipios
    nombres = pd.read_csv(repo / "data/processed/cruce_municipios_ine_inegi.csv")
    nom = dict(zip(nombres.mun_ine, nombres.nom_ine))
    comp = comp.sort_values("mun_ine").reset_index(drop=True)
    mun_idx = {m: i for i, m in enumerate(comp.mun_ine)}
    feats = []
    for (_, fila), g in zip(mun.iterrows(), mun_geom):
        mid = int(fila.ENTIDAD) * 1000 + int(fila.MUNICIPIO)
        if mid not in mun_idx:
            continue
        g2 = shapely.transform(g, lambda c: np.column_stack(norm_xy(c[:, 0], c[:, 1])))
        feats.append({"type": "Feature", "properties": {"i": mun_idx[mid], "e": int(fila.ENTIDAD)},
                      "geometry": json.loads(shapely.to_geojson(g2))})
    print(f"municipios con polígono y secciones: {len(feats)} de {len(comp)}")
    (AQUI / "tmp").mkdir(exist_ok=True)
    (AQUI / "tmp" / "municipios.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": feats}))

    municipios = []
    for _, f in comp.iterrows():
        municipios.append({
            "id": int(f.mun_ine), "nom": nom.get(int(f.mun_ine), f"Municipio {int(f.mun_ine) % 1000}"),
            "ent": int(f.mun_ine) // 1000, "ln": int(f.LN_2024), "dom": int(f.grupo_dominante),
            "pdom": r(f.pct_dominante, 1), "p": [r(f[f"pct_LN_grupo_{g}"], 1) for g in range(K)],
            "nucleo": r(f.pct_LN_nucleo, 1),
        })

    # ------------------------------------------------------------ binarios por sección
    ent = tip.entidad.to_numpy().astype(np.uint8)
    seccion = (tip.sid - tip.entidad * 10000).to_numpy()
    assert seccion.max() < 65536 and (tip.sid == tip.entidad * 10000 + seccion).all()
    grupo = tip.grupo_k7.to_numpy().astype(np.uint8)
    rob = tip.clasificacion_robustez.map({k: i for i, k in enumerate(ROBUSTEZ)}).to_numpy()
    assert not np.isnan(rob.astype(float)).any()
    tipo = tip.tipo_seccion.map({k: i for i, k in enumerate(TIPOS)}).to_numpy().astype(np.uint8)
    midx = tip.mun_ine.map(mun_idx).to_numpy().astype(np.uint16)

    def i16(v, f):
        v = np.round(np.asarray(v, float) * f)
        assert np.abs(v).max() < 32767, (v.min(), v.max())
        return v.astype(np.int16)

    geo = qx.tobytes() + qy.tobytes() + grupo.tobytes()
    (SALIDA / "secciones_geo.bin").write_bytes(geo)

    campos16 = [("seccion", seccion.astype(np.uint16), 1), ("mun", midx, 1),
                ("ln", np.minimum(tip.LN_2024.to_numpy(), 65535).astype(np.uint16), 1)]
    campos16 += [(f"r_{a}", i16(tip[f"r_{a}"], 100), 100) for a in ANIOS]
    campos16 += [("z_vaiven", i16(tip.z_vaiven, 1000), 1000), ("z_tendencia", i16(tip.z_tendencia, 1000), 1000)]
    campos8 = [("entidad", ent), ("robustez", rob.astype(np.uint8)), ("tipo", tipo),
               ("imputadas", tip.n_imputadas.to_numpy().astype(np.uint8))]
    partes, layout, off = [], [], 0
    for nombre, arr, esc in campos16:
        tipo_js = "u16" if arr.dtype == np.uint16 else "i16"
        layout.append({"campo": nombre, "tipo": tipo_js, "offset": off, "escala": esc})
        partes.append(arr.tobytes()); off += arr.nbytes
    for nombre, arr in campos8:
        layout.append({"campo": nombre, "tipo": "u8", "offset": off, "escala": 1})
        partes.append(arr.tobytes()); off += arr.nbytes
    (SALIDA / "secciones_attr.bin").write_bytes(b"".join(partes))
    print(f"secciones_geo.bin {len(geo)/1e3:.0f} kB · secciones_attr.bin {off/1e3:.0f} kB")

    # ------------------------------------------------------------ árbol T6 (re-ajuste verificado)
    T = pd.read_parquet(repo / "data/processed/fase3/tabla_analitica.parquet").set_index("sid")
    assert T.index.equals(pd.Index(csv(repo, rama, F5 + "tipologia_final_secciones.csv.gz").sid))
    y = csv(repo, rama, F5 + "tipologia_final_secciones.csv.gz").grupo_k7.to_numpy()
    variables = res5["T6"]["variables"]
    Xc = pd.concat([T[[v for v in variables if not v.startswith("tipo_")]].astype("float64"),
                    pd.get_dummies(T["tipo_seccion"], prefix="tipo", dtype=float)], axis=1)
    assert list(Xc.columns) == variables, (list(Xc.columns), variables)
    arbol = DecisionTreeClassifier(**res5["T6"]["parametros_arbol"]).fit(Xc, y)
    texto = export_text(arbol, feature_names=variables, max_depth=4)
    assert texto.strip() == reglas_txt.strip(), "el árbol re-ajustado no coincide con reglas_arbol_t6.txt"
    imp = dict(zip(variables, arbol.feature_importances_))
    assert abs(imp["pct_computadora"] - res5["T6"]["top_variables"]["pct_computadora"]) < 1e-3
    print("árbol T6: re-ajuste idéntico a reglas_arbol_t6.txt")
    tr = arbol.tree_
    hojas = arbol.apply(Xc)
    ruta = arbol.decision_path(Xc)
    ln = T.LN_2024.to_numpy()
    nodos = []
    for n in range(tr.node_count):
        miembros = ruta[:, n].toarray().ravel().astype(bool)
        cuenta = np.bincount(y[miembros], minlength=K)
        cuenta_ln = np.bincount(y[miembros], weights=ln[miembros], minlength=K)
        es_hoja = tr.children_left[n] == -1
        nodos.append({
            "id": n, "hoja": bool(es_hoja),
            "var": None if es_hoja else variables[tr.feature[n]],
            "umbral": None if es_hoja else r(tr.threshold[n], 4),
            "si": None if es_hoja else int(tr.children_left[n]),     # rama «<= umbral»
            "no": None if es_hoja else int(tr.children_right[n]),
            "n": int(miembros.sum()), "ln": int(ln[miembros].sum()),
            "conteo": cuenta.astype(int).tolist(),
            "pct_ln": [r(v / cuenta_ln.sum() * 100, 1) for v in cuenta_ln],
            "clase": int(np.argmax(tr.value[n][0])),     # clase con pesos balanceados (la que reporta el árbol)
        })
    assert sum(nd["n"] for nd in nodos if nd["hoja"]) == N and len(set(hojas)) == sum(nd["hoja"] for nd in nodos)

    # contexto de referencia (todas las secciones, ponderado por LN) para las comparaciones
    ctx_cols = [c for c in ctx.columns if c != "grupo_k7" and not c.startswith("pct_LN_")]
    w = T.LN_2024.to_numpy()
    ref = {c: r(np.average(T[c].astype(float), weights=w), 4) for c in ctx_cols}
    # verificación: la media del grupo 0 calculada aquí reproduce contexto_k7.csv
    g0 = y == 0
    assert abs(np.average(T.loc[g0, "pct_computadora"], weights=w[g0]) - ctx.loc[0, "pct_computadora"]) < 1e-3
    ref.update({f"pct_LN_{t}": r((T.tipo_seccion == t).to_numpy() @ w / w.sum() * 100, 2) for t in TIPOS})

    # ------------------------------------------------------------ resumen
    grupos = []
    for g in range(K):
        p, c, x, h = perf.iloc[g], curv.iloc[g], ctx.iloc[g], hip.iloc[g]
        assert int(p.grupo_k7) == g == int(c.grupo_k7) == int(x.grupo_k7) == int(h.grupo)
        dist = dist_ent.iloc[g].drop("grupo_k7")
        top = sorted(((int(k.split("_")[1]), float(v)) for k, v in dist.items()), key=lambda t: -t[1])
        grupos.append({
            "id": g, "secciones": int(p.secciones), "pct_secciones": r(p.pct_secciones, 2), "pct_ln": r(p.pct_LN, 2),
            "ln": int(tip.loc[tip.grupo_k7 == g, "LN_2024"].sum()),
            "forma": {k: r(p[k], 3) for k in ["nivel", "tendencia", "vaiven", "volatilidad", "brecha_joven",
                                             "brecha_genero", "cambio_ajustado"]},
            "z": {k: r(p[f"z_{k}"], 3) for k in ["vaiven", "tendencia", "log_volatilidad", "brecha_joven", "brecha_genero"]},
            "curva": [r(c[f"r_{a}"], 3) for a in ANIOS],
            "curva_centrada": [r(c[f"rc_{a}"], 3) for a in ANIOS],
            "contexto": {k: r(x[k], 4) for k in ctx.columns if k != "grupo_k7"},
            "entidades": [{"ent": e, "pct": r(v, 2)} for e, v in top],
            "robustez": {"nucleo": r(p.pct_nucleo_LN, 2), "frontera_kmeans": r(p.pct_frontera_kmeans_LN, 2),
                         "estabilidad_ensamble": r(p.estabilidad_ensamble, 3), "jaccard": r(h.jaccard_medio, 3),
                         "estable": bool(h.estable), "pct_imputadas": r(p.pct_secciones_imputadas, 2)},
            "h5": {"media": r(h.cambio_ajustado_media, 3), "ic": [r(h.cambio_ajustado_ic95_inf, 3), r(h.cambio_ajustado_ic95_sup, 3)],
                   "sobrerrep": r(h.cambio_ajustado_sobrerrepresentacion_peor_quintil, 2),
                   "sin_tendencia": r(h.residuo_sin_tendencia_media, 3),
                   "sin_tendencia_ic": [r(h.residuo_sin_tendencia_ic95_inf, 3), r(h.residuo_sin_tendencia_ic95_sup, 3)]},
            "recall_t6": r(recall.iloc[g][f"pred_{g}"], 3),
            "confusion_t6": [r(recall.iloc[g][f"pred_{j}"], 3) for j in range(K)],
            "sin_imputar": {k: (r(v, 3) if isinstance(v, (float, np.floating)) else (int(v) if isinstance(v, (int, np.integer)) else v))
                            for k, v in sinimp.iloc[g].to_dict().items()},
        })

    resumen = {
        "meta": {"repo_rama": rama, "commit": commit, "N": N, "anios": ANIOS,
                 "presidenciales": [2012, 2018, 2024], "intermedias": [2009, 2015, 2021],
                 "extension": {"w": r(W, 6), "h": r(H, 6)}, "crs": "EPSG:6372",
                 "ln_total": int(tip.LN_2024.sum()), "semilla": 20261118},
        "layout_attr": layout,
        "entidades": {str(k): {"nom": v[0], "abr": v[1]} for k, v in ENTIDADES.items()},
        "robustez_clases": ROBUSTEZ, "tipos": TIPOS,
        "nacional": [{"anio": int(f.AELEC), "ln": int(f.LN), "votaron": int(f.SV), "no_votaron": int(f.NV),
                      "sin_captura": int(f.NS), "participacion": r(f.participacion_pct, 2),
                      "participacion_cruda": r(f.participacion_cruda_pct, 2), "ns_pct": r(f.ns_pct, 2)}
                     for f in nac.itertuples()],
        "cascada": [{"criterio": f.criterio, "secciones": int(f.secciones), "ln_millones": r(f.LN_2024_millones, 2),
                     "pct_ln": r(f.pct_LN_2024, 2)} for f in cascada.itertuples()],
        "grupos": grupos,
        "contexto_referencia": ref,
        "municipios": municipios,
        "evaluacion": res5,
        "t7_pares": json.loads(t7.to_json(orient="records")),
        "umbrales_modelos": json.loads(umbr.to_json(orient="records")),
        "arbol": {"nodos": nodos, "importancia": {k: r(v, 4) for k, v in sorted(imp.items(), key=lambda t: -t[1]) if v > 0}},
    }
    (SALIDA / "resumen.json").write_text(json.dumps(resumen, ensure_ascii=False, allow_nan=False, separators=(",", ":"), default=lambda o: o.item() if hasattr(o, "item") else str(o)))
    print(f"resumen.json {(SALIDA / 'resumen.json').stat().st_size/1e3:.0f} kB")


if __name__ == "__main__":
    main()
