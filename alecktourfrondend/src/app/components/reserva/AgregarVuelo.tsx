import { Check, Loader2, Plane, PlaneTakeoff } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { hora, vueloService, type OfertaVuelo } from "../../services/vuelo.service";

function sumarDias(iso: string, dias: number) {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + dias);
  return d.toISOString().slice(0, 10);
}
const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-CO")}`;
const fecha = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short" });

/** Un vuelo sirve si llega a más tardar el día de entrada y, si tiene regreso, sale el día de salida o después. */
export function vueloEncajaConEstadia(o: OfertaVuelo, checkin: string, checkout: string) {
  const llegada = o.fecha_llegada || o.fecha_salida;
  return llegada <= checkin && (!o.fecha_regreso || o.fecha_regreso >= checkout);
}

interface Props {
  ciudad: string;
  checkin: string;
  checkout: string;
  seleccion: OfertaVuelo | null;
  onCambio: (oferta: OfertaVuelo | null) => void;
}

/**
 * "Agrega tu vuelo" al reservar un hotel. Opcional: solo muestra vuelos a la
 * ciudad del hotel que llegan antes de la entrada (y regresan después de la
 * salida, si son de ida y regreso), para que la estadía encaje con el viaje.
 */
export default function AgregarVuelo({ ciudad, checkin, checkout, seleccion, onCambio }: Props) {
  const [activo, setActivo] = useState(!!seleccion);
  const [vuelos, setVuelos] = useState<OfertaVuelo[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [origen, setOrigen] = useState("");

  useEffect(() => {
    if (!activo || !checkin || !checkout) return;
    let vigente = true;
    setCargando(true);
    vueloService
      .buscar({ destino: ciudad, fecha_desde: sumarDias(checkin, -10), fecha_hasta: checkin, orden: "precio", por_pagina: 50 })
      .then((r) => vigente && setVuelos(r.items.filter((o) => o.venta_independiente !== false && o.cupos_disponibles !== 0 && vueloEncajaConEstadia(o, checkin, checkout))))
      .catch(() => vigente && setVuelos([]))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [activo, ciudad, checkin, checkout]);

  // Si cambian las fechas y el vuelo elegido ya no encaja, se quita.
  useEffect(() => {
    if (seleccion && !vueloEncajaConEstadia(seleccion, checkin, checkout)) onCambio(null);
  }, [checkin, checkout, seleccion, onCambio]);

  const origenes = useMemo(() => [...new Set((vuelos ?? []).map((v) => v.origen_ciudad))].sort(), [vuelos]);
  const visibles = (vuelos ?? []).filter((v) => !origen || v.origen_ciudad === origen);

  return (
    <section className="mt-6 overflow-hidden rounded-xl border border-border bg-card">
      <label className="flex cursor-pointer items-center gap-3 p-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
          <Plane className="h-5 w-5 text-primary" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2 text-sm font-bold">
            {`¿Necesitas vuelo a ${ciudad}?`}
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Opcional</span>
          </span>
          <span className="block text-xs text-muted-foreground">Agrégalo y paga hotel y vuelo juntos. Si ya tienes cómo llegar, déjalo apagado.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Agregar vuelo a la reserva"
          checked={activo}
          onChange={(e) => {
            setActivo(e.target.checked);
            if (!e.target.checked) onCambio(null);
          }}
          className="h-5 w-5 accent-[var(--primary)]"
        />
      </label>

      {activo && (
        <div className="space-y-3 border-t border-border p-4">
          {!checkin || !checkout ? (
            <p className="text-sm text-muted-foreground">Elige primero las fechas de tu estadía para ver los vuelos que encajan.</p>
          ) : cargando ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Buscando vuelos que encajen con tu estadía...
            </p>
          ) : !visibles.length && !origen ? (
            <p className="rounded-xl bg-muted/50 p-3 text-sm text-muted-foreground">
              {`No hay vuelos publicados a ${ciudad} que lleguen antes del ${fecha(checkin)}. Puedes reservar solo el hotel; un asesor te ayuda con el vuelo.`}
            </p>
          ) : (
            <>
              {origenes.length > 1 && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <PlaneTakeoff className="h-3.5 w-3.5" aria-hidden /> Saliendo de
                  <select
                    value={origen}
                    onChange={(e) => setOrigen(e.target.value)}
                    className="rounded-lg border border-border bg-background px-2 py-1 text-sm font-semibold text-foreground"
                  >
                    <option value="">Cualquier ciudad</option>
                    {origenes.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <ul className="space-y-2" role="radiogroup" aria-label="Vuelos disponibles">
                {visibles.map((v) => {
                  const marcado = seleccion?.id_oferta === v.id_oferta;
                  return (
                    <li key={v.id_oferta}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={marcado}
                        onClick={() => onCambio(marcado ? null : v)}
                        className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left transition ${
                          marcado ? "border-primary bg-primary/[0.05] ring-1 ring-primary" : "border-border hover:border-primary/40"
                        }`}
                      >
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            marcado ? "border-primary bg-primary text-primary-foreground" : "border-border"
                          }`}
                          aria-hidden
                        >
                          {marcado && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold">
                            {`${v.origen_iata || v.origen_ciudad} → ${v.destino_iata || v.destino_ciudad}`}
                            <span className="ml-2 text-xs font-normal text-muted-foreground">{v.aerolinea || ""}</span>
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {`Ida ${fecha(v.fecha_salida)}${hora(v.hora_salida) ? ` · ${hora(v.hora_salida)}` : ""}`}
                            {v.fecha_regreso ? ` · Regreso ${fecha(v.fecha_regreso)}` : " · Solo ida"}
                            {v.escalas === 0 ? " · Directo" : ""}
                          </span>
                        </span>
                        <span className="text-right">
                          <span className="block text-sm font-bold text-foreground">{pesos(v.precio_adulto)}</span>
                          <span className="block text-[11px] text-muted-foreground">por adulto</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
