// Íconos permitidos en tarjetas/beneficios. Espejo de ICONOS en
// backend/app/schemas/sitio_schema.py: solo nombres de esta lista.
import {
  BadgeCheck, Bus, Camera, Clock, Compass, CreditCard, Heart, Hotel, Luggage, Map, Mountain, Phone, Plane,
  Shield, Ship, Star, Sun, Umbrella, Users, type LucideIcon,
} from "lucide-react";

export const ICONOS_SECCION: Record<string, { Icono: LucideIcon; etiqueta: string }> = {
  avion: { Icono: Plane, etiqueta: "Avión" },
  hotel: { Icono: Hotel, etiqueta: "Hotel" },
  mapa: { Icono: Map, etiqueta: "Mapa" },
  maleta: { Icono: Luggage, etiqueta: "Maleta" },
  sol: { Icono: Sun, etiqueta: "Sol" },
  montana: { Icono: Mountain, etiqueta: "Montaña" },
  playa: { Icono: Umbrella, etiqueta: "Playa" },
  camara: { Icono: Camera, etiqueta: "Cámara" },
  estrella: { Icono: Star, etiqueta: "Estrella" },
  escudo: { Icono: Shield, etiqueta: "Escudo" },
  corazon: { Icono: Heart, etiqueta: "Corazón" },
  reloj: { Icono: Clock, etiqueta: "Reloj" },
  telefono: { Icono: Phone, etiqueta: "Teléfono" },
  tarjeta: { Icono: CreditCard, etiqueta: "Tarjeta de pago" },
  usuarios: { Icono: Users, etiqueta: "Personas" },
  brujula: { Icono: Compass, etiqueta: "Brújula" },
  barco: { Icono: Ship, etiqueta: "Barco" },
  bus: { Icono: Bus, etiqueta: "Bus" },
  check: { Icono: BadgeCheck, etiqueta: "Verificado" },
};

