// Checklist de activación de una agencia nueva (docs/SAAS-PRODUCTO.md 3.4 y
// 3.5). El progreso sale de los datos reales de la agencia; esta función es
// pura para poder probarla sin pantallas.
//
// Fuentes (endpoints existentes):
// - Marca y datos legales: GET /api/admin/sitio
// - Productos: GET /api/hoteles/?todos=true y GET /api/paquetes?incluir_inactivos=true
// - Métodos de pago: GET /api/pagos/configuracion (pasarela "stripe" = real).
//   Hoy no hay configuración de cobro por agencia; si la agencia cobra por
//   transferencia o Nequi (que no requieren conexión) puede marcar el paso
//   como hecho a mano.
// - Facturación: GET /api/facturacion/config (lista "faltantes")
// - Páginas: GET /api/admin/paginas

import type { Module } from "../components/admin/types";

export type IdPaso = "verificar" | "marca" | "legal" | "producto" | "pagos" | "facturacion" | "pagina" | "publicar";

export interface PasoActivacion {
  id: IdPaso;
  titulo: string;
  descripcion: string;
  hecho: boolean;
  /** Obligatorio para publicar el sitio. */
  obligatorio: boolean;
  /** Qué falta, en una frase (solo si no está hecho). */
  falta?: string;
  modulo: Module;
  accion: string;
  /** El admin puede marcarlo hecho a mano (no hay dato que lo pruebe). */
  confirmable?: boolean;
}

export interface DatosActivacion {
  correoVerificado?: boolean | null;
  sitio?: {
    nombre_comercial?: string | null;
    logo_url?: string | null;
    rnt?: string | null;
    razon_social?: string | null;
    nit?: string | null;
  } | null;
  hoteles?: { nombre_hotel?: string | null }[] | null;
  paquetes?: { nombre_paquete?: string | null; activo?: boolean }[] | null;
  pasarela?: string | null;
  pagosConfirmadosAMano?: boolean;
  facturacionFaltantes?: string[] | null;
  paginas?: { estado: string; es_inicio: boolean }[] | null;
}

const lleno = (v?: string | null) => !!v && v.trim().length > 0;

/** Un producto con nombre "Ejemplo…" es contenido de demostración y no cuenta. */
export function esEjemplo(nombre?: string | null): boolean {
  return /^\s*\[?ejemplo\b/i.test(nombre ?? "");
}

export function calcularChecklist(d: DatosActivacion): PasoActivacion[] {
  const sitio = d.sitio ?? {};
  const marca = lleno(sitio.nombre_comercial) && lleno(sitio.logo_url);
  const faltanLegales = [
    !lleno(sitio.rnt) && "RNT",
    !lleno(sitio.razon_social) && "razón social",
    !lleno(sitio.nit) && "NIT",
  ].filter(Boolean) as string[];
  const productos = [
    ...(d.hoteles ?? []).map((h) => h.nombre_hotel),
    ...(d.paquetes ?? []).filter((p) => p.activo !== false).map((p) => p.nombre_paquete),
  ].filter((n) => !esEjemplo(n));
  const pagos = d.pasarela === "stripe" || !!d.pagosConfirmadosAMano;
  const faltantesFact = d.facturacionFaltantes;
  const facturacion = Array.isArray(faltantesFact) && faltantesFact.length === 0;
  const paginas = d.paginas ?? [];
  const pagina = paginas.some((p) => !p.es_inicio && p.estado === "publicada");
  const inicioPublicado = paginas.some((p) => p.es_inicio && p.estado === "publicada");

  const pasos: PasoActivacion[] = [];
  if (d.correoVerificado === false) {
    pasos.push({
      id: "verificar",
      titulo: "Verifica tu correo",
      descripcion: "Abre el enlace que te enviamos. La prueba gratis empieza al verificar.",
      hecho: false,
      obligatorio: true,
      falta: "Correo sin verificar",
      modulo: "mi-cuenta",
      accion: "Ver mi cuenta",
    });
  }
  pasos.push(
    {
      id: "marca",
      titulo: "Marca y logo",
      descripcion: "Nombre visible, logo y colores de tu sitio.",
      hecho: marca,
      obligatorio: true,
      falta: !lleno(sitio.logo_url) ? "Falta el logo" : "Falta el nombre comercial",
      modulo: "sitio",
      accion: "Abrir Sitio web",
    },
    {
      id: "legal",
      titulo: "Datos legales y RNT",
      descripcion: "Razón social, NIT y Registro Nacional de Turismo, obligatorio para publicar.",
      hecho: faltanLegales.length === 0,
      obligatorio: true,
      falta: faltanLegales.length ? `Falta: ${faltanLegales.join(", ")}` : undefined,
      modulo: "sitio",
      accion: "Completar datos legales",
    },
    {
      id: "producto",
      titulo: "Primer producto",
      descripcion: "Un hotel o un paquete propio (los de ejemplo no cuentan).",
      hecho: productos.length > 0,
      obligatorio: true,
      falta: "Aún no hay productos propios",
      modulo: "paquetes",
      accion: "Crear un paquete",
    },
    {
      id: "pagos",
      titulo: "Métodos de pago",
      descripcion: "Cómo te pagan los viajeros: tarjeta, Nequi, PayPal o transferencia.",
      hecho: pagos,
      obligatorio: true,
      falta: "Los pagos en línea están en modo de prueba",
      modulo: "pagos",
      accion: "Abrir Pagos",
      confirmable: d.pasarela !== "stripe",
    },
    {
      id: "facturacion",
      titulo: "Facturación electrónica",
      descripcion: "NIT, resolución de numeración y proveedor tecnológico. Puedes hacerlo después.",
      hecho: facturacion,
      obligatorio: false,
      falta: Array.isArray(faltantesFact) && faltantesFact.length
        ? `Faltan ${faltantesFact.length} datos de facturación`
        : "Sin configurar",
      modulo: "facturacion",
      accion: "Abrir Facturación",
    },
    {
      id: "pagina",
      titulo: "Primera página",
      descripcion: "Una página propia publicada, por ejemplo «Quiénes somos».",
      hecho: pagina,
      obligatorio: false,
      falta: "Sin páginas publicadas además del inicio",
      modulo: "sitio",
      accion: "Crear una página",
    },
  );
  const obligatoriosListos = pasos.filter((p) => p.obligatorio).every((p) => p.hecho);
  pasos.push({
    id: "publicar",
    titulo: "Publicar tu sitio",
    descripcion: "Publica la página de inicio cuando lo obligatorio esté listo.",
    hecho: obligatoriosListos && inicioPublicado,
    obligatorio: false,
    falta: obligatoriosListos ? "La página de inicio no está publicada" : "Completa primero los pasos obligatorios",
    modulo: "sitio",
    accion: "Publicar",
  });
  return pasos;
}

export function progreso(pasos: PasoActivacion[]): { hechos: number; total: number; porcentaje: number } {
  const hechos = pasos.filter((p) => p.hecho).length;
  const total = pasos.length;
  return { hechos, total, porcentaje: total ? Math.round((hechos / total) * 100) : 0 };
}
