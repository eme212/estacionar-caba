# Tareas para Antigravity

Instrucciones generales (leer antes de cada tarea):

- Repo: monorepo npm workspaces. `packages/shared` (motor de reglas y tipos), `apps/api` (Fastify), `apps/web` (React 19 + Vite + Tailwind 4 + MapLibre), `api/` (funciones Vercel), `scripts/ingest-caba-data.mjs` (datos).
- Antes de empezar: `git pull`, `npm install`, `npm run ingest` (la primera vez baja ~60 MB de BA Data).
- Una tarea = una rama = un PR contra `main`. Nombre de rama: `tarea/<numero>-<slug>`.
- Validación mínima de toda tarea: `npm test` y `npm run build` sin errores. Si la tarea toca UI, además `npm run dev` y probar en `http://localhost:5173`.
- No tocar `scripts/ingest-caba-data.mjs`, `packages/shared/src/rules-engine.ts` ni `data/` salvo que la tarea lo diga. Esas partes las revisa el coordinador.
- Textos de la UI en español rioplatense.
- En la descripción del PR: qué cambió, cómo se probó, y capturas si hay UI.

---

## Tarea 1: botón "Reportar error"

Objetivo: que cualquier usuario pueda avisar cuando la app se equivoca en una cuadra.

- Crear `apps/web/src/components/ReportButton.tsx`.
- Recibe por props el `ParkingCheckResponse` actual (tipo en `@estacionar-caba/shared`).
- Al tocarlo abre en una pestaña nueva un issue prellenado del repo:
  `https://github.com/eme212/estacionar-caba/issues/new?title=...&body=...`
  (usar `encodeURIComponent`). El body incluye: lat, lng, vehículo, `query.evaluatedAtIso`, `headline`, calle y altura de `primarySide`, `primarySide.meteredSource`, y una línea "Qué viste en la calle:" vacía.
- No incluir ningún dato personal además de la ubicación consultada.
- Mostrarlo en `apps/web/src/components/StatusCards.tsx`, al final de la tarjeta de estado, como link chico y discreto ("¿Está mal? Reportalo").
- Validar: build OK; al tocarlo se abre GitHub con título y cuerpo completos.

Nota: el repo es privado, así que hoy solo vos podés crear issues. Cuando se publique la app, el coordinador decide si se pasa a formulario de Google o el repo se hace público.

## Tarea 2: mostrar cuando el parquímetro es inferido por barrio

Contexto: ahora `SideEvaluation` trae `meteredSource: 'dataset' | 'barrio' | null` y `barrio`.

- En `StatusCards.tsx`, función `sideStatusLabel` y donde se muestran los lados: si `meteredSource === 'barrio'`, agregar un badge chico "Zona medida (estimada)" con tooltip/texto: "Este barrio pasó a estacionamiento medido en 2025; confirmá con el cartel o la app oficial".
- En `apps/web/src/components/ParkingMap.tsx` (capa con filtro `isMetered`, línea ~207): no cambiar colores, solo agregar `meteredSource` a las properties de la feature si hace falta para el popup. Si requiere tocar `packages/shared/src/rules-engine.ts` (en `features`), hacerlo en el PR y avisarlo explícitamente en la descripción.
- Validar: con `npm run dev`, buscar "Juncal 1800" (Recoleta) un martes 11:00 y ver el badge; buscar "Gorriti 4800" (Palermo) y que no aparezca.

## Tarea 3: partir el bundle web

Contexto: `vite build` avisa que el JS pesa ~1,3 MB (367 KB gzip), casi todo MapLibre.

- En `apps/web/src/App.tsx`, cargar `ParkingMap` con `React.lazy` + `Suspense` (fallback: un div con el mismo alto y "Cargando mapa…").
- Validar: `npm run build` ya no muestra el aviso de chunk > 500 KB para el chunk principal, y el mapa sigue funcionando.

## Tarea 4: Vercel Web Analytics

- `npm install @vercel/analytics --workspace=apps/web`.
- En `apps/web/src/main.tsx` agregar `<Analytics />` de `@vercel/analytics/react`.
- No mandar eventos con coordenadas ni direcciones.
- Validar: build OK. (Solo mide en producción en Vercel.)

## Tarea 5: aviso legal visible

- En la primera carga (guardar en `localStorage` que ya se vio), mostrar un cartel modal corto: "Información orientativa basada en datos abiertos del GCBA. La cartelería de la calle siempre manda. No nos hacemos responsables por multas." con botón "Entendido".
- Validar: aparece una sola vez; al borrar localStorage vuelve a aparecer.

---

## Lo que NO hace Antigravity (queda en el coordinador)

- Cambios de ingesta y datasets (`scripts/ingest-caba-data.mjs`, `data/`).
- Lógica del motor de reglas (`packages/shared/src/rules-engine.ts`, `holidays.ts`), salvo lo indicado en la Tarea 2.
- Actualización automática semanal de datos (GitHub Actions + Deploy Hook de Vercel).
- Cargar feriados 2028 (el test de feriados va a fallar a partir de 2027 y avisa).
- Partir los datos en cuadrantes estáticos para sacar el backend (tarea larga).
