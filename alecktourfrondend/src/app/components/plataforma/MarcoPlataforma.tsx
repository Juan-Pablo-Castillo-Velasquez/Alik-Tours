import type { ReactNode } from "react";
import { Link } from "react-router";
import { CORREO_PLATAFORMA, DESCRIPTOR_PLATAFORMA, NOMBRE_PLATAFORMA } from "../../content/plataforma";

/** Símbolo de la plataforma: una ruta que une dos puntos (origen y destino). */
export function SimboloPlataforma({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="9" fill="var(--plataforma-laguna)" />
      <path
        d="M8.5 22.5c3.2 0 4.4-2.4 5.6-5.2 1.3-3 2.6-5.8 6.4-5.8h3"
        fill="none"
        stroke="var(--plataforma-papel)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="8.5" cy="22.5" r="2.4" fill="var(--plataforma-calendula)" />
      <circle cx="23.5" cy="11.5" r="2.4" fill="var(--plataforma-papel)" />
    </svg>
  );
}

export function LogoPlataforma({ claro = false }: { claro?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <SimboloPlataforma />
      <span className="flex flex-col leading-none">
        <span className={`text-lg font-extrabold tracking-tight ${claro ? "text-white" : "text-foreground"}`}>
          {NOMBRE_PLATAFORMA}
        </span>
        <span className={`mt-1 text-[11px] font-medium ${claro ? "text-white/75" : "text-muted-foreground"}`}>
          para agencias
        </span>
      </span>
    </span>
  );
}

interface CabeceraProps {
  /** Enlaces de la página de venta (anclas). En las demás páginas no van. */
  enlaces?: { href: string; texto: string }[];
  /** Oculta el botón de prueba (dentro del propio registro). */
  sinLlamado?: boolean;
}

export function CabeceraPlataforma({ enlaces = [], sinLlamado = false }: CabeceraProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-[color-mix(in_srgb,var(--plataforma-papel)_92%,transparent)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/para-agencias" className="no-underline" aria-label={`${NOMBRE_PLATAFORMA} para agencias, inicio`}>
          <LogoPlataforma />
        </Link>
        {enlaces.length > 0 && (
          <nav aria-label="Secciones" className="hidden md:block">
            <ul className="flex items-center gap-7 text-sm font-medium text-muted-foreground">
              {enlaces.map((e) => (
                <li key={e.href}>
                  <a href={e.href} className="no-underline transition-colors hover:text-foreground">
                    {e.texto}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {!sinLlamado && (
          <Link
            to="/registro-agencia"
            className="no-underline inline-flex min-h-[40px] items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-[var(--plataforma-laguna-profunda)]"
          >
            Prueba gratis
          </Link>
        )}
      </div>
    </header>
  );
}

export function PiePlataforma() {
  const anio = new Date().getFullYear();
  return (
    <footer className="banda-oscura bg-[var(--plataforma-tinta)] text-white/80">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <LogoPlataforma claro />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/70">
            {DESCRIPTOR_PLATAFORMA} en Colombia: sitio, reservas, pagos y facturación electrónica en un solo panel.
          </p>
        </div>
        <nav aria-label="Legal de la plataforma">
          <p className="text-sm font-semibold text-white">Legal</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link to="/terminos-plataforma" className="text-white/75 hover:text-white">
                Términos del servicio
              </Link>
            </li>
            <li>
              <Link to="/tratamiento-datos-plataforma" className="text-white/75 hover:text-white">
                Acuerdo de tratamiento de datos
              </Link>
            </li>
          </ul>
        </nav>
        <div>
          <p className="text-sm font-semibold text-white">Empieza</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link to="/registro-agencia" className="text-white/75 hover:text-white">
                Crear mi agencia
              </Link>
            </li>
            <li>
              <Link to="/para-agencias#planes" className="text-white/75 hover:text-white">
                Planes y precios
              </Link>
            </li>
            {CORREO_PLATAFORMA && (
              <li>
                <a href={`mailto:${CORREO_PLATAFORMA}`} className="text-white/75 hover:text-white">
                  {CORREO_PLATAFORMA}
                </a>
              </li>
            )}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-white/60 sm:px-6">
          © {anio} {NOMBRE_PLATAFORMA}. Precios en pesos colombianos, antes de IVA.
        </p>
      </div>
    </footer>
  );
}

/** Contenedor de las páginas de la plataforma: tema propio, cabecera y pie. */
export default function MarcoPlataforma({ children, cabecera }: { children: ReactNode; cabecera?: CabeceraProps }) {
  return (
    <div className="tema-plataforma flex min-h-screen flex-col">
      <CabeceraPlataforma {...cabecera} />
      <main id="contenido-principal" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      <PiePlataforma />
    </div>
  );
}
