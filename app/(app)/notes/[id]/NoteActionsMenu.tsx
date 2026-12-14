'use client';

import { useCallback, useState, type ReactNode } from 'react';
import { ChevronLeft, Loader2, MoreHorizontal, Paperclip, Share, Tag, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MenuPopover } from '@/components/MenuPopover';
import { Progress } from '@/components/ui/progress';
import { ReadAloudPanel } from '@/components/ReadAloudPanel';
import { READ_ALOUD_START_LABEL } from '@/lib/ttsConstants';
import type { Attachment } from '@/lib/fsNotes';
import { COPY_KEY_NOTE_MD, COPY_KEY_NOTE_TITLE, COPY_MARKDOWN_LABEL, COPY_TITLE_LABEL } from '@/lib/noteHeaderConstants';
import { useAttachmentUpload } from '@/hooks/useAttachmentUpload';
import { useReadAloud } from '@/hooks/useReadAloud';
import { NOTE_HEADER_ICON } from '../../sidebarIconStyles';
import { ShareMenuView } from './ShareMenuView';
import { NoteActionsMobileRows, NoteFontSizeChoices } from './NoteActionsMobileRows';
import { NoteCopyRow } from './NoteCopyRow';

type MenuView = 'menu' | 'share' | 'read' | 'font';

interface NoteActionsMenuProps {
  noteId: string;
  getContent: () => string;
  title: string;
  onFileUploaded: (attachment: Attachment) => void;
  // Mobile-only: reveals the tag input overlay in the header.
  onExpandTags: () => void;
}

function SubView({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-1 w-fit justify-start gap-1 px-1 font-normal text-muted-foreground"
        onClick={onBack}
      >
        <ChevronLeft />
        Zurück
      </Button>
      {children}
    </div>
  );
}

export function NoteActionsMenu({
  noteId,
  getContent,
  title,
  onFileUploaded,
  onExpandTags,
}: NoteActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<MenuView>('menu');
  const { inputRef, progress, error, uploading, label, openPicker, handleChange } = useAttachmentUpload({
    noteId,
    onUploaded: onFileUploaded,
  });
  // Lives here, not in the popover content: the speech hooks stop playback on
  // unmount, and the content unmounts whenever the menu closes.
  const readAloud = useReadAloud(getContent, title);
  const { resetNotice, busy: reading } = readAloud;

  const handleOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (next) {
        // While reading, the menu opens on the player so stopping is one tap.
        setView(reading ? 'read' : 'menu');
      } else {
        resetNotice();
      }
    },
    [reading, resetNotice],
  );

  const handleTags = useCallback(() => {
    onExpandTags();
    setOpen(false);
  }, [onExpandTags]);

  const backToMenu = useCallback(() => {
    setView('menu');
  }, []);

  return (
    <MenuPopover
      open={open}
      onOpenChange={handleOpenChange}
      triggerLabel="Weitere Aktionen"
      triggerContent={uploading ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
      triggerClassName={NOTE_HEADER_ICON}
      active={uploading || reading}
      contentClassName="w-72"
    >
      {view === 'menu' && (
        <div className="flex flex-col gap-1">
          <Button variant="ghost" className="menu-row" onClick={openPicker} disabled={uploading}>
            {uploading ? <Loader2 className="animate-spin" /> : <Paperclip />}
            Datei anhängen
          </Button>
          {progress && (
            <div className="px-2 pb-1">
              <p className="mb-1 truncate text-xs text-muted-foreground">{label}</p>
              <Progress value={progress.percent} className="h-1" />
            </div>
          )}
          {error !== null && !uploading && <p className="px-2 text-xs text-destructive">{error}</p>}

          <Button
            variant="ghost"
            className="menu-row"
            onClick={() => {
              setView('share');
            }}
          >
            <Share />
            Teilen
          </Button>

          {readAloud.supported && (
            <Button
              variant="ghost"
              className="menu-row"
              onClick={() => {
                setView('read');
              }}
            >
              <Volume2 />
              {READ_ALOUD_START_LABEL}
            </Button>
          )}

          <NoteCopyRow copyKey={COPY_KEY_NOTE_MD} label={COPY_MARKDOWN_LABEL} getValue={getContent} />
          <NoteCopyRow
            copyKey={COPY_KEY_NOTE_TITLE}
            label={COPY_TITLE_LABEL}
            getValue={() => title}
            disabled={title === ''}
            // From md the header has its own button next to the title.
            className="md:hidden"
          />

          <NoteActionsMobileRows
            onOpenFontSize={() => {
              setView('font');
            }}
          />

          <Button variant="ghost" className="menu-row md:hidden" onClick={handleTags}>
            <Tag />
            Tags
          </Button>
        </div>
      )}
      {view === 'font' && (
        <SubView onBack={backToMenu}>
          <NoteFontSizeChoices />
        </SubView>
      )}
      {view === 'share' && (
        <SubView onBack={backToMenu}>
          <ShareMenuView noteId={noteId} />
        </SubView>
      )}
      {/* Wider than the share view's w-64 speaker popover on purpose: one width for all views of this menu. */}
      {view === 'read' && (
        <SubView onBack={backToMenu}>
          <ReadAloudPanel {...readAloud.panelProps} />
        </SubView>
      )}

      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleChange(e);
        }}
      />
    </MenuPopover>
  );
}
