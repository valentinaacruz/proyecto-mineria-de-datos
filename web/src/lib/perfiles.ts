/**
 * Los siete perfiles de la tipología base (K-means sobre la forma sin nivel, k = 7).
 * Nombres: «nombres de trabajo» de docs/fase5_evaluacion_despliegue.md §3.5. No pasaron
 * la prueba de nombre ciego (N3); se muestran siempre con esa advertencia.
 * Descripciones: redactadas solo con cifras de resultados/fase5 (perfiles, curvas, contexto, geografía).
 *
 * Colores: validados con el validador de paletas (modo oscuro, superficie #16112F, todos los pares):
 * banda de luminosidad, croma, separación CVD ≥ 8.5 y visión normal ≥ 15.9. El rojo ladrillo queda
 * bajo 3:1 de contraste, por lo que todos los perfiles llevan etiqueta visible y hay vista de tabla.
 */

export type Familia = "pierde" | "presidencial" | "sube";

export interface Perfil {
  id: number;
  nombre: string;
  corto: string;
  color: string;
  familia: Familia;
  descripcion: string;
  rasgo: string;
}

export const FAMILIAS: Record<Familia, { nombre: string; detalle: string }> = {
  pierde: {
    nombre: "Pierden terreno",
    detalle: "Tendencia negativa: cada elección quedan un poco más atrás del país.",
  },
  presidencial: {
    nombre: "Presidenciales fuertes, urbanos",
    detalle: "Debajo del país en intermedias, arriba en presidenciales. Casi todo urbano.",
  },
  sube: {
    nombre: "En alza, con altibajos",
    detalle: "Tendencia positiva y mucha volatilidad; contexto más rural y con más carencias.",
  },
};

export const PERFILES: Perfil[] = [
  {
    id: 0,
    nombre: "Descenso sostenido",
    corto: "Descenso",
    color: "#E4007C",
    familia: "pierde",
    rasgo: "Tendencia −1.77 pp por elección",
    descripcion:
      "Empezó por encima del país (+3.2 en 2009) y fue quedando atrás hasta −4.8 en 2024, con su punto más bajo en 2021 (−7.4). Es el perfil más grande y 70% de su lista nominal es urbana.",
  },
  {
    id: 1,
    nombre: "Intermedias fuertes, brecha de género",
    corto: "Intermedias · género",
    color: "#BB7F00",
    familia: "pierde",
    rasgo: "Vaivén −6.0 · brecha de género +9.1",
    descripcion:
      "Vota relativamente más en las intermedias que en las presidenciales y pierde terreno (de +9.0 a −2.4). La ventaja de las mujeres sobre los hombres es 9 puntos mayor que en el país. 56% de su lista nominal es rural.",
  },
  {
    id: 2,
    nombre: "Intermedias fuertes, brecha joven",
    corto: "Intermedias · jóvenes",
    color: "#BA1800",
    familia: "pierde",
    rasgo: "Vaivén −7.3 · brecha joven +7.8",
    descripcion:
      "Muy por encima del país, sobre todo en intermedias (+11.3 en 2009, +12.4 en 2015), pero su ventaja se reduce: +0.8 en 2024. Aquí los jóvenes se quedan menos atrás de los mayores que en el resto del país.",
  },
  {
    id: 3,
    nombre: "Presidenciales fuertes, urbano, en alza",
    corto: "Presidenciales · en alza",
    color: "#8354EE",
    familia: "presidencial",
    rasgo: "Vaivén +4.5 · tendencia +1.04",
    descripcion:
      "Debajo del país en intermedias y arriba en presidenciales, con tendencia al alza (−5.4 en 2009, +2.8 en 2024). 88% urbano; el contexto de mayor escolaridad y acceso a computadora.",
  },
  {
    id: 4,
    nombre: "Alza volátil con pico en 2021",
    corto: "Alza · pico 2021",
    color: "#007A99",
    familia: "sube",
    rasgo: "Tendencia +1.85 · volatilidad 7.5",
    descripcion:
      "Sube con altibajos hasta un pico de +9.3 en 2021 y regresa a +1.1 en 2024. Más rural y con más pobreza. Es el perfil menos robusto: solo 42.3% de su lista nominal es núcleo.",
  },
  {
    id: 5,
    nombre: "Regular, presidenciales fuertes, urbano",
    corto: "Regular · urbano",
    color: "#2A9CFF",
    familia: "presidencial",
    rasgo: "Volatilidad 2.0, la menor",
    descripcion:
      "El más estable de los siete: se mueve poco entre elecciones, cerca del promedio nacional y algo más fuerte en presidenciales. 92% urbano; la mitad de su lista nominal está en la Ciudad de México y el Estado de México.",
  },
  {
    id: 6,
    nombre: "Alza fuerte y volátil",
    corto: "Alza fuerte",
    color: "#00BA6D",
    familia: "sube",
    rasgo: "Tendencia +3.87 · volatilidad 9.6",
    descripcion:
      "El mayor ascenso: de −7.3 en 2009 a +16.2 en 2021 y +8.5 en 2024. Tiene la mayor pobreza extrema (19.5%) y la mayor proporción de población de lengua indígena; se concentra en Chiapas, Michoacán, Puebla y Guerrero.",
  },
];

/**
 * Estrategia propuesta por perfil (criterio N2), tal como está en el reporte final, §7.2.
 * Cada una combina tres componentes derivados de las variables de forma y de contexto con reglas fijas:
 *   objetivo  tendencia z ≤ −0.5 → frenar la caída; vaivén z ≥ 0.5 → activar en intermedias; tendencia z ≥ 0.5 → consolidar el alza
 *   foco      brecha con |z| ≥ 0.75: género + → hombres; género − → mujeres; joven + → jóvenes como multiplicadores
 *   canal     ≥ 60% urbano y ≥ 33% de viviendas con computadora → digital (perfiles 0, 3 y 5);
 *             < 33% con computadora → presencial (1, 4 y 6); cualquier otro caso → mixto (2: 58% urbano, 35% con computadora);
 *             además, ≥ 15% de población de lengua indígena → materiales en lenguas indígenas (6)
 * Dos perfiles comparten estrategia solo si coinciden en los tres; con esta definición ninguno coincide.
 * Son propuestas sin evaluar.
 */
export interface Estrategia {
  objetivo: string;
  foco: string;
  canal: string;
  mensaje: string;
  prioridad: string;
}
export const ESTRATEGIAS: Record<number, Estrategia> = {
  0: { objetivo: "frenar la caída", foco: "sin foco específico", canal: "digital y medios urbanos", mensaje: "Qué se decide en una intermedia y por qué importa en lo local.", prioridad: "prioridad alta" },
  1: { objetivo: "frenar la caída", foco: "hombres", canal: "presencial y comunitario", mensaje: "Invitación a votar dirigida a los hombres.", prioridad: "sostener" },
  2: { objetivo: "frenar la caída", foco: "jóvenes como multiplicadores", canal: "mixto", mensaje: "Jóvenes que ya votan invitan a sus familias.", prioridad: "sostener" },
  3: { objetivo: "activar en intermedias", foco: "mujeres", canal: "digital y medios urbanos", mensaje: "Recordatorios y qué se elige en 2027, dirigidos a las mujeres.", prioridad: "prioridad alta" },
  4: { objetivo: "consolidar el alza", foco: "sin foco específico", canal: "presencial y comunitario", mensaje: "Recordatorios y logística cercana para repetir la participación de 2021.", prioridad: "sostener" },
  5: { objetivo: "activar en intermedias", foco: "sin foco específico", canal: "digital y medios urbanos", mensaje: "Recordatorios y qué se elige en 2027.", prioridad: "prioridad alta" },
  6: { objetivo: "consolidar el alza", foco: "jóvenes como multiplicadores", canal: "presencial y en lenguas indígenas", mensaje: "Materiales en lenguas indígenas y jóvenes como promotores.", prioridad: "sostener" },
};

/** Orden de lectura: por familia (pierden terreno → presidenciales urbanos → en alza). */
export const ORDEN = [0, 2, 1, 3, 5, 4, 6];

export const colorPerfil = (g: number) => PERFILES[g].color;

/** Diverging para la participación relativa: debajo del país (rosa) · igual (gris) · arriba (lila). */
export const DIVERGENTE = { abajo: "#E4007C", medio: "#5B5675", arriba: "#B4A6F2" };
