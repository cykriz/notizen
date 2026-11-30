import type { LucideIcon } from 'lucide-react';

/** A centred icon + message — the documents views' empty, offline and error states. */
export function DocumentsHint({ icon: Icon, text, children }: { icon: LucideIcon; text: string; children?: React.ReactNode }) {
  return (
    <div role="status" className="flex flex-col items-center gap-3 px-4 py-12 text-center text-muted-foreground">
      <Icon className="size-10" />
      <p className="text-sm">{text}</p>
      {children}
    </div>
  );
}
