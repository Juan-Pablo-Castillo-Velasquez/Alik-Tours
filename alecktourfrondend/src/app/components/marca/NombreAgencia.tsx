import { useSitio } from "../../context/SitioContext";

/** Nombre comercial de la agencia (módulo "Sitio web" del panel). Para
 * escribirlo dentro de un texto JSX sin repetir "Alik Tours" a mano. */
export default function NombreAgencia() {
  return <>{useSitio().sitio.nombre_comercial}</>;
}

