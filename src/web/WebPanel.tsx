import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { X } from 'lucide-react-native';

import { stitchColors, stitchRadius } from '../theme/stitch';

/** Framed window over a dimmed page. Escape, the browser's Back button and a click outside close it. */
export function WebPanel({ visible, label, onClose, children }: {
  visible: boolean;
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.page} accessibilityLabel={label}>
        <Pressable accessibilityLabel="Fermer" tabIndex={-1} style={styles.backdrop} onPress={onClose} />
        <View style={styles.panel}>
          {children}
          <Pressable testID="btn-detail-back" accessibilityRole="button" accessibilityLabel="Fermer l’offre" onPress={onClose} style={styles.close}>
            <X size={19} color={stitchColors.ink} strokeWidth={2.1} />
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: stitchColors.scrim },
  panel: { width: '100%', maxWidth: 760, flex: 1, maxHeight: 960, borderRadius: stitchRadius.lg, overflow: 'hidden', backgroundColor: stitchColors.paper },
  close: {
    position: 'absolute', top: 16, right: 16, width: 40, height: 40, borderRadius: stitchRadius.full,
    alignItems: 'center', justifyContent: 'center', backgroundColor: stitchColors.paper,
    shadowColor: stitchColors.ink, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.16, shadowRadius: 8,
  },
});
