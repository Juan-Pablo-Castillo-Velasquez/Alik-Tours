// Validación del formulario público de registro de agencias
// (docs/SAAS-PRODUCTO.md 3.2). El backend vuelve a validar todo; esto da
// respuesta inmediata mientras la persona escribe.

import { problemaSlug } from "./slugAgencia";

export interface DatosRegistroAgencia {
  nombre_agencia: string;
  slug: string;
  pais: string;
  ciudad: string;
  nombre: string;
  apellido: string;
  correo_electronico: string;
  celular: string;
  password: string;
  confirmar_password: string;
  plan_interes: string;
  acepta_terminos: boolean;
  acepta_tratamiento_datos: boolean;
}

export type CampoRegistro = keyof DatosRegistroAgencia;
export type ErroresRegistro = Partial<Record<CampoRegistro, string>>;

/** Campos de cada paso: agencia → administrador → confirmación. */
export const CAMPOS_POR_PASO: CampoRegistro[][] = [
  ["nombre_agencia", "slug", "pais", "ciudad"],
  ["nombre", "apellido", "correo_electronico", "celular", "password", "confirmar_password"],
  ["acepta_terminos", "acepta_tratamiento_datos"],
];

// Misma regla que el backend (user_schema._PASSWORD_REGEX).
export const PATRON_PASSWORD = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,}$/;
const PATRON_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** "300 123 4567" → "+573001234567"; "+1 (555) 010-0000" → "+15550100000". */
export function normalizarCelular(valor: string, indicativo = "+57"): string {
  const limpio = valor.replace(/[^\d+]/g, "");
  if (!limpio) return "";
  if (limpio.startsWith("+")) return `+${limpio.slice(1).replace(/\+/g, "")}`;
  if (limpio.startsWith("00")) return `+${limpio.slice(2)}`;
  return `${indicativo}${limpio}`;
}

function largo(valor: string, min: number, max: number, nombre: string): string | undefined {
  const v = valor.trim();
  if (!v) return `Escribe ${nombre}.`;
  if (v.length < min) return `Usa al menos ${min} caracteres.`;
  if (v.length > max) return `Usa máximo ${max} caracteres.`;
  return undefined;
}

export function validarCampo(campo: CampoRegistro, d: DatosRegistroAgencia): string | undefined {
  switch (campo) {
    case "nombre_agencia":
      return largo(d.nombre_agencia, 2, 80, "el nombre comercial de la agencia");
    case "slug":
      return problemaSlug(d.slug) ?? undefined;
    case "pais":
      return d.pais.trim() ? undefined : "Elige el país.";
    case "ciudad":
      return largo(d.ciudad, 2, 60, "la ciudad");
    case "nombre":
      return largo(d.nombre, 2, 60, "tu nombre");
    case "apellido":
      return largo(d.apellido, 2, 60, "tu apellido");
    case "correo_electronico": {
      const v = d.correo_electronico.trim();
      if (!v) return "Escribe tu correo.";
      if (v.length > 100 || !PATRON_CORREO.test(v)) return "Revisa el correo: debe verse como nombre@agencia.com.";
      return undefined;
    }
    case "celular": {
      const e164 = normalizarCelular(d.celular);
      if (!e164) return "Escribe tu celular.";
      if (e164.startsWith("+57")) {
        return /^\+573\d{9}$/.test(e164) ? undefined : "Un celular de Colombia tiene 10 dígitos y empieza por 3.";
      }
      return /^\+[1-9]\d{7,14}$/.test(e164) ? undefined : "Escribe el celular con su indicativo, por ejemplo +57 300 123 4567.";
    }
    case "password":
      if (!d.password) return "Crea una contraseña.";
      return PATRON_PASSWORD.test(d.password)
        ? undefined
        : "Mínimo 6 caracteres, con una mayúscula, una minúscula y un número.";
    case "confirmar_password":
      if (!d.confirmar_password) return "Repite la contraseña.";
      return d.confirmar_password === d.password ? undefined : "Las contraseñas no coinciden.";
    case "acepta_terminos":
      return d.acepta_terminos ? undefined : "Para crear la cuenta debes aceptar los Términos del servicio.";
    case "acepta_tratamiento_datos":
      return d.acepta_tratamiento_datos ? undefined : "Para crear la cuenta debes aceptar el Acuerdo de tratamiento de datos.";
    default:
      return undefined;
  }
}

export function validarPaso(paso: number, d: DatosRegistroAgencia): ErroresRegistro {
  const errores: ErroresRegistro = {};
  for (const campo of CAMPOS_POR_PASO[paso] ?? []) {
    const e = validarCampo(campo, d);
    if (e) errores[campo] = e;
  }
  return errores;
}

/** "ana.perez@agencia.com" → "an•••••@agencia.com" (pantalla de verificación). */
export function enmascararCorreo(correo: string): string {
  const [usuario, dominio] = correo.split("@");
  if (!dominio || !usuario) return correo;
  const visible = usuario.slice(0, Math.min(2, usuario.length));
  return `${visible}${"•".repeat(Math.max(3, usuario.length - visible.length))}@${dominio}`;
}

/** Campo del formulario al que pertenece un error 409/422 del backend. */
export function campoDeErrorServidor(mensaje: string): CampoRegistro | null {
  const m = mensaje.toLowerCase();
  if (/subdominio|slug/.test(m)) return "slug";
  if (/correo|email/.test(m)) return "correo_electronico";
  if (/contrase|password/.test(m)) return "password";
  if (/celular|tel[eé]fono/.test(m)) return "celular";
  return null;
}
