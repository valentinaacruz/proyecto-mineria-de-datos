export function Pie() {
  return (
    <footer className="pie">
      <p className="cierre" data-beat>
        2027 se juega <span>sección por sección</span>
      </p>
      <div>
        <p style={{ margin: "0 0 6px" }}>
          <b>Pulso Electoral</b> · Trayectorias de participación electoral en México: segmentación de secciones electorales 2009–2024.
        </p>
        <p style={{ margin: 0 }}>Valentina Cruz Mendoza · Abraham Nava Villavicencio · Leonardo Negrete Mancera · José Julián Pérez Bustamante</p>
      </div>
      <div style={{ maxWidth: 420 }}>
        Los perfiles resumen patrones de participación de secciones electorales: no describen personas ni permiten inferir comportamientos individuales, y no son juicios
        sobre la calidad de las elecciones. Datos públicos del INE, INEGI y CONEVAL.
      </div>
    </footer>
  );
}
