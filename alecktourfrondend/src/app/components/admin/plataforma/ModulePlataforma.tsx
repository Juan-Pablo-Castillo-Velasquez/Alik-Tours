import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Download, FileText, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { obtenerArchivoProtegido, abrirArchivoProtegido } from "../../../api/v1/api";
import { cop, NOMBRE_PLAN } from "../../../content/plataforma";
import {
  RUTAS_SAAS,
  saasService,
  type FiltrosAuditoria,
  type MetricasPlataforma,
  type PagoSuscripcion,
  type RegistroAuditoria,
} from "../../../services/saas.service";
import { fechaHora, fechaLarga } from "../../../utils/fechasSaas";
import { ETIQUETA_ESTADO } from "../saas/ModuleMiPlan";
import SectionHeader from "../ui/SectionHeader";
import ConfirmDialog from "../ui/ConfirmDialog";
import { CampoSelect, CampoTexto, ErrorFormulario } from "../../forms/Campos";
import AgenciasPlataforma from "./AgenciasPlataforma";

// Consola de la plataforma (solo superadmin, docs/API-SAAS.md §6): métricas,
// agencias con acciones, pagos manuales por verificar y auditoría.

type Pestana = "resumen" | "agencias" | "pagos" | "auditoria";
const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: "resumen", etiqueta: "Resumen" },
  { id: "agencias", etiqueta: "Agencias" },
  { id: "pagos", etiqueta: "Pagos manuales" },
  { id: "auditoria", etiqueta: "Auditoría" },
];

const pct = (v?: number | null) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)} %`);

function Resumen({ onVerAgencia, onIrPagos }: { onVerAgencia: (id: number) => void; onIrPagos: () => void }) {
  const [m, setM] = useState<MetricasPlataforma | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    saasService.metricas().then(setM).catch((e) => setError((e as Error).message));
  }, []);
  if (error) return <ErrorFormulario>{error}</ErrorFormulario>;
  if (!m) return <p role="status" className="py-6 text-sm text-muted-foreground">Cargando métricas…</p>;
  const estados = Object.entries(m.agencias_por_estado) as [keyof typeof ETIQUETA_ESTADO, number][];
  const pagos = m.pagos_por_verificar;
  return (
    <div className="space-y-5">
      <dl className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4">
        <div className="bg-card p-5">
          <dt className="text-sm text-muted-foreground">Ingreso mensual recurrente</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{cop(m.mrr_cop)}</dd>
          {m.mrr_usd_ref != null && <dd className="text-xs text-muted-foreground">≈ {m.mrr_usd_ref.toFixed(0)} USD de referencia</dd>}
        </div>
        <div className="bg-card p-5">
          <dt className="text-sm text-muted-foreground">Pagos por verificar</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{pagos.total}</dd>
          {pagos.total > 0 && (
            <dd className={`text-xs ${pagos.mas_antiguo_horas && pagos.mas_antiguo_horas > 24 ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
              El más antiguo espera hace {Math.round(pagos.mas_antiguo_horas ?? 0)} h
            </dd>
          )}
        </div>
        <div className="bg-card p-5">
          <dt className="text-sm text-muted-foreground">Conversión prueba → pago (30 días)</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{pct(m.conversion_prueba_30d?.tasa)}</dd>
          {m.conversion_prueba_30d && (
            <dd className="text-xs text-muted-foreground">
              {m.conversion_prueba_30d.convertidas} de {m.conversion_prueba_30d.finalizadas} pruebas finalizadas
            </dd>
          )}
        </div>
        <div className="bg-card p-5">
          <dt className="text-sm text-muted-foreground">En periodo de gracia</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{m.en_gracia.length}</dd>
        </div>
      </dl>

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="titulo-por-estado" className="rounded-2xl border border-border bg-card p-5">
          <h3 id="titulo-por-estado" className="font-semibold text-foreground">Agencias por estado</h3>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {estados.map(([estado, n]) => (
                <tr key={estado} className="border-b border-border last:border-0">
                  <th scope="row" className="py-2 text-left font-normal text-muted-foreground">{ETIQUETA_ESTADO[estado] ?? estado}</th>
                  <td className="py-2 text-right font-semibold tabular-nums text-foreground">{n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section aria-labelledby="titulo-por-vencer" className="rounded-2xl border border-border bg-card p-5">
          <h3 id="titulo-por-vencer" className="font-semibold text-foreground">Pruebas por vencer</h3>
          {m.pruebas_por_vencer.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Ninguna prueba vence en los próximos días.</p>
          ) : (
            <ul className="mt-2 divide-y divide-border text-sm">
              {m.pruebas_por_vencer.map((p) => (
                <li key={p.id_agencia} className="flex items-center justify-between gap-3 py-2">
                  <button type="button" onClick={() => onVerAgencia(p.id_agencia)} className="font-semibold text-primary underline-offset-2 hover:underline">
                    {p.nombre}
                  </button>
                  <span className="text-muted-foreground">
                    {p.dias_restantes <= 0 ? "vence hoy" : `${p.dias_restantes} ${p.dias_restantes === 1 ? "día" : "días"}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {m.en_gracia.length > 0 && (
            <>
              <h4 className="mt-4 text-sm font-semibold text-foreground">En gracia</h4>
              <ul className="mt-1 divide-y divide-border text-sm">
                {m.en_gracia.map((g) => (
                  <li key={g.id_agencia} className="flex justify-between gap-3 py-2">
                    <button type="button" onClick={() => onVerAgencia(g.id_agencia)} className="font-semibold text-primary underline-offset-2 hover:underline">
                      {g.nombre}
                    </button>
                    <span className="text-muted-foreground">hasta {fechaLarga(g.gracia_hasta)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {pagos.total > 0 && (
            <button type="button" onClick={onIrPagos} className="mt-4 text-sm font-semibold text-primary underline-offset-2 hover:underline">
              Revisar pagos por verificar
            </button>
          )}
        </section>
      </div>
    </div>
  );
}

function PagosManuales() {
  const [pagos, setPagos] = useState<PagoSuscripcion[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accion, setAccion] = useState<{ tipo: "aprobar" | "rechazar"; pago: PagoSuscripcion } | null>(null);

  const cargar = useCallback(() => {
    setCargando(true);
    saasService
      .pagosSuscripcion("pendiente_verificacion")
      .then((p) => {
        setPagos(p);
        setError(null);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setCargando(false));
  }, []);
  useEffect(cargar, [cargar]);

  const confirmar = async (motivo?: string) => {
    if (!accion) return;
    try {
      if (accion.tipo === "aprobar") await saasService.aprobarPago(accion.pago.id, motivo);
      else await saasService.rechazarPago(accion.pago.id, motivo ?? "");
      toast.success(accion.tipo === "aprobar" ? "Pago aprobado: la suscripción quedó activa" : "Pago rechazado: se avisó a la agencia");
      cargar();
    } catch (e) {
      toast.error((e as Error).message);
      throw e;
    }
  };

  return (
    <section aria-labelledby="titulo-pagos-manuales" className="space-y-3">
      <h3 id="titulo-pagos-manuales" className="sr-only">Pagos manuales por verificar</h3>
      <ErrorFormulario>{error}</ErrorFormulario>
      {cargando && pagos.length === 0 ? (
        <p role="status" className="py-6 text-sm text-muted-foreground">Cargando pagos…</p>
      ) : pagos.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">No hay pagos esperando verificación.</p>
      ) : (
        <ul className="space-y-3">
          {pagos.map((p) => (
            <li key={p.id} className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold text-foreground">
                  {p.agencia?.nombre ?? `Agencia #${p.id_agencia}`} · {cop(p.monto_cop)}
                </p>
                <p className="text-muted-foreground">
                  {p.metodo} · referencia {p.referencia ?? "—"} · {NOMBRE_PLAN[p.plan ?? ""] ?? p.plan} {p.ciclo ?? ""} · pagado el{" "}
                  {fechaLarga(p.fecha_pago)} · reportado {fechaHora(p.creado_en)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {p.tiene_comprobante && (
                  <button
                    type="button"
                    onClick={() => abrirArchivoProtegido(RUTAS_SAAS.comprobante(p.id)).catch((e) => toast.error((e as Error).message))}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border px-3 text-sm font-medium text-foreground hover:bg-muted"
                  >
                    <FileText className="h-4 w-4" aria-hidden /> Comprobante
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAccion({ tipo: "rechazar", pago: p })}
                  className="min-h-[40px] rounded-xl border border-destructive/40 px-3 text-sm font-semibold text-destructive hover:bg-destructive/10"
                >
                  Rechazar
                </button>
                <button
                  type="button"
                  onClick={() => setAccion({ tipo: "aprobar", pago: p })}
                  className="min-h-[40px] rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  Aprobar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!accion}
        onOpenChange={(o) => !o && setAccion(null)}
        title={accion?.tipo === "aprobar" ? "¿Aprobar este pago?" : "¿Rechazar este pago?"}
        description={
          accion
            ? accion.tipo === "aprobar"
              ? `${accion.pago.agencia?.nombre ?? "La agencia"} queda activa en ${NOMBRE_PLAN[accion.pago.plan ?? ""] ?? accion.pago.plan} por un ${accion.pago.ciclo === "anual" ? "año" : "mes"}.`
              : "Se le enviará el motivo por correo a la agencia."
            : undefined
        }
        confirmLabel={accion?.tipo === "aprobar" ? "Aprobar" : "Rechazar"}
        destructive={accion?.tipo === "rechazar"}
        requireReason={accion?.tipo === "rechazar"}
        reasonLabel="Motivo del rechazo"
        onConfirm={confirmar}
      />
    </section>
  );
}

const ACCIONES_AUDITORIA = [
  "agencia.suspender",
  "agencia.reactivar",
  "plan.cambiar",
  "plan.programar",
  "prueba.extender",
  "limites.ajustar",
  "pago_manual.reportar",
  "pago_manual.aprobar",
  "pago_manual.rechazar",
  "soporte.iniciar",
  "soporte.escritura",
  "soporte.accion",
  "soporte.cerrar",
  "suscripcion.transicion",
  "suscripcion.cancelar",
];
const POR_PAGINA = 50;

function Auditoria() {
  const [filtros, setFiltros] = useState<FiltrosAuditoria>({});
  const [borrador, setBorrador] = useState<FiltrosAuditoria>({});
  const [items, setItems] = useState<RegistroAuditoria[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCargando(true);
    saasService
      .auditoria({ ...filtros, limit: POR_PAGINA, offset })
      .then((r) => {
        setItems(r.items);
        setTotal(r.total);
        setError(null);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setCargando(false));
  }, [filtros, offset]);

  const exportar = async () => {
    try {
      const blob = await obtenerArchivoProtegido(saasService.auditoriaCsvRuta(filtros));
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "auditoria-plataforma.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <section aria-labelledby="titulo-auditoria" className="space-y-4">
      <h3 id="titulo-auditoria" className="sr-only">Registro de auditoría</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setOffset(0);
          setFiltros(borrador);
        }}
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4"
      >
        <CampoSelect label="Acción" value={borrador.accion ?? ""} onChange={(e) => setBorrador((b) => ({ ...b, accion: e.target.value }))} className="w-52">
          <option value="">Todas</option>
          {ACCIONES_AUDITORIA.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </CampoSelect>
        <CampoSelect label="Actor" value={borrador.actor_tipo ?? ""} onChange={(e) => setBorrador((b) => ({ ...b, actor_tipo: e.target.value }))} className="w-40">
          <option value="">Todos</option>
          <option value="superadmin">Superadmin</option>
          <option value="sistema">Sistema</option>
          <option value="stripe">Stripe</option>
          <option value="agencia">Agencia</option>
        </CampoSelect>
        <CampoTexto label="Agencia (id)" type="number" maxLength={8} value={borrador.id_agencia ?? ""} onChange={(e) => setBorrador((b) => ({ ...b, id_agencia: e.target.value ? Number(e.target.value) : null }))} className="w-32" />
        <CampoTexto label="Desde" type="date" maxLength={10} value={borrador.desde ?? ""} onChange={(e) => setBorrador((b) => ({ ...b, desde: e.target.value }))} className="w-40" />
        <CampoTexto label="Hasta" type="date" maxLength={10} value={borrador.hasta ?? ""} onChange={(e) => setBorrador((b) => ({ ...b, hasta: e.target.value }))} className="w-40" />
        <button type="submit" className="min-h-[42px] rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90">Filtrar</button>
        <button type="button" onClick={exportar} className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted">
          <Download className="h-4 w-4" aria-hidden /> Exportar CSV
        </button>
      </form>
      <ErrorFormulario>{error}</ErrorFormulario>
      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full min-w-[760px] text-left text-sm">
          <caption className="sr-only">Registro de auditoría de la plataforma (solo lectura)</caption>
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="px-4 py-3 font-medium">Fecha</th>
              <th scope="col" className="px-4 py-3 font-medium">Actor</th>
              <th scope="col" className="px-4 py-3 font-medium">Agencia</th>
              <th scope="col" className="px-4 py-3 font-medium">Acción</th>
              <th scope="col" className="px-4 py-3 font-medium">Motivo</th>
              <th scope="col" className="px-4 py-3 font-medium">Cambio</th>
            </tr>
          </thead>
          <tbody>
            {cargando && items.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">Cargando…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">Sin registros con esos filtros.</td></tr>
            ) : (
              items.map((r) => (
                <tr key={r.id} className="border-b border-border align-top last:border-0">
                  <td className="whitespace-nowrap px-4 py-3">{fechaHora(r.fecha)}</td>
                  <td className="px-4 py-3">{r.actor_tipo}{r.actor_id ? ` #${r.actor_id}` : ""}</td>
                  <td className="px-4 py-3">{r.id_agencia ?? "—"}</td>
                  <td className="px-4 py-3 font-medium">{r.accion}{r.sesion_soporte_id ? <span className="block text-xs text-muted-foreground">sesión de soporte #{r.sesion_soporte_id}</span> : null}</td>
                  <td className="px-4 py-3">{r.motivo ?? "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                    {r.datos_antes || r.datos_despues ? `${JSON.stringify(r.datos_antes ?? {})} → ${JSON.stringify(r.datos_despues ?? {})}` : "—"}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {total > POR_PAGINA && (
        <nav aria-label="Páginas de la auditoría" className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{offset + 1}–{Math.min(offset + POR_PAGINA, total)} de {total}</span>
          <span className="flex gap-2">
            <button type="button" disabled={offset === 0} onClick={() => setOffset((o) => Math.max(0, o - POR_PAGINA))} className="min-h-[36px] rounded-lg border border-border px-3 disabled:opacity-40">Anterior</button>
            <button type="button" disabled={offset + POR_PAGINA >= total} onClick={() => setOffset((o) => o + POR_PAGINA)} className="min-h-[36px] rounded-lg border border-border px-3 disabled:opacity-40">Siguiente</button>
          </span>
        </nav>
      )}
    </section>
  );
}

export default function ModulePlataforma() {
  const [pestana, setPestana] = useState<Pestana>("resumen");
  const [agencia, setAgencia] = useState<number | null>(null);
  const [clave, setClave] = useState(0);
  const refs = useRef<Record<Pestana, HTMLButtonElement | null>>({ resumen: null, agencias: null, pagos: null, auditoria: null });

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const i = PESTANAS.findIndex((p) => p.id === pestana);
    let j: number;
    if (e.key === "ArrowRight") j = (i + 1) % PESTANAS.length;
    else if (e.key === "ArrowLeft") j = (i - 1 + PESTANAS.length) % PESTANAS.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = PESTANAS.length - 1;
    else return;
    e.preventDefault();
    setPestana(PESTANAS[j].id);
    refs.current[PESTANAS[j].id]?.focus();
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Consola de la plataforma"
        subtitle="Agencias, suscripciones, pagos y auditoría de todo el SaaS"
        action={
          <button
            type="button"
            onClick={() => setClave((k) => k + 1)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-border px-3.5 text-sm font-medium text-foreground hover:bg-muted"
          >
            <RefreshCw className="h-4 w-4" aria-hidden /> Actualizar
          </button>
        }
      />
      <div role="tablist" aria-label="Secciones de la consola" className="flex gap-1 overflow-x-auto border-b border-border">
        {PESTANAS.map((p) => {
          const activa = pestana === p.id;
          return (
            <button
              key={p.id}
              ref={(el) => { refs.current[p.id] = el; }}
              id={`tab-plataforma-${p.id}`}
              type="button"
              role="tab"
              aria-selected={activa}
              aria-controls={`panel-plataforma-${p.id}`}
              tabIndex={activa ? 0 : -1}
              onClick={() => setPestana(p.id)}
              onKeyDown={onKeyDown}
              className={`-mb-px whitespace-nowrap rounded-t-lg border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${
                activa ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              {p.etiqueta}
            </button>
          );
        })}
      </div>
      <div key={clave} id={`panel-plataforma-${pestana}`} role="tabpanel" aria-labelledby={`tab-plataforma-${pestana}`}>
        {pestana === "resumen" && (
          <Resumen
            onVerAgencia={(id) => {
              setAgencia(id);
              setPestana("agencias");
            }}
            onIrPagos={() => setPestana("pagos")}
          />
        )}
        {pestana === "agencias" && <AgenciasPlataforma agenciaInicial={agencia} />}
        {pestana === "pagos" && <PagosManuales />}
        {pestana === "auditoria" && <Auditoria />}
      </div>
    </div>
  );
}
