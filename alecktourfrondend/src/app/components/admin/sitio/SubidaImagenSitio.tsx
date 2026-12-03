import { useEffect, useId, useRef, useState } from "react";
import { ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { resolverUrlImagen } from "../../../context/sitioIdentidad";
import { sitioService, type ImagenSitio, type Sitio } from "../../../services/sitio.service";
import { confirmar } from "../../../utils/confirmar";

// Mismos límites que valida el backend (sitio_route.py): el aviso llega antes
// de subir, pero quien decide es el servidor (revisa el contenido real).
export const TIPOS_IMAGEN_SITIO = ["image/png", "image/jpeg", "image/webp"];
export const MAX_BYTES_IMAGEN_SITIO = 1024 * 1024;

/** Mensaje de error si el archivo no sirve, o null si se puede subir. */
export function validarImagenSitio(archivo: File): string | null {
  if (archivo.type === "image/svg+xml" || /\.svg$/i.test(archivo.name)) {
    return "SVG no se admite por seguridad: usa PNG, JPG o WebP.";
  }
  if (!TIPOS_IMAGEN_SITIO.includes(archivo.type)) return "Sube una imagen PNG, JPG o WebP.";
  if (archivo.size > MAX_BYTES_IMAGEN_SITIO) return "La imagen no puede pesar más de 1 MB.";
  return null;
}

interface Props {
  tipo: ImagenSitio;
  etiqueta: string;
  ayuda: string;
  /** URL guardada ahora (logo_url o favicon_url). */
  url: string;
  /** Identidad devuelta por el servidor tras subir o quitar. */
  onCambio: (sitio: Sitio) => void;
}

/** Subir, reemplazar o quitar el logo o el favicon, con vista previa. */
export default function SubidaImagenSitio({ tipo, etiqueta, ayuda, url, onCambio }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState<"subiendo" | "quitando" | null>(null);
  const [error, setError] = useState("");
  const [rota, setRota] = useState(false);
  useEffect(() => setRota(false), [url]);

  async function subir(archivo: File | undefined) {
    if (!archivo) return;
    const problema = validarImagenSitio(archivo);
    setError(problema ?? "");
    if (problema) return;
    setOcupado("subiendo");
    try {
      onCambio(await sitioService.subirImagen(tipo, archivo));
      toast.success(`${etiqueta} actualizado`);
    } catch (e) {
      setError((e as Error).message || "No se pudo subir la imagen");
    } finally {
      setOcupado(null);
      if (input.current) input.current.value = "";
    }
  }

  async function quitar() {
    const ok = await confirmar({
      titulo: `¿Quitar el ${etiqueta.toLowerCase()}?`,
      mensaje: tipo === "logo" ? "El sitio mostrará la inicial del nombre comercial." : "La pestaña mostrará el ícono por defecto.",
      confirmar: "Quitar",
      peligro: true,
    });
    if (!ok) return;
    setOcupado("quitando");
    setError("");
    try {
      onCambio(await sitioService.quitarImagen(tipo));
      toast.success(`${etiqueta} quitado`);
    } catch (e) {
      setError((e as Error).message || "No se pudo quitar la imagen");
    } finally {
      setOcupado(null);
    }
  }

  const hayImagen = !!url && !rota;
  return (
    <div className="md:col-span-2" role="group" aria-labelledby={`${id}-titulo`}>
      <p id={`${id}-titulo`} className="mb-1.5 text-sm font-medium text-foreground">{etiqueta}</p>
      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-border p-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted">
          {hayImagen ? (
            <img
              src={resolverUrlImagen(url)}
              alt={`Vista previa del ${etiqueta.toLowerCase()}`}
              className="h-full w-full object-contain"
              onError={() => setRota(true)}
            />
          ) : (
            <ImagePlus className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            id={`${id}-archivo`}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            aria-describedby={`${id}-ayuda${error ? ` ${id}-error` : ""}`}
            onChange={(e) => subir(e.target.files?.[0])}
            disabled={ocupado !== null}
          />
          <label
            htmlFor={`${id}-archivo`}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-muted focus-within:ring-2 focus-within:ring-primary/40 ${ocupado ? "pointer-events-none opacity-50" : ""}`}
          >
            {ocupado === "subiendo" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : url ? (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {ocupado === "subiendo" ? "Subiendo…" : url ? "Reemplazar" : "Subir imagen"}
          </label>
          {url && (
            <button
              type="button"
              onClick={quitar}
              disabled={ocupado !== null}
              className="inline-flex items-center gap-1.5 rounded-xl border border-destructive/40 px-3 py-2 text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-50"
            >
              {ocupado === "quitando" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
              Quitar
            </button>
          )}
        </div>
        <p id={`${id}-ayuda`} className="basis-full text-xs text-muted-foreground">{ayuda}</p>
        {rota && <p className="basis-full text-xs text-destructive">No se pudo cargar la imagen guardada.</p>}
        {error && (
          <p id={`${id}-error`} role="alert" className="basis-full text-xs text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
