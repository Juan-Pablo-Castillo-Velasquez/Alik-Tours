import { Globe } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import { IDIOMAS, useIdioma } from "../i18n";
import { enReposo } from "../utils/cargaDiferida";

// El menú desplegable (Radix + floating-ui, ~40 KB) no va en el paquete
// inicial: mientras se descarga se ve el mismo botón, y si la persona lo
// activa antes de que llegue, el menú se abre apenas carga.
const cargarMenu = () => import("./MenuIdioma");
const MenuIdioma = lazy(cargarMenu);

/** Botón de idioma de la barra superior (ES / EN). */
export default function SelectorIdioma({ className = "" }: { className?: string }) {
  const { idioma, t } = useIdioma();
  const actual = IDIOMAS.find((i) => i.codigo === idioma)!;
  const [cargar, setCargar] = useState(false);
  const [abrir, setAbrir] = useState(false);
  useEffect(() => enReposo(() => setCargar(true), 3000), []);

  const boton = (
    <button
      type="button"
      aria-haspopup="menu"
      aria-expanded={false}
      onPointerEnter={() => void cargarMenu()}
      onFocus={() => void cargarMenu()}
      onClick={() => {
        setAbrir(true);
        setCargar(true);
      }}
      className={`inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold text-foreground transition-colors hover:bg-accent ${className}`}
      aria-label={`${actual.corto} · ${t("nav.idioma")}: ${actual.nombre}`}
    >
      <Globe className="h-4 w-4" aria-hidden />
      {actual.corto}
    </button>
  );
  if (!cargar) return boton;
  return (
    <Suspense fallback={boton}>
      <MenuIdioma className={className} abierto={abrir} />
    </Suspense>
  );
}
