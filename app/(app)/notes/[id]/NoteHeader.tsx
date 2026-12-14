'use client';

import { memo, useState } from 'react';
import { Eye, List } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { DEFAULT_NOTE_TITLE, PREVIEW_EDIT } from '@/lib/constants';
import type { PreviewMode } from '@/lib/types';
import type { Attachment } from '@/lib/fsNotes';
import { TagInput } from './TagInput';
import { COPY_KEY_NOTE_TITLE, COPY_TITLE_LABEL, OUTLINE_LABEL, PREVIEW_LABEL } from '@/lib/noteHeaderConstants';
import { NoteOutlinePopover } from '@/components/NoteOutlinePopover';
import { NOTE_HEADER_ICON } from '../../sidebarIconStyles';
import { NoteFontSizeMenu } from '@/components/NoteFontSizeMenu';
import { NoteActionsMenu } from './NoteActionsMenu';
import { NoteCopyRow } from './NoteCopyRow';

interface NoteHeaderProps {
  noteId: string;
  title: string;
  onTitleChange: (title: string) => void;
  preview: PreviewMode;
  onShowPreview: () => void;
  getContent: () => string;
  outlineVisible: boolean;
  onToggleOutline: () => void;
  onHeadingClick: (line: number) => void;
  // Mobile outline button: shown only while the outline is worth it (see useOutlineWorthShowing).
  showOutlineButton: boolean;
  tags: string[];
  allTags: string[];
  onTagsChange: (tags: string[]) => void;
  onFileUploaded: (attachment: Attachment) => void;
}

export const NoteHeader = memo(function NoteHeader({
  noteId,
  title,
  onTitleChange,
  preview,
  onShowPreview,
  getContent,
  outlineVisible,
  onToggleOutline,
  onHeadingClick,
  showOutlineButton,
  tags,
  allTags,
  onTagsChange,
  onFileUploaded,
}: NoteHeaderProps) {
  const [tagsExpanded, setTagsExpanded] = useState(false);

  return (
    <Card className="shrink-0 gap-0 py-0 shadow-panel z-10 mx-2 mt-2">
      <CardContent className="note-section-padding relative flex items-center gap-2">
        <Input
          id="note-title"
          name="note-title"
          value={title}
          onChange={(e) => {
            onTitleChange(e.target.value);
          }}
          onBlur={() => {
            // A blank title is not sent (buildNoteSavePayload omits it), so the field
            // would keep showing empty while the server still holds the old title.
            // Normalising on blur keeps the two in agreement.
            if (title.trim() === '') {
              onTitleChange(DEFAULT_NOTE_TITLE);
            }
          }}
          placeholder="Notiz-Titel…"
          rounded={false}
          className="flex-1 text-lg p-0 font-semibold h-auto border-none shadow-none focus-visible:ring-0 placeholder:text-xl md:placeholder:text-2xl bg-transparent"
        />

        <NoteCopyRow
          iconOnly
          copyKey={COPY_KEY_NOTE_TITLE}
          label={COPY_TITLE_LABEL}
          getValue={() => title}
          disabled={title === ''}
          className="hidden shrink-0 md:inline-flex"
        />

        <TagInput tags={tags} allTags={allTags} onChange={onTagsChange} compact className="hidden md:flex min-w-0" />

        {tagsExpanded && (
          <div className="absolute inset-y-0 left-0 right-14 z-10 flex items-center rounded-xl bg-card note-section-padding md:hidden">
            <TagInput
              tags={tags}
              allTags={allTags}
              onChange={onTagsChange}
              onCollapse={() => {
                setTagsExpanded(false);
              }}
              compact
              className="flex-1 min-w-0"
            />
          </div>
        )}

        <div className="relative z-20 flex shrink-0 items-center gap-2 md:gap-1">
          {showOutlineButton && (
            <NoteOutlinePopover
              getContent={getContent}
              onHeadingClick={onHeadingClick}
              triggerClassName={cn('md:hidden', NOTE_HEADER_ICON)}
            />
          )}
          <Button
            onClick={onToggleOutline}
            size="icon-xs"
            variant="ghost"
            aria-label={OUTLINE_LABEL}
            title={OUTLINE_LABEL}
            className={cn('hidden md:inline-flex', NOTE_HEADER_ICON, { 'bg-accent': outlineVisible })}
          >
            <List />
          </Button>
          {/* Preview → edit happens by tapping the note, so only the way back gets a button. */}
          {preview === PREVIEW_EDIT && (
            <Button
              onClick={onShowPreview}
              size="icon-xs"
              variant="ghost"
              aria-label={PREVIEW_LABEL}
              title={PREVIEW_LABEL}
              className={NOTE_HEADER_ICON}
            >
              <Eye />
            </Button>
          )}
          {/* Below md the font size lives in the "…" menu. */}
          <div className="hidden md:block">
            <NoteFontSizeMenu triggerClassName={NOTE_HEADER_ICON} />
          </div>
          <NoteActionsMenu
            noteId={noteId}
            getContent={getContent}
            title={title}
            onFileUploaded={onFileUploaded}
            onExpandTags={() => {
              setTagsExpanded(true);
            }}
          />
        </div>
      </CardContent>
    </Card>
  );
});
