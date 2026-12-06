'use client';

import { useCallback, useMemo, useRef } from 'react';
import MarkdownPreview from '@uiw/react-markdown-preview/nohighlight';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { NoteOutline } from '@/components/NoteOutline';
import { extractHeadings } from '@/lib/noteHeadings';
import { useColorMode } from '@/hooks/useColorMode';
import { remarkLooseListGaps } from '@/lib/remarkLooseListGaps';
import { ReadAloudControls } from '@/components/ReadAloudControls';
import { READONLY_PREVIEW_COMPONENTS } from '@/components/PreviewCheckbox';
import { NoteFontSizeMenu } from '@/components/NoteFontSizeMenu';
import { AttachmentList } from '@/components/AttachmentList';
import { shareAttachmentPath } from '@/lib/shareContent';
import type { Attachment } from '@/lib/types';

interface SharedNoteViewProps {
  title: string;
  // Already share-rewritten (lib/shareContent.ts); unreferencedAttachments
  // recognises the share URL form, so the list agrees with the note page.
  content: string;
  attachments: Attachment[];
  token: string;
}

// @uiw/react-markdown-preview overrides react-markdown's defaultUrlTransform
// with a pass-through, so javascript:/data:/vbscript: URLs in markdown links
// would otherwise reach the DOM. Mirror react-markdown's allowlist here
// (relative URLs, http/https/mailto/tel/xmpp/irc/ircs/sms protocols allowed).
const SAFE_PROTOCOL_RE = /^(https?|mailto|tel|xmpp|irc|ircs|sms)$/i;

function safeUrlTransform(url: string): string {
  const colon = url.indexOf(':');
  if (colon === -1) {
    return url;
  }

  const slash = url.indexOf('/');
  const question = url.indexOf('?');
  const hash = url.indexOf('#');
  if (
    (slash !== -1 && colon > slash) ||
    (question !== -1 && colon > question) ||
    (hash !== -1 && colon > hash)
  ) {
    return url;
  }

  return SAFE_PROTOCOL_RE.test(url.slice(0, colon)) ? url : '';
}

export function SharedNoteView({ title, content, attachments, token }: SharedNoteViewProps) {
  const previewScrollRef = useRef<HTMLDivElement>(null);
  // 'light' matches the data-color-mode attribute this view renders.
  const colorMode = useColorMode('light');

  const previewRemarkPlugins = useMemo(() => [remarkLooseListGaps], []);

  const headings = useMemo(() => extractHeadings(content), [content]);

  const getContent = useCallback(() => content, [content]);
  const hrefFor = useCallback((att: Attachment) => shareAttachmentPath(token, att.id), [token]);

  const handleHeadingClick = (_line: number, index: number) => {
    const previewEl = previewScrollRef.current?.querySelector('.wmde-markdown');
    if (!previewEl) {
      return;
    }

    const headingEls = previewEl.querySelectorAll('h1,h2,h3,h4,h5,h6');
    if (index < headingEls.length) {
      headingEls[index].scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="flex flex-col h-dvh">
      <Card className="shrink-0 gap-0 py-0 shadow-panel z-10 mx-2 mt-2">
        <CardContent className="note-section-padding flex items-center gap-3">
          <h1 className="flex-1 min-w-0 truncate text-xl md:text-2xl font-semibold">
            {title}
          </h1>
          <ReadAloudControls getContent={getContent} title={title} />
          <NoteFontSizeMenu />
          <Badge variant="secondary" className="shrink-0">
            Nur-Lese-Ansicht
          </Badge>
        </CardContent>
      </Card>
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {headings.length > 0 && (
          <aside className="note-outline-aside">
            <NoteOutline
              headings={headings}
              onHeadingClick={handleHeadingClick}
              className="flex-1 min-h-0"
            />
          </aside>
        )}
        <div
          data-color-mode={colorMode}
          className="w-full flex-1 min-w-0 min-h-0 flex flex-col"
        >
          <div ref={previewScrollRef} className="h-full overflow-y-auto overscroll-contain">
            {/* XSS gate: @uiw/react-markdown-preview overrides
                react-markdown's URL allowlist with a pass-through, so we
                must pass our own urlTransform to block javascript:/data:/etc.
                Raw <script>/<iframe>/etc. are filtered by allowElement
                (alphanumeric tag check) inside the preview component.
                Covered by share-note.spec.ts "raw HTML … is escaped". */}
            {/* Only the checkbox override: internal wiki links must not
                navigate out of the public read-only view, so no `a` renderer. */}
            <MarkdownPreview
              source={content}
              components={READONLY_PREVIEW_COMPONENTS}
              remarkPlugins={previewRemarkPlugins}
              urlTransform={safeUrlTransform}
            />
          </div>
        </div>
      </div>
      {/* Read-only: no onInsert/onDelete, so only download controls render. */}
      <AttachmentList content={content} attachments={attachments} hrefFor={hrefFor} />
    </div>
  );
}
