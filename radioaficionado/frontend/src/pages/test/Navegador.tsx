import Dialog from '../../components/Dialog';

interface Props {
  preguntas: { etiqueta: number; estado: string; clase: string; marcada: boolean }[];
  actual: number;
  onIr: (i: number) => void;
  onCerrar: () => void;
}

/** All the questions at a glance. The state is in the accessible name as well as in the look. */
export default function Navegador({ preguntas, actual, onIr, onCerrar }: Props) {
  return (
    <Dialog title="Preguntas" onClose={onCerrar} initialFocus="[aria-current]">
      <ol className="navegador">
        {preguntas.map((p, i) => (
          <li key={p.etiqueta}>
            <button type="button" className={`navegador__n ${p.clase} ${p.marcada ? 'es-marcada' : ''}`}
              aria-current={i === actual ? 'true' : undefined}
              aria-label={`Pregunta ${p.etiqueta}, ${p.estado}${p.marcada ? ', marcada' : ''}`}
              onClick={() => { onIr(i); onCerrar(); }}>{p.etiqueta}</button>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}
