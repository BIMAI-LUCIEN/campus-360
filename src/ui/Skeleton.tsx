import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';

import { stitchColors, stitchRadius } from '../theme/stitch';

/** Shape of the content to come. One slow pulse for the whole group, none when the phone asks for less motion. */
function Pulse({ children, style, label }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; label: string }) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let stopped = false;
    const step = (toValue: number) =>
      Animated.timing(opacity, { toValue, duration: 750, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' });
    const loop = Animated.loop(Animated.sequence([step(0.6), step(1)]));
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduced) => { if (!stopped && !reduced) loop.start(); });
    return () => { stopped = true; loop.stop(); };
  }, [opacity]);
  return (
    <Animated.View testID="skeleton" accessible accessibilityRole="progressbar" accessibilityLabel={label} style={[style, { opacity }]}>
      {children}
    </Animated.View>
  );
}

const Bar = ({ width, height = 12, style }: { width: ViewStyle['width']; height?: number; style?: StyleProp<ViewStyle> }) => (
  <View style={[styles.bar, { width, height }, style]} />
);

const range = (count: number) => Array.from({ length: count }, (_, index) => index);

/** Cards with a picture on top: offers and PDF. `itemWidth` puts them side by side. */
export function CardsSkeleton({ count = 3, coverHeight = 155, bodyHeight, itemWidth, gap = 16, label, style }: {
  count?: number;
  coverHeight?: number;
  /** Height of the text part, so that nothing moves when the real cards arrive. */
  bodyHeight?: number;
  itemWidth?: number;
  gap?: number;
  label: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pulse label={label} style={[itemWidth ? styles.grid : null, { gap }, style]}>
      {range(count).map((index) => (
        <View key={index} style={[styles.card, itemWidth ? { width: itemWidth } : null]}>
          <View style={[styles.cover, { height: coverHeight }]} />
          <View style={[styles.cardBody, bodyHeight ? { height: bodyHeight } : null]}>
            <Bar width="45%" />
            <Bar width="85%" height={16} />
            <Bar width="60%" />
          </View>
        </View>
      ))}
    </Pulse>
  );
}

/** Lines with a small square on the left: documents, courses, applications. */
export function RowsSkeleton({ count = 4, label, style }: { count?: number; label: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Pulse label={label} style={[styles.rows, style]}>
      {range(count).map((index) => (
        <View key={index} style={[styles.card, styles.row]}>
          <View style={styles.square} />
          <View style={styles.rowText}>
            <Bar width="70%" height={14} />
            <Bar width="45%" />
          </View>
        </View>
      ))}
    </Pulse>
  );
}

const styles = StyleSheet.create({
  bar: { borderRadius: stitchRadius.full, backgroundColor: stitchColors.surfaceContainerHigh },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  card: { borderRadius: 16, borderWidth: 1, borderColor: stitchColors.glassBorder, backgroundColor: stitchColors.paper, overflow: 'hidden' },
  cover: { backgroundColor: stitchColors.surfaceContainerHigh },
  cardBody: { padding: 16, gap: 12 },
  rows: { gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  rowText: { flex: 1, gap: 10 },
  square: { width: 44, height: 44, borderRadius: 12, backgroundColor: stitchColors.surfaceContainerHigh },
});
