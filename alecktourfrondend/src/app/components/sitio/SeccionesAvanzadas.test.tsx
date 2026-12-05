// Bloques del constructor avanzado y diseño por sección: cada bloque nuevo
// se pinta, y nada peligroso (HTML, javascript:, iframes ajenos) pasa.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Seccion } from "../../services/sitio.service";
import { API } from "../../../test/msw/handlers";
import { server } from "../../../test/msw/server";
import { aplicarFormato } from "../admin/sitio/formatoTexto";
import { elegirDestacados, type ItemCatalogo } from "./catalogoDestacados";
import { SeccionContext } from "./contextoSeccion";
import { clasesSeccion, validarEstilo, ESTILO_POR_DEFECTO } from "./estiloSeccion";
import { esMapaValido, extraerSrcIframe, urlInsercionVideo } from "./insercionesSeguras";
import RenderSecciones from "./RenderSecciones";
import {
  SeccionColumnas,
  SeccionContacto,
  SeccionDestacados,
  SeccionHero,
  SeccionMapa,
  SeccionSeparador,
  SeccionTestimonios,
  SeccionTextoEnriquecido,
  SeccionVideo,
} from "./SeccionesAvanzadas";
import { TextoRico } from "./textoRico";
import { analizarTextoRico, errorTextoRico } from "./textoRicoReglas";
import { datosIniciales, infoTipo, TIPOS_SECCION, validarDatos } from "./tiposSeccion";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const conRouter = (ui: React.ReactNode, contexto = { centrado: false, variante: "", editor: false, primera: false }) =>
  render(
    <MemoryRouter>
      <SeccionContext.Provider value={contexto}>{ui}</SeccionContext.Provider>
    </MemoryRouter>,
  );

describe("texto enriquecido (Markdown mínimo, sin HTML)", () => {
  it("convierte negrita, cursiva, enlaces, listas y subtítulos en elementos", () => {
    conRouter(<TextoRico texto={"Hola **mundo** y *viajeros*.\n\n## Incluye\n\n- Vuelo\n- [Hotel](/p/hoteles)\n\n1. Uno\n2. Dos"} />);
    expect(screen.getByText("mundo").tagName).toBe("STRONG");
    expect(screen.getByText("viajeros").tagName).toBe("EM");
    expect(screen.getByRole("heading", { name: "Incluye" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Hotel" })).toHaveAttribute("href", "/p/hoteles");
    expect(screen.getAllByRole("list")).toHaveLength(2);
  });

  it("el HTML se muestra como texto y un enlace javascript: no es enlace", () => {
    conRouter(<TextoRico texto={'<img src=x onerror=alert(1)> [clic](javascript:alert(1))'} />);
    expect(document.querySelector("img")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(/<img src=x onerror=alert\(1\)>/)).toBeInTheDocument();
  });

  it("los enlaces externos abren en otra pestaña sin opener", () => {
    conRouter(<TextoRico texto="[Agencia](https://ejemplo.com)" />);
    expect(screen.getByRole("link", { name: "Agencia" })).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("reglas: bloques y validación espejo del backend", () => {
    expect(analizarTextoRico("a\nb\n\n- x\n- y").map((b) => b.tipo)).toEqual(["parrafo", "lista"]);
    expect(errorTextoRico("<script>")).toMatch(/HTML/);
    expect(errorTextoRico("[x](javascript:1)")).toMatch(/Enlace inválido/);
    expect(errorTextoRico("![a](https://x.co/a.png)")).toMatch(/imágenes/);
    expect(errorTextoRico("**bien** [ok](/contact)")).toBeNull();
  });

  it("los botones de formato envuelven la selección", () => {
    expect(aplicarFormato("hola mundo", 5, 10, "negrita").texto).toBe("hola **mundo**");
    expect(aplicarFormato("uno\ndos", 0, 7, "lista").texto).toBe("- uno\n- dos");
    expect(aplicarFormato("uno\ndos", 0, 7, "numerada").texto).toBe("1. uno\n2. dos");
    expect(aplicarFormato("ver", 0, 3, "enlace").texto).toBe("[ver](https://)");
  });
});

describe("bloques nuevos", () => {
  it("portada: h1 si es la primera sección, botones con rutas seguras", () => {
    conRouter(
      <SeccionHero datos={{ titulo: "Viaja", subtitulo: "Ya", boton_texto: "Ver", boton_url: "/packages", boton2_texto: "Mal", boton2_url: "javascript:x" }} />,
      { centrado: false, variante: "", editor: false, primera: true },
    );
    expect(screen.getByRole("heading", { level: 1, name: "Viaja" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver" })).toHaveAttribute("href", "/packages");
    expect(screen.queryByRole("link", { name: "Mal" })).toBeNull();
  });

  it("texto con formato y columnas", () => {
    conRouter(
      <>
        <SeccionTextoEnriquecido datos={{ titulo: "Historia", contenido: "**Desde** 2010" }} />
        <SeccionColumnas datos={{ columnas: [{ titulo: "Uno", contenido: "a" }, { titulo: "Dos", contenido: "b" }] }} />
      </>,
    );
    expect(screen.getByRole("heading", { name: "Historia" })).toBeInTheDocument();
    expect(screen.getByText("Desde").tagName).toBe("STRONG");
    expect(screen.getByRole("heading", { name: "Dos" })).toBeInTheDocument();
  });

  it("testimonios: sin confirmar el permiso no se muestran al público", () => {
    const items = [{ nombre: "Ana", texto: "Gran viaje", detalle: "Cartagena" }];
    const { container, rerender } = conRouter(<SeccionTestimonios datos={{ items, permiso_confirmado: false }} />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <MemoryRouter>
        <SeccionContext.Provider value={{ centrado: false, variante: "", editor: true, primera: false }}>
          <SeccionTestimonios datos={{ items, permiso_confirmado: false }} />
        </SeccionContext.Provider>
      </MemoryRouter>,
    );
    expect(screen.getByText(/hasta que confirmes que los testimonios son reales/)).toBeInTheDocument();
    rerender(
      <MemoryRouter>
        <SeccionTestimonios datos={{ items, permiso_confirmado: true }} />
      </MemoryRouter>,
    );
    expect(screen.getByText("Gran viaje")).toBeInTheDocument();
  });

  it("video: solo YouTube (sin cookies) o Vimeo", () => {
    conRouter(<SeccionVideo datos={{ titulo: "Tour", url: "https://youtu.be/dQw4w9WgXcQ" }} />);
    expect(screen.getByTitle("Tour")).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(urlInsercionVideo("https://vimeo.com/76979871")).toBe("https://player.vimeo.com/video/76979871?dnt=1");
    expect(urlInsercionVideo("https://evil.com/watch?v=dQw4w9WgXcQ")).toBe("");
    const { container } = conRouter(<SeccionVideo datos={{ url: "javascript:alert(1)" }} />);
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("mapa: solo Google Maps u OpenStreetMap, en iframe con sandbox", () => {
    const url = "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3";
    conRouter(<SeccionMapa datos={{ titulo: "Oficina", url }} />);
    const iframe = screen.getByTitle("Oficina");
    expect(iframe).toHaveAttribute("src", url);
    expect(iframe).toHaveAttribute("sandbox", "allow-scripts allow-same-origin");
    expect(esMapaValido("https://www.openstreetmap.org/export/embed.html?bbox=1,2,3,4")).toBe(true);
    expect(esMapaValido("https://evil.com/maps/embed?pb=1234567890")).toBe(false);
    expect(extraerSrcIframe('<iframe src="https://www.google.com/maps/embed?pb=1&amp;x=2" width="600"></iframe>')).toBe(
      "https://www.google.com/maps/embed?pb=1&x=2",
    );
  });

  it("separador: línea o espacio", () => {
    const { container } = conRouter(<SeccionSeparador datos={{ forma: "linea" }} />);
    expect(container.querySelector("hr")).not.toBeNull();
  });

  it("formulario de contacto: valida y envía al endpoint de contacto", async () => {
    let enviado: unknown = null;
    server.use(
      http.post(`${API}/api/contacto`, async ({ request }) => {
        enviado = await request.json();
        return HttpResponse.json({ ok: true, message: "ok" });
      }),
    );
    const usuario = userEvent.setup();
    conRouter(<SeccionContacto datos={{ titulo: "Escríbenos", asunto: "Cotización", boton_texto: "Enviar" }} />);
    await usuario.click(screen.getByRole("button", { name: "Enviar" }));
    expect(screen.getByText("Escribe tu nombre.")).toBeInTheDocument();
    expect(screen.getByLabelText("Nombre")).toHaveAttribute("aria-invalid", "true");
    await usuario.type(screen.getByLabelText("Nombre"), "Ana");
    await usuario.type(screen.getByLabelText("Correo"), "ana@correo.co");
    await usuario.type(screen.getByLabelText("Mensaje"), "Quiero viajar a Cartagena");
    await usuario.click(screen.getByRole("button", { name: "Enviar" }));
    expect(await screen.findByText(/Recibimos tu mensaje/)).toBeInTheDocument();
    expect(enviado).toEqual({ nombre: "Ana", correo: "ana@correo.co", asunto: "Cotización", mensaje: "Quiero viajar a Cartagena" });
  });

  it("destacados del catálogo: paquetes reales del API elegidos a mano", async () => {
    server.use(
      http.get(`${API}/api/paquetes`, () =>
        HttpResponse.json([
          { id_paquete: 1, nombre_paquete: "Cartagena 4 días", precio_base: 1500000, activo: true, destino_ciudad: "Cartagena" },
          { id_paquete: 2, nombre_paquete: "San Andrés", precio_base: 2000000, activo: true, destino_ciudad: "San Andrés" },
          { id_paquete: 3, nombre_paquete: "Inactivo", precio_base: 1, activo: false },
        ]),
      ),
    );
    conRouter(<SeccionDestacados datos={{ titulo: "Para ti", fuente: "paquetes", modo: "seleccion", ids: [2, 1, 3] }} />);
    const lista = await screen.findByRole("list");
    const enlaces = within(lista).getAllByRole("link");
    expect(enlaces.map((a) => a.getAttribute("href"))).toEqual(["/package/2", "/package/1"]);
    expect(within(lista).getByText("Cartagena 4 días")).toBeInTheDocument();
  });

  it("destacados: por destino sin importar tildes y con límite", () => {
    const items: ItemCatalogo[] = [
      { id: 1, titulo: "A", lugar: "Medellín", imagen: "", precio: null, url: "/package/1" },
      { id: 2, titulo: "B", lugar: "Cali", imagen: "", precio: null, url: "/package/2" },
      { id: 3, titulo: "C", lugar: "medellin", imagen: "", precio: null, url: "/package/3" },
    ];
    expect(elegirDestacados(items, { modo: "filtro", destino: "MEDELLIN", ids: [], limite: 1 }).map((i) => i.id)).toEqual([3]);
    expect(elegirDestacados(items, { modo: "recientes", destino: "", ids: [], limite: 2 }).map((i) => i.id)).toEqual([3, 2]);
  });
});

describe("diseño por sección", () => {
  it("traduce la lista blanca a clases y no pinta URLs peligrosas", () => {
    const c = clasesSeccion("texto", { fondo: "marca", espaciado: "amplio", ancho: "ancho", ocultar_movil: true, animacion: "suave" });
    expect(c.exterior).toContain("sec-fondo-marca");
    expect(c.exterior).toContain("py-20");
    expect(c.exterior).toContain("max-md:hidden");
    expect(c.exterior).toContain("sec-animar");
    expect(c.interior).toContain("max-w-7xl");
    const malo = clasesSeccion("texto", { fondo: "imagen", fondo_imagen_url: "javascript:alert(1)" });
    expect(malo.estiloExterior).toBeUndefined();
    expect(malo.exterior).toContain("sec-fondo-oscuro");
    const bien = clasesSeccion("texto", { fondo: "imagen", fondo_imagen_url: "/uploads/sitio/a.jpg" });
    expect(String(bien.estiloExterior?.backgroundImage)).toContain("/uploads/sitio/a.jpg");
    // Los bloques del inicio solo reciben visibilidad y animación.
    expect(clasesSeccion("inicio_hero", { fondo: "oscuro", ocultar_escritorio: true }).exterior).toBe("md:hidden");
  });

  it("valida combinaciones sin sentido", () => {
    expect(validarEstilo({ ...ESTILO_POR_DEFECTO, fondo: "imagen" })).toMatch(/imagen de fondo/);
    expect(validarEstilo({ ...ESTILO_POR_DEFECTO, ocultar_movil: true, ocultar_escritorio: true })).toMatch(/no se verá nunca/);
    expect(validarEstilo(ESTILO_POR_DEFECTO)).toBeNull();
  });

  it("RenderSecciones aplica la envoltura y la variante (tarjetas en 4 columnas)", async () => {
    const secciones: Seccion[] = [
      { id: 1, tipo: "tarjetas", orden: 0, visible: true, datos: { items: [{ titulo: "Seguro", icono: "escudo" }] }, estilo: { variante: "4", fondo: "claro", alineacion: "centro" } },
    ];
    render(
      <MemoryRouter>
        <RenderSecciones secciones={secciones} />
      </MemoryRouter>,
    );
    await screen.findByText("Seguro");
    const envoltura = document.querySelector('[data-tipo-seccion="tarjetas"]')!;
    expect(envoltura.className).toContain("sec-fondo-claro");
    expect(envoltura.querySelector("ul")!.className).toContain("lg:grid-cols-4");
  });
});

describe("catálogo de bloques del editor", () => {
  it("cada bloque nuevo tiene formulario, categoría y datos iniciales válidos", () => {
    for (const tipo of [
      "hero", "texto_enriquecido", "testimonios", "destacados", "contacto", "mapa", "video", "separador", "columnas",
      "carrusel", "imagen_con_fotos", "banner_imagen", "cifras", "itinerario", "logos", "equipo",
    ]) {
      const info = infoTipo(tipo);
      expect(info, tipo).toBeDefined();
      expect(info!.categoria).not.toBe("inicio");
      expect(validarDatos(info!.campos, datosIniciales(info!)), tipo).toEqual({});
    }
    // Nada de muestra se hace pasar por real: el texto inicial dice "Ejemplo".
    const muestras = TIPOS_SECCION.filter((t) => t.inicial).map((t) => JSON.stringify(t.inicial));
    expect(muestras.join(" ")).not.toMatch(/"nombre":/); // ningún testimonio inventado
    expect(infoTipo("testimonios")!.inicial).toMatchObject({ items: [], permiso_confirmado: false });
  });

  it("valida enlaces de mapa/video y texto con formato en el formulario", () => {
    expect(validarDatos(infoTipo("video")!.campos, { url: "https://evil.com/v" })).toHaveProperty("url");
    expect(validarDatos(infoTipo("mapa")!.campos, { url: "https://evil.com" })).toHaveProperty("url");
    expect(validarDatos(infoTipo("texto_enriquecido")!.campos, { contenido: "[x](javascript:1)" })).toHaveProperty("contenido");
  });
});

it("la vista previa marca la sección elegida y las ocultas se ven atenuadas", async () => {
  const elegidas: number[] = [];
  render(
    <MemoryRouter>
      <RenderSecciones
        secciones={[
          { id: 1, tipo: "separador", orden: 0, visible: false, datos: {}, estilo: {} },
          { id: 2, tipo: "separador", orden: 1, visible: true, datos: {}, estilo: {} },
        ]}
        lienzo={{ seleccionada: 2, onSeleccionar: (id) => elegidas.push(id), nombreDe: () => "Separador" }}
      />
    </MemoryRouter>,
  );
  await waitFor(() => expect(document.querySelectorAll("hr")).toHaveLength(2));
  expect(document.querySelector('[data-seccion-id="1"]')).toHaveAttribute("data-oculta", "true");
  expect(document.querySelector('[data-seccion-id="2"]')).toHaveAttribute("data-seleccionada", "true");
  await userEvent.setup().click(screen.getByRole("button", { name: "Separador · oculta" }));
  expect(elegidas).toEqual([1]);
});
