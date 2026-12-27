import React from 'react';
import { Platform } from 'react-native';

import { centerSheetsOnWideScreens } from './centerSheets';
import { pathForSection, sectionForPath, type WebSection } from './webRoutes';

const onWeb = Platform.OS === 'web' && typeof window !== 'undefined';

/** Section named by the address bar; always the home screen on a phone. */
export const sectionFromAddress = (): WebSection =>
  onWeb ? sectionForPath(window.location.pathname) : 'home';

if (onWeb) centerSheetsOnWideScreens();

const openDialog = () => document.querySelector('[role="dialog"][aria-modal="true"]');

/**
 * Web only: keeps the address bar and the browser's Back button in step with the current section.
 * Back closes an open window first, like the Android button does in the app.
 */
export function useWebHistory(section: string, openSection: (section: WebSection) => void) {
  const sectionRef = React.useRef(section);
  sectionRef.current = section;

  React.useEffect(() => {
    if (!onWeb) return;
    const path = pathForSection(section);
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
  }, [section]);

  React.useEffect(() => {
    if (!onWeb) return undefined;

    // One spare history entry, so that Back pressed on the first screen can close a window instead
    // of leaving the site. Added on the first click: browsers skip entries added without one.
    const addSpareEntry = () => {
      window.history.replaceState({ exit: true }, '', window.location.href);
      window.history.pushState(null, '', window.location.href);
    };
    window.addEventListener('click', addSpareEntry, { once: true, capture: true });

    const onPopState = (event: PopStateEvent) => {
      if (openDialog()) {
        window.history.pushState(null, '', pathForSection(sectionRef.current));
        // react-native-web closes its top window on Escape.
        document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape' }));
        return;
      }
      if ((event.state as { exit?: boolean } | null)?.exit) {
        window.history.back();
        return;
      }
      openSection(sectionForPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('click', addSpareEntry, true);
    };
  }, [openSection]);
}
