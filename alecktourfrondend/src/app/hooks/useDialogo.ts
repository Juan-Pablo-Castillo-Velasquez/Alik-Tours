import { useEffect, useRef, type RefObject } from "react";

/**
 * Comportamiento accesible común para los modales hechos "a mano" (los que
 * no usan el Dialog de Radix porque animan con motion y su propio fondo:
 * login, registro, términos, privacidad, cancelación, reseña, etc.).
 * Cumple el patrón de diálogo modal de WAI-ARIA (APG) y WCAG 2.2:
 *
 * - Foco inicial razonable al abrir (2.4.3): el elemento marcado con
 *   `data-foco-inicial`, si no uno con `autofocus`, si no el primer campo
 *   de formulario y, si no hay, el propio diálogo (tabIndex -1).
 * - Foco atrapado: Tab y Mayús+Tab dan la vuelta dentro del diálogo (2.1.2
 *   sin trampa: Escape siempre sale).
 * - Escape cierra (solo el diálogo de más arriba cuando hay varios
 *   apilados, p. ej. Términos sobre Registro).
 * - Al cerrar, el foco vuelve al botón que lo abrió (2.4.3).
 * - Bloquea el scroll del fondo con un contador: el último que cierra lo
 *   libera (antes Términos/Privacidad dejaban `overflow: ""` al cerrarse
 *   aunque el registro siguiera abierto debajo).
 *
 * El componente sigue poniendo `role="dialog"`, `aria-modal` y
 * `aria-labelledby` en su contenedor (ver `propsDialogo`).
 */

interface Opciones {
  abierto: boolean;
  onCerrar?: () => void;
  /** Escape cierra el diálogo. Desactívalo mientras algo no se puede interrumpir. */
  cerrarConEscape?: boolean;
  /** Bloquear el scroll de la página de fondo (por defecto sí). */
  bloquearScroll?: boolean;
  /** Elemento que recibe el foco al abrir (si no, se elige solo). */
  focoInicial?: RefObject<HTMLElement | null>;
}

const SELECTOR_ENFOCABLE = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

const SELECTOR_CAMPO = "input:not([disabled]):not([type='hidden']), select:not([disabled]), textarea:not([disabled])";

/** Elementos enfocables con Tab dentro de `contenedor`, en orden del DOM. */
export function enfocables(contenedor: HTMLElement): HTMLElement[] {
  return Array.from(contenedor.querySelectorAll<HTMLElement>(SELECTOR_ENFOCABLE)).filter(
    (el) => el.tabIndex >= 0 && !el.closest("[inert]") && !el.closest("[hidden]") && el.getAttribute("aria-hidden") !== "true",
  );
}

// Pila de diálogos abiertos: solo el de arriba responde a Escape y Tab.
const pila: HTMLElement[] = [];
let bloqueos = 0;
let overflowPrevio = "";

function bloquear() {
  if (bloqueos === 0) {
    overflowPrevio = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  bloqueos += 1;
}

function desbloquear() {
  bloqueos = Math.max(0, bloqueos - 1);
  if (bloqueos === 0) document.body.style.overflow = overflowPrevio;
}

function elegirFocoInicial(contenedor: HTMLElement, preferido?: HTMLElement | null): HTMLElement {
  if (preferido && contenedor.contains(preferido)) return preferido;
  return (
    contenedor.querySelector<HTMLElement>("[data-foco-inicial]") ??
    contenedor.querySelector<HTMLElement>("[autofocus]") ??
    contenedor.querySelector<HTMLElement>(SELECTOR_CAMPO) ??
    contenedor
  );
}

/** Solo para pruebas: deja la pila y el bloqueo como al cargar la página. */
export function reiniciarDialogos() {
  pila.length = 0;
  bloqueos = 0;
  overflowPrevio = "";
  document.body.style.overflow = "";
}

export function useDialogo<T extends HTMLElement = HTMLDivElement>({
  abierto,
  onCerrar,
  cerrarConEscape = true,
  bloquearScroll = true,
  focoInicial,
}: Opciones): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  // Las funciones cambian en cada render; el efecto usa siempre la última.
  const cerrarRef = useRef(onCerrar);
  const escapeRef = useRef(cerrarConEscape);
  useEffect(() => {
    cerrarRef.current = onCerrar;
    escapeRef.current = cerrarConEscape;
  });

  useEffect(() => {
    if (!abierto) return;
    const contenedor = ref.current;
    if (!contenedor) return;

    const disparador = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pila.push(contenedor);
    if (bloquearScroll) bloquear();
    if (!contenedor.hasAttribute("tabindex")) contenedor.setAttribute("tabindex", "-1");

    // Si un hijo ya tomó el foco (autoFocus), se respeta.
    if (!contenedor.contains(document.activeElement)) {
      elegirFocoInicial(contenedor, focoInicial?.current).focus({ preventScroll: true });
    }

    const enCima = () => pila[pila.length - 1] === contenedor;
    // Otro diálogo (de Radix, en un portal) puede estar encima: solo se
    // reacciona si el foco está dentro de este o en ningún lado.
    const focoAqui = () => {
      const activo = document.activeElement;
      return !activo || activo === document.body || contenedor.contains(activo);
    };

    const alTeclear = (e: KeyboardEvent) => {
      if (!enCima() || !focoAqui()) return;
      if (e.key === "Escape") {
        if (!escapeRef.current || !cerrarRef.current) return;
        e.preventDefault();
        e.stopPropagation();
        cerrarRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const lista = enfocables(contenedor);
      if (lista.length === 0) {
        e.preventDefault();
        contenedor.focus();
        return;
      }
      const primero = lista[0];
      const ultimo = lista[lista.length - 1];
      const activo = document.activeElement;
      if (e.shiftKey && (activo === primero || activo === contenedor || !contenedor.contains(activo))) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && (activo === ultimo || !contenedor.contains(activo))) {
        e.preventDefault();
        primero.focus();
      }
    };
    document.addEventListener("keydown", alTeclear);

    return () => {
      document.removeEventListener("keydown", alTeclear);
      const i = pila.lastIndexOf(contenedor);
      if (i >= 0) pila.splice(i, 1);
      if (bloquearScroll) desbloquear();
      // Devolver el foco solo si sigue dentro del diálogo (o se perdió):
      // si la persona ya pasó a otro diálogo, no se le quita.
      const activo = document.activeElement;
      const perdido = !activo || activo === document.body || contenedor.contains(activo);
      if (perdido && disparador && disparador.isConnected) disparador.focus({ preventScroll: true });
    };
    // focoInicial es un ref estable; bloquearScroll no cambia en la vida del diálogo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  return ref;
}

/** Atributos ARIA del contenedor de un diálogo modal. */
export function propsDialogo(idTitulo: string, idDescripcion?: string) {
  return {
    role: "dialog" as const,
    "aria-modal": true as const,
    "aria-labelledby": idTitulo,
    ...(idDescripcion ? { "aria-describedby": idDescripcion } : {}),
  };
}
