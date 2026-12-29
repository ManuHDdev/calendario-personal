import { Campo } from '../../components/FormDialog';
import { NOMBRE_ESTADO } from '../../lib/formato';
import type { Filtro, Resumen } from '../../types';

export const FILTRO_VACIO: Filtro = { parte: '', tema: '', estado: '', fuente: '', texto: '' };

export default function Filtros({ resumen, filtro, onCambio }: { resumen: Resumen; filtro: Filtro; onCambio: (f: Filtro) => void }) {
  const poner = (campo: keyof Filtro, v: string) => onCambio({ ...filtro, [campo]: v, ...(campo === 'parte' && { tema: '' }) });
  const temas = resumen.temas.filter((t) => !filtro.parte || t.parte === filtro.parte);
  return (
    <div className="filtros">
      <Campo etiqueta="Parte">
        <select className="input" value={filtro.parte} onChange={(e) => poner('parte', e.target.value)}>
          <option value="">Todas</option>
          {resumen.partes.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Tema">
        <select className="input" value={filtro.tema} onChange={(e) => poner('tema', e.target.value)}>
          <option value="">Todos</option>
          {temas.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Estado">
        <select className="input" value={filtro.estado} onChange={(e) => poner('estado', e.target.value)}>
          <option value="">Todos</option>
          {Object.entries(NOMBRE_ESTADO).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
      </Campo>
      <Campo etiqueta="Fuente">
        <select className="input" value={filtro.fuente} onChange={(e) => poner('fuente', e.target.value)}>
          <option value="">Todas</option>
          {resumen.fuentes.filter((f) => f.fuente).map((f) => <option key={f.fuente} value={f.fuente}>{f.fuente}</option>)}
        </select>
      </Campo>
    </div>
  );
}
