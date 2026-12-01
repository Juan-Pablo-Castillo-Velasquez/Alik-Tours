// Equilibrio de los colores de temporada.
//
// El admin puede crear un tema con un rojo muy encendido (p. ej. una
// "Navidad roja" #d0102a). Como --primary pinta el navbar, los botones, los
// íconos y los enlaces, un rojo saturado termina cubriendo toda la página:
// cansa la vista y, en precios o saldos, se lee como "deuda". Aquí se
// conserva el TONO que eligió el admin (sigue siendo rojo, verde, morado…)
// pero se lleva su saturación y su luz a la misma franja que el vino de la
// marca (#6e1832), que ya está probado como un color que acompaña en vez de
// gritar. Los colores que ya están dentro de la franja no cambian.

type Hsl = { h: number; s: number; l: number };

function hexAHsl(hex: string): Hsl | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h /= 6;
  return { h, s, l };
}

function hslAHex({ h, s, l }: Hsl): string {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    const c = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export interface Franja {
  /** Saturación máxima (0–1) para tonos fríos y verdes. */
  sMax: number;
  /** Saturación máxima para rojos, magentas y naranjas, los que más cansan
   * la vista en superficies grandes y que en precios se leen como alerta. */
  sMaxCalidos: number;
  /** Luz mínima y máxima (0–1). */
  lMin: number;
  lMax: number;
}

/** Franjas por uso. Primario claro = sobre fondo claro con texto blanco
 * encima (botones, navbar); oscuro = acento sobre fondo oscuro. */
export const FRANJAS = {
  primarioClaro: { sMax: 0.85, sMaxCalidos: 0.65, lMin: 0.2, lMax: 0.3 },
  primarioOscuro: { sMax: 0.6, sMaxCalidos: 0.5, lMin: 0.5, lMax: 0.6 },
  secundarioClaro: { sMax: 0.7, sMaxCalidos: 0.62, lMin: 0.38, lMax: 0.56 },
  secundarioOscuro: { sMax: 0.75, sMaxCalidos: 0.7, lMin: 0.6, lMax: 0.8 },
} satisfies Record<string, Franja>;

/** Lleva un color a la franja indicada conservando su tono. Si no es un hex
 * válido de 6 dígitos, lo devuelve sin tocar. */
export function equilibrarColor(hex: string, franja: Franja): string {
  const hsl = hexAHsl(hex);
  if (!hsl) return hex;
  // Rojo/magenta/naranja: tono de 330° a 40°.
  const calido = hsl.h >= 330 / 360 || hsl.h <= 40 / 360;
  const s = Math.min(hsl.s, calido ? franja.sMaxCalidos : franja.sMax);
  const l = Math.min(Math.max(hsl.l, franja.lMin), franja.lMax);
  if (Math.abs(s - hsl.s) < 0.005 && Math.abs(l - hsl.l) < 0.005) return hex.toLowerCase();
  return hslAHex({ h: hsl.h, s, l });
}
