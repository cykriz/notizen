# Architecture — Layout & Pages

Reference of the `architecture` skill. Loaded for changes to `page.tsx`, `layout.tsx`, `error.tsx`, `not-found.tsx`.

## Layout & Pages

- `app/(app)/layout.tsx` — Server component, fetches notes + todos, reads `isPaperlessEnabled()` (boolean to AppSidebar → header tabs), SidebarProvider + AppSidebar + SidebarInset
- `app/(app)/notes/page.tsx` — Empty state + pinned tiles (PinnedNotesOverview)
- `app/(app)/notes/[id]/page.tsx` — Note editor + "Anhänge" list of unlinked attachments (`NoteAttachments.tsx`, both modes)
- `app/(app)/todos/page.tsx` — todo board (3 columns)
- `app/(app)/documents/layout.tsx` — the one gate for `/documents/**`: `force-dynamic`, `notFound()` while `PAPERLESS_URL`/`PAPERLESS_TOKEN` are unset. Online-only by design (CLAUDE.md exception), not precached
- `app/(app)/documents/page.tsx` — empty state ("Wähle ein Dokument aus"); the list is the sidebar (DocumentsSidebar)
- `app/(app)/documents/[id]/page.tsx` — one document (DocumentPane, keyed by id); renders no document data on the server
- `app/offline/page.tsx` — Offline fallback page (top-level, no auth, no sidebar — SW caches and serves this when both network and the user-requested route are unavailable)
- `app/(app)/error.tsx` — Error boundary
- `app/share/[token]/page.tsx` — Public read-only shared note view (no `loading.tsx`: a Suspense boundary would flush 200 headers before `notFound()` could set 404)
- `app/share/layout.tsx`, `app/share/error.tsx`, `app/share/not-found.tsx` — share segment overrides (suppress PWA metadata, render anonymous error / 404 UI)
- Mobile: bottom tab bar via MobileBottomNav (`lg:hidden`) — Notizen / Suche / Aufgaben (picked by href via `navTab`; Dokumente is reached through the sidebar sheet's header), the middle button opening the command palette. A tap on the *active* tab toggles the sidebar sheet; nothing opens it automatically, so this is the only pointer affordance for the note list on a phone
