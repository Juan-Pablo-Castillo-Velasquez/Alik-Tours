import { useEffect } from "react";
import { toast } from "sonner";
import { EVENTO_DESPERTANDO, EVENTO_DESPIERTO } from "../../api/v1/api";

/** Mientras el backend arranca (plan gratuito de Render), un aviso claro en
 * vez de pantallas vacías o "Failed to fetch". Se cierra solo al responder. */
export default function AvisoServidorDespertando() {
  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const alDespertar = () => {
      // Si el servidor responde en menos de 1,5 s no vale la pena mostrar nada.
      clearTimeout(temporizador);
      temporizador = setTimeout(() => {
        toast.loading("Encendiendo el servidor…", {
          id: "servidor-despertando",
          description: "La primera visita después de un rato puede tardar hasta un minuto. Ya casi.",
          duration: Infinity,
        });
      }, 1500);
    };
    const alResponder = () => {
      clearTimeout(temporizador);
      toast.dismiss("servidor-despertando");
    };
    window.addEventListener(EVENTO_DESPERTANDO, alDespertar);
    window.addEventListener(EVENTO_DESPIERTO, alResponder);
    return () => {
      clearTimeout(temporizador);
      window.removeEventListener(EVENTO_DESPERTANDO, alDespertar);
      window.removeEventListener(EVENTO_DESPIERTO, alResponder);
    };
  }, []);
  return null;
}
