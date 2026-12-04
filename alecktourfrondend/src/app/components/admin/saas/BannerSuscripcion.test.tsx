import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { suscripcion } from "../../../../test/msw/saas";
import BannerSuscripcion, { datosBanner, PantallaBloqueo } from "./BannerSuscripcion";

describe("Banner de suscripción", () => {
  it("prueba: muestra los días restantes y lleva a elegir plan", async () => {
    const onAccion = vi.fn();
    render(<BannerSuscripcion suscripcion={suscripcion({ aviso: null, dias_restantes: 5 })} onAccion={onAccion} />);
    expect(screen.getByRole("status")).toHaveTextContent("Te quedan 5 días de prueba.");
    await userEvent.click(screen.getByRole("button", { name: "Elegir plan" }));
    expect(onAccion).toHaveBeenCalled();
  });

  it("prueba a punto de vencer pasa a aviso; el último día lo dice", () => {
    expect(datosBanner(suscripcion({ aviso: null, dias_restantes: 2 }))?.nivel).toBe("aviso");
    expect(datosBanner(suscripcion({ aviso: null, dias_restantes: 1 }))?.mensaje).toBe("Te quedan 1 día de prueba.");
    expect(datosBanner(suscripcion({ aviso: null, dias_restantes: 0 }))?.mensaje).toBe("Tu prueba termina hoy.");
    expect(datosBanner(suscripcion({ aviso: null, pago_pendiente: { id: 1, metodo: "nequi", monto_cop: 1, estado: "pendiente_verificacion" } }))?.mensaje).toMatch(
      /verificando/,
    );
  });

  it("vencida: aviso rojo con la fecha límite y botón de pago", () => {
    render(
      <BannerSuscripcion
        suscripcion={suscripcion({ estado: "vencida", aviso: null, gracia_hasta: "2026-12-09T15:00:00" })}
        onAccion={() => {}}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cobrar tu plan. Actualiza el pago antes del 09/12 para evitar la suspensión.");
    expect(screen.getByRole("button", { name: "Pagar ahora" })).toBeInTheDocument();
  });

  it("usa el texto de la API cuando viene, y calla en activa o fundador", () => {
    expect(datosBanner(suscripcion({ aviso: { tipo: "prueba", nivel: "info", mensaje: "Texto de la API" } }))?.mensaje).toBe("Texto de la API");
    expect(datosBanner(suscripcion({ estado: "activa", aviso: null }))).toBeNull();
    expect(datosBanner(suscripcion({ estado: "activa", cancelar_al_final_periodo: true, aviso: null, periodo_fin: "2027-01-02T15:00:00" }))?.mensaje).toBe(
      "Tu plan termina el 02/01.",
    );
    expect(datosBanner(suscripcion({ es_fundador: true }))).toBeNull();
    expect(datosBanner(null)).toBeNull();
    expect(datosBanner(suscripcion({ estado: "pendiente_verificacion", aviso: null }))?.mensaje).toMatch(/Verifica tu correo/);
    expect(datosBanner(suscripcion({ estado: "cancelada", aviso: null }))?.nivel).toBe("error");
  });

  it("suspendida: banner de error y pantalla de bloqueo con salida a pagar", async () => {
    const s = suscripcion({ estado: "suspendida", aviso: null });
    const onIr = vi.fn();
    render(
      <>
        <BannerSuscripcion suscripcion={s} onAccion={() => {}} />
        <PantallaBloqueo suscripcion={s} onIrAPlan={onIr} />
      </>,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/cuenta está suspendida/);
    expect(screen.getByRole("heading", { name: "Tu cuenta está suspendida" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Pagar mi plan" }));
    expect(onIr).toHaveBeenCalled();
  });
});
