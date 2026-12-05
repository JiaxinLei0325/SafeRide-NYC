export const spring = { type: "spring" as const, stiffness: 360, damping: 34 };
export const enter = {
  initial: false as const,
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const },
};

/** Show exact observations immediately; only their presentation transitions. */
export function AnimatedNumber({
  value,
  decimals = 0,
}: {
  value: number | null;
  decimals?: number;
}) {
  const formatted =
    value === null
      ? "—"
      : value.toLocaleString(undefined, {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        });
  return (
    <strong aria-label={value === null ? "Unavailable" : formatted}>
      <span className="stat-value" key={formatted} aria-hidden="true">
        {formatted}
      </span>
    </strong>
  );
}

export function TransitSignature() {
  return (
    <svg
      className="transit-signature"
      viewBox="0 0 280 54"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M0 37H72C96 37 100 13 124 13H280"
        stroke="#dce7f9"
        strokeWidth="2"
      />
      <path
        d="M0 13H72C96 13 100 37 124 37H280"
        stroke="#e4e8ed"
        strokeWidth="2"
      />
      {[28, 145, 240].map((x) => (
        <circle
          key={x}
          cx={x}
          cy={13}
          r="4"
          fill="white"
          stroke="#8da8d6"
          strokeWidth="1.5"
        />
      ))}
      {[50, 174, 260].map((x) => (
        <circle
          key={x}
          cx={x}
          cy={37}
          r="4"
          fill="white"
          stroke="#b6c0cd"
          strokeWidth="1.5"
        />
      ))}
      <circle className="signature-train" r="4" fill="#1157d5" />
    </svg>
  );
}
