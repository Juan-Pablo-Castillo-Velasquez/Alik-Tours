# Alik Tours → plataforma SaaS para agencias de viajes

Decisiones (dic 2026):
1. **Fase 1: constructor de sitio** (como WordPress/PrestaShop para agencias): el admin edita marca, páginas y secciones sin código. Modelos con `id_agencia` opcional para la fase 2 (multi-agencia).
2. **Pasarelas**: capa adaptable con **Stripe** (modo prueba) y simulada; lista para Wompi/Mercado Pago. Stripe no acepta empresas con sede en Colombia: para cobrar con Stripe se necesita una empresa en un país soportado (p. ej. Stripe Atlas).
3. **Facturación electrónica DIAN**: centro completo listo para un proveedor tecnológico habilitado; conector simulado mientras tanto (las facturas simuladas NO tienen validez ante la DIAN).
4. **Reservas pendientes vencen a las 48 h** (configurable).

Frentes (cada uno en su rama, PR a main):
- `saas/constructor` — marca, páginas y secciones (frontend-developer, backend-architect, ux-architect).
- `saas/pagos-stripe` — pasarelas, webhooks, ciclo de pago y vencimiento (payments-billing-engineer).
- `saas/facturacion-dian` — centro de facturación y políticas (payments-billing-engineer, legal-compliance-checker).

Contrato compartido: `backend/app/services/eventos_pago.py` (pago aprobado / reversado).
