'use client';

import { useId } from 'react';
import { HOME, LAST_TRACK, SEATS, TRACK, YARD, YARD_SLOTS, isSafe, pieceSpot } from '@/lib/ludo';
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

const PAPER = '#FFFBF0';

/** The pawn's body: a cone with a rounded foot, for a token of radius r centred on (0, 0). */
function pawn(r: number): string {
  const n = (k: number) => (k * r).toFixed(3);
  return `M ${n(-0.78)} ${n(0.62)} C ${n(-0.72)} ${n(0.2)} ${n(-0.26)} ${n(0.02)} ${n(-0.24)} ${n(-0.42)} L ${n(0.24)} ${n(-0.42)} C ${n(0.26)} ${n(0.02)} ${n(0.72)} ${n(0.2)} ${n(0.78)} ${n(0.62)} C ${n(0.6)} ${n(1.02)} ${n(-0.6)} ${n(1.02)} ${n(-0.78)} ${n(0.62)} Z`;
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
    const radius = n > 1 ? 0.29 : pos === HOME ? 0.24 : pos === YARD ? 0.46 : 0.4;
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
  // Shading is white and black laid over the seat's colour, so any colour passed in by `colorOf` gets the same finish.
  const id = useId().replace(/:/g, '');
  const shade = `url(#shade-${id})`;
  const gloss = `url(#gloss-${id})`;
  const isMovable = (p: Pick) => movable.some((m) => m.seat === p.seat && m.piece === p.piece);

  const cells: { cell: Cell; fill: string; safe: boolean }[] = [
    ...TRACK.map((cell, idx) => ({ cell, fill: isStart(idx) >= 0 ? colorOf(isStart(idx)) : PAPER, safe: isSafe(mode, idx) })),
    ...SEATS.flatMap((s, i) => s.column.map((cell) => ({ cell, fill: colorOf(i), safe: false }))),
  ];

  return (
    <svg className="ludo-board" viewBox="-0.3 -0.3 15.6 15.6" role="group" aria-label={label}>
      <defs>
        <linearGradient id={`shade-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.28" />
        </linearGradient>
        <radialGradient id={`gloss-${id}`} cx="0.35" cy="0.3" r="0.75">
          <stop offset="0" stopColor="#fff" stopOpacity="0.65" />
          <stop offset="0.4" stopColor="#fff" stopOpacity="0.08" />
          <stop offset="1" stopColor="#000" stopOpacity="0.38" />
        </radialGradient>
      </defs>

      {/* Wooden frame and the paper the cells sit on */}
      <rect x="-0.3" y="-0.3" width="15.6" height="15.6" rx="0.6" fill="#5B3A1E" />
      <rect x="-0.3" y="-0.3" width="15.6" height="15.6" rx="0.6" fill={shade} />
      <rect x="-0.08" y="-0.08" width="15.16" height="15.16" rx="0.2" fill="#D9B45B" />
      <rect x="0" y="0" width="15" height="15" fill="#CDBF9C" />

      {/* Yards */}
      {SEATS.map((s, i) => {
        const [x, y] = s.yard;
        return (
          <g key={`yard${i}`} opacity={seats.includes(i) ? 1 : 0.35}>
            <rect x={x} y={y} width="6" height="6" fill={colorOf(i)} />
            <rect x={x} y={y} width="6" height="6" fill={shade} />
            <rect x={x + 0.85} y={y + 0.95} width="4.4" height="4.4" rx="1" fill="#000" opacity="0.22" />
            <rect x={x + 0.8} y={y + 0.8} width="4.4" height="4.4" rx="1" fill={PAPER} stroke="#D9B45B" strokeWidth="0.1" />
            {YARD_SLOTS.map(([dx, dy]) => (
              <g key={`${dx}${dy}`}>
                <circle cx={x + dx} cy={y + dy} r="0.7" fill={colorOf(i)} opacity="0.18" />
                <circle cx={x + dx} cy={y + dy} r="0.56" fill="none" stroke={colorOf(i)} strokeWidth="0.12" />
              </g>
            ))}
          </g>
        );
      })}

      {/* Track and home columns */}
      {cells.map(({ cell, fill, safe }, n) => (
        <g key={n}>
          <rect x={cell[0] + 0.03} y={cell[1] + 0.03} width="0.94" height="0.94" rx="0.14" fill={fill} />
          {fill !== PAPER && <rect x={cell[0] + 0.03} y={cell[1] + 0.03} width="0.94" height="0.94" rx="0.14" fill={shade} />}
          {safe && (
            <polygon
              points={star(cell[0] + 0.5, cell[1] + 0.52, 0.38)}
              fill={fill === PAPER ? '#E0B22F' : PAPER} stroke={fill === PAPER ? '#8C6A10' : 'none'} strokeWidth="0.04" strokeLinejoin="round"
            />
          )}
        </g>
      ))}

      {/* Arrows: on each colour's last track cell, pointing into its home column */}
      {SEATS.map((s, i) => {
        const from = TRACK[(s.start + LAST_TRACK) % TRACK.length]!;
        const to = s.column[0]!;
        const deg = (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI;
        return (
          <path
            key={`arrow${i}`} aria-hidden="true" opacity={seats.includes(i) ? 1 : 0.35}
            transform={`translate(${from[0] + 0.5} ${from[1] + 0.5}) rotate(${deg})`}
            d="M -0.3 -0.11 H 0.02 V -0.3 L 0.34 0 L 0.02 0.3 V 0.11 H -0.3 Z" fill={colorOf(i)}
          />
        );
      })}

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
        return (
          <g key={i} opacity={seats.includes(i) ? 1 : 0.35}>
            <polygon points={pts} fill={colorOf(i)} stroke={PAPER} strokeWidth="0.06" />
            <polygon points={pts} fill={shade} />
          </g>
        );
      })}
      <g aria-hidden="true">
        <circle cx="7.5" cy="7.5" r="0.42" fill={PAPER} stroke="#D9B45B" strokeWidth="0.1" />
        <polygon points={star(7.5, 7.52, 0.3)} fill="#E0B22F" />
      </g>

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
            {tk.pieces.length > 1 && <path d={pawn(r)} transform={`translate(${r * 0.3} ${-r * 0.12})`} fill={colorOf(tk.seat)} stroke={PAPER} strokeWidth="0.07" />}
            <ellipse rx={r * 1.0} ry={r * 0.42} cx={r * 0.12} cy={r * 0.82} fill="#000" opacity="0.3" />
            <path d={pawn(r)} fill={colorOf(tk.seat)} stroke={PAPER} strokeWidth="0.08" strokeLinejoin="round" />
            <path d={pawn(r)} fill={shade} />
            <circle cy={-r * 0.5} r={r * 0.52} fill={colorOf(tk.seat)} stroke={PAPER} strokeWidth="0.08" />
            <circle cy={-r * 0.5} r={r * 0.52} fill={gloss} />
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
