export function LandingBotAvatar({
  color,
  size = 38,
  className,
}: {
  color: string;
  size?: number;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill={color} />
      <circle cx="16" cy="13" r="5" fill="#fff" fillOpacity="0.92" />
      <path d="M7 27c1.5-4.5 5-7 9-7s7.5 2.5 9 7" fill="#fff" fillOpacity="0.92" />
    </svg>
  );
}
