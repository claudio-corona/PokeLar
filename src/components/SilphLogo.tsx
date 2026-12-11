interface SilphLogoProps {
  className?: string;
  size?: number;
  glow?: boolean;
  useOfficialColor?: boolean;
  showWordmark?: boolean;
  variant?: 'white' | 'colored' | 'auto';
}

export function SilphLogo({
  className = '',
  size = 28,
  glow = false,
  useOfficialColor = false,
  showWordmark = false,
  variant = 'auto'
}: SilphLogoProps) {
  // Determine whether to use colored or white logo
  // When background is dark (black/dark blue slate), use the white logo
  // When background is light or explicitly requested, use the colored logo
  const isColored = variant === 'colored' || (variant === 'auto' && useOfficialColor);
  const logoSrc = isColored ? '/Silph.PNG' : '/Silph-Bianco.PNG';

  const glowStyles = glow
    ? isColored
      ? 'filter drop-shadow-[0_0_10px_rgba(244,63,94,0.6)] drop-shadow-[0_0_20px_rgba(59,130,246,0.4)]'
      : 'filter drop-shadow-[0_0_8px_rgba(6,182,212,0.9)] drop-shadow-[0_0_18px_rgba(6,182,212,0.5)]'
    : '';

  return (
    <div className={`relative inline-flex items-center gap-2 shrink-0 ${className}`}>
      <img
        src={logoSrc}
        alt="Logo Silph Corporation"
        style={{ height: `${size}px`, width: 'auto' }}
        className={`shrink-0 transition-all duration-300 object-contain ${glowStyles}`}
        onError={(e) => {
          // Fallback to lowercase extension if uppercase fails
          const target = e.currentTarget;
          if (isColored && !target.src.endsWith('.png')) {
            target.src = '/Silph.png';
          } else if (!isColored && !target.src.endsWith('.png')) {
            target.src = '/Silph-Bianco.png';
          }
        }}
      />

      {showWordmark && (
        <span className="font-display font-bold tracking-widest text-xs uppercase leading-none text-slate-100">
          SILPH
        </span>
      )}
    </div>
  );
}

