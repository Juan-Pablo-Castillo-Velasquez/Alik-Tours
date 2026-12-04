import { CORREO_PLATAFORMA, DIAS_PRUEBA, NOMBRE_PLATAFORMA } from "./plataforma";

// Documentos legales de la PLATAFORMA (el SaaS), no de la agencia:
// - Términos del servicio SaaS (/terminos-plataforma)
// - Acuerdo de tratamiento de datos / contrato de transmisión (/tratamiento-datos-plataforma)
//
// Redactados a partir de las cláusulas de docs/SAAS-PRODUCTO.md (5.2 y 5.3).
// ESTADO: BORRADOR. Debe revisarlo un abogado antes de publicarse. Los datos
// de la empresa que opera la plataforma no se inventan: salen como
// "[Pendiente: …]" hasta que legal los entregue.
//
// La versión vigente la publica el backend (GET /api/registro-agencia/legal) y
// se envía con la aceptación en el registro: al cambiar el texto, sube la
// versión aquí Y en el backend (si no coinciden, el alta responde 422
// version_desactualizada).

export const TERMINOS_PLATAFORMA_VERSION = "2026-12-02";
export const DPA_PLATAFORMA_VERSION = "2026-12-02";
export const LEGAL_PLATAFORMA_FECHA = "2 de diciembre de 2026";
export const LEGAL_PLATAFORMA_ES_BORRADOR = true;

export interface SeccionLegal {
  titulo: string;
  parrafos: string[];
}

const P = (dato: string) => `[Pendiente: ${dato}]`;
const correo = CORREO_PLATAFORMA ?? P("correo de contacto de la plataforma");
const N = NOMBRE_PLATAFORMA;

export const TERMINOS_PLATAFORMA: SeccionLegal[] = [
  {
    titulo: "Objeto y definiciones",
    parrafos: [
      `Estos términos regulan el uso de ${N}, un software en la nube para agencias de viajes que ofrece sitio web, reservas, pagos, facturación electrónica y herramientas de gestión. La plataforma la opera ${P("razón social y NIT de la empresa operadora")}, con domicilio en ${P("domicilio")} y correo ${correo}.`,
      "Para efectos de estos términos: «Plataforma» es el software y los servicios asociados; «Agencia» es la persona natural o jurídica que crea una cuenta para su negocio turístico; «Viajero» es el cliente final de la Agencia; «Contenido de la Agencia» es toda la información, imágenes, precios y textos que la Agencia carga o genera en la Plataforma.",
    ],
  },
  {
    titulo: "Registro, cuenta y seguridad",
    parrafos: [
      "Para usar la Plataforma la Agencia crea una cuenta con datos verdaderos, completos y vigentes, y una persona responsable que será el administrador. La Agencia responde por la veracidad de esos datos y por mantenerlos actualizados.",
      "La Agencia debe guardar la confidencialidad de las contraseñas de sus usuarios, otorgar a cada persona solo los permisos que necesita y avisarnos de inmediato si sospecha de un acceso no autorizado. Las acciones hechas con las credenciales de la Agencia se entienden hechas por ella.",
    ],
  },
  {
    titulo: "Planes, precios e impuestos",
    parrafos: [
      "Los planes, sus precios y sus límites se publican en la página de planes. Los precios están en pesos colombianos y no incluyen IVA; el tratamiento del IVA se informará en la factura de acuerdo con la normativa vigente.",
      "Podemos cambiar los precios con un aviso de al menos 30 días por correo y en el panel. El nuevo precio aplica desde el siguiente periodo de facturación; si la Agencia no está de acuerdo, puede cancelar antes de que entre en vigor.",
    ],
  },
  {
    titulo: "Prueba gratis",
    parrafos: [
      `La prueba gratis dura ${DIAS_PRUEBA} días calendario contados desde la verificación del correo, no requiere tarjeta y tiene los límites de prueba publicados. Durante la prueba los pagos con tarjeta funcionan solo en modo de pruebas y la facturación electrónica es simulada.`,
      "Al terminar la prueba sin elegir un plan pago, la cuenta queda suspendida y el sitio deja de recibir reservas nuevas. Los datos se conservan según la cláusula de devolución y portabilidad.",
    ],
  },
  {
    titulo: "Pago, renovación, mora y suspensión",
    parrafos: [
      "El pago puede hacerse con tarjeta, con renovación automática al final de cada periodo, o por transferencia o Nequi, sin renovación automática; en este último caso la suscripción se activa cuando verificamos el pago reportado.",
      "Si un cobro falla o el periodo vence sin pago, la cuenta entra en un periodo de gracia de 7 días en el que todo sigue funcionando. Vencida la gracia, la cuenta se suspende: el panel queda en solo lectura (con acceso a la suscripción, la exportación de datos, la atención de PQR y cancelaciones ya abiertas y la emisión de facturas de pagos ya recibidos) y el sitio deja de mostrar el catálogo. Una suspensión nunca pierde los pagos de viajeros ya iniciados.",
      "La cuenta se reactiva al pagar. Si permanece suspendida 30 días, se cancela.",
    ],
  },
  {
    titulo: "Cancelación y terminación",
    parrafos: [
      "La Agencia puede cancelar en cualquier momento desde «Mi plan». La cancelación aplica al final del periodo pagado; no hay reembolsos por periodos parciales, salvo los que ordene la ley.",
      "Podemos terminar el servicio por incumplimiento grave de estos términos, en especial de la cláusula de uso aceptable, por orden de autoridad competente o por mora prolongada, con aviso previo salvo que la gravedad del caso exija actuar de inmediato.",
    ],
  },
  {
    titulo: "Devolución y portabilidad de los datos",
    parrafos: [
      "La Agencia puede exportar sus reservas, clientes, productos y facturas en formatos abiertos (CSV o JSON) en cualquier momento y en cualquier plan.",
      "Tras la cancelación, la Agencia tiene 90 días para exportar su información. Vencido ese plazo eliminamos o anonimizamos sus datos, salvo los que debamos conservar por obligación legal. Avisaremos por correo 30 y 7 días antes de la eliminación.",
    ],
  },
  {
    titulo: "Nivel de servicio y soporte",
    parrafos: [
      `Procuramos una disponibilidad mensual objetivo de ${P("porcentaje de disponibilidad")}, excluyendo mantenimientos programados (avisados con anticipación), fallas de terceros fuera de nuestro control y eventos de fuerza mayor.`,
      "El soporte se presta por los canales y con los tiempos de primera respuesta de cada plan, en horas hábiles de Colombia.",
    ],
  },
  {
    titulo: "Uso aceptable",
    parrafos: [
      "La Agencia no puede usar la Plataforma para publicar contenido ilegal, engañoso o que infrinja derechos de terceros, para cometer fraude, enviar comunicaciones no solicitadas ni intentar vulnerar la seguridad de la Plataforma o de otras agencias.",
      "La Agencia debe cumplir la normativa turística, en particular mantener vigente su inscripción en el Registro Nacional de Turismo (RNT), y las leyes de prevención de la explotación y el abuso sexual de niñas, niños y adolescentes en el turismo (Ley 679 de 2001 y Ley 1336 de 2009).",
    ],
  },
  {
    titulo: "Responsabilidad de la Agencia frente a sus viajeros",
    parrafos: [
      "La Agencia es la única responsable de sus productos, precios, condiciones de venta, políticas de cancelación y reembolso, del cumplimiento del contrato de viaje y de la atención a sus viajeros, incluidas las PQR. La Plataforma es una herramienta y no es parte del contrato entre la Agencia y el Viajero.",
    ],
  },
  {
    titulo: "Pasarelas de pago de terceros",
    parrafos: [
      "Los cobros a viajeros se procesan mediante pasarelas de terceros (por ejemplo Stripe, PayPal o Nequi) con las que la Agencia tiene su propio contrato y tarifas. La Plataforma no recibe ni custodia fondos de los viajeros y no cobra comisión por reserva.",
    ],
  },
  {
    titulo: "Facturación electrónica",
    parrafos: [
      "La Agencia es la obligada a facturar ante la DIAN. La Plataforma prepara y transmite los documentos a través del proveedor tecnológico habilitado que la Agencia elija y configure; no es proveedor tecnológico ni factura a nombre de la Agencia. La Agencia responde por la exactitud de su resolución de numeración y de los datos fiscales que carga.",
    ],
  },
  {
    titulo: "Propiedad intelectual y licencia",
    parrafos: [
      "El software, el diseño y la marca de la Plataforma son nuestros o de nuestros licenciantes. Durante la vigencia de la suscripción concedemos a la Agencia una licencia de uso no exclusiva e intransferible.",
      `El Contenido y la marca de la Agencia son suyos; nos concede la licencia necesaria para alojarlos y mostrarlos con el único fin de prestar el servicio. Según el plan, el pie del sitio puede incluir la mención «Hecho con ${N}».`,
    ],
  },
  {
    titulo: "Confidencialidad",
    parrafos: [
      "Cada parte guardará reserva sobre la información no pública de la otra que conozca por causa de este contrato, y solo la usará para cumplirlo. Esta obligación sigue vigente dos años después de terminado el servicio.",
    ],
  },
  {
    titulo: "Limitación de responsabilidad e indemnidad",
    parrafos: [
      `En la medida que lo permita la ley, nuestra responsabilidad total frente a la Agencia por cualquier causa se limita al valor pagado por la Agencia en los ${P("número de meses")} meses anteriores al hecho, y no incluye lucro cesante ni daños indirectos.`,
      "La Agencia mantendrá indemne a la Plataforma frente a reclamaciones de viajeros o terceros originadas en sus productos, su contenido o su incumplimiento de la ley o de estos términos.",
    ],
  },
  {
    titulo: "Acceso de soporte",
    parrafos: [
      "Para resolver incidencias, el personal autorizado de la Plataforma puede entrar al panel de la Agencia en «modo soporte»: con un motivo registrado, por un tiempo limitado, en solo lectura salvo que se justifique por escrito una modificación, y sin ver contraseñas, secretos de pasarela ni llaves de facturación. Cada acceso queda en un registro de auditoría y la Agencia lo puede ver en «Actividad del sistema».",
    ],
  },
  {
    titulo: "Cambios a estos términos",
    parrafos: [
      "Podemos modificar estos términos con un aviso de al menos 30 días por correo y en el panel. Si la Agencia no está de acuerdo, puede cancelar antes de que entren en vigor; seguir usando la Plataforma después de esa fecha implica su aceptación.",
    ],
  },
  {
    titulo: "Ley aplicable, controversias, notificaciones y cesión",
    parrafos: [
      "Estos términos se rigen por la ley colombiana. Las partes intentarán resolver sus diferencias de forma directa durante 30 días; si no lo logran, acudirán a los jueces de la República de Colombia.",
      `Las notificaciones se envían al correo registrado por la Agencia y, en nuestro caso, a ${correo}. La Agencia no puede ceder este contrato sin nuestro consentimiento; podemos cederlo a quien continúe prestando el servicio, con aviso previo.`,
    ],
  },
  {
    titulo: "Acuerdo de tratamiento de datos",
    parrafos: [
      "El Acuerdo de tratamiento de datos personales forma parte integral de estos términos y regula cómo tratamos, como encargados, los datos de los viajeros y clientes de la Agencia.",
    ],
  },
];

export const DPA_PLATAFORMA: SeccionLegal[] = [
  {
    titulo: "Partes y roles",
    parrafos: [
      `Este acuerdo se celebra entre la Agencia, como Responsable del tratamiento, y ${P("razón social y NIT de la empresa operadora")} («la Plataforma»), como Encargada, en los términos de la Ley 1581 de 2012 y el Decreto 1074 de 2015. Funciona como contrato de transmisión de datos personales.`,
      "Respecto de los usuarios del panel de la Agencia y de los datos de facturación de su suscripción, la Plataforma actúa como Responsable y los trata según su propia política de privacidad.",
    ],
  },
  {
    titulo: "Objeto y finalidades permitidas",
    parrafos: [
      "La Plataforma trata los datos personales que la Agencia carga o recibe por medio del servicio con la única finalidad de prestarlo: alojar el sitio, gestionar reservas, pagos, facturas, PQR y mensajes, enviar las comunicaciones que la Agencia configure y dar soporte.",
      "La Plataforma no usará esos datos para fines propios, no los venderá ni los compartirá con terceros salvo con los subencargados autorizados en este acuerdo o por orden de autoridad competente.",
    ],
  },
  {
    titulo: "Titulares y categorías de datos",
    parrafos: [
      "Titulares: viajeros, clientes, acompañantes, contactos corporativos y personas que escriben a la Agencia. Datos: identificación (nombre, tipo y número de documento o pasaporte, fecha de nacimiento), contacto, reservas, pagos (sin datos completos de tarjeta), preferencias de viaje, PQR y mensajes.",
      "Pueden incluir datos de niñas, niños y adolescentes que viajan, y datos sensibles como información de salud o restricciones alimentarias usados para personalizar un viaje. Estos datos reciben un tratamiento reforzado: la Agencia debe contar con la autorización de su representante legal o del titular, según el caso, y solo pedir lo estrictamente necesario.",
    ],
  },
  {
    titulo: "Instrucciones de la Agencia",
    parrafos: [
      "La Plataforma trata los datos solo según las instrucciones documentadas de la Agencia. La configuración que la Agencia hace en el panel (por ejemplo, qué datos pide al viajero, qué correos envía o qué usuarios tienen acceso) cuenta como instrucción. Si una instrucción nos parece contraria a la ley, lo informaremos a la Agencia antes de seguirla.",
    ],
  },
  {
    titulo: "Deberes de la Plataforma como Encargada",
    parrafos: [
      "Conforme al artículo 18 de la Ley 1581 de 2012, la Plataforma se obliga a: garantizar al titular el ejercicio de sus derechos a través de la Agencia; conservar los datos con las medidas de seguridad necesarias; actualizar, rectificar o suprimir datos cuando la Agencia lo pida; exigir confidencialidad a su personal; abstenerse de circular información controvertida por el titular o bloqueada por la autoridad, y permitir el acceso a los datos solo a quien tenga derecho.",
    ],
  },
  {
    titulo: "Deberes de la Agencia como Responsable",
    parrafos: [
      "Conforme al artículo 17 de la Ley 1581 de 2012, la Agencia debe: obtener y conservar la autorización previa, expresa e informada de los titulares; publicar su propia política de tratamiento de datos y su aviso de privacidad; informar la finalidad del tratamiento; atender consultas y reclamos dentro de los plazos legales y, si le aplica, inscribir sus bases de datos en el Registro Nacional de Bases de Datos de la Superintendencia de Industria y Comercio.",
      "La Plataforma guarda la evidencia de cada autorización que el sitio recoge (versión del texto, fecha y dirección IP) para que la Agencia pueda probarla.",
    ],
  },
  {
    titulo: "Medidas de seguridad",
    parrafos: [
      "La Plataforma aplica como mínimo: cifrado de las comunicaciones en tránsito; control de acceso por agencia y por rol; aislamiento lógico de la información de cada agencia; contraseñas almacenadas con funciones de resumen seguras; copias de respaldo periódicas; registro de accesos y de acciones administrativas, y ningún almacenamiento de datos completos de tarjetas de pago, que procesan las pasarelas.",
    ],
  },
  {
    titulo: "Subencargados",
    parrafos: [
      `La Agencia autoriza a la Plataforma a apoyarse en subencargados para alojamiento, envío de correo, cobro de la suscripción y conexión con el proveedor tecnológico de facturación. La lista vigente es: ${P("lista de subencargados con su país")}.`,
      "Avisaremos a la Agencia con al menos 15 días de anticipación de cualquier cambio en esa lista. La Agencia puede oponerse por razones fundadas; si no se llega a un acuerdo, puede terminar el servicio sin penalidad.",
    ],
  },
  {
    titulo: "Transferencias y transmisiones internacionales",
    parrafos: [
      `Los servidores de la Plataforma se ubican en ${P("país o países de alojamiento")}. Cuando los datos se transmitan fuera de Colombia, la Plataforma se asegura de que el destino ofrezca un nivel adecuado de protección o de que exista un contrato de transmisión que lo garantice, conforme al artículo 26 de la Ley 1581 de 2012 y a las instrucciones de la Superintendencia de Industria y Comercio.`,
    ],
  },
  {
    titulo: "Consultas y reclamos de los titulares",
    parrafos: [
      "Si un titular dirige una consulta o un reclamo a la Plataforma, la remitiremos a la Agencia en un plazo máximo de 2 días hábiles y le daremos el apoyo técnico necesario (exportar, corregir o suprimir datos) para que responda dentro de los plazos legales de 10 días hábiles para consultas y 15 días hábiles para reclamos.",
    ],
  },
  {
    titulo: "Incidentes de seguridad",
    parrafos: [
      "Si la Plataforma conoce un incidente que afecte datos de la Agencia, se lo informará en un plazo máximo de 48 horas con la información disponible: qué pasó, qué datos y titulares podrían estar afectados y qué medidas se tomaron. La Agencia, como Responsable, hace el reporte a la Superintendencia de Industria y Comercio y a los titulares cuando corresponda; la Plataforma colabora con la información que tenga.",
    ],
  },
  {
    titulo: "Auditoría y evidencia de cumplimiento",
    parrafos: [
      "A solicitud razonable de la Agencia, y no más de una vez al año salvo incidente, la Plataforma entregará la información necesaria para demostrar el cumplimiento de este acuerdo, protegiendo la información de otras agencias y la seguridad del servicio.",
    ],
  },
  {
    titulo: "Duración, devolución y supresión",
    parrafos: [
      "Este acuerdo dura lo mismo que la suscripción. Al terminar, la Agencia tiene 90 días para exportar sus datos; después la Plataforma los suprime o anonimiza, salvo lo que deba conservar por obligación legal, que mantendrá bloqueado y solo por el plazo exigido.",
    ],
  },
  {
    titulo: "Responsabilidad entre las partes",
    parrafos: [
      "Cada parte responde por los daños que cause por incumplir sus deberes legales o este acuerdo. La Agencia mantendrá indemne a la Plataforma frente a reclamaciones derivadas de tratamientos hechos sin autorización del titular o con instrucciones contrarias a la ley; la Plataforma responderá frente a la Agencia cuando el daño provenga de tratar los datos por fuera de sus instrucciones.",
    ],
  },
  {
    titulo: "Acceso de soporte",
    parrafos: [
      "El personal de la Plataforma solo accede a los datos de la Agencia cuando es necesario para prestar soporte o atender un incidente, mediante sesiones de soporte limitadas en el tiempo, con motivo registrado, auditadas y visibles para la Agencia en su registro de actividad.",
    ],
  },
];
