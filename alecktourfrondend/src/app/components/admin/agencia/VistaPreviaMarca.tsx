import { useEffect, useState, type CSSProperties } from "react";
import { Facebook, Instagram, Music2, Search, Youtube } from "lucide-react";
import { resolverUrlImagen } from "../../../context/sitioIdentidad";
import type { SitioFormData } from "../../../services/sitio.service";
import { esUrlSegura } from "../../../utils/contenidoSeguro";
import {
  COLOR_PRIMARIO_BASE,
  COLOR_SECUNDARIO_BASE,
  ESQUINAS,
  HEX,
  TIPOGRAFIAS,
  primarioLegible,
  textoSobre,
} from "../../../utils/marcaAgencia";

// Vista previa en vivo de "Mi agencia": refleja el formulario ANTES de
// guardar. Los colores, la letra y las esquinas se pasan como variables CSS
// al contenedor (fonts.css pinta todo con var(--font-sitio)), así que la
// muestra usa exactamente los mismos tokens que el sitio real.

const ICONOS = { instagram_url: Instagram, facebook_url: Facebook, tiktok_url: Music2, youtube_url: Youtube } as const;

function Logo({ url, nombre, tam, fondo }: { url: string; nombre: string; tam: number; fondo?: string }) {
  const [roto, setRoto] = useState(false);
  useEffect(() => setRoto(false), [url]);
  if (url && esUrlSegura(url) && !roto) {
    return (
      <img
        src={resolverUrlImagen(url)}
        alt=""
        onError={() => setRoto(true)}
        className="shrink-0 rounded-full object-contain"
        style={{ width: tam, height: tam, background: fondo }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground"
      style={{ width: tam, height: tam, fontSize: Math.round(tam * 0.45) }}
    >
      {nombre.charAt(0).toUpperCase()}
    </span>
  );
}

export function dominioMostrado(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export default function VistaPreviaMarca({ form, urlSitio }: { form: SitioFormData; urlSitio: string }) {
  const nombre = form.nombre_comercial.trim() || "Nombre de la agencia";
  const primario = HEX.test(form.color_primario) ? form.color_primario : COLOR_PRIMARIO_BASE;
  const secundario = HEX.test(form.color_secundario) ? form.color_secundario : COLOR_SECUNDARIO_BASE;
  const pc = primarioLegible(primario);
  const tipo = TIPOGRAFIAS.find((t) => t.id === form.tipografia) ?? TIPOGRAFIAS[0];
  const radio = (ESQUINAS.find((e) => e.id === form.esquinas) ?? ESQUINAS[0]).radio;
  const descripcion = form.descripcion.trim() || form.eslogan.trim() || "Escribe una descripción corta para que aparezca aquí.";
  const dominio = dominioMostrado(urlSitio);
  const redes = (Object.keys(ICONOS) as (keyof typeof ICONOS)[]).filter((k) => form[k].trim());
  const vars = {
    "--primary": pc,
    "--primary-foreground": "#ffffff",
    "--gold": secundario,
    "--gold-foreground": textoSobre(secundario),
    "--font-sitio": tipo.pila,
    "--radius": radio,
  } as CSSProperties;
  const favicon = form.favicon_url.trim() || form.logo_url.trim();

  return (
    <div className="space-y-4" style={vars} data-testid="vista-previa-marca">
      <section aria-labelledby="vp-sitio">
        <h3 id="vp-sitio" className="mb-2 text-xs font-semibold text-muted-foreground">Tu sitio</h3>
        <div className="overflow-hidden rounded-xl border border-border bg-background shadow-sm">
          {/* Pestaña del navegador con favicon */}
          <div className="flex items-end gap-2 bg-muted px-2 pt-2">
            <div className="flex min-w-0 max-w-[75%] items-center gap-2 rounded-t-lg bg-background px-3 py-1.5">
              {favicon && esUrlSegura(favicon) ? (
                <img src={resolverUrlImagen(favicon)} alt="" className="h-4 w-4 shrink-0 rounded-sm object-contain" />
              ) : (
                <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm bg-primary text-[9px] font-bold text-primary-foreground">
                  {nombre.charAt(0).toUpperCase()}
                </span>
              )}
              <span className="truncate text-[11px] text-foreground" data-testid="vp-titulo-pestana">{`Inicio | ${nombre}`}</span>
            </div>
          </div>
          {/* Barra de navegación */}
          <div className="flex items-center gap-2.5 border-b border-border bg-background px-3 py-2.5">
            <Logo url={form.logo_url} nombre={nombre} tam={30} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-extrabold leading-tight text-primary" data-testid="vp-nombre">{nombre}</p>
              {form.eslogan.trim() && <p className="truncate text-[10px] text-muted-foreground">{form.eslogan}</p>}
            </div>
            <span className="rounded-[var(--radius)] bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground" data-testid="vp-boton">
              Reservar
            </span>
          </div>
          {/* Portada mínima */}
          <div className="space-y-2 bg-primary/5 px-3 py-4">
            <p className="text-base font-extrabold leading-snug text-foreground text-balance">Tu próximo viaje empieza aquí</p>
            <div className="flex flex-wrap gap-1.5">
              <span className="rounded-[var(--radius)] bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground">Ver paquetes</span>
              <span className="rounded-[var(--radius)] px-2.5 py-1 text-[11px] font-semibold" style={{ background: "var(--gold)", color: "var(--gold-foreground)" }}>
                Ofertas
              </span>
            </div>
          </div>
          {/* Pie de página */}
          <div className="footer-brand space-y-1.5 px-3 py-3 text-[11px]" style={{ color: "rgba(243,228,232,0.8)" }}>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-white p-0.5">
                <Logo url={form.logo_url} nombre={nombre} tam={18} />
              </span>
              <span className="font-bold text-white">{nombre}</span>
            </div>
            {form.descripcion.trim() && <p className="line-clamp-2">{form.descripcion}</p>}
            {(form.direccion.trim() || form.ciudad.trim()) && <p>{[form.direccion, form.ciudad].map((x) => x.trim()).filter(Boolean).join(", ")}</p>}
            {form.horario.trim() && <p>{form.horario}</p>}
            {redes.length > 0 && (
              <ul className="flex gap-2 pt-0.5" aria-label="Redes sociales">
                {redes.map((k) => {
                  const Icono = ICONOS[k];
                  return (
                    <li key={k}>
                      <Icono className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                    </li>
                  );
                })}
              </ul>
            )}
            <p>{`© ${new Date().getFullYear()} ${nombre}.${form.rnt.trim() ? ` RNT ${form.rnt.trim()}` : ""}`}</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="vp-compartir">
        <h3 id="vp-compartir" className="mb-2 text-xs font-semibold text-muted-foreground">Al compartir en WhatsApp</h3>
        <div className="rounded-xl bg-[#e7f6e3] p-2 dark:bg-[#1f2c24]">
          <div className="ml-auto max-w-[92%] overflow-hidden rounded-lg bg-[#d9fdd3] text-[#111b21] shadow-sm dark:bg-[#005c4b] dark:text-[#e9edef]">
            <div className="flex gap-2 bg-black/5 p-2">
              <Logo url={form.logo_url} nombre={nombre} tam={44} fondo="#fff" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">{nombre}</p>
                <p className="line-clamp-2 text-[11px] opacity-80" data-testid="vp-descripcion">{descripcion}</p>
                <p className="truncate text-[10px] opacity-70">{dominio}</p>
              </div>
            </div>
            <p className="px-2 py-1.5 text-[11px] break-all">{urlSitio}</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="vp-google">
        <h3 id="vp-google" className="mb-2 text-xs font-semibold text-muted-foreground">En Google</h3>
        <div className="rounded-xl border border-border bg-white p-3 text-[#202124]">
          <div className="mb-1 flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-[#f1f3f4]">
              {favicon && esUrlSegura(favicon) ? (
                <img src={resolverUrlImagen(favicon)} alt="" className="h-4 w-4 object-contain" />
              ) : (
                <Search className="h-3 w-3 text-[#5f6368]" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-xs">{nombre}</p>
              <p className="truncate text-[11px] text-[#4d5156]">{dominio}</p>
            </div>
          </div>
          <p className="truncate text-base text-[#1a0dab]">{`${nombre}${form.eslogan.trim() ? ` · ${form.eslogan.trim()}` : ""}`}</p>
          <p className="line-clamp-2 text-xs text-[#4d5156]">{descripcion}</p>
        </div>
      </section>
    </div>
  );
}
