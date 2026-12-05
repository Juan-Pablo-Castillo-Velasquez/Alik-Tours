import { ArrowLeftRight, Building2, CalendarDays, MapPin, Package, Plane, PlaneLanding, PlaneTakeoff, Search, Users } from "lucide-react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useReglasReserva } from "../../hooks/useReglasReserva";
import { useModulosSitio } from "../../hooks/useFuncionesAgencia";
import { hotelService, type DestinoReal } from "../../services/hotel.service";
import { vueloService, type LugaresVuelo } from "../../services/vuelo.service";
import CampoSugerencias from "../vuelos/CampoSugerencias";
import SelectorPasajeros, { type Pasajeros } from "../vuelos/SelectorPasajeros";
import { plano, sugerirLugares, type Sugerencia } from "../vuelos/sugerencias";

type Modo = "vuelos" | "hoteles" | "paquetes";

const MODOS: { clave: Modo; nombre: string; icono: typeof Plane }[] = [
  { clave: "vuelos", nombre: "Vuelos", icono: Plane },
  { clave: "hoteles", nombre: "Hoteles", icono: Building2 },
  { clave: "paquetes", nombre: "Paquetes", icono: Package },
];

const campo =
  "h-12 w-full rounded-lg border border-[#d9cfd3] bg-white py-2 pl-9 pr-3 text-base font-semibold text-[#2b1a1f] outline-none sm:text-[15px] transition placeholder:font-normal placeholder:text-[#8a7880] hover:border-[#b9a8ae] focus:border-primary focus:ring-2 focus:ring-primary/15";

const hoy = () => new Date().toISOString().slice(0, 10);

function Fecha({ etiqueta, valor, onCambio, min, max }: { etiqueta: string; valor: string; onCambio: (v: string) => void; min?: string; max?: string }) {
  return (
    <label className="block text-xs font-medium text-[#6b5a61]">
      {etiqueta}
      <span className="relative mt-1 block">
        <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" aria-hidden />
        <input type="date" value={valor} min={min} max={max} onChange={(e) => onCambio(e.target.value)} className={campo} />
      </span>
    </label>
  );
}

function Boton({ children }: { children: ReactNode }) {
  return (
    <button
      type="submit"
      className="flex h-12 w-full items-center justify-center gap-2 self-end rounded-lg bg-primary px-7 text-[15px] font-bold text-primary-foreground shadow-[0_6px_16px_-6px_rgba(var(--primary-rgb),0.6)] transition hover:brightness-110 active:translate-y-px lg:w-auto"
    >
      <Search className="h-4 w-4" aria-hidden /> {children}
    </button>
  );
}

/** Buscador principal del inicio: vuelos, hoteles o paquetes, como en una agencia. */
export default function BuscadorInicio() {
  const navigate = useNavigate();
  const reglas = useReglasReserva();
  // Sin el módulo de Vuelos en el plan, el buscador no ofrece la pestaña.
  const conVuelos = useModulosSitio().incluye("vuelos");
  const modos = conVuelos ? MODOS : MODOS.filter((m) => m.clave !== "vuelos");
  const [modoElegido, setModo] = useState<Modo>("vuelos");
  const modo: Modo = !conVuelos && modoElegido === "vuelos" ? "hoteles" : modoElegido;

  // Vuelos
  const [lugares, setLugares] = useState<LugaresVuelo | null>(null);
  const [origen, setOrigen] = useState("");
  const [destino, setDestino] = useState("");
  const [ida, setIda] = useState("");
  const [pasajeros, setPasajeros] = useState<Pasajeros>({ adultos: 1, ninos: 0, infantes: 0 });

  // Hoteles y paquetes
  const [ciudades, setCiudades] = useState<DestinoReal[]>([]);
  const [lugar, setLugar] = useState("");
  const [entrada, setEntrada] = useState("");
  const [salida, setSalida] = useState("");
  const [huespedes, setHuespedes] = useState(2);

  useEffect(() => {
    hotelService.getDestinosSugeridos("", 20).then(setCiudades).catch(() => setCiudades([]));
  }, []);
  useEffect(() => {
    if (conVuelos) vueloService.lugares().then(setLugares).catch(() => setLugares(null));
  }, [conVuelos]);

  const sugerirOrigen = useCallback(
    (q: string) => sugerirLugares(q, lugares?.lugares ?? [], { rol: "origen", otroLado: destino, rutas: lugares?.rutas }),
    [lugares, destino],
  );
  const sugerirDestino = useCallback(
    (q: string) => sugerirLugares(q, lugares?.lugares ?? [], { rol: "destino", otroLado: origen, rutas: lugares?.rutas }),
    [lugares, origen],
  );
  const sugerirCiudad = useCallback(
    (q: string): Sugerencia[] => {
      const p = plano(q.trim());
      return ciudades
        .filter((c) => !p || plano(c.ciudad).includes(p) || plano(c.pais ?? "").includes(p))
        .slice(0, 7)
        .map((c) => ({
          clave: c.ciudad,
          valor: c.ciudad,
          titulo: c.ciudad,
          detalle: c.pais ?? undefined,
          meta: `${c.total_hoteles} ${c.total_hoteles === 1 ? "hotel" : "hoteles"}`,
          tipo: "lugar" as const,
        }));
    },
    [ciudades],
  );

  function buscar(e: React.FormEvent) {
    e.preventDefault();
    if (modo === "vuelos") {
      const q = new URLSearchParams();
      if (origen.trim()) q.set("origen", origen.trim());
      if (destino.trim()) q.set("destino", destino.trim());
      if (ida) q.set("desde", ida);
      if (pasajeros.adultos > 1 || pasajeros.ninos || pasajeros.infantes) {
        q.set("a", String(pasajeros.adultos));
        q.set("n", String(pasajeros.ninos));
        q.set("i", String(pasajeros.infantes));
      }
      navigate(`/vuelos${q.size ? `?${q}` : ""}`);
    } else if (modo === "hoteles") {
      if (!lugar.trim()) return;
      const q = new URLSearchParams({ destination: lugar.trim(), people: String(huespedes) });
      if (entrada) q.set("start", entrada);
      if (salida && (!entrada || salida > entrada)) q.set("end", salida);
      navigate(`/search?${q}`);
    } else {
      navigate(lugar.trim() ? `/packages?${new URLSearchParams({ destino: lugar.trim() })}` : "/packages");
    }
  }

  return (
    <div className="overflow-visible rounded-2xl bg-white text-[#2b1a1f] shadow-[0_24px_48px_-20px_rgba(20,6,10,0.55)]" style={{ colorScheme: "light" }}>
      <div role="tablist" aria-label="Qué quieres buscar" className="flex border-b border-[#eee5e8] px-2 sm:px-4">
        {modos.map(({ clave, nombre, icono: Icono }) => {
          const activo = modo === clave;
          return (
            <button
              key={clave}
              type="button"
              role="tab"
              aria-selected={activo}
              onClick={() => setModo(clave)}
              className={`relative flex items-center gap-2 px-3 py-3.5 text-sm font-bold transition-colors sm:px-5 sm:text-[15px] ${
                activo ? "text-primary" : "text-[#6b5a61] hover:text-[#2b1a1f]"
              }`}
            >
              <Icono className="h-[18px] w-[18px]" aria-hidden />
              {nombre}
              <span className={`absolute inset-x-2 -bottom-px h-[3px] rounded-t-full bg-primary transition-opacity ${activo ? "opacity-100" : "opacity-0"}`} />
            </button>
          );
        })}
      </div>

      <form onSubmit={buscar} className="p-4 sm:p-5" role="tabpanel">
        {modo === "vuelos" && (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <SelectorPasajeros valor={pasajeros} onCambio={setPasajeros} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1fr_190px_auto] lg:items-end">
              <CampoSugerencias
                etiqueta="Origen"
                icono={PlaneTakeoff}
                valor={origen}
                onCambio={setOrigen}
                onElegir={(s) => setOrigen(s.valor)}
                sugerir={sugerirOrigen}
                placeholder="¿Desde dónde sales?"
                tituloVacio="Ciudades con vuelos que salen"
                claseCampo={campo}
              />
              <button
                type="button"
                onClick={() => {
                  setOrigen(destino);
                  setDestino(origen);
                }}
                aria-label="Intercambiar origen y destino"
                className="hidden h-12 w-10 items-center justify-center rounded-lg text-[#6b5a61] transition hover:bg-[#f5eef0] hover:text-primary lg:flex"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
              <CampoSugerencias
                etiqueta="Destino"
                icono={PlaneLanding}
                valor={destino}
                onCambio={setDestino}
                onElegir={(s) => setDestino(s.valor)}
                sugerir={sugerirDestino}
                placeholder="¿A dónde vas?"
                tituloVacio={origen.trim() ? `¿A dónde desde ${origen.trim()}?` : "Destinos con vuelos"}
                claseCampo={campo}
              />
              <Fecha etiqueta="Salida a partir del" valor={ida} onCambio={setIda} min={hoy()} max={reglas.fecha_maxima_inicio} />
              <Boton>Buscar vuelos</Boton>
            </div>
          </>
        )}

        {modo === "hoteles" && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_190px_190px_150px_auto] lg:items-end">
            <CampoSugerencias
              etiqueta="Destino"
              icono={MapPin}
              valor={lugar}
              onCambio={setLugar}
              onElegir={(s) => setLugar(s.valor)}
              sugerir={sugerirCiudad}
              placeholder="Ciudad o destino"
              tituloVacio="Ciudades con hoteles"
              textoSinResultados="No tenemos hoteles con ese nombre de ciudad. Prueba con otra o busca igual."
              claseCampo={campo}
            />
            <Fecha etiqueta="Entrada" valor={entrada} onCambio={setEntrada} min={hoy()} max={reglas.fecha_maxima_inicio} />
            <Fecha etiqueta="Salida" valor={salida} onCambio={setSalida} min={entrada || hoy()} />
            <label className="block text-xs font-medium text-[#6b5a61]">
              Huéspedes
              <span className="relative mt-1 block">
                <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" aria-hidden />
                <select value={huespedes} onChange={(e) => setHuespedes(Number(e.target.value))} className={`${campo} appearance-none`}>
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? "1 huésped" : `${n} huéspedes`}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <Boton>Buscar hoteles</Boton>
          </div>
        )}

        {modo === "paquetes" && (
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <CampoSugerencias
              etiqueta="¿A dónde quieres ir?"
              icono={MapPin}
              valor={lugar}
              onCambio={setLugar}
              onElegir={(s) => setLugar(s.valor)}
              sugerir={sugerirCiudad}
              placeholder="Ciudad o país (opcional)"
              tituloVacio="Destinos"
              textoSinResultados="Sin coincidencias en la lista. Puedes buscar igual con ese texto."
              claseCampo={campo}
            />
            <Boton>Ver paquetes</Boton>
          </div>
        )}
      </form>
    </div>
  );
}
