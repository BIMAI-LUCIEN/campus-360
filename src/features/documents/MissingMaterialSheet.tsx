import React from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Paperclip, X } from 'lucide-react-native';

import { stitchColors, stitchRadius } from '../../theme/stitch';
import { AppAlert } from '../../ui/AppAlert';
import { KeyboardSafeView } from '../../ui/KeyboardSafeView';
import { pickSourceFromPhone, uploadDocumentFile } from './documentFilesApi';
import { answerPlan, checkPlan, type PlanPart, type PlanSubpart, type PlanView } from './planApi';

// Before the payment: the parts without enough information. The student answers, adds a
// document, asks for fewer pages or goes on knowing the part will be shorter. Every answer
// is kept on the server as soon as it is typed.

const SAVE_DELAY_MS = 800;
const PAGE_STEP = 0.5;

type Row = { chapter: string; label: string; subpart: PlanSubpart };
type MissingMaterialSheetProps = {
  visible: boolean;
  documentId: string;
  parts: PlanPart[];
  /** The plan is being validated. */
  busy: boolean;
  onChange: (view: PlanView) => void;
  onContinue: () => void;
  onClose: () => void;
};

const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Réessaie dans un instant.');
const isAnswered = (answers: Record<string, string> | undefined) => Object.values(answers ?? {}).some((a) => a.trim());
const label = (pages: number) => `${String(pages).replace('.', ',')} p.`;

export function MissingMaterialSheet({ visible, documentId, parts, busy, onChange, onContinue, onClose }: MissingMaterialSheetProps) {
  // What is typed, by sub-part then question; the server's answers until then.
  const [typed, setTyped] = React.useState<Record<string, Record<string, string>>>({});
  const [saving, setSaving] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [adding, setAdding] = React.useState(false);
  const unsaved = React.useRef(new Map<string, Record<string, string>>());
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = React.useRef<Promise<unknown>>(Promise.resolve());

  React.useEffect(() => { if (visible) setTyped({}); }, [visible]);

  // One request at a time: an old answer never lands after a newer one.
  const send = React.useCallback((reply: Parameters<typeof answerPlan>[1]): Promise<boolean> => {
    const task = queue.current.then(async () => {
      setSaving(true);
      try {
        onChange(await answerPlan(documentId, reply));
        setFailed(false);
        return true;
      } catch {
        setFailed(true);
        return false;
      } finally {
        setSaving(false);
      }
    });
    queue.current = task;
    return task;
  }, [documentId, onChange]);

  const flush = React.useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    let ok = true;
    for (const [subpartId, answers] of [...unsaved.current]) {
      unsaved.current.delete(subpartId);
      if (await send({ subpartId, answers })) continue;
      // Kept for the next try, under what was typed meanwhile.
      unsaved.current.set(subpartId, { ...answers, ...unsaved.current.get(subpartId) });
      ok = false;
    }
    await queue.current;
    return ok;
  }, [send]);
  React.useEffect(() => () => void flush(), [flush]);

  const answer = (subpart: PlanSubpart, questionId: string, text: string) => {
    setTyped((all) => ({ ...all, [subpart.id]: { ...all[subpart.id], [questionId]: text } }));
    unsaved.current.set(subpart.id, { ...unsaved.current.get(subpart.id), [questionId]: text });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  const rows: Row[] = parts
    .filter((p) => p.kind === 'chapter')
    .flatMap((p, c) => p.subparts.map((subpart, i) => ({ chapter: p.title, label: `${c + 1}.${i + 1}`, subpart })))
    .filter(({ subpart }) => subpart.questions?.length);
  const answersOf = (s: PlanSubpart) => ({ ...s.answers, ...typed[s.id] });
  const waiting = rows.filter(({ subpart }) => !isAnswered(answersOf(subpart)) && !subpart.accepted);

  const addSource = async () => {
    try {
      const picked = await pickSourceFromPhone();
      if (!picked) return;
      setAdding(true);
      await flush();
      const source = await uploadDocumentFile(documentId, picked, 'source', undefined, 'personal');
      if (source.status !== 'ready') throw new Error(source.error || 'Ce document n’a pas pu être lu.');
      const next = await checkPlan(documentId);
      onChange(next);
      AppAlert.alert('Document ajouté', next.plan?.waiting ? 'Je l’ai lu. Il reste des questions auxquelles il ne répond pas.' : 'Il répond aux questions qui restaient.');
    } catch (error) {
      AppAlert.alert('Document', messageOf(error));
    } finally {
      setAdding(false);
    }
  };

  const goOn = async () => {
    let ok = await flush();
    // Going on without an answer is a choice: the writing keeps these parts short.
    for (const { subpart } of waiting) if (ok) ok = await send({ subpartId: subpart.id, accepted: true });
    if (ok) onContinue();
    else AppAlert.alert('Réponses non enregistrées', 'Vérifie ta connexion, puis réessaie. Tes réponses restent à l’écran.');
  };
  const close = async () => {
    if (await flush()) onClose();
    else {
      AppAlert.alert('Réponses non enregistrées', 'Si tu fermes maintenant, tes dernières réponses sont perdues.', [
        { text: 'Fermer quand même', style: 'destructive', onPress: () => { unsaved.current.clear(); onClose(); } },
        { text: 'Rester', style: 'cancel' },
      ]);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => void close()}>
      <KeyboardSafeView style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.flex}>
              <Text style={styles.title}>Il manque des informations</Text>
              <Text style={failed ? styles.failed : styles.muted}>{failed ? 'Non enregistré, vérifie ta connexion' : saving ? 'Enregistrement…' : 'Tes réponses sont gardées au fur et à mesure'}</Text>
            </View>
            <Pressable style={styles.icon} onPress={() => void close()} accessibilityRole="button" accessibilityLabel="Fermer les questions">
              <X size={18} color={stitchColors.ink} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.lead}>L’IA n’invente rien. Pour ces parties, donne-lui tes faits, ou accepte un texte plus court avec des passages à compléter.</Text>
            {rows.length === 0 ? <Text style={styles.muted}>Rien à préciser.</Text> : null}
            {rows.map(({ chapter, label: number, subpart }) => {
              const answers = answersOf(subpart);
              const answered = isAnswered(answers);
              const fewer = Math.max(PAGE_STEP, Math.round(subpart.pages / 2 / PAGE_STEP) * PAGE_STEP);
              return (
                <View key={subpart.id} style={styles.card} testID="missing-part">
                  <Text style={styles.chapter} numberOfLines={1}>{chapter}</Text>
                  <Text style={styles.part}>{number} {subpart.title} · {label(subpart.pages)}</Text>
                  {subpart.questions!.map((q) => (
                    <View key={q.id} style={styles.question}>
                      <Text style={styles.questionText}>{q.question}</Text>
                      <TextInput
                        style={styles.input}
                        multiline
                        value={answers[q.id] ?? ''}
                        onChangeText={(text) => answer(subpart, q.id, text)}
                        onBlur={() => void flush()}
                        placeholder={q.hint || 'Ta réponse'}
                        placeholderTextColor={stitchColors.inkMuted}
                        maxLength={2000}
                        accessibilityLabel={q.question}
                      />
                    </View>
                  ))}
                  <View style={styles.choices}>
                    {fewer < subpart.pages ? (
                      <Pressable style={styles.choice} onPress={() => void send({ subpartId: subpart.id, pages: fewer })} accessibilityRole="button" accessibilityLabel={`Réduire ${subpart.title} à ${label(fewer)}`}>
                        <Text style={styles.choiceText}>Réduire à {label(fewer)}</Text>
                      </Pressable>
                    ) : null}
                    {answered ? <Text style={styles.ok}>Répondu</Text> : (
                      <Pressable
                        style={[styles.choice, subpart.accepted && styles.choiceOn]}
                        onPress={() => void send({ subpartId: subpart.id, accepted: !subpart.accepted })}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: Boolean(subpart.accepted) }}
                        accessibilityLabel={`Continuer sans répondre : ${subpart.title}`}
                      >
                        <Text style={styles.choiceText}>{subpart.accepted ? 'Partie plus courte ✓' : 'Continuer sans'}</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
              );
            })}
            <Pressable style={styles.source} onPress={() => void addSource()} disabled={adding} accessibilityRole="button" testID="btn-missing-source">
              {adding ? <ActivityIndicator size="small" color={stitchColors.primary} /> : <Paperclip size={16} color={stitchColors.primary} />}
              <Text style={styles.sourceText}>{adding ? 'Lecture du document…' : 'Ajouter un document qui y répond'}</Text>
            </Pressable>
          </ScrollView>
          <View style={styles.footer}>
            <Pressable style={[styles.primary, (busy || adding) && styles.off]} disabled={busy || adding} onPress={() => void goOn()} accessibilityRole="button" testID="btn-missing-continue">
              {busy ? <ActivityIndicator size="small" color={stitchColors.white} /> : (
                <Text style={styles.primaryText}>
                  {waiting.length > 0 ? `Valider sans répondre à ${waiting.length} partie${waiting.length > 1 ? 's' : ''}` : 'Valider le plan'}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardSafeView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: stitchColors.scrim, justifyContent: 'flex-end' },
  sheet: { height: '92%', backgroundColor: stitchColors.background, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, paddingVertical: 10, backgroundColor: stitchColors.surface, borderBottomWidth: 1, borderBottomColor: stitchColors.glassBorder },
  title: { fontSize: 17, fontWeight: '800', color: stitchColors.ink },
  muted: { fontSize: 12, lineHeight: 17, color: stitchColors.inkMuted },
  failed: { fontSize: 12, lineHeight: 17, fontWeight: '700', color: stitchColors.onErrorContainer },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { padding: 14, gap: 12, paddingBottom: 24 },
  lead: { fontSize: 14, lineHeight: 20, color: stitchColors.inkSoft },
  card: { backgroundColor: stitchColors.surface, borderRadius: stitchRadius.lg, borderWidth: 1, borderColor: stitchColors.glassBorder, padding: 14 },
  chapter: { fontSize: 12, color: stitchColors.inkMuted },
  part: { fontSize: 15, lineHeight: 21, fontWeight: '800', color: stitchColors.ink },
  question: { marginTop: 12, gap: 6 },
  questionText: { fontSize: 14, lineHeight: 20, color: stitchColors.ink },
  input: { minHeight: 64, borderWidth: 1, borderColor: stitchColors.outline, borderRadius: 10, padding: 10, fontSize: 15, lineHeight: 21, color: stitchColors.ink, backgroundColor: stitchColors.white, textAlignVertical: 'top' },
  choices: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 12 },
  choice: { minHeight: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: stitchColors.outline, alignItems: 'center', justifyContent: 'center' },
  choiceOn: { borderColor: stitchColors.primary, backgroundColor: stitchColors.siennaBg },
  choiceText: { fontSize: 13, fontWeight: '700', color: stitchColors.siennaDeep },
  ok: { fontSize: 13, fontWeight: '700', color: stitchColors.mentheInk },
  source: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: stitchRadius.sm, borderWidth: 1, borderColor: stitchColors.primary, backgroundColor: stitchColors.surface },
  sourceText: { fontSize: 14, fontWeight: '700', color: stitchColors.primary },
  footer: { padding: 14, backgroundColor: stitchColors.surface, borderTopWidth: 1, borderTopColor: stitchColors.glassBorder },
  primary: { minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: stitchColors.primary, paddingHorizontal: 14 },
  primaryText: { fontSize: 15, fontWeight: '800', color: stitchColors.white, textAlign: 'center' },
  off: { opacity: 0.5 },
});
