import { FileArchive } from 'lucide-react';
import { DOCUMENTS_SELECT_HINT } from '@/lib/paperlessConstants';
import { DocumentsHint } from './DocumentsHint';
import { OpenListButton } from './OpenListButton';

/** Empty state; the document list itself is the sidebar (DocumentsSidebar). */
export default function DocumentsPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center-safe">
      <DocumentsHint icon={FileArchive} text={DOCUMENTS_SELECT_HINT}>
        <OpenListButton />
      </DocumentsHint>
    </div>
  );
}
