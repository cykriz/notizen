import { Button } from '@/components/ui/button';
import { Folder } from 'lucide-react';

// Split out of TagBreadcrumb.tsx to keep it under the 200-line cap; that is its only caller.

// One small step per level, so the rows read as a tree without pushing the deep ones
// off the popover. Spelled out rather than computed: Tailwind scans source text, so a
// class built from a variable is never generated. Deeper paths keep the last step.
const INDENT_BY_DEPTH = ['ml-0', 'ml-2', 'ml-4', 'ml-6', 'ml-8'] as const;

/** One jump target in the path menu, indented by how deep its folder sits. */
export function TagPathMenuRow({
  label,
  title,
  depth = 0,
  onSelect,
}: {
  label: string;
  title?: string;
  depth?: number;
  onSelect: () => void;
}) {
  // The indent rides on the icon, not on the button's padding: `has-[>svg]:px-2` from
  // the size variant has :has() specificity and would outrank a plain pl-* here.
  const indent = INDENT_BY_DEPTH[Math.min(depth, INDENT_BY_DEPTH.length - 1)];

  return (
    // Touch height comes from .menu-row, so all popover menus agree on it.
    <Button variant="ghost" className="menu-row" title={title} onClick={onSelect}>
      {/* Neutral outline icon, not the filled TagFolderIcon of the navigation rows:
          this menu lists folders exclusively, and here the indent carries the
          information. A tinted fill on every row would be weight without a statement. */}
      <Folder className={indent} />
      <span className="truncate">{label}</span>
    </Button>
  );
}
