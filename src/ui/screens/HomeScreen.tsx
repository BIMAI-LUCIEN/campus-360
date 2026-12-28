import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  BookOpen,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileText,
  MapPin,
  Sparkles,
  Star,
  ArrowRight,
  Zap,
} from 'lucide-react-native';

import { type StudentProfile } from '../../features/auth/betterAuth';
import { prefetchSection } from '../../features/prefetch';
import { ProgressiveImage } from '../ProgressiveImage';
import { CardsSkeleton, RowsSkeleton } from '../Skeleton';
import {
  fetchStageJobs,
  fetchStudentApplications,
  getStoredApplicationsAsync,
  isStageJobsCacheFresh,
  peekStageJobs,
  peekStudentApplications,
} from '../../features/stages/stagesApi';
import { AiApplyModal, type ApplicationProfilePatch } from '../../features/stages/AiApplyModal';
import {
  APPLY_LINK_LABEL,
  APPLY_LINK_NO_REFUND_NOTICE,
  APPLY_LINK_SHORT_LABEL,
  formatKitButtonLabel,
  isLinkApply,
  isOfferExpired,
} from '../../features/stages/applyTarget';
import { jobApplyPrice } from '../../features/stages/applyPrice';
import { useApplyOnSite } from '../../features/stages/useApplyOnSite';
import type { StageApplication, StageJob, Transaction } from '../../types';
import {
  stitchColors,
  stitchRadius,
  stitchSpacing,
  stitchTypography,
  stitchShadows,
  brandGradient,
  fontFamilies,
} from '../../theme/stitch';
import {
  CategoryGrid,
  type CategoryItem,
} from '../GlassComponents';
import { getRotatingJobBanner } from '../../features/stages/offerVisuals';
import { WebHome } from '../../web/WebHome';
import { useIsDesktopWeb } from '../../web/useWebLayout';
import { hasCustomFlyer } from '../AdaptiveOfferImage';
import { analyzeJobMatch } from '../../features/stages/aiMatchEngine';
import {
  fetchAiRankMatches,
  peekAiRankMatches,
  profileMatchSignature,
  type AiMatchResult,
} from '../../features/stages/aiMatchApi';

interface HomeScreenProps {
  studentProfile?: StudentProfile | null;
  studentName?: string;
  studentSkills?: string[];
  profileComplete: boolean;
  balance: number;
  iaCredits: number;
  transactions: Transaction[];
  onRecharge: () => void;
  onStages: () => void;
  onApplications: () => void;
  onDocuments: () => void;
  onResources: () => void;
  onProfile: () => void;
  onProfileSaved?: (patch: ApplicationProfilePatch) => void;
  /** Web on a computer: opens the offer in the Stages screen. */
  onOpenOffer?: (jobId: string) => void;
}

const HOME_CATEGORIES: CategoryItem[] = [
  { id: 'tech', label: 'Tech & Dév', icon: Briefcase, color: stitchColors.primary, bg: '#F5F3FF' },
  { id: 'finance', label: 'Finance & Audit', icon: BookOpen, color: '#2563EB', bg: '#EFF6FF' },
  { id: 'marketing', label: 'Marketing', icon: Sparkles, color: '#DB2777', bg: '#FDF2F8' },
  { id: 'btp', label: 'BTP & Génie', icon: Building2, color: stitchColors.warning, bg: '#FFFBEB' },
  { id: 'droit', label: 'Droit & RH', icon: FileText, color: stitchColors.primary, bg: '#EEF2FF' },
];

function HomeScreenBase({
  studentProfile,
  studentName,
  studentSkills = [],
  balance: _balance,
  iaCredits,
  onRecharge: _onRecharge,
  onStages,
  onApplications,
  onDocuments,
  onResources,
  onProfile,
  onProfileSaved,
  profileComplete,
  onOpenOffer,
}: HomeScreenProps) {
  const { width } = useWindowDimensions();
  const isCompact = width < 380;
  const isWide = width >= 720;
  const isDesktopWeb = useIsDesktopWeb();
  const carouselCardWidth = width < 500 ? Math.min(268, Math.max(222, Math.round(width * 0.68))) : 260;

  // Data already loaded in this session is shown at once when coming back to the tab.
  const [jobs, setJobs] = useState<StageJob[]>(
    () =>
      peekStageJobs({
        userSkills: studentSkills,
        studentProfile: {
          major: studentProfile?.faculty,
          educationLevel: studentProfile?.level,
          university: studentProfile?.university,
          skills: studentSkills,
        },
      }) ?? [],
  );
  // List of the last visit, until the server answers (or when there is no network).
  const [storedApps, setStoredApps] = useState<StageApplication[]>([]);
  const [_recentApp, setRecentApp] = useState<StageApplication | null>(() => peekStudentApplications()?.[0] ?? null);
  const [loading, setLoading] = useState(
    () =>
      peekStageJobs({
        userSkills: studentSkills,
        studentProfile: {
          major: studentProfile?.faculty,
          educationLevel: studentProfile?.level,
          university: studentProfile?.university,
          skills: studentSkills,
        },
      }) === null,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [applyingJob, setApplyingJob] = useState<StageJob | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | undefined>();
  const [failedFlyers, setFailedFlyers] = useState<Record<string, boolean>>({});
  const { openOnSite } = useApplyOnSite();

  // Same rule as the Stages screen: an offer without recipient is applied to on its website.
  const startApply = (job: StageJob) => {
    if (isLinkApply(job) && isOfferExpired(job)) {
      openOnSite(job);
      return;
    }
    setApplyingJob(job);
  };

  const effectiveSkills = useMemo(() => {
    if (studentSkills && studentSkills.length > 0) return studentSkills;
    if (studentProfile?.skills && studentProfile.skills.length > 0) return studentProfile.skills;
    return [];
  }, [studentSkills, studentProfile]);

  const matchProfile = useMemo(
    () => ({
      major: studentProfile?.faculty || '',
      educationLevel: studentProfile?.level || '',
      university: studentProfile?.university || '',
      skills: effectiveSkills,
    }),
    [studentProfile?.faculty, studentProfile?.level, studentProfile?.university, effectiveSkills],
  );
  const profileSig = profileMatchSignature(matchProfile);
  const [aiMatches, setAiMatches] = useState<Record<string, AiMatchResult>>(
    () => peekAiRankMatches(matchProfile) ?? {},
  );

  const loadData = useCallback(async (force = false) => {
    const queryParams = { userSkills: effectiveSkills, studentProfile: matchProfile };
    const cached = peekStageJobs(queryParams);
    const cachedApps = peekStudentApplications();
    if (cached) setJobs(cached);
    if (cachedApps && cachedApps.length > 0) setRecentApp(cachedApps[0]);
    setLoading(!cached);
    if (cachedApps === null) void getStoredApplicationsAsync().then(setStoredApps);

    if (!force && cached && isStageJobsCacheFresh(queryParams) && cachedApps !== null) {
      setRefreshing(false);
      return;
    }

    try {
      const [jobsRes, appsRes] = await Promise.allSettled([
        fetchStageJobs({ ...queryParams, force }),
        !force && cachedApps !== null ? Promise.resolve(cachedApps) : fetchStudentApplications(),
      ]);

      if (jobsRes.status === 'fulfilled') {
        setJobs(jobsRes.value);
      }
      if (appsRes.status === 'fulfilled' && appsRes.value.length > 0) {
        setRecentApp(appsRes.value[0]);
      }
    } catch {
      // Fallback géré par stagesApi
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [profileSig]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    let active = true;
    const cachedAi = peekAiRankMatches(matchProfile);
    if (cachedAi) {
      setAiMatches(cachedAi);
      return;
    }
    setAiMatches({});
    if (jobs.length === 0) return;
    void fetchAiRankMatches(matchProfile).then((next) => {
      if (active && Object.keys(next).length > 0) setAiMatches(next);
    });
    return () => { active = false; };
  }, [profileSig, jobs.length]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadData(true);
    void fetchAiRankMatches(matchProfile, true).then((next) => {
      if (Object.keys(next).length > 0) setAiMatches(next);
    });
  }, [loadData, profileSig]);

  // Real match score per offer (strict deterministic baseline + AI semantic calibration), best first.
  const recommendedJobs = useMemo(() => {
    if (!jobs || jobs.length === 0) return [];
    return jobs
      .map((job) => {
        const ai = aiMatches[job.id];
        if (ai) {
          return {
            ...job,
            matchScore: ai.score,
            matchHeadline: `${ai.verdict} (${ai.score}%)`,
            matchReasons: ai.reasons.length > 0 ? ai.reasons : job.matchReasons,
            matchingSkills: ai.matchedSkills.length > 0 ? ai.matchedSkills : job.matchingSkills,
            matchMissingSkills: ai.missingSkills,
            matchAdvice: ai.advice,
            matchSource: ai.source,
          };
        }
        if (typeof job.matchScore === 'number') {
          return job;
        }
        const det = analyzeJobMatch(job, matchProfile);
        return {
          ...job,
          matchScore: det.score,
          matchHeadline: det.headline,
          matchBadgeColor: det.badgeColor,
          matchReasons: det.matchedPoints,
          matchingSkills: det.keyStrengths,
          matchMissingSkills: det.missingSkills,
          matchAdvice: det.strategicAdvice,
          matchSource: det.source,
        };
      })
      .sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0))
      .slice(0, 6);
  }, [jobs, matchProfile, aiMatches]);
  const recoReason = studentProfile?.faculty
    ? `Classées selon ta filière : ${studentProfile.faculty}`
    : 'Classées selon ton profil et tes compétences';
  const matchTone = (score: number) =>
    score >= 80 ? stitchColors.emeraldDeep : score >= 60 ? stitchColors.primary : stitchColors.warning;

  const firstName = studentProfile?.name
    ? studentProfile.name.trim().split(' ')[0]
    : studentName
      ? studentName.trim().split(' ')[0]
      : '';
  // Only real profile data: nothing is shown until the profile is loaded or filled in.
  const studiesLine = [studentProfile?.university, studentProfile?.faculty].filter(Boolean).join(' • ');

  if (isDesktopWeb) {
    return (
      <WebHome
        firstName={firstName}
        studies={[studentProfile?.faculty, studentProfile?.level].filter(Boolean).join(', ')}
        profileComplete={profileComplete}
        offersCount={jobs.length}
        offers={recommendedJobs}
        applications={peekStudentApplications() ?? storedApps}
        loading={loading}
        onOpenOffer={(job) => onOpenOffer?.(job.id)}
        onStages={onStages}
        onApplications={onApplications}
        onDocuments={onDocuments}
        onProfile={onProfile}
      />
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[stitchColors.primary]}
            tintColor={stitchColors.primary}
          />
        }
      >
        {/* ── 1. Hero Banner Courbé Violet Royal ────────────────────────── */}
        <View style={styles.heroBannerWrap}>
          <LinearGradient
            colors={[stitchColors.primary, stitchColors.siennaDeep]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroBanner}
          >
            {/* Brand book: large orbit arcs, cut by the edge of the frame. */}
            <View pointerEvents="none" style={styles.heroOrbitLarge} />
            <View pointerEvents="none" style={styles.heroOrbitSmall} />
            <View style={styles.heroGreetingRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.heroGreetingText}>{firstName ? `Bonjour, ${firstName} 👋` : 'Bonjour 👋'}</Text>
                {studiesLine ? (
                  <Text style={styles.heroGreetingSub} numberOfLines={1}>
                    {studiesLine}
                  </Text>
                ) : null}
              </View>
              <View style={styles.heroMatchBadge}>
                <Sparkles size={12} color={stitchColors.soleilInk} />
                <Text style={styles.heroMatchText}>Étudiant</Text>
              </View>
            </View>

            <Text style={styles.heroCatchphrase}>
              Ton <Text style={styles.heroAccent}>premier</Text> stage commence ici.
            </Text>
          </LinearGradient>
        </View>

        {/* ── 2. Filières Circulaires (CategoryGrid) ───────────────────── */}
        <CategoryGrid
          categories={HOME_CATEGORIES}
          activeId={selectedCategory}
          onSelectCategory={(id) => {
            setSelectedCategory(id === selectedCategory ? undefined : id);
            onStages();
          }}
          title="Filières Populaires"
          seeAllLabel="Voir tout"
          onSeeAllPress={onStages}
          horizontal={true}
          style={styles.categorySection}
        />

        {/* ── 4. Raccourcis Outils (Mon CV, Cours PDF, Candidatures) ────── */}
        <View style={[styles.quickToolsGrid, isCompact && { gap: 8 }]}>
          <Pressable
            style={({ pressed }) => [styles.quickToolCard, isCompact && styles.quickToolCardCompact, pressed && { opacity: 0.85 }]}
            onPressIn={() => prefetchSection('documents')}
            onPress={onDocuments}
          >
            <View style={[styles.quickToolIcon, { backgroundColor: '#F5F3FF' }]}>
              <FileText size={18} color={stitchColors.primary} strokeWidth={2} />
            </View>
            <Text style={styles.quickToolLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>
              Mon CV Officiel
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.quickToolCard, isCompact && styles.quickToolCardCompact, pressed && { opacity: 0.85 }]}
            onPressIn={() => prefetchSection('resources')}
            onPress={onResources}
          >
            <View style={[styles.quickToolIcon, { backgroundColor: '#EFF6FF' }]}>
              <BookOpen size={18} color="#2563EB" strokeWidth={2} />
            </View>
            <Text style={styles.quickToolLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>
              Bibliothèque
            </Text>
          </Pressable>

          <Pressable
            style={({ pressed }) => [styles.quickToolCard, isCompact && styles.quickToolCardCompact, pressed && { opacity: 0.85 }]}
            onPressIn={() => prefetchSection('applications')}
            onPress={onApplications}
          >
            <View style={[styles.quickToolIcon, { backgroundColor: '#ECFDF5' }]}>
              <CheckCircle2 size={18} color={stitchColors.emeraldDeep} strokeWidth={2} />
            </View>
            <Text style={styles.quickToolLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>
              Candidatures
            </Text>
          </Pressable>
        </View>

        {/* ── 5. Carrousel « Recommandé pour toi » (score réel) ──────────── */}
        {(loading || recommendedJobs.length > 0) && (
          <View style={styles.carouselSection}>
            <View style={styles.recoHeader}>
              <View style={styles.recoTitleRow}>
                <LinearGradient
                  colors={brandGradient.colors}
                  start={brandGradient.horizontal.start}
                  end={brandGradient.horizontal.end}
                  style={styles.recoKickerPill}
                >
                  <Sparkles size={11} color={stitchColors.white} />
                  <Text style={styles.recoKickerText}>SÉLECTION IA</Text>
                </LinearGradient>
                <Pressable onPressIn={() => prefetchSection('stages')} onPress={onStages} hitSlop={8} style={styles.recoSeeAll}>
                  <Text style={styles.seeAllText}>Tout voir</Text>
                  <ChevronRight size={14} color={stitchColors.primary} />
                </Pressable>
              </View>
              <Text style={styles.recoTitle}>
                Recommandé <Text style={styles.recoAccent}>pour toi</Text>
              </Text>
              <Text style={styles.recoSubtitle} numberOfLines={1}>{recoReason}</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.carouselScroll}
            >
              {recommendedJobs.length === 0 && (
                <CardsSkeleton
                  count={2}
                  coverHeight={125}
                  bodyHeight={159}
                  itemWidth={carouselCardWidth}
                  style={{ flexWrap: 'nowrap' }}
                  label="Chargement des offres recommandées"
                />
              )}
              {recommendedJobs.map((job, index) => {
                const customFlyer = hasCustomFlyer(job) && !failedFlyers[job.id];
                const bannerUri = failedFlyers[job.id]
                  ? getRotatingJobBanner({ ...job, flyerUrl: undefined }, index)
                  : getRotatingJobBanner(job, index);
                return (
                <Pressable
                  key={job.id}
                  style={({ pressed }) => [styles.carouselCard, { width: carouselCardWidth }, pressed && { opacity: 0.94 }]}
                  onPress={() => startApply(job)}
                >
                  {customFlyer ? (
                    <>
                      <View style={styles.carouselFlyerHeader}>
                        <View style={styles.carouselFlyerHeaderRow}>
                          <View style={styles.carouselFlyerContractPill}>
                            <Text style={styles.carouselFlyerContractText} numberOfLines={1}>
                              {job.contractType || 'Stage'}
                            </Text>
                          </View>
                          {index === 0 && (
                            <View style={styles.carouselFlyerTopPick}>
                              <Text style={styles.carouselTopPickText}>★ Meilleur choix</Text>
                            </View>
                          )}
                        </View>
                        <View style={[styles.carouselFlyerMatchBadge, { backgroundColor: matchTone(job.matchScore ?? 0) }]}>
                          <Zap size={10} color={stitchColors.white} fill={stitchColors.white} />
                          <Text style={styles.carouselMatchText}>
                            {job.matchSource === 'ai' || job.matchSource === 'cache' ? 'IA · ' : ''}
                            {job.matchScore ?? 0}% de correspondance
                          </Text>
                        </View>
                      </View>
                      <View style={styles.carouselFlyerWrap}>
                        <ProgressiveImage
                          uri={bannerUri}
                          width={carouselCardWidth}
                          resizeMode="contain"
                          onError={() =>
                            setFailedFlyers((prev) => (prev[job.id] ? prev : { ...prev, [job.id]: true }))
                          }
                        />
                      </View>
                    </>
                  ) : (
                    <View style={styles.carouselImageWrap}>
                      <ProgressiveImage uri={bannerUri} width={carouselCardWidth} />
                      <LinearGradient
                        colors={['rgba(15, 23, 42, 0.1)', 'rgba(15, 23, 42, 0.82)']}
                        style={styles.carouselImageGradient}
                      />
                      <View style={styles.carouselBadgeTop}>
                        <Text style={styles.carouselBadgeTopText}>{job.contractType || 'Stage'}</Text>
                      </View>
                      {index === 0 && (
                        <View style={styles.carouselTopPick}>
                          <Text style={styles.carouselTopPickText}>★ Meilleur choix</Text>
                        </View>
                      )}
                      <View style={[styles.carouselMatchBadge, { backgroundColor: matchTone(job.matchScore ?? 0) }]}>
                        <Zap size={10} color={stitchColors.white} fill={stitchColors.white} />
                        <Text style={styles.carouselMatchText}>
                          {job.matchSource === 'ai' || job.matchSource === 'cache' ? 'IA · ' : ''}
                          {job.matchScore ?? 0}% de correspondance
                        </Text>
                      </View>
                    </View>
                  )}

                  <View style={styles.carouselBody}>
                    <Text style={styles.carouselTitle} numberOfLines={2}>
                      {job.title}
                    </Text>
                    <View style={styles.carouselCompanyRow}>
                      <Building2 size={12} color={stitchColors.inkMuted} />
                      <Text style={styles.carouselCompany} numberOfLines={1}>
                        {job.company?.name || 'Entreprise partenaire'}
                      </Text>
                      {job.company?.status === 'VERIFIED' && (
                        <CheckCircle2 size={12} color={stitchColors.emeraldDeep} />
                      )}
                    </View>
                    {job.location ? (
                      <View style={styles.carouselMetaRow}>
                        <View style={styles.carouselMetaItem}>
                          <MapPin size={11} color={stitchColors.inkMuted} />
                          <Text style={styles.carouselMetaText} numberOfLines={1}>
                            {job.location}
                          </Text>
                        </View>
                      </View>
                    ) : null}
                    <View style={styles.carouselFooter}>
                      <View style={{ flex: 1, paddingRight: 6 }}>
                        <Text style={styles.carouselStipendLabel}>Indemnité</Text>
                        <Text style={styles.carouselStipend} numberOfLines={1}>
                          {job.stipend || 'À préciser'}
                        </Text>
                      </View>
                      <View style={styles.carouselApplyBadge}>
                        <Text style={styles.carouselApplyText}>{isLinkApply(job) ? APPLY_LINK_SHORT_LABEL : '1-Clic'}</Text>
                        <ArrowRight size={11} color={stitchColors.primary} strokeWidth={2.5} />
                      </View>
                    </View>
                  </View>
                </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* ── 6. Feed des Meilleures Offres (Cartes Blanches Épurées) ───── */}
        <View style={styles.recommendedSection}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Toutes les opportunités</Text>
            <Pressable onPressIn={() => prefetchSection('stages')} onPress={onStages} hitSlop={8}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                <Text style={styles.seeAllText}>Voir tout</Text>
                <ChevronRight size={14} color={stitchColors.primary} />
              </View>
            </Pressable>
          </View>

          {loading ? (
            <RowsSkeleton count={3} label="Chargement des offres" />
          ) : recommendedJobs.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>Aucune offre disponible pour le moment.</Text>
            </View>
          ) : (
            <View style={[styles.jobsList, isWide && styles.jobsListWide]}>
              {recommendedJobs.map((job) => (
                <Pressable
                  key={job.id}
                  style={({ pressed }) => [styles.jobCard, isWide && styles.jobCardWide, pressed && { opacity: 0.92 }]}
                  onPress={() => startApply(job)}
                >
                  <View style={styles.jobCardHeader}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.jobTitle} numberOfLines={2}>
                        {job.title}
                      </Text>
                      <View style={styles.companyRow}>
                        <Text style={styles.companyName} numberOfLines={1}>
                          {job.company?.name || 'Entreprise partenaire'}
                        </Text>
                        {job.company?.status === 'VERIFIED' && (
                          <CheckCircle2 size={12} color={stitchColors.emeraldDeep} />
                        )}
                      </View>
                    </View>
                    <View style={styles.contractBadge}>
                      <Text style={styles.contractBadgeText}>{job.contractType || 'Stage'}</Text>
                    </View>
                  </View>

                  <View style={styles.metaRow}>
                    <View style={styles.metaItem}>
                      <MapPin size={12} color={stitchColors.inkMuted} />
                      <Text style={styles.metaText} numberOfLines={1}>{job.location || 'Lieu à préciser'}</Text>
                    </View>
                    <View style={styles.metaItem}>
                      <Clock size={12} color={stitchColors.inkMuted} />
                      <Text style={styles.metaText} numberOfLines={1}>{job.duration || 'Durée à préciser'}</Text>
                    </View>
                  </View>

                  <View style={[styles.jobCardFooter, isLinkApply(job) && styles.jobCardFooterStacked]}>
                    <Text style={[styles.stipendText, !isLinkApply(job) && styles.stipendTextInline]}>
                      {job.stipend || 'Indemnité de stage'}
                    </Text>
                    {isLinkApply(job) ? (
                      <View style={styles.homeLinkActionsCol}>
                        {!isOfferExpired(job) && (
                          <Pressable
                            style={({ pressed }) => [styles.applyBtn, styles.applyBtnFull, pressed && { opacity: 0.88 }]}
                            onPress={(e) => {
                              e.stopPropagation();
                              startApply(job);
                            }}
                          >
                            <Text style={styles.applyBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                              {formatKitButtonLabel(jobApplyPrice(job))}
                            </Text>
                          </Pressable>
                        )}
                        <Pressable
                          style={styles.homeDirectSiteBtn}
                          onPress={(e) => {
                            e.stopPropagation();
                            openOnSite(job);
                          }}
                        >
                          <Text style={styles.homeDirectSiteText}>{APPLY_LINK_LABEL}</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <Pressable
                        style={({ pressed }) => [styles.applyBtn, { flexShrink: 0 }, pressed && { opacity: 0.88 }]}
                        onPress={(e) => {
                          e.stopPropagation();
                          startApply(job);
                        }}
                      >
                        <Text style={styles.applyBtnText}>Postuler</Text>
                      </Pressable>
                    )}
                  </View>
                  {isLinkApply(job) && !isOfferExpired(job) && (
                    <Text style={styles.homeNoRefundText}>{APPLY_LINK_NO_REFUND_NOTICE}</Text>
                  )}
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* Espace bas pour laisser respirer au-dessus de la BottomNav */}
        <View style={{ height: 120 }} />
      </ScrollView>

      {/* ── Modale de Candidature 1-Clic ─────────────────────────────── */}
      {applyingJob && (
        <AiApplyModal
          visible={Boolean(applyingJob)}
          onClose={() => setApplyingJob(null)}
          job={applyingJob}
          studentProfile={{
            fullName: studentProfile?.name || studentName || 'Étudiant',
            email: studentProfile?.email || '',
            phoneWhatsapp: studentProfile?.whatsappPhone || studentProfile?.phone,
            university: studentProfile?.university,
            // Empty values (not placeholders) so missing data is asked before applying.
            major: studentProfile?.faculty || '',
            educationLevel: studentProfile?.level || '',
            skills: effectiveSkills,
            tokens: iaCredits,
          }}
          onProfileSaved={onProfileSaved}
          onApplicationComplete={() => {
            setApplyingJob(null);
            onApplications();
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: stitchColors.background, // #F8FAFC
  },
  scrollContent: {
    paddingTop: 0,
    width: '100%',
    maxWidth: 1040,
    alignSelf: 'center',
  },

  // 1. Hero Banner Courbé Violet
  heroBannerWrap: {
    marginBottom: 12,
  },
  heroBanner: {
    overflow: 'hidden',
    paddingHorizontal: stitchSpacing.containerMargin,
    paddingTop: 16,
    paddingBottom: 22,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroGreetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  heroGreetingText: {
    fontFamily: stitchTypography.displayHero.fontFamily,
    fontSize: 22,
    fontWeight: '700',
    color: stitchColors.white,
    letterSpacing: -0.4,
  },
  heroGreetingSub: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 12.5,
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: 2,
  },
  heroOrbitLarge: {
    position: 'absolute',
    width: 260,
    height: 260,
    borderRadius: 130,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    top: -120,
    right: -90,
  },
  heroOrbitSmall: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    bottom: -95,
    left: -40,
  },
  // Soleil pill, tilted -3° (brand book: one playful accent per screen).
  heroMatchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    transform: [{ rotate: '-3deg' }],
    backgroundColor: stitchColors.soleil,
    borderWidth: 1,
    borderColor: stitchColors.soleil,
    borderRadius: 20,
    paddingVertical: 4,
    paddingHorizontal: 9,
  },
  heroMatchText: {
    fontFamily: fontFamilies.interSemi,
    fontSize: 11,
    fontWeight: '600',
    color: stitchColors.ink,
  },
  heroCatchphrase: {
    fontFamily: fontFamilies.displaySemi,
    fontSize: 20,
    lineHeight: 28,
    color: stitchColors.white,
    fontWeight: '600',
    letterSpacing: -0.3,
    marginTop: 10,
  },
  heroAccent: {
    fontFamily: fontFamilies.accent,
    fontSize: 23,
    fontWeight: '400',
    color: stitchColors.white,
  },

  // 2. Catégories
  categorySection: {
    marginVertical: 4,
  },

  // 3. Raccourcis Outils
  quickToolsGrid: {
    flexDirection: 'row',
    paddingHorizontal: stitchSpacing.containerMargin,
    gap: 10,
    marginTop: 8,
    marginBottom: 20,
  },
  quickToolCard: {
    flex: 1,
    backgroundColor: stitchColors.white,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    borderRadius: stitchRadius.card,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...stitchShadows.card,
  },
  quickToolCardCompact: {
    paddingHorizontal: 4,
    paddingVertical: 10,
  },
  quickToolIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickToolLabel: {
    fontFamily: stitchTypography.labelMd.fontFamily,
    fontSize: 11,
    fontWeight: '600',
    color: stitchColors.ink,
    textAlign: 'center',
  },

  // 4. Carrousel « Recommandé pour toi »
  carouselSection: {
    marginBottom: 24,
  },
  recoHeader: {
    paddingHorizontal: stitchSpacing.containerMargin,
    marginBottom: 14,
    gap: 8,
  },
  recoKickerPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  recoKickerText: {
    fontFamily: stitchTypography.labelMd.fontFamily,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: stitchColors.white,
  },
  recoTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  recoTitle: {
    fontFamily: stitchTypography.displayHero.fontFamily,
    fontSize: 22,
    fontWeight: '700',
    color: stitchColors.ink,
    letterSpacing: -0.6,
  },
  recoAccent: {
    fontFamily: fontFamilies.accent,
    fontSize: 25,
    fontWeight: '400',
    letterSpacing: 0,
    color: stitchColors.sienna,
  },
  recoSubtitle: {
    marginTop: -4,
    fontSize: 12.5,
    color: stitchColors.inkMuted,
  },
  recoSeeAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: stitchColors.primaryContainer,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  carouselTopPick: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: stitchColors.white,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  carouselTopPickText: {
    fontSize: 10,
    fontWeight: '800',
    color: stitchColors.primary,
  },
  sparklePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  sparklePillText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: stitchColors.primary,
  },
  carouselScroll: {
    paddingHorizontal: stitchSpacing.containerMargin,
    gap: 14,
  },
  carouselCard: {
    width: 250,
    backgroundColor: stitchColors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    overflow: 'hidden',
    ...stitchShadows.card,
  },
  carouselImageWrap: {
    width: '100%',
    height: 125,
    backgroundColor: stitchColors.glassBorder,
    position: 'relative',
  },
  carouselFlyerHeader: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    backgroundColor: stitchColors.white,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.paperSoft,
    gap: 6,
  },
  carouselFlyerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  carouselFlyerContractPill: {
    backgroundColor: stitchColors.paperSoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 1,
  },
  carouselFlyerContractText: {
    fontSize: 10,
    fontWeight: '700',
    color: stitchColors.ink,
  },
  carouselFlyerTopPick: {
    backgroundColor: stitchColors.primaryContainer,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  carouselFlyerMatchBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  carouselFlyerWrap: {
    width: '100%',
    height: 168,
    backgroundColor: stitchColors.paperSoft,
    padding: 4,
  },
  carouselImage: {
    width: '100%',
    height: '100%',
  },
  carouselImageGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    top: 0,
  },
  carouselBadgeTop: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  carouselBadgeTopText: {
    fontSize: 10,
    fontWeight: '700',
    color: stitchColors.white,
    letterSpacing: 0.2,
  },
  carouselMatchBadge: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: stitchColors.primary,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    shadowColor: stitchColors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 3,
  },
  carouselMatchText: {
    fontSize: 10,
    fontWeight: '700',
    color: stitchColors.white,
  },
  carouselBody: {
    padding: 14,
  },
  carouselTitle: {
    fontFamily: stitchTypography.displayHero.fontFamily,
    fontSize: 14,
    fontWeight: '700',
    color: stitchColors.ink,
    letterSpacing: -0.2,
    lineHeight: 18,
    minHeight: 36,
  },
  carouselCompanyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
  },
  carouselCompany: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 12,
    fontWeight: '500',
    color: stitchColors.inkMuted,
    flexShrink: 1,
  },
  carouselMetaRow: {
    marginTop: 8,
    marginBottom: 10,
  },
  carouselMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  carouselMetaText: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 11.5,
    color: stitchColors.inkMuted,
  },
  carouselFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: stitchColors.paperSoft,
  },
  carouselStipendLabel: {
    fontSize: 9.5,
    fontWeight: '500',
    color: stitchColors.inkSubtle,
    marginBottom: 1,
  },
  carouselStipend: {
    fontFamily: stitchTypography.labelMd.fontFamily,
    fontSize: 12.5,
    fontWeight: '800',
    color: stitchColors.emeraldDeep,
  },
  carouselApplyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.18)',
  },
  carouselApplyText: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchColors.primary,
  },

  // 5. Section Offres Recommandées (Feed vertical)
  recommendedSection: {
    paddingHorizontal: stitchSpacing.containerMargin,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    fontFamily: stitchTypography.displayHero.fontFamily,
    fontSize: 17,
    fontWeight: '700',
    color: stitchColors.ink,
    letterSpacing: -0.3,
  },
  seeAllText: {
    fontFamily: stitchTypography.labelMd.fontFamily,
    fontSize: 12,
    fontWeight: '600',
    color: stitchColors.primary,
  },

  // Feed Jobs List & Cards
  jobsList: {
    gap: 12,
  },
  jobsListWide: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  jobCard: {
    backgroundColor: stitchColors.white,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    borderRadius: 18,
    padding: 16,
    ...stitchShadows.card,
  },
  jobCardWide: {
    width: '48.8%',
  },
  jobCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  jobTitle: {
    fontFamily: stitchTypography.displayHero.fontFamily,
    fontSize: 15,
    fontWeight: '700',
    color: stitchColors.ink,
    letterSpacing: -0.2,
  },
  companyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  companyName: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 12,
    color: stitchColors.inkMuted,
  },
  contractBadge: {
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    borderWidth: 0.5,
    borderColor: 'rgba(124, 58, 237, 0.2)',
    borderRadius: 6,
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  contractBadgeText: {
    fontFamily: stitchTypography.labelMd.fontFamily,
    fontSize: 11,
    fontWeight: '600',
    color: stitchColors.primary,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    rowGap: 6,
    columnGap: 14,
    marginBottom: 12,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  metaText: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 11.5,
    color: stitchColors.inkMuted,
    flexShrink: 1,
  },
  jobCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: stitchColors.paperSoft,
  },
  jobCardFooterStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
  },
  stipendText: {
    fontFamily: stitchTypography.labelMd.fontFamily,
    fontSize: 13,
    fontWeight: '700',
    color: stitchColors.emeraldDeep,
  },
  stipendTextInline: {
    flex: 1,
    flexShrink: 1,
  },
  applyBtn: {
    backgroundColor: stitchColors.primary,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnFull: {
    width: '100%',
  },
  applyBtnText: {
    fontFamily: stitchTypography.labelMd.fontFamily,
    fontSize: 12.5,
    fontWeight: '700',
    color: stitchColors.white,
    textAlign: 'center',
  },
  homeLinkActionsCol: {
    alignItems: 'center',
    gap: 6,
    width: '100%',
  },
  homeDirectSiteBtn: {
    paddingVertical: 3,
    paddingHorizontal: 4,
  },
  homeDirectSiteText: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 11,
    fontWeight: '700',
    color: stitchColors.primary,
    textDecorationLine: 'underline',
  },
  homeNoRefundText: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 10.5,
    color: stitchColors.inkMuted,
    marginTop: 6,
    lineHeight: 14,
  },

  // États chargement & vide
  loadingWrap: {
    paddingVertical: 32,
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 12,
    color: stitchColors.inkMuted,
  },
  emptyWrap: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyText: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 12.5,
    color: stitchColors.inkMuted,
  },
});

export const HomeScreen = React.memo(HomeScreenBase);
