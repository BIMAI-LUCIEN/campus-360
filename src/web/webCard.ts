import { StyleSheet } from 'react-native';

import { stitchColors, stitchRadius } from '../theme/stitch';

/** The frame shared by the offers and the PDFs on a computer. */
export const webCard = StyleSheet.create({
  frame: {
    backgroundColor: stitchColors.paper,
    borderRadius: stitchRadius.md,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    overflow: 'hidden',
    shadowColor: stitchColors.ink,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
  },
  hovered: {
    borderColor: stitchColors.siennaTone,
    transform: [{ translateY: -3 }],
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.12,
    shadowRadius: 28,
  },
});
