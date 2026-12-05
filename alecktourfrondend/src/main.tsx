import { MotionConfig } from "motion/react";
import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import App from "./app/App.tsx";
import { AccesibilidadProvider } from "./app/context/AccesibilidadContext";
import { AuthProvider } from "./app/context/AuthContext";
import { IdiomaProvider } from "./app/i18n";
import { FavoritosProvider } from "./app/context/FavoritosContext";
import { TemaProvider } from "./app/context/TemaContext";
import { SitioProvider } from "./app/context/SitioContext";
import "./styles/index.css";
import { despertarServidor } from "./app/api/v1/api";

// El folleto de bienvenida pide banners al API y solo aparece después:
// no tiene por qué viajar en el paquete inicial.
const WelcomeSplash = lazy(() => import("./app/components/WelcomeSplash.tsx"));

// Arranca el backend (si estaba dormido) mientras la página termina de cargar.
despertarServidor();

createRoot(document.getElementById("root")!).render(
  // reducedMotion="user": si la persona activó "reducir movimiento" en su
  // sistema (mareo, migraña, epilepsia), las ~50 animaciones de motion/react
  // del sitio se vuelven instantáneas en vez de deslizarse.
  <MotionConfig reducedMotion="user">
  <IdiomaProvider>
  <AccesibilidadProvider>
  <AuthProvider>
    <FavoritosProvider>
      {/* Identidad de la agencia (nombre, logo, contacto) editable en el panel. */}
      <SitioProvider>
      <TemaProvider>
        <App />
        {/* Fuera de <App />/RouterProvider a propósito: es un overlay
            global (poster de bienvenida, sección 7 del brief) que debe
            aparecer sin importar por qué ruta entre alguien al sitio, no
            solo Home -- y una sola vez por sesión (ver WelcomeSplash.tsx). */}
        <Suspense fallback={null}>
          <WelcomeSplash />
        </Suspense>
      </TemaProvider>
      </SitioProvider>
    </FavoritosProvider>
  </AuthProvider>
  </AccesibilidadProvider>
  </IdiomaProvider>
  </MotionConfig>
);