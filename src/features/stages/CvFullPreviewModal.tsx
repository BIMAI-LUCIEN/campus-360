import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FileText, Maximize2, User, X } from 'lucide-react-native';
import type { OfficialCvData } from '../../types';
import type { CvStyle, CvTemplateId } from './cvHtml';
import { A4HtmlPreview, CvTemplatePreview } from './CvTemplatePreview';
import { CvTemplatePickerButton } from './CvTemplatePickerButton';
import { CvStylePicker } from './CvStylePicker';
import { stitchColors, stitchRadius } from '../../theme/stitch';

// Full-screen preview of the CV (and the cover letter when there is one),
// exactly as it is printed: the whole A4 page, scrollable, on its own screen.

type CvFullPreviewModalProps = {
  visible: boolean;
  onClose: () => void;
  cv: OfficialCvData | null | undefined;
  template: CvTemplateId;
  style?: CvStyle | null;
  /** Printed cover letter; adds a « Lettre » tab. */
  letterHtml?: string | null;
  initialTab?: 'cv' | 'letter';
  /** Optional design controls, shown above the page. */
  onTemplateChange?: (template: CvTemplateId) => void;
  onStyleChange?: (style: CvStyle) => void;
};

export function CvFullPreviewModal({
  visible,
  onClose,
  cv,
  template,
  style,
  letterHtml,
  initialTab = 'cv',
  onTemplateChange,
  onStyleChange,
}: CvFullPreviewModalProps) {
  const [tab, setTab] = useState<'cv' | 'letter'>(initialTab);
  useEffect(() => {
    if (visible) setTab(letterHtml || initialTab === 'cv' ? initialTab : 'cv');
  }, [visible, initialTab, letterHtml]);

  const showLetter = tab === 'letter' && Boolean(letterHtml);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{showLetter ? 'Aperçu de la lettre' : 'Aperçu du CV'}</Text>
            <Text style={styles.subtitle}>Page A4 complète, telle qu’elle sera envoyée. Fais défiler pour tout voir.</Text>
          </View>
          <Pressable
            testID="cv-full-preview-close"
            style={styles.closeBtn}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Fermer l’aperçu"
          >
            <X size={20} color={stitchColors.ink} />
          </Pressable>
        </View>

        {letterHtml ? (
          <View style={styles.tabs} accessibilityRole="tablist">
            {([
              { key: 'cv', label: 'Mon CV', Icon: User },
              { key: 'letter', label: 'Ma lettre', Icon: FileText },
            ] as const).map(({ key, label, Icon }) => {
              const active = tab === key;
              return (
                <Pressable
                  key={key}
                  style={[styles.tab, active && styles.tabActive]}
                  onPress={() => setTab(key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Icon size={15} color={active ? stitchColors.white : stitchColors.inkMuted} />
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {!showLetter && (onTemplateChange || onStyleChange) ? (
          <View style={styles.controls}>
            {onTemplateChange ? <CvTemplatePickerButton compact value={template} onChange={onTemplateChange} label="Design du CV" /> : null}
            {onStyleChange ? <CvStylePicker value={style ?? {}} onChange={onStyleChange} /> : null}
          </View>
        ) : null}

        <View style={styles.stage}>
          <View style={styles.page} testID="cv-full-preview-page">
            {showLetter && letterHtml ? (
              <A4HtmlPreview html={letterHtml} title="Aperçu de la lettre" />
            ) : cv ? (
              <CvTemplatePreview cv={cv} template={template} style={style} />
            ) : (
              <View style={styles.empty}>
                <Text style={styles.emptyText}>CV non disponible.</Text>
              </View>
            )}
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/** Floating « Voir en entier » button, placed over a small CV preview. */
export function CvExpandPill({ onPress, testID }: { onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      style={({ pressed }) => [styles.pill, pressed && { opacity: 0.85 }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Voir le CV en entier"
    >
      <Maximize2 size={14} color={stitchColors.white} />
      <Text style={styles.pillText}>Voir en entier</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: stitchColors.primary,
    shadowColor: stitchColors.ink,
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  pillText: { color: stitchColors.white, fontSize: 13, fontWeight: '800' },
  root: { flex: 1, backgroundColor: stitchColors.paperSoft },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: stitchColors.surface,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.glassBorder,
  },
  title: { fontSize: 17, fontWeight: '800', color: stitchColors.ink },
  subtitle: { marginTop: 2, fontSize: 12.5, lineHeight: 17, color: stitchColors.inkMuted },
  closeBtn: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: stitchColors.paperSoft },
  tabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 10 },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.surface,
  },
  tabActive: { backgroundColor: stitchColors.primary, borderColor: stitchColors.primary },
  tabText: { fontSize: 13, fontWeight: '700', color: stitchColors.inkMuted },
  tabTextActive: { color: stitchColors.white },
  controls: { paddingHorizontal: 16, paddingTop: 10, gap: 8 },
  stage: { flex: 1, padding: 12 },
  page: {
    flex: 1,
    borderRadius: stitchRadius.DEFAULT,
    overflow: 'hidden',
    backgroundColor: stitchColors.white,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyText: { fontSize: 14, color: stitchColors.inkMuted },
});
