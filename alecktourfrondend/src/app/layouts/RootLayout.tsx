import { Outlet, useLocation } from "react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { Plane } from "lucide-react";
import { Toaster } from "../components/ui/sonner";
import ConfirmacionGlobal from "../components/ui/ConfirmacionGlobal";
import AvisoLimiteEnvios from "../components/ui/AvisoLimiteEnvios";
import AvisoServidorDespertando from "../components/ui/AvisoServidorDespertando";
import AvisoLimitePlan from "../components/admin/saas/AvisoLimitePlan";
import SaltarContenido from "../components/accesibilidad/SaltarContenido";
import AnunciadorRuta from "../components/accesibilidad/AnunciadorRuta";
import SeoRuta from "../components/seo/SeoRuta";
import ImagenesRotas from "../components/ImagenesRotas";
import { AuthModalProvider } from "../context/AuthModalContext";
import WhatsAppButton from "../components/WhatsAppButton";
import BarraDemo from "../components/BarraDemo";
import CookieConsent from "../components/CookieConsent";
import AmbienteTemporada from "../components/temporada/AmbienteTemporada";
import { useAccesibilidad } from "../context/AccesibilidadContext";
import { useAlgunaVez, useEnReposo } from "../utils/cargaDiferida";
import { sitioFueraDeLinea, useFuncionesAgencia } from "../hooks/useFuncionesAgencia";
import SitioNoDisponible from "../components/sitio/SitioNoDisponible";

// Fuera del paquete inicial: se descargan cuando el navegador queda libre
// (o al pedirlos antes: abrir el panel, la guía o activar la lectura).
const GuiaUso = lazy(() => import("../components/GuiaUso"));
const PanelAccesibilidad = lazy(() => import("../components/accesibilidad/PanelAccesibilidad"));
const AsistenteVoz = lazy(() => import("../components/accesibilidad/AsistenteVoz"));

function ExtrasDiferidos() {
    const reposo = useEnReposo();
    const { panelAbierto, prefs } = useAccesibilidad();
    const panel = useAlgunaVez(reposo || panelAbierto);
    const voz = useAlgunaVez(reposo || prefs.leerAlEnfocar);
    // Si algo pide la guía ("guia:abrir") antes de que se descargue, se
    // carga ya y se abre al montar con el recorrido pedido.
    const [pedidoGuia, setPedidoGuia] = useState<{ recorrido?: string } | undefined>();
    const guia = useAlgunaVez(reposo || !!pedidoGuia);
    useEffect(() => {
        if (guia) return;
        const alPedir = (e: Event) => setPedidoGuia({ recorrido: (e as CustomEvent<string | undefined>).detail });
        window.addEventListener("guia:abrir", alPedir);
        return () => window.removeEventListener("guia:abrir", alPedir);
    }, [guia]);
    return (
        <Suspense fallback={null}>
            {guia && <GuiaUso pedido={pedidoGuia} />}
            {panel && <PanelAccesibilidad />}
            {voz && <AsistenteVoz />}
        </Suspense>
    );
}

// Fallback mientras se descarga el bundle de la página que se está
// navegando (ver el comentario en routes.tsx -- cada página ahora carga
// bajo demanda con lazy()). En una conexión normal solo se ve una fracción
// de segundo, y en la primera carga de "/" ni siquiera aparece porque Home
// no es lazy.
function RouteFallback() {
    return (
        <div className="flex min-h-[60vh] w-full items-center justify-center">
            <Plane className="h-8 w-8 animate-pulse text-primary" />
        </div>
    );
}

export default function RootLayout() {
    const funciones = useFuncionesAgencia();
    const { pathname } = useLocation();
    const fueraDeLinea = !!funciones && sitioFueraDeLinea(funciones.estado, pathname);
    return (
        <AuthModalProvider>
            <SaltarContenido />
            <AnunciadorRuta />
            <SeoRuta />
            <ImagenesRotas />
            <Toaster />
            <ConfirmacionGlobal />
            <AvisoLimiteEnvios />
            <AvisoServidorDespertando />
            <AvisoLimitePlan />
            {/* La nieve (y demás partículas de temporada) va DETRÁS del
                contenido: la capa del ambiente tiene z-index -1 (ver
                temporada.css), así los copos solo se ven en el fondo y pasan
                por detrás de tarjetas, textos y formularios. Este contenedor
                NO crea un contexto de apilamiento propio: si lo hiciera, los
                modales de las páginas quedarían debajo de los botones
                flotantes (ayuda, asesor). */}
            <AmbienteTemporada />
            <BarraDemo />
            <div className="temporada-contenido">
                {fueraDeLinea && funciones ? (
                    <SitioNoDisponible nombre={funciones.nombre} />
                ) : (
                    <Suspense fallback={<RouteFallback />}>
                        <Outlet />
                    </Suspense>
                )}
            </div>
            {!fueraDeLinea && <WhatsAppButton />}
            <CookieConsent />
            <ExtrasDiferidos />
        </AuthModalProvider>
    );
}
