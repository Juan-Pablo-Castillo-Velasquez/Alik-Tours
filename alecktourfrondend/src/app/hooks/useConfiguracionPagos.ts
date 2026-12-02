import { useEffect, useState } from "react";
import { ConfiguracionPagos, MetodoPago, pagoService } from "../services/reserva.service";

/** Opción virtual del selector: no existe en /metodos-pago, la abre la pasarela. */
export const METODO_STRIPE: MetodoPago = { id_metodo: -1, nombre_metodo: "Tarjeta (Stripe)", codigo: "stripe" };

let cache: Promise<ConfiguracionPagos> | null = null;

/** Pasarela activa del backend (una sola consulta por carga de la app). */
export function useConfiguracionPagos() {
  const [config, setConfig] = useState<ConfiguracionPagos | null>(null);
  useEffect(() => {
    let vivo = true;
    cache ??= pagoService.getConfiguracion().catch(() => {
      cache = null;
      return { pasarela: "simulada", stripe_publishable_key: null } as ConfiguracionPagos;
    });
    cache.then((c) => vivo && setConfig(c));
    return () => {
      vivo = false;
    };
  }, []);
  return { config, stripeActivo: config?.pasarela === "stripe" };
}

/** Solo para pruebas: olvida la configuración ya pedida. */
export function reiniciarConfiguracionPagos() {
  cache = null;
}
