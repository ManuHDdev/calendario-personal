import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import CochePage from './pages/CochePage';
import InicioPage from './pages/InicioPage';
import PiezaPage from './pages/PiezaPage';

export function Rutas({ escritura }: { escritura: boolean }) {
  return (
    <Routes>
      <Route path="/" element={<InicioPage escritura={escritura} />} />
      <Route path="/c/:cocheId" element={<CochePage escritura={escritura} />} />
      <Route path="/c/:cocheId/p/:piezaId" element={<PiezaPage escritura={escritura} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App({ escritura }: { escritura: boolean }) {
  return (
    <BrowserRouter basename="/coches">
      <Rutas escritura={escritura} />
    </BrowserRouter>
  );
}
