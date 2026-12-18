import { adsenseClient } from '@/lib/adsense';

/** AdSense wants https://<site>/ads.txt to name the publisher. Built from NEXT_PUBLIC_ADSENSE_CLIENT, and absent until that is set. */
export const dynamic = 'force-static';

export function GET(): Response {
  const client = adsenseClient();
  if (!client) return new Response('Not found', { status: 404 });
  return new Response(`google.com, pub-${client.slice('ca-pub-'.length)}, DIRECT, f08c47fec0942fa0\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
