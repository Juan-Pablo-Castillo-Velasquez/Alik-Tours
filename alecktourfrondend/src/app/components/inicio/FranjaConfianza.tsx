import { BadgeCheck, CreditCard, Headphones, Wallet } from "lucide-react";
import { nombreSitio } from "../../context/sitioIdentidad";
import { useSitio } from "../../context/SitioContext";

const PUNTOS_FIJOS = [
  { icono: Headphones, titulo: "Asesor de verdad", detalle: "Te acompaña antes, durante y después" },
  { icono: Wallet, titulo: "Separa con un abono", detalle: "Y paga el saldo antes de viajar" },
  { icono: CreditCard, titulo: "Paga como prefieras", detalle: "Nequi, PayPal, PSE o con tu asesor" },
];

/** Franja de datos verificables bajo el hero (nada de cifras de marketing). */
export default function FranjaConfianza() {
  // El RNT es el que la agencia registró en "Sitio web" (antes estaba fijo el
  // de Alik Tours y salía también en el sitio de las demás agencias).
  const { sitio } = useSitio();
  const rnt = sitio.rnt?.trim();
  const PUNTOS = [
    ...(rnt ? [{ icono: BadgeCheck, titulo: "Agencia registrada", detalle: `Registro Nacional de Turismo ${rnt}` }] : []),
    ...PUNTOS_FIJOS,
  ];
  return (
    <section aria-label={`Por qué reservar con ${nombreSitio()}`} className="border-b border-border bg-card">
      <ul className="mx-auto grid max-w-7xl grid-cols-2 gap-x-6 gap-y-5 px-4 py-6 sm:px-6 lg:grid-cols-4 lg:px-8">
        {PUNTOS.map(({ icono: Icono, titulo, detalle }) => (
          <li key={titulo} className="flex items-start gap-3">
            <Icono className="mt-0.5 h-6 w-6 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
            <span>
              <span className="block text-sm font-bold text-foreground">{titulo}</span>
              <span className="block text-[13px] leading-snug text-muted-foreground">{detalle}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
