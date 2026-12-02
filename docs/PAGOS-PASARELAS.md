# Pagos: pasarelas, webhook, reembolsos y vencimiento

## Pasarelas
- `backend/app/services/pasarelas/`: interfaz `Pasarela` (abrir sesión de pago, verificar webhook, reembolsar), `StripePasarela` (Stripe Checkout alojado, SDK oficial `stripe`) y `SimuladaPasarela` (Nequi/PayPal/PSE/tarjeta de prueba). Para Wompi o Mercado Pago: otra clase con la misma interfaz y su nombre en `obtener_pasarela`.
- `PASARELA_PAGOS=stripe|simulada` (por defecto `simulada`). Con `stripe` y `STRIPE_SECRET_KEY` definida, el checkout ofrece "Tarjeta (Stripe)" además de Nequi y PayPal.
- `PAGOS_SIMULADOS=true` solo para demos y E2E: los pagos simulados se aprueban al instante. Por defecto (false) todo pago simulado queda `procesando` hasta que el equipo lo confirma en el panel.

**Stripe y Colombia.** Stripe no abre cuentas a empresas con sede en Colombia. En modo de prueba funciona; para cobrar en vivo se necesita una entidad en un país soportado (p. ej. con Stripe Atlas) o pasar a una pasarela local (Wompi, Mercado Pago) con la misma interfaz.

**Montos.** Stripe trata COP como moneda de dos decimales: se envían centavos (pesos × 100). Fuente: https://docs.stripe.com/currencies.

## Variables de entorno (solo nombres; nunca llaves reales en el repo)
`PASARELA_PAGOS`, `PAGOS_SIMULADOS`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PUBLISHABLE_KEY`, `FRONTEND_URL` (URL de retorno de Checkout), `VENCER_RESERVAS_EN_SEGUNDO_PLANO` (opcional).

## Webhook de Stripe
1. En el panel de Stripe (modo prueba) → Developers → Webhooks → Add endpoint: `https://<backend>/api/pagos/webhook/stripe`.
2. Eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `charge.refunded`.
3. Copiar el "Signing secret" (`whsec_...`) a `STRIPE_WEBHOOK_SECRET`.
4. En local: `stripe listen --forward-to localhost:8000/api/pagos/webhook/stripe` (la CLI imprime su propio `whsec_...`).

El endpoint no usa sesión ni límite de envíos; lo protege la firma (tolerancia 5 min) y un tope de 256 KB del cuerpo. Cada evento se guarda en `eventos_pasarela` (único por id) en la misma transacción que sus efectos: los repetidos se ignoran. El pago solo se aprueba por webhook (nunca por volver a la página de éxito) y si el monto y la moneda coinciden.

## Reglas del ciclo de pago
- Anticipo del 50 % en pesos enteros (ROUND_HALF_UP); el saldo absorbe la diferencia.
- Ningún pago supera el saldo; se valida con la reserva bloqueada (`SELECT ... FOR UPDATE`, orden reserva → pago).
- Cancelar una reserva cancela sus pagos pendientes/en proceso; cada pago aprobado queda con un reembolso pendiente (`reembolsos`) y se emite `eventos_pago.pago_reversado`. El admin lo ejecuta con `POST /api/reembolsos/{id}/ejecutar` (Stripe lo devuelve; en otros medios se anota la referencia de la transferencia).
- Reservas `pendiente` vencen a las 48 h (`reservas_vencimiento_horas` en Configuración del sistema) si no tienen pagos aprobados ni en proceso: se cancelan y liberan el cupo. Corre al cotizar, al consultar disponibilidad, al listar reservas y cada 10 min. Las reservas pendientes creadas antes de la migración no tienen vencimiento.
