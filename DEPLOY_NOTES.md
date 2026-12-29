# DEPLOY_NOTES — Instrucciones para el despliegue actual

> **IMPORTANTE para Claude Code:** Lee estas instrucciones, ejecútalas durante el despliegue
> y **borra el contenido de este archivo** cuando termines (deja solo este bloque de cabecera vacío).
> Así evitamos que instrucciones antiguas se mezclen con futuros despliegues.

## Gastos — migración manual para el estado `previsto` (gasto previsto)

Añade un tercer `estado` a `gasto` (`previsto`, junto a `pendiente_revision` y
`confirmado`) y hace que `fecha` sea opcional en la tabla — un gasto previsto
tiene importe conocido pero fecha aún por confirmar. **Es aditiva y
reversible: no borra ningún dato, las filas existentes no se tocan.** Debe
aplicarse ANTES de desplegar el nuevo backend: el backend antiguo nunca
escribe `previsto` ni una `fecha` nula, así que ejecutar la migración antes no
rompe nada; desplegar el backend nuevo antes de la migración sí rompe — el
`INSERT`/`UPDATE` con `estado='previsto'` fallaría contra el `CHECK`
constraint viejo, y una `fecha` nula contra el `NOT NULL` viejo.

### 1. Confirmar el nombre real del constraint

Postgres lo autonombra al crear la tabla — no asumir `gasto_estado_check`,
comprobarlo primero:

```bash
docker exec gastos-db psql -U gastos -d gastos -c "\d gasto"
```

Busca en la salida la línea `Check constraints:` bajo la columna `estado` y
anota el nombre exacto que aparece entre comillas (algo del estilo
`gasto_estado_check`, pero puede diferir si la tabla se creó o se migró de
otra forma).

### 2. Aplicar la migración

Sustituye `<nombre_constraint>` por el nombre confirmado en el paso 1:

```bash
docker exec gastos-db psql -U gastos -d gastos -c "
  ALTER TABLE gasto DROP CONSTRAINT <nombre_constraint>;
  ALTER TABLE gasto ADD CONSTRAINT <nombre_constraint>
    CHECK (estado IN ('pendiente_revision', 'confirmado', 'previsto'));
  ALTER TABLE gasto ALTER COLUMN fecha DROP NOT NULL;
"
```

Comprobación:

```bash
docker exec gastos-db psql -U gastos -d gastos -c "\d gasto"
```

`estado` debe admitir ahora `previsto` en su `CHECK` y `fecha` debe aparecer
sin `not null` en la salida.

### 3. Desplegar el backend nuevo

Una vez aplicada la migración, el deploy normal de `gastos-backend` (vía CI)
ya puede seguir su curso.

## `locales` — fases 5, 6 y 9 (rastreadores de portales + planificador + frontend)

La subapp pasa de "solo backend de consulta" a **rastreador completo con
frontend**. Novedades de este despliegue frente al anterior:

- Nuevo contenedor `locales-frontend` (imagen `ghcr.io/manuhddev/locales-frontend`).
- Nuevo bloque `location /locales/` en nginx — **se aplica IN SITU** (el fichero
  del servidor ha divergido del repo).
- El AppLauncher ya trae la entrada `locales` en las 14 imágenes de frontend —
  se propaga solo al redesplegar cada subapp; no hay que tocar nada a mano.
- El planificador arranca dentro de `locales-backend`: en cuanto haya una
  búsqueda guardada y `scraper_state.running = true`, rastrea cada 15 min.

### 1. `/home/manu/locales/.env` en el VPS

Si ya existe de un despliegue anterior, solo revisa que estén las de Telegram.
Si es la primera vez:

```bash
mkdir -p /home/manu/locales
cat > /home/manu/locales/.env <<'EOF'
LOCALES_DB_NAME=locales
LOCALES_DB_USER=locales
LOCALES_DB_PASSWORD=<openssl rand -hex 24>

# Misma clave que ya usan paraisos y ruta.
ORS_API_KEY=<tu clave de openrouteservice.org>

# Bot propio, distinto del de pisos y del de gastos (paso 4).
TELEGRAM_BOT_TOKEN=
TELEGRAM_OWNER_CHAT_ID=
EOF
chmod 600 /home/manu/locales/.env
```

### 2. Desplegar (lo hace el workflow `locales-ci.yml` al mergear a `main`)

Construye backend + frontend, sube ambas imágenes a GHCR, copia
`docker-compose.prod.yml` + `init.sql` al VPS y levanta `locales-db` +
`locales-backend` + `locales-frontend`.

`init.sql` es idempotente: en un despliegue sobre una BD ya existente añade las
columnas `busqueda.habilitada` / `busqueda.notificar` y cambia la clave única de
`anuncio` a `(busqueda_id, portal, portal_id)` sin perder datos.

Comprobación:

```bash
curl -s localhost:3013/locales/api/health
docker logs locales-backend --tail 40   # motor de rutas + aviso de padrón + "planificador arrancado"
docker compose -f /home/manu/locales/docker-compose.prod.yml ps
```

### 3. nginx — aplicar el bloque IN SITU

El fichero del servidor es `/home/manu/nginx-shared/conf.d/elbunkerdelingeniero.conf`
(ha divergido del repo — **no copiar `nginx/calendario.conf` encima**). Añadir,
junto a los otros bloques de subapp, el contenido del bloque `location /locales/`
que está en `nginx/calendario.conf` de este repo (proxy a `http://locales-frontend:80`,
`proxy_read_timeout 180s`). Después:

```bash
docker exec <contenedor-nginx> nginx -t && docker exec <contenedor-nginx> nginx -s reload
```

Verifica que `https://elbunkerdelingeniero.duckdns.org/locales/` carga y pide login.

### 4. Bot de Telegram (opcional pero recomendado)

1. [@BotFather](https://t.me/BotFather) → `/newbot` → guarda el token.
2. Escríbele algo al bot.
3. Abre `https://api.telegram.org/bot<TOKEN>/getUpdates` y lee `message.chat.id`.
4. Mete `TELEGRAM_BOT_TOKEN` y `TELEGRAM_OWNER_CHAT_ID` en el `.env` y
   `docker compose -f docker-compose.prod.yml up -d locales-backend`.

Sin esas variables la app y el rastreador funcionan igual, solo sin avisos.

### 5. IMPORTAR EL PADRÓN (imprescindible, y no lo hace el workflow)

**Hasta hacerlo, todo veredicto es "sin datos"** y el planificador no marcará
ningún anuncio como viable. La imagen de producción solo lleva `dist`:

```bash
docker exec -it locales-backend node dist/padron/cli.js madrid
# comprueba la salida, luego el resto:
docker exec -it locales-backend node dist/padron/cli.js andalucia valenciana baleares canarias murcia cataluna galicia
# o de una vez (tarda, sale a Overpass comunidad por comunidad):
docker exec -it locales-backend node dist/padron/cli.js todas
```

Qué mirar: `farmacias: 0` en una comunidad → Overpass saturado, reintenta luego
(el importador no borra nada al fallar). Error de `Oficial Madrid` con "No se
reconocen las columnas" + la cabecera real → tocar el objeto `ALIAS` en
`locales/backend/src/padron/oficial/madrid.ts` (importador escrito sin ver el
CSV real; es el fallo más probable).

### 6. SMOKE de los portales (los parsers NO están verificados contra el portal real)

Los 10 rastreadores están escritos desde el patrón de `pisos` sin salida a
internet en el entorno de desarrollo. La primera pasada con red real dirá cuáles
aciertan:

```bash
docker exec -it locales-backend node dist/smoke.js locales "Madrid"
docker exec -it locales-backend node dist/smoke.js farmacias "Madrid"
```

Mira la **cobertura por campo** (`📊 precio X/N · superficie X/N · …`). Un portal
que devuelve 0 anuncios o todo a `null` necesita un ajuste de selectores en su
`portales/<portal>.ts` (bloque `─────`). Es esperable en varios: anótalos y se
ajustan en un follow-up, no bloquean el resto.

### 7. Probar de punta a punta

1. Entra en `/locales/`, crea una búsqueda de tipo `local` (zona "Madrid",
   portales fotocasa + pisoscom) y otra de tipo `farmacia`.
2. "Rastrear ahora" en cada una → mira `encontrados` / `guardados` / `fallos`.
3. El feed de Anuncios debe mostrar el semáforo y los metros a la farmacia.
4. Pestaña "Comprobar": `Gran Vía 1, Madrid` → veredicto + mapa.
5. Desde el móvil, al bot: comparte una ubicación o `/comprobar Gran Vía 1, Madrid`.

### Lo que NO hay que hacer

- **No tocar Keycloak.** `locales` no añade ningún rol: solo `admin`.
- **No levantar `locales-valhalla`.** Perfil `valhalla`, apagado a propósito
  (~1 h de teselas, varios GB). Con ORS funciona desde el minuto uno.
- **No copiar `nginx/calendario.conf` al servidor.** Solo el bloque, a mano.

---

## `semaforos` — alta de la subapp (nueva, admin-only)

Mapa de semáforos con color estimado y cuenta atrás. Los semáforos salen de
OpenStreetMap; los tiempos los anota el propietario. **No toca Keycloak** (sin rol
nuevo) **ni los datos de ninguna otra subapp.** Backend `:3017`, BD propia
`semaforos-db`, imágenes `ghcr.io/manuhddev/semaforos-{backend,frontend}`.

### 1. Mergear a `main`

`semaforos-ci.yml` construye y publica las imágenes. **El paso de despliegue sale
en verde con un aviso** ("no hay /home/manu/semaforos/.env") la primera vez: es lo
esperado, todavía no hay `.env`.

### 2. Provisionar (una sola vez): GitHub → Actions → "Semaforos · Provisionar VPS" → Run workflow

Sin secretos nuevos. Escribe `/home/manu/semaforos/.env` (genera la contraseña de
la BD solo si no había una), levanta `semaforos-db`, `semaforos-backend` y
`semaforos-frontend`, espera al health-check e **importa Cáceres** (campo
`ciudad`, vacío = no importar). Es idempotente.

Comprobación (por SSH, opcional):

```bash
curl -s localhost:3017/semaforos/api/health   # solo si se publica el puerto; si no, desde el contenedor:
docker exec semaforos-backend node -e "require('http').get('http://localhost:3017/semaforos/api/health', r => console.log(r.statusCode))"
docker logs semaforos-backend --tail 40
docker compose -f /home/manu/semaforos/docker-compose.prod.yml ps
```

### 3. nginx — aplicar el bloque IN SITU

Igual que `locales`: el fichero del servidor es
`/home/manu/nginx-shared/conf.d/elbunkerdelingeniero.conf` (ha divergido del repo —
**no copiar `nginx/calendario.conf` encima**). Añadir, junto a los otros bloques de
subapp, el bloque `location /semaforos/` que está en `nginx/calendario.conf`
(proxy a `http://semaforos-frontend:80`, `proxy_read_timeout 180s`). Después:

```bash
docker exec <contenedor-nginx> nginx -t && docker exec <contenedor-nginx> nginx -s reload
```

Verifica que `https://elbunkerdelingeniero.duckdns.org/semaforos/` carga y pide login.

### 4. La primera importación NO está verificada contra Overpass real

El parser se probó con un fixture sintético; desde el entorno de desarrollo no hubo
acceso a Overpass. Tras provisionar, mira el resultado:

```bash
docker logs semaforos-backend --tail 40
```

y abre el mapa: deberían verse cruces de Cáceres con 2-4 accesos cada uno. Si la
importación falló (nombre que no coincide con el municipio en OSM, Overpass caído o
cambio de formato), la app ya está levantada: reintenta desde la barra "Importar
ciudad" de la interfaz, o relanza el workflow.

### 5. Copias externas del AppLauncher (pendiente)

`semaforos` está ya en las 18 copias internas. Siguen sin él las 3 externas
(`crypto-trader`, `football-predictor`, `tennis-predictor`), que además ya iban por
detrás (les falta también `descargas`). Se actualizan aparte.

### Lo que NO hay que hacer

- No copiar `nginx/calendario.conf` encima del fichero del servidor.
- No regenerar la contraseña de `semaforos-db` si la base ya existe: el workflow ya
  la conserva; hacerlo a mano dejaría la BD inaccesible.

## `vine-resenas` — nueva subapp (reseñas de Amazon Vine)

Subapp nueva: backend Fastify + PostgreSQL + frontend estático. Contenedores
`vine-resenas-db`, `vine-resenas-backend` (puerto 3018 solo dentro de `calendario-net`, sin publicar en el host) y `vine-resenas-frontend`
(imágenes `ghcr.io/manuhddev/vine-resenas-backend|frontend`), en la red externa
`calendario-net`. UI en `/vine-resenas/`, API en `/vine-resenas/api` (rutas `/ui`
con JWT de Keycloak y rutas `/v1` con token bearer para Claude).

- El AppLauncher ya trae la entrada `vine-resenas` en las copias internas (React +
  Angular) — se propaga solo al redesplegar cada subapp. Siguen sin ella las copias
  externas (`crypto-trader`, `football-predictor`, `tennis-predictor`).
- Roles nuevos de realm: `vine_admin` y `vine_invitado` (solo lectura). Solo
  `vine_admin` se asigna a `propietario`.

### 1. `/home/manu/vine-resenas/.env` en el VPS

Primer despliegue: el workflow solo copia `docker-compose.prod.yml` + `init.sql`,
el `.env` hay que crearlo a mano (sin él `docker compose` falla con "falta VINE_...").

```bash
mkdir -p /home/manu/vine-resenas
cat > /home/manu/vine-resenas/.env <<EOF2
VINE_RESENAS_DB_NAME=vine_resenas
VINE_RESENAS_DB_USER=vine_resenas
VINE_RESENAS_DB_PASSWORD=$(openssl rand -hex 24)

# Token bearer de la API de Claude (/vine-resenas/api/v1). Sin él, el compose no arranca.
VINE_API_TOKEN=$(openssl rand -hex 32)

# Solo los usa POST /v1/products/sync (bot de Vine). Por defecto
# VINE_BOT_URL=http://vine-bot:8092; con VINE_BOT_TOKEN vacío el sync responde 503
# (no hay fallback a VINE_API_TOKEN).
# VINE_BOT_URL=
# VINE_BOT_TOKEN=
EOF2
chmod 600 /home/manu/vine-resenas/.env
```

Guarda el valor de `VINE_API_TOKEN` (`grep VINE_API_TOKEN /home/manu/vine-resenas/.env`)
para configurarlo en Claude. No lo pegues en chats ni en el repo.

### 2. Roles de Keycloak

Ejecutar `bash scripts/keycloak-update-realm.sh` contra producción: crea
`vine_admin` / `vine_invitado` y asigna `vine_admin` a `propietario` (ojo con los
gotchas habituales: CRLF en el script, `node` fuera del PATH de SSH y el puerto de
Keycloak sin publicar). Hasta entonces el usuario necesita cerrar sesión y volver a
entrar para que el token incluya el rol.

### 3. Desplegar (lo hace el workflow `vine-resenas-ci.yml` al mergear a `main`)

Construye backend + frontend, sube las imágenes a GHCR, copia
`docker-compose.prod.yml` + `init.sql` al VPS y levanta `vine-resenas-db` +
`vine-resenas-backend` + `vine-resenas-frontend`.

```bash
# el backend no publica puerto en el host: comprobar desde el contenedor
docker exec vine-resenas-backend node -e "require('http').get('http://localhost:3018/vine-resenas/api/health', r => console.log(r.statusCode))"
docker compose -f /home/manu/vine-resenas/docker-compose.prod.yml ps
docker logs vine-resenas-backend --tail 40
```

### 4. nginx — aplicar el bloque IN SITU

El fichero del servidor es `/home/manu/nginx-shared/conf.d/elbunkerdelingeniero.conf`
(ha divergido del repo — **no copiar `nginx/calendario.conf` encima**). Añadir,
junto a los otros bloques de subapp, el bloque `location /vine-resenas/` de
`nginx/calendario.conf` (proxy a `http://vine-resenas-frontend:80`,
`client_max_body_size 250m`, `proxy_request_buffering off`, timeouts de 600s).
El límite de 250m es necesario: se suben vídeos de hasta 200 MB y el `20M` global
los rechazaría con 413. Después:

```bash
docker exec <contenedor-nginx> nginx -t && docker exec <contenedor-nginx> nginx -s reload
```

Verifica que `https://elbunkerdelingeniero.duckdns.org/vine-resenas/` carga y pide login.

### 5. Copias de seguridad

Los datos viven en dos volúmenes con nombre: `vine_resenas_pgdata` (PostgreSQL) y
`vine_resenas_data` (fotos y vídeos, montado en `/data` del backend como
`<DATA_DIR>/media/<ASIN>/<fichero>`). Hay que incluir **ambos** en las copias; con
solo la BD se pierden los ficheros multimedia.

### Lo que NO hay que hacer

- No copiar `nginx/calendario.conf` encima del fichero del servidor.
- No regenerar `VINE_RESENAS_DB_PASSWORD` si la base ya existe: la BD quedaría
  inaccesible.

## Launcher compartido (`/launcher/`) — menú de apps único

Sustituye las copias de `AppLauncher` de todas las subapps por `<bunker-launcher>`
servido en `/launcher/`. **Orden importante: el launcher y el bloque nginx deben
estar en pie ANTES de que llegue a producción la primera subapp migrada**; si no,
esa subapp se queda sin botón de apps (no se rompe nada más) hasta que lo estén.

### 1. Desplegar el contenedor (lo hace `launcher-ci.yml` al mergear a `main`)

Construye `ghcr.io/manuhddev/launcher`, copia `launcher/infra/docker-compose.prod.yml`
a `/home/manu/launcher` y levanta el contenedor `launcher` en `calendario-net`.
Primera vez: el paquete GHCR nuevo puede nacer privado; si el `pull` falla con
`denied`, darle acceso igual que al resto de imágenes. Comprobación:

```bash
docker exec <contenedor-nginx> wget -qO- http://launcher/launcher/apps.json | head -c 200
```

### 2. nginx — lo aplica `ci.yml` (Calendario) al mergear

El bloque `location /launcher/` está en `nginx/calendario.conf`. El job
`Deploy · VPS` de `ci.yml` copia ese fichero sobre
`/home/manu/nginx-shared/conf.d/elbunkerdelingeniero.conf` y recarga nginx en
cada push a `main` (comprobado en la ejecución 44621522149 del 2026-11-19: copia,
`nginx -t` OK y reload). Ojo: eso contradice el aviso "aplicar in situ" de otras
secciones — hoy el fichero del repo es el que manda en el servidor. El bloque usa
`proxy_pass` con variable + `resolver`, así que `nginx -t` pasa aunque el
contenedor `launcher` aún no exista (daría 502 hasta que lo esté). Comprobación:

```bash
curl -sI https://elbunkerdelingeniero.duckdns.org/launcher/launcher.js   # 200, Cache-Control: no-cache
curl -s  https://elbunkerdelingeniero.duckdns.org/launcher/apps.json | head -c 200
```

### 3. Subapps

Cada subapp coge el launcher nuevo al redesplegarse (sus workflows se disparan
solos al mergear, porque el cambio toca `<subapp>/**`). Calendario (Angular) va por
`ci.yml`. `crypto-trader` va en su propio repo/rama (`feature/unified-launcher`) y
se despliega a mano con `./scripts/deploy.sh`.

### 4. Verificar

Abrir 2-3 subapps (p. ej. `/panel/`, `/storage/`, `/trader/`) en claro y oscuro: el
panel debe verse igual en todas, opaco, con la app actual resaltada.

## `manuales` — nueva subapp (manuales con editor tipo Word y enlaces públicos)

Subapp nueva: backend Fastify + PostgreSQL + frontend estático. Contenedores
`manuales-db`, `manuales-backend` (puerto 3019 solo dentro de `calendario-net`) y
`manuales-frontend` (imágenes `ghcr.io/manuhddev/manuales-backend|frontend`). UI en
`/manuales/`, página pública de solo lectura en `/manuales/p/<token>`.

### 1. `/home/manu/manuales/.env` en el VPS (ANTES del primer merge)

El workflow solo copia `docker-compose.prod.yml` + `init.sql`; sin `.env` el
`docker compose up` falla con "falta MANUALES_...".

```bash
mkdir -p /home/manu/manuales
cat > /home/manu/manuales/.env <<EOF2
MANUALES_DB_NAME=manuales
MANUALES_DB_USER=manuales
MANUALES_DB_PASSWORD=$(openssl rand -hex 24)
EOF2
chmod 600 /home/manu/manuales/.env
```

### 2. Roles de Keycloak

Ejecutar `bash scripts/keycloak-update-realm.sh` contra producción: crea
`manuales_admin` / `manuales_invitado` y asigna `manuales_admin` a `propietario`
(gotchas habituales: CRLF en el script, `node` fuera del PATH de SSH, puerto de
Keycloak sin publicar). Después cerrar sesión y volver a entrar para que el token
lleve el rol. Sin el rol, la app muestra "Acceso denegado" (el launcher tampoco la
enseña salvo a `admin`).

### 3. Desplegar (lo hace `manuales-ci.yml` al mergear a `main`)

Primera vez: los paquetes GHCR nuevos pueden nacer privados; si el `pull` falla con
`denied`, darles acceso igual que al resto. Comprobación:

```bash
docker exec manuales-backend node -e "require('http').get('http://localhost:3019/manuales/api/health', r => console.log(r.statusCode))"
docker compose -f /home/manu/manuales/docker-compose.prod.yml ps
```

### 4. nginx y launcher

El bloque `location /manuales/` de `nginx/calendario.conf` lo publica el job
`Deploy · VPS` de `ci.yml` en el mismo merge (no copiar el fichero a mano). La
entrada del menú la despliega `launcher-ci.yml`. Verificar: crear un manual, generar
un enlace, abrirlo en una ventana privada (sin sesión), revocarlo y comprobar que
pasa a "Este enlace no existe o ha sido revocado".

- Respaldar los volúmenes `manuales_pgdata` y `manuales_data`.
- No regenerar `MANUALES_DB_PASSWORD` si la base ya existe.

## `coches` — nueva subapp (mantenimiento de los coches)

Subapp nueva: backend Fastify + PostgreSQL + frontend estático. Contenedores `coches-db`,
`coches-backend` (puerto 3020 solo dentro de `calendario-net`) y `coches-frontend`
(imágenes `ghcr.io/manuhddev/coches-backend|frontend`). UI en `/coches/`.

### 1. `/home/manu/coches/.env` en el VPS (ANTES del primer merge)

El workflow solo copia `docker-compose.prod.yml` + `init.sql`; sin `.env` el
`docker compose up` falla con "falta COCHES_...".

```bash
mkdir -p /home/manu/coches
cat > /home/manu/coches/.env <<EOF2
COCHES_DB_NAME=coches
COCHES_DB_USER=coches
COCHES_DB_PASSWORD=$(openssl rand -hex 24)
EOF2
chmod 600 /home/manu/coches/.env
```

No regenerar `COCHES_DB_PASSWORD` si la base ya existe.

### 2. Roles de Keycloak

Ejecutar `bash scripts/keycloak-update-realm.sh` contra producción: crea `coches_admin` /
`coches_invitado` y asigna `coches_admin` a `propietario`. Quien ya sea `admin` puede usar
la app sin este paso.

### 3. Desplegar (lo hace `coches-ci.yml` al mergear a `main`)

Primera vez: los paquetes GHCR nuevos pueden nacer privados; si el `pull` falla con
`denied`, darles acceso igual que al resto. Comprobación:

```bash
docker exec coches-backend node -e "require('http').get('http://localhost:3020/coches/api/health', r => console.log(r.statusCode))"
docker compose -f /home/manu/coches/docker-compose.prod.yml ps
```

El bloque `location /coches/` de nginx lo publica `ci.yml` y la entrada del menú
`launcher-ci.yml`, ambos en el mismo merge. Respaldar el volumen `coches_pgdata`.

## `radioaficionado` — nueva subapp (tests para el examen de radioaficionado)

Subapp nueva: backend Fastify + PostgreSQL + frontend estático. Contenedores `radioaficionado-db`,
`radioaficionado-backend` (puerto 3021 solo dentro de `calendario-net`) y `radioaficionado-frontend`
(imágenes `ghcr.io/manuhddev/radioaficionado-backend|frontend`). UI en `/radioaficionado/`.

### 1. `/home/manu/radioaficionado/.env` en el VPS (ANTES del primer merge)

El workflow solo copia `docker-compose.prod.yml` + `init.sql`; sin `.env` el
`docker compose up` falla con "falta RADIOAFICIONADO_...".

```bash
mkdir -p /home/manu/radioaficionado
cat > /home/manu/radioaficionado/.env <<EOF2
RADIOAFICIONADO_DB_NAME=radioaficionado
RADIOAFICIONADO_DB_USER=radioaficionado
RADIOAFICIONADO_DB_PASSWORD=$(openssl rand -hex 24)
EOF2
chmod 600 /home/manu/radioaficionado/.env
```

No regenerar `RADIOAFICIONADO_DB_PASSWORD` si la base ya existe.

### 2. Roles de Keycloak

Ejecutar `bash scripts/keycloak-update-realm.sh` contra producción: crea `radioaficionado_admin` /
`radioaficionado_invitado` y asigna `radioaficionado_admin` a `propietario`. Quien ya sea `admin` puede usar
la app sin este paso.

### 3. Desplegar (lo hace `radioaficionado-ci.yml` al mergear a `main`)

Primera vez: los paquetes GHCR nuevos pueden nacer privados; si el `pull` falla con
`denied`, darles acceso igual que al resto. Comprobación:

```bash
docker exec radioaficionado-backend node -e "require('http').get('http://localhost:3021/radioaficionado/api/health', r => console.log(r.statusCode))"
docker compose -f /home/manu/radioaficionado/docker-compose.prod.yml ps
```

El bloque `location /radioaficionado/` de nginx lo publica `ci.yml` y la entrada del menú
`launcher-ci.yml`, ambos en el mismo merge. Respaldar el volumen `radioaficionado_pgdata`.

### 4. Banco de preguntas

La primera vez que arranca, el backend carga `backend/src/data/preguntas.json` si la tabla
`pregunta` está vacía. Después el banco vive en la base: un cambio del JSON **no** actualiza
producción. Administración → Importar solo **añade** preguntas nuevas (hasta 2.000 por archivo);
las que ya existen se cambian editándolas en Administración. Comprobar tras el despliegue que
Administración → Resumen muestra las preguntas verificadas por tema.
