'use client';

import { ErrorScreen } from '@/components/ErrorScreen';

/** For crashes in the root layout itself, which replaces the layout, so it brings its own page. */
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}><ErrorScreen {...props} /></body>
    </html>
  );
}
