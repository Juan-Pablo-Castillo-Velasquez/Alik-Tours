import { useEffect, useState } from "react";
import { Headset } from "lucide-react";
import { EVENTO_SOPORTE, minutosRestantes, modoSoporte, salirModoSoporte, type ModoSoporte } from "../../../api/v1/soporte";
import { saasService } from "../../../services/saas.service";

// Banner fijo "Modo soporte" (docs/SAAS-PRODUCTO.md 4.2): visible mientras esta
// pestaña usa el token de una sesión de soporte. Salir cierra la sesión en el
// backend y vuelve a la consola con la sesión normal del superadmin.
export default function BannerModoSoporte() {
  const [modo, setModo] = useState<ModoSoporte | null>(() => modoSoporte());
  const [, setTic] = useState(0);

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

  return (
    <div role="status" className="sticky top-0 z-40 flex flex-wrap items-center gap-x-4 gap-y-2 bg-warning px-4 py-2.5 text-sm text-warning-foreground">
      <Headset className="h-4 w-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        <strong>Modo soporte: {modo.operador}</strong> en {modo.agencia}
        {modo.solo_lectura !== false ? " · solo lectura" : " · con escritura"} · quedan {minutosRestantes(modo)} min. Todo queda en la
        auditoría.
      </p>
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
