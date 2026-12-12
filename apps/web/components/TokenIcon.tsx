/**
 * One token per seat: danfo bus, keke, okada, canoe, talking drum, crown. The shape tells players apart
 * even when two colours look alike. All are drawn inside a 20 x 20 box centred on 0,0.
 */
export const TOKEN_NAMES = ['Danfo', 'Keke', 'Okada', 'Canoe', 'Talking drum', 'Crown'] as const;

const INK = '#14201A';
const LIGHT = ['#7EC8E3', '#F28C28']; // white marks fade into these, so they get dark ones

function Glyph({ seat, ink, cut }: { seat: number; ink: string; cut: string }) {
  const line = { stroke: ink, strokeWidth: 1.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  const wheel = (x: number, y: number, r = 1.7) => <circle cx={x} cy={y} r={r} fill={ink} stroke={cut} strokeWidth={0.6} />;
  switch (seat % TOKEN_NAMES.length) {
    case 0: return <>{/* danfo */}
      <rect x={-6} y={-4} width={12} height={7} rx={1.5} fill={ink} />
      <path d="M-4.6 -2.6h2.4v2.2h-2.4zM-1.2 -2.6h2.4v2.2h-2.4zM2.2 -2.6h2.4v2.2h-2.4z" fill={cut} />
      {wheel(-3.3, 3.4)}{wheel(3.3, 3.4)}
    </>;
    case 1: return <>{/* keke */}
      <path d="M-5 3V-1Q-4.5 -5.5 0 -5.5H1.5Q4 -5 4.5 -1L6 1V3Z" fill={ink} />
      <path d="M-3.2 -3h3v3.4h-3zM1.2 -3h1.6l1 3.4H1.2z" fill={cut} />
      {wheel(-3, 3.6)}{wheel(3.8, 3.6)}
    </>;
    case 2: return <>{/* okada */}
      <circle cx={-4} cy={2.5} r={2.4} {...line} />
      <circle cx={4} cy={2.5} r={2.4} {...line} />
      <path d="M-4 2.5L-1.5 -1H2L4 2.5M2 -1L1 -4H3.5M-4 -1.5H-1.5" {...line} />
    </>;
    case 3: return <>{/* canoe */}
      <path d="M-6.5 1H6.5Q4 5 0 5T-6.5 1Z" fill={ink} />
      <path d="M-2 -5.5L2.5 0.5M-3 -5L-1 -6" {...line} />
    </>;
    case 4: return <>{/* talking drum */}
      <path d="M-4.5 -5H4.5Q0.8 0 4.5 5H-4.5Q-0.8 0 -4.5 -5Z" fill={ink} />
      <path d="M-2.8 -4.4L1 4.4M2.8 -4.4L-1 4.4" stroke={cut} strokeWidth={0.9} />
    </>;
    default: return <>{/* crown */}
      <path d="M-6 4L-6 -3.5L-2.8 -0.5L0 -5.5L2.8 -0.5L6 -3.5L6 4Z" fill={ink} />
      <path d="M-4.5 2.2H4.5" stroke={cut} strokeWidth={1} />
    </>;
  }
}

/** The round token itself, for use inside an existing SVG (radius 9). */
export function TokenShape({ seat, color }: { seat: number; color: string }) {
  const ink = LIGHT.includes(color.toUpperCase()) ? INK : '#fff';
  return (
    <g data-token={seat}>
      <circle r={9} fill={color} stroke="#fff" strokeWidth={1.6} />
      <g transform="scale(0.95)"><Glyph seat={seat} ink={ink} cut={color} /></g>
    </g>
  );
}

/** A token on its own, beside a player's name. */
export function TokenBadge({ seat, color, size = 28 }: { seat: number; color: string; size?: number }) {
  return (
    <svg className="badge-token" width={size} height={size} viewBox="-10 -10 20 20" aria-hidden="true" focusable="false">
      <TokenShape seat={seat} color={color} />
    </svg>
  );
}
