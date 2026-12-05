// Fuente única de la identidad comercial de la agencia. Antes el nombre
// aparecía escrito de cuatro formas distintas (AlekTours, AlecTours,
// Alik tours, Alik Tours) y cada componente dibujaba su propio "logo"
// con un ícono de avión -- todo lo visible ahora sale de aquí.
// Nombre por defecto del build: VITE_NOMBRE_SITIO (por defecto "Alik Tours").
// En ejecución manda lo que el admin guarda en "Sitio web" (SitioContext);
// este valor solo se ve antes de que responda /api/sitio la primera vez.
const NOMBRE_BUILD = (import.meta.env.VITE_NOMBRE_SITIO as string | undefined)?.trim() || "Alik Tours";

export const BRAND = {
  name: NOMBRE_BUILD,
  slogan: "Viajar Para Vivir",
  // Registro Nacional de Turismo (publicado por la agencia en su perfil
  // oficial de Instagram).
  rnt: "224224",
  siteUrl: "https://alik-tours.vercel.app",
  // Teléfono publicado en el JSON-LD del sitio (index.html).
  telefono: "+57 322 812 7104",
  // Número de WhatsApp de la agencia (botones "Escríbenos por WhatsApp").
  whatsapp: "+57 322 817 4200",
  instagram: "https://www.instagram.com/aliktours/",
  // Logo oficial (círculo "ALIK TOURS - Viajar Para Vivir"), ver public/.
  logo: "/logo-alik-tours-160.png",
  logoLarge: "/logo-alik-tours.png",
} as const;
