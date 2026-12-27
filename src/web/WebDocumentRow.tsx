import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';

import { fontFamilies, stitchColors, stitchRadius } from '../theme/stitch';
import type { CampusDocument } from '../types';

type HoverState = { pressed: boolean; hovered?: boolean };

const COLUMNS = { subject: 210, school: 200, level: 110, pages: 70 };

export function DocumentTableHead() {
  return (
    <View style={[styles.row, styles.head]}>
      <Text style={[styles.headText, styles.title]}>Document</Text>
      <Text style={[styles.headText, { width: COLUMNS.subject }]}>Matière</Text>
      <Text style={[styles.headText, { width: COLUMNS.school }]}>Établissement</Text>
      <Text style={[styles.headText, { width: COLUMNS.level }]}>Niveau</Text>
      <Text style={[styles.headText, styles.right, { width: COLUMNS.pages }]}>Pages</Text>
    </View>
  );
}

/** One PDF of the catalogue on a line: a computer screen reads a list faster than sixty tiles. */
export const DocumentRow = React.memo(function DocumentRow({
  document,
  owned,
  onOpen,
}: {
  document: CampusDocument;
  owned: boolean;
  onOpen: (document: CampusDocument) => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ouvrir ${document.title}`}
      onPress={() => onOpen(document)}
      style={({ hovered }: HoverState) => [styles.row, hovered && styles.hovered]}
    >
      <View style={styles.title}>
        <View style={styles.sheet}>
          <View style={[styles.sheetLine, styles.sheetLineTop]} />
          <View style={styles.sheetLine} />
          <View style={styles.sheetLine} />
          <View style={[styles.sheetLine, styles.sheetLineShort]} />
        </View>
        <Text style={styles.titleText} numberOfLines={2}>{document.title}</Text>
        {owned && <Check size={16} color={stitchColors.mentheInk} strokeWidth={2.4} accessibilityLabel="Dans ta bibliothèque" />}
      </View>
      <Text style={[styles.cell, { width: COLUMNS.subject }]} numberOfLines={2}>{document.subject}</Text>
      <Text style={[styles.cell, { width: COLUMNS.school }]} numberOfLines={2}>{document.university}</Text>
      <Text style={[styles.cell, { width: COLUMNS.level }]} numberOfLines={1}>{document.level}</Text>
      <Text style={[styles.cell, styles.right, { width: COLUMNS.pages }]}>{document.pageCount || ''}</Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 24, minHeight: 68,
    marginHorizontal: 24, paddingHorizontal: 16, paddingVertical: 12,
    borderBottomWidth: 1, borderBottomColor: stitchColors.outlineVariant,
  },
  hovered: { backgroundColor: stitchColors.paperDeep },
  head: { minHeight: 40, paddingVertical: 8, borderBottomColor: stitchColors.glassBorder },
  headText: { fontFamily: fontFamilies.interMedium, fontSize: 13, color: stitchColors.inkMuted },
  title: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 14 },
  titleText: { flex: 1, fontFamily: fontFamilies.interSemi, fontSize: 15, lineHeight: 21, color: stitchColors.ink },
  cell: { fontFamily: fontFamilies.inter, fontSize: 14, lineHeight: 20, color: stitchColors.inkSoft },
  right: { textAlign: 'right' },
  // A small exam sheet: header line, then the text.
  sheet: {
    width: 32, height: 42, paddingHorizontal: 6, paddingTop: 8, gap: 4,
    borderRadius: 4, borderWidth: 1, borderColor: stitchColors.outline, backgroundColor: stitchColors.paper,
  },
  sheetLine: { height: 2, borderRadius: stitchRadius.full, backgroundColor: stitchColors.outline },
  sheetLineTop: { height: 3, width: 12, backgroundColor: stitchColors.primary, marginBottom: 2 },
  sheetLineShort: { width: 11 },
});
