# EstacionarCABA

Web App Progresiva (**PWA**) instalable para consultar en tiempo real usando el GPS del teléfono si está permitido estacionar en tu ubicación actual dentro de la **Ciudad Autónoma de Buenos Aires (CABA)**.

Soporta **Autos / Utilitarios (hasta tipo Renault Trafic)** y **Motos**, incluyendo estacionamiento medido, reglas horarias de avenidas, feriados nacionales y estacionamientos públicos de motos.

## Requisitos
- Node.js 20+ (probado con v24.20.0)

## Uso rápido

1. **Instalar dependencias:**
   ```bash
   npm install
   ```

2. **Descargar e indexar datasets oficiales de BA Data** *(solo la primera vez o cuando quieras actualizar datos)*:
   ```bash
   npm run ingest
   ```
   Descarga `estacionamiento_via_publica.geojson` (50.356 tramos de cuadra) y `estacionamientos_motos_publico.csv` (48 ubicaciones) y genera los índices en `data/processed/`.

3. **Levantar API + PWA en desarrollo:**
   ```bash
   npm run dev
   ```
   - Frontend PWA: `http://localhost:5173`
   - Backend API: `http://localhost:3001/api/health`

4. **Ejecutar tests y build de producción:**
   ```bash
   npm test
   npm run build
   ```

## Deploy rápido en Vercel (HTTPS público para probar en CABA)
El proyecto incluye [vercel.json](vercel.json) y funciones serverless en `api/` (`/api/health`, `/api/parking/check`, `/api/geocode`):

1. Desde la raíz del proyecto, ejecutá:
   ```bash
   npx vercel
   ```
   *(o subí la carpeta a GitHub e importala en Vercel; el script `vercel-build` descarga los datos si faltan y compila `shared`, `api` y `web` automáticamente).*
2. Vercel publica la PWA en `https://tu-proyecto.vercel.app` para probarla desde el celular en Buenos Aires con GPS real.

## Probar en el celular con GPS real (local)
Los navegadores móviles solo habilitan `navigator.geolocation` sobre **HTTPS** (o `localhost`). Para probarlo en la calle desde Android podés:
- Usar un túnel HTTPS (ej. Cloudflare Tunnel / ngrok) apuntando al puerto `5173` (asegurate de habilitar proxy o servir el build), o
- Hacer port-forwarding por USB desde Chrome DevTools (`chrome://inspect/#devices` -> `localhost:5173`).

> **Importante:** En CABA, la cartelería vertical en la cuadra, línea amarilla, ochavas y entradas de garage prevalecen siempre sobre cualquier mapa o dataset abierto.
