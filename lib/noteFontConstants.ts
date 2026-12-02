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

// Steps with a class only: the default step carries none (and classList.add('') throws).
// Shared by the init script below and the store's class swap.
export const NOTE_FONT_CLASS_BY_SIZE: Partial<Record<NoteFontSize, string>> = Object.fromEntries(
  NOTE_FONT_SIZE_IDS.filter((id) => NOTE_FONT_SIZES[id].className !== '').map((id) => [id, NOTE_FONT_SIZES[id].className]),
);

/**
 * Inline <head> script (app/layout.tsx): puts the stored step's class on <html> before first
 * paint, so the note text does not jump at hydration — also for SW-cached pages and the offline
 * shell, which are this layout's HTML. Built from the constants above, never copied by hand.
 * The one direct localStorage access outside lib/localStorageState.ts: an inline string cannot
 * import it, so it carries its own try (storage disabled throws). `hasOwnProperty` keeps foreign
 * values such as "constructor" from resolving to prototype members.
 */
export const NOTE_FONT_SIZE_INIT_SCRIPT = `try{var m=${JSON.stringify(NOTE_FONT_CLASS_BY_SIZE)},v=localStorage.getItem(${JSON.stringify(NOTE_FONT_SIZE_STORAGE_KEY)});if({}.hasOwnProperty.call(m,v))document.documentElement.classList.add(m[v])}catch(e){}`;
