import { useEffect, useState } from "react";
import { Headset, PenLine } from "lucide-react";
import { toast } from "sonner";
import {
  entrarModoSoporte,
  EVENTO_SOPORTE,
  minutosRestantes,
  modoSoporte,
  salirModoSoporte,
  type ModoSoporte,
} from "../../../api/v1/soporte";
import { saasService } from "../../../services/saas.service";
import ConfirmDialog from "../ui/ConfirmDialog";

// Banner fijo "Modo soporte" (docs/SAAS-PRODUCTO.md 4.2): visible mientras esta
// pestaña usa el token de una sesión de soporte. Salir cierra la sesión en el
// backend y vuelve a la consola con la sesión normal del superadmin.
export default function BannerModoSoporte() {
  const [modo, setModo] = useState<ModoSoporte | null>(() => modoSoporte());
  const [, setTic] = useState(0);
  const [pidiendoEscritura, setPidiendoEscritura] = useState(false);

  useEffect(() => {
    const leer = () => setModo(modoSoporte());
    window.addEventListener(EVENTO_SOPORTE, leer);
    const t = setInterval(() => {
      leer();
      setTic((n) => n + 1);
    }, 30_000);
    return () => {
      window.removeEventListener(EVENTO_SOPORTE, leer);
      clearInterval(t);
    };
  }, []);

  if (!modo) return null;

  const salir = async () => {
    const id = modo.id_sesion;
    // Primero se suelta el token de soporte: /plataforma solo acepta el del superadmin.
    salirModoSoporte();
    if (id) await saasService.cerrarSoporte(id).catch(() => undefined);
    window.location.assign("/admin?agencia=&modulo=plataforma");
  };

  const soloLectura = modo.solo_lectura !== false;

  // Segundo motivo (docs/API-SAAS.md, Modo soporte): POST
  // /plataforma/soporte/{id}/escritura con la sesión normal del superadmin.
  const habilitarEscritura = async (motivo?: string) => {
    if (!modo.id_sesion || !motivo) return;
    try {
      const sesion = await saasService.habilitarEscrituraSoporte(modo.id_sesion, motivo);
      entrarModoSoporte({ ...modo, solo_lectura: sesion.solo_lectura, expira_en: sesion.expira_en ?? modo.expira_en });
      toast.success("Escritura habilitada: cada cambio queda en la auditoría.");
    } catch (e) {
      toast.error((e as Error).message || "No se pudo habilitar la escritura.");
      throw e;
    }
  };

  return (
    <div role="status" className="sticky top-0 z-40 flex flex-wrap items-center gap-x-4 gap-y-2 bg-warning px-4 py-2.5 text-sm text-warning-foreground">
      <Headset className="h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        <strong>Modo soporte: {modo.operador}</strong> en {modo.agencia}
        {soloLectura ? " · solo lectura" : " · "}
        {!soloLectura && <strong>escritura habilitada</strong>} · quedan {minutosRestantes(modo)} min. Todo queda en la auditoría.
      </p>
      {soloLectura && modo.id_sesion ? (
        <button
          type="button"
          onClick={() => setPidiendoEscritura(true)}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-white/15 px-3 font-semibold hover:bg-white/25"
        >
          <PenLine className="h-4 w-4" aria-hidden />
          Habilitar escritura
        </button>
      ) : null}
      <ConfirmDialog
        open={pidiendoEscritura}
        onOpenChange={setPidiendoEscritura}
        title={`¿Habilitar escritura en ${modo.agencia}?`}
        description={`Podrás crear, editar y borrar datos de ${modo.agencia} hasta que salgas del modo soporte. Cada cambio queda en la auditoría con tu usuario y este motivo, y la agencia lo ve en sus accesos de soporte.`}
        confirmLabel="Habilitar escritura"
        requireReason
        reasonLabel="Motivo para escribir (queda en la auditoría)"
        reasonPlaceholder="Ej.: corregir la configuración de la pasarela que pidió la agencia"
        maxReasonLength={300}
        destructive
        onConfirm={habilitarEscritura}
      />
      <button
        type="button"
        onClick={salir}
        className="min-h-[34px] rounded-lg bg-white/15 px-3 font-semibold hover:bg-white/25"
      >
        Salir del modo soporte
      </button>
    </div>
  );
}
