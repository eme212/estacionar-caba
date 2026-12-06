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

## Tarea 0 (prioridad 1): mapa moderno con OpenFreeMap

Objetivo: reemplazar el mapa raster viejo de OpenStreetMap por un mapa vectorial moderno, gratis y sin API key, y pulir lo visual del mapa.

Por qué OpenFreeMap y no Google Maps ni CARTO:
- Google Maps cobra, pide cuenta de facturación con tarjeta y obligaría a reescribir el mapa entero (hoy es MapLibre).
- CARTO ahora pide API key y tiene tope de uso comercial.
- OpenFreeMap: sin registro, sin API key, sin límite de vistas, uso comercial permitido; solo exige atribución (https://openfreemap.org). Funciona directo con MapLibre.
- Además, `tile.openstreetmap.org` (lo que se usa hoy) no está pensado para apps en producción y su política de uso puede bloquearnos.

Archivo: `apps/web/src/components/ParkingMap.tsx`. No tocar la lógica de datos ni `packages/`.

### 0.1 Cambiar el estilo base
- Borrar la constante `OSM_RASTER_STYLE` (líneas ~43-67).
- Agregar arriba:
  ```ts
  // Estilos disponibles: positron (claro), liberty (colorido), bright, dark, fiord
  const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
  ```
- En `new maplibregl.Map({...})` usar `style: MAP_STYLE_URL`.
- Elegido `positron` porque es neutro y hace resaltar los colores de estado de las cuadras; además se lee mejor al sol en el celular. `dark` también funciona (verificado) si se prefiere que combine con la UI oscura.
- Mantener el `AttributionControl` (compacto): la atribución de OpenFreeMap/OpenMapTiles/OSM viene en el estilo y es obligatoria.

### 0.2 Las cuadras coloreadas debajo de los nombres de calles
- Con un estilo vectorial, las capas que agregamos quedan encima de las etiquetas y tapan los nombres. Dentro de `map.on('load', ...)`, antes de los `addLayer`, buscar la primera capa de símbolos:
  ```ts
  const firstSymbolId = map.getStyle().layers?.find((l) => l.type === 'symbol')?.id;
  ```
  y pasar `firstSymbolId` como segundo argumento a los tres `map.addLayer(...)` (`parking-segments-glow`, `parking-segments-line`, `parking-segments-metered-dash`).
- Actualizar el comentario "Halo de fondo para resaltar la calle sobre OpenStreetMap".

### 0.3 Grosor de líneas según zoom
- En `parking-segments-line`, reemplazar `'line-width': 5.5` por una interpolación:
  `['interpolate', ['linear'], ['zoom'], 14, 2, 16, 4, 18, 8]`.
- En `parking-segments-glow`: `['interpolate', ['linear'], ['zoom'], 14, 5, 16, 9, 18, 16]`.
- En `parking-segments-metered-dash`: `['interpolate', ['linear'], ['zoom'], 14, 1, 18, 3]`.

### 0.4 Paleta de estados con mejor contraste
Usar los mismos colores en el mapa y en las tarjetas (`StatusCards.tsx`), definidos una sola vez en un archivo nuevo `apps/web/src/statusColors.ts` y exportados:
- ALLOWED: `#16a34a`
- METERED: `#7c3aed`
- CONDITIONAL: `#d97706`
- FORBIDDEN: `#dc2626`
- OUTSIDE_CABA / sin dato: `#64748b`
El `match` de `line-color` del mapa tiene que leer de ese archivo. En `StatusCards.tsx` reemplazar solo los colores de estado; el resto del tema se mantiene igual.

### 0.5 Popups seguros y prolijos
- Hoy los popups usan `setHTML` con texto que viene de los datasets (calles, direcciones, nombres de hospitales). Cambiar `addMarker` para que reciba un `HTMLElement` armado con `document.createElement` y `textContent`, y usar `Popup.setDOMContent`. Así se evita inyección de HTML.
- Darles a los popups una clase CSS (en `apps/web/src/index.css`) con: fondo blanco, `border-radius: 12px`, sombra suave, `font-size: 13px`, título en negrita y una línea de detalle en gris. Sacar los `style="color:#111;font-size:12px;"` inline.

### 0.6 Controles
- Agregar `new maplibregl.NavigationControl({ showCompass: false })` abajo a la derecha (zoom + / -).
- Opcional: un botón "centrar en mi ubicación" que haga `map.easeTo({ center: [position.lng, position.lat], zoom: 17.2 })`.

### Cómo validar
1. `npm run dev` y abrir `http://localhost:5173`.
2. Buscar "Av. Corrientes 3200": el mapa se ve vectorial (calles nítidas al hacer zoom, sin pixelado), los nombres de calles se leen arriba de las líneas de colores.
3. Buscar "Juncal 1800" un día hábil a las 11: línea violeta con punteado de parquímetro.
4. Tocar un ícono de parada de colectivo: el popup se ve con el estilo nuevo y el texto correcto.
5. Hacer zoom de 14 a 18: las líneas cambian de grosor.
6. En el celular (o con DevTools en modo móvil), comprobar que la atribución se ve y no tapa controles.
7. `npm test` y `npm run build` sin errores.
8. Adjuntar al PR capturas de antes y después.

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

## Tarea 6: layout móvil, menos ruido arriba, menos P$ amontonados

Objetivo: que en el celular el mapa ocupe la mayor parte de la pantalla y el panel sea compacto. Hoy el mapa queda en un quinto por el apilado de franjas y por una tarjeta que ocupa 38dvh siempre.

Archivos: `apps/web/src/App.tsx`, `apps/web/src/components/StatusCards.tsx`, `apps/web/src/components/ParkingMap.tsx`, `apps/web/src/index.css`. No tocar `packages/shared`, `scripts/` ni `data/`.

### 6.1 Una sola fila de botones con scroll horizontal (celular)
En `App.tsx`, los tres `div className="... flex flex-wrap ..."` del panel flotante (modo/tiempo/capas, leyenda, y presets cuando están visibles):
- Cambiar `flex flex-wrap` por `flex flex-nowrap overflow-x-auto no-scrollbar snap-x snap-mandatory max-md:pb-1` y agregar `snap-start` a cada botón.
- Agregar en `index.css` una utilidad `.no-scrollbar { scrollbar-width: none; } .no-scrollbar::-webkit-scrollbar { display: none; }`.
- En `md:` dejar que vuelva a `flex-wrap` (usar `max-md:flex-nowrap md:flex-wrap`).

### 6.2 Atajos CABA detrás de un menú
Los 5 atajos de `CABA_PRESETS` son para pruebas. En `App.tsx` reemplazar la fila por un único botón "📍 Pruebas CABA" que abre un `<details>` nativo (o un `Popover` con `useState`) con la lista. Mantener el comportamiento: al elegir uno llama a `setSimulatedPosition(p.lat, p.lng)`. Solo visible cuando ya hoy lo está (`mode === 'sim' || data?.overallStatus === 'OUTSIDE_CABA'`).

### 6.3 Tarjeta inferior colapsable
En `App.tsx` y `StatusCards.tsx`:
- Nuevo estado `const [cardExpanded, setCardExpanded] = useState(false)` en `App.tsx`, pasado como prop a `StatusCard`.
- El contenedor de la tarjeta usa `max-md:max-h-[18dvh]` cuando está colapsada y `max-md:max-h-[72dvh]` cuando está expandida. En `md:` no cambia nada.
- En `StatusCards.tsx` (variante floating), cuando `expanded === false` mostrar solo: título de estado (`headline`), una línea de resumen, y una barra de arrastre (`<div className="mx-auto w-10 h-1.5 rounded-full bg-zinc-700 mb-2" />`). Toda la barra superior de la tarjeta (incluida la barra de arrastre) es un botón que hace `onToggle()`. No uses drag gesture: tocar alterna entre colapsada y expandida.
- La variable `--card-h` de `index.css` tiene que seguir representando la altura real: setearla por JS en `App.tsx` con `document.documentElement.style.setProperty('--card-h', cardExpanded ? '72dvh' : '18dvh')` dentro de un `useEffect`.

### 6.4 Marcadores P$ solo con zoom cercano
En `ParkingMap.tsx`, el bucle que agrega los P$ (features con `status === 'METERED'`) corre siempre que cambian los segmentos. Cambiar así:
- Hacer que los P$ sean visibles solo con `map.getZoom() >= 17`. Escuchar `map.on('zoomend', redrawMetered)` y `map.on('moveend', redrawMetered)`.
- Separar los P$ en su propio array de markers (`meteredMarkersRef`), y en el redraw: si el zoom es menor a 17, `.remove()` todos; si es mayor o igual, dibujarlos. Así no se dibujan y se borran en vano.
- No cambiar las líneas coloreadas de las cuadras (siguen visibles siempre).

### 6.5 Botón "Volver a GPS Real"
Ya existe; queda arriba. Confirmar que sigue visible cuando la fila está con scroll horizontal (`snap-start`).

### Cómo validar
1. `npm run dev`, abrir DevTools, modo iPhone SE (375 x 667).
2. La barra de arriba muestra una sola fila por grupo, con scroll horizontal.
3. "📍 Pruebas CABA" abre el menú con los 5 atajos.
4. La tarjeta inferior empieza a 18 dvh. Tocar la barra la expande a 72 dvh. Tocar de nuevo colapsa.
5. En la vista del Microcentro, los íconos ⏱️ P$ no aparecen con zoom 15. Al hacer zoom a 17+ aparecen.
6. En escritorio no cambia nada: todo sigue como está.
7. `npm test` y `npm run build` OK.

## Tarea 7: panel lateral en escritorio, cajones de motos resaltados, botón de reportar siempre visible

Objetivo: en pantallas anchas el mapa queda libre y el status va en un panel lateral a la izquierda. Además, cuando el vehículo es moto se resaltan los cajones exclusivos de motos cercanos (son gratis, los de P$ no lo son). Y el botón "¿Está mal? Reportalo" también se ve en la tarjeta compacta del celular, sin tener que expandirla.

Archivos: `apps/web/src/App.tsx`, `apps/web/src/components/StatusCards.tsx`, `apps/web/src/components/ParkingMap.tsx`, `apps/web/src/index.css`. No tocar `packages/shared`, `scripts/` ni `data/`.

Nota: ya se cambió en el motor el texto de modo Moto en zona tarifada (ahora dice "Zona tarifada: las motos pagan tarifa propia (confirmá en la app oficial o en el cartel). Mirá cajones exclusivos cercanos."). Esta tarea NO toca ese texto.

### 7.1 Panel lateral en escritorio (md+)
En `App.tsx`, cuando `layoutMode === 'floating'` y la pantalla tenga `md:` o más:
- El `div` que envuelve el `StatusCard` floating pasa a estar posicionado como `md:left-3 md:top-3 md:bottom-3 md:right-auto md:w-[380px] md:max-w-[380px] md:max-h-[calc(100dvh-1.5rem)] md:rounded-2xl md:overflow-y-auto` y en celular queda como está hoy (bottom sheet).
- En `md:` el contenedor queda posicionado a la izquierda, no abajo al medio.
- Ocultar el handle de colapsar en `md:` (`md:hidden`).
- En `md:` el botón de recentrar vuelve a estar en `md:bottom-3 md:right-3`.
- El mapa tiene que recentrar el GPS dentro del área visible: en `ParkingMap.tsx`, pasar un `padding` a `map.easeTo` y `map.flyTo` que compense el panel: `padding: { left: window.innerWidth >= 768 ? 400 : 0, right: 0, top: 0, bottom: 0 }`. Aplicar el mismo padding al llamado inicial de `new maplibregl.Map({...})` (con `fitBounds` si hace falta) y al botón recentrar.

### 7.2 Cajones exclusivos de motos resaltados en modo Moto
En `ParkingMap.tsx`, los íconos 🏍️ M (bucle `if (vehicle === 'moto') { for (const mb of nearbyMotoBays) ... }`):
- En modo Moto, el badge del cajón pasa a ser más grande y con fondo cian más saturado: `bg-cyan-400 text-zinc-950 border-2 border-white text-xs font-extrabold shadow-lg px-2.5 py-1 rounded-xl` (hoy es `text-xs`). Agregarle un `ring-2 ring-cyan-200 ring-offset-1 ring-offset-zinc-900` para que se vea sobre el mapa.
- En modo Moto, si el cajón más cercano (`nearbyMotoBays[0]`) está a 250 m o menos, mostrar en la tarjeta (en `StatusCards.tsx`) una "chip" nueva verde que diga "🏍️ Cajón de motos a X m: {street}" encima del mensaje de parquímetro. Si está más lejos, no mostrarla.
- En modo Auto no cambia nada.

### 7.3 Botón "¿Está mal? Reportalo" también en la tarjeta compacta
En `StatusCards.tsx`, variante floating:
- Cuando `expanded === false`, mover una versión chica del `ReportButton` al borde superior derecho del header colapsado (al lado del horario de la derecha), con `className="text-[10px] text-white/70 underline underline-offset-2"`.
- Cuando `expanded === true`, el `ReportButton` grande sigue al final. En modo expandido NO mostrar el chico.

### Cómo validar
1. `npm run dev`, DevTools, iPhone SE: todo sigue como la Tarea 6, el botón de reportar aparece también cuando la tarjeta está colapsada.
2. iPad landscape (1180 x 820): se ve un panel a la izquierda de 380 px y el mapa a la derecha; recentrar centra el GPS en la zona del mapa, no debajo del panel.
3. Monitor 1920 x 1080: igual que iPad. La tarjeta no tapa el mapa en ningún momento.
4. En modo Moto cerca de Juncal 1800 un martes a las 11, aparece el chip "🏍️ Cajón de motos a X m" y el mensaje del motor dice "Zona tarifada: las motos pagan tarifa propia".
5. `npm test` y `npm run build` OK.


## Tarea 9: que la app instalada (PWA) se actualice sola

Objetivo: hoy, después de cada deploy, el service worker sigue sirviendo la versión vieja y hay que limpiar la caché a mano (F12 > Application > Clear site data). Hay que lograr que la app detecte la versión nueva, la active y se recargue sola (o avise con un botón), sin tocar DevTools.

Contexto: `apps/web/vite.config.ts` ya usa `VitePWA({ registerType: 'autoUpdate' })`, pero no hay código propio de registro en `apps/web/src`. Aun con autoUpdate, la pestaña abierta sigue con el JS viejo hasta recargar, y la PWA instalada casi nunca vuelve a chequear si hay un SW nuevo.

Archivos: `apps/web/vite.config.ts`, `apps/web/src/main.tsx`, un componente nuevo `apps/web/src/components/UpdateToast.tsx` y `apps/web/src/App.tsx` (solo para montarlo). No tocar `packages/shared`, `scripts/` ni `data/`.

### 9.1 Registro explícito del service worker
En `main.tsx` usar `import { registerSW } from 'virtual:pwa-register'` con:
- `immediate: true`.
- `onNeedRefresh`: avisar a la UI (ver 9.3).
- `onRegisteredSW(url, registration)`: guardar la `registration` y llamar `registration.update()` cada 30 minutos con `setInterval`, y también cada vez que la pestaña vuelve a estar visible (`document.addEventListener('visibilitychange', ...)` cuando `document.visibilityState === 'visible'`). Así la PWA instalada chequea versión nueva sin que haya que cerrarla.
- Agregar `/// <reference types="vite-plugin-pwa/client" />` (en `vite-env.d.ts` o en `tsconfig`) para que TypeScript reconozca el módulo virtual.

### 9.2 Config del plugin
En `vite.config.ts`, dentro de `VitePWA`:
- Cambiar a `registerType: 'prompt'` si se elige el aviso con botón (9.3 opción B), o dejar `'autoUpdate'` si se elige la recarga automática (opción A). Recomendado: opción A.
- En `workbox` agregar `cleanupOutdatedCaches: true`, `clientsClaim: true`, `skipWaiting: true`.
- Excluir `/api/` de la caché del SW (`navigateFallbackDenylist: [/^\/api\//]`) para que las consultas a la API nunca salgan de una respuesta vieja.
- `index.html` no debe quedar cacheado de forma que bloquee updates: dejarlo en el precache de workbox (se invalida solo por hash), no agregar cache-control propio.

### 9.3 Qué ve el usuario (recomendado: opción A)
- Opción A (recomendada): al detectar versión nueva, llamar `updateSW(true)` y recargar solo. Para no cortar al usuario en medio de algo, mostrar antes un cartel chico de 2 segundos "Actualizando a la versión nueva..." (`UpdateToast.tsx`, abajo, sobre el mapa, estilo zinc-900/90 con texto blanco) y recién ahí recargar.
- Opción B: cartel fijo "Hay una versión nueva" con botón "Actualizar" que llama `updateSW(true)`. Más control, pero requiere un toque del usuario.
- En ambos casos: escuchar `navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload())` con un flag para que recargue una sola vez y no entre en loop.
- Mostrar la versión (hash corto o fecha del build) en letra chica en el modal de aviso legal o en el pie, inyectada con `define: { __BUILD_ID__: JSON.stringify(new Date().toISOString().slice(0, 16)) }` en vite.config.ts, para poder confirmar a ojo si se está viendo la última.

### Cómo validar
1. `npm run build && npm run preview`, abrir `http://localhost:4173` en Chrome, F12 > Application > Service Workers: debe verse el SW activo.
2. Sin cerrar la pestaña, cambiar un texto visible en `App.tsx`, `npm run build` de nuevo (el preview sirve lo nuevo). Esperar a lo sumo 30 min o forzar con "Update" en DevTools: la app debe mostrar el cartel y recargar sola con el texto nuevo, sin Clear site data.
3. Repetirlo con la app instalada (ícono en escritorio o celular): cerrar, dejar pasar un deploy, abrir: debe llegar a la versión nueva en la primera o segunda apertura.
4. Verificar que no entra en loop de recargas (consola sin recargas repetidas) y que `/api/*` sigue devolviendo datos frescos (pestaña Network, sin "(ServiceWorker)").
5. `npm test` y `npm run build` OK.


## Tarea 10: íconos PNG y apple-touch-icon

Objetivo: que al instalar la PWA en iPhone y en Android el ícono se vea bien. Hoy solo existe `/icon.svg` y iOS Safari y algunos launchers lo ignoran o lo recortan mal.

Archivos: `apps/web/public/` (PNGs nuevos), `apps/web/vite.config.ts`, `apps/web/index.html`. Nada más.

- Generar desde `icon.svg` (con `sharp` como devDependency, o cualquier herramienta gratuita) los archivos `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (con margen de seguridad del 20% para que el recorte circular no corte el dibujo) y `apple-touch-icon.png` de 180x180 (sin transparencia, fondo del color del ícono).
- En el manifest de `VitePWA` listar: SVG (se mantiene), 192 (`purpose: 'any'`), 512 (`purpose: 'any'`) y 512 maskable (`purpose: 'maskable'`). No mezclar `any maskable` en un mismo ícono.
- En `index.html` agregar `<link rel="apple-touch-icon" href="/apple-touch-icon.png" />`.
- Agregar los PNG a `includeAssets` para que queden en el precache.

### Cómo validar
1. `npm run build`: los PNG aparecen en `apps/web/dist`.
2. Chrome > F12 > Application > Manifest: sin advertencias de íconos, se ven los tres PNG y el maskable se previsualiza sin cortes.
3. Instalada en un iPhone (o en el simulador de Safari), el ícono de la pantalla de inicio es el nuestro y no una captura de la página.
4. `npm test` y `npm run build` OK.


## Tarea 11: headers de seguridad y caché corta en la API

Objetivo: endurecer lo básico y ahorrar invocaciones de las funciones de Vercel (plan Hobby, cuota limitada). Sale de `docs/seguridad-y-base-de-datos.md`.

Archivos: `vercel.json`, `api/geocode.ts`, `api/parking/check.ts`, `apps/web/src` (solo el lugar donde se arma la llamada a `/api/parking/check`). No tocar `packages/shared` ni `data/`.

### 11.1 Headers en `vercel.json`
Agregar `headers` para `/(.*)` con `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` y `Referrer-Policy: strict-origin-when-cross-origin`. No agregar `Content-Security-Policy` en esta tarea (se puede romper el mapa y Analytics; queda para otra). Revisar que los rewrites existentes sigan igual.

### 11.2 Caché corta
- `api/parking/check.ts`: hoy responde `Cache-Control: no-store`. Cambiarlo a `public, s-maxage=30, stale-while-revalidate=30`. La respuesta depende del momento, pero 30 segundos de diferencia no cambian un veredicto de estacionamiento.
- `api/geocode.ts`: `public, s-maxage=3600` para respuestas 200 (las direcciones no cambian). En errores 400/502 no cachear (`no-store`).
- En el cliente, redondear lat/lng a 4 decimales (unos 11 m) solo para armar la URL de `/api/parking/check`, así varias consultas cercanas pegan en la misma caché. No redondear lo que se usa para dibujar el pin ni la distancia a alternativas.
- Cuando se use el parámetro `at` (Tarea 13), redondear a minutos para que la caché también sirva.

### Cómo validar
1. `npm run build` y desplegar la rama (preview de Vercel). En DevTools > Network, la respuesta de `/` trae los tres headers; la de `/api/parking/check` trae `s-maxage=30`.
2. Dos consultas seguidas al mismo punto dentro de 30 s: la segunda devuelve `x-vercel-cache: HIT`.
3. Un error 400 (por ejemplo `?q=ab` en geocode) no trae `s-maxage`.
4. El mapa, Analytics y el botón Reportar siguen funcionando (los headers no los rompen).
5. `npm test` y `npm run build` OK.


## Tarea 12: "Cómo llegar" a Google Maps y "hace X min" en "Estacioné acá"

Objetivo: que en la calle se pueda navegar hasta el auto o hasta un lugar permitido. Hoy "Ir →" solo mueve el pin del mapa interno.

Archivos: `apps/web/src/components/StatusCards.tsx`, `apps/web/src/hooks/useParkedVehicle.ts` (o donde esté `parkedVehicle`), y un helper nuevo chico (por ejemplo `apps/web/src/lib/maps.ts`). No tocar el motor ni la API.

- Helper `mapsDirectionsUrl(lat, lng)` que arma `https://www.google.com/maps/dir/?api=1&destination=LAT,LNG` (con `travelmode=walking`). Abrir con `target="_blank"` y `rel="noopener noreferrer"`.
- Botón/link "Cómo llegar" para: el vehículo guardado, la alternativa permitida más cercana (`nearestAllowedAlternative`) y el cajón de motos cercano. Mantener el "Ir →" actual para el modo simular.
- En la tarjeta "Estacioné acá" mostrar "Estacionaste hace X min" (o "X h Y min", "ayer") a partir de `parkedAtIso`, que se refresque cada minuto mientras la tarjeta esté visible. Sin descarga de `.ics` ni notificaciones.
- Que no agrande la tarjeta compacta del celular: los links van en la misma fila de acciones, con texto corto.

### Cómo validar
1. Guardar "Estacioné acá", abrir "Cómo llegar": abre Google Maps con el destino en las coordenadas guardadas (verificar lat/lng en la URL).
2. Simular una cuadra prohibida con alternativa cercana: el link de la alternativa apunta a sus coordenadas, no a las del usuario.
3. En modo Moto cerca de Juncal 1800: el link del cajón apunta al cajón.
4. "hace X min" cambia a los 60 s sin recargar; después de reabrir la app sigue contando desde `parkedAtIso`.
5. Layout celular (390 x 844) sin desbordes. `npm test` y `npm run build` OK.


## Tarea 13: selector libre de fecha y hora

Objetivo: poder chequear si conviene dejar el auto una noche o un feriado puntual. La API ya acepta cualquier fecha ISO en `?at=`.

Archivos: `apps/web/src/App.tsx` (y un componente nuevo chico si hace falta). No tocar la API ni el motor.

- Mantener los presets actuales del `<select>` y sumar "Mañana 08:00", "Hoy 21:00" (si ya pasó, que no aparezca) y "Elegir día y hora".
- "Elegir día y hora" muestra un `<input type="datetime-local">` con `min` en el momento actual y `max` a 12 meses. El valor se interpreta en hora de Buenos Aires aunque el celular esté en otra zona (Maxi está en Hungría): convertir con `-03:00` explícito al armar el ISO que va a `?at=`, no con la zona del dispositivo.
- Mientras haya una hora simulada distinta de "ahora", mostrar una etiqueta visible en la tarjeta ("Simulando: lun 7 dic 21:00") para que no se confunda con el estado real.
- Los datos de feriados llegan hasta 2027 (`getHolidayYearsCovered`): si la fecha elegida cae fuera, mostrar el aviso "No tenemos feriados cargados para ese año".

### Cómo validar
1. Elegir sábado 21:00 en una avenida: el veredicto coincide con el de `?at=` en la API para esa fecha (probar con curl).
2. Elegir lunes 2026-12-07 (día no laborable): se trata como feriado (avenida permitida, parquímetro sin cargo).
3. Desde un dispositivo con zona horaria distinta (cambiar la zona en DevTools > Sensors), la hora elegida sigue siendo hora de Buenos Aires.
4. La etiqueta "Simulando" aparece y desaparece al volver a "Ahora".
5. Layout celular sin desbordes. `npm test` y `npm run build` OK.
