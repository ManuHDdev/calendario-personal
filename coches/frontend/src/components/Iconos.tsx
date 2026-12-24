const PATHS = {
  lapiz: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  papelera: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5',
  mas: 'M12 5v14M5 12h14',
  volver: 'M15 5l-7 7 7 7',
  siguiente: 'M9 6l6 6-6 6',
};

export default function Icono({ nombre, tam = 20 }: { nombre: keyof typeof PATHS; tam?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[nombre]} />
    </svg>
  );
}
