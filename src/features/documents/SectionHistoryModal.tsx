import React from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';

import { stitchColors, stitchRadius } from '../../theme/stitch';
import { htmlToReadable } from './aiHtml';
import { assistantFetch } from './fullWritingApi';

// « Versions précédentes » of a section: what it said before the AI or a restore replaced it.

type Version = { id: string; content_html: string; reason: 'ai_replace' | 'ai_edit' | 'restore'; created_at: string };
const REASONS: Record<Version['reason'], string> = {
  ai_replace: 'Avant un remplacement par l’IA',
  ai_edit: 'Avant une modification par l’IA',
  restore: 'Avant une restauration',
};

type SectionHistoryModalProps = {
  visible: boolean;
  documentId: string;
  sectionId: string;
  sectionTitle: string;
  onRestore: (html: string) => void;
  onClose: () => void;
};

export function SectionHistoryModal({ visible, documentId, sectionId, sectionTitle, onRestore, onClose }: SectionHistoryModalProps) {
  const [versions, setVersions] = React.useState<Version[] | null>(null);
  const [error, setError] = React.useState('');
  const [openId, setOpenId] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setVersions(null);
    setError('');
    try {
      const data = await assistantFetch<{ versions?: Version[] }>(`/api/mobile/documents/${documentId}/sections/${sectionId}/versions`);
      setVersions(data.versions ?? []);
    } catch {
      setError('Impossible de charger les versions.');
    }
  }, [documentId, sectionId]);

  React.useEffect(() => {
    setOpenId(null);
    if (visible && sectionId) void load();
  }, [visible, sectionId, load]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Versions précédentes</Text>
              <Text style={styles.subtitle} numberOfLines={1}>{sectionTitle}</Text>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer">
              <X size={18} color={stitchColors.ink} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body}>
            {error ? (
              <View style={styles.center}>
                <Text style={styles.text}>{error}</Text>
                <Pressable style={styles.restore} onPress={() => void load()} accessibilityRole="button">
                  <Text style={styles.restoreText}>Réessayer</Text>
                </Pressable>
              </View>
            ) : versions === null ? (
              <View style={styles.center}><ActivityIndicator color={stitchColors.primary} /></View>
            ) : versions.length === 0 ? (
              <View style={styles.center}>
                <Text style={styles.emptyTitle}>Aucune version précédente</Text>
                <Text style={styles.text}>Quand l’IA remplace le texte de cette section, l’ancien est gardé ici.</Text>
              </View>
            ) : (
              versions.map((version) => {
                const open = openId === version.id;
                const text = htmlToReadable(version.content_html);
                return (
                  <View key={version.id} style={styles.card}>
                    <Text style={styles.date}>
                      {new Date(version.created_at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}
                    </Text>
                    <Text style={styles.reason}>{REASONS[version.reason]}</Text>
                    <Text style={styles.text} numberOfLines={open ? undefined : 3}>{text}</Text>
                    <View style={styles.actions}>
                      <Pressable style={styles.more} onPress={() => setOpenId(open ? null : version.id)} accessibilityRole="button">
                        <Text style={styles.moreText}>{open ? 'Réduire' : 'Tout lire'}</Text>
                      </Pressable>
                      <Pressable style={styles.restore} onPress={() => onRestore(version.content_html)} accessibilityRole="button">
                        <Text style={styles.restoreText}>Restaurer</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: stitchColors.scrim, justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', backgroundColor: stitchColors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: stitchColors.glassBorder },
  title: { fontSize: 17, fontWeight: '800', color: stitchColors.ink },
  subtitle: { marginTop: 4, fontSize: 13, color: stitchColors.inkMuted },
  closeBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -8, marginRight: -8 },
  body: { padding: 16, paddingBottom: 32, gap: 12 },
  center: { alignItems: 'center', gap: 10, paddingVertical: 28 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: stitchColors.ink },
  card: { borderWidth: 1, borderColor: stitchColors.glassBorder, borderRadius: stitchRadius.DEFAULT, padding: 14, gap: 4 },
  date: { fontSize: 15, fontWeight: '700', color: stitchColors.ink },
  reason: { fontSize: 13, color: stitchColors.inkMuted, marginBottom: 4 },
  text: { fontSize: 14, lineHeight: 20, color: stitchColors.inkSoft },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 8 },
  more: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12 },
  moreText: { fontSize: 14, fontWeight: '600', color: stitchColors.inkMuted },
  restore: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 10, backgroundColor: stitchColors.primary },
  restoreText: { fontSize: 14, fontWeight: '700', color: stitchColors.white },
});
