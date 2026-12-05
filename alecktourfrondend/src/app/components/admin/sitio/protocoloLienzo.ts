// Mensajes entre el editor visual (panel) y el lienzo (/admin/lienzo, en un
// iframe del mismo origen). El iframe existe para que la vista previa por
// dispositivo use las media queries reales del ancho elegido.
// Ambos lados aceptan mensajes SOLO del mismo origen y de la ventana esperada.
import type { Seccion } from "../../../services/sitio.service";
import { infoTipo } from "../../sitio/tiposSeccion";

export const RUTA_LIENZO = "/admin/lienzo";

export type MensajeEditor =
  | { fuente: "alik-editor"; tipo: "render"; secciones: Seccion[]; seleccionada: number | null }
  | { fuente: "alik-editor"; tipo: "desplazar"; id: number };

export type MensajeLienzo =
  | { fuente: "alik-lienzo"; tipo: "listo" }
  | { fuente: "alik-lienzo"; tipo: "seleccionar"; id: number }
  | { fuente: "alik-lienzo"; tipo: "insertar"; posicion: number };

export function esMensajeEditor(e: MessageEvent): e is MessageEvent<MensajeEditor> {
  return e.origin === window.location.origin && e.data?.fuente === "alik-editor";
}

export function esMensajeLienzo(e: MessageEvent): e is MessageEvent<MensajeLienzo> {
  return e.origin === window.location.origin && e.data?.fuente === "alik-lienzo";
}

export type Dispositivo = "escritorio" | "tableta" | "movil";

export const ANCHO_DISPOSITIVO: Record<Dispositivo, number> = { escritorio: 1280, tableta: 768, movil: 390 };

export const nombreTipo = (tipo: string) => infoTipo(tipo)?.nombre ?? tipo;
