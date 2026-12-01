export interface Nacional {
  anio: number;
  ln: number;
  votaron: number;
  no_votaron: number;
  sin_captura: number;
  participacion: number;
  participacion_cruda: number;
  ns_pct: number;
}

export interface Grupo {
  id: number;
  secciones: number;
  pct_secciones: number;
  pct_ln: number;
  ln: number;
  forma: {
    nivel: number;
    tendencia: number;
    vaiven: number;
    volatilidad: number;
    brecha_joven: number;
    brecha_genero: number;
    cambio_ajustado: number;
  };
  z: Record<"vaiven" | "tendencia" | "log_volatilidad" | "brecha_joven" | "brecha_genero", number>;
  curva: number[];
  curva_centrada: number[];
  contexto: Record<string, number>;
  entidades: { ent: number; pct: number }[];
  robustez: {
    nucleo: number;
    frontera_kmeans: number;
    estabilidad_ensamble: number;
    jaccard: number;
    estable: boolean;
    pct_imputadas: number;
  };
  h5: { media: number; ic: [number, number]; sobrerrep: number; sin_tendencia: number; sin_tendencia_ic: [number, number] };
  recall_t6: number;
  confusion_t6: number[];
  sin_imputar: Record<string, number>;
}

export interface Municipio {
  id: number;
  nom: string;
  ent: number;
  ln: number;
  dom: number;
  pdom: number;
  p: number[];
  nucleo: number;
}

export interface NodoArbol {
  id: number;
  hoja: boolean;
  var: string | null;
  umbral: number | null;
  si: number | null;
  no: number | null;
  n: number;
  ln: number;
  conteo: number[];
  pct_ln: number[];
  clase: number;
}

export interface Resumen {
  meta: {
    repo_rama: string;
    commit: string;
    N: number;
    anios: number[];
    presidenciales: number[];
    intermedias: number[];
    extension: { w: number; h: number };
    crs: string;
    ln_total: number;
    semilla: number;
  };
  layout_attr: { campo: string; tipo: "u16" | "i16" | "u8"; offset: number; escala: number }[];
  entidades: Record<string, { nom: string; abr: string }>;
  robustez_clases: string[];
  tipos: string[];
  nacional: Nacional[];
  cascada: { criterio: string; secciones: number; ln_millones: number; pct_ln: number }[];
  grupos: Grupo[];
  contexto_referencia: Record<string, number>;
  municipios: Municipio[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  evaluacion: any;
  t7_pares: { k: number; modelo_a: string; modelo_b: string; ARI: number }[];
  umbrales_modelos: Record<string, string | number | boolean>[];
  arbol: { nodos: NodoArbol[]; importancia: Record<string, number> };
}

/** Posiciones y perfil de cada sección: lo mínimo para la portada. */
export interface Geo {
  n: number;
  /** coordenadas normalizadas: x ∈ [0, w], y ∈ [0, h] (y hacia abajo) */
  x: Float32Array;
  y: Float32Array;
  grupo: Uint8Array;
  w: number;
  h: number;
}

/** Atributos por sección (carga diferida). */
export interface Attr {
  seccion: Uint16Array;
  mun: Uint16Array;
  ln: Uint16Array;
  /** participación relativa al país (pp) por elección: r[0]=2009 … r[5]=2024 */
  r: Float32Array[];
  zv: Float32Array;
  zt: Float32Array;
  entidad: Uint8Array;
  robustez: Uint8Array;
  tipo: Uint8Array;
  imputadas: Uint8Array;
  /** sid = entidad·10000 + sección, ordenado ascendente */
  sid: Uint32Array;
}
