import { googleMapsUrl } from '../lib/googleMaps';
import type { Place } from '../types';

interface Props {
  place: Pick<Place, 'name' | 'lat' | 'lng'>;
  /** "icon" is a compact pin for list rows; "text" shows the full label. */
  variant?: 'icon' | 'text';
}

/** Opens the place in Google Maps in a new tab. Renders nothing when the coordinates are invalid. */
export default function MapsLink({ place, variant = 'icon' }: Props) {
  const href = googleMapsUrl(place);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={variant === 'icon' ? 'maps-link maps-link--icon' : 'maps-link'}
      aria-label={`Abrir en Google Maps: ${place.name}`}
      title="Abrir en Google Maps"
      draggable={false}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <span aria-hidden="true">{variant === 'icon' ? '\u{1F4CD}' : '\u{1F4CD} Abrir en Google Maps'}</span>
    </a>
  );
}
