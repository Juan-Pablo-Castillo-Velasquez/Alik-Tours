// Constructor de sitio: editor de páginas del panel (orden de secciones).
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { API } from "../../../../test/msw/handlers";
import { server } from "../../../../test/msw/server";
import { datosVacios, infoTipo, resumenSeccion, validarDatos } from "../../sitio/tiposSeccion";
import EditorPagina from "./EditorPagina";
import { moverSeccion, urlPublica } from "./ordenSecciones";

const pagina = {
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
  secciones: [
    { id: 10, tipo: "texto", orden: 0, visible: true, datos: { titulo: "Historia", parrafos: [] } },
    { id: 11, tipo: "galeria", orden: 1, visible: true, datos: { titulo: "Fotos", imagenes: [] } },
    { id: 12, tipo: "llamado_accion", orden: 2, visible: false, datos: { titulo: "Escríbenos" } },
  ],
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const nombresEnOrden = () =>
  within(screen.getByRole("list", { name: "" }) ?? document.body)
    .getAllByRole("listitem")
    .map((li) => li.querySelector("p")?.textContent);

function montar(respuestaOrden: (ids: number[]) => Response | Promise<Response>) {
  const enviados: number[][] = [];
  server.use(
    http.get(`${API}/api/admin/paginas/1`, () => HttpResponse.json(pagina)),
    http.put(`${API}/api/admin/paginas/1/secciones/orden`, async ({ request }) => {
      const { ids } = (await request.json()) as { ids: number[] };
      enviados.push(ids);
      return respuestaOrden(ids);
    }),
  );
  render(<EditorPagina idPagina={1} onVolver={() => {}} />);
  return enviados;
}

describe("EditorPagina: orden de secciones", () => {
  it("bajar una sección envía el nuevo orden y mantiene el foco en el botón", async () => {
    const usuario = userEvent.setup();
    const enviados = montar((ids) =>
      HttpResponse.json({ ...pagina, secciones: ids.map((id, i) => ({ ...pagina.secciones.find((s) => s.id === id)!, orden: i })) }),
    );
    const bajar = await screen.findByRole("button", { name: "Bajar «Texto»" });
    await usuario.click(bajar);
    await waitFor(() => expect(enviados).toEqual([[11, 10, 12]]));
    expect(nombresEnOrden()).toEqual(["Galería", "Texto", "Llamado a la acción(oculta)"]);
    expect(screen.getByRole("button", { name: "Bajar «Texto»" })).toHaveFocus();
    expect(screen.getByText(/Texto movida a la posición 2 de 3/)).toBeInTheDocument();
  });

  it("al llegar arriba el foco pasa al botón de bajar (el de subir queda deshabilitado)", async () => {
    const usuario = userEvent.setup();
    montar((ids) =>
      HttpResponse.json({ ...pagina, secciones: ids.map((id, i) => ({ ...pagina.secciones.find((s) => s.id === id)!, orden: i })) }),
    );
    await usuario.click(await screen.findByRole("button", { name: "Subir «Galería»" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Subir «Galería»" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Bajar «Galería»" })).toHaveFocus();
  });

  it("si el servidor rechaza el orden, vuelve al orden anterior", async () => {
    const usuario = userEvent.setup();
    const enviados = montar(() => HttpResponse.json({ detail: "No" }, { status: 422 }));
    await usuario.click(await screen.findByRole("button", { name: "Subir «Llamado a la acción»" }));
    await waitFor(() => expect(enviados).toHaveLength(1));
    await waitFor(() => expect(nombresEnOrden()).toEqual(["Texto", "Galería", "Llamado a la acción(oculta)"]));
  });

  it("la primera sección no se puede subir ni la última bajar", async () => {
    montar(() => HttpResponse.json(pagina));
    expect(await screen.findByRole("button", { name: "Subir «Texto»" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Bajar «Llamado a la acción»" })).toBeDisabled();
  });
});

describe("utilidades del editor", () => {
  it("moverSeccion", () => {
    expect(moverSeccion([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moverSeccion([1, 2, 3], 2, -2)).toEqual([3, 1, 2]);
    const lista = [1, 2];
    expect(moverSeccion(lista, 0, -1)).toBe(lista);
    expect(moverSeccion(lista, 5, 1)).toBe(lista);
  });

  it("urlPublica", () => {
    expect(urlPublica({ slug: "inicio", es_inicio: true })).toBe("/");
    expect(urlPublica({ slug: "nosotros", es_inicio: false })).toBe("/p/nosotros");
  });

  it("validarDatos marca HTML, URLs peligrosas y obligatorios, también en listas", () => {
    const tarjetas = infoTipo("tarjetas")!.campos;
    const errores = validarDatos(tarjetas, {
      titulo: "<b>x</b>",
      items: [{ titulo: "", url: "javascript:alert(1)" }, { titulo: "Ok", url: "/contact" }],
    });
    expect(Object.keys(errores).sort()).toEqual(["items.0.titulo", "items.0.url", "titulo"]);
    const texto = infoTipo("texto")!.campos;
    expect(validarDatos(texto, { titulo: "Hola", parrafos: ["<script>"] })).toEqual({ "parrafos.0": "No se permite HTML: escribe solo texto" });
    expect(validarDatos(texto, { titulo: "Hola", parrafos: ["Bien"] })).toEqual({});
  });

  it("datosVacios y resumenSeccion", () => {
    expect(datosVacios(infoTipo("imagen_texto")!.campos)).toMatchObject({ imagen_url: "", lado: "izquierda" });
    expect(resumenSeccion({ titulo: " Hola " })).toBe("Hola");
    expect(resumenSeccion({ items: [1, 2] })).toBe("2 elementos");
    expect(resumenSeccion({ imagenes: [1] })).toBe("1 elemento");
    expect(resumenSeccion({})).toBe("");
  });
});
