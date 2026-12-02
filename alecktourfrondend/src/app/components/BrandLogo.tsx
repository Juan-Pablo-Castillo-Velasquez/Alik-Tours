import { useSitio } from "../context/SitioContext";
import { resolverUrlImagen } from "../context/sitioIdentidad";

interface Props {
  /** Lado en píxeles (el logo es circular). */
  size?: number;
  className?: string;
}

// Logo de la agencia (módulo "Sitio web" del panel; por defecto, el logo
// oficial de Alik Tours). Siempre se acompaña del nombre en texto (Navbar,
// Footer, AdminHeader) para no depender solo de la imagen. Si la agencia no
// tiene logo cargado se muestra su inicial, nunca el logo de otra marca.
export default function BrandLogo({ size = 44, className = "" }: Props) {
  const { sitio } = useSitio();
  if (!sitio.logo_url) {
    return (
      <span
        aria-hidden="true"
        className={`shrink-0 rounded-full bg-primary text-primary-foreground font-bold flex items-center justify-center ${className}`}
        style={{ width: size, height: size, fontSize: Math.round(size * 0.45) }}
      >
        {sitio.nombre_comercial.trim().charAt(0).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={resolverUrlImagen(sitio.logo_url)}
      alt={`Logo de ${sitio.nombre_comercial}`}
      width={size}
      height={size}
      decoding="async"
      className={`shrink-0 rounded-full object-contain ${className}`}
      style={{ width: size, height: size }}
    />
  );
}
