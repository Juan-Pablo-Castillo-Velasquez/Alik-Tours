import { useCallback, useEffect, useState } from "react";
import { BotonInsertar } from "../components/admin/sitio/LienzoVistaPrevia";
import { esMensajeEditor, nombreTipo, type MensajeLienzo } from "../components/admin/sitio/protocoloLienzo";
import RenderSecciones from "../components/sitio/RenderSecciones";
import type { Seccion } from "../services/sitio.service";

// Lienzo del editor visual (/admin/lienzo): se carga dentro de un iframe del
// panel para que la vista previa por dispositivo use media queries reales.
// No pide nada al API por su cuenta (salvo lo que piden los propios bloques
// públicos): pinta las secciones que le manda la ventana padre del MISMO
// origen y le avisa qué sección se eligió o dónde insertar.
export default function LienzoEditor() {
  const [secciones, setSecciones] = useState<Seccion[]>([]);
  const [seleccionada, setSeleccionada] = useState<number | null>(null);

  const avisar = useCallback((msg: Omit<MensajeLienzo, "fuente">) => {
    if (window.parent === window) return;
    window.parent.postMessage({ fuente: "alik-lienzo", ...msg }, window.location.origin);
  }, []);

  useEffect(() => {
    document.documentElement.classList.add("lienzo-editor");
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    const alMensaje = (e: MessageEvent) => {
      if (!esMensajeEditor(e) || e.source !== window.parent) return;
      if (e.data.tipo === "render") {
        setSecciones(Array.isArray(e.data.secciones) ? e.data.secciones : []);
        setSeleccionada(e.data.seleccionada);
      } else if (e.data.tipo === "desplazar") {
        document.querySelector(`[data-seccion-id="${e.data.id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    };
    window.addEventListener("message", alMensaje);
    avisar({ tipo: "listo" });
    return () => {
      window.removeEventListener("message", alMensaje);
      meta.remove();
    };
  }, [avisar]);

  return (
    <main className="min-h-screen bg-background text-foreground overflow-x-clip">
      {secciones.length === 0 ? (
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
          <p className="text-lg font-semibold">La página está vacía</p>
          <p className="max-w-sm text-sm text-muted-foreground">Agrega la primera sección desde el panel de la derecha.</p>
          <BotonInsertar posicion={0} onInsertar={(posicion) => avisar({ tipo: "insertar", posicion })} />
        </div>
      ) : (
        <RenderSecciones
          secciones={secciones}
          lienzo={{
            seleccionada,
            nombreDe: nombreTipo,
            onSeleccionar: (id) => {
              setSeleccionada(id);
              avisar({ tipo: "seleccionar", id });
            },
            renderInsertar: (p) => <BotonInsertar key={`mas-${p}`} posicion={p} onInsertar={(posicion) => avisar({ tipo: "insertar", posicion })} />,
          }}
        />
      )}
    </main>
  );
}
