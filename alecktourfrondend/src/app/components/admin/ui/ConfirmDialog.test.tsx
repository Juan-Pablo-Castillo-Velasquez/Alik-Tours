// El motivo obligatorio (suspender, reactivar, entrar como soporte…) debe
// tener nombre accesible: hallazgo de QA e2e en la consola de la plataforma.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ConfirmDialog from "./ConfirmDialog";

describe("ConfirmDialog con motivo", () => {
  it("el campo de motivo se encuentra por su etiqueta y habilita confirmar", async () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="¿Suspender Viajes Sol?"
        confirmLabel="Suspender"
        requireReason
        reasonLabel="Motivo (queda en la auditoría)"
        onConfirm={onConfirm}
      />,
    );
    const confirmar = screen.getByRole("button", { name: "Suspender" });
    expect(confirmar).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Motivo (queda en la auditoría)"), "Fraude");
    expect(confirmar).toBeEnabled();
    await userEvent.click(confirmar);
    expect(onConfirm).toHaveBeenCalledWith("Fraude");
  });
});
