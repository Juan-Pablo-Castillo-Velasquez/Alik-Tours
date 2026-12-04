# API del negocio SaaS (planes, suscripciones, alta, superadmin)

**Rama**: `saas/suscripciones` · **Estado**: contrato estable para el frontend (los cambios se anotan al final, en "Cambios").
**Especificación de producto**: `docs/SAAS-PRODUCTO.md`. **Multi-agencia**: `docs/MULTI-AGENCIA.md`.

Convenciones:

- Todas las rutas son JSON salvo donde se indica (multipart o CSV).
- La agencia de la petición se resuelve como siempre (cabecera `X-Agencia: <slug>`, dominio, subdominio o agencia 1).
- Fechas y horas en **UTC**, ISO 8601 sin zona (`2026-12-16T05:30:00`). El frontend las muestra en hora Colombia.
- Dinero: **enteros en pesos colombianos** (`*_cop`). Nunca decimales. `null` en un límite = ilimitado.
- Errores: siempre `{"detail": "<mensaje para mostrar>"}`. Los errores de negocio agregan `codigo` (y a veces más campos) **al mismo nivel que `detail`**, para que el frontend pueda seguir mostrando `detail` tal cual y decidir con `codigo`.

## 0. Códigos de error de negocio

| HTTP | `codigo` | Campos extra | Cuándo |
|---|---|---|---|
| 403 | `limite_plan` | `clave`, `limite`, `uso`, `plan` | Crear un recurso superaría el límite del plan. `detail` ya trae el texto: "Tu plan Inicial permite 30 productos. Mejora tu plan para agregar más." |
| 403 | `modulo_no_incluido` | `clave`, `plan` | El módulo o función no está en el plan (vuelos, comunidad, empresas, IoT, dominio propio, Stripe, facturación, roles personalizados) |
| 403 | `verificacion_pendiente` | — | La agencia aún no verificó el correo del admin (no puede invitar usuarios ni conectar dominio) |
| 403 | `agencia_suspendida` | — | La agencia está suspendida (todo responde así salvo las rutas permitidas, ver 2.1) |
| 403 | `agencia_cancelada` | — | La suscripción está cancelada (mismas rutas permitidas) |
| 403 | `soporte_solo_lectura` | — | Sesión de soporte en solo lectura intentando escribir |
| 403 | `soporte_invalido` | — | Token de soporte vencido, cerrado o usado en otra agencia |
| 409 | `bajada_excede_limites` | `excesos: [{clave, uso, limite}]`, `plan` | Cambio a un plan cuyo límite ya se supera. `detail`: "Tienes 40 productos; Inicial permite 30." |
| 409 | `slug_no_disponible` | `sugerencias: [str]` | Alta con subdominio usado o reservado |
| 409 | `correo_en_uso` | — | Alta con un correo que ya es admin de una agencia |
| 409 | `pago_pendiente_existente` | — | Ya hay un pago manual esperando verificación |
| 409 | `transicion_invalida` | `estado` | Acción no permitida en el estado actual de la suscripción |
| 409 | `requiere_pago` | — | En prueba no se "cambia" de plan: se elige al pagar |
| 409 | `sin_cliente_stripe` | — | Portal de Stripe sin haber pagado nunca con Stripe |
| 409 | `plan_sin_precio_stripe` | — | El plan no tiene `price` de Stripe configurado |
| 409 | `limite_extensiones` | — | Ya se extendió la prueba 2 veces |
| 409 | `pago_no_pendiente` | — | Aprobar o rechazar un pago que ya fue verificado |
| 404 | `sin_suscripcion` | — | La agencia no tiene suscripción (solo agencias anteriores al SaaS sin migrar) |
| 422 | `plan_invalido` | — | Plan inexistente, inactivo, `prueba` o `fundador` donde se pide un plan pagado |
| 422 | `limites_invalidos` | — | `limites` o `limites_personalizados` con claves desconocidas o tipos que no cuadran |
| 422 | `dias_invalidos` | — | Extensión de prueba fuera de 1–30 días |
| 422 | `comprobante_invalido` | — | Comprobante que no es JPG/PNG/PDF o pesa más de 5 MB |
| 422 | `version_desactualizada` | `terminos_version`, `tratamiento_datos_version` | Se aceptaron versiones de documentos legales que ya no son las vigentes |
| 502 | `error_stripe` | — | Stripe no respondió o rechazó la operación |
| 503 | `stripe_no_configurado` | — | `STRIPE_BILLING_SECRET_KEY` vacío: el cobro con tarjeta está oculto |

Los 422 de validación de campos son los normales de FastAPI (`detail` es una lista).

## 1. Objetos

### Plan

```json
{
  "clave": "profesional",
  "nombre": "Profesional",
  "descripcion": "Agencia establecida con asesores y dominio propio",
  "precio_mensual_cop": 299000,
  "precio_anual_cop": 2990000,
  "precio_mensual_usd_ref": 75,
  "precio_anual_usd_ref": 748,
  "limites": { "max_usuarios": 8, "max_productos": 200, "modulo_vuelos": true, "...": "..." },
  "orden": 3,
  "visible": true,
  "stripe_disponible": true
}
```

`stripe_disponible` = Stripe Billing configurado **y** el plan tiene `price` de Stripe.

Claves de `limites` (todas siempre presentes; `null` = ilimitado):

| Clave | Tipo | Clave | Tipo |
|---|---|---|---|
| `max_usuarios` | int | `dominio_propio` | bool |
| `max_productos` | int | `dominios_adicionales` | int |
| `max_paginas` | int | `quitar_marca_plataforma` | bool |
| `max_banners` | int | `pasarela_manual` / `pasarela_nequi` / `pasarela_paypal` / `pasarela_stripe` | bool |
| `almacenamiento_mb` | int | `facturacion_electronica` | bool |
| `modulo_vuelos` / `modulo_comunidad` / `modulo_empresas` | bool | `max_documentos_dian_mes` | int |
| `temas_temporada` | bool | `exportar_datos` | bool (siempre true) |
| `roles_personalizados` | bool | `retencion_actividad_dias` | int |
| `modulo_iot` | bool | `acceso_api` | bool |
| `subdominio` | bool | `soporte` | `"correo_72h"`, `"correo_chat_24h"`, `"prioritario_4h"`, `"dedicado"` |

Planes sembrados: `prueba`, `inicial`, `profesional`, `empresarial` y `fundador` (oculto, todo ilimitado, solo la agencia 1).

### Estados de la suscripción

`pendiente_verificacion` → `prueba` → `activa` ⇄ `vencida` → `suspendida` → `cancelada` (detalle en `docs/SAAS-PRODUCTO.md` §2). `ciclo`: `mensual` | `anual` | `null`. `metodo_cobro`: `stripe` | `manual` | `null`.

### PagoSuscripcion

```json
{
  "id": 7, "id_agencia": 3, "metodo": "nequi", "plan": "profesional", "ciclo": "mensual",
  "monto_cop": 299000, "moneda": "COP",
  "periodo_desde": "2026-12-02T15:00:00", "periodo_hasta": "2027-01-02T15:00:00",
  "estado": "pendiente_verificacion", "referencia": "M123456", "fecha_pago": "2026-12-02",
  "tiene_comprobante": true, "stripe_invoice_id": null,
  "verificado_en": null, "motivo_rechazo": null, "creado_en": "2026-12-02T15:00:00"
}
```

`metodo`: `stripe` | `transferencia` | `nequi`. `estado`: `pendiente_verificacion` | `aprobado` | `rechazado`. `periodo_*` se llenan al aprobar.

### MiSuscripcion (respuesta de `GET /api/mi-suscripcion` y de las acciones de la agencia)

```json
{
  "agencia": { "id_agencia": 3, "slug": "viajes-sol", "nombre": "Viajes Sol" },
  "plan": { "...": "Plan" },
  "estado": "prueba",
  "ciclo": null,
  "metodo_cobro": null,
  "es_fundador": false,
  "prueba_fin": "2026-12-16T15:00:00",
  "periodo_fin": null,
  "gracia_hasta": null,
  "suspendida_en": null,
  "cancelada_en": null,
  "cancelar_al_final_periodo": false,
  "dias_restantes": 14,
  "aviso": { "tipo": "prueba", "nivel": "info", "mensaje": "Te quedan 14 días de prueba." },
  "limites": { "max_productos": 10, "...": "..." },
  "uso": { "max_usuarios": {"uso": 1, "limite": 2}, "max_productos": {"uso": 3, "limite": 10},
           "max_paginas": {"uso": 1, "limite": 5}, "max_banners": {"uso": 0, "limite": 3},
           "max_documentos_dian_mes": {"uso": 0, "limite": 20}, "almacenamiento_mb": {"uso": null, "limite": 500} },
  "plan_siguiente": null,
  "proximo_cobro": null,
  "pago_pendiente": null,
  "stripe_disponible": false
}
```

- `dias_restantes`: días (redondeo hacia arriba) hasta `prueba_fin` (prueba), `periodo_fin` (activa) o `gracia_hasta` (vencida); `null` en otros estados.
- `aviso.tipo`: `pendiente_verificacion`, `prueba`, `vencida` (nivel `error`: "No pudimos cobrar tu plan. Actualiza el pago antes del DD/MM para evitar la suspensión."), `cancelacion_programada` ("Tu plan termina el DD/MM."), `suspendida`, `cancelada`, `pago_en_revision`. `nivel`: `info` | `aviso` | `error`. `null` si no hay nada que avisar.
- `proximo_cobro`: `{ "fecha", "monto_cop", "plan", "ciclo", "metodo" }` para suscripciones activas; `null` si no aplica (prueba, cancelación programada, fundador).
- `uso.almacenamiento_mb.uso` es `null`: el almacenamiento aún no se mide.

## 2. Reglas transversales

### 2.1 Agencia suspendida o cancelada

Toda la API de la agencia responde `403 agencia_suspendida` / `agencia_cancelada`, **excepto**: `/health`, `/api/plataforma/*`, `/auth/login`, `/auth/verify-email*`, `/api/usuarios/me`, `/api/mi-suscripcion*`, `/api/planes`, `/api/agencia/funciones` y los webhooks de pagos (`/api/pagos/webhook/*`): la agencia puede entrar, ver su suscripción y pagar, y los pagos de viajeros ya iniciados nunca se pierden.

En `vencida` la agencia opera normal; `GET /api/mi-suscripcion` trae el `aviso` rojo.

### 2.2 Dónde se aplican los límites

| Clave | Rutas |
|---|---|
| `max_usuarios` | `POST /api/usuarios` y `PUT /api/usuarios/{id}` cuando la cuenta pasa a ser de panel (rol distinto de `cliente`) y activa |
| `max_productos` | `POST /api/hoteles/`, `POST /api/paquetes`, `POST /api/vuelos` (hoteles + paquetes + ofertas de vuelo) |
| `max_paginas` | `POST /api/admin/paginas`, `POST /api/admin/paginas/{id}/duplicar` |
| `max_banners` | `POST /api/banners/` (si queda activo), `PATCH /api/banners/{id}/activo` al activar |
| `modulo_vuelos` | todo `/api/vuelos*` |
| `modulo_comunidad` | todo `/api/comunidad*` |
| `modulo_empresas` | todo `/api/solicitudes-corporativas*` |
| `modulo_iot` | todo `/api/iot*` |
| `roles_personalizados` | `POST /api/roles` |
| `pasarela_stripe` | `POST /api/reservas/{id}/pagar/pasarela`; `GET /api/pagos/configuracion` responde `simulada` si no está incluida |
| `facturacion_electronica` | `PUT /api/facturacion/config`, `POST /api/facturacion/emitir`, `POST /api/facturacion/documentos/{id}/nota-credito`; en `prueba` solo se acepta el proveedor `simulado` |
| `max_documentos_dian_mes` | `POST /api/facturacion/emitir`, `POST /api/facturacion/documentos/{id}/nota-credito` (documentos creados en el mes calendario) |
| `dominio_propio` | `PUT /api/mi-suscripcion/dominio` |

Límite efectivo = `limites_personalizados` de la suscripción (si trae la clave) ?? `limites` del plan. La agencia 1 (fundador) y una agencia sin suscripción no tienen límites. **Nunca se borran datos** al bajar de plan.

### 2.3 Funciones visibles para el sitio y el panel

`GET /api/agencia/funciones` (público, sin sesión):

```json
{
  "slug": "viajes-sol", "nombre": "Viajes Sol", "plan": "inicial", "estado": "activa",
  "funciones": { "modulo_vuelos": false, "modulo_comunidad": false, "modulo_empresas": false,
                 "modulo_iot": false, "roles_personalizados": false, "dominio_propio": false,
                 "quitar_marca_plataforma": false, "pasarela_stripe": false,
                 "facturacion_electronica": false, "temas_temporada": true, "exportar_datos": true },
  "mostrar_marca_plataforma": true,
  "sitio_en_prueba": false
}
```

El panel oculta en `AdminSidebar` los módulos con `false`. El pie del sitio muestra "Hecho con AlikTours" si `mostrar_marca_plataforma`; la franja "Sitio en periodo de prueba" si `sitio_en_prueba`.

## 3. Planes (público)

### `GET /api/planes`

```json
{
  "planes": [ "Plan (inicial)", "Plan (profesional)", "Plan (empresarial)" ],
  "dias_prueba": 14,
  "moneda": "COP",
  "precios_antes_de_iva": true,
  "trm_referencia": 4000,
  "stripe_disponible": false
}
```

Solo planes `visible` y `activo`, ordenados por `orden` (la prueba y el fundador no se listan). El anual vale 10 meses.

## 4. Alta pública de agencias

### `GET /api/registro-agencia/slug-disponible?slug=viajes-sol`

200 siempre (sin sesión): `{"slug": "viajes-sol", "disponible": false, "motivo": "en_uso", "mensaje": "Este subdominio no está disponible", "sugerencias": ["viajes-sol-co", "viajes-sol-2"]}`. `motivo`: `null` | `formato` | `reservado` | `en_uso`. Formato: `^[a-z0-9](-?[a-z0-9]){2,29}$` (3 a 30 caracteres). Reservados: `www, api, app, admin, superadmin, plataforma, panel, static, uploads, docs, mail, soporte, status, ayuda, blog, registro, login, cdn, correo, smtp, ftp, billing, pagos, test, demo`.

### `GET /api/registro-agencia/legal`

`{"terminos_version": "2026-12-02", "tratamiento_datos_version": "2026-12-02", "privacidad_version": "2026-12-02"}`. El formulario envía estas versiones al registrar.

### `POST /api/registro-agencia`

Límite: 5 por hora por IP (429 con `Retry-After`).

```json
{
  "nombre_agencia": "Viajes Sol",
  "slug": "viajes-sol",
  "nombre_admin": "Ana Pérez",
  "correo": "ana@viajessol.co",
  "password": "Clave-segura-123",
  "telefono": "3001234567",
  "pais": "Colombia",
  "ciudad": "Cartagena",
  "plan_interes": "profesional",
  "acepta_terminos": true,
  "acepta_tratamiento_datos": true,
  "terminos_version": "2026-12-02",
  "tratamiento_datos_version": "2026-12-02",
  "sitio_web": ""
}
```

- `slug` opcional: si falta se sugiere desde `nombre_agencia` (único). Si se envía y no está libre → `409 slug_no_disponible`.
- `telefono`: E.164; 10 dígitos sin prefijo se toman como Colombia (`+57`).
- `password`: mismas reglas que `/auth/register`.
- `acepta_terminos` y `acepta_tratamiento_datos` deben ser `true` (422 si no).
- `sitio_web` es un honeypot: déjalo vacío y oculto. Si llega con texto la respuesta es la misma 201 pero no se crea nada.
- Se guardan versión, fecha e IP de la aceptación.

Respuesta 201:

```json
{
  "mensaje": "Revisa tu correo para verificar la cuenta. Tu prueba de 14 días empieza al verificar.",
  "slug": "viajes-sol",
  "correo": "ana@viajessol.co",
  "estado": "pendiente_verificacion",
  "url_panel": "http://localhost:5173/admin?agencia=viajes-sol"
}
```

Se crean la agencia, su suscripción en `pendiente_verificacion` (plan `prueba`), el sitio base y el usuario `admin` sin verificar, y se envía el correo de verificación (enlace + código de 6 dígitos). Con `DOMINIO_BASE` el enlace apunta a `https://<slug>.<DOMINIO_BASE>/verify?token=…`; sin él, a `<FRONTEND_URL>/verify?token=…&agencia=<slug>`.

**Verificar** (rutas existentes, con la agencia de la petición, p. ej. `X-Agencia: viajes-sol`): `POST /auth/verify-email?token=…` o `POST /auth/verify-email-code {correo_electronico, codigo}`. Al verificar el admin, la suscripción pasa a `prueba` con `prueba_fin = ahora + 14 días`. Reenviar: `POST /auth/resend-verification`.

## 5. API de la agencia (`/api/mi-suscripcion`, rol `admin` de la agencia)

Todas devuelven 401 sin sesión y 403 para roles que no sean admin (o superadmin). Funcionan aunque la agencia esté suspendida o cancelada.

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/mi-suscripcion` | — | MiSuscripcion |
| `GET /api/mi-suscripcion/pagos` | — | `[PagoSuscripcion]`, más reciente primero |
| `GET /api/mi-suscripcion/pago-manual?plan=profesional&ciclo=mensual` | — | `{"plan","ciclo","monto_cop","datos_pago":{banco,tipo_cuenta,numero_cuenta,titular,nit_titular,nequi},"instrucciones"}` (los datos salen de la configuración de la plataforma; `{}` si aún no se configuraron) |
| `POST /api/mi-suscripcion/pagos-manuales` | **multipart**: `plan`, `ciclo`, `metodo` (`transferencia`\|`nequi`), `referencia` (3–80), `fecha_pago` (`YYYY-MM-DD`, opcional), `comprobante` (archivo opcional JPG/PNG/PDF ≤ 5 MB) | 201 PagoSuscripcion. Errores: `409 pago_pendiente_existente`, `422 comprobante_invalido`, `409 bajada_excede_limites` |
| `POST /api/mi-suscripcion/checkout` | `{"plan": "profesional", "ciclo": "mensual"}` | `{"url": "https://checkout.stripe.com/…", "id_sesion": "cs_…"}`. Redirigir a `url`. Errores: `503 stripe_no_configurado`, `409 plan_sin_precio_stripe`, `409 bajada_excede_limites`, `502 error_stripe` |
| `POST /api/mi-suscripcion/portal` | — | `{"url": "https://billing.stripe.com/…"}`. Errores: `503`, `409 sin_cliente_stripe`, `502` |
| `POST /api/mi-suscripcion/cambiar-plan` | `{"plan": "inicial", "ciclo": "mensual"}` (`ciclo` opcional) | MiSuscripcion. Stripe: cambia el `price` sin prorrateo (el webhook confirma). Manual: queda en `plan_siguiente` y se aplica con el siguiente pago aprobado. En prueba → `409 requiere_pago`. Bajada que excede → `409 bajada_excede_limites` |
| `POST /api/mi-suscripcion/cancelar` | `{"motivo": "opcional"}` | MiSuscripcion. Activa/vencida: `cancelar_al_final_periodo = true` (con Stripe también en Stripe). Prueba o sin verificar: queda `cancelada` de inmediato |
| `POST /api/mi-suscripcion/reanudar` | — | MiSuscripcion. Deshace la cancelación programada |
| `PUT /api/mi-suscripcion/dominio` | `{"dominio": "reservas.miagencia.com"}` o `{"dominio": null}` | `{"dominio_personalizado": "…"}`. Requiere `dominio_propio` (403 `modulo_no_incluido`); 409 si otra agencia lo usa |
| `GET /api/mi-suscripcion/accesos-soporte` | — | `[{"id","inicio","fin","expira_en","solo_lectura","motivo","escritura_habilitada_en"}]` (accesos del soporte de la plataforma a esta agencia) |

URLs de retorno de Checkout y Portal: `<panel de la agencia>/admin?modulo=suscripcion` (con `&checkout=ok` o `&checkout=cancelado`).

## 6. Consola superadmin (`/api/plataforma`, rol `superadmin`)

Un admin de agencia recibe **403** en todas; sin sesión **401**. Un token de soporte tampoco sirve aquí (403). Toda acción que cambia algo exige `motivo` (3–300 caracteres), queda en la auditoría y, si afecta a la agencia, le envía un correo.

### Métricas

`GET /api/plataforma/metricas?dias_por_vencer=7`

```json
{
  "agencias_por_estado": {"pendiente_verificacion": 0, "prueba": 3, "activa": 2, "vencida": 0, "suspendida": 1, "cancelada": 0},
  "mrr_cop": 881500,
  "mrr_usd_ref": 220.38,
  "pruebas_por_vencer": [{"id_agencia": 4, "slug": "x", "nombre": "X", "prueba_fin": "…", "dias_restantes": 2}],
  "en_gracia": [{"id_agencia": 5, "slug": "y", "nombre": "Y", "gracia_hasta": "…"}],
  "pagos_por_verificar": {"total": 1, "mas_antiguo_horas": 26.5},
  "altas_por_mes": [{"mes": "2026-12", "altas": 4}],
  "conversion_prueba_30d": {"finalizadas": 4, "convertidas": 1, "tasa": 0.25}
}
```

MRR = Σ suscripciones `activa` + `vencida` (sin el fundador): mensual = precio mensual; anual = precio anual / 12; `limites_personalizados.precio_especial_mensual_cop` reemplaza el precio si existe. `altas_por_mes`: últimos 12 meses.

### Agencias

| Método y ruta | Cuerpo / filtros | Respuesta |
|---|---|---|
| `GET /api/plataforma/agencias` | `?estado=prueba&plan=inicial&metodo=manual&q=texto` (todos opcionales; `estado` es el de la suscripción; `q` busca en nombre, slug, dominio y correo) | `[Agencia]` con `suscripcion` (resumen) |
| `GET /api/plataforma/agencias/{id}` | — | Agencia con `suscripcion` |
| `GET /api/plataforma/agencias/{id}/detalle` | — | `{"agencia", "suscripcion": MiSuscripcion, "pagos": [PagoSuscripcion], "admins": [{"id_usuario","correo","verificado","ultimo_login"}], "accesos_soporte": […]}` |
| `POST /api/plataforma/agencias` | (existente, ver MULTI-AGENCIA.md) + crea la suscripción del `plan` pedido (`fundador` por defecto, `activa`). Plan inexistente → 409 | 201 |
| `POST /api/plataforma/agencias/{id}/plan` | `{"plan","ciclo"?,"motivo","aplicar_ya": false,"forzar": false}` | Agencia. Valida límites (`409 bajada_excede_limites` salvo `forzar`). Stripe: actualiza el `price`. Manual: `plan_siguiente` salvo `aplicar_ya` |
| `POST /api/plataforma/agencias/{id}/extender-prueba` | `{"dias": 1..30, "motivo"}` | Agencia. Solo en `prueba` (o `suspendida` por fin de prueba, que vuelve a `prueba`). Máximo 2 → `409 limite_extensiones` |
| `POST /api/plataforma/agencias/{id}/suspender` | `{"motivo"}` (**obligatorio**) | Agencia. Cualquier estado salvo `cancelada`. No toca Stripe; un pago posterior **no** levanta esta suspensión |
| `POST /api/plataforma/agencias/{id}/reactivar` | `{"motivo"}` (**obligatorio**) | Agencia. → `activa` si hay periodo vigente, → `prueba` si la prueba no ha vencido; si no, `409 transicion_invalida` |
| `PUT /api/plataforma/agencias/{id}/limites` | `{"limites_personalizados": {"max_productos": 50, "precio_especial_mensual_cop": 250000} \| null, "motivo"}` | Agencia. Claves validadas (las del plan más `precio_especial_mensual_cop`); 422 si sobra o el tipo no cuadra |

`Agencia` = el objeto de `MULTI-AGENCIA.md` más `"suscripcion": {"estado","plan","ciclo","metodo_cobro","prueba_fin","periodo_fin","gracia_hasta","cancelar_al_final_periodo","extensiones_prueba"} | null`.

### Pagos manuales

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/plataforma/pagos-suscripcion` | `?estado=pendiente_verificacion&id_agencia=3` | `[PagoSuscripcion + {"agencia": {"id_agencia","slug","nombre"}}]` |
| `GET /api/plataforma/pagos-suscripcion/{id}/comprobante` | — | El archivo (404 si no hay) |
| `POST /api/plataforma/pagos-suscripcion/{id}/aprobar` | `{"motivo"?}` | PagoSuscripcion. `periodo_fin = max(ahora, periodo_fin) + 1 mes \| 12 meses`, estado `activa`, plan y ciclo del pago. 409 si no está pendiente |
| `POST /api/plataforma/pagos-suscripcion/{id}/rechazar` | `{"motivo"}` (**obligatorio**) | PagoSuscripcion. Se le envía el motivo por correo a la agencia |

### Modo soporte

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `POST /api/plataforma/agencias/{id}/soporte` | `{"motivo"}` | `{"token", "sesion": SesionSoporte}` |
| `POST /api/plataforma/soporte/{id}/escritura` | `{"motivo"}` (segundo motivo) | SesionSoporte (`solo_lectura: false`) |
| `POST /api/plataforma/soporte/{id}/cerrar` | — | SesionSoporte |
| `GET /api/plataforma/soporte` | `?id_agencia=&activas=true` | `[SesionSoporte]` |

`SesionSoporte = {"id","id_agencia","id_superadmin","motivo","motivo_escritura","solo_lectura","inicio","expira_en","cerrada_en","activa"}`.

Uso del token: `Authorization: Bearer <token>` + `X-Agencia: <slug de la agencia>`. Dura **60 minutos**. Con `solo_lectura`, todo `POST/PUT/PATCH/DELETE` responde `403 soporte_solo_lectura`. Con escritura habilitada cada escritura queda como `soporte.accion` en la auditoría con `sesion_soporte_id`. En otra agencia, cerrado o vencido → `403 soporte_invalido`. El banner "Modo soporte: <superadmin>" lo muestra el frontend mientras use ese token.

### Auditoría (solo inserción)

`GET /api/plataforma/auditoria?id_agencia=&actor_tipo=&accion=&desde=2026-12-01&hasta=2026-12-31&limit=50&offset=0`

```json
{"total": 1, "items": [{
  "id": 1, "fecha": "…", "actor_tipo": "superadmin", "actor_id": 9, "id_agencia": 3,
  "accion": "agencia.suspender", "motivo": "Fraude", "datos_antes": {"estado": "activa"},
  "datos_despues": {"estado": "suspendida"}, "ip": "…", "user_agent": "…", "sesion_soporte_id": null
}]}
```

`GET /api/plataforma/auditoria/csv` (mismos filtros) → `text/csv`. No existen `PUT`/`DELETE` (405). `actor_tipo`: `superadmin` | `sistema` | `stripe` | `agencia`. Acciones: `suscripcion.transicion`, `suscripcion.alta`, `plan.cambiar`, `plan.programar`, `prueba.extender`, `agencia.suspender`, `agencia.reactivar`, `limites.ajustar`, `pago_manual.reportar`, `pago_manual.aprobar`, `pago_manual.rechazar`, `stripe.pago`, `soporte.iniciar`, `soporte.escritura`, `soporte.accion`, `soporte.cerrar`, `planes.editar`, `configuracion.editar`, `suscripcion.cancelar`, `suscripcion.reanudar`, `dominio.cambiar`. Los secretos se enmascaran.

### Planes y configuración

| Método y ruta | Cuerpo | Respuesta |
|---|---|---|
| `GET /api/plataforma/planes` | — | `[Plan + {"activo","stripe_price_mensual","stripe_price_anual"}]` (todos, incluidos ocultos) |
| `PUT /api/plataforma/planes/{clave}` | `{"nombre"?, "descripcion"?, "precio_mensual_cop"?, "precio_anual_cop"?, "precio_mensual_usd_ref"?, "precio_anual_usd_ref"?, "stripe_price_mensual"?, "stripe_price_anual"?, "visible"?, "activo"?, "orden"?, "limites"?, "motivo"}` | Plan. `limites` se valida completo |
| `GET /api/plataforma/configuracion` | — | `{"trm_referencia","datos_pago_manual","dias_gracia","dias_prueba","dias_suspension_a_cancelacion","dias_retencion_post_cancelacion","dias_sin_verificar"}` |
| `PUT /api/plataforma/configuracion` | mismos campos (opcionales) + `motivo`. `datos_pago_manual` admite solo `banco, tipo_cuenta, numero_cuenta, titular, nit_titular, nequi` y se guarda tal cual se envía (reemplaza el anterior) | igual |
| `POST /api/plataforma/suscripciones/procesar` | — | `{"transiciones": n, "avisos": n, "eventos_reprocesados": n}`: corre ya el proceso periódico |

### Webhook de Stripe Billing

`POST /api/plataforma/webhook/stripe` (lo llama Stripe; firma `Stripe-Signature` con `STRIPE_BILLING_WEBHOOK_SECRET`). 200 `{"recibido": true, "resultado": "procesado" | "duplicado" | "ignorado"}`; 400 firma inválida; 413 cuerpo > 256 KB; 503 sin configurar; 500 error al procesar (Stripe reintenta, el evento queda guardado y el proceso periódico también lo reintenta).

| Evento | Efecto |
|---|---|
| `checkout.session.completed` | Guarda `stripe_customer_id` y `stripe_subscription_id` (agencia de `client_reference_id`) |
| `customer.subscription.created` / `.updated` | Plan (por `price`), ciclo, `cancel_at_period_end`, fin de periodo. `active`→`activa`, `past_due`→`vencida`, `unpaid`→`suspendida`, `canceled`→`cancelada`; `incomplete*`/`trialing` sin cambio. Eventos más viejos que el último aplicado se ignoran |
| `customer.subscription.deleted` | `cancelada` |
| `invoice.paid` | `activa`, limpia la gracia, registra un PagoSuscripcion `aprobado` (único por factura) |
| `invoice.payment_failed` | De `activa` a `vencida` con `gracia_hasta = ahora + dias_gracia` (un reintento no la reinicia) |

## 7. Proceso periódico

Corre cada hora en segundo plano (`SUSCRIPCIONES_EN_SEGUNDO_PLANO=false` lo apaga) y en `POST /api/plataforma/suscripciones/procesar`. Es idempotente:

- `prueba` con `prueba_fin` vencida → `suspendida` (salvo pago manual reportado hace < 72 h).
- `activa` manual con `periodo_fin` vencido → `cancelada` si tenía `cancelar_al_final_periodo`, si no → `vencida` con gracia.
- `activa` Stripe con `cancelar_al_final_periodo` y periodo vencido → `cancelada` (por si el webhook no llegó).
- `vencida` con `gracia_hasta` vencida → `suspendida` (misma excepción de 72 h).
- `suspendida` (no manual) hace más de `dias_suspension_a_cancelacion` → `cancelada`.
- `pendiente_verificacion` con más de `dias_sin_verificar` (7) días → `cancelada`.
- Avisos por correo, uno por hito: prueba a 7, 2 y 0 días del fin; cobro manual 7 y 1 días antes de `periodo_fin`; vencida en los días 0, 3 y 6 de gracia.
- Reintenta eventos de Stripe guardados sin procesar (hasta 5 intentos).

Toda transición escribe `suscripcion.transicion` (actor `sistema`, `stripe`, `superadmin` o `agencia`) y envía correo al admin.

## 8. Variables de entorno

| Variable | Uso |
|---|---|
| `STRIPE_BILLING_SECRET_KEY` | Llave secreta de Stripe Billing de la **plataforma**. Vacía = cobro con tarjeta oculto (503 `stripe_no_configurado`) |
| `STRIPE_BILLING_WEBHOOK_SECRET` | Secreto `whsec_…` del endpoint `/api/plataforma/webhook/stripe` |
| `SUSCRIPCIONES_EN_SEGUNDO_PLANO` | `true` (defecto) corre el proceso periódico cada hora |
| `DOMINIO_BASE` (ya existía) | Con valor, los enlaces de correo y las URL de retorno usan `https://<slug>.<DOMINIO_BASE>` |
| `FRONTEND_URL` (ya existía) | Sin `DOMINIO_BASE`, base de los enlaces con `?agencia=<slug>` |

Los `price_id` de Stripe van en la tabla `planes` (`PUT /api/plataforma/planes/{clave}`), no en el entorno. La especificación mencionaba `PLATAFORMA_DOMINIO_RAIZ`: se reutiliza `DOMINIO_BASE`, que ya cumple esa función.

## 9. Pendientes conocidos

- `almacenamiento_mb`, `dominios_adicionales`, `retencion_actividad_dias`, `acceso_api` y `soporte` son informativos: no se aplican todavía (no hay medición de archivos ni esas funciones).
- La purga de datos 90 días después de cancelar no se ejecuta (falta el concepto legal de conservación, ver SAAS-PRODUCTO §7); tampoco los avisos de purga ni los recordatorios de suspendida a 15 y 25 días.
- En `suspendida` el panel queda bloqueado (403) salvo las rutas de §2.1; la especificación pide además poder emitir facturas DIAN de pagos ya recibidos y atender PQR abiertas: queda pendiente.
- La emisión automática de facturas DIAN (oyentes de pago) no descuenta de `max_documentos_dian_mes`; solo las rutas manuales lo verifican.
- Exportar datos (CSV/JSON) no existe aún.
- Modo soporte: el enmascarado de secretos en configuración de pasarelas/facturación depende de esas rutas (hoy ya no devuelven secretos de pasarela; revisar las llaves DIAN).
- La factura DIAN de la plataforma a la agencia (`factura_plataforma_id`) queda sin implementar hasta el concepto contable (§2.5).

## Cambios

- 2026-12-03: códigos `pago_no_pendiente`, `sin_suscripcion`, `plan_invalido`, `limites_invalidos`, `dias_invalidos`; variables y pendientes.
- 2026-12-02: primera versión.
