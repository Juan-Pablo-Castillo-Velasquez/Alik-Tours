// Accesibilidad de los modales hechos a mano (WCAG 2.1.1, 2.1.2, 2.4.3, 4.1.2).
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { enfocables, propsDialogo, reiniciarDialogos, useDialogo } from "./useDialogo";

afterEach(() => reiniciarDialogos());

function Dialogo({
  abierto,
  onCerrar,
  titulo = "Iniciar sesión",
  conCampos = true,
  conFocoPreferido = false,
  escape = true,
  children,
}: {
  abierto: boolean;
  onCerrar: () => void;
  titulo?: string;
  conCampos?: boolean;
  conFocoPreferido?: boolean;
  escape?: boolean;
  children?: React.ReactNode;
}) {
  const preferido = useRef<HTMLButtonElement>(null);
  const ref = useDialogo<HTMLDivElement>({
    abierto,
    onCerrar,
    cerrarConEscape: escape,
    focoInicial: conFocoPreferido ? preferido : undefined,
  });
  if (!abierto) return null;
  const id = `t-${titulo.replace(/\s/g, "")}`;
  return (
    <div ref={ref} {...propsDialogo(id)}>
      <h2 id={id}>{titulo}</h2>
      <button type="button" onClick={onCerrar} aria-label="Cerrar">
        x
      </button>
      {conCampos && (
        <>
          <label htmlFor={`${id}-correo`}>Correo</label>
          <input id={`${id}-correo`} />
        </>
      )}
      <button type="button" ref={preferido}>
        Entrar
      </button>
      {children}
    </div>
  );
}

function Pagina({ escape = true }: { escape?: boolean }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAbierto(true)}>
        Abrir
      </button>
      <Dialogo abierto={abierto} onCerrar={() => setAbierto(false)} escape={escape} />
    </>
  );
}

describe("useDialogo", () => {
  it("expone role dialog con nombre accesible y lleva el foco al primer campo", async () => {
    const user = userEvent.setup();
    render(<Pagina />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    const dialogo = screen.getByRole("dialog", { name: "Iniciar sesión" });
    expect(dialogo).toHaveAttribute("aria-modal", "true");
    expect(screen.getByLabelText("Correo")).toHaveFocus();
  });

  it("Escape cierra y el foco vuelve al botón que lo abrió", async () => {
    const user = userEvent.setup();
    render(<Pagina />);
    const abrir = screen.getByRole("button", { name: "Abrir" });
    await user.click(abrir);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(abrir).toHaveFocus();
  });

  it("no cierra con Escape cuando está desactivado", async () => {
    const user = userEvent.setup();
    render(<Pagina escape={false} />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("atrapa el foco: Tab y Mayús+Tab dan la vuelta dentro del diálogo", async () => {
    const user = userEvent.setup();
    render(<Pagina />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    const cerrar = screen.getByRole("button", { name: "Cerrar" });
    const entrar = screen.getByRole("button", { name: "Entrar" });
    await user.tab(); // correo -> Entrar
    expect(entrar).toHaveFocus();
    await user.tab(); // Entrar (último) -> Cerrar (primero)
    expect(cerrar).toHaveFocus();
    await user.tab({ shift: true }); // primero -> último
    expect(entrar).toHaveFocus();
  });

  it("bloquea el scroll del fondo y lo libera al cerrar", async () => {
    const user = userEvent.setup();
    document.body.style.overflow = "auto";
    render(<Pagina />);
    await user.click(screen.getByRole("button", { name: "Abrir" }));
    expect(document.body.style.overflow).toBe("hidden");
    await user.keyboard("{Escape}");
    expect(document.body.style.overflow).toBe("auto");
  });

  it("con dos diálogos apilados, Escape cierra solo el de arriba y el scroll sigue bloqueado", () => {
    const cerrarAbajo = vi.fn();
    const cerrarArriba = vi.fn();
    const { rerender } = render(
      <>
        <Dialogo abierto onCerrar={cerrarAbajo} titulo="Registro" />
        <Dialogo abierto onCerrar={cerrarArriba} titulo="Terminos" conCampos={false} />
      </>,
    );
    // Sin campos, el foco va al propio diálogo de Términos.
    expect(screen.getByRole("dialog", { name: "Terminos" })).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(cerrarArriba).toHaveBeenCalledTimes(1);
    expect(cerrarAbajo).not.toHaveBeenCalled();

    rerender(
      <>
        <Dialogo abierto onCerrar={cerrarAbajo} titulo="Registro" />
        <Dialogo abierto={false} onCerrar={cerrarArriba} titulo="Terminos" />
      </>,
    );
    expect(document.body.style.overflow).toBe("hidden");
    screen.getByLabelText("Correo").focus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(cerrarAbajo).toHaveBeenCalledTimes(1);
  });

  it("respeta el foco inicial pedido y no responde si el foco está en otra capa", () => {
    const cerrar = vi.fn();
    render(
      <>
        <Dialogo abierto onCerrar={cerrar} conFocoPreferido />
        <button type="button">Fuera</button>
      </>,
    );
    expect(screen.getByRole("button", { name: "Entrar" })).toHaveFocus();
    screen.getByRole("button", { name: "Fuera" }).focus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(cerrar).not.toHaveBeenCalled();
  });

  it("sin nada enfocable, Tab deja el foco en el diálogo", () => {
    function Vacio() {
      const ref = useDialogo<HTMLDivElement>({ abierto: true, onCerrar: () => {} });
      return (
        <div ref={ref} {...propsDialogo("v", "vd")}>
          <h2 id="v">Aviso</h2>
          <p id="vd">Texto</p>
        </div>
      );
    }
    render(<Vacio />);
    const dialogo = screen.getByRole("dialog", { name: "Aviso" });
    expect(dialogo).toHaveAccessibleDescription("Texto");
    fireEvent.keyDown(document, { key: "Tab" });
    expect(dialogo).toHaveFocus();
    fireEvent.keyDown(document, { key: "Enter" });
    expect(dialogo).toHaveFocus();
  });

  it("enfocables() ignora lo deshabilitado, oculto o fuera del orden de tabulación", () => {
    const div = document.createElement("div");
    div.innerHTML = `
      <button>a</button><button disabled>b</button><input type="hidden" />
      <a href="#x">c</a><span tabindex="-1">d</span><span tabindex="0">e</span>
      <div hidden><button>f</button></div><button aria-hidden="true">g</button>`;
    expect(enfocables(div).map((el) => el.textContent)).toEqual(["a", "c", "e"]);
  });
});
