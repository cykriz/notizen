import { listNotes } from '@/lib/fsNotes';
import { listTodos } from '@/lib/fsTodos';
import { getUserSession, NoUsersConfiguredError, UnauthorizedError } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { LOGIN_PATH, SETUP_PATH } from '@/lib/pathConstants';
import { getUiTagScope } from '@/lib/apiScope';
import { isPaperlessEnabled } from '@/lib/paperlessClient';

export const dynamic = 'force-dynamic';

import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from './AppSidebar';
import { CommandPaletteClient } from './CommandPaletteClient';
import { MobileBottomNav } from './MobileBottomNav';
import { DataProvider } from './DataProvider';
import { ViewportEffects } from './ViewportEffects';
import { NavigationLoadingProvider } from './NavigationLoadingProvider';
import { NoteLoadingBar } from './NoteLoadingBar';
import { AmbientLoadingGlow } from './AmbientLoadingGlow';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let notes: Awaited<ReturnType<typeof listNotes>> = [];
  let todos: Awaited<ReturnType<typeof listTodos>> = [];
  let apiTagScope = '';

  try {
    const { root, username } = await getUserSession();
    apiTagScope = getUiTagScope(username);
    [notes, todos] = await Promise.all([listNotes(root), listTodos(root)]);
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect(LOGIN_PATH);
    }

    if (err instanceof NoUsersConfiguredError) {
      redirect(SETUP_PATH);
    }

    // Offline — DataProvider will load from localStorage cache
  }

  return (
    <NavigationLoadingProvider>
      <DataProvider initialNotes={notes} initialTodos={todos}>
        <ViewportEffects />
        <AmbientLoadingGlow />
        <SidebarProvider>
          <AppSidebar apiTagScope={apiTagScope} paperlessEnabled={isPaperlessEnabled()} />
          <CommandPaletteClient />
          <SidebarInset className="max-h-(--app-h) min-w-0">
            <div className="flex flex-1 flex-col min-h-0">
              <div className="relative">
                <NoteLoadingBar />
              </div>
              {children}
            </div>
            <MobileBottomNav />
          </SidebarInset>
        </SidebarProvider>
      </DataProvider>
    </NavigationLoadingProvider>
  );
}
