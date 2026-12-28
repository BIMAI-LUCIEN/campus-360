import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ArrowRight, Check } from 'lucide-react-native';

import { fetchCvBackground } from '../features/profile/cvBackgroundApi';
import { fontFamilies, stitchColors, stitchRadius } from '../theme/stitch';
import type { StageApplication, StageJob } from '../types';
import { APPLICATION_STATUS } from '../ui/screens/ApplicationsTimelineScreen';
import { prefetchSection } from '../features/prefetch';
import { CardsSkeleton } from '../ui/Skeleton';
import { OrbitProgress } from './OrbitProgress';
import { assignSectorPhotos } from '../features/stages/offerVisuals';
import { OfferCard } from './WebOffer';

type HoverState = { pressed: boolean; hovered?: boolean };

type Props = {
  firstName: string;
  studies: string;
  profileComplete: boolean;
  offersCount: number;
  offers: StageJob[];
  applications: StageApplication[];
  loading: boolean;
  onOpenOffer: (job: StageJob) => void;
  onStages: () => void;
  onApplications: () => void;
  onDocuments: () => void;
  onProfile: () => void;
};

/** Home of the web app on a computer: where the student stands, then the closest offers. */
export function WebHome({
  firstName, studies, profileComplete, offersCount, offers, applications, loading,
  onOpenOffer, onStages, onApplications, onDocuments, onProfile,
}: Props) {
  const { width } = useWindowDimensions();
  const narrow = width < 1240;
  const now = React.useMemo(() => new Date(), [offers]);
  // Two by two: an odd last one would leave a hole.
  const shown = offers.slice(0, offers.length > 1 ? Math.min(4, offers.length - (offers.length % 2)) : 1);
  const photos = React.useMemo(() => assignSectorPhotos(offers), [offers]);

  // Unknown until the server answers: the step then simply stays open.
  const [cvReady, setCvReady] = React.useState(false);
  React.useEffect(() => {
    let active = true;
    fetchCvBackground().then((res) => { if (active) setCvReady(Boolean(res?.saved)); }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  const steps = [
    { label: 'Compléter ton profil', done: profileComplete, open: onProfile },
    { label: 'Préparer ton CV', done: cvReady || applications.length > 0, open: onDocuments },
    { label: 'Envoyer ta première candidature', done: applications.length > 0, open: onStages },
  ];
  const nextStep = steps.find((step) => !step.done);

  return (
    <ScrollView style={styles.page} contentContainerStyle={[styles.content, narrow && styles.contentNarrow]}>
      <View style={styles.hero}>
        <View style={styles.heroText}>
          <Text style={styles.hello}>{firstName ? `Bonjour ${firstName}` : 'Bonjour'}</Text>
          <Text style={[styles.headline, narrow && styles.headlineNarrow]} role="heading" aria-level={1}>
            Ton <Text style={[styles.accent, narrow && styles.accentNarrow]}>premier</Text> stage commence ici.
          </Text>
          <Text style={styles.lead}>
            {offersCount > 0
              ? `${offersCount} offres ouvertes en ce moment, classées ${studies ? `pour ${studies}` : 'selon ton profil'}.`
              : 'Les offres sont classées selon ton profil.'}
          </Text>
          <View style={styles.heroActions}>
            <Pressable accessibilityRole="button" onHoverIn={() => prefetchSection('stages')} onPress={onStages} style={({ hovered }: HoverState) => [styles.primary, hovered && styles.primaryHovered]}>
              <Text style={styles.primaryText}>Voir les offres</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onHoverIn={() => prefetchSection('documents')} onPress={onDocuments} style={({ hovered }: HoverState) => [styles.secondary, hovered && styles.hovered]}>
              <Text style={styles.secondaryText}>Créer mon CV</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.journey}>
          <OrbitProgress done={steps.map((step) => step.done)} size={narrow ? 156 : 188} />
          <View style={styles.steps}>
            {steps.map((step) => {
              const isNext = step === nextStep;
              return (
                <Pressable
                  key={step.label}
                  accessibilityRole="button"
                  onPress={step.open}
                  style={({ hovered }: HoverState) => [styles.step, hovered && styles.hovered]}
                >
                  <View style={[styles.stepMark, step.done && styles.stepMarkDone, isNext && styles.stepMarkNext]}>
                    {step.done && <Check size={13} color={stitchColors.white} strokeWidth={3} />}
                  </View>
                  <Text style={[styles.stepText, step.done && styles.stepTextDone, isNext && styles.stepTextNext]}>{step.label}</Text>
                  {isNext && <ArrowRight size={16} color={stitchColors.primary} strokeWidth={2.2} />}
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      <View style={styles.columns}>
        <View style={styles.main}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle} role="heading" aria-level={2}>Les plus proches de ton profil</Text>
            <Pressable accessibilityRole="link" onPress={onStages}><Text style={styles.link}>Toutes les offres</Text></Pressable>
          </View>
          {loading && offers.length === 0 ? (
            <CardsSkeleton count={2} coverHeight={176} itemWidth={320} label="Chargement des offres" />
          ) : offers.length === 0 ? (
            <Text style={styles.empty}>Aucune offre pour l’instant. Les nouvelles arrivent chaque jour.</Text>
          ) : (
            <View style={styles.offers}>
              {shown.map((job) => (
                <View key={job.id} style={styles.offerCell}>
                  <OfferCard job={job} now={now} photo={photos.get(job.id)!} onSelect={onOpenOffer} />
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={[styles.side, narrow && styles.sideNarrow]}>
          <View style={styles.sectionHead}>
            <Text style={styles.sectionTitle} role="heading" aria-level={2}>Tes candidatures</Text>
          </View>
          {applications.length === 0 ? (
            <View style={styles.note}>
              <Text style={styles.noteText}>
                Rien d’envoyé pour l’instant. Ouvre une offre : ton CV et ta lettre sont adaptés avant l’envoi.
              </Text>
            </View>
          ) : (
            <>
              {applications.slice(0, 4).map((application) => (
                <Pressable key={application.id} accessibilityRole="button" onPress={onApplications} style={({ hovered }: HoverState) => [styles.application, hovered && styles.hovered]}>
                  <Text style={styles.applicationTitle} numberOfLines={1}>{application.job?.title || 'Offre'}</Text>
                  <Text style={styles.applicationMeta} numberOfLines={1}>
                    {[application.job?.company?.name, APPLICATION_STATUS[application.status]?.label].filter(Boolean).join(' · ')}
                  </Text>
                </Pressable>
              ))}
              <Pressable accessibilityRole="link" onPress={onApplications} style={styles.sideLink}><Text style={styles.link}>Suivre et relancer</Text></Pressable>
            </>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: stitchColors.paper },
  content: { width: '100%', maxWidth: 1240, alignSelf: 'center', paddingHorizontal: 56, paddingTop: 56, paddingBottom: 72 },
  contentNarrow: { paddingHorizontal: 36, paddingTop: 40 },
  hovered: { backgroundColor: stitchColors.paperDeep },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 56, marginBottom: 60 },
  heroText: { flex: 1, minWidth: 0 },
  hello: { fontFamily: fontFamilies.interMedium, fontSize: 17, color: stitchColors.inkMuted, marginBottom: 12 },
  headline: { fontFamily: fontFamilies.display, fontSize: 52, lineHeight: 59, color: stitchColors.ink, letterSpacing: -2 },
  headlineNarrow: { fontSize: 42, lineHeight: 49 },
  accent: { fontFamily: fontFamilies.accent, fontSize: 62, color: stitchColors.primary, letterSpacing: -1 },
  accentNarrow: { fontSize: 50 },
  lead: { fontFamily: fontFamilies.inter, fontSize: 16.5, lineHeight: 26, color: stitchColors.inkSoft, marginTop: 18, maxWidth: 460 },
  heroActions: { flexDirection: 'row', gap: 10, marginTop: 26 },
  primary: { height: 50, paddingHorizontal: 24, borderRadius: stitchRadius.sm, backgroundColor: stitchColors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryHovered: { backgroundColor: stitchColors.siennaDeep },
  primaryText: { fontFamily: fontFamilies.interSemi, fontSize: 15.5, color: stitchColors.white },
  secondary: { height: 50, paddingHorizontal: 20, borderRadius: stitchRadius.sm, borderWidth: 1, borderColor: stitchColors.outline, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: fontFamilies.interSemi, fontSize: 15.5, color: stitchColors.ink },
  journey: { width: 320, alignItems: 'center', gap: 20 },
  steps: { alignSelf: 'stretch', gap: 2 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 42, paddingHorizontal: 12, borderRadius: stitchRadius.sm },
  stepMark: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: stitchColors.outline, alignItems: 'center', justifyContent: 'center' },
  stepMarkDone: { backgroundColor: stitchColors.primary, borderColor: stitchColors.primary },
  stepMarkNext: { borderColor: stitchColors.primary },
  stepText: { flex: 1, fontFamily: fontFamilies.interMedium, fontSize: 14.5, color: stitchColors.inkMuted },
  stepTextDone: { color: stitchColors.inkMuted },
  stepTextNext: { fontFamily: fontFamilies.interSemi, color: stitchColors.ink },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: 56 },
  main: { flex: 1, minWidth: 0 },
  offers: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -10, paddingTop: 10 },
  offerCell: { width: '50%', padding: 10 },
  side: { width: 320 },
  sideNarrow: { width: 264 },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: stitchColors.glassBorder },
  sectionTitle: { fontFamily: fontFamilies.displaySemi, fontSize: 19, color: stitchColors.ink, letterSpacing: -0.4 },
  link: { fontFamily: fontFamilies.interSemi, fontSize: 14, color: stitchColors.primary },
  sideLink: { paddingTop: 14 },
  loading: { paddingVertical: 48 },
  empty: { fontFamily: fontFamilies.inter, fontSize: 15, lineHeight: 23, color: stitchColors.inkMuted, paddingVertical: 28 },
  note: { paddingVertical: 18 },
  noteText: { fontFamily: fontFamilies.inter, fontSize: 14.5, lineHeight: 23, color: stitchColors.inkMuted },
  application: { paddingVertical: 14, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: stitchColors.outlineVariant },
  applicationTitle: { fontFamily: fontFamilies.interSemi, fontSize: 14.5, color: stitchColors.ink },
  applicationMeta: { fontFamily: fontFamilies.inter, fontSize: 13, color: stitchColors.inkMuted, marginTop: 3 },
});
