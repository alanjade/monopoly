/**
 * POST /events on the rooms server: anonymous usage events from the web app, in batches (docs/analytics.md).
 *
 * Every event is checked against the schema in analytics.ts, which has no place for a name, a room code or free text, so none
 * can be stored. A batch is a few hundred bytes and the app sends one a minute or so at most, to spare the free plan's
 * 100,000 requests a day. Platform neutral: the Worker passes in how to write a data point and how to count.
 */
import { MAX_BATCH, cleanBatch, usagePoint } from './analytics';
import type { DataPoint, HealthEventName, HealthFields } from './analytics';

export const MAX_BODY = 8192;

export interface EventsOptions {
  /** ALLOWED_ORIGINS, already split. Empty: any origin may send. */
  allowed: string[];
  origin: string | null;
  originOk: boolean;
  /** Stores one usage data point (Analytics Engine). */
  write(point: DataPoint): void;
  /** Counts something about this endpoint itself (server health). */
  count(name: HealthEventName, fields?: HealthFields): void;
}

export async function handleEvents(req: Request, o: EventsOptions): Promise<Response> {
  const headers: Record<string, string> = { 'cache-control': 'no-store', vary: 'Origin', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST, OPTIONS' };
  if (o.allowed.length === 0) headers['access-control-allow-origin'] = '*';
  else if (o.origin !== null && o.originOk) headers['access-control-allow-origin'] = o.origin;
  if (req.method === 'OPTIONS') return new Response(null, { status: o.originOk ? 204 : 403, headers });
  if (!o.originOk) { o.count('origin_refused', { detail: 'events' }); return new Response('Origin not allowed', { status: 403, headers }); }
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405, headers });

  const text = await req.text();
  let batch: ReturnType<typeof cleanBatch> = null;
  if (text.length <= MAX_BODY) { try { batch = cleanBatch(JSON.parse(text)); } catch { /* refused below */ } }
  if (!batch) { o.count('events_rejected', { detail: text.length > MAX_BODY ? 'too_big' : 'bad_batch' }); return new Response('Bad request', { status: 400, headers }); }

  // At most MAX_BATCH events and one health point: under the 25 data points Cloudflare allows per request.
  try { for (const e of batch.events.slice(0, MAX_BATCH)) o.write(usagePoint(e, batch.iid)); } catch { /* not counted: never a reason to fail */ }
  o.count('events_in', { n: batch.events.length });
  return new Response(null, { status: 204, headers });
}
