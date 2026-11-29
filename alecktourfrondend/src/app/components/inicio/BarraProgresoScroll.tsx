import { motion, useReducedMotion, useScroll, useSpring } from "motion/react";

/** Línea dorada arriba que avanza mientras se recorre la página. */
export default function BarraProgresoScroll() {
  const { scrollYProgress } = useScroll();
  const sinMovimiento = useReducedMotion();
  const escala = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.3 });
  if (sinMovimiento) return null;
  return (
    <motion.div
      aria-hidden
      style={{ scaleX: escala }}
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px] origin-left bg-gradient-to-r from-[var(--gold)] via-[#E3C55A] to-primary"
    />
  );
}
