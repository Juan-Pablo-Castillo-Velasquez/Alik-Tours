// Biblioteca de medios del constructor: mismos límites que el backend
// (app/routes/medios_route.py): JPG, PNG o WebP de hasta 2 MB. El servidor
// revisa el contenido real del archivo.
export const TIPOS_MEDIO = ["image/jpeg", "image/png", "image/webp"];
export const MAX_BYTES_MEDIO = 2 * 1024 * 1024;

export function validarArchivoMedio(archivo: File): string | null {
  if (archivo.type === "image/svg+xml" || /\.svg$/i.test(archivo.name)) return "SVG no se admite por seguridad: usa JPG, PNG o WebP.";
  if (!TIPOS_MEDIO.includes(archivo.type)) return "Sube una imagen JPG, PNG o WebP.";
  if (archivo.size > MAX_BYTES_MEDIO) return "La imagen no puede pesar más de 2 MB.";
  return null;
}

