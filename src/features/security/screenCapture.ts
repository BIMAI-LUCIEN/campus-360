import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type ScreenCaptureModule = { preventScreenCapture: () => Promise<void> };

/**
 * Blocks screenshots and screen recording in the whole app (Android FLAG_SECURE,
 * iOS secure layer; React Native modals follow the main window). Browsers have no
 * such protection. The native module only exists in builds made after it was
 * added: an older APK that receives this code over the air keeps working without it.
 */
export const blockScreenCapture = (): void => {
  if (Platform.OS === 'web' || __DEV__) return;
  const native = requireOptionalNativeModule<ScreenCaptureModule>('ExpoScreenCapture');
  native?.preventScreenCapture().catch((error) => console.warn('[screen-capture] not blocked:', error));
};
