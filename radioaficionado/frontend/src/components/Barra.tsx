/** Percentage bar. The number next to it carries the value, so the bar itself is decorative. */
export default function Barra({ valor }: { valor: number | null }) {
  return <span className="medidor" aria-hidden="true"><span style={{ width: `${valor ?? 0}%` }} /></span>;
}
