import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { reembolsoService, type EstadoReembolso, type Reembolso } from "../../../services/reembolso.service";
import AdminModal from "../ui/AdminModal";
import EmptyState from "../ui/EmptyState";
import { inputCls, labelCls } from "../types";
import { COLOR_ESTADO_REEMBOLSO, ETIQUETA_ESTADO_REEMBOLSO, pesos } from "./reembolsos";

const FILTROS: ("todos" | EstadoReembolso)[] = ["todos", "pendiente", "procesando", "completado", "fallido"];

function fecha(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
}

/** Lista de reembolsos (solo admin) y ejecución de los pendientes. */
export default function PanelReembolsos({ recargar = 0 }: { recargar?: number }) {
  const [filtro, setFiltro] = useState<"todos" | EstadoReembolso>("todos");
  const [lista, setLista] = useState<Reembolso[] | null>(null);
  const [error, setError] = useState("");
  const [ejecutando, setEjecutando] = useState<Reembolso | null>(null);
  const [referencia, setReferencia] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorEjecutar, setErrorEjecutar] = useState("");

  const cargar = useCallback(() => {
    setError("");
    setLista(null);
    reembolsoService
      .listar(filtro === "todos" ? undefined : filtro)
      .then(setLista)
      .catch((e: Error) => {
        setLista([]);
        setError(e.message || "No se pudieron cargar los reembolsos");
      });
  }, [filtro]);

  useEffect(() => {
    cargar();
  }, [cargar, recargar]);

  async function ejecutar() {
    if (!ejecutando) return;
    setEnviando(true);
    setErrorEjecutar("");
    try {
      const r = await reembolsoService.ejecutar(ejecutando.id_reembolso, referencia.trim() || undefined);
      toast.success(r.estado === "completado" ? "Reembolso devuelto" : `Reembolso ${ETIQUETA_ESTADO_REEMBOLSO[r.estado].toLowerCase()}`);
      setEjecutando(null);
      cargar();
    } catch (e) {
      setErrorEjecutar((e as Error).message || "No se pudo ejecutar el reembolso");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section aria-labelledby="titulo-reembolsos" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 id="titulo-reembolsos" className="text-base font-semibold text-foreground">Reembolsos</h3>
          <p className="text-xs text-muted-foreground">
            Se registran desde un pago aprobado (botón Reembolsar) o al cancelar una reserva pagada. Ejecútalos aquí.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <label htmlFor="filtro-reembolsos" className={labelCls}>Estado</label>
            <select
              id="filtro-reembolsos"
              className={inputCls}
              value={filtro}
              onChange={(e) => setFiltro(e.target.value as typeof filtro)}
            >
              {FILTROS.map((f) => (
                <option key={f} value={f}>{f === "todos" ? "Todos" : ETIQUETA_ESTADO_REEMBOLSO[f]}</option>
              ))}
            </select>
          </div>
          <button type="button" onClick={cargar} aria-label="Actualizar reembolsos" className="rounded-xl border border-border p-2.5 hover:bg-muted">
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {lista === null ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando reembolsos…
        </p>
      ) : lista.length === 0 ? (
        !error && <EmptyState icon={Undo2} title="Sin reembolsos" description="No hay reembolsos con este filtro." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-sm">
            <caption className="sr-only">Reembolsos registrados</caption>
            <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3">Reembolso</th>
                <th scope="col" className="px-4 py-3">Pago / reserva</th>
                <th scope="col" className="px-4 py-3">Monto</th>
                <th scope="col" className="px-4 py-3">Motivo</th>
                <th scope="col" className="px-4 py-3">Estado</th>
                <th scope="col" className="px-4 py-3"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50">
              {lista.map((r) => (
                <tr key={r.id_reembolso}>
                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-foreground">
                    #{r.id_reembolso}
                    <p className="text-[11px] font-normal text-muted-foreground">{fecha(r.fecha_creacion)}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs">Pago #{r.id_pago} · Reserva #{r.id_reserva}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold">{pesos(r.monto)}</td>
                  <td className="max-w-[280px] px-4 py-3 text-xs text-muted-foreground">{r.motivo}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${COLOR_ESTADO_REEMBOLSO[r.estado]}`}>
                      {ETIQUETA_ESTADO_REEMBOLSO[r.estado]}
                    </span>
                    {r.referencia_externa && <p className="mt-1 text-[11px] text-muted-foreground">Ref. {r.referencia_externa}</p>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {(r.estado === "pendiente" || r.estado === "fallido") && (
                      <button
                        type="button"
                        onClick={() => {
                          setReferencia("");
                          setErrorEjecutar("");
                          setEjecutando(r);
                        }}
                        className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold hover:bg-muted"
                      >
                        {r.estado === "fallido" ? "Reintentar" : "Ejecutar"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AdminModal
        open={ejecutando !== null}
        onOpenChange={(abierto) => !abierto && setEjecutando(null)}
        title={ejecutando ? `Ejecutar reembolso #${ejecutando.id_reembolso}` : "Ejecutar reembolso"}
        description={ejecutando ? `${pesos(ejecutando.monto)} del pago #${ejecutando.id_pago}` : undefined}
        icon={Undo2}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEjecutando(null)} className="rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-muted">
              Cancelar
            </button>
            <button
              type="button"
              onClick={ejecutar}
              disabled={enviando}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Confirmar devolución
            </button>
          </div>
        }
      >
        <p className="mb-3 text-sm text-muted-foreground">
          Si el pago fue con Stripe, el dinero se devuelve por la pasarela. Si no, haz la transferencia y escribe su referencia.
        </p>
        <label htmlFor="reembolso-referencia" className={labelCls}>Referencia de la transferencia</label>
        <input
          id="reembolso-referencia"
          className={inputCls}
          maxLength={255}
          value={referencia}
          onChange={(e) => setReferencia(e.target.value)}
        />
        {errorEjecutar && <p role="alert" className="mt-2 text-sm text-destructive">{errorEjecutar}</p>}
      </AdminModal>
    </section>
  );
}
