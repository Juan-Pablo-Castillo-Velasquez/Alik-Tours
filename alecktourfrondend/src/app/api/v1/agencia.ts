// Multi-agencia (docs/MULTI-AGENCIA.md): la API atiende a varias agencias y
// sabe de cuál es cada petición por la cabecera X-Agencia (o por el dominio).
// Por defecto NO se envía nada y el backend usa la agencia 1 (Alik Tours),
// así que el sitio actual funciona igual que siempre.
//
// Se envía X-Agencia cuando:
// 1. la URL trae ?agencia=<slug> (se guarda en sessionStorage para el resto de
//    la visita en esa pestaña; ?agencia= vacío la olvida), o
// 2. hay una guardada de antes en la pestaña, o
// 3. el build define VITE_AGENCIA=<slug> (un despliegue por agencia).

export const CABECERA_AGENCIA = "X-Agencia";
const CLAVE_SESION = "agencia";
const SLUG_VALIDO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function normalizar(valor: string | null | undefined): string | null {
  const slug = (valor ?? "").trim().toLowerCase();
  return slug && slug.length <= 40 && SLUG_VALIDO.test(slug) ? slug : null;
}

function leerDeLaUrl(): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  if (!params.has(CLAVE_SESION)) return;
  try {
    const slug = normalizar(params.get(CLAVE_SESION));
    if (slug) sessionStorage.setItem(CLAVE_SESION, slug);
    else sessionStorage.removeItem(CLAVE_SESION);
  } catch {
    // sessionStorage bloqueado (modo privado estricto): se ignora.
  }
}

/** Slug de la agencia a la que habla este frontend, o null (agencia por defecto). */
export function agenciaActual(): string | null {
  leerDeLaUrl();
  try {
    const guardada = normalizar(sessionStorage.getItem(CLAVE_SESION));
    if (guardada) return guardada;
  } catch {
    // sin sessionStorage: se sigue con la variable de entorno
  }
  return normalizar(import.meta.env.VITE_AGENCIA as string | undefined);
}

/** Agrega X-Agencia a las cabeceras de una petición a NUESTRA API (si hay agencia). */
export function conAgencia(init: RequestInit = {}): RequestInit {
  const slug = agenciaActual();
  if (!slug) return init;
  const headers = new Headers(init.headers);
  headers.set(CABECERA_AGENCIA, slug);
  return { ...init, headers };
}
