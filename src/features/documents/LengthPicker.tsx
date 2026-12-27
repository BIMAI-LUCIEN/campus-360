import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';

import { stitchColors, stitchRadius } from '../../theme/stitch';
import { PRICE_REPORT, PRICE_THESIS } from '../../types';
import { lengthError, lengthLimits } from './writingLength';

// Pages asked for a report or a thesis: a suggested length, the limit and the price, which
// does not change with the length.

const STEP = 5;

type LengthPickerProps = {
  documentType: string;
  /** What is typed: '' while the field is empty. */
  value: string;
  onChange: (value: string) => void;
};

export function LengthPicker({ documentType, value, onChange }: LengthPickerProps) {
  const { min, max } = lengthLimits(documentType);
  const pages = Number(value);
  const error = lengthError(documentType, pages);
  const price = documentType === 'memoire' ? PRICE_THESIS : PRICE_REPORT;
  const move = (step: number) => onChange(String(Math.min(max, Math.max(min, (pages || min) + step))));
  const button = (step: number, label: string, off: boolean) => (
    <Pressable
      style={[styles.step, off && styles.off]}
      disabled={off}
      onPress={() => move(step)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
    >
      {step < 0 ? <Minus size={18} color={stitchColors.ink} /> : <Plus size={18} color={stitchColors.ink} />}
    </Pressable>
  );

  return (
    <View style={styles.box}>
      <View style={styles.row}>
        {button(-STEP, `${STEP} pages de moins`, pages <= min)}
        <TextInput
          style={[styles.input, error ? styles.inputError : null]}
          value={value}
          onChangeText={(text) => onChange(text.replace(/\D/g, '').slice(0, 3))}
          keyboardType="number-pad"
          maxLength={3}
          selectTextOnFocus
          accessibilityLabel="Nombre de pages"
          testID="input-pages"
        />
        <Text style={styles.unit}>pages</Text>
        {button(STEP, `${STEP} pages de plus`, pages >= max)}
      </View>
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">{error}</Text>
      ) : (
        <Text style={styles.help}>
          De {min} à {max} pages, sans la garde, le sommaire, la bibliographie ni les annexes. Le prix ne change pas avec la longueur : {price.toLocaleString('fr-FR')} FCFA.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginBottom: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  step: { width: 44, height: 44, borderRadius: stitchRadius.DEFAULT, borderWidth: 1, borderColor: stitchColors.outline, alignItems: 'center', justifyContent: 'center', backgroundColor: stitchColors.white },
  off: { opacity: 0.3 },
  input: { width: 72, height: 44, borderWidth: 1, borderColor: stitchColors.outline, borderRadius: stitchRadius.DEFAULT, textAlign: 'center', fontSize: 18, fontWeight: '700', color: stitchColors.ink, backgroundColor: stitchColors.white },
  inputError: { borderColor: stitchColors.error },
  unit: { fontSize: 14, color: stitchColors.inkMuted },
  help: { fontSize: 12, lineHeight: 17, color: stitchColors.inkMuted },
  error: { fontSize: 13, lineHeight: 18, color: stitchColors.onErrorContainer, fontWeight: '600' },
});
