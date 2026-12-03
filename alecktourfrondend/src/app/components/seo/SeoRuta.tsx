import { useEffect } from "react";
import { useLocation } from "react-router";
import { setCanonical, setRobots } from "../../hooks/useSeoMeta";
import { esRutaPrivada, origenSitio } from "../../utils/seo";

/**
 * SEO común a todas las rutas (va en RootLayout):
 * - URL canónica y og:url = dominio + ruta, sin parámetros de búsqueda.
 *   Antes, al navegar dentro del sitio, la canónica se quedaba con la de la
 *   página anterior en las rutas que no llamaban a useSeoMeta.
 * - noindex en cuenta, reserva, pago y panel (misma lista que robots.txt).
 * Las páginas que necesitan algo propio (título, imagen, JSON-LD) usan
 * useSeoMeta encima de esto.
 */
export default function SeoRuta() {
  const { pathname } = useLocation();

  useEffect(() => {
    const url = `${origenSitio()}${pathname}`;
    setCanonical(url);
    document.head.querySelector('meta[property="og:url"]')?.setAttribute("content", url);
  }, [pathname]);

  const privada = esRutaPrivada(pathname);
  useEffect(() => {
    if (!privada) return;
    const previo = setRobots("noindex, nofollow");
    return () => {
      setRobots(previo);
    };
  }, [privada]);

  return null;
}
