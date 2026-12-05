import { useEffect, useState } from "react";
import { DESCRIPCION_PLAN, PLANES_REFERENCIA, planesVisibles, type Plan } from "../content/plataforma";
import { saasService } from "../services/saas.service";

/**
 * Planes pagos del SaaS desde GET /api/planes (el superadmin cambia un precio
 * y se ve al recargar, sin desplegar el frontend). Si la ruta todavía no
 * existe o falla, usa los valores del doc de producto para no dejar la tabla
 * vacía; `origen` dice cuál se está mostrando.
 */
export function usePlanes() {
  const [planes, setPlanes] = useState<Plan[]>(PLANES_REFERENCIA);
  const [origen, setOrigen] = useState<"api" | "referencia">("referencia");
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vivo = true;
    saasService
      .planes()
      .then((r) => {
        if (!vivo) return;
        // docs/API-SAAS.md §3: {"planes": [...], "dias_prueba", ...}.
        const visibles = planesVisibles(Array.isArray(r?.planes) ? r.planes : []);
        if (visibles.length > 0) {
          setPlanes(visibles.map((p) => ({ ...p, descripcion: p.descripcion ?? DESCRIPCION_PLAN[p.clave] ?? null })));
          setOrigen("api");
        }
      })
      .catch(() => {
        /* se quedan los de referencia */
      })
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, []);

  return { planes, origen, cargando };
}
