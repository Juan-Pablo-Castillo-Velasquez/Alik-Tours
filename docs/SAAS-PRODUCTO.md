# AlikTours SaaS: especificación de producto (fase 2)

**Estado**: borrador para revisión · **Rama**: `saas/producto` · **Fecha**: 2026-12-02
**Para**: frentes de desarrollo de la siguiente tanda (planes y suscripción, onboarding, superadmin), QA y legal.
**Depende de**: multi-agencia (tabla `agencias`, `id_agencia`, rol superadmin, resolución por cabecera `X-Agencia` / subdominio / dominio propio).

> Comunicado en una frase: "Cualquier agencia de viajes de Colombia puede tener en una tarde su sitio con reservas de hoteles, paquetes y vuelos, cobrar con Nequi, PayPal o tarjeta y quedar lista para la factura electrónica DIAN, sin programar y sin comisión por reserva."

---

## 0. Qué ya existe (base del producto)

Módulos reales del panel (`alecktourfrondend/src/app/components/admin`, navegación en `AdminSidebar.tsx`):

| Grupo | Módulos (id) |
|---|---|
| General | Dashboard (`dashboard`) |
| Operaciones | Reservas (`reservas`), Crear reserva (`crear-reserva`), Solicitudes de cancelación (`cancelaciones`), PQR (`pqr`), Clientes (`clientes`) |
| Productos | Hoteles (`hoteles`), Paquetes turísticos (`paquetes`), Vuelos (`vuelos`) |
| Comercial | Empresas y contactos (`empresas`), Promociones y banners (`banners`), Temas de temporada (`temas`), Sitio web (`sitio`: marca, páginas, secciones) |
| Finanzas | Pagos (`pagos`: simulada/Stripe, Nequi, PayPal, reembolsos, vencimiento 48 h), Facturación (`facturacion`: DIAN con conector simulado) |
| Comunicación | Notificaciones (`notificaciones`), Mensajes (`mensajes`), Comunidad y videos (`comunidad`) |
| Administración | Usuarios (`usuarios`), Roles y permisos (`roles`), Actividad del sistema (`actividad`), Telemetría IoT (`iot`), Configuración (`configuracion`), Mi cuenta (`mi-cuenta`) |

Roles actuales: `admin` (panel completo) y `empleado` (panel recortado, `MODULOS_EMPLEADO`). Se agrega `superadmin` (plataforma, `id_agencia = NULL`).

Decisión: **Telemetría IoT no se ofrece a las agencias** (es interna del proyecto). Queda detrás de `modulo_iot=false` en todos los planes.

---

## 1. Planes y precios

### 1.1 Investigación de competidores (consultado el 2026-12-02)

| Producto | Origen / foco | Precio publicado | Fuente |
|---|---|---|---|
| Bókun | Reservas para operadores de tours | FREE (1 usuario); START 49 USD/mes + 1,5 % por reserva; PLUS 149 USD/mes + 1,25 %; PREMIUM 499 USD/mes + 1 %; prueba de 14 días sin tarjeta | [bokun.io/pricing](https://bokun.io/pricing) |
| Rezdy | Reservas para tours y actividades | Foundation 49/mes, Accelerate 99/mes, Expansion 249/mes, más 3 % por reserva en línea (la página no indica la moneda; menciona GST de Australia) | [rezdy.com/pricing](https://rezdy.com/pricing/) |
| SIGMMA | ERP en la nube para agencias de Latam (página para México) | Profesional 25 USD por usuario/mes; Business 35 USD por usuario/mes | [comparasoftware.com/sigmmanet](https://www.comparasoftware.com/sigmmanet) |
| Travel Ibex | CRM/itinerarios, Costa Rica | "Precio inicial" 19 USD (sin periodo indicado) | [capterra.mx](https://www.capterra.mx/software/1020883/travel-ibex) |
| TravelJoy | CRM para asesores de viaje (EE. UU.) | 30 USD/mes, con prueba gratis | [g2.com](https://www.g2.com/products/traveljoy/pricing) |
| Toogo | Suite para DMC, operadores y agencias | Desde 159 EUR por usuario/mes (anual, 1 a 4 usuarios); 177 EUR mensual; 6 meses gratis | [capterra.co](https://www.capterra.co/software/160230/toogo) |
| PHPTRAVELS | Script de portal de viajes (licencia) | Pago único: 2.499 / 4.999 / 9.999 USD; quitar "Powered by" solo en el plan alto; hosting aparte | [phptravels.com/es/pricing](https://phptravels.com/es/pricing) |

No encontré precios públicos de proveedores colombianos de software para agencias. Otros que aparecen en directorios (Orbis Booking, OfiViaje, Siturweb, Tourplan, Gesvi) no publican precios en las fuentes consultadas. **No hay dato local; la referencia es regional e internacional.**

### 1.2 Lectura y justificación

- La banda de entrada del mercado está entre **19 y 49 USD/mes**. Las herramientas de reservas (Bókun, Rezdy) suben a **149–499 USD/mes** y además cobran **comisión por reserva (1 % a 3 %)**.
- Nuestro diferencial es **cero comisión por reserva**, más pagos locales (Nequi), facturación DIAN y español nativo. Por eso el precio es plano y no cobramos un porcentaje por reserva.
- La agencia pequeña colombiana es sensible al precio: el plan Inicial queda en la parte baja de la banda (unos 32 USD). El plan Profesional queda por debajo del START de Bókun más su comisión, para una agencia que vende alrededor de 20 millones de COP al mes (1,5 % ≈ 300.000 COP solo en comisión).
- Anual = **10 meses** (2 meses gratis), práctica estándar que mejora caja y retención.
- **Supuestos que hay que validar**: TRM de referencia **4.000 COP/USD** (se actualiza en configuración, no en código). Los precios están **antes de IVA**. El contador debe confirmar si aplica IVA del 19 % o la exclusión para servicios de computación en la nube (art. 476 E.T.). Mi confianza en el nivel de precios es de ~60 %: se valida con 10 entrevistas a agencias y la conversión de prueba a pago de las primeras 30 agencias (meta ≥ 15 %).

### 1.3 Planes

| Plan (`clave`) | Mensual COP | Anual COP | USD ref. mensual / anual | Para quién |
|---|---|---|---|---|
| Prueba gratis (`prueba`) | 0 (14 días, sin tarjeta) | — | — | Cualquier agencia nueva |
| Inicial (`inicial`) | 129.000 | 1.290.000 | 32 / 323 | Agencia de 1 a 2 personas que quiere vender en línea |
| Profesional (`profesional`) | 299.000 | 2.990.000 | 75 / 748 | Agencia establecida con asesores y dominio propio |
| Empresarial (`empresarial`) | 699.000 | 6.990.000 | 175 / 1.748 | Mayoristas u operadores con equipo grande y alto volumen DIAN |

La prueba usa las funciones de **Profesional** con los límites de la columna `prueba`. Al vencer, la agencia elige un plan pagado. Un cambio de plan a la baja que viole límites (p. ej. 40 productos y bajar a Inicial) se bloquea con un mensaje que dice qué sobra.

### 1.4 Claves de configuración por plan

Valores en `planes.limites` (JSONB). `null` = ilimitado. La agencia puede tener excepciones en `suscripciones.limites_personalizados` (solo superadmin, auditado). Límite efectivo = personalizado ?? plan.

| Clave | Tipo | prueba | inicial | profesional | empresarial | Qué controla |
|---|---|---|---|---|---|---|
| `max_usuarios` | int | 2 | 2 | 8 | 30 | Usuarios de panel (admin + empleado) activos |
| `max_productos` | int | 10 | 30 | 200 | null | Hoteles + paquetes + vuelos publicados o en borrador |
| `max_paginas` | int | 5 | 5 | 20 | null | Páginas del constructor (`paginas`) |
| `max_banners` | int | 3 | 3 | 15 | null | Promociones y banners activos |
| `almacenamiento_mb` | int | 500 | 1.024 | 5.120 | 20.480 | Imágenes y videos subidos |
| `modulo_vuelos` | bool | true | false | true | true | Módulo Vuelos y rutas `/vuelos` |
| `modulo_comunidad` | bool | true | false | true | true | Comunidad y videos |
| `modulo_empresas` | bool | true | false | true | true | Empresas y contactos (corporativo) |
| `temas_temporada` | bool | true | true | true | true | Temas de temporada |
| `roles_personalizados` | bool | false | false | true | true | Crear o editar roles más allá de admin/empleado |
| `modulo_iot` | bool | false | false | false | false | Telemetría IoT (interno, no se vende) |
| `subdominio` | bool | true | true | true | true | `<agencia>.<dominio-plataforma>` |
| `dominio_propio` | bool | false | false | true | true | Dominio propio con TLS |
| `dominios_adicionales` | int | 0 | 0 | 0 | 2 | Alias de dominio extra |
| `quitar_marca_plataforma` | bool | false | false | true | true | Ocultar "Hecho con AlikTours" en el pie |
| `pasarela_manual` | bool | true | true | true | true | Transferencia o consignación confirmada por la agencia |
| `pasarela_nequi` | bool | true | true | true | true | Nequi |
| `pasarela_paypal` | bool | true | true | true | true | PayPal |
| `pasarela_stripe` | bool | true (solo modo prueba) | false | true | true | Stripe (tarjeta) |
| `facturacion_electronica` | bool | true (solo simulada) | false | true | true | Módulo Facturación con proveedor tecnológico real |
| `max_documentos_dian_mes` | int | 20 (simulados) | 0 | 300 | 3.000 | Facturas y notas por mes calendario |
| `exportar_datos` | bool | true | true | true | true | Exportar reservas, clientes y facturas (CSV/JSON). Obligatorio por portabilidad: **nunca false** |
| `retencion_actividad_dias` | int | 30 | 30 | 180 | 730 | Historial visible en Actividad del sistema |
| `acceso_api` | bool | false | false | false | true | Llaves de API de solo lectura (fase posterior) |
| `soporte` | enum | `correo_72h` | `correo_72h` | `correo_chat_24h` | `prioritario_4h` | Canal y tiempo de primera respuesta en horas hábiles |

Sin límite de reservas ni comisión por reserva en ningún plan (mensaje comercial central).

**Aplicación de límites (backend)**: al crear un recurso que supere el límite, responder `403` con `{"codigo": "limite_plan", "clave": "max_productos", "limite": 30, "uso": 30, "plan": "inicial"}`. El frontend muestra "Tu plan Inicial permite 30 productos. Mejora tu plan para agregar más." con botón "Ver planes". Un módulo deshabilitado no aparece en `AdminSidebar` y su API responde `403 modulo_no_incluido`. **Nunca se borran datos** al bajar de plan: lo que sobra queda en solo lectura y despublicado.

### 1.5 Modelo de datos sugerido (para backend-architect)

- `planes`: `id, clave (único), nombre, precio_mensual_cop, precio_anual_cop, precio_mensual_usd_ref, precio_anual_usd_ref, stripe_price_mensual, stripe_price_anual, limites JSONB, visible, orden, activo`.
- `suscripciones` (1 por agencia): `id, id_agencia (único), id_plan, estado, ciclo (mensual|anual), metodo_cobro (stripe|manual), prueba_fin, periodo_fin, gracia_hasta, suspendida_en, cancelada_en, cancelar_al_final_periodo, stripe_customer_id, stripe_subscription_id, limites_personalizados JSONB, creado, actualizado`.
- `pagos_suscripcion`: `id, id_agencia, id_suscripcion, metodo (stripe|transferencia|nequi), monto_cop, moneda, periodo_desde, periodo_hasta, estado (pendiente_verificacion|aprobado|rechazado), referencia, comprobante_url, stripe_invoice_id, verificado_por, verificado_en, motivo_rechazo, factura_plataforma_id`.
- `eventos_stripe_billing`: `stripe_event_id (único), tipo, recibido_en, procesado_en, error`, para idempotencia.
- `auditoria_plataforma`: ver sección 4.3.
- `configuracion_plataforma`: `trm_referencia, datos_pago_manual (banco, cuenta, Nequi, titular), dias_gracia (7), dias_prueba (14), dias_suspension_a_cancelacion (30), dias_retencion_post_cancelacion (90)`.

Variables nuevas (documentar en `backend/.env.example` y `app/core/config.py`): `STRIPE_BILLING_SECRET_KEY`, `STRIPE_BILLING_WEBHOOK_SECRET`, `PLATAFORMA_DOMINIO_RAIZ`. Los `price_id` van en la tabla `planes`, no en `.env`. La cuenta de Stripe Billing de la plataforma es **distinta** de las credenciales de pasarela de cada agencia.

---

## 2. Ciclo de suscripción

### 2.1 Estados y transiciones

```
registro ──> prueba ──(pago)──> activa ──(pago falla / periodo vence sin pago manual)──> vencida
                │                  ▲                                                     │
                │                  └──────────────(pago)──────────────────────────────────┤
                └─(día 14 sin pago)──> suspendida <──(fin de gracia: 7 días)───────────────┘
                                        │   ▲
                         (pago)─────────┘   └── superadmin: suspender (con motivo)
activa ──(agencia cancela)──> activa con cancelar_al_final_periodo ──(fin de periodo)──> cancelada
suspendida ──(30 días sin pago)──> cancelada
cancelada ──(90 días)──> datos de la agencia eliminados o anonimizados (job, con aviso a 30 y 7 días)
```

Un job diario (idempotente, hora Colombia 00:30) aplica las transiciones por fecha: `prueba_fin`, `periodo_fin` (cobro manual), `gracia_hasta`, suspensión a cancelación y purga. Toda transición escribe en `auditoria_plataforma` (actor = `sistema`) y envía un correo al admin de la agencia.

### 2.2 Qué ve y qué puede hacer la agencia en cada estado

| Estado | Panel admin | Sitio público | Reservas y pagos de viajeros | Avisos |
|---|---|---|---|---|
| `prueba` | Completo según límites de prueba. Banner fijo: "Te quedan N días de prueba · Elegir plan" | Publicado en subdominio con marca de plataforma y franja "Sitio en periodo de prueba" | Funcionan; Stripe solo en modo prueba; facturación simulada | Correo en días 7, 12, 14 |
| `activa` | Completo según plan | Normal | Normal | Recordatorio 7 días antes de vencer (solo cobro manual) |
| `vencida` (gracia 7 días) | Completo. Banner rojo: "No pudimos cobrar tu plan. Actualiza el pago antes del DD/MM para evitar la suspensión" | Normal (el viajero no se entera) | Normal | Correo en días 0, 3 y 6 |
| `suspendida` | **Solo lectura**. Habilitado: Mi suscripción (pagar), exportar datos, Mi cuenta, emitir facturas DIAN de pagos ya recibidos (obligación legal de la agencia), atender PQR y cancelaciones ya abiertas | Página "Sitio temporalmente no disponible" con datos de contacto de la agencia. Sin catálogo ni reservas nuevas | Se siguen procesando webhooks de pagos y reembolsos ya iniciados y el vencimiento de 48 h. No se crean reservas nuevas | Correo al suspender y a los 15 y 25 días |
| `cancelada` | Solo "Exportar datos" y "Reactivar" hasta la purga | Fuera de línea (404 de plataforma) | Ninguna nueva | Correo a 30 y 7 días antes de la purga |

Regla clave: **una suspensión nunca pierde pagos de viajeros**. Los webhooks de pasarela de la agencia se procesan en cualquier estado.

### 2.3 Cobro con Stripe Billing

Requisito previo: Stripe no abre cuentas a empresas con sede en Colombia (ver `docs/PLAN-SAAS.md`). La plataforma necesita una entidad en un país soportado (p. ej. Stripe Atlas). Hasta entonces, **el cobro manual es el camino principal** y Stripe queda detrás de un flag (`STRIPE_BILLING_SECRET_KEY` vacío = oculto).

Flujo:
1. "Elegir plan" → `POST /api/v1/suscripcion/checkout {plan, ciclo}` crea una **Checkout Session** con `mode=subscription`, `line_items=[{price: planes.stripe_price_*, quantity: 1}]`, `client_reference_id=id_agencia`, `metadata.id_agencia`, `customer` reutilizado si existe y `success_url` / `cancel_url` a `/admin?modulo=suscripcion`. Sin trial de Stripe: nuestra prueba ya ocurrió sin tarjeta.
2. "Gestionar pago" → `POST /api/v1/suscripcion/portal` crea una sesión del **Customer Portal** (cambiar tarjeta, ver facturas, cancelar al final del periodo, cambiar de plan entre los `price` configurados).
3. Endpoint propio `POST /api/v1/plataforma/webhooks/stripe-billing` (separado del webhook de pagos de agencias). Verifica la firma con `STRIPE_BILLING_WEBHOOK_SECRET` y guarda `event.id` para responder 200 sin reprocesar duplicados.

| Evento | Acción |
|---|---|
| `checkout.session.completed` | Vincula `stripe_customer_id` y `stripe_subscription_id` a la agencia de `client_reference_id`. No activa por sí solo, salvo `payment_status=paid` |
| `customer.subscription.created` / `customer.subscription.updated` | Sincroniza plan (por `price.id` → `planes`), ciclo, `cancel_at_period_end` y fin de periodo. Mapeo de `status`: `active`→`activa`, `past_due`→`vencida`, `unpaid`→`suspendida`, `canceled`→`cancelada`, `incomplete`/`incomplete_expired`→sin cambio. Nota: en versiones recientes de la API el fin de periodo está en los *subscription items*; leerlo según la versión fijada |
| `customer.subscription.deleted` | `cancelada`, `cancelada_en=now` |
| `invoice.paid` | `activa`, limpia `gracia_hasta`, registra `pagos_suscripcion` (aprobado) y encola la factura de la plataforma (2.5) |
| `invoice.payment_failed` | Si estaba `activa`: `vencida`, `gracia_hasta = now + dias_gracia` (no se reinicia en reintentos). Correo con enlace al Portal |

Configurar en Stripe los reintentos inteligentes dentro de 7 días y "al agotar reintentos: marcar como `unpaid`", para que Stripe y nuestra gracia coincidan. Los eventos fuera de orden se resuelven comparando `event.created` con `suscripciones.actualizado`. Pruebas solo con mocks (la API de Stripe no es alcanzable en el entorno).

### 2.4 Cobro manual (transferencia / Nequi)

1. En "Mi suscripción", la agencia elige plan y ciclo y luego "Pagar por transferencia o Nequi". Ve el monto en COP y los datos de pago de `configuracion_plataforma` (nunca escritos en el código).
2. Registra el pago: referencia (obligatoria), fecha, comprobante (JPG/PNG/PDF ≤ 5 MB). Se crea `pagos_suscripcion` en `pendiente_verificacion`. Mientras tanto, si estaba en prueba o vencida, se mantiene sin transición por 72 h (no se suspende a quien ya reportó pago).
3. El superadmin aprueba: `periodo_fin = max(hoy, periodo_fin) + 1 mes | 12 meses`, estado `activa`. O rechaza con motivo obligatorio, que se envía por correo a la agencia.
4. Sin renovación automática: recordatorio 7 y 1 días antes de `periodo_fin`. Al vencer, pasa a `vencida` con la misma gracia.

### 2.5 Facturación DIAN de la plataforma a las agencias (consideración)

- Si la plataforma factura desde una persona jurídica colombiana, debe emitir **factura electrónica** a cada agencia por cada pago aprobado. Se puede reutilizar el centro de facturación existente con la plataforma como emisor (agencia "plataforma").
- Si cobra una entidad extranjera (Stripe Atlas), esa entidad no emite factura DIAN. La agencia colombiana podría tener que soportar la compra con **documento soporte** y asumir IVA por servicios del exterior. **Pendiente de concepto contable/tributario antes de lanzar** (dueño: legal/contador).
- Precios publicados "antes de IVA" hasta que se resuelva el punto de IVA (1.2).

---

## 3. Alta de una agencia (onboarding)

### 3.1 Página pública de venta (dominio raíz de la plataforma, ruta `/`; el sitio de cada agencia vive en su subdominio o dominio)

| Sección | Mensaje clave |
|---|---|
| Hero | "Tu agencia de viajes en línea, lista en una tarde." Subtítulo: sitio, reservas, pagos y facturación en un solo lugar. CTA "Prueba gratis 14 días · sin tarjeta" |
| Problema | Vender por WhatsApp y hojas de cálculo pierde reservas y tiempo |
| Cómo funciona | 3 pasos: crea tu cuenta → personaliza marca y productos → publica y cobra |
| Qué incluye | Constructor de sitio, hoteles, paquetes y vuelos, reservas y cancelaciones, PQR, clientes, promociones, mensajes, roles de equipo (solo módulos reales de la sección 0) |
| Pagos locales | Nequi, PayPal, transferencia y tarjeta (Stripe donde esté disponible). **Sin comisión por reserva de la plataforma**; las pasarelas cobran su propia tarifa |
| Facturación electrónica | "Preparada para factura electrónica DIAN a través de tu proveedor tecnológico habilitado." No prometer "factura incluida" mientras el conector sea simulado |
| Planes y precios | Tabla generada desde `GET /api/v1/planes` (nunca precios escritos a mano en el frontend), selector mensual/anual, "precios antes de IVA" |
| Seguridad y datos | Tus datos son tuyos: exporta cuando quieras. Tratamiento conforme a la Ley 1581 de 2012 |
| Preguntas frecuentes | Prueba, cancelación, dominio propio, migración, facturación, quién es responsable de los datos de los viajeros |
| CTA final + pie | Términos del servicio, acuerdo de tratamiento de datos, política de privacidad, contacto |

**Prohibido**: testimonios, logos de clientes o cifras de uso inventados. Capturas de pantalla con datos de muestra llevan la etiqueta "Ejemplo". Textos nuevos van a `docs/i18n-pendientes-<frente>.txt`.

### 3.2 Formulario de registro (`/registro-agencia`)

| Campo | Regla |
|---|---|
| Nombre comercial de la agencia | 2–80 caracteres, obligatorio |
| Subdominio deseado | `^[a-z0-9](-?[a-z0-9]){2,29}$`, único, lista reservada (`www, admin, api, app, superadmin, soporte, mail…`), verificación de disponibilidad en vivo |
| Nombre y apellido del responsable | Obligatorio |
| Correo | Obligatorio, único como admin de agencia, será el usuario `admin` |
| Celular | Obligatorio, formato E.164 (por defecto +57) |
| País y ciudad | País por defecto Colombia |
| Contraseña | Mismas reglas que el registro actual |
| Plan de interés | Preseleccionado desde `?plan=`; siempre arranca en `prueba` |
| Aceptación | Casillas **no** marcadas por defecto: Términos del servicio + Acuerdo de tratamiento de datos; Política de privacidad de la plataforma. Se guarda versión, fecha, IP |
| Antiabuso | Límite por IP (5/h), honeypot, captcha si se supera el umbral |

NIT, razón social y RNT **no** se piden en el registro (fricción). Se piden en el asistente y son condición para publicar (RNT) o facturar (NIT).

Resultado: se crean en una transacción `agencias` (estado `pendiente_verificacion`), `suscripciones` (`prueba`, `prueba_fin = verificación + 14 días`), el usuario admin y un `sitio_config` con plantilla base.

### 3.3 Verificación de correo

- Token de un solo uso, válido 24 h; se reutiliza la página `/verify`. Botón "Reenviar" (máx. 3/h).
- Sin verificar **no puede iniciar sesión**: `POST /auth/login` responde `403` ("Por favor verifica tu email antes de continuar") y el panel le ofrece reenviar el correo o escribir el código de 6 dígitos que llegó en el mismo correo. Al verificar (enlace o código) entra directo con la sesión iniciada. Por eso no hay estados intermedios "sin verificar" dentro del panel (asistente, publicar, pasarelas, invitar usuarios): todo eso exige una cuenta ya verificada.
- Además del enlace (token de 24 h) el correo trae un código de 6 dígitos (15 min, 5 intentos).
- **La prueba de 14 días empieza al verificar**, no al registrarse.
- Sin verificar a los 7 días: se elimina el registro (job) con aviso al día 5.

### 3.4 Asistente de primeros pasos (`/admin?modulo=bienvenida`, se puede saltar y retomar)

1. **Marca**: nombre visible, logo, colores, tipografía (reusa `sitio_config` del módulo Sitio web), con vista previa en vivo.
2. **Primer producto**: elegir hotel, paquete o vuelo (si el plan lo incluye). Formulario mínimo; opción "Usar ejemplo" que crea un producto etiquetado "Ejemplo" en borrador.
3. **Métodos de pago**: activar al menos uno (manual, Nequi, PayPal, Stripe si el plan lo incluye), con credenciales propias de la agencia y botón "Probar conexión".
4. **Facturación**: NIT, razón social, régimen, resolución de facturación y proveedor tecnológico, o "Lo configuro después" (el sitio puede publicarse; el módulo queda con aviso).
5. **Datos legales**: RNT (Registro Nacional de Turismo, obligatorio para publicar), política de tratamiento de datos de la agencia (plantilla editable con los datos de la agencia como responsable) y términos de venta.
6. **Publicar**: resumen del checklist y botón "Publicar mi sitio" (activo solo con los obligatorios completos).

### 3.5 Checklist de activación (visible en el Dashboard hasta completarse)

| # | Ítem | Obligatorio para publicar |
|---|---|---|
| 1 | Correo verificado | Sí |
| 2 | Marca configurada (nombre + logo o color) | Sí |
| 3 | ≥ 1 producto publicado que no sea "Ejemplo" | Sí |
| 4 | ≥ 1 método de pago activo y probado | Sí |
| 5 | RNT registrado | Sí |
| 6 | Política de tratamiento de datos publicada | Sí |
| 7 | Datos de facturación DIAN completos | No (aviso) |
| 8 | Invitar a un asesor | No |
| 9 | Dominio propio conectado (si el plan lo incluye) | No |

**Métrica de activación**: % de agencias verificadas que publican en ≤ 7 días (meta inicial 40 %). **Estrella polar** del SaaS: agencias activas que recibieron ≥ 1 reserva pagada en los últimos 30 días.

---

## 4. Consola superadmin (`/superadmin`, rol `superadmin`, fuera del panel de agencia)

### 4.1 Métricas (tablero)

| Métrica | Definición |
|---|---|
| Agencias por estado | Conteo de `prueba`, `activa`, `vencida`, `suspendida`, `cancelada` |
| MRR (COP) | Σ de suscripciones `activa` + `vencida`: mensual = precio; anual = precio/12; descuenta `limites_personalizados.precio_especial` si existe. En USD de referencia con la TRM configurada |
| Pruebas por vencer | `prueba` con `prueba_fin` ≤ 3 días (lista con enlace) |
| En gracia | `vencida` con `gracia_hasta` |
| Pagos manuales por verificar | `pagos_suscripcion.pendiente_verificacion` (con antigüedad; alerta > 24 h) |
| Conversión prueba → pago | Pruebas finalizadas en los últimos 30 días que pasaron a `activa` / total finalizadas |
| Cancelaciones del mes (churn) | Pasaron a `cancelada` en el mes / activas al inicio del mes |
| Activación | Ver 3.5 |

### 4.2 Lista de agencias

Columnas: nombre, subdominio/dominio, plan, ciclo, estado, método de cobro, fin de prueba/periodo, alta, último acceso, productos/usuarios (uso vs. límite). Filtros por estado, plan y método; búsqueda por nombre, subdominio, NIT o correo; exportar CSV.

Acciones (todas con confirmación, **motivo obligatorio** y registro en auditoría; las que afectan a la agencia le envían un correo):

| Acción | Regla |
|---|---|
| Suspender | Cualquier estado salvo `cancelada` → `suspendida`. Si hay Stripe, no cancela la suscripción en Stripe (solo pausa el acceso) |
| Reactivar | `suspendida`/`vencida` → `activa` (si hay periodo vigente o pago aprobado) o `prueba` (si la prueba no ha vencido) |
| Cambiar plan | Valida límites de uso contra el plan destino; con Stripe actualiza el `price` de la suscripción (sin prorrateo por defecto); con cobro manual aplica desde el siguiente periodo salvo "aplicar ya" |
| Extender prueba | +1 a +30 días, máximo 2 extensiones por agencia |
| Ajustar límites | Edita `limites_personalizados` (con diff visible) |
| Aprobar / rechazar pago manual | Ver 2.4 |
| Entrar como soporte | Abre el panel de la agencia con una sesión de soporte: token aparte, 60 min, **solo lectura por defecto**; la escritura requiere un segundo motivo. Banner fijo "Modo soporte: <superadmin>". Cada acción dentro queda en auditoría con `sesion_soporte_id`. La agencia ve en "Actividad del sistema" que hubo acceso de soporte. Nunca muestra contraseñas, secretos de pasarela ni llaves DIAN |

### 4.3 Registro de auditoría (`auditoria_plataforma`)

Campos: `id, fecha (UTC), actor_tipo (superadmin|sistema|stripe|agencia), actor_id, id_agencia, accion (p. ej. agencia.suspender, plan.cambiar, prueba.extender, soporte.iniciar, soporte.accion, pago_manual.aprobar, limites.ajustar, suscripcion.transicion), motivo, datos_antes JSONB, datos_despues JSONB, ip, user_agent, sesion_soporte_id`.

- **Solo inserción**: sin endpoints de edición ni borrado; el rol de BD de la aplicación sin `UPDATE`/`DELETE` sobre la tabla, si es viable.
- Vista en la consola con filtros (agencia, actor, acción, rango de fechas) y exportación CSV.
- Retención: 2 años (confirmar con legal). Nunca guarda secretos en `datos_antes`/`datos_despues` (enmascarar).

---

## 5. Legal (insumo para el equipo legal; no es texto final)

### 5.1 Roles en el tratamiento de datos (Ley 1581 de 2012 y Decreto 1074 de 2015)

| Datos | Responsable | Encargado |
|---|---|---|
| Viajeros y clientes de la agencia (identidad, contacto, documento/pasaporte, reservas, preferencias, PQR, mensajes) | **Agencia** | **Plataforma** |
| Usuarios del panel de la agencia y datos de facturación de la suscripción | **Plataforma** (relación directa con la agencia) | Proveedores de la plataforma |

Consecuencia de producto: la agencia publica su propia política de tratamiento de datos (paso 5 del asistente) y su sitio pide la autorización del viajero en su nombre. La plataforma guarda la evidencia de autorización (versión, fecha, IP) para que la agencia pueda probarla.

### 5.2 Términos del servicio SaaS: cláusulas necesarias

1. Objeto, definiciones (plataforma, agencia, viajero, contenido de la agencia).
2. Registro, cuenta, veracidad de datos y seguridad de credenciales.
3. Planes, precios, impuestos (IVA), moneda, cambios de precio con preaviso (p. ej. 30 días).
4. Prueba gratis: duración, qué pasa al vencer.
5. Pago, renovación automática (Stripe) o manual, mora, gracia, suspensión y reactivación.
6. Cancelación por la agencia (al final del periodo, sin reembolsos parciales salvo ley) y terminación por la plataforma (causas).
7. Devolución y portabilidad de datos al terminar; plazo de exportación y de eliminación (90 días).
8. Nivel de servicio (disponibilidad objetivo, mantenimientos, exclusiones) y soporte por plan.
9. Uso aceptable: prohibición de contenido ilegal, fraude y publicidad engañosa; obligación de cumplir la Ley 679 de 2001 y la Ley 1336 de 2009 (prevención de la explotación sexual de menores en turismo) y la normativa turística (RNT).
10. Responsabilidad de la agencia por sus productos, precios, condiciones de venta, cancelaciones, reembolsos y atención al viajero (la plataforma no es parte del contrato de viaje).
11. Pasarelas de pago de terceros (Stripe, PayPal, Nequi): contrato y tarifas propias de la agencia; la plataforma no custodia fondos.
12. Facturación electrónica: la agencia es la obligada a facturar ante la DIAN; la plataforma es herramienta, no proveedor tecnológico.
13. Propiedad intelectual (software de la plataforma; contenido y marca de la agencia) y licencia de uso; marca de plataforma en el pie según plan.
14. Confidencialidad.
15. Limitación de responsabilidad e indemnidad.
16. Acceso de soporte (modo soporte) con auditoría.
17. Modificación de los términos con preaviso.
18. Ley aplicable (Colombia), solución de controversias, notificaciones, cesión.
19. Remisión al Acuerdo de tratamiento de datos (anexo obligatorio).

### 5.3 Acuerdo de tratamiento de datos / contrato de transmisión: cláusulas necesarias

1. Partes y roles: agencia = responsable; plataforma = encargada (5.1).
2. Objeto, finalidades permitidas y prohibición de tratar datos para fines propios de la plataforma.
3. Categorías de titulares y datos, incluidos datos de **niños, niñas y adolescentes** (viajeros menores) y posibles datos sensibles (salud o alimentación en personalización): tratamiento reforzado.
4. Instrucciones documentadas de la agencia (la configuración de la plataforma cuenta como instrucción).
5. Deberes del encargado (art. 18 Ley 1581): seguridad, confidencialidad del personal, actualización y rectificación, no divulgación.
6. Deberes del responsable (art. 17): autorización de los titulares, aviso de privacidad, política publicada y, si aplica, inscripción en el Registro Nacional de Bases de Datos de la SIC.
7. Medidas de seguridad mínimas (cifrado en tránsito, control de acceso por agencia, aislamiento por `id_agencia`, respaldos, registro de accesos, sin datos de tarjeta en la plataforma).
8. Subencargados (hosting, correo, Stripe Billing, proveedor DIAN): lista, aviso previo de cambios y derecho de objeción.
9. Transferencias y transmisiones internacionales (ubicación de servidores; art. 26 Ley 1581).
10. Consultas y reclamos de titulares: la plataforma remite a la agencia en ≤ 2 días hábiles y la apoya para cumplir los plazos legales (10 y 15 días hábiles).
11. Incidentes de seguridad: aviso a la agencia en ≤ 48 h con la información disponible; la agencia reporta a la SIC.
12. Auditoría y evidencia de cumplimiento (a solicitud razonable).
13. Duración, devolución y supresión al terminar (exportación + eliminación en 90 días, salvo conservación legal).
14. Responsabilidad y régimen de indemnidad entre las partes.
15. Acceso de soporte: solo por necesidad, auditado y visible para la agencia.

---

## 6. Historias y criterios de aceptación (QA de punta a punta)

Convenciones: "agencia A" = agencia de prueba con admin `a@ejemplo.test`. Las fechas se simulan con reloj inyectable en el backend (`now()` sobreescribible en pruebas). Stripe siempre simulado con mocks.

### H1. Ver planes
- **Dado** el sitio de la plataforma, **cuando** abro `/` y voy a "Planes", **entonces** veo Inicial, Profesional y Empresarial con los precios de `GET /api/v1/planes` en COP, el selector mensual/anual (anual = 10 × mensual) y la nota "antes de IVA".
- **Dado** que el superadmin cambia el precio de Inicial, **cuando** recargo la página, **entonces** se ve el precio nuevo sin desplegar el frontend.
- **Dado** la página pública, **cuando** la reviso completa, **entonces** no hay testimonios ni logos de clientes, y toda captura con datos de muestra lleva la etiqueta "Ejemplo".

### H2. Registrar una agencia
- **Dado** el formulario, **cuando** escribo el subdominio `admin`, **entonces** veo "Este subdominio no está disponible" y no puedo enviar.
- **Dado** datos válidos y las casillas legales sin marcar, **cuando** envío, **entonces** el formulario pide aceptar los términos y no se crea nada.
- **Dado** datos válidos y las casillas marcadas, **cuando** envío, **entonces** se crean la agencia, la suscripción `prueba`, el usuario admin y el `sitio_config`; se registra la versión de los términos aceptados, y llega un correo de verificación.
- **Dado** 6 registros desde la misma IP en una hora, **cuando** envío el sexto, **entonces** recibo 429 o se pide captcha.

### H3. Verificar el correo
- **Dado** un token válido, **cuando** abro el enlace, **entonces** la cuenta queda verificada y `prueba_fin = ahora + 14 días`.
- **Dado** un token usado o de más de 24 h, **cuando** lo abro, **entonces** veo "Enlace vencido" y la opción de reenviar.
- **Dado** una cuenta sin verificar, **cuando** intento publicar o activar una pasarela, **entonces** se bloquea con "Verifica tu correo".

### H4. Asistente y publicación
- **Dado** una agencia verificada sin RNT, **cuando** llego al paso Publicar, **entonces** el botón "Publicar mi sitio" está deshabilitado e indica el ítem que falta.
- **Dado** el checklist obligatorio completo, **cuando** publico, **entonces** `https://<subdominio>.<dominio-raíz>` muestra el sitio con la marca configurada y la franja "Sitio en periodo de prueba".
- **Dado** que solo existe el producto "Ejemplo", **cuando** reviso el checklist, **entonces** el ítem 3 sigue pendiente.
- **Dado** que salí del asistente en el paso 3, **cuando** vuelvo a entrar, **entonces** retomo en el paso 3.

### H5. Límites del plan
- **Dado** la agencia A en Inicial con 30 productos, **cuando** creo el 31.º, **entonces** la API responde 403 `limite_plan` con `clave=max_productos` y el panel muestra el mensaje de mejora con "Ver planes".
- **Dado** la agencia A en Inicial, **cuando** abro el panel, **entonces** no veo Vuelos, Comunidad ni Empresas en el menú, y `GET` a sus APIs responde 403 `modulo_no_incluido`.
- **Dado** la agencia A en Profesional con 40 productos, **cuando** intento bajar a Inicial, **entonces** se bloquea indicando "Tienes 40 productos; Inicial permite 30".
- **Dado** un límite personalizado `max_productos=50` en Inicial, **cuando** creo el producto 31, **entonces** se permite.
- **Dado** Inicial, **cuando** reviso el pie del sitio público, **entonces** aparece "Hecho con AlikTours"; **y dado** Profesional con `quitar_marca_plataforma` activado, **entonces** no aparece.

### H6. Fin de la prueba
- **Dado** una agencia en `prueba` con `prueba_fin` = hoy y sin pago, **cuando** corre el job diario, **entonces** pasa a `suspendida`, el panel queda en solo lectura con "Mi suscripción" habilitado y el sitio muestra "Sitio temporalmente no disponible".
- **Dado** que reportó un pago manual hace menos de 72 h, **cuando** corre el job, **entonces** no se suspende.
- **Dado** prueba en el día 7, 12 y 14, **cuando** corre el job, **entonces** se envía exactamente un correo de aviso cada uno de esos días.

### H7. Suscribirse con Stripe
- **Dado** la agencia A en prueba, **cuando** elijo Profesional mensual, **entonces** se crea una Checkout Session `mode=subscription` con el `price` de Profesional y `client_reference_id = id de A`.
- **Dado** los webhooks simulados `checkout.session.completed` + `customer.subscription.created` + `invoice.paid`, **cuando** se procesan, **entonces** A queda `activa`, plan Profesional, con `stripe_customer_id`/`stripe_subscription_id` guardados y un `pagos_suscripcion` aprobado.
- **Dado** un webhook con firma inválida, **cuando** llega, **entonces** se responde 400 y no cambia nada.
- **Dado** el mismo `event.id` enviado dos veces, **cuando** llega la segunda vez, **entonces** se responde 200 sin efectos duplicados.
- **Dado** una agencia con Stripe, **cuando** pulso "Gestionar pago", **entonces** se crea una sesión del Customer Portal y se me redirige.
- **Dado** `customer.subscription.updated` con `cancel_at_period_end=true`, **cuando** se procesa, **entonces** el panel muestra "Tu plan termina el DD/MM" y A sigue `activa` hasta esa fecha.

### H8. Pago fallido, gracia y suspensión
- **Dado** A `activa`, **cuando** llega `invoice.payment_failed`, **entonces** A pasa a `vencida`, con `gracia_hasta = ahora + 7 días`, banner rojo en el panel, sitio público sin cambios y correo enviado.
- **Dado** un segundo `invoice.payment_failed` (reintento), **cuando** se procesa, **entonces** `gracia_hasta` no cambia.
- **Dado** A `vencida`, **cuando** llega `invoice.paid`, **entonces** vuelve a `activa` y desaparece el banner.
- **Dado** A `vencida` con `gracia_hasta` vencida, **cuando** corre el job, **entonces** pasa a `suspendida`.
- **Dado** A `suspendida` con una reserva pagada pendiente de webhook de su pasarela, **cuando** llega ese webhook, **entonces** el pago se registra y la factura DIAN de esa reserva se puede emitir.
- **Dado** A `suspendida`, **cuando** un viajero intenta crear una reserva, **entonces** la API la rechaza y el sitio no muestra el catálogo.
- **Dado** `customer.subscription.deleted`, **cuando** se procesa, **entonces** A queda `cancelada`.

### H9. Pago manual
- **Dado** A en prueba, **cuando** registro un pago por Nequi con referencia y comprobante PDF de 2 MB, **entonces** queda `pendiente_verificacion` y aparece en la consola del superadmin.
- **Dado** un comprobante de 8 MB o en formato `.exe`, **cuando** lo subo, **entonces** se rechaza con un mensaje claro.
- **Dado** un pago pendiente, **cuando** el superadmin lo aprueba (anual), **entonces** A queda `activa` con `periodo_fin = hoy + 12 meses`, se registra en auditoría y A recibe un correo.
- **Dado** un pago pendiente, **cuando** el superadmin lo rechaza sin motivo, **entonces** no se permite; con motivo, A recibe el correo con el motivo.
- **Dado** A con cobro manual y `periodo_fin` en 7 días, **cuando** corre el job, **entonces** recibe un recordatorio.

### H10. Cancelar y eliminar datos
- **Dado** A `suspendida` por 30 días, **cuando** corre el job, **entonces** pasa a `cancelada` y solo ve "Exportar datos" y "Reactivar".
- **Dado** A `cancelada`, **cuando** exporto, **entonces** descargo reservas, clientes, productos y facturas en CSV/JSON.
- **Dado** A `cancelada` hace 90 días, **cuando** corre el job, **entonces** sus datos se eliminan o anonimizan, se enviaron avisos a 30 y 7 días y queda un registro de auditoría (sin datos personales).

### H11. Consola superadmin
- **Dado** 3 agencias en prueba (una vence en 2 días), 2 activas (Profesional mensual y Empresarial anual) y 1 suspendida, **cuando** abro el tablero, **entonces** veo los conteos por estado, el MRR = 299.000 + 582.500 = 881.500 COP y 1 prueba por vencer.
- **Dado** un usuario `admin` de agencia, **cuando** abre `/superadmin` o llama a sus APIs, **entonces** recibe 403.
- **Dado** la lista, **cuando** filtro por estado `vencida`, **entonces** solo aparecen agencias vencidas.
- **Dado** A en prueba, **cuando** extiendo la prueba 10 días con motivo, **entonces** `prueba_fin` aumenta 10 días y hay un registro `prueba.extender` con antes y después; un tercer intento de extensión se bloquea.
- **Dado** A activa, **cuando** la suspendo con motivo, **entonces** queda `suspendida`, recibe un correo y la auditoría registra `agencia.suspender`.
- **Dado** A suspendida con periodo vigente, **cuando** la reactivo, **entonces** queda `activa`.

### H12. Entrar como soporte
- **Dado** el superadmin, **cuando** pulsa "Entrar como soporte" en A con motivo, **entonces** abre el panel de A con el banner "Modo soporte", en solo lectura, y la auditoría registra `soporte.iniciar`.
- **Dado** el modo soporte en solo lectura, **cuando** intenta editar un producto, **entonces** se bloquea hasta habilitar escritura con un segundo motivo; después, cada edición queda como `soporte.accion` con `sesion_soporte_id`.
- **Dado** 60 minutos de sesión, **cuando** vence, **entonces** el token deja de servir.
- **Dado** el modo soporte, **cuando** abre la configuración de pasarelas o de facturación, **entonces** los secretos aparecen enmascarados.
- **Dado** el admin de A, **cuando** abre "Actividad del sistema", **entonces** ve que hubo un acceso de soporte, con fecha y duración.

### H13. Auditoría
- **Dado** cualquier registro de auditoría, **cuando** se intenta `PUT`/`DELETE` por la API, **entonces** no existe el endpoint (404/405).
- **Dado** el filtro por agencia A y un rango de fechas, **cuando** exporto CSV, **entonces** el archivo contiene solo esos registros, sin secretos.

### H14. Aislamiento entre agencias (regresión obligatoria)
- **Dado** los admins de A y B, **cuando** el admin de A pide por ID un producto, reserva, cliente o pago de B (con su cabecera `X-Agencia` o forzando la de B), **entonces** recibe 404 o 403 y nunca datos de B.
- **Dado** el sitio de A, **cuando** consulto la API pública con el subdominio de A, **entonces** solo veo el catálogo de A.

---

## 7. Orden sugerido para la tanda y pendientes

| Frente (rama) | Alcance | Depende de |
|---|---|---|
| `saas/planes-suscripcion` | Secciones 1.4–1.5 y 2 (modelos, límites, job, Stripe Billing con mocks, pago manual) | multi-agencia |
| `saas/onboarding` | Sección 3 (página de venta, registro, verificación, asistente, checklist) | planes (lee `GET /planes`) |
| `saas/superadmin` | Sección 4 | planes, multi-agencia |
| Legal | Sección 5 (redacción final) + concepto tributario 2.5 | — |

**No se construye en esta tanda**: API pública para agencias (`acceso_api`), marketplace de plantillas, cobro por comisión, facturas DIAN de la plataforma en producción (hasta el concepto contable), multimoneda en la suscripción.

| Pregunta abierta | Dueño | Antes de |
|---|---|---|
| ¿IVA 19 % o exclusión por computación en la nube? | Contador | Publicar precios |
| ¿Qué entidad factura (Colombia o Stripe Atlas)? Efecto DIAN para la agencia | Legal + líder | Activar Stripe Billing |
| TRM de referencia y política de ajuste anual de precios | Producto | Lanzamiento |
| Validar precios con 10 entrevistas a agencias (meta: ≥ 6 dicen que Inicial o Profesional "vale la pena") | Producto | Precio final |
| Plazos de conservación legal tras la cancelación (contables y tributarios de la agencia) | Legal | Job de purga |
