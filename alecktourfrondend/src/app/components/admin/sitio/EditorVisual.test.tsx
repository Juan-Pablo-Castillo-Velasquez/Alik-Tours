// Editor visual de páginas: seleccionar en la vista previa, insertar con la
// galería, reordenar con teclado, ocultar, borrar con «Deshacer», vista
// previa por dispositivo, autoguardado del borrador y publicar.
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { Toaster } from "sonner";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { API } from "../../../../test/msw/handlers";
import { server } from "../../../../test/msw/server";
import EditorVisual from "./EditorVisual";

const base = () => ({
  id: 1,
  slug: "nosotros",
  titulo: "Nosotros",
  descripcion_seo: null,
  estado: "publicada",
  en_menu: false,
  orden_menu: 0,
  es_inicio: false,
  fecha_actualizacion: null,
  total_secciones: 3,
  tiene_publicacion: true,
  cambios_sin_publicar: false,
  secciones: [
    { id: 10, tipo: "texto", orden: 0, visible: true, datos: { titulo: "Historia", parrafos: ["Desde 2010"] }, estilo: {} },
    { id: 11, tipo: "llamado_accion", orden: 1, visible: true, datos: { titulo: "Escríbenos", boton_texto: "Ir", boton_url: "/contact" }, estilo: {} },
    { id: 12, tipo: "separador", orden: 2, visible: true, datos: { forma: "linea", tamano: "mediano" }, estilo: {} },
  ],
});

type Llamada = { metodo: string; ruta: string; cuerpo: unknown };

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function montar() {
  const llamadas: Llamada[] = [];
  const pagina = base();
  const anotar = async (request: Request) => {
    const url = new URL(request.url);
    const texto = request.method === "GET" || request.method === "DELETE" ? "" : await request.text();
    llamadas.push({ metodo: request.method, ruta: url.pathname, cuerpo: texto ? JSON.parse(texto) : null });
  };
  let siguienteId = 100;
  server.use(
    http.get(`${API}/api/admin/paginas/1`, () => HttpResponse.json(pagina)),
    http.put(`${API}/api/admin/paginas/1/secciones/orden`, async ({ request }) => {
      await anotar(request);
      return HttpResponse.json(pagina);
    }),
    http.put(`${API}/api/admin/paginas/1/secciones/:id/visible`, async ({ request, params }) => {
      await anotar(request);
      return HttpResponse.json({ ...pagina.secciones.find((s) => s.id === Number(params.id)), visible: false });
    }),
    http.put(`${API}/api/admin/paginas/1/secciones/:id`, async ({ request, params }) => {
      await anotar(request);
      const s = pagina.secciones.find((x) => x.id === Number(params.id))!;
      const cuerpo = llamadas[llamadas.length - 1].cuerpo as { datos?: object; estilo?: object };
      return HttpResponse.json({ ...s, ...cuerpo });
    }),
    http.delete(`${API}/api/admin/paginas/1/secciones/:id`, async ({ request }) => {
      await anotar(request);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${API}/api/admin/paginas/1/secciones`, async ({ request }) => {
      await anotar(request);
      const cuerpo = llamadas[llamadas.length - 1].cuerpo as { tipo: string; datos: object; estilo?: object };
      return HttpResponse.json({ id: siguienteId++, tipo: cuerpo.tipo, orden: 0, visible: true, datos: cuerpo.datos ?? {}, estilo: cuerpo.estilo ?? {} }, { status: 201 });
    }),
    http.post(`${API}/api/admin/paginas/1/publicar`, async ({ request }) => {
      await anotar(request);
      return HttpResponse.json({ ...pagina, cambios_sin_publicar: false });
    }),
  );
  render(
    <MemoryRouter>
      <EditorVisual idPagina={1} onVolver={() => {}} modoLienzo="en-linea" />
      <Toaster />
    </MemoryRouter>,
  );
  return llamadas;
}

// Orden de la lista de secciones (por los botones «Subir …» de cada una).
const nombresCapas = () =>
  screen.getAllByRole("button", { name: /^Subir «/ }).map((b) => b.getAttribute("aria-label")!.slice(7, -1));
// Orden en la vista previa.
const ordenLienzo = () => [...document.querySelectorAll<HTMLElement>("[data-tipo-seccion]")].map((e) => e.dataset.tipoSeccion);

describe("EditorVisual", () => {
  it("pinta la página y al tocar una sección de la vista previa abre su formulario", async () => {
    const usuario = userEvent.setup();
    montar();
    const titulo = await screen.findByRole("heading", { name: "Historia" });
    await usuario.click(titulo);
    expect(await screen.findByRole("tab", { name: "Contenido" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("heading", { level: 3, name: "Texto" })).toBeInTheDocument();
    expect(screen.getByLabelText("Título")).toHaveValue("Historia");
    // La sección elegida queda marcada en el lienzo.
    expect(document.querySelector('[data-seccion-id="10"]')).toHaveAttribute("data-seleccionada", "true");
  });

  it("los enlaces de la vista previa no navegan: un clic solo elige la sección", async () => {
    const usuario = userEvent.setup();
    montar();
    const enlace = await screen.findByRole("link", { name: "Ir" });
    await usuario.click(enlace);
    expect(await screen.findByRole("heading", { level: 3, name: "Llamado a la acción" })).toBeInTheDocument();
  });

  it("insertar entre secciones con «+» y la galería de bloques", async () => {
    const usuario = userEvent.setup();
    const llamadas = montar();
    await screen.findByRole("heading", { name: "Historia" });
    const mas = screen.getAllByRole("button", { name: "Agregar sección aquí" });
    await usuario.click(mas[1]); // entre la 1.ª y la 2.ª
    const dialogo = await screen.findByRole("dialog");
    expect(within(dialogo).getByText("Se insertará en la posición 2.")).toBeInTheDocument();
    expect(within(dialogo).getByRole("heading", { name: "Imágenes" })).toBeInTheDocument();
    await usuario.type(within(dialogo).getByLabelText("Buscar bloque"), "video");
    await usuario.click(within(dialogo).getByRole("button", { name: /^Video/ }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === "POST")).toBeTruthy());
    expect(llamadas.find((l) => l.metodo === "POST")?.cuerpo).toMatchObject({ tipo: "video", posicion: 1 });
    await waitFor(() => expect(ordenLienzo()).toEqual(["texto", "video", "llamado_accion", "separador"]));
    // Queda elegida para editarla.
    expect(screen.getByRole("heading", { level: 3, name: "Video" })).toBeInTheDocument();
  });

  it("reordenar con teclado (Bajar) envía el nuevo orden y conserva el foco", async () => {
    const usuario = userEvent.setup();
    const llamadas = montar();
    const bajar = await screen.findByRole("button", { name: "Bajar «Texto»" });
    bajar.focus();
    await usuario.keyboard("{Enter}");
    await waitFor(() => expect(llamadas.find((l) => l.ruta.endsWith("/orden"))?.cuerpo).toEqual({ ids: [11, 10, 12] }));
    expect(nombresCapas()).toEqual(["Llamado a la acción", "Texto", "Separador"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Bajar «Texto»" })).toHaveFocus());
    expect(screen.getByRole("button", { name: "Subir «Llamado a la acción»" })).toBeDisabled();
  });

  it("ocultar una sección la atenúa en la vista previa y lo guarda", async () => {
    const usuario = userEvent.setup();
    const llamadas = montar();
    await usuario.click(await screen.findByRole("button", { name: "Ocultar «Separador»" }));
    await waitFor(() => expect(llamadas.find((l) => l.ruta.endsWith("/visible"))?.cuerpo).toEqual({ visible: false }));
    expect(document.querySelector('[data-seccion-id="12"]')).toHaveAttribute("data-oculta", "true");
    expect(screen.getByRole("button", { name: "Mostrar «Separador»" })).toHaveAttribute("aria-pressed", "true");
  });

  it("borrar pide confirmación y «Deshacer» la recupera en su lugar", async () => {
    const usuario = userEvent.setup();
    const llamadas = montar();
    await usuario.click(await screen.findByRole("button", { name: "Eliminar «Llamado a la acción»" }));
    const confirmacion = await screen.findByRole("alertdialog");
    await usuario.click(within(confirmacion).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(llamadas.some((l) => l.metodo === "DELETE" && l.ruta.endsWith("/secciones/11"))).toBe(true));
    await waitFor(() => expect(nombresCapas()).toEqual(["Texto", "Separador"]));
    await usuario.click(await screen.findByRole("button", { name: "Deshacer" }));
    await waitFor(() =>
      expect(llamadas.find((l) => l.metodo === "POST")?.cuerpo).toMatchObject({ tipo: "llamado_accion", posicion: 1, visible: true }),
    );
    await waitFor(() => expect(nombresCapas()).toEqual(["Texto", "Llamado a la acción", "Separador"]));
  });

  it("vista previa por dispositivo: computador, tableta y celular", async () => {
    const usuario = userEvent.setup();
    montar();
    await screen.findByRole("heading", { name: "Historia" });
    const lienzo = () => document.querySelector("[data-dispositivo]");
    expect(lienzo()).toHaveAttribute("data-dispositivo", "escritorio");
    await usuario.click(screen.getByRole("button", { name: "Celular" }));
    expect(lienzo()).toHaveAttribute("data-dispositivo", "movil");
    expect(screen.getByRole("button", { name: "Celular" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("marco-dispositivo").style.width).toBe("390px");
    await usuario.click(screen.getByRole("button", { name: "Tableta" }));
    expect(screen.getByTestId("marco-dispositivo").style.width).toBe("768px");
  });

  it("editar el contenido se autoguarda en el borrador y se publica aparte", async () => {
    const usuario = userEvent.setup();
    const llamadas = montar();
    await usuario.click(await screen.findByRole("button", { name: /^1\. Texto/ }));
    const titulo = screen.getByLabelText("Título");
    await usuario.clear(titulo);
    await usuario.type(titulo, "Nuestra historia");
    // La vista previa cambia al instante, antes de guardar.
    expect(screen.getByRole("heading", { name: "Nuestra historia" })).toBeInTheDocument();
    await waitFor(() => expect(llamadas.some((l) => l.metodo === "PUT" && l.ruta.endsWith("/secciones/10"))).toBe(true), { timeout: 3000 });
    const put = llamadas.filter((l) => l.ruta.endsWith("/secciones/10")).at(-1);
    expect(put?.cuerpo).toMatchObject({ datos: { titulo: "Nuestra historia" } });
    expect(llamadas.some((l) => l.ruta.endsWith("/publicar"))).toBe(false);
    await usuario.click(screen.getByRole("button", { name: "Publicar" }));
    await waitFor(() => expect(llamadas.some((l) => l.ruta.endsWith("/publicar"))).toBe(true));
    expect(await screen.findByText(/los cambios ya están en el sitio/)).toBeInTheDocument();
  });

  it("no guarda contenido inválido (HTML) y muestra el error en el campo", async () => {
    const usuario = userEvent.setup();
    const llamadas = montar();
    await usuario.click(await screen.findByRole("button", { name: /^1\. Texto/ }));
    const titulo = screen.getByLabelText("Título");
    await usuario.clear(titulo);
    await usuario.type(titulo, "<b>hola</b>");
    expect(await screen.findByText("No se permite HTML: escribe solo texto")).toBeInTheDocument();
    await act(() => new Promise((r) => setTimeout(r, 900)));
    expect(llamadas.some((l) => l.ruta.endsWith("/secciones/10") && JSON.stringify(l.cuerpo).includes("<"))).toBe(false);
  });

  it("el diseño de la sección se cambia con opciones seguras", async () => {
    const usuario = userEvent.setup();
    const llamadas = montar();
    await usuario.click(await screen.findByRole("button", { name: /^1\. Texto/ }));
    await usuario.click(screen.getByRole("tab", { name: "Diseño" }));
    await usuario.click(screen.getByRole("radio", { name: "Color de marca" }));
    await usuario.click(screen.getByRole("radio", { name: "Amplio" }));
    await usuario.click(screen.getByLabelText(/Ocultar en celulares/));
    const envoltura = document.querySelector('[data-seccion-id="10"] [data-tipo-seccion]');
    expect(envoltura?.className).toContain("sec-fondo-marca");
    expect(envoltura?.className).toContain("max-md:hidden");
    await waitFor(() => expect(llamadas.some((l) => l.ruta.endsWith("/secciones/10"))).toBe(true), { timeout: 3000 });
    expect(llamadas.filter((l) => l.ruta.endsWith("/secciones/10")).at(-1)?.cuerpo).toMatchObject({
      estilo: { fondo: "marca", espaciado: "amplio", ocultar_movil: true },
    });
  });

  it.each(["carrusel", "imagen_con_fotos", "banner_imagen", "cifras", "itinerario", "logos", "equipo"])(
    "el panel «Agregar» inserta %s con un clic debajo de la sección elegida",
    async (tipo) => {
      const usuario = userEvent.setup();
      const llamadas = montar();
      await usuario.click(await screen.findByRole("heading", { name: "Historia" }));
      await usuario.click(screen.getByRole("button", { name: /Agregar debajo/ }));
      const panel = await screen.findByTestId("panel-agregar");
      expect(within(panel).getByText(/debajo de «Texto»/)).toBeInTheDocument();
      const info = (await import("../../sitio/tiposSeccion")).infoTipo(tipo)!;
      await usuario.click(within(panel).getByRole("button", { name: new RegExp(`^${info.nombre}`) }));
      await waitFor(() => expect(llamadas.find((l) => l.metodo === "POST")).toBeTruthy());
      expect(llamadas.find((l) => l.metodo === "POST")?.cuerpo).toMatchObject({ tipo, posicion: 1 });
      await waitFor(() => expect(ordenLienzo()).toEqual(["texto", tipo, "llamado_accion", "separador"]));
      expect(screen.getByRole("heading", { level: 3, name: info.nombre })).toBeInTheDocument();
    },
  );

  it("el panel «Agregar» sin selección inserta al final y agrupa los componentes", async () => {
    const usuario = userEvent.setup();
    const llamadas = montar();
    await screen.findByRole("heading", { name: "Historia" });
    await usuario.click(screen.getByRole("tab", { name: /Agregar/ }));
    const panel = screen.getByTestId("panel-agregar");
    for (const grupo of ["Portadas", "Texto", "Imágenes", "Galerías y carruseles", "Viajes", "Contacto"]) {
      expect(within(panel).getByRole("heading", { name: grupo })).toBeInTheDocument();
    }
    expect(within(panel).getByText(/al final de la página/)).toBeInTheDocument();
    await usuario.click(within(panel).getByRole("button", { name: /^Carrusel/ }));
    await waitFor(() => expect(llamadas.find((l) => l.metodo === "POST")?.cuerpo).toMatchObject({ tipo: "carrusel", posicion: 3 }));
  });

  it("los ítems de una lista se reordenan con el teclado desde la manija", async () => {
    const usuario = userEvent.setup();
    montar();
    await screen.findByRole("heading", { name: "Historia" });
    await usuario.click(screen.getByRole("tab", { name: /Agregar/ }));
    await usuario.click(within(screen.getByTestId("panel-agregar")).getByRole("button", { name: /^Carrusel/ }));
    const manija = await screen.findByRole("button", { name: "Mover diapositiva 1" });
    expect(screen.getByRole("button", { name: /Diapositiva 1.*Playas del Caribe/ })).toBeInTheDocument();
    manija.focus();
    await usuario.keyboard("{ArrowDown}");
    await waitFor(() => expect(screen.getByRole("button", { name: /Diapositiva 1.*Montañas y café/ })).toBeInTheDocument());
    expect(screen.getByText("Diapositiva 1 movida a la posición 2 de 2.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Mover diapositiva 2" })).toHaveFocus());
    // Las opciones avanzadas quedan plegadas en «Más opciones».
    expect(screen.getAllByText("Más opciones").length).toBeGreaterThan(0);
  });
});
