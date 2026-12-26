import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { BookOpen, Check, Share2, Square, X } from 'lucide-react-native';

import { fontFamilies, stitchColors, stitchRadius, stitchSpacing } from '../../theme/stitch';
import { SecondaryButton, SiennaButton } from '../../ui/GlassComponents';
import { REWARD_LABEL } from './contributionsApi';
import { proposeMyCourse, type CatalogueMatch, type StudentCourse } from './coursesApi';

export type CourseSheetState =
  | { kind: 'propose'; course: StudentCourse }
  | { kind: 'duplicate'; duplicate: CatalogueMatch; fileName: string }
  | null;

type Props = {
  sheet: CourseSheetState;
  onClose: () => void;
  onProposed: (updated: StudentCourse) => void;
  onDeclinePropose: (courseId: string) => void;
  onOpenCatalogue: (documentId: string) => void;
  onKeepPrivateCopy: () => void;
};

// Sheet shown after importing into « Mes cours » (Module 45.13):
// - If absent from the catalogue: offers to propose it (with rights declaration + REWARD_LABEL).
// - If already in the catalogue: offers to open the catalogue PDF without taking a slot.
export function ProposeCourseSheet({
  sheet,
  onClose,
  onProposed,
  onDeclinePropose,
  onOpenCatalogue,
  onKeepPrivateCopy,
}: Props) {
  const [rights, setRights] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRights(false);
    setSubmitting(false);
    setError(null);
  }, [sheet]);

  if (!sheet) return null;

  const handlePropose = async () => {
    if (sheet.kind !== 'propose' || !rights || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const updated = await proposeMyCourse(sheet.course.id, true);
      onProposed(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Proposition impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={Boolean(sheet)} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.kicker}>
                {sheet.kind === 'propose' ? REWARD_LABEL : 'Déjà dans le catalogue'}
              </Text>
              <Text style={styles.title}>
                {sheet.kind === 'propose'
                  ? 'Proposer ce cours au catalogue ?'
                  : 'Ce PDF est déjà disponible'}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel="Fermer">
              <X size={20} color={stitchColors.inkSubtle} />
            </Pressable>
          </View>

          {sheet.kind === 'propose' ? (
            <View style={styles.body}>
              <View style={styles.coursePreview}>
                <Share2 size={16} color={stitchColors.sienna} />
                <Text style={styles.courseTitle} numberOfLines={2}>
                  {sheet.course.title}
                </Text>
              </View>

              <Text style={styles.lead}>
                Ce cours n’est pas encore dans le catalogue commun. Tu peux le proposer pour aider les autres étudiants :
                notre équipe le vérifie avant publication, et s’il est publié il compte pour tes{' '}
                <Text style={styles.strong}>{REWARD_LABEL}</Text>.
              </Text>

              <Pressable
                style={styles.rightsRow}
                onPress={() => setRights((v) => !v)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: rights }}
              >
                {rights ? (
                  <Check size={20} color={stitchColors.sienna} />
                ) : (
                  <Square size={20} color={stitchColors.inkSubtle} />
                )}
                <Text style={styles.rightsText}>
                  J’ai le droit de partager ce document (pas de livre payant ni de données personnelles).
                </Text>
              </Pressable>

              {error ? <Text style={styles.error}>{error}</Text> : null}

              <View style={styles.actions}>
                {submitting ? (
                  <View style={styles.loadingRow}>
                    <ActivityIndicator size="small" color={stitchColors.sienna} />
                    <Text style={styles.lead}>Envoi de ta proposition…</Text>
                  </View>
                ) : (
                  <>
                    <SiennaButton
                      label="Proposer au catalogue"
                      onPress={() => void handlePropose()}
                      disabled={!rights}
                      fluid
                    />
                    <SecondaryButton
                      label="Garder privé"
                      onPress={() => onDeclinePropose(sheet.course.id)}
                      fluid
                    />
                  </>
                )}
              </View>
            </View>
          ) : (
            <View style={styles.body}>
              <View style={styles.coursePreview}>
                <BookOpen size={16} color={stitchColors.sienna} />
                <Text style={styles.courseTitle} numberOfLines={2}>
                  {sheet.duplicate.title}
                </Text>
              </View>

              <Text style={styles.lead}>
                « {sheet.fileName} » correspond déjà à ce PDF du catalogue. Aucune place n’a été prise dans Mes cours :
                tu peux l’ouvrir directement avec tous les outils IA.
              </Text>

              <View style={styles.actions}>
                <SiennaButton
                  label="Ouvrir celui du catalogue"
                  icon={<BookOpen size={16} color={stitchColors.paper} />}
                  onPress={() => onOpenCatalogue(sheet.duplicate.id)}
                  fluid
                />
                <SecondaryButton label="Garder ma copie privée" onPress={onKeepPrivateCopy} fluid />
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: stitchColors.scrim,
  },
  sheet: {
    backgroundColor: stitchColors.paper,
    borderTopLeftRadius: stitchRadius.xl,
    borderTopRightRadius: stitchRadius.xl,
    paddingBottom: stitchSpacing.stackLg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: stitchSpacing.gutter,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.inkFaint,
  },
  kicker: {
    fontFamily: fontFamilies.interSemi,
    fontSize: 12,
    color: stitchColors.sienna,
    marginBottom: 2,
  },
  title: {
    fontFamily: fontFamilies.interSemi, fontWeight: '700',
    fontSize: 17,
    color: stitchColors.ink,
  },
  body: {
    padding: stitchSpacing.gutter,
    gap: 14,
  },
  coursePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: stitchColors.paperSoft,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
    borderRadius: stitchRadius.md,
    padding: 12,
  },
  courseTitle: {
    flex: 1,
    fontFamily: fontFamilies.interSemi,
    fontSize: 14,
    color: stitchColors.ink,
  },
  lead: {
    fontFamily: fontFamilies.inter,
    fontSize: 13.5,
    lineHeight: 20,
    color: stitchColors.inkSoft,
  },
  strong: {
    fontFamily: fontFamilies.interSemi, fontWeight: '700',
    color: stitchColors.ink,
  },
  rightsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: stitchRadius.md,
    backgroundColor: stitchColors.paperDeep,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
  },
  rightsText: {
    flex: 1,
    fontFamily: fontFamilies.inter,
    fontSize: 13,
    lineHeight: 19,
    color: stitchColors.ink,
  },
  error: {
    fontFamily: fontFamilies.interSemi,
    fontSize: 13,
    color: stitchColors.error,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  actions: {
    gap: 8,
  },
});
