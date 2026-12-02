// Reglas de contenido del constructor de sitio (espejo del backend).
import { describe, expect, it } from "vitest";
import { esRutaInterna, esSlugValido, esUrlSegura, generarSlug, tieneHtml } from "./contenidoSeguro";

describe("contenidoSeguro", () => {
  it.each(["<script>", "hola <b>x</b>", "</p>", "<!-- c -->", "< img src=x>"])("detecta HTML en %s", (t) => {
    expect(tieneHtml(t)).toBe(true);
  });
  it.each(["2 < 3", "Viajes & más", "precio <$100"])("texto normal %s no es HTML", (t) => {
    expect(tieneHtml(t)).toBe(false);
  });
  it.each(["", "https://x.co/a.png", "http://x.co", "/contact", "/p/nosotros?x=1"])("URL segura: %s", (u) => {
    expect(esUrlSegura(u)).toBe(true);
  });
  it.each(["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,x", "//evil.com", "/\\evil.com", "ftp://x", "https://x.co/\"onerror"])(
    "URL peligrosa: %s",
    (u) => {
      expect(esUrlSegura(u)).toBe(false);
    },
  );
  it("distingue rutas internas", () => {
    expect(esRutaInterna("/faq")).toBe(true);
    expect(esRutaInterna("https://x.co")).toBe(false);
  });
  it("slugs", () => {
    expect(generarSlug("Quiénes Somos!")).toBe("quienes-somos");
    expect(generarSlug("¡¡!!")).toBe("pagina");
    expect(esSlugValido("quienes-somos")).toBe(true);
    expect(esSlugValido("-mal")).toBe(false);
    expect(esSlugValido("a".repeat(81))).toBe(false);
  });
});
