import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ArrowLeft, ArrowRight, Check, GraduationCap, Info, Layers, Plus, Sparkles } from 'lucide-react-native';

import {
  FACULTY_NAMES,
  LEVELS,
  MAX_SKILLS,
  UNIVERSITIES,
  suggestedSkillsFor,
} from '../../features/onboarding/academicCatalog';
import { fontFamilies, stitchColors, stitchShadows } from '../../theme/stitch';
import { SelectWithOther } from '../SelectWithOther';
import { KeyboardSafeView } from '../KeyboardSafeView';

export interface OnboardingData {
  university: string;
  faculty: string;
  level: string;
  skills: string[];
}

export interface OnboardingScreenProps {
  /** Used only for the greeting: the name was already given at sign-up. */
  initialName?: string;
  initialUniversity?: string;
  initialFaculty?: string;
  initialLevel?: string;
  /** Saves the answers; the closing screen stays until `onFinish`. */
  onCompleteOnboarding: (data: OnboardingData) => void;
  /** Leaves the closing screen towards the offers. */
  onFinish: () => void;
  /** Open offers, for the closing screen. Shown only once known. */
  loadOffersCount?: () => Promise<number>;
  onSkip?: () => void;
}

type Step = 1 | 2 | 3;

// The account just created counts as a first quarter, then the bar speeds up towards the end.
const PROGRESS: Record<Step, number> = { 1: 0.25, 2: 0.5, 3: 0.8 };

const STEP_TITLES: Record<Step, string> = {
  1: 'Ton établissement',
  2: 'Ta filière et ton niveau',
  3: 'Tes compétences',
};

const STEP_HINTS: Record<Step, string> = {
  1: 'Elle nous sert à te proposer les stages et documents de ton campus.',
  2: 'On l’utilise pour trier les offres et pré-remplir ton CV.',
  3: `Ajoute toutes tes compétences acquises (jusqu’à ${MAX_SKILLS}) : ton score de correspondance et ton CV en dépendent.`,
};

export function OnboardingScreen({
  initialName,
  initialUniversity = '',
  initialFaculty = '',
  initialLevel = '',
  onCompleteOnboarding,
  onFinish,
  loadOffersCount,
  onSkip,
}: OnboardingScreenProps) {
  const [step, setStep] = useState<Step>(1);
  const [university, setUniversity] = useState(initialUniversity);
  const [faculty, setFaculty] = useState(initialFaculty);
  const [level, setLevel] = useState(initialLevel);

  // The profile can arrive after the first render: fill fields the student has not touched yet.
  useEffect(() => {
    if (initialUniversity) setUniversity((current) => current || initialUniversity);
  }, [initialUniversity]);
  useEffect(() => {
    if (initialFaculty) setFaculty((current) => current || initialFaculty);
  }, [initialFaculty]);
  useEffect(() => {
    if (initialLevel) setLevel((current) => current || initialLevel);
  }, [initialLevel]);
  const [skills, setSkills] = useState<string[]>([]);
  const [customSkill, setCustomSkill] = useState('');
  const [skillsPopupVisible, setSkillsPopupVisible] = useState(false);
  const [done, setDone] = useState(false);
  const [offersCount, setOffersCount] = useState<number | null>(null);

  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: done ? 1 : PROGRESS[step],
      duration: 350,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false, // a width cannot run on the native driver
    }).start();
  }, [step, done, progress]);

  const doneScale = useRef(new Animated.Value(0.6)).current;
  useEffect(() => {
    if (done) Animated.spring(doneScale, { toValue: 1, friction: 5, tension: 90, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [done, doneScale]);

  // Read during the last question, so the number is ready on the closing screen.
  const loadOffersRef = useRef(loadOffersCount);
  loadOffersRef.current = loadOffersCount;
  useEffect(() => {
    if (step !== 3) return;
    let active = true;
    loadOffersRef.current?.().then((count) => { if (active) setOffersCount(count); }).catch(() => undefined);
    return () => { active = false; };
  }, [step]);

  const suggestions = useMemo(() => {
    // Keep custom skills visible next to the suggestions so they can be removed.
    return Array.from(new Set([...suggestedSkillsFor(faculty), ...skills]));
  }, [faculty, skills]);

  const canContinue =
    step === 1 ? university.trim().length >= 2 : step === 2 ? faculty.trim().length >= 2 && level.trim().length >= 2 : skills.length > 0;

  const firstName = initialName?.trim().split(/\s+/)[0];

  const toggleSkill = (skill: string) => {
    setSkills((current) => {
      if (current.includes(skill)) return current.filter((item) => item !== skill);
      if (current.length >= MAX_SKILLS) return current;
      return [...current, skill];
    });
  };

  const addCustomSkill = () => {
    const value = customSkill.trim();
    if (value.length < 2 || skills.length >= MAX_SKILLS) return;
    if (!skills.some((item) => item.toLowerCase() === value.toLowerCase())) setSkills([...skills, value]);
    setCustomSkill('');
  };

  const next = () => {
    if (!canContinue) return;
    if (step < 3) {
      setStep((step + 1) as Step);
      return;
    }
    onCompleteOnboarding({
      university: university.trim(),
      faculty: faculty.trim(),
      level: level.trim(),
      skills,
    });
    setDone(true);
  };

  return (
    <KeyboardSafeView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <View style={styles.brandBadge}>
            <Sparkles size={13} color={stitchColors.primary} />
            <Text style={styles.brandText}>CAMPUS 360</Text>
          </View>
          {onSkip && !done ? (
            <Pressable onPress={onSkip} hitSlop={12}>
              <Text style={styles.skip}>Plus tard</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[styles.progressFill, { width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }]}
          />
        </View>
        <Text style={styles.stepLabel} testID="onboarding-step">
          {done ? 'Profil complété' : step === 1 ? 'Compte créé. Étape 1 sur 3' : step === 3 ? 'Dernière étape' : `Étape ${step} sur 3`}
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        {done ? (
          <View style={styles.doneWrap} testID="onboarding-done">
            <Animated.View style={[styles.doneIcon, { transform: [{ scale: doneScale }] }]}>
              <Check size={40} color={stitchColors.emerald} strokeWidth={3} />
            </Animated.View>
            <Text style={styles.doneTitle}>{firstName ? `Bravo ${firstName}, c’est prêt !` : 'Bravo, c’est prêt !'}</Text>
            <Text style={styles.doneText}>
              {offersCount
                ? `${offersCount} offres sont ouvertes, classées pour ${faculty.trim()}, ${level.trim()}.`
                : `Les offres sont classées pour ${faculty.trim()}, ${level.trim()}.`}
            </Text>
          </View>
        ) : null}

        {step === 1 ? (
          <Text style={styles.greeting}>{firstName ? `Bienvenue, ${firstName} !` : 'Bienvenue !'}</Text>
        ) : null}

        {done ? null : (
        <View style={styles.card}>
          <View style={styles.cardTitleRow}>
            <View style={styles.iconBubble}>
              {step === 1 ? (
                <GraduationCap size={20} color={stitchColors.primary} />
              ) : step === 2 ? (
                <Layers size={20} color={stitchColors.primary} />
              ) : (
                <Sparkles size={20} color={stitchColors.primary} />
              )}
            </View>
            <View style={styles.cardTitleText}>
              <Text style={styles.cardTitle}>{STEP_TITLES[step]}</Text>
              <Text style={styles.cardHint}>{STEP_HINTS[step]}</Text>
            </View>
          </View>

          {step === 1 ? (
            <SelectWithOther
              label="Université ou école"
              value={university}
              options={UNIVERSITIES}
              onChange={setUniversity}
              placeholder="Choisir mon établissement…"
              otherPlaceholder="Nom de ton établissement"
            />
          ) : null}

          {step === 2 ? (
            <View style={styles.fields}>
              <SelectWithOther
                label="Filière"
                value={faculty}
                options={FACULTY_NAMES}
                onChange={setFaculty}
                placeholder="Choisir ma filière…"
                otherPlaceholder="Nom de ta filière"
              />
              <SelectWithOther
                label="Niveau d’études"
                value={level}
                options={LEVELS}
                onChange={setLevel}
                placeholder="Choisir mon niveau…"
                otherPlaceholder="Ton niveau"
              />
            </View>
          ) : null}

          {step === 3 ? (
            <View style={styles.fields}>
              <Pressable
                onPress={() => setSkillsPopupVisible(true)}
                style={styles.skillsTipBanner}
                accessibilityRole="button"
                accessibilityLabel="Conseil sur tes compétences"
              >
                <Info size={16} color={stitchColors.primary} />
                <Text style={styles.skillsTipText}>
                  Mets toutes tes compétences acquises (outils, langues, projets…), même hors filière.
                </Text>
              </Pressable>
              <View style={styles.chips}>
                {suggestions.map((skill) => {
                  const selected = skills.includes(skill);
                  return (
                    <Pressable
                      key={skill}
                      onPress={() => toggleSkill(skill)}
                      style={[styles.chip, selected && styles.chipSelected]}
                      accessibilityState={{ selected }}
                    >
                      {selected ? <Check size={13} color={stitchColors.surface} /> : null}
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{skill}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.counter}>
                {skills.length}/{MAX_SKILLS} sélectionnée{skills.length > 1 ? 's' : ''}
              </Text>
              <View style={styles.addRow}>
                <TextInput
                  value={customSkill}
                  onChangeText={setCustomSkill}
                  placeholder="Autre compétence…"
                  placeholderTextColor={stitchColors.inkSubtle}
                  style={styles.addInput}
                  maxLength={60}
                  onSubmitEditing={addCustomSkill}
                  returnKeyType="done"
                />
                <Pressable
                  onPress={addCustomSkill}
                  style={[styles.addBtn, (customSkill.trim().length < 2 || skills.length >= MAX_SKILLS) && styles.disabled]}
                  disabled={customSkill.trim().length < 2 || skills.length >= MAX_SKILLS}
                  accessibilityLabel="Ajouter la compétence"
                >
                  <Plus size={18} color={stitchColors.surface} />
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.footerInner}>
        {step > 1 && !done ? (
          <Pressable onPress={() => setStep((step - 1) as Step)} style={styles.backBtn} accessibilityLabel="Étape précédente">
            <ArrowLeft size={18} color={stitchColors.inkSoft} />
          </Pressable>
        ) : null}
        <Pressable
          onPress={done ? onFinish : next}
          disabled={!canContinue}
          testID="btn-onboarding-next"
          accessibilityRole="button"
          style={({ pressed }) => [styles.nextBtn, !canContinue && styles.disabled, pressed && { opacity: 0.88 }]}
        >
          <Text style={styles.nextText}>{done ? 'Voir mes offres' : step < 3 ? 'Continuer' : 'Terminer'}</Text>
          <ArrowRight size={18} color={stitchColors.surface} />
        </Pressable>
        </View>
      </View>

      <Modal
        visible={skillsPopupVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setSkillsPopupVisible(false)}
      >
        <View style={styles.popupBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setSkillsPopupVisible(false)}
            accessibilityLabel="Fermer l’information"
          />
          <View style={styles.popupCard} accessibilityRole="alert">
            <View style={styles.popupIconWrap}>
              <Sparkles size={26} color={stitchColors.primary} />
            </View>
            <Text style={styles.popupTitle}>Ajoute toutes tes compétences acquises</Text>
            <Text style={styles.popupBody}>
              Ne te limite pas à ta filière principale : indique tous tes savoir-faire (logiciels, outils, langues, projets, stages ou compétences pratiques).
            </Text>
            <View style={styles.popupBullets}>
              <Text style={styles.popupBullet}>• Un score de correspondance plus juste sur les stages et emplois</Text>
              <Text style={styles.popupBullet}>• Des alertes ciblées dès qu’une offre correspond à ton profil</Text>
              <Text style={styles.popupBullet}>• Un CV pré-rempli automatiquement pour postuler plus vite</Text>
            </View>
            <Text style={styles.popupNote}>
              Tu pourras ajouter, modifier ou retirer tes compétences à tout moment dans Mon Profil → Paramètres.
            </Text>
            <Pressable
              onPress={() => setSkillsPopupVisible(false)}
              style={({ pressed }) => [styles.popupBtn, pressed && { opacity: 0.88 }]}
              testID="btn-skills-popup-ok"
            >
              <Text style={styles.popupBtnText}>Compris, j’ajoute mes compétences</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </KeyboardSafeView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: stitchColors.background },
  header: {
    paddingTop: 16,
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: stitchColors.surface,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.glassBorder,
    gap: 10,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', maxWidth: 560, alignSelf: 'center' },
  brandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
  },
  brandText: { fontFamily: fontFamilies.inter, fontSize: 11, fontWeight: '800', letterSpacing: 1.2, color: stitchColors.primary },
  skip: { fontFamily: fontFamilies.inter, fontSize: 14, fontWeight: '600', color: stitchColors.primary },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: stitchColors.paperSoft, overflow: 'hidden', width: '100%', maxWidth: 560, alignSelf: 'center' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: stitchColors.primary },
  stepLabel: { fontFamily: fontFamilies.inter, fontSize: 12, fontWeight: '600', color: stitchColors.inkMuted, width: '100%', maxWidth: 560, alignSelf: 'center' },
  content: { padding: 20, gap: 16, paddingBottom: 40, width: '100%', maxWidth: 560, alignSelf: 'center' },
  greeting: { fontFamily: fontFamilies.outfit, fontSize: 24, fontWeight: '800', color: stitchColors.ink },
  card: {
    backgroundColor: stitchColors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    padding: 18,
    gap: 18,
  },
  cardTitleRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  iconBubble: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
  },
  cardTitleText: { flex: 1, gap: 4 },
  cardTitle: { fontFamily: fontFamilies.outfit, fontSize: 18, fontWeight: '700', color: stitchColors.ink },
  cardHint: { fontFamily: fontFamilies.inter, fontSize: 13, lineHeight: 18, color: stitchColors.inkMuted },
  fields: { gap: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.surface,
  },
  chipSelected: { backgroundColor: stitchColors.primary, borderColor: stitchColors.primary },
  chipText: { fontFamily: fontFamilies.inter, fontSize: 13, color: stitchColors.inkSoft },
  chipTextSelected: { color: stitchColors.surface, fontWeight: '600' },
  counter: { fontFamily: fontFamilies.inter, fontSize: 12, color: stitchColors.inkMuted },
  addRow: { flexDirection: 'row', gap: 8 },
  addInput: {
    flex: 1,
    backgroundColor: stitchColors.background,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: fontFamilies.inter,
    fontSize: 14,
    color: stitchColors.ink,
  },
  addBtn: {
    width: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: stitchColors.primary,
  },
  doneWrap: { alignItems: 'center', gap: 12, paddingTop: 48, paddingHorizontal: 12 },
  doneIcon: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: stitchColors.emeraldBg,
    marginBottom: 8,
  },
  doneTitle: { fontFamily: fontFamilies.outfit, fontSize: 24, fontWeight: '800', color: stitchColors.ink, textAlign: 'center' },
  doneText: { fontFamily: fontFamilies.inter, fontSize: 15, lineHeight: 23, color: stitchColors.inkMuted, textAlign: 'center' },
  footerInner: { flexDirection: 'row', gap: 10, width: '100%', maxWidth: 560, alignSelf: 'center' },
  footer: {
    padding: 16,
    paddingBottom: Platform.OS === 'ios' ? 32 : 16,
    backgroundColor: stitchColors.surface,
    borderTopWidth: 1,
    borderTopColor: stitchColors.glassBorder,
  },
  backBtn: {
    width: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  nextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 14,
    backgroundColor: stitchColors.primary,
  },
  nextText: { fontFamily: fontFamilies.inter, fontSize: 15, fontWeight: '700', color: stitchColors.surface },
  disabled: { opacity: 0.4 },
  skillsTipBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: stitchColors.siennaBg,
  },
  skillsTipText: {
    flex: 1,
    fontFamily: fontFamilies.interMedium,
    fontSize: 12.5,
    lineHeight: 18,
    color: stitchColors.primary,
  },
  popupBackdrop: {
    flex: 1,
    backgroundColor: stitchColors.glassOverlay,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  popupCard: {
    width: '100%',
    maxWidth: 390,
    backgroundColor: stitchColors.paper,
    borderRadius: 24,
    paddingTop: 24,
    paddingHorizontal: 20,
    paddingBottom: 20,
    alignItems: 'center',
    gap: 12,
    ...stitchShadows.floating,
  },
  popupIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: stitchColors.siennaBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  popupTitle: {
    fontFamily: fontFamilies.display,
    fontSize: 19,
    fontWeight: '800',
    color: stitchColors.ink,
    textAlign: 'center',
  },
  popupBody: {
    fontFamily: fontFamilies.inter,
    fontSize: 14,
    lineHeight: 20,
    color: stitchColors.inkSoft,
    textAlign: 'center',
  },
  popupBullets: {
    alignSelf: 'stretch',
    backgroundColor: stitchColors.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    padding: 12,
    gap: 6,
  },
  popupBullet: {
    fontFamily: fontFamilies.interMedium,
    fontSize: 13,
    lineHeight: 18,
    color: stitchColors.ink,
  },
  popupNote: {
    fontFamily: fontFamilies.inter,
    fontSize: 12,
    lineHeight: 17,
    color: stitchColors.inkMuted,
    textAlign: 'center',
  },
  popupBtn: {
    alignSelf: 'stretch',
    backgroundColor: stitchColors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  popupBtnText: {
    fontFamily: fontFamilies.display,
    fontSize: 14.5,
    fontWeight: '700',
    color: stitchColors.white,
  },
});
