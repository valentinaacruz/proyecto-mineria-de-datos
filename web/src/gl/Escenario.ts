import * as THREE from "three";
import { gsap } from "gsap";
import type { Attr, Geo } from "../data/types";
import { PERFILES, ORDEN, DIVERGENTE } from "../lib/perfiles";

/**
 * Escenario de partículas: una partícula por sección electoral (60,934).
 * Disposiciones:
 *   nube        polvo disperso (entrada)
 *   mapa        centroide real de la sección (EPSG:6372, normalizado)
 *   forma       plano vaivén (x) × tendencia (y), variables z de la tipología
 *   constelacion 7 discos, uno por perfil, con el núcleo al centro y la frontera al borde
 * Color: neutro · perfil · participación relativa de una elección (divergente).
 */
export type Disposicion = "nube" | "mapa" | "forma" | "constelacion";
export type Encuadre = "hero" | "centro" | "derecha" | "nube" | "izquierda";
export type ModoColor = "neutro" | "perfil" | "anio";

const DISP_ID: Record<Disposicion, number> = { nube: 0, mapa: 1, forma: 2, constelacion: 3 };
const COLOR_ID: Record<ModoColor, number> = { neutro: 0, perfil: 1, anio: 2 };

interface Rect { x: number; y: number; w: number; h: number }
type BBox = [number, number, number, number];

function encuadre(e: Encuadre, ancho: number, alto: number): Rect {
  const movil = ancho < 820 || alto > ancho * 1.15;
  switch (e) {
    case "nube":
      return { x: -0.25, y: -0.25, w: 1.5, h: 1.5 };
    case "hero":
      return movil ? { x: 0.02, y: 0.34, w: 0.96, h: 0.6 } : { x: 0.36, y: 0.1, w: 0.62, h: 0.84 };
    case "derecha":
      return movil ? { x: 0.04, y: 0.18, w: 0.92, h: 0.34 } : { x: 0.4, y: 0.1, w: 0.57, h: 0.82 };
    case "izquierda":
      return movil ? { x: 0.04, y: 0.18, w: 0.92, h: 0.34 } : { x: 0.03, y: 0.1, w: 0.57, h: 0.82 };
    default:
      return movil ? { x: 0.04, y: 0.18, w: 0.92, h: 0.34 } : { x: 0.06, y: 0.12, w: 0.88, h: 0.8 };
  }
}

const VERT = /* glsl */ `
attribute vec2 aNube;
attribute vec2 aForma;
attribute vec2 aConst;
attribute float aGrupo;
attribute float aSeed;
attribute float aRob;
attribute vec3 aR0;
attribute vec3 aR1;

uniform float uFrom, uTo, uT;
uniform vec4 uFitFrom, uFitTo;
uniform float uColFrom, uColTo, uColT;
uniform float uYear, uHighlight, uSize, uTime, uPulse, uAlpha;
uniform vec3 uColores[7];
uniform vec3 uNeutro, uAbajo, uMedio, uArriba;
uniform vec2 uCentro;

varying vec3 vColor;
varying float vAlpha;

vec2 pick(float i) {
  if (i < 0.5) return aNube;
  if (i < 1.5) return position.xy;
  if (i < 2.5) return aForma;
  return aConst;
}

vec3 divergente(float v) {
  float t = clamp(v / 14.0, -1.0, 1.0);
  float k = pow(abs(t), 0.75);
  return t < 0.0 ? mix(uMedio, uAbajo, k) : mix(uMedio, uArriba, k);
}

vec3 modo(float m) {
  if (m < 0.5) return uNeutro;
  if (m < 1.5) return uColores[int(aGrupo + 0.5)];
  float rv[6] = float[6](aR0.x, aR0.y, aR0.z, aR1.x, aR1.y, aR1.z);
  int i = int(floor(clamp(uYear, 0.0, 4.999)));
  float f = clamp(uYear - float(i), 0.0, 1.0);
  return divergente(mix(rv[i], rv[i + 1], f));
}

void main() {
  vec2 a = pick(uFrom) * uFitFrom.xy + uFitFrom.zw;
  vec2 b = pick(uTo) * uFitTo.xy + uFitTo.zw;
  float s = 0.6;
  float t = clamp(uT * (1.0 + s) - aSeed * s, 0.0, 1.0);
  t = t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  vec2 p = mix(a, b, t);
  vec2 d = b - a;
  vec2 perp = vec2(-d.y, d.x);
  p += perp * sin(t * 3.14159) * (aSeed - 0.5) * 0.35;

  // respiración muy leve
  p += vec2(sin(uTime * 0.6 + aSeed * 40.0), cos(uTime * 0.5 + aSeed * 31.0)) * 0.0012 * uPulse;
  gl_Position = vec4(p, 0.0, 1.0);

  vec3 col = mix(modo(uColFrom), modo(uColTo), uColT);

  // pulso: un anillo que se expande desde el centro del territorio cada 3.2 s
  float ciclo = fract(uTime / 3.2);
  float dist = distance(position.xy, uCentro);
  float anillo = exp(-pow((dist - ciclo * 0.75) * 22.0, 2.0)) * (1.0 - ciclo) * uPulse;
  col = mix(col, vec3(1.0, 0.36, 0.69), anillo * 0.75);

  float alpha = uAlpha;
  // en la constelación, la frontera se ve más tenue que el núcleo
  float enConst = (uTo > 2.5 ? t : 0.0) + (uFrom > 2.5 ? 1.0 - t : 0.0);
  alpha *= mix(1.0, aRob < 0.5 ? 1.0 : aRob < 2.5 ? 0.62 : 0.3, enConst);
  if (uHighlight > -0.5 && abs(aGrupo - uHighlight) > 0.5) {
    alpha *= 0.1;
    col = mix(col, uMedio, 0.6);
  }
  vColor = col;
  vAlpha = alpha;
  gl_PointSize = uSize * (1.0 + anillo * 0.8);
}
`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.3, d);
  gl_FragColor = vec4(vColor, vAlpha * a);
}
`;

// Los colores de la paleta se usan tal cual (sRGB), sin conversión a espacio lineal.
THREE.ColorManagement.enabled = false;
const hex = (h: string) => new THREE.Color(h);

export class Escenario {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private material: THREE.ShaderMaterial;
  private geometry = new THREE.BufferGeometry();
  private bbox: Record<Disposicion, BBox>;
  private estado = { from: "nube" as Disposicion, to: "nube" as Disposicion, encFrom: "nube" as Encuadre, encTo: "nube" as Encuadre };
  private raf = 0;
  private visible = true;
  private t0 = performance.now();
  private reducido: boolean;
  private tween: gsap.core.Tween | null = null;
  private constCentros: { g: number; x: number; y: number; r: number }[] = [];
  readonly n: number;
  attrListo = false;
  onResize: (() => void) | null = null;

  constructor(private canvas: HTMLCanvasElement, private geo: Geo, reducido: boolean) {
    this.reducido = reducido;
    this.n = geo.n;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    const n = geo.n;

    const pos = new Float32Array(n * 3);
    const nube = new Float32Array(n * 2);
    const forma = new Float32Array(n * 2);
    const cons = new Float32Array(n * 2);
    const grupo = new Float32Array(n);
    const seed = new Float32Array(n);
    const robA = new Float32Array(n);
    const r0 = new Float32Array(n * 3);
    const r1 = new Float32Array(n * 3);
    // pseudoaleatorio reproducible
    let s = 20261118;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = geo.x[i];
      pos[i * 3 + 1] = geo.y[i];
      grupo[i] = geo.grupo[i];
      // la semilla depende de la posición: el mapa «se arma» de oeste a este con algo de ruido
      seed[i] = Math.min(1, Math.max(0, (geo.x[i] / geo.w) * 0.55 + rnd() * 0.45));
      const ang = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd());
      nube[i * 2] = Math.cos(ang) * rad;
      nube[i * 2 + 1] = Math.sin(ang) * rad;
      forma[i * 2] = geo.x[i];
      forma[i * 2 + 1] = geo.y[i];
      cons[i * 2] = geo.x[i];
      cons[i * 2 + 1] = geo.y[i];
    }
    const g = this.geometry;
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aNube", new THREE.BufferAttribute(nube, 2));
    g.setAttribute("aForma", new THREE.BufferAttribute(forma, 2));
    g.setAttribute("aConst", new THREE.BufferAttribute(cons, 2));
    g.setAttribute("aGrupo", new THREE.BufferAttribute(grupo, 1));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    g.setAttribute("aRob", new THREE.BufferAttribute(robA, 1));
    g.setAttribute("aR0", new THREE.BufferAttribute(r0, 3));
    g.setAttribute("aR1", new THREE.BufferAttribute(r1, 3));

    this.bbox = {
      nube: [-1, -1, 1, 1],
      mapa: [0, 0, geo.w, geo.h],
      forma: [0, 0, geo.w, geo.h],
      constelacion: [0, 0, geo.w, geo.h],
    };

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uFrom: { value: 0 }, uTo: { value: 0 }, uT: { value: 1 },
        uFitFrom: { value: new THREE.Vector4() }, uFitTo: { value: new THREE.Vector4() },
        uColFrom: { value: 0 }, uColTo: { value: 0 }, uColT: { value: 1 },
        uYear: { value: 0 }, uHighlight: { value: -1 }, uSize: { value: 2 }, uTime: { value: 0 },
        uPulse: { value: 0 }, uAlpha: { value: 0.85 },
        uColores: { value: PERFILES.map((p) => hex(p.color)) },
        uNeutro: { value: hex("#CFC8E8") },
        uAbajo: { value: hex(DIVERGENTE.abajo) },
        uMedio: { value: hex(DIVERGENTE.medio) },
        uArriba: { value: hex(DIVERGENTE.arriba) },
        uCentro: { value: new THREE.Vector2(geo.w * 0.52, geo.h * 0.62) },
      },
    });
    const puntos = new THREE.Points(g, this.material);
    puntos.frustumCulled = false;
    this.scene.add(puntos);

    this.redimensionar = this.redimensionar.bind(this);
    window.addEventListener("resize", this.redimensionar);
    this.redimensionar();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Con los atributos: plano de forma, constelación y colores por elección. */
  setAttr(attr: Attr) {
    const n = this.n;
    const forma = this.geometry.getAttribute("aForma") as THREE.BufferAttribute;
    const cons = this.geometry.getAttribute("aConst") as THREE.BufferAttribute;
    const r0 = this.geometry.getAttribute("aR0") as THREE.BufferAttribute;
    const r1 = this.geometry.getAttribute("aR1") as THREE.BufferAttribute;
    const L = 3.2;
    // compresión suave de los extremos (sin acumular puntos en el borde)
    const suave = (v: number) => {
      const a = Math.abs(v), c = 2.4;
      return a <= c ? v : Math.sign(v) * (c + (L - c) * Math.tanh((a - c) / (L - c)));
    };
    const rob = this.geometry.getAttribute("aRob") as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) {
      rob.array[i] = attr.robustez[i];
      forma.array[i * 2] = suave(attr.zv[i]);
      forma.array[i * 2 + 1] = -suave(attr.zt[i]);
      r0.array[i * 3] = attr.r[0][i];
      r0.array[i * 3 + 1] = attr.r[1][i];
      r0.array[i * 3 + 2] = attr.r[2][i];
      r1.array[i * 3] = attr.r[3][i];
      r1.array[i * 3 + 1] = attr.r[4][i];
      r1.array[i * 3 + 2] = attr.r[5][i];
    }
    this.bbox.forma = [-L, -L, L, L];

    // constelación: siete discos sobre un anillo, en orden de lectura; dentro de cada disco,
    // núcleo al centro → frontera al borde (filotaxis).
    const porGrupo: number[][] = Array.from({ length: 7 }, () => []);
    for (let i = 0; i < n; i++) porGrupo[this.geo.grupo[i]].push(i);
    const paso = 1; // separación entre puntos (unidades arbitrarias)
    const radios = porGrupo.map((l) => Math.sqrt(l.length) * paso * 1.02);
    const perimetro = ORDEN.reduce((acc, g) => acc + 2 * radios[g] + 40 * paso, 0);
    const R = perimetro / (2 * Math.PI);
    let ang = -Math.PI / 2;
    this.constCentros = [];
    ORDEN.forEach((g) => {
      const arco = (2 * radios[g] + 40 * paso) / R;
      const a = ang + arco / 2;
      const cx = Math.cos(a) * R;
      const cy = Math.sin(a) * R;
      ang += arco;
      this.constCentros.push({ g, x: cx, y: cy, r: radios[g] });
      const lista = porGrupo[g].slice().sort((p, q) => attr.robustez[p] - attr.robustez[q] || p - q);
      lista.forEach((idx, j) => {
        const rr = paso * Math.sqrt(j + 0.5);
        const th = j * 2.399963;
        cons.array[idx * 2] = cx + Math.cos(th) * rr;
        cons.array[idx * 2 + 1] = cy + Math.sin(th) * rr;
      });
    });
    const ext = R + Math.max(...radios) + 10;
    this.bbox.constelacion = [-ext, -ext, ext, ext];
    rob.needsUpdate = forma.needsUpdate = cons.needsUpdate = r0.needsUpdate = r1.needsUpdate = true;
    this.attrListo = true;
  }

  private fit(d: Disposicion, e: Encuadre): THREE.Vector4 {
    const W = this.canvas.clientWidth || window.innerWidth;
    const H = this.canvas.clientHeight || window.innerHeight;
    const r = encuadre(e, W, H);
    const [x0, y0, x1, y1] = this.bbox[d];
    const bw = x1 - x0, bh = y1 - y0;
    const sc = d === "nube"
      ? Math.max((r.w * W) / bw, (r.h * H) / bh)
      : Math.min((r.w * W) / bw, (r.h * H) / bh);
    const cx = (r.x + r.w / 2) * W, cy = (r.y + r.h / 2) * H;
    const bcx = (x0 + x1) / 2, bcy = (y0 + y1) / 2;
    return new THREE.Vector4((2 * sc) / W, (-2 * sc) / H, ((cx - bcx * sc) / W) * 2 - 1, 1 - ((cy - bcy * sc) / H) * 2);
  }

  /** Posiciones de pantalla (px CSS) de los discos de la constelación en el encuadre actual. */
  centrosConstelacion(e: Encuadre = this.estado.encTo) {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const f = this.fit("constelacion", e);
    const sc = (f.x * W) / 2;
    return this.constCentros.map((c) => ({
      g: c.g,
      x: ((c.x * f.x + f.z + 1) / 2) * W,
      y: ((1 - (c.y * f.y + f.w)) / 2) * H,
      r: c.r * sc,
    }));
  }

  /** Convierte coordenadas de una disposición a px de pantalla (para ejes y etiquetas). */
  aPantalla(d: Disposicion, e: Encuadre, x: number, y: number) {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const f = this.fit(d, e);
    return { x: ((x * f.x + f.z + 1) / 2) * W, y: ((1 - (y * f.y + f.w)) / 2) * H };
  }

  private tamano(d: Disposicion) {
    const W = this.canvas.clientWidth || window.innerWidth;
    const H = this.canvas.clientHeight || window.innerHeight;
    const pr = this.renderer.getPixelRatio();
    const base = Math.min(W, H) < 600 ? 1.5 : Math.min(W, H) < 900 ? 1.9 : 2.3;
    if (d === "constelacion") {
      const f = this.fit("constelacion", this.estado.encTo);
      const unidad = (f.x * W) / 2; // px por unidad de separación
      return Math.max(1.4, Math.min(5.5, unidad * 1.55)) * pr;
    }
    if (d === "forma") return base * 0.9 * pr;
    if (d === "nube") return base * 0.8 * pr;
    return base * pr;
  }

  /** Transición entre disposiciones o encuadres. */
  ir(d: Disposicion, e: Encuadre, dur = 2.2) {
    const u = this.material.uniforms;
    // fija el punto de partida en la posición visual actual
    const actualD = u.uT.value > 0.5 ? this.estado.to : this.estado.from;
    const actualE = u.uT.value > 0.5 ? this.estado.encTo : this.estado.encFrom;
    if (actualD === d && actualE === e && u.uT.value >= 1) return;
    this.estado = { from: actualD, to: d, encFrom: actualE, encTo: e };
    u.uFrom.value = DISP_ID[actualD];
    u.uTo.value = DISP_ID[d];
    u.uFitFrom.value.copy(this.fit(actualD, actualE));
    u.uFitTo.value.copy(this.fit(d, e));
    this.tween?.kill();
    u.uT.value = 0;
    const dd = this.reducido ? 0 : dur;
    this.tween = gsap.to(u.uT, { value: 1, duration: dd, ease: "none" });
    gsap.to(u.uSize, { value: this.tamano(d), duration: this.reducido ? 0 : dur * 0.6, ease: "power2.inOut" });
    gsap.to(u.uPulse, { value: d === "mapa" && e === "hero" && !this.reducido ? 1 : 0, duration: 0.8 });
  }

  color(m: ModoColor, dur = 1.2) {
    const u = this.material.uniforms;
    const actual = u.uColT.value > 0.5 ? u.uColTo.value : u.uColFrom.value;
    if (actual === COLOR_ID[m] && u.uColT.value >= 1) return;
    u.uColFrom.value = actual;
    u.uColTo.value = COLOR_ID[m];
    u.uColT.value = 0;
    gsap.to(u.uColT, { value: 1, duration: this.reducido ? 0 : dur, ease: "power2.inOut", overwrite: true });
  }

  anio(i: number, dur = 1.1) {
    gsap.to(this.material.uniforms.uYear, { value: i, duration: this.reducido ? 0 : dur, ease: "power2.inOut", overwrite: true });
  }

  resaltar(g: number) {
    this.material.uniforms.uHighlight.value = g;
  }

  setVisible(v: boolean) {
    this.visible = v;
    if (v && !this.raf) this.raf = requestAnimationFrame(this.loop);
  }

  private redimensionar() {
    const W = window.innerWidth, H = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, W < 820 ? 1.75 : 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(W, H, false);
    this.canvas.style.width = W + "px";
    this.canvas.style.height = H + "px";
    const u = this.material.uniforms;
    u.uFitFrom.value.copy(this.fit(this.estado.from, this.estado.encFrom));
    u.uFitTo.value.copy(this.fit(this.estado.to, this.estado.encTo));
    u.uSize.value = this.tamano(this.estado.to);
    this.onResize?.();
  }

  private loop() {
    if (!this.visible) {
      this.raf = 0;
      return;
    }
    this.material.uniforms.uTime.value = this.reducido ? 0 : (performance.now() - this.t0) / 1000;
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.loop);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.redimensionar);
    this.geometry.dispose();
    this.material.dispose();
    this.renderer.dispose();
  }
}

export function webglDisponible(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!c.getContext("webgl2");
  } catch {
    return false;
  }
}
