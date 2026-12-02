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
}

export type SitioFormData = { [K in keyof Sitio]: string };

export type EstadoPagina = "borrador" | "publicada" | "oculta";

export interface Seccion {
  id: number;
  tipo: string;
  orden: number;
  visible: boolean;
  datos: Record<string, unknown>;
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
}

export interface PaginaDetalle extends PaginaResumen {
  secciones: Seccion[];
}

export interface PaginaPublica {
  slug: string;
  titulo: string;
  descripcion_seo: string | null;
  es_inicio: boolean;
  secciones: Seccion[];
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
}

export const sitioService = {
  // Público (SitioContext).
  get: () => apiFetch<Sitio>("/sitio"),
  getMenu: () => apiFetch<EnlaceMenu[]>("/paginas/menu"),
  getPagina: (slug: string) => apiFetch<PaginaPublica>(`/paginas/${encodeURIComponent(slug)}`),

  // Admin: identidad.
  getAdmin: () => apiFetch<Sitio>("/admin/sitio"),
  update: (data: SitioFormData) => apiFetch<Sitio>("/admin/sitio", { method: "PUT", body: data }),
};

export const paginaService = {
  listar: () => apiFetch<PaginaResumen[]>("/admin/paginas"),
  get: (id: number) => apiFetch<PaginaDetalle>(`/admin/paginas/${id}`),
  crear: (data: PaginaFormData) => apiFetch<PaginaDetalle>("/admin/paginas", { method: "POST", body: data }),
  actualizar: (id: number, data: Partial<PaginaFormData>) =>
    apiFetch<PaginaDetalle>(`/admin/paginas/${id}`, { method: "PUT", body: data }),
  cambiarEstado: (id: number, estado: EstadoPagina) =>
    apiFetch<PaginaDetalle>(`/admin/paginas/${id}/estado`, { method: "PUT", body: { estado } }),
  duplicar: (id: number) => apiFetch<PaginaDetalle>(`/admin/paginas/${id}/duplicar`, { method: "POST" }),
  eliminar: (id: number) => apiFetch<void>(`/admin/paginas/${id}`, { method: "DELETE" }),

  agregarSeccion: (id: number, tipo: string, datos?: Record<string, unknown>) =>
    apiFetch<Seccion>(`/admin/paginas/${id}/secciones`, { method: "POST", body: { tipo, datos: datos ?? null } }),
  actualizarSeccion: (id: number, idSeccion: number, datos: Record<string, unknown>) =>
    apiFetch<Seccion>(`/admin/paginas/${id}/secciones/${idSeccion}`, { method: "PUT", body: { datos } }),
  cambiarVisibilidad: (id: number, idSeccion: number, visible: boolean) =>
    apiFetch<Seccion>(`/admin/paginas/${id}/secciones/${idSeccion}/visible`, { method: "PUT", body: { visible } }),
  reordenar: (id: number, ids: number[]) =>
    apiFetch<PaginaDetalle>(`/admin/paginas/${id}/secciones/orden`, { method: "PUT", body: { ids } }),
  eliminarSeccion: (id: number, idSeccion: number) =>
    apiFetch<void>(`/admin/paginas/${id}/secciones/${idSeccion}`, { method: "DELETE" }),
};
