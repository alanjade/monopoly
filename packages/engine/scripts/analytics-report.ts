// Prints the analytics report: `CF_ACCOUNT_ID=... CF_API_TOKEN=... npx tsx packages/engine/scripts/analytics-report.ts [days]`.
// The token needs only "Account Analytics: Read". See docs/analytics.md.
import { formatReport, reportQueries } from '../src/analytics-report';
import type { Row } from '../src/analytics-report';

const account = process.env.CF_ACCOUNT_ID;
const token = process.env.CF_API_TOKEN;
const days = Math.max(1, Math.min(90, Math.floor(Number(process.argv[2])) || 7));
if (!account || !token) { console.error('Set CF_ACCOUNT_ID and CF_API_TOKEN (a token with Account Analytics: Read).'); process.exit(1); }

const rows: Record<string, Row[]> = {};
for (const q of reportQueries(days)) {
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/analytics_engine/sql`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: `${q.sql} FORMAT JSON` });
    const body = (await res.json()) as { data?: Row[] };
    if (!res.ok) { console.error(`"${q.title}" failed: HTTP ${res.status}`); continue; }
    rows[q.id] = body.data ?? [];
  } catch (e) { console.error(`"${q.title}" failed: ${e instanceof Error ? e.message : e}`); }
}
console.log(formatReport(rows, days));
