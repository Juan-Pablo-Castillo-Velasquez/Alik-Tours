import { createContext, useContext } from "react";

// Diseño que la envoltura de RenderSecciones pasa a cada bloque genérico
// (la alineación y la variante cambian la composición interna del bloque).
export interface ContextoSeccion {
  centrado: boolean;
  variante: string;
  /** true dentro del editor visual: muestra avisos que el público no ve. */
  editor: boolean;
  /** Primera sección de la página: la portada usa el <h1>. */
  primera: boolean;
}

export const SeccionContext = createContext<ContextoSeccion>({
  centrado: false,
  variante: "",
  editor: false,
  primera: false,
});

export function useSeccion(): ContextoSeccion {
  return useContext(SeccionContext);
}
