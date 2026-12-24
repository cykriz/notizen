import { useEffect } from 'react';

// Below this many px of occluded viewport we assume URL-bar resize, not the keyboard.
const KEYBOARD_THRESHOLD = 100;

/** Re-reveal the focused field of a dialog taller than what the keyboard leaves visible. The dialog
 *  frame's scroll margin keeps it clear of the edge, also while the dialog still zooms in. */
function revealFocusedDialogField() {
  const active = document.activeElement;
  if (active !== null && active.closest('[data-slot="dialog-content"]') !== null) {
    active.scrollIntoView({ block: 'nearest' });
  }
}

export function useVisualViewportHeight() {
  useEffect(() => {
    const root = document.documentElement;
    const vv = window.visualViewport;

    if (!vv) {
      return;
    }

    const update = () => {
      // Include offsetTop so the app shell extends down to the top of the keyboard
      // even when iOS Safari has scrolled the document to keep the focused input visible.
      const appHeight = Math.round(vv.height + vv.offsetTop);
      root.style.setProperty('--app-h', `${appHeight.toString()}px`);
      root.style.setProperty('--app-top', `${Math.round(vv.offsetTop).toString()}px`);
      // Without offsetTop: a page panned all the way down leaves nothing hidden below the visible
      // area, but the keyboard is still open.
      const occluded = window.innerHeight - vv.height;
      if (occluded > KEYBOARD_THRESHOLD) {
        root.dataset.keyboardOpen = 'true';
      } else {
        delete root.dataset.keyboardOpen;
      }
    };

    let raf = 0;
    // Resize and scroll share one frame, so the resize has to be remembered until it runs.
    let resized = false;
    const schedule = () => {
      if (raf !== 0) {
        return;
      }

      raf = requestAnimationFrame(() => {
        raf = 0;
        update();
        // Only after a resize: on scroll it would fight the user's own scrolling.
        if (resized && root.dataset.keyboardOpen !== undefined) {
          revealFocusedDialogField();
        }

        resized = false;
      });
    };

    const handleResize = () => {
      resized = true;
      schedule();
    };

    update();
    vv.addEventListener('resize', handleResize);
    vv.addEventListener('scroll', schedule);

    return () => {
      vv.removeEventListener('resize', handleResize);
      vv.removeEventListener('scroll', schedule);
      if (raf !== 0) {
        cancelAnimationFrame(raf);
      }

      delete root.dataset.keyboardOpen;
      root.style.removeProperty('--app-h');
      root.style.removeProperty('--app-top');
    };
  }, []);
}
