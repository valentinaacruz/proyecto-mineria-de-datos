import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { gsap } from "gsap";
import type { Attr, Geo } from "../data/types";
import { PERFILES, DIVERGENTE } from "../lib/perfiles";

/**
 * Relieve: el mapa de secciones levantado en 3D.
 * Una torre por sección (60,934 instancias), en su ubicación real. La altura es la participación
 * relativa al país en la elección elegida (pp): sube sobre el plano de vidrio si votó más que el país
 * y se hunde bajo él si votó menos. El plano es la participación nacional de esa elección.
 * Escala vertical exagerada (K_ALTURA unidades por punto; el mapa mide 100 de ancho).
 */
const S = 100;
export const K_ALTURA = 0.11;
const ANCHO = 0.17;
const TOPE = 45; // pp: las alturas se recortan a ±45 puntos
const FONDO = new THREE.Color("#16112F");

const VERT = /* glsl */ `
attribute vec2 aXZ;
attribute vec3 aR0;
attribute vec3 aR1;
attribute float aGrupo;
attribute float aSeed;
attribute float aIdx;

uniform float uYear, uGrow, uK, uW, uColT, uAisla, uSel, uTime;
uniform vec3 uColores[7];
uniform vec3 uAbajo, uMedio, uArriba;

varying vec3 vColor;
varying float vNiebla;

float valor() {
  float rv[6] = float[6](aR0.x, aR0.y, aR0.z, aR1.x, aR1.y, aR1.z);
  int i = int(floor(clamp(uYear, 0.0, 4.999)));
  float f = clamp(uYear - float(i), 0.0, 1.0);
  return mix(rv[i], rv[i + 1], f);
}

vec3 divergente(float v) {
  float t = clamp(v / 14.0, -1.0, 1.0);
  float k = pow(abs(t), 0.75);
  return t < 0.0 ? mix(uMedio, uAbajo, k) : mix(uMedio, uArriba, k);
}

void main() {
  float v = valor();
  // crecimiento de entrada: de oeste a este, con algo de ruido
  float g = clamp(uGrow * 1.7 - aSeed * 0.7, 0.0, 1.0);
  g = 1.0 - pow(1.0 - g, 3.0);
  bool fuera = uAisla > -0.5 && abs(aGrupo - uAisla) > 0.5;
  bool sel = abs(aIdx - uSel) < 0.5;

  float h = clamp(v, -${TOPE.toFixed(1)}, ${TOPE.toFixed(1)}) * uK * g;
  if (fuera) h *= 0.12;
  float minimo = 0.035 * g;
  if (abs(h) < minimo) h = (v < 0.0 ? -1.0 : 1.0) * minimo;
  float w = uW * (sel ? 3.0 : 1.0);
  vec3 p = vec3(aXZ.x + position.x * w, position.y * h, aXZ.y + position.z * w);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  vec3 base = mix(uColores[int(aGrupo + 0.5)], divergente(v), uColT);
  vec3 n = normal;
  if (h < 0.0) n.y = -n.y;
  vec3 L = normalize(vec3(-0.45, 1.0, 0.6));
  float dif = max(dot(n, L), 0.0);
  float t = position.y; // 0 en el vidrio, 1 en la punta
  vec3 col = base * (0.26 + 0.42 * dif + 0.32 * t * t);
  col += base * 0.22 * smoothstep(0.9, 1.0, t);
  col = min(col, base * 1.08 + 0.04);
  if (h < 0.0) col *= 0.6; // visto a través del vidrio
  if (fuera) col = mix(col, uMedio * 0.4, 0.8);
  if (sel) col = mix(vec3(1.0), base, 0.2 + 0.2 * sin(uTime * 5.0));
  vColor = col;
  vNiebla = smoothstep(110.0, 230.0, -mv.z);
}
`;

const FRAG = /* glsl */ `
uniform vec3 uFondo;
varying vec3 vColor;
varying float vNiebla;
void main() {
  gl_FragColor = vec4(mix(vColor, uFondo, vNiebla), 1.0);
}
`;

THREE.ColorManagement.enabled = false;

export class Relieve3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private material: THREE.ShaderMaterial;
  private geometry: THREE.InstancedBufferGeometry;
  private vidrio: THREE.Mesh;
  private lineas: THREE.LineSegments | null = null;
  private raf = 0;
  private visible = false;
  private t0 = performance.now();
  private ro: ResizeObserver;
  private reanudar = 0;
  private inmersivo = false;
  private tactil: boolean;
  private X: Float32Array;
  private Z: Float32Array;
  private celdas: { c: number; w: number; h: number; x0: number; z0: number; inicio: Uint32Array; idx: Uint32Array };
  private abajo = { x: 0, y: 0, t: 0 };
  onPick: ((i: number) => void) | null = null;
  readonly n: number;

  constructor(
    private canvas: HTMLCanvasElement,
    private geo: Geo,
    private attr: Attr,
    private reducido: boolean,
  ) {
    this.n = geo.n;
    this.tactil = window.matchMedia("(pointer: coarse)").matches;
    const movil = window.innerWidth < 820;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !movil, powerPreference: "high-performance" });
    this.renderer.setClearColor(FONDO, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, movil ? 1.5 : 2));

    this.camera = new THREE.PerspectiveCamera(36, 1, 0.5, 700);

    // --- torres ---
    const n = geo.n;
    const caja = new THREE.BoxGeometry(1, 1, 1);
    caja.translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = caja.index;
    g.setAttribute("position", caja.getAttribute("position"));
    g.setAttribute("normal", caja.getAttribute("normal"));
    g.instanceCount = n;
    const xz = new Float32Array(n * 2);
    const r0 = new Float32Array(n * 3);
    const r1 = new Float32Array(n * 3);
    const grupo = new Float32Array(n);
    const seed = new Float32Array(n);
    const idx = new Float32Array(n);
    this.X = new Float32Array(n);
    this.Z = new Float32Array(n);
    let s = 20261130;
    const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < n; i++) {
      const X = (geo.x[i] - geo.w / 2) * S;
      const Z = (geo.y[i] - geo.h / 2) * S;
      this.X[i] = X;
      this.Z[i] = Z;
      xz[i * 2] = X;
      xz[i * 2 + 1] = Z;
      for (let k = 0; k < 3; k++) {
        r0[i * 3 + k] = attr.r[k][i];
        r1[i * 3 + k] = attr.r[k + 3][i];
      }
      grupo[i] = geo.grupo[i];
      seed[i] = Math.min(1, Math.max(0, (geo.x[i] / geo.w) * 0.6 + rnd() * 0.4));
      idx[i] = i;
    }
    g.setAttribute("aXZ", new THREE.InstancedBufferAttribute(xz, 2));
    g.setAttribute("aR0", new THREE.InstancedBufferAttribute(r0, 3));
    g.setAttribute("aR1", new THREE.InstancedBufferAttribute(r1, 3));
    g.setAttribute("aGrupo", new THREE.InstancedBufferAttribute(grupo, 1));
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 1));
    g.setAttribute("aIdx", new THREE.InstancedBufferAttribute(idx, 1));
    this.geometry = g;

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
      uniforms: {
        uYear: { value: 5 },
        uGrow: { value: reducido ? 1 : 0 },
        uK: { value: K_ALTURA },
        uW: { value: ANCHO },
        uColT: { value: 0 },
        uAisla: { value: -1 },
        uSel: { value: -1 },
        uTime: { value: 0 },
        uColores: { value: PERFILES.map((p) => new THREE.Color(p.color)) },
        uAbajo: { value: new THREE.Color(DIVERGENTE.abajo) },
        uMedio: { value: new THREE.Color(DIVERGENTE.medio) },
        uArriba: { value: new THREE.Color(DIVERGENTE.arriba) },
        uFondo: { value: FONDO },
      },
    });
    const torres = new THREE.Mesh(g, this.material);
    torres.frustumCulled = false;
    this.scene.add(torres);

    // --- plano de vidrio: la participación nacional ---
    const vg = new THREE.PlaneGeometry(S * geo.w * 1.06, S * geo.h * 1.1);
    vg.rotateX(-Math.PI / 2);
    this.vidrio = new THREE.Mesh(
      vg,
      new THREE.MeshBasicMaterial({ color: 0xb4a6f2, transparent: true, opacity: 0.075, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.vidrio.renderOrder = 2;
    this.scene.add(this.vidrio);
    const marco = new THREE.LineSegments(
      new THREE.EdgesGeometry(vg),
      new THREE.LineBasicMaterial({ color: 0xb4a6f2, transparent: true, opacity: 0.35, depthWrite: false }),
    );
    marco.renderOrder = 3;
    this.scene.add(marco);

    // --- índice espacial para tocar torres ---
    this.celdas = this.indexar(0.6);

    // --- cámara y controles ---
    this.controls = new OrbitControls(this.camera, canvas);
    const c = this.controls;
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.rotateSpeed = 0.55;
    c.zoomSpeed = 0.8;
    c.minDistance = 3;
    c.maxDistance = 190;
    c.maxPolarAngle = 1.45;
    c.screenSpacePanning = false;
    c.autoRotateSpeed = 0.35;
    c.addEventListener("start", () => {
      c.autoRotate = false;
      clearTimeout(this.reanudar);
    });
    c.addEventListener("end", () => this.programarGiro());
    c.addEventListener("change", () => {
      // el objetivo no sale del territorio
      const lx = (S * geo.w) / 2, lz = (S * geo.h) / 2;
      c.target.x = Math.max(-lx, Math.min(lx, c.target.x));
      c.target.z = Math.max(-lz, Math.min(lz, c.target.z));
      c.target.y = 0;
    });
    this.vistaInicial(this.reducido ? "final" : "cenital");
    this.setInmersivo(false);

    canvas.addEventListener("pointerdown", this.alBajar);
    canvas.addEventListener("pointerup", this.alSubir);

    this.ro = new ResizeObserver(() => this.redimensionar());
    this.ro.observe(canvas.parentElement ?? canvas);
    this.redimensionar();
    this.loop = this.loop.bind(this);
  }

  /** Fronteras estatales sobre el vidrio. */
  setContornos(seg: Float32Array) {
    if (this.lineas) return;
    const pos = new Float32Array((seg.length / 2) * 3);
    for (let i = 0, j = 0; i < seg.length; i += 2, j += 3) {
      pos[j] = (seg[i] - this.geo.w / 2) * S;
      pos[j + 1] = 0.02;
      pos[j + 2] = (seg[i + 1] - this.geo.h / 2) * S;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.lineas = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xcfc8e8, transparent: true, opacity: 0.32, depthWrite: false }));
    this.lineas.renderOrder = 3;
    this.scene.add(this.lineas);
  }

  private indexar(c: number) {
    const x0 = (-this.geo.w / 2) * S - 1, z0 = (-this.geo.h / 2) * S - 1;
    const w = Math.ceil((this.geo.w * S + 2) / c), h = Math.ceil((this.geo.h * S + 2) / c);
    const cuenta = new Uint32Array(w * h + 1);
    const celda = new Uint32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const k = Math.floor((this.Z[i] - z0) / c) * w + Math.floor((this.X[i] - x0) / c);
      celda[i] = k;
      cuenta[k + 1]++;
    }
    for (let k = 0; k < w * h; k++) cuenta[k + 1] += cuenta[k];
    const inicio = cuenta.slice();
    const idx = new Uint32Array(this.n);
    const pos = cuenta.slice();
    for (let i = 0; i < this.n; i++) idx[pos[celda[i]]++] = i;
    return { c, w, h, x0, z0, inicio, idx };
  }

  /** Distancia para que el país quepa en pantalla con la relación de aspecto actual. */
  private distPais() {
    const a = this.camera.aspect;
    const v = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const hfov = Math.atan(Math.tan(v) * a);
    const porAncho = (S * this.geo.w * 0.5) / Math.tan(hfov);
    const porAlto = (S * this.geo.h * 0.62) / Math.tan(v);
    return Math.max(porAncho, porAlto) * 0.98;
  }

  private colocar(target: THREE.Vector3, dist: number, polar: number, az: number) {
    const sph = new THREE.Spherical(dist, polar, az);
    const off = new THREE.Vector3().setFromSpherical(sph);
    return target.clone().add(off);
  }

  /** Pose del país completo. En vertical, la cámara mira a lo largo del país (de Yucatán hacia Baja California). */
  private pose() {
    if (this.camera.aspect < 0.9) return { d: 92, p: 1.0, a: 0.95 };
    return { d: this.distPais() * 0.92, p: 0.95, a: -0.3 };
  }

  private vistaInicial(tipo: "cenital" | "final") {
    const t = new THREE.Vector3(0, 0, 2);
    const d = this.distPais();
    this.controls.target.copy(t);
    this.camera.position.copy(tipo === "cenital" ? this.colocar(t, d * 1.05, 0.001, 0) : this.colocar(t, this.pose().d, this.pose().p, this.pose().a));
    this.camera.lookAt(t);
    this.controls.update();
  }

  /** Entrada: el mapa plano (visto desde arriba) se inclina y las torres crecen. */
  intro() {
    const u = this.material.uniforms;
    if (this.reducido) {
      u.uGrow.value = 1;
      this.vistaInicial("final");
      return;
    }
    this.vistaInicial("cenital");
    u.uGrow.value = 0;
    const t = this.controls.target.clone();
    const d0 = this.distPais() * 1.05;
    const fin = this.pose();
    const o = { p: 0.001, d: d0, a: 0 };
    this.controls.enabled = false;
    gsap.to(o, {
      p: fin.p,
      d: fin.d,
      a: fin.a,
      duration: 3.6,
      ease: "power2.inOut",
      delay: 0.3,
      onUpdate: () => {
        this.camera.position.copy(this.colocar(t, o.d, o.p, o.a));
        this.camera.lookAt(t);
      },
      onComplete: () => {
        this.setInmersivo(this.inmersivo);
        this.programarGiro(1500);
      },
    });
    gsap.to(u.uGrow, { value: 1, duration: 3.2, delay: 0.8, ease: "none" });
  }

  /** Vuela a un rectángulo del mapa (coordenadas normalizadas) o al país completo. */
  volar(bbox: [number, number, number, number] | null, dur = 2.2) {
    const c = this.controls;
    let target: THREE.Vector3, dist: number;
    if (!bbox) {
      target = new THREE.Vector3(0, 0, 2);
      dist = this.pose().d;
    } else {
      const [x0, y0, x1, y1] = bbox;
      target = new THREE.Vector3(((x0 + x1) / 2 - this.geo.w / 2) * S, 0, ((y0 + y1) / 2 - this.geo.h / 2) * S);
      const r = (Math.max(x1 - x0, y1 - y0) * S) / 2;
      dist = Math.max(18, Math.min(120, r * 2.4 + 14));
    }
    const az = c.getAzimuthalAngle();
    const destino = this.colocar(target, dist, bbox ? 0.78 : 0.95, az);
    c.autoRotate = false;
    clearTimeout(this.reanudar);
    const d = this.reducido ? 0 : dur;
    gsap.to(c.target, { x: target.x, y: 0, z: target.z, duration: d, ease: "power3.inOut", overwrite: true });
    gsap.to(this.camera.position, {
      x: destino.x,
      y: destino.y,
      z: destino.z,
      duration: d,
      ease: "power3.inOut",
      overwrite: true,
      onComplete: () => this.programarGiro(),
    });
  }

  zoom(f: number) {
    const c = this.controls;
    const off = this.camera.position.clone().sub(c.target);
    const len = Math.max(c.minDistance, Math.min(c.maxDistance, off.length() * f));
    off.setLength(len);
    const p = c.target.clone().add(off);
    gsap.to(this.camera.position, { x: p.x, y: p.y, z: p.z, duration: this.reducido ? 0 : 0.6, ease: "power2.out", overwrite: true });
  }

  anio(i: number, dur = 1.4) {
    gsap.to(this.material.uniforms.uYear, { value: i, duration: this.reducido ? 0 : dur, ease: "power2.inOut", overwrite: true });
  }

  color(modo: "perfil" | "dif") {
    gsap.to(this.material.uniforms.uColT, { value: modo === "dif" ? 1 : 0, duration: this.reducido ? 0 : 0.9, ease: "power2.inOut", overwrite: true });
  }

  aislar(g: number) {
    this.material.uniforms.uAisla.value = g;
  }

  seleccionar(i: number) {
    this.material.uniforms.uSel.value = i;
  }

  /** En línea: no roba el desplazamiento de la página. Inmersivo: giro, zoom y paneo completos. */
  setInmersivo(v: boolean) {
    this.inmersivo = v;
    this.encuadrar();
    const c = this.controls;
    c.enabled = v || !this.tactil;
    c.enableZoom = v;
    c.enablePan = v;
    this.canvas.style.touchAction = v ? "none" : "pan-y";
    if (v) {
      c.autoRotate = false;
      clearTimeout(this.reanudar);
    } else this.programarGiro(2500);
  }

  private programarGiro(ms = 6000) {
    clearTimeout(this.reanudar);
    if (this.reducido || this.inmersivo) return;
    this.reanudar = window.setTimeout(() => (this.controls.autoRotate = true), ms);
  }

  private alBajar = (e: PointerEvent) => {
    this.abajo = { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  private alSubir = (e: PointerEvent) => {
    const dx = e.clientX - this.abajo.x, dy = e.clientY - this.abajo.y;
    if (dx * dx + dy * dy > 49 || performance.now() - this.abajo.t > 600) return;
    const r = this.canvas.getBoundingClientRect();
    const i = this.elegir(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.onPick?.(i);
  };

  /** Altura (en unidades) de la torre i con la elección y el aislamiento actuales. */
  private altura(i: number) {
    const u = this.material.uniforms;
    const y = Math.max(0, Math.min(5, u.uYear.value));
    const k = Math.min(4, Math.floor(y));
    const f = y - k;
    const v = this.attr.r[k][i] * (1 - f) + this.attr.r[k + 1][i] * f;
    let h = Math.max(-TOPE, Math.min(TOPE, v)) * K_ALTURA;
    if (u.uAisla.value > -0.5 && this.geo.grupo[i] !== u.uAisla.value) h *= 0.12;
    if (Math.abs(h) < 0.035) h = (v < 0 ? -1 : 1) * 0.035;
    return h;
  }

  /** Recorre el rayo de la cámara y devuelve la primera torre que atraviesa (o la más cercana al suelo). */
  private elegir(nx: number, ny: number): number {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const o = ray.ray.origin, d = ray.ray.direction;
    if (d.y > -1e-4) return -1;
    const yMax = TOPE * K_ALTURA + 0.1, yMin = -yMax;
    const t0 = Math.max(0, (yMax - o.y) / d.y), t1 = (yMin - o.y) / d.y;
    const hs = Math.hypot(d.x, d.z);
    const paso = Math.min((ANCHO * 0.5) / Math.max(hs, 1e-4), 0.04 / Math.abs(d.y));
    const { c, w, h, x0, z0, inicio, idx } = this.celdas;
    const media = ANCHO * 0.75;
    const pasos = Math.min(6000, Math.ceil((t1 - t0) / paso));
    for (let s = 0; s <= pasos; s++) {
      const t = t0 + s * paso;
      const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
      const cx = Math.floor((px - x0) / c), cz = Math.floor((pz - z0) / c);
      if (cx < 0 || cz < 0 || cx >= w || cz >= h) continue;
      for (let zz = Math.max(0, cz - 1); zz <= Math.min(h - 1, cz + 1); zz++) {
        for (let xx = Math.max(0, cx - 1); xx <= Math.min(w - 1, cx + 1); xx++) {
          const k = zz * w + xx;
          for (let j = inicio[k]; j < inicio[k + 1]; j++) {
            const i = idx[j];
            if (Math.abs(this.X[i] - px) > media || Math.abs(this.Z[i] - pz) > media) continue;
            const hi = this.altura(i);
            if (py <= Math.max(0, hi) + 0.02 && py >= Math.min(0, hi) - 0.02) return i;
          }
        }
      }
    }
    // sin impacto: la sección más cercana al punto del vidrio, si está cerca
    const tg = -o.y / d.y;
    const gx = o.x + d.x * tg, gz = o.z + d.z * tg;
    const cx = Math.floor((gx - x0) / c), cz = Math.floor((gz - z0) / c);
    let mejor = -1, md = 0.8 * 0.8;
    for (let zz = Math.max(0, cz - 2); zz <= Math.min(h - 1, cz + 2); zz++)
      for (let xx = Math.max(0, cx - 2); xx <= Math.min(w - 1, cx + 2); xx++) {
        const k = zz * w + xx;
        for (let j = inicio[k]; j < inicio[k + 1]; j++) {
          const i = idx[j];
          const dd = (this.X[i] - gx) ** 2 + (this.Z[i] - gz) ** 2;
          if (dd < md) {
            md = dd;
            mejor = i;
          }
        }
      }
    return mejor;
  }

  setVisible(v: boolean) {
    this.visible = v;
    if (v && !this.raf) this.raf = requestAnimationFrame(this.loop);
  }

  private redimensionar() {
    const el = this.canvas.parentElement ?? this.canvas;
    const W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    this.renderer.setSize(W, H, false);
    this.canvas.style.width = W + "px";
    this.canvas.style.height = H + "px";
    this.camera.aspect = W / H;
    this.encuadrar(W, H);
    if (!this.visible) this.renderer.render(this.scene, this.camera);
  }

  /** Desplaza el centro de la proyección: en escritorio el país se corre a la derecha (el título va a la izquierda). */
  private encuadrar(W = this.canvas.clientWidth, H = this.canvas.clientHeight) {
    if (!W || !H) return;
    const ancho = W >= 820 && !this.inmersivo;
    this.camera.setViewOffset(W, H, ancho ? -Math.round(W * 0.09) : 0, ancho ? -Math.round(H * 0.05) : this.inmersivo ? 0 : -Math.round(H * 0.07), W, H);
    this.camera.updateProjectionMatrix();
  }

  private loop() {
    if (!this.visible) {
      this.raf = 0;
      return;
    }
    this.material.uniforms.uTime.value = (performance.now() - this.t0) / 1000;
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.loop);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.reanudar);
    this.ro.disconnect();
    this.canvas.removeEventListener("pointerdown", this.alBajar);
    this.canvas.removeEventListener("pointerup", this.alSubir);
    this.controls.dispose();
    this.geometry.dispose();
    this.material.dispose();
    this.renderer.dispose();
  }
}
