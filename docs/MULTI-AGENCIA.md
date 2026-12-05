# Multi-agencia (fase 2 del SaaS)

Varias agencias de viajes usan la misma instalación (misma base de datos,
mismo backend) y cada una ve solo sus datos. Base compartida con columna
`id_agencia`, no esquema por agencia.

## Piezas

| Pieza | Dónde |
|---|---|
| Tabla `agencias` y mixins `DeAgencia` / `DeAgenciaOCompartido` | `backend/app/models/agencia_model.py` |
| Resolución de la agencia, filtro central y asignación automática | `backend/app/core/agencia.py` |
| Migración | `backend/alembic/versions/f4a7c2d9e1b3_multi_agencia.py` (revises `d1e2f3a4b5c6`) |
| Plataforma (superadmin) | `backend/app/routes/plataforma_route.py`, `backend/app/services/plataforma_service.py` |
| Primer superadmin | `backend/scripts/crear_superadmin.py` |
| Frontend (cabecera X-Agencia) | `alecktourfrondend/src/app/api/v1/agencia.ts` |

## Agencia de cada petición

La dependencia global `agencia_actual` (registrada en `FastAPI(dependencies=...)`)
resuelve, en este orden:

1. Cabecera `X-Agencia: <slug>` (slug inexistente → 404).
2. `Host` igual al `dominio_personalizado` de una agencia.
3. Subdominio `<slug>.<DOMINIO_BASE>` si la variable `DOMINIO_BASE` está definida
   (subdominio inexistente → 404; `www` y el dominio base solo → agencia 1).
4. Agencia 1 (Alik Tours). Producción actual sigue igual sin configurar nada.

Agencia `suspendida` → 403 (`codigo` `agencia_suspendida` o
`agencia_cancelada`) en todo, salvo `/health`, `/api/plataforma/*` y las rutas
de pago de la suscripción (lista en docs/API-SAAS.md §2.1).

La dependencia es `async` a propósito: el ContextVar que fija la hereda todo lo
que corre después (dependencias y rutas síncronas en el threadpool).

## Aislamiento (mecanismo central)

- `do_orm_execute` agrega `with_loader_criteria(DeAgencia, id_agencia == actual)`
  a TODA consulta ORM: `query()`, `select()`, `get()`, joins, alias, subconsultas,
  conteos y también `update()`/`delete()` masivos. Probado en
  `tests/unit/test_filtro_agencia.py`.
- `before_flush` pone la agencia actual a toda fila nueva sin agencia y lanza
  `PermissionError` si se intenta crear una fila de OTRA agencia desde una petición.
- Sin agencia en el contexto (pruebas unitarias, scripts) no se filtra y lo nuevo
  queda en la agencia 1.
- Saltar el filtro en una consulta concreta: `.execution_options(**TODAS_LAS_AGENCIAS)`
  (solo plataforma, login de superadmin, `get_current_usuario`, webhook).
- **Consultas de texto (`text(...)`) no pasan por el filtro**: deben filtrar a mano
  con `id_agencia_sql()`. Hoy: `reserva_detail_repository.py`, la vista
  `vista_paquetes_populares` (ahora expone `id_agencia`), `contenido_ejemplo.py`.
  `security._estado_vigente` lee la agencia del usuario a propósito sin filtro.
- Caché (`app/core/cache.py`): claves de la agencia 1 sin cambios; las demás con
  prefijo `ag<id>:`. Sin contexto, `delete_pattern` invalida en todas.
- Procesos en segundo plano: el vencimiento de reservas recorre cada agencia con
  `usar_agencia(id)` (`vencer_reservas_todas_las_agencias`). El webhook de Stripe
  busca el pago en todas las agencias y fija la agencia del pago (nunca la de la
  cabecera) antes de procesarlo, invalidar caché y notificar.
- Facturación: `config_facturacion` es una fila por agencia (único) y la
  numeración es por agencia (`uq_factura_prefijo_consecutivo` incluye `id_agencia`).
- Sitio: `sitio_config`, `paginas` (slug único por agencia) y `secciones` por agencia.

## Sesiones

- El JWT lleva `agencia` (id de la agencia del usuario). Un token de otra agencia
  → 403 "Tu sesión pertenece a otra agencia". Los tokens viejos sin el claim se
  validan contra la agencia guardada en la BD (también 403).
- Enlaces de verificación y de recuperación de contraseña llevan la agencia.
- Correo y usuario son únicos **por agencia**: la misma persona puede registrarse
  en dos agencias.
- Rol `superadmin` (de plataforma): usuario con `id_agencia` NULL. Inicia sesión
  desde cualquier agencia, actúa como admin en la agencia de la cabecera y usa
  `/api/plataforma`. Ningún admin de agencia puede asignarlo ni verlo en su
  lista de roles. El primero se crea con `scripts/crear_superadmin.py`.

## Decisión por tabla

**Por agencia (`id_agencia` obligatorio, FK a `agencias`)**: clientes, empleados,
preferencias_cliente, hoteles, imagenes_hotel, hotel_caracteristicas, habitaciones,
imagenes_habitacion, paquetes (y paquete_servicios, paquete_hotel,
itinerario_paquete, paquete_inclusiones, salidas_paquete, imagenes_paquete,
paquete_vuelos), servicios, proveedores, servicio_proveedor, destinos (cada agencia
define los suyos), ofertas_vuelo, reservas (y reserva_habitaciones,
reserva_servicios, reserva_conceptos, viajeros_reserva, historial_reservas,
solicitudes_cancelacion), pagos, reembolsos, facturas_electronicas,
config_facturacion, metodos_pago_guardados, favoritos, resenas, publicaciones y
comentarios de comunidad (y sus imágenes, videos_agencia), mensajes_chat,
notificaciones, pqrs, pqr_actuaciones, banners_publicitarios, temas_color (clave
única por agencia), configuracion_sistema (clave única por agencia; reglas de
reserva y vencimiento por agencia), solicitudes_corporativas, sitio_config,
paginas, secciones, dispositivos_iot, lecturas_iot, roles_permisos (cada agencia
decide los permisos de sus roles; la agencia forma parte de la llave).

Las tablas hijas también llevan la columna (no solo la tabla padre): así una
ruta que busca un hijo por su id (`DELETE /hoteles/{id}/galeria/{img}`) queda
filtrada sin depender de un join.

**Por agencia o compartido (`id_agencia` NULL = de todas)**: `roles`. Los diez roles
que trae el producto (admin, cliente, empleado, supervisor, gerente,
agente_ventas, soporte, guia_turistico, auditor, marketing) y `superadmin` son
compartidos y no se pueden borrar; los que crea una agencia son solo suyos.

**De la cuenta (`id_agencia` nulo solo para plataforma)**: `usuarios`.

**Globales (catálogos o plataforma)**: `agencias`, `permisos` (catálogo fijo que
conoce el código), `categoria_servicio`, `tipo_habitacion`,
`caracteristicas_hotel`, `metodos_pago` (catálogo de medios), `usuarios_roles`,
`sesiones_usuario` y `recuperacion_password` (cuelgan del usuario, cuyo id es
global), `eventos_pasarela` (idempotencia de webhooks: llega antes de saber la
agencia).

## Plataforma (`/api/plataforma`, solo superadmin)

- `GET /agencias`, `GET /agencias/{id}`
- `POST /agencias` — cuerpo: `slug`, `nombre`, `dominio_personalizado?`, `plan?`
  (por defecto "fundador"), datos de contacto y `admin {correo_electronico,
  password, username?}`. Siembra `sitio_config`, la página de inicio con los
  bloques del producto, los permisos de los roles del sistema (copiados de la
  agencia 1), los temas base (solo colores e ícono) y el admin de la agencia.
  Slug repetido o dominio en uso → 409; slugs reservados (www, api, admin...) → 422.
- `POST /agencias/{id}/suspender` (`{motivo?}`) y `POST /agencias/{id}/reactivar`.

## Frontend

`src/app/api/v1/agencia.ts`: el cliente envía `X-Agencia` si hay `?agencia=slug`
en la URL (se guarda en sessionStorage; `?agencia=` vacío la olvida), una
guardada en la pestaña o `VITE_AGENCIA` en el build. Por defecto no envía nada.

## Migración

`f4a7c2d9e1b3`: crea la agencia 1 con los datos de contacto del sitio, llena
`id_agencia = 1` en todo, vuelve únicos por agencia los campos que lo eran en
toda la base y crea el rol superadmin. El downgrade se niega si existe alguna
agencia distinta de la 1 (los datos chocarían) y borra las cuentas de plataforma.

## Pendientes para el siguiente equipo

- UI de plataforma (el backend de planes, suscripciones, alta pública y
  consola superadmin ya existe: docs/API-SAAS.md). `agencias.plan` es ahora
  una copia de la clave del plan de `suscripciones`, y `agencias.estado` lo
  mantiene el ciclo de suscripción (suspendida/cancelada → "suspendida").
- URLs de retorno de Stripe por agencia (hoy salen de `FRONTEND_URL`).
- Correos: ya salen con la marca de la agencia del usuario (asunto, cabecera,
  firma y nombre del remitente; la dirección sigue siendo `MAIL_FROM`) y con
  enlaces a su sitio (dominio propio, subdominio o `FRONTEND_URL?agencia=slug`).
  La marca se resuelve con la sesión ANTES de pasar al hilo del envío
  (`app/services/marca.py`: `en_hilo`, `usar_marca`, `marca_de_agencia`,
  `marca_de_objeto`). Los correos de la plataforma a la agencia
  (`correo_suscripcion`) usan `marca_plataforma()` ("AlikTours").
- Archivos subidos (`/uploads`) no están separados por agencia (las rutas son
  aleatorias, pero comparten carpeta).
- CORS para dominios personalizados: `CORS_ORIGINS` debe incluir cada dominio.
- `session.get()` devuelve un objeto del mapa de identidad sin volver a filtrar:
  en producción cada petición abre sesión nueva, así que no aplica; no reutilizar
  sesiones entre agencias.
