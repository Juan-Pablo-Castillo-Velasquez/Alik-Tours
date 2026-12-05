import { useEffect, useId, useState } from "react";
import { CalendarClock, History, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { paginaService, type PaginaDetalle, type VersionPagina } from "../../../services/sitio.service";
import { confirmar } from "../../../utils/confirmar";
import AdminModal from "../ui/AdminModal";
import { inputCls, labelCls } from "../types";
import { btnPrimario, btnSecundario } from "./estilosPanel";
import { formatoFecha } from "./fechasPanel";

// Historial de publicaciones (con restaurar) y publicación programada.

export function DialogoHistorial({
  pagina,
  abierto,
  onCerrar,
  onRestaurada,
}: {
  pagina: PaginaDetalle;
  abierto: boolean;
  onCerrar: () => void;
  onRestaurada: (p: PaginaDetalle) => void;
}) {
  const [versiones, setVersiones] = useState<VersionPagina[] | null>(null);
  const [error, setError] = useState("");
  const [restaurando, setRestaurando] = useState<number | null>(null);

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    setVersiones(null);
    setError("");
    paginaService
      .versiones(pagina.id)
      .then((v) => vigente && setVersiones(v))
      .catch((e: Error) => vigente && setError(e.message || "No se pudo cargar el historial"));
    return () => {
      vigente = false;
    };
  }, [abierto, pagina.id]);

  async function restaurar(v: VersionPagina) {
    const ok = await confirmar({
      titulo: `¿Volver a la versión ${v.numero}?`,
      mensaje: "Reemplaza el borrador actual con esa versión. Lo publicado no cambia hasta que pulses «Publicar».",
      confirmar: "Restaurar al borrador",
    });
    if (!ok) return;
    setRestaurando(v.id);
    try {
      onRestaurada(await paginaService.restaurarVersion(pagina.id, v.id));
      toast.success(`Versión ${v.numero} copiada al borrador. Revísala y publica cuando quieras.`);
      onCerrar();
    } catch (e) {
      toast.error((e as Error).message || "No se pudo restaurar la versión");
    } finally {
      setRestaurando(null);
    }
  }

  return (
    <AdminModal
      open={abierto}
      onOpenChange={(o) => !o && onCerrar()}
      title="Historial de publicaciones"
      description="Se guardan las últimas 20 publicaciones de esta página."
      icon={History}
      maxWidth="sm:max-w-lg"
    >
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {versiones === null && !error && (
        <p role="status" className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando historial…
        </p>
      )}
      {versiones?.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">Esta página todavía no se ha publicado. Cada vez que publiques quedará aquí una versión.</p>
      )}
      {versiones && versiones.length > 0 && (
        <ol className="divide-y divide-border">
          {versiones.map((v) => (
            <li key={v.id} className="flex items-center gap-3 py-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold tabular-nums text-foreground">{v.numero}</span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                  {formatoFecha(v.creado_en)}
                  {v.es_publicada && <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">En el sitio</span>}
                  {v.es_programada && <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">Programada</span>}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[v.nota, `${v.total_secciones} sección${v.total_secciones === 1 ? "" : "es"}`].filter(Boolean).join(" · ")}
                </p>
              </div>
              <button type="button" className={btnSecundario} onClick={() => restaurar(v)} disabled={restaurando !== null} aria-label={`Restaurar la versión ${v.numero}`}>
                {restaurando === v.id ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RotateCcw className="h-4 w-4" aria-hidden="true" />}
                Restaurar
              </button>
            </li>
          ))}
        </ol>
      )}
    </AdminModal>
  );
}

/** "2026-12-24T09:00" para un input datetime-local, en hora local. */
function aLocal(fecha: Date): string {
  const d = new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

export function DialogoProgramar({
  pagina,
  abierto,
  onCerrar,
  onCambio,
  antesDeProgramar,
}: {
  pagina: PaginaDetalle;
  abierto: boolean;
  onCerrar: () => void;
  onCambio: (p: PaginaDetalle) => void;
  /** Guarda los cambios pendientes antes de congelar la versión. */
  antesDeProgramar: () => Promise<boolean>;
}) {
  const id = useId();
  const [cuando, setCuando] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    if (abierto) {
      setCuando(aLocal(new Date(Date.now() + 24 * 3600 * 1000)));
      setError("");
    }
  }, [abierto]);

  async function programar() {
    const fecha = new Date(cuando);
    if (!cuando || Number.isNaN(fecha.getTime())) return setError("Elige la fecha y la hora.");
    if (fecha.getTime() <= Date.now() + 60000) return setError("La fecha debe ser en el futuro.");
    setOcupado(true);
    try {
      if (!(await antesDeProgramar())) return;
      onCambio(await paginaService.programar(pagina.id, fecha.toISOString()));
      toast.success(`Publicación programada para el ${formatoFecha(fecha.toISOString())}`);
      onCerrar();
    } catch (e) {
      setError((e as Error).message || "No se pudo programar");
    } finally {
      setOcupado(false);
    }
  }

  async function cancelar() {
    setOcupado(true);
    try {
      onCambio(await paginaService.cancelarProgramacion(pagina.id));
      toast.success("Publicación programada cancelada");
      onCerrar();
    } catch (e) {
      setError((e as Error).message || "No se pudo cancelar");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <AdminModal open={abierto} onOpenChange={(o) => !o && onCerrar()} title="Programar publicación" icon={CalendarClock} maxWidth="sm:max-w-md">
      <div className="space-y-4">
        {pagina.publicar_en && (
          <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm text-foreground">
            Ya hay una publicación programada para el <strong>{formatoFecha(pagina.publicar_en)}</strong>.
            <button type="button" className="ml-1 font-semibold text-primary underline underline-offset-2" onClick={cancelar} disabled={ocupado}>
              Cancelarla
            </button>
          </div>
        )}
        <p className="text-sm text-muted-foreground">
          Se guarda el borrador tal como está ahora y se publica solo a la hora elegida. Si sigues editando después, esos cambios no entran en la programación.
        </p>
        <div>
          <label htmlFor={id} className={labelCls}>Fecha y hora (tu hora local)</label>
          <input id={id} type="datetime-local" className={inputCls} value={cuando} min={aLocal(new Date())} onChange={(e) => setCuando(e.target.value)} />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={btnSecundario} onClick={onCerrar}>Cancelar</button>
          <button type="button" className={btnPrimario} onClick={programar} disabled={ocupado}>
            {ocupado && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />} Programar
          </button>
        </div>
      </div>
    </AdminModal>
  );
}
