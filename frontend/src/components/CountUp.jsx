import { useEffect, useRef } from "react";
import { animate, useReducedMotion } from "motion/react";
import { number } from "../lib/format";

// Counts to the new value. Screen readers and tests see the final text at once.
export default function CountUp({ value, format = number }) {
  const ref = useRef(null);
  const from = useRef(0);
  const still = useReducedMotion();
  const formatter = useRef(format);
  useEffect(() => {
    formatter.current = format;
  });

  useEffect(() => {
    const node = ref.current;
    const start = from.current;
    from.current = value;
    if (still || start === value) {
      node.textContent = formatter.current(value);
      return undefined;
    }
    const digits = Number.isInteger(value) ? 0 : 1;
    const controls = animate(start, value, {
      duration: 0.8,
      ease: [0.22, 0.8, 0.3, 1],
      onUpdate: (latest) => {
        node.textContent = formatter.current(Number(latest.toFixed(digits)));
      },
      onComplete: () => {
        node.textContent = formatter.current(value);
      },
    });
    return () => controls.stop();
  }, [value, still]);

  return (
    <>
      <span ref={ref} aria-hidden />
      <span className="sr-only">{format(value)}</span>
    </>
  );
}
