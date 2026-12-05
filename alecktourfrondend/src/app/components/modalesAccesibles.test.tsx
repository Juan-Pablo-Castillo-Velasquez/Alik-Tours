// Accesibilidad de los modales reales del sitio (WCAG 2.2 AA):
// rol y nombre (4.1.2), foco inicial y de vuelta (2.4.3), Escape y foco
// atrapado (2.1.1 / 2.1.2), etiquetas (1.3.1 / 3.3.2) y errores
// anunciados (4.1.3). No hay axe instalado: se prueba con roles, nombres
// y teclado, como lo usaría un lector de pantalla.
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { server } from "../../test/msw/server";
import { renderWithProviders } from "../../test/renderWithProviders";
import { reiniciarDialogos } from "../hooks/useDialogo";
import LoginModal from "./LoginModal";
import PublicarModal from "./comunidad/PublicarModal";
import ModalResena from "./profile/TabReservas/ModalResena";
import RegisterModal from "./RegisterModal";
import ResetPasswordModal from "./ResetPasswordModal";
import TerminosModal from "./TerminosModal";
import ImageLightbox from "./ui/ImageLightbox";

beforeAll(() => server.listen({ onUnhandledRequest: "bypass" }));
afterEach(() => {
  server.resetHandlers();
  reiniciarDialogos();
});
afterAll(() => server.close());

/** Abre el modal desde un botón, como en la app, para probar el foco de vuelta. */
function ConDisparador({ render }: { render: (abierto: boolean, cerrar: () => void) => React.ReactNode }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)}>
        Abrir
      </button>
      {render(abierto, () => setAbierto(false))}
    </>
  );
}

describe("LoginModal", () => {
  it("es un diálogo con nombre, enfoca el correo, atrapa Tab y Escape devuelve el foco", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ConDisparador render={(a, c) => <LoginModal isOpen={a} onClose={c} />} />);
    const abrir = screen.getByRole("button", { name: "Abrir" });
    await user.click(abrir);

    const dialogo = await screen.findByRole("dialog", { name: /inicia|bienvenid|sesión/i });
    expect(dialogo).toHaveAttribute("aria-modal", "true");
    expect(dialogo).toHaveAccessibleDescription();
    expect(screen.getByLabelText(/correo/i)).toHaveFocus();

    // 15 tabulaciones nunca sacan el foco del diálogo.
    for (let i = 0; i < 15; i++) {
      await user.tab();
      expect(dialogo).toContainElement(document.activeElement as HTMLElement);
    }

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(abrir).toHaveFocus();
  });

  it("«¿Olvidaste tu contraseña?» abre un subdiálogo; Escape cierra solo ese", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(<LoginModal isOpen onClose={onClose} />);
    await user.click(screen.getByRole("button", { name: /olvidaste/i }));
    const sub = await screen.findByRole("dialog", { name: /recuperar|restablecer|contraseña/i });
    expect(sub).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getAllByRole("dialog")).toHaveLength(1));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("RegisterModal", () => {
  it("tiene nombre, campos etiquetados y se cierra con Escape", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderWithProviders(<RegisterModal isOpen onClose={onClose} />);
    const dialogo = await screen.findByRole("dialog");
    expect(dialogo).toHaveAccessibleName();
    expect(screen.getByLabelText(/correo/i)).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("TerminosModal", () => {
  it("bloquea el scroll, se nombra por su título y lo libera al cerrar", () => {
    const onClose = vi.fn();
    const { rerender } = renderWithProviders(<TerminosModal isOpen onClose={onClose} />);
    expect(screen.getByRole("dialog", { name: "Términos y Condiciones" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<TerminosModal isOpen={false} onClose={onClose} />);
    expect(document.body.style.overflow).toBe("");
  });
});

describe("ResetPasswordModal", () => {
  it("las contraseñas tienen etiqueta y el error se anuncia", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ResetPasswordModal isOpen onClose={() => {}} token="t" />);
    expect(screen.getByRole("dialog", { name: "Nueva contraseña" })).toBeInTheDocument();
    const nueva = screen.getByLabelText("Nueva contraseña", { selector: "input" });
    expect(nueva).toHaveFocus();
    await user.type(nueva, "Corta1");
    await user.type(screen.getByLabelText("Confirmar contraseña"), "Distinta1");
    await user.click(screen.getByRole("button", { name: "Restablecer contraseña" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/no coinciden/i);
  });
});

describe("ModalResena", () => {
  it("las estrellas tienen nombre y estado; el diálogo tiene título", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ModalResena reserva={{ id_reserva: 7 } as never} onClose={() => {}} />);
    expect(screen.getByRole("dialog", { name: "Cuéntanos cómo te fue" })).toBeInTheDocument();
    const grupo = screen.getByRole("group", { name: "Calificación" });
    const cinco = screen.getByRole("button", { name: "5 estrellas" });
    expect(grupo).toContainElement(cinco);
    await user.click(cinco);
    expect(cinco).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "1 estrella" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("ImageLightbox", () => {
  it("enfoca Cerrar, anuncia la posición y devuelve el foco a la miniatura", async () => {
    const user = userEvent.setup();
    function Galeria() {
      const [i, setI] = useState<number | null>(null);
      return (
        <>
          <button type="button" onClick={() => setI(0)}>
            Ver foto
          </button>
          <ImageLightbox images={["a.jpg", "b.jpg"]} index={i} onClose={() => setI(null)} onIndexChange={setI} alt="Hotel" />
        </>
      );
    }
    renderWithProviders(<Galeria />);
    const miniatura = screen.getByRole("button", { name: "Ver foto" });
    await user.click(miniatura);
    expect(screen.getByRole("button", { name: "Cerrar" })).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByText("2 / 2")).toHaveAttribute("aria-live", "polite");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(miniatura).toHaveFocus();
  });
});

describe("PublicarModal", () => {
  it("los botones de subir foto y video se alcanzan con el teclado", async () => {
    renderWithProviders(<PublicarModal abierto onCerrar={() => {}} onPublicada={() => {}} />);
    expect(screen.getByRole("dialog", { name: "Comparte tu experiencia" })).toBeInTheDocument();
    const fotos = screen.getByLabelText(/fotos \(hasta 4\)/i);
    // Oculto solo a la vista (sr-only), no con display:none.
    expect(fotos).not.toHaveClass("hidden");
    act(() => fotos.focus());
    expect(fotos).toHaveFocus();
    expect(screen.getByLabelText(/título/i)).toBeInTheDocument();
  });
});
