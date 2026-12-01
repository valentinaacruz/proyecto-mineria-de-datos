import { useEffect, useMemo, useRef, useState } from "react";
import { useDatos } from "../data/DataContext";
import { cargarContornos } from "../data/load";
import { Relieve3D } from "../gl/Relieve3D";
import { webglDisponible } from "../gl/Escenario";
import { PERFILES, ORDEN } from "../lib/perfiles";
import { num, pct, pp, prefiereMenosMovimiento } from "../lib/format";

const ANIOS = [2009, 2012, 2015, 2018, 2021, 2024];
const PRES = new Set([2012, 2018, 2024]);

/**
 * 05 · El relieve. El mapa de secciones levantado en 3D: altura = participación relativa al país
 * en la elección elegida; el plano de vidrio = participación nacional. Capítulo propio, no fondo.
 */
export function Relieve() {
  const { res, geo, attr } = useDatos();
  const ref = useRef<HTMLElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const motor = useRef<Relieve3D | null>(null);
  const yaEntro = useRef(false);
  const [anio, setAnio] = useState(5);
  const [modo, setModo] = useState<"perfil" | "dif">("perfil");
  const [aislado, setAislado] = useState(-1);
  const [estado, setEstado] = useState(0);
  const [sel, setSel] = useState(-1);
  const [inmersivo, setInmersivo] = useState(false);
  const [play, setPlay] = useState(false);
  const [ayuda, setAyuda] = useState(true);
  const conGL = useMemo(() => webglDisponible(), []);

  // motor 3D: se crea cuando llegan los atributos por sección
  useEffect(() => {
    if (!attr || !lienzo.current || !conGL) return;
    const m = new Relieve3D(lienzo.current, geo, attr, prefiereMenosMovimiento());
    motor.current = m;
    m.onPick = (i) => {
      setSel(i);
      setAyuda(false);
      m.seleccionar(i);
    };
    let vivo = true;
    cargarContornos().then((s) => vivo && m.setContornos(s));
    const io = new IntersectionObserver(
      ([e]) => {
        m.setVisible(e.isIntersecting);
        if (e.isIntersecting && e.intersectionRatio > 0.3 && !yaEntro.current) {
          yaEntro.current = true;
          m.intro();
        }
      },
      { threshold: [0, 0.3, 0.6] },
    );
    if (ref.current) io.observe(ref.current);
    return () => {
      vivo = false;
      io.disconnect();
      m.dispose();
      motor.current = null;
    };
  }, [attr, geo, conGL]);

  // reproducción: recorre las seis elecciones
  useEffect(() => {
    if (!play) return;
    const t = setInterval(() => setAnio((a) => (a + 1) % 6), 2300);
    return () => clearInterval(t);
  }, [play]);
  useEffect(() => motor.current?.anio(anio), [anio]);
  useEffect(() => motor.current?.color(modo), [modo]);
  useEffect(() => motor.current?.aislar(aislado), [aislado]);

  // modo inmersivo: pantalla completa dentro de la página, Esc para salir
  useEffect(() => {
    motor.current?.setInmersivo(inmersivo);
    document.body.classList.toggle("relieve-abierto", inmersivo);
    if (!inmersivo) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setInmersivo(false);
    window.addEventListener("keydown", k);
    return () => {
      window.removeEventListener("keydown", k);
      document.body.classList.remove("relieve-abierto");
    };
  }, [inmersivo]);

  // rectángulo de cada entidad (para volar)
  const entidades = useMemo(() => {
    if (!attr) return [];
    const b = new Map<number, [number, number, number, number]>();
    for (let i = 0; i < geo.n; i++) {
      const e = attr.entidad[i];
      const r = b.get(e) ?? [Infinity, Infinity, -Infinity, -Infinity];
      r[0] = Math.min(r[0], geo.x[i]);
      r[1] = Math.min(r[1], geo.y[i]);
      r[2] = Math.max(r[2], geo.x[i]);
      r[3] = Math.max(r[3], geo.y[i]);
      b.set(e, r);
    }
    return [...b.entries()]
      .map(([e, bbox]) => ({ e, bbox, nom: res.entidades[String(e)]?.nom ?? String(e) }))
      .sort((a, z) => a.nom.localeCompare(z.nom, "es"));
  }, [attr, geo, res]);

  // cuántas secciones quedan sobre y bajo el vidrio en la elección elegida
  const conteo = useMemo(() => {
    if (!attr) return null;
    return attr.r.map((v) => {
      let arriba = 0, abajo = 0;
      for (let i = 0; i < v.length; i++) {
        if (v[i] > 0) arriba++;
        else if (v[i] < 0) abajo++;
      }
      return { arriba, abajo };
    });
  }, [attr]);

  const volar = (e: number) => {
    setEstado(e);
    const ent = entidades.find((x) => x.e === e);
    motor.current?.volar(ent ? ent.bbox : null);
  };

  const ficha = sel >= 0 && attr ? <Ficha i={sel} anio={anio} cerrar={() => { setSel(-1); motor.current?.seleccionar(-1); }} /> : null;
  const nac = res.nacional[anio];
  const c = conteo?.[anio];

  return (
    <section className="relieve" id="relieve" ref={ref} aria-labelledby="rel-tit">
      <div className={"relieve-marco" + (inmersivo ? " inmersivo" : "")}>
        {conGL ? (
          <div className="relieve-lienzo">
            <canvas
              ref={lienzo}
              role="img"
              aria-label="Mapa 3D de México: una torre por sección electoral. La altura es la participación de la sección frente a la del país en la elección elegida."
            />
          </div>
        ) : (
          <div className="relieve-sin">Este capítulo necesita WebGL 2, que tu navegador no tiene activado.</div>
        )}
        {!attr && conGL && <div className="relieve-carga">Levantando 60,934 secciones…</div>}

        <div className="relieve-cab">
          <p className="ceja">05 · El relieve</p>
          <h2 className="h-escena" id="rel-tit" data-beat>
            Levanta el mapa
          </h2>
          <p className="relieve-lead">
            Cada torre es una sección, en su lugar. Sube si votó más que el país en esa elección; se hunde bajo el vidrio si votó menos.
          </p>
        </div>

        <div className="relieve-anio" aria-live="polite">
          <div className="a">{ANIOS[anio]}</div>
          <div className="t">{PRES.has(ANIOS[anio]) ? "Presidencial" : "Intermedia"}</div>
          <div className="p">
            Vidrio = participación nacional <b>{pct(nac.participacion)}</b>
          </div>
          {c && (
            <div className="cuenta">
              <span>
                <i className="sube" />
                {num(c.arriba)} arriba
              </span>
              <span>
                <i className="baja" />
                {num(c.abajo)} abajo
              </span>
            </div>
          )}
        </div>

        <div className="relieve-ctrl">
          <div className="fila anios" role="group" aria-label="Elección">
            <button className={"play" + (play ? " on" : "")} onClick={() => setPlay((p) => !p)} aria-label={play ? "Pausar" : "Recorrer las seis elecciones"}>
              {play ? "❚❚" : "▶"}
            </button>
            {ANIOS.map((a, i) => (
              <button
                key={a}
                className={i === anio ? "on" : ""}
                aria-pressed={i === anio}
                onClick={() => {
                  setPlay(false);
                  setAnio(i);
                }}
              >
                {a}
              </button>
            ))}
          </div>
          <div className="fila extra">
            <div className="seg" role="group" aria-label="Color de las torres">
              <button className={modo === "perfil" ? "on" : ""} aria-pressed={modo === "perfil"} onClick={() => setModo("perfil")}>
                <span className="pref">Color: </span>perfil
              </button>
              <button className={modo === "dif" ? "on" : ""} aria-pressed={modo === "dif"} onClick={() => setModo("dif")}>
                <span className="pref">Color: </span>diferencia
              </button>
            </div>
            <label className="volar">
              <span>Volar a</span>
              <select value={estado} onChange={(e) => volar(Number(e.target.value))} disabled={!attr}>
                <option value={0}>Todo el país</option>
                {entidades.map((x) => (
                  <option key={x.e} value={x.e}>
                    {x.nom}
                  </option>
                ))}
              </select>
            </label>
            <div className="zoom">
              <button onClick={() => motor.current?.zoom(0.7)} aria-label="Acercar">
                +
              </button>
              <button onClick={() => motor.current?.zoom(1.4)} aria-label="Alejar">
                −
              </button>
            </div>
          </div>
          <div className="fila perfiles" role="group" aria-label="Aislar un perfil">
            <button className={aislado < 0 ? "on" : ""} aria-pressed={aislado < 0} onClick={() => setAislado(-1)}>
              Todos
            </button>
            {ORDEN.map((g) => (
              <button
                key={g}
                className={aislado === g ? "on" : ""}
                aria-pressed={aislado === g}
                onClick={() => setAislado(aislado === g ? -1 : g)}
                title={PERFILES[g].nombre}
              >
                <i style={{ background: PERFILES[g].color }} />
                {PERFILES[g].corto}
              </button>
            ))}
          </div>
          <button className="relieve-entrar" onClick={() => setInmersivo((v) => !v)}>
            {inmersivo ? "✕  Salir" : "⤢  Entrar al relieve"}
          </button>
        </div>

        {ficha}
        {ayuda && !ficha && (
          <p className="relieve-ayuda">
            <span className="solo-fino">Arrastra para girar · toca una torre para ver su sección</span>
            <span className="solo-tactil">{inmersivo ? "Un dedo gira · dos acercan" : "Toca una torre"}</span>
          </p>
        )}
        <p className="relieve-nota">Altura exagerada para leer las diferencias. Recortada a ±45 puntos. Datos: INE, conteos censales.</p>
      </div>
    </section>
  );
}

function Ficha({ i, anio, cerrar }: { i: number; anio: number; cerrar: () => void }) {
  const { res, geo, attr } = useDatos();
  if (!attr) return null;
  const p = PERFILES[geo.grupo[i]];
  const ent = res.entidades[String(attr.entidad[i])]?.nom ?? "";
  const mun = res.municipios[attr.mun[i]]?.nom ?? "";
  return (
    <aside className="relieve-ficha" aria-live="polite">
      <button className="cerrar" onClick={cerrar} aria-label="Cerrar ficha">
        ✕
      </button>
      <p className="ceja">Sección {attr.seccion[i]}</p>
      <p className="lugar">
        {mun}, {ent}
      </p>
      <p className="perfil">
        <i style={{ background: p.color }} />
        {p.nombre}
      </p>
      <div className="serie">
        {ANIOS.map((a, k) => {
          const v = attr.r[k][i];
          return (
            <div key={a} className={k === anio ? "on" : ""}>
              <span>{String(a).slice(2)}</span>
              <b className={v >= 0 ? "sube" : "baja"}>{pp(v)}</b>
            </div>
          );
        })}
      </div>
      <p className="nota">
        Puntos de participación frente al país en cada elección.
        {attr.imputadas[i] > 0 && ` ${attr.imputadas[i]} elección estimada (sin dato en los conteos).`}
      </p>
    </aside>
  );
}
