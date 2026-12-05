// Gestión de páginas: búsqueda, filtros, acciones masivas, papelera,
// plantillas al crear, y el editor de menús.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Toaster } from "sonner";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { API } from "../../../../test/msw/handlers";
import { server } from "../../../../test/msw/server";
import TabMenu from "./TabMenu";
import TabPaginas from "./TabPaginas";

const pag = (id: number, titulo: string, estado: string, extra: object = {}) => ({
  id,
  slug: titulo.toLowerCase().replace(/\s+/g, "-"),
  titulo,
  descripcion_seo: null,
  estado,
  en_menu: false,
  orden_menu: 0,
  es_inicio: false,
  fecha_actualizacion: null,
  total_secciones: 2,
  tiene_publicacion: estado !== "borrador",
  cambios_sin_publicar: false,
  ...extra,
});

const PAGINAS = [
  pag(1, "Inicio", "publicada", { es_inicio: true, slug: "inicio" }),
  pag(2, "Nosotros", "publicada", { cambios_sin_publicar: true }),
  pag(3, "Promo Navidad", "borrador", { publicar_en: "2027-12-01T15:00:00" }),
  pag(4, "Destino Cartagena", "oculta"),
];

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function montar() {
  const acciones: unknown[] = [];
  const creadas: unknown[] = [];
  server.use(
    http.get(`${API}/api/admin/paginas`, ({ request }) =>
      new URL(request.url).searchParams.get("papelera") === "true"
        ? HttpResponse.json([pag(9, "Vieja", "borrador", { eliminado_en: "2026-11-01T10:00:00" })])
        : HttpResponse.json(PAGINAS),
    ),
    http.post(`${API}/api/admin/paginas/acciones`, async ({ request }) => {
      const cuerpo = (await request.json()) as { ids: number[] };
      acciones.push(cuerpo);
      return HttpResponse.json({ aplicadas: cuerpo.ids, omitidas: [] });
    }),
    http.post(`${API}/api/admin/paginas`, async ({ request }) => {
      creadas.push(await request.json());
      return HttpResponse.json({ ...pag(20, "Nueva", "borrador"), secciones: [] }, { status: 201 });
    }),
  );
  const editadas: number[] = [];
  render(
    <>
      <TabPaginas onEditar={(id) => editadas.push(id)} />
      <Toaster />
    </>,
  );
  return { acciones, creadas, editadas };
}

const titulos = () => screen.getAllByRole("checkbox", { name: /^Elegir «/ }).map((c) => c.getAttribute("aria-label")!.slice(8, -1));

describe("TabPaginas", () => {
  it("busca y filtra por estado (programadas, sin publicar)", async () => {
    const usuario = userEvent.setup();
    montar();
    await screen.findByText("Nosotros");
    expect(titulos()).toEqual(["Inicio", "Nosotros", "Promo Navidad", "Destino Cartagena"]);
    // Plural bien escrito (antes decía "2 secciónes").
    expect(screen.getAllByText(/· 2 secciones$/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/secciónes/)).not.toBeInTheDocument();
    await usuario.type(screen.getByLabelText("Buscar páginas"), "cartagena");
    expect(titulos()).toEqual(["Destino Cartagena"]);
    await usuario.clear(screen.getByLabelText("Buscar páginas"));
    await usuario.click(screen.getByRole("button", { name: /^Programadas/ }));
    expect(titulos()).toEqual(["Promo Navidad"]);
    await usuario.click(screen.getByRole("button", { name: /^Con cambios sin publicar/ }));
    expect(titulos()).toEqual(["Nosotros"]);
  });

  it("acciones masivas: elegir todas (menos el inicio) y mover a la papelera", async () => {
    const usuario = userEvent.setup();
    const { acciones } = montar();
    await screen.findByText("Nosotros");
    expect(screen.getByRole("checkbox", { name: "Elegir «Inicio»" })).toBeDisabled();
    await usuario.click(screen.getByRole("checkbox", { name: "Elegir todas las páginas de la lista" }));
    const barra = screen.getByRole("region", { name: "Acciones para las páginas elegidas" });
    expect(within(barra).getByText("3 elegidas")).toBeInTheDocument();
    await usuario.click(within(barra).getByRole("button", { name: /Mover a la papelera/ }));
    await waitFor(() => expect(acciones).toEqual([{ ids: [2, 3, 4], accion: "papelera" }]));
  });

  it("la papelera lista lo eliminado con restaurar", async () => {
    const usuario = userEvent.setup();
    const { acciones } = montar();
    await screen.findByText("Nosotros");
    await usuario.click(screen.getByRole("button", { name: /Papelera/ }));
    expect(await screen.findByText("Vieja")).toBeInTheDocument();
    await usuario.click(screen.getByRole("checkbox", { name: "Elegir «Vieja»" }));
    await usuario.click(within(screen.getByRole("region", { name: "Acciones para las páginas elegidas" })).getByRole("button", { name: "Restaurar" }));
    await waitFor(() => expect(acciones).toEqual([{ ids: [9], accion: "restaurar" }]));
  });

  it("crear desde una plantilla abre el editor", async () => {
    const usuario = userEvent.setup();
    const { creadas, editadas } = montar();
    await screen.findByText("Nosotros");
    await usuario.click(screen.getByRole("button", { name: "Nueva página" }));
    const dialogo = await screen.findByRole("dialog");
    await usuario.click(within(dialogo).getByRole("radio", { name: /Destino/ }));
    await usuario.type(within(dialogo).getByLabelText("Título"), "Destino San Andrés");
    await usuario.click(within(dialogo).getByRole("button", { name: "Crear y editar" }));
    await waitFor(() => expect(editadas).toEqual([20]));
    expect(creadas[0]).toMatchObject({ titulo: "Destino San Andrés", plantilla: "destino", estado: "borrador" });
  });
});

describe("TabMenu", () => {
  it("personaliza el menú del pie con una página y un enlace del sitio", async () => {
    let guardado: unknown = null;
    server.use(
      http.get(`${API}/api/admin/sitio/menus`, () => HttpResponse.json({ principal: null, pie: null })),
      http.get(`${API}/api/admin/paginas`, () => HttpResponse.json(PAGINAS)),
      http.put(`${API}/api/admin/sitio/menus`, async ({ request }) => {
        guardado = await request.json();
        return HttpResponse.json(guardado);
      }),
      http.get(`${API}/api/sitio`, () => HttpResponse.json({ nombre_comercial: "Alik Tours" })),
      http.get(`${API}/api/paginas/menu`, () => HttpResponse.json([])),
      http.get(`${API}/api/sitio/menus`, () => HttpResponse.json({ principal: null, pie: null })),
    );
    const usuario = userEvent.setup();
    render(<TabMenu />);
    const pie = await screen.findByRole("region", { name: "Enlaces del pie de página" });
    await usuario.click(within(pie).getByRole("button", { name: "Personalizar" }));
    // Arranca desde el menú de siempre; se quita uno y se agrega una página.
    await usuario.click(within(pie).getByRole("button", { name: "Quitar «Inicio» del menú" }));
    await usuario.selectOptions(within(pie).getByLabelText("Enlace para agregar"), "p:2");
    await usuario.click(within(pie).getByRole("button", { name: "Agregar" }));
    await usuario.type(within(pie).getByLabelText("Texto del enlace «Nosotros»"), "Quiénes somos");
    await usuario.click(screen.getByRole("button", { name: "Guardar menú" }));
    await waitFor(() => expect(guardado).not.toBeNull());
    const { pie: items, principal } = guardado as { pie: { tipo: string }[]; principal: null };
    expect(principal).toBeNull();
    expect(items[0]).toEqual({ tipo: "fijo", clave: "vuelos", etiqueta: "" });
    expect(items.at(-1)).toEqual({ tipo: "pagina", id_pagina: 2, etiqueta: "Quiénes somos" });
  });
});
