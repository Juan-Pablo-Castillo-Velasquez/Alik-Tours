import { Check, Minus } from "lucide-react";
import { useId } from "react";
import { Link } from "react-router";
import { cop, ETIQUETA_LIMITE, textoLimite, type Ciclo, type Plan } from "../../content/plataforma";

/** Filas de la comparación, en el orden en que una agencia las evalúa. */
export const FILAS_COMPARACION = [
  "max_usuarios",
  "max_productos",
  "max_paginas",
  "max_banners",
  "almacenamiento_mb",
  "modulo_vuelos",
  "modulo_comunidad",
  "modulo_empresas",
  "pasarela_stripe",
  "facturacion_electronica",
  "max_documentos_dian_mes",
  "dominio_propio",
  "quitar_marca_plataforma",
  "roles_personalizados",
  "retencion_actividad_dias",
  "soporte",
] as const;

const ETIQUETA_FILA: Record<string, string> = { ...ETIQUETA_LIMITE, soporte: "Soporte" };

export function SelectorCiclo({ ciclo, onCambio }: { ciclo: Ciclo; onCambio: (c: Ciclo) => void }) {
  const nombre = useId();
  const opciones: { valor: Ciclo; texto: string; nota?: string }[] = [
    { valor: "mensual", texto: "Mensual" },
    { valor: "anual", texto: "Anual", nota: "2 meses gratis" },
  ];
  return (
    <fieldset className="inline-flex rounded-full border border-border bg-card p-1">
      <legend className="sr-only">Ciclo de pago</legend>
      {opciones.map((o) => (
        <label
          key={o.valor}
          className={`relative inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--plataforma-laguna)] ${
            ciclo === o.valor ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <input
            type="radio"
            name={nombre}
            value={o.valor}
            checked={ciclo === o.valor}
            onChange={() => onCambio(o.valor)}
            className="sr-only"
          />
          {o.texto}
          {o.nota && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                ciclo === o.valor ? "bg-[var(--plataforma-calendula)] text-[var(--plataforma-tinta)]" : "bg-secondary text-secondary-foreground"
              }`}
            >
              {o.nota}
            </span>
          )}
        </label>
      ))}
    </fieldset>
  );
}

export function PrecioPlan({ plan, ciclo }: { plan: Plan; ciclo: Ciclo }) {
  const valor = ciclo === "mensual" ? plan.precio_mensual_cop : plan.precio_anual_cop;
  return (
    <div className="cifras">
      <p className="flex items-baseline gap-1.5">
        <span className="text-4xl font-extrabold tracking-tight text-foreground">{cop(valor)}</span>
        <span className="text-sm text-muted-foreground">/{ciclo === "mensual" ? "mes" : "año"}</span>
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {ciclo === "anual"
          ? `Equivale a ${cop(Math.round(plan.precio_anual_cop / 12))} al mes`
          : `O ${cop(plan.precio_anual_cop)} al año`}
        {" · antes de IVA"}
      </p>
    </div>
  );
}

function Celda({ clave, valor }: { clave: string; valor: unknown }) {
  if (typeof valor === "boolean") {
    return valor ? (
      <span className="inline-flex items-center gap-1.5 text-foreground">
        <Check className="h-4 w-4 text-primary" aria-hidden />
        <span className="sr-only sm:not-sr-only">Incluido</span>
      </span>
    ) : (
      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
        <Minus className="h-4 w-4" aria-hidden />
        <span className="sr-only sm:not-sr-only">No incluido</span>
      </span>
    );
  }
  return <span className="text-foreground">{textoLimite(clave, valor)}</span>;
}

interface Props {
  planes: Plan[];
  ciclo: Ciclo;
  /** Clave del plan cuyo funcionamiento se usa en la prueba gratis. */
  planDePrueba?: string;
}

export default function TablaPlanes({ planes, ciclo, planDePrueba = "profesional" }: Props) {
  return (
    <div>
      <ul className="grid gap-px overflow-hidden rounded-3xl border border-border bg-border md:grid-cols-3">
        {planes.map((plan) => {
          const destacado = plan.clave === planDePrueba;
          return (
            <li key={plan.clave} className={`flex flex-col p-7 ${destacado ? "bg-[var(--plataforma-arena)]" : "bg-card"}`}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xl font-bold text-foreground">{plan.nombre}</h3>
                {destacado && (
                  <span className="rounded-full bg-[var(--plataforma-calendula)] px-2.5 py-1 text-[11px] font-bold text-[var(--plataforma-tinta)]">
                    Es el que pruebas gratis
                  </span>
                )}
              </div>
              {plan.descripcion && <p className="mt-2 min-h-[2.75rem] text-sm text-muted-foreground">{plan.descripcion}</p>}
              <div className="mt-6">
                <PrecioPlan plan={plan} ciclo={ciclo} />
              </div>
              <ul className="mt-6 space-y-2 text-sm">
                {(["max_usuarios", "max_productos", "facturacion_electronica", "dominio_propio"] as const).map((k) => (
                  <li key={k} className="flex items-start gap-2">
                    {plan.limites[k] === false ? (
                      <Minus className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    ) : (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                    )}
                    <span className={plan.limites[k] === false ? "text-muted-foreground" : "text-foreground"}>
                      {resumen(k, plan.limites[k])}
                    </span>
                  </li>
                ))}
              </ul>
              <Link
                to={`/registro-agencia?plan=${encodeURIComponent(plan.clave)}`}
                className={`no-underline mt-8 inline-flex min-h-[44px] items-center justify-center rounded-full px-5 text-sm font-semibold transition-colors ${
                  destacado
                    ? "bg-primary text-primary-foreground hover:bg-[var(--plataforma-laguna-profunda)]"
                    : "border border-[var(--plataforma-tinta)]/25 text-foreground hover:border-primary hover:text-primary"
                }`}
                aria-label={`Empezar la prueba gratis con interés en el plan ${plan.nombre}`}
              >
                Empezar prueba gratis
              </Link>
            </li>
          );
        })}
      </ul>

      <div className="mt-10 overflow-x-auto rounded-2xl border border-border bg-card">
        <table className="cifras w-full min-w-[640px] text-left text-sm">
          <caption className="sr-only">Comparación de planes</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="px-5 py-4 font-semibold text-muted-foreground">
                Qué incluye
              </th>
              {planes.map((p) => (
                <th key={p.clave} scope="col" className="px-5 py-4 font-bold text-foreground">
                  {p.nombre}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FILAS_COMPARACION.map((clave) => (
              <tr key={clave} className="border-b border-border last:border-0">
                <th scope="row" className="px-5 py-3 font-medium text-muted-foreground">
                  {ETIQUETA_FILA[clave] ?? clave}
                </th>
                {planes.map((p) => (
                  <td key={p.clave} className="px-5 py-3">
                    <Celda clave={clave} valor={p.limites[clave]} />
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row" className="px-5 py-3 font-medium text-muted-foreground">
                Comisión por reserva
              </th>
              {planes.map((p) => (
                <td key={p.clave} className="px-5 py-3 font-semibold text-foreground">
                  0 %
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function resumen(clave: string, valor: unknown): string {
  switch (clave) {
    case "max_usuarios":
      return `${textoLimite(clave, valor)} usuarios del panel`;
    case "max_productos":
      return valor === null ? "Productos ilimitados" : `Hasta ${textoLimite(clave, valor)} productos`;
    case "facturacion_electronica":
      return valor ? "Facturación electrónica DIAN" : "Sin facturación electrónica";
    case "dominio_propio":
      return valor ? "Dominio propio" : "Solo subdominio";
    default:
      return `${ETIQUETA_FILA[clave] ?? clave}: ${textoLimite(clave, valor)}`;
  }
}
