import { notFound } from 'next/navigation';
import { isPaperlessEnabled } from '@/lib/paperlessClient';

// One gate for every /documents page: the env is read per request, and the view
// exists only while paperless is configured.
export const dynamic = 'force-dynamic';

export default function DocumentsLayout({ children }: { children: React.ReactNode }) {
  if (!isPaperlessEnabled()) {
    notFound();
  }

  return children;
}
