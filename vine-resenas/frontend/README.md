# vine-resenas frontend

React 18 + Vite + keycloak-js. Base path `/vine-resenas/`, dev server on port 5193
(proxies `/vine-resenas/api` to the backend on 3018 and `/keycloak` to Keycloak).

- `npm run dev`, `npm run build`, `npm test`
- URLs: both filter rows and the search live in the query string (`/vine-resenas/?estado=listo&contenido=sin_multimedia&q=cable`; `estado` = `activos` (default) `|pendiente|listo|resena_generada|en_espera|publicado`; `contenido` = `cualquiera` (default) `|sin_multimedia|sin_feedback|completo`; unknown or missing = default), so Back/Forward restore them and links are shareable. Old `?filtro=` bookmarks are rewritten to the equivalent combination and `/vine-resenas/publicados` redirects to `?estado=publicado` (table in `../README.md`). `/vine-resenas/p/:asin` the detail (it returns to the exact list URL it came from) and `/vine-resenas/c/:token` the public guest page (never touches Keycloak). No nginx change is needed: every path under `/vine-resenas/` falls back to `index.html`.
- ASINs are links to `https://www.amazon.es/dp/<ASIN>` (new tab, `noopener noreferrer`); only valid ASINs (`[A-Z0-9]{10}`) become links.
- Roles: write = `admin`/`vine_admin`; read-only = `vine_invitado` (write controls are hidden).
- PWA: installable through `public/manifest.webmanifest` only. There is no service worker on purpose
  (no offline mode); "Add to home screen" works from the manifest.
