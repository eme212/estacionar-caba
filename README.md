# EstacionarCABA

PWA para saber si podés estacionar donde estás en la Ciudad de Buenos Aires. Usa el GPS (o un buscador de direcciones), cruza la cuadra con los datos abiertos de BA Data y te dice si está permitido, prohibido o condicionado, con el motivo y la tarifa si es zona medida.

Online: https://estacionarcaba.vercel.app/

## Qué hace

- Autos/utilitarios y motos (las motos pagan parquímetro con tarifa propia y tienen cajones exclusivos gratis).
- Estacionamiento medido, reglas horarias de avenidas, feriados nacionales, rampas y paradas de colectivo.
- Selector de fecha y hora (hasta 12 meses adelante) para consultar "qué pasa mañana a las 8".
- Mapa con OpenFreeMap, panel lateral en escritorio, botón "Cómo llegar" y tiempo estacionado.
- Se instala como app y se actualiza sola. Botón para reportar errores (abre un issue).

## Estructura

| Carpeta | Contenido |
|---|---|
| `packages/shared` | Motor de reglas y feriados (compartido por API y web) |
| `apps/api` | API Fastify para desarrollo local |
| `apps/web` | Frontend React 19, Vite, Tailwind 4, MapLibre, PWA |
| `api/` | Funciones serverless de Vercel (`/api/health`, `/api/parking/check`, `/api/geocode`) |
| `scripts/` | Ingesta de datasets de BA Data |
| `docs/` | Tareas, seguridad y base de datos |

## Desarrollo

Requiere Node.js 20+.

```bash
npm install
npm run ingest   # descarga e indexa los datasets (primera vez o para actualizar)
npm run dev      # web en :5173, API en :3001
npm test
npm run build
```

Nota: `npm test` del API necesita `data/processed`, o sea haber corrido `npm run ingest` antes.

## Deploy y datos

- Vercel redeploya solo en cada push a `main`. El script `vercel-build` baja los datos si faltan.
- Un workflow de GitHub Actions (`refrescar-datos.yml`) dispara un redeploy cada lunes para refrescar los datasets (usa el secret `VERCEL_DEPLOY_HOOK`).
- Los commits deben usar un email de autor válido para Vercel Hobby (`<id>+<usuario>@users.noreply.github.com`).
- Si tras un deploy ves la versión vieja, es el service worker: la PWA avisa y se recarga, o limpiá datos del sitio en DevTools.

## Aviso

La cartelería vertical, la línea amarilla, las ochavas y las entradas de garage prevalecen siempre sobre cualquier mapa o dataset abierto. La app es orientativa, no reemplaza la señalización en la calle.

## Fuentes

Datos abiertos de BA Data (Gobierno de la Ciudad de Buenos Aires): estacionamiento en vía pública, estacionamientos de motos, barrios. Mapa base: OpenFreeMap / OpenStreetMap.
