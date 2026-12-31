import { useId } from 'react';

interface MoonPhaseGraphicProps {
  phaseAngleDeg: number;
  size?: number;
  className?: string;
}

/**
 * Renders a realistic shaded Moon reflecting the exact real-time lunar phase angle
 * (0° = New Moon, 90° = First Quarter, 180° = Full Moon, 270° = Third Quarter).
 */
export function MoonPhaseGraphic({ phaseAngleDeg, size = 56, className = '' }: MoonPhaseGraphicProps) {
  const uid = useId().replace(/:/g, '');
  const angle = ((phaseAngleDeg % 360) + 360) % 360;
  const r = 42;
  const cx = 50;
  const cy = 50;

  const rad = (angle * Math.PI) / 180;
  const rx = Math.abs(Math.cos(rad)) * r;
  const isWaxing = angle <= 180;
  const isGibbous = angle > 90 && angle < 270;

  let litPath = '';
  if (angle < 1 || angle > 359) {
    litPath = '';
  } else if (angle > 179 && angle < 181) {
    litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} Z`;
  } else {
    const outerSweep = isWaxing ? 1 : 0;
    const innerSweep = isWaxing ? (isGibbous ? 1 : 0) : isGibbous ? 0 : 1;
    litPath = `M ${cx} ${cy - r} A ${r} ${r} 0 0 ${outerSweep} ${cx} ${cy + r} A ${rx.toFixed(2)} ${r} 0 0 ${innerSweep} ${cx} ${cy - r} Z`;
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-label={`Moon showing its current phase (${Math.round(angle)} degrees around its cycle)`}
      className={`shrink-0 select-none ${className}`}
    >
      <defs>
        <clipPath id={`moon-clip-${uid}`}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
        <clipPath id={`moon-lit-clip-${uid}`}>
          {litPath ? <path d={litPath} /> : <circle cx={0} cy={0} r={0} />}
        </clipPath>
        <radialGradient id={`moon-glow-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="68%" stopColor="#E6DCC6" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#E6DCC6" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`moon-earthshine-${uid}`} cx="45%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#262C3B" />
          <stop offset="70%" stopColor="#121622" />
          <stop offset="100%" stopColor="#090C14" />
        </radialGradient>
        <radialGradient id={`moon-surface-${uid}`} cx="46%" cy="38%" r="62%">
          <stop offset="0%" stopColor="#FAF7EF" />
          <stop offset="52%" stopColor="#DDD7C8" />
          <stop offset="86%" stopColor="#ACA698" />
          <stop offset="100%" stopColor="#7C776C" />
        </radialGradient>
        <radialGradient id={`moon-limb-shade-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="72%" stopColor="#000000" stopOpacity="0" />
          <stop offset="100%" stopColor="#0B0E16" stopOpacity="0.45" />
        </radialGradient>
      </defs>

      {/* Soft atmospheric glow */}
      <circle cx={cx} cy={cy} r="49" fill={`url(#moon-glow-${uid})`} />

      {/* Dark side with subtle earthshine */}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill={`url(#moon-earthshine-${uid})`}
        stroke="rgba(242,244,248,0.16)"
        strokeWidth="0.7"
      />

      {/* Faint lunar maria visible on dark side via earthshine */}
      <g clipPath={`url(#moon-clip-${uid})`} opacity="0.16">
        <ellipse cx="38" cy="36" rx="13" ry="10" fill="#04060A" />
        <ellipse cx="60" cy="40" rx="10" ry="8" fill="#04060A" />
        <ellipse cx="47" cy="57" rx="15" ry="9" fill="#04060A" />
        <ellipse cx="64" cy="58" rx="9" ry="7" fill="#04060A" />
      </g>

      {/* Lit hemisphere with textured maria and subtle craters */}
      {litPath ? (
        <g clipPath={`url(#moon-lit-clip-${uid})`}>
          <circle cx={cx} cy={cy} r={r} fill={`url(#moon-surface-${uid})`} />
          {/* Lunar maria (dark basaltic plains) */}
          <ellipse cx="36" cy="35" rx="12" ry="9.5" fill="#7D796F" fillOpacity="0.34" transform="rotate(-18 36 35)" />
          <ellipse cx="45" cy="43" rx="8" ry="6.5" fill="#6F6B62" fillOpacity="0.28" />
          <ellipse cx="60" cy="37" rx="9.5" ry="7.5" fill="#736F66" fillOpacity="0.3" transform="rotate(14 60 37)" />
          <ellipse cx="67" cy="48" rx="6.5" ry="5" fill="#6A665E" fillOpacity="0.26" />
          <ellipse cx="49" cy="60" rx="13" ry="7.5" fill="#7A766C" fillOpacity="0.24" transform="rotate(-8 49 60)" />
          <ellipse cx="62" cy="59" rx="7" ry="6" fill="#6F6B62" fillOpacity="0.26" />
          <ellipse cx="31" cy="54" rx="8" ry="6" fill="#79756B" fillOpacity="0.22" />
          {/* Notable bright craters */}
          <circle cx="48" cy="74" r="2.2" fill="#FFFFFF" fillOpacity="0.45" />
          <circle cx="48" cy="74" r="4.5" fill="none" stroke="#FFFFFF" strokeOpacity="0.16" strokeWidth="1" />
          <circle cx="34" cy="48" r="1.6" fill="#FFFFFF" fillOpacity="0.35" />
          <circle cx="54" cy="27" r="1.4" fill="#FFFFFF" fillOpacity="0.28" />
          <circle cx="66" cy="66" r="1.3" fill="#5D5951" fillOpacity="0.28" />
          <circle cx="29" cy="39" r="1.2" fill="#5D5951" fillOpacity="0.26" />
          <circle cx="52" cy="51" r="1.8" fill="#5D5951" fillOpacity="0.22" />
          <circle cx="42" cy="24" r="1.5" fill="#5D5951" fillOpacity="0.22" />
          {/* Limb darkening */}
          <circle cx={cx} cy={cy} r={r} fill={`url(#moon-limb-shade-${uid})`} />
        </g>
      ) : null}
    </svg>
  );
}
