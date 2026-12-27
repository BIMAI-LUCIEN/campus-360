import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { stitchColors } from '../../theme/stitch';
import { OTHER_FIELD, STUDY_FIELDS, STUDY_FIELD_LABELS, type DocumentField } from './documentOutlines';

// Field of study of a report or a thesis: its chapters and questions depend on it, so
// without a known one the student is asked, never given one at random.

type FieldPickerProps = {
  value: DocumentField | null;
  /** The value comes from the profile, not from a tap. */
  guessed?: boolean;
  custom: string;
  onChange: (field: DocumentField) => void;
  onCustomChange: (text: string) => void;
};

/** What is missing, or null when the field is known. */
export const fieldProblem = (value: DocumentField | null, custom: string): { title: string; message: string } | null =>
  !value
    ? { title: 'Choisis ta filière', message: 'Le plan et les questions en dépendent.' }
    : value === OTHER_FIELD && custom.trim().length < 2
      ? { title: 'Écris ta filière', message: 'Par exemple : design graphique, logistique, tourisme.' }
      : null;

export function FieldPicker({ value, guessed = false, custom, onChange, onCustomChange }: FieldPickerProps) {
  return (
    <View>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {[...STUDY_FIELDS, OTHER_FIELD].map((key) => {
          const active = value === key;
          return (
            <Pressable
              key={key}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onChange(key as DocumentField)}
              accessibilityRole="radio"
              aria-checked={active}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {key === OTHER_FIELD ? 'Autre filière' : STUDY_FIELD_LABELS[key as keyof typeof STUDY_FIELD_LABELS]}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {value === OTHER_FIELD ? (
        <TextInput
          style={styles.input}
          placeholder="Ta filière, ex. : design graphique"
          placeholderTextColor={stitchColors.inkMuted}
          value={custom}
          onChangeText={onCustomChange}
          maxLength={80}
          accessibilityLabel="Ta filière"
          testID="input-custom-field"
        />
      ) : null}
      <Text style={styles.help}>
        {!value
          ? 'Choisis ta filière : le plan et les questions en dépendent.'
          : guessed
            ? 'Proposée d’après ton profil. Le plan des chapitres et les questions de rédaction suivent ta filière.'
            : 'Le plan des chapitres et les questions de rédaction suivent ta filière.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: stitchColors.outline, backgroundColor: stitchColors.surface },
  chipActive: { backgroundColor: stitchColors.siennaBg, borderColor: stitchColors.sienna },
  chipText: { fontSize: 13, color: stitchColors.inkSoft, fontWeight: '600' },
  chipTextActive: { color: stitchColors.siennaDeep },
  input: { minHeight: 46, borderWidth: 1, borderColor: stitchColors.outline, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 6, fontSize: 15, color: stitchColors.ink, backgroundColor: stitchColors.surface },
  help: { fontSize: 13, lineHeight: 18, color: stitchColors.inkMuted },
});
