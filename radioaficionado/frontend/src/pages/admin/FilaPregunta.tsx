import type { ReactNode } from 'react';
import { NOMBRE_ESTADO } from '../../lib/formato';
import type { Estado } from '../../types';

const CHIP: Record<Estado, string> = { verificada: 'chip--bien', dudosa: 'chip--pronto', borrador: '', retirada: 'chip--mal' };
export const EstadoChip = ({ estado }: { estado: Estado }) => <span className={`chip ${CHIP[estado]}`}>{NOMBRE_ESTADO[estado]}</span>;

interface Props {
  id: number;
  enunciado: string;
  detalle: string;
  estado: Estado;
  nota?: string | null;
  onEditar: () => void;
  children?: ReactNode;
}

export default function FilaPregunta({ id, enunciado, detalle, estado, nota, onEditar, children }: Props) {
  return (
    <li className="fila fila--pregunta">
      <button type="button" className="fila__enlace" onClick={onEditar}>
        <span className="fila__nombre fila__recorte">{enunciado}</span>
        <span className="fila__detalle"><EstadoChip estado={estado} /> #{id} · {detalle}</span>
        {nota && <span className="fila__detalle fila__notas">{nota}</span>}
      </button>
      {children && <div className="fila__botones">{children}</div>}
    </li>
  );
}
