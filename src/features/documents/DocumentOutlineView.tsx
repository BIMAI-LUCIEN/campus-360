import React, { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ChevronRight, Image as ImageIcon, ListTree, Table2, Wand2 } from 'lucide-react-native';
import { stitchColors, stitchRadius } from '../../theme/stitch';
import { tocEntriesFor, type NumberedDocument } from './documentNumbering';

// Live view of what the export generates: the table of contents from the
// titles of every section, and the lists of figures and tables from the
// captions found automatically (tables and images without one included).

type DocumentOutlineViewProps = {
  mode: 'toc' | 'lists';
  /** Title of the lists section, to know whether it covers figures, tables or both. */
  sectionTitle: string;
  numbered: NumberedDocument;
  onOpenSection: (sectionId: string) => void;
};

export function DocumentOutlineView({ mode, sectionTitle, numbered, onOpenSection }: DocumentOutlineViewProps) {
  // Each table of contents entry, with the section it belongs to.
  const entries = useMemo(() => {
    let owner = '';
    const shown = new Set(tocEntriesFor(numbered, sectionTitle).map((e) => e.marker));
    return numbered.toc
      .map((entry) => {
        const section = numbered.sections.find((s) => s.sectionMarker === entry.marker);
        if (section) owner = section.id;
        return { ...entry, sectionId: owner };
      })
      .filter((e) => shown.has(e.marker));
  }, [numbered, sectionTitle]);

  const t = sectionTitle.toLowerCase();
  const showFigures = /figure|illustration/.test(t) || !/tableau/.test(t);
  const showTables = /tableau/.test(t) || !/figure|illustration/.test(t);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          {mode === 'toc' ? <ListTree size={20} color={stitchColors.primary} /> : <Table2 size={20} color={stitchColors.primary} />}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.heroTitle}>{mode === 'toc' ? 'Sommaire automatique' : 'Listes automatiques'}</Text>
          <Text style={styles.heroText}>
            {mode === 'toc'
              ? 'Construit en direct à partir des titres de vos sections. Les numéros de page sont ajoutés à l’export.'
              : 'Chaque tableau et chaque image de vos sections est détecté, même sans légende. Les numéros de page sont ajoutés à l’export.'}
          </Text>
        </View>
      </View>

      {mode === 'toc' ? (
        <View style={styles.card}>
          {entries.map((entry) => (
            <Pressable
              key={entry.marker}
              style={({ pressed }) => [styles.tocLine, entry.level === 0 && styles.tocLineTop, pressed && styles.pressed]}
              onPress={() => entry.sectionId && onOpenSection(entry.sectionId)}
              accessibilityRole="button"
              accessibilityLabel={`Ouvrir ${entry.text}`}
            >
              <Text
                style={[styles.tocText, entry.level === 0 && styles.tocTextTop, entry.level === 2 && styles.tocTextSub, { paddingLeft: entry.level * 14 }]}
                numberOfLines={2}
              >
                {entry.label ? `${entry.label} ` : ''}
                {entry.text}
              </Text>
              {entry.level === 0 ? <ChevronRight size={16} color={stitchColors.inkMuted} /> : null}
            </Pressable>
          ))}
        </View>
      ) : (
        <>
          {showFigures ? (
            <View style={styles.card}>
              <View style={styles.listHeader}>
                <ImageIcon size={16} color={stitchColors.primary} />
                <Text style={styles.listTitle}>Liste des figures</Text>
                <Text style={styles.listCount}>{numbered.figures.length}</Text>
              </View>
              {numbered.figures.length === 0 ? (
                <Text style={styles.empty}>Aucune figure pour l’instant. Ajoutez une image dans une section, ou suivez un conseil « Figure conseillée » de l’IA.</Text>
              ) : (
                numbered.figures.map((f) => (
                  <Text key={f.marker} style={styles.item}>
                    <Text style={styles.itemLabel}>{f.label} : </Text>
                    {f.text}
                  </Text>
                ))
              )}
            </View>
          ) : null}
          {showTables ? (
            <View style={styles.card}>
              <View style={styles.listHeader}>
                <Table2 size={16} color={stitchColors.primary} />
                <Text style={styles.listTitle}>Liste des tableaux</Text>
                <Text style={styles.listCount}>{numbered.tables.length}</Text>
              </View>
              {numbered.tables.length === 0 ? (
                <Text style={styles.empty}>Aucun tableau pour l’instant.</Text>
              ) : (
                numbered.tables.map((tab) => (
                  <Text key={tab.marker} style={styles.item}>
                    <Text style={styles.itemLabel}>{tab.label} : </Text>
                    {tab.text}
                  </Text>
                ))
              )}
            </View>
          ) : null}
          <View style={styles.tip}>
            <Wand2 size={14} color={stitchColors.inkMuted} />
            <Text style={styles.tipText}>Pour changer le titre d’un tableau, placez le curseur dedans puis « + Légende ». Pour une image, touchez sa légende.</Text>
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 48, gap: 14 },
  hero: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  heroIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: stitchColors.siennaBg, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontSize: 17, fontWeight: '800', color: stitchColors.ink },
  heroText: { marginTop: 3, fontSize: 13, lineHeight: 18, color: stitchColors.inkMuted },
  card: { backgroundColor: stitchColors.surface, borderWidth: 1, borderColor: stitchColors.glassBorder, borderRadius: stitchRadius.DEFAULT, paddingVertical: 6 },
  tocLine: { flexDirection: 'row', alignItems: 'center', minHeight: 40, paddingHorizontal: 14, gap: 8 },
  tocLineTop: { minHeight: 46, borderTopWidth: 1, borderTopColor: stitchColors.paperSoft },
  pressed: { backgroundColor: stitchColors.siennaBg },
  tocText: { flex: 1, fontSize: 14, color: stitchColors.inkSoft },
  tocTextTop: { fontWeight: '700', color: stitchColors.ink },
  tocTextSub: { fontSize: 13, color: stitchColors.inkMuted },
  listHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8 },
  listTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: stitchColors.ink },
  listCount: { fontSize: 12, fontWeight: '800', color: stitchColors.siennaDeep, backgroundColor: stitchColors.siennaBg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  item: { paddingHorizontal: 14, paddingVertical: 8, fontSize: 14, lineHeight: 20, color: stitchColors.inkSoft, borderTopWidth: 1, borderTopColor: stitchColors.paperSoft },
  itemLabel: { fontWeight: '700', color: stitchColors.ink },
  empty: { paddingHorizontal: 14, paddingBottom: 10, fontSize: 13, lineHeight: 18, color: stitchColors.inkMuted, fontStyle: 'italic' },
  tip: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingHorizontal: 4 },
  tipText: { flex: 1, fontSize: 12, lineHeight: 17, color: stitchColors.inkMuted },
});
