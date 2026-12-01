import { BedDouble, Check, Coffee, Hotel, Loader2, Star, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { resolveFotoUrl } from "../admin/types";
import type { HabitacionReservaCreate } from "../../data/reservaTypes";
import { hotelService, type HotelCombo } from "../../services/hotel.service";

function sumarDias(iso: string, dias: number) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
}

const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;

interface Props {
  ciudad: string;
  /** Día en que llega el vuelo de ida: el hotel empieza ese día. */
  llegada: string;
  /** Día del vuelo de regreso (si es ida y regreso): el hotel termina ese día. */
  regreso?: string | null;
  personas: number;
  /** `completa` es falso si las habitaciones no alcanzan para todos. */
  onCambio: (habitaciones: HabitacionReservaCreate[] | null, completa: boolean) => void;
}

/**
 * "Agrega un hotel" al reservar un vuelo. Es opcional: apagado, la reserva es
 * solo el vuelo. Las fechas salen del vuelo (llegada → regreso) para que la
 * estadía encaje; en solo ida el cliente elige cuántas noches.
 */
export default function AgregarHotel({ ciudad, llegada, regreso, personas, onCambio }: Props) {
  const [activo, setActivo] = useState(false);
  const [noches, setNoches] = useState(3);
  const [hoteles, setHoteles] = useState<HotelCombo[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elegidas, setElegidas] = useState<number[]>([]);

  const checkin = llegada;
  const checkout = regreso && regreso > llegada ? regreso : sumarDias(llegada, noches);
  const nochesEstadia = Math.round((new Date(checkout).getTime() - new Date(checkin).getTime()) / 86_400_000);

  useEffect(() => {
    if (!activo) return;
    let vigente = true;
    setCargando(true);
    setError(null);
    hotelService
      .disponiblesEnCiudad(ciudad, checkin, checkout, personas)
      .then((r) => vigente && setHoteles(r))
      .catch((e: { message?: string }) => vigente && setError(e?.message || "No pudimos cargar los hoteles"))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [activo, ciudad, checkin, checkout, personas]);

  // Si cambian las fechas, lo elegido puede ya no estar libre.
  useEffect(() => setElegidas([]), [checkin, checkout]);

  const habitaciones = useMemo(() => (hoteles ?? []).flatMap((h) => h.habitaciones.map((x) => ({ ...x, hotel: h }))), [hoteles]);
  const seleccion = habitaciones.filter((x) => elegidas.includes(x.id_habitacion));
  const capacidad = seleccion.reduce((s, x) => s + x.capacidad_personas, 0);
  const totalHotel = seleccion.reduce((s, x) => s + x.total_estadia, 0);

  useEffect(() => {
    onCambio(
      activo && elegidas.length
        ? elegidas.map((id) => ({ id_habitacion: id, fecha_checkin: checkin, fecha_checkout: checkout }))
        : null,
      !activo || !elegidas.length || capacidad >= personas,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activo, elegidas, checkin, checkout, capacidad, personas]);

  function alternar(id: number) {
    setElegidas((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));
  }

  const fecha = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", { day: "numeric", month: "short" });

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <label className="flex cursor-pointer items-center gap-3 p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
          <Hotel className="h-5 w-5 text-primary" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 font-bold">
            {`Agrega un hotel en ${ciudad}`}
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Opcional</span>
          </span>
          <span className="block text-xs text-muted-foreground">
            Vuelo y hotel en una sola reserva y un solo pago. Si no lo necesitas, deja esto apagado.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Agregar hotel a la reserva"
          checked={activo}
          onChange={(e) => setActivo(e.target.checked)}
          className="h-5 w-5 accent-[var(--primary)]"
        />
      </label>

      {activo && (
        <div className="space-y-4 border-t border-border p-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <span>
              <span className="text-muted-foreground">Entrada</span> <b>{fecha(checkin)}</b>
            </span>
            <span>
              <span className="text-muted-foreground">Salida</span> <b>{fecha(checkout)}</b>
            </span>
            {regreso && regreso > llegada ? (
              <span className="text-xs text-muted-foreground">{`${nochesEstadia} ${nochesEstadia === 1 ? "noche" : "noches"}, del día que llegas al día que regresas`}</span>
            ) : (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                Noches
                <select
                  value={noches}
                  onChange={(e) => setNoches(Number(e.target.value))}
                  className="rounded-lg border border-border bg-background px-2 py-1 text-sm font-semibold text-foreground"
                >
                  {Array.from({ length: 14 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {cargando ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Buscando hoteles con disponibilidad...
            </p>
          ) : error ? (
            <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </p>
          ) : !hoteles?.length ? (
            <p className="rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
              {`No encontramos hoteles con habitaciones libres en ${ciudad} para esas fechas. Puedes reservar solo el vuelo y un asesor te ayuda con el alojamiento.`}
            </p>
          ) : (
            <ul className="space-y-3">
              {hoteles.map((h) => (
                <li key={h.id_hotel} className="overflow-hidden rounded-xl border border-border">
                  <div className="flex items-center gap-3 bg-muted/30 p-3">
                    {h.imagen_url && (
                      <img src={resolveFotoUrl(h.imagen_url)} alt="" className="h-12 w-16 rounded-lg object-cover" loading="lazy" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{h.nombre_hotel}</p>
                      <p className="flex items-center gap-2 text-xs text-muted-foreground">
                        {!!h.estrellas && (
                          <span className="inline-flex items-center gap-0.5 text-[var(--gold)]" aria-label={`${h.estrellas} estrellas`}>
                            {Array.from({ length: h.estrellas }, (_, i) => (
                              <Star key={i} className="h-3 w-3 fill-current" aria-hidden />
                            ))}
                          </span>
                        )}
                        {h.ciudad}
                      </p>
                    </div>
                    <p className="text-right text-xs text-muted-foreground">
                      desde <b className="block text-sm text-foreground">{pesos(h.desde)}</b>
                    </p>
                  </div>
                  <div className="divide-y divide-border">
                    {h.habitaciones.map((x) => {
                      const marcada = elegidas.includes(x.id_habitacion);
                      return (
                        <label
                          key={x.id_habitacion}
                          className={`flex cursor-pointer items-center gap-3 p-3 transition-colors ${marcada ? "bg-primary/[0.05]" : "hover:bg-muted/40"}`}
                        >
                          <span className="relative flex h-5 w-5 shrink-0">
                            <input type="checkbox" checked={marcada} onChange={() => alternar(x.id_habitacion)} aria-label={`Elegir ${x.nombre} en ${h.nombre_hotel}`} className="peer h-5 w-5 cursor-pointer appearance-none rounded-md border border-border bg-background transition-colors checked:border-primary checked:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" />
                            <Check className="pointer-events-none absolute inset-0 m-auto hidden h-3.5 w-3.5 text-primary-foreground peer-checked:block" strokeWidth={3} aria-hidden />
                          </span>
                          <BedDouble className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{x.nombre}</span>
                            <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1">
                                <Users className="h-3 w-3" aria-hidden /> {`Hasta ${x.capacidad_personas}`}
                              </span>
                              {x.desayuno_incluido && (
                                <span className="inline-flex items-center gap-1 text-success">
                                  <Coffee className="h-3 w-3" aria-hidden /> Desayuno incluido
                                </span>
                              )}
                              <span>{`${pesos(x.precio_noche)} / noche`}</span>
                            </span>
                          </span>
                          <span className="text-right text-sm font-bold tabular-nums">{pesos(x.total_estadia)}</span>
                        </label>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ul>
          )}

          {seleccion.length > 0 && (
            <div
              className={`rounded-xl p-3 text-sm ${capacidad >= personas ? "bg-success/10 text-success" : "bg-warning/15 text-warning"}`}
              role="status"
            >
              {capacidad >= personas
                ? `Hotel agregado: ${seleccion.length} ${seleccion.length === 1 ? "habitación" : "habitaciones"} por ${pesos(totalHotel)}. El total final lo ves en el resumen.`
                : `Las habitaciones elegidas son para ${capacidad} de ${personas} pasajeros. Agrega otra habitación para que todos tengan dónde quedarse.`}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
