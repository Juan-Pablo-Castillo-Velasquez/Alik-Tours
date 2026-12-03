import { datoOPendiente, obtenerSitio, pendiente } from "../context/sitioIdentidad";
import type { Sitio } from "../services/sitio.service";

// Fuente ÚNICA de los términos y condiciones: la usan la página /terms,
// el modal del registro (TerminosModal.tsx), la descarga en PDF y la
// evidencia de aceptación (TERMINOS_VERSION se guarda con el usuario al
// registrarse y con cada reserva). Al cambiar el texto, sube la versión.
//
// ESTADO: BORRADOR pendiente de revisión jurídica. Los datos marcados como
// "[Pendiente: ...]" debe suministrarlos la agencia; no se inventan.
//
// Es una PLANTILLA: nombre, RNT, razón social, NIT, domicilio y canales
// salen de la identidad del sitio (módulo "Sitio web"). Lo que la agencia
// no haya cargado sale como "[Pendiente: ...]".
export const TERMINOS_VERSION = "2026-12-01-borrador";
export const TERMINOS_FECHA = "1 de diciembre de 2026";
export const TERMINOS_ES_BORRADOR = true;

export interface SeccionTerminos {
  titulo: string;
  parrafos: string[];
}

const PENDIENTE = pendiente;

/** Secciones de los términos con los datos de la agencia vigente. */
export function terminosSecciones(sitio: Sitio = obtenerSitio()): SeccionTerminos[] {
  const nombre = sitio.nombre_comercial;
  const domicilio = [sitio.direccion, sitio.ciudad].filter((v) => v?.trim()).join(", ");
  const redes = [
    sitio.instagram_url && `Instagram: ${sitio.instagram_url}`,
    sitio.facebook_url && `Facebook: ${sitio.facebook_url}`,
  ].filter(Boolean);
  return [
  {
    titulo: "1. Identificación del prestador",
    parrafos: [
      `${nombre} es una agencia de viajes inscrita en el Registro Nacional de Turismo (RNT) con el número ${datoOPendiente(sitio.rnt, "número de RNT")}.`,
      `Razón social: ${datoOPendiente(sitio.razon_social, "razón social")}. NIT: ${datoOPendiente(sitio.nit, "NIT")}. Domicilio: ${datoOPendiente(domicilio, "dirección")}. Correo de atención: ${datoOPendiente(sitio.email_contacto, "correo electrónico")}. Teléfono: ${datoOPendiente(sitio.telefono, "teléfono")}.`,
    ],
  },
  {
    titulo: "2. Objeto y servicios",
    parrafos: [
      `A través de este sitio ${nombre} informa y comercializa servicios turísticos nacionales e internacionales: alojamiento en hoteles, paquetes turísticos y servicios complementarios. Cada hotel o paquete describe en su ficha lo que incluye y lo que no incluye; solo se prestan los servicios allí indicados.`,
      `${nombre} actúa como intermediaria entre el viajero y los prestadores finales (hoteles, transportadores y operadores). La agencia responde frente al viajero en los términos de la Ley 300 de 1996, el Decreto 1074 de 2015 y la Ley 1480 de 2011, y cada prestador responde por la ejecución de su propio servicio.`,
    ],
  },
  {
    titulo: "3. Aceptación de estos términos",
    parrafos: [
      "Estos términos se aceptan de forma expresa, marcando la casilla correspondiente al crear la cuenta y al confirmar una reserva. La casilla nunca está marcada por defecto, y navegar por el sitio o guardar silencio no se entiende como aceptación.",
      "Guardamos la versión de los términos aceptada y la fecha y hora de la aceptación como evidencia, conforme a la Ley 527 de 1999 sobre mensajes de datos.",
    ],
  },
  {
    titulo: "4. Cuenta de usuario",
    parrafos: [
      "Para reservar necesitas una cuenta con datos reales y vigentes, incluido un número de celular para contactarte por tu reserva. Eres responsable de la confidencialidad de tu contraseña.",
    ],
  },
  {
    titulo: "5. Reservas y confirmación",
    parrafos: [
      `Una reserva queda en estado «pendiente» hasta que ${nombre} verifica el pago (total o anticipo). Solo una reserva «confirmada» garantiza los servicios. La confirmación se informa en tu cuenta y por correo electrónico.`,
      "Antes de pagar verás el resumen de la reserva: fechas, número de personas, servicios incluidos y precio total.",
    ],
  },
  {
    titulo: "6. Precios e impuestos",
    parrafos: [
      "Los precios se expresan en pesos colombianos (COP). El precio que se cobra es el total que ves antes de pagar; si algún impuesto, tasa o cargo no está incluido en ese valor, se informa de manera expresa antes del pago.",
      `${PENDIENTE("confirmar si las tarifas publicadas incluyen IVA y demás cargos")}`,
    ],
  },
  {
    titulo: "7. Medios de pago y aprobación",
    parrafos: [
      `Los medios de pago disponibles se muestran en el checkout. Un pago se considera aprobado solo cuando ${nombre} lo verifica; los pagos por transferencia (por ejemplo, Nequi) los revisa un asesor antes de confirmar la reserva.`,
      "Puedes pagar el total o un anticipo del 50 %. El saldo queda visible en tu cuenta y debe pagarse antes del viaje en la fecha que te indique tu asesor.",
      "Por cada pago aprobado recibes un comprobante de pago. Ese comprobante no es una factura electrónica de venta.",
      "Además, por cada pago aprobado (total o abono) la agencia expide una factura electrónica de venta a nombre del titular de la reserva, con los datos que registró, y la envía al correo registrado; también se puede descargar desde el perfil. Si necesitas la factura a nombre de otra persona o empresa, debes pedirlo antes de pagar.",
      "Debes suministrar datos de facturación veraces y completos. Una factura expedida no se modifica: los errores se corrigen con una nota crédito y, si corresponde, una nueva factura. Cuando una reserva se cancela y procede un reembolso, se emite una nota crédito por el valor reembolsado.",
      "Los documentos marcados «Documento de prueba — sin validez ante la DIAN» no sustituyen la factura electrónica de venta. El detalle está en la Política de facturación, publicada en /politica-de-facturacion, sujeta a revisión del contador de la agencia.",
    ],
  },
  {
    titulo: "8. Cancelaciones",
    parrafos: [
      "Puedes solicitar la cancelación desde tu cuenta indicando el motivo. Un asesor revisa la solicitud y te informa por escrito el resultado y las condiciones aplicables según el prestador y la antelación.",
      `${PENDIENTE("política de cancelación de la agencia: plazos, penalidades y cargos no reembolsables")}`,
    ],
  },
  {
    titulo: "9. Modificaciones",
    parrafos: [
      "Los cambios de fechas, personas o servicios están sujetos a la disponibilidad y a las condiciones de cada prestador, y pueden variar el precio. Ningún cambio se aplica sin tu aceptación.",
      "Si por fuerza mayor o caso fortuito un prestador modifica un servicio, te informaremos de inmediato y podrás elegir un servicio de calidad equivalente o el reembolso de lo no prestado.",
    ],
  },
  {
    titulo: "10. Reembolsos",
    parrafos: [
      "Cuando proceda un reembolso, se hace al mismo medio de pago utilizado o al que acordemos contigo, dentro de los plazos de la Ley 1480 de 2011 y sus modificaciones (Ley 2439 de 2024).",
    ],
  },
  {
    titulo: "11. Derecho de retracto",
    parrafos: [
      "En las compras realizadas a distancia, puedes ejercer el derecho de retracto dentro de los cinco (5) días hábiles siguientes a la celebración del contrato, siempre que el servicio no haya comenzado a ejecutarse y salvo las excepciones previstas en el artículo 47 de la Ley 1480 de 2011. El dinero se devuelve dentro de los quince (15) días calendario siguientes al ejercicio del retracto.",
      "Para ejercerlo, escríbenos por los canales de atención indicando el número de tu reserva.",
    ],
  },
  {
    titulo: "12. Obligaciones del viajero",
    parrafos: [
      "Suministrar información veraz; portar documentos de identidad, pasaporte, visas, permisos de menores y certificados de salud exigidos por el destino; cumplir los horarios y reglamentos de los prestadores; y pagar el saldo en el plazo acordado.",
    ],
  },
  {
    titulo: `13. Obligaciones de ${nombre}`,
    parrafos: [
      "Informar de forma veraz, suficiente y clara los servicios, precios y condiciones; entregar comprobantes de lo contratado; atender tus peticiones, quejas y reclamos; y gestionar ante los prestadores el cumplimiento de lo ofrecido.",
    ],
  },
  {
    titulo: "14. Condiciones de los prestadores",
    parrafos: [
      "Cada hotel, transportador u operador tiene condiciones propias (horarios de ingreso y salida, equipaje, políticas de menores o mascotas, etc.), que se informan en la ficha del servicio o antes de pagar. En el transporte aéreo regular aplican las normas de la Aerocivil y las condiciones de la aerolínea.",
    ],
  },
  {
    titulo: "15. Tratamiento de datos personales",
    parrafos: [
      "Tus datos se tratan conforme a la Ley 1581 de 2012 y sus decretos reglamentarios, únicamente para gestionar tu cuenta, tus reservas y la atención. Puedes conocer, actualizar, rectificar y suprimir tus datos, y revocar la autorización, en los términos de nuestra Política de Privacidad.",
    ],
  },
  {
    titulo: "16. Canales de atención",
    parrafos: [
      [
        `Teléfono: ${datoOPendiente(sitio.telefono, "teléfono")}.`,
        sitio.whatsapp ? `WhatsApp: ${sitio.whatsapp}.` : "",
        "Mensajes desde tu cuenta (pestaña Mensajes).",
        redes.length ? `${redes.join(". ")}.` : "",
        `Correo: ${datoOPendiente(sitio.email_contacto, "correo electrónico de atención")}.`,
      ]
        .filter(Boolean)
        .join(" "),
    ],
  },
  {
    titulo: "17. Peticiones, quejas y reclamos (PQR)",
    parrafos: [
      "Puedes presentar peticiones, quejas, reclamos, sugerencias y felicitaciones desde tu perfil, en la sección «Solicitudes PQR», o por cualquiera de los canales anteriores; en ese caso un asesor la radica por ti y la verás igual en tu perfil. Es gratis y no necesitas abogado.",
      "Cada solicitud recibe un número de radicado y una fecha límite. Plazos en días hábiles, contados desde el día hábil siguiente a la radicación: 15 para peticiones, quejas, reclamos, sugerencias y felicitaciones; 10 para solicitudes de información o documentos; 30 para consultas (Ley 1755 de 2015). Los reclamos sobre servicios turísticos se responden en máximo 15 días hábiles (Decreto 1074 de 2015).",
      "Si falta información indispensable, te la pedimos una vez dentro de los 10 días hábiles siguientes; el plazo se pausa y vuelve a empezar cuando respondes. Si no respondes en un mes, la solicitud puede archivarse y podrás radicarla de nuevo. Si necesitamos más tiempo, te avisamos antes del vencimiento con el motivo y la nueva fecha, que no supera el doble del plazo inicial.",
      "En los reclamos te decimos expresamente si accedemos o no a lo que pides y, si no, por qué. Si no quedas satisfecho, puedes acudir a la Superintendencia de Industria y Comercio. El detalle está en la Política de atención de PQR, publicada en /pqr.",
    ],
  },
  {
    titulo: "18. Uso de la plataforma, los mensajes y el canal de PQR",
    parrafos: [
      "Te comprometes a usar tu cuenta, los mensajes y el canal de PQR de forma respetuosa y veraz: sin contenido ofensivo, amenazas, publicidad ni suplantación de otra persona. Las solicitudes irrespetuosas pueden rechazarse, y si una repite otra ya resuelta sin hechos nuevos podemos remitirte a la respuesta anterior (Ley 1755 de 2015, art. 19).",
      "Nunca te pediremos por estos canales el número completo de una tarjeta, tus claves ni códigos de verificación; no los compartas. Lo que escribas en una solicitud lo ven solo tú y el personal autorizado de la agencia, y se conserva como soporte de la atención.",
    ],
  },
  {
    titulo: "19. Cambios a estos términos",
    parrafos: [
      "Podemos actualizar estos términos. La nueva versión se publica en esta página con su fecha y solo se aplica a las reservas hechas después de su publicación; las reservas existentes conservan la versión que aceptaste.",
    ],
  },
  {
    titulo: "20. Ley aplicable",
    parrafos: [
      "Estos términos se rigen por las leyes de la República de Colombia. Nada de lo aquí previsto limita los derechos que la ley reconoce al consumidor.",
    ],
  },
];
}
