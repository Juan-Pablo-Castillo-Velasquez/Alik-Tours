// Selector de idioma: el menú se descarga aparte y se abre aunque se pulse antes.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import SelectorIdioma from "./SelectorIdioma";

describe("SelectorIdioma", () => {
  it("muestra el botón con nombre y abre el menú al pulsarlo", async () => {
    const user = userEvent.setup();
    render(<SelectorIdioma />);
    const boton = screen.getByRole("button", { name: /idioma/i });
    expect(boton).toHaveAttribute("aria-haspopup", "menu");
    await user.click(boton);
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /english/i })).toBeInTheDocument();
  });
});
