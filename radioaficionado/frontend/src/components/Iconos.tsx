const PATHS = {
  lapiz: 'M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4',
  mas: 'M12 5v14M5 12h14',
  volver: 'M15 5l-7 7 7 7',
  siguiente: 'M9 6l6 6-6 6',
  bien: 'M5 12.5l4.5 4.5L19 7.5',
  mal: 'M6 6l12 12M18 6L6 18',
  bandera: 'M6 21V4h11l-2 4 2 4H6',
  aviso: 'M12 4L2.8 20h18.4L12 4zM12 10v4M12 17h.01',
  rejilla: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  reloj: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
};
export type NombreIcono = keyof typeof PATHS;

export default function Icono({ nombre, tam = 20 }: { nombre: NombreIcono; tam?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[nombre]} />
    </svg>
  );
}
