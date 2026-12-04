// Registro público de agencias: pasos, subdominio en vivo, aceptación
// obligatoria, honeypot y pantalla "Revisa tu correo".
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { API } from "../../test/msw/handlers";
import { saasHandlers } from "../../test/msw/saas";
import { server } from "../../test/msw/server";
import RegistroAgencia from "./RegistroAgencia";

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function abrir(ruta = "/registro-agencia") {
  server.use(...saasHandlers());
  return render(
    <MemoryRouter initialEntries={[ruta]}>
      <RegistroAgencia />
    </MemoryRouter>,
  );
}

async function pasoAgencia(user: ReturnType<typeof userEvent.setup>, nombre = "Viajes Sol") {
  await user.type(screen.getByLabelText("Nombre comercial de la agencia"), nombre);
  await user.type(screen.getByLabelText("Ciudad"), "Cali");
}

async function pasoAdministrador(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Nombre"), "Ana");
  await user.type(screen.getByLabelText("Apellido"), "Pérez");
  await user.type(screen.getByLabelText("Correo"), "ana@sol.test");
  await user.type(screen.getByLabelText("Celular"), "3001234567");
  await user.type(screen.getByLabelText("Contraseña"), "Clave123");
  await user.type(screen.getByLabelText("Repite la contraseña"), "Clave123");
}

describe("RegistroAgencia", () => {
  it("sugiere el subdominio, muestra la URL y confirma que está libre", async () => {
    const user = userEvent.setup();
    abrir();
    await user.type(screen.getByLabelText("Nombre comercial de la agencia"), "Viajes Sol");
    expect(screen.getByLabelText("Subdominio")).toHaveValue("viajes-sol");
    expect(screen.getAllByText(/^viajes-sol\./)[0]).toBeInTheDocument();
    expect(await screen.findByText("Disponible")).toBeInTheDocument();
  });

  it("un subdominio ocupado muestra el motivo y no deja continuar", async () => {
    const user = userEvent.setup();
    abrir();
    await pasoAgencia(user, "Viajes Andes");
    expect(await screen.findByText("Este subdominio no está disponible")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("heading", { name: /Paso 1 de 3/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Subdominio")).toHaveAttribute("aria-invalid", "true");
    // Las sugerencias del servidor se pueden usar con un clic.
    await user.click(screen.getByRole("button", { name: "viajes-andes-co" }));
    expect(screen.getByLabelText("Subdominio")).toHaveValue("viajes-andes-co");
    expect(await screen.findByText("Disponible")).toBeInTheDocument();
  });

  it("un subdominio reservado se rechaza sin consultar al servidor", async () => {
    const user = userEvent.setup();
    abrir();
    const slug = screen.getByLabelText("Subdominio");
    await user.type(slug, "admin");
    await user.tab();
    expect(await screen.findByText("Este subdominio no está disponible.")).toBeInTheDocument();
    expect(screen.queryByText("Disponible")).not.toBeInTheDocument();
  });

  it("valida en vivo y exige aceptar los dos documentos antes de crear la cuenta", async () => {
    let enviado = false;
    const user = userEvent.setup();
    abrir("/registro-agencia?plan=inicial");
    server.use(
      http.post(`${API}/api/registro-agencia`, () => {
        enviado = true;
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    // Paso 1 vacío: errores y foco en el primer campo con error.
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await waitFor(() => expect(screen.getByLabelText("Nombre comercial de la agencia")).toHaveFocus());
    expect(screen.getByText(/Escribe el nombre comercial/)).toBeInTheDocument();

    await pasoAgencia(user);
    await screen.findByText("Disponible");
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByRole("heading", { name: /Paso 2 de 3: Administrador/ })).toHaveFocus();

    await user.type(screen.getByLabelText("Contraseña"), "clave");
    await user.tab();
    expect(screen.getByText(/una mayúscula, una minúscula y un número/)).toBeInTheDocument();
    await user.clear(screen.getByLabelText("Contraseña"));
    await pasoAdministrador(user);
    await user.click(screen.getByRole("button", { name: "Continuar" }));

    expect(await screen.findByRole("heading", { name: /Paso 3 de 3/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Plan que te interesa")).toHaveValue("inicial");
    const terminos = screen.getByRole("checkbox", { name: /Términos del servicio/ });
    const datos = screen.getByRole("checkbox", { name: /Acuerdo de tratamiento de datos/ });
    expect(terminos).not.toBeChecked();
    expect(datos).not.toBeChecked();
    expect(screen.getByRole("link", { name: /Términos del servicio \(se abre/ })).toHaveAttribute("href", "/terminos-plataforma");
    expect(screen.getByRole("link", { name: /Acuerdo de tratamiento de datos \(se abre/ })).toHaveAttribute("href", "/tratamiento-datos-plataforma");

    await user.click(screen.getByRole("button", { name: "Crear mi agencia" }));
    expect(screen.getByText(/debes aceptar los Términos del servicio/)).toBeInTheDocument();
    expect(screen.getByText(/debes aceptar el Acuerdo de tratamiento de datos/)).toBeInTheDocument();
    expect(enviado).toBe(false);
  });

  it("crea la agencia con los datos normalizados y muestra «Revisa tu correo»", async () => {
    let cuerpo: Record<string, unknown> = {};
    const user = userEvent.setup();
    abrir();
    server.use(
      http.post(`${API}/api/registro-agencia`, async ({ request }) => {
        cuerpo = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ slug: "viajes-sol", correo: "ana@sol.test", estado: "pendiente_verificacion" }, { status: 201 });
      }),
    );
    await pasoAgencia(user);
    await screen.findByText("Disponible");
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await pasoAdministrador(user);
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await user.click(screen.getByRole("checkbox", { name: /Términos del servicio/ }));
    await user.click(screen.getByRole("checkbox", { name: /Acuerdo de tratamiento de datos/ }));
    await user.click(screen.getByRole("button", { name: "Crear mi agencia" }));

    expect(await screen.findByRole("heading", { name: "Revisa tu correo" })).toHaveFocus();
    expect(screen.getByText("an•••@sol.test")).toBeInTheDocument();
    // Cuerpo de docs/API-SAAS.md §4.
    expect(cuerpo).toEqual({
      nombre_agencia: "Viajes Sol",
      slug: "viajes-sol",
      nombre_admin: "Ana Pérez",
      correo: "ana@sol.test",
      password: "Clave123",
      telefono: "+573001234567",
      pais: "Colombia",
      ciudad: "Cali",
      plan_interes: "profesional",
      acepta_terminos: true,
      acepta_tratamiento_datos: true,
      terminos_version: "2026-12-02",
      tratamiento_datos_version: "2026-12-02",
      sitio_web: "",
    });

    await user.click(screen.getByRole("button", { name: /Reenviar el correo/ }));
    expect(await screen.findByText(/Te enviamos un correo nuevo/)).toBeInTheDocument();
  });

  it("si el servidor dice que el correo ya existe, vuelve al paso del administrador", async () => {
    const user = userEvent.setup();
    abrir();
    server.use(
      http.post(`${API}/api/registro-agencia`, () =>
        HttpResponse.json({ detail: "Ese correo ya administra otra agencia.", codigo: "correo_en_uso" }, { status: 409 }),
      ),
    );
    await pasoAgencia(user);
    await screen.findByText("Disponible");
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await pasoAdministrador(user);
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await user.click(screen.getByRole("checkbox", { name: /Términos del servicio/ }));
    await user.click(screen.getByRole("checkbox", { name: /Acuerdo de tratamiento de datos/ }));
    await user.click(screen.getByRole("button", { name: "Crear mi agencia" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: /Paso 2 de 3/ })).toBeInTheDocument());
    expect(screen.getByLabelText("Correo")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(/Corrígelo en el paso «Administrador»/)).toBeInTheDocument();
  });

  it("el límite de registros por IP se explica sin culpar a un campo", async () => {
    const user = userEvent.setup();
    abrir();
    server.use(http.post(`${API}/api/registro-agencia`, () => HttpResponse.json({ detail: "Demasiadas" }, { status: 429 })));
    await pasoAgencia(user);
    await screen.findByText("Disponible");
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await pasoAdministrador(user);
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await user.click(screen.getByRole("checkbox", { name: /Términos del servicio/ }));
    await user.click(screen.getByRole("checkbox", { name: /Acuerdo de tratamiento de datos/ }));
    await user.click(screen.getByRole("button", { name: "Crear mi agencia" }));
    expect(await screen.findByText(/demasiados registros desde tu conexión/)).toBeInTheDocument();
  });

  it("si cambiaron los documentos legales, pide aceptarlos de nuevo", async () => {
    const user = userEvent.setup();
    abrir();
    server.use(
      http.post(`${API}/api/registro-agencia`, () =>
        HttpResponse.json(
          { detail: "Versiones viejas", codigo: "version_desactualizada", terminos_version: "2027-01-01", tratamiento_datos_version: "2027-01-01" },
          { status: 422 },
        ),
      ),
    );
    await pasoAgencia(user);
    await screen.findByText("Disponible");
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await pasoAdministrador(user);
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await user.click(screen.getByRole("checkbox", { name: /Términos del servicio/ }));
    await user.click(screen.getByRole("checkbox", { name: /Acuerdo de tratamiento de datos/ }));
    await user.click(screen.getByRole("button", { name: "Crear mi agencia" }));
    expect(await screen.findByText(/Los documentos legales se actualizaron/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Términos del servicio/ })).not.toBeChecked();
  });
});
