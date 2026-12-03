import { Suspense, useEffect } from "react";
import type { Seccion } from "../../services/sitio.service";
import { enReposo } from "../../utils/cargaDiferida";
import { precargarSecciones, REGISTRO_SECCIONES, type RegistroSecciones } from "./registroSecciones";

interface Props {
  secciones: Seccion[];
  /** Solo para pruebas: reemplaza los componentes reales. */
  registro?: RegistroSecciones;
}

/** Pinta las secciones visibles en su orden; un tipo desconocido se ignora. */
export default function RenderSecciones({ secciones, registro = REGISTRO_SECCIONES }: Props) {
  useEffect(() => enReposo(precargarSecciones, 2000), []);
  const ordenadas = [...secciones].filter((s) => s.visible).sort((a, b) => a.orden - b.orden);
  return (
    <>
      {ordenadas.map((s) => {
        const Componente = registro[s.tipo];
        // Cada sección diferida espera sola: no bloquea a las de arriba.
        return Componente ? (
          <Suspense key={s.id} fallback={null}>
            <Componente datos={s.datos ?? {}} />
          </Suspense>
        ) : null;
      })}
    </>
  );
}
