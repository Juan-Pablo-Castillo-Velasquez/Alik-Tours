import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { resolveFotoUrl } from "../admin/types";
import { destinoService } from "../../services/destino.service";

/**
 * Banner del combo vuelo + hotel con la foto de un hotel real del catálogo.
 * Sin adornos: foto, titular, tres datos y el botón.
 */
export default function BannerVueloHotel() {
  const [foto, setFoto] = useState<{ src: string; alt: string } | null>(null);
  useEffect(() => {
    destinoService
      .getSeleccionCasa()
      .then((d) => {
        const h = d.find((x) => x.img);
        if (h) setFoto({ src: resolveFotoUrl(h.img), alt: h.name });
      })
      .catch(() => setFoto(null));
  }, []);

  return (
    <section aria-labelledby="titulo-vuelo-hotel" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="grid overflow-hidden rounded-2xl bg-[#3a0f1e] text-white lg:grid-cols-[1.15fr_1fr]">
        <div className="relative min-h-[240px] bg-[#2a0814] lg:min-h-[420px]">
          {foto && (
            <img src={foto.src} alt={foto.alt} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
          )}
          <span className="absolute bottom-4 left-4 rounded bg-white px-3 py-1.5 text-sm font-extrabold text-[#2b1a1f] shadow-md">
            Vuelo + hotel
          </span>
        </div>
        <div className="flex flex-col justify-center p-7 sm:p-10 lg:p-12">
          <h2 id="titulo-vuelo-hotel" className="text-balance text-3xl font-extrabold leading-[1.05] tracking-tight sm:text-[44px]">
            Tu vuelo y tu hotel en una sola reserva
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#f1dfe4]">
            Al reservar tu vuelo, agrega el hotel en tu destino; al reservar un hotel, agrega el vuelo. Si no lo necesitas, no lo agregas.
          </p>
          <ul className="mt-6 space-y-2.5 text-[15px]">
            {["Las noches se ajustan a las fechas de tu vuelo", "Un solo total y un solo pago", "Puedes separar con un abono"].map((x) => (
              <li key={x} className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-[#F3D77A]" strokeWidth={2.5} aria-hidden />
                {x}
              </li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              to="/vuelos"
              className="inline-flex h-12 items-center rounded-lg bg-[#F3D77A] px-6 text-[15px] font-extrabold text-[#2b1a1f] transition hover:bg-[#f7e29b]"
            >
              Buscar vuelo + hotel
            </Link>
            <Link
              to="/search"
              className="inline-flex h-12 items-center rounded-lg border border-white/35 px-6 text-[15px] font-bold text-white transition hover:bg-white/10"
            >
              Empezar por el hotel
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
