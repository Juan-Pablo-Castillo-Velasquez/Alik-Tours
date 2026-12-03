import { useEffect, useId, useRef, useState } from "react";
import { Check, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { resolverUrlImagen } from "../../../context/sitioIdentidad";
import { medioService, type Medio } from "../../../services/sitio.service";
import { confirmar } from "../../../utils/confirmar";
import { tieneHtml } from "../../../utils/contenidoSeguro";
import { inputCls } from "../types";
import { btnIcono, btnSecundario } from "./estilosPanel";
import { TIPOS_MEDIO, validarArchivoMedio } from "./reglasMedios";

// Biblioteca de medios del constructor: imágenes subidas para las secciones.
const tamano = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

interface Props {
  /** Con onElegir la biblioteca sirve para escoger una imagen. */
  onElegir?: (medio: Medio) => void;
  seleccionada?: string;
}

export default function BibliotecaMedios({ onElegir, seleccionada }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [medios, setMedios] = useState<Medio[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [editandoAlt, setEditandoAlt] = useState<{ id: number; alt: string } | null>(null);

  useEffect(() => {
    let vigente = true;
    medioService
      .listar()
      .then((m) => vigente && setMedios(m))
      .catch((e: Error) => vigente && setError(e.message || "No se pudo cargar la biblioteca"))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, []);

  async function subir(archivos: FileList | null) {
    if (!archivos?.length) return;
    setError("");
    setSubiendo(true);
    try {
      for (const archivo of Array.from(archivos)) {
        const problema = validarArchivoMedio(archivo);
        if (problema) {
          setError(`${archivo.name}: ${problema}`);
          continue;
        }
        const nuevo = await medioService.subir(archivo);
        setMedios((m) => [nuevo, ...m]);
        toast.success("Imagen subida");
      }
    } catch (e) {
      setError((e as Error).message || "No se pudo subir la imagen");
    } finally {
      setSubiendo(false);
      if (input.current) input.current.value = "";
    }
  }

  async function borrar(m: Medio) {
    const ok = await confirmar({
      titulo: "¿Borrar esta imagen?",
      mensaje: "Si alguna sección la usa, dejará de verse. No se puede deshacer.",
      confirmar: "Borrar",
      peligro: true,
    });
    if (!ok) return;
    try {
      await medioService.eliminar(m.id);
      setMedios((lista) => lista.filter((x) => x.id !== m.id));
      toast.success("Imagen borrada");
    } catch (e) {
      toast.error((e as Error).message || "No se pudo borrar la imagen");
    }
  }

  async function guardarAlt() {
    if (!editandoAlt) return;
    if (tieneHtml(editandoAlt.alt)) return toast.error("No se permite HTML: escribe solo texto.");
    try {
      const m = await medioService.actualizarAlt(editandoAlt.id, editandoAlt.alt.trim());
      setMedios((lista) => lista.map((x) => (x.id === m.id ? m : x)));
      setEditandoAlt(null);
    } catch (e) {
      toast.error((e as Error).message || "No se pudo guardar la descripción");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" id={`${id}-ayuda`}>
          JPG, PNG o WebP de hasta 2 MB. Describe cada imagen para quien usa lector de pantalla.
        </p>
        <label className={`${btnSecundario} cursor-pointer`}>
          {subiendo ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}
          {subiendo ? "Subiendo…" : "Subir imágenes"}
          <input
            ref={input}
            type="file"
            accept={TIPOS_MEDIO.join(",")}
            multiple
            className="sr-only"
            aria-describedby={`${id}-ayuda`}
            onChange={(e) => subir(e.target.files)}
            disabled={subiendo}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {cargando ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="aspect-square animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : medios.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-6 py-10 text-center">
          <ImagePlus className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 font-semibold text-foreground">Tu biblioteca está vacía</p>
          <p className="mt-1 text-sm text-muted-foreground">Sube fotos de tus destinos para usarlas en portadas, galerías y tarjetas.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4" aria-label="Imágenes de la biblioteca">
          {medios.map((m) => {
            const elegida = seleccionada === m.url;
            return (
              <li key={m.id} className="group relative overflow-hidden rounded-xl border border-border bg-card">
                {onElegir ? (
                  <button
                    type="button"
                    onClick={() => onElegir(m)}
                    aria-pressed={elegida}
                    className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                  >
                    <img src={resolverUrlImagen(m.url)} alt={m.alt} loading="lazy" className="aspect-square w-full object-cover" />
                    <span className="block truncate px-2.5 py-2 text-xs text-muted-foreground">{m.alt || m.nombre}</span>
                    <span className="sr-only">Usar esta imagen</span>
                    {elegida && (
                      <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="h-4 w-4" aria-hidden="true" />
                      </span>
                    )}
                  </button>
                ) : (
                  <>
                    <img src={resolverUrlImagen(m.url)} alt={m.alt} loading="lazy" className="aspect-square w-full object-cover" />
                    <div className="space-y-1 p-2.5">
                      {editandoAlt?.id === m.id ? (
                        <form
                          className="flex gap-1"
                          onSubmit={(e) => {
                            e.preventDefault();
                            guardarAlt();
                          }}
                        >
                          <label htmlFor={`${id}-alt-${m.id}`} className="sr-only">Descripción de la imagen</label>
                          <input
                            id={`${id}-alt-${m.id}`}
                            ref={(el) => el?.focus()}
                            maxLength={160}
                            className={`${inputCls} !px-2 !py-1 text-xs`}
                            value={editandoAlt.alt}
                            onChange={(e) => setEditandoAlt({ id: m.id, alt: e.target.value })}
                            onKeyDown={(e) => e.key === "Escape" && setEditandoAlt(null)}
                          />
                          <button type="submit" className={btnIcono} aria-label="Guardar descripción">
                            <Check className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditandoAlt({ id: m.id, alt: m.alt })}
                          className="block w-full truncate rounded text-left text-xs text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                        >
                          {m.alt || <span className="text-muted-foreground">Agregar descripción…</span>}
                        </button>
                      )}
                      <p className="text-[11px] tabular-nums text-muted-foreground">{tamano(m.tamano_bytes)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => borrar(m)}
                      className="absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-card/90 text-muted-foreground opacity-0 shadow-sm transition-opacity duration-150 hover:text-destructive focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                      aria-label={`Borrar imagen ${m.alt || m.nombre}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
