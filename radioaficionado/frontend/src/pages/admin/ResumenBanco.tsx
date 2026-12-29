import { NOMBRE_PARTE } from '../../lib/formato';
import type { Estado, Resumen } from '../../types';

const ESTADOS: Estado[] = ['verificada', 'dudosa', 'borrador', 'retirada'];
const PLURAL: Record<Estado, string> = { verificada: 'Verificadas', dudosa: 'Dudosas', borrador: 'Borradores', retirada: 'Retiradas' };
type Fila = { clave: string; nombre: string; total: number; estados: Record<Estado, number> };

function Tabla({ titulo, primera, filas }: { titulo: string; primera: string; filas: Fila[] }) {
  return (
    <section className="grupo">
      <h2>{titulo}</h2>
      <div className="tabla-marco" tabIndex={0} role="region" aria-label={titulo}>
        <table className="tabla">
          <thead><tr><th scope="col">{primera}</th>{ESTADOS.map((e) => <th key={e} scope="col">{PLURAL[e]}</th>)}<th scope="col">Total</th></tr></thead>
          <tbody>{filas.map((f) => (
            <tr key={f.clave}><th scope="row">{f.nombre}</th>{ESTADOS.map((e) => <td key={e}>{f.estados[e]}</td>)}<td>{f.total}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

export default function ResumenBanco({ resumen }: { resumen: Resumen }) {
  return (
    <>
      <Tabla titulo="Por parte" primera="Parte" filas={[
        ...resumen.partes.map((p) => ({ ...p, clave: p.id })),
        { clave: 'total', nombre: 'Total', total: resumen.total, estados: resumen.estados },
      ]} />
      {resumen.partes.map((p) => (
        <Tabla key={p.id} titulo={`Temas de ${NOMBRE_PARTE[p.id]}`} primera="Tema"
          filas={resumen.temas.filter((t) => t.parte === p.id).map((t) => ({ ...t, clave: t.id }))} />
      ))}
      <Tabla titulo="Por fuente" primera="Fuente" filas={resumen.fuentes.map((f) => ({ ...f, clave: f.fuente, nombre: f.fuente || 'Sin fuente' }))} />
    </>
  );
}
