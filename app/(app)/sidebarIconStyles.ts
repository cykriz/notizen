// The icon controls of the sidebar — header row (nav tabs, sync indicator) and footer
// ("Neue Notiz", folder, view, trash, selection) — plus the note header's icon buttons,
// which borrow the footer size (`NOTE_HEADER_ICON`). One rule for all of them: finger-sized
// below lg, where the sidebar is a touch Sheet (`useIsMobile`), mouse-sized from lg.
//
// TS constants, not custom-components.css classes: every consumer merges them via
// cn() over a base of the same groups (SidebarMenuButton `w-full p-2`, Button
// `size-9` / `icon-xs` / `sm`), and twMerge can only resolve tokens it sees. The icon
// size uses the Button base's selector variant (`[&_svg:not(…)]`): on a Button twMerge
// replaces the base token. On SidebarMenuButton the base `[&>svg]:size-4` stays in the
// class list, dead — ours wins there on selector specificity, not by merging.

/** Header row: one square per control, so tabs and sync read as a strip of equals. */
export const SIDEBAR_HEADER_ICON =
  "flex size-10 shrink-0 items-center justify-center rounded-md p-0 lg:size-7 [&_svg:not([class*='size-'])]:size-5 lg:[&_svg:not([class*='size-'])]:size-4";

/** Footer icon-only button. `after:inset-0`: icon-xs widens its hit area below md, which a
 *  40px square no longer needs and which would overlap its neighbours. */
export const SIDEBAR_FOOTER_ICON =
  "size-10 after:inset-0 lg:size-6 [&_svg:not([class*='size-'])]:size-5 lg:[&_svg:not([class*='size-'])]:size-3";

/** The note header's icon buttons: deliberately the same size as the sidebar footer icons, so
 *  both toolbars read as one size on touch. Follows the sidebar's `lg` switch, not the header's
 *  own `md` layout switch: 768–1023px is still a touch Sheet layout (`useIsMobile`). */
export const NOTE_HEADER_ICON = SIDEBAR_FOOTER_ICON;

/** Footer button with icon + text on a `sm` Button ("Papierkorb"): desktop keeps `sm`'s h-8 / 16px icon. */
export const SIDEBAR_FOOTER_ACTION = "h-10 lg:h-8 [&_svg:not([class*='size-'])]:size-5 lg:[&_svg:not([class*='size-'])]:size-4";

/** The same on an `xs` Button ("Tags zuweisen" in the selection footer): desktop keeps `xs`'s h-6 / 12px icon. */
export const SIDEBAR_FOOTER_ACTION_XS = "h-10 lg:h-6 [&_svg:not([class*='size-'])]:size-5 lg:[&_svg:not([class*='size-'])]:size-3";

/** "Neue Notiz" next to four footer icons: no room for its label in the 18rem sheet at 40px, so
 *  below lg it is one more icon square (label sr-only, see NotesSidebarFooter) — a label from lg. */
export const SIDEBAR_FOOTER_CREATE = `${SIDEBAR_FOOTER_ACTION} max-lg:size-10 max-lg:flex-none max-lg:justify-center`;

/** The tag breadcrumb's icon-xs buttons: keeps icon-xs's box and phone hit area, but draws the
 *  icon at the 16px of the folder rows below it, so the header reads as part of the list. */
export const SIDEBAR_BREADCRUMB_ICON = "[&_svg:not([class*='size-'])]:size-4";
