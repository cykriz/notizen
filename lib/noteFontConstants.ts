// Note text size steps. Each step carries its literal Tailwind class, which sets
// --note-font-size; app/custom-components.css feeds that into --md-editor-font-size
// for both the editor and the rendered preview. One object, so a step cannot exist
// without its class (the compiler checks the shape), and the id type and the
// persisted-value allowlist are derived from it.
export const NOTE_FONT_SIZES = {
  sm: { label: 'Klein', className: '[--note-font-size:14px]' },
  // No class: the default is the `var(--note-font-size, 16px)` fallback in
  // app/custom-components.css, the one place that size is written (share view uses it too).
  md: { label: 'Normal', className: '' },
  lg: { label: 'Groß', className: '[--note-font-size:18px]' },
  xl: { label: 'Sehr groß', className: '[--note-font-size:20px]' },
} as const satisfies Record<string, { label: string; className: string }>;

export type NoteFontSize = keyof typeof NOTE_FONT_SIZES;

export const NOTE_FONT_SIZE_IDS = Object.keys(NOTE_FONT_SIZES) as NoteFontSize[];
export const NOTE_FONT_SIZE_DEFAULT: NoteFontSize = 'md';
export const NOTE_FONT_SIZE_STORAGE_KEY = 'note-font-size';
export const NOTE_FONT_SIZE_LABEL = 'Schriftgröße';
