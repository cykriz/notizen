'use client';

import { Download, Eye, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { DOCUMENTS_DOWNLOAD, DOCUMENTS_OPEN_PDF, PAPERLESS_VARIANT } from '@/lib/paperlessConstants';
import { documentApiPath } from './documentPaths';

interface ActionProps {
  href: string;
  label: string;
  icon: LucideIcon;
  variant: 'default' | 'outline';
  // Attributes that make the link a download or a new tab.
  linkProps: React.AnchorHTMLAttributes<HTMLAnchorElement>;
}

// Icon-only: the label is the tooltip and the accessible name. Finger-sized below lg.
function Action({ href, label, icon: Icon, variant, linkProps }: ActionProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button asChild size="icon" variant={variant} className="max-lg:size-10">
          <a href={href} aria-label={label} {...linkProps}>
            <Icon />
          </a>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

/**
 * "PDF öffnen" and "Herunterladen" for one document. Opening matters on iOS: Safari
 * shows only the first page of a PDF inside an iframe, while a new tab gets its full
 * native viewer (every page, zoom, search). Both go through the passthrough routes.
 */
export function DocumentActions({ id }: { id: string }) {
  return (
    <div className="flex items-center gap-2">
      <Action
        href={documentApiPath(id, PAPERLESS_VARIANT.PREVIEW)}
        label={DOCUMENTS_OPEN_PDF}
        icon={Eye}
        variant="outline"
        linkProps={{ target: '_blank', rel: 'noopener noreferrer' }}
      />
      <Action href={documentApiPath(id, PAPERLESS_VARIANT.DOWNLOAD)} label={DOCUMENTS_DOWNLOAD} icon={Download} variant="default" linkProps={{ download: true }} />
    </div>
  );
}
