'use client';

import { useState } from 'react';
import { CodeXml, Eye } from 'lucide-react';
import { MarkdownEditor } from '@/components/MarkdownEditor';
import { Label } from '@/components/ui/label';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { previewModeFor } from '@/hooks/useNoteInitialState';
import { PREVIEW_EDIT, PREVIEW_PREVIEW } from '@/lib/constants';
import { PREVIEW_LABEL } from '@/lib/noteHeaderConstants';
import type { NoteSummary, PreviewMode } from '@/lib/types';

const EDIT_LABEL = 'Bearbeiten';

interface TodoDescriptionFieldProps {
  value: string;
  onChange: (value: string) => void;
  notes: NoteSummary[];
}

/** The todo description as a bounded note editor: rendered markdown or source, one switch. */
export function TodoDescriptionField({ value, onChange, notes }: TodoDescriptionFieldProps) {
  const [mode, setMode] = useState<PreviewMode>(() => previewModeFor(value));

  return (
    <div className="flex min-h-0 flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <Label>Beschreibung</Label>
        <ToggleGroup
          type="single"
          value={mode}
          onValueChange={(v) => {
            // Radix reports '' when the active item is pressed again; one mode stays on.
            if (v !== '') {
              setMode(v as PreviewMode);
            }
          }}
        >
          <ToggleGroupItem value={PREVIEW_PREVIEW} aria-label={PREVIEW_LABEL} title={PREVIEW_LABEL}>
            <Eye />
          </ToggleGroupItem>
          <ToggleGroupItem value={PREVIEW_EDIT} aria-label={EDIT_LABEL} title={EDIT_LABEL}>
            <CodeXml />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>
      {/* Shrinks below its preferred height so the dialog fits the screen; CodeMirror and the
          preview scroll inside it. */}
      <div className="todo-description flex h-64 min-h-24 flex-col overflow-hidden rounded-md border">
        <MarkdownEditor
          value={value}
          onChange={onChange}
          preview={mode}
          notes={notes}
          onSwitchToEdit={() => {
            setMode(PREVIEW_EDIT);
          }}
          placeholder="Beschreibung (optional)…"
        />
      </div>
    </div>
  );
}
