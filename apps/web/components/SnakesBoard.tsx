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
    <svg viewBox="0 0 100 110" className="sn-board" role="img" aria-label={label} style={{ width: '100%', display: 'block' }}>
      {Array.from({ length: snakes.LAST }, (_, i) => {
        const [x, y] = centre(i + 1);
        return (
          <g key={i}>
            <rect x={x - 5} y={y - 5} width="10" height="10" fill={(x + y) % 20 === 0 ? '#FBF4E6' : '#EBDAB9'} />
            <text x={x} y={y + 1.1} textAnchor="middle" fontSize="3.2" fontWeight="600" fill="#2E2016">{i + 1}</text>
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
        const d = `M${x1} ${y1} C${x1 + 10} ${y1 + (y2 - y1) * 0.33} ${x2 - 10} ${y1 + (y2 - y1) * 0.66} ${x2} ${y2}`;
        return (
          <g key={a} fill="none" strokeLinecap="round">
            <path d={d} stroke="#14432A" strokeWidth="3" />
            <path d={d} stroke="#3E9B5F" strokeWidth="2.1" />
            <path d={d} stroke="#F2C230" strokeWidth="1.1" strokeDasharray="0.6 2.6" />
            <path d={`M${x1} ${y1 - 2}v-2l-1 -1m1 1l1 -1`} stroke="#D9342B" strokeWidth="0.5" />
            <ellipse cx={x1} cy={y1} rx="2.4" ry="2.8" fill="#3E9B5F" stroke="#14432A" strokeWidth="0.5" />
            {[-0.9, 0.9].map((dx) => <circle key={dx} cx={x1 + dx} cy={y1 - 0.7} r="0.55" fill="#14201A" stroke="#fff" strokeWidth="0.3" />)}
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
