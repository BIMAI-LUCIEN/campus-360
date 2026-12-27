import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, ChevronRight, ClipboardList, X } from 'lucide-react-native';
import { stitchColors, stitchRadius } from '../../theme/stitch';
import { KeyboardSafeView } from '../../ui/KeyboardSafeView';
import { todoItems, type TodoGroup, type TodoItem } from './todoGroups';

// "À compléter": every gap the AI left in the document, grouped by section. The
// student types the real value; it replaces the gap in the text.

type DocumentTodoPanelProps = {
  visible: boolean;
  groups: TodoGroup[];
  /** Cover fields: proposed for the matching gaps, never written without a tap. */
  cover: Record<string, unknown>;
  /** Gap tapped in the text: shown first. */
  focus?: { sectionId: string; raw: string; occurrence: number } | null;
  onClose: () => void;
  /** Replaces this gap, or all the identical ones; false when it was not found. */
  onFill: (sectionId: string, todo: TodoItem, value: string, all: boolean) => boolean;
  /** « C'est exact »: only the mention is removed. */
  onConfirm: (sectionId: string, todo: TodoItem) => boolean;
  onOpenSection: (sectionId: string, todo?: TodoItem) => void;
  /** Cited works whose author, year or publisher is not known. */
  references?: { id: string; title: string; missing: string[] }[];
  onOpenReference?: (id: string) => void;
};

const NOT_FOUND = 'Repère introuvable : le texte a changé entre-temps. Ta saisie est gardée ici.';

function TodoRow({ todo, autoFocus, onSubmit, onConfirm, onShow }: {
  todo: TodoItem;
  autoFocus: boolean;
  onSubmit: (value: string, all: boolean) => boolean;
  onConfirm: () => boolean;
  onShow: () => void;
}) {
  const [value, setValue] = useState('');
  const [missing, setMissing] = useState(false);
  const ready = value.trim().length > 0;
  const submit = (all: boolean) => ready && setMissing(!onSubmit(value.trim(), all));
  const link = (label: string, onPress: () => void) => (
    <Pressable style={styles.link} onPress={onPress} accessibilityRole="button">
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{todo.label}</Text>
      {todo.kind === 'check' ? null : (
        <View style={styles.inputRow}>
          <TextInput
            style={styles.input}
            value={value}
            onChangeText={(text) => { setValue(text); setMissing(false); }}
            placeholder="Écris la bonne information"
            placeholderTextColor={stitchColors.inkMuted}
            returnKeyType="done"
            autoFocus={autoFocus}
            onSubmitEditing={() => submit(false)}
            accessibilityLabel={`Compléter : ${todo.label}`}
          />
          <Pressable
            style={({ pressed }) => [styles.fillBtn, !ready && styles.fillBtnDisabled, pressed && ready && { opacity: 0.85 }]}
            disabled={!ready}
            onPress={() => submit(false)}
            accessibilityRole="button"
            accessibilityLabel="Remplacer dans le texte"
            accessibilityState={{ disabled: !ready }}
          >
            <Check size={18} color={stitchColors.white} />
          </Pressable>
        </View>
      )}
      <View style={styles.links}>
        {todo.suggestion && value !== todo.suggestion ? link(`Utiliser « ${todo.suggestion} »`, () => setValue(todo.suggestion!)) : null}
        {todo.kind === 'gap' && ready && todo.total > 1 ? link(`Remplacer les ${todo.total}`, () => submit(true)) : null}
        {todo.kind === 'check' ? link('C’est exact', () => setMissing(!onConfirm())) : null}
        {link('Voir dans le texte', onShow)}
      </View>
      {missing ? <Text style={styles.notFound}>{NOT_FOUND}</Text> : null}
    </View>
  );
}

export function DocumentTodoPanel({ visible, groups: found, cover, focus, onClose, onFill, onConfirm, onOpenSection, references = [], onOpenReference }: DocumentTodoPanelProps) {
  const items = todoItems(found, cover);
  const total = items.reduce((n, g) => n + g.items.length, 0) + references.length;
  const focused = focus ? items.find((g) => g.sectionId === focus.sectionId)?.items.find((t) => t.raw === focus.raw && t.occurrence === focus.occurrence) : undefined;
  // The gap tapped in the text comes first, alone in its section.
  const groups = focused
    ? items.filter((g) => g.sectionId === focus!.sectionId).map((g) => ({ ...g, items: [focused, ...g.items.filter((t) => t !== focused)] }))
    : items;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardSafeView style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerIcon}>
              <ClipboardList size={18} color={stitchColors.warningDeep} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>À compléter {total > 0 ? `(${total})` : ''}</Text>
              <Text style={styles.subtitle}>
                L’IA laisse un repère entre crochets quand elle ne connaît pas une information. Écris la bonne valeur : elle remplace le repère dans ton texte.
              </Text>
            </View>
            <Pressable style={styles.closeBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer">
              <X size={18} color={stitchColors.ink} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {total === 0 ? (
              <View style={styles.empty}>
                <Check size={28} color={stitchColors.emerald} />
                <Text style={styles.emptyTitle}>Tout est complété</Text>
                <Text style={styles.emptyText}>Aucun repère entre crochets dans le document.</Text>
              </View>
            ) : (
              groups.map((group) => (
                <View key={group.sectionId} style={styles.group}>
                  <Pressable
                    style={styles.groupHeader}
                    onPress={() => onOpenSection(group.sectionId)}
                    accessibilityRole="button"
                    accessibilityLabel={`Ouvrir la section ${group.title}`}
                  >
                    <Text style={styles.groupTitle} numberOfLines={1}>{group.title}</Text>
                    <Text style={styles.groupCount}>{group.items.length}</Text>
                    <ChevronRight size={16} color={stitchColors.inkMuted} />
                  </Pressable>
                  {group.items.map((todo) => (
                    <TodoRow
                      key={todo.key}
                      todo={todo}
                      autoFocus={todo === focused}
                      onSubmit={(value, all) => onFill(group.sectionId, todo, value, all)}
                      onConfirm={() => onConfirm(group.sectionId, todo)}
                      onShow={() => onOpenSection(group.sectionId, todo)}
                    />
                  ))}
                </View>
              ))
            )}
            {references.length > 0 ? (
              <View style={styles.group}>
                <View style={styles.groupHeader}>
                  <Text style={styles.groupTitle}>Ouvrages cités</Text>
                  <Text style={styles.groupCount}>{references.length}</Text>
                </View>
                {references.map((reference) => (
                  <Pressable key={reference.id} style={styles.row} onPress={() => onOpenReference?.(reference.id)} accessibilityRole="button" accessibilityLabel={`Compléter l’ouvrage ${reference.title}`}>
                    <Text style={styles.rowLabel} numberOfLines={2}>{reference.title}</Text>
                    <Text style={styles.notFound}>Manque : {reference.missing.join(', ')}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </ScrollView>
        </View>
      </KeyboardSafeView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'flex-end' },
  sheet: {
    maxHeight: '88%',
    backgroundColor: stitchColors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 16,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: stitchColors.glassBorder },
  headerIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: stitchColors.warningBg, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: stitchColors.ink },
  subtitle: { marginTop: 4, fontSize: 13, lineHeight: 18, color: stitchColors.inkMuted },
  closeBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginTop: -8, marginRight: -8 },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontSize: 13.5, fontWeight: '700', color: stitchColors.primary },
  notFound: { fontSize: 13, color: stitchColors.warningDeep },
  body: { padding: 16, paddingBottom: 40, gap: 14 },
  group: { borderWidth: 1, borderColor: stitchColors.glassBorder, borderRadius: stitchRadius.DEFAULT, overflow: 'hidden' },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 12, backgroundColor: stitchColors.paperSoft },
  groupTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: stitchColors.ink },
  groupCount: { minWidth: 22, textAlign: 'center', fontSize: 12, fontWeight: '800', color: stitchColors.warningDeep, backgroundColor: stitchColors.warningBg, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  row: { paddingHorizontal: 12, paddingVertical: 10, gap: 6, borderTopWidth: 1, borderTopColor: stitchColors.glassBorder },
  rowLabel: { fontSize: 14, fontWeight: '600', color: stitchColors.inkSoft },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: stitchColors.outline,
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 15,
    color: stitchColors.ink,
    backgroundColor: stitchColors.white,
  },
  fillBtn: { width: 44, height: 44, borderRadius: 10, backgroundColor: stitchColors.primary, alignItems: 'center', justifyContent: 'center' },
  fillBtnDisabled: { backgroundColor: stitchColors.inkSubtle },
  empty: { alignItems: 'center', gap: 6, paddingVertical: 32 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: stitchColors.ink },
  emptyText: { fontSize: 13, color: stitchColors.inkMuted },
});
