import { snakes } from '@lagos/engine';

export const SEAT_COLORS = ['#E4572E', '#1F7A8C', '#F3A712', '#6A4C93'] as const;

/** The middle of a square on a 100 by 100 board. 1 is bottom left and the rows snake upwards. 0 is just off the board. */
export function centre(n: number): [number, number] {
  if (n === 0) return [5, 105];
  const row = Math.floor((n - 1) / 10), step = (n - 1) % 10;
  return [(row % 2 ? 9 - step : step) * 10 + 5, 95 - row * 10];
}

export function SnakesBoard({ pos, label }: { pos: readonly number[]; label: string }) {
  return (
    <svg viewBox="0 0 100 110" role="img" aria-label={label} style={{ width: '100%', display: 'block' }}>
      {Array.from({ length: snakes.LAST }, (_, i) => {
        const [x, y] = centre(i + 1);
        return (
          <g key={i}>
            <rect x={x - 5} y={y - 5} width="10" height="10" fill={(x + y) % 20 === 0 ? '#F6EBD0' : '#E3D2A8'} />
            <text x={x - 4.3} y={y - 2} fontSize="2.6" fill="#4A3F2A">{i + 1}</text>
          </g>
        );
      })}
      {Object.entries(snakes.LADDERS).map(([a, b]) => {
        const [x1, y1] = centre(Number(a)), [x2, y2] = centre(b);
        return (
          <g key={a} stroke="#8A5A2B" strokeWidth="1" opacity="0.85">
            <line x1={x1 - 1.6} y1={y1} x2={x2 - 1.6} y2={y2} />
            <line x1={x1 + 1.6} y1={y1} x2={x2 + 1.6} y2={y2} />
            <line x1={x1} y1={y1} x2={x2} y2={y2} strokeWidth="3.2" strokeDasharray="0.8 2.4" />
          </g>
        );
      })}
      {Object.entries(snakes.SNAKES).map(([a, b]) => {
        const [x1, y1] = centre(Number(a)), [x2, y2] = centre(b);
        return (
          <g key={a} opacity="0.85">
            <path d={`M${x1} ${y1} Q${(x1 + x2) / 2 + 9} ${(y1 + y2) / 2} ${x2} ${y2}`} fill="none" stroke="#2E7D4F" strokeWidth="2" strokeLinecap="round" />
            <circle cx={x1} cy={y1} r="2" fill="#2E7D4F" />
          </g>
        );
      })}
      {pos.map((p, i) => {
        const [x, y] = centre(p);
        // Four fixed corners, so tokens sharing a square stay visible.
        return <circle key={i} data-seat={i} r="2.4" fill={SEAT_COLORS[i]} stroke="#fff" strokeWidth="0.6" style={{ transform: `translate(${x + (i % 2 ? 2.2 : -2.2)}px, ${y + (i > 1 ? -2.2 : 2.2)}px)`, transition: 'transform .4s' }} />;
      })}
    </svg>
  );
}
