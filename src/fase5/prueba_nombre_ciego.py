# /// script
# requires-python = ">=3.12"
# dependencies = ["pandas>=2.2", "numpy", "matplotlib"]
# ///
"""Material para la prueba de nombre ciego (criterio N3 de la fase 1).

Uso (desde la raíz del repo, después de Evaluacion_despliegue.py):
    uv run src/fase5/prueba_nombre_ciego.py
→ resultados/fase5/prueba_nombre_ciego/prueba.pdf   (se entrega a la persona: instrucciones, paneles A–G y hoja de respuestas)
→ resultados/fase5/prueba_nombre_ciego/clave.pdf    (NO se entrega: letra → perfil)

Diseño (decidido antes de aplicar la prueba):
  - Todo lo que mencionan los nombres debe poder verse en el material: además de la curva media (tendencia, vaivén,
    volatilidad, pico de 2021), cada panel muestra la brecha de género, la brecha joven y el % de la lista nominal en
    secciones urbanas. Los siete paneles muestran los mismos datos, en el mismo color, para que nada delate la respuesta.
  - Letras A–G en orden aleatorio con semilla fija; nombres en orden alfabético.
  - Regla de éxito: tres personas ajenas al análisis; N3 se cumple si el acierto promedio es ≥ 80% (unos 6 de 7).
"""
from pathlib import Path

import matplotlib
import numpy as np
import pandas as pd

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.backends.backend_pdf import PdfPages  # noqa: E402

REPO = Path(__file__).resolve().parents[2]
F5 = REPO / "resultados" / "fase5"
OUT = F5 / "prueba_nombre_ciego"
OUT.mkdir(parents=True, exist_ok=True)
SEMILLA = 20261118
ANIOS = [2009, 2012, 2015, 2018, 2021, 2024]
PRES = {2012, 2018, 2024}
# Nombres de trabajo (docs/fase5_evaluacion_despliegue.md, §3.5)
NOMBRES = {0: "Descenso sostenido", 1: "Intermedias fuertes, brecha de género", 2: "Intermedias fuertes, brecha joven",
           3: "Presidenciales fuertes, urbano, en alza", 4: "Alza volátil con pico en 2021",
           5: "Regular, presidenciales fuertes, urbano", 6: "Alza fuerte y volátil"}

curvas = pd.read_csv(F5 / "curvas_medias_k7.csv").set_index("grupo_k7")
perf = pd.read_csv(F5 / "perfiles_k7.csv").set_index("grupo_k7")
ctx = pd.read_csv(F5 / "contexto_k7.csv").set_index("grupo_k7")
orden = np.random.default_rng(SEMILLA).permutation(7)          # orden[i] = perfil que va en la letra i
LETRAS = "ABCDEFG"
TINTA, GRIS = "#222222", "#e6e6e6"
plt.rcParams.update({"font.family": "DejaVu Sans", "font.size": 10})


def signo(v: float) -> str:
    return f"{v:+.1f}".replace("-", "−")


def pagina_paneles(pdf: PdfPages) -> None:
    fig = plt.figure(figsize=(11.69, 8.27))                         # A4 horizontal
    fig.text(0.04, 0.955, "Prueba de nombres", fontsize=16, fontweight="bold", color=TINTA)
    texto = (
        "Cada gráfica (A a G) resume cómo votó un grupo de secciones electorales de México en las seis elecciones federales de 2009 a 2024.\n"
        "La línea indica cuántos puntos votó el grupo por encima (arriba de 0) o por debajo (abajo de 0) del promedio nacional de esa elección.\n"
        "Las franjas grises son las elecciones presidenciales (2012, 2018 y 2024); las demás son intermedias, en las que solo se eligen diputados.\n"
        "Debajo de cada gráfica hay tres datos:\n"
        "   • Brecha de género: cuánto más votan las mujeres que los hombres, comparado con el país. Positivo = la ventaja de las mujeres es mayor que en el país.\n"
        "   • Brecha joven: cómo votan los jóvenes (18 a 34 años) frente a los mayores (55 a 74), comparado con el país. Positivo = los jóvenes se quedan menos atrás que en el país.\n"
        "   • Urbano: porcentaje de los electores del grupo que viven en secciones urbanas.\n"
        "En la hoja siguiente, escribe junto a cada letra el nombre que mejor la describe. Cada nombre se usa una sola vez.")
    fig.text(0.04, 0.935, texto, fontsize=8.6, va="top", color="#333", linespacing=1.45)
    ancho, alto, y0 = 0.205, 0.2, [0.43, 0.115]
    for i, g in enumerate(orden):
        fila, col = divmod(i, 4)
        ax = fig.add_axes([0.05 + col * 0.235, y0[fila], ancho, alto])
        for a in PRES:
            ax.axvspan(a - 1.1, a + 1.1, color=GRIS, zorder=0)
        ax.axhline(0, color="#888", lw=0.8, ls="--", zorder=1)
        v = [curvas.loc[g, f"r_{a}"] for a in ANIOS]
        ax.plot(ANIOS, v, color=TINTA, lw=2, marker="o", ms=4, zorder=2)
        ax.set_ylim(-10, 18); ax.set_xlim(2007.5, 2025.5)
        ax.set_xticks(ANIOS, [f"’{str(a)[2:]}" for a in ANIOS], fontsize=8)
        ax.set_yticks([-10, 0, 10], ["−10", "0", "+10"], fontsize=8)
        for s in ("top", "right"):
            ax.spines[s].set_visible(False)
        ax.set_title(LETRAS[i], loc="left", fontsize=15, fontweight="bold", color=TINTA, pad=4)
        datos = (f"Brecha de género {signo(perf.loc[g, 'brecha_genero'])} · Brecha joven {signo(perf.loc[g, 'brecha_joven'])}\n"
                 f"Urbano {ctx.loc[g, 'pct_LN_urbana']:.0f}%")
        ax.text(0, -0.17, datos, transform=ax.transAxes, fontsize=8.6, va="top", color="#333", linespacing=1.4)
    leyenda = fig.add_axes([0.05 + 3 * 0.235, y0[1], ancho, alto]); leyenda.set_axis_off()
    leyenda.text(0, 0.9, "Cómo leer las gráficas", fontsize=10, fontweight="bold", color=TINTA)
    leyenda.text(0, 0.78, "▮ franja gris: elección presidencial\n— — línea punteada: promedio nacional\nEje vertical: puntos sobre o bajo\nel promedio nacional\nBrechas: puntos, comparadas con el país",
                 fontsize=8.6, va="top", color="#333", linespacing=1.6)
    pdf.savefig(fig); plt.close(fig)


def pagina_respuestas(pdf: PdfPages) -> None:
    fig = plt.figure(figsize=(11.69, 8.27))
    fig.text(0.04, 0.94, "Hoja de respuestas", fontsize=16, fontweight="bold", color=TINTA)
    fig.text(0.04, 0.895, "Nombres posibles (cada uno se usa una sola vez):", fontsize=11, color=TINTA)
    for j, n in enumerate(sorted(NOMBRES.values())):
        fig.text(0.06, 0.85 - j * 0.04, f"•  {n}", fontsize=11, color="#333")
    fig.text(0.55, 0.895, "Respuestas:", fontsize=11, color=TINTA)
    for i, letra in enumerate(LETRAS):
        y = 0.83 - i * 0.075
        fig.text(0.56, y, f"{letra}", fontsize=14, fontweight="bold", color=TINTA)
        fig.add_artist(plt.Line2D([0.59, 0.95], [y - 0.008, y - 0.008], color="#999", lw=0.8))
    fig.text(0.04, 0.12, "Iniciales: ____________     Fecha: ____________     ¿Participaste en el análisis?  Sí  /  No",
             fontsize=10.5, color="#333")
    pdf.savefig(fig); plt.close(fig)


with PdfPages(OUT / "prueba.pdf") as pdf:
    pagina_paneles(pdf)
    pagina_respuestas(pdf)

with PdfPages(OUT / "clave.pdf") as pdf:
    fig = plt.figure(figsize=(8.27, 5.5))
    fig.text(0.06, 0.9, "Clave de la prueba de nombres (no entregar)", fontsize=14, fontweight="bold", color=TINTA)
    for i, g in enumerate(orden):
        fig.text(0.08, 0.78 - i * 0.09, f"{LETRAS[i]}  →  perfil {g}:  {NOMBRES[g]}", fontsize=11.5, color="#333")
    fig.text(0.06, 0.08, "Regla: N3 se cumple si el acierto promedio de tres personas es ≥ 80% (unos 6 de 7).",
             fontsize=9.5, color="#555")
    pdf.savefig(fig); plt.close(fig)

clave = pd.DataFrame({"letra": list(LETRAS), "perfil": orden, "nombre": [NOMBRES[g] for g in orden]})
clave.to_csv(OUT / "clave.csv", index=False)
print(clave.to_string(index=False))
print(f"guardado en {OUT}")
