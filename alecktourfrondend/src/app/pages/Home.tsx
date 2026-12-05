import Footer from "../components/Footer";
import Navbar from "../components/Navbar";
import Newsletter from "../components/Newsletter";
import ScrollToTopButton from "../components/ScrollToTopButton";
import RenderSecciones from "../components/sitio/RenderSecciones";
import { useSitio } from "../context/SitioContext";
import { usePaginaInicio } from "../hooks/usePaginaInicio";
import { useSeoMeta } from "../hooks/useSeoMeta";
import { esquemaAgencia, esquemaSitioWeb } from "../utils/seo";

// El inicio se arma con las secciones que el admin ordena, oculta o agrega
// en el panel ("Sitio web" > Páginas > Inicio). Mientras carga, o si el API
// falla, se pinta el orden de siempre (ver usePaginaInicio).
export default function Home() {
  const { sitio } = useSitio();
  const { secciones, descripcion } = usePaginaInicio();
  const rnt = sitio.rnt ? ` (RNT ${sitio.rnt})` : "";

  useSeoMeta({
    title: `Agencia de Viajes en Colombia${sitio.rnt ? ` · RNT ${sitio.rnt}` : ""}`,
    description:
      descripcion ||
      `${sitio.nombre_comercial}, agencia de viajes en Colombia${rnt}: paquetes nacionales e internacionales, hoteles y viajes a tu medida con asesoría humana y pago por abonos.`,
    path: "/",
    // Agencia (TravelAgency) y sitio web con los datos de /api/sitio, no fijos.
    jsonLd: [esquemaAgencia(sitio), esquemaSitioWeb(sitio)],
  });

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-clip">
      <Navbar />
      <main id="contenido-principal" tabIndex={-1} className="outline-none">
        <RenderSecciones secciones={secciones} />

        <div className="bg-card">
          <Newsletter />
        </div>
      </main>
      <Footer />
      <ScrollToTopButton />
    </div>
  );
}
