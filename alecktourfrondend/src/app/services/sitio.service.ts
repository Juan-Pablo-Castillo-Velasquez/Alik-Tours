import { apiFetch } from "../api/v1/api";

// Espejo de SitioResponse (backend/app/schemas/sitio_schema.py).
export interface Sitio {
  nombre_comercial: string;
  razon_social: string | null;
  nit: string | null;
  eslogan: string | null;
  logo_url: string | null;
  favicon_url: string | null;
  email_contacto: string | null;
  telefono: string | null;
  whatsapp: string | null;
  direccion: string | null;
  ciudad: string | null;
  rnt: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  tiktok_url: string | null;
  youtube_url: string | null;
  // Módulo "Mi agencia" (opcionales: una respuesta vieja puede no traerlos).
  descripcion?: string | null;
  logo_oscuro_url?: string | null;
  color_primario?: string | null;
  color_secundario?: string | null;
  tipografia?: string | null;
  esquinas?: string | null;
  horario?: string | null;
  mapa_url?: string | null;
  representante_legal?: string | null;
}

/** Dirección pública de la agencia y lo que su plan le deja cambiar. */
export interface DireccionWeb {
  slug: string;
  url_sitio: string;
  subdominio: string | null;
  dominio_personalizado: string | null;
  permite_subdominio: boolean;
  permite_dominio_propio: boolean;
  plan: string | null;
}

export type SitioFormData = { [K in keyof Sitio]-?: string };

export type EstadoPagina = "borrador" | "publicada" | "oculta";

export interface Seccion {
  id: number;
  tipo: string;
  orden: number;
  visible: boolean;
  datos: Record<string, unknown>;
  /** Diseño de la sección (components/sitio/estiloSeccion.ts). */
  estilo?: Record<string, unknown>;
}

export interface PaginaResumen {
  id: number;
  slug: string;
  titulo: string;
  descripcion_seo: string | null;
  estado: EstadoPagina;
  en_menu: boolean;
  orden_menu: number;
  es_inicio: boolean;
  fecha_actualizacion: string | null;
  total_secciones: number;
  acceso_por_enlace?: boolean;
  seo_titulo?: string | null;
  seo_imagen_url?: string | null;
  noindex?: boolean;
  publicada_en?: string | null;
  publicar_en?: string | null;
  eliminado_en?: string | null;
  tiene_publicacion?: boolean;
  cambios_sin_publicar?: boolean;
}

export interface PaginaDetalle extends PaginaResumen {
  secciones: Seccion[];
}

export interface PaginaPublica {
  slug: string;
  titulo: string;
  descripcion_seo: string | null;
  seo_titulo?: string | null;
  seo_imagen_url?: string | null;
  noindex?: boolean;
  es_inicio: boolean;
  vista_previa?: boolean;
  secciones: Seccion[];
}

export interface VersionPagina {
  id: number;
  numero: number;
  nota: string | null;
  creado_en: string;
  titulo: string;
  total_secciones: number;
  es_publicada: boolean;
  es_programada: boolean;
}

export type PlantillaPagina = "en_blanco" | "sobre_nosotros" | "destino" | "promocion" | "contacto" | "preguntas";
export type AccionMasiva = "publicar" | "ocultar" | "borrador" | "papelera" | "restaurar" | "eliminar_definitivo";

export type ItemMenu =
  | { tipo: "pagina"; id_pagina: number; etiqueta: string }
  | { tipo: "fijo"; clave: string; etiqueta: string };
export interface MenusConfig {
  principal: ItemMenu[] | null;
  pie: ItemMenu[] | null;
}
export interface EnlaceMenuPublico {
  etiqueta: string;
  url: string;
  clave: string | null;
}
export interface MenusPublicos {
  principal: EnlaceMenuPublico[] | null;
  pie: EnlaceMenuPublico[] | null;
}

export interface Medio {
  id: number;
  url: string;
  nombre: string;
  alt: string;
  tipo_mime: string;
  tamano_bytes: number;
  fecha_creacion: string | null;
}

export interface EnlaceMenu {
  slug: string;
  titulo: string;
}

export interface PaginaFormData {
  titulo: string;
  slug?: string;
  descripcion_seo?: string | null;
  estado?: EstadoPagina;
  en_menu?: boolean;
  orden_menu?: number;
  plantilla?: PlantillaPagina;
  seo_titulo?: string | null;
  seo_imagen_url?: string | null;
  noindex?: boolean;
  acceso_por_enlace?: boolean;
}

export const sitioService = {
  // Público (SitioContext).
  get: () => apiFetch<Sitio>("/sitio"),
  getMenu: () => apiFetch<EnlaceMenu[]>("/paginas/menu"),
  getPagina: (slug: string) => apiFetch<PaginaPublica>(`/paginas/${encodeURIComponent(slug)}`),
  getMenus: () => apiFetch<MenusPublicos>("/sitio/menus"),
  getVistaPrevia: (token: string) => apiFetch<PaginaPublica>(`/paginas/vista-previa/${encodeURIComponent(token)}`),

  // Admin: identidad.
  getAdmin: () => apiFetch<Sitio>("/admin/sitio"),
  update: (data: SitioFormData) => apiFetch<Sitio>("/admin/sitio", { method: "PUT", body: data }),
  /** Sube el logo o el favicon (PNG, JPG o WebP, máx. 1 MB) y queda guardado. */
  subirImagen: (tipo: ImagenSitio, archivo: File) => {
    const fd = new FormData();
    fd.append("archivo", archivo);
    return apiFetch<Sitio>(`/admin/sitio/imagen/${tipo}`, { method: "POST", body: fd });
  },
  /** Quita el logo o el favicon (y borra el archivo si era una subida). */
  quitarImagen: (tipo: ImagenSitio) => apiFetch<Sitio>(`/admin/sitio/imagen/${tipo}`, { method: "DELETE" }),
  direccion: () => apiFetch<DireccionWeb>("/admin/sitio/direccion"),
  cambiarDominio: (dominio: string) =>
    apiFetch<unknown>("/mi-suscripcion/dominio", { method: "PUT", body: { dominio } }),
};

export type ImagenSitio = "logo" | "logo_oscuro" | "favicon";

export interface CambiosSeccion {
  datos?: Record<string, unknown>;
  estilo?: Record<string, unknown>;
}

export const paginaService = {
  listar: (papelera = false) => apiFetch<PaginaResumen[]>(`/admin/paginas${papelera ? "?papelera=true" : ""}`),
  get: (id: number) => apiFetch<PaginaDetalle>(`/admin/paginas/${id}`),
  crear: (data: PaginaFormData) => apiFetch<PaginaDetalle>("/admin/paginas", { method: "POST", body: data }),
  actualizar: (id: number, data: Partial<PaginaFormData>) =>
    apiFetch<PaginaDetalle>(`/admin/paginas/${id}`, { method: "PUT", body: data }),
  cambiarEstado: (id: number, estado: EstadoPagina) =>
    apiFetch<PaginaDetalle>(`/admin/paginas/${id}/estado`, { method: "PUT", body: { estado } }),
  duplicar: (id: number) => apiFetch<PaginaDetalle>(`/admin/paginas/${id}/duplicar`, { method: "POST" }),
  /** Mueve a la papelera. */
  eliminar: (id: number) => apiFetch<void>(`/admin/paginas/${id}`, { method: "DELETE" }),
  restaurar: (id: number) => apiFetch<PaginaDetalle>(`/admin/paginas/${id}/restaurar`, { method: "POST" }),
  eliminarDefinitivo: (id: number) => apiFetch<void>(`/admin/paginas/${id}/definitivo`, { method: "DELETE" }),
  acciones: (ids: number[], accion: AccionMasiva) =>
    apiFetch<{ aplicadas: number[]; omitidas: { id: number; motivo: string }[] }>("/admin/paginas/acciones", {
      method: "POST",
      body: { ids, accion },
    }),

  publicar: (id: number, nota?: string) =>
    apiFetch<PaginaDetalle>(`/admin/paginas/${id}/publicar`, { method: "POST", body: nota ? { nota } : {} }),
  programar: (id: number, publicarEn: string) =>
    apiFetch<PaginaDetalle>(`/admin/paginas/${id}/programar`, { method: "POST", body: { publicar_en: publicarEn } }),
  cancelarProgramacion: (id: number) => apiFetch<PaginaDetalle>(`/admin/paginas/${id}/programar`, { method: "DELETE" }),
  vistaPrevia: (id: number) =>
    apiFetch<{ token: string; expira_en_minutos: number }>(`/admin/paginas/${id}/vista-previa`, { method: "POST" }),
  versiones: (id: number) => apiFetch<VersionPagina[]>(`/admin/paginas/${id}/versiones`),
  restaurarVersion: (id: number, idVersion: number) =>
    apiFetch<PaginaDetalle>(`/admin/paginas/${id}/versiones/${idVersion}/restaurar`, { method: "POST" }),

  agregarSeccion: (
    id: number,
    tipo: string,
    datos?: Record<string, unknown>,
    extra: { estilo?: Record<string, unknown>; posicion?: number; visible?: boolean } = {},
  ) =>
    apiFetch<Seccion>(`/admin/paginas/${id}/secciones`, {
      method: "POST",
      body: { tipo, datos: datos ?? null, ...extra },
    }),
  actualizarSeccion: (id: number, idSeccion: number, cambios: CambiosSeccion) =>
    apiFetch<Seccion>(`/admin/paginas/${id}/secciones/${idSeccion}`, { method: "PUT", body: cambios }),
  duplicarSeccion: (id: number, idSeccion: number) =>
    apiFetch<Seccion>(`/admin/paginas/${id}/secciones/${idSeccion}/duplicar`, { method: "POST" }),
  cambiarVisibilidad: (id: number, idSeccion: number, visible: boolean) =>
    apiFetch<Seccion>(`/admin/paginas/${id}/secciones/${idSeccion}/visible`, { method: "PUT", body: { visible } }),
  reordenar: (id: number, ids: number[]) =>
    apiFetch<PaginaDetalle>(`/admin/paginas/${id}/secciones/orden`, { method: "PUT", body: { ids } }),
  eliminarSeccion: (id: number, idSeccion: number) =>
    apiFetch<void>(`/admin/paginas/${id}/secciones/${idSeccion}`, { method: "DELETE" }),
};

export const menuService = {
  get: () => apiFetch<MenusConfig>("/admin/sitio/menus"),
  guardar: (menus: MenusConfig) => apiFetch<MenusConfig>("/admin/sitio/menus", { method: "PUT", body: menus }),
};

export const medioService = {
  listar: () => apiFetch<Medio[]>("/admin/medios"),
  subir: (archivo: File, alt = "") => {
    const fd = new FormData();
    fd.append("archivo", archivo);
    fd.append("alt", alt);
    return apiFetch<Medio>("/admin/medios", { method: "POST", body: fd });
  },
  actualizarAlt: (id: number, alt: string) => apiFetch<Medio>(`/admin/medios/${id}`, { method: "PUT", body: { alt } }),
  eliminar: (id: number) => apiFetch<void>(`/admin/medios/${id}`, { method: "DELETE" }),
};
