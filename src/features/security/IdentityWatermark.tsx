import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { stitchColors } from '../../theme/stitch';

// Nothing can stop a second phone from filming the screen. The student's own name
// and e-mail, faint across the page, make a filmed text traceable to its account.

let identity = '';

export const setWatermarkIdentity = (name?: string | null, email?: string | null): void => {
  identity = [name, email].filter(Boolean).join(' · ');
};

// One wide tilted sheet, larger than any phone in both directions: the identity is
// readable in every quarter of the screen, whatever part is filmed.
const ROWS = Array.from({ length: 22 }, (_, i) => i);
const SHEET = 1600;

export function IdentityWatermark() {
  if (!identity) return null;
  const line = Array.from({ length: 8 }, () => identity).join('        ');
  return (
    <View
      pointerEvents="none"
      style={styles.layer}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="identity-watermark"
    >
      <View style={styles.sheet}>
        {ROWS.map((row) => (
          <Text key={row} numberOfLines={1} ellipsizeMode="clip" style={[styles.line, row % 2 === 1 && styles.shifted]}>
            {line}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  sheet: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: SHEET,
    height: SHEET,
    marginTop: -SHEET / 2,
    marginLeft: -SHEET / 2,
    justifyContent: 'space-around',
    transform: [{ rotate: '-18deg' }],
  },
  line: { fontSize: 13, color: stitchColors.ink, opacity: 0.07 },
  shifted: { marginLeft: -120 },
});
