import { FileText } from "lucide-react";
import { Link } from "react-router";
import { AvisoVersionLegal } from "../components/AvisoVersionLegal";
import Footer from "../components/Footer";
import Navbar from "../components/Navbar";
import AvisoDatosLegales from "../components/marca/AvisoDatosLegales";
import { useSitio } from "../context/SitioContext";
import { datoOPendiente } from "../context/sitioIdentidad";
import { useSeoMeta } from "../hooks/useSeoMeta";

// Política de facturación: texto en lenguaje claro, sin citas legales que no
// se hayan verificado (fuentes en docs/facturacion-dian.md). Sujeta a la
// revisión del contador de la agencia.
const POLITICA_FACTURACION_FECHA = "1 de diciembre de 2026";

const secciones = (nombre: string): { titulo: string; parrafos: string[] }[] => [
  {
    titulo: "1. Qué documentos recibes",
    parrafos: [
      "Por cada pago aprobado recibes un comprobante de pago: es la constancia de que recibimos tu dinero. El comprobante de pago no es una factura.",
      `Además, ${nombre} expide una factura electrónica de venta por ese pago, conforme al sistema de facturación electrónica de la DIAN. En tu perfil, pestaña «Comprobantes», verás las dos cosas por separado.`,
    ],
  },
  {
    titulo: "2. Cuándo se expide la factura",
    parrafos: [
      "La factura se expide cuando el pago queda aprobado, sea el total o un abono. Si pagas por partes, cada pago aprobado tiene su propia factura.",
      "Si en ese momento falta algún dato para expedirla, la factura queda pendiente y la agencia la expide en cuanto lo complete. No necesitas hacer nada.",
    ],
  },
  {
    titulo: "3. A nombre de quién",
    parrafos: [
      "La factura se expide a nombre del titular de la cuenta que hizo la reserva, con el nombre y el número de documento que registraste.",
      "Si necesitas la factura a nombre de una empresa u otra persona, pídelo por Mensajes o por los canales de atención antes de pagar, indicando el tipo y número de documento (con el dígito de verificación si es un NIT), el nombre o razón social y el correo donde se debe enviar.",
    ],
  },
  {
    titulo: "4. Datos que debes darnos y mantener al día",
    parrafos: [
      "Para facturar necesitamos tu nombre completo, tipo y número de documento, correo electrónico y, cuando corresponda, dirección, ciudad y departamento. Debes suministrarlos de forma veraz y completa, tal como aparecen en tu documento o en el RUT de la empresa.",
      "Si los datos que nos diste son incorrectos, la factura saldrá con esos datos. Revísalos en «Mi cuenta» antes de pagar.",
    ],
  },
  {
    titulo: "5. Cómo te la entregamos",
    parrafos: [
      "La factura es electrónica: la puedes descargar en PDF desde tu perfil y se envía al correo registrado. No entregamos facturas en papel.",
    ],
  },
  {
    titulo: "6. Correcciones y notas crédito",
    parrafos: [
      "Una factura expedida no se edita ni se borra. Si hay un error en tus datos o en el valor, la agencia la anula con una nota crédito y, si corresponde, expide una nueva factura correcta.",
      "Para pedir una corrección escríbenos indicando el número de la factura y el dato que debe cambiar.",
    ],
  },
  {
    titulo: "7. Cancelaciones y reembolsos",
    parrafos: [
      "Si tu reserva se cancela y procede un reembolso total o parcial, la agencia emite una nota crédito asociada a la factura del pago reembolsado. La verás en tu perfil junto a la factura que corrige.",
      "Las condiciones de cancelación y reembolso son las de los Términos y Condiciones y las de cada prestador; esta política solo explica qué pasa con los documentos.",
    ],
  },
  {
    titulo: "8. Valores e impuestos",
    parrafos: [
      "Los valores se expresan en pesos colombianos. La factura discrimina el IVA cuando aplica. Cuando la agencia actúa como intermediaria, la factura puede separar su comisión de los valores que recauda a nombre de los prestadores (hoteles, transportadores u operadores).",
    ],
  },
  {
    titulo: "9. Documentos de prueba",
    parrafos: [
      "Mientras la agencia termina la habilitación con su proveedor tecnológico de facturación electrónica, algunos documentos pueden aparecer marcados como «Documento de prueba — sin validez ante la DIAN». Esos documentos no sustituyen la factura electrónica de venta; cuando el servicio esté habilitado, la factura válida se expide por el mismo medio.",
    ],
  },
  {
    titulo: "10. Tus datos personales",
    parrafos: [
      "Usamos tus datos solo para expedir, enviar y conservar tus facturas, y los compartimos con el proveedor tecnológico de facturación y con la DIAN en lo necesario para ese fin. Los tratamos conforme a la Ley 1581 de 2012 y a nuestra Política de Privacidad, donde explicamos cómo conocer, actualizar o rectificar tus datos.",
    ],
  },
];

export default function PoliticaFacturacion() {
  const { sitio } = useSitio();
  useSeoMeta({
    title: "Política de facturación",
    description: `Cuándo y a nombre de quién ${sitio.nombre_comercial} expide la factura electrónica, qué datos necesitamos, correcciones, notas crédito y reembolsos.`,
    path: "/politica-de-facturacion",
  });

  return (
    <div className="min-h-screen bg-background text-foreground transition-colors duration-200">
      <Navbar />
      <main id="contenido-principal" tabIndex={-1} className="outline-none">
        <div className="mx-auto max-w-3xl px-4 py-12">
          <div className="mb-8">
            <h1 className="mb-2 text-3xl font-bold tracking-tight text-foreground md:text-4xl">Política de facturación</h1>
            <AvisoVersionLegal />
            <p className="text-sm text-muted-foreground">
              {sitio.nombre_comercial}{sitio.rnt && ` · RNT ${sitio.rnt}`} · {POLITICA_FACTURACION_FECHA}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Emisor: {datoOPendiente(sitio.razon_social, "razón social")} · NIT {datoOPendiente(sitio.nit, "NIT")}
            </p>
            <AvisoDatosLegales className="mt-3" />
            <p className="mt-3 rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm text-foreground">
              Borrador sujeto a revisión del contador de la agencia. Si algo de esta política no coincide con lo que
              diga la normativa vigente, prevalece la normativa.
            </p>
          </div>

          <div className="space-y-6">
            {secciones(sitio.nombre_comercial).map((s) => (
              <section key={s.titulo} className="rounded-2xl border border-border bg-card p-6">
                <div className="mb-3 flex items-center gap-3">
                  <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <FileText className="h-4 w-4 text-primary" aria-hidden />
                  </div>
                  <h2 className="text-lg font-semibold text-foreground">{s.titulo}</h2>
                </div>
                <div className="space-y-2.5 sm:pl-12">
                  {s.parrafos.map((p, j) => (
                    <p key={j} className="break-words text-sm leading-relaxed text-muted-foreground">
                      {p}
                    </p>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <p className="mt-8 text-sm text-muted-foreground">
            Consulta también los{" "}
            <Link to="/terms" className="font-medium text-primary hover:underline">
              Términos y Condiciones
            </Link>{" "}
            y la{" "}
            <Link to="/privacy" className="font-medium text-primary hover:underline">
              Política de Privacidad
            </Link>
            .
          </p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
