const nf = (d: number) => new Intl.NumberFormat("es-MX", { minimumFractionDigits: d, maximumFractionDigits: d });
const cache = new Map<number, Intl.NumberFormat>();
const fmt = (d: number) => {
  if (!cache.has(d)) cache.set(d, nf(d));
  return cache.get(d)!;
};

export const num = (v: number, d = 0) => fmt(d).format(v);
export const pct = (v: number, d = 1) => fmt(d).format(v) + "%";
/** Con signo explícito (+/−), para participación relativa al país. */
export const pp = (v: number, d = 1) => {
  const s = fmt(d).format(Math.abs(v));
  if (Math.abs(v) < 0.5 * 10 ** -d) return s;
  return (v > 0 ? "+" : "−") + s;
};
export const millones = (v: number, d = 1) => fmt(d).format(v / 1e6) + " M";

/** Variables de contexto en lenguaje llano. tipo: proporción (0–1 → %), porcentaje (ya en %), o valor. */
export const VARIABLES: Record<string, { etiqueta: string; corto: string; tipo: "prop" | "pct" | "valor"; unidad?: string; fuente: string }> = {
  pct_computadora: { etiqueta: "Viviendas con computadora", corto: "Computadora", tipo: "prop", fuente: "ECEG 2020" },
  pct_internet: { etiqueta: "Viviendas con internet", corto: "Internet", tipo: "prop", fuente: "ECEG 2020" },
  escolaridad_promedio: { etiqueta: "Escolaridad promedio", corto: "Escolaridad", tipo: "valor", unidad: "años", fuente: "ECEG 2020" },
  pct_pobreza_extrema: { etiqueta: "Población en pobreza extrema (municipio)", corto: "Pobreza extrema", tipo: "pct", fuente: "CONEVAL 2020" },
  pct_ingreso_inferior_lp: { etiqueta: "Ingreso debajo de la línea de pobreza (municipio)", corto: "Ingreso bajo", tipo: "pct", fuente: "CONEVAL 2020" },
  pct_lengua_indigena: { etiqueta: "Población que habla lengua indígena", corto: "Lengua indígena", tipo: "prop", fuente: "ECEG 2020" },
  pct_imss: { etiqueta: "Población afiliada al IMSS", corto: "IMSS", tipo: "prop", fuente: "ECEG 2020" },
  pct_seguro_popular: { etiqueta: "Población afiliada al Seguro Popular", corto: "Seguro Popular", tipo: "prop", fuente: "ECEG 2020" },
  pct_automovil: { etiqueta: "Viviendas con automóvil", corto: "Automóvil", tipo: "prop", fuente: "ECEG 2020" },
  ocupantes_por_vivienda: { etiqueta: "Ocupantes por vivienda", corto: "Ocupantes", tipo: "valor", unidad: "personas", fuente: "ECEG 2020" },
  pct_60_mas: { etiqueta: "Población de 60 años o más", corto: "60 años o más", tipo: "prop", fuente: "ECEG 2020" },
  pct_nacio_otra_entidad: { etiqueta: "Población nacida en otra entidad", corto: "Nació en otra entidad", tipo: "prop", fuente: "ECEG 2020" },
  pct_LN_urbana: { etiqueta: "Lista nominal en secciones urbanas", corto: "Urbana", tipo: "pct", fuente: "INE" },
  pct_LN_rural: { etiqueta: "Lista nominal en secciones rurales", corto: "Rural", tipo: "pct", fuente: "INE" },
  tipo_rural: { etiqueta: "Sección rural", corto: "Rural", tipo: "valor", fuente: "INE" },
  tipo_urbana: { etiqueta: "Sección urbana", corto: "Urbana", tipo: "valor", fuente: "INE" },
  tipo_mixta: { etiqueta: "Sección mixta", corto: "Mixta", tipo: "valor", fuente: "INE" },
};

export function valorVariable(nombre: string, v: number, d = 1): string {
  const meta = VARIABLES[nombre];
  if (!meta) return num(v, 2);
  if (meta.tipo === "prop") return pct(v * 100, d);
  if (meta.tipo === "pct") return pct(v, d);
  return num(v, d) + (meta.unidad ? " " + meta.unidad : "");
}

export const prefiereMenosMovimiento = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
