import React from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';

import { stitchColors, stitchRadius } from '../../theme/stitch';
import { cleanModelHtml, htmlToReadable } from './aiHtml';
import { assistantFetch, WritingLockedError } from './fullWritingApi';

// The AI on the student's own text: pick an action, compare before and after, then
// accept. Nothing changes in the document until « Accepter ».

export type EditTarget = { html: string; whole: boolean };
type EditAction = 'correct' | 'rephrase' | 'shorten' | 'develop' | 'summary';

const ACTIONS: { key: EditAction; label: string; hint: string }[] = [
  { key: 'correct', label: 'Corriger', hint: 'Fautes, accords et ponctuation' },
  { key: 'rephrase', label: 'Reformuler', hint: 'Plus clair, mêmes idées' },
  { key: 'shorten', label: 'Raccourcir', hint: 'Environ un tiers de moins' },
  { key: 'develop', label: 'Développer', hint: 'Mieux expliqué, sans fait inventé' },
];
export const MAX_EDIT_CHARS = 20_000;

type AiEditSheetProps = {
  /** Null: closed. */
  target: EditTarget | null;
  documentId: string;
  sectionId?: string;
  sectionTitle: string;
  /** Résumé or Abstract: rewritten from the rest of the document. */
  summary?: boolean;
  onAccept: (html: string) => void;
  onClose: () => void;
  onLocked: (message: string) => void;
};

export function AiEditSheet({ target, documentId, sectionId, sectionTitle, summary, onAccept, onClose, onLocked }: AiEditSheetProps) {
  const [busy, setBusy] = React.useState<EditAction | null>(null);
  const [result, setResult] = React.useState<string | null>(null);
  const [error, setError] = React.useState('');
  // Answers that arrive after the sheet was closed are dropped.
  const request = React.useRef(0);

  React.useEffect(() => {
    request.current += 1;
    setBusy(null);
    setResult(null);
    setError('');
  }, [target]);

  const tooLong = (target?.html.length ?? 0) > MAX_EDIT_CHARS;

  const run = async (action: EditAction) => {
    if (!target || busy) return;
    const id = (request.current += 1);
    setBusy(action);
    setError('');
    try {
      const html =
        action === 'summary'
          ? (await assistantFetch<{ reply?: string }>(`/api/mobile/documents/${documentId}/chat`, {
              method: 'POST',
              body: JSON.stringify({
                action: 'draft_section',
                currentSectionId: sectionId,
                currentSectionTitle: sectionTitle,
                messages: [{ role: 'user', content: 'Mets ce texte à jour à partir du document tel qu’il est maintenant.' }],
              }),
            })).reply
          : (await assistantFetch<{ html?: string }>('/api/mobile/documents/ai', {
              method: 'POST',
              body: JSON.stringify({ action: 'edit', edit: action, text: target.html, sectionTitle, documentId, sectionId }),
            })).html;
      if (request.current !== id) return;
      if (html) setResult(cleanModelHtml(html));
      else setError('L’IA n’a rien renvoyé. Ton texte n’a pas changé.');
    } catch (e) {
      if (request.current !== id) return;
      if (e instanceof WritingLockedError) {
        onClose();
        onLocked(e.message);
        return;
      }
      setError(e instanceof Error && e.message !== 'Network request failed' ? e.message : 'Connexion impossible. Ton texte n’a pas changé.');
    } finally {
      if (request.current === id) setBusy(null);
    }
  };

  return (
    <Modal visible={target !== null} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{result ? 'Avant et après' : 'Modifier avec l’IA'}</Text>
              <Text style={styles.subtitle}>
                {target?.whole ? `Toute la section « ${sectionTitle} »` : 'Les paragraphes sélectionnés'}
              </Text>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer">
              <X size={18} color={stitchColors.ink} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
            {result ? (
              <>
                <Text style={styles.label}>Avant</Text>
                <Text style={styles.before} testID="edit-before">{htmlToReadable(target?.html ?? '')}</Text>
                <Text style={styles.label}>Après</Text>
                <Text style={styles.after} testID="edit-after">{htmlToReadable(result)}</Text>
              </>
            ) : tooLong && !summary ? (
              <Text style={styles.note}>Ce texte est trop long pour une seule modification. Ferme, sélectionne quelques paragraphes, puis recommence.</Text>
            ) : (
              <>
                {summary ? (
                  <Pressable style={styles.action} disabled={busy !== null} onPress={() => void run('summary')} accessibilityRole="button">
                    <View style={{ flex: 1 }}>
                      <Text style={styles.actionLabel}>Mettre à jour le résumé</Text>
                      <Text style={styles.actionHint}>Réécrit depuis le texte actuel du document</Text>
                    </View>
                    {busy === 'summary' ? <ActivityIndicator size="small" color={stitchColors.primary} /> : null}
                  </Pressable>
                ) : null}
                {tooLong ? null : ACTIONS.map(({ key, label, hint }) => (
                  <Pressable key={key} style={styles.action} disabled={busy !== null} onPress={() => void run(key)} accessibilityRole="button">
                    <View style={{ flex: 1 }}>
                      <Text style={styles.actionLabel}>{label}</Text>
                      <Text style={styles.actionHint}>{hint}</Text>
                    </View>
                    {busy === key ? <ActivityIndicator size="small" color={stitchColors.primary} /> : null}
                  </Pressable>
                ))}
                {target?.whole ? <Text style={styles.note}>Pour un seul passage : sélectionne-le dans le texte avant d’ouvrir ce menu.</Text> : null}
              </>
            )}
          </ScrollView>

          {result ? (
            <View style={styles.footer}>
              <Pressable style={styles.refuse} onPress={onClose} accessibilityRole="button">
                <Text style={styles.refuseText}>Refuser</Text>
              </Pressable>
              <Pressable style={styles.accept} onPress={() => onAccept(result)} accessibilityRole="button">
                <Text style={styles.acceptText}>Accepter</Text>
              </Pressable>
            </View>
          ) : null}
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
  body: { padding: 16, paddingBottom: 28, gap: 10 },
  error: { fontSize: 14, lineHeight: 20, color: stitchColors.onErrorContainer, backgroundColor: stitchColors.errorBg, borderRadius: stitchRadius.DEFAULT, padding: 12 },
  action: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderWidth: 1, borderColor: stitchColors.glassBorder, borderRadius: stitchRadius.DEFAULT, paddingHorizontal: 14, paddingVertical: 10 },
  actionLabel: { fontSize: 15, fontWeight: '700', color: stitchColors.ink },
  actionHint: { marginTop: 2, fontSize: 13, color: stitchColors.inkMuted },
  note: { fontSize: 13, lineHeight: 19, color: stitchColors.inkMuted },
  label: { fontSize: 13, fontWeight: '700', color: stitchColors.inkMuted },
  before: { fontSize: 14.5, lineHeight: 21, color: stitchColors.inkMuted, backgroundColor: stitchColors.paperSoft, borderRadius: stitchRadius.DEFAULT, padding: 12 },
  after: { fontSize: 14.5, lineHeight: 21, color: stitchColors.ink, backgroundColor: stitchColors.emeraldBg, borderRadius: stitchRadius.DEFAULT, padding: 12 },
  footer: { flexDirection: 'row', gap: 10, padding: 16, borderTopWidth: 1, borderTopColor: stitchColors.glassBorder },
  refuse: { flex: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: stitchColors.outline, alignItems: 'center', justifyContent: 'center' },
  refuseText: { fontSize: 15, fontWeight: '700', color: stitchColors.ink },
  accept: { flex: 1, minHeight: 48, borderRadius: 12, backgroundColor: stitchColors.primary, alignItems: 'center', justifyContent: 'center' },
  acceptText: { fontSize: 15, fontWeight: '700', color: stitchColors.white },
});
