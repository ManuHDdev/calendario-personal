import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import FinanzasPage from './pages/FinanzasPage';

// Cada calculadora tiene su propia URL (/finanzas/<id>) para que recargar o
// compartir el enlace no devuelva siempre a la primera. Un id desconocido lo
// resuelve FinanzasPage redirigiendo a la primera calculadora.
export default function App() {
  return (
    <BrowserRouter basename="/finanzas">
      <Routes>
        <Route path="/" element={<FinanzasPage />} />
        <Route path="/:calculadoraId" element={<FinanzasPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
