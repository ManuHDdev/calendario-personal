import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Pagina, { Cargando } from './components/Pagina';
import InicioPage from './pages/InicioPage';
import PracticaPage from './pages/PracticaPage';
import ProgresoPage from './pages/ProgresoPage';
import TestPage from './pages/TestPage';

// Only administrators download it.
const AdminPage = lazy(() => import('./pages/admin/AdminPage'));

export function Rutas({ admin }: { admin: boolean }) {
  return (
    <Routes>
      <Route path="/" element={<InicioPage admin={admin} />} />
      <Route path="/practica" element={<PracticaPage />} />
      <Route path="/t/:id" element={<TestPage />} />
      <Route path="/progreso" element={<ProgresoPage />} />
      {admin && (
        <Route path="/admin" element={<Suspense fallback={<Pagina><Cargando /></Pagina>}><AdminPage /></Suspense>} />
      )}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App({ admin }: { admin: boolean }) {
  return (
    <BrowserRouter basename="/radioaficionado">
      <Rutas admin={admin} />
    </BrowserRouter>
  );
}
