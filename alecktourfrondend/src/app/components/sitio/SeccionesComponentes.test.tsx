// Componentes del constructor simple: cada uno se pinta, filtra URLs
// peligrosas, y el carrusel funciona con teclado y respeta "reducir movimiento".
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SeccionContext } from "./contextoSeccion";
import {
  SeccionBannerImagen,
  SeccionCarrusel,
  SeccionCifras,
  SeccionEquipo,
  SeccionImagenConFotos,
  SeccionItinerario,
  SeccionLogos,
} from "./SeccionesComponentes";
import { datosIniciales, infoTipo, validarDatos } from "./tiposSeccion";

const pintar = (ui: React.ReactNode, editor = false) =>
  render(
    <MemoryRouter>
      <SeccionContext.Provider value={{ centrado: false, variante: "", editor, primera: false }}>{ui}</SeccionContext.Provider>
    </MemoryRouter>,
  );

function movimientoReducido(reducido: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((q: string) => ({ matches: reducido && q.includes("reduce"), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const DIAPOSITIVAS = [
  { imagen_url: "https://cdn.x.co/1.jpg", alt: "Playa al atardecer", titulo: "Playas", texto: "Mar y sol", boton_texto: "Ver", boton_url: "/packages" },
  { imagen_url: "https://cdn.x.co/2.jpg", alt: "Montaña", titulo: "Montañas", texto: "", boton_texto: "", boton_url: "" },
  { imagen_url: "javascript:alert(1)", alt: "", titulo: "Ciudades", texto: "", boton_texto: "", boton_url: "" },
];

describe("SeccionCarrusel", () => {
  it("es accesible y se maneja con flechas, puntos y teclado", () => {
    movimientoReducido(false);
    pintar(<SeccionCarrusel datos={{ titulo: "Destinos", diapositivas: DIAPOSITIVAS }} />);
    const carrusel = screen.getByTestId("carrusel");
    expect(carrusel).toHaveAttribute("aria-roledescription", "carrusel");
    const grupos = within(carrusel).getAllByRole("group", { hidden: true });
    expect(grupos).toHaveLength(3);
    expect(grupos[0]).toHaveAttribute("aria-label", "1 de 3: Playas");
    expect(grupos[1]).toHaveAttribute("aria-hidden", "true");
    // La URL peligrosa no se pinta como imagen.
    expect(document.querySelector('img[src^="javascript"]')).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Diapositiva siguiente" }));
    expect(grupos[1]).toHaveAttribute("aria-hidden", "false");
    expect(screen.getByRole("button", { name: "Ir a la diapositiva 2" })).toHaveAttribute("aria-current", "true");

    fireEvent.keyDown(carrusel, { key: "End" });
    expect(grupos[2]).toHaveAttribute("aria-hidden", "false");
    fireEvent.keyDown(carrusel, { key: "ArrowRight" }); // vuelve al principio
    expect(grupos[0]).toHaveAttribute("aria-hidden", "false");
    fireEvent.keyDown(carrusel, { key: "ArrowLeft" });
    expect(grupos[2]).toHaveAttribute("aria-hidden", "false");
    fireEvent.click(screen.getByRole("button", { name: "Ir a la diapositiva 1" }));
    expect(grupos[0]).toHaveAttribute("aria-hidden", "false");
    expect(within(grupos[0]).getByRole("link", { name: "Ver" })).toHaveAttribute("href", "/packages");
  });

  it("con autoplay avanza solo, se puede pausar y anuncia sin interrumpir", () => {
    movimientoReducido(false);
    vi.useFakeTimers();
    pintar(<SeccionCarrusel datos={{ diapositivas: DIAPOSITIVAS, autoplay: true, intervalo: 3 }} />);
    const grupos = screen.getAllByRole("group", { hidden: true });
    act(() => vi.advanceTimersByTime(3000));
    expect(grupos[1]).toHaveAttribute("aria-hidden", "false");
    fireEvent.click(screen.getByRole("button", { name: "Pausar el carrusel" }));
    act(() => vi.advanceTimersByTime(9000));
    expect(grupos[1]).toHaveAttribute("aria-hidden", "false");
    expect(screen.getByRole("button", { name: "Reanudar el carrusel" })).toBeInTheDocument();
  });

  it("con «reducir movimiento» no avanza solo ni muestra el botón de pausa", () => {
    movimientoReducido(true);
    vi.useFakeTimers();
    pintar(<SeccionCarrusel datos={{ diapositivas: DIAPOSITIVAS, autoplay: true, intervalo: 3 }} />);
    act(() => vi.advanceTimersByTime(10000));
    expect(screen.getAllByRole("group", { hidden: true })[0]).toHaveAttribute("aria-hidden", "false");
    expect(screen.queryByRole("button", { name: /Pausar/ })).not.toBeInTheDocument();
    // La región se anuncia de forma educada cuando no corre sola.
    expect(document.querySelector('[aria-live="polite"]')).not.toBeNull();
  });

  it("se desliza en pantallas táctiles", () => {
    movimientoReducido(false);
    pintar(<SeccionCarrusel datos={{ diapositivas: DIAPOSITIVAS }} />);
    const pista = screen.getByTestId("carrusel").firstElementChild!;
    fireEvent.touchStart(pista, { touches: [{ clientX: 300 }] });
    fireEvent.touchEnd(pista, { changedTouches: [{ clientX: 120 }] });
    expect(screen.getAllByRole("group", { hidden: true })[1]).toHaveAttribute("aria-hidden", "false");
  });
});

describe("Componentes nuevos", () => {
  it("imagen con fotos: imagen grande y mosaico, con huecos solo en el editor", () => {
    const datos = {
      titulo: "Así viajamos",
      imagen_url: "https://cdn.x.co/g.jpg",
      alt: "Grupo en la playa",
      fotos: [{ url: "https://cdn.x.co/a.jpg", alt: "A" }, { url: "javascript:alert(1)", alt: "X" }, { url: "/b.jpg", alt: "B" }],
      lado: "derecha",
    };
    pintar(<SeccionImagenConFotos datos={datos} />);
    expect(screen.getByRole("heading", { name: "Así viajamos" })).toBeInTheDocument();
    expect(screen.getByAltText("Grupo en la playa")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Fotos" })).getAllByRole("img")).toHaveLength(2);
    expect(screen.queryByAltText("X")).toBeNull();
  });

  it("imagen con fotos recién insertada muestra huecos en el editor y nada en el sitio", () => {
    const datos = datosIniciales(infoTipo("imagen_con_fotos")!);
    const { unmount } = pintar(<SeccionImagenConFotos datos={datos} />, true);
    expect(screen.getAllByText(/Agrega una foto|Elige la imagen grande/).length).toBe(3);
    unmount();
    pintar(<SeccionImagenConFotos datos={datos} />);
    expect(screen.queryByText(/Agrega una foto/)).toBeNull();
  });

  it("banner con imagen: texto sobre la imagen con velo y botón", () => {
    pintar(<SeccionBannerImagen datos={{ titulo: "Temporada de ballenas", texto: "Julio a octubre", imagen_url: "https://cdn.x.co/b.jpg", alt: "Ballena", boton_texto: "Ver", boton_url: "javascript:alert(1)", velo: "fuerte" }} />);
    expect(screen.getByRole("heading", { level: 2, name: "Temporada de ballenas" })).toBeInTheDocument();
    expect(screen.getByAltText("Ballena")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull(); // enlace peligroso: sin botón
  });

  it("cifras: muestra de 2 a 4 números con su etiqueta", () => {
    pintar(<SeccionCifras datos={{ items: [{ valor: "12", etiqueta: "años" }, { valor: "3.000", etiqueta: "viajeros" }, { valor: "", etiqueta: "vacía" }] }} />);
    const lista = document.querySelector("dl") as HTMLElement;
    expect(within(lista).getAllByRole("term").map((t) => t.textContent)).toEqual(["años", "viajeros"]);
    expect(screen.getByText("3.000")).toBeInTheDocument();
  });

  it("cifras nacen con marcadores «Ejemplo», sin números inventados", () => {
    const datos = datosIniciales(infoTipo("cifras")!) as { items: { valor: string }[] };
    expect(datos.items.every((c) => c.valor === "Ejemplo")).toBe(true);
  });

  it("itinerario: días en orden como línea de tiempo", () => {
    pintar(<SeccionItinerario datos={{ titulo: "Itinerario", dias: [{ titulo: "Llegada", descripcion: "Traslado" }, { titulo: "Tour", imagen_url: "/t.jpg", alt: "Tour" }] }} />);
    const dias = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(dias).toHaveLength(2);
    expect(within(dias[0]).getByRole("heading")).toHaveTextContent("Día 1: Llegada");
    expect(screen.getByAltText("Tour")).toBeInTheDocument();
  });

  it("logos: no se publican sin confirmar el permiso de uso", () => {
    const datos = { titulo: "Aliados", items: [{ imagen_url: "https://cdn.x.co/l.png", nombre: "Hotel Ejemplo", enlace: "" }], permiso_confirmado: false };
    const { unmount } = pintar(<SeccionLogos datos={datos} />);
    expect(screen.queryByAltText("Hotel Ejemplo")).toBeNull();
    unmount();
    pintar(<SeccionLogos datos={datos} />, true);
    expect(screen.getByText(/hasta que confirmes que tienes permiso/)).toBeInTheDocument();
  });

  it("logos con permiso se muestran", () => {
    pintar(<SeccionLogos datos={{ items: [{ imagen_url: "https://cdn.x.co/l.png", nombre: "Hotel Ejemplo", enlace: "https://hotel.co" }], permiso_confirmado: true }} />);
    expect(screen.getByAltText("Hotel Ejemplo")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "https://hotel.co");
  });

  it("equipo: foto o inicial, nombre y cargo", () => {
    pintar(<SeccionEquipo datos={{ items: [{ nombre: "Ana Pérez", cargo: "Asesora", foto_url: "https://cdn.x.co/a.jpg" }, { nombre: "Luis", cargo: "Guía", foto_url: "data:x" }] }} />);
    expect(screen.getByAltText("Foto de Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("Guía")).toBeInTheDocument();
    expect(screen.getByText("L")).toBeInTheDocument();
  });

  it("los formularios de los componentes nuevos validan URLs en el cliente", () => {
    const info = infoTipo("carrusel")!;
    const errores = validarDatos(info.campos, { diapositivas: [{ imagen_url: "javascript:alert(1)", boton_url: "//evil.co" }] });
    expect(errores["diapositivas.0.imagen_url"]).toBeTruthy();
    expect(errores["diapositivas.0.boton_url"]).toBeTruthy();
  });
});
