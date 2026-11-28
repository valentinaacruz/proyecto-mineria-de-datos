# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "pyarrow", "scikit-learn", "scipy", "fastcluster"]
# ///
"""Ensamble por bagging de los modelos de la fase 4: primera versión (José Julián).

Es una primera versión en una rama aparte (feat/ensamble_v1_julian); la integración del ensamble sigue a cargo de
Leonardo (docs/fase3_preparacion_datos.md §6.1) y esta versión no la sustituye.

Uso (desde la raíz del repo):
    uv run src/fase4/ensamble_bagging.py              # corrida completa; escribe resultados/fase4/ensamble_v1_julian/
    uv run src/fase4/ensamble_bagging.py --prueba     # muestra de 2,000 secciones y sin guardar: solo para probar
    uv run src/fase4/ensamble_bagging.py --con-ward   # sensibilidad: agrega Ward; escribe .../ensamble_v1_julian_con_ward/

Qué hace (bagging de agrupamientos: Leisch 1999; Dudoit y Fridlyand 2003; coasociación: Fred y Jain 2005)
  1. Miembros. Entran los modelos que cumplen T2 y T4 con la evaluación común, con las k en que los cumplen (regla
     fijada en la fase 3 §6.5, antes de ver resultados). No se ponderan por T3, porque T3 favorece a los modelos que
     agrupan por nivel. Ward no cumple T2 en ninguna k, así que queda fuera; --con-ward lo agrega como sensibilidad,
     con las k en que cumple T4.
  2. Bolsas. No se vuelve a correr ningún modelo: cada entrega trae sus 20 particiones boot_k*_r*, ajustadas en las 20
     réplicas bootstrap por municipios del contrato. Una sección fuera de la réplica viene con −1 (fuera de la bolsa).
  3. Coasociación. Sobre la muestra fija de 8,000 secciones, para cada par: fracción de las bolsas en que salieron las
     dos secciones y quedaron en el mismo grupo. Se promedia dentro de cada modelo (sobre sus k y sus bolsas) y luego
     entre modelos, para que cada modelo pese lo mismo aunque aporte más k. Un par que nunca salió junto en una bolsa
     de un modelo toma la coasociación media de ese modelo (valor neutro; ocurre en ~0.004% de los pares con 20 bolsas).
  4. Consenso. Enlace promedio sobre 1 − coasociación, cortado en k = 4 a 7.
  5. Extensión a las 60,934 secciones, sin formar la matriz completa: para cada bolsa, una tabla de contingencia
     (grupo de la bolsa × grupo del consenso en la muestra) da la coasociación media de cada sección con cada grupo del
     consenso. Cada sección va al grupo con mayor coasociación media. Esa coasociación es la CERTEZA de la sección y la
     diferencia con el segundo grupo es su MARGEN: núcleo (certeza alta) frente a frontera.

Evaluación con la misma vara que los miembros (fase 1 §3.3; fase 3 §6.5)
  - T2: el bagging se repite con dos mitades disjuntas de las bolsas (réplicas 1-10 y 11-20) y se mide el ARI entre los
    dos consensos en las 60,934 secciones. Mide la estabilidad del procedimiento; es una cota baja, porque cada mitad
    tiene la mitad de las bolsas.
  - T3: consenso de las particiones ventana_k* de los mismos miembros y k (2009-2018), sin bagging: es el mismo diseño
    con que se midió el T3 de cada miembro (un ajuste en la ventana). Se compara con grupos al azar y con los estados
    agrupados en k regiones, como en modelado.evaluar_modelo().
  - T1: silueta del consenso en el espacio común (forma) frente al percentil 95 de la silueta de K-means sobre los 20
    nulos de forma del contrato. K-means es el que más silueta saca del nulo, así que es una referencia exigente;
    también se anotan los p95 de los nulos de los miembros que usan forma.
  - T4 y T5: directos. La k del consenso se elige con la regla de la fase 1: cumple T2 y T4, mejor T3.
"""
import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from modelado import (K_RANGO, N_NULOS, RES, SEMILLA, UMBRAL_T2, UMBRAL_T4, UMBRAL_T5, _ari,  # noqa: E402
                      cargar_entrada, eta2, internas, leer_modelos, muestra, nulo, regiones_estados, tabla)

AUTOR = "José Julián Pérez Bustamante"
EXCLUIDO_POR_REGLA = "ward_forma"
N_BOLSAS = 20


# ---------------------------------------------------------------- Miembros
def elegir_miembros(modelos: dict, con_ward: bool) -> tuple[dict[str, list[int]], pd.DataFrame]:
    """{modelo: [k que cumplen T2 y T4]} y la tabla que documenta la elección de todos los modelos entregados."""
    filas, miembros = [], {}
    for nombre, d in modelos.items():
        m = d["metricas"]
        ks = [int(k) for k in m.loc[m.T2_cumple & m.T4_cumple, "k"]]
        motivo = "cumple T2 y T4" if ks else "ninguna k cumple T2 y T4"
        if not ks and con_ward and nombre == EXCLUIDO_POR_REGLA:
            ks = [int(k) for k in m.loc[m.T4_cumple, "k"]]
            motivo = "sensibilidad --con-ward: entra con las k que cumplen T4, aunque no cumple T2"
        if ks:
            miembros[nombre] = ks
        filas.append({"modelo": nombre, "entrada": d["ficha"]["entrada"], "autor": d["ficha"]["autor"],
                      "k_que_entran": " ".join(map(str, ks)) or "-", "entra": bool(ks), "motivo": motivo})
    return miembros, pd.DataFrame(filas)


def columnas(miembros: dict[str, list[int]], tipo: str, bolsas=range(1, N_BOLSAS + 1)) -> dict[str, list[str]]:
    """Columnas de particiones.csv.gz que usa cada miembro: las bolsas boot_k*_r* o las de la ventana 2009-2018."""
    if tipo == "ventana":
        return {m: [f"ventana_k{k}" for k in ks] for m, ks in miembros.items()}
    return {m: [f"boot_k{k}_r{r:02d}" for k in ks for r in bolsas] for m, ks in miembros.items()}


# ---------------------------------------------------------------- Coasociación y consenso
def _una_caliente(L: np.ndarray) -> np.ndarray:
    """Indicadoras de grupo (n × g, float32); un renglón con −1 (fuera de la bolsa) queda en ceros."""
    A = np.zeros((len(L), int(L.max()) + 1), dtype=np.float32)
    dentro = L >= 0
    A[np.flatnonzero(dentro), L[dentro]] = 1.0
    return A


def coasociacion(P: dict[str, pd.DataFrame], cols: dict[str, list[str]], pos: np.ndarray) -> tuple[np.ndarray, int]:
    """Matriz de coasociación promedio entre modelos sobre la muestra pos. Devuelve también los pares sin bolsa común."""
    C = np.zeros((len(pos), len(pos)), dtype=np.float32)
    sin_bolsa = 0
    for m, cs in cols.items():
        L = P[m][cs].to_numpy()[pos].astype(int)
        A = np.hstack([_una_caliente(L[:, j]) for j in range(L.shape[1])])
        juntos = A @ A.T                                              # bolsas en que el par quedó en el mismo grupo
        D = (L >= 0).astype(np.float32)
        ambos = D @ D.T                                               # bolsas en que salieron las dos secciones
        with np.errstate(invalid="ignore", divide="ignore"):
            Cm = juntos / ambos
        hueco = ambos == 0
        sin_bolsa = max(sin_bolsa, int(np.triu(hueco, 1).sum()))
        Cm[hueco] = np.nanmean(Cm)                                    # valor neutro para pares sin bolsa común
        C += Cm / len(cols)
        del A, juntos, D, ambos, Cm
    np.fill_diagonal(C, 1.0)
    return C, sin_bolsa


def arbol(C: np.ndarray) -> np.ndarray:
    import fastcluster
    from scipy.spatial.distance import squareform
    D = 1.0 - C.astype(np.float64)
    np.fill_diagonal(D, 0.0)
    return fastcluster.linkage(squareform(D, checks=False), method="average")


def extender(P: dict[str, pd.DataFrame], cols: dict[str, list[str]], pos: np.ndarray, g_muestra: np.ndarray,
             k: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Coasociación media de cada una de las 60,934 secciones con cada grupo del consenso (tablas de contingencia).

    Para la bolsa b, la sección x (con grupo L_x en la bolsa) y el grupo g del consenso: fracción de las secciones de g
    en la muestra, presentes en b, que comparten grupo con x. Se promedia en las bolsas en que salió x, dentro de cada
    modelo, y luego entre modelos. Devuelve (grupo, certeza = coasociación con su grupo, margen sobre el segundo).
    """
    n = len(next(iter(P.values())))
    S = np.zeros((n, k))
    for m, cs in cols.items():
        Sm, cuenta = np.zeros((n, k)), np.zeros(n)
        for c in cs:
            L = P[m][c].to_numpy().astype(int)
            Ls = L[pos]
            ok = Ls >= 0
            tabla_c = np.zeros((int(L.max()) + 1, k))
            np.add.at(tabla_c, (Ls[ok], g_muestra[ok]), 1.0)
            tam = tabla_c.sum(axis=0)
            frac = np.divide(tabla_c, tam, out=np.zeros_like(tabla_c), where=tam > 0)
            dentro = L >= 0
            Sm[dentro] += frac[L[dentro]]
            cuenta[dentro] += 1
        assert (cuenta > 0).all(), f"{m}: hay secciones que no salieron en ninguna bolsa"
        S += Sm / cuenta[:, None] / len(cols)
    orden = np.sort(S, axis=1)
    return S.argmax(axis=1), orden[:, -1], orden[:, -1] - orden[:, -2]


def consenso(P, cols, pos, k_rango=K_RANGO, log=print) -> dict[int, dict]:
    """Bagging completo para un juego de columnas: coasociación, árbol y extensión para cada k."""
    from scipy.cluster.hierarchy import fcluster
    C, sin_bolsa = coasociacion(P, cols, pos)
    log(f"coasociación {C.shape[0]:,} × {C.shape[0]:,} ({sum(map(len, cols.values()))} particiones; "
        f"{sin_bolsa:,} pares sin bolsa común)")
    Z = arbol(C)
    del C
    out = {}
    for k in k_rango:
        g_muestra = fcluster(Z, k, criterion="maxclust") - 1
        g, cert, marg = extender(P, cols, pos, g_muestra, int(g_muestra.max()) + 1)
        out[k] = {"grupo": g, "certeza": cert, "margen": marg, "grupo_arbol": g_muestra,
                  "acuerdo_arbol": float((g[pos] == g_muestra).mean()), "sin_bolsa": sin_bolsa}
    log("consenso y extensión")
    return out


def renumerar(g: np.ndarray, peso: np.ndarray) -> np.ndarray:
    """Grupos numerados del de más lista nominal (0) al de menos, para que sean legibles."""
    orden = pd.Series(peso).groupby(g).sum().sort_values(ascending=False).index
    return pd.Series(g).map({v: i for i, v in enumerate(orden)}).to_numpy()


# ---------------------------------------------------------------- Evaluación
def evaluar(P, miembros, pos, F, T, modelos, log) -> tuple[pd.DataFrame, dict, pd.DataFrame]:
    from sklearn.cluster import KMeans
    ln, log_ln = T.LN_2024.to_numpy(float), T.log_LN_2024.to_numpy()
    obj = {a: (T[f"r_{a}"].to_numpy(), ~T[f"imputado_{a}"].to_numpy()) for a in (2021, 2024)}
    rng = np.random.default_rng(SEMILLA)

    completo = consenso(P, columnas(miembros, "bolsas"), pos, log=log)
    mitad_a = consenso(P, columnas(miembros, "bolsas", range(1, 11)), pos, log=lambda s: log("mitad 1-10: " + s))
    mitad_b = consenso(P, columnas(miembros, "bolsas", range(11, 21)), pos, log=lambda s: log("mitad 11-20: " + s))
    vent = consenso(P, columnas(miembros, "ventana"), pos, log=lambda s: log("ventana 2009-2018: " + s))

    p95_miembros = {m: modelos[m]["metricas"].set_index("k").T1_silueta_nulo_p95.to_dict()
                    for m in modelos if modelos[m]["ficha"]["entrada"] == "forma"}
    filas, conc = [], []
    for k in K_RANGO:
        g = renumerar(completo[k]["grupo"], ln)
        completo[k]["grupo"] = g
        fila = {"k": k, "grupos": int(len(np.unique(g)))}
        peso = pd.Series(ln).groupby(g).sum() / ln.sum() * 100
        fila["T4_min_pct_LN"] = round(float(peso.min()), 2)
        fila["T5_eta2_logLN"] = round(eta2(log_ln, g), 4)
        fila.update({f"{m}_comun": round(v, 4) for m, v in internas(F, g, pos).items()})
        # T1: K-means sobre los nulos de forma del contrato (misma semilla por réplica que los miembros)
        sil_nulo = [internas(Xn := nulo(F, i), KMeans(k, n_init=5, random_state=SEMILLA).fit_predict(Xn), pos)["silueta"]
                    for i in range(N_NULOS)]
        fila["T1_silueta_nulo_p95_kmeans"] = round(float(np.percentile(sil_nulo, 95)), 4)
        fila["T1_cumple"] = bool(fila["silueta_comun"] > fila["T1_silueta_nulo_p95_kmeans"])
        for m, d in p95_miembros.items():
            fila[f"T1_ref_nulo_p95_{m}"] = d.get(k)
        # T2: dos mitades disjuntas de las bolsas
        fila["T2_ARI_mitades"] = round(_ari(mitad_a[k]["grupo"], mitad_b[k]["grupo"]), 4)
        fila["T2_ARI_mitad1_vs_completo"] = round(_ari(mitad_a[k]["grupo"], g), 4)
        fila["T2_ARI_mitad2_vs_completo"] = round(_ari(mitad_b[k]["grupo"], g), 4)
        fila["T2_cumple"] = bool(fila["T2_ARI_mitades"] >= UMBRAL_T2)
        # T3: consenso de la ventana 2009-2018
        ev, reg = vent[k]["grupo"], regiones_estados(T, k)
        for a, (y, msk) in obj.items():
            fila[f"T3_R2_{a}"] = round(eta2(y[msk], ev[msk]), 4)
            fila[f"T3_R2_{a}_azar"] = round(float(np.mean([eta2(y[msk], rng.permutation(ev[msk])) for _ in range(20)])), 4)
            fila[f"T3_R2_{a}_regiones"] = round(eta2(y[msk], reg[msk]), 4)
        fila["T3_cumple"] = bool(all(fila[f"T3_R2_{a}"] > max(fila[f"T3_R2_{a}_azar"], fila[f"T3_R2_{a}_regiones"])
                                     for a in obj))
        fila["T3_R2_medio"] = round((fila["T3_R2_2021"] + fila["T3_R2_2024"]) / 2, 4)
        fila["T3_ARI_ventana_vs_completo"] = round(_ari(ev, g), 4)
        fila["T4_cumple"] = bool(fila["T4_min_pct_LN"] >= UMBRAL_T4)
        fila["T5_cumple"] = bool(fila["T5_eta2_logLN"] < UMBRAL_T5)
        # Certeza: núcleo y frontera
        cert, marg = completo[k]["certeza"], completo[k]["margen"]
        fila["certeza_media"] = round(float(np.average(cert, weights=ln)), 4)
        fila["pct_LN_certeza_lt_0.5"] = round(float(ln[cert < 0.5].sum() / ln.sum() * 100), 2)
        fila["pct_LN_margen_lt_0.1"] = round(float(ln[marg < 0.1].sum() / ln.sum() * 100), 2)
        fila["acuerdo_arbol_extension_muestra"] = round(completo[k]["acuerdo_arbol"], 4)
        filas.append(fila)
        # T7: concordancia del consenso con cada modelo entregado, en la misma k y en la k elegida del modelo
        for m, d in modelos.items():
            ke = d["ficha"]["k_elegido"]
            conc.append({"k_consenso": k, "modelo": m, "es_miembro": m in miembros,
                         "ARI_misma_k": round(_ari(g, d["particiones"][f"k{k}"].to_numpy()), 4),
                         "k_elegido_modelo": ke,
                         "ARI_k_elegido_modelo": round(_ari(g, d["particiones"][f"k{ke}"].to_numpy()), 4) if ke else None})
        log(f"k={k} evaluado")
    met = pd.DataFrame(filas)
    ok = met[met.T2_cumple & met.T4_cumple]
    if len(ok):
        k_el, nota = int(ok.sort_values("T3_R2_medio").k.iloc[-1]), "regla de la fase 1: cumple T2 y T4, mejor T3"
    else:
        k_el, nota = None, "ningún k cumple T2 y T4: el consenso no tiene k elegido (se reporta igual)"
    return met, {"completo": completo, "k_elegido": k_el, "nota_k": nota}, pd.DataFrame(conc)


def perfiles(T: pd.DataFrame, F: pd.DataFrame, completo: dict) -> pd.DataFrame:
    """Para cada k y grupo: % de la lista nominal, secciones, medias de las variables de forma y certeza media."""
    ln = T.LN_2024.to_numpy(float)
    filas = []
    for k, r in completo.items():
        df = F.assign(_g=r["grupo"], _ln=ln, _cert=r["certeza"], _marg=r["margen"])
        for g, d in df.groupby("_g"):
            fila = {"k": k, "grupo": int(g), "secciones": len(d), "pct_LN": round(d._ln.sum() / ln.sum() * 100, 2)}
            fila.update({c: round(float(np.average(d[c], weights=d._ln)), 3) for c in F.columns})
            fila["certeza_media"] = round(float(np.average(d._cert, weights=d._ln)), 3)
            fila["pct_LN_margen_lt_0.1"] = round(float(d._ln[d._marg < 0.1].sum() / d._ln.sum() * 100), 1)
            filas.append(fila)
    return pd.DataFrame(filas)


# ---------------------------------------------------------------- Principal
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--prueba", action="store_true", help="muestra de 2,000 secciones y sin guardar")
    ap.add_argument("--con-ward", action="store_true", help="sensibilidad: agrega Ward como miembro")
    args = ap.parse_args()
    t0 = time.time()
    log = lambda s: print(f"  {s} ({time.time() - t0:.0f} s)", flush=True)  # noqa: E731

    modelos = leer_modelos()
    miembros, eleccion = elegir_miembros(modelos, args.con_ward)
    print(eleccion.to_string(index=False))
    P = {m: modelos[m]["particiones"] for m in miembros}
    T = tabla()
    Fdf = cargar_entrada("forma")
    for m in P:
        assert P[m].index.equals(T.index), f"{m}: las particiones no están en el orden canónico"
    pos = muestra(2_000) if args.prueba else muestra()

    met, res, conc = evaluar(P, miembros, pos, Fdf.to_numpy(), T, modelos, log)
    cols = ["k", "T1_cumple", "silueta_comun", "T1_silueta_nulo_p95_kmeans", "T2_ARI_mitades", "T2_cumple",
            "T3_R2_medio", "T3_cumple", "T4_min_pct_LN", "T4_cumple", "T5_eta2_logLN", "certeza_media",
            "pct_LN_margen_lt_0.1"]
    print(met[cols].to_string(index=False))
    print(f"k elegido: {res['k_elegido']} ({res['nota_k']})")
    if args.prueba:
        print("--prueba: no se guarda nada")
        return

    nombre = "ensamble_v1_julian_con_ward" if args.con_ward else "ensamble_v1_julian"
    carpeta = RES / "fase4" / nombre                     # fuera de modelos/: leer_modelos() no lo toma como miembro
    carpeta.mkdir(parents=True, exist_ok=True)
    part = pd.DataFrame(index=T.index)
    for k, r in res["completo"].items():
        part[f"k{k}"] = r["grupo"].astype("int8")
        part[f"certeza_k{k}"] = r["certeza"].round(3)
        part[f"margen_k{k}"] = r["margen"].round(3)
    part.reset_index().to_csv(carpeta / "particiones.csv.gz", index=False, compression="gzip")
    met.to_csv(carpeta / "metricas.csv", index=False)
    eleccion.to_csv(carpeta / "miembros.csv", index=False)
    conc.to_csv(carpeta / "concordancia.csv", index=False)
    perfiles(T, Fdf, res["completo"]).to_csv(carpeta / "perfiles.csv", index=False)
    ficha = {"nombre": nombre, "autor": AUTOR, "version": "primera versión, rama feat/ensamble_v1_julian",
             "algoritmo": "bagging de agrupamientos: coasociación de las bolsas bootstrap de los miembros, "
                          "enlace promedio sobre 1 − coasociación y extensión por tablas de contingencia",
             "miembros": miembros, "n_bolsas_por_k": N_BOLSAS, "n_muestra": int(len(pos)), "semilla": SEMILLA,
             "k_elegido": res["k_elegido"], "nota_k": res["nota_k"], "segundos": round(time.time() - t0, 1),
             "evaluacion": {"T1": "silueta en forma frente al p95 de K-means en los 20 nulos de forma",
                            "T2": "ARI entre los consensos de las bolsas 1-10 y 11-20 (cota baja)",
                            "T3": "consenso de las particiones ventana_k* de los mismos miembros, sin bagging",
                            "T4_T5": "directos sobre la partición final"}}
    (carpeta / "ficha.json").write_text(json.dumps(ficha, indent=1, ensure_ascii=False))
    print(f"guardado en {carpeta}")


if __name__ == "__main__":
    main()
