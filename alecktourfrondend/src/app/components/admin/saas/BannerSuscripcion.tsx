import { AlertTriangle, Ban, Clock, Info, Lock } from "lucide-react";
import type { MiSuscripcion } from "../../../services/saas.service";
import { diaMes } from "../../../utils/fechasSaas";

// Banner de estado de la suscripción en el panel (docs/SAAS-PRODUCTO.md 2.2):
// prueba → días restantes; vencida → aviso rojo; suspendida/cancelada → bloqueo.
// El texto viene de la API (`aviso`) cuando lo trae; si no, se arma aquí.

type Nivel = "info" | "aviso" | "error";

export interface DatosBanner {
  nivel: Nivel;
  mensaje: string;
  accion: string | null;
}

export function datosBanner(s: MiSuscripcion | null): DatosBanner | null {
  if (!s || s.es_fundador) return null;
  const dias = s.dias_restantes;
  const desdeApi = s.aviso?.mensaje;
  switch (s.estado) {
    case "pendiente_verificacion":
      return { nivel: "aviso", mensaje: desdeApi ?? "Verifica tu correo para empezar tu prueba gratis.", accion: null };
    case "prueba": {
      if (s.pago_pendiente) return { nivel: "info", mensaje: "Recibimos tu pago y lo estamos verificando.", accion: "Ver mi plan" };
      const texto =
        dias === null || dias === undefined
          ? "Estás en el periodo de prueba."
          : dias <= 0
            ? "Tu prueba termina hoy."
            : `Te quedan ${dias} ${dias === 1 ? "día" : "días"} de prueba.`;
      return { nivel: dias !== null && dias !== undefined && dias <= 3 ? "aviso" : "info", mensaje: desdeApi ?? texto, accion: "Elegir plan" };
    }
    case "vencida":
      return {
        nivel: "error",
        mensaje:
          desdeApi ??
          `No pudimos cobrar tu plan. Actualiza el pago antes del ${diaMes(s.gracia_hasta)} para evitar la suspensión.`,
        accion: "Pagar ahora",
      };
    case "suspendida":
      return {
        nivel: "error",
        mensaje: desdeApi ?? "Tu cuenta está suspendida. Tu sitio no recibe reservas nuevas hasta que pagues tu plan.",
        accion: "Pagar ahora",
      };
    case "cancelada":
      return {
        nivel: "error",
        mensaje: desdeApi ?? "Tu suscripción está cancelada. Puedes exportar tus datos o reactivarla eligiendo un plan.",
        accion: "Ver opciones",
      };
    case "activa":
      if (s.cancelar_al_final_periodo) {
        return { nivel: "aviso", mensaje: desdeApi ?? `Tu plan termina el ${diaMes(s.periodo_fin)}.`, accion: "Ver mi plan" };
      }
      if (s.aviso) return { nivel: s.aviso.nivel, mensaje: s.aviso.mensaje, accion: "Ver mi plan" };
      return null;
    default:
      return null;
  }
}

const ESTILO: Record<Nivel, string> = {
  info: "border-info/30 bg-info/10 text-foreground",
  aviso: "border-warning/40 bg-warning/10 text-foreground",
  error: "border-destructive/40 bg-destructive/10 text-foreground",
};

const ICONO = { info: Info, aviso: Clock, error: AlertTriangle };

export default function BannerSuscripcion({
  suscripcion,
  onAccion,
}: {
  suscripcion: MiSuscripcion | null;
  onAccion: () => void;
}) {
  const datos = datosBanner(suscripcion);
  if (!datos) return null;
  const Icono = suscripcion?.estado === "suspendida" ? Lock : suscripcion?.estado === "cancelada" ? Ban : ICONO[datos.nivel];
  return (
    <div
      role={datos.nivel === "error" ? "alert" : "status"}
      className={`mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border px-4 py-3 text-sm ${ESTILO[datos.nivel]}`}
    >
      <Icono
        className={`h-5 w-5 shrink-0 ${datos.nivel === "error" ? "text-destructive" : datos.nivel === "aviso" ? "text-warning" : "text-info"}`}
        aria-hidden
      />
      <p className="min-w-0 flex-1 font-medium">{datos.mensaje}</p>
      {datos.accion && (
        <button
          type="button"
          onClick={onAccion}
          className={`inline-flex min-h-[36px] items-center rounded-xl px-3.5 text-sm font-semibold transition-colors ${
            datos.nivel === "error"
              ? "bg-destructive text-white hover:bg-destructive/90"
              : "bg-primary text-primary-foreground hover:bg-primary/90"
          }`}
        >
          {datos.accion}
        </button>
      )}
    </div>
  );
}

/** Lo que ve un módulo bloqueado mientras la agencia está suspendida o cancelada. */
export function PantallaBloqueo({ suscripcion, onIrAPlan }: { suscripcion: MiSuscripcion; onIrAPlan: () => void }) {
  const cancelada = suscripcion.estado === "cancelada";
  return (
    <section aria-labelledby="titulo-bloqueo" className="mx-auto max-w-xl rounded-3xl border border-border bg-card p-8 text-center">
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
        <Lock className="h-7 w-7" aria-hidden />
      </span>
      <h2 id="titulo-bloqueo" className="mt-5 text-xl font-bold text-foreground">
        {cancelada ? "Tu suscripción está cancelada" : "Tu cuenta está suspendida"}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        {cancelada
          ? "Este módulo no está disponible. Desde «Mi plan» puedes elegir un plan para reactivar la cuenta. Tus datos se conservan 90 días desde la cancelación."
          : "Este módulo queda bloqueado hasta que pagues tu plan. Tus datos están a salvo y los pagos de viajeros ya iniciados se siguen procesando."}
      </p>
      <button
        type="button"
        onClick={onIrAPlan}
        className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
      >
        {cancelada ? "Ver opciones" : "Pagar mi plan"}
      </button>
    </section>
  );
}
