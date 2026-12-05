// Constructor de sitio: el renderizador de secciones del inicio y de /p/:slug.
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { Seccion } from "../../services/sitio.service";
import RenderSecciones from "./RenderSecciones";
import type { RegistroSecciones } from "./registroSecciones";
import { SECCIONES_INICIO_POR_DEFECTO, TIPOS_INICIO_POR_DEFECTO } from "./seccionesInicio";
import { SeccionLlamadoAccion, SeccionPreguntas, SeccionTarjetas, SeccionTexto } from "./SeccionesGenericas";

// Cada tipo pinta un marcador con su nombre: así se verifica el orden real.
const registroFalso: RegistroSecciones = Object.fromEntries(
  [...TIPOS_INICIO_POR_DEFECTO, "texto"].map((tipo) => [
    tipo,
    ({ datos }: { datos: Record<string, unknown> }) => <div data-testid="seccion">{`${tipo}${datos.titulo ? `:${datos.titulo}` : ""}`}</div>,
  ]),
);
const pintadas = () => screen.queryAllByTestId("seccion").map((e) => e.textContent);

const sec = (id: number, tipo: string, orden: number, visible = true, datos: Record<string, unknown> = {}): Seccion => ({
  id,
  tipo,
  orden,
  visible,
  datos,
});

describe("RenderSecciones", () => {
  it("sin configuración del API pinta el inicio en el orden de siempre", () => {
    render(<RenderSecciones secciones={SECCIONES_INICIO_POR_DEFECTO} registro={registroFalso} />);
    expect(pintadas()).toEqual([...TIPOS_INICIO_POR_DEFECTO]);
  });

  it("omite las secciones ocultas", () => {
    const secciones = [sec(1, "inicio_hero", 0), sec(2, "inicio_banners", 1, false), sec(3, "inicio_resenas", 2)];
    render(<RenderSecciones secciones={secciones} registro={registroFalso} />);
    expect(pintadas()).toEqual(["inicio_hero", "inicio_resenas"]);
  });

  it("respeta el campo orden aunque la lista llegue desordenada y pasa los datos", () => {
    const secciones = [sec(1, "texto", 2, true, { titulo: "Final" }), sec(2, "inicio_blog", 0), sec(3, "inicio_hero", 1)];
    render(<RenderSecciones secciones={secciones} registro={registroFalso} />);
    expect(pintadas()).toEqual(["inicio_blog", "inicio_hero", "texto:Final"]);
  });

  it("ignora un tipo desconocido sin romper la página", () => {
    render(<RenderSecciones secciones={[sec(1, "html_libre", 0), sec(2, "inicio_hero", 1)]} registro={registroFalso} />);
    expect(pintadas()).toEqual(["inicio_hero"]);
  });

  it("con el registro real pinta las secciones genéricas (se cargan diferidas)", async () => {
    render(
      <MemoryRouter>
        <RenderSecciones secciones={[sec(1, "texto", 0, true, { titulo: "Quiénes somos", parrafos: ["Hola"] })]} />
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "Quiénes somos" })).toBeInTheDocument();
  });
});

describe("secciones genéricas", () => {
  it("el texto se pinta como texto, nunca como HTML", () => {
    render(<SeccionTexto datos={{ titulo: "<b>x</b>", parrafos: ["<img src=x onerror=alert(1)>"] }} />);
    expect(screen.getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("un botón con URL javascript: no se convierte en enlace", () => {
    render(
      <MemoryRouter>
        <SeccionLlamadoAccion datos={{ titulo: "Hola", boton_texto: "Clic", boton_url: "javascript:alert(1)" }} />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("rutas del sitio navegan internamente y las externas abren otra pestaña", () => {
    render(
      <MemoryRouter>
        <SeccionTarjetas
          datos={{ items: [{ titulo: "Contacto", url: "/contact" }, { titulo: "Instagram", url: "https://instagram.com/x" }] }}
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: /Contacto/ })).toHaveAttribute("href", "/contact");
    const externo = screen.getByRole("link", { name: /Instagram/ });
    expect(externo).toHaveAttribute("target", "_blank");
    expect(externo).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("preguntas sin respuesta no se muestran; vacías no pintan nada", () => {
    const { container, rerender } = render(<SeccionPreguntas datos={{ items: [{ pregunta: "¿Sin respuesta?" }] }} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SeccionPreguntas datos={{ items: [{ pregunta: "¿Abonos?", respuesta: "Sí" }] }} />);
    expect(screen.getByText("¿Abonos?")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Preguntas frecuentes" })).toBeInTheDocument();
  });
});
