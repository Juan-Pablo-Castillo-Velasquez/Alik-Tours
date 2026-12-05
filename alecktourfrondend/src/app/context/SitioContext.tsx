import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { EnlaceMenu, MenusPublicos, Sitio, sitioService } from "../services/sitio.service";
import {
  aplicarSitio, claveCacheAgencia, guardar, leerGuardado, MENU_CACHE_KEY, normalizarSitio, obtenerSitio, SITIO_CACHE_KEY,
} from "./sitioIdentidad";

// Identidad de la agencia editable desde el panel (módulo "Sitio web").
//
// Los valores por defecto son EXACTAMENTE los de hoy (config/brand.ts): si
// el API no responde, el sitio se ve igual que siempre. La última identidad
// conocida se guarda en este navegador para pintar el primer render ya con
// el nombre correcto (mismo criterio que TemaContext con el tema activo).
//
// Además del contexto React se mantiene una copia a nivel de módulo
// (obtenerSitio) para el código que no es un componente: el enlace de
// WhatsApp de la agencia y el favicon del tema de temporada.

interface SitioContextType {
  sitio: Sitio;
  /** Páginas publicadas que el admin marcó "en el menú" (navbar "Más" y footer). */
  menu: EnlaceMenu[];
  /** Menú «Más» y pie configurados en el panel (null = el de siempre). */
  menus: MenusPublicos;
  /** Volver a pedir identidad y menú (tras guardar desde el panel). */
  refrescarSitio: () => Promise<void>;
}

const MENUS_CACHE_KEY = "alik:menus-sitio";
const SIN_MENUS: MenusPublicos = { principal: null, pie: null };

const SitioContext = createContext<SitioContextType | null>(null);

export function SitioProvider({ children }: { children: ReactNode }) {
  const [sitio, setSitio] = useState<Sitio>(() => {
    const inicial = normalizarSitio(leerGuardado<Sitio>(claveCacheAgencia(SITIO_CACHE_KEY)));
    aplicarSitio(inicial);
    return inicial;
  });
  const [menu, setMenu] = useState<EnlaceMenu[]>(() => leerGuardado<EnlaceMenu[]>(claveCacheAgencia(MENU_CACHE_KEY)) ?? []);
  const [menus, setMenus] = useState<MenusPublicos>(() => leerGuardado<MenusPublicos>(MENUS_CACHE_KEY) ?? SIN_MENUS);

  const refrescarSitio = useCallback(async () => {
    const [resSitio, resMenu, resMenus] = await Promise.allSettled([
      sitioService.get(),
      sitioService.getMenu(),
      sitioService.getMenus(),
    ]);
    if (resSitio.status === "fulfilled") {
      const nuevo = normalizarSitio(resSitio.value);
      aplicarSitio(nuevo);
      setSitio(nuevo);
      guardar(claveCacheAgencia(SITIO_CACHE_KEY), nuevo);
    }
    if (resMenu.status === "fulfilled" && Array.isArray(resMenu.value)) {
      setMenu(resMenu.value);
      guardar(claveCacheAgencia(MENU_CACHE_KEY), resMenu.value);
    }
    if (resMenus.status === "fulfilled" && resMenus.value && typeof resMenus.value === "object") {
      const valor = { principal: resMenus.value.principal ?? null, pie: resMenus.value.pie ?? null };
      setMenus(valor);
      guardar(MENUS_CACHE_KEY, valor);
    }
    // Si el backend no responde, se queda con lo que ya tenía (nunca rompe).
  }, []);

  useEffect(() => {
    refrescarSitio();
  }, [refrescarSitio]);

  return <SitioContext.Provider value={{ sitio, menu, menus, refrescarSitio }}>{children}</SitioContext.Provider>;
}

const SIN_PROVEEDOR: Omit<SitioContextType, "sitio"> = { menu: [], menus: SIN_MENUS, refrescarSitio: async () => {} };

/** Identidad del sitio. Fuera de <SitioProvider> (p. ej. en tests) devuelve la vigente. */
export function useSitio(): SitioContextType {
  const ctx = useContext(SitioContext);
  return ctx ?? { ...SIN_PROVEEDOR, sitio: obtenerSitio() };
}

