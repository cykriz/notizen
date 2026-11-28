import Link from 'next/link';
import { SidebarHeader, SidebarMenu, SidebarMenuItem, SidebarMenuButton } from '@/components/ui/sidebar';
import { SyncStatusIndicator } from '@/components/SyncStatusIndicator';
import { LogoutButton } from './LogoutButton';
import { NAV_TABS, isTabActive } from './navTabs';

interface AppSidebarHeaderProps {
  authEnabled: boolean;
  pathname: string;
  /**
   * Pulls the server state. The (app) layout persists across client navigation,
   * so without this another device's edits only show up after the sync button.
   * Fires on every tab tap — including the active one — and is never awaited.
   */
  onTabClick: () => Promise<unknown>;
}

export function AppSidebarHeader({ authEnabled, pathname, onTabClick }: AppSidebarHeaderProps) {
  return (
    <SidebarHeader className="gap-3">
      <div className="flex items-center gap-3">
        <SidebarMenu className="flex-row gap-1">
          {NAV_TABS.map((tab) => (
            <SidebarMenuItem key={tab.href}>
              <SidebarMenuButton asChild isActive={isTabActive(tab.href, pathname)} size="sm">
                <Link
                  href={tab.href}
                  onClick={() => {
                    void onTabClick();
                  }}
                >
                  <tab.icon />
                  <span>{tab.label}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <SyncStatusIndicator />
          {authEnabled && <LogoutButton />}
        </div>
      </div>
    </SidebarHeader>
  );
}
