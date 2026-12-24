'use client';

import { HOME, SEATS, TRACK, YARD, isSafe, pieceSpot } from '@/lib/ludo';
import type { Mode } from '@/lib/ludo';
import type { Cell } from '@/lib/ludo';
import { Slide } from './Slide';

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

/** One drawn piece: all of one colour's pieces that stand in the same spot, and where in the cell it is drawn. */
export interface Token {
  seat: number; pieces: number[]; x: number; y: number;
  /** Cell key; tokens with the same key share a cell. */
  key: string;
  slot: readonly [number, number]; radius: number;
  can: (isMovable: (p: Pick) => boolean) => boolean;
}

const FAN: readonly (readonly [number, number])[] = [[-0.21, -0.21], [0.21, -0.21], [-0.21, 0.21], [0.21, 0.21]];

/**
 * Group the pieces on the board into tokens. Yard and home spots are one piece each. On the track and the home columns,
 * a colour's pieces on one cell become a single token (either piece moves the same way),
 * and when several colours share a cell their tokens take a corner each.
 */
export function stackTokens(pieces: number[][], seats: number[]): Token[] {
  const found: Omit<Token, 'slot' | 'radius' | 'can'>[] = [];
  for (const seat of seats) {
    const here = new Map<string, Omit<Token, 'slot' | 'radius' | 'can'>>();
    pieces[seat]!.forEach((pos, piece) => {
      const [x, y] = pieceSpot(seat, piece, pos);
      const key = `${x},${y}`;
      if (pos === YARD || pos === HOME) { found.push({ seat, pieces: [piece], x, y, key: `${key}:${seat}:${piece}` }); return; }
      const tk = here.get(key);
      if (tk) tk.pieces.push(piece);
      else here.set(key, { seat, pieces: [piece], x, y, key });
    });
    found.push(...here.values());
  }
  const perCell = new Map<string, number>();
  return found.map((tk) => {
    const n = found.filter((o) => o.key === tk.key).length;
    const idx = perCell.get(tk.key) ?? 0; perCell.set(tk.key, idx + 1);
    const pos = pieces[tk.seat]![tk.pieces[0]!]!;
    const radius = n > 1 ? 0.27 : pos === HOME ? 0.2 : 0.36;
    return { ...tk, slot: n > 1 ? FAN[idx % 4]! : [0, 0] as const, radius, can: (isMovable) => tk.pieces.some((i) => isMovable({ seat: tk.seat, piece: i })) };
  });
}

/**
 * The Ludo board as one SVG, 15 x 15 cells. Pieces are drawn on top and slide between cells.
 * `movable` are the pieces the player may tap right now; they glow and take focus with the keyboard.
 */
export function LudoBoard({ pieces, seats, locked = [], quick = false, movable = [], onPick, onChoose, label, mode = 'flex', colorOf = (s) => SEATS[s]!.color, nameOf = (s) => SEATS[s]!.name }: {
  pieces: number[][];
  seats: number[];
  /** Colours whose home column is still shut (Fasttrack, before a capture). */
  locked?: number[];
  /** Pieces are hopping square by square: glide each hop faster. */
  quick?: boolean;
  movable?: Pick[];
  onPick?: (p: Pick) => void;
  /** A tap on a cell where more than one movable piece stands: which one is meant is for the player to say. Without it the tapped piece moves. */
  onChoose?: (options: Pick[]) => void;
  label: string;
  /** Decides whether safe cells (stars) are drawn: Naija has none. */
  mode?: Mode;
  colorOf?: (seat: number) => string;
  nameOf?: (seat: number) => string;
}) {
  // Pieces of one colour on one cell are the same piece for every rule, so they are drawn as one token with a count.
  // Tokens of different colours sharing a cell are fanned out in a small grid so none is hidden.
  const tokens = stackTokens(pieces, seats);
  const isMovable = (p: Pick) => movable.some((m) => m.seat === p.seat && m.piece === p.piece);

  const cells: { cell: Cell; fill: string; safe: boolean }[] = [
    ...TRACK.map((cell, idx) => ({ cell, fill: isStart(idx) >= 0 ? colorOf(isStart(idx)) : '#FFFBF0', safe: isSafe(mode, idx) })),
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

      {/* The barrier: a no-entry sign across the mouth of each shut home column */}
      {locked.map((s) => {
        const [x, y] = SEATS[s]!.column[0]!;
        return (
          <g key={`lock${s}`} className="lg-lock" aria-hidden="true" transform={`translate(${x + 0.5} ${y + 0.5})`} fill="none" stroke="#FFFBF0" strokeWidth="0.12">
            <circle r="0.32" />
            <line x1="-0.23" y1="-0.23" x2="0.23" y2="0.23" />
          </g>
        );
      })}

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

      {/* Pieces: the ones that cannot move go underneath and let taps through; the ones that can are on top with a roomier target. */}
      {[...tokens].sort((a, b) => Number(a.can(isMovable)) - Number(b.can(isMovable))).map((tk) => {
        const can = tk.can(isMovable);
        const pick = tk.pieces.find((i) => isMovable({ seat: tk.seat, piece: i })) ?? tk.pieces[0]!;
        const act = () => onPick?.({ seat: tk.seat, piece: pick });
        const rivals = can && onChoose ? tokens.filter((o) => o.key === tk.key && o.can(isMovable)) : [];
        const tap = () => {
          if (rivals.length > 1) onChoose!(rivals.map((o) => ({ seat: o.seat, piece: o.pieces.find((i) => isMovable({ seat: o.seat, piece: i }))! })));
          else act();
        };
        const [fx, fy] = tk.slot;
        const r = tk.radius;
        const who = nameOf(tk.seat);
        return (
          <Slide
            key={`${tk.seat}-${tk.pieces[0]}`}
            x={tk.x + fx} y={tk.y + fy} ms={quick ? 120 : 350}
            className={`lg-piece${can ? ' can' : ''}`}
            {...(can ? {
              role: 'button', tabIndex: 0,
              'aria-label': tk.pieces.length > 1 ? `${who} pieces ${tk.pieces.map((i) => i + 1).join(' and ')}` : `${who} piece ${tk.pieces[0]! + 1}`,
              onClick: tap, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } },
            } : { 'aria-hidden': true, pointerEvents: 'none' as const })}
          >
            {can && <circle className="lg-hit" r={Math.max(r + 0.14, 0.5)} fill="none" pointerEvents="all" />}
            {can && <circle className="lg-ring" r={r + 0.18} fill="none" stroke="#FFFBF0" strokeWidth="0.1" />}
            {tk.pieces.length > 1 && <circle cx={0.07} cy={0.07} r={r} fill={colorOf(tk.seat)} stroke="#FFFBF0" strokeWidth="0.09" opacity="0.7" />}
            <ellipse rx={r * 1.05} ry={r * 0.9} cy={r * 0.3} fill="#000" opacity="0.3" />
            <circle r={r} fill={colorOf(tk.seat)} stroke="#FFFBF0" strokeWidth="0.09" />
            <circle r={r * 0.5} fill="none" stroke="#FFFBF0" strokeOpacity="0.55" strokeWidth="0.05" />
            <circle cx={-r * 0.3} cy={-r * 0.3} r={r * 0.18} fill="#fff" opacity="0.7" />
            {tk.pieces.length > 1 && (
              <g className="lg-count" aria-hidden="true">
                <circle cx={r * 0.8} cy={r * 0.8} r={0.2} fill="#15183A" stroke="#FFFBF0" strokeWidth="0.05" />
                <text x={r * 0.8} y={r * 0.8} fontSize="0.3" fontWeight="700" fill="#FFFBF0" textAnchor="middle" dominantBaseline="central">{tk.pieces.length}</text>
              </g>
            )}
          </Slide>
        );
      })}
    </svg>
  );
}
