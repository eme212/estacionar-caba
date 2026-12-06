# Seguridad y base de datos (revisión 2026-12-06)

## Resumen

La app tiene muy poca superficie de ataque: no hay usuarios, ni login, ni base de datos, ni secretos en el código. Hoy el riesgo real es bajo. El riesgo principal no es "que te hackeen" sino que alguien llene de pedidos la API y gaste la cuota gratis de Vercel.

## Hallazgos

| # | Hallazgo | Riesgo real | Qué hacer |
|---|----------|-------------|-----------|
| 1 | `api/parking/check` y `api/geocode` no tienen límite de pedidos. Un script puede llamarlas miles de veces. | Medio. En Hobby, si pasás la cuota (1.000.000 de invocaciones/mes) Vercel pausa el uso hasta los 30 días. No te cobra, pero la app se cae. | Activar una regla de rate limit en el Firewall de Vercel (ver "Pasos para Maxi"). Sin código. |
| 2 | `api/geocode` reenviaba cualquier texto a USIG (servicio del GCBA) sin tope de largo. | Bajo. | Arreglado en este PR: máximo 100 caracteres. |
| 3 | `api/parking/check` ya valida lat/lng, fecha y limita el radio (30 a 300 m). `Cache-Control: no-store` hace que cada pedido ejecute la función. | Bajo. | Opcional: cachear 30 s en el CDN para repetir menos cómputo. No urgente. |
| 4 | Dependencias: `npm audit --omit=dev` da 0 vulnerabilidades. | Nulo hoy. | Activar Dependabot en GitHub (Settings > Code security) para avisos automáticos. |
| 5 | Secretos: el único es `VERCEL_DEPLOY_HOOK`, guardado como secret de GitHub, no está en el repo. | Bajo. El hook solo permite redeployar, no leer nada. | Si alguna vez se filtra, borrarlo y crear otro en Vercel. |
| 6 | Workflow de GitHub Actions: permisos mínimos, solo hace un POST al hook. No usa `pull_request_target` ni código de terceros. | Bajo. | Opcional: agregar `permissions: {}` al workflow. |
| 7 | Botón Reportar: abre una página de GitHub Issues, no guarda nada en tu servidor. No hay inyección posible hacia tu app. Como el repo es privado, solo vos podés reportar. | Bajo (limitación funcional, no de seguridad). | Si se hace público el repo, cualquier persona con cuenta de GitHub podría reportar; ahí conviene una base propia (ver abajo). |
| 8 | Headers de seguridad (CSP, X-Frame-Options, etc.): no hay configurados en `vercel.json`. | Bajo. La app no maneja datos sensibles ni sesiones. | Se puede agregar `X-Content-Type-Options`, `X-Frame-Options` y `Referrer-Policy` en `vercel.json`. Una CSP completa no vale el riesgo de romper el mapa y el analytics; dejarla para después. |
| 9 | Privacidad: la ubicación GPS se manda a tu API pero no se guarda. `localStorage` guarda solo el auto estacionado y la aceptación del aviso legal. Vercel Analytics es anónimo. | Bajo. | Si más adelante guardás ubicaciones o reportes, hay que avisar en el aviso legal. |
| 10 | Uso comercial: Vercel Hobby es solo para uso no comercial. | No es de seguridad, pero es un riesgo de cuenta. | Si la app va a generar ingresos (ads, suscripción), pasar a Pro (USD 20 por usuario por mes, dato de la doc de Vercel). |

## Qué NO hace falta hoy

- Login, captcha o WAF pago: no tienen sentido sin cuentas de usuario.
- Cifrado o base de datos: no hay datos de usuarios que proteger.

## Pasos para Maxi (en este orden)

1. Mergear este PR.
2. En Vercel: proyecto > Firewall > Custom Rules, crear una regla de rate limit para rutas que empiecen con `/api/`. Valor sugerido: 60 pedidos por minuto por IP, acción "Deny". La doc de Vercel indica que Hobby permite hasta 3 reglas custom, pero no pude confirmar que el tipo "rate limit" esté incluido en Hobby: si no aparece la opción, avisame y lo resolvemos por código.
3. En GitHub: Settings > Code security > activar Dependabot alerts.

## Base de datos

Recomendación: **Neon (Postgres) desde el Marketplace de Vercel**.

Por qué: es Postgres estándar (no te encierra con un proveedor), se instala desde Vercel con un clic y carga las variables solas, y el plan gratis no se pausa por inactividad (se "duerme" a los 5 minutos y despierta solo en milisegundos).

Plan gratis de Neon (fuente: neon.com, consulta del 2026-12-05):
- 1 GB de almacenamiento por proyecto
- 100 horas de cómputo por mes
- Se duerme a los 5 minutos sin uso
- Precio: USD 0

Si crece: el plan pago no tiene mínimo mensual, se paga por uso (USD 0,106 por hora de cómputo y USD 0,35 por GB al mes). Para esta app, un uso típico costaría pocos dólares por mes.

Alternativa descartada: Supabase gratis (500 MB, y el proyecto se pausa tras 1 semana sin actividad, hay que reactivarlo a mano). Sirve si querés login de usuarios ya armado, pero hoy no lo necesitás.

### Cuándo agregarla

No hoy. Conviene cuando tengas una de estas necesidades concretas:
1. Reportes de error propios, sin depender de GitHub Issues (por ejemplo, si el repo pasa a público o querés que cualquiera reporte sin cuenta).
2. Guardar "mi auto" o favoritos y sincronizarlos entre dispositivos (requiere login).
3. Estadísticas propias (qué zonas se consultan más).

Si va a ser el caso 1, la tabla mínima sería `reportes(id, creado_en, lat, lng, vehiculo, resultado, comentario)`, y habría que sumar rate limit y validación en el endpoint de escritura, porque ahí sí abrís una puerta de entrada de datos.

### Fuentes

- Vercel Hobby: https://vercel.com/docs/plans/hobby
- Neon free: https://neon.com/faqs/free-plan-limits-and-quotas
- Neon vs Supabase: https://neon.com/guides/neon-vs-supabase-free-plan
