# PROYECTO: Calendario Personal

## Stack tecnológico
- Backend: Spring Boot 3.x, Java 17, Maven
- Frontend: Angular 17+ (standalone components), Angular Material
- Base de datos: PostgreSQL 15
- Autenticación: Keycloak (OpenID Connect / JWT)
- Contenedores: Docker + Docker Compose
- CI/CD: GitHub Actions
- Calidad: SonarQube Community
- Documentación API: OpenAPI 3 / Swagger UI (springdoc-openapi)

## Roles
Único rol con acceso: `admin` (el propietario es el único usuario). `familia` e `invitado`
no tienen acceso a Calendario, ni a la API ni al AppLauncher — el backend exige
`ROLE_admin` en todo `/api/**` (salvo `/api/auth/logout`, accesible a cualquier
autenticado para poder cerrar sesión), y el frontend oculta navbar/rutas y
redirige a `/acceso-denegado` si el usuario autenticado no es admin.

## Paquete base Java
com.manuhddev.calendario

## Estructura de paquetes backend
com.manuhddev.calendario
├── config/         → Seguridad, CORS, Keycloak, Swagger
├── controller/     → REST Controllers
├── dto/            → DTOs de entrada (RequestDTO) y salida (ResponseDTO)
├── entity/         → Entidades JPA
├── enums/          → Enumerados
├── exception/      → Excepciones personalizadas + GlobalExceptionHandler
├── mapper/         → MapStruct mappers
├── repository/     → JPA Repositories
└── service/        → Interfaz + implementación (impl/)

## Estructura frontend
src/app/
├── core/           → AuthGuard, interceptors JWT, servicios singleton
├── shared/         → Componentes, pipes y directivas reutilizables
└── features/
    ├── calendario/  → Vista anual, tooltip, navegación
    └── eventos/     → Formulario, detalle, imágenes

## Reglas de negocio globales (OBLIGATORIAS)
1. BORRADO LÓGICO en todas las entidades: campos `activo` (boolean, default true) y `deletedAt` (LocalDateTime, nullable). El DELETE HTTP nunca borra físicamente: pone activo=false y deletedAt=now().
2. Los listados del Repository filtran SIEMPRE por activo=true.
3. DTOs separados: [Entidad]RequestDTO para entrada, [Entidad]ResponseDTO para salida. El ResponseDTO nunca incluye deletedAt.
4. Mapeos con MapStruct, nunca manuales en el service.
5. Validaciones Jakarta en todos los RequestDTOs (@NotNull, @NotBlank, @Size, etc.).
6. Swagger obligatorio en todos los controllers: @Operation(summary), @ApiResponse.
7. Seguridad: todos los endpoints protegidos con JWT de Keycloak. Sin roles múltiples: el propietario es el único usuario.
8. Tests unitarios con JUnit 5 + Mockito. Tests de integración con TestContainers (PostgreSQL real, nunca H2).

## Diseño frontend (OBLIGATORIO)
- Estética minimalista estilo Apple: colores neutros (blanco, gris muy claro, negro suave), tipografía limpia (Inter o SF Pro si disponible), espaciado generoso, bordes suaves, sombras sutiles.
- Angular Material con tema personalizado: paleta neutra, sin colores vivos por defecto.
- Sin decoración excesiva. Cada elemento en pantalla debe tener un propósito.
- Animaciones suaves (200-300ms), no llamativas.

## Convenciones de nomenclatura
### Backend
- Entidades: PascalCase singular → Evento, ImagenEvento
- DTOs: EventoRequestDTO, EventoResponseDTO, EventoResumenDTO, EventoDetalleDTO
- Servicios: EventoService (interfaz) + EventoServiceImpl
- Controllers: EventoController, ImagenEventoController
- Mappers: EventoMapper, ImagenEventoMapper
- Excepciones: EventoNotFoundException, ImagenEventoNotFoundException

### Frontend
- Componentes: kebab-case → calendario-anual, evento-form, evento-detalle, evento-tooltip
- Servicios: EventoService, ImagenEventoService
- Modelos: Evento, EventoResumen, EventoDetalle, ImagenEvento

## Regla de Git (OBLIGATORIA)
- Usar siempre merge --no-ff (no fast forward) para mantener trazabilidad
- Una rama por HU: feature/CAL-XX-descripcion-corta
- Commits con prefijo: feat:, fix:, test:, infra:, docs:

## Infraestructura de producción
- **VPS**: `ssh -p 2269 manuhd.duckdns.org`
- **Dominio**: `elbunkerdelingeniero.duckdns.org`
- El VPS tiene otras aplicaciones desplegadas — usar Nginx como reverse proxy con virtualhost propio para Calendario, sin tocar la configuración existente.
- Certificados SSL con Let's Encrypt (Certbot), uno por subdominio/dominio, aislados del resto.

## Repositorio GitHub
- `https://github.com/ManuHDdev/calendario-personal`

## Antes de generar cualquier fichero
Lee siempre los ficheros existentes de la misma capa para seguir el mismo patrón.

---

## mapacyd — Mapa de Cargas y Descargas

### Ubicación
Calendario/mapacyd/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/ y storage/)
- Frontend: React + Vite + TypeScript
- Base de datos: PostgreSQL 15, tablas: zona_cyd y horario_zona
- Autenticación: Keycloak 26.1, realm "calendario", JWT stateless
- Mapa: Leaflet.js instalado vía npm (no CDN)
- Validaciones: Zod en todos los endpoints. NOTA: panel y storage validan manualmente, sin Zod — no siguen este mismo patrón pese a lo que decía una versión anterior de este documento.
- Sin ORM — queries directas con el cliente pg

### Roles
- admin o mapacyd_admin → gestión completa (POST/PUT/DELETE zonas y horarios)
- familia o mapacyd_invitado → solo consulta (GET /api/zonas)
- invitado → sin acceso a mapacyd

### Reglas obligatorias
- Soft delete en todas las tablas: campo activo (boolean default true) + deleted_at (timestamp nullable)
- Timestamps automáticos: created_at, updated_at
- Los listados SIEMPRE filtran por activo = true
- DELETE HTTP → soft delete (activo=false, deleted_at=now()), nunca borrado físico
- Validaciones Zod en todos los endpoints que reciben body
- CORS configurado vía variable CORS_ALLOWED_ORIGINS
- El frontend NO accede a la BD directamente, todo por API

### Variables de entorno del backend
- MAPACYD_DB_HOST, MAPACYD_DB_NAME, MAPACYD_DB_USER, MAPACYD_DB_PASSWORD
- KEYCLOAK_JWKS_URI (mismo que panel y storage)
- CORS_ALLOWED_ORIGINS
- PORT (default 3003)

### Red Docker
La red Docker se llama calendario-net (externa, ya existe). No crearla — unirse a ella.

### Imágenes Docker
ghcr.io/manuhddev/mapacyd-backend:latest
ghcr.io/manuhddev/mapacyd-frontend:latest

### Puerto en servidor
El frontend Docker expone el puerto 3073 en localhost (127.0.0.1:3073:80).

### Instrucción permanente
Antes de generar cualquier fichero de mapacyd, lee los ficheros equivalentes
en panel/backend/src/ para seguir el mismo patrón de código y estilo.

---

## Panel — Administración de usuarios

### Ubicación
Calendario/panel/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que storage/ y mapacyd/)
- Frontend: React + Vite + TypeScript
- Sin base de datos propia — todo el estado vive en Keycloak (Admin REST API)
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano (RS256 vía JWKS)
- Validaciones: manuales (sin Zod) — solo comprobación de campos obligatorios antes de llamar a Keycloak

### Roles
Único rol con acceso: `admin` (authAdminMiddleware lo exige en todas las rutas). `familia` e `invitado` no tienen acceso a Panel.

### Rutas (`/panel/api/*`)
- `GET/POST/PUT/DELETE /users` → CRUD de usuarios vía Keycloak Admin API
- `GET /users/presence` → `{ [userId]: { status: 'online'|'idle'|'offline', lastActivity } }`, admin-only. Una llamada a `/users/{id}/sessions` de Keycloak por usuario; `status` sale de la sesión más reciente (`services/presence.ts`): `online` si su `lastAccess` es de hace ≤5 min, `idle` si hay sesión abierta pero más vieja, `offline` si no hay ninguna. Un usuario cuyas sesiones no se pueden leer se **omite** del mapa (el frontend no pinta nada) en vez de aparecer como desconectado. El frontend lo sondea cada 30 s sin spinner ni banner de error
- `GET /roles` → lista fija `['admin','familia','invitado']`
- `GET /usage` → consumo agregado de las APIs externas rastreadas en el monorepo (ORS vía Paraísos, TMDB/Google Books vía Watchlist, Football-Data.org vía Fútbol), admin-only (`authAdminMiddleware`). Llama al `GET /usage` interno de cada subapp en paralelo (`Promise.allSettled`, timeout 3s); si uno falla, sus entradas se marcan `unavailable: true` en vez de tumbar toda la petición — ver `panel/backend/src/services/subappUsage.ts`. Fútbol es un repo externo al monorepo (ver sección "Fútbol" más abajo), pero expone el mismo contrato interno (`PANEL_INTERNAL_TOKEN`, misma forma de respuesta) que Paraísos/Watchlist
- `GET /health`

### "En línea" es una estimación (IMPORTANTE)
Keycloak solo guarda `lastAccess` por sesión, que se actualiza en el login y al refrescar el token, **no** con la actividad real en pantalla; la mayoría de subapps no refrescan el token en segundo plano. Por eso "En línea" significa "actividad reciente en una sesión abierta", y alguien con una pestaña abierta pero quieta pasa a "Hace N min" aunque siga ahí. Es la mejor señal disponible sin añadir telemetría propia a las 19 subapps.

### Dashboard de uso de APIs externas
Sección nueva en `PanelPage` (`UsageDashboard.tsx`), tarjetas con llamadas de hoy, restante (cuando la API tiene tope publicado) y hora de reinicio (medianoche UTC). Documentado en `openspec/changes/2026-09-09-add-api-usage-dashboard/`.

### Variables de entorno
`KEYCLOAK_BASE_URL`, `KEYCLOAK_CERTS_URL`, `KEYCLOAK_ADMIN`, `KEYCLOAK_ADMIN_PASSWORD`, `CORS_ORIGIN`, `PORT` (default 3002), `PANEL_INTERNAL_TOKEN` (compartido con Paraísos, Watchlist y Fútbol), `PARAISOS_BACKEND_URL` (default `http://paraisos-backend:3007`), `WATCHLIST_BACKEND_URL` (default `http://watchlist-backend:3009`), `FUTBOL_BACKEND_URL` (default `http://football-predictor-backend-1:8000` — contenedor del repo externo `football-predictor`, unido a `calendario-net`)

**`.env` gestionado por CI, no a mano**: a diferencia de Paraísos/Watchlist (cuyo
deploy no toca `.env`, confía en lo que ya haya en el servidor), el deploy de
Panel (`panel-ci.yml`) **regenera `~/panel/.env` desde cero en cada push a
main**, con las variables que el propio workflow conoce como secrets de GitHub
(`KEYCLOAK_ADMIN_PASSWORD`, `PANEL_INTERNAL_TOKEN`). Cualquier variable añadida
a mano por SSH que el workflow no escriba se pierde en el siguiente deploy —
si Panel necesita una variable nueva, añadirla también en `panel-ci.yml`, no
solo en el servidor (bug real: `PANEL_INTERNAL_TOKEN` se borró dos veces el
2026-09-15 hasta que se corrigió aquí).

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/panel-backend:latest`, `ghcr.io/manuhddev/panel-frontend:latest`

---

## Storage — Almacenamiento de archivos

### Ubicación
Calendario/storage/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/ y mapacyd/)
- Frontend: React + Vite + TypeScript
- Sin base de datos — filesystem directo sobre `STORAGE_PATH` (en producción: `/mnt/storage-ssd`)
- Procesado de imágenes: sharp (miniaturas 400x400, conversión HEIC/HEIF → JPEG)
- Streaming de vídeo con soporte de Range requests (206 Partial Content)
- Autenticación: Keycloak, JWT verificado a mano (mismo patrón que panel/mapacyd); acepta el token también como query param (`?token=`) para `<img>`/`<video>`/`<iframe>` que no pueden mandar headers
- Validaciones: manuales (sin Zod)

### Roles
`admin` y `familia` → acceso completo (subir, mover, borrar, crear carpetas). `invitado` → sin acceso. Una subida en curso es privada de quien la empezó: nadie más puede consultarla, continuarla ni cancelarla.

### Rutas (`/storage/api/*`)
`GET /files` (query `folder`, `rootOnly`), `GET /folders`, `POST /upload`, `GET /files/:path/download|preview|thumbnail`, `PATCH /files/:path` (mover), `DELETE /files/:path`, `POST /folders`, `PATCH /folders/:path` (renombrar), `DELETE /folders/:path`, `GET /health`

Subida troceada y reanudable: `POST /uploads` (abre sesión), `GET /uploads/:id`
(por dónde va), `PATCH /uploads/:id` (un trozo, binario crudo + cabecera
`X-Chunk-Offset`), `POST /uploads/:id/complete`, `DELETE /uploads/:id`.

### Subidas reanudables (por qué existen)
Con una única petición de 2 GB, que el móvil se bloquee a mitad tira la conexión
y se pierde la subida entera. Por eso los archivos de más de 8 MB van en trozos:
si uno falla se reintenta solo ese, y lo ya subido se queda en el servidor.

Dos invariantes que explican el código:
1. **`received_bytes` de la base de datos es la única fuente de verdad**, no el
   tamaño del `.part`. Si el proceso muere entre escribir el trozo y confirmarlo,
   el `.part` va por delante; por eso se trunca a `received_bytes` antes de cada
   append, en vez de fiarse de lo que hay en disco.
2. **El servidor decide desde dónde se reanuda.** El cliente pregunta antes de
   cada reintento en lugar de usar su propia cuenta, que puede estar adelantada
   si se perdió la respuesta de un trozo que sí llegó.

Los `.part` viven en `.meta/uploads/` (dentro de `HIDDEN_DIRS`, así que nunca
asoman en los listados) y se barren a las 24 h sin actividad.

### Carpeta "Sin carpeta"
Los archivos subidos sin elegir carpeta caen en la raíz de `STORAGE_PATH`. La
entrada "Sin carpeta" del sidebar **no es una carpeta de disco**: es
`GET /files?rootOnly=true`, que lista solo la raíz sin descender. No se mueve
ningún archivo, así que aplica igual a todo lo que ya hubiera.

### Límite de subida (OBLIGATORIO mantener alineado)
**2 GB**, dimensionado para vídeo de iPhone: un `.mov` en 4K ronda los 400 MB por
minuto. Ese número está en **tres** sitios que deben coincidir:
`MAX_UPLOAD_BYTES` en `storage/backend/src/services/fileService.ts` (única
definición — `index.ts` y las rutas lo importan de ahí), `client_max_body_size`
en `storage/frontend/nginx.conf` (el nginx que va dentro de la imagen del
frontend) y `client_max_body_size` del bloque `location /storage/` en
`nginx/calendario.conf`. Si a un nginx se le olvida la directiva, aplica su
default de **1 MB** y falla hasta una foto con 413 antes de llegar al backend —
el `server` de `calendario.conf` tiene además un límite global de 20 M que el
bloque de Storage sobreescribe a propósito.

No hay que fiarse de la memoria: `fileService.test.ts` lee los dos `.conf` y
falla si alguno se desalinea o pierde la directiva.

### Fotos de iPhone (.HEIC)
El navegador no siempre sabe qué es un `.heic`: en Windows, Chrome y Firefox lo
suben como `application/octet-stream` o sin tipo. Por eso el backend no se fía
del MIME declarado — `resolveMimeType()` lo deduce de la extensión cuando llega
uno genérico. Se admiten `image/heic` e `image/heif`.

### Variables de entorno
`STORAGE_PATH` (prod: `/mnt/storage-ssd`), `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3001)

### Red Docker y volumen
`calendario-net` (externa). `/mnt/storage-ssd` montado 1:1 en el contenedor.

### Imágenes Docker
`ghcr.io/manuhddev/storage-backend:latest`, `ghcr.io/manuhddev/storage-frontend:latest`

---

## Ytdl — Descargador de YouTube

### Ubicación
Calendario/ytdl/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/, storage/ y mapacyd/)
- Frontend: React + Vite + TypeScript
- Sin base de datos, sin filesystem propio — cada petición es stateless: se resuelve
  la URL con `yt-dlp`, se transcodifica/extrae con `ffmpeg` cuando hace falta, y el
  resultado se stremea directo como respuesta HTTP (nunca se escribe a disco)
- Sin autenticación: herramienta pública, sin JWT ni chequeo de rol en el backend
- Validaciones: manuales (sin Zod) — allowlist de host de YouTube y de formato antes de invocar cualquier proceso hijo
- Único subapp del monorepo con tests de backend (vitest): allowlist de URL y validación de formato (ya no hay guard de rol, se eliminó junto con la autenticación)

### Acceso
Ytdl es una herramienta pública: cualquier visitante puede descargar MP4/MP3 sin
iniciar sesión. El frontend inicializa Keycloak con `onLoad: 'check-sso'` (sin
redirigir a login) solo para detectar si el visitante ya tiene una sesión SSO
activa en otra app del monorepo (Calendario/Storage/etc en el mismo navegador);
si es así, se muestra el menú de apps compartido, pero no es requisito para usar
la herramienta.

### Rutas (`/ytdl/api/*`)
`GET /download?url=<youtube-url>&format=mp4|mp3` (streaming, sin persistencia), `GET /health`

### Motor de descarga
`yt-dlp` (binario CLI) + `ffmpeg`, invocados como child process con argv array
(`execFile`/`spawn`, nunca un string de shell) — nunca vía librería npm. La URL se
valida contra la allowlist de YouTube ANTES de invocar cualquier proceso hijo.

### Variables de entorno
`KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3004)

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/ytdl-backend:latest`, `ghcr.io/manuhddev/ytdl-frontend:latest`

---

## Gastos — Tracker de gastos personales

### Ubicación
Calendario/gastos/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/, storage/, mapacyd/ y ytdl/)
- Frontend: React + Vite + TypeScript
- Base de datos: PostgreSQL 15, propia (`gastos`, misma instancia compartida que `mapacyd`), tabla `gasto`
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano (mismo patrón que panel/storage/mapacyd/ytdl)
- OCR: Tesseract (binario nativo, invocado como proceso hijo vía `execFile` — sin runtime Python/ML) + `sharp` para preprocesado de imagen (escala de grises, contraste, umbralización)
- Bot de Telegram: Telegraf, long polling (sin webhook público), arrancado en el mismo proceso que el backend Fastify
- Validaciones: Zod en todos los endpoints que reciben body
- Sin ORM — queries directas con el cliente pg

### Roles
Único rol con acceso: `admin` (el propietario es el único usuario). `familia` e `invitado` no tienen acceso a Gastos, ni a la API ni al AppLauncher.

### Rutas (`/gastos/api/*`)
- `GET /gastos` — listado, filtros `mes` (YYYY-MM) **o** `anio` (YYYY) (ambos a la vez = 400), `tipo` (`gasto`|`ganancia`), `categoria` (exacta), `estado`; siempre `activo=true`. Orden: previstos por fecha ascendente (sin fecha al final), el resto del más reciente al más antiguo
- `POST /gastos` — alta, `tipo` opcional (default `gasto`), `estado` `confirmado` (default) o `previsto` (única forma de omitir `fecha`), `origen='manual'`
- `PATCH /gastos/:id` — edición parcial (incluido `tipo`) y/o confirmación de un borrador o previsto (`estado='confirmado'` + `fecha`); `.strict()`, `fecha` no admite `null`
- `DELETE /gastos/:id` — borrado lógico (`activo=false`, `deleted_at=now()`)
- `GET /totales` — exactamente uno de `mes` o `anio` (si no, 400), `categoria` opcional. Solo cuenta `confirmado` + `activo` (borradores OCR y previstos NUNCA). Respuesta `{ periodo, mes?|anio?, gastos, ganancias, balance, total, porCategoria: [{categoria, tipo, total}], porMes? }`; `balance = ganancias - gastos`, `total = gastos` (compatibilidad con el frontend anterior), `porMes` solo con `anio`: siempre 12 entradas `{mes, gastos, ganancias}` rellenadas a 0
- `GET /categorias` y `GET /comercios` — valores distintos usados por movimientos activos, ordenados por nº de usos (desc) y luego alfabéticamente, `tipo` opcional; `string[]`
- `POST /gastos/ocr` — interno (sigue exigiendo JWT + rol admin), recibe una imagen + `perfil: 'ticket'|'banco'`, ejecuta OCR + el parser correspondiente, guarda la imagen en `GASTOS_IMAGES_PATH` y crea un `gasto` en `estado='pendiente_revision'`
- `GET /health`

### Ganancias (`tipo`)
Columna `gasto.tipo` (`'gasto'` | `'ganancia'`, default `'gasto'`, CHECK `gasto_tipo_check`): `importe` es SIEMPRE positivo y el signo es solo presentación, así que toda fila anterior sigue siendo un gasto sin relleno. La tabla y la columna `comercio` no se renombran (la UI llama "¿De dónde viene?" al `comercio` de una ganancia). Se añade en `infra/init.sql` y, idempotente, en `backend/src/db/ensureSchema.ts` (init.sql solo corre con un volumen nuevo); los dos ficheros se referencian entre sí. El OCR y el bot de Telegram no cambian: crean `gasto` por el default de la columna. Las ganancias también pueden ser previstas ("Por cobrar").

### Frontend (año primero)
- Por defecto muestra el año en curso: stepper de año + tira "Todo el año / Ene…Dic" (punto en los meses con movimientos), tarjetas Ganancias / Gastos / Balance del periodo (siempre las tres; el filtro de tipo solo afecta a la lista), filtro Todo/Gastos/Ganancias, categoría con autocompletado, búsqueda local, "Mes a mes" (solo en vista anual, clic = ese mes) y la lista agrupada por mes con cabeceras sticky y subtotales. Previstos al final ("Ya ha ocurrido" pide la fecha real); los tickets del bot por revisar salen como un aviso plegable arriba.
- Un único diálogo (`MovementDialog`) para añadir y editar; borrar pide confirmación en un diálogo propio (no `window.confirm`). Los diálogos comparten `Dialog.tsx` (focus trap, Esc, devuelve el foco).
- `AutocompleteInput` sustituye al `<datalist>`: combobox ARIA, máx. 6 sugerencias (5 más usadas con el campo vacío), sin tildes ni mayúsculas, prefijo antes que subcadena; el texto libre siempre vale. Las sugerencias se piden por `tipo` a `/categorias` y `/comercios` y se filtran en cliente.
- Lógica pura y testeada (vitest) en `frontend/src/lib/` (`autocomplete`, `agrupar`, `formato`); los componentes son finos. `fecha` se trata como fecha de calendario (se parsea a mano, sin `new Date('YYYY-MM-DD')`, para no correr un día por zona horaria). Colores de ingreso/gasto: variables `--income`/`--expense` en `globals.css`, claro y oscuro.

### Flujo del bot de Telegram
El propietario envía una foto (ticket de papel o captura de app bancaria) al bot. El bot responde con un teclado inline ("🧾 Ticket" / "🏦 Banco"); al pulsar, descarga la foto vía la API de Telegram y llama al pipeline de OCR en el mismo proceso (sin segundo salto HTTP), y responde con el importe/fecha/comercio extraídos, indicando que queda pendiente de revisión en la app. Cualquier mensaje que no venga de `TELEGRAM_OWNER_CHAT_ID` se ignora sin respuesta. Ver `gastos/README.md` para el alta manual del bot vía `@BotFather`.

### Variables de entorno del backend
`GASTOS_DB_HOST`, `GASTOS_DB_NAME`, `GASTOS_DB_USER`, `GASTOS_DB_PASSWORD`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3005), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_OWNER_CHAT_ID`, `GASTOS_IMAGES_PATH`

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/gastos-backend:latest`, `ghcr.io/manuhddev/gastos-frontend:latest`

---

## Ofertas — UI de gestión para marketplace-watcher

### Ubicación
Calendario/ofertas/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/, storage/, mapacyd/, ytdl/ y gastos/)
- Frontend: React + Vite + TypeScript
- Base de datos: PostgreSQL 15, propia (`ofertas`, misma instancia compartida que `mapacyd`/`gastos`), tabla `busqueda`
- Autenticación: **dos mecanismos independientes, para dos audiencias distintas**:
  - Keycloak 26.1, realm "calendario", JWT verificado a mano (mismo patrón que panel/storage/mapacyd/ytdl/gastos) para todas las rutas humanas `/ofertas/api/searches*`.
  - Bearer token estático (`SCRAPER_API_KEY`, comparación en tiempo constante) exclusivamente para `GET /ofertas/api/searches/active` — pensado para un consumidor externo sin login interactivo (ver "Relación con marketplace-watcher" más abajo). Un JWT de Keycloak válido NO da acceso a esa ruta, y ese bearer token NO da acceso a las rutas CRUD.
- Validaciones: Zod en todos los endpoints que reciben body
- Sin ORM — queries directas con el cliente pg

### Roles
Único rol con acceso humano: `admin` (el propietario es el único usuario), misma postura que Gastos/Panel. `familia` e `invitado` no tienen acceso a Ofertas, ni a la API ni al AppLauncher. El endpoint `/searches/active` no usa roles de Keycloak en absoluto — usa el bearer token descrito arriba.

### Rutas (`/ofertas/api/*`)
- `GET /searches` — listado de búsquedas guardadas, siempre `activo=true` (admin, Keycloak)
- `POST /searches` — alta de una búsqueda guardada (admin, Keycloak)
- `PATCH /searches/:id` — edición de campos (admin, Keycloak)
- `DELETE /searches/:id` — borrado lógico (`activo=false`, `deleted_at=now()`) (admin, Keycloak)
- `GET /searches/active` — **bearer-token-gated (`SCRAPER_API_KEY`), no Keycloak** — devuelve solo las búsquedas `activo=true`, mapeadas a un DTO explícito (`name`, `keyword`, `max_price`, `min_price`, `latitude`, `longitude`, `distance_km`, `milanuncios_province_slug`, `language_filter`, `console_only`, `sites: { wallapop, milanuncios, vinted }`) que imita el `SearchQuery`/`config.yaml` que ya usa `marketplace-watcher`, no un volcado de las columnas internas de `busqueda`
- `GET /scraper/state` — devuelve `{ running, updated_at }` del on/off global del scraper (admin, Keycloak), usado por la UI al cargar
- `PATCH /scraper/state` — actualiza `{ running: boolean }` (admin, Keycloak, Zod), devuelve el nuevo estado — es lo que llama el botón de pausar/reanudar de la UI
- `GET /scraper/status` — **bearer-token-gated (`SCRAPER_API_KEY`), no Keycloak** — devuelve solo `{ running }`, pensado para que `marketplace-watcher` lo consulte antes de cada ejecución
- `GET /health`

### Relación con marketplace-watcher (IMPORTANTE)
`ofertas` es la UI de gestión para `marketplace-watcher`, un scraper Python **fuera de este monorepo** (`marketplace-watcher/`, desplegado vía systemd timer en el VPS) que vigila Wallapop/Milanuncios/Vinted. Este subapp expone y persiste las búsquedas guardadas y el contrato de lectura (`GET /searches/active`), pero **conectar el scraper para que realmente llame a esta API en vez de leer su `config.yaml` local es un follow-up explícito y separado**, no parte de esta feature. Hasta que ese follow-up se haga, `marketplace-watcher` sigue funcionando exactamente igual que hoy, sin ninguna dependencia dura de `ofertas`.

### Variables de entorno del backend
`OFERTAS_DB_HOST`, `OFERTAS_DB_NAME`, `OFERTAS_DB_USER`, `OFERTAS_DB_PASSWORD`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3006), `SCRAPER_API_KEY` (token estático generado una sola vez, p. ej. `openssl rand -hex 32` — nunca se loguea ni se devuelve en ninguna respuesta)

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/ofertas-backend:latest`, `ghcr.io/manuhddev/ofertas-frontend:latest`

## Paraísos — Mapa de paraísos naturales

### Ubicación
Calendario/paraisos/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/, storage/, mapacyd/, ytdl/, gastos/ y ofertas/)
- Frontend: React + Vite + TypeScript
- Base de datos: PostgreSQL 15, propia (`paraisos`), tabla `spot`
- Mapa: Leaflet.js instalado vía npm (no CDN)
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano (mismo patrón)
- Validaciones: Zod en todos los endpoints que reciben body
- Sin ORM — queries directas con el cliente pg
- Procesado de imágenes: sharp (redimensionado a 1600px de ancho máx. + reencode JPEG calidad 82 en cada subida)

### Acceso
Paraísos es una herramienta pública: cualquier visitante puede ver el mapa y los spots sin iniciar sesión. El frontend inicializa Keycloak con `onLoad: 'check-sso'` (sin redirigir a login) solo para detectar si el visitante ya tiene una sesión SSO activa; si es así, se muestra el menú de apps compartido y, si el usuario tiene rol `admin` o `paraisos_admin`, los controles de gestión de spots.

### Roles
- Sin sesión / cualquier rol → consulta (GET /spots, GET /spots/:id, /stats, /regions)
- `admin` o `paraisos_admin` → gestión completa (POST/PATCH/DELETE spots)

### Rutas (`/paraisos/api/*`)
- `GET /spots` — listado de spots activos, filtro opcional `?categoria=piscina|ruta|playa`
- `GET /spots/:id` — detalle de un spot
- `GET /spots/stats` — conteo por categoría
- `GET /spots/regions` — regiones distintas
- `POST /spots` — alta de spot (admin, Keycloak)
- `PATCH /spots/:id` — edición de spot (admin, Keycloak)
- `DELETE /spots/:id` — borrado lógico (admin, Keycloak)
- `POST /images` — subida de imagen de spot (admin, Keycloak), `multipart/form-data` campo `file`, devuelve `{ url }`
- `GET /images/:filename` — sirve una imagen subida (público, sin auth)
- `GET /route-distance` — distancia y duración por carretera entre dos puntos vía OpenRouteService (público, sin auth), query `fromLat`/`fromLng`/`toLat`/`toLng`. Protegido con límite propio de 2000 peticiones/día (por debajo del límite real de ORS), límite de 20 peticiones/5min por IP, y caché en memoria de 6h por par de coordenadas (redondeadas a ~100m). El contador diario vive en Postgres (tabla `api_usage_counter`), no en memoria — sobrevive a un redeploy, a diferencia de la caché de resultados y el límite por IP, que sí siguen en memoria y se resetean
- `GET /usage` — consumo de hoy de ORS (interno, para el dashboard de Panel), bearer-token-gated con `PANEL_INTERNAL_TOKEN` (comparación en tiempo constante, mismo patrón que `SCRAPER_API_KEY` de Ofertas) — un JWT de Keycloak NO da acceso a esta ruta
- `GET /health`

### Variables de entorno del backend
`PARAISOS_DB_HOST`, `PARAISOS_DB_NAME`, `PARAISOS_DB_USER`, `PARAISOS_DB_PASSWORD`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3007), `PARAISOS_IMAGES_PATH` (prod: `/app/data/images`, volumen Docker persistente), `ORS_API_KEY` (gratuito, generar en openrouteservice.org — plan gratuito real: 2500 peticiones/día, 40.000/mes, 40 concurrentes), `PANEL_INTERNAL_TOKEN` (compartido con Panel y Watchlist, gatea `GET /usage`)

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/paraisos-backend:latest`, `ghcr.io/manuhddev/paraisos-frontend:latest`

---

## Juegos — Hub de juegos de fiesta

### Ubicación
Calendario/juegos/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/, storage/, mapacyd/, ytdl/, gastos/, ofertas/ y paraisos/)
- Frontend: React + Vite + TypeScript
- Sin base de datos: los bancos de contenido (palabras, preguntas, prompts) son JSON estático cargado en memoria al arrancar; el estado de las salas en vivo vive solo en memoria del proceso (`Map<roomCode, RoomState>`), nunca se persiste
- Tiempo real: `@fastify/websocket` — primera feature del monorepo con WebSocket, una única ruta `/juegos/api/ws` que dispatcha según `gameType` de la sala
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano (mismo patrón que el resto de subapps); el WS lleva el JWT como query param (`?token=`), igual que storage para `<img>`/`<video>`, porque el WebSocket nativo del navegador no permite fijar cabeceras custom en el handshake
- Validaciones: manuales (sin Zod)
- Sin ORM — no aplica (sin base de datos)

### Acceso
Juegos es la primera subapp del monorepo abierta a **cualquier rol autenticado**
(`admin`, `familia` e `invitado` por igual) — no confundir con Ytdl/Paraísos, que
son públicas sin sesión: aquí sí se exige login válido, pero ningún rol
concreto. El guard es `requireAuthenticated` (JWT válido, sin comprobación de
rol), una función nueva y separada de `hasAnyRole` — no una lista de roles
metida en el patrón existente.

### Roles
- Cualquier usuario autenticado (`admin`, `familia`, `invitado`) → acceso completo a los cinco juegos

### Rutas (`/juegos/api/*`)
- `GET /impostor/word?categoria=` — palabra de El Impostor (pasar y jugar), extraída del shuffle-bag
- `GET /yo-nunca/prompt` — prompt de Yo Nunca
- `GET /verdad-o-reto/prompt?tipo=verdad|reto` — prompt de Verdad o Reto
- `POST /rooms` — crea una sala en vivo (`{ gameType: 'impostor-live' | 'trivia-live' }`), devuelve `{ roomCode }` y registra al creador como host
- `GET /ws?token=&room=` — upgrade a WebSocket, une al jugador a la sala y retransmite el estado (roles, votos, preguntas, marcador) según `gameType`
- `GET /health`

### Bancos de contenido (estático, no editable en v1)
`juegos/backend/src/content/*.json` — ≥300 palabras (Impostor), ≥500 preguntas (Trivia), ≥150 prompts (Yo Nunca), ≥150 prompts (Verdad o Reto). No existe ningún endpoint de escritura sobre estos bancos; editar contenido implica editar el JSON y redesplegar. Un `shuffle-bag` (Fisher–Yates por sesión) garantiza no repetir hasta agotar el banco completo.

### Salas en vivo
Estado en memoria (`Map<roomCode, RoomState>`), sin Redis ni pub/sub — coherente con que cada subapp es una única instancia Docker. Reconexión con ~60s de período de gracia (el jugador conserva su rol/slot); pasado ese tiempo el hueco se libera y se avisa al resto. Un reinicio del backend destruye las salas activas (aceptado como trade-off v1, ver design.md).

### Variables de entorno del backend
`KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3008)

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/juegos-backend:latest`, `ghcr.io/manuhddev/juegos-frontend:latest`

---

## Watchlist — Películas, series y libros pendientes

### Ubicación
Calendario/watchlist/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/, storage/, mapacyd/, ytdl/, gastos/, ofertas/, paraisos/ y juegos/)
- Frontend: React + Vite + TypeScript
- Base de datos: PostgreSQL 15, propia (`watchlist`), tabla `item`
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano (mismo patrón)
- Búsqueda externa: TMDB (themoviedb.org) para películas/series, Google Books para libros — autocompletado de título, poster y sinopsis al añadir un ítem
- Validaciones: Zod en todos los endpoints que reciben body
- Sin ORM — queries directas con el cliente pg

### Roles
Único rol con acceso: `admin` (el propietario es el único usuario). `familia` e `invitado` no tienen acceso a Watchlist, ni a la API ni al AppLauncher.

### Rutas (`/watchlist/api/*`)
- `GET /items` — listado, filtros `tipo`/`estado`, siempre `activo=true`
- `POST /items` — alta (desde resultado de búsqueda o manual)
- `PATCH /items/:id` — edición de campos y/o cambio de estado
- `DELETE /items/:id` — borrado lógico (`activo=false`, `deleted_at=now()`)
- `GET /search/movies?q=` — autocompletado de películas vía TMDB
- `GET /search/tv?q=` — autocompletado de series vía TMDB
- `GET /search/books?q=` — autocompletado de libros vía Google Books
- `GET /usage` — consumo de hoy de TMDB y Google Books (interno, para el dashboard de Panel), bearer-token-gated con `PANEL_INTERNAL_TOKEN` (mismo patrón que Paraísos/Ofertas) — un JWT de Keycloak NO da acceso a esta ruta
- `GET /health`

### Consumo de TMDB y Google Books
Cada llamada real (nunca un cache hit) incrementa un contador diario en Postgres (`api_usage_counter`, mismo esquema que Paraísos). Google Books tiene cuota gratuita por defecto de 1000/día (Google Cloud); TMDB no publica un tope diario, así que su entrada en `GET /usage` no lleva límite/restante, solo el conteo de hoy. Esto es puramente informativo — no se añade ningún bloqueo nuevo a `/search/*`.

### Variables de entorno del backend
`WATCHLIST_DB_HOST`, `WATCHLIST_DB_NAME`, `WATCHLIST_DB_USER`, `WATCHLIST_DB_PASSWORD`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3009), `TMDB_API_KEY` (gratuito, themoviedb.org), `GOOGLE_BOOKS_API_KEY` (gratuito, Google Cloud Console). Si alguna de las dos claves falta, el endpoint de búsqueda correspondiente devuelve 503 en vez de romper el arranque del backend. `PANEL_INTERNAL_TOKEN` (compartido con Panel y Paraísos, gatea `GET /usage`).

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/watchlist-backend:latest`, `ghcr.io/manuhddev/watchlist-frontend:latest`

---

## Reparto — Gastos de grupo compartido (estilo Tricount)

### Ubicación
Calendario/reparto/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/, storage/, mapacyd/, ytdl/, gastos/, ofertas/, paraisos/, juegos/ y watchlist/)
- Frontend: React + Vite + TypeScript
- Base de datos: PostgreSQL 15, propia (`reparto`), tablas `group`, `group_member`, `expense`, `expense_split`
- Autenticación: **dos mecanismos independientes, para dos audiencias distintas** (mismo patrón que `ofertas`, adaptado de "un token global" a "un token por grupo"):
  - Keycloak 26.1, realm "calendario", JWT verificado a mano (mismo patrón que el resto de subapps), para el gestor de grupos.
  - Token de sesión de grupo (JWT propio, firmado con `REPARTO_GROUP_TOKEN_SECRET`, obtenido al resolver el `access_token` de un enlace de grupo) para miembros sin cuenta Keycloak — ver `reparto/README.md` para el detalle completo del flujo.
  - Las rutas de gastos/miembros/balances aceptan cualquiera de los dos (`authOrGroupToken`), cada uno acotado a su alcance (Keycloak: todo el sistema para el gestor; token de grupo: únicamente ese `groupId`).
- Validaciones: Zod en todos los endpoints que reciben body
- Sin ORM — queries directas con el cliente pg

### Roles
- `admin` o `reparto_admin` → gestión completa (crear/borrar grupos, gestionar miembros, regenerar enlace)
- `reparto_invitado` → solo consulta (ver todos los grupos del sistema, sin crear/editar)
- Miembro sin cuenta (vía enlace de grupo) → lectura/escritura de gastos y miembros de ESE grupo únicamente, nunca borra el grupo ni expulsa miembros

### Rutas (`/reparto/api/*`)
- `POST /groups` — alta de grupo (gestor Keycloak), genera `access_token`
- `GET /groups` — listado de grupos del sistema (gestor Keycloak)
- `GET /groups/:id` — detalle de grupo (gestor Keycloak o token de grupo válido para ese id)
- `DELETE /groups/:id` — soft delete (solo gestor Keycloak)
- `POST /groups/by-token` — resuelve un `access_token` de enlace a una sesión de grupo (público, sin JWT)
- `POST /groups/:id/rotate-token` — regenera el `access_token`, invalida el enlace anterior (solo gestor Keycloak)
- `POST/GET/PATCH/DELETE /groups/:id/members[/:memberId]` — miembros por nombre libre (gestor Keycloak o token de grupo; expulsar miembro solo gestor)
- `POST/GET/PATCH/DELETE /groups/:id/expenses[/:expenseId]` — gastos con `split_type` `equal`/`exact`/`percentage` (gestor Keycloak o token de grupo)
- `GET /groups/:id/categories` — categorías usadas en el grupo (autocompletado)
- `GET /groups/:id/balances` — balance neto por miembro
- `GET /groups/:id/settlement` — transferencias sugeridas (algoritmo greedy `simplifyDebts`)
- `GET /health`

### Variables de entorno del backend
`REPARTO_DB_HOST`, `REPARTO_DB_NAME`, `REPARTO_DB_USER`, `REPARTO_DB_PASSWORD`, `REPARTO_GROUP_TOKEN_SECRET` (obligatorio, firma los tokens de sesión de grupo — nunca reutiliza el secreto de Keycloak), `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3010)

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/reparto-backend:latest`, `ghcr.io/manuhddev/reparto-frontend:latest`

---

## Ruta — Wallapop a lo largo de un trayecto

### Ubicación
Calendario/ruta/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/, storage/, mapacyd/, ytdl/, gastos/, ofertas/, paraisos/, juegos/, watchlist/ y reparto/)
- Frontend: React + Vite + TypeScript
- Base de datos: PostgreSQL 15, propia (`ruta`), tablas `busqueda_ruta` y `geocode_cache`
- Mapa: Leaflet.js instalado vía npm (no CDN)
- Rutas por carretera: OpenRouteService (misma `ORS_API_KEY` que paraisos, pero aquí se conserva la GEOMETRÍA completa, no solo el summary)
- Geocodificación: Nominatim (OpenStreetMap), serializada a 1 req/s y cacheada de forma permanente en `geocode_cache`
- Marketplace: Wallapop vía su API interna `api.wallapop.com/api/v3/search` (no oficial, mismo endpoint que el proyecto `marketplace-watcher`)
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano (mismo patrón)
- Validaciones: Zod en todos los endpoints que reciben body
- Sin ORM — queries directas con el cliente pg
- Con tests de backend (vitest), ejecutados en CI

### Roles
Único rol con acceso: `admin` (el propietario es el único usuario), misma postura que Gastos/Ofertas/Watchlist. `familia` e `invitado` no tienen acceso a Ruta, ni a la API ni al AppLauncher. **No añade ningún rol nuevo al realm de Keycloak.**

### Qué hace
Dado un trayecto A→B, devuelve los anuncios de Wallapop que estén a menos de N km de desvío de la ruta real, ordenados por el orden en que se pasarían conduciendo. El filtro NO es "cerca de las ciudades del camino": es la distancia perpendicular al trazado real, calculada anuncio a anuncio, usando las coordenadas que Wallapop expone en `location.latitude`/`location.longitude` de cada ítem.

### Geometría del corredor (IMPORTANTE — no "simplificar")
Wallapop solo acepta círculos (centro + `distance_in_km`), y lo que hace falta es un corredor. Con círculos de radio `Q` cada `S` km, la desigualdad triangular da `|P C| <= R + S/2`, luego **`S = 2*(Q - R)`**, y exige `Q > R`.

La cota aparentemente más ajustada `Q >= sqrt(R^2 + (S/2)^2)` **es incorrecta**: solo vale para rutas rectas. En el exterior de una curva deja puntos hasta un 8% fuera del círculo más cercano (medido contra una polilínea Badajoz–Madrid), perdiendo anuncios en silencio. Está documentado en `ruta/backend/src/services/corridor.ts` y verificado en `corridor.test.ts`, que recorre el borde del corredor de una ruta con curvas.

El planificador elige el radio MÁS PEQUEÑO que cabe en el presupuesto de peticiones, no el más grande: cada página de Wallapop está limitada a 40 anuncios, así que los círculos grandes gastan sus huecos en anuncios lejos de la ruta y pierden recall.

### Rutas (`/ruta/api/*`)
- `GET /geocode?q=` — texto libre → coordenadas (Nominatim, cacheado en Postgres)
- `POST /search` — la búsqueda de corredor; devuelve `route` (polilínea, km, minutos), `plan` (centros, radio, espaciado, `fullCoverage`), `listings` y `stats` (`fetched`, `matched`, `requests`, `failedRequests`)
- `GET /searches` — búsquedas guardadas, siempre `activo=true`
- `POST /searches` — alta
- `GET /searches/:id` — detalle
- `PATCH /searches/:id` — edición parcial
- `DELETE /searches/:id` — borrado lógico (`activo=false`, `deleted_at=now()`)
- `GET /health`

`plan.fullCoverage` y `stats.failedRequests` se muestran en la UI cuando no son perfectos: una búsqueda parcial nunca debe parecerse a una completa.

### Alcance deliberado: solo Wallapop
Milanuncios NO tiene búsqueda por coordenadas + radio (solo por slug de provincia), así que un desvío de N km no se puede cumplir sin geocodificar cada anuncio. Queda fuera a propósito. Añadirlo más adelante no obliga a rediseñar nada: el filtro exacto por distancia a la polilínea es agnóstico de la fuente.

### Variables de entorno del backend
`RUTA_DB_HOST`, `RUTA_DB_NAME`, `RUTA_DB_USER`, `RUTA_DB_PASSWORD`, `RUTA_DB_PORT`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3011), `ORS_API_KEY` (obligatoria; sin ella `POST /search` devuelve 503 en vez de romper el arranque)

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/ruta-backend:latest`, `ghcr.io/manuhddev/ruta-frontend:latest`

---

## Pisos — Rastreador de anuncios de vivienda en venta

### Ubicación
Calendario/pisos/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que panel/, storage/, mapacyd/, ytdl/, gastos/, ofertas/, paraisos/, juegos/, watchlist/, reparto/ y ruta/)
- Frontend: React + Vite + TypeScript
- Base de datos: PostgreSQL 15, propia (`pisos`), tablas `busqueda` y `anuncio` + singleton `scraper_state`
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano (mismo patrón)
- Avisos: bot de Telegram (Telegraf) **de una sola dirección** — solo emite, no escucha comandos ni hace long polling, a diferencia del bot conversacional de `gastos`
- Validaciones: Zod en todos los endpoints que reciben body
- Sin ORM — queries directas con el cliente pg
- Con tests de backend (vitest), ejecutados en CI

### Qué hace
Vigila Fotocasa, pisos.com y Wallapop cada pocos minutos y avisa por Telegram
en cuanto aparece un piso **en venta** que cumple los criterios guardados
(zona, precio, m², habitaciones, baños, ascensor/garaje/terraza). Solo compra:
el alquiler queda fuera a propósito.

### Tipo de inmueble: `vivienda` | `local` (excluyentes)

Cada búsqueda declara un `tipo`: `vivienda` (por defecto) o `local` comercial.
No es un interruptor de "busca las dos cosas" — son criterios, secciones de
portal y avisos distintos. Reglas:

- **Migración**: `busqueda.tipo` y `anuncio.tipo` nacen con `DEFAULT 'vivienda'`,
  así que toda búsqueda y todo anuncio anteriores quedan `vivienda` y se
  comportan byte a byte igual. No hay `UPDATE` de relleno.
- **Inmutable**: el `PATCH /searches/:id` rechaza `tipo` con 400 (`.strict()` +
  `.omit`), y la allowlist de `updateBusqueda()` tampoco lo incluye (dos capas).
  El frontend nunca lo envía en una edición y el selector se deshabilita al
  editar. Para cambiar de tipo se crea otra búsqueda.
- **Fotocasa y pisos.com**: `tipo='local'` cambia el segmento de URL a la
  sección comercial (`/es/comprar/locales/…` y `/venta/locales-<zona>/`,
  **verificados contra el portal en vivo el 2026-09-10** — Madrid y Badajoz,
  ~30 anuncios/página con precio+m²+imagen al 100%; en Fotocasa el nodo trae
  `buildingType: "Business"` sin `buildingSubtype` y la ficha vuelve bajo
  `/es/comprar/local-comercial/…`), invierte el filtro de
  subtipos (acepta local/nave/oficina, rechaza piso/ático/chalet) y usa una
  horquilla de superficie ampliada `[10, 5000]` m² en vez de `[15, 1000]`.
  `minRooms`/`habitacionesDesde` no se emiten para `local`.
- **Wallapop** se omite en las búsquedas de `local` con motivo visible
  (`puedeBuscar → {ok:false}`): su categoría inmobiliaria no distingue local de
  vivienda de forma fiable.
- **Filtro fino**: para `local`, `cumpleCriterios` no evalúa habitaciones,
  baños ni ascensor/garaje/terraza; sí ubicación, precio, metros y exclusiones.
  Un anuncio cuyo `tipo` no coincide con el de la búsqueda se descarta.
- **Avisos**: la cabecera es `🏪 Local nuevo` o `🏠 Piso nuevo` según el tipo.
- **Smoke**: `npm run smoke -- <portal> "<zona>" --tipo local` (default
  `vivienda`); en `local` la cobertura por campo omite hab/baños para no leerse
  como avería.

**Lo que NO cambia con esta feature**: no hay puerto nuevo, ni base de datos
nueva, ni rol nuevo en Keycloak, ni entrada nueva en el AppLauncher — `pisos`
sigue siendo una sola subapp `admin`. La tabla de puertos, la tabla de roles y
las 16 copias internas del AppLauncher se quedan exactamente como están.

### El rastreador corre solo (IMPORTANTE)
El planificador vive **dentro del propio proceso del backend**
(`services/planificador.ts`, `setTimeout` encadenado — no `setInterval`, para
que un rastreo largo no se solape consigo mismo). No hay cron externo, systemd
timer ni asistente de por medio: mientras el contenedor esté levantado
(`restart: unless-stopped`), rastrea. Es la diferencia deliberada con
`ofertas`, cuyo scraper (`marketplace-watcher`) es un proyecto Python separado
fuera de este monorepo.

### Dos principios de diseño que explican casi todo el código
1. **Un dato desconocido no descarta un anuncio.** `null` es "el portal no lo
   dice" y pasa el filtro; solo un `false` explícito ("sin ascensor") descarta.
   Los portales solo publican los extras en la ficha, no en el listado, así que
   tratar el silencio como un "no" haría desaparecer la mayoría de los pisos
   válidos en silencio.
2. **Un rastreo parcial nunca debe parecerse a uno completo.** Un portal caído
   degrada el resultado, no lo aborta: se guarda lo encontrado y el motivo del
   fallo queda en `busqueda.ultimo_rastreo_error`, que la UI enseña en rojo.
   Mismo criterio que `plan.fullCoverage` en `ruta`.

### Portales
Todo el conocimiento específico de un portal vive en un bloque marcado dentro
de `portales/<portal>.ts` — es el único sitio a tocar si un portal cambia.

- **Fotocasa** y **pisos.com**: por nombre de zona. Se leen del JSON que la
  propia página deja embebido (JSON-LD de schema.org o el estado que hidrata su
  SPA), NO raspando clases CSS: los nombres de clase cambian con cada
  despliegue de su front, el JSON-LD está ahí para Google y es mucho más
  estable. Además, en el estado embebido se buscan nodos por su FORMA (id +
  precio + superficie) y no por su ruta exacta, que también cambia.
- **Wallapop**: mismo endpoint interno que ya usa `ruta`. Necesita
  **coordenadas y radio**, no un nombre de zona; sin ellos esa búsqueda salta
  ese portal con un motivo explícito. Tampoco expone m²/habitaciones
  estructurados (los escribe un particular), así que se extraen del título y la
  descripción en `portales/normalizar.ts`.

Por eso el filtro fino se aplica en el backend, igual para los tres portales,
después de normalizar — y no delegando en el buscador de cada uno, que ofrecen
juegos de filtros distintos.

**Idealista queda fuera a propósito**: está detrás de DataDome y un cliente
HTTP simple se bloquea en días; su API oficial (100 peticiones/mes gratis,
previa aprobación) no da para rastrear cada 15 minutos.

### Tests y smoke (IMPORTANTE)
Los tests de vitest corren contra **fixtures**, no contra los portales reales:
verifican la lógica de parseo, pero no pueden verificar que un portal siga
sirviendo hoy lo esperado — CI no sale a internet. Para eso está
`npm run smoke -- <portal|todos> "<zona>"`, que golpea el portal de verdad y
enseña la **cobertura por campo** (precio, m², habitaciones…). Esa cobertura es
la métrica real: un parser medio roto devuelve anuncios con todo a `null` y aun
así "funciona". Ejecutarlo tras cada despliegue y cuando un portal deje de
devolver resultados.

### Rutas (`/pisos/api/*`)
- `GET /searches` — búsquedas guardadas, siempre `activo=true`
- `POST /searches` — alta
- `PATCH /searches/:id` — edición parcial
- `DELETE /searches/:id` — borrado lógico (`activo=false`, `deleted_at=now()`)
- `POST /searches/:id/rastrear` — rastreo manual ("Buscar ahora"). **No
  notifica a propósito**: la primera pasada de una búsqueda nueva trae decenas
  de anuncios antiguos que no son novedades y dispararía cien mensajes de golpe
- `GET /listings` — feed de anuncios, filtros `busqueda`/`portal`/`nuevos`/`descartados`.
  Un `portal` desconocido es un 400, no una lista vacía: filtrar por algo que no
  existe devolvería un resultado indistinguible de "no hay anuncios de esa fuente"
- `PATCH /listings/:id` — marcar visto / descartado
- `POST /listings/marcar-vistos` — marca lo que encaja en el filtro (`busqueda_id`,
  `portal`), no la tabla entera: el botón se pulsa sobre una vista ya acotada
- `DELETE /listings/:id` — borrado lógico
- `GET`/`PATCH` `/scraper/state` — on/off global del rastreador (admin, Keycloak)
- `GET /health`

### Roles
Único rol con acceso: `admin` (el propietario es el único usuario), misma
postura que Gastos/Ofertas/Watchlist/Ruta. `familia` e `invitado` no tienen
acceso a Pisos, ni a la API ni al AppLauncher. **No añade ningún rol nuevo al
realm de Keycloak.**

### Bot de Telegram
Emite avisos, no escucha comandos. Alta manual vía `@BotFather` — ver
`pisos/README.md`. Sin `TELEGRAM_BOT_TOKEN`/`TELEGRAM_OWNER_CHAT_ID` el
rastreador sigue funcionando y guardando anuncios, solo se queda sin avisos (lo
dice en el log al arrancar). Un anuncio cuyo envío falla **no se marca como
notificado**, así que se reintenta en la siguiente vuelta en vez de perderse.

### Variables de entorno del backend
`PISOS_DB_HOST`, `PISOS_DB_NAME`, `PISOS_DB_USER`, `PISOS_DB_PASSWORD`,
`PISOS_DB_PORT`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3012),
`PISOS_INTERVALO_MINUTOS` (default 15, con ±20% de jitter),
`PISOS_PAGINAS_POR_PORTAL` (default 2), `TELEGRAM_BOT_TOKEN`,
`TELEGRAM_OWNER_CHAT_ID`, `WALLAPOP_CATEGORIA_INMUEBLES` (default `200`,
sobrescribible por si Wallapop cambia el id de su categoría inmobiliaria).

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/pisos-backend:latest`, `ghcr.io/manuhddev/pisos-frontend:latest`

---

## Locales — locales y farmacias en venta, con la distancia legal comprobada

### Ubicación
Calendario/locales/ dentro del monorepo elbunkerdelingeniero.

### Estado
**Entregadas las fases 1, 5, 6 y 9**: esquema, padrón, motores de distancia,
semáforo de viabilidad, API de consulta, bot de doble sentido, **los 10
rastreadores de portales** (5 de locales, 5 de farmacias), el **planificador**
(dentro del proceso del backend, `setTimeout` encadenado), la **API completa**
(`/searches`, `/listings`, `/scraper/state`), la **emisión de avisos** por
Telegram y el **frontend** React. Ya tiene entrada en el AppLauncher (las 14
copias). Pendiente: la primera pasada de `npm run smoke` con red real contra
cada portal — los parsers están escritos desde el patrón de `pisos` sin poder
verificarlos contra el portal en vivo (ver `locales/README.md`).

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que el resto de subapps Node)
- Frontend: React + Vite + TypeScript, mapa Leaflet vía npm (semáforo de
  viabilidad, feed de anuncios, panel de comprobación puntual, normativa
  editable, cobertura del padrón)
- Base de datos: PostgreSQL 15, propia (`locales`), tablas `provincia`,
  `normativa`, `farmacia`, `centro_sanitario`, `cobertura_municipio`, `busqueda`,
  `anuncio`, `geocode_cache`, `ruta_cache`, `presupuesto_rutas`, `scraper_state`
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano
- Rutas peatonales: **motor intercambiable** — OpenRouteService (`foot-walking`
  matrix, misma `ORS_API_KEY` que paraisos y ruta) o una instancia propia de
  Valhalla (`sources_to_targets`, `costing=pedestrian`)
- Geocodificación: Nominatim, 1 req/s, cacheada de forma permanente (patrón de `ruta`)
- Padrón: OpenStreetMap vía Overpass + registro oficial de la comunidad donde exista
- Bot de Telegram: Telegraf, long polling, **de doble sentido** (emite y escucha),
  como el de `gastos` y a diferencia del de `pisos`
- Validaciones: Zod en todos los endpoints que reciben body
- Sin ORM — queries directas con el cliente pg
- Con tests de backend (vitest), ejecutados en CI

### Qué hace
Busca locales comerciales en venta donde instalar una farmacia, y farmacias ya en
funcionamiento en venta, y comprueba la distancia **caminando** (no en línea
recta) a la farmacia y al centro sanitario más cercanos contra la distancia
mínima que exige esa comunidad autónoma. Ámbito nacional: las 52 provincias y las
19 comunidades están sembradas.

### El semáforo (lo que explica casi todo el diseño)
**Nunca dice "cumple" o "no cumple".** La coordenada de un anuncio no es fiable a
escala de 250 m —los portales la desplazan a propósito— así que el veredicto
lleva una banda de incertidumbre derivada de la precisión de las coordenadas
(0 m si es dirección con número, 150 m si es aproximada, 300 m si se desconoce):

- 🟢 **verde**: cumple incluso en el peor caso del error de posición
- 🔴 **rojo**: incumple incluso en el mejor caso
- 🟡 **ámbar**: el dato no permite decidir — hay que mirarlo
- ⚪ **sin_datos**: no se ha podido calcular, y se dice por qué

### Los dos errores no valen lo mismo
Un falso rojo cuesta una oportunidad; un falso verde cuesta un viaje, una señal o
peor. De esa asimetría salen tres comportamientos que hay que respetar al tocar
este código:

1. **Un padrón incompleto degrada los verdes a ámbar.** Un falso verde solo puede
   venir de una farmacia que existe y no está en la base de datos. Se valida
   contra la cota poblacional (~1 farmacia por cada 2.800 habitantes); donde no
   cuadra, no se emite ningún verde.
2. **Sin normativa cargada para una comunidad se devuelve `sin_datos`, no verde.**
3. **Sin población conocida, la cobertura se declara insuficiente.** No saber
   nunca puede leerse como "cumple".

### El prefiltro: dos radios, y el margen NO es opcional
Caminar es siempre >= la línea recta, así que descartar candidatas lejanas no
puede producir falsos negativos. Pero hay **dos** radios y confundirlos produce
falsos verdes:

- **Radio decisivo** = `umbral + margen`. Dentro de él, una candidata sin medir
  puede cambiar el veredicto, así que no medirla degrada a ámbar. Sin sumar el
  margen, una farmacia justo fuera del radio podría estar realmente dentro del
  umbral tras corregir la posición.
- **Radio informativo** = `umbral × 3 + margen`. Solo para poder decir a cuántos
  metros está la más cercana aunque cumpla de sobra.

### Normativa: es dato, no código
Una fila por comunidad en `normativa`, editable por API. El mínimo estatal son
250 m (Ley 16/1997). **`verificado` distingue lo comprobado contra la norma
autonómica de lo que solo hereda ese mínimo**: solo 6 de las 20 filas van
verificadas (Madrid 250/150, Andalucía, Comunidad Valenciana, Baleares, Canarias,
y la excepción canaria de 1.000 m en zonas farmacéuticas turísticas de tipo
común). El resto se sirve con `verificado: false` y el veredicto lo dice.

`distancia_centros_sanitarios_m` a `NULL` significa **"esta comunidad no impone
esa distancia"**, nunca "cero metros".

### Aviso legal (obligatorio en toda superficie que muestre un veredicto)
El método exacto de medición lo fija el reglamento de cada comunidad. Esta app
descarta y prioriza; **no certifica nada**. `AVISO_NO_CERTIFICA` en
`src/viabilidad/index.ts` acompaña a cada veredicto en la API y en el bot.

### El padrón hay que importarlo antes de usar nada
```bash
cd locales/backend && npm run padron -- madrid   # o `todas`
```
Con el padrón vacío toda comprobación devuelve `sin_datos`. El backend lo avisa
en el log al arrancar. Tres reglas del importador: una fuente que desaparece **se
da de baja, no se borra**; una importación fallida **no vacía nada**; y la
cobertura **se recalcula siempre** al terminar.

### Rutas (`/locales/api/*`)
- `GET/POST/PATCH/DELETE /searches` — búsquedas guardadas (Zod discriminado por
  `tipo`: `local` pide superficie/precio, `farmacia` acepta facturación y no
  exige coordenadas). Soft delete. `id` es SERIAL, no UUID.
- `POST /searches/:id/rastrear` — rastreo manual. **No notifica a propósito.**
- `GET /listings` — feed, filtros `busqueda`/`tipo`/`veredicto`/`nuevos`/`descartados`
- `PATCH /listings/:id` · `POST /listings/marcar-vistos` · `DELETE /listings/:id`
- `GET/PATCH /scraper/state` — on/off global del rastreador
- `POST /viabilidad/comprobar` — punto o dirección → veredicto (lo que usa el bot)
- `GET /viabilidad/presupuesto` — cuota de motor de rutas restante hoy
- `GET /normativa` · `PATCH /normativa/:comunidad` — distancias por comunidad
- `GET /padron/cobertura` — dónde el padrón está incompleto (`?incompletos=true`)
- `GET /padron/resumen` — qué hay cargado, por comunidad y fuente
- `GET /health`

### El rastreador corre solo
El planificador vive dentro del proceso del backend (`services/planificador.ts`,
`setTimeout` encadenado, jitter ±20%, respeta `scraper_state.running`). Mientras
el contenedor esté en pie, rastrea cada `LOCALES_INTERVALO_MINUTOS` (default 15).
La primera vuelta de una búsqueda nueva no notifica (traería decenas de anuncios
viejos). Un anuncio 🔴 o ⚪ no dispara aviso; 🟢 y 🟡 sí (el ámbar, marcado como
"a confirmar"). Un envío fallido no marca `notificado` → se reintenta.

### Roles
Único rol con acceso: `admin`, misma postura que Gastos/Ofertas/Ruta/Pisos.
**No añade ningún rol nuevo al realm de Keycloak.**

### Variables de entorno del backend
`LOCALES_DB_HOST`, `LOCALES_DB_NAME`, `LOCALES_DB_USER`, `LOCALES_DB_PASSWORD`,
`LOCALES_DB_PORT`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3013),
`LOCALES_MOTOR_DISTANCIA` (`ors`|`valhalla`, default `ors`), `ORS_API_KEY`,
`VALHALLA_URL`, `LOCALES_PRESUPUESTO_RUTAS_DIARIO` (default 400 — **el endpoint
de matriz de ORS tiene cuota más baja que el de direcciones**),
`LOCALES_INTERVALO_MINUTOS` (default 15, jitter ±20%),
`LOCALES_PAGINAS_POR_PORTAL` (default 2), `OVERPASS_URL`,
`LOCALES_DATASET_MADRID`, `NOMINATIM_USER_AGENT`, `TELEGRAM_BOT_TOKEN`,
`TELEGRAM_OWNER_CHAT_ID`. Ver `locales/backend/.env.example`.

### Red Docker
`calendario-net` (externa). El servicio `locales-valhalla` del compose de
producción está tras el perfil `valhalla` y **apagado por defecto**: construir
las teselas de España tarda del orden de una hora y ocupa varios GB, y el backend
no depende de él para arrancar.

### Imágenes Docker
`ghcr.io/manuhddev/locales-backend:latest`, `ghcr.io/manuhddev/locales-frontend:latest`

---

## Trader — Laboratorio de predicción de precios de cripto

### Ubicación
**Fuera de este monorepo**: `crypto-trader/`, repositorio propio
(`https://github.com/ManuHDdev/crypto-trader`, privado). Se integra igual que
`vine-bot` y `marketplace-watcher`: ruta en nginx y entrada en el menú de apps,
sin vivir dentro de `Calendario/`.

### Stack
- Backend: **Python 3.12 + FastAPI** — la única subapp que no es Fastify/TypeScript.
  Desviación deliberada: el backend es un pipeline de investigación con pandas,
  LightGBM y pyarrow, y reescribirlo en Node para respetar la convención sería
  el tipo equivocado de consistencia.
- Frontend: React + Vite + TypeScript (igual que el resto)
- Sin base de datos: los datos son Parquet y JSON sobre un bind mount
  (`/home/manu/trader/data`, ~51MB: velas de 676 pares, series exógenas,
  evaluaciones y cuentas de paper trading)
- Autenticación: Keycloak 26.1, realm "calendario", RS256 verificado con PyJWT
  contra el JWKS del realm. A diferencia del resto de subapps no se verifica el
  JWT a mano: reimplementar comprobaciones de firma en un segundo lenguaje para
  imitar una decisión de estilo añade riesgo sin añadir consistencia real.
- Tests: 261 backend (pytest), 28 frontend (vitest)

### Roles
Único rol con acceso: `admin`. No hay nivel de solo lectura — lo que sirve es un
registro de investigación privado. `familia` e `invitado` reciben 403 (no 401:
están autenticados, reenviarlos al login sería un bucle).

### Rutas (`/trader/api/*`)
- `GET /health` — **única ruta abierta**, porque un healthcheck que necesita
  credencial no sirve como healthcheck
- `GET /status` — series almacenadas y si la ejecución real está activada
- `GET /candles?symbol=&timeframe=&limit=` — velas OHLCV
- `GET /signals?timeframe=` — lectura actual por activo (régimen de tendencia,
  ciclo de halving, estructura Wyckoff), cada una etiquetada con la evidencia
  que el laboratorio estableció para ella
- `GET /paper` — cuentas de paper trading y su curva de equity
- `GET /evaluations`, `GET /evaluations/:symbol/:timeframe` — informes
  walk-forward guardados

Toda la API es de solo lectura: hay un test que falla si aparece cualquier ruta
que no sea `GET`. No existe ninguna credencial de exchange ni ningún camino de
código que coloque una orden.

### Trabajo programado
Cron diario en el VPS a las 00:30 UTC:
`docker exec trader-backend python scripts/tick.py`. Refresca las velas y
avanza las cuentas de paper trading una barra. Idempotente: reejecutarlo no
duplica nada y una ejecución tras una caída recupera los días perdidos.

### Variables de entorno del backend
`CRYPTO_DATA_DIR`, `CRYPTO_MODEL_DIR`, `CRYPTO_CORS_ORIGINS`,
`CRYPTO_KEYCLOAK_CERTS_URL`, `CRYPTO_KEYCLOAK_ISSUER`, `CRYPTO_ENABLE_DOCS`
(false en producción: el frontend proxea todo el prefijo `/trader/api/`, así que
un Swagger expuesto entregaría el esquema a cualquiera que cargase la URL),
`CRYPTO_LIVE_TRADING_ENABLED` (ningún camino de código honra `true`; existe para
que la intención sea explícita)

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/trader-backend:latest`, `ghcr.io/manuhddev/trader-frontend:latest`

### CI/CD
El workflow del propio repositorio publica en GHCR usando el `GITHUB_TOKEN` que
GitHub acuña por ejecución con `permissions: packages: write` — **no** un PAT en
`GHCR_TOKEN` como el resto del monorepo. Una credencial de larga vida menos que
crear, guardar y rotar. El job de despliegue está tras
`vars.VPS_DEPLOY_ENABLED` y apagado hasta que se instale una clave SSH dedicada;
mientras tanto se despliega con `scripts/deploy.sh` desde una estación con
acceso al VPS. Ver `DEPLOY.md` en ese repositorio.

### Aviso importante sobre nginx
El bloque `location /trader/` está aplicado **in situ** en el fichero del
servidor (`/home/manu/nginx-shared/conf.d/elbunkerdelingeniero.conf`), que ha
divergido de `nginx/calendario.conf` de este repositorio. Copiar el fichero del
repo encima del servidor rompería las rutas que solo existen allí.

---

## Fútbol (Football Predictor) — Predicción de resultados de fútbol

### Ubicación
Repo independiente `football-predictor/` (fuera de este monorepo), bajo
`/futbol/` — mismo patrón que Rummikub Assistant y Trader: repo standalone
con su propio stack, unido a `calendario-net`.

### Stack
- Backend Python 3.11 + FastAPI hexagonal; frontend React 19 + Vite.
- BD PostgreSQL 16 propia — servicio `db` en su `docker-compose.prod.yml`
  (llamado `db`, **no** `postgres`, para no chocar en `calendario-net` con
  el `postgres` de Calendario).
- Predicción: Dixon-Coles + capa GBM (LightGBM) gateada por backtest,
  100% local, sin LLM ni APIs de pago. Datos: temporada actual de
  football-data.org, histórico (~5 temporadas) de football-data.co.uk.
- Auth: realm `calendario`, cliente compartido `calendario-frontend`
  (sin cliente propio), JWT con PyJWT + PyJWKClient. Solo rol `admin`.

### Rutas (`/futbol/api/*`)
`GET /fixtures`, `GET /fixtures/{id}`, `GET /model/performance`,
`GET /health` (abierto). La Champions League no se predice (el modelo es
por liga; el seed solo cubre las 5 grandes).

`GET /usage` — consumo de hoy de Football-Data.org (interno, para el dashboard
de Panel), bearer-token-gated con `PANEL_INTERNAL_TOKEN` — mismo contrato que
`GET /usage` de Paraísos/Watchlist (comparación en tiempo constante, un JWT de
Keycloak NO da acceso a esta ruta). Esto añade una dependencia cruzada de
repos: `PANEL_INTERNAL_TOKEN` debe tener el mismo valor en el `.env` de
`football-predictor` que en Panel/Paraísos/Watchlist, pese a vivir en un
repositorio separado — ver `panel/backend/src/services/subappUsage.ts`
(`FUTBOL_BACKEND_URL`, default `http://football-predictor-backend-1:8000`).
**Path interno distinto al de Paraísos/Watchlist**: el backend FastAPI registra
la ruta como `/usage` a secas (no `/futbol/api/usage`) — ese prefijo solo lo
añade nginx para el dominio público. Panel llama a `/usage` directamente
contra el contenedor, sin pasar por nginx.

### Despliegue
Pipeline propio en GitHub Actions (`football-predictor/.github/workflows/deploy.yml`,
`workflow_dispatch`): SSH, `deploy/.env`, `docker compose up -d --build`,
health-check. Contenedores `football-predictor-{backend,db,frontend}-1`.

Los bloques nginx `/futbol/` y `/futbol/api/` viven en `nginx/calendario.conf`
de este repo (como los de `trader`/`locales`), así que sobreviven a cualquier
redeploy de Calendario. El `deploy/scripts/install-nginx-snippet.sh` del repo
de football-predictor solo hace falta en un servidor donde ese fichero aún no
los tenga, y no hace nada si ya están.

---

## Tenis (Tennis Predictor) — Predicción de resultados de tenis

### Ubicación
Repo independiente `tennis-predictor/` (fuera de este monorepo), bajo
`/tenis/` — mismo patrón que Fútbol (Football Predictor): repo standalone
con su propio stack, unido a `calendario-net`. Este documento solo cubre el
registro/plumbing de este monorepo (AppLauncher, roles de Keycloak, nginx,
Panel); el backend/frontend del predictor de tenis vive y se despliega
enteramente en `tennis-predictor/`.

### Auth (a implementar en `tennis-predictor`, no en este repo)
Realm `calendario`, cliente compartido `calendario-frontend` (sin cliente
propio, sin redirect URIs nuevas) — mismo patrón que Fútbol. El backend de
`tennis-predictor` debe verificar el JWT contra el JWKS de ese realm y
aplicar, en su equivalente de `authMiddleware`/guard de rol:
- Rutas de escritura → roles `admin` o `tenis_admin`
- Rutas de lectura → roles `admin`, `familia`, `tenis_admin` o `tenis_invitado`

(mismo patrón documentado para el resto de subapps con roles delegados —
ver sección "Sistema de roles" más abajo).

### nginx
Los bloques `/tenis/` y `/tenis/api/` viven en `nginx/calendario.conf` de
este repo (como los de `futbol`), proxeando a `tennis-predictor-frontend-1`
y `tennis-predictor-backend-1` respectivamente — los contenedores reales los
levanta el propio `tennis-predictor` con su compose, no este repo.

### AppLauncher
Entrada `tenis` añadida a las 16 copias internas (id, nombre, color
`#d4f21e`, icono de pelota de tenis, `roles: ['admin']` — visible solo para
`admin`, convención por defecto para subapps nuevas).

---

## Finanzas — calculadoras financieras + histórico de precio de vivienda

### Ubicación
Calendario/finanzas/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Frontend: React + Vite + TypeScript. Las calculadoras son funciones puras
  (`frontend/src/lib/calculators.ts`) que corren enteramente en el navegador.
- Backend: Fastify + Node.js + TypeScript (igual que el resto de subapps
  Node del monorepo) — **primer backend y primera base de datos de
  Finanzas**, añadido para la sección de histórico de precio de vivienda.
- Base de datos: PostgreSQL 15, propia (`finanzas`), tabla `precio_vivienda`
  + singleton `importacion_estado` (patrón `scraper_state` de pisos/locales)
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano
  (mismo patrón que panel/storage/mapacyd/ytdl/gastos)
- Parseo de XLS: `xlsx` (SheetJS), leyendo con `codepage: 1252` para que los
  acentos del origen (fichero legado en Windows-1252, no UTF-8) salgan bien
- Validaciones: Zod en los endpoints que reciben query params
- Sin ORM — queries directas con el cliente pg
- Tests: vitest en frontend (`calculators.test.ts`, `preciosVivienda.test.ts`)
  y **primeros tests de backend de Finanzas** (`xlsParser.test.ts`,
  `importador.test.ts`)

### Roles
Reutiliza los roles globales `admin` e `invitado` — **no crea ningún rol nuevo
en Keycloak, no toca `realm-export.json`**. Visible en el AppLauncher para
cualquier usuario autenticado con alguno de esos dos roles. Todas las rutas
del backend excepto `/health` exigen JWT válido con rol `admin` o `invitado`.

### Calculadoras (funciones puras, sin red)
1. Interés compuesto (con aportaciones periódicas opcionales)
2. Regla del ×4 — préstamo máximo saludable
3. Ahorro necesario para comprar (20% entrada + 10% gastos)
4. Cuota máxima de hipoteca ("llave de la cuota", 35% del sueldo neto)
5. Precio máximo de vivienda según ahorros ("llave del ahorro")
6. Colchón de seguridad post-compra ("llave del colchón", 3× gastos fijos)
7. Deuda buena vs. deuda mala (amortización francesa + fondo de reserva)
8. Hipoteca: TIN vs. TAE
9. Comprar para alquilar (rentabilidad)
10. Pérdida de poder adquisitivo por inflación (dinero parado, sin invertir)
11. Invertir para Airbnb (rentabilidad de alquiler turístico — ver subsección propia)

### Histórico de precio de vivienda por provincia (nuevo)
Gráfica de línea temporal del precio medio de vivienda libre (€/m²) por
provincia/comunidad autónoma/total nacional, con datos reales del
Ministerio de Transportes y Movilidad Sostenible, actualizados
periódicamente. Fuente: `https://apps.fomento.gob.es/BoletinOnline2/sedal/35101000.XLS`
("Tabla 1: Valor tasado medio de vivienda libre"), histórico trimestral
desde 1995, 8 hojas (~4 años cada una).

**Gráfica: `lightweight-charts` (TradingView), no Recharts.** Primera
versión usaba Recharts con zoom/pan hecho a mano (rueda del ratón +
arrastre reimplementados desde cero) — quedó con varios bugs sutiles
(dominio Y mal calculado, ticks con ruido de coma flotante,
`preventDefault` roto por el modo pasivo de `onWheel` en React 17+) y una
UX peor que la ya resuelta en `crypto-trader` (`PriceChart.tsx`/
`EquityChart.tsx`), que usa `lightweight-charts` con zoom/pan, autoescala
del eje de precio y ajuste al contenedor ya integrados de fábrica.
Sustituida por completo por esa misma librería, mismo patrón que Trader:
`createChart` + `AreaSeries`, `autoSize: true`, `timeScale().fitContent()`
tras cargar datos. Los colores se leen de las variables CSS del
tema (`--accent`, `--border`, `--text-secondary`) en la creación y se
reaplican con un `MutationObserver` sobre `data-theme` cuando el usuario
cambia de claro a oscuro, porque el gráfico pinta en un `<canvas>` y no
sigue las variables CSS por sí solo.

**Clasificación de filas (ambito nacional/ccaa/provincia) — NO se hace por
heurística de formato.** Se verificó contra el fichero real que "provincia =
nombre con relleno de espacios a la derecha" es falso: Barcelona, Girona,
Lleida, Tarragona (Cataluña), Coruña (A)/Lugo/Ourense/Pontevedra (Galicia) y
Araba/Alava/Gipuzkoa/Bizkaia (País Vasco) son provincias sin ningún relleno,
indistinguibles por formato de una fila de comunidad autónoma. En su lugar,
`backend/src/services/xlsParser.ts` usa un mapa canónico fijo de comunidad
autónoma → provincias (la geografía de España no cambia), con la ortografía
exacta verificada contra el fichero. Las 7 comunidades uniprovinciales
(Asturias, Balears, Cantabria, Madrid, Murcia, Navarra, Rioja) se importan
dos veces (`ambito='ccaa'` y `ambito='provincia'`) para que también
aparezcan en el desplegable de provincias del frontend. Total verificado: 1
nacional + 18 filas de comunidad autónoma (incluye el agrupador "Ceuta y
Melilla") + 52 provincias.

### Importador programado
`backend/src/services/importador.ts`, patrón calcado del planificador de
`pisos`/`locales`: `setTimeout` encadenado (nunca `setInterval`) cada
`FINANZAS_INTERVALO_IMPORTACION_HORAS` (default 24h, jitter ±10% — el origen
solo cambia una vez por trimestre, así que no hace falta jitter agresivo).
Al arrancar, si la tabla `precio_vivienda` está vacía lanza una importación
inicial inmediata; si no, espera al primer intervalo. Descarga con
User-Agent de navegador (el Ministerio devuelve 403 sin uno). Una
importación fallida (red caída, fichero cambiado de formato) no vacía la
tabla ni tumba el backend: se loguea y se deja constancia en
`importacion_estado`, reintentando en el siguiente ciclo. Upsert idempotente
por `(ambito, nombre, anio, trimestre)` — reimportar el fichero entero nunca
duplica, y actualiza el valor si el Ministerio revisa un dato pasado.

### Rutas (`/finanzas/api/*`)
- `GET /precios-vivienda/provincias` — nombres distintos con
  `ambito='provincia'`, ordenados alfabéticamente (para el desplegable)
- `GET /precios-vivienda?nombre=<provincia|ccaa|TOTAL NACIONAL>` — serie
  histórica completa para ese nombre exacto, ordenada por año/trimestre. Un
  `nombre` desconocido es 400, no una lista vacía (mismo criterio que un
  `portal` desconocido en `pisos`)
- `GET /precios-vivienda/estado` — última ejecución del importador (cuándo,
  si salió bien, cuántas filas)
- `GET /precios-vivienda/capitales` — nombres distintos de capital con datos,
  ordenados alfabéticamente (variante "por capital", ver subsección de abajo)
- `GET /precios-vivienda/capital?nombre=<capital>` — serie histórica de esa
  capital, un punto por `fecha_captura`, media ponderada por `num_anuncios`
  entre los portales que tengan fila ese día. `nombre` desconocido es 400.
- `GET /precios-vivienda/capital/estado` — última vuelta del scraper de
  capitales (cuándo, capitales con dato/sin dato, error si la vuelta entera
  falló)
- `GET /health`

### Variables de entorno del backend
`FINANZAS_DB_HOST`, `FINANZAS_DB_NAME`, `FINANZAS_DB_USER`,
`FINANZAS_DB_PASSWORD`, `FINANZAS_DB_PORT`, `KEYCLOAK_CERTS_URL`,
`CORS_ORIGIN`, `PORT` (default `3014`),
`FINANZAS_INTERVALO_IMPORTACION_HORAS` (default `24`),
`FINANZAS_INTERVALO_SCRAPER_CAPITAL_HORAS` (default `24`)

### Histórico de precio de vivienda por CAPITAL de provincia (nuevo, complementario)
Segunda fuente de precio de vivienda, deliberadamente distinta de la del XLS
del Ministerio: precio medio de OFERTA (anuncios reales de Fotocasa y
pisos.com), no de tasación oficial, y por CAPITAL de provincia en vez de por
provincia entera — una capital es sistemáticamente más cara que la media
rural de su provincia, y el XLS no distingue eso. No sustituye a
`precio_vivienda`/`importador.ts`: son dos gráficas distintas, conmutables
con un selector en la misma sección del frontend (`Oficial` vs `Anuncios`),
nunca mezcladas en la misma serie.

**Módulo de portales — fork deliberado de `pisos/backend/src/portales/`.**
`backend/src/portales/{http,extraer,normalizar,fotocasa,pisoscom}.ts` son
copias literales de los mismos ficheros de `pisos` (mismo comentario de
cabecera, misma lógica, mismos tests adaptados) — es un fork de código propio
para no acoplar `finanzas` al backend de `pisos`, no una reescritura. El
único cambio real es de tipos: `portales/types.ts` define `AnuncioCrudo`,
`PortalId` y `TipoInmueble` localmente en vez de importarlos de
`pisos/backend/src/types/pisos.ts` (que no existe en este subapp), y
`fotocasa.ts`/`pisoscom.ts` importan desde ahí. Solo se copian Fotocasa y
pisos.com — nunca Wallapop (necesita coordenadas, no nombre de ciudad) ni
Idealista (excluido en todo el monorepo, detrás de DataDome).

**Mapa provincia → capital fijo, no derivado.** `services/capitales.ts`
(52 entradas, mismo criterio que el mapa canónico de `xlsParser.ts`: la
geografía no cambia, así que un mapa a mano es más fiable que cualquier
heurística). Casos no triviales que reutilizan sin cambios la lógica ya
verificada de `pisos` (`esCapitalDeProvincia`/`slugificar` en
`normalizar.ts`, que ya cubre estos nombres): A Coruña, Castellón de la
Plana, Vitoria-Gasteiz, San Sebastián, Santa Cruz de Tenerife, Las Palmas de
Gran Canaria.

**Scraper secuencial y más conservador que `pisos` (IMPORTANTE).**
`services/capitalScraper.ts`, patrón calcado de `importador.ts` (`setTimeout`
encadenado, nunca `setInterval`) pero con su propio intervalo
(`FINANZAS_INTERVALO_SCRAPER_CAPITAL_HORAS`, default 24h). Recorre las 52
capitales EN SECUENCIA (nunca en paralelo), una sola página por
capital+portal (no dos, como en `pisos`: esto es una foto periódica del
precio medio, no un feed de anuncios nuevos), con una pausa aleatoria de 2-4s
entre capital y capital — más conservador que el ritmo de `pisos` porque este
tráfico (52 ciudades seguidas) no se ha probado contra los portales todavía.
Un capital o portal que falla (bloqueo, red, cero anuncios con precio+m²
válidos) se loguea y se omite (no inserta fila con precio 0), sin abortar la
vuelta — mismo principio que "un rastreo parcial nunca debe parecerse a uno
completo" en `pisos`. `precio_m2_medio` es la media de precio/m² solo entre
los anuncios que tienen AMBOS datos; upsert idempotente por
`(capital, portal, fecha_captura)`, extraído como función pura
(`construirUpsertFilaCapitalQuery`) igual que `importador.ts`.

**Tablas nuevas, y por qué el arranque del backend también las crea.**
`precio_vivienda_capital` y `capital_scraper_estado` (ver `infra/init.sql`).
`init.sql` SOLO se ejecuta al crear el volumen de Postgres desde cero — el
contenedor `finanzas-db` de producción ya existe con datos reales, así que
editar `init.sql` no basta para desplegar este cambio. Por eso
`backend/src/services/ensureSchemaCapitales.ts` ejecuta los mismos
`CREATE TABLE IF NOT EXISTS` en cada arranque del backend, ANTES de arrancar
el scraper (llamado desde `index.ts` junto a `arrancarImportador`). Los dos
ficheros llevan un comentario cruzado señalando al otro — si se toca el
esquema, hay que tocar los dos.

### nginx — sin bloque `/finanzas/api/` en `nginx/calendario.conf`
A diferencia de lo que un primer vistazo a `mapacyd` podría sugerir,
`nginx/calendario.conf` (el nginx de dominio) **no** tiene un bloque por
subapp para su API — solo un único `location /finanzas/` que reenvía todo a
`finanzas-frontend`. El split entre estáticos (`/finanzas/`) y API
(`/finanzas/api/` → `finanzas-backend:3014`) vive en el nginx que se
empaqueta DENTRO de la propia imagen de `finanzas-frontend`
(`frontend/nginx.conf`) — mismo patrón que gastos/ofertas/paraisos/pisos/etc.
No confundir con mapacyd, que tampoco tiene ese split porque no tiene
backend propio expuesto tras `/mapacyd/api/` en absoluto.

### Rentabilidad de alquiler por zona (nuevo, complementario)

Tercera funcionalidad del módulo de portales: para una ubicación dada,
devuelve anuncios EN VENTA con una estimación de a cuánto se podrían
alquilar, a partir del precio/m² real de alquiler de esa misma zona.
Complementa (no sustituye) las dos calculadoras/gráficas anteriores — sigue
sin haber tabla ni persistencia: cada búsqueda rastrea los portales en el
momento y devuelve el resultado, sin guardar nada (ni `busqueda_id`, ni
programación, ni `ensureSchema*`).

**Dimensión `operacion` (venta/alquiler) añadida al módulo de portales.**
`portales/types.ts` añade `operacion: 'venta' | 'alquiler'` (obligatorio) a
`CriteriosPortal`, con el mismo patrón `TIPOS_OPERACION`/`TipoOperacion` que
ya existía para `TIPOS`/`TipoInmueble`. Es ortogonal al `tipo` (vivienda/
local): las cuatro combinaciones son válidas.

- **Fotocasa**: `construirUrl` cambia el segmento `comprar` → `alquiler`
  según `operacion`. `pareceAnuncio()` ya NO rechaza el alquiler a fuego
  (antes tenía un rechazo hardcodeado con el comentario "esta app es solo
  compra", heredado de `pisos`): ahora compara `transactionTypeId` contra el
  esperado para la operación pedida (`1`=venta, `3`=alquiler).
- **pisos.com**: `construirUrl` cambia el segmento `venta` → `alquiler`. No
  hace falta tocar el parseo de tarjetas: pisos.com no distingue venta de
  alquiler en la forma del anuncio, solo en la URL del listado.
- **`capitalScraper.ts`** (histórico por capital) fija `operacion: 'venta'`
  en `criteriosParaCapital()` — sigue rastreando solo compra, comportamiento
  sin cambios; sus tests existentes pasan igual.

**Mediana compartida, no duplicada.** `services/mediana.ts` extrae la
función `mediana()` que antes vivía inline en `calcularPrecioMedioM2()` de
`capitalScraper.ts`. Ahora la usan los dos servicios: `capitalScraper.ts`
para el precio/m² de VENTA por capital, y `rentabilidadZona.ts` para el
precio/m² de ALQUILER por zona. Mismo motivo en los dos sitios: con una
muestra pequeña (~20-30 anuncios), un único atípico mal etiquetado dispara
una media aritmética a un valor disparatado (caso real: un anuncio de Jaén a
~15.800 €/m² entre anuncios normales de ~1.800-2.000 €/m², ver el
comentario de `calcularPrecioMedioM2`); la mediana lo ignora sin necesidad
de detectarlo.

**Cómo se estima el alquiler de cada anuncio.** `services/rentabilidadZona.ts`
busca EN PARALELO anuncios en venta y en alquiler (Fotocasa + pisos.com,
`tipo: 'vivienda'`, hasta 2 páginas por portal). De los anuncios de alquiler
que tengan AMBOS datos (precio y metros — igual que en `capitalScraper.ts`,
un dato a medias no cuenta pero no descarta el resto), calcula la MEDIANA de
€/m²/mes de la zona. Cada anuncio en venta que también tenga precio y metros
recibe `alquilerMensualEstimado = medianaAlquilerM2 * metros`; sin mediana
(cero comparables), `alquilerMensualEstimado` es `null`, nunca un número
inventado. `confianza` es `'baja'` por debajo de 5 comparables (constante
`MIN_COMPARABLES_ALTA_CONFIANZA`, no un número mágico repetido). Un portal o
la pata de alquiler entera que falla se loguea y se omite, sin tumbar la
búsqueda — mismo principio que `plan.fullCoverage` en `ruta` y el rastreo
parcial de `pisos`; los avisos (`avisos: string[]`) lo dejan explícito en la
respuesta en vez de una lista vacía sin explicación.

**No calcula rentabilidad en el backend, a propósito.** La ruta solo junta
"anuncios en venta" + "alquiler estimado por m²"; el cálculo de
cash-on-cash (entrada, TIN, gastos…) se queda en el frontend, reutilizando
`calcularAlquilerRentabilidad` de `lib/calculators.ts` — la misma función
que ya usa "Comprar para alquilar". Así, cambiar un parámetro de
financiación re-rankea el resultado al instante, sin una petición nueva por
cada tecleo. El ranking en sí es una función pura y testeada,
`calcularRankingRentabilidad()` en `frontend/src/lib/rentabilidadZona.ts`.

### Rutas (`/finanzas/api/*`, cont.)
- `GET /rentabilidad-zona?ubicacion=<texto>` — búsqueda síncrona (admin,
  invitado). `ubicacion` vacía o ausente es 400. Devuelve `{ ubicacion,
  listings[], numComparablesAlquilerTotal, medianaAlquilerM2, medianaVentaM2,
  numComparablesVentaTotal, avisos[] }`.

### ROI sin apalancamiento (nuevo, complementario — inspirado en roiexplorer.com)

`calcularAlquilerRentabilidad()` (`frontend/src/lib/calculators.ts`) devuelve
ahora también `roiSinApalancamientoPct`, campo aditivo junto al ya existente
`rentabilidadNetaSobreInversionPct` — no sustituye nada, ambos conviven.
Fórmula: `ingresoAlquilerAnualEfectivo / (precioVivienda * (1 +
gastosCompraPct/100)) * 100`, es decir, la renta anual ya descontado el
vacío sobre el coste total de adquisición **como si se pagara al contado**,
sin restar gastos operativos (IBI, comunidad, seguro, mantenimiento,
gestoría) ni cuota de hipoteca — a diferencia de
`rentabilidadNetaSobreInversionPct`, que sí es cashflow real tras hipoteca y
gastos sobre lo que realmente se pone de bolsillo. Verificada contra el
ejemplo publicado por roiexplorer.com (precio 90.000€, gastos de compra
10% → coste total 99.000€, renta anual efectiva 11.220€ → ROI = 11.33% ≈ su
"11.3%" redondeado). Se muestra junto a la rentabilidad con apalancamiento
tanto en "Comprar para alquilar" (`AlquilerRentabilidadCalculator.tsx`) como
en el detalle de cada listing de "Rentabilidad de alquiler por zona"
(`BuscadorRentabilidadAlquiler.tsx`) — en el listado compacto de zona sigue
mostrándose solo la cifra con apalancamiento como métrica de orden, para no
saturar cada fila con dos porcentajes.

### AVM — valoración automática del precio de venta (nuevo, complementario)

Extiende `rentabilidadZona.ts` (backend) con una segunda mediana, calculada
sobre los MISMOS anuncios en venta que el servicio ya trae (sin scraping
nuevo): `medianaVentaM2` es la mediana de €/m² de `enVenta` (reutiliza
`mediana()` de `services/mediana.ts`, mismo patrón que `medianaAlquilerM2`,
pero es una magnitud distinta — una viene de los comparables de alquiler,
la otra de los propios anuncios en venta). `numComparablesVentaTotal` es el
recuento detrás de esa mediana.

Cada listing del resultado añade `desviacionVsMedianaVentaPct: number |
null` = `((precio/metros - medianaVentaM2) / medianaVentaM2) * 100`,
redondeado a 2 decimales. Negativo = por debajo de la mediana de la zona
(posible chollo); positivo = por encima (posible sobreprecio) — el signo NO
se invierte, sigue esa convención. `null` cuando `medianaVentaM2` es `null`
(cero o un único comparable de venta) — nunca un 0% inventado. Sin mediana
de venta, se añade un aviso a `avisos[]`, mismo principio de transparencia
que el aviso ya existente de comparables de alquiler insuficientes.

Frontend: `BuscadorRentabilidadAlquiler.tsx` muestra una línea "resumen de
la zona" (mediana de venta y de alquiler, con su recuento de comparables)
sobre el mapa, y un badge con `desviacionVsMedianaVentaPct` (formateado por
`formatearDesviacionVenta()` en `lib/rentabilidadZona.ts`, p. ej. "-12.0%
vs. mediana de la zona") tanto en el panel de detalle como en cada fila del
listado — coloreado con `--success`/`--danger` (favorable/desfavorable),
mismo criterio visual que el veredicto de rentabilidad. Un listing con
`desviacionVsMedianaVentaPct === null` no muestra badge.

### Modo "por habitaciones" (nuevo, complementario — inspirado en roiexplorer.com)

`rentabilidad-zona` puede estimar el alquiler de dos formas: `alquiler_completo`
(el piso entero, comportamiento original, sigue siendo el default) o
`habitaciones` (ingreso alquilando cada habitación por separado — mayor
rentabilidad, más gestión). El `modo` es un parámetro de la BÚSQUEDA (rastrea
comparables distintos del portal), no un ajuste client-side como los
parámetros de financiación: cambiarlo dispara una petición nueva.

**Dimensión `operacion: 'compartir'` en el módulo de portales**, tercera
operación junto a `venta`/`alquiler`. Solo Fotocasa la soporta:

- **Fotocasa** (`portales/fotocasa.ts`): sección `/es/compartir/pisos/<zona>/
  todas-las-zonas/l`. El segmento es SIEMPRE `pisos`, nunca `SECCION[tipo]`
  (a diferencia de venta/alquiler) — el alquiler por habitaciones solo aplica
  a pisos completos, no a locales. `transactionTypeId: 5` identifica un nodo
  de "compartir" (venta=1, alquiler=3). `pareceAnuncio` no necesita ningún
  cambio propio: `buildingType: "Flat"` de un nodo "compartir" ya pasa el
  filtro de vivienda existente.
- **GOTCHA importante — el precio es lo único fiable de un anuncio
  "compartir".** Las `features` (`surface`, `rooms`…) de un nodo "compartir"
  describen el PISO ENTERO donde está la habitación, no la habitación
  alquilada (verificado con un anuncio real: 320 €/mes en un nodo que
  reporta 389 m² y 12 habitaciones — son los datos del piso, no de la
  habitación). Por eso NUNCA se calcula precio/m² para un comparable de
  "compartir": solo se usa su `precio` en bruto (ver
  `services/rentabilidadZona.ts::preciosHabitacion`, que deliberadamente NO
  reutiliza la lógica de `preciosPorM2Alquiler`).
- **pisos.com** (`portales/pisoscom.ts`) no tiene sección de alquiler por
  habitaciones: `puedeBuscar` rechaza `operacion === 'compartir'` con motivo
  explícito, mismo patrón que Wallapop necesitando coordenadas en `pisos`;
  `construirUrl` no se toca para este caso.

**Cálculo (`services/rentabilidadZona.ts`, `calcularRentabilidadZona`).** Con
`modo: 'habitaciones'` se buscan comparables de `compartir` en vez de
`alquiler` (mismo presupuesto de páginas). `medianaPrecioHabitacion` es la
mediana (`mediana()` de `services/mediana.ts`) del PRECIO en bruto de esos
comparables, nunca de €/m². Cada anuncio en venta con `habitaciones` conocido
(no `null`, > 0) recibe `alquilerMensualEstimado = medianaPrecioHabitacion *
habitaciones`; un anuncio sin ese dato se EXCLUYE del todo (mismo principio
de "un dato desconocido no se sustituye por una suposición" que ya rige
precio/metros). `numComparablesAlquiler`/`confianza` siguen el mismo umbral
(`MIN_COMPARABLES_ALTA_CONFIANZA`) contando comparables de `compartir`. El
AVM (`medianaVentaM2`/`desviacionVsMedianaVentaPct`) no cambia con el modo:
sigue viniendo siempre de `enVenta`. `RentabilidadZonaResultado.modo` hace
eco del modo pedido (`'alquiler_completo'` si se omite); los `avisos[]`
distinguen el texto según el modo ("sin anuncios de alquiler por
habitaciones" vs. la redacción original de piso completo).

**Ruta**: `GET /rentabilidad-zona?ubicacion=<texto>&modo=alquiler_completo|
habitaciones` — `modo` opcional (Zod, default `alquiler_completo`), un valor
fuera de esa unión es 400.

**Frontend**: selector de dos botones ("Alquiler completo" / "Por
habitaciones", mismo patrón visual `role="tablist"` que el toggle
Oficial/Anuncios de `PreciosVivienda.tsx`) en
`BuscadorRentabilidadAlquiler.tsx`, junto al campo de ubicación. Cambiar de
modo repite la búsqueda automáticamente si ya hay una ubicación cargada — la
UI lo explica con un texto de ayuda ("necesita comparables distintos del
portal"). La etiqueta del alquiler estimado es sensible al modo
(`etiquetaAlquilerEstimado()` en `lib/rentabilidadZona.ts`): "Alquiler
estimado" en modo piso completo, "Ingreso estimado (N habitaciones)" en modo
habitaciones — tanto en el panel de detalle como en cada fila del listado.

### Dibujar zona en el mapa (nuevo, complementario — inspirado en roiexplorer.com)

Filtro client-side puro sobre los listings ya traídos por la búsqueda de
`rentabilidad-zona` — sin scraping nuevo, sin petición HTTP nueva, sin cambio
de backend. Dibujar una zona en el mapa reduce lo que se ve en el mapa Y en
la lista a los pisos cuyas coordenadas caen dentro del polígono.

**Sin librerías de dibujo.** Igual que el resto del monorepo
(`paraisos/SpotMap.tsx`, `locales/MapaViabilidad.tsx`, `ruta`), Leaflet
plano, nunca `leaflet-draw` ni ninguna otra dependencia nueva. El dibujo se
implementa a mano en `RentabilidadZonaMapa.tsx`: un botón "Dibujar zona"
activa el modo dibujo (cursor en cruz vía
`map.getContainer().style.cursor`, mismo patrón que `pickingMode` de
`SpotMap.tsx`, y `map.dragging.disable()` mientras se dibuja — el gesto
principal del clic es añadir un vértice, no mover el mapa); cada clic añade
un vértice, pintado como una línea discontinua en curso
(`L.polyline`/`L.circleMarker`). Cerrar la zona es una acción EXPLÍCITA (botón
"✓ Cerrar zona", habilitado desde 3 vértices) en vez de detectar un clic
cerca del primer punto — más discoverable y sin ambigüedad de radio de
clic. "✕ Borrar zona" limpia el polígono y el filtro, mostrando todo otra
vez; "Cancelar" durante el dibujo descarta los vértices sin cerrar nada.

**`puntoDentroDePoligono()` — `frontend/src/lib/geometria.ts` (nuevo).**
Función pura, ray-casting/even-odd clásico: cuenta cruces de un rayo
horizontal desde el punto hacia +∞ en longitud contra cada arista del
polígono; impar = dentro. No necesita que `vertices` repita el primer punto
al final (se cierra implícitamente). Caso borde documentado explícitamente
en el propio código: un punto exactamente sobre un vértice o una arista no
tiene un resultado garantizado (ambigüedad clásica de ray-casting con
redondeo de punto flotante) — aceptado porque, en el uso real (coordenadas
GPS de un anuncio), caer exactamente sobre el borde del polígono dibujado a
mano es, en la práctica, un suceso de probabilidad cero. Tests en
`geometria.test.ts`: dentro, fuera, sobre vértice, sobre arista, polígono no
convexo, `< 3` vértices.

**Filtro aplicado en `BuscadorRentabilidadAlquiler.tsx`** (`rankingFiltrado`,
`useMemo` sobre `zonaCerrada`): sin zona activa, comportamiento idéntico al
de antes (selección, re-rankeo por financiación/reforma, todo sigue
funcionando igual, ahora sobre el subconjunto filtrado cuando aplica). Con
zona activa, un listing SIN coordenadas se excluye también de la LISTA (antes
solo se excluía del mapa y se marcaba "sin ubicación en el mapa" en la
lista) — "¿en qué zona cae?" no tiene respuesta sin coordenadas, así que ya
no basta con la etiqueta. Un indicador ("N de M pisos en esta zona") deja
claro cuántos quedan fuera y cómo se borra el filtro.

### Modo "flip" (comprar, reformar, vender) (nuevo, complementario — inspirado en roiexplorer.com)

Tercer modo de `rentabilidad-zona`, junto a `alquiler_completo` y
`habitaciones`: `flip`. A diferencia de los otros dos, un flip no genera
renta — el retorno es el margen entre lo invertido en comprar+reformar y lo
obtenido al vender.

**Insight clave: el AVM de venta ya calculado sirve de estimación de venta,
sin dato nuevo.** `medianaVentaM2` (ver sección "AVM" más arriba) ya se
calcula para TODOS los modos a partir de los propios anuncios en venta que
el servicio trae — nunca requirió scraping adicional. El precio de venta
estimado de un flip es sencillamente `medianaVentaM2 * metros` del propio
anuncio: el mismo número que ya alimenta el badge de
`desviacionVsMedianaVentaPct`. Por eso el modo flip no necesita NINGÚN dato
nuevo del backend.

**Sin hipoteca, sin comparables de alquiler — petición más ligera, a
propósito.** `calcularRentabilidadZona` (`services/rentabilidadZona.ts`) con
`modo: 'flip'` se salta por completo la búsqueda de comparables de
alquiler/compartir (`buscarEnPortales(ubicacion, 'alquiler'|'compartir',
...)` ni se llama): un flip no tiene inquilino, así que rastrear alquiler
sería trabajo desperdiciado, no solo "igual de pesado pero ignorado".
`alquilerMensualEstimado` es `null` para todos los listings en este modo
(mismo sentinela "sin estimación" que ya usan los otros modos, nunca un
número inventado); `numComparablesAlquiler` es `0` y `confianza` se fija a
`'baja'` — no porque haya una estimación de baja confianza (no existe tal
estimación en flip), sino porque el tipo `confianza: 'alta' | 'baja'` de
cada listing no admite un tercer valor "no aplica" sin romper el contrato
que ya usan los otros dos modos; `'baja'` es la opción que nunca
sobreestima la fiabilidad de un dato ausente. `medianaVentaM2` y
`desviacionVsMedianaVentaPct` se calculan exactamente igual que en los
otros modos (sin cambios). El aviso de "sin comparables de venta" se
reformula en este modo: en vez de "no se puede valorar si el precio está
por encima o por debajo del mercado" (lenguaje de AVM comparativo), dice
"no se puede estimar el precio de venta para el flip" — en flip la falta de
`medianaVentaM2` significa que la propia estimación de venta no existe, no
solo que falte un punto de comparación.

**`calcularFlip()` (`frontend/src/lib/calculators.ts`) — sin hipoteca, a
propósito.** Deliberadamente NO recibe ni usa `tinHipotecaPct` ni
`plazoHipotecaAnios`: un flip es una operación de compraventa pura, sin
cuota que amortizar. `FlipInput`: `precioCompra`, `gastosCompraPct`
(default 10, reutiliza el mismo % que "Comprar para alquilar"),
`gastosReforma` (default 0, mismo concepto per-listing que "Gastos de
reforma" en el modo alquiler), `precioVentaEstimado` (calculado por quien
llama — `medianaVentaM2 * metros` — la función no sabe nada de scraping ni
comparables), `gastosVentaPct` (default 5%, comisión inmobiliaria + gastos
de cierre, rango típico en España 3-6%), `umbralMargenAceptablePct`
(default **20%**, deliberadamente más alto que el umbral de rentabilidad de
alquiler que es 5% — un flip no genera cashflow mientras dura la obra/venta,
inmoviliza capital varios meses, tiene más riesgo de ejecución (sobrecoste
de reforma, plazo de venta que se alarga) y es una operación de una sola vez
en vez de una renta recurrente: necesita más colchón de margen para
compensar). `inversionTotal = precioCompra*(1+gastosCompraPct/100) +
gastosReforma`; `ingresoVentaNeto = precioVentaEstimado*(1-gastosVentaPct/100)`;
`beneficioBruto = ingresoVentaNeto - inversionTotal`; veredicto
`'No merece la pena'` si `beneficioBruto <= 0`, `'Merece la pena'` si el
margen supera el umbral, si no `'Dudoso'` — mismo patrón de tres veredictos
que `calcularAlquilerRentabilidad`.

**`calcularRankingFlip()` (`frontend/src/lib/rentabilidadZona.ts`) —
función PARALELA a `calcularRankingRentabilidad`, no un `modo` interno de
la misma.** Decisión de diseño explícita: los dos modos existentes
(`alquiler_completo`/`habitaciones`) comparten exactamente la misma forma de
entrada (`alquilerMensualEstimado` por listing) y de salida
(`AlquilerRentabilidadResultado`, vía `calcularAlquilerRentabilidad`); flip
no — su entrada relevante (`medianaVentaM2`, un valor de la ZONA entera, no
por listing) y su salida (`FlipResultado`, sin cashflow ni hipoteca) son de
forma distinta. Forzar los tres en una única función con un `modo` interno
habría obligado a un tipo de resultado unión en cada punto de uso, para un
caso que en realidad no comparte forma con los otros dos — una función
paralela mantiene cada modo con su propio tipo de entrada/salida, sin
narrowing forzado en la UI. Firma:
`calcularRankingFlip(listings, medianaVentaM2, parametros, gastosReformaPorListing?)`.
Reutiliza el MISMO mapa `gastosReformaPorListing` (clave = `listing.url`)
que ya usan los otros modos — no un segundo input de reforma. Un listing sin
`medianaVentaM2` de zona (AVM no disponible) va al final con
`resultado: null`, mismo principio "nunca se descarta en silencio, nunca se
fabrica un dato" que el resto del módulo. El componente
(`BuscadorRentabilidadAlquiler.tsx`) unifica ambas formas de ranking en un
tipo `ItemRanking` discriminado por `kind: 'alquiler' | 'flip'` (definido en
`lib/rentabilidadZona.ts`, reutilizado también por `RentabilidadZonaMapa.tsx`
para colorear los marcadores por `veredicto`, campo que SÍ comparten los dos
tipos de resultado).

**Frontend — tercer botón de modo, panel de financiación condicional.**
`BuscadorRentabilidadAlquiler.tsx` añade un tercer botón "Flip (comprar,
reformar, vender)" al selector de modo (mismo patrón `role="tablist"`);
cambiar a este modo repite la búsqueda igual que "Por habitaciones" (más
ligera: sin la pata de alquiler). El panel de parámetros oculta, en modo
flip, TODOS los campos de hipoteca/operación de alquiler (`entradaPct`,
`tinHipotecaPct`, `plazoHipotecaAnios`, `tasaVacioPct`,
`gestoriaPctAlquiler`, `comunidadMensual`, `ibiAnual`, `seguroHogarAnual`,
`mantenimientoPctAnual`, `umbralRentabilidadAceptablePct` — `entradaPct`
también se oculta pese a no estar en la lista original del encargo, porque
sin hipoteca no tiene ningún significado) y muestra en su lugar
`gastosCompraPct` (reutilizado), `gastosVentaPct` (nuevo, default 5%) y
`umbralMargenAceptablePct` (nuevo, default 20%). En el listado y en el panel
de detalle, la cifra de rentabilidad se sustituye por `margenSobreInversionPct`
+ veredicto, y "alquiler estimado" se sustituye por "Venta estimada: X €"
(o "sin datos suficientes para estimar el precio de venta" sin AVM) — el
campo "Gastos de reforma" del panel de detalle es el MISMO que en los otros
modos, no se duplica.

### Alquiler turístico (Airbnb) — precio, ocupación estimada y características (nuevo, complementario)

Cuarta fuente de datos de Finanzas: precio y características del mercado de
alquiler turístico de corta estancia (estilo Airbnb), sourced de **Inside
Airbnb** (insideairbnb.com), un proyecto independiente sin ánimo de lucro,
licencia **Creative Commons BY 4.0** — no de Airbnb.com directamente. Airbnb
no tiene API pública para listados/precios/ocupación y sus Términos de
Servicio prohíben expresamente scrapers, con un anti-bot más duro incluso que
Idealista (ya excluido en todo el monorepo); Inside Airbnb es la alternativa
legal y gratuita que existe, a cambio de dos limitaciones reales que la UI
comunica explícitamente en vez de esconder:

1. **Snapshots trimestrales, no diarios ni mensuales.** Inside Airbnb
   republica cada ciudad ~1 vez por trimestre. La gráfica tiene un punto por
   snapshot; con menos de 2 puntos almacenados (el estado normal justo tras
   desplegar esto) se muestra un aviso explícito en vez de una línea de 1-2
   puntos que sugeriría una tendencia inexistente.
2. **La "ocupación" es una ESTIMACIÓN**, nunca una reserva confirmada:
   `ocupacionEstimadaPct = (365 - disponibilidad_365) / 365 * 100`. Un día
   bloqueado por el propietario (vacaciones, mantenimiento, hueco de estancia
   mínima) cuenta igual que uno reservado, así que siempre sobreestima la
   ocupación real. Cada superficie que la muestra la etiqueta como "estimada".

**Cobertura: 9 zonas de España** (verificado en vivo el 2026-09-24 contra la
página real, no contra un resumen desactualizado que solo listaba 7): Madrid,
Barcelona, Girona, Málaga, Mallorca, Menorca, Euskadi, Sevilla y Valencia —
lista fija en `services/airbnbCiudades.ts` (mismo criterio que
`capitales.ts`: la lista de ciudades cubiertas no cambia entre despliegues,
así que un mapa a mano es más fiable que derivarla dinámicamente).

**De dónde salen los enlaces de descarga — sin depender de nada interno de
Inside Airbnb.** `https://insideairbnb.com/get-the-data/` es una página
Gatsby, pero el HTML que sirve el servidor YA trae los enlaces reales de
descarga sin ejecutar JS (verificado con `curl` normal). Se descartó
depender del JSON interno de Gatsby (`/page-data/sq/d/<hash>.json`, también
encontrado durante la investigación): ese hash no es una API documentada y
puede cambiar en cualquier rebuild del sitio; el HTML público SÍ es la
superficie estable. `services/airbnbImportador.ts::extraerEnlacesPorCiudad()`
usa una regex estrecha sobre el dominio+patrón de ruta de Inside Airbnb, no
un parser HTML completo — solo se rompe si cambian el propio dominio o la
convención de ruta, que rompería también cualquier otra herramienta que ya
dependa de ella.

**Solo se descarga `visualisations/listings.csv` por ciudad** (unos pocos
MB), nunca `data/listings.csv.gz` (más columnas, comprimido) ni
`calendar.csv.gz`/`reviews.csv.gz` (cientos de MB, uno o dos órdenes de
magnitud más pesados) — el resumen ya trae precio, tipo de alojamiento,
barrio, reseñas y `availability_365`, suficiente para lo que pide esta
funcionalidad. `services/airbnbCsvParser.ts` parsea ese CSV con un parser
RFC4180 propio (sin librería nueva — comillas/comas escapadas, igual que el
resto del monorepo evita dependencias para algo de este tamaño). Dos gotchas
verificados contra datos reales: bastantes filas traen `price` vacío
(frecuente en anuncios gestionados por cadenas hoteleras) — se guarda como
`NULL`, nunca como `0`, y se excluye de cualquier mediana; y el `id` de
listing puede superar `Number.MAX_SAFE_INTEGER` (ids de 19 dígitos vistos en
vivo) — se trata como `TEXT` de principio a fin (parser, columna de BD, tipo
TypeScript), nunca como número.

**Importador programado**, mismo patrón `setTimeout` encadenado que
`importador.ts`/`capitalScraper.ts`, reutilizando desde el primer día
`calcularProximaAccion()` (el helper que arregló el bug real de esos dos
importadores el 2026-09-22: reprogramar un intervalo completo desde que
arranca el proceso, no desde el último intento real, dejaba la importación
congelada si los redespliegues eran más frecuentes que el intervalo).
`FINANZAS_INTERVALO_IMPORTACION_AIRBNB_HORAS` (default `168`, semanal —
deliberadamente mucho más conservador que el intervalo diario del importador
del Ministerio, porque el origen solo cambia por ciudad una vez al
trimestre). Una ciudad cuyo snapshot vigente ya está importado se salta sin
descargar nada; una ciudad que falla (descarga o parseo) se salta y se
loguea, sin abortar la vuelta de las otras 8 — mismo principio que
`capitalScraper.ts` ("un capital que falla no aborta la vuelta"). Verificado
en vivo (2026-09-24, backend local contra Postgres real): las 9 ciudades se
importaron correctamente, 109.960 anuncios en total (Madrid el mayor, 22.835;
Menorca el menor, 3.620), con el porcentaje esperado de filas sin precio
excluido de las medianas.

**Esquema.** Tabla `alquiler_turistico_listing`, clave primaria
`(listing_id, snapshot_date)` — `listing_id` NUNCA `ciudad` como parte de la
clave, porque los ids de Airbnb son únicos globalmente, no solo dentro de una
ciudad. Tabla singleton `alquiler_turistico_estado`, mismo patrón que
`importacion_estado`/`capital_scraper_estado`. Igual que
`precio_vivienda_capital`, el esquema se crea tanto en `infra/init.sql` (solo
aplica al crear el volumen de Postgres desde cero) como en
`backend/src/services/ensureSchemaAirbnb.ts` (ejecutado en cada arranque del
backend, para producción donde el volumen ya existe) — los dos ficheros
llevan un comentario cruzado entre sí.

### Rutas (`/finanzas/api/*`, cont.)
- `GET /alquiler-turistico/ciudades` — las de las 9 soportadas que ya tengan
  al menos un snapshot importado (admin, invitado)
- `GET /alquiler-turistico/barrios?ciudad=` — barrios distintos de esa
  ciudad, alfabético. `ciudad` desconocida es 400
- `GET /alquiler-turistico/resumen?ciudad=&barrio=` (`barrio` opcional) —
  serie temporal, un punto por `snapshot_date`: mediana de `precio_noche`
  (excluyendo nulos, calculada con `PERCENTILE_CONT` en el propio Postgres),
  `ocupacionEstimadaPct`, número de anuncios y desglose por
  `tipo_habitacion`. `ciudad` desconocida es 400
- `GET /alquiler-turistico/estado` — última ejecución del importador

### Variables de entorno del backend (cont.)
`FINANZAS_INTERVALO_IMPORTACION_AIRBNB_HORAS` (default `168`)

### Desglose por tramos del IRPF en Interés compuesto (nuevo, complementario)

En el modo avanzado (fiscalidad) de "Interés compuesto", cada año en que se
paga impuesto (regímenes `anual`, `diferido` en su último año, y
`retiros_fifo` en los años con retiro) muestra ahora, en la tabla "Ver
desglose año a año", un desplegable bajo la cifra de impuesto con el detalle
por tramo del IRPF: qué parte de la ganancia cayó en cada tramo y cuánto se
pagó en cada uno.

`desglosarTramosIrpf(base)` (nueva, `lib/calculators.ts`) es la única fuente
de verdad: `calcularImpuestoProgresivoAhorro()` ahora simplemente suma sus
cuotas, así que el desglose mostrado y el total pagado nunca pueden
desincronizarse entre sí. `AñoSimulado.desgloseImpuesto` es `undefined`
cuando no se paga impuesto ese año (pérdida, o régimen `ninguno`/`diferido`
en un año que no es el último) — nunca un array vacío ni un 0 fabricado.

### Invertir para Airbnb — rentabilidad de alquiler turístico (nuevo, complementario)

Calculadora paralela a "Comprar para alquilar" (`calcularAlquilerRentabilidad`),
NO un `modo` interno de la misma — mismo criterio de diseño que ya separó
"Flip" de "Comprar para alquilar": comparten la financiación (hipoteca,
entrada, gastos de compra) pero el lado de ingresos/gastos es
estructuralmente distinto. En vez de un alquiler mensual fijo, el ingreso
sale de `precio medio por noche × noches ocupadas al año` (`ocupación % ×
365`), y aparecen gastos que un alquiler de larga duración no tiene:

- **Limpieza por estancia** (no por noche) — el número de reservas/año se
  estima como `noches ocupadas ÷ duración media de la estancia`.
- **Comisión de la plataforma** (Airbnb/Booking, % sobre el ingreso bruto,
  default 3% — el habitual del host en Airbnb).
- **Gestión subcontratada** (opcional, % sobre el ingreso bruto, default 0 —
  si se lleva una gestora de alquiler turístico en vez de gestionarlo uno
  mismo, suele rondar 15-25%).
- **Suministros** (luz/agua/gas/internet) a cargo del propietario — al
  contrario que en un alquiler de larga duración, donde normalmente los paga
  el inquilino.
- **Tasa turística por noche** (opcional, algunas CCAA/municipios) y
  **licencia turística anual** (coste de mantener la VUT — tasas, gestoría),
  ambas a 0 por defecto ya que no aplican en toda España.
- **Amueblamiento inicial**: coste ÚNICO (se suma a la inversión inicial,
  nunca a los gastos anuales) de equipar el piso para alquiler turístico.
- **Mantenimiento por defecto más alto que en alquiler tradicional** (1,5%
  del valor/año frente al 1% de "Comprar para alquilar"): la rotación
  constante de huéspedes desgasta más el inmueble.
- **Umbral de rentabilidad aceptable por defecto más alto** (8% frente al 5%
  de alquiler tradicional) — mismo razonamiento que el 20% de "Flip" frente
  al 5% de alquiler: más gestión, más estacionalidad y más riesgo
  regulatorio necesitan más colchón de rentabilidad para compensar.

`roiSinApalancamientoPct` sigue el mismo criterio que en "Comprar para
alquilar": ingreso bruto (ya reflejando la ocupación) sobre el coste total
de adquisición, sin restar ningún gasto ni cuota — para comparar el inmueble
en sí, sin el efecto de cómo se financie o gestione.

`simularProyeccionAirbnb()` (nueva) es el equivalente de
`simularProyeccionAlquiler()` para esta calculadora — mismo escenario
conservador (precio por noche, ocupación y gastos constantes durante toda
la proyección) y reutiliza `saldoPendienteHipotecaTrasAnios()` (la
amortización francesa es idéntica, no depende de dónde salga el ingreso).

### Gráfica de evolución anual — reutilizada en varias calculadoras (nuevo)

`SerieAnualChart.tsx` (`components/calculators/`, antes `PatrimonioNetoChart.tsx`
— renombrado y generalizado al reutilizarse en un segundo dominio no
inmobiliario): componente genérico con `lightweight-charts` (mismo patrón que
`PreciosVivienda.tsx`/`AlquilerTuristico.tsx`) que pinta una cifra
cualquiera evolucionando año a año, dado `datos: { año, valor }[]` y un
texto de ayuda (`ayuda: string`) que cada calculadora personaliza. Usado en:

- **"Comprar para alquilar"** e **"Invertir para Airbnb"**: patrimonio neto
  acumulado (`precioVivienda - saldoPendienteHipoteca`), justo debajo del
  texto explicativo del retorno acumulado/anualizado, antes de la tabla "Ver
  proyección año a año" (que sigue existiendo, con el detalle exacto).
- **"Interés compuesto"**, modo simple: capital acumulado año a año, vía la
  función nueva `simularSerieInteresCompuesto()` — la calculadora simple no
  simulaba año a año hasta ahora (fórmula cerrada, un único resultado final),
  así que esta función reutiliza la MISMA fórmula pero parametrizada por el
  tiempo transcurrido `t` en vez del plazo total, para poder pintar puntos
  intermedios sin montar una simulación aparte. Si `anios` no es un número
  entero, añade un punto final en el instante exacto para que la gráfica
  termine en el mismo resultado que `calcularInteresCompuesto`.
- **"Interés compuesto"**, modo avanzado (fiscalidad): reutiliza el
  `años[]` que ya devuelve `simularInteresCompuestoAvanzado()` — sin
  necesidad de ninguna función nueva —, pintando `saldoFinNeto` (que en
  régimen `retiros_fifo` es el fondo restante tras cada retiro).
- **"Flip"** NO tiene esta gráfica: es una operación puntual
  (comprar-reformar-vender), sin concepto de "evolución a lo largo de los
  años".

**Eje de tiempo ficticio, a propósito, con soporte para años fraccionarios.**
`lightweight-charts` es una librería de series temporales — necesita
timestamps crecientes, no un eje categórico "Año 1, Año 2…". Los años se
codifican como una época base arbitraria (`Date.UTC(2000,0,1)`, nunca
mostrada) más `año × 365 días`, lo que permite tanto años enteros como
fraccionarios (necesario para "Interés compuesto", donde `anios` no está
restringido a ser entero, a diferencia de las calculadoras inmobiliarias).
Tanto los ticks del eje como el crosshair se sobreescriben con
`tickMarkFormatter`/`localization.timeFormatter` para leer siempre "Año N" (o
"Año N.NN" si es fraccionario) — mostrar la fecha ficticia subyacente
confundiría al usuario haciéndole pensar que es un año calendario real.

### Frecuencia de capitalización semanal y diaria en Interés compuesto (nuevo)

El tipo `Frecuencia` (`lib/calculators.ts`) se amplió de `'anual' | 'mensual'`
a también `'semanal'` (52/año) y `'diaria'` (365/año). **Solo se ofrecen en
el selector de "Frecuencia de CAPITALIZACIÓN"**, no en el de "Frecuencia de
aportación" (que se queda con Anual/Mensual) — `capitalizarUnAño()`, en la
simulación avanzada con fiscalidad, tiene una rama especial codificada
únicamente para `frecuenciaAportacion === 'mensual'` (ver su comentario en
el código); una aportación semanal/diaria ahí caería en la rama "no
mensual" (aportación de golpe al principio del año), que sería incorrecto.
La capitalización, en cambio, ya era genérica en todo el fichero
(`Math.pow(1 + r/n, n)` con `n = PERIODOS_POR_ANIO[frecuenciaCapitalizacion]`
en cualquier sitio que se usa), así que añadir frecuencias nuevas no
requirió tocar ninguna otra lógica, solo el tipo, el mapa de periodos/año y
las dos opciones nuevas en el `<select>`.

### Reforma en "Comprar para alquilar" (nuevo)

`AlquilerRentabilidadInput.gastosReforma` (€, default 0, opcional en el
formulario): obras necesarias antes de poder alquilar. Se paga **al contado,
fuera de la hipoteca**: suma a `inversionInicial` (por tanto baja el
cash-on-cash y entra en el denominador del retorno total de la proyección) y
al coste total del `roiSinApalancamientoPct`, pero no cambia
`capitalPrestamo`, la cuota ni el cashflow. No se suma al patrimonio neto de
la gráfica (no se asume revalorización por la obra). El buscador por zona
sigue usando su propio ajuste por listing (suma la reforma al precio), sin
cambios.

**Costes extra e IRPF (nuevo).** `AlquilerRentabilidadInput` admite además
`imprevistosReformaPct`/`imprevistosMinimo` (solo si hay reforma), `mueblesCoste`
y `revisionTecnicaCoste` (pago único, suman a `inversionInicial` y al coste
total), `seguroImpagoPct` (sobre el alquiler anual contratado), `tasaBasuraAnual`
y `derramasAnual` (suman a `gastosOperativosAnuales`, y por tanto al cashflow y
a la proyección). **En la función todos valen 0 por defecto** (el buscador por
zona no cambia); los valores sugeridos (3,5 % impago, 64 € basura, 300 €
derramas, 10 % imprevistos con mínimo 3.000 €, 5.000 € muebles, 350 € revisión,
gastos de compra 11 %, vacío 8 %, mantenimiento 0,8 %) viven solo en el
formulario y son estimaciones. Nuevos resultados: `costeTotalAdquisicion` y
`rentabilidadNetaSobreCosteTotalPct` ((ingreso efectivo − gastos) ÷ coste total,
sin hipoteca). IRPF del **año 1** (`tipoMarginalPct`, `reduccionIrpfPct`,
`amortizacionPct`, `porcentajeConstruccionPct`): base = alquiler − gastos −
INTERESES del año 1 (no la cuota) − amortización; `irpf = max(0, base) × (1 −
reducción) × tipo`. Con `tipoMarginalPct = 0` no hay impuesto. **El veredicto y
la proyección año a año NO descuentan el IRPF** (los intereses bajan cada año);
`cashflowAnualTrasIrpf` y `rentabilidadNetaTrasIrpfPct` se muestran aparte. La
reducción (50 % general según la AEAT; 60/70/90 % en casos especiales) está en
cambio constante, por eso es un campo editable.

"Invertir para Airbnb" tiene el mismo campo `gastosReforma` (opcional,
default 0, independiente de `amueblamientoInicial`), con idéntico tratamiento:
al contado, suma a `inversionInicial` y a `costeTotalDeCompra`.

### URL por calculadora (nuevo)

Cada pestaña de `FinanzasPage` tiene su propia ruta, `/finanzas/<id>` (el `id`
de `CALCULADORAS`, p. ej. `/finanzas/alquiler-rentabilidad`), con `NavLink` en
vez de estado local: recargar o compartir el enlace conserva la calculadora. Sin
id o con uno desconocido se redirige a la primera. No hizo falta tocar nginx
(`try_files ... /finanzas/index.html` ya hace de fallback SPA) ni Keycloak (el
redirect de producción es `https://elbunkerdelingeniero.duckdns.org/*`). Los
valores que el usuario teclea en una calculadora no viajan en la URL.

### Puerto local
Frontend `:5187`, backend `:3014`.

### Red Docker
`calendario-net` (externa).

### Imágenes Docker
`ghcr.io/manuhddev/finanzas-frontend:latest`,
`ghcr.io/manuhddev/finanzas-backend:latest`

---

## Mensajería — mensajes de prueba (email/SMS/llamada) para probar OTP

### Ubicación
Calendario/mensajeria/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que el resto de subapps
  Node del monorepo)
- Frontend: React + Vite + TypeScript
- Base de datos: PostgreSQL 15, propia (`mensajeria`), tablas
  `mensajeria_captured_emails` y `mensajeria_message_log`
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano
  (mismo patrón que el resto de subapps)
- Validaciones: Zod en los endpoints que reciben body
- Sin ORM — queries directas con el cliente pg

### Qué hace
Envía un único mensaje de prueba (email, SMS o llamada) a un destinatario
elegido por el propietario, para probar flujos de registro/OTP en otros
sitios sin infraestructura de pago. Sin envío masivo, sin listas de
contactos, sin plantillas: un formulario, un destinatario, un envío.

### Modo mock/real, por canal
`MENSAJERIA_MODE=mock` (por defecto) | `real` — interruptor EXPLÍCITO, nunca
se autodetecta por la presencia de credenciales. Cada canal (email, sms,
call) decide su adaptador de forma INDEPENDIENTE en
`backend/src/services/adapterFactory.ts`: en modo `real`, un canal cuyas
variables reales no estén completas se queda en su adaptador mock EN
SILENCIO, nunca lanza ni envía a medias.

- **Mock** (siempre disponible, coste cero): el email "enviado" se captura
  en `mensajeria_captured_emails` en vez de relayarse — la infraestructura es
  un SMTP falso en proceso (`smtp-server`, `services/fakeSmtpServer.ts`); el
  adaptador de email llama directamente a la misma función de captura que
  usa ese servidor, sin depender de un round-trip de socket. SMS y llamada
  se registran en `mensajeria_message_log` con `status='mock-logged'`.
- **Real** (bring-your-own-credentials): SMS/llamada vía Twilio
  (`TWILIO_ACCOUNT_SID`/`TWILIO_AUTH_TOKEN`/`TWILIO_FROM_NUMBER`), email vía
  SendGrid (`SENDGRID_API_KEY`). La llamada real lee el cuerpo del mensaje en
  voz alta con TwiML inline (`<Say>`), sin necesitar una URL pública de
  callback.

### Roles
- `admin` o `mensajeria_admin` → envío de mensajes de prueba (escritura)
- `admin`, `mensajeria_admin` o `mensajeria_invitado` → consulta del
  inbox/log (solo lectura)

### Rutas (`/mensajeria/api/*`)
- `POST /send` — envía un único mensaje de prueba (`channel: email|sms|call`)
- `GET /inbox/emails` — lista de emails capturados en modo mock
- `GET /inbox/emails/:id` — detalle de un email capturado (para copiar un OTP)
- `GET /inbox/log` — log de SMS/llamadas (mock y real), filtro `?channel=`
- `GET /inbox/log/:id` — detalle de una entrada del log
- `GET /health`

### Variables de entorno del backend
`MENSAJERIA_DB_HOST`, `MENSAJERIA_DB_NAME`, `MENSAJERIA_DB_USER`,
`MENSAJERIA_DB_PASSWORD`, `MENSAJERIA_DB_PORT`, `KEYCLOAK_CERTS_URL`,
`CORS_ORIGIN`, `PORT` (default `3015`), `MENSAJERIA_MODE` (`mock`|`real`,
default `mock`), `MENSAJERIA_SMTP_PORT` (default `2525`, SMTP falso en
proceso), `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`
(las tres para SMS/llamada real), `SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL`
(para email real). Ver `mensajeria/backend/.env.example` para el detalle
comentado — nota: ese fichero no pudo crearse en la sesión que implementó
esta feature por una restricción del sandbox de esa sesión sobre ficheros
`.env*`; las variables están documentadas aquí íntegramente mientras tanto.

### Puerto local
Frontend `:5188`, backend `:3015`.

### Red Docker
`calendario-net` (externa).

### Imágenes Docker
`ghcr.io/manuhddev/mensajeria-frontend:latest`,
`ghcr.io/manuhddev/mensajeria-backend:latest`

---

## Vine Reseñas — reseñas de Amazon Vine (fotos, feedback, estrellas y API para Claude)

### Ubicación
Calendario/vine-resenas/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify 4 + Node.js + TypeScript (igual que el resto de subapps Node)
- Frontend: React + Vite + TypeScript (imagen propia con nginx)
- Base de datos: PostgreSQL 15, propia (`vine_resenas`); sin ORM — queries directas con el cliente pg
- Ficheros: fotos y vídeo en el volumen con nombre `vine_resenas_data` (montado en `/data`, ruta `<DATA_DIR>/media/<ASIN>/<fichero>`), nombres generados en servidor
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano (mismo patrón) para la UI, **más** un token bearer estático para la API de Claude

### Qué hace
Sustituye el flujo de reseñas de Amazon Vine: por producto (clave `asin`) se guardan fotos/vídeo, feedback, estrellas y un estado `pendiente -> listo -> resena_generada -> publicado` (también `listo -> publicado` directo si el propietario publica a mano sin reseña generada; deshacer: `publicado -> resena_generada|listo`, o a `pendiente` sin borrar nada con `POST /v1/products/:asin/reabrir`; la web pide confirmación antes de publicar), más `en_espera` (stand-by: desde `pendiente`/`listo`, conserva feedback/fotos/estrellas, chip propio en la lista, la sincronización semanal no lo toca; al salir va a `listo` si hay feedback y estrellas, si no a `pendiente`). La lista se filtra con dos filas de chips combinables más la búsqueda, todo en la URL (`?estado=` `activos` por defecto = todo menos `publicado` y `en_espera`, `pendiente`, `listo`, `resena_generada`, `en_espera`, `publicado`; `?contenido=` `cualquiera` por defecto, `sin_multimedia` = sin fotos ni vídeo, `sin_feedback` = sin feedback o sin estrellas, `completo` = feedback, estrellas y algún archivo); cada chip muestra su nº (`/ui/counts` → `chips`, calculado con el mismo filtro que la lista, la búsqueda y la otra fila). Los enlaces antiguos (`?filtro=`, `/publicados`) se convierten a la combinación equivalente. Cada ASIN enlaza a `amazon.es/dp/<ASIN>`. `ensureSchema` migra de forma idempotente el CHECK de `estado` en BDs existentes. Claude lee los productos listos por la API, genera la reseña y la devuelve (`resena_generada`); el propietario la publica. Detalle de la máquina de estados y ejemplos `curl` en `vine-resenas/README.md`.

### Roles
- `admin` o `vine_admin` → escritura (editar, subir/borrar ficheros, marcar listo/publicado)
- `admin`, `vine_admin` o `vine_invitado` → consulta (solo lectura)
- En el AppLauncher la entrada es `roles: ['admin', 'vine_admin', 'vine_invitado']`, color `#d946ef`, icono de estrella. `familia` e `invitado` no tienen acceso.

### Rutas (`/vine-resenas/api/*`)
- `/ui/*` — para el frontend, con JWT de Keycloak (los ficheros aceptan además `?token=` para `<img>`/`<video>`)
- `/v1/*` — para Claude, con **token bearer estático** `VINE_API_TOKEN` (comparado en tiempo constante, nunca se loguea). NO usa Keycloak: quien tenga el token puede leer y escribir todo, tratarlo como un secreto (vive solo en `/home/manu/vine-resenas/.env` y en la configuración de Claude).
  - `POST /v1/products` — alta idempotente de productos (objeto único o `{products:[...]}`, máx. 100; respuesta `{created, updated, skipped}`; un ASIN existente nunca cambia de estado/feedback/estrellas/media, solo rellena `titulo`/`descripcion` vacíos; cualquier item inválido → 400 y no se crea nada).
- `/guest/:token/*` — **público, sin auth**: enlace de invitado por producto (familiar sin cuenta que deja opinión y sube fotos/vídeo). El secreto es el token del path (256 bits, solo se guarda su SHA-256 en `vine_guest_links`); 404 idéntico para desconocido/caducado/revocado, 410 si el producto está `publicado`; límite de 30 ficheros por enlace y rate limit por IP. La gestión (`POST/GET /ui/products/:asin/guest-links`, `DELETE /ui/guest-links/:id`) es solo escritura. Página SPA en `/vine-resenas/c/:token`, que enlaza al anuncio de Amazon (`amazon.es/dp/<ASIN>`, con `noopener noreferrer` y `referrerPolicy=no-referrer`); la respuesta expone solo el `asin` (info pública), nunca estrellas/estado/reseñas. Detalle en `vine-resenas/README.md`.
- `GET /health`

### Límite de subida (OBLIGATORIO mantener alineado)
Fotos 25 MB, **un vídeo por producto de hasta 1 GB**; el tope de petición es **1100m** y está en **tres** sitios que deben coincidir: `PHOTO_MAX_BYTES`/`VIDEO_MAX_BYTES` en `vine-resenas/backend/src/domain/validation.ts` (el multipart de `app.ts` se dimensiona con el de vídeo), `client_max_body_size 1100m` en `vine-resenas/frontend/nginx.conf` (el nginx de la imagen del frontend) y `client_max_body_size 1100m` del bloque `location /vine-resenas/` en `nginx/calendario.conf` (el `server` tiene un global de 20 M que este bloque sobreescribe a propósito, igual que Storage). Si a un nginx se le olvida la directiva, el vídeo falla con 413 antes de llegar al backend.

### Variables de entorno del backend
`VINE_RESENAS_DB_HOST`, `VINE_RESENAS_DB_NAME`, `VINE_RESENAS_DB_USER`, `VINE_RESENAS_DB_PASSWORD`, `VINE_RESENAS_DB_PORT`, `VINE_API_TOKEN` (obligatoria en producción; `openssl rand -hex 32`), `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `DATA_DIR` (default `/data`), `PORT` (default 3018), `VINE_BOT_URL` (default `http://vine-bot:8092`) y `VINE_BOT_TOKEN` (opcionales, solo para `POST /v1/products/sync`). El `.env` de producción se crea a mano antes del primer despliegue (ver `DEPLOY_NOTES.md`).

### Copias de seguridad
Dos volúmenes: `vine_resenas_pgdata` (BD) y `vine_resenas_data` (ficheros). Hay que respaldar **ambos**.

### Puerto local
Frontend `:5193`, backend `:3018`, PostgreSQL `:5447`. `start-local.sh`/`start-local.ps1` lo arrancan (token local `local-dev-vine-token`).

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/vine-resenas-backend:latest`, `ghcr.io/manuhddev/vine-resenas-frontend:latest`

---

## Descargas — Visor y borrado de la carpeta de descargas del VPS

### Ubicación
Calendario/descargas/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que el resto de subapps)
- Frontend: React + Vite + TypeScript, con interruptor claro/oscuro (`theme.ts` + `ThemeToggle`)
- Sin base de datos: filesystem directo sobre `DOWNLOADS_ROOT` (en producción `/data`, bind mount **de lectura-escritura** de `/home/manu/rat_downloads` del host: desde el 2026-10-16 se puede borrar desde la UI)
- Autenticación: Keycloak, JWT verificado a mano (mismo patrón que mensajeria/storage). Las rutas que sirven bytes (`/file`, `/download`, `/thumb`) aceptan además el token como `?token=` (para `<img>`/`<video>`/`<a>`, igual que storage); `/list` y `POST /delete` solo aceptan `Authorization: Bearer`
- Validaciones: manuales (sin Zod). Con tests de backend y frontend (vitest), ejecutados en CI

### Roles
- `admin` y `descargas_admin` → ver, descargar **y eliminar** (`POST /delete`).
- `descargas_invitado` → **solo ver/descargar**; el backend le responde 403 en `/delete` y el frontend no le pinta ningún control de borrado.
- `familia` e `invitado` NO tienen acceso a nada: son archivos privados.

 En el AppLauncher la entrada es `roles: ['admin']` (admin-only por defecto, como Gastos/Pisos); los roles delegados existen para asignarse desde Panel.

### Rutas (`/descargas/api/*`) — todas GET salvo `POST /delete`
- `GET /list?path=` — entradas de una carpeta (`name`, `path`, `type` dir|file, `size`, `mtime`, `mime`, `category` image|video|audio|pdf|text|other). Orden: carpetas primero, luego lo más reciente primero. Oculta dotfiles y symlinks que escapan de la raíz
- `GET /file?path=` — contenido en streaming con `Range` (206/416) y `Content-Type` correcto, `Content-Disposition: inline`
- `GET /download?path=` — igual, con `Content-Disposition: attachment` (nombre RFC 5987)
- `GET /thumb?path=&w=` — miniatura WebP generada con `sharp` (ver "Miniaturas" abajo). Mismo guard que `/file` (acepta `?token=`)
- `POST /delete` — borrado **permanente** (ver "Borrado" abajo). Solo `admin`/`descargas_admin`
- `GET /health`

### Borrado (`POST /delete`) — IRREVERSIBLE, no hay papelera
- **Body**: `{ paths: string[] }`, máx. 200 (`MAX_DELETE_PATHS` en `services/deletion.ts`). Todo se valida **antes** de tocar nada: no-array, vacío, entradas no-string, `..`, rutas absolutas, `\`, bytes nulos y la propia raíz (`''`, `.`, `/`) → 400 y no se borra nada. Los duplicados se colapsan tras normalizar (`a`, `./a`, `a/`).
- **Auth**: `authMiddleware(['admin','descargas_admin'])` como `onRequest` (antes de parsear el body), **sin** `allowQueryToken`: un `?token=` da 401. `descargas_invitado`, `familia` e `invitado` → 403.
- **Respuesta**: 200 `{ deleted: string[], failed: [{ path, error }] }`. Éxito parcial permitido; un fallo no aborta el resto. `error` es un código corto en inglés (`Not found`, `Permission denied`, `Resource busy`, `Delete failed`) sin rutas del host; el frontend lo traduce.
- **Symlinks**: se resuelve con `realpath` solo el directorio **padre** (debe seguir dentro de la raíz) y el último componente se mira con `lstat`: un symlink se desenlaza (`unlink`) sin seguirlo ni tocar su destino; una carpeta real se borra con `fs.rm({ recursive })`, que tampoco sigue symlinks internos. `carpeta-symlink-a-fuera/x` → `failed: Not found`.
- **Carpeta + descendientes** en la misma petición: se procesan primero las rutas menos profundas y los descendientes de una carpeta ya borrada se cuentan como `deleted` sin volver a tocarlos.
- **Log**: cada borrado/fallo se registra con el logger de Fastify (`{ user, path }`, usuario = `preferred_username`/`sub`); nunca el token.
- **Miniaturas**: la caché (`THUMB_CACHE_DIR`) está indexada por hash de (realpath, tamaño, mtime, ancho), imposible de localizar sin recorrerla, así que **no se limpia al borrar**: son restos inofensivos (nunca se vuelven a pedir; borrar el volumen es seguro).
- **Contenedor**: el backend corre como **root** (la imagen no define `USER`), así que puede borrar ficheros del usuario `manu` del host. Si algún día se cambia a un usuario no root, ese usuario debe poder escribir en `DESCARGAS_HOST_PATH`.
- **TOCTOU**: hay una ventana mínima entre `realpath`/`lstat` y el borrado (alguien con acceso al host podría cambiar un directorio por un symlink); aceptado porque solo el propietario escribe en esa carpeta.
- **Frontend**: solo `admin`/`descargas_admin` ven los controles (`lib/deletion.ts#canDelete`, el backend es la protección real): botón "Seleccionar" (o pulsación larga / casilla en cada tarjeta), "Seleccionar todo" (solo lo visible), barra flotante "Eliminar (N)" / "Cancelar", papelera en cada entrada y botón "Eliminar" en el lightbox. Siempre pasa por `ConfirmDeleteDialog` (cuántos archivos/carpetas, primeros nombres, "irreversible", Esc/overlay cancelan, botones deshabilitados mientras se envía, fallos por elemento). Solo se borra lo que está visible (un filtro nunca deja selección oculta).

### Seguridad de rutas (IMPORTANTE)
`services/pathSafety.ts`: validación léxica (sin `..`, sin rutas absolutas ni letras de unidad, sin `\`, sin bytes nulos) **y** `realpath` + comprobación de prefijo con separador (`root-evil` no pasa como `root`). Un symlink que escapa de la raíz responde 404, no 403, para no revelar qué existe fuera. El `%2e%2e` ya lo decodifica Fastify una vez; un `%252e%252e` llega como nombre literal y simplemente no existe.

Los archivos no son de fiar: `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'` (salvo PDF, donde bloquearía el visor de Chrome) y `.html`/`.svg`/`.xml`/`.js` se sirven siempre como `application/octet-stream` + `attachment`, nunca inline. JSON/CSV/MD salen como `text/plain`.

### Miniaturas (`GET /thumb`)
Las fotos del VPS son JPG de móvil de 3-10 MB; la rejilla pide `/thumb` (WebP, ~10-40 KB) y solo el visor (lightbox) carga el original.
- **Parámetros**: `path` (misma resolución segura que `/file`) y `w` ∈ {160, 320, 640} (default 320). Cualquier otro ancho es 400 — la lista blanca acota la caché y la CPU.
- **Formatos**: jpg/jpeg, png, webp, gif (primer fotograma) y avif, por extensión **y** por el contenido que libvips decodifica (un SVG renombrado `.jpg` da 415, nunca se rasteriza). El resto (vídeo, texto, `.svg`) es 415; un fichero corrupto también 415. El frontend, ante cualquier error del thumb, cae al original.
- **Proceso** (`services/thumbnail.ts`): `.rotate()` (EXIF), `withoutEnlargement`, `limitInputPixels` 120 MP, `failOn: 'none'`, WebP calidad 75. Máximo 2 conversiones simultáneas (semáforo) y las peticiones concurrentes de la misma miniatura comparten una sola conversión.
- **Caché**: Las miniaturas no se escriben junto a los originales sino en `THUMB_CACHE_DIR` (default: `os.tmpdir()/descargas-thumbs`; en Docker `/cache`, volumen con nombre `descargas-thumbs` en `docker-compose.prod.yml` y `.local.yml`). Clave `sha1(realpath + tamaño + mtimeMs + ancho)`, así que editar o sustituir la foto invalida sola. Escritura atómica (tmp + rename); si el directorio no es escribible solo se pierde velocidad. **No hay limpieza automática**: borrar el volumen es seguro (se regenera bajo demanda).
- **HTTP**: `Cache-Control: private, max-age=86400` + `ETag` (la propia clave) → `If-None-Match` da 304 sin decodificar nada. Los errores no llevan cabeceras de caché. Como la URL lleva el token (que cambia cada ~45 s), la caché del navegador solo reutiliza una miniatura dentro de la vida de un token; la caché de disco del servidor es la que evita reconvertir.
- **nginx**: `location /descargas/api/` (en `nginx/calendario.conf` y en `descargas/frontend/nginx.conf`) ya sirve para `/thumb` sin cambios: `proxy_buffering off` no afecta a respuestas pequeñas con `Content-Length`, y `access_log off` también oculta el token de estas URLs.

### El token en la URL (trade-off aceptado)
Las URLs de media llevan el access token de Keycloak en `?token=` (mismo patrón que storage). Para no dejarlo en logs: el logger de Fastify lo enmascara (`services/redact.ts`), el nginx del frontend (`descargas/frontend/nginx.conf`) y el bloque `location /descargas/api/` de `nginx/calendario.conf` llevan `access_log off`. El frontend lo renueva cada 45 s y construye cada URL en el momento de usarla (miniaturas perezosas con IntersectionObserver); el reproductor reintenta una vez con token nuevo si la reproducción larga lo ve caducar.

### Variables de entorno del backend
`DOWNLOADS_ROOT` (default `/data`), `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3016), `THUMB_CACHE_DIR` (default `os.tmpdir()/descargas-thumbs`; `/cache` en Docker). En el VPS, `DESCARGAS_HOST_PATH` (opcional, default `/home/manu/rat_downloads`) cambia la carpeta del host montada en `/data` (lectura-escritura); no hace falta ningún `.env`.

### Frontend y miniaturas
`LazyImage` (rejilla) usa `thumbUrl(path, 320)` de `services/api.ts`, mantiene la carga perezosa y construye la URL (con el token) al entrar en pantalla; si el thumb falla, reintenta una vez con el original (`fileUrl`) y, si también falla, muestra el icono. El lightbox sigue cargando el original, con la miniatura de 640 px como placeholder instantáneo mientras llega.

### Dependencia nativa (sharp)
`sharp` ^0.34 (igual que storage) trae binarios precompilados por plataforma (`@img/sharp-linuxmusl-x64` en la imagen `node:20-alpine`), así que el Dockerfile no necesita toolchain de compilación. `npm ci` en el builder instala el binario musl correcto; `package-lock.json` los lista todos.

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/descargas-backend:latest`, `ghcr.io/manuhddev/descargas-frontend:latest`

---

## Viajes — Planificador de viajes con mapa

### Ubicación
Calendario/viajes/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que el resto de subapps Node)
- Frontend: React + Vite + TypeScript, con interruptor claro/oscuro (`theme.ts` + `ThemeToggle`)
- Base de datos: PostgreSQL 15, propia (`viajes`), tablas `trip`, `place`, `route_cache`, `geocode_cache`
- Mapa: Leaflet vía npm con teselas de OpenStreetMap (sin API key); en modo oscuro se oscurecen con un filtro CSS
- Rutas por carretera: OSRM (servidor demo público para coche, instancias FOSSGIS para andando/bici), cacheadas en Postgres, con caída elegante a distancia en línea recta (`approx: true`)
- Geocodificación: Nominatim proxy del backend (1 req/s, User-Agent propio, caché permanente en `geocode_cache`)
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano (mismo patrón)
- Validaciones: Zod en todos los endpoints que reciben body o query
- Sin ORM — queries directas con el cliente pg; soft delete (`activo` + `deleted_at`) en trip y place
- Con tests de backend y frontend (vitest), ejecutados en CI

### Qué hace
Un viaje agrupa lugares de tipo `alojamiento`, `interes`, `comida` u `otro`, añadidos haciendo clic en el mapa o buscando una dirección. Cada lugar admite notas, URL, coste, casilla de visitado y, opcionalmente, fecha/hora/duración de visita; los alojamientos llevan entrada/salida en vez de fecha de visita (puede haber varios por viaje). Sin fecha → lista de "pendientes". Pestañas: Lugares (arrastrar y soltar, también entre días, o botones subir/bajar), Itinerario (por día: tramos, km y tiempo totales y ruta dibujada; cada día sale y vuelve al alojamiento de esa noche), Medir (dos lugares o matriz de hasta 10), Resumen (contadores, exportar GPX y .ics). "Alojamiento más cercano" en el detalle de cada lugar.

Enlace a Google Maps: cada lugar (lista, detalle e itinerario) tiene un enlace "Abrir en Google Maps" (`lib/googleMaps.ts`, sin API key).

### Distancias (IMPORTANTE)
Siempre hay distancia en línea recta (haversine, instantánea, en cliente y servidor). La de carretera sale de OSRM, cacheada, una única petición por día (todos los waypoints). Si OSRM falla, expira (6 s) o devuelve error, el backend responde con haversine + duración estimada y `approx: true`; la UI antepone "~". Lo aproximado NUNCA se cachea.

**El servidor demo `router.project-osrm.org` ignora el perfil de la URL y siempre calcula en coche** (verificado: "foot" devuelve lo mismo que "driving"). Por eso `foot` y `bike` apuntan por defecto a `routing.openstreetmap.de/routed-foot|routed-bike`; las tres URLs son configurables (`OSRM_URL_DRIVING|FOOT|BIKE`). Son servidores públicos compartidos sin SLA: válidos para uso familiar, no para carga alta.

### Roles
- `admin` o `viajes_admin` → gestión completa (rutas de escritura)
- `familia` o `viajes_invitado` → solo consulta
- `invitado` → sin acceso
- En el AppLauncher la entrada es `roles: ['admin']` (admin-only por defecto, como Gastos/Pisos); los roles delegados existen para asignarse desde Panel.

### Rutas (`/viajes/api/*`)
- `GET/POST /trips`, `GET/PATCH/DELETE /trips/:id` — viajes (DELETE = soft delete)
- `POST /trips/:id/places`, `PATCH/DELETE /trips/:id/places/:placeId` — lugares
- `POST /trips/:id/reorder` — mueve lugares a un día (o a pendientes) en un orden dado
- `GET /trips/:id/itinerary` — días con tramos, geometría y totales (`profile`, `withLodging`, `roundTrip`)
- `GET /trips/:id/summary` — contadores, coste, km en línea recta
- `GET /trips/:id/distance`, `GET /distance`, `GET /trips/:id/distance-matrix`, `GET /trips/:id/places/:placeId/nearest-lodging`
- `GET /trips/:id/export.gpx`, `GET /trips/:id/export.ics`
- `GET /geocode/search?q=&viewbox=&countrycodes=`, `GET /geocode/reverse`
- `GET /health`

### Búsqueda de lugares (POI)
`/geocode/search` devuelve hasta 8 resultados con `name`, `locality`, `category`/`type` (OSM), `kind` (`alojamiento|interes|comida|otro`, `backend/src/lib/placeKind.ts`) y `kindLabel` en español. El `viewbox` (límites actuales del mapa, `west,north,east,south`) solo sube en el ranking lo cercano (`bounded=0`), se redondea a 0,1° y entra en la clave de caché (`s2:...`); los hits antiguos de la caché (solo lat/lng/displayName) se completan al leer. Se fusionan duplicados (mismo nombre a <150 m) y un POI relevante va por delante del área administrativa genérica, pero las ciudades nunca se descartan. Sin autocompletado mientras se escribe (lo prohíbe la política de Nominatim): solo al enviar. Al elegir un resultado, el nombre del lugar se rellena con el del POI y el tipo con `kind` (salvo que el usuario ya lo haya cambiado a mano).

### Esquema
`infra/init.sql` solo corre con un volumen nuevo, así que `backend/src/db/ensureSchema.ts` aplica las mismas sentencias idempotentes en cada arranque (mismo patrón que Gastos/Locales). Si se toca el esquema, tocar los dos ficheros. `pg` devuelve `DATE` como string `YYYY-MM-DD` y `NUMERIC` como número (parsers registrados en `db/pool.ts`).

### Variables de entorno del backend
`VIAJES_DB_HOST`, `VIAJES_DB_NAME`, `VIAJES_DB_USER`, `VIAJES_DB_PASSWORD`, `VIAJES_DB_PORT`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3030), `OSRM_URL_DRIVING`, `OSRM_URL_FOOT`, `OSRM_URL_BIKE`, `OSRM_TIMEOUT_MS` (default 6000). El `.env` de producción se crea a mano antes del primer despliegue (ver `viajes/README.md`).

### Puerto local
Frontend `:5192`, backend `:3030`, PostgreSQL `:5446`.

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/viajes-backend:latest`, `ghcr.io/manuhddev/viajes-frontend:latest`

---

## Semáforos — estado estimado de los semáforos en un mapa

### Ubicación
Calendario/semaforos/ dentro del monorepo elbunkerdelingeniero.

### Qué hace (y qué NO)
Muestra en un mapa los semáforos de una ciudad con su color estimado AHORA y la
cuenta atrás hasta el cambio. **No hay ninguna fuente de datos de fase en tiempo
real en España** (ni DGT NAP ni los portales municipales: Madrid publica solo
semáforos apagados/en destellos y las ubicaciones, no ciclos), así que los
tiempos los anota el propietario a mano, a pie, pulsando un botón en cada cambio
de color. Lo que se ve es una **predicción construida con esas anotaciones, no el
estado real**: la UI lo dice (fiabilidad alta/media/baja y cuánto hace de la
última anotación). Proyecto recreativo y personal; no debe usarse para decidir si
cruzar o acelerar en ámbar.

### Stack
- Backend: Fastify + Node.js + TypeScript (igual que el resto de subapps Node)
- Frontend: React + Vite + TypeScript, mapa Leaflet vía npm
- Base de datos: PostgreSQL 15, propia (`semaforos`, contenedor `semaforos-db`),
  tablas `cruce`, `acceso`, `observacion`
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano
- Origen de los semáforos: OpenStreetMap vía Overpass (`highway=traffic_signals`)
- Validaciones: Zod en todos los endpoints que reciben body o query
- Sin ORM — queries directas con el cliente pg
- Con tests: vitest en backend (modelo de duraciones, derivación de accesos) y en
  frontend (proyección del estado actual), ejecutados en CI

### Roles
Único rol con acceso: `admin` (el propietario es el único usuario). `familia` e
`invitado` no tienen acceso, ni a la API ni al AppLauncher. **No añade ningún rol
nuevo al realm de Keycloak.**

### Modelo de datos: cruce -> acceso -> observación
Un nodo de OSM es un **cruce**, no un semáforo: cada sentido de llegada tiene el
suyo y su propia fase. Por eso el estado vive en `acceso` (un sentido de llegada,
con `rumbo_grados` = rumbo de MARCHA, 0 = norte) y las anotaciones en
`observacion` ("en este instante pasó a verde/ámbar/rojo"). Las duraciones **no se
guardan, se derivan** de pares de observaciones consecutivas.

El importador no exige dar de alta los accesos a mano: por cada calle de coche que
toca el nodo deduce desde dónde se llega (azimut vecino -> nodo), respetando
`oneway` y rotondas, y agrupa llegadas con rumbo parecido (<25°). El marcador de
cada acceso se dibuja ~12 m **detrás** del cruce según su rumbo, que es donde lo
vería un conductor.

### Duraciones y predicción (lo que explica casi todo el diseño)
- Duración de una fase = diferencia entre dos observaciones consecutivas **y
  válidas**: la segunda debe ser el color siguiente del ciclo (verde -> ámbar ->
  rojo -> verde) y no distar más de 300 s. Un par que no cumple (se olvidó pulsar,
  hueco largo, doble pulsado <1 s) se **descarta**, nunca se cuenta como fase
  larga: contaminaría la mediana con un número falso.
- Se usa la **mediana**, no la media: un atípico no la arrastra.
- Un semáforo es **fijo** si los tres colores están "resueltos": fijados a mano o
  con ≥3 fases y MAD ≤ 2 s (el error humano al pulsar es ~1 s por pulsación, así
  que una duración puede errar ~2 s en un semáforo perfectamente fijo). Si es
  fijo, la cuenta atrás es **exacta** y se proyecta el ciclo entero (módulo del
  ciclo); si no, solo se da un **rango** `[mín, máx]` y, si la anotación es más
  vieja que el máximo conocido, **no se inventa el color**.
- **Franjas**: duraciones por tipo de día (laborable/finde) × bloque (mañana 7-14,
  tarde 14-21, noche) en hora de Madrid, porque los semáforos cambian de plan. Se
  usa la franja de "ahora" si ya es estable, y el modelo global si no. No distingue
  festivos, solo sábado y domingo. `franjaDe` está **duplicada** en
  `backend/src/services/modelo.ts` y `frontend/src/lib/prediccion.ts` (el servidor
  rellena las franjas, el navegador pide una): deben coincidir, y los dos tests
  llevan los mismos casos.
- **Corrección manual**: `verde_manual_s` / `ambar_manual_s` / `rojo_manual_s` en
  `acceso`. Si están, mandan sobre la mediana; `null` vuelve al automático. Para el
  retraso al pulsar, además, la anotación admite `hace_s` (0-120): "esto cambió
  hace 2 s"; la hora la pone el servidor, no el móvil.
- La proyección del estado actual (cuenta atrás) vive en el **navegador**
  (`frontend/src/lib/prediccion.ts`) porque avanza cada segundo sin ir al
  servidor. El backend solo estima duraciones.

### Rutas (`/semaforos/api/*`, todas admin salvo `/health`)
- `GET /ciudades` — ciudades con cruces importados
- `POST /ciudades/importar` — `{ ciudad }`, importa un municipio de OSM (502 si
  Overpass falla o el nombre no da resultados)
- `GET /cruces?ciudad=` — cruces con sus accesos y el modelo de cada uno
- `PATCH /cruces/:id` (nombre) · `DELETE /cruces/:id`
- `POST /cruces/:id/accesos` · `GET/PATCH/DELETE /accesos/:id`
- `POST /accesos/:id/observaciones` — `{ color, hace_s? }`
- `DELETE /observaciones/:id`
- `GET /health`

Todos los DELETE son borrado lógico (`activo=false`, `deleted_at=now()`) y los
listados filtran siempre por `activo=true`; los ResponseDTO nunca incluyen
`deleted_at`.

### Importar es idempotente y nunca pisa trabajo del propietario
Un cruce que ya existe solo actualiza su posición (no el nombre ni los accesos);
los accesos solo se crean para un cruce que no tiene NINGUNO (ni siquiera
borrado), así que reimportar no resucita uno descartado; un cruce que desaparece
de OSM no se borra. El nombre de la ciudad acaba dentro de una consulta Overpass,
así que se valida con una lista blanca de caracteres (`NOMBRE_CIUDAD_RE`) y la
consulta se limita a `admin_level=8` (municipio; sin eso "Cáceres" casaría también
con la provincia).

### Primera importación: parser NO verificado contra Overpass real
Los tests de `osm.test.ts` corren contra un fixture sintético con la forma de la
respuesta de Overpass (`out body geom`); verifican la lógica de derivación pero
**no pueden verificar que Overpass siga devolviendo esa forma** ni que la consulta
case con el municipio. La primera importación real de Cáceres hay que comprobarla
a ojo (`docker logs semaforos-backend`, y mirar el mapa). Si no sale ningún
semáforo el importador lo dice, no devuelve una ciudad vacía.

### Atribución OSM
Los datos de OpenStreetMap son ODbL: el pie del mapa lleva la atribución
("© OpenStreetMap contributors"); no quitarla.

### Despliegue
- El workflow `semaforos-ci.yml` construye, publica y despliega. Si no existe
  `/home/manu/semaforos/.env` **sale en verde con un aviso** en vez de fallar.
- La primera vez hay que lanzar a mano el workflow **"Semaforos · Provisionar
  VPS"** (`semaforos-provision.yml`, `workflow_dispatch`): escribe el `.env` (genera
  la contraseña de la BD solo si no había una), levanta los contenedores e importa
  la ciudad indicada (por defecto Cáceres). Mismo patrón que `pisos-provision.yml`,
  sin secretos extra. Una importación fallida NO hace fallar el aprovisionamiento.
- El bloque `location /semaforos/` de nginx está en `nginx/calendario.conf` y se
  aplica **in situ** en el servidor (ver el aviso sobre nginx en "Trader").
- El esquema se crea en `infra/init.sql` (solo corre con volumen nuevo) **y** en
  `backend/src/db/ensureSchema.ts` (cada arranque); los dos ficheros se
  referencian entre sí: si tocas uno, toca el otro.

### Robustez del backend
Un fallo interno (BD caída, bug) no filtra su mensaje: el detalle va al log y el
cliente recibe `{ error: 'Error interno' }` (los 4xx conservan su mensaje). El pool
de pg tiene listener de `error`: sin él, que Postgres cierre una conexión inactiva
(reinicio del contenedor de BD) tumbaría el proceso.

### Variables de entorno del backend
`SEMAFOROS_DB_HOST`, `SEMAFOROS_DB_NAME`, `SEMAFOROS_DB_USER`,
`SEMAFOROS_DB_PASSWORD`, `SEMAFOROS_DB_PORT`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`,
`PORT` (default `3017`), `OVERPASS_URL` (default `https://overpass-api.de/api/interpreter`),
`OVERPASS_USER_AGENT`

### Puerto local
Frontend `:5191`, backend `:3017`, PostgreSQL `:5445`. Importar sin pasar por la UI:
`cd semaforos/backend && npm run importar -- "Cáceres"` (en el contenedor:
`docker exec semaforos-backend node dist/scripts/importar.js "Cáceres"`).

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/semaforos-backend:latest`, `ghcr.io/manuhddev/semaforos-frontend:latest`

### Fuera de alcance (a propósito)
Navegación tipo Google Maps con el estado de los semáforos por el camino (idea
futura; el modelo `cruce -> acceso` ya lo permite), festivos en las franjas, y
avisos/Telegram. `start-local.sh`/`start-local.ps1` no lo arrancan (tampoco lo
hacen Mensajería ni Descargas): usar `docker-compose.local.yml` + `npm run dev`.

---

## Simuladores — simuladores visuales de matemáticas y física

### Ubicación
Calendario/simuladores/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Frontend: React 18 + Vite 6 + TypeScript, react-router (`basename /simuladores`,
  una ruta por simulador, cargadas con `React.lazy`), con interruptor
  claro/oscuro (`theme.ts` + `ThemeToggle`)
- **Sin backend, sin base de datos**: todo corre en el navegador (mismo
  criterio que Finanzas en su origen). Animaciones en `<canvas>` con
  `requestAnimationFrame`; gráficas en SVG propias (`components/charts/`),
  sin librería de gráficas
- Lógica pura y testeada (vitest) en `frontend/src/lib/`: permutaciones y
  ciclos, prisioneros, secretaria, Monty Hall, Galton/binomial, π (Montecarlo
  y Buffon), series de Fourier, péndulo doble (RK4 + energía), cardioide,
  escalas de gráficas. PRNG con semilla (`mulberry32`) para tests deterministas.
  Los componentes de `src/simulators/<nombre>/` solo dibujan y orquestan
- Hooks compartidos: `useAnimationFrame` (se para al desmontar y con la
  pestaña oculta), `useCanvas` (devicePixelRatio + resize), `useThemeColors`
  (los canvas leen las variables CSS y se repintan al cambiar de tema),
  `useBatchRunner` (Montecarlo repartido entre frames)
- Con `prefers-reduced-motion` los simuladores arrancan en pausa

### Acceso
Solo `admin` (comprobación de rol en `main.tsx` tras `login-required`, mismo
patrón que Gastos/Finanzas; el resto ve "Sin acceso"). **No crea ningún rol
nuevo en Keycloak** (sin backend no hay nada que delegar). En el AppLauncher:
`roles: ['admin']`, color `#7c3aed`, icono de onda senoidal.

### Simuladores (rutas bajo `/simuladores/`)
1. `/prisioneros` — dilema de los 100 prisioneros: recorrido animado del
   bucle, permutación como anillos de ciclos, Montecarlo bucle vs. azar
   (teoría 1 − Σ_{k>n/2} 1/k ≈ 31,18 %) e histograma del ciclo más largo
2. `/cardioide` — tabla de multiplicar en un círculo (k continuo, envolvente
   teórica) y círculo rodante (epicicloide, paradoja de la moneda)
3. `/parada-optima` — problema de la secretaria: rondas animadas y curva
   P(r) simulada frente a la teórica, óptimo en 1/e
4. `/monty-hall` — juego manual con puertas animadas y simulación masiva,
   n puertas
5. `/galton` — tablero de Galton con binomial y normal superpuestas
6. `/pi` — Montecarlo en el cuadrado y aguja de Buffon, convergencia con
   banda ±2σ
7. `/fourier` — epiciclos, ondas cuadrada/sierra/triangular, Gibbs
8. `/pendulo-doble` — RK4, estela, dos péndulos casi idénticos y su
   divergencia en escala logarítmica, energía

### Previsualizar sin Keycloak (solo desarrollo)
`npm run dev:noauth` (= `vite --mode noauth`, lee `.env.noauth` con
`VITE_SKIP_AUTH=true`) monta la app sin login. `main.tsx` exige además
`import.meta.env.DEV`, que `vite build` sustituye por `false`, así que el
atajo no puede llegar a una imagen de producción.

### nginx
Un único `location /simuladores/` en `nginx/calendario.conf` hasta
`simuladores-frontend:80` (patrón `set $svc_…` resuelto en tiempo de
petición). La imagen solo sirve estáticos con fallback SPA
(`frontend/nginx.conf`).

### Puerto local
Frontend `:5194` (sin backend).

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/simuladores-frontend:latest`

---

## Manuales — manuales y posts con editor tipo Word y enlaces públicos revocables

### Ubicación
Calendario/manuales/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify 4 + Node.js + TypeScript (mismo patrón que Vine Reseñas: deps inyectadas, repositorio pg + fakes en memoria para tests)
- Frontend: React 18 + Vite + TypeScript, editor **TipTap 3** (`@tiptap/react`, StarterKit, TextStyle + FontFamily/FontSize/Color, TextAlign, Image con asas de redimensionado), con interruptor claro/oscuro
- Base de datos: PostgreSQL 15, propia (`manuales`), tablas `manual` (contenido como **JSON de TipTap** en `JSONB`), `manual_image`, `share_link`, `font`; sin ORM
- Ficheros: imágenes y fuentes en el volumen con nombre `manuales_data` (montado en `/data`: `images/<manualId>/<imageId>.<ext>` y `fonts/<fontId>.<ext>`), nombres = UUID generados en servidor
- Autenticación: Keycloak 26.1, realm "calendario", JWT verificado a mano (copia del middleware de vine-resenas, con `?token=` para `<img>`)
- Validaciones: Zod en los bodies + validación propia del documento TipTap
- Tests: vitest en backend (ciclo de vida de enlaces, auth, validación de imágenes/fuentes, esquema) y frontend (toolbar real de TipTap en jsdom, tamaño de fuente, sanitizado, autosave, página pública, diálogo de enlaces)

### Qué hace
El propietario escribe manuales/posts con un editor estilo Word: estilos de párrafo (Normal, Título 1-3, Cita, Código), **fuente por selección** (fuentes de sistema + fuentes importadas), **tamaño libre en pt** (cualquier número 1-400, admite `13,5`; A−/A+ saltan entre los tamaños típicos), negrita/cursiva/subrayado/tachado, color, alineación, listas, línea horizontal, **enlaces** e **imágenes** (botón, pegar o arrastrar; recortables y redimensionables). Autoguardado con debounce (1,2 s), serializado (nunca dos guardados a la vez) y con reintento; Ctrl+S o "Guardar" fuerza el guardado. Puede generar **enlaces públicos** de solo lectura por manual para alguien sin cuenta y **revocarlos**.

### Roles
- `admin` o `manuales_admin` → escritura (crear/editar/borrar manuales, subir imágenes y fuentes, gestionar enlaces públicos)
- `admin`, `manuales_admin` o `manuales_invitado` → lectura de los manuales (vista de solo lectura, sin enlaces ni fuentes)
- `familia` e `invitado` **no** tienen acceso: los manuales son privados y solo salen fuera mediante enlace público
- En el AppLauncher la entrada es `roles: ['admin', 'manuales_admin', 'manuales_invitado']`, color `#0f766e`, icono de libro abierto

### Rutas (`/manuales/api/*`)
- `/ui/*` — JWT de Keycloak:
  - `GET/POST /manuals`, `GET/PUT/DELETE /manuals/:id` (PUT `{title?, content?}`; DELETE borra también imágenes y enlaces)
  - `POST /manuals/:id/images` (multipart `file` + `originalImageId` opcional) → `{id, url, originalImageId}`; `GET /images/:id` (acepta `?token=`); `GET /images/:id/info` (solo escritura) → `{id, mime, size, originalImageId}`
  - `GET/POST /manuals/:id/share-links` (POST `{label?, allowCheck?}`), `PATCH /share-links/:id` `{allowCheck}`, `DELETE /share-links/:id` (revocar) — solo escritura
  - `PUT /manuals/:id/kind` `{kind}` (escritura; **no** toca `updated_at`), `GET /manuals/:id/checks` (lectura), `PUT /manuals/:id/items/:itemId/check` `{checked}` (escritura), `DELETE /manuals/:id/claims` (escritura, borra todas las reservas sin decir cuáles), `GET /manuals/:id/revealed-claims` (escritura; reservas con ≥14 días) — ver "Tipos y tarjetas"
  - `GET /fonts` (lectura), `POST /fonts` (multipart `family`, `weight`, `style`, `file`), `DELETE /fonts/:id`
- `/public/:token` y `/public/:token/images/:imageId` — **públicos, sin auth** (ver "Enlaces públicos"); además `GET /public/:token/state`, `POST`/`DELETE /public/:token/items/:itemId/claim` y `PUT /public/:token/items/:itemId/check` (ver "Tipos y tarjetas")
- `GET /fonts.css` y `GET /fonts/:id` — **públicos**: un `@font-face` por fuente subida, para que editor y visor público rendericen igual (son tipografías, no contenido privado)
- `GET /health`

### Enlaces públicos (IMPORTANTE)
- Token de 256 bits (`crypto.randomBytes(32)`, base64url) en el path; **solo se guarda su SHA-256** en `share_link`, así que la URL completa se enseña **una única vez** al crearla (el diálogo lo avisa). Cada enlace lleva una etiqueta opcional para saber cuál revocar; puede haber varios por manual.
- Revocar = `revoked_at = NOW()`. Desconocido, mal formado, revocado o de un manual borrado → **el mismo 404**. Rate limit por IP (300/min) y bloqueo tras 20 tokens inválidos en 10 min.
- La página pública es la SPA en `/manuales/p/<token>`: `main.tsx` la detecta **antes** de `keycloak.init()` y su árbol de módulos nunca importa `services/keycloak` (un test lo comprueba). Sin launcher.
- **Imágenes**: en el contenido se guarda `{ imageId }`, nunca una URL; el `src` lo calcula el render (`ManualImage` + `resolveSrc`): en el editor `/ui/images/<id>?token=<jwt>`, en el visor público `/public/<token>/images/<id>`. Esa ruta pública solo sirve una imagen si pertenece al manual del enlace **y** está referenciada en su contenido actual; tras revocar, 404. Respuestas públicas con `Cache-Control: no-store` y `Referrer-Policy: no-referrer`.
- **XSS**: el contenido se guarda como JSON y se valida en el backend (lista blanca de nodos/marcas = las extensiones del editor; `image` exige `imageId` UUID; máx. 2 MB y 64 niveles). Se renderiza siempre a través del esquema de ProseMirror (nunca `innerHTML`); `font-size`/`font-family`/`color` pasan por listas blancas estrictas (`editor/textStyle.ts`) y el HTML pegado con `<img>` externo se descarta. Además, el nginx de la imagen sirve `/manuales/p/` con CSP estricta (`script-src 'self'`, por eso el script de tema va en `public/theme-init.js` y no inline).
- **Enlaces en el contenido** (marca `link`): solo `http(s)://` con host, `mailto:` y `tel:`, máx. 2048 caracteres, sin espacios, caracteres de control, invisibles (zero-width, bidi, BOM) ni `\`. La lista blanca está **duplicada** en `backend/src/domain/links.ts` (`validateContent` rechaza el guardado con 400 y fija `target=_blank`, `rel="noopener noreferrer nofollow"`, `class`/`title` a `null`) y `frontend/src/editor/links.ts` (`SafeLink`: autolink, pegar, HTML pegado, `setLink` y render; `rel`/`target` se pintan siempre desde constantes). Los dos tests llevan los mismos vectores: si tocas uno, toca el otro. En el editor un clic no navega (burbuja Abrir/Editar/Quitar); botón 🔗 y Ctrl/Cmd+K para añadir/editar. La CSP de `/manuales/p/` no restringe la navegación, así que los enlaces del visor público funcionan sin cambios.
- **Logs**: el serializador de Fastify quita la query (`?token=`) y redacta `/public/<token>`; `access_log off` en `location /manuales/` de `nginx/calendario.conf` y en `/manuales/api/` y `/manuales/p/` del nginx de la imagen.

### Tipos y tarjetas (listas de regalos y de tareas)
- `manual.kind` ∈ `manual` (por defecto; las filas antiguas quedan así por el DEFAULT) | `gift_list` | `checklist`. CHECK con nombre `manual_kind_check` añadido una sola vez con un bloque `DO $$ … IF NOT EXISTS (pg_constraint) …` (no en línea en el `ADD COLUMN`). Se elige al crear (diálogo "Nuevo"), sale como insignia en la lista (filtrable) y se cambia en el selector "Tipo" del editor. Cambiar el tipo **conserva** reservas y marcas; solo dejan de mostrarse.
- Nodo `itemCard` (`frontend/src/editor/itemCard.ts`, `{ itemId }`, contenido `block+`): tarjeta con contenido rico, **solo en el nivel superior** (un `doc` propio, `ItemDocument`, admite `(block | itemCard)+`; la tarjeta no está en el grupo `block`). `itemId` = UUID v4 generado en el cliente; un plugin rellena ids que falten y renueva duplicados (el primero conserva el suyo) y `transformPasted` da id nuevo a una copia pegada de una tarjeta que ya está en el documento (cortar y pegar la conserva). El backend (`validateContent`) exige nivel superior, UUID v4 en minúsculas, id único en el documento y al menos un bloque, y reescribe los attrs a `{ itemId }`. Botón de la barra "Regalo"/"Tarea" según el tipo (envuelve los bloques de nivel superior que toca la selección; dentro de una tarjeta, la deshace); no aparece en un `manual`.
- **El estado nunca va en el contenido**: `item_claim` (reservas: `claim_secret_hash`, `claimer_name` opcional y `share_link_id`) e `item_check` (marcas), ambas con PK `(manual_id, item_id)` y `ON DELETE CASCADE`. Marcar no toca `updated_at` ni el contenido, así que no choca con la concurrencia optimista de los guardados. Una fila de un item que ya no está en el contenido se ignora (todas las respuestas filtran por el contenido actual).
- **Lista de regalos**: la sorpresa se protege **14 días** (`CLAIM_REVEAL_AFTER_DAYS` en `backend/src/domain/claims.ts`; el frontend repite el número solo para textos). Una reserva más joven no llega al propietario por ninguna ruta `/ui/*` ni influye en nada (ni recuentos ni pistas). `GET /ui/manuals/:id/revealed-claims` (solo escritura, `no-store`) devuelve `[{itemId, name|null, linkLabel|null, linkRevoked, reservedAt}]` solo de reservas con `created_at <= NOW() - 14 días` (filtrado en SQL con el reloj de la BD), de `gift_list` y de items del contenido actual. Editor y vista `/m/:id/ver` (solo escritores) pintan "Reservado por Ana · enlace «Tía Ana» · hace 18 días" (omite lo que falte; sin nombre ni etiqueta: "Reservado (sin datos)"). El panel de compartir lo explica y aconseja un enlace con etiqueta por persona o grupo.
- `POST …/claim` `{name?}`: nombre **opcional** (recortado, ≤60, sin caracteres de control/bidi/invisibles; 400 si no; en blanco = sin nombre), se guarda con el `share_link_id` del enlace usado. Solo si el item está en el contenido actual, inserción atómica (`ON CONFLICT DO NOTHING`), 409 `"Alguien se te ha adelantado"`, devuelve un `claimSecret` de 256 bits (se guarda su SHA-256). **Ninguna respuesta pública devuelve nombres, fechas ni etiquetas**: `/public/:token` y `/state` dan `claims: {id: true}` y `ownLinkClaims: {id: true}` (las hechas con ESE enlace). `DELETE …/claim` anula con el secreto (cabecera `X-Claim-Secret` o body, nunca en la URL) **o** si la petición llega por el mismo enlace con que se reservó (la misma persona desde otro dispositivo); una reserva de un enlace revocado, o antigua sin enlace (`share_link_id` NULL), solo con el secreto. Revocar un enlace **conserva** sus reservas (FK `item_claim_share_link_fk` `ON DELETE SET NULL`, añadida una sola vez con bloque `DO`). Visor: diálogo "Tu nombre (opcional)" que recuerda el último nombre (`localStorage` `manuales.claimerName`) y dice que el dueño solo lo verá a las 2 semanas; "Lo has reservado tú" (secreto en este navegador) o "Reservado con este enlace", ambos con "Anular reserva"; de otro enlace, "Reservado" atenuado y plegado. Sondea `/state` cada 30 s y al recuperar el foco. "Borrar todas las reservas" en el panel de compartir.
- **Lista de tareas**: casilla por tarjeta (tachada y atenuada, sin reordenar) y progreso "N / M". El propietario marca desde el editor (node view) y desde la vista ligera `/manuales/m/:id/ver` (botón "Ver"); `manuales_invitado` ve las marcas sin poder cambiarlas. Por enlace, opción "Permitir tachar" (`share_link.allow_check`, por defecto no): sin ella, quien tenga el enlace solo ve el estado (403 al marcar).
- Las escrituras públicas de items tienen límites propios por IP además del general: reservar/anular un regalo, 30 cada 10 min; marcar/desmarcar una tarea, 300 cada 10 min (una familia tras una misma IP de NAT tachando una lista de 30+ tareas no debe topar con 429). El visor muestra "Demasiados cambios seguidos, espera un momento" ante un 429; un token revocado/desconocido da el mismo 404 en todas. La CSP de `/manuales/p/` (`connect-src 'self'`) ya admite POST/PUT/DELETE al mismo origen.

### Validación de ficheros
- Imágenes: JPEG/PNG/GIF/WebP detectados por **magic bytes** (no se fía del MIME ni de la extensión; SVG rechazado), máx. 10 MB.
- Fuentes: extensión `.ttf/.otf/.woff/.woff2` **y** magic bytes coherentes (`00010000`/`true`, `OTTO`, `wOFF`, `wOF2`; un `.otf` con contorno TrueType se acepta), máx. 10 MB. Nombre de familia restringido a letras/dígitos/espacio/`-`/`_` (acaba dentro de CSS); `(familia, grosor, estilo)` único (409). El formulario adivina grosor/estilo del nombre del fichero (`Lato-BoldItalic.woff2` → 700 cursiva).
- **Límite alineado en tres sitios**: `IMAGE_MAX_BYTES`/`FONT_MAX_BYTES` (`backend/src/domain/fileTypes.ts`), `client_max_body_size 12m` en `frontend/nginx.conf` y en `location /manuales/` de `nginx/calendario.conf`.

### Recorte de imágenes (no destructivo)
Toda imagen insertada (botón, pegar, arrastrar) pasa por `crop/CropDialog.tsx` (`react-image-crop`): libre o 1:1/4:3/16:9/3:4, zoom (solo de visualización), giro de 90°, "Usar original" y "Cancelar". El recorte se hace en un canvas del navegador desde la imagen a resolución completa (`crop/renderCrop.ts`, lógica pura en `crop/cropMath.ts`): PNG si hay transparencia, JPEG si el origen es JPEG, WebP en el resto (JPEG si el navegador no codifica WebP). Al recortar se suben **dos** imágenes: el original y el recorte con `originalImageId` (columna `manual_image.original_image_id`, siempre del mismo manual y normalizada al original raíz). El contenido solo referencia el recorte, así que el original **nunca** es público. El botón ✂ de la barra, con una imagen seleccionada, vuelve a abrir el diálogo **desde el original** y cambia el `imageId` del nodo (conserva el ancho, descarta el alto). **GIF**: se recorta como imagen fija (primer fotograma) y el diálogo lo avisa; "Usar original" conserva la animación.

### Esquema
`infra/init.sql` solo corre con volumen nuevo; `backend/src/db/ensureSchema.ts` aplica las mismas sentencias idempotentes en cada arranque y un test compara ambos ficheros. Si se toca uno, tocar el otro. `manual.kind` y `share_link.allow_check` se añaden igual (`ADD COLUMN IF NOT EXISTS` con DEFAULT); las tablas `item_claim`/`item_check` con `CREATE TABLE IF NOT EXISTS`; `item_claim.claimer_name` y `item_claim.share_link_id` con `ADD COLUMN IF NOT EXISTS` (NULL en las filas antiguas) y la FK de `share_link_id` aparte, con nombre y una sola vez. `original_image_id` se añade con `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` sin FK a propósito (un `REFERENCES` en línea puede duplicar la constraint en cada arranque). Las imágenes que se quitan del texto se quedan en disco (no hay GC, para que deshacer no rompa nada); se borran al borrar el manual.

**Test con Postgres real (opt-in)**: `cd manuales/backend && npm run test:pg` arranca un PostgreSQL 15 desechable con `embedded-postgres` (binarios reales, sin Docker; ~10 s en Windows) y comprueba lo que los tests normales no pueden (usan un repositorio falso y un pool mockeado): `ensureSchema` dos veces sobre una BD creada con el `init.sql` de `main` anterior a los tipos de manual (`src/db/fixtures/init.origin-main.sql`, con filas), el relleno de `kind`/`allow_check`, la constraint una sola vez, y el SQL real de `PgManualRepository` (reservas concurrentes, anular con secreto o por enlace, la frontera de 14 días con `NOW()` de la BD, nombre/enlace añadidos a una BD que ya tenía reservas, ticks, cambio de tipo, cascada, 23503 → 404), más lo mismo sobre una BD nueva con el `init.sql` actual. Queda **fuera de `npm test`** (y de CI) a propósito: no se ha verificado en el runner de Ubuntu. Si se toca el esquema, ejecutarlo antes de desplegar.

### Variables de entorno del backend
`MANUALES_DB_HOST`, `MANUALES_DB_NAME`, `MANUALES_DB_USER`, `MANUALES_DB_PASSWORD`, `MANUALES_DB_PORT`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `DATA_DIR` (default `/data`), `PORT` (default 3019). El `.env` de producción se crea a mano antes del primer despliegue (ver `DEPLOY_NOTES.md`).

### Copias de seguridad
Dos volúmenes: `manuales_pgdata` (BD) y `manuales_data` (imágenes y fuentes). Hay que respaldar **ambos**.

### Puerto local
Frontend `:5196`, backend `:3019`, PostgreSQL `:5448`. `start-local.sh`/`start-local.ps1` lo arrancan.

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/manuales-backend:latest`, `ghcr.io/manuhddev/manuales-frontend:latest`

---

## Coches — control de mantenimiento de los coches

### Ubicación
Calendario/coches/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript, validación con **Zod** (los mensajes se muestran tal cual en la UI), sin ORM
- Frontend: React + Vite + TypeScript, tema claro/oscuro, launcher compartido
- Base de datos: PostgreSQL 15, propia (`coches`): `coche` → `pieza` → `cambio`

### Qué hace
Portada con los coches (nombre, matrícula, piezas que tocan); cada coche muestra sus piezas por categoría (`motor`, `frenos`, `ruedas`, `otros`) con el último cambio, y cada pieza su historial (fecha, km, coste, taller, notas). Un coche nuevo nace con las 20 piezas habituales (`backend/src/domain/piezasPorDefecto.ts`) y se pueden añadir, editar y borrar piezas.

### Roles
- `admin` o `coches_admin` → gestión completa; `coches_invitado` → solo lectura; `familia` e `invitado` sin acceso

### Rutas (`/coches/api/*`)
`GET health` · `GET|POST coches` · `GET|PATCH|DELETE coches/:id` · `POST coches/:id/piezas` · `GET|PATCH|DELETE piezas/:id` (el GET incluye el historial) · `POST piezas/:id/cambios` · `PUT|DELETE cambios/:id`

### Reglas de negocio
- **Soft delete** en las tres tablas y en cascada (coche → piezas → cambios). Toda escritura bloquea primero la fila del coche (`FOR UPDATE`), así un borrado simultáneo no deja hijos activos.
- **Matrícula**: se normaliza (`1234bcd` → `1234 BCD`), admite antiguas y extranjeras, y es única entre coches activos sin contar separadores (índice único parcial; 409).
- **Fechas**: cadenas `YYYY-MM-DD` de punta a punta (`to_char` en SQL, nunca `Date` de `pg`); no se admiten futuras (hoy = Europe/Madrid).
- **Kilómetros**: un cambio con más km que el coche sube los del coche; nunca los baja (para corregirlos, editar los km del coche).
- **Recordatorio opcional** por pieza (cada X km y/o X meses). Nacen **vacíos** a propósito: dependen del manual de cada coche, no inventar valores. Estado en `domain/estado.ts`: `sin_datos`, `sin_intervalo`, `al_dia`, `pronto` (≤30 días o ≤1000 km, con tope del 20 % del intervalo), `vencido`.
- Cualquier cambio de esquema va en `infra/init.sql` **y** en `backend/src/db/ensureSchema.ts` (un test los compara).

### Tests
`npm test` en `backend` y `frontend` (en CI). Opt-in con Postgres real: `cd coches/backend && npm run test:pg` (`embedded-postgres`, sin Docker). `npm run dev:fake` arranca la API en memoria y **sin autenticación** (solo escucha en 127.0.0.1) para trabajar la UI.

### Variables de entorno del backend
`COCHES_DB_HOST`, `COCHES_DB_NAME`, `COCHES_DB_USER`, `COCHES_DB_PASSWORD`, `COCHES_DB_PORT`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3020). El `.env` de producción se crea a mano antes del primer despliegue (ver `DEPLOY_NOTES.md`). Respaldar el volumen `coches_pgdata`.

### Puertos locales
Frontend `:5197`, backend `:3020`, PostgreSQL `:5449`. `start-local.sh`/`start-local.ps1` lo arrancan.

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/coches-backend:latest`, `ghcr.io/manuhddev/coches-frontend:latest`

---

## Radioaficionado — tests para el examen español de radioaficionado (HAREC)

### Ubicación
Calendario/radioaficionado/ dentro del monorepo elbunkerdelingeniero.

### Stack
- Backend: Fastify + Node.js + TypeScript, validación con **Zod** (los mensajes se muestran tal cual en la UI), sin ORM
- Frontend: React + Vite + TypeScript, tema claro/oscuro, launcher compartido; administración en un chunk aparte; gráfica en SVG propio, sin librerías
- Base de datos: PostgreSQL 15, propia (`radioaficionado`): banco (`pregunta` → `opcion`), tests con copia de cada pregunta, progreso por usuario y pregunta, y reportes

### Qué hace
Cuatro modos: simulacro completo (2 partes), simulacro de una parte, práctica por temas y repaso de fallos. Reglas del examen real en `backend/src/domain/temario.ts`: 30 preguntas y 45 minutos por parte, 15 aciertos en **cada** parte, los fallos no restan. Aviso "Listo para pedir fecha" con 25 o más en ambas partes en los últimos 5 simulacros completos.

### Roles
- `admin` o `radioaficionado_admin` → tests + administración del banco; `radioaficionado_invitado` → tests con su propio progreso y reportar preguntas; `familia` e `invitado` sin acceso

### Rutas (`/radioaficionado/api/*`)
- `GET health` · `GET temas` (reglas y preguntas verificadas por tema) · `GET progreso`
- `POST tests` `{modo: simulacro | parte | practica | repaso, parte?, temas?, numero?}` · `GET tests?pagina=` (historial) · `GET tests/activo` · `GET tests/:id`
- `PUT tests/:id/preguntas/:n` `{opcionId | null}` · `POST tests/:id/partes/:parte/iniciar|entregar` · `POST tests/:id/terminar` · `POST preguntas/:id/reportes`
- Solo administración: `GET admin/resumen` · `GET|POST admin/preguntas` · `GET|PUT admin/preguntas/:id` (`?forzar=1` guarda aunque haya una parecida) · `PATCH admin/preguntas/:id/estado` · `GET admin/reportes` · `POST admin/reportes/:id/resolver` · `GET admin/exportar?formato=json|csv` · `POST admin/importar/previa` · `POST admin/importar`

### Reglas de negocio
- **El servidor manda en el tiempo**: guarda la hora límite de cada parte; al vencer la entrega él (al consultarla y con un barrido cada 60 s). El frontend solo muestra la cuenta atrás desde `restanteMs` con `performance.now()` (cambiar la hora del dispositivo no le afecta) y la resincroniza al volver a la página y cada 60 s. Al llegar a 0 consulta el test, no lo entrega: solo el botón «Entregar» llama a `entregar`. Un único examen y una única práctica abiertos por usuario; crear otra práctica cierra la anterior.
- **Sin práctica durante un examen**: con un simulacro abierto (también en el descanso) no se puede crear ni contestar una práctica o un repaso (409 `ExamenEnCurso`): su corrección inmediata revelaría respuestas del examen.
- **La respuesta correcta nunca sale antes de corregir**, y se guarda por id de opción, nunca por posición. Las opciones se barajan salvo que se refieran a otras ("todas las anteriores", "A y B"; `domain/opciones.ts`).
- **Copia inmutable**: cada test guarda enunciado, opciones, explicación y correcta. Editar o retirar una pregunta no cambia resultados antiguos.
- **Selección** (`domain/seleccion.ts`, RNG inyectado): solo `verificada`, sin repetir, repartidas entre temas, primero no vistas y falladas. Si no hay suficientes, 422 `PreguntasInsuficientes` en vez de repetir.
- **Porcentajes**: en los exámenes, los blancos de una parte empezada cuentan como fallo; las partes no empezadas y las preguntas de práctica sin contestar no cuentan.
- **Repaso**: una pregunta fallada sale de la lista tras 3 aciertos seguidos. El progreso de un examen se aplica al terminarlo entero.
- **Una pregunta solo pasa a `verificada`** con fuente, explicación, 4 opciones distintas y, en normativa, referencia al artículo. No inventar respuestas: en caso de duda, `dudosa` con nota.
- **Duplicadas** (`domain/duplicadas.ts`): por trigramas, con números, signos y negaciones aparte; misma pregunta con otra respuesta = contradictoria, y solo se importa como `dudosa`.
- **Banco inicial**: `backend/src/data/preguntas.json` se carga solo si la tabla `pregunta` está vacía (comprobado bajo un advisory lock); con una sola pregunta, sea cual sea su estado, no se toca nada. **Importar solo añade preguntas nuevas** (máx. 2.000 por archivo; las repetidas se omiten): para cambiar una existente hay que editarla en Administración.
- **Respuestas en el frontend**: `lib/useGuardado.ts` las envía en segundo plano, reintenta, las conserva en `localStorage` y avisa; no se entrega a mano con respuestas pendientes.
- Límite de importación de 20 MB alineado en `routes/admin.ts`, `frontend/nginx.conf` y `nginx/calendario.conf` (global).
- Cualquier cambio de esquema va en `infra/init.sql` **y** en `backend/src/db/ensureSchema.ts` (un test los compara).

### Tests
`npm test` en `backend` y `frontend` (en CI; el de backend valida también el banco inicial). Opt-in con Postgres real: `cd radioaficionado/backend && npm run test:pg` (`embedded-postgres`, sin Docker). `npm run dev:fake` en ambos arranca la app en memoria, **sin autenticación** y con el banco real (solo escucha en 127.0.0.1); el rol se cambia con `localStorage.setItem('fakeRole', 'radioaficionado_invitado')`.

### Variables de entorno del backend
`RADIOAFICIONADO_DB_HOST`, `RADIOAFICIONADO_DB_NAME`, `RADIOAFICIONADO_DB_USER`, `RADIOAFICIONADO_DB_PASSWORD`, `RADIOAFICIONADO_DB_PORT`, `KEYCLOAK_CERTS_URL`, `CORS_ORIGIN`, `PORT` (default 3021). El `.env` de producción se crea a mano antes del primer despliegue (ver `DEPLOY_NOTES.md`). Respaldar el volumen `radioaficionado_pgdata`.

### Puertos locales
Frontend `:5198`, backend `:3021`, PostgreSQL `:5450`. `start-local.sh`/`start-local.ps1` lo arrancan.

### Red Docker
`calendario-net` (externa)

### Imágenes Docker
`ghcr.io/manuhddev/radioaficionado-backend:latest`, `ghcr.io/manuhddev/radioaficionado-frontend:latest`

---

## Sistema de roles (OBLIGATORIO conocer)

Los veinticuatro roles de realm en Keycloak son `admin`, `familia`, `invitado`, `paraisos_admin`, `mapacyd_admin`,
`mapacyd_invitado`, `reparto_admin`, `reparto_invitado`, `mensajeria_admin`, `mensajeria_invitado`,
`tenis_admin`, `tenis_invitado`, `descargas_admin`, `descargas_invitado`, `viajes_admin`, `viajes_invitado`, `vine_admin`, `vine_invitado`, `manuales_admin`, `manuales_invitado`, `coches_admin`, `coches_invitado`, `radioaficionado_admin`, `radioaficionado_invitado`. Cualquier código que filtre por rol DEBE usar
exactamente estos nombres.

| Rol                 | Acceso                                                       |
|---------------------|----------------------------------------------------------------|
| admin               | Todas las apps + gestión completa                               |
| familia             | Storage (lectura), MapaCYD (lectura), Juegos (completo)         |
| invitado            | Juegos (completo), Finanzas (completo) — sin acceso a ninguna otra app |
| paraisos_admin      | Gestión de spots en Paraísos (CRUD)                             |
| mapacyd_admin       | Gestión de zonas y horarios en MapaCYD (CRUD)                   |
| mapacyd_invitado    | Consulta de zonas y horarios en MapaCYD (solo lectura)          |
| reparto_admin       | Gestión completa de grupos de gasto compartido en Reparto (CRUD) |
| reparto_invitado    | Consulta de todos los grupos de Reparto (solo lectura, sin crear/editar) |
| mensajeria_admin    | Envío de mensajes de prueba (email/SMS/llamada) en Mensajería    |
| mensajeria_invitado | Consulta del inbox/log de Mensajería (solo lectura)             |
| tenis_admin         | Rol delegado para Tenis (repo externo `tennis-predictor`) — creado en Keycloak/Panel, aún sin uso porque el AppLauncher mantiene `tenis` en `roles: ['admin']` (admin-only por defecto) |
| tenis_invitado      | Rol delegado de solo lectura para Tenis — mismo estado que `tenis_admin`, creado pero sin efecto en el AppLauncher hasta que se decida abrir acceso delegado |
| descargas_admin     | Ver, descargar y **eliminar** archivos en Descargas (carpeta `/home/manu/rat_downloads` del VPS) |
| descargas_invitado  | Solo ver/descargar en Descargas (sin borrar); `familia` e `invitado` quedan fuera (archivos privados) |
| viajes_admin        | Gestión completa de viajes y lugares en Viajes (CRUD)            |
| viajes_invitado     | Consulta de viajes, mapa e itinerario en Viajes (solo lectura)   |
| vine_admin          | Gestión completa de productos, ficheros y reseñas en Vine Reseñas (escritura) |
| vine_invitado       | Consulta de productos y reseñas en Vine Reseñas (solo lectura)   |
| manuales_admin      | Crear, editar, borrar y compartir (enlaces públicos) manuales; subir imágenes y fuentes en Manuales |
| manuales_invitado   | Lectura de los manuales en Manuales (sin editar, sin enlaces ni fuentes) |
| coches_admin        | Gestión completa de coches, piezas y cambios en Coches (CRUD)    |
| coches_invitado     | Consulta de coches, piezas e historial en Coches (solo lectura)  |
| radioaficionado_admin | Tests y administración del banco de preguntas en Radioaficionado (CRUD, importar y exportar) |
| radioaficionado_invitado | Tests con su propio progreso y reportar preguntas en Radioaficionado (sin administrar) |

Locales tampoco añade rol: solo `admin`, como Gastos/Ofertas/Ruta/Pisos.

Semáforos tampoco añade rol: solo `admin` (uso exclusivo del propietario).

Descargas añade `descargas_admin` (ver + eliminar, irreversible) y `descargas_invitado` (solo ver). `descargas_admin` se asigna a `propietario` por el script de realm; `descargas_invitado` se crea pero queda sin asignar (delegable desde Panel).

Viajes añade `viajes_admin` (gestión completa) y `viajes_invitado` (solo lectura). `viajes_admin` se asigna a `propietario` por el script de realm; `viajes_invitado` se crea pero queda sin asignar (delegable desde Panel). `familia` también puede consultar Viajes (como MapaCYD) y `invitado` no. En el AppLauncher la entrada es admin-only por defecto.

Vine Reseñas añade `vine_admin` (escritura) y `vine_invitado` (solo lectura). `vine_admin` se asigna a `propietario` por el script de realm; `vine_invitado` se crea pero queda sin asignar (delegable desde Panel). `familia` e `invitado` no tienen acceso. En el AppLauncher la entrada es `roles: ['admin', 'vine_admin', 'vine_invitado']`. Su API para Claude (`/vine-resenas/api/v1`) no usa roles de Keycloak sino un token bearer estático (`VINE_API_TOKEN`).

Manuales añade `manuales_admin` (escritura) y `manuales_invitado` (solo lectura). `manuales_admin` se asigna a `propietario` por el script de realm; `manuales_invitado` se crea pero queda sin asignar (delegable desde Panel). `familia` e `invitado` no tienen acceso. En el AppLauncher la entrada es `roles: ['admin', 'manuales_admin', 'manuales_invitado']`. Quien no tiene cuenta solo ve un manual mediante un enlace público revocable (`/manuales/p/<token>`), sin Keycloak.

Coches añade `coches_admin` (gestión completa) y `coches_invitado` (solo lectura). `coches_admin` se asigna a `propietario` por el script de realm; `coches_invitado` se crea pero queda sin asignar (delegable desde Panel). `familia` e `invitado` no tienen acceso. En el AppLauncher la entrada es `roles: ['admin', 'coches_admin', 'coches_invitado']`.

Radioaficionado añade `radioaficionado_admin` (tests y administración del banco) y `radioaficionado_invitado` (tests con su propio progreso, sin administrar). `radioaficionado_admin` se asigna a `propietario` por el script de realm; `radioaficionado_invitado` se crea pero queda sin asignar (delegable desde Panel). `familia` e `invitado` no tienen acceso. En el AppLauncher la entrada es `roles: ['admin', 'radioaficionado_admin', 'radioaficionado_invitado']`.

Ytdl y Paraísos no aparecen en esta tabla porque son públicas: no requieren
ningún rol ni sesión iniciada, a diferencia del resto de subapps. Gastos, Panel,
Ofertas, Ruta, Pisos, Locales, Semáforos, Trader, Fútbol, Tenis y Calendario solo son accesibles para `admin` (uso exclusivo del
propietario) — `familia` e `invitado` no las ven en el AppLauncher ni pueden
llamar a su API. Juegos y Finanzas son la excepción a ese último punto: Juegos es
utilizable por los tres roles por igual (ver sección "Juegos" arriba) y Finanzas
por `admin` e `invitado` (ver sección "Finanzas" arriba) — `familia` no tiene
acceso a Finanzas. Reparto añade un matiz más: es accesible para `admin` y, además,
delegable vía `reparto_admin` (gestión completa) y `reparto_invitado` (solo
consulta) — sin necesitar acceso `admin` global, igual que ya ocurría con
Paraísos y MapaCYD.

Los roles `paraisos_admin`, `mapacyd_admin`, `reparto_admin` y `mensajeria_admin`
son roles delegados: permiten gestionar una subapp concreta sin tener acceso
`admin` global. Un usuario con `paraisos_admin` puede crear, editar y borrar
spots en Paraísos; con `mapacyd_admin` puede gestionar zonas y horarios en
MapaCYD; con `reparto_admin` puede crear y administrar grupos de gasto
compartido en Reparto; con `mensajeria_admin` puede enviar mensajes de prueba
en Mensajería. Los cuatro se asignan automáticamente al usuario `propietario`
por el script de realm.

`mapacyd_invitado`, `reparto_invitado` y `mensajeria_invitado` son roles
delegados de solo lectura (consulta sin poder gestionar) — `mapacyd_invitado`
fue el primer caso real de la convención `<app>_invitado` (documentada en
memoria pero no aplicada a ninguna subapp hasta entonces); `reparto_invitado`
fue el segundo y `mensajeria_invitado` el tercero. A diferencia de los roles
`_admin`, ninguno de los tres se asigna automáticamente a `propietario` —
los tres se crean en el realm pero quedan sin asignar, delegables manualmente
desde Panel cuando haga falta.

El usuario por defecto se llama `propietario` y tiene roles `admin`, `paraisos_admin`, `mapacyd_admin`, `reparto_admin`, `mensajeria_admin`, `tenis_admin`, `descargas_admin`, `viajes_admin`, `vine_admin`, `manuales_admin`, `coches_admin` y `radioaficionado_admin`.

## Keycloak — configuración y despliegue

### Archivos de realm
- `infra/keycloak/realm-export.json` → usado en local (ports 4200/5173/5174/5175)
- `infra/keycloak/realm-export.prod.json` → usado en producción

El realm se importa SOLO la primera vez que Keycloak arranca (flag `--import-realm`).
Si Keycloak ya está corriendo y hay cambios en el realm, usar:

```bash
bash scripts/keycloak-update-realm.sh [host] [admin_user] [admin_password]
```

Ejemplos:
```bash
# Local
bash scripts/keycloak-update-realm.sh

# Producción (desde el VPS o con acceso directo)
bash scripts/keycloak-update-realm.sh http://localhost:8080 admin <password_del_env>
```

### DEPLOY_NOTES.md
El archivo `DEPLOY_NOTES.md` en la raíz del proyecto puede contener instrucciones
específicas para el despliegue actual. Siempre leerlo antes de desplegar y borrar
su contenido tras aplicar las instrucciones (dejar el archivo vacío).

## Puertos locales
| App                | Frontend | Backend |
|--------------------|----------|---------|
| Calendario         | :4200    | :8081   |
| Panel              | :5174    | :3002   |
| Storage            | :5173    | :3001   |
| MapaCYD            | :5175    | :3003   |
| Ytdl               | :5176    | :3004   |
| Gastos             | :5177    | :3005   |
| Ofertas            | :5178    | :3006   |
| Paraísos           | :5179    | :3007   |
| Juegos             | :5180    | :3008   |
| Watchlist          | :5181    | :3009   |
| Reparto            | :5182    | :3010   |
| Trader             | :5183    | :3011   |
| Ruta               | :5183    | :3011   |
| Pisos              | :5184    | :3012   |
| Locales            | :5185    | :3013   |
| Fútbol (repo externo, stack propio) | :5186 | :8000 |
| Finanzas           | :5187    | :3014   |
| Tenis (repo externo, stack propio) | :5189 | :8000 |
| Mensajería         | :5188    | :3015   |
| Descargas          | :5190    | :3016   |
| Viajes             | :5192    | :3030   |
| Semáforos          | :5191    | :3017   |
| Vine Reseñas       | :5193    | :3018   |
| Simuladores        | :5194    | —       |
| Manuales           | :5196    | :3019   |
| Coches             | :5197    | :3020   |
| Radioaficionado    | :5198    | :3021   |
| Keycloak           | :8080    | —       |
| PostgreSQL (cal)   | :5433    | —       |
| PostgreSQL (mapacyd)| :5434   | —       |
| PostgreSQL (gastos) | :5435  | —       |
| PostgreSQL (ofertas)| :5436  | —       |
| PostgreSQL (paraisos)| :5437 | —       |
| PostgreSQL (watchlist)| :5438| —       |
| PostgreSQL (reparto)| :5439  | —       |
| PostgreSQL (ruta)  | :5440   | —       |
| PostgreSQL (pisos) | :5441   | —       |
| PostgreSQL (locales)| :5442  | —       |
| PostgreSQL (finanzas)| :5443 | —       |
| PostgreSQL (mensajeria)| :5444 | —     |
| PostgreSQL (viajes)| :5446   | —       |
| PostgreSQL (semaforos)| :5445 | —      |
| PostgreSQL (vine-resenas)| :5447 | —   |
| PostgreSQL (manuales)| :5448  | —       |
| PostgreSQL (coches)| :5449   | —       |
| PostgreSQL (radioaficionado)| :5450 | — |

## Deuda técnica conocida

- **Sin tests**: Panel (backend) tiene vitest desde el dashboard de uso de APIs (`subappUsage.ts`, `routes/usage.ts`) pero el resto del backend (`users.ts`, `me.ts`, `keycloakAdmin.ts`) y todo el frontend siguen sin cobertura; mapacyd (backend y frontend) sigue sin ningún test, pese a tener pipelines de CI. Storage sí los tiene desde el fix del 413 (vitest en backend: permisos, tipos MIME, subidas troceadas y alineación del tope de subida con los dos nginx; y en frontend: paginación de la rejilla y el cliente de subida reanudable). Calendario sí los tiene (JUnit/Mockito/TestContainers en backend, specs de Angular en frontend). Ytdl backend sí tiene tests (vitest: allowlist de URL, validación de formato, guard de rol) — se añadieron desde el principio al ser una feature nueva; su frontend, igual que el resto, no tiene. Se acepta como deuda existente — cualquier cambio grande o feature nueva en Panel/Storage/mapacyd/Ytdl SÍ debería incluir tests a partir de ahora.
- **JWT middleware duplicado**: `verifyJwt`/`authMiddleware` está copiado casi idéntico en `panel/backend`, `storage/backend`, `mapacyd/backend`, `ytdl/backend` y `watchlist/backend` — no hay paquete compartido. No se toca en esta auditoría, solo se deja constancia.
- **Menú de apps (launcher) — RESUELTO, ya no está duplicado (2026-11-19)**: las 21 copias internas de `AppLauncher` (20 React + la de Angular) y la de `crypto-trader` se sustituyeron por un único web component, ver la sección "Launcher compartido" más abajo. Los repos externos `football-predictor` (PR #22) y `tennis-predictor` (PR #4) también se migraron el 2026-11-20; ya no queda ninguna copia. Ojo: esos dos repos solo despliegan a mano (`deploy.yml` por workflow_dispatch), así que producción no refleja el cambio hasta lanzarlo. Para cualquier frontend nuevo fuera del monorepo basta copiar `BunkerLauncher.tsx` de cualquier subapp React y el proxy `/launcher` de su `vite.config.ts`.

## Launcher compartido (`launcher/`) — el menú de 9 puntitos

### Qué es
Un único web component, `<bunker-launcher>` (`launcher/public/launcher.js`, JS plano sin build, Shadow DOM), y un único registro de apps, `launcher/public/apps.json`. La plataforma los sirve una sola vez en `/launcher/launcher.js` y `/launcher/apps.json` (mismo dominio para todas las subapps, `trader` incluido, así que no hace falta CORS). Shadow DOM con sus propios tokens de color: el CSS de la subapp no entra ni sale (por eso en `trader` ya no sale transparente — su copia usaba `--bg-primary`, que esa app nunca definía).

### Regla obligatoria al añadir o quitar una subapp
**Solo se edita `launcher/public/apps.json`** (`id`, `name`, `path`, `devUrl`, `color`, `roles`, `icon` = el interior de un `<svg viewBox="0 0 24 24">` con trazo blanco). El orden del array es el orden del menú. `roles: null` = pública (visible incluso sin sesión, como ytdl/paraisos); si no, visible si el usuario tiene alguno de esos roles de realm. Los tests (`launcher/test/apps.test.js`) validan el esquema, ids/paths únicos y que el icono solo tenga formas SVG (se inyecta con `innerHTML`). Al mergear a `main`, `launcher-ci.yml` lo despliega y el cambio aparece en todas las subapps sin redesplegar ninguna.

### Cómo lo usa cada subapp
- **React** (20 subapps + `crypto-trader`): `src/components/BunkerLauncher.tsx`, un adaptador fino que inyecta el `<script>` una vez, lee los roles de `keycloak.tokenParsed` y pinta `<bunker-launcher roles="...">` (con el tipado JSX del custom element). No lleva lista de apps ni CSS. Props: `placement="up"` (storage, botón al fondo de la sidebar), `align="start"` y `variant="floating"` (mapacyd, botón flotante sobre el mapa).
- **Angular** (`calendario-frontend`): `<script src="/launcher/launcher.js">` en `src/index.html`, `CUSTOM_ELEMENTS_SCHEMA` en `Navbar` y `[attr.roles]`.
- Tema: sigue `data-theme` de `<html>` (la convención claro/oscuro de todas las subapps) y, si no hay, `prefers-color-scheme`. App actual resaltada por la ruta (el path más largo que encaja; `current="id"` lo fuerza). Se cierra con clic fuera, Escape o al elegir app; flechas para moverse; se recoloca si se sale del viewport. Para retocar el botón desde fuera: `bunker-launcher::part(button)` (gastos lo agranda a 44 px).
- Si `/launcher/` no responde, el botón simplemente no aparece (el elemento queda sin definir): ninguna subapp se rompe.

### Local
`launcher/scripts/dev-server.mjs` (sin dependencias) sirve `public/` en `http://localhost:5195/launcher/`; cada `vite.config.ts` y el `proxy.conf.json` de Angular proxean `/launcher` ahí. `start-local.sh`/`start-local.ps1` lo arrancan. A mano: `cd launcher && npm run dev`.

### Despliegue
Imagen `ghcr.io/manuhddev/launcher` (nginx que sirve los dos ficheros con `Cache-Control: no-cache`, revalida por ETag), contenedor `launcher` en `calendario-net`, compose en `/home/manu/launcher`. El bloque `location /launcher/` está en `nginx/calendario.conf`; lo publica y recarga el job `Deploy · VPS` de `ci.yml` en cada push a `main` (verificado 2026-11-19: ese job copia `calendario.conf` sobre el fichero del servidor, así que el aviso "in situ" de la sección Trader ya no describe lo que pasa hoy).
