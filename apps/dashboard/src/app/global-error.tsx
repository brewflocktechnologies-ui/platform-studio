'use client';

import { Button } from '@ds/react';

/**
 * Last resort when the root layout itself fails (e.g. no design system can be
 * resolved at all). It replaces the layout, so it renders its own document and
 * cannot rely on any tenant tokens: it stays plain on purpose.
 */
export default function GlobalError({ reset }: Readonly<{ reset: () => void }>) {
  return (
    <html lang="en">
      <body>
        <main>
          <h1>Something went wrong</h1>
          <p>The dashboard could not be loaded. Please try again in a moment.</p>
          <Button onClick={reset}>Try again</Button>
        </main>
      </body>
    </html>
  );
}
