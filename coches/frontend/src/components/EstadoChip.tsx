import type { Estado } from '../types';

/** Only what needs attention gets a chip; everything else stays quiet. */
export default function EstadoChip({ estado }: { estado: Estado }) {
  if (estado === 'vencido') return <span className="chip chip--vencido">Vencida</span>;
  if (estado === 'pronto') return <span className="chip chip--pronto">Pronto</span>;
  return null;
}
