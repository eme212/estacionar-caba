# EstacionarCABA

**¿Puedo estacionar acá?** Una PWA que responde esa pregunta en la Ciudad de Buenos Aires, en segundos, con la ubicación del teléfono o una dirección, para **autos/utilitarios** y **motos**.

**Demo:** https://estacionarcaba.vercel.app/

| Escritorio, parquímetro | Escritorio, prohibido |
|---|---|
| ![Parquímetro con tiempo restante](docs/img/desktop-parquimetro.png) | ![Prohibido estacionar con alternativa cercana](docs/img/desktop-prohibido.png) |

| Celular, tarjeta compacta | Celular, modo Moto |
|---|---|
| ![Tarjeta compacta en celular](docs/img/mobile-compacto.png) | ![Modo Moto con cajón cercano](docs/img/mobile-moto.png) |

## El problema

En CABA, saber si se puede estacionar en una cuadra depende de muchas cosas a la vez: estacionamiento medido y su tarifa, horarios por avenida, feriados, cajones exclusivos de motos y señalética. La información oficial existe, pero está repartida en datasets abiertos y no responde la pregunta concreta de quien está parado en la calle. Esta app cruza esos datos con la hora actual y devuelve un estado claro: permitido, permitido con condiciones o prohibido, con el motivo.

## Funciones

- Estado de estacionamiento en la ubicación actual por GPS, o en cualquier dirección con el buscador (útil para planificar o probar desde otro país).
- Modo **Auto/Utilitario** y modo **Moto**, con reglas y tarifas propias.
- Estacionamiento medido con tarifa por zona y horario, aplicando feriados y días no laborables.
- Cajones exclusivos y gratuitos de motos resaltados en el mapa.
- Mapa con MapLibre y estilo de OpenFreeMap, con las cuadras coloreadas según su estado.
- Recordar dónde dejaste el vehículo y tiempo estacionado.
- Enlace "Cómo llegar" a Google Maps.
- Instalable como PWA, con actualización automática y aviso cuando hay una versión nueva.
- Botón para reportar errores, que abre un issue en GitHub.
- Aviso legal en la primera carga: la cartelería de la calle siempre prevalece sobre la app.
- Datos que se refrescan solos cada semana.

## Stack

| Capa | Tecnología |
|------|------------|
| Monorepo | npm workspaces, TypeScript |
| Motor de reglas | `packages/shared` (TypeScript puro, testeado con el runner de Node) |
| API local | Fastify + índice espacial con rbush (`apps/api`) |
| API en producción | Funciones serverless de Vercel (`api/`) |
| Frontend | React 19, Vite, Tailwind CSS 4 |
| Mapa | MapLibre GL con tiles de OpenFreeMap |
| PWA | vite-plugin-pwa |
| Datos | BA Data (Gobierno de la Ciudad) y USIG para geocodificar |
| Hosting y CI | Vercel, GitHub Actions |

## Cómo fluyen los datos

```mermaid
flowchart LR
  A[BA Data: tramos de cuadra, barrios, motos] --> B[scripts/ingest-caba-data.mjs]
  B --> C[data/processed: índices JSON]
  C --> D[API: Fastify local o funciones Vercel]
  U[USIG: normalizador de direcciones] --> D
  E[packages/shared: motor de reglas y feriados] --> D
  D --> F[PWA React + MapLibre]
  F -->|GPS o dirección + fecha y hora| D
  G[GitHub Actions semanal] -->|Deploy Hook| H[Build en Vercel]
  H --> B
```

La ingesta descarga los datasets abiertos, corrige problemas de codificación (por ejemplo las Ñ), asigna zona y tarifa de estacionamiento medido por barrio mediante polígonos y genera los índices. La API busca las cuadras cercanas al punto consultado y le pasa cada una al motor de reglas, que decide el estado según tipo de vehículo, día, hora y feriados.

## Correrlo local

Requisitos: Node.js 20 o superior.

```bash
npm install
npm run ingest   # baja y procesa los datasets de BA Data (solo la primera vez o para actualizar)
npm run dev      # API en http://localhost:3001 y PWA en http://localhost:5173
```

Para probar con GPS real en el celular hace falta HTTPS: un túnel (Cloudflare Tunnel, ngrok) hacia el puerto 5173, o port-forwarding por USB desde `chrome://inspect/#devices`.

## Tests y build

```bash
npm test         # motor de reglas, feriados y API
npm run build    # shared, api y web
```

Los tests de la API necesitan que `npm run ingest` haya corrido antes, porque leen `data/processed`.

## Actualización semanal de datos

El workflow [`refrescar-datos.yml`](.github/workflows/refrescar-datos.yml) corre los lunes a las 07:00 UTC y llama a un Deploy Hook de Vercel guardado como secret del repositorio. Vercel vuelve a construir el proyecto y el paso `vercel-build` baja los datasets actualizados. También se puede lanzar a mano desde la pestaña Actions.

## Decisiones

- **OpenFreeMap en vez de Google Maps.** Google Maps exige API key y facturación, y CARTO tiene límites de uso. OpenFreeMap no necesita key y permite uso comercial, así que el proyecto no tiene costos ni secretos para el mapa.
- **Días no laborables tratados como feriados.** La norma de estacionamiento medido habla de feriados y no menciona los días no laborables con fines turísticos. En la práctica se asimilan, sobre la base de fuentes periodísticas y sin una norma primaria que lo confirme. Está documentado en `packages/shared/src/holidays.ts`.
- **Datos abiertos con tarifa inferida por polígono.** Cuando el dataset no trae la zona medida de una cuadra, se infiere por el barrio y se muestra un aviso de "zona medida estimada".
- **Motos pagan parquímetro.** Según la fuente oficial tienen tarifa propia, además de cajones exclusivos gratuitos.
- **Sin base de datos ni cuentas.** No se guardan ubicaciones ni datos personales. El estado local (vehículo estacionado, aceptación del aviso) vive en `localStorage`. Hay un análisis de seguridad y de cuándo convendría una base en [`docs/seguridad-y-base-de-datos.md`](docs/seguridad-y-base-de-datos.md).
- **Aviso legal.** La app orienta, no reemplaza la señalética. Se muestra en la primera carga.

## Alcance y licencia de uso

Proyecto personal y de portfolio, sin fines comerciales. Está desplegado en el plan Hobby de Vercel, que es solo para uso no comercial. No es una herramienta oficial del Gobierno de la Ciudad.

> **Importante:** en CABA, la cartelería vertical en la cuadra, la línea amarilla, las ochavas y las entradas de garage prevalecen siempre sobre cualquier mapa o dataset abierto.
