import { notFound } from 'next/navigation';
import { DocumentIdParams } from '@/lib/paperlessSchemas';
import { DocumentPane } from '../DocumentPane';

// Renders no document data on the server (see DocumentPane): only the id leaves here —
// and only a positive integer, by the API's own rule, because the pane builds request
// URLs from it (`..%2F` must not steer the iframe or the links elsewhere on the origin).
export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = DocumentIdParams.safeParse(await params);
  if (!parsed.success) {
    notFound();
  }

  const id = String(parsed.data.id);
  // key: a different document starts from a clean pane, never the previous one's title.
  return <DocumentPane key={id} id={id} />;
}
