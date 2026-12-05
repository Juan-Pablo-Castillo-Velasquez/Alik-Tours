import { Navigate } from "react-router";
import { LogOut } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { modoSoporte } from "../api/v1/soporte";
import ModulePlataforma from "../components/admin/plataforma/ModulePlataforma";

/**
 * Consola de la plataforma (superadmin). Es un panel aparte: el superadmin
 * administra las agencias registradas (planes, pagos, suspensiones, soporte
 * y auditoría) y no entra al panel de ninguna agencia salvo con "entrar como
 * soporte". Cada agencia tiene su propio panel (/admin) con sus tres roles:
 * admin, empleado y cliente.
 */
export default function ConsolaPlataforma() {
  const { usuario, isSuperadmin, authLoading, logout } = useAuth();

  if (authLoading) return null;
  if (!usuario || !isSuperadmin) return <Navigate to="/" replace />;
  // Una pestaña en modo soporte trabaja dentro de la agencia.
  if (modoSoporte()) return <Navigate to="/admin" replace />;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <p className="min-w-0 truncate text-base font-bold">
            AlikTours <span className="font-medium text-muted-foreground">· Plataforma</span>
          </p>
          <div className="flex items-center gap-3">
            <span className="hidden truncate text-sm text-muted-foreground sm:inline">{usuario.username}</span>
            <button
              type="button"
              onClick={() => {
                logout();
                window.location.assign("/");
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" /> Cerrar sesión
            </button>
          </div>
        </div>
      </header>
      <main id="contenido" className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <ModulePlataforma />
      </main>
    </div>
  );
}
