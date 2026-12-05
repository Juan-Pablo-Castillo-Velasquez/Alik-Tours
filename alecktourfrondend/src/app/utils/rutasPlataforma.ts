// Rutas con la identidad de la PLATAFORMA (SaaS), no de la agencia: ahí no
// van los elementos propios del sitio de la agencia (chat con su asesor, guía
// de uso del sitio, ambiente de temporada).
const RUTAS_PLATAFORMA = ["/para-agencias", "/plataforma", "/registro-agencia", "/terminos-plataforma", "/tratamiento-datos-plataforma"];

export function esRutaPlataforma(pathname: string): boolean {
  return RUTAS_PLATAFORMA.some((r) => pathname === r || pathname.startsWith(`${r}/`));
}
