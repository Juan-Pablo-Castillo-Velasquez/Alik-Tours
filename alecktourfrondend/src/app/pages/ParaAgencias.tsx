import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, Check, Circle, Plus } from "lucide-react";
import MarcoPlataforma from "../components/plataforma/MarcoPlataforma";
import TablaPlanes, { SelectorCiclo } from "../components/plataforma/TablaPlanes";
import { useSeoMeta } from "../hooks/useSeoMeta";
import { usePlanes } from "../hooks/usePlanes";
import { DIAS_PRUEBA, NOMBRE_PLATAFORMA, type Ciclo } from "../content/plataforma";

// Página pública de venta de la plataforma (SaaS para agencias de viajes).
// Ruta: /para-agencias (/plataforma redirige aquí). No reemplaza el inicio de
// la agencia ("/"): cada agencia sigue mostrando su propio sitio en su
// dominio, y esta página vive aparte con la identidad de la plataforma.
// Fuente del mensaje: docs/SAAS-PRODUCTO.md 3.1. Sin testimonios, logos de
// clientes ni cifras de uso: la plataforma aún no tiene clientes que mostrar.

const ENLACES = [
  { href: "#modulos", texto: "Qué incluye" },
  { href: "#planes", texto: "Planes" },
  { href: "#preguntas", texto: "Preguntas" },
];

const PASOS = [
  {
    titulo: "Crea tu cuenta",
    texto: `Nombre de la agencia, subdominio y tu correo. La prueba de ${DIAS_PRUEBA} días empieza cuando confirmas el correo.`,
  },
  {
    titulo: "Pon tu marca y tus productos",
    texto: "Logo, colores, hoteles, paquetes y vuelos. El asistente de primeros pasos te dice qué falta.",
  },
  {
    titulo: "Publica y cobra",
    texto: "Activa Nequi, PayPal, transferencia o tarjeta, publica tu sitio y empieza a recibir reservas.",
  },
];

const MODULOS: { grupo: string; items: { nombre: string; detalle: string }[] }[] = [
  {
    grupo: "Tu sitio",
    items: [
      { nombre: "Constructor de sitio", detalle: "Marca, páginas y secciones sin programar, con tu subdominio o dominio propio." },
      { nombre: "Promociones y banners", detalle: "Ofertas con fechas de inicio y fin que aparecen solas en el sitio." },
      { nombre: "Temas de temporada", detalle: "Cambia el ambiente del sitio para Navidad, vacaciones o Halloween." },
    ],
  },
  {
    grupo: "Vende y cobra",
    items: [
      { nombre: "Hoteles, paquetes y vuelos", detalle: "Catálogo con habitaciones, salidas, itinerarios y ofertas aéreas." },
      { nombre: "Reservas y cancelaciones", detalle: "Reservas web o por asesor, solicitudes de cancelación y vencimiento de pagos a 48 h." },
      { nombre: "Pagos y reembolsos", detalle: "Nequi, PayPal, transferencia y tarjeta (Stripe), con reembolsos totales o parciales." },
      { nombre: "Facturación electrónica", detalle: "Facturas y notas crédito con numeración por agencia, lista para tu proveedor tecnológico." },
    ],
  },
  {
    grupo: "Opera con tu equipo",
    items: [
      { nombre: "Panel con indicadores", detalle: "Reservas próximas, pagos pendientes y actividad reciente en una sola vista." },
      { nombre: "Clientes, PQR y mensajes", detalle: "Historial de cada viajero, peticiones con plazos legales y chat con el asesor." },
      { nombre: "Usuarios, roles y permisos", detalle: "Asesores con un panel recortado y permisos por rol; registro de actividad." },
    ],
  },
];

const PREGUNTAS = [
  {
    p: "¿Cómo funciona la prueba gratis?",
    r: `Dura ${DIAS_PRUEBA} días desde que confirmas tu correo, no pide tarjeta y usa las funciones del plan Profesional con límites de prueba (2 usuarios, 10 productos y facturación simulada). Al terminar eliges un plan pago; si no lo haces, la cuenta queda suspendida y tus datos se conservan.`,
  },
  {
    p: "¿Puedo cancelar cuando quiera?",
    r: "Sí. La cancelación aplica al final del periodo que ya pagaste y no hay permanencia mínima. Antes de irte puedes exportar tus reservas, clientes, productos y facturas.",
  },
  {
    p: "¿Puedo usar mi propio dominio?",
    r: "Todos los planes incluyen un subdominio. Los planes Profesional y Empresarial permiten conectar tu dominio propio con certificado de seguridad.",
  },
  {
    p: "Ya vendo por WhatsApp y Excel, ¿cómo paso mi información?",
    r: "Por ahora los hoteles, paquetes y vuelos se cargan desde el panel. El asistente de primeros pasos te guía, y siempre puedes exportar tus datos en CSV o JSON.",
  },
  {
    p: "¿La plataforma emite mis facturas electrónicas?",
    r: "La obligada a facturar ante la DIAN es tu agencia. La plataforma prepara y envía los documentos a través del proveedor tecnológico habilitado que contrates; no es proveedor tecnológico ni factura a tu nombre.",
  },
  {
    p: "¿Quién es responsable de los datos de mis viajeros?",
    r: "Tu agencia es la responsable del tratamiento y la plataforma es encargada (Ley 1581 de 2012): tratamos esos datos solo para prestarte el servicio y según tus instrucciones. Lo detalla el Acuerdo de tratamiento de datos.",
  },
  {
    p: "¿Cobran comisión por cada reserva?",
    r: "No. Pagas una tarifa plana según tu plan, sin límite de reservas. Las pasarelas de pago (Nequi, PayPal, Stripe) cobran su propia tarifa según el contrato que tengas con ellas.",
  },
];

/** Maqueta de la interfaz real del panel (asistente y una reserva), con datos de ejemplo. */
function MaquetaPanel() {
  const pasos = [
    { t: "Marca y logo", ok: true },
    { t: "Datos legales y RNT", ok: true },
    { t: "Primer producto", ok: true },
    { t: "Métodos de pago", ok: false },
    { t: "Publicar sitio", ok: false },
  ];
  return (
    <figure className="entrada-maqueta relative" aria-label="Maqueta de ejemplo del panel de una agencia">
      <div className="rounded-[1.75rem] border border-border bg-card p-5 pb-24 shadow-[0_24px_60px_-28px_rgba(22,33,43,0.45)] sm:p-6 sm:pb-24">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-bold text-foreground">Primeros pasos</p>
          <span className="rounded-full border border-[var(--plataforma-calendula)] bg-[color-mix(in_srgb,var(--plataforma-calendula)_22%,white)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--plataforma-tinta)]">
            Ejemplo
          </span>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-3/5 rounded-full bg-primary" />
          </div>
          <span className="cifras text-xs font-semibold text-muted-foreground">3 de 5</span>
        </div>
        <ul className="mt-4 divide-y divide-border text-sm">
          {pasos.map((p) => (
            <li key={p.t} className="flex items-center gap-3 py-2.5">
              {p.ok ? (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Check className="h-3 w-3" aria-hidden />
                </span>
              ) : (
                <Circle className="h-5 w-5 text-muted-foreground/60" aria-hidden />
              )}
              <span className={p.ok ? "text-muted-foreground line-through decoration-1" : "font-medium text-foreground"}>{p.t}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="absolute -bottom-10 -left-4 w-[78%] rounded-2xl border border-border bg-card p-4 shadow-[0_18px_40px_-24px_rgba(22,33,43,0.5)] sm:-left-10">
        <div className="flex items-center justify-between">
          <p className="cifras text-xs font-semibold text-muted-foreground">Reserva #1042</p>
          <span className="rounded-full bg-[color-mix(in_srgb,var(--success)_14%,white)] px-2 py-0.5 text-[11px] font-semibold text-[var(--success)]">
            Pagada
          </span>
        </div>
        <p className="mt-1.5 text-sm font-semibold text-foreground">Paquete Cartagena, 4 días</p>
        <p className="cifras mt-0.5 text-xs text-muted-foreground">2 viajeros · Nequi · $ 3.000.000</p>
      </div>
      <figcaption className="sr-only">
        Datos de ejemplo: no corresponden a una agencia ni a un viajero real.
      </figcaption>
    </figure>
  );
}

export default function ParaAgencias() {
  const [ciclo, setCiclo] = useState<Ciclo>("mensual");
  const { planes, origen } = usePlanes();

  useSeoMeta({
    title: "Software para agencias de viajes: sitio, reservas, pagos y factura electrónica",
    description: `Crea el sitio de tu agencia con reservas de hoteles, paquetes y vuelos, cobra con Nequi, PayPal o tarjeta y prepárate para la factura electrónica DIAN. Sin comisión por reserva. Prueba gratis ${DIAS_PRUEBA} días.`,
    path: "/para-agencias",
    nombreSitio: NOMBRE_PLATAFORMA,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: NOMBRE_PLATAFORMA,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      inLanguage: "es-CO",
      offers: planes.map((p) => ({
        "@type": "Offer",
        name: p.nombre,
        price: p.precio_mensual_cop,
        priceCurrency: "COP",
      })),
    },
  });

  return (
    <MarcoPlataforma cabecera={{ enlaces: ENLACES }}>
      {/* Hero */}
      <section aria-labelledby="titulo-hero" className="overflow-hidden">
        <div className="mx-auto grid max-w-6xl items-center gap-16 px-4 pb-28 pt-14 sm:px-6 md:pt-20 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <h1 id="titulo-hero" className="titular text-[clamp(2.5rem,6vw,4.5rem)] text-foreground">
              Tu agencia de viajes en línea, lista en una tarde.
            </h1>
            <p className="texto-medida mt-6 text-lg leading-relaxed text-muted-foreground">
              Sitio web, reservas de hoteles, paquetes y vuelos, pagos y facturación electrónica en un solo panel.
              Sin programar y sin comisión por reserva.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link
                to="/registro-agencia"
                className="no-underline group inline-flex min-h-[52px] items-center gap-2 rounded-full bg-primary px-7 text-base font-semibold text-primary-foreground transition-colors hover:bg-[var(--plataforma-laguna-profunda)]"
              >
                Prueba gratis {DIAS_PRUEBA} días
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </Link>
              <a
                href="#planes"
                className="no-underline inline-flex min-h-[52px] items-center rounded-full px-5 text-base font-semibold text-foreground hover:text-primary"
              >
                Ver planes y precios
              </a>
              <Link
                to="/?agencia="
                className="no-underline inline-flex min-h-[52px] items-center gap-2 rounded-full border border-border px-5 text-base font-semibold text-foreground hover:border-primary hover:text-primary"
              >
                Ver la demo en vivo
              </Link>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">Sin tarjeta de crédito. Precios en pesos colombianos.</p>
          </div>
          <div className="mx-auto w-full max-w-md lg:mr-0">
            <MaquetaPanel />
          </div>
        </div>
      </section>

      {/* Problema */}
      <section aria-labelledby="titulo-problema" className="banda-oscura bg-[var(--plataforma-tinta)] text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 md:grid-cols-2 md:items-end">
          <h2 id="titulo-problema" className="titular text-[clamp(1.9rem,3.6vw,3rem)]">
            Vender por WhatsApp y hojas de cálculo te cuesta reservas.
          </h2>
          <div className="space-y-4 text-base leading-relaxed text-white/80">
            <p>
              El cliente pregunta a las once de la noche, la cotización queda en un chat y el pago llega por una
              transferencia que nadie conecta con la reserva. Al final del mes, la factura se hace a mano.
            </p>
            <p className="text-white">
              Con {NOMBRE_PLATAFORMA} el viajero reserva y paga en tu sitio, y tu equipo ve todo en el mismo panel.
            </p>
          </div>
        </div>
      </section>

      {/* Cómo funciona */}
      <section aria-labelledby="titulo-pasos" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <h2 id="titulo-pasos" className="titular max-w-2xl text-[clamp(1.9rem,3.6vw,3rem)] text-foreground">
          De cero a tu primera reserva en tres pasos
        </h2>
        <ol className="mt-12 grid gap-10 md:grid-cols-3">
          {PASOS.map((paso, i) => (
            <li key={paso.titulo} className="border-t-2 border-[var(--plataforma-tinta)] pt-6">
              <span className="cifras text-sm font-bold text-primary">Paso {i + 1}</span>
              <h3 className="mt-2 text-xl font-bold text-foreground">{paso.titulo}</h3>
              <p className="mt-2 leading-relaxed text-muted-foreground">{paso.texto}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Módulos */}
      <section id="modulos" aria-labelledby="titulo-modulos" className="scroll-mt-20 bg-[var(--plataforma-arena)]">
        <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
          <div className="grid gap-6 md:grid-cols-[1fr_1.2fr] md:items-end">
            <h2 id="titulo-modulos" className="titular text-[clamp(1.9rem,3.6vw,3rem)] text-foreground">
              Todo lo que tu agencia ya hace, en un solo lugar
            </h2>
            <p className="texto-medida text-base leading-relaxed text-muted-foreground">
              Son módulos que ya funcionan en el panel, no una lista de promesas. Lo que incluye cada plan está en la
              tabla de precios.
            </p>
          </div>
          <div className="mt-14 grid gap-12 md:grid-cols-3">
            {MODULOS.map((g) => (
              <div key={g.grupo}>
                <h3 className="text-sm font-bold text-primary">{g.grupo}</h3>
                <dl className="mt-4 divide-y divide-[rgba(22,33,43,0.14)] border-y border-[rgba(22,33,43,0.14)]">
                  {g.items.map((m) => (
                    <div key={m.nombre} className="py-4">
                      <dt className="font-semibold text-foreground">{m.nombre}</dt>
                      <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{m.detalle}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pagos locales y facturación */}
      <section aria-labelledby="titulo-pagos" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <div className="grid gap-14 md:grid-cols-2">
          <div>
            <h2 id="titulo-pagos" className="titular text-[clamp(1.75rem,3vw,2.5rem)] text-foreground">
              Cobra como pagan tus viajeros
            </h2>
            <p className="texto-medida mt-5 leading-relaxed text-muted-foreground">
              Nequi, PayPal, transferencia o consignación, y tarjeta con Stripe donde esté disponible. El dinero llega
              a tus cuentas: la plataforma no custodia fondos.
            </p>
            <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-secondary px-4 py-2 text-sm font-semibold text-secondary-foreground">
              <Check className="h-4 w-4" aria-hidden />
              0 % de comisión por reserva de la plataforma
            </p>
            <p className="mt-3 text-sm text-muted-foreground">Cada pasarela cobra su propia tarifa según tu contrato con ella.</p>
          </div>
          <div>
            <h2 className="titular text-[clamp(1.75rem,3vw,2.5rem)] text-foreground">Lista para la factura electrónica</h2>
            <p className="texto-medida mt-5 leading-relaxed text-muted-foreground">
              Preparada para factura electrónica DIAN a través de tu proveedor tecnológico habilitado: resolución de
              numeración, prefijos, notas crédito y alertas de vencimiento por agencia.
            </p>
            <p className="mt-3 text-sm text-muted-foreground">
              Incluida en los planes Profesional y Empresarial. En la prueba gratis funciona en modo simulado.
            </p>
          </div>
        </div>
      </section>

      {/* Planes */}
      <section id="planes" aria-labelledby="titulo-planes" className="scroll-mt-20 border-t border-border">
        <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <h2 id="titulo-planes" className="titular text-[clamp(1.9rem,3.6vw,3rem)] text-foreground">
                Planes y precios
              </h2>
              <p className="mt-3 text-muted-foreground">
                Tarifa plana, sin límite de reservas. Empiezas con {DIAS_PRUEBA} días gratis en cualquier caso.
              </p>
            </div>
            <SelectorCiclo ciclo={ciclo} onCambio={setCiclo} />
          </div>
          <div className="mt-12">
            <TablaPlanes planes={planes} ciclo={ciclo} />
          </div>
          <p className="mt-5 text-sm text-muted-foreground">
            Precios en pesos colombianos, antes de IVA. El plan anual equivale a 10 meses.
            {origen === "referencia" && " Valores de referencia: pueden cambiar antes del lanzamiento."}
          </p>
        </div>
      </section>

      {/* Datos */}
      <section aria-labelledby="titulo-datos" className="bg-[var(--plataforma-arena)]">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 md:grid-cols-[1fr_1.3fr]">
          <h2 id="titulo-datos" className="titular text-[clamp(1.75rem,3vw,2.5rem)] text-foreground">
            Tus datos son tuyos
          </h2>
          <div className="space-y-4 leading-relaxed text-muted-foreground">
            <p>
              Exporta reservas, clientes, productos y facturas en CSV o JSON cuando quieras, en cualquier plan. Si
              cancelas, tienes 90 días para descargarlos antes de que se eliminen.
            </p>
            <p>
              Los datos de tus viajeros se tratan conforme a la Ley 1581 de 2012: tu agencia es la responsable y la
              plataforma actúa como encargada, separando la información de cada agencia.
            </p>
            <p className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold">
              <Link to="/terminos-plataforma" className="text-primary">
                Términos del servicio
              </Link>
              <Link to="/tratamiento-datos-plataforma" className="text-primary">
                Acuerdo de tratamiento de datos
              </Link>
            </p>
          </div>
        </div>
      </section>

      {/* Preguntas frecuentes */}
      <section id="preguntas" aria-labelledby="titulo-preguntas" className="scroll-mt-20 mx-auto max-w-3xl px-4 py-24 sm:px-6">
        <h2 id="titulo-preguntas" className="titular text-[clamp(1.9rem,3.6vw,3rem)] text-foreground">
          Preguntas frecuentes
        </h2>
        <div className="mt-10 divide-y divide-border border-y border-border">
          {PREGUNTAS.map((q) => (
            <details key={q.p} className="group">
              <summary className="flex min-h-[56px] items-center justify-between gap-4 py-4 text-left font-semibold text-foreground">
                {q.p}
                <Plus className="giro-faq h-5 w-5 shrink-0 text-primary transition-transform duration-200" aria-hidden />
              </summary>
              <p className="texto-medida pb-5 leading-relaxed text-muted-foreground">{q.r}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Llamado final */}
      <section aria-labelledby="titulo-final" className="bg-primary text-primary-foreground banda-oscura">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-4 py-20 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 id="titulo-final" className="titular text-[clamp(1.9rem,3.6vw,3rem)]">
              Prueba gratis {DIAS_PRUEBA} días
            </h2>
            <p className="mt-3 text-primary-foreground/85">Sin tarjeta. Tu sitio queda en un subdominio desde el primer día.</p>
          </div>
          <Link
            to="/registro-agencia"
            className="no-underline inline-flex min-h-[52px] items-center gap-2 rounded-full bg-[var(--plataforma-calendula)] px-7 text-base font-bold text-[var(--plataforma-tinta)] transition-colors hover:bg-white"
          >
            Crear mi agencia
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </section>
    </MarcoPlataforma>
  );
}
