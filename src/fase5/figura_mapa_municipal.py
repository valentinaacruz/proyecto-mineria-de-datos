# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "pyarrow", "geopandas", "matplotlib", "numpy"]
# ///
"""Mapa del perfil dominante por municipio (criterio N4) a partir de la composición municipal de la tipología k = 7.

Uso (desde la raíz del repo, después de Evaluacion_despliegue.py):
    uv run src/fase5/figura_mapa_municipal.py      # → resultados/fase5/fig/mapa_municipal_k7.png

Requiere data/processed/municipios_2021.parquet (fase 2). Los colores son los del sitio Pulso Electoral
(web/src/lib/perfiles.ts). Un municipio en tono claro es uno donde el perfil dominante tiene menos del 50% de su
lista nominal. El mapa pondera por superficie, no por lista nominal."""
from pathlib import Path
import geopandas as gpd, numpy as np, pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Patch

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "resultados" / "fase5" / "fig"
OUT.mkdir(parents=True, exist_ok=True)
m = gpd.read_parquet(REPO / "data/processed/municipios_2021.parquet")
m["mun_ine"] = m.ENTIDAD.astype(int) * 1000 + m.MUNICIPIO.astype(int)
c = pd.read_csv(REPO / "resultados/fase5/composicion_municipal_k7.csv")
perf = pd.read_csv(REPO / "resultados/fase5/perfiles_k7.csv").set_index("grupo_k7")
g = m.merge(c, on="mun_ine", how="left")
con = g.grupo_dominante.notna()
mixto = con & (g.pct_dominante < 50)
ln = c.LN_2024
print(f"municipios con dato y polígono: {con.sum()} de {len(c)} en la composición")
print(f"municipios donde ningún perfil reúne la mitad de su LN: {mixto.sum()} ({mixto.sum()/con.sum()*100:.1f}%), "
      f"{c.loc[c.pct_dominante < 50, 'LN_2024'].sum()/ln.sum()*100:.1f}% de la LN")
print("municipios por perfil dominante:", c.grupo_dominante.value_counts().sort_index().to_dict())

# Paleta del sitio Pulso Electoral (web/src/lib/perfiles.ts) y nombres de trabajo
COL = {0: "#E4007C", 1: "#BB7F00", 2: "#BA1800", 3: "#8354EE", 4: "#007A99", 5: "#2A9CFF", 6: "#00BA6D"}
NOM = {0: "Descenso sostenido", 1: "Intermedias fuertes, brecha de género", 2: "Intermedias fuertes, brecha joven",
       3: "Presidenciales fuertes, urbano, en alza", 4: "Alza volátil con pico en 2021",
       5: "Regular, presidenciales fuertes, urbano", 6: "Alza fuerte y volátil"}

plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 11})
fig, ax = plt.subplots(figsize=(13, 9.2), dpi=170)
g[~con].plot(ax=ax, color="#e9e7ee", linewidth=0)
for k in range(7):
    sel = con & (g.grupo_dominante == k)
    g[sel & ~mixto].plot(ax=ax, color=COL[k], linewidth=0.05, edgecolor="white")
    g[sel & mixto].plot(ax=ax, color=COL[k], alpha=0.38, linewidth=0.05, edgecolor="white")
m.dissolve("ENTIDAD").boundary.plot(ax=ax, color="#16112f", linewidth=0.45)
ax.set_axis_off(); ax.set_aspect("equal")
fig.subplots_adjust(top=0.86, bottom=0.01, left=0.01, right=0.99)
pm = mixto.sum() / con.sum() * 100; pl = c.loc[c.pct_dominante < 50, "LN_2024"].sum() / ln.sum() * 100
fig.text(0.02, 0.975, f"El perfil dominante cambia por región; en el {pm:.0f}% de los municipios ({pl:.0f}% de la lista nominal) ningún perfil reúne la mitad",
         ha="left", fontsize=14.5, fontweight="bold", color="#16112f")
fig.text(0.02, 0.905, "Perfil con más lista nominal en cada municipio; tono claro: ese perfil tiene menos del 50% de la lista nominal del municipio.\n"
         "El mapa pondera por superficie: los municipios rurales extensos dominan la imagen, aunque la mayor parte de la lista nominal vive en municipios urbanos pequeños.",
         ha="left", va="bottom", fontsize=9.8, color="#555", linespacing=1.4)
h = [Patch(facecolor=COL[k], label=f"{k} · {NOM[k]} ({perf.loc[k, 'pct_LN']:.1f}% LN)") for k in (0, 2, 1, 3, 5, 4, 6)]
h += [Patch(facecolor="#e9e7ee", label="Sin secciones en el universo")]
ax.legend(handles=h, loc="lower left", frameon=False, fontsize=9.5, title="Perfil dominante", title_fontsize=10, bbox_to_anchor=(0.0, 0.02))
fig.savefig(OUT / "mapa_municipal_k7.png", bbox_inches="tight", facecolor="white")
print("guardado", OUT / "mapa_municipal_k7.png")
