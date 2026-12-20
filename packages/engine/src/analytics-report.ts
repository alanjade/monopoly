/**
 * The numbers behind docs/analytics.md, as queries for Workers Analytics Engine and a plain-text report.
 *
 * Analytics Engine samples when there is a lot of data, so every count is `SUM(_sample_interval)` rather than `COUNT()`.
 * The columns are the ones fixed in analytics.ts (usagePoint and healthPoint). Pure functions: the script that calls the
 * Cloudflare API is packages/engine/scripts/analytics-report.ts.
 */

export type Row = Record<string, string | number | null>;
export interface ReportQuery { id: string; title: string; sql: string }

/** The window in days: a whole number from 1 to 90, and 7 when the number is not one. */
const window = (days: number): number => (Number.isFinite(days) ? Math.max(1, Math.min(90, Math.floor(days))) : 7);
const since = (days: number): string => `timestamp > NOW() - INTERVAL '${window(days)}' DAY`;
const n = '_sample_interval';
/** How many events of one name, weighted for sampling. */
const of = (name: string): string => `SUM(${n} * IF(blob1 = '${name}', 1, 0))`;

/** The queries, for the last `days` days (1 to 90: Analytics Engine keeps three months). */
export function reportQueries(days = 7): ReportQuery[] {
  const w = since(days);
  return [
    { id: 'active', title: 'Active installs and events per day',
      sql: `SELECT toDate(timestamp) AS day, COUNT(DISTINCT index1) AS installs, SUM(${n}) AS events FROM lt_usage WHERE ${w} GROUP BY day ORDER BY day` },
    { id: 'weekly', title: 'Active installs over the whole period',
      sql: `SELECT COUNT(DISTINCT index1) AS installs FROM lt_usage WHERE ${w}` },
    { id: 'games', title: 'Games started and finished, by game and opponent',
      sql: `SELECT blob2 AS game, blob4 AS vs, ${of('game_start')} AS started, ${of('game_finish')} AS finished FROM lt_usage WHERE ${w} AND blob2 != '' GROUP BY game, vs ORDER BY started DESC` },
    { id: 'results', title: 'Finished games: wins, length',
      sql: `SELECT blob2 AS game, blob4 AS vs, SUM(${n}) AS finished, SUM(${n} * IF(blob5 = 'win', 1, 0)) AS wins, SUM(${n} * IF(blob5 = 'draw', 1, 0)) AS draws, SUM(${n} * double2) / SUM(${n}) AS avg_seconds FROM lt_usage WHERE ${w} AND blob1 = 'game_finish' GROUP BY game, vs ORDER BY finished DESC` },
    { id: 'modes', title: 'Modes played',
      sql: `SELECT blob2 AS game, blob3 AS mode, SUM(${n}) AS started FROM lt_usage WHERE ${w} AND blob1 = 'game_start' AND blob3 != '' GROUP BY game, mode ORDER BY started DESC LIMIT 20` },
    { id: 'rooms', title: 'Online rooms and invites, by game',
      sql: `SELECT blob2 AS game, ${of('room_create')} AS created, ${of('room_join')} AS joined, ${of('invite_share')} AS invites FROM lt_usage WHERE ${w} AND blob2 != '' AND (blob1 = 'room_create' OR blob1 = 'room_join' OR blob1 = 'invite_share') GROUP BY game ORDER BY created DESC` },
    { id: 'screens', title: 'Most visited screens',
      sql: `SELECT blob7 AS screen, SUM(${n}) AS views FROM lt_usage WHERE ${w} AND blob1 = 'screen' GROUP BY screen ORDER BY views DESC LIMIT 12` },
    { id: 'languages', title: 'Language, and installed app vs browser tab (app opens)',
      sql: `SELECT blob6 AS language, SUM(${n}) AS opens, SUM(${n} * double3) AS installed FROM lt_usage WHERE ${w} AND blob1 = 'app_open' GROUP BY language ORDER BY opens DESC` },
    { id: 'client_errors', title: 'Errors in the app',
      sql: `SELECT blob8 AS kind, blob7 AS screen, SUM(${n}) AS errors FROM lt_usage WHERE ${w} AND blob1 = 'error' GROUP BY kind, screen ORDER BY errors DESC LIMIT 10` },
    { id: 'server_rooms', title: 'Server: rooms started, rematches and joins per day, by game',
      sql: `SELECT toDate(timestamp) AS day, blob2 AS game, SUM(${n} * IF(blob1 = 'room_start', 1, 0)) AS started, SUM(${n} * IF(blob1 = 'room_rematch', 1, 0)) AS rematches, SUM(${n} * IF(blob1 = 'room_join', 1, 0)) AS joins FROM lt_server WHERE ${w} AND (blob1 = 'room_start' OR blob1 = 'room_rematch' OR blob1 = 'room_join') GROUP BY day, game ORDER BY day, game` },
    { id: 'server_errors', title: 'Server: errors sent to players, and requests refused',
      sql: `SELECT blob1 AS event, blob3 AS detail, SUM(${n}) AS total FROM lt_server WHERE ${w} AND (blob1 = 'room_error' OR blob1 = 'events_rejected' OR blob1 = 'origin_refused') GROUP BY event, detail ORDER BY total DESC LIMIT 15` },
    { id: 'server_load', title: 'Server: usage batches received per day',
      sql: `SELECT toDate(timestamp) AS day, SUM(${n}) AS batches, SUM(${n} * double2) AS events FROM lt_server WHERE ${w} AND blob1 = 'events_in' GROUP BY day ORDER BY day` },
  ];
}

const num = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const whole = (v: unknown): string => Math.round(num(v)).toLocaleString('en-GB');
const pct = (part: unknown, total: unknown): string => (num(total) > 0 ? `${Math.round((100 * num(part)) / num(total))}%` : '-');
const mins = (s: unknown): string => (num(s) > 0 ? `${(num(s) / 60).toFixed(1)} min` : '-');

function table(head: string[], rows: string[][]): string {
  if (rows.length === 0) return '  (nothing yet)\n';
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)));
  const line = (r: string[]) => `  ${r.map((c, i) => (i === 0 ? c.padEnd(w[i]!) : c.padStart(w[i]!))).join('  ')}\n`;
  return line(head) + line(w.map((x) => '-'.repeat(x))) + rows.map(line).join('');
}
const dash = (v: unknown): string => (v === '' || v === null || v === undefined ? '(none)' : String(v));

/** The report as plain text, from each query's rows (by query id). A query that failed or returned nothing shows "nothing yet". */
export function formatReport(rows: Record<string, Row[] | undefined>, days = 7): string {
  const r = (id: string): Row[] => rows[id] ?? [];
  const out: string[] = [`Lagos Tycoon analytics: the last ${days} day${days === 1 ? '' : 's'}\n`];
  const section = (title: string, body: string) => out.push(`${title}\n${body}`);

  const active = r('active');
  const installs = num(r('weekly')[0]?.installs);
  const avgDaily = active.length ? active.reduce((s, x) => s + num(x.installs), 0) / active.length : 0;
  section('Players (anonymous installs)', table(['day', 'installs', 'events'], active.map((x) => [String(x.day), whole(x.installs), whole(x.events)]))
    + `  whole period: ${whole(installs)} installs; a typical day: ${whole(avgDaily)}; daily share of the period: ${pct(avgDaily, installs)}\n`);

  section('Games started and finished', table(['game', 'vs', 'started', 'finished', 'completed'],
    r('games').map((x) => [dash(x.game), dash(x.vs), whole(x.started), whole(x.finished), pct(x.finished, x.started)]))
    + '  (a game left unfinished is not counted as finished, so "completed" is a floor for games that were abandoned)\n');

  section('Finished games', table(['game', 'vs', 'finished', 'win rate', 'draws', 'average length'],
    r('results').map((x) => [dash(x.game), dash(x.vs), whole(x.finished), pct(x.wins, x.finished), whole(x.draws), mins(x.avg_seconds)])));

  section('Modes played', table(['game', 'mode', 'started'], r('modes').map((x) => [dash(x.game), dash(x.mode), whole(x.started)])));
  section('Online rooms and invites', table(['game', 'created', 'joined', 'invites'], r('rooms').map((x) => [dash(x.game), whole(x.created), whole(x.joined), whole(x.invites)])));
  section('Most visited screens', table(['screen', 'views'], r('screens').map((x) => [dash(x.screen), whole(x.views)])));
  section('Languages (app opens)', table(['language', 'opens', 'installed app'], r('languages').map((x) => [dash(x.language), whole(x.opens), pct(x.installed, x.opens)])));
  section('Errors in the app', table(['kind', 'screen', 'errors'], r('client_errors').map((x) => [dash(x.kind), dash(x.screen), whole(x.errors)])));

  const sr = r('server_rooms');
  const started = sr.reduce((s, x) => s + num(x.started), 0);
  const rematches = sr.reduce((s, x) => s + num(x.rematches), 0);
  section('Server: rooms', table(['day', 'game', 'started', 'rematches', 'joins'], sr.map((x) => [String(x.day), dash(x.game), whole(x.started), whole(x.rematches), whole(x.joins)]))
    + `  rooms started: ${whole(started)}; rematch rate: ${pct(rematches, started)}\n`);
  section('Server: errors sent and requests refused', table(['event', 'detail', 'total'], r('server_errors').map((x) => [dash(x.event), dash(x.detail), whole(x.total)])));
  section('Server: usage batches received', table(['day', 'batches', 'events'], r('server_load').map((x) => [String(x.day), whole(x.batches), whole(x.events)])));
  return out.join('\n');
}
