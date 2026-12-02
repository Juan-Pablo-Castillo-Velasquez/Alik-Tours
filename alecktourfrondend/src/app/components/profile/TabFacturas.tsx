import { Download, FileText, Receipt } from "lucide-react";
import Pagination from "../ui/pagination";
import { usePagination } from "../../hooks/usePagination";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { facturacionService, type DocumentoResumen } from "../../services/facturacion.service";
import { ETIQUETA_ESTADO, TIPO_CORTO, generarFacturaElectronicaPdf, marcaDeAgua } from "../../utils/facturaElectronica";
import { ClienteResponse } from "../../services/cliente.service";
import { PagoResponse } from "../../services/reserva.service";
import { ReservaResponse } from "../../data/reservaTypes";
import { generarFacturaPdf } from "../../utils/generarFacturaPdf";
import DateRangeFilter, { dentroDeRango } from "../shared/DateRangeFilter";
import SearchInput from "../shared/SearchInput";
import EncabezadoTab, { PanelPerfil, VacioPerfil } from "./EncabezadoTab";
import { codigoReserva } from "../../utils/reservaPresentacion";

interface Props {
  reservas: ReservaResponse[];
  clienteData: ClienteResponse | null;
}

interface FilaComprobante {
  pago: PagoResponse;
  reserva: ReservaResponse;
}

function formatFecha(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-CO", { day: "2-digit", month: "short", year: "numeric" });
}

// Comprobantes de pago del cliente: junta los pagos aprobados (con
// número de comprobante) de TODAS sus reservas. Usa los mismos filtros
// compartidos que "Mis reservas" y el panel de pagos (SearchInput +
// DateRangeFilter) y el mismo generador de PDF que el panel
// (generarFacturaPdf). Estos documentos son comprobantes de pago, no
// facturas electrónicas de venta DIAN.
export default function TabFacturas({ reservas, clienteData }: Props) {
  const [busqueda, setBusqueda] = useState("");
  const [rango, setRango] = useState({ desde: "", hasta: "" });

  const comprobantes = useMemo<FilaComprobante[]>(() => {
    return reservas
      .flatMap((reserva) =>
        (reserva.pagos ?? []).filter((pago) => pago.numero_factura).map((pago) => ({ pago, reserva })),
      )
      .sort((a, b) => new Date(b.pago.fecha_pago).getTime() - new Date(a.pago.fecha_pago).getTime());
  }, [reservas]);

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return comprobantes.filter(({ pago, reserva }) => {
      if (!dentroDeRango(pago.fecha_pago, rango.desde, rango.hasta)) return false;
      if (!q) return true;
      const concepto = `${reserva.nombre_paquete ?? ""} ${reserva.hotel_nombre ?? ""} ${reserva.destino ?? ""}`;
      return (
        (pago.numero_factura ?? "").toLowerCase().includes(q) ||
        String(reserva.id_reserva).includes(q) ||
        concepto.toLowerCase().includes(q)
      );
    });
  }, [comprobantes, busqueda, rango]);

  const pagFacturas = usePagination(filtrados, 8);
  const hayFiltros = busqueda.trim() !== "" || rango.desde !== "" || rango.hasta !== "";

  // Facturas electrónicas y notas crédito: documentos DISTINTOS de los
  // comprobantes de pago; se listan aparte para no confundirlos.
  const [electronicas, setElectronicas] = useState<DocumentoResumen[]>([]);
  const [descargando, setDescargando] = useState<number | null>(null);
  useEffect(() => {
    let vivo = true;
    facturacionService
      .mias()
      .then((docs) => vivo && setElectronicas(docs))
      .catch(() => vivo && setElectronicas([]));
    return () => {
      vivo = false;
    };
  }, []);
  const descargarElectronica = async (id: number) => {
    setDescargando(id);
    try {
      await generarFacturaElectronicaPdf(await facturacionService.mia(id));
    } catch {
      toast.error("No se pudo descargar el documento. Intenta de nuevo.");
    } finally {
      setDescargando(null);
    }
  };

  const totalPagado = comprobantes.reduce((acc, c) => acc + Number(c.pago.monto ?? 0), 0);

  return (
    <div className="w-full">
      <EncabezadoTab
        titulo="Comprobantes"
        descripcion="Tus facturas electrónicas y los comprobantes de tus pagos aprobados, listos para descargar en PDF."
      />

      <section aria-labelledby="titulo-facturas-electronicas" className="mb-6">
        <h3 id="titulo-facturas-electronicas" className="mb-1 text-base font-semibold text-foreground">
          Facturas electrónicas
        </h3>
        <p className="mb-3 text-xs text-muted-foreground">
          Se expiden a nombre de quien hizo la reserva y se envían al correo registrado. Consulta la{" "}
          <a href="/politica-de-facturacion" className="font-medium text-primary hover:underline">
            Política de facturación
          </a>
          .
        </p>
        {electronicas.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
            Todavía no tienes facturas electrónicas.
          </p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {electronicas.map((d) => {
              const marca = marcaDeAgua(d);
              return (
                <li key={d.id_factura} className="flex flex-wrap items-center gap-3 bg-background px-4 py-3.5 sm:flex-nowrap">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                    <FileText className="h-4 w-4 text-primary" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {TIPO_CORTO[d.tipo]} {d.numero}
                      {d.numero_origen ? ` · corrige ${d.numero_origen}` : ""}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {ETIQUETA_ESTADO[d.estado]}
                      {d.id_reserva ? ` · ${codigoReserva(d.id_reserva)}` : ""} · {formatFecha(d.fecha_emision)}
                    </p>
                    {marca && <p className="text-xs font-semibold text-red-700 dark:text-red-300">{marca}</p>}
                  </div>
                  <span className="text-sm font-bold tabular-nums text-foreground">
                    ${Math.round(d.total).toLocaleString("es-CO")}
                  </span>
                  <button
                    onClick={() => descargarElectronica(d.id_factura)}
                    disabled={descargando === d.id_factura}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition-all hover:bg-muted disabled:opacity-50"
                    aria-label={`Descargar ${TIPO_CORTO[d.tipo].toLowerCase()} ${d.numero} en PDF`}
                  >
                    <Download className="h-3.5 w-3.5 text-primary" />
                    PDF
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <h3 className="mb-1 text-base font-semibold text-foreground">Comprobantes de pago</h3>
      <p className="mb-3 text-xs text-muted-foreground">
        Constancia de cada pago aprobado. No son facturas electrónicas de venta.
      </p>

      {comprobantes.length > 0 && (
        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Total pagado</p>
            <p className="mt-0.5 text-2xl font-bold tabular-nums">${Math.round(totalPagado).toLocaleString("es-CO")}</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">Último pago</p>
            <p className="mt-0.5 text-2xl font-bold">{formatFecha(comprobantes[0].pago.fecha_pago)}</p>
          </div>
        </div>
      )}

      <PanelPerfil>
        {comprobantes.length > 0 && (
          <div className="mb-5 space-y-3">
            <SearchInput value={busqueda} onChange={setBusqueda} placeholder="Buscar por número, reserva o destino..." />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DateRangeFilter desde={rango.desde} hasta={rango.hasta} onChange={setRango} label="Fecha de pago" />
              {hayFiltros && (
                <button
                  onClick={() => {
                    setBusqueda("");
                    setRango({ desde: "", hasta: "" });
                  }}
                  className="cursor-pointer text-xs font-medium text-primary hover:underline"
                >
                  Limpiar filtros
                </button>
              )}
            </div>
          </div>
        )}

        {filtrados.length === 0 ? (
          <VacioPerfil
            icono={FileText}
            titulo={comprobantes.length === 0 ? "Todavía no tienes comprobantes" : "Ningún comprobante coincide con los filtros"}
            texto={
              comprobantes.length === 0
                ? "Aparecerán aquí apenas se apruebe el pago de alguna de tus reservas."
                : "Prueba con otra palabra o quita el rango de fechas."
            }
          />
        ) : (
          <>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {pagFacturas.slice.map(({ pago, reserva }) => {
                const concepto =
                  reserva.nombre_paquete ?? reserva.hotel_nombre ?? reserva.destino ?? `Reserva #${reserva.id_reserva}`;
                return (
                  <li key={pago.id_pago} className="flex flex-wrap items-center gap-3 bg-background px-4 py-3.5 sm:flex-nowrap">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                      <Receipt className="h-4 w-4 text-primary" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{concepto}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {pago.numero_factura} · {codigoReserva(reserva.id_reserva)} · {formatFecha(pago.fecha_pago)}
                      </p>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-foreground">
                      ${Number(pago.monto).toLocaleString("es-CO")}
                    </span>
                    <button
                      onClick={() => generarFacturaPdf(pago, reserva, clienteData ?? undefined)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition-all hover:bg-muted"
                      aria-label={`Descargar el comprobante ${pago.numero_factura} en PDF`}
                    >
                      <Download className="h-3.5 w-3.5 text-primary" />
                      PDF
                    </button>
                  </li>
                );
              })}
            </ul>
            <Pagination
              page={pagFacturas.page}
              pageCount={pagFacturas.pageCount}
              onPageChange={pagFacturas.setPage}
              total={filtrados.length}
              pageSize={8}
              etiqueta="comprobantes"
              className="mt-4"
            />
          </>
        )}
      </PanelPerfil>
    </div>
  );
}
