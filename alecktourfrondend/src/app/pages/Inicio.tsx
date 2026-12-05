import { lazy } from "react";
import { Navigate } from "react-router";
import { agenciaActual } from "../api/v1/agencia";
import Home from "./Home";
import { activarDemo, demoActiva, inicioEsPaginaDeVenta } from "../utils/inicioPlataforma";

const ParaAgencias = lazy(() => import("./ParaAgencias"));

/** Raíz (/): página de venta del SaaS en el dominio de la plataforma; inicio
 * de la agencia en su dominio, con ?agencia= o con la demo abierta. */
export default function Inicio() {
  const venta = inicioEsPaginaDeVenta({
    hostname: window.location.hostname,
    agencia: agenciaActual(),
    demo: demoActiva(),
    demoPlataforma: import.meta.env.VITE_DEMO_PLATAFORMA,
  });
  return venta ? <ParaAgencias /> : <Home />;
}

/** /demo: abre la demo en vivo (el sitio de Alik Tours) en esta pestaña. */
export function AbrirDemo() {
  activarDemo();
  return <Navigate to="/?agencia=" replace />;
}
