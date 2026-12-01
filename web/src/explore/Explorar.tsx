import { useRef } from "react";
import { ExploradorPerfiles } from "../components/ExploradorPerfiles";
import { ExploradorTerritorio } from "../components/ExploradorTerritorio";
import { Arbol, ComparaContexto, Importancia } from "../components/Arbol";
import { Metodologia } from "../scenes/Metodologia";
import { useDatos } from "../data/DataContext";
import { num, millones } from "../lib/format";

const PESTANAS = [
  { id: "perfiles", t: "Perfiles y trayectorias" },
  { id: "territorio", t: "Mapa y secciones" },
  { id: "contexto", t: "Contexto y árbol" },
  { id: "metodologia", t: "Metodología" },
];

export default function Explorar({ pestana }: { pestana: string }) {
  const { res } = useDatos();
  const actual = PESTANAS.some((p) => p.id === pestana) ? pestana : "perfiles";
  const tabs = useRef<HTMLDivElement>(null);
  const ir = (id: string) => {
    window.location.hash = "#/explorar/" + id;
  };
  const teclas = (e: React.KeyboardEvent) => {
    const i = PESTANAS.findIndex((p) => p.id === actual);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const j = (i + (e.key === "ArrowRight" ? 1 : PESTANAS.length - 1)) % PESTANAS.length;
      ir(PESTANAS[j].id);
      requestAnimationFrame(() => tabs.current?.querySelectorAll<HTMLButtonElement>("button")[j]?.focus());
    }
  };
  return (
    <main className="explorar" id="contenido">
      <div className="explorar-cab">
        <div>
          <p className="ceja">Modo exploración</p>
          <h1 className="h-escena" style={{ fontSize: "clamp(32px, 5vw, 64px)" }}>
            Explora los datos
          </h1>
        </div>
        <p className="lead" style={{ fontSize: 16 }}>
          {num(res.meta.N)} secciones · {millones(res.meta.ln_total)} en lista nominal · 7 perfiles · 6 elecciones. Las mismas cifras del recorrido, para consultarlas
          a tu ritmo.
        </p>
      </div>
      <div className="pestanas" role="tablist" aria-label="Secciones del explorador" ref={tabs} onKeyDown={teclas}>
        {PESTANAS.map((p) => (
          <button key={p.id} role="tab" aria-selected={actual === p.id} tabIndex={actual === p.id ? 0 : -1} onClick={() => ir(p.id)} id={"tab-" + p.id} aria-controls={"panel-" + p.id}>
            {p.t}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={"panel-" + actual} aria-labelledby={"tab-" + actual} className={"explorar-cuerpo" + (actual === "territorio" || actual === "metodologia" ? " sin-pad" : "")}>
        {actual === "perfiles" && <ExploradorPerfiles />}
        {actual === "territorio" && <ExploradorTerritorio ruedaLibre />}
        {actual === "contexto" && (
          <div className="claro" style={{ background: "var(--paper)", color: "var(--ink)", margin: "-32px calc(-1 * var(--pad)) -64px", padding: "40px var(--pad) 64px" }}>
            <div className="explica-grid">
              <div>
                <p className="ceja">Importancia en el árbol</p>
                <Importancia />
                <p className="nota" style={{ marginTop: 10 }}>
                  Árbol CART de profundidad 4 sobre 36 variables de contexto; exactitud balanceada de {num(res.evaluacion.T6.exactitud_balanceada_cv, 3)} en
                  validación cruzada por entidad (azar: {num(res.evaluacion.T6.azar_balanceado_1_sobre_k, 3)}).
                </p>
              </div>
              <div>
                <p className="ceja">Recorre el árbol</p>
                <Arbol />
              </div>
            </div>
            <div className="ctxcomp">
              <p className="ceja">Compara los perfiles</p>
              <ComparaContexto />
            </div>
          </div>
        )}
        {actual === "metodologia" && <Metodologia compacto />}
      </div>
    </main>
  );
}
