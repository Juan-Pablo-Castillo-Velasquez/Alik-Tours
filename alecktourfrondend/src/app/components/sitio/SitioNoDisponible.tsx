import { CloudOff } from "lucide-react";
import { useAuthModal } from "../../context/AuthModalContext";
import { useAuth } from "../../context/AuthContext";
import { Link } from "react-router";

// Sitio de una agencia suspendida o cancelada (docs/SAAS-PRODUCTO.md §2.2):
// "Sitio temporalmente no disponible", sin catálogo ni reservas. Antes el
// sitio caía a la identidad por defecto (Alik Tours: logo, RNT y WhatsApp
// ajenos) porque /api/sitio responde 403 (hallazgo QA e2e). El admin de la
// agencia puede iniciar sesión para ir a Mi plan y pagar.
export default function SitioNoDisponible({ nombre }: { nombre: string }) {
  const { openLogin } = useAuthModal();
  const { isAuthenticated } = useAuth();
  return (
    <main id="contenido-principal" className="flex min-h-[80vh] items-center justify-center px-4 py-16">
      <div className="max-w-lg text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
          <CloudOff className="h-8 w-8" aria-hidden />
        </span>
        <h1 className="mt-6 text-3xl font-bold text-foreground">Sitio temporalmente no disponible</h1>
        <p className="mt-3 leading-relaxed text-muted-foreground">
          El sitio de <strong className="text-foreground">{nombre}</strong> no está disponible en este momento. Si tienes una
          reserva o un pago en curso, se sigue procesando: comunícate directamente con la agencia.
        </p>
        <p className="mt-8 text-sm text-muted-foreground">
          ¿Administras esta agencia?{" "}
          {isAuthenticated ? (
            <Link to="/admin?modulo=suscripcion" className="font-semibold text-primary underline">
              Ir a Mi plan
            </Link>
          ) : (
            <button type="button" onClick={openLogin} className="font-semibold text-primary underline">
              Inicia sesión para reactivarla
            </button>
          )}
        </p>
      </div>
    </main>
  );
}
