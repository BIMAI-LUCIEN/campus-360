import { Platform, useWindowDimensions } from 'react-native';

/** True only in a browser at least 1024 px wide. Phones, tablets and the apps keep the phone layout. */
export function useIsDesktopWeb(): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= 1024;
}
