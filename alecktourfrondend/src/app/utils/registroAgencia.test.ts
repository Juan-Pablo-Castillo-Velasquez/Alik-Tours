import { describe, expect, it } from "vitest";
import {
  campoDeErrorServidor,
  enmascararCorreo,
  normalizarCelular,
  validarCampo,
  validarPaso,
  type DatosRegistroAgencia,
} from "./registroAgencia";

const ok: DatosRegistroAgencia = {
  nombre_agencia: "Viajes Sol",
  slug: "viajes-sol",
  pais: "Colombia",
  ciudad: "Cali",
  nombre: "Ana",
  apellido: "Pérez",
  correo_electronico: "ana@sol.test",
  celular: "300 123 4567",
  password: "Clave123",
  confirmar_password: "Clave123",
  plan_interes: "profesional",
  acepta_terminos: true,
  acepta_tratamiento_datos: true,
};

describe("registroAgencia", () => {
  it("un formulario completo no tiene errores en ningún paso", () => {
    for (const paso of [0, 1, 2]) expect(validarPaso(paso, ok)).toEqual({});
  });

  it("las casillas legales son obligatorias", () => {
    const e = validarPaso(2, { ...ok, acepta_terminos: false, acepta_tratamiento_datos: false });
    expect(e.acepta_terminos).toMatch(/Términos del servicio/);
    expect(e.acepta_tratamiento_datos).toMatch(/Acuerdo de tratamiento/);
  });

  it("valida textos, correo, contraseña y su confirmación", () => {
    expect(validarCampo("nombre_agencia", { ...ok, nombre_agencia: "" })).toMatch(/Escribe/);
    expect(validarCampo("nombre_agencia", { ...ok, nombre_agencia: "A" })).toMatch(/al menos 2/);
    expect(validarCampo("ciudad", { ...ok, ciudad: "x".repeat(61) })).toMatch(/máximo 60/);
    expect(validarCampo("pais", { ...ok, pais: "" })).toMatch(/país/);
    expect(validarCampo("correo_electronico", { ...ok, correo_electronico: "" })).toMatch(/Escribe/);
    expect(validarCampo("correo_electronico", { ...ok, correo_electronico: "ana@" })).toMatch(/Revisa/);
    expect(validarCampo("password", { ...ok, password: "" })).toMatch(/Crea/);
    expect(validarCampo("password", { ...ok, password: "clave" })).toMatch(/mayúscula/);
    expect(validarCampo("confirmar_password", { ...ok, confirmar_password: "" })).toMatch(/Repite/);
    expect(validarCampo("confirmar_password", { ...ok, confirmar_password: "Otra123" })).toMatch(/no coinciden/);
    expect(validarCampo("slug", { ...ok, slug: "admin" })).toMatch(/no está disponible/);
  });

  it("normaliza y valida el celular en formato E.164", () => {
    expect(normalizarCelular("300 123 4567")).toBe("+573001234567");
    expect(normalizarCelular("+1 (555) 010-0000")).toBe("+15550100000");
    expect(normalizarCelular("0034 600 000 000")).toBe("+34600000000");
    expect(normalizarCelular("")).toBe("");
    expect(validarCampo("celular", { ...ok, celular: "" })).toMatch(/Escribe/);
    expect(validarCampo("celular", { ...ok, celular: "601 123 45" })).toMatch(/10 dígitos/);
    expect(validarCampo("celular", { ...ok, celular: "+1 555 010 0000" })).toBeUndefined();
    expect(validarCampo("celular", { ...ok, celular: "+1 55" })).toMatch(/indicativo/);
  });

  it("enmascara el correo y ubica el campo de un error del servidor", () => {
    expect(enmascararCorreo("ana.perez@sol.test")).toBe("an•••••••@sol.test");
    expect(enmascararCorreo("sin-arroba")).toBe("sin-arroba");
    expect(campoDeErrorServidor("El subdominio ya existe")).toBe("slug");
    expect(campoDeErrorServidor("Ese correo ya está registrado")).toBe("correo_electronico");
    expect(campoDeErrorServidor("La contraseña es débil")).toBe("password");
    expect(campoDeErrorServidor("Teléfono inválido")).toBe("celular");
    expect(campoDeErrorServidor("Otra cosa")).toBeNull();
  });
});
