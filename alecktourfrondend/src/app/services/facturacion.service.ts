import { apiFetch } from '../api/v1/api';

export type TipoDocumento = 'factura' | 'nota_credito' | 'nota_debito';
export type EstadoDocumento = 'borrador' | 'emitida' | 'aceptada' | 'rechazada' | 'anulada';

export interface LineaDocumento {
  descripcion: string;
  concepto?: string;
  cantidad: number;
  valor_unitario: number;
  base: number;
  porcentaje_iva: number;
  valor_iva: number;
  total: number;
  para_terceros?: boolean;
}

export interface Adquirente {
  tipo_documento?: string;
  numero_documento?: string;
  dv?: string | null;
  nombre?: string;
  correo?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  ciudad?: string | null;
  departamento?: string | null;
  pais?: string | null;
  es_consumidor_final?: boolean;
}

export interface Emisor {
  razon_social?: string | null;
  nombre_comercial?: string | null;
  nit?: string | null;
  dv?: string | null;
  tipo_persona?: string | null;
  regimen_iva?: string | null;
  responsabilidades_fiscales?: string[];
  direccion?: string | null;
  municipio?: string | null;
  departamento?: string | null;
  telefono?: string | null;
  correo?: string | null;
}

export interface ResolucionSnapshot {
  numero: string;
  fecha: string;
  prefijo: string;
  rango_desde: number;
  rango_hasta: number;
  vigencia_desde: string;
  vigencia_hasta: string;
}

export interface DocumentoResumen {
  id_factura: number;
  tipo: TipoDocumento;
  numero: string | null;
  prefijo: string | null;
  consecutivo: number | null;
  estado: EstadoDocumento;
  motivo_estado?: string | null;
  es_prueba: boolean;
  leyenda: string | null;
  cufe: string | null;
  fecha_emision: string | null;
  fecha_creacion: string | null;
  adquirente_nombre: string | null;
  adquirente_documento: string | null;
  subtotal: number;
  iva: number;
  valor_terceros: number;
  total: number;
  id_reserva: number | null;
  id_pago: number | null;
  id_cliente: number | null;
  id_factura_origen: number | null;
  numero_origen: string | null;
}

export interface DocumentoDetalle extends DocumentoResumen {
  adquirente: Adquirente;
  emisor: Emisor;
  resolucion: ResolucionSnapshot | null;
  lineas: LineaDocumento[];
  forma_pago: string;
  medio_pago: string | null;
  motivo_nota: string | null;
  ambiente: string | null;
  proveedor?: string | null;
  intentos?: number;
  qr_url: string | null;
  referencia_proveedor: string | null;
  xml_url: string | null;
  pdf_url: string | null;
  notas?: DocumentoResumen[];
}

export interface DocumentosPagina {
  items: DocumentoResumen[];
  total: number;
  page: number;
  page_size: number;
  resumen: Record<EstadoDocumento, number>;
}

export interface AlertaFacturacion {
  nivel: 'critico' | 'advertencia' | 'info';
  codigo: string;
  mensaje: string;
}

export interface ConfigFacturacion {
  razon_social: string | null;
  nombre_comercial: string | null;
  nit: string | null;
  dv: string | null;
  tipo_persona: 'natural' | 'juridica' | null;
  regimen_iva: 'responsable_iva' | 'no_responsable_iva' | null;
  responsabilidades_fiscales: string[];
  ciiu: string | null;
  direccion: string | null;
  municipio: string | null;
  departamento: string | null;
  codigo_municipio: string | null;
  telefono: string | null;
  correo_facturacion: string | null;
  resolucion_numero: string | null;
  resolucion_fecha: string | null;
  prefijo: string | null;
  rango_desde: number | null;
  rango_hasta: number | null;
  vigencia_desde: string | null;
  vigencia_hasta: string | null;
  siguiente_consecutivo: number | null;
  prefijo_nota_credito: string;
  prefijo_nota_debito: string;
  ambiente: 'pruebas' | 'produccion';
  proveedor: string;
  iva_default: number;
  iva_por_concepto: Record<string, number>;
  modelo_ingreso: 'venta_directa' | 'intermediacion';
  porcentaje_comision: number;
}

export interface ConfigRespuesta {
  config: ConfigFacturacion;
  faltantes: string[];
  alertas: AlertaFacturacion[];
  numeracion: { proximo: number | null; restantes: number | null; total_rango: number | null; dias_vigencia: number | null };
  proveedores: { codigo: string; simulado: boolean }[];
}

export interface PagoSinFactura {
  id_pago: number;
  id_reserva: number;
  monto: number;
  fecha_pago: string | null;
  numero_comprobante: string | null;
  cliente: string | null;
}

export interface FiltrosDocumentos {
  tipo?: TipoDocumento | '';
  estado?: EstadoDocumento | '';
  q?: string;
  desde?: string;
  hasta?: string;
  page?: number;
  page_size?: number;
}

function query(filtros: FiltrosDocumentos): string {
  const params = new URLSearchParams();
  Object.entries(filtros).forEach(([clave, valor]) => {
    if (valor !== undefined && valor !== null && valor !== '') params.set(clave, String(valor));
  });
  const texto = params.toString();
  return texto ? `?${texto}` : '';
}

export const facturacionService = {
  config: () => apiFetch<ConfigRespuesta>('/facturacion/config'),
  guardarConfig: (datos: Partial<ConfigFacturacion>) =>
    apiFetch<ConfigRespuesta>('/facturacion/config', { method: 'PUT', body: datos }),
  documentos: (filtros: FiltrosDocumentos) => apiFetch<DocumentosPagina>(`/facturacion/documentos${query(filtros)}`),
  documento: (id: number) => apiFetch<DocumentoDetalle>(`/facturacion/documentos/${id}`),
  pendientesDeFacturar: () => apiFetch<PagoSinFactura[]>('/facturacion/pendientes-de-facturar'),
  emitir: (datos: { id_pago?: number; id_reserva?: number; adquirente?: Adquirente }) =>
    apiFetch<DocumentoDetalle[]>('/facturacion/emitir', { method: 'POST', body: datos }),
  notaCredito: (id: number, motivo: string) =>
    apiFetch<DocumentoDetalle>(`/facturacion/documentos/${id}/nota-credito`, { method: 'POST', body: { motivo } }),
  reintentar: (id: number) => apiFetch<DocumentoDetalle>(`/facturacion/documentos/${id}/reintentar`, { method: 'POST' }),
  mias: () => apiFetch<DocumentoResumen[]>('/facturacion/mias'),
  mia: (id: number) => apiFetch<DocumentoDetalle>(`/facturacion/mias/${id}`),
};
