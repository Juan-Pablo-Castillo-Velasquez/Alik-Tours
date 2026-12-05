import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock3,
  Download,
  FileText,
  Info,
  Loader2,
  Receipt,
  RotateCcw,
  Save,
  Search,
  Settings2,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  facturacionService,
  type AlertaFacturacion,
  type ConfigFacturacion,
  type ConfigRespuesta,
  type DocumentoDetalle,
  type DocumentosPagina,
  type EstadoDocumento,
  type FiltrosDocumentos,
  type PagoSinFactura,
  type TipoDocumento,
} from "../../services/facturacion.service";
import {
  ETIQUETA_ESTADO,
  LEYENDA_PRUEBA,
  TIPO_CORTO,
  fechaHora,
  generarFacturaElectronicaPdf,
  marcaDeAgua,
  pesos,
} from "../../utils/facturaElectronica";
import { calcularDv, dvValido, limpiarNit } from "../../utils/nit";
import { codigoReserva } from "../../utils/reservaPresentacion";
import Pagination from "../ui/pagination";
import AdminModal from "./ui/AdminModal";
import ConfirmDialog from "./ui/ConfirmDialog";
import EmptyState from "./ui/EmptyState";
import SectionHeader from "./ui/SectionHeader";
import StatCard from "./ui/StatCard";
import { cardCls, inputCls, labelCls } from "./types";

const POR_PAGINA = 15;
const CONCEPTOS_IVA: { clave: string; nombre: string }[] = [
  { clave: "hotel", nombre: "Hoteles" },
  { clave: "paquete", nombre: "Paquetes" },
  { clave: "vuelo", nombre: "Vuelos" },
  { clave: "servicio", nombre: "Servicios" },
  { clave: "comision", nombre: "Comisión (intermediación)" },
];
const mensajeError = (e: unknown, porDefecto: string) => (e instanceof Error && e.message ? e.message : porDefecto);

const COLOR_ESTADO: Record<EstadoDocumento, string> = {
  borrador: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  emitida: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  aceptada: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  rechazada: "bg-red-500/15 text-red-700 dark:text-red-300",
  anulada: "bg-muted text-muted-foreground",
};

function EstadoDoc({ estado }: { estado: EstadoDocumento }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${COLOR_ESTADO[estado]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {ETIQUETA_ESTADO[estado]}
    </span>
  );
}

export function ChipPrueba() {
  return (
    <span
      className="inline-flex items-center rounded-full border border-red-500/40 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300"
      title={LEYENDA_PRUEBA}
    >
      Prueba · sin validez DIAN
    </span>
  );
}

function Alertas({ alertas }: { alertas: AlertaFacturacion[] }) {
  if (!alertas.length) return null;
  const estilos: Record<AlertaFacturacion["nivel"], string> = {
    critico: "border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-200",
    advertencia: "border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200",
    info: "border-border bg-muted/60 text-foreground",
  };
  return (
    <ul className="space-y-2" aria-live="polite">
      {alertas.map((a) => {
        const Icono = a.nivel === "info" ? Info : AlertTriangle;
        return (
          <li key={a.codigo} className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${estilos[a.nivel]}`}>
            <Icono className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{a.mensaje}</span>
          </li>
        );
      })}
    </ul>
  );
}

type Pestana = "documentos" | "por-facturar" | "configuracion";

export default function ModuleFacturacion() {
  const [pestana, setPestana] = useState<Pestana>("documentos");
  const [config, setConfig] = useState<ConfigRespuesta | null>(null);
  const [resumen, setResumen] = useState<DocumentosPagina["resumen"] | null>(null);

  const cargarConfig = useCallback(async () => {
    try {
      setConfig(await facturacionService.config());
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo cargar la configuración de facturación"));
    }
  }, []);

  useEffect(() => {
    cargarConfig();
  }, [cargarConfig]);

  const pestanas: { id: Pestana; nombre: string; icono: typeof FileText }[] = [
    { id: "documentos", nombre: "Documentos", icono: FileText },
    { id: "por-facturar", nombre: "Pagos sin factura", icono: Receipt },
    { id: "configuracion", nombre: "Emisor y resolución", icono: Settings2 },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Facturación electrónica"
        subtitle="Facturas y notas crédito de los pagos aprobados, listas para un proveedor tecnológico habilitado."
      />

      {config && <Alertas alertas={config.alertas} />}

      {resumen && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Emitidas" value={resumen.emitida + resumen.aceptada} icon={CheckCircle2} />
          <StatCard
            label="Pendientes"
            value={resumen.borrador}
            icon={Clock3}
            sub={resumen.borrador ? "Revisa el motivo y reintenta" : "Ninguna"}
          />
          <StatCard label="Rechazadas" value={resumen.rechazada} icon={XCircle} />
          <StatCard label="Anuladas" value={resumen.anulada} icon={Ban} />
        </div>
      )}

      <div role="tablist" aria-label="Secciones de facturación" className="flex flex-wrap gap-2 border-b border-border">
        {pestanas.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            id={`tab-fac-${p.id}`}
            aria-selected={pestana === p.id}
            aria-controls={`panel-fac-${p.id}`}
            onClick={() => setPestana(p.id)}
            className={`-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring ${
              pestana === p.id
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <p.icono className="h-4 w-4" aria-hidden />
            {p.nombre}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-fac-${pestana}`} aria-labelledby={`tab-fac-${pestana}`}>
        {pestana === "documentos" && <Documentos onResumen={setResumen} onCambio={cargarConfig} />}
        {pestana === "por-facturar" && <PorFacturar onEmitido={cargarConfig} />}
        {pestana === "configuracion" && config && (
          <FormConfig inicial={config} onGuardado={(c) => setConfig(c)} />
        )}
        {pestana === "configuracion" && !config && (
          <div className="flex justify-center py-12" role="status">
            <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Cargando" />
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Documentos ───────────────────────────────────────────────────────────

function Documentos({
  onResumen,
  onCambio,
}: {
  onResumen: (r: DocumentosPagina["resumen"]) => void;
  onCambio: () => void;
}) {
  const [filtros, setFiltros] = useState<FiltrosDocumentos>({ page: 1, page_size: POR_PAGINA });
  const [busqueda, setBusqueda] = useState("");
  const [datos, setDatos] = useState<DocumentosPagina | null>(null);
  const [cargando, setCargando] = useState(true);
  const [abierto, setAbierto] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const pagina = await facturacionService.documentos(filtros);
      setDatos(pagina);
      onResumen(pagina.resumen);
    } catch (e) {
      toast.error(mensajeError(e, "No se pudieron cargar los documentos"));
    } finally {
      setCargando(false);
    }
  }, [filtros, onResumen]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const cambiar = (parcial: FiltrosDocumentos) => setFiltros((f) => ({ ...f, ...parcial, page: 1 }));
  const pageCount = datos ? Math.max(1, Math.ceil(datos.total / POR_PAGINA)) : 1;

  return (
    <div className="space-y-4">
      <form
        className={`${cardCls} grid gap-3 !p-4 sm:grid-cols-2 lg:grid-cols-6`}
        onSubmit={(e) => {
          e.preventDefault();
          cambiar({ q: busqueda.trim() });
        }}
      >
        <div className="lg:col-span-2">
          <label htmlFor="fac-q" className={labelCls}>
            Buscar
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden />
            <input
              id="fac-q"
              className={`${inputCls} pl-9`}
              placeholder="Número, reserva o pago"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label htmlFor="fac-tipo" className={labelCls}>
            Tipo
          </label>
          <select
            id="fac-tipo"
            className={inputCls}
            value={filtros.tipo ?? ""}
            onChange={(e) => cambiar({ tipo: e.target.value as TipoDocumento | "" })}
          >
            <option value="">Todos</option>
            <option value="factura">Facturas</option>
            <option value="nota_credito">Notas crédito</option>
            <option value="nota_debito">Notas débito</option>
          </select>
        </div>
        <div>
          <label htmlFor="fac-estado" className={labelCls}>
            Estado
          </label>
          <select
            id="fac-estado"
            className={inputCls}
            value={filtros.estado ?? ""}
            onChange={(e) => cambiar({ estado: e.target.value as EstadoDocumento | "" })}
          >
            <option value="">Todos</option>
            {(Object.keys(ETIQUETA_ESTADO) as EstadoDocumento[]).map((e) => (
              <option key={e} value={e}>
                {ETIQUETA_ESTADO[e]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="fac-desde" className={labelCls}>
            Desde
          </label>
          <input
            id="fac-desde"
            type="date"
            className={inputCls}
            value={filtros.desde ?? ""}
            onChange={(e) => cambiar({ desde: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="fac-hasta" className={labelCls}>
            Hasta
          </label>
          <input
            id="fac-hasta"
            type="date"
            className={inputCls}
            value={filtros.hasta ?? ""}
            onChange={(e) => cambiar({ hasta: e.target.value })}
          />
        </div>
      </form>

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        {cargando && !datos ? (
          <div className="flex justify-center py-12" role="status">
            <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Cargando documentos" />
          </div>
        ) : !datos || datos.items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={FileText}
              title="No hay documentos con estos filtros"
              description="Las facturas se crean solas cuando se aprueba un pago. Los pagos anteriores están en «Pagos sin factura»."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Facturas y notas electrónicas</caption>
              <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-3">Número</th>
                  <th scope="col" className="px-4 py-3">Tipo</th>
                  <th scope="col" className="px-4 py-3">Estado</th>
                  <th scope="col" className="px-4 py-3">Adquirente</th>
                  <th scope="col" className="px-4 py-3">Reserva</th>
                  <th scope="col" className="px-4 py-3 text-right">Total</th>
                  <th scope="col" className="px-4 py-3">Fecha</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {datos.items.map((d) => (
                  <tr key={d.id_factura} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-semibold tabular-nums">
                      {d.numero ?? <span className="text-muted-foreground">Sin número</span>}
                      {d.es_prueba && (
                        <div className="mt-1">
                          <ChipPrueba />
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {TIPO_CORTO[d.tipo]}
                      {d.numero_origen && <span className="block text-xs text-muted-foreground">de {d.numero_origen}</span>}
                    </td>
                    <td className="px-4 py-3">
                      <EstadoDoc estado={d.estado} />
                    </td>
                    <td className="px-4 py-3">
                      <span className="block max-w-[14rem] truncate">{d.adquirente_nombre ?? "—"}</span>
                      <span className="text-xs text-muted-foreground">{d.adquirente_documento}</span>
                    </td>
                    <td className="px-4 py-3">{d.id_reserva ? codigoReserva(d.id_reserva) : "—"}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{pesos(d.total)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{fechaHora(d.fecha_emision ?? d.fecha_creacion)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setAbierto(d.id_factura)}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                        aria-label={`Ver el documento ${d.numero ?? `pendiente #${d.id_factura}`}`}
                      >
                        Ver
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {datos && datos.total > POR_PAGINA && (
        <Pagination
          page={(filtros.page ?? 1) - 1}
          pageCount={pageCount}
          onPageChange={(p) => setFiltros((f) => ({ ...f, page: p + 1 }))}
          total={datos.total}
          pageSize={POR_PAGINA}
          etiqueta="documentos"
        />
      )}

      {abierto !== null && (
        <DetalleDocumento
          id={abierto}
          onClose={() => setAbierto(null)}
          onCambio={() => {
            cargar();
            onCambio();
          }}
        />
      )}
    </div>
  );
}

function DetalleDocumento({ id, onClose, onCambio }: { id: number; onClose: () => void; onCambio: () => void }) {
  const [doc, setDoc] = useState<DocumentoDetalle | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [pedirNota, setPedirNota] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setDoc(await facturacionService.documento(id));
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo cargar el documento"));
      onClose();
    }
  }, [id, onClose]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const reintentar = async () => {
    setTrabajando(true);
    try {
      const r = await facturacionService.reintentar(id);
      if (r.estado === "borrador" || r.estado === "rechazada") toast.warning(r.motivo_estado ?? "Sigue pendiente");
      else toast.success(`Documento ${r.numero} emitido`);
      await cargar();
      onCambio();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo reintentar"));
    } finally {
      setTrabajando(false);
    }
  };

  const notaCredito = async (motivo?: string) => {
    try {
      const nota = await facturacionService.notaCredito(id, motivo ?? "");
      toast.success(`Nota crédito ${nota.numero ?? ""} creada`);
      await cargar();
      onCambio();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo emitir la nota crédito"));
      throw e;
    }
  };

  const descargar = async () => {
    if (!doc) return;
    try {
      await generarFacturaElectronicaPdf(doc);
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo generar el PDF"));
    }
  };

  const marca = doc ? marcaDeAgua(doc) : null;

  return (
    <AdminModal
      open
      onOpenChange={(v) => !v && onClose()}
      title={doc ? `${TIPO_CORTO[doc.tipo]} ${doc.numero ?? "pendiente"}` : "Documento"}
      description={doc ? `Reserva ${doc.id_reserva ? codigoReserva(doc.id_reserva) : "—"} · Pago #${doc.id_pago ?? "—"}` : undefined}
      icon={FileText}
      maxWidth="sm:max-w-3xl"
      footer={
        doc && (
          <div className="flex flex-wrap justify-end gap-2">
            {(doc.estado === "borrador" || doc.estado === "rechazada") && (
              <button
                type="button"
                onClick={reintentar}
                disabled={trabajando}
                className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50"
              >
                {trabajando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <RotateCcw className="h-4 w-4" aria-hidden />}
                Reintentar
              </button>
            )}
            {doc.tipo === "factura" && (doc.estado === "emitida" || doc.estado === "aceptada") && (
              <button
                type="button"
                onClick={() => setPedirNota(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-red-500/40 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-500/10 dark:text-red-300"
              >
                <Ban className="h-4 w-4" aria-hidden />
                Nota crédito
              </button>
            )}
            {doc.numero && (
              <button
                type="button"
                onClick={descargar}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
              >
                <Download className="h-4 w-4" aria-hidden />
                PDF
              </button>
            )}
          </div>
        )
      }
    >
      {!doc ? (
        <div className="flex justify-center py-10" role="status">
          <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Cargando" />
        </div>
      ) : (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <EstadoDoc estado={doc.estado} />
            {doc.es_prueba && <ChipPrueba />}
          </div>
          {marca && (
            <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 font-semibold text-red-800 dark:text-red-200">
              {marca}
            </p>
          )}
          {doc.motivo_estado && (
            <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-amber-900 dark:text-amber-200">
              {doc.motivo_estado}
            </p>
          )}
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">Adquirente</dt>
              <dd className="font-medium">{doc.adquirente.nombre ?? "—"}</dd>
              <dd className="text-muted-foreground">
                {doc.adquirente.tipo_documento} {doc.adquirente.numero_documento}
                {doc.adquirente.dv ? `-${doc.adquirente.dv}` : ""}
              </dd>
              {doc.adquirente.correo && <dd className="text-muted-foreground">{doc.adquirente.correo}</dd>}
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Expedición</dt>
              <dd className="font-medium">{fechaHora(doc.fecha_emision)}</dd>
              <dt className="mt-2 text-xs text-muted-foreground">{doc.tipo === "factura" ? "CUFE" : "CUDE"}</dt>
              <dd className="break-all font-mono text-xs">{doc.cufe ?? "No aplica (sin validación de la DIAN)"}</dd>
            </div>
            {doc.numero_origen && (
              <div>
                <dt className="text-xs text-muted-foreground">Factura que corrige</dt>
                <dd className="font-medium">{doc.numero_origen}</dd>
                <dd className="text-muted-foreground">{doc.motivo_nota}</dd>
              </div>
            )}
            <div>
              <dt className="text-xs text-muted-foreground">Pago</dt>
              <dd>
                {doc.forma_pago === "credito" ? "Crédito" : "Contado"} · {doc.medio_pago ?? "—"}
              </dd>
              {doc.referencia_proveedor && (
                <dd className="text-xs text-muted-foreground">Ref. proveedor: {doc.referencia_proveedor}</dd>
              )}
            </div>
          </dl>

          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-xs">
              <caption className="sr-only">Líneas del documento</caption>
              <thead className="bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2">Descripción</th>
                  <th scope="col" className="px-3 py-2 text-right">Base</th>
                  <th scope="col" className="px-3 py-2 text-right">IVA</th>
                  <th scope="col" className="px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {doc.lineas.map((li, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2">
                      {li.descripcion}
                      {li.para_terceros && <span className="block text-muted-foreground">Recaudo para terceros</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{pesos(li.base)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {pesos(li.valor_iva)} <span className="text-muted-foreground">({li.porcentaje_iva}%)</span>
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{pesos(li.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="ml-auto grid max-w-xs grid-cols-2 gap-1 text-right">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd className="tabular-nums">{pesos(doc.subtotal)}</dd>
            <dt className="text-muted-foreground">IVA</dt>
            <dd className="tabular-nums">{pesos(doc.iva)}</dd>
            {doc.valor_terceros > 0 && (
              <>
                <dt className="text-muted-foreground">Terceros</dt>
                <dd className="tabular-nums">{pesos(doc.valor_terceros)}</dd>
              </>
            )}
            <dt className="font-semibold">Total</dt>
            <dd className="font-bold tabular-nums">{pesos(doc.total)}</dd>
          </dl>

          {doc.notas && doc.notas.length > 0 && (
            <div>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Notas</h3>
              <ul className="space-y-1">
                {doc.notas.map((n) => (
                  <li key={n.id_factura} className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
                    <span>
                      {TIPO_CORTO[n.tipo]} {n.numero ?? "pendiente"}
                    </span>
                    <EstadoDoc estado={n.estado} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={pedirNota}
        onOpenChange={setPedirNota}
        title="Emitir nota crédito"
        description="La nota crédito anula esta factura por su valor total. Úsala para devoluciones, cancelaciones o correcciones de datos."
        confirmLabel="Emitir nota crédito"
        destructive
        requireReason
        reasonLabel="Motivo (mínimo 5 caracteres)"
        reasonPlaceholder="Ej. Reembolso por cancelación de la reserva"
        onConfirm={notaCredito}
      />
    </AdminModal>
  );
}

// ─── Pagos sin factura ────────────────────────────────────────────────────

function PorFacturar({ onEmitido }: { onEmitido: () => void }) {
  const [pagos, setPagos] = useState<PagoSinFactura[] | null>(null);
  const [emitiendo, setEmitiendo] = useState<PagoSinFactura | null>(null);

  const cargar = useCallback(async () => {
    try {
      setPagos(await facturacionService.pendientesDeFacturar());
    } catch (e) {
      toast.error(mensajeError(e, "No se pudieron cargar los pagos"));
      setPagos([]);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  if (pagos === null) {
    return (
      <div className="flex justify-center py-12" role="status">
        <Loader2 className="h-6 w-6 animate-spin text-primary" aria-label="Cargando pagos" />
      </div>
    );
  }
  if (!pagos.length) {
    return (
      <EmptyState
        icon={CheckCircle2}
        title="Todos los pagos aprobados tienen factura"
        description="Los pagos nuevos se facturan solos al aprobarse."
      />
    );
  }
  return (
    <>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {pagos.map((p) => (
          <li key={p.id_pago} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {p.cliente ?? "Cliente"} · {codigoReserva(p.id_reserva)}
              </p>
              <p className="text-xs text-muted-foreground">
                Pago #{p.id_pago} · {p.numero_comprobante ?? "sin comprobante"} · {fechaHora(p.fecha_pago)}
              </p>
            </div>
            <span className="font-semibold tabular-nums">{pesos(p.monto)}</span>
            <button
              type="button"
              onClick={() => setEmitiendo(p)}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              Facturar
            </button>
          </li>
        ))}
      </ul>
      {emitiendo && (
        <EmitirManual
          pago={emitiendo}
          onClose={() => setEmitiendo(null)}
          onEmitido={() => {
            setEmitiendo(null);
            cargar();
            onEmitido();
          }}
        />
      )}
    </>
  );
}

function EmitirManual({ pago, onClose, onEmitido }: { pago: PagoSinFactura; onClose: () => void; onEmitido: () => void }) {
  const [otro, setOtro] = useState(false);
  const [adq, setAdq] = useState({ tipo_documento: "NIT", numero_documento: "", dv: "", nombre: "", correo: "" });
  const [enviando, setEnviando] = useState(false);
  const dvCalculado = adq.tipo_documento === "NIT" ? calcularDv(adq.numero_documento) : null;
  const dvMal = otro && adq.tipo_documento === "NIT" && adq.dv !== "" && !dvValido(adq.numero_documento, adq.dv);

  const emitir = async () => {
    setEnviando(true);
    try {
      const adquirente = otro
        ? {
            ...adq,
            numero_documento: adq.tipo_documento === "NIT" ? limpiarNit(adq.numero_documento) : adq.numero_documento.trim(),
            dv: adq.tipo_documento === "NIT" ? adq.dv : null,
            correo: adq.correo || null,
          }
        : undefined;
      const [doc] = await facturacionService.emitir({ id_pago: pago.id_pago, adquirente });
      if (doc.estado === "borrador") toast.warning(doc.motivo_estado ?? "La factura quedó pendiente");
      else toast.success(`Factura ${doc.numero} emitida`);
      onEmitido();
    } catch (e) {
      toast.error(mensajeError(e, "No se pudo emitir la factura"));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <AdminModal
      open
      onOpenChange={(v) => !v && onClose()}
      title={`Facturar pago #${pago.id_pago}`}
      description={`${pago.cliente ?? "Cliente"} · ${pesos(pago.monto)}`}
      icon={Receipt}
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl border border-border px-4 py-2 text-sm font-semibold">
            Cancelar
          </button>
          <button
            type="button"
            onClick={emitir}
            disabled={enviando || dvMal}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Emitir factura
          </button>
        </div>
      }
    >
      <div className="space-y-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={otro} onChange={(e) => setOtro(e.target.checked)} />
          Facturar a nombre de otra persona o empresa
        </label>
        {!otro && <p className="text-muted-foreground">Se usa el nombre y documento del titular de la reserva.</p>}
        {otro && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="adq-tipo" className={labelCls}>
                Tipo de documento
              </label>
              <select
                id="adq-tipo"
                className={inputCls}
                value={adq.tipo_documento}
                onChange={(e) => setAdq({ ...adq, tipo_documento: e.target.value })}
              >
                <option value="NIT">NIT</option>
                <option value="CC">Cédula de ciudadanía</option>
                <option value="CE">Cédula de extranjería</option>
                <option value="PA">Pasaporte</option>
              </select>
            </div>
            <div>
              <label htmlFor="adq-num" className={labelCls}>
                Número
              </label>
              <input
                id="adq-num"
                className={inputCls}
                value={adq.numero_documento}
                onChange={(e) => setAdq({ ...adq, numero_documento: e.target.value })}
              />
            </div>
            {adq.tipo_documento === "NIT" && (
              <div>
                <label htmlFor="adq-dv" className={labelCls}>
                  DV
                </label>
                <input
                  id="adq-dv"
                  className={inputCls}
                  inputMode="numeric"
                  maxLength={1}
                  value={adq.dv}
                  aria-invalid={dvMal}
                  aria-describedby="adq-dv-ayuda"
                  onChange={(e) => setAdq({ ...adq, dv: e.target.value.replace(/\D/g, "") })}
                />
                <p id="adq-dv-ayuda" className={`mt-1 text-xs ${dvMal ? "text-red-600" : "text-muted-foreground"}`}>
                  {dvCalculado !== null ? `DV calculado: ${dvCalculado}` : "Escribe el NIT para calcular el DV"}
                </p>
              </div>
            )}
            <div className="sm:col-span-2">
              <label htmlFor="adq-nombre" className={labelCls}>
                Nombre o razón social
              </label>
              <input
                id="adq-nombre"
                className={inputCls}
                value={adq.nombre}
                onChange={(e) => setAdq({ ...adq, nombre: e.target.value })}
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="adq-correo" className={labelCls}>
                Correo para recibir la factura
              </label>
              <input
                id="adq-correo"
                type="email"
                className={inputCls}
                value={adq.correo}
                onChange={(e) => setAdq({ ...adq, correo: e.target.value })}
              />
            </div>
          </div>
        )}
      </div>
    </AdminModal>
  );
}

// ─── Configuración ────────────────────────────────────────────────────────

type Formulario = Omit<ConfigFacturacion, "responsabilidades_fiscales"> & { responsabilidades: string };

function aFormulario(c: ConfigFacturacion): Formulario {
  const { responsabilidades_fiscales, ...resto } = c;
  return { ...resto, responsabilidades: (responsabilidades_fiscales ?? []).join(", ") };
}

function Campo({
  id,
  label,
  children,
  ayuda,
  className = "",
}: {
  id: string;
  label: string;
  children: React.ReactNode;
  ayuda?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className={labelCls}>
        {label}
      </label>
      {children}
      {ayuda && (
        <p id={`${id}-ayuda`} className="mt-1 text-xs text-muted-foreground">
          {ayuda}
        </p>
      )}
    </div>
  );
}

function FormConfig({ inicial, onGuardado }: { inicial: ConfigRespuesta; onGuardado: (c: ConfigRespuesta) => void }) {
  const [f, setF] = useState<Formulario>(() => aFormulario(inicial.config));
  const [guardando, setGuardando] = useState(false);
  const set = <K extends keyof Formulario>(clave: K, valor: Formulario[K]) => setF((prev) => ({ ...prev, [clave]: valor }));
  const texto = (clave: keyof Formulario) => ({
    value: (f[clave] as string | number | null | undefined) ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(clave, e.target.value as never),
  });
  const numero = (clave: keyof Formulario) => ({
    value: (f[clave] as number | null | undefined) ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      set(clave, (e.target.value === "" ? null : Number(e.target.value)) as never),
  });

  const dvCalculado = useMemo(() => calcularDv(f.nit ?? ""), [f.nit]);
  const dvMal = Boolean(f.nit && f.dv) && !dvValido(f.nit ?? "", f.dv);
  const num = inicial.numeracion;

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (dvMal) {
      toast.error("El dígito de verificación no corresponde al NIT");
      return;
    }
    setGuardando(true);
    try {
      const { responsabilidades, ...resto } = f;
      const datos: Partial<ConfigFacturacion> = {
        ...resto,
        nit: f.nit ? limpiarNit(f.nit) : null,
        responsabilidades_fiscales: responsabilidades
          .split(/[,;\s]+/)
          .map((r) => r.trim())
          .filter(Boolean),
      };
      const r = await facturacionService.guardarConfig(datos);
      onGuardado(r);
      setF(aFormulario(r.config));
      toast.success("Configuración de facturación guardada");
    } catch (err) {
      toast.error(mensajeError(err, "No se pudo guardar la configuración"));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} className="space-y-6" noValidate>
      <p className="rounded-xl border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
        Copia los datos tal como aparecen en el RUT y en la resolución de numeración que expide la DIAN. Valida las
        tarifas de IVA y el modelo de ingreso con el contador de la agencia.
      </p>

      <fieldset className={cardCls}>
        <legend className="px-1 text-base font-semibold">Emisor</legend>
        <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Campo id="cf-razon" label="Razón social" className="lg:col-span-2">
            <input id="cf-razon" className={inputCls} {...texto("razon_social")} />
          </Campo>
          <Campo id="cf-comercial" label="Nombre comercial">
            <input id="cf-comercial" className={inputCls} {...texto("nombre_comercial")} />
          </Campo>
          <Campo id="cf-nit" label="NIT (sin DV)">
            <input id="cf-nit" inputMode="numeric" className={inputCls} {...texto("nit")} />
          </Campo>
          <Campo
            id="cf-dv"
            label="Dígito de verificación"
            ayuda={
              dvCalculado === null ? (
                "Escribe el NIT para calcularlo"
              ) : dvMal ? (
                <span className="text-red-600 dark:text-red-400">
                  No coincide: el DV de este NIT es {dvCalculado}.{" "}
                  <button type="button" className="font-semibold underline" onClick={() => set("dv", String(dvCalculado))}>
                    Usar {dvCalculado}
                  </button>
                </span>
              ) : (
                `DV calculado: ${dvCalculado}`
              )
            }
          >
            <input
              id="cf-dv"
              inputMode="numeric"
              maxLength={1}
              className={inputCls}
              aria-invalid={dvMal}
              aria-describedby="cf-dv-ayuda"
              value={f.dv ?? ""}
              onChange={(e) => set("dv", e.target.value.replace(/\D/g, ""))}
            />
          </Campo>
          <Campo id="cf-persona" label="Tipo de persona">
            <select
              id="cf-persona"
              className={inputCls}
              value={f.tipo_persona ?? ""}
              onChange={(e) => set("tipo_persona", (e.target.value || null) as Formulario["tipo_persona"])}
            >
              <option value="">Selecciona…</option>
              <option value="juridica">Persona jurídica</option>
              <option value="natural">Persona natural</option>
            </select>
          </Campo>
          <Campo id="cf-regimen" label="Responsabilidad frente al IVA">
            <select
              id="cf-regimen"
              className={inputCls}
              value={f.regimen_iva ?? ""}
              onChange={(e) => set("regimen_iva", (e.target.value || null) as Formulario["regimen_iva"])}
            >
              <option value="">Selecciona…</option>
              <option value="responsable_iva">Responsable de IVA</option>
              <option value="no_responsable_iva">No responsable de IVA</option>
            </select>
          </Campo>
          <Campo id="cf-resp" label="Responsabilidades fiscales (RUT)" ayuda="Códigos separados por coma, ej. O-13, O-15, R-99-PN">
            <input
              id="cf-resp"
              className={inputCls}
              aria-describedby="cf-resp-ayuda"
              value={f.responsabilidades}
              onChange={(e) => set("responsabilidades", e.target.value)}
            />
          </Campo>
          <Campo id="cf-ciiu" label="Actividad económica (CIIU)" ayuda="4 dígitos, ej. 7911">
            <input id="cf-ciiu" inputMode="numeric" maxLength={4} className={inputCls} aria-describedby="cf-ciiu-ayuda" {...texto("ciiu")} />
          </Campo>
          <Campo id="cf-dir" label="Dirección" className="lg:col-span-2">
            <input id="cf-dir" className={inputCls} {...texto("direccion")} />
          </Campo>
          <Campo id="cf-mun" label="Municipio">
            <input id="cf-mun" className={inputCls} {...texto("municipio")} />
          </Campo>
          <Campo id="cf-codmun" label="Código DANE del municipio" ayuda="5 dígitos, ej. 11001">
            <input id="cf-codmun" inputMode="numeric" maxLength={5} className={inputCls} aria-describedby="cf-codmun-ayuda" {...texto("codigo_municipio")} />
          </Campo>
          <Campo id="cf-dep" label="Departamento">
            <input id="cf-dep" className={inputCls} {...texto("departamento")} />
          </Campo>
          <Campo id="cf-tel" label="Teléfono">
            <input id="cf-tel" className={inputCls} {...texto("telefono")} />
          </Campo>
          <Campo id="cf-correo" label="Correo de facturación">
            <input id="cf-correo" type="email" className={inputCls} {...texto("correo_facturacion")} />
          </Campo>
        </div>
      </fieldset>

      <fieldset className={cardCls}>
        <legend className="px-1 text-base font-semibold">Resolución de numeración (DIAN)</legend>
        {num.proximo !== null && (
          <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
            Próximo número: <strong className="text-foreground">{(f.prefijo ?? "") + num.proximo}</strong> · Quedan{" "}
            {num.restantes} de {num.total_rango}
            {num.dias_vigencia !== null && ` · ${num.dias_vigencia < 0 ? "Vencida" : `Vence en ${num.dias_vigencia} días`}`}
          </p>
        )}
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo id="cf-resnum" label="Número de resolución">
            <input id="cf-resnum" inputMode="numeric" className={inputCls} {...texto("resolucion_numero")} />
          </Campo>
          <Campo id="cf-resfecha" label="Fecha de la resolución">
            <input id="cf-resfecha" type="date" className={inputCls} {...texto("resolucion_fecha")} />
          </Campo>
          <Campo id="cf-prefijo" label="Prefijo" ayuda="Hasta 4 caracteres">
            <input id="cf-prefijo" maxLength={4} className={inputCls} aria-describedby="cf-prefijo-ayuda" {...texto("prefijo")} />
          </Campo>
          <Campo id="cf-siguiente" label="Próximo consecutivo" ayuda="Vacío: el primero del rango">
            <input id="cf-siguiente" type="number" min={1} className={inputCls} aria-describedby="cf-siguiente-ayuda" {...numero("siguiente_consecutivo")} />
          </Campo>
          <Campo id="cf-desde" label="Rango desde">
            <input id="cf-desde" type="number" min={1} className={inputCls} {...numero("rango_desde")} />
          </Campo>
          <Campo id="cf-hasta" label="Rango hasta">
            <input id="cf-hasta" type="number" min={1} className={inputCls} {...numero("rango_hasta")} />
          </Campo>
          <Campo id="cf-vdesde" label="Vigencia desde">
            <input id="cf-vdesde" type="date" className={inputCls} {...texto("vigencia_desde")} />
          </Campo>
          <Campo id="cf-vhasta" label="Vigencia hasta" ayuda="Máximo dos años">
            <input id="cf-vhasta" type="date" className={inputCls} aria-describedby="cf-vhasta-ayuda" {...texto("vigencia_hasta")} />
          </Campo>
          <Campo id="cf-pnc" label="Prefijo notas crédito">
            <input id="cf-pnc" maxLength={6} className={inputCls} {...texto("prefijo_nota_credito")} />
          </Campo>
          <Campo id="cf-pnd" label="Prefijo notas débito">
            <input id="cf-pnd" maxLength={6} className={inputCls} {...texto("prefijo_nota_debito")} />
          </Campo>
        </div>
      </fieldset>

      <fieldset className={cardCls}>
        <legend className="px-1 text-base font-semibold">Operación e impuestos</legend>
        <div className="mt-2 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Campo id="cf-proveedor" label="Proveedor tecnológico">
            <select id="cf-proveedor" className={inputCls} value={f.proveedor} onChange={(e) => set("proveedor", e.target.value)}>
              {inicial.proveedores.map((p) => (
                <option key={p.codigo} value={p.codigo}>
                  {p.simulado ? "Simulado (sin validez ante la DIAN)" : p.codigo}
                </option>
              ))}
            </select>
          </Campo>
          <Campo id="cf-ambiente" label="Ambiente">
            <select
              id="cf-ambiente"
              className={inputCls}
              value={f.ambiente}
              onChange={(e) => set("ambiente", e.target.value as Formulario["ambiente"])}
            >
              <option value="pruebas">Pruebas (habilitación)</option>
              <option value="produccion" disabled={f.proveedor === "simulado"}>
                Producción
              </option>
            </select>
          </Campo>
          <Campo id="cf-modelo" label="Modelo de ingreso">
            <select
              id="cf-modelo"
              className={inputCls}
              value={f.modelo_ingreso}
              onChange={(e) => set("modelo_ingreso", e.target.value as Formulario["modelo_ingreso"])}
            >
              <option value="venta_directa">Venta directa (se factura el total)</option>
              <option value="intermediacion">Intermediación (se factura la comisión)</option>
            </select>
          </Campo>
          <Campo id="cf-comision" label="Comisión (%)">
            <input
              id="cf-comision"
              type="number"
              min={0}
              max={100}
              step="0.01"
              className={inputCls}
              disabled={f.modelo_ingreso !== "intermediacion"}
              {...numero("porcentaje_comision")}
            />
          </Campo>
          <Campo id="cf-iva" label="IVA por defecto (%)">
            <input id="cf-iva" type="number" min={0} max={100} step="0.01" className={inputCls} {...numero("iva_default")} />
          </Campo>
          {CONCEPTOS_IVA.map((c) => (
            <Campo key={c.clave} id={`cf-iva-${c.clave}`} label={`IVA ${c.nombre} (%)`}>
              <input
                id={`cf-iva-${c.clave}`}
                type="number"
                min={0}
                max={100}
                step="0.01"
                placeholder="Usa el de por defecto"
                className={inputCls}
                value={f.iva_por_concepto?.[c.clave] ?? ""}
                onChange={(e) => {
                  const copia = { ...(f.iva_por_concepto ?? {}) };
                  if (e.target.value === "") delete copia[c.clave];
                  else copia[c.clave] = Number(e.target.value);
                  set("iva_por_concepto", copia);
                }}
              />
            </Campo>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Los precios publicados se toman como valor final con IVA incluido. Las tarifas, exenciones y la base gravable
          de la intermediación deben validarse con el contador.
        </p>
      </fieldset>

      {inicial.faltantes.length > 0 && (
        <p className="text-sm text-amber-800 dark:text-amber-200">Falta: {inicial.faltantes.join(", ")}.</p>
      )}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={guardando}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-primary to-[color-mix(in_srgb,var(--primary)_85%,white)] px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {guardando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
          Guardar configuración
        </button>
      </div>
    </form>
  );
}
