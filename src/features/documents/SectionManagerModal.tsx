import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowDown, ArrowUp, Check, ChevronRight, PenLine, Trash2, X } from 'lucide-react-native';

import { stitchColors, stitchRadius } from '../../theme/stitch';
import { KeyboardSafeView } from '../../ui/KeyboardSafeView';

// « Plan du document »: open, rename, move or delete the sections.

type Item = { id: string; title: string; is_system: boolean };

type SectionManagerModalProps = {
  visible: boolean;
  sections: Item[];
  currentId: string | null;
  onOpen: (id: string) => void;
  onRename: (id: string, title: string) => void;
  onMove: (id: string, step: -1 | 1) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  /** Report or thesis: chapters, sub-parts and pages (PlanEditorScreen). */
  onOpenPlan?: () => void;
  onClose: () => void;
};

export function SectionManagerModal({ visible, sections, currentId, onOpen, onRename, onMove, onDelete, onAdd, onOpenPlan, onClose }: SectionManagerModalProps) {
  const [editing, setEditing] = React.useState<{ id: string; title: string } | null>(null);
  React.useEffect(() => { if (!visible) setEditing(null); }, [visible]);
  const save = () => {
    if (editing?.title.trim()) onRename(editing.id, editing.title.trim());
    setEditing(null);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardSafeView style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Plan du document</Text>
            <Pressable style={styles.icon} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer">
              <X size={18} color={stitchColors.ink} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {onOpenPlan ? (
              <Pressable style={styles.plan} onPress={onOpenPlan} accessibilityRole="button" testID="btn-detailed-plan">
                <View style={styles.name}>
                  <Text style={styles.addText}>Plan détaillé</Text>
                  <Text style={styles.planHint}>Chapitres, sous-parties et nombre de pages</Text>
                </View>
                <ChevronRight size={18} color={stitchColors.primary} />
              </Pressable>
            ) : null}
            {sections.map((section, index) => {
              const renaming = editing?.id === section.id;
              const first = index === 0 || (index === 1 && sections[0].is_system);
              return (
                <View key={section.id} style={[styles.row, section.id === currentId && styles.rowActive]}>
                  {renaming ? (
                    <>
                      <TextInput
                        style={styles.input}
                        value={editing.title}
                        onChangeText={(title) => setEditing({ id: section.id, title })}
                        onSubmitEditing={save}
                        maxLength={200}
                        autoFocus
                        accessibilityLabel="Nouveau titre de la section"
                      />
                      <Pressable style={styles.icon} onPress={save} accessibilityRole="button" accessibilityLabel="Valider le titre">
                        <Check size={18} color={stitchColors.emeraldDeep} />
                      </Pressable>
                    </>
                  ) : (
                    <>
                      <Pressable style={styles.name} onPress={() => onOpen(section.id)} accessibilityRole="button">
                        <Text style={styles.nameText} numberOfLines={2}>{section.title}</Text>
                      </Pressable>
                      {section.is_system ? null : (
                        <>
                          <Pressable style={styles.icon} onPress={() => setEditing({ id: section.id, title: section.title })} accessibilityRole="button" accessibilityLabel={`Renommer ${section.title}`}>
                            <PenLine size={16} color={stitchColors.inkMuted} />
                          </Pressable>
                          <Pressable style={[styles.icon, first && styles.off]} disabled={first} onPress={() => onMove(section.id, -1)} accessibilityRole="button" accessibilityLabel={`Monter ${section.title}`}>
                            <ArrowUp size={17} color={stitchColors.ink} />
                          </Pressable>
                          <Pressable style={[styles.icon, index === sections.length - 1 && styles.off]} disabled={index === sections.length - 1} onPress={() => onMove(section.id, 1)} accessibilityRole="button" accessibilityLabel={`Descendre ${section.title}`}>
                            <ArrowDown size={17} color={stitchColors.ink} />
                          </Pressable>
                          <Pressable style={styles.icon} onPress={() => onDelete(section.id)} accessibilityRole="button" accessibilityLabel={`Supprimer ${section.title}`}>
                            <Trash2 size={16} color={stitchColors.error} />
                          </Pressable>
                        </>
                      )}
                    </>
                  )}
                </View>
              );
            })}
            <Pressable style={styles.add} onPress={onAdd} accessibilityRole="button">
              <Text style={styles.addText}>Ajouter une section</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardSafeView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: stitchColors.scrim, justifyContent: 'flex-end' },
  sheet: { maxHeight: '88%', backgroundColor: stitchColors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 12 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: stitchColors.glassBorder },
  title: { flex: 1, fontSize: 17, fontWeight: '800', color: stitchColors.ink },
  body: { padding: 12, paddingBottom: 32, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 50, borderRadius: stitchRadius.DEFAULT, paddingLeft: 12, backgroundColor: stitchColors.paperSoft },
  rowActive: { backgroundColor: stitchColors.siennaBg },
  name: { flex: 1, minHeight: 44, justifyContent: 'center' },
  nameText: { fontSize: 14, fontWeight: '600', color: stitchColors.ink },
  icon: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.25 },
  input: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: stitchColors.outline, borderRadius: 10, paddingHorizontal: 10, fontSize: 15, color: stitchColors.ink, backgroundColor: stitchColors.white },
  plan: { flexDirection: 'row', alignItems: 'center', minHeight: 60, borderRadius: stitchRadius.DEFAULT, paddingHorizontal: 12, marginBottom: 6, backgroundColor: stitchColors.siennaBg },
  planHint: { fontSize: 12, color: stitchColors.inkSoft },
  add: { minHeight: 48, borderRadius: stitchRadius.DEFAULT, borderWidth: 1, borderColor: stitchColors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  addText: { fontSize: 15, fontWeight: '700', color: stitchColors.primary },
});
