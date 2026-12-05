import { useEffect, useId, useState, type FormEvent } from "react";
import { CreditCard, ExternalLink, Landmark, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { useSuscripcion } from "../../../context/SuscripcionContext";
import { usePlanes } from "../../../hooks/usePlanes";
import { cop, ETIQUETA_LIMITE, NOMBRE_PLAN, textoLimite, type Ciclo } from "../../../content/plataforma";
import {
  codigoError,
  saasService,
  type DatosPagoManual,
  type EstadoSuscripcion,
  type PagoSuscripcion,
} from "../../../services/saas.service";
import { fechaLarga } from "../../../utils/fechasSaas";
import SectionHeader from "../ui/SectionHeader";
import ConfirmDialog from "../ui/ConfirmDialog";
import { CampoTexto, ErrorFormulario } from "../../forms/Campos";

// "Mi plan" (docs/API-SAAS.md §5): plan actual, uso vs. límites, elegir o
// cambiar plan, pagar con tarjeta (Stripe Checkout), reportar un pago manual
// y cancelar con confirmación.

export const ETIQUETA_ESTADO: Record<EstadoSuscripcion, string> = {
  pendiente_verificacion: "Sin verificar",
  prueba: "En prueba",
  activa: "Activa",
  vencida: "Pago vencido",
  suspendida: "Suspendida",
  cancelada: "Cancelada",
};

export const ESTILO_ESTADO: Record<EstadoSuscripcion, string> = {
  pendiente_verificacion: "bg-warning/10 text-warning",
  prueba: "bg-info/10 text-info",
  activa: "bg-success/10 text-success",
  vencida: "bg-destructive/10 text-destructive",
  suspendida: "bg-destructive/10 text-destructive",
  cancelada: "bg-muted text-muted-foreground",
};

const ETIQUETA_PAGO: Record<string, string> = {
  pendiente_verificacion: "En verificación",
  aprobado: "Aprobado",
  rechazado: "Rechazado",
};

const METODO: Record<string, string> = { stripe: "Tarjeta", transferencia: "Transferencia", nequi: "Nequi" };
const TIPOS_COMPROBANTE = ["image/jpeg", "image/png", "application/pdf"];
const MAX_COMPROBANTE = 5 * 1024 * 1024;

function MedidorUso({ clave, uso, limite }: { clave: string; uso: number | null; limite: number | null }) {
  const etiqueta = ETIQUETA_LIMITE[clave] ?? clave;
  const pct = uso !== null && limite ? Math.min(100, Math.round((uso / limite) * 100)) : 0;
  const lleno = limite !== null && uso !== null && uso >= limite;
  return (
    <li className="py-3">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-foreground">{etiqueta}</span>
        <span className={`tabular-nums ${lleno ? "font-semibold text-destructive" : "text-muted-foreground"}`}>
          {uso === null ? "Aún no se mide" : `${textoLimite(clave, uso)} de ${textoLimite(clave, limite)}`}
        </span>
      </div>
      {uso !== null && limite !== null && (
        <div
          role="meter"
          aria-label={etiqueta}
          aria-valuemin={0}
          aria-valuemax={limite}
          aria-valuenow={Math.min(uso, limite)}
          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
        >
          <div className={`h-full rounded-full ${lleno ? "bg-destructive" : pct >= 80 ? "bg-warning" : "bg-primary"}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </li>
  );
}

function FormPagoManual({
  plan,
  ciclo,
  onListo,
  onCancelar,
}: {
  plan: string;
  ciclo: Ciclo;
  onListo: (p: PagoSuscripcion) => void;
  onCancelar: () => void;
}) {
  const [datos, setDatos] = useState<DatosPagoManual | null>(null);
  const [metodo, setMetodo] = useState<"transferencia" | "nequi">("transferencia");
  const [referencia, setReferencia] = useState("");
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10));
  const [archivo, setArchivo] = useState<File | null>(null);
  const [errores, setErrores] = useState<{ referencia?: string; comprobante?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const idArchivo = useId();

  useEffect(() => {
    let vivo = true;
    saasService
      .datosPagoManual(plan, ciclo)
      .then((d) => vivo && setDatos(d))
      .catch(() => vivo && setDatos(null));
    return () => {
      vivo = false;
    };
  }, [plan, ciclo]);

  const dp = datos?.datos_pago ?? {};
  const sinDatos = datos && !dp.numero_cuenta && !dp.nequi;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof errores = {};
    const ref = referencia.trim();
    if (ref.length < 3 || ref.length > 80) errs.referencia = "Escribe la referencia o el número de la transacción (3 a 80 caracteres).";
    if (archivo && (!TIPOS_COMPROBANTE.includes(archivo.type) || archivo.size > MAX_COMPROBANTE)) {
      errs.comprobante = "El comprobante debe ser JPG, PNG o PDF de máximo 5 MB.";
    }
    setErrores(errs);
    if (Object.keys(errs).length) return;
    setEnviando(true);
    setError(null);
    try {
      const pago = await saasService.reportarPagoManual({ plan, ciclo, metodo, referencia: ref, fecha_pago: fecha, comprobante: archivo });
      onListo(pago);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={enviar} noValidate className="mt-4 space-y-4 rounded-2xl border border-border bg-muted/30 p-5" aria-labelledby="titulo-pago-manual">
      <h4 id="titulo-pago-manual" className="font-semibold text-foreground">
        Pagar por transferencia o Nequi
      </h4>
      {datos ? (
        <div className="rounded-xl bg-card p-4 text-sm">
          <p className="font-semibold text-foreground">
            Valor a pagar: <span className="tabular-nums">{cop(datos.monto_cop)}</span>
            <span className="font-normal text-muted-foreground"> (antes de IVA)</span>
          </p>
          {sinDatos ? (
            <p className="mt-2 text-muted-foreground">La plataforma aún no publicó sus datos de pago. Intenta más tarde.</p>
          ) : (
            <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {dp.banco && (
                <div>
                  <dt className="text-muted-foreground">Banco</dt>
                  <dd className="text-foreground">{dp.banco} {dp.tipo_cuenta ? `· ${dp.tipo_cuenta}` : ""}</dd>
                </div>
              )}
              {dp.numero_cuenta && (
                <div>
                  <dt className="text-muted-foreground">Número de cuenta</dt>
                  <dd className="tabular-nums text-foreground">{dp.numero_cuenta}</dd>
                </div>
              )}
              {dp.nequi && (
                <div>
                  <dt className="text-muted-foreground">Nequi</dt>
                  <dd className="tabular-nums text-foreground">{dp.nequi}</dd>
                </div>
              )}
              {dp.titular && (
                <div>
                  <dt className="text-muted-foreground">Titular</dt>
                  <dd className="text-foreground">
                    {dp.titular} {dp.nit_titular ? `· NIT ${dp.nit_titular}` : ""}
                  </dd>
                </div>
              )}
            </dl>
          )}
          {datos.instrucciones && <p className="mt-2 text-muted-foreground">{datos.instrucciones}</p>}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Cargando los datos de pago…</p>
      )}
      <fieldset>
        <legend className="text-sm font-medium text-foreground">¿Cómo pagaste?</legend>
        <div className="mt-2 flex gap-4 text-sm">
          {(["transferencia", "nequi"] as const).map((m) => (
            <label key={m} className="inline-flex items-center gap-2">
              <input type="radio" name="metodo" value={m} checked={metodo === m} onChange={() => setMetodo(m)} className="accent-[var(--primary)]" />
              {METODO[m]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto
          label="Referencia del pago"
          maxLength={80}
          value={referencia}
          onChange={(e) => setReferencia(e.target.value)}
          error={errores.referencia}
          required
        />
        <CampoTexto label="Fecha del pago" type="date" maxLength={10} value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </div>
      <div>
        <label htmlFor={idArchivo} className="text-sm font-medium text-foreground">
          Comprobante <span className="font-normal text-muted-foreground">(opcional, JPG, PNG o PDF de máximo 5 MB)</span>
        </label>
        <input
          id={idArchivo}
          type="file"
          accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
          onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          aria-invalid={errores.comprobante ? true : undefined}
          aria-describedby={errores.comprobante ? `${idArchivo}-error` : undefined}
          className="mt-1.5 block w-full text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-2 file:text-sm file:font-medium file:text-foreground"
        />
        {errores.comprobante && (
          <p id={`${idArchivo}-error`} role="alert" className="mt-1.5 text-xs font-medium text-destructive">
            {errores.comprobante}
          </p>
        )}
      </div>
      <ErrorFormulario>{error}</ErrorFormulario>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancelar} className="min-h-[40px] rounded-xl px-4 text-sm font-medium text-muted-foreground hover:bg-muted">
          Volver
        </button>
        <button
          type="submit"
          disabled={enviando}
          aria-busy={enviando || undefined}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Reportar pago
        </button>
      </div>
    </form>
  );
}

export default function ModuleMiPlan() {
  const { suscripcion: s, cargando, recargar, actualizar } = useSuscripcion();
  const { planes } = usePlanes();
  const [ciclo, setCiclo] = useState<Ciclo>("mensual");
  const [planElegido, setPlanElegido] = useState<string>("profesional");
  const [pagoManual, setPagoManual] = useState(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmarCancelar, setConfirmarCancelar] = useState(false);
  const [pagos, setPagos] = useState<PagoSuscripcion[]>([]);
  const nombreCiclo = useId();

  useEffect(() => {
    if (s?.plan && s.plan.clave !== "prueba" && s.plan.clave !== "fundador") setPlanElegido(String(s.plan.clave));
    if (s?.ciclo) setCiclo(s.ciclo);
  }, [s?.plan?.clave, s?.ciclo]);

  useEffect(() => {
    saasService.misPagos().then(setPagos).catch(() => setPagos([]));
  }, [s?.pago_pendiente?.id]);

  // Vuelta de Stripe Checkout: ?modulo=suscripcion&checkout=ok|cancelado
  useEffect(() => {
    const r = new URLSearchParams(window.location.search).get("checkout");
    if (r === "ok") toast.success("Pago recibido. Tu plan se activa apenas Stripe lo confirme.");
    if (r === "cancelado") toast("Cancelaste el pago con tarjeta. Tu plan no cambió.");
  }, []);

  if (cargando && !s) {
    return (
      <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground" role="status">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando tu plan…
      </div>
    );
  }
  if (!s) {
    return (
      <div className="space-y-5">
        <SectionHeader title="Mi plan" />
        <p className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
          Esta agencia no tiene una suscripción que administrar desde aquí.
        </p>
      </div>
    );
  }

  const enPrueba = s.estado === "prueba" || s.estado === "pendiente_verificacion";
  const debePagar = enPrueba || s.estado === "vencida" || s.estado === "suspendida" || s.estado === "cancelada";
  const plan = planes.find((p) => p.clave === planElegido);
  const stripeOk = !!s.stripe_disponible && plan?.stripe_disponible !== false;
  const esPlanActual = s.plan.clave === planElegido && (s.ciclo ?? "mensual") === ciclo;

  const ejecutar = async (accion: string, fn: () => Promise<void>) => {
    setOcupado(accion);
    setError(null);
    try {
      await fn();
    } catch (e) {
      const codigo = codigoError(e);
      setError(
        codigo === "stripe_no_configurado"
          ? "El pago con tarjeta no está disponible por ahora. Paga por transferencia o Nequi."
          : (e as Error).message,
      );
    } finally {
      setOcupado(null);
    }
  };

  const pagarConTarjeta = () =>
    ejecutar("tarjeta", async () => {
      const { url } = await saasService.checkout({ plan: planElegido, ciclo });
      window.location.assign(url);
    });
  const cambiarPlan = () =>
    ejecutar("cambiar", async () => {
      actualizar(await saasService.cambiarPlan({ plan: planElegido, ciclo }));
      toast.success(s.metodo_cobro === "manual" ? "Cambio programado: se aplica con tu próximo pago." : "Plan actualizado.");
    });
  const gestionarPago = () =>
    ejecutar("portal", async () => {
      const { url } = await saasService.portal();
      window.location.assign(url);
    });
  const reanudar = () =>
    ejecutar("reanudar", async () => {
      actualizar(await saasService.reanudar());
      toast.success("Listo: tu plan sigue activo.");
    });

  const usos = Object.entries(s.uso ?? {});

  return (
    <div className="space-y-5">
      <SectionHeader title="Mi plan" subtitle="Tu suscripción a la plataforma, lo que usas y cómo pagas" />

      <section aria-labelledby="titulo-plan-actual" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 id="titulo-plan-actual" className="text-lg font-bold text-foreground">
              Plan {s.plan.nombre}
              {s.ciclo && <span className="font-normal text-muted-foreground"> · {s.ciclo === "anual" ? "anual" : "mensual"}</span>}
            </h3>
            <dl className="mt-2 space-y-1 text-sm">
              {enPrueba && s.prueba_fin && (
                <div className="flex gap-2">
                  <dt className="text-muted-foreground">La prueba termina:</dt>
                  <dd className="text-foreground">{fechaLarga(s.prueba_fin)}</dd>
                </div>
              )}
              {s.estado === "activa" && s.periodo_fin && (
                <div className="flex gap-2">
                  <dt className="text-muted-foreground">{s.cancelar_al_final_periodo ? "Termina:" : "Periodo pagado hasta:"}</dt>
                  <dd className="text-foreground">{fechaLarga(s.periodo_fin)}</dd>
                </div>
              )}
              {s.estado === "vencida" && s.gracia_hasta && (
                <div className="flex gap-2">
                  <dt className="text-muted-foreground">Paga antes de:</dt>
                  <dd className="font-semibold text-destructive">{fechaLarga(s.gracia_hasta)}</dd>
                </div>
              )}
              {s.proximo_cobro && (
                <div className="flex gap-2">
                  <dt className="text-muted-foreground">Próximo cobro:</dt>
                  <dd className="tabular-nums text-foreground">
                    {cop(s.proximo_cobro.monto_cop)} el {fechaLarga(s.proximo_cobro.fecha)}
                  </dd>
                </div>
              )}
              {s.plan_siguiente && (
                <div className="flex gap-2">
                  <dt className="text-muted-foreground">Cambio programado a:</dt>
                  <dd className="text-foreground">
                    {typeof s.plan_siguiente === "string" ? (NOMBRE_PLAN[s.plan_siguiente] ?? s.plan_siguiente) : s.plan_siguiente.nombre}
                  </dd>
                </div>
              )}
            </dl>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${ESTILO_ESTADO[s.estado]}`}>{ETIQUETA_ESTADO[s.estado]}</span>
        </div>
        {s.cancelar_al_final_periodo && (
          <button
            type="button"
            onClick={reanudar}
            disabled={!!ocupado}
            className="mt-4 inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden /> No cancelar, seguir con mi plan
          </button>
        )}
        {s.pago_pendiente && (
          <p role="status" className="mt-4 rounded-xl bg-info/10 px-4 py-3 text-sm text-foreground">
            Reportaste un pago de {cop(s.pago_pendiente.monto_cop)} (referencia {s.pago_pendiente.referencia}). Lo estamos verificando; te
            avisaremos por correo.
          </p>
        )}
      </section>

      {usos.length > 0 && (
        <section aria-labelledby="titulo-uso" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h3 id="titulo-uso" className="font-bold text-foreground">
            Uso de tu plan
          </h3>
          <ul className="mt-2 divide-y divide-border">
            {usos.map(([clave, u]) => (
              <MedidorUso key={clave} clave={clave} uso={u.uso} limite={u.limite} />
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="titulo-elegir" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="titulo-elegir" className="font-bold text-foreground">
            {debePagar ? "Elige tu plan" : "Cambiar de plan"}
          </h3>
          <fieldset className="inline-flex rounded-xl border border-border p-1 text-sm">
            <legend className="sr-only">Ciclo de pago</legend>
            {(["mensual", "anual"] as const).map((c) => (
              <label
                key={c}
                className={`cursor-pointer rounded-lg px-3 py-1.5 font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/50 ${
                  ciclo === c ? "bg-primary text-primary-foreground" : "text-muted-foreground"
                }`}
              >
                <input type="radio" name={nombreCiclo} value={c} checked={ciclo === c} onChange={() => setCiclo(c)} className="sr-only" />
                {c === "mensual" ? "Mensual" : "Anual (2 meses gratis)"}
              </label>
            ))}
          </fieldset>
        </div>
        <fieldset className="mt-4">
          <legend className="sr-only">Plan</legend>
          <div className="grid gap-3 md:grid-cols-3">
            {planes.map((p) => {
              const elegido = planElegido === p.clave;
              return (
                <label
                  key={p.clave}
                  className={`flex cursor-pointer flex-col rounded-xl border p-4 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/50 ${
                    elegido ? "border-primary bg-primary/5" : "border-border hover:border-primary/40"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="plan"
                      value={String(p.clave)}
                      checked={elegido}
                      onChange={() => setPlanElegido(String(p.clave))}
                      className="accent-[var(--primary)]"
                    />
                    <span className="font-semibold text-foreground">{p.nombre}</span>
                    {s.plan.clave === p.clave && <span className="text-xs text-muted-foreground">(actual)</span>}
                  </span>
                  <span className="mt-2 text-lg font-bold tabular-nums text-foreground">
                    {cop(ciclo === "mensual" ? p.precio_mensual_cop : p.precio_anual_cop)}
                    <span className="text-sm font-normal text-muted-foreground">/{ciclo === "mensual" ? "mes" : "año"}</span>
                  </span>
                  <span className="mt-1 text-xs text-muted-foreground">
                    {textoLimite("max_usuarios", p.limites.max_usuarios)} usuarios · {textoLimite("max_productos", p.limites.max_productos)} productos
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <p className="mt-3 text-xs text-muted-foreground">Precios en pesos colombianos, antes de IVA.</p>

        <div className="mt-5 flex flex-wrap gap-2">
          {debePagar ? (
            <>
              {stripeOk && (
                <button
                  type="button"
                  onClick={pagarConTarjeta}
                  disabled={!!ocupado}
                  aria-busy={ocupado === "tarjeta" || undefined}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                >
                  {ocupado === "tarjeta" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CreditCard className="h-4 w-4" aria-hidden />}
                  Pagar con tarjeta
                </button>
              )}
              <button
                type="button"
                onClick={() => setPagoManual(true)}
                disabled={!!ocupado || !!s.pago_pendiente}
                aria-expanded={pagoManual}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
              >
                <Landmark className="h-4 w-4" aria-hidden />
                Pagar por transferencia o Nequi
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={cambiarPlan}
                disabled={!!ocupado || esPlanActual}
                aria-busy={ocupado === "cambiar" || undefined}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {ocupado === "cambiar" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
                {esPlanActual ? "Es tu plan actual" : `Cambiar a ${plan?.nombre ?? planElegido}`}
              </button>
              {s.metodo_cobro === "stripe" && (
                <button
                  type="button"
                  onClick={gestionarPago}
                  disabled={!!ocupado}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden />
                  Gestionar tarjeta y facturas
                </button>
              )}
              {s.metodo_cobro === "manual" && (
                <button
                  type="button"
                  onClick={() => setPagoManual(true)}
                  disabled={!!ocupado || !!s.pago_pendiente}
                  aria-expanded={pagoManual}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                >
                  <Landmark className="h-4 w-4" aria-hidden />
                  Reportar pago del siguiente periodo
                </button>
              )}
            </>
          )}
        </div>
        <div className="mt-3">
          <ErrorFormulario>{error}</ErrorFormulario>
        </div>
        {pagoManual && (
          <FormPagoManual
            plan={planElegido}
            ciclo={ciclo}
            onCancelar={() => setPagoManual(false)}
            onListo={() => {
              setPagoManual(false);
              toast.success("Recibimos tu reporte. Te avisaremos por correo cuando lo verifiquemos.");
              void recargar();
            }}
          />
        )}
      </section>

      {pagos.length > 0 && (
        <section aria-labelledby="titulo-pagos" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h3 id="titulo-pagos" className="font-bold text-foreground">
            Pagos de la suscripción
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">Fecha</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Método</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Plan</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Valor</th>
                  <th scope="col" className="py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {pagos.map((p) => (
                  <tr key={p.id} className="border-b border-border last:border-0">
                    <td className="py-2 pr-3">{fechaLarga(p.fecha_pago ?? p.creado_en)}</td>
                    <td className="py-2 pr-3">{METODO[p.metodo] ?? p.metodo}</td>
                    <td className="py-2 pr-3">{p.plan ? (NOMBRE_PLAN[p.plan] ?? p.plan) : "—"}</td>
                    <td className="py-2 pr-3 tabular-nums">{cop(p.monto_cop)}</td>
                    <td className="py-2">
                      {ETIQUETA_PAGO[p.estado] ?? p.estado}
                      {p.motivo_rechazo && <span className="block text-xs text-destructive">{p.motivo_rechazo}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {s.estado !== "cancelada" && !s.cancelar_al_final_periodo && (
        <section aria-labelledby="titulo-cancelar" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h3 id="titulo-cancelar" className="font-bold text-foreground">
            Cancelar la suscripción
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {enPrueba
              ? "La cuenta queda cancelada de inmediato. Tendrás 90 días para exportar tus datos."
              : "Tu plan sigue funcionando hasta el final del periodo pagado y luego se cancela. No hay reembolsos por días no usados."}
          </p>
          <button
            type="button"
            onClick={() => setConfirmarCancelar(true)}
            className="mt-4 inline-flex min-h-[40px] items-center rounded-xl border border-destructive/40 px-4 text-sm font-semibold text-destructive hover:bg-destructive/10"
          >
            Cancelar suscripción
          </button>
        </section>
      )}

      <ConfirmDialog
        open={confirmarCancelar}
        onOpenChange={setConfirmarCancelar}
        title="¿Cancelar tu suscripción?"
        description={
          enPrueba
            ? "Tu sitio dejará de estar disponible ahora mismo. Podrás exportar tus datos durante 90 días."
            : `Tu plan seguirá activo hasta el ${fechaLarga(s.periodo_fin)} y después se cancelará.`
        }
        confirmLabel="Sí, cancelar"
        cancelLabel="No, volver"
        destructive
        onConfirm={async () => {
          try {
            actualizar(await saasService.cancelar());
            toast.success(enPrueba ? "Suscripción cancelada." : "Listo: tu plan se cancelará al final del periodo.");
          } catch (e) {
            toast.error((e as Error).message || "No se pudo cancelar");
            throw e;
          }
        }}
      />
    </div>
  );
}
