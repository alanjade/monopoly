// Bot-vs-bot balance check for the Ludo modes: `npx tsx packages/engine/scripts/ludo-sim.ts`. Prints game length, first-seat advantage and how the bot levels fare.
import * as ludo from '../src/ludo';
const levels = ['cautious','balanced','aggressive'] as const;
function play(mode: ludo.Mode, players: number, seed: number, lv: (h:number)=>typeof levels[number]) {
  let g = ludo.newGame(players, seed, mode); let turns = 0, moves = 0, guard = 0;
  while (g.winner === null && guard++ < 20000) {
    if (g.dice === null) { const before = g.turn; g = ludo.rollRandom(g); turns++; continue; }
    if (ludo.stuck(g)) { g = ludo.pass(g); continue; }
    const h = g.hands.findIndex(x => x.includes(g.turn));
    g = ludo.move(g, ludo.botPick(g, lv(h))); moves++;
  }
  return { winner: g.winner, hand: g.winner===null?-1:g.hands.findIndex(x=>x.includes(g.winner!)), turns, moves, done: g.winner!==null };
}
for (const mode of ludo.MODES) for (const players of [2,4]) {
  const N = 300; const wins: number[] = [0,0,0,0]; let t=0, m=0, un=0;
  for (let s=1;s<=N;s++){ const r = play(mode, players, s, () => 'balanced'); if(!r.done){un++;continue;} wins[r.hand]++; t+=r.turns; m+=r.moves; }
  const d=N-un; console.log(mode, players+'p', 'unfinished', un, 'avg rolls', (t/d).toFixed(0), 'avg moves', (m/d).toFixed(0), 'win% by seat', wins.slice(0,players).map(w=>(100*w/d).toFixed(0)).join('/'));
}
// level strength, 4p flex: one of each level + balanced, rotate seats
for (const mode of ['flex','naija'] as const) {
  const w: Record<string,number> = {cautious:0,balanced:0,aggressive:0}; let d=0;
  for (let s=1;s<=400;s++) for (let rot=0; rot<3; rot++) {
    const lvOf = (h:number)=> levels[(h+rot)%3]!;
    const r = play(mode, 4, s*7+rot, lvOf); if(!r.done) continue; d++; w[lvOf(r.hand)]++;
  }
  console.log(mode,'levels (4p, rotating seats)', Object.entries(w).map(([k,v])=>k+' '+(100*v/d).toFixed(0)+'%').join(', '));
}
