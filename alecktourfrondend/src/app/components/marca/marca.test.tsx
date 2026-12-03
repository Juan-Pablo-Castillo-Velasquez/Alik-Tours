// Marca completa: con la identidad de otra agencia ("Agencia Demo") ninguna
// pantalla, título ni documento legal debe decir "Alik Tours".
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  aplicarSitio,
  datoOPendiente,
  datosLegalesFaltantes,
  reiniciarSitioParaTests,
  SITIO_POR_DEFECTO,
} from "../../context/sitioIdentidad";
import { terminosSecciones } from "../../content/terminos";
import { politicaPqr } from "../../content/politicaPqr";
import type { Sitio } from "../../services/sitio.service";
import TermsAndConditions from "../../pages/TermsAndConditions";
import PrivacyPolicy from "../../pages/PrivacyPolicy";
import PoliticaFacturacion from "../../pages/PoliticaFacturacion";
import Benefits from "../../pages/Benefits";
import TerminosModal from "../TerminosModal";
import PrivacidadModal from "../PrivacidadModal";
import AdminFooter from "../admin/AdminFooter";
import PanelMarcaAuth from "../auth/PanelMarcaAuth";
import RespuestaAgencia from "../resenas/RespuestaAgencia";
import { AvisoContenidoEjemplo } from "../EtiquetaEjemplo";
import AvisoDatosLegales from "./AvisoDatosLegales";
import NombreAgencia from "./NombreAgencia";

vi.mock("../Navbar", () => ({ default: () => null }));
vi.mock("../Footer", () => ({ default: () => null }));
vi.mock("../AvisoVersionLegal", () => ({ AvisoVersionLegal: () => null }));

const DEMO: Sitio = {
  ...SITIO_POR_DEFECTO,
  nombre_comercial: "Agencia Demo",
  eslogan: "Viajes de prueba",
  logo_url: null,
  razon_social: "Agencia Demo S.A.S.",
  nit: "900123456-7",
  rnt: "98765",
  email_contacto: "hola@agenciademo.com",
  telefono: "+57 300 000 0000",
  whatsapp: "+57 300 000 0000",
  direccion: "Calle 1 # 2-3",
  ciudad: "Bogotá",
  instagram_url: null,
};

const ALIK = /alik\s*tours|alek\s*tours|alec\s*k?tours|aliktours|alektours/i;

function enRouter(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

function sinMarcaAjena(container: HTMLElement) {
  expect(container.textContent).not.toMatch(ALIK);
  expect(container.innerHTML).not.toMatch(ALIK);
}

beforeEach(() => {
  // framer-motion (whileInView) lo necesita y jsdom no lo trae.
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  document.head.innerHTML = `
    <title>Alik Tours | Agencia de Viajes</title>
    <meta name="description" content="Alik Tours, agencia de viajes">
    <meta property="og:title" content="Alik Tours · Agencia de viajes">
    <meta name="application-name" content="Alik Tours">
    <link rel="manifest" href="/site.webmanifest">
    <link id="favicon-svg" rel="icon" href="/icon-192.png">
    <link id="favicon-png" rel="icon" href="/favicon.png">`;
  aplicarSitio(DEMO);
});
afterEach(() => {
  reiniciarSitioParaTests();
  vi.unstubAllGlobals();
});

describe("identidad de otra agencia en toda la interfaz", () => {
  it.each([
    ["términos", () => <TermsAndConditions />],
    ["privacidad", () => <PrivacyPolicy />],
    ["facturación", () => <PoliticaFacturacion />],
    ["beneficios", () => <Benefits />],
    ["modal de términos", () => <TerminosModal isOpen onClose={() => {}} />],
    ["modal de privacidad", () => <PrivacidadModal isOpen onClose={() => {}} />],
    ["pie del panel", () => <AdminFooter />],
    ["panel de acceso", () => <PanelMarcaAuth variante="login" />],
    ["respuesta a reseña", () => <RespuestaAgencia respuesta="Gracias" fecha={null} />],
    ["aviso de contenido de ejemplo", () => <AvisoContenidoEjemplo />],
  ])("%s muestra Agencia Demo y nunca Alik Tours", (_nombre, Pantalla) => {
    const { container } = enRouter(<Pantalla />);
    expect(container.textContent).toContain("Agencia Demo");
    sinMarcaAjena(container);
  });

  it("los documentos legales usan razón social, NIT y RNT del sitio", () => {
    enRouter(<TermsAndConditions />);
    expect(screen.getAllByText(/Agencia Demo S\.A\.S\./).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/NIT: 900123456-7/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/RNT 98765/).length).toBeGreaterThan(0);
    // Todos los datos están: no hay aviso ni marcas de pendiente.
    expect(screen.queryByText(/Datos legales pendientes/)).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain("[Pendiente: razón social]");
  });

  it("sin datos legales muestra un aviso claro en vez de inventarlos", () => {
    aplicarSitio({ ...DEMO, razon_social: null, nit: null, rnt: null, email_contacto: null, direccion: null, ciudad: null });
    enRouter(<PoliticaFacturacion />);
    expect(screen.getByRole("note")).toHaveTextContent(
      "Agencia Demo todavía no ha publicado: razón social, NIT, Registro Nacional de Turismo (RNT), correo de contacto, domicilio",
    );
    expect(screen.getByText(/\[Pendiente: razón social\] · NIT \[Pendiente: NIT\]/)).toBeInTheDocument();
  });

  it("el modal de privacidad no inventa un correo si la agencia no tiene", () => {
    aplicarSitio({ ...DEMO, email_contacto: null });
    const { container } = enRouter(<PrivacidadModal isOpen onClose={() => {}} />);
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(container.textContent).toContain("[Pendiente: correo de privacidad]");
  });

  it("el título de la pestaña y los metas toman el nombre del sitio", () => {
    enRouter(<TermsAndConditions />);
    expect(document.title).toBe("Términos y Condiciones | Agencia Demo");
    expect(document.head.querySelector('meta[property="og:site_name"]')?.getAttribute("content")).toBe("Agencia Demo");
    expect(document.head.querySelector('meta[name="application-name"]')?.getAttribute("content")).toBe("Agencia Demo");
    expect(document.head.innerHTML).not.toMatch(ALIK);
  });

  it("el manifest de la PWA se genera con el nombre de la agencia", async () => {
    const original = { crear: URL.createObjectURL, revocar: URL.revokeObjectURL };
    const crear = vi.fn((_b: Blob) => "blob:manifest-demo");
    const revocar = vi.fn();
    URL.createObjectURL = crear;
    URL.revokeObjectURL = revocar;
    try {
      aplicarSitio(DEMO);
      aplicarSitio({ ...DEMO, favicon_url: "/uploads/sitio/f.png" });
    } finally {
      URL.createObjectURL = original.crear;
      URL.revokeObjectURL = original.revocar;
    }
    expect(document.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe("blob:manifest-demo");
    const blob = crear.mock.calls.at(-1)![0];
    const texto = await new Promise<string>((ok) => {
      const lector = new FileReader();
      lector.onload = () => ok(String(lector.result));
      lector.readAsText(blob);
    });
    const manifest = JSON.parse(texto);
    expect(manifest.name).toBe("Agencia Demo");
    expect(manifest.icons[0].src).toBe("http://api.test/uploads/sitio/f.png");
    expect(revocar).toHaveBeenCalled();
  });

  it("NombreAgencia pinta el nombre vigente", () => {
    render(<NombreAgencia />);
    expect(screen.getByText("Agencia Demo")).toBeInTheDocument();
  });
});

describe("plantillas legales", () => {
  it("los términos se arman con los datos del sitio", () => {
    const texto = JSON.stringify(terminosSecciones(DEMO));
    expect(texto).not.toMatch(ALIK);
    expect(texto).toContain("Obligaciones de Agencia Demo");
    expect(texto).toContain("Domicilio: Calle 1 # 2-3, Bogotá");
    expect(texto).toContain("WhatsApp: +57 300 000 0000");
  });

  it("la política de PQR usa el nombre del sitio", () => {
    expect(JSON.stringify(politicaPqr("Agencia Demo"))).toContain("cómo Agencia Demo recibe");
  });

  it("datos legales faltantes y marca de pendiente", () => {
    expect(datosLegalesFaltantes(DEMO)).toEqual([]);
    expect(datosLegalesFaltantes({ ...DEMO, direccion: null })).toEqual([]); // basta con la ciudad
    expect(datosLegalesFaltantes(SITIO_POR_DEFECTO)).toContain("razón social");
    expect(datoOPendiente("  ", "NIT")).toBe("[Pendiente: NIT]");
    expect(datoOPendiente(" 9 ", "NIT")).toBe("9");
  });

  it("AvisoDatosLegales no se muestra si no falta nada", () => {
    const { container } = render(<AvisoDatosLegales />);
    expect(container).toBeEmptyDOMElement();
  });
});
