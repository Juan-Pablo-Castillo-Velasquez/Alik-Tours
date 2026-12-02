import { CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import Footer from "../components/Footer";
import Navbar from "../components/Navbar";
import { pesos } from "../components/reserva/ResumenCotizacion";
import { PagoResponse, pagoService } from "../services/reserva.service";

/** Cada cuánto se consulta el pago y por cuánto tiempo antes de mostrar "pendiente". */
export const INTERVALO_MS = 2500;
export const INTENTOS_MAXIMOS = 24;

type Vista = "cargando" | "aprobado" | "pendiente" | "fallido" | "cancelado" | "error";

function vistaDe(pago: PagoResponse): Vista | null {
  if (pago.estado === "pagado") return "aprobado";
  if (pago.estado === "rechazado") return "fallido";
  if (pago.estado === "cancelado") return "cancelado";
  return null;
}

/**
 * Vuelta desde la pasarela (/pago/resultado?pago=ID). La página de Stripe
 * no es la fuente de verdad: aquí se consulta el pago en el backend (que lo
 * aprueba solo con el webhook firmado) hasta que se resuelve.
 */
export default function PagoResultado() {
  const [params] = useSearchParams();
  const idPago = Number(params.get("pago"));
  const volvioSinPagar = params.get("cancelado") === "1";
  const [pago, setPago] = useState<PagoResponse | null>(null);
  const [vista, setVista] = useState<Vista>("cargando");
  const intentos = useRef(0);

  useEffect(() => {
    if (!idPago) {
      setVista("error");
      return;
    }
    let vivo = true;
    let temporizador: ReturnType<typeof setTimeout> | undefined;

    const consultar = async () => {
      try {
        const actual = await pagoService.getById(idPago);
        if (!vivo) return;
        setPago(actual);
        const final = vistaDe(actual);
        if (final) return setVista(final);
        intentos.current += 1;
        if (intentos.current >= INTENTOS_MAXIMOS) return setVista("pendiente");
        temporizador = setTimeout(consultar, INTERVALO_MS);
      } catch {
        if (vivo) setVista("error");
      }
    };

    const iniciar = async () => {
      if (volvioSinPagar) {
        // Cierra la sesión en Stripe; si ya se había pagado, Stripe no la
        // cierra y la consulta de abajo mostrará el resultado real.
        await pagoService.cancelarSesion(idPago).catch(() => undefined);
      }
      if (vivo) consultar();
    };
    iniciar();
    return () => {
      vivo = false;
      if (temporizador) clearTimeout(temporizador);
    };
  }, [idPago, volvioSinPagar]);

  const reintentar = pago ? `/pagar/${pago.id_reserva}` : "/profile";
  const monto = pago ? pesos(Number(pago.monto)) : "";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Navbar />
      <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center" aria-live="polite">
        {vista === "cargando" && (
          <>
            <Loader2 className="mb-4 h-10 w-10 animate-spin text-primary" aria-hidden />
            <h1 className="text-xl font-semibold">Confirmando tu pago…</h1>
            <p className="mt-2 text-sm text-muted-foreground">Esperamos la confirmación de la pasarela. No cierres esta ventana.</p>
          </>
        )}
        {vista === "aprobado" && (
          <>
            <CheckCircle2 className="mb-4 h-10 w-10 text-success" aria-hidden />
            <h1 className="text-xl font-semibold">¡Pago aprobado!</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Recibimos tu pago de {monto} para la reserva #{pago?.id_reserva}. Te enviamos la confirmación por correo.
            </p>
            <Link to="/profile" className="mt-6 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">
              Ver mis reservas
            </Link>
          </>
        )}
        {vista === "pendiente" && (
          <>
            <Clock className="mb-4 h-10 w-10 text-primary" aria-hidden />
            <h1 className="text-xl font-semibold">Tu pago está en proceso</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              La pasarela todavía no confirma el pago de {monto}. Cuando llegue la confirmación verás tu reserva confirmada en
              Mis reservas; no hace falta pagar de nuevo.
            </p>
            <Link to="/profile" className="mt-6 rounded-xl border border-border px-5 py-2.5 text-sm font-semibold">
              Ir a mis reservas
            </Link>
          </>
        )}
        {(vista === "fallido" || vista === "cancelado") && (
          <>
            <XCircle className="mb-4 h-10 w-10 text-destructive" aria-hidden />
            <h1 className="text-xl font-semibold">{vista === "fallido" ? "El pago no fue aprobado" : "No se realizó el pago"}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {vista === "fallido"
                ? "Tu banco o la pasarela rechazó el cobro. Tu reserva sigue registrada: puedes intentar con otra tarjeta u otro medio."
                : "Saliste de la página de pago sin pagar. Tu reserva sigue registrada y puedes pagarla cuando quieras."}
            </p>
            <Link to={reintentar} className="mt-6 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">
              Intentar de nuevo
            </Link>
          </>
        )}
        {vista === "error" && (
          <>
            <XCircle className="mb-4 h-10 w-10 text-destructive" aria-hidden />
            <h1 className="text-xl font-semibold">No pudimos consultar tu pago</h1>
            <p className="mt-2 text-sm text-muted-foreground">Revisa el estado en Mis reservas o escríbenos por WhatsApp.</p>
            <Link to="/profile" className="mt-6 rounded-xl border border-border px-5 py-2.5 text-sm font-semibold">
              Ir a mis reservas
            </Link>
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}
