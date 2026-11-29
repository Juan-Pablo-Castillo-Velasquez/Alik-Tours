import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../api/v1/api", () => ({ apiFetch: vi.fn() }));
import { apiFetch } from "../api/v1/api";
import { REGLAS_POR_DEFECTO, _reiniciarReglasReserva, fueraDePlazo, useReglasReserva } from "./useReglasReserva";

afterEach(() => {
  _reiniciarReglasReserva();
  vi.mocked(apiFetch).mockReset();
});

describe("reglas de anticipación de reservas", () => {
  it("usa lo que configura la agencia", async () => {
    vi.mocked(apiFetch).mockResolvedValue({ anticipacion_max_dias: 90, plazo: "3 meses", fecha_maxima_inicio: "2027-02-26" });
    const { result } = renderHook(() => useReglasReserva());
    await waitFor(() => expect(result.current.plazo).toBe("3 meses"));
    expect(result.current.fecha_maxima_inicio).toBe("2027-02-26");
  });

  it("si el servidor no responde, asume 5 meses", async () => {
    vi.mocked(apiFetch).mockRejectedValue(new Error("sin red"));
    const { result } = renderHook(() => useReglasReserva());
    await waitFor(() => expect(apiFetch).toHaveBeenCalled());
    expect(result.current.anticipacion_max_dias).toBe(150);
    expect(result.current.plazo).toBe("5 meses");
  });

  it("marca las fechas después del tope", () => {
    const reglas = { ...REGLAS_POR_DEFECTO, fecha_maxima_inicio: "2027-04-27" };
    expect(fueraDePlazo("2029-06-08", reglas)).toBe(true);
    expect(fueraDePlazo("2027-04-27", reglas)).toBe(false);
    expect(fueraDePlazo(null, reglas)).toBe(false);
  });
});
