import { googlePublisher } from '@/lib/adsense';

/**
 * AdMob checks https://<developer website>/app-ads.txt before it fills an app's ads (the website is the one on the app's Google Play listing).
 * The line is the same as in ads.txt: Google as the direct seller for this publisher. Absent until the publisher id is set.
 */
export const dynamic = 'force-static';

export function GET(): Response {
  const pub = googlePublisher();
  if (!pub) return new Response('Not found', { status: 404 });
  return new Response(`google.com, pub-${pub}, DIRECT, f08c47fec0942fa0\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
