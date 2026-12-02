// Dígito de verificación (DV) del NIT colombiano: módulo 11 con los pesos
// 3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67 y 71 aplicados de
// derecha a izquierda. Residuo 0 o 1 → ese mismo; si no, 11 − residuo.
// Misma lógica que el backend (app/services/facturacion/nit.py), que es
// quien valida de verdad; aquí solo se usa para avisar mientras se escribe.
const PESOS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];

export function limpiarNit(nit: string | null | undefined): string {
  return (nit ?? "").replace(/\D/g, "");
}

export function calcularDv(nit: string): number | null {
  const numero = limpiarNit(nit);
  if (!numero || numero.length > PESOS.length) return null;
  const suma = numero
    .split("")
    .reverse()
    .reduce((acc, digito, i) => acc + Number(digito) * PESOS[i], 0);
  const residuo = suma % 11;
  return residuo <= 1 ? residuo : 11 - residuo;
}

export function dvValido(nit: string, dv: string | number | null | undefined): boolean {
  if (dv === null || dv === undefined || String(dv).trim() === "") return false;
  const esperado = calcularDv(nit);
  return esperado !== null && /^\d$/.test(String(dv).trim()) && esperado === Number(dv);
}
