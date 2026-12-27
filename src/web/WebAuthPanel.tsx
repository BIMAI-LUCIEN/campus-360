import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { fontFamilies, stitchColors } from '../theme/stitch';

/** Left side of the sign-in page on a computer: the brand line inside its orbit, cut by the edge. */
export function WebAuthPanel() {
  return (
    <View style={styles.panel}>
      <View style={styles.orbit} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 120 120">
          <Path d="M83.1 32.4 A36 36 0 0 0 36.9 32.4" fill="none" stroke={stitchColors.white} strokeWidth={9} opacity={0.12} />
          <Path d="M30.5 39.3 A36 36 0 0 0 34.5 85.5" fill="none" stroke={stitchColors.white} strokeWidth={9} opacity={0.2} />
          <Path d="M42 91.2 A36 36 0 0 0 87.6 83.1" fill="none" stroke={stitchColors.white} strokeWidth={9} opacity={0.32} />
          <Circle cx={60} cy={60} r={5} fill={stitchColors.soleil} />
        </Svg>
      </View>
      <Image source={{ uri: '/brand/logotype-fond-violet.svg' }} style={styles.logo} resizeMode="contain" accessibilityLabel="Campus 360" />
      <View>
        <Text style={styles.line}>
          Ton parcours,{'\n'}à <Text style={styles.accent}>360°.</Text>
        </Text>
        <Text style={styles.text}>
          Trouve un stage, prépare ton CV et révise tes cours. Le même compte que sur Android, rien à installer.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { width: '48%', padding: 56, justifyContent: 'space-between', overflow: 'hidden', backgroundColor: stitchColors.primary },
  orbit: { position: 'absolute', width: 980, height: 980, right: -430, top: -170 },
  logo: { width: 190, height: 30 },
  line: { fontFamily: fontFamilies.display, fontSize: 60, lineHeight: 68, letterSpacing: -2.4, color: stitchColors.white },
  accent: { fontFamily: fontFamilies.accent, fontSize: 74, letterSpacing: -1, color: stitchColors.soleil },
  text: { fontFamily: fontFamilies.inter, fontSize: 17, lineHeight: 27, color: stitchColors.white, marginTop: 22, maxWidth: 430 },
});
