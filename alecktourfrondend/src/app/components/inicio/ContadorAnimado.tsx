import { animate, useInView, useReducedMotionConfig } from "motion/react";
import { useEffect, useRef, useState } from "react";

/**
 * Cuenta desde 0 hasta el número del texto cuando entra en pantalla
 * ("31" → 0…31, "4.8★" → 0.0…4.8★, "100+" → 0…100+). Lo que no es número
 * se deja tal cual. Con "reducir movimiento" muestra el valor final.
 */
export default function ContadorAnimado({ valor, duracion = 1.2 }: { valor: string; duracion?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const visible = useInView(ref, { once: true });
  const quieto = useReducedMotionConfig();
  const m = valor.match(/^(\D*)(\d+(?:[.,]\d+)?)(.*)$/);
  const [texto, setTexto] = useState(quieto || !m ? valor : `${m[1]}0${m[3]}`);

  useEffect(() => {
    if (!m || quieto) {
      setTexto(valor);
      return;
    }
    if (!visible) return;
    const [, antes, num, despues] = m;
    const decimales = (num.split(/[.,]/)[1] ?? "").length;
    const fin = Number(num.replace(",", "."));
    const control = animate(0, fin, {
      duration: duracion,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setTexto(`${antes}${v.toFixed(decimales)}${despues}`),
    });
    return () => control.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor, visible, quieto]);

  return (
    <span ref={ref}>
      <span className="sr-only">{valor}</span>
      <span aria-hidden>{texto}</span>
    </span>
  );
}
