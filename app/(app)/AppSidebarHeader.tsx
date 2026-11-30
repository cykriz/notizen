import Link from 'next/link';
import { SidebarHeader, SidebarMenu, SidebarMenuItem, SidebarMenuButton, SidebarSeparator } from '@/components/ui/sidebar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { SyncStatusIndicator } from '@/components/SyncStatusIndicator';
import { isTabActive, visibleNavTabs } from './navTabs';
import { SIDEBAR_HEADER_ICON } from './sidebarIconStyles';

interface AppSidebarHeaderProps {
  // Server env read (lib/paperlessClient.ts isPaperlessEnabled) — shows the "Dokumente" tab.
  paperlessEnabled: boolean;
  pathname: string;
  /**
   * Pulls the server state. The (app) layout persists across client navigation,
   * so without this another device's edits only show up after the sync button.
   * Fires on every tab tap — including the active one — and is never awaited.
   */
  onTabClick: () => Promise<unknown>;
}

// Icon-only tabs: the label is a tooltip for the eye and an sr-only span for the
// accessible name. Tabs and the sync indicator share SIDEBAR_HEADER_ICON (box,
// radius, icon size, hover), so the row reads as one strip of equal controls.
export function AppSidebarHeader({ paperlessEnabled, pathname, onTabClick }: AppSidebarHeaderProps) {
  return (
    <SidebarHeader className="gap-3">
      <div className="flex items-center gap-2">
        <SidebarMenu className="flex-row gap-1">
          {visibleNavTabs(paperlessEnabled).map((tab) => (
            <SidebarMenuItem key={tab.href} className="flex items-center gap-1">
              {/* The same line as every other sidebar divider (`--sidebar-border`), just upright;
                  `self-stretch` makes it as tall as the tab row. */}
              {tab.separatorBefore && <SidebarSeparator orientation="vertical" className="mx-1 self-stretch" />}
              <Tooltip>
                <TooltipTrigger asChild>
                  <SidebarMenuButton asChild isActive={isTabActive(tab.href, pathname)} size="sm" className={SIDEBAR_HEADER_ICON}>
                    <Link
                      href={tab.href}
                      onClick={() => {
                        void onTabClick();
                      }}
                    >
                      <tab.icon />
                      {/* SidebarMenuButton's base truncates its last span; inert on an sr-only label. */}
                      <span className="sr-only">{tab.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </TooltipTrigger>
                <TooltipContent side="bottom">{tab.label}</TooltipContent>
              </Tooltip>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <SyncStatusIndicator />
        </div>
      </div>
    </SidebarHeader>
  );
}
