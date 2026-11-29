import { ChevronDown, Minus, Plus, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface Pasajeros {
  adultos: number;
  ninos: number;
  infantes: number;
}

const FILAS: { clave: keyof Pasajeros; nombre: string; detalle: string; min: number }[] = [
  { clave: "adultos", nombre: "Adultos", detalle: "12 años o más", min: 1 },
  { clave: "ninos", nombre: "Niños", detalle: "De 2 a 11 años", min: 0 },
  { clave: "infantes", nombre: "Bebés", detalle: "Menores de 2, en brazos", min: 0 },
];

export const MAX_PASAJEROS = 9;

export function textoPasajeros(p: Pasajeros) {
  const total = p.adultos + p.ninos + p.infantes;
  return total === 1 ? "1 pasajero" : `${total} pasajeros`;
}

/** Pasajeros del buscador: adultos, niños y bebés (un bebé por adulto). */
export default function SelectorPasajeros({ valor, onCambio }: { valor: Pasajeros; onCambio: (p: Pasajeros) => void }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", esc);
    };
  }, [abierto]);

  const total = valor.adultos + valor.ninos + valor.infantes;

  function cambiar(clave: keyof Pasajeros, delta: number) {
    const nuevo = { ...valor, [clave]: valor[clave] + delta };
    if (nuevo.infantes > nuevo.adultos) nuevo.infantes = nuevo.adultos;
    onCambio(nuevo);
  }

  return (
    <div ref={caja} className="relative">
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-expanded={abierto}
        aria-haspopup="dialog"
        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-foreground transition hover:bg-muted"
      >
        <Users className="h-3.5 w-3.5 text-primary" aria-hidden />
        {textoPasajeros(valor)}
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${abierto ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {abierto && (
        <div
          role="dialog"
          aria-label="Pasajeros"
          className="absolute left-0 top-full z-50 mt-2 w-72 rounded-2xl border border-border bg-card p-4 shadow-xl"
        >
          <ul className="space-y-3">
            {FILAS.map((f) => {
              const n = valor[f.clave];
              const tope = f.clave === "infantes" ? valor.adultos : MAX_PASAJEROS;
              return (
                <li key={f.clave} className="flex items-center justify-between gap-3">
                  <span>
                    <span className="block text-sm font-semibold">{f.nombre}</span>
                    <span className="block text-xs text-muted-foreground">{f.detalle}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label={`Quitar ${f.nombre.toLowerCase()}`}
                      disabled={n <= f.min}
                      onClick={() => cambiar(f.clave, -1)}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-border transition hover:border-primary disabled:opacity-30"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-5 text-center text-sm font-bold tabular-nums" aria-live="polite">
                      {n}
                    </span>
                    <button
                      type="button"
                      aria-label={`Agregar ${f.nombre.toLowerCase()}`}
                      disabled={total >= MAX_PASAJEROS || n >= tope}
                      onClick={() => cambiar(f.clave, 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-full border border-border transition hover:border-primary disabled:opacity-30"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => setAbierto(false)}
            className="mt-4 w-full rounded-xl bg-primary py-2 text-sm font-semibold text-primary-foreground"
          >
            Listo
          </button>
        </div>
      )}
    </div>
  );
}
