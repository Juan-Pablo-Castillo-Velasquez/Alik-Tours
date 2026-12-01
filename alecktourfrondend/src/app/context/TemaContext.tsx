import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { Tema, temaService } from "../services/tema.service";
import { equilibrarColor, FRANJAS } from "../utils/equilibrarColor";

interface TemaContextType {
  temaActivo: Tema | null;
  /** Llamar después de crear/editar/activar/eliminar un tema desde
   * ModuleTemas.tsx para que el sitio en vivo (navbar, botones, footer)
   * refleje el cambio sin necesitar un refresh completo de la página. */
  refrescarTemaActivo: () => Promise<void>;
}

const TemaContext = createContext<TemaContextType | null>(null);

const STYLE_TAG_ID = "tema-temporada-runtime";
const ATTR = "data-tema-temporada";

function hexToRgb(hex: string): string {
  const limpio = hex.replace("#", "");
  const r = parseInt(limpio.substring(0, 2), 16);
  const g = parseInt(limpio.substring(2, 4), 16);
  const b = parseInt(limpio.substring(4, 6), 16);
  return `${r}, ${g}, ${b}`;
}

// El <meta name="theme-color"> (index.html) es lo que Android/PWA/algunos
// navegadores usan para colorear la barra de título del sistema -- antes
// quedaba fijo en un teal (#0F766E) que no existe en ninguna parte de la
// paleta real. En vez de duplicar a mano la lógica de claro/oscuro/tema
// de temporada (que ya vive resuelta en la cascada de CSS, ver
// theme.css y el <style id="tema-temporada-runtime"> de más abajo), se
// lee directamente el --primary YA COMPUTADO de <html> -- así queda
// correcto sin importar qué lo cambió (activar un tema, o alternar
// claro/oscuro en ThemeToggle.tsx, que llama a esta misma función).
export function sincronizarThemeColorMeta(): void {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const primario = getComputedStyle(document.documentElement).getPropertyValue("--primary").trim();
  if (primario) meta.setAttribute("content", primario);
}

// El favicon es SIEMPRE el logo oficial, también con un tema de temporada
// activo: es lo que se ve en la pestaña y en los resultados de Google, y la
// marca debe reconocerse igual todo el año (antes Halloween lo cambiaba por
// un fantasma). Se reescriben los href por si quedó uno viejo en caché.
function aplicarFaviconTemporada(_tema: Tema | null): void {
  const svgLink = document.getElementById("favicon-svg") as HTMLLinkElement | null;
  const pngLink = document.getElementById("favicon-png") as HTMLLinkElement | null;
  if (!svgLink || !pngLink) return;
  svgLink.type = "image/png";
  svgLink.href = "/icon-192.png";
  pngLink.href = "/favicon.png";
}

// Recolorea TODO el sitio (navbar, botones, footer, hero, sidebar admin)
// según el tema de temporada activo, sin tocar layout ni fondos/textos
// base -- ver theme.css ("TOKENS DERIVADOS PARA TEMAS DE TEMPORADA") para
// por qué basta con redefinir --primary/--gold/-rgb. Usa el mismo patrón
// [data-x] + .dark[data-x] que ya usa el propio :root/.dark del proyecto
// para claro/oscuro, así que respeta el modo claro/oscuro del visitante
// (ver ThemeToggle.tsx, que alterna la clase .dark en <html>).
function aplicarTemaEnDOM(tema: Tema | null): void {
  const root = document.documentElement;

  // El tema "Marca" (predeterminado) no necesita ningún override: los
  // valores base de theme.css YA son sus colores -- sin tema activo, o
  // si el activo es el predeterminado, el sitio queda exactamente igual
  // que hoy (conservando el color actual, como se pidió).
  aplicarFaviconTemporada(tema);

  if (!tema || tema.es_predeterminado) {
    root.removeAttribute(ATTR);
    document.getElementById(STYLE_TAG_ID)?.remove();
    // Recién ahora que el atributo/estilo de override ya se quitó del DOM
    // -- si se leyera --primary computado ANTES de este punto, se leería
    // el valor de la temporada que se acaba de desactivar, no el real.
    sincronizarThemeColorMeta();
    return;
  }

  root.setAttribute(ATTR, tema.clave);

  let styleTag = document.getElementById(STYLE_TAG_ID) as HTMLStyleElement | null;
  if (!styleTag) {
    styleTag = document.createElement("style");
    styleTag.id = STYLE_TAG_ID;
    document.head.appendChild(styleTag);
  }

  // Los colores del admin se llevan a la franja de la marca (mismo tono,
  // menos saturación): un rojo navideño encendido no cubre toda la página.
  const c = {
    primarioClaro: equilibrarColor(tema.color_primario_claro, FRANJAS.primarioClaro),
    primarioOscuro: equilibrarColor(tema.color_primario_oscuro, FRANJAS.primarioOscuro),
    secundarioClaro: equilibrarColor(tema.color_secundario_claro, FRANJAS.secundarioClaro),
    secundarioOscuro: equilibrarColor(tema.color_secundario_oscuro, FRANJAS.secundarioOscuro),
  };

  const selector = `[${ATTR}="${tema.clave}"]`;
  styleTag.textContent = `
${selector} {
  --primary: ${c.primarioClaro};
  --primary-rgb: ${hexToRgb(c.primarioClaro)};
  --gold: ${c.secundarioClaro};
  --gold-rgb: ${hexToRgb(c.secundarioClaro)};
  --gold-surface: ${c.secundarioOscuro};
  --gold-surface-rgb: ${hexToRgb(c.secundarioOscuro)};
}
.dark${selector} {
  --primary: ${c.primarioOscuro};
  --primary-rgb: ${hexToRgb(c.primarioOscuro)};
  --gold: ${c.secundarioOscuro};
  --gold-rgb: ${hexToRgb(c.secundarioOscuro)};
}

/* Antes esto también reteñía el FONDO de .navbar-surface con más
   opacidad de --primary-rgb -- se quitó (ver theme.css, sección 13):
   con el Hero ahora oscurecido (scrim sobre la foto), un navbar del
   mismo morado/granate de temporada se leía pegado al fondo en vez de
   como una barra propia. La señal de "hay una temporada activa" queda
   en la franja superior (más gruesa y con más brillo acá) y en el
   badge del logo (Navbar.tsx), no en toda la superficie del navbar. */
${selector} .navbar-surface::before {
  height: 5px;
  box-shadow: 0 2px 12px rgba(var(--gold-rgb), 0.6);
}
`.trim();

  sincronizarThemeColorMeta();
}

// Último tema activo conocido, guardado en este navegador. Permite pintar
// el primer render ya con los colores de la temporada sin esperar a la
// red: antes TemaProvider no mostraba NADA (pantalla "TemaCargando" a
// pantalla completa) hasta que respondía GET /api/temas/activo, y con el
// backend en arranque en frío (Render free) eso dejaba el sitio entero
// bloqueado decenas de segundos. Ahora la página se muestra de inmediato
// y el tema real se confirma/actualiza en cuanto responde el API.
const TEMA_CACHE_KEY = "alik:tema-activo";

function leerTemaGuardado(): Tema | null {
  try {
    const raw = localStorage.getItem(TEMA_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Tema) : null;
  } catch {
    return null;
  }
}

function guardarTema(tema: Tema | null): void {
  try {
    if (tema) localStorage.setItem(TEMA_CACHE_KEY, JSON.stringify(tema));
    else localStorage.removeItem(TEMA_CACHE_KEY);
  } catch {
    /* almacenamiento no disponible (modo privado): solo se pierde el atajo */
  }
}

export function TemaProvider({ children }: { children: ReactNode }) {
  const [temaActivo, setTemaActivo] = useState<Tema | null>(() => {
    const guardado = leerTemaGuardado();
    // Se aplica de forma síncrona, antes del primer pintado de la app.
    aplicarTemaEnDOM(guardado);
    return guardado;
  });

  const refrescarTemaActivo = useCallback(async () => {
    try {
      const tema = await temaService.getActivo();
      setTemaActivo(tema);
      aplicarTemaEnDOM(tema);
      guardarTema(tema);
    } catch {
      // Sin ningún tema configurado todavía, o backend no disponible en
      // este momento -- el sitio se queda con los colores que ya tiene,
      // nunca se rompe ni se bloquea por esto.
    }
  }, []);

  useEffect(() => {
    refrescarTemaActivo();
  }, [refrescarTemaActivo]);

  return (
    <TemaContext.Provider value={{ temaActivo, refrescarTemaActivo }}>
      {children}
    </TemaContext.Provider>
  );
}

export function useTema(): TemaContextType {
  const ctx = useContext(TemaContext);
  if (!ctx) throw new Error("useTema debe usarse dentro de <TemaProvider>");
  return ctx;
}
