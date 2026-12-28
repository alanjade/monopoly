'use client';

/**
 * Shown when a screen crashes. It prints the real error and the browser, so a screenshot from someone's phone is enough to
 * find the cause. Plain English and inline styles: it must not depend on anything that may be what broke.
 */
export function ErrorScreen({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const browser = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  return (
    <main style={{ padding: 24, maxWidth: 480, margin: '0 auto', fontFamily: 'system-ui, sans-serif', color: '#2A1A0E', background: '#FFF6E5', minHeight: '100vh', wordBreak: 'break-word' }}>
      <h1 style={{ fontSize: 22 }}>Something went wrong</h1>
      <p>Please send a screenshot of this page.</p>
      <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, background: '#fff', padding: 12, borderRadius: 8 }}>
        {`${error.name}: ${error.message}${error.digest ? `\nDigest: ${error.digest}` : ''}\n\n${browser}`}
      </pre>
      <button onClick={reset} style={{ padding: '12px 20px', marginRight: 8 }}>Try again</button>
      <button onClick={() => window.location.reload()} style={{ padding: '12px 20px' }}>Reload</button>
    </main>
  );
}
