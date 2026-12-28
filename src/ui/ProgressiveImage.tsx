import React, { useRef, useState } from 'react';
import { Animated, Image, type ImageResizeMode, PixelRatio, Platform, StyleSheet, View } from 'react-native';

import { sizedImage, tinyImage } from '../lib/imageUrl';

// Already shown once: comes back from the cache, no fade the second time.
const seen = new Set<string>();

/** Fills its parent: a tiny blurred version first, then the real picture fades in at the size of the screen. */
export function ProgressiveImage({ uri, width, resizeMode = 'cover', onError, accessibilityLabel, testID }: {
  uri: string;
  /** Width on screen, to download no more than needed. */
  width: number;
  resizeMode?: ImageResizeMode;
  onError?: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const source = sizedImage(uri, width, PixelRatio.get());
  return (
    <Picture
      key={uri}
      source={source}
      tiny={tinyImage(uri)}
      resizeMode={resizeMode}
      onError={onError}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    />
  );
}

function Picture({ source, tiny, resizeMode, onError, accessibilityLabel, testID }: {
  source: string;
  tiny: string | null;
  resizeMode: ImageResizeMode;
  onError?: () => void;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const [known] = useState(() => seen.has(source));
  const opacity = useRef(new Animated.Value(known ? 1 : 0)).current;
  const reveal = () => {
    if (known) return;
    seen.add(source);
    Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: Platform.OS !== 'web' }).start();
  };
  return (
    <View style={[StyleSheet.absoluteFill, styles.clip]}>
      {tiny && !known ? (
        <Image source={{ uri: tiny }} style={[StyleSheet.absoluteFill, styles.tiny]} resizeMode={resizeMode} blurRadius={Platform.OS === 'web' ? 10 : 2} accessibilityLabel="" />
      ) : null}
      <Animated.Image
        testID={testID}
        source={{ uri: source }}
        style={[StyleSheet.absoluteFill, { opacity }]}
        resizeMode={resizeMode}
        onLoad={reveal}
        onError={onError}
        accessibilityLabel={accessibilityLabel ?? ''}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  // Hides the pale edge left by the blur.
  tiny: { transform: [{ scale: 1.08 }] },
});
