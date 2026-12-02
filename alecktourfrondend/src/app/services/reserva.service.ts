import { apiFetch } from '../api/v1/api';
import { Cotizacion, Concepto, ReservaCreate, ReservaResponse, SeleccionProducto, Viajero } from '../data/reservaTypes';
import type { OfertaVuelo } from './vuelo.service';
import type { SalidaPaquete } from './paquete.service';

export type CodigoMetodoPago =
  | 'tarjeta_credito'
  | 'tarjeta_debito'
  | 'pse'
  | 'nequi'
  | 'paypal'
  | 'efectivo'
  | 'transferencia'
  | 'cripto'
  | 'daviplata'
  | 'cheque'
  | 'stripe'
  | 'otro';

export interface MetodoPago {
  id_metodo: number;
  nombre_metodo: string;
  codigo: CodigoMetodoPago;
}

export interface PagoCreate {
  id_reserva: number;
  id_metodo_pago: number;
  monto: number;
  referencia: string;
}

export interface PagoResponse {
  id_pago: number;
  id_reserva: number;
  id_metodo_pago: number;
  monto: number;
  fecha_pago: string;
  referencia: string;
  estado: string;
  metodo_pago: MetodoPago;
  // Reales (PagoResponse.numero_factura / .comprobante_url en el backend,
  // ver reserva_schema.py) -- numero_factura se asigna solo cuando el pago
  // llega a 'pagado'; comprobante_url es el voucher de transferencia/
  // consignación (ruta relativa, resolver con resolveFotoUrl antes de
  // usarlo en un <a>/<img>) que ahora puede subir el propio cliente o un
  // admin.
  numero_factura?: string | null;
  comprobante_url?: string | null;
  // Celular Nequi que el cliente escribió en el checkout -- solo se llena
  // para pagos con ese método, para que un asesor pueda verificar la
  // transferencia real contra su propia app (ver ModulePagos.tsx).
  celular_nequi?: string | null;
  /** 'simulada', 'stripe' o null (registrado por el equipo). */
  pasarela?: string | null;
}

export interface ReservaDetail {
  id_reserva: number;
  id_cliente: number;
  id_paquete: number;
  fecha_reserva: string;
  fecha_inicio: string;
  fecha_fin: string;
  numero_personas: number;
  estado: string;
  precio_total?: number;
  paquete?: {
    id_paquete: number;
    nombre_paquete: string;
    descripcion: string;
    precio_por_persona: number;
    id_hotel: number;
    hotel?: {
      nombre_hotel: string;
      ciudad: string;
      pais: string;
      calificacion: number;
    };
  };
  pagos?: PagoResponse[];
  empleado?: {
    id_empleado: number;
    nombre: string;
    apellido: string;
    correo_electronico?: string | null;
    celular?: string | null;
  } | null;
  canal_origen?: string | null;
  // Flujo nuevo
  tipo_producto?: 'hotel' | 'paquete' | 'vuelo' | null;
  adultos?: number | null;
  ninos?: number | null;
  infantes?: number | null;
  total_pagado?: number;
  saldo_pendiente?: number;
  conceptos?: Concepto[];
  viajeros?: Viajero[];
  salida?: SalidaPaquete | null;
  oferta_vuelo?: OfertaVuelo | null;
  estado_vuelo?: string | null;
  solicitudes_especiales?: string | null;
  /** Solo llega con datos al equipo de la agencia. */
  notas_internas?: string | null;
  snapshot_producto?: Record<string, any> | null;
  habitaciones?: { id_habitacion: number; fecha_checkin: string; fecha_checkout: string; precio_acordado?: number | null }[];
  nombre_paquete?: string | null;
  hotel_nombre?: string | null;
  destino?: string | null;
  expira_en?: string | null;
  anticipo?: number;
}

export interface PagarRequest {
  id_metodo_pago: number;
  tipo_pago: 'completo' | 'parcial' | 'saldo';
  // Cuando se paga con un método guardado (billetera del cliente), se envía
  // su id para que el backend valide y use la info REAL del método guardado
  // en lugar de confiar en los campos de pago que mande el navegador.
  id_metodo_guardado?: number;
  // Especificos por metodo, nunca se manda el numero completo de tarjeta:
  ultimos4?: string;   // tarjeta
  celular?: string;    // nequi
  banco?: string;      // pse
  documento?: string;  // pse
}

export interface PagarResponse {
  pago: PagoResponse;
  reserva: ReservaResponse;
  /** El pago quedó 'procesando' y lo confirma un asesor (no el cliente). */
  requiere_confirmacion_equipo?: boolean;
}

export interface PagarPasarelaResponse {
  pago: PagoResponse;
  /** Página de pago de la pasarela (Stripe Checkout) a la que se redirige. */
  url: string | null;
}

export interface ConfiguracionPagos {
  pasarela: 'stripe' | 'simulada';
  stripe_publishable_key: string | null;
}

export const reservaService = {
  getAll: (skip = 0, limit = 50) =>
    apiFetch<ReservaResponse[]>(`/reservas?skip=${skip}&limit=${limit}`),
  getById: (id: number) =>
    apiFetch<ReservaResponse>(`/reservas/${id}`),
  getByCliente: (clienteId: number) =>
    apiFetch<ReservaResponse[]>(`/reservas/cliente/${clienteId}`),
  getDetail: (id: number) =>
    apiFetch<ReservaDetail>(`/reservas/${id}`),
  getPagos: (reservaId: number) =>
    apiFetch<PagoResponse[]>(`/pagos/reserva/${reservaId}`),
  create: (data: ReservaCreate) =>
    apiFetch<ReservaResponse>('/reservas', { method: 'POST', body: data }),
  /** Desglose y total calculados en el backend, sin crear la reserva. */
  cotizar: (seleccion: SeleccionProducto) =>
    apiFetch<Cotizacion>('/reservas/cotizar', { method: 'POST', body: seleccion }),
  actualizarNotasInternas: (id: number, notas_internas: string | null) =>
    apiFetch<ReservaDetail>(`/reservas/${id}/notas-internas`, { method: 'PUT', body: { notas_internas } }),
  confirmarCotizacionVuelo: (id: number, data: { precio_total: number; descripcion: string; id_oferta_vuelo?: number | null }) =>
    apiFetch<ReservaDetail>(`/reservas/${id}/cotizacion-vuelo`, { method: 'POST', body: data }),
  update: (id: number, data: Partial<ReservaCreate>) =>
    apiFetch<ReservaResponse>(`/reservas/${id}`, { method: 'PUT', body: data }),
  delete: (id: number) =>
    apiFetch<{ message: string }>(`/reservas/${id}`, { method: 'DELETE' }),

  // El backend calcula y valida el monto real (habitaciones + servicios de la
  // reserva) — nunca se manda un monto calculado en el navegador.
  pagar: (id: number, data: PagarRequest) =>
    apiFetch<PagarResponse>(`/reservas/${id}/pagar`, { method: 'POST', body: data }),
  /** Abre la sesión de la pasarela (Stripe Checkout); el backend calcula el monto. */
  pagarConPasarela: (id: number, tipo_pago: PagarRequest['tipo_pago']) =>
    apiFetch<PagarPasarelaResponse>(`/reservas/${id}/pagar/pasarela`, { method: 'POST', body: { tipo_pago } }),

  updateEstado: (id: number, estado: string) =>
    apiFetch<ReservaResponse>(`/reservas/${id}`, {
      method: 'PUT',
      body: { estado },   // ReservaUpdate tiene exclude_unset=True, así que solo manda esto
    }),
};


export const pagoService = {
  getMetodos: () =>
    apiFetch<MetodoPago[]>('/metodos-pago'),
  /** Pasarela activa y llave publicable (nunca secretos). */
  getConfiguracion: () =>
    apiFetch<ConfiguracionPagos>('/pagos/configuracion'),
  getById: (idPago: number) =>
    apiFetch<PagoResponse>(`/pagos/${idPago}`),
  /** El cliente volvió de Stripe sin pagar: cierra la sesión para reintentar. */
  cancelarSesion: (idPago: number) =>
    apiFetch<PagoResponse>(`/pagos/${idPago}/cancelar-sesion`, { method: 'POST' }),
  create: (data: PagoCreate) =>
    apiFetch<PagoResponse>('/pagos', { method: 'POST', body: data }),
  // Confirma un pago que quedo 'procesando' (PSE/Nequi) — simula que el
  // banco o la app ya respondieron. Tarjeta/PayPal/otros no necesitan esto,
  // resuelven al instante dentro de reservaService.pagar(). Para Nequi el
  // backend ahora exige que quien llame sea un asesor/admin (ver
  // confirmar_pago en reserva_route.py) -- el cliente ya no se autoconfirma.
  confirmar: (idPago: number) =>
    apiFetch<PagarResponse>(`/pagos/${idPago}/confirmar`, { method: 'POST' }),
  // El propio cliente adjunta su comprobante de transferencia (ej. Nequi)
  // desde el checkout -- el backend valida que sea dueño de la reserva
  // ligada a ese pago (ver subir_comprobante_pago).
  subirComprobante: (idPago: number, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiFetch<PagoResponse>(`/pagos/${idPago}/comprobante`, { method: 'POST', body: formData });
  },
};


export interface ActividadRecienteItem {
  id_historial: number;
  id_reserva: number;
  estado_anterior: string | null;
  estado_nuevo: string | null;
  fecha_cambio: string;
  comentarios: string | null;
  nombre_empleado: string | null;
}

export const reservaDetailService = {
  getHabitaciones: (id: number) =>
    apiFetch<any[]>(`/reservas/${id}/habitaciones`),
  getServicios: (id: number) =>
    apiFetch<any[]>(`/reservas/${id}/servicios`),
  getHistorial: (id: number) =>
    apiFetch<any[]>(`/reservas/${id}/historial`),
  // Feed de actividad reciente para el Dashboard de admin — últimos cambios
  // de estado de TODAS las reservas (no de una sola), más recientes
  // primero. Ver GET /historial-reservas/recientes en reserva_route.py.
  getActividadReciente: (limit = 15) =>
    apiFetch<ActividadRecienteItem[]>(`/historial-reservas/recientes?limit=${limit}`),
  // Nota interna del asesor sobre una reserva — no cambia el estado, queda
  // trazada en el mismo historial (ver POST /reservas/{id}/notas). Devuelve
  // el ítem de historial ya creado para insertarlo al timeline sin recargar.
  agregarNota: (id: number, comentario: string) =>
    apiFetch<any>(`/reservas/${id}/notas`, { method: "POST", body: { comentario } }),
};