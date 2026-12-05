import { useEffect, useState } from "react";
import { AlertTriangle, Loader2, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { reembolsoService, type ResumenReembolsoPago } from "../../../services/reembolso.service";
import AdminModal from "../ui/AdminModal";
import { inputCls, labelCls } from "../types";
import { pesos, validarReembolso } from "./reembolsos";

interface PagoParaReembolsar {
  id_pago: number;
  id_reserva: number;
  monto: number;
}

interface Props {
  pago: PagoParaReembolsar | null;
  onCerrar: () => void;
  /** Tras registrar el reembolso (para refrescar la lista). */
  onReembolsado?: () => void;
}

/** Reembolso total o parcial de un pago aprobado: formulario, luego
 * confirmación explícita. Queda "Por devolver" hasta ejecutarlo en la
 * pestaña Reembolsos (Stripe o referencia de la transferencia). */
export default function DialogoReembolso({ pago, onCerrar, onReembolsado }: Props) {
  const [resumen, setResumen] = useState<ResumenReembolsoPago | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [tipo, setTipo] = useState<"total" | "parcial">("total");
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!pago) return;
    setResumen(null);
    setErrorCarga("");
    setTipo("total");
    setMonto("");
    setMotivo("");
    setError("");
    setConfirmando(false);
    reembolsoService
      .resumenDePago(pago.id_pago)
      .then(setResumen)
      .catch((e: Error) => setErrorCarga(e.message || "No se pudo consultar el pago"));
  }, [pago]);

  const disponible = resumen?.disponible ?? 0;
  const montoFinal = tipo === "total" ? disponible : Number(monto.replace(/[^\d]/g, ""));

  function revisar() {
    const problema = validarReembolso(tipo, monto, motivo, disponible);
    setError(problema ?? "");
    if (!problema) setConfirmando(true);
  }

  async function reembolsar() {
    if (!pago) return;
    setEnviando(true);
    try {
      await reembolsoService.crear(pago.id_pago, {
        motivo: motivo.trim(),
        ...(tipo === "parcial" ? { monto: montoFinal } : {}),
      });
      toast.success(`Reembolso de ${pesos(montoFinal)} registrado. Ejecútalo en la pestaña Reembolsos.`);
      onReembolsado?.();
      onCerrar();
    } catch (e) {
      setError((e as Error).message || "No se pudo registrar el reembolso");
      setConfirmando(false);
    } finally {
      setEnviando(false);
    }
  }

  const pie = confirmando ? (
    <div className="flex justify-end gap-2">
      <button type="button" onClick={() => setConfirmando(false)} disabled={enviando} className="rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-muted">
        Volver
      </button>
      <button
        type="button"
        onClick={reembolsar}
        disabled={enviando}
        className="inline-flex items-center gap-1.5 rounded-xl bg-destructive px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
      >
        {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        Sí, reembolsar {pesos(montoFinal)}
      </button>
    </div>
  ) : (
    <div className="flex justify-end gap-2">
      <button type="button" onClick={onCerrar} className="rounded-xl border border-border px-4 py-2 text-sm font-semibold hover:bg-muted">
        Cancelar
      </button>
      <button
        type="button"
        onClick={revisar}
        disabled={!resumen || disponible <= 0}
        className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
      >
        Continuar
      </button>
    </div>
  );

  return (
    <AdminModal
      open={pago !== null}
      onOpenChange={(abierto) => !abierto && onCerrar()}
      title={pago ? `Reembolsar pago #${pago.id_pago}` : "Reembolsar"}
      description={pago ? `Reserva #${pago.id_reserva}` : undefined}
      icon={Undo2}
      footer={pie}
    >
      {errorCarga && <p role="alert" className="text-sm text-destructive">{errorCarga}</p>}
      {!resumen && !errorCarga && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Consultando el pago…
        </p>
      )}
      {resumen && (
        <div className="space-y-4">
          <dl className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 p-3 text-center text-xs">
            <div>
              <dt className="text-muted-foreground">Pagado</dt>
              <dd className="font-semibold text-foreground">{pesos(resumen.monto_pago)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Ya reembolsado</dt>
              <dd className="font-semibold text-foreground">{pesos(resumen.reembolsado)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Disponible</dt>
              <dd className="font-semibold text-foreground">{pesos(disponible)}</dd>
            </div>
          </dl>

          {confirmando ? (
            <div role="alert" className="flex gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
              <p>
                Vas a registrar un reembolso <strong>{tipo}</strong> de <strong>{pesos(montoFinal)}</strong> del pago #
                {resumen.id_pago}. Motivo: «{motivo.trim()}».{" "}
                {tipo === "total" || montoFinal >= disponible
                  ? "El pago queda devuelto por completo y se anula su factura con una nota crédito."
                  : "Es parcial: la factura no se anula."}
              </p>
            </div>
          ) : disponible <= 0 ? (
            <p className="text-sm text-muted-foreground">Este pago ya no tiene saldo por reembolsar.</p>
          ) : (
            <>
              <fieldset>
                <legend className={labelCls}>Tipo de reembolso</legend>
                <div className="flex gap-4 text-sm">
                  <label className="inline-flex items-center gap-2">
                    <input type="radio" name="tipo-reembolso" checked={tipo === "total"} onChange={() => setTipo("total")} />
                    Total ({pesos(disponible)})
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input type="radio" name="tipo-reembolso" checked={tipo === "parcial"} onChange={() => setTipo("parcial")} />
                    Parcial
                  </label>
                </div>
              </fieldset>
              {tipo === "parcial" && (
                <div>
                  <label htmlFor="reembolso-monto" className={labelCls}>Monto a reembolsar (COP)</label>
                  <input
                    id="reembolso-monto"
                    inputMode="numeric"
                    className={inputCls}
                    value={monto}
                    maxLength={14}
                    onChange={(e) => setMonto(e.target.value.replace(/[^\d]/g, ""))}
                  />
                </div>
              )}
              <div>
                <label htmlFor="reembolso-motivo" className={labelCls}>Motivo</label>
                <textarea
                  id="reembolso-motivo"
                  className={inputCls}
                  rows={3}
                  maxLength={200}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Ej. El cliente desistió del viaje dentro del plazo"
                />
              </div>
            </>
          )}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
      )}
    </AdminModal>
  );
}
