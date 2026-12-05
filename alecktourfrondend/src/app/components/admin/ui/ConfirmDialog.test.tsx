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

  it("exige el mismo mínimo que la API: 3 caracteres sin contar espacios", async () => {
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog open onOpenChange={() => {}} title="¿Rechazar?" confirmLabel="Rechazar" requireReason onConfirm={onConfirm} />,
    );
    const confirmar = screen.getByRole("button", { name: "Rechazar" });
    const motivo = screen.getByLabelText("Motivo");
    await userEvent.type(motivo, " ab  ");
    expect(confirmar).toBeDisabled();
    expect(screen.getByText("Escribe al menos 3 caracteres.")).toBeInTheDocument();
    expect(motivo).toHaveAttribute("aria-invalid", "true");
    await userEvent.type(motivo, "c");
    expect(confirmar).toBeEnabled();
    await userEvent.click(confirmar);
    expect(onConfirm).toHaveBeenCalledWith("ab  c");
  });

  it("sin motivo (p. ej. 'Eliminar sección' del editor) el diálogo tiene nombre y descripción accesibles", () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Eliminar sección"
        description="¿Eliminar la sección «Texto» del borrador?"
        confirmLabel="Eliminar"
        destructive
        onConfirm={() => {}}
      />,
    );
    const dlg = screen.getByRole("alertdialog", { name: "Eliminar sección" });
    expect(dlg).toHaveAccessibleDescription("¿Eliminar la sección «Texto» del borrador?");
  });
});
