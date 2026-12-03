// Logo y favicon por archivo en "Sitio web" > Identidad.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { API } from "../../../../test/msw/handlers";
import { server } from "../../../../test/msw/server";
import { SITIO_POR_DEFECTO } from "../../../context/sitioIdentidad";
import SubidaImagenSitio, { validarImagenSitio } from "./SubidaImagenSitio";
import TabIdentidad from "./TabIdentidad";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const archivo = (nombre: string, tipo: string, bytes = 10) => new File([new Uint8Array(bytes)], nombre, { type: tipo });

describe("validarImagenSitio", () => {
  it("acepta PNG, JPG y WebP de hasta 1 MB y rechaza SVG, otros tipos y archivos grandes", () => {
    expect(validarImagenSitio(archivo("a.png", "image/png"))).toBeNull();
    expect(validarImagenSitio(archivo("a.jpg", "image/jpeg"))).toBeNull();
    expect(validarImagenSitio(archivo("a.webp", "image/webp"))).toBeNull();
    expect(validarImagenSitio(archivo("a.svg", "image/svg+xml"))).toMatch(/SVG/);
    expect(validarImagenSitio(archivo("a.svg", ""))).toMatch(/SVG/);
    expect(validarImagenSitio(archivo("a.gif", "image/gif"))).toMatch(/PNG, JPG o WebP/);
    expect(validarImagenSitio(archivo("a.png", "image/png", 1024 * 1024 + 1))).toMatch(/1 MB/);
  });
});

describe("SubidaImagenSitio", () => {
  it("sube, muestra la vista previa y avisa la nueva identidad", async () => {
    let tipoContenido: string | null = null;
    server.use(
      http.post(`${API}/api/admin/sitio/imagen/logo`, ({ request }) => {
        tipoContenido = request.headers.get("content-type");
        return HttpResponse.json({ ...SITIO_POR_DEFECTO, logo_url: "/uploads/sitio/nuevo.png" });
      }),
    );
    const onCambio = vi.fn();
    const { rerender } = render(<SubidaImagenSitio tipo="logo" etiqueta="Logo" ayuda="Ayuda" url="" onCambio={onCambio} />);
    expect(screen.getByText("Subir imagen")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Subir imagen"), { target: { files: [archivo("logo.png", "image/png")] } });
    await waitFor(() => expect(onCambio).toHaveBeenCalledWith(expect.objectContaining({ logo_url: "/uploads/sitio/nuevo.png" })));
    expect(tipoContenido).toMatch(/^multipart\/form-data/);

    rerender(<SubidaImagenSitio tipo="logo" etiqueta="Logo" ayuda="Ayuda" url="/uploads/sitio/nuevo.png" onCambio={onCambio} />);
    expect(screen.getByAltText("Vista previa del logo")).toHaveAttribute("src", "http://api.test/uploads/sitio/nuevo.png");
    expect(screen.getByText("Reemplazar")).toBeInTheDocument();
  });

  it("rechaza un SVG sin llamar al servidor", () => {
    const onCambio = vi.fn();
    render(<SubidaImagenSitio tipo="logo" etiqueta="Logo" ayuda="Ayuda" url="" onCambio={onCambio} />);
    fireEvent.change(screen.getByLabelText("Subir imagen"), { target: { files: [archivo("x.svg", "image/svg+xml")] } });
    expect(screen.getByRole("alert")).toHaveTextContent("SVG no se admite");
    expect(onCambio).not.toHaveBeenCalled();
  });

  it("muestra el error del servidor (tipo real inválido)", async () => {
    server.use(
      http.post(`${API}/api/admin/sitio/imagen/favicon`, () =>
        HttpResponse.json({ detail: "Sube una imagen PNG, JPG o WebP (SVG no se admite por seguridad)." }, { status: 422 }),
      ),
    );
    render(<SubidaImagenSitio tipo="favicon" etiqueta="Favicon" ayuda="Ayuda" url="" onCambio={() => {}} />);
    fireEvent.change(screen.getByLabelText("Subir imagen"), { target: { files: [archivo("f.png", "image/png")] } });
    expect(await screen.findByRole("alert")).toHaveTextContent("PNG, JPG o WebP");
  });

  it("quitar pide confirmación y deja el campo vacío", async () => {
    server.use(http.delete(`${API}/api/admin/sitio/imagen/logo`, () => HttpResponse.json({ ...SITIO_POR_DEFECTO, logo_url: null })));
    const confirmar = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const onCambio = vi.fn();
    render(<SubidaImagenSitio tipo="logo" etiqueta="Logo" ayuda="Ayuda" url="/uploads/sitio/a.png" onCambio={onCambio} />);
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(confirmar).toHaveBeenCalledTimes(1));
    expect(onCambio).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }));
    await waitFor(() => expect(onCambio).toHaveBeenCalledWith(expect.objectContaining({ logo_url: null })));
  });

  it("si la imagen guardada no carga, lo avisa", () => {
    render(<SubidaImagenSitio tipo="logo" etiqueta="Logo" ayuda="Ayuda" url="/uploads/sitio/rota.png" onCambio={() => {}} />);
    fireEvent.error(screen.getByAltText("Vista previa del logo"));
    expect(screen.getByText("No se pudo cargar la imagen guardada.")).toBeInTheDocument();
  });
});

describe("TabIdentidad con subida de logo", () => {
  it("al subir el logo actualiza la URL del formulario sin perder lo que se está editando", async () => {
    server.use(
      http.get(`${API}/api/admin/sitio`, () => HttpResponse.json({ ...SITIO_POR_DEFECTO, nombre_comercial: "Agencia Demo" })),
      http.post(`${API}/api/admin/sitio/imagen/logo`, () =>
        HttpResponse.json({ ...SITIO_POR_DEFECTO, nombre_comercial: "Agencia Demo", logo_url: "/uploads/sitio/l.png" }),
      ),
      http.get(`${API}/api/sitio`, () => HttpResponse.json({ ...SITIO_POR_DEFECTO, nombre_comercial: "Agencia Demo" })),
      http.get(`${API}/api/paginas/menu`, () => HttpResponse.json([])),
    );
    render(<TabIdentidad />);
    const nombre = await screen.findByLabelText(/Nombre comercial/);
    fireEvent.change(nombre, { target: { value: "Agencia Demo Editada" } });
    // El logo por defecto ya existe: su botón dice "Reemplazar".
    fireEvent.change(screen.getByLabelText("Reemplazar"), { target: { files: [archivo("l.png", "image/png")] } });
    await waitFor(() => expect(screen.getByLabelText("URL del logo")).toHaveValue("/uploads/sitio/l.png"));
    expect(screen.getByLabelText(/Nombre comercial/)).toHaveValue("Agencia Demo Editada");
  });
});
