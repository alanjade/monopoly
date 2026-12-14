'use client';

import { HOME, SAFE, SEATS, TRACK, YARD, pieceSpot } from '@/lib/ludo';
import type { Cell } from '@/lib/ludo';

export interface Pick { seat: number; piece: number }

/** A five-point star centred on (cx, cy) with outer radius r, for the safe cells. */
function star(cx: number, cy: number, r: number): string {
  return Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r : r * 0.45;
    return `${(cx + rad * Math.cos(a)).toFixed(3)},${(cy + rad * Math.sin(a)).toFixed(3)}`;
  }).join(' ');
}

const isStart = (idx: number) => SEATS.findIndex((s) => s.start === idx);

/**
 * The Ludo board as one SVG, 15 x 15 cells. Pieces are drawn on top and slide between cells.
 * `movable` are the pieces the player may tap right now; they glow and take focus with the keyboard.
 */
export function LudoBoard({ pieces, seats, movable = [], onPick, label, colorOf = (s) => SEATS[s]!.color, nameOf = (s) => SEATS[s]!.name }: {
  pieces: number[][];
  seats: number[];
  movable?: Pick[];
  onPick?: (p: Pick) => void;
  label: string;
  colorOf?: (seat: number) => string;
  nameOf?: (seat: number) => string;
}) {
  // Pieces sharing a cell are drawn smaller and fanned out so none is hidden.
  const groups = new Map<string, Pick[]>();
  for (const seat of seats) {
    pieces[seat]!.forEach((pos, piece) => {
      if (pos === YARD || pos === HOME) return;
      const [x, y] = pieceSpot(seat, piece, pos);
      const key = `${x},${y}`;
      groups.set(key, [...(groups.get(key) ?? []), { seat, piece }]);
    });
  }
  const FAN: readonly (readonly [number, number])[] = [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]];

  const cells: { cell: Cell; fill: string; safe: boolean }[] = [
    ...TRACK.map((cell, idx) => ({ cell, fill: isStart(idx) >= 0 ? colorOf(isStart(idx)) : '#FFFBF0', safe: SAFE.has(idx) })),
    ...SEATS.flatMap((s, i) => s.column.map((cell) => ({ cell, fill: colorOf(i), safe: false }))),
  ];

  return (
    <svg className="ludo-board" viewBox="0 0 15 15" role="group" aria-label={label}>
      <rect x="0" y="0" width="15" height="15" rx="0.5" fill="#E9DFC6" />

      {/* Yards */}
      {SEATS.map((s, i) => (
        <g key={`yard${i}`} opacity={seats.includes(i) ? 1 : 0.35}>
          <rect x={s.yard[0]} y={s.yard[1]} width="6" height="6" fill={colorOf(i)} />
          <rect x={s.yard[0] + 1} y={s.yard[1] + 1} width="4" height="4" rx="0.7" fill="#FFFBF0" opacity="0.92" />
          {[[2, 2], [4, 2], [2, 4], [4, 4]].map(([dx, dy]) => (
            <circle key={`${dx}${dy}`} cx={s.yard[0] + dx!} cy={s.yard[1] + dy!} r="0.62" fill={colorOf(i)} opacity="0.28" />
          ))}
        </g>
      ))}

      {/* Track and home columns */}
      {cells.map(({ cell, fill, safe }, n) => (
        <g key={n}>
          <rect x={cell[0]} y={cell[1]} width="1" height="1" fill={fill} stroke="#8A7B58" strokeWidth="0.04" />
          {safe && fill === '#FFFBF0' && <polygon points={star(cell[0] + 0.5, cell[1] + 0.5, 0.34)} fill="#C9A227" />}
        </g>
      ))}

      {/* Centre: one triangle per seat */}
      {SEATS.map((_, i) => {
        const pts = [
          '6,6 9,6 7.5,7.5', // top: seat 2's side
          '9,6 9,9 7.5,7.5', // right: seat 3
          '6,9 9,9 7.5,7.5', // bottom: seat 0
          '6,6 6,9 7.5,7.5', // left: seat 1
        ][[2, 3, 0, 1].indexOf(i)]!;
        return <polygon key={i} points={pts} fill={colorOf(i)} stroke="#FFFBF0" strokeWidth="0.06" opacity={seats.includes(i) ? 1 : 0.35} />;
      })}

      {/* Pieces */}
      {seats.flatMap((seat) => pieces[seat]!.map((pos, piece) => {
        const [x, y] = pieceSpot(seat, piece, pos);
        const group = groups.get(`${x},${y}`);
        const slot = group ? group.findIndex((g) => g.seat === seat && g.piece === piece) : -1;
        const shared = group && group.length > 1;
        const [fx, fy] = shared ? FAN[slot % 4]! : [0, 0];
        const r = shared ? 0.24 : pos === HOME ? 0.2 : 0.36;
        const can = movable.some((m) => m.seat === seat && m.piece === piece);
        const act = () => onPick?.({ seat, piece });
        return (
          <g
            key={`${seat}-${piece}`}
            className={`lg-piece${can ? ' can' : ''}`}
            style={{ transform: `translate(${x + fx}px, ${y + fy}px)` }}
            {...(can ? {
              role: 'button', tabIndex: 0, 'aria-label': `${nameOf(seat)} piece ${piece + 1}`,
              onClick: act, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } },
            } : { 'aria-hidden': true })}
          >
            {can && <circle className="lg-ring" r={r + 0.18} fill="none" stroke="#FFFBF0" strokeWidth="0.1" />}
            <circle r={r} fill={colorOf(seat)} stroke="#FFFBF0" strokeWidth="0.09" />
            <circle r={r * 0.5} fill="none" stroke="#FFFBF0" strokeOpacity="0.55" strokeWidth="0.05" />
            <circle cx={-r * 0.3} cy={-r * 0.3} r={r * 0.18} fill="#fff" opacity="0.7" />
          </g>
        );
      }))}
    </svg>
  );
}
