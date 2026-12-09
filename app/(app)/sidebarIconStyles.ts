// Icon sizes of the sidebar, its lists and the note header: finger-sized below lg (touch Sheet,
// `useIsMobile`), mouse-sized from lg. TS constants, not CSS classes: twMerge must see the tokens
// to replace the Button base's `[&_svg:not(…)]` size. On SidebarMenuButton the base `[&>svg]:size-4`
// stays and loses on specificity.

const ICON_20_16 = "[&_svg:not([class*='size-'])]:size-5 lg:[&_svg:not([class*='size-'])]:size-4";
const ICON_20_12 = "[&_svg:not([class*='size-'])]:size-5 lg:[&_svg:not([class*='size-'])]:size-3";

/** Every icon button's touch box: 40px, apart by the containers' gap-1. `after:inset-0`: no widened
 *  icon-xs hit area, which would overlap the neighbours. */
const TOUCH_BOX = 'size-10 after:inset-0';

/** The attachment paperclip next to its count: an indicator, sized to the text, not a button. */
export const SIDEBAR_ROW_ICON = "[&_svg:not([class*='size-'])]:size-4 lg:[&_svg:not([class*='size-'])]:size-3";

export const SIDEBAR_HEADER_ICON = `flex size-10 shrink-0 items-center justify-center rounded-md p-0 lg:size-7 ${ICON_20_16}`;

export const SIDEBAR_FOOTER_ICON = `${TOUCH_BOX} lg:size-6 ${ICON_20_12}`;

/** Switches at lg, not the header's md: 768–1023px is still a touch layout. */
export const NOTE_HEADER_ICON = SIDEBAR_FOOTER_ICON;

export const SIDEBAR_FOOTER_ACTION = `h-10 lg:h-8 ${ICON_20_16}`;

export const SIDEBAR_FOOTER_ACTION_XS = `h-10 lg:h-6 ${ICON_20_12}`;

/** Below lg an icon-only square: the label does not fit beside four footer icons. */
export const SIDEBAR_FOOTER_CREATE = `${SIDEBAR_FOOTER_ACTION} max-lg:size-10 max-lg:flex-none max-lg:justify-center`;

/** Folder rows and the tag breadcrumb buttons above them share one icon size. */
export const SIDEBAR_LIST_ICON = ICON_20_16;

export const SIDEBAR_BREADCRUMB_BUTTON = `${TOUCH_BOX} lg:size-6 ${SIDEBAR_LIST_ICON}`;

/** A note row's "…" menu trigger: the footer's touch size, the row's 20px box from lg. */
export const SIDEBAR_ROW_ACTION = `${TOUCH_BOX} lg:size-5 ${ICON_20_12}`;

/** Highlight of the sidebar spot a dragged note lands in on release — shared by the folder rows
 *  and the back button, so both drop targets look alike. */
export const DROP_TARGET_ACTIVE = 'bg-primary/10 ring-2 ring-inset ring-primary/60';

/** A drop target that does not look like one (the back button), marked while a note is dragged.
 *  Never applied together with DROP_TARGET_ACTIVE. */
export const DROP_TARGET_AVAILABLE = 'ring-1 ring-inset ring-primary/40';
