# Architecture — Components, Hooks & shadcn

Reference of the `architecture` skill. Loaded for changes to `components/**`, `hooks/**` or client components under `app/(app)/**`.
Curated, not complete — see `SKILL.md`.

Used from here too, but inventoried elsewhere by path class:

- TTS-/Storage-Helfer `lib/markdownToPlainText.ts`, `lib/selectGermanVoice.ts`, `lib/localStorageState.ts` → `references/core.md`
- `app/share/[token]/SharedNoteView.tsx` (renderer of the public share page) → `references/routes.md`

## Key Components

| Component | Location |
|---|---|
| MarkdownEditor | `components/MarkdownEditor.tsx` — `[[` + Cmd+L for note linking; imperative handle in `hooks/useMarkdownEditorHandle.ts` (incl. `insertLink`: at the cursor, appended in preview) |
| MarkdownEditorToolbar | `components/MarkdownEditorToolbar.tsx` — editor toolbar |
| MarkdownPreview | `components/MarkdownPreview.tsx` — rendered markdown view |
| NoteLinkPicker | `components/NoteLinkPicker.tsx` — reusable note search dialog |
| NoteTagBadges | `components/NoteTagBadges.tsx` — up to two leaf-tag badges; used by NoteCommandItem and PinnedNotesOverview |
| NoteCommandItem | `components/NoteCommandItem.tsx` — one note row in a cmdk list, shared by NoteLinkPicker and CommandPalette |
| InternalLink | `components/InternalLink.tsx` — internal note link renderer |
| SyncStatusIndicator | `components/SyncStatusIndicator.tsx` — offline sync status |
| AttachmentList | `components/AttachmentList.tsx` — "Anhänge" section: takes body + all attachments and lists the unlinked ones (`unreferencedAttachments`); hidden when none. Optional `onInsert`/`onDelete` (absent on the share page = read-only); delete goes through ConfirmDeleteDialog |
| AttachmentItem | `components/AttachmentItem.tsx` — one list entry: image thumbnail, inline video, audio popover; row with name, type, size, actions |
| ConfirmDeleteDialog | `components/ConfirmDeleteDialog.tsx` — shared destructive-confirmation skeleton (cancel + destructive button, pending spinner, optional error line) |
| NoteOutline | `components/NoteOutline.tsx` — heading-based outline, shared by editor and share view; the heading scan `extractHeadings` lives in `lib/noteHeadings.ts` (also used by the API's section filter) |
| AppSidebar | `app/(app)/AppSidebar.tsx` — sidebar shell, double-click-to-create, swipe-back |
| AppSidebarHeader | `app/(app)/AppSidebarHeader.tsx` — tabs (`visibleNavTabs`: Notizen/Aufgaben, plus Dokumente while paperless is configured; icon-only, label as tooltip + sr-only span; order Notizen, Dokumente, divider (`separatorBefore`), Aufgaben; every header and footer icon control — and the note header's icon buttons (`NOTE_HEADER_ICON`) — takes its size from `app/(app)/sidebarIconStyles.ts` — 40px squares / 20px icons below lg (touch sheet), desktop sizes from lg, "Neue Notiz" an icon square below lg; every tap, the active one too, pulls via `onTabClick` = `refreshFromServer`), sync indicator. No logout in the UI: a session ends by its cookie, and the `/login` mount purges the SW pages cache |
| navTabs | `app/(app)/navTabs.ts` — `NAV_TABS`, `isTabActive` (path under href; Notizen is the fallback for every unclaimed path), `visibleNavTabs`, `navTab` |
| DocumentsSidebar | `app/(app)/documents/DocumentsSidebar.tsx` — replaces the whole notes sidebar body on `/documents/**` (AppSidebar switches on `paperlessEnabled` + path): search (debounced, `useDocumentSearch`, "Mehr laden" pages with the query the list belongs to), `DocumentRow` list (thumb, title, date · correspondent, tag badges; a `div` column so SidebarMenuButton's last-span truncate cannot clip the badges), online-only hint |
| DocumentPane | `app/(app)/documents/DocumentPane.tsx` — main view of `/documents/[id]`: title, `documentMeta`, download, iframe on `/preview`. Fetches metadata in the browser — a server render would put it into HTML the SW caches for navigations |
| DocumentsHint / OpenListButton | `app/(app)/documents/` — the icon + message state (empty, offline, error, not found); below lg the only way back into the list sheet (the bottom bar has no Dokumente tab) |
| fetchPaperless | `app/(app)/documents/fetchPaperless.ts` — the one browser-side GET against the passthrough: `tryFetch` (null → offline, 401 → /login), 404 → not found, the reply parsed with the route's own schema; used by DocumentPane and useDocumentSearch |
| DocumentActions | `app/(app)/documents/DocumentActions.tsx` — icon-only "PDF öffnen" (new tab: iOS Safari shows only page 1 of a PDF in an iframe, the native viewer shows all) and "Herunterladen"; label = tooltip + accessible name |
| documentPaths | `app/(app)/documents/documentPaths.ts` — `documentPath(id)`, `documentApiPath(id, variant?)`: every URL the documents UI builds |
| useSidebarDoubleClick | `app/(app)/useSidebarDoubleClick.ts` — double click on empty sidebar space creates a note; ignores interactive targets |
| OfflineReloadButton | `app/offline/OfflineReloadButton.tsx` — client island used by `/offline` for the "Erneut versuchen" reload button |
| NotesSidebarContent | `app/(app)/NotesSidebarContent.tsx` — Tags/"Alle"/trash view switch (`VIEWS` in `viewStore.ts`) and main note list (pinned moved to PinnedNotesGroup) |
| TrashView | `app/(app)/TrashView.tsx` — trash view in the notes sidebar: restore, delete permanently, empty; online-only (shows `TRASH_ONLINE_ONLY_MESSAGE` offline) |
| RetentionSelector | `app/(app)/RetentionSelector.tsx` — the trash's auto-purge retention picker; TrashView persists the choice via `/api/user/settings` |
| useTrashData | `app/(app)/useTrashData.ts` — loads `/api/trash` (which also purges expired items) for TrashView |
| PinnedNotesOverview | `app/(app)/notes/PinnedNotesOverview.tsx` — quick-open tile grid of pinned notes on the `/notes` empty state; shares `usePinnedNotes` with PinnedNotesGroup |
| PinnedNotesGroup | `app/(app)/PinnedNotesGroup.tsx` — pinned-notes sidebar group, shown after SharedNotesEntry; caps at 40vh and scrolls internally |
| TodosSidebarContent | `app/(app)/TodosSidebarContent.tsx` — todos sidebar content |
| TagNoteList | `app/(app)/TagBrowser.tsx` — the notes at the current tag level, ordered by the per-device choices in `noteSortStore.ts` (field `ChoicePopover` + direction button above the rows); the drill-down itself lives in TagNavigation |
| TagNavigation | `app/(app)/TagNavigation.tsx` — tag drill-down list, drag-to-move onto folders; renders TagBreadcrumb. Its ringed panel IS the boundary to whatever sits above, so the preceding block (PinnedNotesGroup, else SharedNotesEntry) drops its `separator` — decided in `useSidebarChrome`, which therefore also derives this panel's `childNodes` (scope folder first via `scopeFirst`). The API key's scope folder (`apiTagScope` prop from the layout, `getUiTagScope`) is colored `text-scope-tag` and carries an sr-only "KI-Ordner" |
| TagBreadcrumb | `app/(app)/TagBreadcrumb.tsx` — the current folder's name plus its action, sized like the folder rows below it (label `text-base md:text-sm`, icons 20px on touch, 16px from lg, via `SIDEBAR_LIST_ICON`, shared with the folder rows); TagNavigation draws a `SidebarSeparator` between it and the child folders. A 16rem sidebar cannot hold the path and a readable folder name at once, so the row shows only the leaf (full width, `title` carries the whole path). `ChevronLeft` always steps up one level (`parentTagPath`, root at depth 1) and is a drop target (`TagParentButton.tsx`): a dragged note moves one level up (at depth 1 the folder tag is only removed), marked and pinging while any note is dragged (`useNoteDragActive`, no ping under reduced motion), not in sync-fehler; from depth 2 a `ChevronsLeft` beside it opens a Popover listing root + every ancestor for a direct jump (rows: `TagPathMenuRow.tsx`, `h-11` below `md` for touch) |
| TagFolderIcon | `app/(app)/TagFolderIcon.tsx` — the icon of a tag-navigation row, shared by TagNavigation and CommandPalette's tag mode. Same icon for every row regardless of sub-tags; rationale in the file's header comment |
| DataProvider | `app/(app)/DataProvider.tsx` — client-side data context |
| DeleteNoteDialog | `app/(app)/DeleteNoteDialog.tsx` — note deletion confirmation (on ConfirmDeleteDialog) |
| DeleteTagFolderDialog | `app/(app)/DeleteTagFolderDialog.tsx` — tag folder deletion confirmation (on ConfirmDeleteDialog) |
| FailedSyncDialog | `app/(app)/FailedSyncDialog.tsx` — the failed-sync inspector: lists every failed entry with title, folder, storage location, cause and content, plus per-entry open/retry/copy/discard. Owns the two-step "Alle verwerfen" confirmation in its footer (`FailedSyncFooter`), so there is no separate confirm dialog. Rows in `FailedSyncRow` / `FailedSyncRowDetails`, data via `useFailedSyncDetails`. Opened from SyncStatusIndicator (also while offline) and from the sync-fehler TagNavigation toolbar |
| NoteListItem | `app/(app)/NoteListItem.tsx` — note list entry (all notes, tag folder, pinned group); flex row, so the truncated title runs up to the visible controls (attachment count + NoteRowMenu; from lg they share one grid cell, trigger on hover/focus); row highlight on the li |
| NoteRowMenu | `app/(app)/NoteRowMenu.tsx` — a note row's ⋯ menu (pin/unpin, move to trash + `DeleteNoteDialog`) on MenuPopover |
| MobileBottomNav | `app/(app)/MobileBottomNav.tsx` — bottom tab bar with the round search button between the two tabs, the only pointer-driven way into the palette (`paletteStore.set(true)`). Every tab tap (active one too) pulls via `refreshFromServer`. `lg:hidden`, not `md:hidden`: that is where `useIsMobile` and the Sheet sidebar switch over, so between 768 and 1023px the bar used to be gone with nothing in its place |
| useVisualViewportHeight | `hooks/useVisualViewportHeight.ts` — tracks `window.visualViewport`; sets `--app-h` on `<html>` and toggles `data-keyboard-open` so the app shell shrinks and mobile UI hides when the on-screen keyboard opens |
| useNoteKeyboardShortcuts | `hooks/useNoteKeyboardShortcuts.ts` — the note editor's Escape (two-stage: leave edit mode, else offer to delete an untitled note) plus Mod+O / Mod+Shift+O via `useGlobalShortcut`. Escape keeps its own bubble-phase listener: it is no Mod combo, and its `preventDefault` is what `useNoteSelection` reads to see the key was consumed |
| useGlobalShortcut | `hooks/useGlobalShortcut.ts` — binds one of the combos in `lib/globalShortcuts.ts` for a component's lifetime; the only sanctioned way to add a global Mod shortcut. Reads the handler through a ref, so an inline closure sees the current render and re-registration is limited to a changed combo. Cannot bridge the mount: whatever must survive a page load has to be bound from a statically imported component, as `CommandPaletteClient` does |
| useFocusOnEditMode | `hooks/useFocusOnEditMode.ts` — focuses MarkdownEditor when preview switches to edit |
| useAutoShowOutline | `hooks/useAutoShowOutline.ts` — opens the outline once content overflows the editor viewport |
| ViewportEffects | `app/(app)/ViewportEffects.tsx` — mounts `useVisualViewportHeight` to expose `--app-h` and `data-keyboard-open` for the app shell |
| AmbientLoadingGlow | `app/(app)/AmbientLoadingGlow.tsx` — loading indicator, faintly visible while idle: fixed overlay (`.ambient-loading-glow`) that orbits four colours around the corner glow while `useNavigationLoadingPending()` is true or after a `useLoadingPulse()` pulse (read via `useLoadingPulseTick()`), held for at least 1600 ms (`MIN_VISIBLE_MS`) after each pending start or pulse because cached navigations settle in milliseconds; the hold remembers its kind, and only navigation holds set `is-loading` (stronger and larger on the mobile layout), so todo pulses stay subtle; `is-todos` (the todo board, via `isTabActive`) lets the mobile layout rest fainter there; after each active → idle edge `is-settling` keeps the orbit turning for `SETTLE_MS` (1000 ms, the mobile transition duration) so it fades back instead of freezing; mounted in the app layout inside NavigationLoadingProvider |
| useTagStateSync | `app/(app)/useTagStateSync.ts` — sidebar tag-path reconciliation (note open, tag edits, palette nav); the folder decision itself is `lib/sidebarPath.ts` |
| useSyncDrain | `hooks/useSyncDrain.ts` — the two outbox drain paths: `syncNow` (user-initiated, pushes then pulls, rejects when the outbox is not empty afterwards, or when the pull did not land) and `syncPending` (fired after every mutation, arms the retry loop, never pulls on its own). `useDataSync`'s backoff effect calls the same `drain`, so manual and automatic cannot drift. Also returns `syncFailedState` (re-reads the failed queue, guarded version bump), which `useDataSync` calls from its mount effect — both queue counts are seeded there rather than in the state initializers |
| useServerPull | `hooks/useServerPull.ts` — the one server pull, run through `coalesceRuns` (never two at once; a call during a pull gets a follow-up that starts after it): health gate, `/api/notes` + `/api/todos` merged independently (a failing half must not cost the other its update), then `pullStaleNoteBodies` for the note contents the list cannot carry. Returns `false` when the pull did not fully land — silence here is what made the manual sync button look dead — and `pulledNoteIds`, the ids whose cached body it replaced. Split out of `useDataSync` for the 200-line cap, like `useSyncDrain` |
| useForegroundPull | `hooks/useForegroundPull.ts` — pulls on `visibilitychange` → visible and on the offline → online edge of `isOnline` (not on mount: the server rendered fresh lists). Called from `useDataSync`; never awaited, never reported |
| useTodoActions | `app/(app)/useTodoActions.ts` — the three todo mutations, split out of DataProvider; each writes through the offline layer, never a server action, then pulses the ambient loading glow (`useLoadingPulse()`), which is why NavigationLoadingProvider wraps DataProvider |
| useSidebarChrome | `app/(app)/useSidebarChrome.ts` — pinned rows, tag folders and `hasTagNav` for AppSidebar. Both lists are derived here, not inside the components that render them, because their emptiness also decides which block drops its separator above the tag navigator |
| useFailedEntityIds | `app/(app)/useFailedEntityIds.ts` — failed-sync ids for one entity type, shared by the sidebar tag and the todo cards. Memo keyed on `failedSyncVersion`, which localStorage cannot signal on its own. Empty until mounted — see `useClientMounted` |
| useClientMounted | `hooks/useClientMounted.ts` — false during SSR *and* the hydration render, true after. Carries the canonical write-up of the rule it exists for: nothing derived from `localStorage`, the clock or `next-themes` may reach the hydration render (React #418), and which of the two shapes — gate a derived value vs. seed SSR-neutral state and correct it in a mount effect — applies where. Other sites point here instead of restating it |
| useColorMode | `hooks/useColorMode.ts` — `resolvedTheme`, but never before the mount; takes the pre-mount fallback so callers match their own surrounding markup (`MarkdownEditor` 'dark', `SharedNoteView` 'light'). Exists because both had a private copy of the expression and one call site forgot to use it |
| CommandPalette | `app/(app)/CommandPalette.tsx` — the search dialog (@ prefix for tag navigation, and for creating a tag that does not exist yet — `createTagFolder` from `useCreateNote`, plus a `/notes` push so an offline create is visible at all). Controlled: `open` and the Mod+P binding belong to `CommandPaletteClient`. The query and the ranking sit in an inner `CommandPaletteContent` that Radix mounts only while the dialog is open, so closing discards the search by unmounting — the same split as `NoteLinkPickerContent`, and for the same reason: `open` is flipped directly — by Mod+P and by the bottom bar's search button — without ever passing through `onOpenChange`, so no close handler sees every way out. Anchored to the top below `lg` so the on-screen keyboard cannot cover the result list |
| CommandPaletteTags | `app/(app)/CommandPaletteTags.tsx` — the palette's `@` mode: the ranked tag rows plus the create row below them. Below, not above, on purpose: cmdk preselects the first row, so Enter has to keep hitting the best existing tag (`@arb` still jumps to `arbeit`) and the create row inherits the preselection exactly when nothing matches. Its whole `CommandGroup` is conditional — with filtering off cmdk would leave an empty group's heading standing |
| CommandPaletteNotes | `app/(app)/CommandPaletteNotes.tsx` — the palette's ordinary mode: the note rows, the todo rows and the create row below them. Last on purpose, for the same reason as the tag one: cmdk preselects the first row, so Enter keeps opening the best existing note and the create row inherits the preselection exactly when nothing matched. Unlike a tag path it stays offered even on an exact title hit — two notes may share a title. Split out of `CommandPalette.tsx`, which was at its line cap |
| tagNavigationStore | `app/(app)/tagNavigationStore.ts` — cross-component tag path navigation |
| currentFolderStore | `app/(app)/currentFolderStore.ts` — a mirror of `AppSidebar`'s `folderParent` so the palette's create row files a note into the folder the sidebar is browsing, plus `folderTags`, the shared "root means no tag" rule both create paths use. A mirror, not the owner: the path stays in `useTagStateSync`, which adjusts it during render — legal for `useState`, not for a store write. Only `AppSidebar` calls `set` |
| paletteStore | `app/(app)/paletteStore.ts` — `open` of the command palette. A store because its two owners, `CommandPaletteClient` (Mod+P) and `MobileBottomNav` (search button), are siblings under a server component; carries why it is not built on a shared store factory |
| CommandPaletteClient | `app/(app)/CommandPaletteClient.tsx` — loads the palette via `dynamic(ssr:false)` and binds Mod+P; `open` itself lives in `paletteStore`. The binding is out here because this file is in the layout's static bundle while the dialog's chunk is fetched only after hydration — binding the shortcut inside it swallowed the first press after every page load. The bottom bar's search button is in the same static bundle and inherits that guarantee |
| NoteEditor | `app/(app)/notes/[id]/NoteEditor.tsx` — note editing logic |
| NoteHeader | `app/(app)/notes/[id]/NoteHeader.tsx` — note header: title, tags, outline (desktop), "Vorschau" (edit mode only — preview → edit is a tap on the note), font size, copy, ⋯ menu |
| NoteFontSizeMenu | `components/NoteFontSizeMenu.tsx` — font-size popover shared by NoteHeader (passes `triggerClassName={NOTE_HEADER_ICON}`) and `SharedNoteView` (plain `icon-xs`, next to its read-aloud button); writes `noteFontStore` (`lib/noteFontStore.ts`). The step class sits on `<html>`: `NOTE_FONT_SIZE_INIT_SCRIPT` in the root layout's `<head>` sets it before first paint, `noteFontStore.set` swaps it; neither view applies it (steps in `lib/noteFontConstants.ts`) |
| MenuPopover | `components/MenuPopover.tsx` — the one trigger + popover shell (placement, arrow, open/active accent) behind ChoicePopover, NoteActionsMenu, NoteRowMenu and ReadAloudControls |
| ChoicePopover | `components/ChoicePopover.tsx` — generic one-of-n popover on MenuPopover (`menu-row`s, active row `bg-accent` + `aria-pressed`); used by NoteFontSizeMenu and the tag-folder sort field in TagNoteList |
| NotePageClient | `app/(app)/notes/[id]/NotePageClient.tsx` — note page client logic |
| TagInput | `app/(app)/notes/[id]/TagInput.tsx` — tag editing with autocomplete |
| TagBadge | `app/(app)/notes/[id]/TagBadge.tsx` — tag display badge |
| NoteActionsMenu | `app/(app)/notes/[id]/NoteActionsMenu.tsx` — ⋯ popover in the note header, on MenuPopover (attachment upload, share, read-aloud, tags on mobile); views menu ⇄ share / read. Calls `useReadAloud` itself (not inside the content) so playback survives closing; opens on the read view while playing |
| ShareMenuView | `app/(app)/notes/[id]/ShareMenuView.tsx` — share panel inside the actions menu (expiry select + ShareNoteBody), wraps useShareInfo |
| ShareNoteBody | `app/(app)/notes/[id]/ShareNoteBody.tsx` — share panel body (fetch state, copy link, expiry display, revoke); rendered inside ShareMenuView |
| useShareInfo | `app/(app)/notes/[id]/useShareInfo.ts` — hook orchestrating share state lifecycle (fetch, create, revoke, change preset) |
| ReadAloudControls | `components/ReadAloudControls.tsx` — standalone speaker popover (on MenuPopover) for the share view (the editor uses the ⋯ menu) |
| useReadAloud | `hooks/useReadAloud.ts` — read-aloud orchestration (system/neural TTS with auto-fallback, voices) returning `ReadAloudPanel` props; host it outside unmounting popover content |
| ReadAloudPanel | `components/ReadAloudPanel.tsx` — read-aloud popover body (transport, engine + voice pickers, progress/notice) |
| useSpeech | `hooks/useSpeech.ts` — Web Speech (system) engine: chunked utterances, keep-alive, rate |
| useSpeechVoices | `hooks/useSpeechVoices.ts` — German system-voice list + persisted choice |
| useNeuralSpeech | `hooks/useNeuralSpeech.ts` — Piper/vits-web neural engine (single-shot synth, OPFS model cache) |
| useAttachmentUpload | `hooks/useAttachmentUpload.ts` — note attachment upload flow (hidden input + progress); attaches only, never writes a link into the body (drop/paste in the editor still does) |
| SharedNotesEntry | `app/(app)/SharedNotesEntry.tsx` — sidebar entry + badge that opens the shared-notes dialog (online-only, hidden in todos view) |
| SharedNotesDialog | `app/(app)/SharedNotesDialog.tsx` — list dialog for all of a user's active share links (open / copy / revoke) |
| SharedNotesList | `app/(app)/SharedNotesList.tsx` — presentational list rendered inside the dialog |
| sharedNotesStore | `app/(app)/sharedNotesStore.ts` — `useSyncExternalStore` for current user's active shares (`refresh`, `upsert`, `removeByNoteId`); `refresh` is a `coalesceRuns` runner, the optimistic mutations `markDirty` it |
| TodoBoard | `app/(app)/todos/TodoBoard.tsx` — 3-column grid |
| TodoDialog | `app/(app)/todos/TodoDialog.tsx` — create/edit with note linking |
| TodoDescriptionField | `app/(app)/todos/TodoDescriptionField.tsx` — description as a bounded `MarkdownEditor` with a preview/edit `ToggleGroup` |
| TodoColumn | `app/(app)/todos/TodoColumn.tsx` — one board column |
| useTodoColumnDrop | `app/(app)/todos/useTodoColumnDrop.ts` — the column's drag & drop state machine (highlight ring, drop position, the write a drop implies), split out of TodoColumn |
| todoColumnStyles | `app/(app)/todos/todoColumnStyles.ts` — `todoColumns` metadata + per-column token classes, split out of TodoColumn |
| TodoCard | `app/(app)/todos/TodoCard.tsx` — individual todo card; carries the failed-sync badge, since todos have no sidebar folder to mark |
| LinkedNotesField | `app/(app)/todos/LinkedNotesField.tsx` — link notes to todos |

## Installed shadcn/ui Components

button, card, input, dialog, textarea, badge, sidebar, separator, sheet, tooltip, skeleton, checkbox, select, command, popover, label, progress, collapsible, toggle-group

`collapsible` and `toggle-group` are hand-written against the unified `radix-ui` package
(like every other wrapper here) rather than added via `npx shadcn@latest add` — that would
pull in separate `@radix-ui/react-*` dependencies. `toggle-group` inlines the item styles
instead of importing them from a standalone `toggle` wrapper.
