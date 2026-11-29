import {
  Building2,
  CreditCard,
  HeadphonesIcon,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { motion } from "motion/react";

const perks = [
  {
    icon: CreditCard,
    title: "Abona y paga el saldo después",
    desc: "Separa tu viaje con un abono y completa el pago desde Mis Reservas antes de viajar.",
  },
  {
    icon: HeadphonesIcon,
    title: "Asesoría humana, siempre",
    desc: "Un asesor Alik Tours te acompaña antes, durante y después del viaje. Sin bots que no resuelven.",
  },
  {
    icon: ShieldCheck,
    title: "Compra protegida",
    desc: "Cambios, cancelaciones y reembolsos claros desde el primer momento. Sin letra pequeña.",
  },
];

// Medios de pago: en línea, los que ofrece el checkout (Nequi y PayPal,
// ver Checkout.tsx -> metodosPermitidos); con el asesor, los que el equipo
// registra en el panel (tabla metodos_pago: tarjeta, PSE, transferencia,
// efectivo). Texto/insignia, no logos de marca.
const metodosPago = [
  { icon: Wallet, label: "Nequi" },
  { icon: Wallet, label: "PayPal" },
  { icon: CreditCard, label: "Tarjeta con asesor" },
  { icon: Building2, label: "PSE / Transferencia" },
];

export default function Benefits() {
  return (
    // Antes esta franja era un bloque plano bg-muted/30 sin acento propio:
    // al lado del Hero (foto oscura, con textura) se sentía como un vacío
    // en blanco. El degradado superior suaviza la transición y las tarjetas
    // con borde le dan al contenido su propio espacio en vez de flotar
    // sobre el fondo — todo sigue usando los tokens del theme, así que
    // funciona igual en modo claro y oscuro.
    <section className="relative bg-background transition-colors duration-300 overflow-hidden">
      <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-primary/[0.07] to-transparent pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-60px" }}
          transition={{ duration: 0.5 }}
          className="mb-10 text-center"
        >
          <div className="flex items-center justify-center gap-2 mb-3">
            <span className="h-px w-8 bg-[var(--chart-2)]" />
            <span className="text-primary text-xs font-bold uppercase tracking-[0.2em]">
              Beneficios Alik Tours
            </span>
            <span className="h-px w-8 bg-[var(--chart-2)]" />
          </div>
          <h2
            className="text-3xl md:text-4xl text-foreground font-medium"
            style={{ fontFamily: "'Fraunces', serif" }}
          >
            Viajar seguro, pagar <span className="text-primary">fácil</span>.
          </h2>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {perks.map((p, i) => (
            <motion.div
              key={p.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ delay: i * 0.12, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              className="group relative flex flex-col items-start overflow-hidden bg-card border border-border rounded-2xl p-6 shadow-sm hover:shadow-xl hover:shadow-primary/10 hover:-translate-y-1 hover:border-primary/30 transition-all duration-300"
            >
              <div
                className="
                                    w-14 h-14 
                                    rounded-2xl 
                                    flex items-center justify-center 
                                    mb-5
                                    bg-gradient-to-br from-primary to-primary/80
                                    shadow-lg shadow-primary/30
                                    transition-transform duration-500
                                    group-hover:-translate-y-1 group-hover:rotate-[-6deg] group-hover:scale-110
                                "
              >
                <p.icon className="w-6 h-6 text-primary-foreground" strokeWidth={1.75} />
              </div>

              <span
                aria-hidden
                className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[var(--gold)]/0 blur-2xl transition-colors duration-500 group-hover:bg-[var(--gold)]/20"
              />
              <h3 className="text-foreground font-semibold text-lg mb-2">
                {p.title}
              </h3>

              <p className="text-muted-foreground leading-relaxed text-[15px]">
                {p.desc}
              </p>
            </motion.div>
          ))}
        </div>

        {/* MÉTODOS DE PAGO — los que de verdad acepta el flujo de reserva. */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-40px" }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl border border-border bg-card px-6 py-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Wallet className="w-5 h-5 text-primary" />
            </div>
            <div>
              <p className="text-sm font-bold text-foreground">Métodos de pago aceptados</p>
              <p className="text-xs text-muted-foreground">En línea con Nequi o PayPal; con tu asesor, otros medios.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {metodosPago.map((m) => (
              <span
                key={m.label}
                className="flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground/80"
              >
                <m.icon className="w-3.5 h-3.5 text-primary" />
                {m.label}
              </span>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}
