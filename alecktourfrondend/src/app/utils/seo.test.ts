// Datos estructurados schema.org y rutas que no se indexan.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SITIO_POR_DEFECTO } from "../context/sitioIdentidad";
import type { Sitio } from "../services/sitio.service";
import {
  conCalificacion,
  esquemaAgencia,
  esquemaHotel,
  esquemaMigas,
  esquemaPaquete,
  esquemaSitioWeb,
  esRutaPrivada,
  limpiar,
  origenSitio,
  recortar,
  urlAbsoluta,
} from "./seo";

const O = "https://viajescaribe.co";

const caribe: Sitio = {
  ...SITIO_POR_DEFECTO,
  nombre_comercial: "Viajes Caribe",
  razon_social: "Viajes Caribe SAS",
  nit: "900123456-7",
  rnt: "12345",
  logo_url: "/uploads/sitio/logo.png",
  telefono: "3001234567",
  email_contacto: "hola@viajescaribe.co",
  direccion: "Calle 1 #2-3",
  ciudad: "Cartagena",
  instagram_url: "https://instagram.com/caribe",
  facebook_url: null,
  tiktok_url: "",
  youtube_url: null,
};

describe("origen y URLs", () => {
  beforeEach(() => vi.stubEnv("VITE_SITE_URL", ""));
  afterEach(() => vi.unstubAllEnvs());

  it("usa VITE_SITE_URL sin barra final, o el dominio actual", () => {
    expect(origenSitio()).toBe(window.location.origin);
    vi.stubEnv("VITE_SITE_URL", "https://agencia.co/ ");
    expect(origenSitio()).toBe("https://agencia.co");
  });

  it("urlAbsoluta respeta las absolutas y completa las relativas", () => {
    expect(urlAbsoluta(null, O)).toBeUndefined();
    expect(urlAbsoluta("https://cdn.x/a.jpg", O)).toBe("https://cdn.x/a.jpg");
    expect(urlAbsoluta("/a.jpg", O)).toBe(`${O}/a.jpg`);
    expect(urlAbsoluta("a.jpg", O)).toBe(`${O}/a.jpg`);
  });
});

describe("limpiar", () => {
  it("quita vacíos en profundidad y conserva ceros y falsos", () => {
    expect(limpiar({ a: null, b: "", c: [], d: {}, e: 0, f: false, g: [null, "x"], h: { i: undefined } })).toEqual({
      e: 0,
      f: false,
      g: ["x"],
    });
  });
});

describe("esquemas", () => {
  it("la agencia sale de /api/sitio, no de una marca fija", () => {
    const a = esquemaAgencia(caribe, O);
    expect(a).toMatchObject({
      "@type": "TravelAgency",
      "@id": `${O}/#agencia`,
      name: "Viajes Caribe",
      legalName: "Viajes Caribe SAS",
      logo: `${O}/uploads/sitio/logo.png`,
      telephone: "3001234567",
      address: { addressLocality: "Cartagena", addressCountry: "CO" },
      sameAs: ["https://instagram.com/caribe"],
    });
    expect(a.identifier).toEqual([
      { "@type": "PropertyValue", propertyID: "RNT", value: "12345" },
      { "@type": "PropertyValue", propertyID: "NIT", value: "900123456-7" },
    ]);
    expect(JSON.stringify(a)).not.toContain("Alik");
  });

  it("agencia sin dirección ni teléfono no inventa esos bloques", () => {
    const a = esquemaAgencia({ ...caribe, direccion: null, ciudad: null, telefono: null, whatsapp: null, rnt: null, nit: null }, O);
    expect(a.address).toBeUndefined();
    expect(a.contactPoint).toBeUndefined();
    expect(a.identifier).toBeUndefined();
  });

  it("sitio web publicado por la agencia", () => {
    expect(esquemaSitioWeb(caribe, O)).toEqual({
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": `${O}/#sitio`,
      name: "Viajes Caribe",
      url: `${O}/`,
      inLanguage: "es-CO",
      publisher: { "@id": `${O}/#agencia` },
    });
  });

  it("migas con posiciones y URLs absolutas", () => {
    const m = esquemaMigas([{ nombre: "Inicio", ruta: "/" }, { nombre: "Paquetes", ruta: "/packages" }], O);
    expect(m.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Inicio", item: `${O}/` },
      { "@type": "ListItem", position: 2, name: "Paquetes", item: `${O}/packages` },
    ]);
  });

  it("paquete: TouristTrip con oferta en COP, destinos y vigencia", () => {
    const p = esquemaPaquete(
      {
        id_paquete: 4,
        nombre_paquete: "San Andrés 5 días",
        descripcion: "Playa",
        precio_base: 1500000,
        activo: true,
        vigencia_hasta: "2027-06-30",
        destinos: ["San Andrés"],
        imagenes: ["/uploads/p.jpg"],
      },
      caribe,
      O,
    );
    expect(p).toMatchObject({
      "@type": "TouristTrip",
      url: `${O}/package/4`,
      image: [`${O}/uploads/p.jpg`],
      provider: { name: "Viajes Caribe" },
      offers: { price: 1500000, priceCurrency: "COP", availability: "https://schema.org/InStock", priceValidUntil: "2027-06-30" },
    });
    expect(p.itinerary).toMatchObject({ itemListElement: [{ position: 1, item: { name: "San Andrés" } }] });
  });

  it("paquete inactivo o sin precio", () => {
    const base = { id_paquete: 1, nombre_paquete: "X", precio_base: 10, activo: false };
    expect(esquemaPaquete(base, caribe, O).offers).toMatchObject({ availability: "https://schema.org/Discontinued" });
    expect(esquemaPaquete({ ...base, precio_base: 0 }, caribe, O).offers).toBeUndefined();
  });

  it("hotel con dirección, coordenadas y precio desde; calificación solo con reseñas", () => {
    const h = esquemaHotel(
      { id_hotel: 9, nombre_hotel: "Hotel Mar", ciudad: "Santa Marta", pais: "Colombia", latitud: 11.2, longitud: -74.2, precioDesde: 250000 },
      O,
    );
    expect(h).toMatchObject({
      "@type": "Hotel",
      url: `${O}/hotel/9`,
      address: { addressLocality: "Santa Marta", addressCountry: "Colombia" },
      geo: { latitude: 11.2, longitude: -74.2 },
    });
    expect(h.priceRange).toContain("250.000");
    expect(conCalificacion(h, null, 0)).toBe(h);
    expect(conCalificacion(h, 4.0, 0)).toBe(h);
    expect(conCalificacion(h, 4.26, 7).aggregateRating).toEqual({
      "@type": "AggregateRating",
      ratingValue: 4.3,
      reviewCount: 7,
      bestRating: 5,
      worstRating: 1,
    });
    expect(esquemaHotel({ id_hotel: 1, nombre_hotel: "Sin datos" }, O).geo).toBeUndefined();
  });
});

describe("recortar", () => {
  it("corta en palabra con puntos suspensivos y normaliza espacios", () => {
    expect(recortar(null, 10)).toBeUndefined();
    expect(recortar("  Hola   mundo ", 50)).toBe("Hola mundo");
    expect(recortar("Viaje a San Andrés con todo incluido", 20)).toBe("Viaje a San Andrés…");
    expect(recortar("Supercalifragilístico", 10)).toBe("Supercali…");
  });
});

describe("esRutaPrivada", () => {
  it.each([
    ["/profile", true],
    ["/admin", true],
    ["/admin/reservas", true],
    ["/checkout/3", true],
    ["/pagar/9", true],
    ["/pago/resultado", true],
    ["/package/4/reservar", true],
    ["/vuelos/2/reservar", true],
    ["/verify", true],
    ["/", false],
    ["/package/4", false],
    ["/vuelos/2", false],
    ["/p/nosotros", false],
    ["/profiles-publicos", false],
  ])("%s -> %s", (ruta, esperado) => {
    expect(esRutaPrivada(ruta)).toBe(esperado);
  });
});
