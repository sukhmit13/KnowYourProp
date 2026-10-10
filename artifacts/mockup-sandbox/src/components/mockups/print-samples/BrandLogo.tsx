interface BrandLogoProps {
  size?: number;
  className?: string;
  whiteOutline?: boolean;
}

export function BrandLogo({ size = 24, className, whiteOutline = false }: BrandLogoProps) {
  const centers = whiteOutline ? [5, 11.6, 18.2, 24.8] : [5, 10, 15, 20];
  const colors = ["#2b3a9e", "#f3b31f", "#2f7d3f", "#d13b26"];
  const wave = (y: number) => `M1.5 ${y} q2.625 -2.4 5.25 0 t5.25 0 t5.25 0 t5.25 0`;

  return (
    <svg
      width={size}
      height={whiteOutline ? size * 30 / 24 : size}
      viewBox={whiteOutline ? "0 0 24 30" : "0 0 24 24"}
      fill="none"
      strokeWidth="2"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
      data-testid="img-logo"
      style={whiteOutline ? { overflow: "visible" } : undefined}
    >
      {whiteOutline && centers.map((y, index) => (
        <path key={`outline-${index}`} d={wave(y)} stroke="#fff" strokeWidth="3.6" />
      ))}
      {centers.map((y, index) => (
        <path key={`wave-${index}`} d={wave(y)} stroke={colors[index]} />
      ))}
    </svg>
  );
}
