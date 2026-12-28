import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';

import { fontFamilies, stitchColors, stitchRadius } from '../theme/stitch';
import type { CampusDocument } from '../types';
import { pickAccent } from '../ui/GlassComponents';
import { webCard } from './webCard';

type HoverState = { pressed: boolean; hovered?: boolean };

/** First page of the PDF, reduced by Cloudinary to the size of a card. */
export const firstPageImage = (previewPath?: string): string | undefined => {
  if (!previewPath?.startsWith('http')) return undefined;
  if (!previewPath.includes('/image/upload/')) return /\.pdf($|\?)/i.test(previewPath) ? undefined : previewPath;
  return previewPath
    .replace(/\/image\/upload\/(?:pg_1\/)?/, '/image/upload/pg_1,c_limit,w_480,q_auto,f_auto/')
    .replace(/\.pdf$/i, '.jpg');
};

/** One PDF in a frame: its real first page, then what it is. */
export const DocumentCard = React.memo(function DocumentCard({ document, owned, width, onOpen }: {
  document: CampusDocument;
  owned: boolean;
  width: number;
  onOpen: (document: CampusDocument) => void;
}) {
  const page = firstPageImage(document.previewPath);
  const details = [document.pageCount ? `${document.pageCount} page${document.pageCount > 1 ? 's' : ''}` : '', document.university];
  return (
    <Pressable
      testID={`card-pdf-${document.id}`}
      accessibilityRole="button"
      accessibilityLabel={`Ouvrir ${document.title}`}
      onPress={() => onOpen(document)}
      style={({ hovered }: HoverState) => [webCard.frame, { width }, hovered && webCard.hovered]}
    >
      <View style={[styles.cover, { backgroundColor: pickAccent(document.subject).tint }]}>
        <View style={styles.sheet}>
          {/* Drawn page: seen while the real one loads, and if it never comes. */}
          <View style={styles.drawn}>
            <View style={[styles.line, styles.lineTop]} />
            {[0, 1, 2, 3, 4, 5].map((line) => <View key={line} style={[styles.line, line % 3 === 2 && styles.lineShort]} />)}
          </View>
          {page && <Image source={{ uri: page }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel="" />}
        </View>
        {document.level ? (
          <View style={styles.level}><Text style={styles.levelText} numberOfLines={1}>{document.level}</Text></View>
        ) : null}
        {owned && (
          <View style={styles.owned} accessibilityLabel="Dans ta bibliothèque">
            <Check size={14} color={stitchColors.white} strokeWidth={3} />
          </View>
        )}
      </View>
      <View style={styles.body}>
        <Text style={styles.subject} numberOfLines={1}>{document.subject}</Text>
        <Text style={styles.title} numberOfLines={2}>{document.title}</Text>
        <Text style={styles.details} numberOfLines={1}>{details.filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  cover: { height: 196, alignItems: 'center', overflow: 'hidden', borderBottomWidth: 1, borderBottomColor: stitchColors.glassBorder },
  // The sheet goes past the bottom of the cover: only the top of the page is seen, large enough to be recognised.
  sheet: {
    width: '66%', aspectRatio: 0.707, marginTop: 22, borderRadius: 6, overflow: 'hidden', backgroundColor: stitchColors.paper,
    shadowColor: stitchColors.ink, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.16, shadowRadius: 18,
  },
  drawn: { padding: 18, gap: 10 },
  line: { height: 4, borderRadius: stitchRadius.full, backgroundColor: stitchColors.glassBorder },
  lineTop: { height: 7, width: '55%', backgroundColor: stitchColors.primary, marginBottom: 6 },
  lineShort: { width: '60%' },
  level: {
    position: 'absolute', left: 12, bottom: 12, maxWidth: '72%', height: 26, paddingHorizontal: 10, justifyContent: 'center',
    borderRadius: stitchRadius.full, backgroundColor: stitchColors.paper,
    shadowColor: stitchColors.ink, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.12, shadowRadius: 4,
  },
  levelText: { fontFamily: fontFamilies.interSemi, fontSize: 12, color: stitchColors.ink },
  owned: {
    position: 'absolute', right: 12, top: 12, width: 26, height: 26, borderRadius: stitchRadius.full,
    alignItems: 'center', justifyContent: 'center', backgroundColor: stitchColors.emeraldDeep,
  },
  body: { flex: 1, padding: 16 },
  subject: { fontFamily: fontFamilies.interSemi, fontSize: 12.5, color: stitchColors.primary },
  title: { fontFamily: fontFamilies.displaySemi, fontSize: 14.5, lineHeight: 20, minHeight: 40, color: stitchColors.ink, letterSpacing: -0.2, marginTop: 5 },
  details: { fontFamily: fontFamilies.inter, fontSize: 13, color: stitchColors.inkMuted, marginTop: 10 },
});
