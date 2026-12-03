// Carga en segundo plano de lo que no hace falta para la primera pantalla.
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { enReposo, useAlgunaVez, useEnReposo } from "./cargaDiferida";

type W = Window & { requestIdleCallback?: unknown; cancelIdleCallback?: unknown };

afterEach(() => {
  vi.useRealTimers();
  delete (window as W).requestIdleCallback;
  delete (window as W).cancelIdleCallback;
});

describe("enReposo", () => {
  it("sin requestIdleCallback usa un temporizador y se puede cancelar", () => {
    vi.useFakeTimers();
    const tarea = vi.fn();
    enReposo(tarea, 5000);
    vi.advanceTimersByTime(1200);
    expect(tarea).toHaveBeenCalledTimes(1);
    const otra = vi.fn();
    const cancelar = enReposo(otra);
    cancelar();
    vi.advanceTimersByTime(5000);
    expect(otra).not.toHaveBeenCalled();
  });

  it("con requestIdleCallback lo usa con su tope de espera", () => {
    const ric = vi.fn((cb: () => void) => {
      cb();
      return 7;
    });
    const cic = vi.fn();
    Object.assign(window, { requestIdleCallback: ric, cancelIdleCallback: cic });
    const tarea = vi.fn();
    enReposo(tarea, 900)();
    expect(ric).toHaveBeenCalledWith(tarea, { timeout: 900 });
    expect(tarea).toHaveBeenCalled();
    expect(cic).toHaveBeenCalledWith(7);
  });
});

describe("hooks", () => {
  it("useEnReposo pasa a true cuando el navegador queda libre", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useEnReposo());
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1200));
    expect(result.current).toBe(true);
  });

  it("useAlgunaVez se queda en true", () => {
    const { result, rerender } = renderHook(({ c }) => useAlgunaVez(c), { initialProps: { c: false } });
    expect(result.current).toBe(false);
    rerender({ c: true });
    rerender({ c: false });
    expect(result.current).toBe(true);
  });
});
