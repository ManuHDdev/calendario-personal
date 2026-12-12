import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { canWrite } from './lib/roles';
import EditorPage from './pages/EditorPage';
import FontsPage from './pages/FontsPage';
import ListPage from './pages/ListPage';
import ViewPage from './pages/ViewPage';
import keycloak from './services/keycloak';

export default function App() {
  const roles: string[] =
    (keycloak.tokenParsed as { realm_access?: { roles?: string[] } })?.realm_access?.roles ?? [];
  const write = canWrite(roles);
  return (
    <BrowserRouter basename="/manuales">
      <Routes>
        <Route path="/" element={<ListPage canWrite={write} />} />
        <Route path="/m/:id" element={<EditorPage canWrite={write} />} />
        <Route path="/m/:id/ver" element={<ViewPage canWrite={write} />} />
        {write && <Route path="/fuentes" element={<FontsPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
