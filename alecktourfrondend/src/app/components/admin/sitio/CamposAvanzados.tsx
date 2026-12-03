import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Bold, Eye, ImageIcon, Italic, Link2, List, ListOrdered, Heading2, Pencil, Search, X } from "lucide-react";
import { resolverUrlImagen } from "../../../context/sitioIdentidad";
import { esUrlSegura } from "../../../utils/contenidoSeguro";
import { cargarCatalogo, NOMBRE_FUENTE, type FuenteCatalogo, type ItemCatalogo } from "../../sitio/catalogoDestacados";
import { ICONOS_SECCION } from "../../sitio/iconos";
import { extraerSrcIframe } from "../../sitio/insercionesSeguras";
import { TextoRico } from "../../sitio/textoRico";
import type { Campo } from "../../sitio/tiposSeccion";
import AdminModal from "../ui/AdminModal";
import { inputCls, labelCls } from "../types";
import BibliotecaMedios from "./BibliotecaMedios";
import { btnFantasma, btnIcono, btnSecundario } from "./estilosPanel";
import { aplicarFormato, type Formato } from "./formatoTexto";

// Campos del formulario de secciones que van más allá del texto plano:
// imagen con biblioteca, texto con formato (Markdown mínimo, sin HTML),
// mapas/videos por enlace, íconos y selección de elementos del catálogo.

type CampoDe<T extends Campo["tipo"]> = Extract<Campo, { tipo: T }>;

function Ayuda({ id, texto }: { id: string; texto?: string }) {
  if (!texto) return null;
  return (
    <p id={id} className="mt-1 text-xs text-muted-foreground">
      {texto}
    </p>
  );
}

function ErrorCampo({ id, mensaje }: { id: string; mensaje?: string }) {
  if (!mensaje) return null;
  return (
    <p id={id} className="mt-1 text-xs text-destructive">
      {mensaje}
    </p>
  );
}

const describir = (...ids: (string | false | undefined)[]) => ids.filter(Boolean).join(" ") || undefined;

// ─── Imagen ───────────────────────────────────────────────────────────────

export function CampoImagen({
  campo,
  valor,
  onChange,
  error,
}: {
  campo: CampoDe<"imagen">;
  valor: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const id = useId();
  const [abierta, setAbierta] = useState(false);
  const previa = valor && esUrlSegura(valor) ? resolverUrlImagen(valor) : "";
  return (
    <div>
      <label htmlFor={id} className={labelCls}>
        {campo.etiqueta}
        {campo.obligatorio && <span aria-hidden="true"> *</span>}
      </label>
      <div className="flex items-start gap-3">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
          {previa ? (
            <img src={previa} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex gap-2">
            <button type="button" className={btnSecundario} onClick={() => setAbierta(true)}>
              <ImageIcon className="h-4 w-4" aria-hidden="true" /> {valor ? "Cambiar" : "Elegir imagen"}
            </button>
            {valor && (
              <button type="button" className={btnFantasma} onClick={() => onChange("")}>
                <X className="h-4 w-4" aria-hidden="true" /> Quitar
              </button>
            )}
          </div>
          <input
            id={id}
            className={`${inputCls} ${error ? "border-destructive" : ""}`}
            inputMode="url"
            maxLength={500}
            placeholder="https://… o /uploads/…"
            value={valor}
            aria-invalid={error ? true : undefined}
            aria-describedby={describir(campo.ayuda && `${id}-ayuda`, error && `${id}-error`)}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      </div>
      <Ayuda id={`${id}-ayuda`} texto={campo.ayuda} />
      <ErrorCampo id={`${id}-error`} mensaje={error} />
      <AdminModal open={abierta} onOpenChange={setAbierta} title="Biblioteca de medios" maxWidth="sm:max-w-3xl">
        <BibliotecaMedios
          seleccionada={valor}
          onElegir={(m) => {
            onChange(m.url);
            setAbierta(false);
          }}
        />
      </AdminModal>
    </div>
  );
}

// ─── Texto con formato ────────────────────────────────────────────────────

const BOTONES_FORMATO: { formato: Formato; etiqueta: string; Icono: typeof Bold; atajo?: string }[] = [
  { formato: "negrita", etiqueta: "Negrita", Icono: Bold, atajo: "b" },
  { formato: "cursiva", etiqueta: "Cursiva", Icono: Italic, atajo: "i" },
  { formato: "enlace", etiqueta: "Enlace", Icono: Link2, atajo: "k" },
  { formato: "subtitulo", etiqueta: "Subtítulo", Icono: Heading2 },
  { formato: "lista", etiqueta: "Lista con viñetas", Icono: List },
  { formato: "numerada", etiqueta: "Lista numerada", Icono: ListOrdered },
];

export function CampoRico({
  campo,
  valor,
  onChange,
  error,
}: {
  campo: CampoDe<"rico">;
  valor: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const [vista, setVista] = useState(false);
  const seleccion = useRef<{ inicio: number; fin: number } | null>(null);

  useEffect(() => {
    const s = seleccion.current;
    if (s && area.current) {
      area.current.focus();
      area.current.setSelectionRange(s.inicio, s.fin);
      seleccion.current = null;
    }
  }, [valor]);

  function formatear(formato: Formato) {
    const el = area.current;
    if (!el) return;
    const r = aplicarFormato(valor, el.selectionStart, el.selectionEnd, formato);
    seleccion.current = { inicio: r.inicio, fin: r.fin };
    onChange(r.texto.slice(0, campo.max));
  }

  return (
    <div>
      <div className="mb-1 flex items-end justify-between gap-2">
        <label htmlFor={id} className={`${labelCls} mb-0`}>
          {campo.etiqueta}
        </label>
        <button type="button" className={btnFantasma} onClick={() => setVista((v) => !v)} aria-pressed={vista}>
          {vista ? <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
          {vista ? "Editar" : "Ver resultado"}
        </button>
      </div>
      {vista ? (
        <div className="min-h-24 rounded-xl border border-border bg-background p-4 text-sm">
          {valor.trim() ? <TextoRico texto={valor} className="text-foreground/85" /> : <p className="text-muted-foreground">Sin texto todavía.</p>}
        </div>
      ) : (
        <div className={`overflow-hidden rounded-xl border bg-input-background focus-within:ring-2 focus-within:ring-primary/40 ${error ? "border-destructive" : "border-border"}`}>
          <div role="toolbar" aria-label="Formato del texto" aria-controls={id} className="flex flex-wrap gap-0.5 border-b border-border bg-muted/50 p-1">
            {BOTONES_FORMATO.map(({ formato, etiqueta, Icono, atajo }) => (
              <button
                key={formato}
                type="button"
                className={`${btnIcono} h-8 w-8`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => formatear(formato)}
                aria-label={atajo ? `${etiqueta} (Ctrl+${atajo.toUpperCase()})` : etiqueta}
                title={atajo ? `${etiqueta} (Ctrl+${atajo.toUpperCase()})` : etiqueta}
              >
                <Icono className="h-4 w-4" aria-hidden="true" />
              </button>
            ))}
          </div>
          <textarea
            ref={area}
            id={id}
            rows={campo.filas ?? 6}
            maxLength={campo.max}
            value={valor}
            aria-invalid={error ? true : undefined}
            aria-describedby={describir(`${id}-ayuda`, error && `${id}-error`)}
            onKeyDown={(e) => {
              if (!(e.ctrlKey || e.metaKey)) return;
              const boton = BOTONES_FORMATO.find((b) => b.atajo === e.key.toLowerCase());
              if (boton) {
                e.preventDefault();
                formatear(boton.formato);
              }
            }}
            onChange={(e) => onChange(e.target.value)}
            className="block w-full resize-y bg-transparent px-4 py-3 font-[inherit] text-sm leading-relaxed text-foreground outline-none"
          />
        </div>
      )}
      <p id={`${id}-ayuda`} className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground">
        <span>**negrita**, *cursiva*, [enlace](https://…), «- » para listas. Sin HTML.</span>
        <span className="tabular-nums">{`${valor.length}/${campo.max}`}</span>
      </p>
      <ErrorCampo id={`${id}-error`} mensaje={error} />
    </div>
  );
}

// ─── Mapa o video por enlace ──────────────────────────────────────────────

export function CampoInsercion({
  campo,
  valor,
  onChange,
  error,
}: {
  campo: CampoDe<"insercion">;
  valor: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={labelCls}>
        {campo.etiqueta}
      </label>
      <input
        id={id}
        className={`${inputCls} ${error ? "border-destructive" : ""}`}
        inputMode="url"
        maxLength={2100}
        value={valor}
        placeholder={campo.clase === "mapa" ? "https://www.google.com/maps/embed?pb=…" : "https://www.youtube.com/watch?v=…"}
        aria-invalid={error ? true : undefined}
        aria-describedby={describir(`${id}-ayuda`, error && `${id}-error`)}
        // Si pegan el código <iframe> completo, se guarda solo su dirección.
        onChange={(e) => onChange(extraerSrcIframe(e.target.value))}
      />
      <Ayuda id={`${id}-ayuda`} texto={campo.ayuda} />
      <ErrorCampo id={`${id}-error`} mensaje={error} />
    </div>
  );
}

// ─── Sí/no, número e ícono ────────────────────────────────────────────────

export function CampoBooleano({ campo, valor, onChange }: { campo: CampoDe<"booleano">; valor: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="rounded-xl border border-border bg-muted/40 p-3">
      <div className="flex items-start gap-3">
        <input
          id={id}
          type="checkbox"
          checked={valor}
          onChange={(e) => onChange(e.target.checked)}
          aria-describedby={campo.ayuda ? `${id}-ayuda` : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--primary)]"
        />
        <label htmlFor={id} className="text-sm font-medium text-foreground">
          {campo.etiqueta}
        </label>
      </div>
      {campo.ayuda && (
        <p id={`${id}-ayuda`} className="mt-1.5 pl-7 text-xs text-muted-foreground">
          {campo.ayuda}
        </p>
      )}
    </div>
  );
}

export function CampoNumero({
  campo,
  valor,
  onChange,
  error,
}: {
  campo: CampoDe<"numero">;
  valor: unknown;
  onChange: (v: number) => void;
  error?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={labelCls}>
        {campo.etiqueta}
      </label>
      <input
        id={id}
        type="number"
        min={campo.min}
        max={campo.max}
        className={`${inputCls} max-w-32 tabular-nums`}
        value={typeof valor === "number" ? valor : campo.min}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(Math.round(Number(e.target.value) || campo.min))}
      />
      <ErrorCampo id={`${id}-error`} mensaje={error} />
    </div>
  );
}

export function CampoIcono({ campo, valor, onChange }: { campo: CampoDe<"icono">; valor: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <fieldset>
      <legend className={labelCls} id={id}>
        {campo.etiqueta}
      </legend>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-1.5">
        <button
          type="button"
          role="radio"
          aria-checked={!valor}
          onClick={() => onChange("")}
          className={`inline-flex h-9 items-center rounded-lg border px-2.5 text-xs font-medium ${!valor ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted"}`}
        >
          Ninguno
        </button>
        {Object.entries(ICONOS_SECCION).map(([clave, { Icono, etiqueta }]) => (
          <button
            key={clave}
            type="button"
            role="radio"
            aria-checked={valor === clave}
            aria-label={etiqueta}
            title={etiqueta}
            onClick={() => onChange(clave)}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border ${valor === clave ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted"}`}
          >
            <Icono className="h-4 w-4" aria-hidden="true" />
          </button>
        ))}
      </div>
    </fieldset>
  );
}

// ─── Elementos del catálogo ───────────────────────────────────────────────

export function CampoCatalogo({
  campo,
  fuente,
  valor,
  onChange,
}: {
  campo: CampoDe<"catalogo">;
  fuente: FuenteCatalogo;
  valor: number[];
  onChange: (v: number[]) => void;
}) {
  const id = useId();
  const [items, setItems] = useState<ItemCatalogo[] | null>(null);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");

  useEffect(() => {
    let vigente = true;
    setItems(null);
    setError("");
    cargarCatalogo(fuente)
      .then((r) => vigente && setItems(r))
      .catch(() => vigente && setError("No se pudo cargar el catálogo."));
    return () => {
      vigente = false;
    };
  }, [fuente]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return (items ?? []).filter((i) => !q || `${i.titulo} ${i.lugar}`.toLowerCase().includes(q)).slice(0, 60);
  }, [items, busqueda]);

  const alternar = (idItem: number) =>
    onChange(valor.includes(idItem) ? valor.filter((x) => x !== idItem) : [...valor, idItem].slice(0, 12));

  return (
    <fieldset>
      <legend className={labelCls}>{`${campo.etiqueta} · ${NOMBRE_FUENTE[fuente]}`}</legend>
      <p className="mb-2 text-xs text-muted-foreground" aria-live="polite">{`${valor.length} de 12 elegidos, en el orden en que los marques.`}</p>
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <label htmlFor={`${id}-buscar`} className="sr-only">Buscar en el catálogo</label>
        <input id={`${id}-buscar`} className={`${inputCls} pl-9`} placeholder="Buscar por nombre o destino" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      {items === null && !error ? (
        <p className="py-3 text-xs text-muted-foreground" role="status">Cargando catálogo…</p>
      ) : filtrados.length === 0 ? (
        <p className="py-3 text-xs text-muted-foreground">No hay elementos publicados que coincidan.</p>
      ) : (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {filtrados.map((item) => {
            const posicion = valor.indexOf(item.id);
            return (
              <li key={item.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/60">
                  <input type="checkbox" className="h-4 w-4 accent-[var(--primary)]" checked={posicion >= 0} onChange={() => alternar(item.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-foreground">{item.titulo}</span>
                    {item.lugar && <span className="block truncate text-xs text-muted-foreground">{item.lugar}</span>}
                  </span>
                  {posicion >= 0 && (
                    <span className="rounded-md bg-primary/10 px-1.5 text-xs font-semibold tabular-nums text-primary">{posicion + 1}</span>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}
