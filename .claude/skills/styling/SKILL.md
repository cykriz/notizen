---
name: styling
description: Design token system, color tokens, shared CSS classes, and component styling patterns. Use when adding colors, adjusting theming, or modifying shared visual styles.
---

## Color Tokens

All defined as CSS variables in `app/globals.css` (`:root` for light, `.dark` for dark). A token used as a Tailwind utility is registered via `@theme inline`; one read only via `var()` in CSS is not (the **Other** group).

**Core:** background, foreground, card, card-foreground, popover, popover-foreground, primary, primary-foreground, secondary, secondary-foreground, muted, muted-foreground, accent, accent-foreground, destructive, success (confirmation check marks), border, input, ring

**Todo columns:** quadrant-inbox, quadrant-inbox-foreground, quadrant-do, quadrant-do-foreground, quadrant-done, quadrant-done-foreground

**Tag navigator:** scope-tag (the API key's scope folder, inline in TagNavigation)

**Chart:** chart-1, chart-2, chart-3, chart-4, chart-5

**Sidebar:** sidebar, sidebar-foreground, sidebar-primary, sidebar-primary-foreground, sidebar-accent, sidebar-accent-foreground, sidebar-border, sidebar-ring

**Other:** panel-shadow, input-dark-bg, ambient-glow, ambient-orbit-1…4 (CSS-only, not in `@theme`)

## Shared CSS Classes (`app/custom-components.css`)

Global classes for consistent visuals. Extract a class into this file **only once it has a second consumer** — one-off custom styles stay inline at the call site. If any consumer merges the shared list via `cn()` with classes of the same group (one side must override the other), it becomes a TS constant in a co-located styles module instead (like `app/(app)/todos/todoColumnStyles.ts`): `twMerge` resolves the tokens of a constant, while a class from this unlayered file is opaque to it and beats every utility regardless of order. Purely additive use → this file. One exception: a declaration Tailwind cannot express readably inline (a `mask-image` with derived geometry, say) may come here with a single consumer, and then says so in its row. Use plain CSS values — avoid `@apply` beyond well-known Tailwind v4 utilities (Turbopack can fail on unresolved utilities).

| Class | Used on | Controls |
|---|---|---|
| `.card-base` | Card | `rounded-xl shadow-sm` — shared panel look (no border). MobileBottomNav dropped it: a mask clips a box-shadow away, so its tab surfaces set their radius directly |
| `.sidebar-inner` | Desktop sidebar, mobile SheetContent | `flex h-full w-full flex-col p-2 gap-2` |
| `.sidebar-panel` | Desktop sidebar, mobile SheetContent | `border-0 gap-2` |
| `.note-section-padding` | Note section elements | `px-4 py-2` |
| `.note-outline-aside` | NoteEditor, SharedNoteView | `hidden md:flex flex-col shrink-0`, `width: clamp(14rem, 20vw, 22rem)` |
| `.sidebar-label` | NotesSidebarFooter selection count, TagBreadcrumb current folder | `min-w-0 flex-1 truncate px-1` — non-clickable row text; **layout only**, text size and colour stay at the call site (this file is unlayered, so a size or colour baked in here could not be overridden) |
| `.todo-description` | TodoDescriptionField (single consumer) | Scopes the embedded `MarkdownEditor` to the dialog: tighter `--md-editor-padding-*`, transparent preview and mobile toolbar so `bg-popover` shows through. Per the exception above: it overrides unlayered `[data-color-mode]` rules, which a layered utility cannot |
| `.menu-row` | NoteActionsMenu, NoteRowMenu, NoteFontSizeMenu, TagBreadcrumb path menu (`TagPathMenuRow`) | `w-full justify-start gap-2 font-normal h-11 md:h-9` — Button that reads as a menu entry; owns the finger-vs-mouse height so the menus cannot drift apart |

### Bottom nav (`app/bottom-nav.css`)

Own file because the bar's whole geometry (circle, cut-out arcs, edge gap) belongs next to one comment, and `custom-components.css` is over the line limit. Imported unlayered like `ambient-glow.css`.

| Class | Used on | Controls |
|---|---|---|
| `.bottom-nav` | MobileBottomNav | Geometry variables — `--nav-search` (circle and row height), `--nav-tab-h`, `--nav-search-overlap`, `--nav-search-clearance` — and the edge gap: `--screen-corner` (55px, no browser API) and `--nav-edge`, which switches on `env(safe-area-inset-bottom)` from 8px to the gap concentric with the display corners; it sets the bar's margins. Needs `viewportFit: 'cover'` (`app/layout.tsx`) |
| `.nav-cutout-left`, `.nav-cutout-right` | MobileBottomNav tabs | `mask-image` arc that cuts the search circle's clearance out of a tab's inner edge. Single consumer, per the exception above: a concave edge is impossible with border-radius, and the geometry needs the comment next to it — inline it would be a 100-character arbitrary property twice. Radius deliberately stays at the call site (unlayered file) |

### Ambient glow (`app/ambient-glow.css`)

Own file because keyframes plus a conic gradient with a mask do not fit inline, and `custom-components.css` is already over the line limit.

| Selector | Used on | Controls |
|---|---|---|
| `body::after` | every page | static radial `--ambient-glow` from the bottom-left corner |
| `.ambient-loading-glow`, `.is-active`, `.is-loading` | AmbientLoadingGlow (single consumer) | one masked conic gradient cycling `--ambient-orbit-1`…`4`, rotating around the corner while a navigation is pending or after a loading pulse such as a todo change (plus a minimum hold, see AmbientLoadingGlow). The tokens carry more alpha than the resting look and the layer's opacity scales it back (desktop idle 0.2, active 0.28). Below `lg` the square is sized by `vmin` instead of `vmax` (on a tall phone `vmax` would push the band to mid-screen) with its own opacities (idle 0.25, `.is-todos` idle 0.1 on the todo board, pulse 0.15), and `.is-loading` (navigations only, never a pulse) uses the headroom: opacity 0.35 and `scale: 1.35`, with 1 s ease-in-out transitions; `.is-settling` keeps the orbit turning while it fades back (`SETTLE_MS`) |

Stacking: both overlays at `z-index: 40`, `pointer-events: none`; the desktop sidebar (`z-45`) sits above, portaled Radix layers (`z-50`) above that. In-flow elements below 40 get tinted.

## Theme System

- Dark/light via `next-themes` (class-based, `.dark` on `<html>`)
- ThemeProvider in `app/providers.tsx`
- Prefer CVA variants over inline Tailwind overrides for multiple visual styles
