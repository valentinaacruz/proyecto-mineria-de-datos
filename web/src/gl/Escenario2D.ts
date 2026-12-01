import type { Attr, Geo } from "../data/types";
import { PERFILES, DIVERGENTE } from "../lib/perfiles";
import type { Disposicion, Encuadre, ModoColor } from "./Escenario";
import { interpolateRgb } from "d3";

/**
 * Respaldo sin WebGL2: dibuja el mapa de secciones en un canvas 2D, sin transiciones espaciales.
 * Mantiene la misma interfaz que Escenario para que las escenas no tengan que distinguirlos.
 */
export class Escenario2D {
  private ctx: CanvasRenderingContext2D;
  private modo: ModoColor = "neutro";
  private anioI = 0;
  private hl = -1;
  private enc: Encuadre = "hero";
  private attr: Attr | null = null;
  attrListo = false;
  onResize: (() => void) | null = null;

  constructor(private canvas: HTMLCanvasElement, private geo: Geo) {
    this.ctx = canvas.getContext("2d")!;
    this.dibujar = this.dibujar.bind(this);
    window.addEventListener("resize", this.dibujar);
    this.dibujar();
  }
  setAttr(a: Attr) {
    this.attr = a;
    this.attrListo = true;
    this.dibujar();
  }
  ir(_d: Disposicion, e: Encuadre) {
    this.enc = e === "nube" ? "hero" : e;
    this.dibujar();
  }
  color(m: ModoColor) {
    this.modo = m;
    this.dibujar();
  }
  anio(i: number) {
    this.anioI = Math.round(i);
    this.dibujar();
  }
  resaltar(g: number) {
    this.hl = g;
    this.dibujar();
  }
  setVisible() {}
  centrosConstelacion() {
    return [];
  }
  aPantalla() {
    return { x: -999, y: -999 };
  }
  dispose() {
    window.removeEventListener("resize", this.dibujar);
  }

  private dibujar() {
    const W = window.innerWidth, H = window.innerHeight, pr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = W * pr;
    this.canvas.height = H * pr;
    this.canvas.style.width = W + "px";
    this.canvas.style.height = H + "px";
    const c = this.ctx;
    c.setTransform(pr, 0, 0, pr, 0, 0);
    c.clearRect(0, 0, W, H);
    const movil = W < 820;
    const r = this.enc === "hero"
      ? movil ? { x: 0.02, y: 0.34, w: 0.96, h: 0.6 } : { x: 0.36, y: 0.1, w: 0.62, h: 0.84 }
      : this.enc === "derecha" ? (movil ? { x: 0.03, y: 0.1, w: 0.94, h: 0.5 } : { x: 0.4, y: 0.1, w: 0.57, h: 0.82 })
      : movil ? { x: 0.03, y: 0.1, w: 0.94, h: 0.55 } : { x: 0.06, y: 0.12, w: 0.88, h: 0.8 };
    const g = this.geo;
    const s = Math.min((r.w * W) / g.w, (r.h * H) / g.h);
    const ox = (r.x + r.w / 2) * W - (g.w / 2) * s, oy = (r.y + r.h / 2) * H - (g.h / 2) * s;
    const abajo = interpolateRgb(DIVERGENTE.medio, DIVERGENTE.abajo);
    const arriba = interpolateRgb(DIVERGENTE.medio, DIVERGENTE.arriba);
    for (let i = 0; i < g.n; i++) {
      let col = "#CFC8E8";
      if (this.modo === "perfil") col = PERFILES[g.grupo[i]].color;
      else if (this.modo === "anio" && this.attr) {
        const v = Math.max(-1, Math.min(1, this.attr.r[this.anioI][i] / 14));
        col = v < 0 ? abajo(-v) : arriba(v);
      }
      c.globalAlpha = this.hl >= 0 && g.grupo[i] !== this.hl ? 0.08 : 0.85;
      c.fillStyle = col;
      c.fillRect(ox + g.x[i] * s, oy + g.y[i] * s, 1.6, 1.6);
    }
    c.globalAlpha = 1;
  }
}
