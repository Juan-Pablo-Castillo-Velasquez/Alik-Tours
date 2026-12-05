// En el dominio de la plataforma, la raíz (/) es la página de venta del SaaS;
// el sitio de Alik Tours (la agencia por defecto) es la demo en vivo y se
// abre con /demo. En el dominio o subdominio de una agencia, o con
// ?agencia=slug, la raíz es el inicio de esa agencia.

const CLAVE_DEMO = "aliktours_demo";
const DOMINIO_PLATAFORMA_POR_DEFECTO = "alik-tours.vercel.app";

export function activarDemo(): void {
  try {
    sessionStorage.setItem(CLAVE_DEMO, "1");
  } catch {
    /* sin sessionStorage: la demo se ve solo en esta navegación */
  }
}

export function demoActiva(): boolean {
  try {
    return sessionStorage.getItem(CLAVE_DEMO) === "1";
  } catch {
    return false;
  }
}

export function dominioPlataforma(env: string | undefined = import.meta.env.VITE_PLATAFORMA_DOMINIO): string {
  return (env || DOMINIO_PLATAFORMA_POR_DEFECTO).replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase();
}

export function inicioEsPaginaDeVenta(opciones: {
  hostname: string;
  agencia: string | null;
  demo: boolean;
  demoPlataforma?: string;
  dominio?: string;
}): boolean {
  if (opciones.demoPlataforma === "false") return false;
  if (opciones.agencia || opciones.demo) return false;
  return opciones.hostname.toLowerCase() === (opciones.dominio ?? dominioPlataforma());
}
