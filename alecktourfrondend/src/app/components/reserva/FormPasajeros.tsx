import type { ViajeroInput } from "../../data/reservaTypes";

export type Pasajero = ViajeroInput & { clave: string };

const HOY = new Date().toISOString().slice(0, 10);
const campo = "w-full rounded-xl border border-border bg-input-background px-3 py-2.5 text-sm text-foreground";

/** Lista de pasajeros vacía: adultos (el primero es el titular), niños e infantes. */
export function crearPasajeros(adultos: number, ninos: number, infantes = 0): Pasajero[] {
  return [
    ...Array.from({ length: adultos }, (_, i) => ({ clave: `a${i}`, tipo: "adulto" as const, es_titular: i === 0 })),
    ...Array.from({ length: ninos }, (_, i) => ({ clave: `n${i}`, tipo: "nino" as const })),
    ...Array.from({ length: infantes }, (_, i) => ({ clave: `i${i}`, tipo: "infante" as const })),
  ].map((p) => ({
    ...p,
    nombres: "",
    apellidos: "",
    fecha_nacimiento: "",
    tipo_documento: p.tipo === "adulto" ? "CC" : "TI",
    numero_documento: "",
    nacionalidad: "Colombiana",
  }));
}

/** Ajusta la lista a otra cantidad de pasajeros sin perder lo ya escrito. */
export function redimensionarPasajeros(actuales: Pasajero[], adultos: number, ninos: number, infantes = 0): Pasajero[] {
  const nuevos = crearPasajeros(adultos, ninos, infantes);
  return nuevos.map((n) => actuales.find((a) => a.clave === n.clave) ?? n);
}

/** Índice del primer pasajero con datos obligatorios vacíos (-1 si están todos). */
export function pasajeroIncompleto(ps: Pasajero[]) {
  return ps.findIndex((p) => !p.nombres.trim() || !p.apellidos.trim() || !p.fecha_nacimiento || !String(p.numero_documento ?? "").trim());
}

/** Pasajeros listos para el backend (sin la clave interna, recortados). */
export function pasajerosParaEnviar(ps: Pasajero[]): ViajeroInput[] {
  return ps.map(({ clave: _c, ...p }) => ({
    ...p,
    nombres: p.nombres.trim(),
    apellidos: p.apellidos.trim(),
    numero_documento: String(p.numero_documento ?? "").trim(),
    nacionalidad: p.nacionalidad?.trim() || null,
  }));
}

const TIPO: Record<string, string> = { adulto: "Adulto", nino: "Niño", infante: "Infante" };

/** Datos de cada pasajero tal como en su documento (los pide la aerolínea). */
export default function FormPasajeros({
  pasajeros,
  onCambio,
}: {
  pasajeros: Pasajero[];
  onCambio: (indice: number, campo: keyof ViajeroInput, valor: string) => void;
}) {
  return (
    <>
      {pasajeros.map((p, i) => (
        <fieldset key={p.clave} className="rounded-xl border border-border p-3">
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {`Pasajero ${i + 1} · ${TIPO[p.tipo ?? "adulto"]}${p.es_titular ? " (titular)" : ""}`}
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={p.nombres} onChange={(e) => onCambio(i, "nombres", e.target.value)} maxLength={100} placeholder="Nombres *" aria-label={`Nombres del pasajero ${i + 1}`} className={campo} />
            <input value={p.apellidos} onChange={(e) => onCambio(i, "apellidos", e.target.value)} maxLength={100} placeholder="Apellidos *" aria-label={`Apellidos del pasajero ${i + 1}`} className={campo} />
            <label className="text-xs text-muted-foreground">
              Fecha de nacimiento *
              <input type="date" max={HOY} value={p.fecha_nacimiento ?? ""} onChange={(e) => onCambio(i, "fecha_nacimiento", e.target.value)} aria-label={`Fecha de nacimiento del pasajero ${i + 1}`} className={campo} />
            </label>
            <label className="text-xs text-muted-foreground">
              Nacionalidad
              <input value={p.nacionalidad ?? ""} onChange={(e) => onCambio(i, "nacionalidad", e.target.value)} maxLength={60} className={campo} />
            </label>
            <select value={p.tipo_documento ?? "CC"} onChange={(e) => onCambio(i, "tipo_documento", e.target.value)} aria-label={`Tipo de documento del pasajero ${i + 1}`} className={campo}>
              <option value="CC">Cédula de ciudadanía</option>
              <option value="TI">Tarjeta de identidad</option>
              <option value="RC">Registro civil</option>
              <option value="CE">Cédula de extranjería</option>
              <option value="PA">Pasaporte</option>
            </select>
            <input
              value={p.numero_documento ?? ""}
              onChange={(e) => onCambio(i, "numero_documento", e.target.value.replace(/[^A-Za-z0-9.\- ]/g, ""))}
              maxLength={30}
              placeholder="Número de documento *"
              aria-label={`Documento del pasajero ${i + 1}`}
              className={campo}
            />
          </div>
        </fieldset>
      ))}
    </>
  );
}
