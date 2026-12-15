import clsx from "clsx";
import type { Tone } from "~/lib/display";

interface StatusDotProps {
  tone: Tone;
  isPulsing?: boolean;
}

export function StatusDot({ tone, isPulsing = false }: StatusDotProps) {
  return (
    <span
      aria-hidden="true"
      className={clsx("dot", `tone-${tone}`, isPulsing && "dot--pulsing")}
    />
  );
}
