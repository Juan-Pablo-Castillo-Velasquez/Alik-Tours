import { Link } from "react-router";
import { TriangleAlert } from "lucide-react";
import MarcoPlataforma from "../components/plataforma/MarcoPlataforma";
import { AvisoVersionLegal } from "../components/AvisoVersionLegal";
import { useSeoMeta } from "../hooks/useSeoMeta";
import { NOMBRE_PLATAFORMA } from "../content/plataforma";
import {
  DPA_PLATAFORMA,
  DPA_PLATAFORMA_VERSION,
  LEGAL_PLATAFORMA_ES_BORRADOR,
  LEGAL_PLATAFORMA_FECHA,
  TERMINOS_PLATAFORMA,
  TERMINOS_PLATAFORMA_VERSION,
  type SeccionLegal,
} from "../content/legalPlataforma";

interface Props {
  titulo: string;
  descripcion: string;
  ruta: string;
  version: string;
  secciones: SeccionLegal[];
  intro: string;
  otro: { ruta: string; texto: string };
}

function DocumentoLegal({ titulo, descripcion, ruta, version, secciones, intro, otro }: Props) {
  useSeoMeta({ title: titulo, description: descripcion, path: ruta, nombreSitio: NOMBRE_PLATAFORMA });
  return (
    <MarcoPlataforma>
      <article className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
        <header>
          <h1 className="titular text-[clamp(2rem,4.5vw,3rem)] text-foreground">{titulo}</h1>
          <p className="cifras mt-3 text-sm text-muted-foreground">
            {NOMBRE_PLATAFORMA} · Versión {version} · {LEGAL_PLATAFORMA_FECHA}
          </p>
          <AvisoVersionLegal />
          {LEGAL_PLATAFORMA_ES_BORRADOR && (
            <p
              role="note"
              className="mt-5 flex items-start gap-3 rounded-2xl border border-[var(--warning)]/40 bg-[color-mix(in_srgb,var(--warning)_9%,white)] px-4 py-3.5 text-sm text-foreground"
            >
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" aria-hidden />
              <span>
                <strong>Borrador: debe revisarlo un abogado antes de publicarse.</strong> Los datos marcados como
                «Pendiente» los completará el equipo legal de la plataforma.
              </span>
            </p>
          )}
          <p className="texto-medida mt-6 leading-relaxed text-muted-foreground">{intro}</p>
        </header>

        <nav aria-label="Contenido" className="mt-10 rounded-2xl border border-border bg-card p-5">
          <h2 className="text-sm font-bold text-foreground">Contenido</h2>
          <ol className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            {secciones.map((s, i) => (
              <li key={s.titulo}>
                <a href={`#clausula-${i + 1}`} className="text-primary">
                  {i + 1}. {s.titulo}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-12 space-y-10">
          {secciones.map((s, i) => (
            <section key={s.titulo} id={`clausula-${i + 1}`} aria-labelledby={`titulo-clausula-${i + 1}`} className="scroll-mt-24">
              <h2 id={`titulo-clausula-${i + 1}`} className="text-xl font-bold text-foreground">
                {i + 1}. {s.titulo}
              </h2>
              {s.parrafos.map((p) => (
                <p key={p.slice(0, 40)} className="texto-medida mt-3 leading-relaxed text-foreground/85">
                  {p}
                </p>
              ))}
            </section>
          ))}
        </div>

        <p className="mt-14 border-t border-border pt-6 text-sm text-muted-foreground">
          Consulta también el <Link to={otro.ruta} className="font-semibold text-primary">{otro.texto}</Link>.
        </p>
      </article>
    </MarcoPlataforma>
  );
}

export function TerminosPlataforma() {
  return (
    <DocumentoLegal
      titulo="Términos del servicio"
      descripcion={`Términos del servicio de ${NOMBRE_PLATAFORMA} para agencias de viajes: planes, prueba gratis, pagos, suspensión, cancelación, datos y responsabilidades.`}
      ruta="/terminos-plataforma"
      version={TERMINOS_PLATAFORMA_VERSION}
      secciones={TERMINOS_PLATAFORMA}
      intro={`Estas son las reglas entre ${NOMBRE_PLATAFORMA} y las agencias de viajes que usan la plataforma. No regulan la relación entre cada agencia y sus viajeros: esa la definen los términos de venta que cada agencia publica en su propio sitio.`}
      otro={{ ruta: "/tratamiento-datos-plataforma", texto: "Acuerdo de tratamiento de datos" }}
    />
  );
}

export function TratamientoDatosPlataforma() {
  return (
    <DocumentoLegal
      titulo="Acuerdo de tratamiento de datos"
      descripcion={`Acuerdo de tratamiento de datos personales entre cada agencia (responsable) y ${NOMBRE_PLATAFORMA} (encargada), conforme a la Ley 1581 de 2012.`}
      ruta="/tratamiento-datos-plataforma"
      version={DPA_PLATAFORMA_VERSION}
      secciones={DPA_PLATAFORMA}
      intro="Tu agencia decide para qué y cómo se usan los datos de sus viajeros: es la responsable. La plataforma los guarda y los procesa por cuenta de tu agencia: es la encargada. Este acuerdo fija las obligaciones de cada una."
      otro={{ ruta: "/terminos-plataforma", texto: "Términos del servicio" }}
    />
  );
}
