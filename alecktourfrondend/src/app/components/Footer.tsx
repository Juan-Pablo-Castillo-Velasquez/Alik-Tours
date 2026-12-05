import { useT } from "../i18n";
import BrandLogo from "./BrandLogo";
import { etiquetaEnlace } from "./sitio/enlacesFijos";
import { useSitio } from "../context/SitioContext";
import { whatsappAgencia } from "../utils/whatsapp";
import { Link } from "react-router";
import BotonWhatsApp from "./BotonWhatsApp";
import HalloweenAccentDiscreto from "./HalloweenAccentDiscreto";
import MunecoNieve from "./temporada/MunecoNieve";
import { BotonAnimacionTemporada, NieveFooter } from "./temporada/NieveFooter";
import { useTema } from "../context/TemaContext";
import { esAgenciaFundadora, useFuncionesAgencia, useModulosSitio } from "../hooks/useFuncionesAgencia";
import { NOMBRE_PLATAFORMA } from "../content/plataforma";

export default function Footer() {
  const t = useT();
  const { temaActivo } = useTema();
  const esHalloween = temaActivo?.clave === "halloween";
  // Identidad, redes y páginas del menú: módulo "Sitio web" del panel.
  const { sitio, menu: paginasMenu, menus } = useSitio();
  // SaaS (docs/API-SAAS.md §2.3): marca de la plataforma y franja de prueba
  // según el plan; los fundadores solo en el sitio de Alik Tours.
  const funciones = useFuncionesAgencia();
  const fundadora = esAgenciaFundadora(funciones);
  // Vuelos, Comunidad y Corporativo solo si el plan de la agencia los incluye.
  const modulos = useModulosSitio();
  const redes = [
    { nombre: "Instagram", url: sitio.instagram_url },
    { nombre: "Facebook", url: sitio.facebook_url },
    { nombre: "TikTok", url: sitio.tiktok_url },
    { nombre: "YouTube", url: sitio.youtube_url },
  ].filter((r): r is { nombre: string; url: string } => !!r.url);

  const footerLinks = {
    // Configurable en el panel ("Sitio web" > Menú); sin configurar, los de siempre.
    empresa: (menus.pie
      ? menus.pie.map((e) => ({ name: etiquetaEnlace(e, t), href: e.url }))
      : [
          { name: t("footer.inicio"), href: "/" },
          { name: t("footer.vuelos"), href: "/vuelos" },
          { name: t("footer.corporativos"), href: "/corporate" },
          { name: t("footer.rewards", { agencia: sitio.nombre_comercial }), href: "/benefits" },
          { name: t("footer.comunidad"), href: "/comunidad" },
          { name: t("footer.contacto"), href: "/contact" },
          ...paginasMenu.map((p) => ({ name: p.titulo, href: `/p/${p.slug}` })),
        ]
    ).filter((link) => modulos.rutaDisponible(link.href)),
    soporte: [
      { name: t("footer.comoReservar"), href: "/como-reservar" },
      { name: t("footer.faq"), href: "/faq" },
      { name: t("footer.pqrLargo"), href: "/pqr" },
      { name: t("footer.infoViaje"), href: "/travel-info" },
      { name: t("footer.buscar"), href: "/search" },
    ],
    cuenta: [
      { name: t("footer.perfil"), href: "/profile" },
      { name: t("footer.preferencias"), href: "/preferences" },
    ],
  };

  const currentYear = new Date().getFullYear();

  return (
    // Envoltorio sin overflow-hidden: el muñeco de nieve de temporada se
    // asoma por encima del borde del footer (el <footer> sí recorta).
    <div className="relative">
      <MunecoNieve />
    <footer className="footer-brand pt-16 pb-8 relative overflow-hidden">
      {/* Un solo acento discreto de temporada -- máximo un elemento
          decorativo por sección, mismo criterio que el resto del sitio.
          Se retira solo (sin residuos) en cuanto el tema deja de ser
          Halloween, ver TemaContext.tsx. */}
      {esHalloween && (
        <HalloweenAccentDiscreto variante="telarana" posicion="top-left" tamano="lg" />
      )}
      <NieveFooter />
      <div className="max-w-7xl mx-auto px-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-12 mb-12">
          {/* Brand + Newsletter Column */}
          <div className="col-span-1 lg:col-span-2">
            <Link to="/" className="flex items-center gap-2 mb-5 group w-fit">
              <span className="bg-white rounded-full p-0.5 shadow-lg group-hover:shadow-xl transition-all">
                <BrandLogo size={44} />
              </span>
              <span className="text-2xl font-bold text-white">{sitio.nombre_comercial}</span>
            </Link>

            <p
              className="text-sm leading-relaxed mb-6 max-w-sm"
              style={{ color: "rgba(243,228,232,0.75)" }}
            >
              {sitio.descripcion?.trim() ||
                "Descubre el mundo con confianza. Ofrecemos experiencias de viaje personalizadas y seguras, con acompañamiento humano real en cada paso."}
            </p>

            {(sitio.email_contacto || sitio.direccion || sitio.ciudad || sitio.horario) && (
              <address className="not-italic text-sm mb-6 space-y-1" style={{ color: "rgba(243,228,232,0.75)" }}>
                {sitio.email_contacto && (
                  <a href={`mailto:${sitio.email_contacto}`} className="footer-link block w-fit">
                    {sitio.email_contacto}
                  </a>
                )}
                {(sitio.direccion || sitio.ciudad) && (
                  <span className="block">{[sitio.direccion, sitio.ciudad].filter(Boolean).join(", ")}</span>
                )}
                {sitio.horario && <span className="block">{sitio.horario}</span>}
              </address>
            )}

            {/* Contacto directo: WhatsApp e Instagram oficiales (el bloque
                "Social" estaba vacío). */}
            <div className="flex flex-wrap items-center gap-3">
              <BotonWhatsApp texto="Escríbenos por WhatsApp" detalle={whatsappAgencia()} />
              {redes.map((red) => (
                <a
                  key={red.nombre}
                  href={red.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="footer-link text-sm font-semibold"
                >
                  {red.nombre}
                </a>
              ))}
            </div>
          </div>

          {/* Links Columns */}
          <div>
            <h3 className="footer-heading mb-6">{t("footer.empresa")}</h3>
            <ul className="space-y-4">
              {footerLinks.empresa.map((link) => (
                <li key={link.href}>
                  <Link to={link.href} className="footer-link text-sm">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="footer-heading mb-6">{t("footer.ayuda")}</h3>
            <ul className="space-y-4">
              {footerLinks.soporte.map((link) => (
                <li key={link.href}>
                  <Link to={link.href} className="footer-link text-sm">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="footer-heading mb-6">{t("footer.cuenta")}</h3>
            <ul className="space-y-4">
              {footerLinks.cuenta.map((link) => (
                <li key={link.href}>
                  <Link to={link.href} className="footer-link text-sm">
                    {link.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {funciones?.sitio_en_prueba && (
          <p
            role="note"
            className="mb-6 rounded-xl border border-white/20 px-4 py-2 text-center text-sm font-semibold"
            style={{ color: "rgba(243,228,232,0.85)" }}
          >
            Sitio en periodo de prueba
          </p>
        )}

        <hr className="footer-divider mb-8" />

        {/* Bottom Bar */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-4">
          <p
            className="text-sm text-center md:text-left"
            style={{ color: "rgba(243,228,232,0.55)" }}
          >
            © {currentYear} {sitio.nombre_comercial}. Todos los derechos reservados.
            {sitio.rnt ? ` · RNT ${sitio.rnt}` : ""}
            {fundadora && <span className="block mt-1">{t("footer.fundadores")}</span>}
            {funciones?.mostrar_marca_plataforma && (
              <span className="block mt-1">
                Hecho con{" "}
                <Link to="/para-agencias" className="footer-link underline">
                  {NOMBRE_PLATAFORMA}
                </Link>
              </span>
            )}
          </p>
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
            <BotonAnimacionTemporada />
            <Link to="/terms" className="footer-link">
              {t("footer.terminos")}
            </Link>
            <Link to="/privacy" className="footer-link">
              {t("footer.privacidad")}
            </Link>
            <Link to="/pqr" className="footer-link">
              {t("footer.pqr")}
            </Link>
            <Link to="/politica-de-facturacion" className="footer-link">
              {t("footer.facturacion")}
            </Link>
            <Link to="/accesibilidad" className="footer-link">
              {t("footer.accesibilidad")}
            </Link>
          </div>
        </div>
      </div>
    </footer>
    </div>
  );
}
