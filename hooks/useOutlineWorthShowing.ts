import { useEffect, useState, type RefObject } from 'react';
import type { MarkdownEditorHandle } from '@/hooks/useMarkdownEditorHandle';

/** An outline needs at least this many headings, and a note long enough to scroll, to be worth showing. */
const OUTLINE_MIN_HEADINGS = 2;

const ATTACH_MAX_FRAMES = 60;

function overflowsViewport(container: HTMLElement): boolean {
  return container.scrollHeight > container.clientHeight;
}

/** The one definition of "the outline is worth showing": shared by the desktop auto-open and the mobile button. */
export function isOutlineWorthShowing(headingCount: number, overflows: boolean): boolean {
  return headingCount >= OUTLINE_MIN_HEADINGS && overflows;
}

/**
 * Calls `onChange` with the scroller's overflow state now and whenever it may have changed. The
 * scroller's own box rarely resizes (its content does), and the preview fills it a render later,
 * so its children are observed too and re-collected whenever the child list changes.
 */
export function observeOverflow(container: HTMLElement, onChange: (overflows: boolean) => void): () => void {
  const check = () => {
    onChange(overflowsViewport(container));
  };
  const resize = new ResizeObserver(check);
  const watchChildren = () => {
    resize.disconnect();
    resize.observe(container);
    for (const child of container.children) {
      resize.observe(child);
    }

    check();
  };
  const mutation = new MutationObserver(watchChildren);
  mutation.observe(container, { childList: true });
  watchChildren();

  return () => {
    resize.disconnect();
    mutation.disconnect();
  };
}

/**
 * Live form of the condition that auto-opens the desktop outline (useAutoShowOutline): enough
 * headings and content taller than the viewport. Drives the mobile outline button, which has
 * no panel to open on its own. `scrollerKey` re-attaches when edit ⇄ preview swaps the scroller.
 */
export function useOutlineWorthShowing(
  editorRef: RefObject<MarkdownEditorHandle | null>,
  headingCount: number,
  scrollerKey: string,
): boolean {
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let frame = 0;
    let tries = 0;
    // CodeMirror's view appears a render after the mode switch, so the scroller may not exist yet.
    const attach = () => {
      const container = editorRef.current?.getScrollContainer();
      if (container) {
        stop = observeOverflow(container, setOverflows);
      } else if (tries++ < ATTACH_MAX_FRAMES) {
        frame = requestAnimationFrame(attach);
      }
    };
    attach();

    return () => {
      cancelAnimationFrame(frame);
      stop?.();
    };
  }, [editorRef, scrollerKey]);

  return isOutlineWorthShowing(headingCount, overflows);
}
