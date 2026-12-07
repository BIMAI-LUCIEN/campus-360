import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, ChevronRight, ClipboardList, X } from 'lucide-react-native';
import { stitchColors, stitchRadius } from '../../theme/stitch';
import type { TodoMarker } from './documentNumbering';

// "À compléter": every bracketed gap the AI left in the document, grouped by
// section. The student types the real value; it replaces the gap in the text.

export type TodoGroup = { sectionId: string; title: string; todos: TodoMarker[] };

type DocumentTodoPanelProps = {
  visible: boolean;
  groups: TodoGroup[];
  onClose: () => void;
  /** Replaces the first occurrence of `raw` in the section; false when it was not found. */
  onFill: (sectionId: string, raw: string, value: string) => boolean;
  onOpenSection: (sectionId: string) => void;
};

function TodoRow({ todo, onSubmit }: { todo: TodoMarker; onSubmit: (value: string) => void }) {
  const [value, setValue] = useState('');
  const ready = value.trim().length > 0;
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{todo.label}</Text>
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={setValue}
          placeholder="Écris la bonne information"
          placeholderTextColor={stitchColors.inkMuted}
          returnKeyType="done"
          onSubmitEditing={() => ready && onSubmit(value)}
          accessibilityLabel={`Compléter : ${todo.label}`}
        />
        <Pressable
          style={({ pressed }) => [styles.fillBtn, !ready && styles.fillBtnDisabled, pressed && ready && { opacity: 0.85 }]}
          disabled={!ready}
          onPress={() => onSubmit(value)}
          accessibilityRole="button"
          accessibilityLabel="Remplacer dans le texte"
          accessibilityState={{ disabled: !ready }}
        >
          <Check size={18} color={stitchColors.white} />
        </Pressable>
      </View>
    </View>
  );
}

export function DocumentTodoPanel({ visible, groups, onClose, onFill, onOpenSection }: DocumentTodoPanelProps) {
  const total = groups.reduce((n, g) => n + g.todos.length, 0);
  const [notFound, setNotFound] = useState<string | null>(null);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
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

          {notFound ? <Text style={styles.notFound}>{notFound}</Text> : null}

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
                    <Text style={styles.groupCount}>{group.todos.length}</Text>
                    <ChevronRight size={16} color={stitchColors.inkMuted} />
                  </Pressable>
                  {group.todos.map((todo, index) => (
                    <TodoRow
                      key={`${group.sectionId}-${index}-${todo.raw}`}
                      todo={todo}
                      onSubmit={(value) => {
                        const ok = onFill(group.sectionId, todo.raw, value);
                        setNotFound(ok ? null : 'Repère introuvable : il a peut-être déjà été modifié dans le texte.');
                      }}
                    />
                  ))}
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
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
  notFound: { marginHorizontal: 16, marginTop: 10, fontSize: 13, color: stitchColors.warningDeep },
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
