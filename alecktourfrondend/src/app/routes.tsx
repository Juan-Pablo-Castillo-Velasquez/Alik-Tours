import { lazy, Suspense } from "react";
import { createBrowserRouter, Navigate } from "react-router";
import { LoginRedirect, RegisterRedirect } from "./components/AuthRedirects";
import ProtectedRoute from "./components/ProtectedRoute";
import RouteErrorBoundary from "./components/RouteErrorBoundary";
import RootLayout from "./layouts/RootLayout";
import NotFound from "./pages/NotFound";
import ModuloRequerido from "./components/sitio/ModuloRequerido";

// Code-splitting por ruta (ver también el comentario en RootLayout.tsx):
// antes estas ~20 páginas se importaban TODAS arriba de este archivo, así
// que la primera visita a "/" descargaba también el bundle completo del
// panel admin, checkout, detalle de hotel, etc. -- ese era el chunk único
// de ~2.2MB que "vite build" ya marcaba como advertencia ("Some chunks are
// larger than 500 kB"), y pesa directo en el hallazgo de "rendimiento" que
// reportó Search Console. Con lazy() cada página baja solo cuando alguien
// navega a su ruta. Home queda con import normal porque es la puerta de
// entrada más común del sitio (no tiene sentido retrasarla con un splash
// de carga extra).
const AdminDashboard = lazy(() => import("./pages/Admindashboard"));
const Benefits = lazy(() => import("./pages/Benefits"));
const Checkout = lazy(() => import("./pages/Checkout"));
const Confirmation = lazy(() => import("./pages/Confirmation"));
const Comunidad = lazy(() => import("./pages/Comunidad"));
const Contact = lazy(() => import("./pages/Contact"));
const Corporate = lazy(() => import("./pages/Corporate"));
const FAQ = lazy(() => import("./pages/faq"));
const ComoReservar = lazy(() => import("./pages/ComoReservar"));
const HotelDetail = lazy(() => import("./pages/HotelDetail"));
const PackageDetail = lazy(() => import("./pages/PackageDetail"));
const Packages = lazy(() => import("./pages/Packages"));
const Vuelos = lazy(() => import("./pages/Vuelos"));
const VueloDetalle = lazy(() => import("./pages/VueloDetalle"));
const ReservarVuelo = lazy(() => import("./pages/ReservarVuelo"));
const Personalization = lazy(() => import("./pages/Personalization"));
const ReservarPaquete = lazy(() => import("./pages/ReservarPaquete"));
const PagarReserva = lazy(() => import("./pages/PagarReserva"));
const PagoResultado = lazy(() => import("./pages/PagoResultado"));
const PreferencesForm = lazy(() => import("./pages/PreferencesForm"));
const Profile = lazy(() => import("./pages/Profile"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const SearchResults = lazy(() => import("./pages/SearchResults"));
const Testimonios = lazy(() => import("./pages/Testimonios"));
const TravelInfo = lazy(() => import("./pages/TravelInfo"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail"));
const TermsAndConditions = lazy(() => import("./pages/TermsAndConditions"));
const Pqr = lazy(() => import("./pages/Pqr"));
const Accesibilidad = lazy(() => import("./pages/Accesibilidad"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
// Páginas creadas por el admin en "Sitio web" (constructor de sitio).
const PaginaPublica = lazy(() => import("./pages/PaginaPublica"));
const PoliticaFacturacion = lazy(() => import("./pages/PoliticaFacturacion"));
const PaginaVistaPrevia = lazy(() => import("./pages/PaginaVistaPrevia"));
// Lienzo del editor visual del panel (va en un iframe, sin el layout público).
const LienzoEditor = lazy(() => import("./pages/LienzoEditor"));
// Plataforma SaaS (venta, alta de agencias y legales del SaaS): identidad de
// la plataforma, no de la agencia. "/" sigue siendo el inicio de la agencia.
import Inicio, { AbrirDemo } from "./pages/Inicio";
const ConsolaPlataforma = lazy(() => import("./pages/ConsolaPlataforma"));
const ParaAgencias = lazy(() => import("./pages/ParaAgencias"));
const RegistroAgencia = lazy(() => import("./pages/RegistroAgencia"));
const TerminosPlataforma = lazy(() => import("./pages/LegalPlataforma").then((m) => ({ default: m.TerminosPlataforma })));
const TratamientoDatosPlataforma = lazy(() =>
  import("./pages/LegalPlataforma").then((m) => ({ default: m.TratamientoDatosPlataforma })),
);

export const router = createBrowserRouter([
  {
    path: "/admin/lienzo",
    element: (
      <Suspense fallback={null}>
        <LienzoEditor />
      </Suspense>
    ),
    errorElement: <RouteErrorBoundary />,
  },
  {
    Component: RootLayout,
    // Atrapa cualquier error no manejado en cualquier página (incluye un
    // lazy() que falla en cargar su chunk, ver RouteErrorBoundary.tsx) --
    // sin esto, React Router muestra su propia pantalla genérica de
    // desarrollo ("💿 Hey developer...") en producción.
    errorElement: <RouteErrorBoundary />,
    children: [
      { path: "/", Component: Inicio },
      { path: "/demo", Component: AbrirDemo },
      { path: "/search", Component: SearchResults },
      { path: "/package/:id", Component: PackageDetail },
      { path: "/packages", Component: Packages },
      { path: "/vuelos", element: <ModuloRequerido modulo="vuelos"><Vuelos /></ModuloRequerido> },
      { path: "/vuelos/:id", element: <ModuloRequerido modulo="vuelos"><VueloDetalle /></ModuloRequerido> },
      { path: "/login", Component: LoginRedirect },
      { path: "/register", Component: RegisterRedirect },
      { path: "/checkout/:id", Component: Checkout },
      { path: "/confirmation", Component: Confirmation },
      { path: "/benefits", Component: Benefits },
      { path: "/corporate", element: <ModuloRequerido modulo="corporativo"><Corporate /></ModuloRequerido> },
      { path: "/travel-info", Component: TravelInfo },
      { path: "/hotel/:id", Component: HotelDetail },
      { path: "/verify", Component: VerifyEmail },
      { path: "/faq", Component: FAQ },
      { path: "/como-reservar", Component: ComoReservar },
      { path: "/comunidad", element: <ModuloRequerido modulo="comunidad"><Comunidad /></ModuloRequerido> },
      { path: "/contact", Component: Contact },
      { path: "/testimonios", Component: Testimonios },
      { path: "/reset-password", Component: ResetPassword },
      { path: "/terms", Component: TermsAndConditions },
      { path: "/pqr", Component: Pqr },
      { path: "/accesibilidad", Component: Accesibilidad },
      { path: "/privacy", Component: PrivacyPolicy },
      { path: "/p/:slug", Component: PaginaPublica },
      { path: "/vista-previa/:token", Component: PaginaVistaPrevia },
      { path: "/politica-de-facturacion", Component: PoliticaFacturacion },
      { path: "/para-agencias", Component: ParaAgencias },
      { path: "/plataforma", element: <Navigate to="/para-agencias" replace /> },
      { path: "/consola", Component: ConsolaPlataforma },
      { path: "/registro-agencia", Component: RegistroAgencia },
      { path: "/terminos-plataforma", Component: TerminosPlataforma },
      { path: "/tratamiento-datos-plataforma", Component: TratamientoDatosPlataforma },
      { path: "*", Component: NotFound },

      // Rutas protegidas (requieren login)
      {
        path: "/profile",
        element: (
          <ProtectedRoute>
            <Profile />
          </ProtectedRoute>
        ),
      },
      {
        path: "/package/:id/reservar",
        element: (
          <ProtectedRoute>
            <ReservarPaquete />
          </ProtectedRoute>
        ),
      },
      {
        path: "/vuelos/:id/reservar",
        element: (
          <ModuloRequerido modulo="vuelos">
            <ProtectedRoute>
              <ReservarVuelo />
            </ProtectedRoute>
          </ModuloRequerido>
        ),
      },
      {
        path: "/pagar/:id",
        element: (
          <ProtectedRoute>
            <PagarReserva />
          </ProtectedRoute>
        ),
      },
      {
        // Vuelta desde la pasarela (Stripe Checkout).
        path: "/pago/resultado",
        element: (
          <ProtectedRoute>
            <PagoResultado />
          </ProtectedRoute>
        ),
      },
      {
        path: "/personalize/:id",
        element: (
          <ProtectedRoute>
            <Personalization />
          </ProtectedRoute>
        ),
      },
      {
        path: "/preferences",
        element: (
          <ProtectedRoute>
            <PreferencesForm />
          </ProtectedRoute>
        ),
      },

      // Admin y empleado (asesor) -- ProtectedRoute con requiredRole="empleado"
      // deja pasar a AMBOS roles (ver ProtectedRoute.tsx), el panel de
      // adentro (Admindashboard.tsx) es el que muestra la versión recortada
      // cuando quien entra no es admin.
      {
        path: "/admin",
        element: (
          <ProtectedRoute requiredRole="empleado">
            <AdminDashboard />
          </ProtectedRoute>
        ),
      },
    ],
  },
]);
