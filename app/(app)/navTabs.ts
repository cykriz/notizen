import { FileArchive, FileText, ListChecks } from 'lucide-react';
import { DOCUMENTS_LABEL } from '@/lib/paperlessConstants';
import { DOCUMENTS_PATH, NOTES_PATH, TODOS_PATH } from '@/lib/pathConstants';

// Header order: the two reading views, a divider, then the task board.
export const NAV_TABS = [
  { href: NOTES_PATH, label: 'Notizen', icon: FileText, separatorBefore: false },
  { href: DOCUMENTS_PATH, label: DOCUMENTS_LABEL, icon: FileArchive, separatorBefore: false },
  { href: TODOS_PATH, label: 'Aufgaben', icon: ListChecks, separatorBefore: true },
] as const;

export type NavTab = (typeof NAV_TABS)[number];
export type NavTabHref = NavTab['href'];

function matches(href: string, pathname: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * A tab is active when the path lies under its href. Notes is the fallback: every
 * path no other tab claims (note pages, "/", the trash view) belongs to it.
 */
export function isTabActive(href: NavTabHref, pathname: string): boolean {
  if (href !== NOTES_PATH) {
    return matches(href, pathname);
  }

  return !NAV_TABS.some((tab) => tab.href !== NOTES_PATH && matches(tab.href, pathname));
}

/** The tabs to show: "Dokumente" only while the paperless integration is configured. */
export function visibleNavTabs(paperlessEnabled: boolean): readonly NavTab[] {
  return NAV_TABS.filter((tab) => paperlessEnabled || tab.href !== DOCUMENTS_PATH);
}

type TabsByHref = { [T in NavTab as T['href']]: T };
// Built from NAV_TABS, so every NavTabHref has an entry — the lookup below is total by type.
const TABS_BY_HREF = Object.fromEntries(NAV_TABS.map((t) => [t.href, t])) as TabsByHref;

/** One tab by href — for layouts that place specific tabs rather than mapping them all. */
export function navTab<H extends NavTabHref>(href: H): TabsByHref[H] {
  return TABS_BY_HREF[href];
}
