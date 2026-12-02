import { useEffect, useState } from "react";
import { SECCIONES_INICIO_POR_DEFECTO } from "../components/sitio/seccionesInicio";
import { sitioService, type PaginaPublica, type Seccion } from "../services/sitio.service";

// Secciones de la página de inicio configuradas en el panel ("Sitio web").
//
// Nunca deja el home en blanco: mientras responde el API (o si falla) se
// usa la última configuración vista en este navegador y, si no hay, el
// orden de siempre. Así el Hero se pinta desde el primer render sin saltos.
export const INICIO_CACHE_KEY = "alik:pagina-inicio";
export const SLUG_INICIO = "inicio";

type Guardado = Pick<PaginaPublica, "descripcion_seo" | "secciones">;

function leer(): Guardado | null {
  try {
    const raw = localStorage.getItem(INICIO_CACHE_KEY);
    const datos = raw ? (JSON.parse(raw) as Guardado) : null;
    return datos && Array.isArray(datos.secciones) ? datos : null;
  } catch {
    return null;
  }
}

function guardar(datos: Guardado): void {
  try {
    localStorage.setItem(INICIO_CACHE_KEY, JSON.stringify(datos));
  } catch {
    /* sin almacenamiento: solo se pierde el atajo del próximo arranque */
  }
}

export function usePaginaInicio(): { secciones: Seccion[]; descripcion: string | null } {
  const [pagina, setPagina] = useState<Guardado>(
    () => leer() ?? { descripcion_seo: null, secciones: SECCIONES_INICIO_POR_DEFECTO },
  );

  useEffect(() => {
    let vigente = true;
    sitioService
      .getPagina(SLUG_INICIO)
      .then((p) => {
        if (!vigente || !Array.isArray(p?.secciones)) return;
        const datos = { descripcion_seo: p.descripcion_seo ?? null, secciones: p.secciones };
        setPagina(datos);
        guardar(datos);
      })
      .catch(() => {
        /* se queda con lo guardado o con el orden de siempre */
      });
    return () => {
      vigente = false;
    };
  }, []);

  return { secciones: pagina.secciones, descripcion: pagina.descripcion_seo };
}
