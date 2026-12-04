import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "../api/v1/api";
import { agenciaActual } from "../api/v1/agencia";
import { useSuscripcion } from "../context/SuscripcionContext";
import { facturacionService } from "../services/facturacion.service";
import { paginaService, sitioService, type PaginaResumen, type Sitio } from "../services/sitio.service";
import { calcularChecklist, progreso, type DatosActivacion } from "../utils/checklistActivacion";

/** Clave por agencia para lo que el admin decide en este navegador. */
function claveAgencia(slug?: string | null) {
  return slug || agenciaActual() || "principal";
}

const leer = (k: string) => {
  try {
    return localStorage.getItem(k) === "1";
  } catch {
    return false;
  }
};
const escribir = (k: string, v: boolean) => {
  try {
    if (v) localStorage.setItem(k, "1");
    else localStorage.removeItem(k);
  } catch {
    // sin almacenamiento: solo dura la sesión
  }
};

/**
 * Checklist de activación con datos reales de la agencia. Los productos
 * llegan del panel (ya cargados); el resto se pide aquí. Cada fuente que
 * falle deja su paso como pendiente, sin bloquear las demás.
 */
export function useChecklistActivacion(
  hoteles: { nombre_hotel?: string | null }[],
  paquetes: { nombre_paquete?: string | null; activo?: boolean }[],
) {
  const { suscripcion } = useSuscripcion();
  const agencia = claveAgencia(suscripcion?.agencia?.slug);
  const kOculto = `asistente-oculto:${agencia}`;
  const kPagos = `asistente-pagos-confirmados:${agencia}`;

  const [sitio, setSitio] = useState<Sitio | null>(null);
  const [pasarela, setPasarela] = useState<string | null>(null);
  const [faltantes, setFaltantes] = useState<string[] | null>(null);
  const [paginas, setPaginas] = useState<PaginaResumen[] | null>(null);
  const [cargando, setCargando] = useState(true);
  const [oculto, setOculto] = useState(() => leer(kOculto));
  const [pagosAMano, setPagosAMano] = useState(() => leer(kPagos));

  const cargar = useCallback(async () => {
    setCargando(true);
    await Promise.all([
      sitioService.getAdmin().then(setSitio).catch(() => setSitio(null)),
      apiFetch<{ pasarela: string }>("/pagos/configuracion")
        .then((c) => setPasarela(c.pasarela))
        .catch(() => setPasarela(null)),
      facturacionService
        .config()
        .then((c) => setFaltantes(c.faltantes ?? []))
        .catch(() => setFaltantes(null)),
      paginaService.listar().then(setPaginas).catch(() => setPaginas(null)),
    ]);
    setCargando(false);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    setOculto(leer(kOculto));
    setPagosAMano(leer(kPagos));
  }, [kOculto, kPagos]);

  const datos: DatosActivacion = {
    correoVerificado: suscripcion ? suscripcion.estado !== "pendiente_verificacion" : null,
    sitio,
    hoteles,
    paquetes,
    pasarela,
    pagosConfirmadosAMano: pagosAMano,
    facturacionFaltantes: faltantes,
    paginas,
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pasos = useMemo(() => calcularChecklist(datos), [JSON.stringify(datos)]);
  const avance = progreso(pasos);

  return {
    pasos,
    ...avance,
    completo: avance.hechos === avance.total,
    cargando,
    recargar: cargar,
    oculto,
    ocultar: () => {
      escribir(kOculto, true);
      setOculto(true);
    },
    mostrar: () => {
      escribir(kOculto, false);
      setOculto(false);
    },
    confirmarPagos: (v: boolean) => {
      escribir(kPagos, v);
      setPagosAMano(v);
    },
  };
}
