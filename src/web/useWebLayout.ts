import { Platform, useWindowDimensions } from 'react-native';

import { SIDEBAR_WIDTH } from './WebDesktopShell';

export const WEB_GRID_PADDING = 40;
export const WEB_GRID_GAP = 20;

/** True only in a browser at least 1024 px wide. Phones, tablets and the apps keep the phone layout. */
export function useIsDesktopWeb(): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 1024;
}

/** Columns of a grid of frames next to the menu: as many as fit without going under `minWidth`. */
export function useWebGrid(minWidth: number, maxColumns: number): { columns: number; itemWidth: number } {
  const { width } = useWindowDimensions();
  const available = width - SIDEBAR_WIDTH - WEB_GRID_PADDING * 2;
  const columns = Math.max(2, Math.min(maxColumns, Math.floor((available + WEB_GRID_GAP) / (minWidth + WEB_GRID_GAP))));
  return { columns, itemWidth: Math.floor((available - WEB_GRID_GAP * (columns - 1)) / columns) };
}
