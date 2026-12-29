import { useState } from 'react';
import { fechaCorta, fechaHora, PARTE_CORTA } from '../lib/formato';
import type { Parte, Progreso } from '../types';

type Simulacros = Progreso['simulacros'];
const PARTES: Parte[] = ['tecnica', 'normativa'];
const [ANCHO, ALTO] = [480, 230];
const M = { arriba: 12, derecha: 8, abajo: 28, izquierda: 30 };
const MAXIMO = 30;
const y = (v: number) => M.arriba + (1 - v / MAXIMO) * (ALTO - M.arriba - M.abajo);

/** Right answers of each part in every complete mock. The table below has the same data. */
export default function Grafica({ simulacros }: { simulacros: Simulacros }) {
  const [activo, setActivo] = useState<number | null>(null);
  const n = simulacros.length;
  const x = (i: number) => M.izquierda + 8 + (n === 1 ? 0.5 : i / (n - 1)) * (ANCHO - M.izquierda - M.derecha - 16);
  const ultimo = simulacros[n - 1];
  const s = activo === null ? null : simulacros[activo];

  return (
    <figure className="grafica">
      <figcaption>
        <ul className="leyenda">{PARTES.map((p) => <li key={p} className={`serie-${p}`}><i aria-hidden="true" />{PARTE_CORTA[p]}</li>)}</ul>
        <span className="texto-suave">{s
          ? `${fechaHora(s.fecha)}: ${PARTES.map((p) => `${PARTE_CORTA[p]} ${s.aciertos[p]}`).join(' · ')}`
          : 'Aciertos en cada simulacro. Las líneas discontinuas marcan el aprobado (15) y el objetivo (25).'}</span>
      </figcaption>
      <svg viewBox={`0 0 ${ANCHO} ${ALTO}`} role="img"
        aria-label={`Evolución de ${n === 1 ? 'un simulacro' : `${n} simulacros`}. Último: ${PARTES.map((p) => `${PARTE_CORTA[p]} ${ultimo.aciertos[p]} de 30`).join(', ')}.`}
        onPointerLeave={() => setActivo(null)}>
        {[0, 15, 25, 30].map((v) => (
          <g key={v}>
            <line className={v === 15 || v === 25 ? 'guia guia--meta' : 'guia'} x1={M.izquierda} x2={ANCHO - M.derecha} y1={y(v)} y2={y(v)} />
            <text x={M.izquierda - 6} y={y(v) + 4} textAnchor="end">{v}</text>
          </g>
        ))}
        <text x={x(0)} y={ALTO - 6} textAnchor={n === 1 ? 'middle' : 'start'}>{fechaCorta(simulacros[0].fecha)}</text>
        {n > 1 && <text x={x(n - 1)} y={ALTO - 6} textAnchor="end">{fechaCorta(ultimo.fecha)}</text>}
        {activo !== null && <line className="guia guia--activa" x1={x(activo)} x2={x(activo)} y1={M.arriba} y2={ALTO - M.abajo} />}
        {PARTES.map((p) => (
          <g key={p} className={`serie-${p}`}>
            <polyline points={simulacros.map((t, i) => `${x(i)},${y(t.aciertos[p])}`).join(' ')} />
            {simulacros.map((t, i) => p === 'tecnica'
              ? <circle key={t.id} cx={x(i)} cy={y(t.aciertos[p])} r={5} />
              : <rect key={t.id} x={x(i) - 4.6} y={y(t.aciertos[p]) - 4.6} width={9.2} height={9.2} />)}
          </g>
        ))}
        {simulacros.map((t, i) => {
          const paso = n === 1 ? ANCHO : (x(1) - x(0));
          return <rect key={t.id} className="zona" x={x(i) - paso / 2} y={0} width={paso} height={ALTO} onPointerEnter={() => setActivo(i)} onPointerDown={() => setActivo(i)} />;
        })}
      </svg>
      <details>
        <summary>Ver los datos en una tabla</summary>
        <div className="tabla-marco">
          <table className="tabla">
            <thead><tr><th scope="col">Fecha</th>{PARTES.map((p) => <th key={p} scope="col">{PARTE_CORTA[p]}</th>)}</tr></thead>
            <tbody>{[...simulacros].reverse().map((t) => (
              <tr key={t.id}><td>{fechaHora(t.fecha)}</td>{PARTES.map((p) => <td key={p}>{t.aciertos[p]} de 30</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
