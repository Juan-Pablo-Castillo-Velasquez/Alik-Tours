import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useSeoMeta } from "./useSeoMeta";

describe("useSeoMeta con nombre propio", () => {
  it("las páginas de la plataforma firman con su nombre, no con el de la agencia", () => {
    renderHook(() => useSeoMeta({ title: "Planes", nombreSitio: "AlikTours" }));
    expect(document.title).toBe("Planes | AlikTours");
    expect(document.head.querySelector('meta[property="og:site_name"]')?.getAttribute("content")).toBe("AlikTours");
  });
});
