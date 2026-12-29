import { Navigate, useLocation } from 'react-router-dom';
import { archiveTarget } from '../lib/listState';

/** Keeps the old `/publicados` URL working: it lands on the list with the Publicado state selected. */
export default function ArchiveRedirect() {
  const { search } = useLocation();
  return <Navigate to={archiveTarget(search)} replace />;
}
