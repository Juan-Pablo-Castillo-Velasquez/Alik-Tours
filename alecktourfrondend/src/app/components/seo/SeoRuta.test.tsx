// Canónica por ruta y noindex en las rutas privadas.
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SeoRuta from "./SeoRuta";

const canonica = () => document.head.querySelector('link[rel="canonical"]')?.getAttribute("href");
const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute("content");

describe("SeoRuta", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_SITE_URL", "https://agencia.co");
    document.head.innerHTML =
      '<link rel="canonical" href="https://agencia.co/"><meta property="og:url" content="https://agencia.co/"><meta name="robots" content="index, follow">';
  });
  afterEach(() => vi.unstubAllEnvs());

  it("canónica y og:url de la ruta, sin parámetros", () => {
    render(
      <MemoryRouter initialEntries={["/packages?destino=cartagena"]}>
        <SeoRuta />
      </MemoryRouter>,
    );
    expect(canonica()).toBe("https://agencia.co/packages");
    expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe("https://agencia.co/packages");
    expect(robots()).toBe("index, follow");
  });

  it("noindex en el perfil y lo devuelve al desmontar", () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/profile"]}>
        <SeoRuta />
      </MemoryRouter>,
    );
    expect(robots()).toBe("noindex, nofollow");
    unmount();
    expect(robots()).toBe("index, follow");
  });
});
