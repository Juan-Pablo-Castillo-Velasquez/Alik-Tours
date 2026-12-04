import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, CalendarPlus, Headset, Loader2, PauseCircle, PlayCircle, Repeat, Search } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../../context/AuthContext";
import { entrarModoSoporte } from "../../../api/v1/soporte";
import { cop, NOMBRE_PLAN, type Ciclo } from "../../../content/plataforma";
import {
  codigoError,
  datoError,
  saasService,
  type AgenciaPlataforma,
  type DetalleAgencia,
  type EstadoSuscripcion,
} from "../../../services/saas.service";
import { fechaLarga, fechaHora } from "../../../utils/fechasSaas";
import { ESTILO_ESTADO, ETIQUETA_ESTADO } from "../saas/ModuleMiPlan";
import AdminModal from "../ui/AdminModal";
import ConfirmDialog from "../ui/ConfirmDialog";
import { CampoSelect, CampoTexto, ErrorFormulario } from "../../forms/Campos";

const BOTON = "inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-border px-3.5 text-sm font-semibold hover:bg-muted";
const ESTADOS: EstadoSuscripcion[] = ["pendiente_verificacion", "prueba", "activa", "vencida", "suspendida", "cancelada"];
const PLANES = ["prueba", "inicial", "profesional", "empresarial", "fundador"];

export function estadoAgencia(a: AgenciaPlataforma): EstadoSuscripcion | null {
  const e = a.suscripcion?.estado;
  if (e) return e;
  return a.estado === "suspendida" ? "suspendida" : null;
}

function Estado({ estado }: { estado: EstadoSuscripcion | null }) {
  if (!estado) return <span className="text-muted-foreground">Sin suscripción</span>;
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ESTILO_ESTADO[estado]}`}>{ETIQUETA_ESTADO[estado]}</span>;
}

type Accion = "suspender" | "reactivar" | "soporte" | null;

/** Formulario con motivo obligatorio para cambiar de plan o extender la prueba. */
function DialogoAccion({
  tipo,
  agencia,
  onCerrar,
  onHecho,
}: {
  tipo: "plan" | "prueba" | null;
  agencia: AgenciaPlataforma;
  onCerrar: () => void;
  onHecho: () => void;
}) {
  const [plan, setPlan] = useState(agencia.suscripcion?.plan ?? agencia.plan ?? "inicial");
  const [ciclo, setCiclo] = useState<Ciclo>(agencia.suscripcion?.ciclo ?? "mensual");
  const [aplicarYa, setAplicarYa] = useState(false);
  const [forzar, setForzar] = useState(false);
  const [dias, setDias] = useState("7");
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [excede, setExcede] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (motivo.trim().length < 3) {
      setError("Escribe el motivo (mínimo 3 caracteres): queda en la auditoría.");
      return;
    }
    const n = Number(dias);
    if (tipo === "prueba" && (!Number.isInteger(n) || n < 1 || n > 30)) {
      setError("Los días deben estar entre 1 y 30.");
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      if (tipo === "plan") {
        await saasService.cambiarPlanAgencia(agencia.id_agencia, { plan, ciclo, motivo: motivo.trim(), aplicar_ya: aplicarYa, forzar });
        toast.success(`Plan de ${agencia.nombre} actualizado`);
      } else {
        await saasService.extenderPrueba(agencia.id_agencia, n, motivo.trim());
        toast.success(`Prueba de ${agencia.nombre} extendida ${n} días`);
      }
      onHecho();
    } catch (err) {
      const codigo = codigoError(err);
      if (codigo === "bajada_excede_limites") setExcede(true);
      setError(
        codigo === "limite_extensiones"
          ? "Esta agencia ya tuvo 2 extensiones de prueba: no se permiten más."
          : (err as Error).message,
      );
      void datoError(err, "excesos");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <AdminModal
      open={!!tipo}
      onOpenChange={(o) => !o && onCerrar()}
      title={tipo === "plan" ? `Cambiar plan de ${agencia.nombre}` : `Extender la prueba de ${agencia.nombre}`}
      description={
        tipo === "prueba"
          ? `Extensiones usadas: ${agencia.suscripcion?.extensiones_prueba ?? 0} de 2.`
          : "El cambio queda en la auditoría y se avisa a la agencia por correo."
      }
      icon={tipo === "plan" ? Repeat : CalendarPlus}
      footer={
        <>
          <button type="button" onClick={onCerrar} className="min-h-[40px] rounded-xl px-4 text-sm font-medium text-muted-foreground hover:bg-muted">
            Volver
          </button>
          <button
            type="submit"
            form="form-accion-agencia"
            disabled={enviando}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {enviando && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {tipo === "plan" ? "Cambiar plan" : "Extender prueba"}
          </button>
        </>
      }
    >
      <form id="form-accion-agencia" onSubmit={enviar} noValidate className="space-y-4">
        {tipo === "plan" ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <CampoSelect label="Plan" value={plan} onChange={(e) => setPlan(e.target.value)}>
                {PLANES.filter((p) => p !== "prueba").map((p) => (
                  <option key={p} value={p}>
                    {NOMBRE_PLAN[p] ?? "Fundador"}
                  </option>
                ))}
              </CampoSelect>
              <CampoSelect label="Ciclo" value={ciclo} onChange={(e) => setCiclo(e.target.value as Ciclo)}>
                <option value="mensual">Mensual</option>
                <option value="anual">Anual</option>
              </CampoSelect>
            </div>
            <label className="flex items-start gap-2 text-sm text-foreground">
              <input type="checkbox" checked={aplicarYa} onChange={(e) => setAplicarYa(e.target.checked)} className="mt-0.5 h-4 w-4" />
              Aplicar ya (si no, con cobro manual se aplica en el siguiente periodo)
            </label>
            {excede && (
              <label className="flex items-start gap-2 text-sm text-foreground">
                <input type="checkbox" checked={forzar} onChange={(e) => setForzar(e.target.checked)} className="mt-0.5 h-4 w-4" />
                Forzar el cambio aunque supere los límites (lo que sobra queda en solo lectura)
              </label>
            )}
          </>
        ) : (
          <CampoTexto
            label="Días adicionales (1 a 30)"
            type="number"
            min={1}
            max={30}
            maxLength={2}
            value={dias}
            onChange={(e) => setDias(e.target.value)}
          />
        )}
        <CampoTexto label="Motivo" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} required />
        <ErrorFormulario>{error}</ErrorFormulario>
      </form>
    </AdminModal>
  );
}

function Detalle({ agencia, onVolver, onCambio }: { agencia: AgenciaPlataforma; onVolver: () => void; onCambio: () => void }) {
  const { usuario } = useAuth();
  const [detalle, setDetalle] = useState<DetalleAgencia | null>(null);
  const [accion, setAccion] = useState<Accion>(null);
  const [dialogo, setDialogo] = useState<"plan" | "prueba" | null>(null);
  const estado = estadoAgencia(agencia);

  const cargar = useCallback(() => {
    saasService
      .detalleAgencia(agencia.id_agencia)
      .then(setDetalle)
      .catch(() => setDetalle(null));
  }, [agencia.id_agencia]);
  useEffect(cargar, [cargar]);

  const hecho = () => {
    setDialogo(null);
    cargar();
    onCambio();
  };

  const confirmar = async (motivo?: string) => {
    const m = motivo ?? "";
    try {
      if (accion === "suspender") {
        await saasService.suspender(agencia.id_agencia, m);
        toast.success(`${agencia.nombre} quedó suspendida`);
      } else if (accion === "reactivar") {
        await saasService.reactivar(agencia.id_agencia, m);
        toast.success(`${agencia.nombre} quedó reactivada`);
      } else if (accion === "soporte") {
        const { token, sesion } = await saasService.iniciarSoporte(agencia.id_agencia, m);
        entrarModoSoporte({
          slug: agencia.slug,
          agencia: agencia.nombre,
          operador: usuario?.username ?? "superadmin",
          token,
          expira_en: sesion.expira_en,
          id_sesion: sesion.id,
          solo_lectura: sesion.solo_lectura,
        });
        window.location.assign(`/admin?agencia=${encodeURIComponent(agencia.slug)}`);
        return;
      }
      hecho();
    } catch (e) {
      toast.error(codigoError(e) === "transicion_invalida" ? `No se puede: ${(e as Error).message}` : (e as Error).message);
      throw e;
    }
  };

  const s = detalle?.suscripcion;
  const suspendida = estado === "suspendida" || agencia.estado === "suspendida";

  return (
    <section aria-labelledby="titulo-detalle-agencia" className="space-y-4">
      <button type="button" onClick={onVolver} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Volver a la lista
      </button>
      <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 id="titulo-detalle-agencia" className="text-xl font-bold text-foreground">
              {agencia.nombre}
            </h3>
            <p className="text-sm text-muted-foreground">
              {agencia.slug}
              {agencia.dominio_personalizado ? ` · ${agencia.dominio_personalizado}` : ""} · {agencia.email_contacto ?? "sin correo"}
            </p>
          </div>
          <Estado estado={estado} />
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Plan</dt>
            <dd className="text-foreground">
              {NOMBRE_PLAN[agencia.suscripcion?.plan ?? agencia.plan] ?? agencia.suscripcion?.plan ?? agencia.plan}
              {agencia.suscripcion?.ciclo ? ` · ${agencia.suscripcion.ciclo}` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Cobro</dt>
            <dd className="text-foreground">{agencia.suscripcion?.metodo_cobro ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">{estado === "prueba" ? "Fin de la prueba" : "Fin del periodo"}</dt>
            <dd className="text-foreground">{fechaLarga(estado === "prueba" ? agencia.suscripcion?.prueba_fin : agencia.suscripcion?.periodo_fin)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Alta</dt>
            <dd className="text-foreground">{fechaLarga(agencia.creada_en)}</dd>
          </div>
          {agencia.motivo_suspension && (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground">Motivo de suspensión</dt>
              <dd className="text-foreground">{agencia.motivo_suspension}</dd>
            </div>
          )}
        </dl>

        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" onClick={() => setDialogo("plan")} className={`${BOTON} text-foreground`}>
            <Repeat className="h-4 w-4" aria-hidden /> Cambiar plan
          </button>
          {estado === "prueba" || (estado === "suspendida" && agencia.suscripcion?.plan === "prueba") ? (
            <button type="button" onClick={() => setDialogo("prueba")} className={`${BOTON} text-foreground`}>
              <CalendarPlus className="h-4 w-4" aria-hidden /> Extender prueba
            </button>
          ) : null}
          {suspendida ? (
            <button type="button" onClick={() => setAccion("reactivar")} className={`${BOTON} text-foreground`}>
              <PlayCircle className="h-4 w-4" aria-hidden /> Reactivar
            </button>
          ) : (
            estado !== "cancelada" && (
              <button type="button" onClick={() => setAccion("suspender")} className={`${BOTON} text-destructive`}>
                <PauseCircle className="h-4 w-4" aria-hidden /> Suspender
              </button>
            )
          )}
          <button type="button" onClick={() => setAccion("soporte")} className={`${BOTON} text-foreground`}>
            <Headset className="h-4 w-4" aria-hidden /> Entrar como soporte
          </button>
        </div>
      </div>

      {s?.uso && (
        <div className="rounded-2xl border border-border bg-card p-5">
          <h4 className="font-semibold text-foreground">Uso vs. límites</h4>
          <ul className="mt-2 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {Object.entries(s.uso).map(([k, u]) => (
              <li key={k} className="flex justify-between gap-3">
                <span className="text-muted-foreground">{k.replace(/^max_/, "").replace(/_/g, " ")}</span>
                <span className="tabular-nums text-foreground">
                  {u.uso ?? "—"} / {u.limite ?? "∞"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {detalle && detalle.pagos.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-5">
          <h4 className="font-semibold text-foreground">Pagos</h4>
          <ul className="mt-2 divide-y divide-border text-sm">
            {detalle.pagos.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {fechaLarga(p.fecha_pago ?? p.creado_en)} · {p.metodo} · {p.referencia ?? "sin referencia"}
                </span>
                <span className="tabular-nums">
                  {cop(p.monto_cop)} · {p.estado}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {detalle && detalle.accesos_soporte.length > 0 && (
        <div className="rounded-2xl border border-border bg-card p-5">
          <h4 className="font-semibold text-foreground">Accesos de soporte</h4>
          <ul className="mt-2 divide-y divide-border text-sm">
            {detalle.accesos_soporte.map((a) => (
              <li key={a.id} className="py-2">
                {fechaHora(a.inicio)} · {a.solo_lectura ? "solo lectura" : "con escritura"} · {a.motivo}
              </li>
            ))}
          </ul>
        </div>
      )}

      {dialogo && <DialogoAccion tipo={dialogo} agencia={agencia} onCerrar={() => setDialogo(null)} onHecho={hecho} />}

      <ConfirmDialog
        open={!!accion}
        onOpenChange={(o) => !o && setAccion(null)}
        title={
          accion === "suspender"
            ? `¿Suspender ${agencia.nombre}?`
            : accion === "reactivar"
              ? `¿Reactivar ${agencia.nombre}?`
              : `Entrar como soporte a ${agencia.nombre}`
        }
        description={
          accion === "suspender"
            ? "Su panel queda en solo lectura y su sitio deja de recibir reservas. Se le avisa por correo."
            : accion === "reactivar"
              ? "Vuelve a activa si tiene periodo vigente, o a prueba si su prueba no ha vencido."
              : "Se abre su panel en esta pestaña por 60 minutos, en solo lectura. El acceso queda en la auditoría y la agencia lo verá."
        }
        confirmLabel={accion === "suspender" ? "Suspender" : accion === "reactivar" ? "Reactivar" : "Entrar"}
        destructive={accion === "suspender"}
        requireReason
        reasonLabel="Motivo (queda en la auditoría)"
        onConfirm={confirmar}
      />
    </section>
  );
}

export default function AgenciasPlataforma({ agenciaInicial }: { agenciaInicial?: number | null }) {
  const [agencias, setAgencias] = useState<AgenciaPlataforma[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [estado, setEstado] = useState("");
  const [plan, setPlan] = useState("");
  const [metodo, setMetodo] = useState("");
  const [q, setQ] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [seleccion, setSeleccion] = useState<number | null>(agenciaInicial ?? null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const lista = await saasService.agencias({ estado, plan, metodo, q: busqueda });
      // Si el backend aún no filtra, se filtra aquí también (no cambia nada si ya lo hizo).
      setAgencias(
        lista.filter(
          (a) =>
            (!estado || estadoAgencia(a) === estado) &&
            (!plan || (a.suscripcion?.plan ?? a.plan) === plan) &&
            (!metodo || a.suscripcion?.metodo_cobro === metodo) &&
            (!busqueda ||
              [a.nombre, a.slug, a.dominio_personalizado, a.email_contacto].some((v) =>
                (v ?? "").toLowerCase().includes(busqueda.toLowerCase()),
              )),
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  }, [estado, plan, metodo, busqueda]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const elegida = agencias.find((a) => a.id_agencia === seleccion);
  if (seleccion && elegida) {
    return <Detalle agencia={elegida} onVolver={() => setSeleccion(null)} onCambio={() => void cargar()} />;
  }

  return (
    <section aria-labelledby="titulo-agencias" className="space-y-4">
      <h3 id="titulo-agencias" className="sr-only">
        Agencias
      </h3>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setBusqueda(q.trim());
        }}
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-card p-4"
      >
        <CampoTexto
          label="Buscar"
          icono={Search}
          maxLength={100}
          placeholder="Nombre, subdominio, dominio o correo"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-[14rem] flex-1"
        />
        <CampoSelect label="Estado" value={estado} onChange={(e) => setEstado(e.target.value)} className="w-44">
          <option value="">Todos</option>
          {ESTADOS.map((s) => (
            <option key={s} value={s}>
              {ETIQUETA_ESTADO[s]}
            </option>
          ))}
        </CampoSelect>
        <CampoSelect label="Plan" value={plan} onChange={(e) => setPlan(e.target.value)} className="w-40">
          <option value="">Todos</option>
          {PLANES.map((p) => (
            <option key={p} value={p}>
              {NOMBRE_PLAN[p] ?? "Fundador"}
            </option>
          ))}
        </CampoSelect>
        <CampoSelect label="Cobro" value={metodo} onChange={(e) => setMetodo(e.target.value)} className="w-36">
          <option value="">Todos</option>
          <option value="manual">Manual</option>
          <option value="stripe">Stripe</option>
        </CampoSelect>
        <button type="submit" className="min-h-[42px] rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
          Buscar
        </button>
      </form>

      <ErrorFormulario>{error}</ErrorFormulario>

      <div className="overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="w-full min-w-[720px] text-left text-sm">
          <caption className="sr-only">Agencias de la plataforma</caption>
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <th scope="col" className="px-4 py-3 font-medium">Agencia</th>
              <th scope="col" className="px-4 py-3 font-medium">Plan</th>
              <th scope="col" className="px-4 py-3 font-medium">Estado</th>
              <th scope="col" className="px-4 py-3 font-medium">Cobro</th>
              <th scope="col" className="px-4 py-3 font-medium">Fin de prueba o periodo</th>
              <th scope="col" className="px-4 py-3 font-medium">Alta</th>
            </tr>
          </thead>
          <tbody>
            {cargando && agencias.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                  Cargando agencias…
                </td>
              </tr>
            ) : agencias.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-muted-foreground">
                  No hay agencias con esos filtros.
                </td>
              </tr>
            ) : (
              agencias.map((a) => {
                const e = estadoAgencia(a);
                return (
                  <tr key={a.id_agencia} className="border-b border-border last:border-0 hover:bg-muted/40">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setSeleccion(a.id_agencia)}
                        className="text-left font-semibold text-primary underline-offset-2 hover:underline"
                      >
                        {a.nombre}
                      </button>
                      <span className="block text-xs text-muted-foreground">{a.dominio_personalizado ?? a.slug}</span>
                    </td>
                    <td className="px-4 py-3">
                      {NOMBRE_PLAN[a.suscripcion?.plan ?? a.plan] ?? a.suscripcion?.plan ?? a.plan}
                      {a.suscripcion?.ciclo ? <span className="text-muted-foreground"> · {a.suscripcion.ciclo}</span> : null}
                    </td>
                    <td className="px-4 py-3">
                      <Estado estado={e} />
                    </td>
                    <td className="px-4 py-3">{a.suscripcion?.metodo_cobro ?? "—"}</td>
                    <td className="px-4 py-3">{fechaLarga(e === "prueba" ? a.suscripcion?.prueba_fin : a.suscripcion?.periodo_fin)}</td>
                    <td className="px-4 py-3">{fechaLarga(a.creada_en)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
