import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { fontFamilies, stitchColors } from '../theme/stitch';

// The brand orbit used as a gauge: three arcs that get stronger, one per step of the journey.
const point = (radius: number, degrees: number) => {
  const angle = ((degrees - 90) * Math.PI) / 180;
  return `${60 + radius * Math.cos(angle)} ${60 + radius * Math.sin(angle)}`;
};
const arc = (radius: number, from: number, to: number) =>
  `M${point(radius, from)} A${radius} ${radius} 0 ${to - from > 180 ? 1 : 0} 1 ${point(radius, to)}`;

const ARCS = [
  { from: 8, to: 112, opacity: 0.45 },
  { from: 128, to: 232, opacity: 0.72 },
  { from: 248, to: 352, opacity: 1 },
];

export function OrbitProgress({ done, size }: { done: boolean[]; size: number }) {
  const count = done.filter(Boolean).length;
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={`${count} étapes sur ${done.length} terminées`}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        {ARCS.map(({ from, to, opacity }, index) => (
          <Path
            key={from}
            d={arc(50, from, to)}
            fill="none"
            strokeWidth={11}
            strokeLinecap="butt"
            stroke={done[index] ? stitchColors.primary : stitchColors.paperSoft}
            opacity={done[index] ? opacity : 1}
          />
        ))}
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <Text style={[styles.count, { fontSize: size * 0.21, lineHeight: size * 0.25 }]}>
          {count}<Text style={styles.total}>/{done.length}</Text>
        </Text>
        <Text style={styles.caption}>étapes</Text>
      </View>
    </View>
  );
}

/** Match score of an offer, on the same orbit. */
export function ScoreRing({ score, size = 44 }: { score: number; size?: number }) {
  const value = Math.max(0, Math.min(100, Math.round(score)));
  return (
    <View style={{ width: size, height: size }} accessibilityLabel={`Correspondance ${value} %`}>
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Circle cx={60} cy={60} r={51} fill="none" strokeWidth={9} stroke={stitchColors.paperSoft} />
        {value > 0 && (
          <Path
            d={arc(51, 0, Math.min(359.9, value * 3.6))}
            fill="none"
            strokeWidth={9}
            strokeLinecap="round"
            stroke={stitchColors.primary}
          />
        )}
      </Svg>
      <View style={styles.center} pointerEvents="none">
        <Text style={[styles.score, { fontSize: size * 0.26 }]}>{value}%</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  count: { fontFamily: fontFamilies.display, color: stitchColors.ink, letterSpacing: -1 },
  total: { fontFamily: fontFamilies.displayRegular, color: stitchColors.inkSubtle },
  caption: { fontFamily: fontFamilies.inter, fontSize: 13, color: stitchColors.inkMuted },
  score: { fontFamily: fontFamilies.displaySemi, color: stitchColors.ink },
});
