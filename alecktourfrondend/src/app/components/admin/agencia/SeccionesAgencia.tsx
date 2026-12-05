import { useEffect, useState } from "react";
import {
  Check, Clock, Copy, ExternalLink, Facebook, Globe, Instagram, Lock, Mail, MapPin, Music2, Phone, TriangleAlert, Youtube,
} from "lucide-react";
import { toast } from "sonner";
import type { DireccionWeb, Sitio } from "../../../services/sitio.service";
import { sitioService } from "../../../services/sitio.service";
import { calcularDv, limpiarNit } from "../../../utils/nit";
import {
  AA, COLOR_PRIMARIO_BASE, COLOR_SECUNDARIO_BASE, ESQUINAS, HEX, PALETAS, TIPOGRAFIAS,
  cargarTipografia, contraste, primarioLegible, textoSobre,
} from "../../../utils/marcaAgencia";
import { esMapaValido } from "../../sitio/insercionesSeguras";
import type { Module } from "../types";
import { inputCls } from "../types";
import { btnPrimario, btnSecundario } from "../sitio/estilosPanel";
import SubidaImagenSitio from "../sitio/SubidaImagenSitio";
import { CampoTexto, Grupo, MensajeCampo, type PropsSeccion } from "./CamposAgencia";
import { partesNit, REDES } from "./formularioAgencia";

const ic = "h-4 w-4";

// ─── Marca ─────────────────────────────────────────────────────────────────

export function SeccionMarca(p: PropsSeccion & { onImagen: (s: Sitio) => void }) {
  return (
    <>
      <Grupo titulo="Nombre y mensaje" descripcion="Así te presentas en el menú, el pie de página, las pestañas del navegador y cuando alguien comparte tu sitio.">
        <CampoTexto {...p} clave="nombre_comercial" etiqueta="Nombre comercial" obligatorio contador autoComplete="organization" ayuda="El que reconocen tus clientes, no la razón social." />
        <CampoTexto {...p} clave="eslogan" etiqueta="Eslogan" contador placeholder="Ejemplo: Viajes a tu medida desde 2010" />
        <CampoTexto {...p} clave="descripcion" etiqueta="Descripción corta" area contador ayuda="Una o dos frases. Aparece en Google, al compartir por WhatsApp y en el pie de página." />
      </Grupo>
      <Grupo titulo="Logo e ícono" descripcion="PNG, JPG o WebP de hasta 1 MB. Se guardan al subirlos.">
        <div className="grid gap-4 md:grid-cols-2">
          <SubidaImagenSitio tipo="logo" etiqueta="Logo" ayuda="Cuadrado, idealmente 512 × 512 px, con fondo transparente o blanco." url={p.form.logo_url} onCambio={p.onImagen} />
          <SubidaImagenSitio tipo="logo_oscuro" etiqueta="Logo para fondo oscuro" ayuda="Opcional: una versión clara del logo para el modo oscuro." url={p.form.logo_oscuro_url} onCambio={p.onImagen} />
          <SubidaImagenSitio tipo="favicon" etiqueta="Ícono de pestaña (favicon)" ayuda="Cuadrado y simple (se ve a 16 px). Sin uno propio se usa el logo." url={p.form.favicon_url} onCambio={p.onImagen} />
        </div>
      </Grupo>
    </>
  );
}

// ─── Colores y estilo ──────────────────────────────────────────────────────

function Ratio({ valor }: { valor: number }) {
  const ok = valor >= AA;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${ok ? "bg-success/15 text-success" : "bg-warning/20 text-foreground"}`}>
      {ok ? <Check className="h-3 w-3" aria-hidden="true" /> : <TriangleAlert className="h-3 w-3" aria-hidden="true" />}
      {valor.toFixed(1)}:1 {ok ? "AA" : "bajo AA"}
    </span>
  );
}

function SelectorColor({ clave, etiqueta, base, p }: { clave: "color_primario" | "color_secundario"; etiqueta: string; base: string; p: PropsSeccion }) {
  const valor = p.form[clave];
  const efectivo = HEX.test(valor) ? valor : base;
  const id = `ma-${clave}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-foreground">{etiqueta}</label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={`${etiqueta}: selector`}
          value={efectivo}
          onChange={(e) => p.cambiar(clave, e.target.value)}
          className="h-11 w-14 shrink-0 cursor-pointer rounded-xl border border-border bg-card p-1"
        />
        <input
          id={id}
          value={valor}
          placeholder={base}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => p.cambiar(clave, e.target.value.trim())}
          onBlur={() => p.tocar(clave)}
          aria-invalid={p.errores[clave] ? true : undefined}
          aria-describedby={p.errores[clave] ? `${id}-msj` : undefined}
          className={`${inputCls} font-mono uppercase tabular-nums`}
        />
      </div>
      <MensajeCampo id={`${id}-msj`} error={p.errores[clave]} />
    </div>
  );
}

export function SeccionEstilo(p: PropsSeccion) {
  useEffect(() => TIPOGRAFIAS.forEach((t) => cargarTipografia(t.id)), []);
  const primario = HEX.test(p.form.color_primario) ? p.form.color_primario : COLOR_PRIMARIO_BASE;
  const secundario = HEX.test(p.form.color_secundario) ? p.form.color_secundario : COLOR_SECUNDARIO_BASE;
  const ratioPrimario = contraste(primario, "#ffffff");
  const ajustado = primarioLegible(primario);
  const textoSec = textoSobre(secundario);
  const ratioSecundario = contraste(secundario, textoSec);
  const tipografia = p.form.tipografia || "jakarta";
  const esquinas = p.form.esquinas || "redondeadas";

  return (
    <>
      <Grupo titulo="Colores de la marca" descripcion="El principal pinta botones, enlaces y la barra superior; el secundario, los detalles y las etiquetas de oferta.">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectorColor clave="color_primario" etiqueta="Color principal" base={COLOR_PRIMARIO_BASE} p={p} />
          <SelectorColor clave="color_secundario" etiqueta="Color secundario" base={COLOR_SECUNDARIO_BASE} p={p} />
        </div>

        <div className="rounded-xl border border-border bg-muted/40 p-4" aria-live="polite" data-testid="contraste">
          <p className="mb-3 text-sm font-semibold text-foreground">Legibilidad (WCAG AA)</p>
          <ul className="space-y-2.5 text-sm">
            <li className="flex flex-wrap items-center gap-2">
              <span className="rounded-md px-2 py-1 text-xs font-semibold text-white" style={{ background: primario }}>Aa</span>
              <span className="text-foreground">Texto blanco sobre el principal</span>
              <Ratio valor={ratioPrimario} />
            </li>
            <li className="flex flex-wrap items-center gap-2">
              <span className="rounded-md px-2 py-1 text-xs font-semibold" style={{ background: secundario, color: textoSec }}>Aa</span>
              <span className="text-foreground">Texto sobre el secundario</span>
              <Ratio valor={ratioSecundario} />
            </li>
          </ul>
          {ratioPrimario < AA && (
            <p role="status" className="mt-3 flex items-start gap-2 rounded-lg bg-warning/15 p-2.5 text-xs text-foreground">
              <TriangleAlert className="mt-px h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Este color es muy claro para llevar texto blanco encima. En el sitio lo oscureceremos un poco a{" "}
                <span className="inline-flex items-center gap-1 font-mono font-semibold">
                  <span className="inline-block h-3 w-3 rounded-sm border border-border" style={{ background: ajustado }} aria-hidden="true" />
                  {ajustado.toUpperCase()}
                </span>{" "}
                para que se lea bien. Si prefieres decidir tú, elige un tono más oscuro.
              </span>
            </p>
          )}
        </div>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-foreground">Paletas sugeridas</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PALETAS.map((pal) => {
              const activa = primario.toLowerCase() === pal.primario && secundario.toLowerCase() === pal.secundario;
              return (
                <button
                  key={pal.nombre}
                  type="button"
                  aria-pressed={activa}
                  onClick={() => {
                    p.cambiar("color_primario", pal.primario);
                    p.cambiar("color_secundario", pal.secundario);
                  }}
                  className={`flex items-center gap-2 rounded-xl border p-2 text-left text-xs font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${activa ? "border-primary bg-primary/5" : "border-border"}`}
                >
                  <span className="flex shrink-0 overflow-hidden rounded-md" aria-hidden="true">
                    <span className="h-7 w-5" style={{ background: pal.primario }} />
                    <span className="h-7 w-3" style={{ background: pal.secundario }} />
                  </span>
                  <span className="leading-tight text-foreground">{pal.nombre}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      </Grupo>

      <Grupo titulo="Tipografía" descripcion="Una sola letra para títulos y textos, en todo el sitio y el panel.">
        <div role="radiogroup" aria-label="Tipografía" className="grid gap-2 sm:grid-cols-2">
          {TIPOGRAFIAS.map((t) => {
            const activa = tipografia === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={activa}
                onClick={() => p.cambiar("tipografia", t.id === "jakarta" ? "" : t.id)}
                style={{ "--font-sitio": t.pila } as React.CSSProperties}
                className={`rounded-xl border p-3 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${activa ? "border-primary bg-primary/5" : "border-border"}`}
              >
                <span className="block text-2xl font-bold leading-none text-foreground">Aa Viaja</span>
                <span className="mt-2 block text-sm font-semibold text-foreground">{t.nombre}</span>
                <span className="block text-xs text-muted-foreground">{t.descripcion}</span>
              </button>
            );
          })}
        </div>
      </Grupo>

      <Grupo titulo="Esquinas" descripcion="Cómo se ven botones, tarjetas y campos.">
        <div role="radiogroup" aria-label="Estilo de esquinas" className="grid grid-cols-3 gap-2">
          {ESQUINAS.map((e) => {
            const activa = esquinas === e.id;
            return (
              <button
                key={e.id}
                type="button"
                role="radio"
                aria-checked={activa}
                onClick={() => p.cambiar("esquinas", e.id === "redondeadas" ? "" : e.id)}
                className={`flex flex-col items-center gap-2 rounded-xl border p-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${activa ? "border-primary bg-primary/5" : "border-border"}`}
              >
                <span aria-hidden="true" className="h-8 w-14 border-2 border-primary bg-primary/15" style={{ borderRadius: e.radio }} />
                {e.nombre}
              </button>
            );
          })}
        </div>
      </Grupo>
    </>
  );
}

// ─── Contacto y ubicación ──────────────────────────────────────────────────

export function SeccionContacto(p: PropsSeccion) {
  const mapa = p.form.mapa_url.trim();
  return (
    <>
      <Grupo titulo="Cómo te contactan" descripcion="Se usan en el pie de página, la página de contacto y los botones de WhatsApp.">
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoTexto {...p} clave="whatsapp" etiqueta="WhatsApp" tipo="tel" autoComplete="tel" placeholder="+57 300 000 0000" icono={<Phone className={ic} />} ayuda="Con indicativo del país." />
          <CampoTexto {...p} clave="telefono" etiqueta="Teléfono fijo u otro" tipo="tel" autoComplete="tel" icono={<Phone className={ic} />} />
          <CampoTexto {...p} clave="email_contacto" etiqueta="Correo de contacto" tipo="email" autoComplete="email" placeholder="hola@tuagencia.com" icono={<Mail className={ic} />} className="sm:col-span-2" />
        </div>
      </Grupo>
      <Grupo titulo="Dónde estás">
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoTexto {...p} clave="direccion" etiqueta="Dirección" autoComplete="street-address" icono={<MapPin className={ic} />} className="sm:col-span-2" />
          <CampoTexto {...p} clave="ciudad" etiqueta="Ciudad" autoComplete="address-level2" />
          <CampoTexto {...p} clave="horario" etiqueta="Horario de atención" icono={<Clock className={ic} />} placeholder="Lun a vie 8:00–18:00 · Sáb 9:00–13:00" />
          <CampoTexto
            {...p}
            clave="mapa_url"
            etiqueta="Mapa (opcional)"
            tipo="url"
            className="sm:col-span-2"
            ayuda="En Google Maps: Compartir › Insertar un mapa › copia solo la dirección que está dentro de src=&quot;…&quot;."
          />
        </div>
        {mapa && esMapaValido(mapa) && (
          <iframe
            title="Vista previa del mapa"
            src={mapa}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            sandbox="allow-scripts allow-same-origin allow-popups"
            className="h-48 w-full rounded-xl border border-border"
          />
        )}
      </Grupo>
    </>
  );
}

// ─── Datos legales ─────────────────────────────────────────────────────────

export function SeccionLegal(p: PropsSeccion) {
  const { numero, dv } = partesNit(p.form.nit);
  const esperado = limpiarNit(numero).length >= 5 ? calcularDv(numero) : null;
  const error = p.errores.nit;
  const unir = (n: string, d: string) => p.cambiar("nit", d.trim() ? `${n}-${d.trim()}` : n);
  return (
    <Grupo titulo="Datos legales" descripcion="Se muestran en términos, privacidad, facturas y comprobantes. Si faltan, esas páginas muestran «Pendiente» en vez de inventarlos.">
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoTexto {...p} clave="razon_social" etiqueta="Razón social" contador className="sm:col-span-2" placeholder="Ejemplo: Viajes del Caribe S.A.S." />
        <div className="sm:col-span-2">
          <span id="ma-nit-etq" className="mb-1 block text-sm font-medium text-foreground">NIT y dígito de verificación</span>
          <div className="flex items-center gap-2" role="group" aria-labelledby="ma-nit-etq">
            <input
              id="ma-nit"
              aria-label="NIT sin dígito de verificación"
              inputMode="numeric"
              value={numero}
              placeholder="900123456"
              onChange={(e) => unir(e.target.value, dv)}
              onBlur={() => p.tocar("nit")}
              aria-invalid={error ? true : undefined}
              aria-describedby="ma-nit-msj"
              className={`${inputCls} tabular-nums ${error ? "!border-destructive" : ""}`}
            />
            <span aria-hidden="true" className="text-muted-foreground">–</span>
            <input
              id="ma-nit-dv"
              aria-label="Dígito de verificación"
              inputMode="numeric"
              maxLength={1}
              value={dv}
              placeholder="DV"
              onChange={(e) => unir(numero, e.target.value)}
              onBlur={() => p.tocar("nit")}
              aria-invalid={error ? true : undefined}
              aria-describedby="ma-nit-msj"
              className={`${inputCls} w-16 shrink-0 text-center tabular-nums ${error ? "!border-destructive" : ""}`}
            />
          </div>
          <MensajeCampo
            id="ma-nit-msj"
            error={error}
            ayuda={esperado !== null ? (dv ? (Number(dv) === esperado ? "Dígito de verificación correcto." : undefined) : `Para este NIT el dígito de verificación es ${esperado}.`) : "Lo calculamos por ti al escribir el número."}
          />
          {esperado !== null && String(esperado) !== dv.trim() && (
            <button type="button" className="mt-1.5 text-xs font-semibold text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50" onClick={() => unir(numero, String(esperado))}>
              Usar {esperado} como dígito de verificación
            </button>
          )}
        </div>
        <CampoTexto {...p} clave="rnt" etiqueta="Registro Nacional de Turismo (RNT)" tipo="text" placeholder="123456" ayuda="Obligatorio para agencias en Colombia." />
        <CampoTexto {...p} clave="representante_legal" etiqueta="Representante legal" autoComplete="name" />
      </div>
    </Grupo>
  );
}

// ─── Redes sociales ────────────────────────────────────────────────────────

const ICONO_RED = { instagram_url: Instagram, facebook_url: Facebook, tiktok_url: Music2, youtube_url: Youtube } as const;

export function SeccionRedes(p: PropsSeccion) {
  return (
    <Grupo titulo="Redes sociales" descripcion="Pega el enlace completo de tu perfil. Solo se muestran las que llenes.">
      <div className="space-y-4">
        {REDES.map((r) => {
          const Icono = ICONO_RED[r.clave];
          const lleno = p.form[r.clave].trim() && !p.errores[r.clave];
          return (
            <div key={r.clave} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className={`mt-6 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${lleno ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted text-muted-foreground"}`}
              >
                <Icono className="h-5 w-5" />
              </span>
              <CampoTexto {...p} clave={r.clave} etiqueta={r.nombre} tipo="url" placeholder={r.ejemplo} className="min-w-0 flex-1" />
            </div>
          );
        })}
      </div>
    </Grupo>
  );
}

// ─── Dirección web ─────────────────────────────────────────────────────────

export function SeccionDireccion({ onIr }: { onIr?: (m: Module) => void }) {
  const [dir, setDir] = useState<DireccionWeb | null>(null);
  const [error, setError] = useState("");
  const [dominio, setDominio] = useState("");
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    sitioService
      .direccion()
      .then((d) => {
        setDir(d);
        setDominio(d.dominio_personalizado ?? "");
      })
      .catch((e) => setError((e as Error).message || "No se pudo cargar la dirección web."));
  }, []);

  async function copiar(texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Dirección copiada");
    } catch {
      toast.error("No se pudo copiar: selecciona el texto y cópialo.");
    }
  }

  async function conectar() {
    setGuardando(true);
    try {
      await sitioService.cambiarDominio(dominio.trim());
      setDir(await sitioService.direccion());
      toast.success(dominio.trim() ? "Dominio guardado. Falta apuntar el DNS." : "Dominio propio quitado");
    } catch (e) {
      toast.error((e as Error).message || "No se pudo guardar el dominio");
    } finally {
      setGuardando(false);
    }
  }

  if (error) return <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>;
  if (!dir) return <p className="text-sm text-muted-foreground" aria-live="polite">Cargando dirección web…</p>;

  return (
    <>
      <Grupo titulo="Tu dirección actual" descripcion="Es la que compartes con tus clientes.">
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/40 p-3">
          <Globe className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-all font-mono text-sm text-foreground" data-testid="url-sitio">{dir.url_sitio}</span>
          <button type="button" className={btnSecundario} onClick={() => copiar(dir.url_sitio)}>
            <Copy className="h-4 w-4" aria-hidden="true" /> Copiar
          </button>
          <a href={dir.url_sitio} target="_blank" rel="noopener noreferrer" className={btnSecundario}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> Abrir<span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Identificador (slug)</dt>
            <dd className="font-mono text-foreground">{dir.slug}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Subdominio</dt>
            <dd className="font-mono text-foreground">{dir.subdominio ?? "No configurado en esta instalación"}</dd>
          </div>
        </dl>
        <p className="text-xs text-muted-foreground">El subdominio no se cambia desde aquí para no romper los enlaces que ya compartiste. Si lo necesitas, escríbenos.</p>
      </Grupo>

      <Grupo titulo="Dominio propio" descripcion="Usa tu propia dirección, por ejemplo reservas.tuagencia.com.">
        {dir.permite_dominio_propio ? (
          <div className="space-y-3">
            <div>
              <label htmlFor="ma-dominio" className="mb-1 block text-sm font-medium text-foreground">Dominio</label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input id="ma-dominio" className={`${inputCls} font-mono`} value={dominio} placeholder="reservas.tuagencia.com" onChange={(e) => setDominio(e.target.value)} spellCheck={false} />
                <button type="button" className={btnPrimario} onClick={conectar} disabled={guardando || dominio.trim() === (dir.dominio_personalizado ?? "")}>
                  {dominio.trim() ? "Conectar dominio" : "Quitar dominio"}
                </button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Después crea en tu proveedor de dominio un registro <span className="font-mono">CNAME</span> que apunte a{" "}
              <span className="font-mono">{dir.subdominio ?? "la dirección que te indique soporte"}</span>. Puede tardar unas horas en activarse.
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-border p-4">
            <Lock className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <p className="min-w-0 flex-1 text-sm text-foreground">
              Tu plan{dir.plan ? ` (${dir.plan})` : ""} no incluye dominio propio.{" "}
              <span className="text-muted-foreground">{dir.dominio_personalizado ? `Dominio actual: ${dir.dominio_personalizado}.` : ""}</span>
            </p>
            {onIr && (
              <button type="button" className={btnSecundario} onClick={() => onIr("suscripcion")}>
                Ver planes en Mi plan
              </button>
            )}
          </div>
        )}
      </Grupo>
    </>
  );
}
