import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  FlatList,
  Pressable,
  TextInput,
  RefreshControl,
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Linking,
  Share,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  MapPin,
  Clock,
  Coins,
  Building2,
  CheckCircle2,
  X,
  Briefcase,
  ChevronLeft,
  Share2,
  Heart,
  Sparkles,
  MessageCircle,
  Mail,
  Compass,
  Star,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  ExternalLink,
  ChevronRight,
  ImagePlus,
  Search,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import type { StageJob } from '../../types';
import { fetchStageJobs, isStageJobsCacheFresh, peekStageJobs } from '../../features/stages/stagesApi';
import { AiApplyModal, type ApplicationProfilePatch } from '../../features/stages/AiApplyModal';
import { ExternalOfferModal } from '../../features/stages/ExternalOfferModal';
import { analyzeJobMatch, isSkillCoveredByStudent } from '../../features/stages/aiMatchEngine';
import {
  fetchAiDetailMatch,
  fetchAiRankMatches,
  mergeAiMatchIntoJobs,
  peekAiDetailMatch,
  peekAiRankMatches,
  profileMatchSignature,
  type AiMatchResult,
} from '../../features/stages/aiMatchApi';
import { cleanPhoneNumber } from '../../features/whatsapp/whatsappService';
import { SearchFilterBar } from '../GlassComponents';
import { AdaptiveOfferImage, hasCustomFlyer } from '../AdaptiveOfferImage';
import {
  fontFamilies,
  stitchColors,
  stitchRadius,
  stitchShadows,
} from '../../theme/stitch';
import { companyEmail, companyWhatsapp, CONTACT_UNAVAILABLE } from '../../features/stages/contactTargets';
import { OfferHead, OfferRow } from '../../web/WebOffer';
import { SIDEBAR_WIDTH } from '../../web/WebDesktopShell';
import { formatAddedAgo } from '../../features/stages/addedAt';
import {
  APPLY_LINK_LABEL,
  APPLY_LINK_NOTICE,
  APPLY_LINK_TRACK_LABEL,
  isLinkApply,
} from '../../features/stages/applyTarget';
import { useApplyOnSite } from '../../features/stages/useApplyOnSite';
import { applyPriceLine, jobApplyPrice } from '../../features/stages/applyPrice';
import {
  APPLY_LINK_NO_REFUND_NOTICE,
  formatKitButtonLabel,
  isOfferExpired,
} from '../../features/stages/applyTarget';
import { AppAlert } from '../AppAlert';

interface StagesScreenProps {
  studentProfile: {
    fullName: string;
    email: string;
    phoneWhatsapp?: string;
    major: string;
    educationLevel: string;
    university?: string;
    skills: string[];
    portfolioUrl?: string;
    tokens?: number;
  };
  onSelectJob?: (job: StageJob) => void;
  onOpenWallet?: () => void;
  onProfileSaved?: (patch: ApplicationProfilePatch) => void;
  /** Offer to open as soon as the list has it (tap on a « nouveau stage » notification). */
  focusJobId?: string | null;
  onFocusHandled?: () => void;
}

export const BANNER_POOLS: Record<string, string[]> = {
  tech: [
    'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=900&auto=format&fit=crop&q=80',
  ],
  finance: [
    'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?w=900&auto=format&fit=crop&q=80',
  ],
  btp: [
    'https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1541888946425-d0fbb18086f6?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1581094794329-c8112a89af12?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=900&auto=format&fit=crop&q=80',
  ],
  marketing: [
    'https://images.unsplash.com/photo-1611162617474-5b21e879e113?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1511578314322-379afb476865?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1557804506-669a67965ba0?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?w=900&auto=format&fit=crop&q=80',
  ],
  logistique: [
    'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1494412574643-ff11b0a5c1c3?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1587293852726-70cdb56c2866?w=900&auto=format&fit=crop&q=80',
  ],
  sante: [
    'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1532938911079-1b06ac7ceec7?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?w=900&auto=format&fit=crop&q=80',
  ],
  droit: [
    'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1450133064473-71024230f91b?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1479142506502-19b3a3b7ff33?w=900&auto=format&fit=crop&q=80',
  ],
  admin: [
    'https://images.unsplash.com/photo-1521737604893-d14cc237f11d?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1497366216548-37526070297c?w=900&auto=format&fit=crop&q=80',
  ],
  default: [
    'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1531482615713-2afd69097998?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=900&auto=format&fit=crop&q=80',
  ],
};

export function getRotatingJobBanner(job: StageJob, index: number = 0): string {
  if (job.flyerUrl && !job.flyerUrl.includes('placeholder')) {
    return job.flyerUrl;
  }

  const text = `${job.company?.industry || ''} ${job.title || ''} ${job.description || ''}`.toLowerCase();
  let poolKey = 'default';
  if (/tech|développ|dev|informatique|software|web|mobile|télécom|cloud|réseau|cyber/.test(text)) {
    poolKey = 'tech';
  } else if (/financ|banque|audit|compta|cobac|cemac|bourse|trésor/.test(text)) {
    poolKey = 'finance';
  } else if (/btp|génie civil|bâtiment|travaux publics|architect|construction/.test(text)) {
    poolKey = 'btp';
  } else if (/market|com|vente|commercial|publicité|brand|événement|cosmét/.test(text)) {
    poolKey = 'marketing';
  } else if (/logist|transit|supply chain|douan|port|fret|stock/.test(text)) {
    poolKey = 'logistique';
  } else if (/santé|pharmac|médic|biolog|biochim|biomédic|laboratoire/.test(text)) {
    poolKey = 'sante';
  } else if (/droit|jurid|contentieux|légal|avocat|ohada/.test(text)) {
    poolKey = 'droit';
  } else if (/admin|secrétariat|gestion|organisation|service/.test(text)) {
    poolKey = 'admin';
  }

  const pool = BANNER_POOLS[poolKey] || BANNER_POOLS.default;
  let charSum = 0;
  for (let i = 0; i < job.id.length; i++) {
    charSum += job.id.charCodeAt(i) * (i + 1);
  }
  const chosenIndex = (charSum + index) % pool.length;
  return pool[chosenIndex];
}

export function getWorkspacePhotos(job: StageJob): string[] {
  if (job.workspacePhotos && job.workspacePhotos.length > 0) {
    return job.workspacePhotos;
  }
  const text = `${job.company?.industry || ''} ${job.title || ''} ${job.description || ''}`.toLowerCase();
  let poolKey = 'default';
  if (/tech|développ|dev|informatique|software|web|mobile|télécom|cloud|réseau|cyber/.test(text)) {
    poolKey = 'tech';
  } else if (/financ|banque|audit|compta|cobac|cemac|bourse|trésor/.test(text)) {
    poolKey = 'finance';
  } else if (/btp|génie civil|bâtiment|travaux publics|architect|construction/.test(text)) {
    poolKey = 'btp';
  } else if (/market|com|vente|commercial|publicité|brand|événement|cosmét/.test(text)) {
    poolKey = 'marketing';
  } else if (/logist|transit|supply chain|douan|port|fret|stock/.test(text)) {
    poolKey = 'logistique';
  } else if (/santé|pharmac|médic|biolog|biochim|biomédic|laboratoire/.test(text)) {
    poolKey = 'sante';
  } else if (/droit|jurid|contentieux|légal|avocat|ohada/.test(text)) {
    poolKey = 'droit';
  } else if (/admin|secrétariat|gestion|organisation|service/.test(text)) {
    poolKey = 'admin';
  }

  const pool = BANNER_POOLS[poolKey] || BANNER_POOLS.default;
  return pool.slice(0, 5);
}

function getSectorFallbackBanner(job: StageJob, index: number = 0): string {
  return getRotatingJobBanner({ ...job, flyerUrl: undefined }, index);
}

const SECTORS = [
  'Tous',
  'Tech & IA',
  'Finance & Audit',
  'Design UI/UX',
  'BTP & Génie Civil',
  'Marketing & Com',
  'Logistique',
  'Droit',
  'Santé',
];

// Stage / emploi split comes from the scraping pipeline classification (stage_jobs.kind).
const KIND_FILTERS: { label: string; value: 'Tous' | 'stage' | 'emploi' }[] = [
  { label: 'Tout', value: 'Tous' },
  { label: 'Stages', value: 'stage' },
  { label: 'Emplois', value: 'emploi' },
];

interface StageJobCardProps {
  job: StageJob;
  index: number;
  listNow: Date;
  isWide: boolean;
  cardWidth: number;
  onSelect: (job: StageJob) => void;
  onApply: (job: StageJob) => void;
  onOpenOnSite: (job: StageJob) => void;
}

const StageJobCard = React.memo(function StageJobCard({
  job,
  index,
  listNow,
  isWide,
  cardWidth,
  onSelect,
  onApply,
  onOpenOnSite,
}: StageJobCardProps) {
  const matchScore = job.matchScore || 0;
  const companyInitials = job.company?.name
    ? job.company.name.slice(0, 2).toUpperCase()
    : 'CP';
  const customFlyer = hasCustomFlyer(job);
  const cardBannerUri = getRotatingJobBanner(job, index);
  const fallbackBannerUri = customFlyer ? getSectorFallbackBanner(job, index) : cardBannerUri;
  const addedLabel = formatAddedAgo(job.createdAt, listNow);
  const linkOffer = isLinkApply(job);

  return (
    <Pressable
      testID={`card-job-${job.id}`}
      style={[styles.jobCard, isWide && styles.jobCardWide]}
      onPress={() => onSelect(job)}
    >
      {/* 1. Offer visual: real DB flyers render full & uncropped above a clean header; fallback photos stay compact cover */}
      {customFlyer ? (
        <>
          <View style={styles.cardFlyerBadgeHeader}>
            <View style={styles.floatingContractBadge}>
              <Text style={styles.floatingContractText}>{job.kind === 'emploi' ? 'Emploi' : job.contractType || 'Stage'}</Text>
            </View>

            <View style={styles.floatingMatchBadge}>
              <Star size={11} color={stitchColors.emeraldTone} fill={stitchColors.emeraldTone} />
              <Text style={styles.floatingMatchText}>
                {job.matchSource === 'ai' || job.matchSource === 'cache' ? 'IA · ' : ''}
                {matchScore}% Match
              </Text>
            </View>
          </View>
          <AdaptiveOfferImage
            uri={cardBannerUri}
            fallbackUri={fallbackBannerUri}
            width={cardWidth}
            defaultAspectRatio={0.9}
            minAspectRatio={0.6}
            maxAspectRatio={2.4}
            maxHeight={isWide ? 360 : 480}
            fallbackHeight={155}
            style={styles.cardFlyerImageWrap}
            accessibilityLabel={`Affiche de l'offre ${job.title}`}
          />
        </>
      ) : (
        <View style={styles.cardHeroImageContainer}>
          <Image source={{ uri: cardBannerUri }} style={styles.cardHeroImage} resizeMode="cover" />
          <LinearGradient
            colors={['rgba(15, 23, 42, 0.45)', 'rgba(15, 23, 42, 0.05)', 'rgba(15, 23, 42, 0.20)']}
            style={styles.cardHeroOverlay}
          />

          {/* Contract Badge on Left, AI Match Badge on Right */}
          <View style={styles.floatingBadgesRow}>
            <View style={styles.floatingContractBadge}>
              <Text style={styles.floatingContractText}>{job.kind === 'emploi' ? 'Emploi' : job.contractType || 'Stage'}</Text>
            </View>

            <View style={styles.floatingMatchBadge}>
              <Star size={11} color={stitchColors.emeraldTone} fill={stitchColors.emeraldTone} />
              <Text style={styles.floatingMatchText}>
                {job.matchSource === 'ai' || job.matchSource === 'cache' ? 'IA · ' : ''}
                {matchScore}% Match
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* 2. Card Content Body */}
      <View style={styles.cardBody}>
        {/* Company Info Row */}
        <View style={styles.companyRow}>
          <View style={styles.companyAvatarBox}>
            {job.company?.logoUrl ? (
              <Image source={{ uri: job.company.logoUrl }} style={styles.companyLogoImg} resizeMode="cover" />
            ) : (
              <Text style={styles.companyInitialsText}>{companyInitials}</Text>
            )}
          </View>
          <View style={{ flex: 1, paddingRight: 6 }}>
            <View style={styles.companyNameRow}>
              <Text style={styles.cardCompanyName} numberOfLines={1}>
                {job.company?.name}
              </Text>
              {job.company?.status === 'VERIFIED' && (
                <CheckCircle2 size={13} color={stitchColors.emeraldTone} />
              )}
            </View>
            <Text style={styles.companyIndustry} numberOfLines={1}>
              {job.company?.industry || 'Entreprise'}
            </Text>
          </View>
        </View>

        {/* Job Title */}
        <Text style={styles.cardJobTitle} numberOfLines={2}>
          {job.title}
        </Text>

        {/* Location & Duration & Meta */}
        <View style={styles.metaRow}>
          <MapPin size={12} color={stitchColors.inkMuted} style={{ marginRight: 4 }} />
          <Text style={styles.metaText} numberOfLines={1}>
            {[job.location, job.duration].filter(Boolean).join(' · ') || 'Lieu et durée à préciser'}
          </Text>
        </View>
        {addedLabel ? (
          <View style={styles.metaRow}>
            <Clock size={12} color={stitchColors.inkMuted} style={{ marginRight: 4 }} />
            <Text style={styles.metaText} accessibilityLabel={addedLabel}>
              {addedLabel}
            </Text>
          </View>
        ) : null}

        {/* Skills Outline Tags */}
        <View style={styles.skillsRow}>
          {job.requirements.slice(0, 3).map((skill, sIdx) => (
            <View key={sIdx} style={styles.skillTag}>
              <Text style={styles.skillTagText} numberOfLines={1}>{skill}</Text>
            </View>
          ))}
          {job.requirements.length > 3 && (
            <View style={styles.skillTag}>
              <Text style={styles.skillTagText}>+{job.requirements.length - 3}</Text>
            </View>
          )}
        </View>

        {/* Divider */}
        <View style={styles.cardDivider} />

        {/* Bottom Row: Stipend & Direct CTA (stacked for LINK offers so stipend never crushes) */}
        <View style={[styles.cardBottomRow, linkOffer && styles.cardBottomRowStacked]}>
          <View style={[styles.stipendCol, !linkOffer && styles.stipendColInline]}>
            <Text style={styles.stipendLabel}>Indemnité mensuelle</Text>
            <Text style={styles.stipendAmount}>
              {job.stipend ? job.stipend.replace(/\(.*\)/, '').trim() : 'Rémunération non précisée'}
            </Text>
            <Text style={styles.applyPriceText} testID={`apply-price-${job.id}`}>
              {applyPriceLine(job, linkOffer)}
            </Text>
          </View>

          {linkOffer ? (
            <View style={styles.linkActionsCol}>
              {!isOfferExpired(job) && (
                <Pressable
                  testID={`btn-postuler-${job.id}`}
                  style={[styles.applyBtn, styles.applyBtnFull]}
                  onPress={(e) => {
                    if (e && typeof e.stopPropagation === 'function') {
                      e.stopPropagation();
                    }
                    onApply(job);
                  }}
                >
                  <Sparkles size={13} color={stitchColors.white} />
                  <Text style={styles.applyBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                    {formatKitButtonLabel(jobApplyPrice(job))}
                  </Text>
                </Pressable>
              )}
              <Pressable
                testID={`btn-site-direct-${job.id}`}
                style={styles.directSiteLinkBtn}
                onPress={(e) => {
                  if (e && typeof e.stopPropagation === 'function') {
                    e.stopPropagation();
                  }
                  onOpenOnSite(job);
                }}
              >
                <ExternalLink size={12} color={stitchColors.primary} />
                <Text style={styles.directSiteLinkText}>{APPLY_LINK_LABEL}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              testID={`btn-postuler-${job.id}`}
              style={[styles.applyBtn, { flexShrink: 0 }]}
              onPress={(e) => {
                if (e && typeof e.stopPropagation === 'function') {
                  e.stopPropagation();
                }
                onApply(job);
              }}
            >
              <Sparkles size={13} color={stitchColors.white} />
              <Text style={styles.applyBtnText}>Postuler</Text>
            </Pressable>
          )}
        </View>
        {linkOffer && !isOfferExpired(job) && (
          <Text style={styles.noRefundHintText} testID={`kit-no-refund-${job.id}`}>
            {APPLY_LINK_NO_REFUND_NOTICE}
          </Text>
        )}
      </View>
    </Pressable>
  );
});

function StagesScreenBase({
  studentProfile,
  onSelectJob,
  onOpenWallet,
  onProfileSaved,
  focusJobId,
  onFocusHandled,
}: StagesScreenProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isDesktopWeb = Platform.OS === 'web' && width >= 1024;
  const isWide = !isDesktopWeb && width >= 760;
  const isCompact = width < 380;
  const cardWidth = isDesktopWeb
    ? 380
    : isWide
      ? Math.floor((Math.min(width, 1040) - 48) / 2)
      : Math.max(240, Math.min(width, 1040) - 32);
  const heroHeight = isDesktopWeb ? 240 : Math.min(320, Math.max(220, Math.round(height * 0.30)));
  const detailHeroWidth = isDesktopWeb
    ? Math.min(Math.max(320, width - SIDEBAR_WIDTH - 420 - 96), 460)
    : Math.min(width, 680);
  const detailMaxFlyerHeight = isDesktopWeb ? 480 : Math.round(Math.max(height * 0.85, 680));

  // Offers already loaded in this session are shown at once; the network only refreshes them.
  const [jobs, setJobs] = useState<StageJob[]>(
    () => peekStageJobs({ userSkills: studentProfile.skills, studentProfile }) ?? [],
  );
  const [loading, setLoading] = useState(
    () => peekStageJobs({ userSkills: studentProfile.skills, studentProfile }) === null,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSector, setActiveSector] = useState('Tous');
  const [activeKind, setActiveKind] = useState<'Tous' | 'stage' | 'emploi'>('Tous');
  const [applyingJob, setApplyingJob] = useState<StageJob | null>(null);
  const [showExternalOffer, setShowExternalOffer] = useState(false);
  const [selectedDetailJob, setSelectedDetailJob] = useState<StageJob | null>(null);
  const [showTopThreeOnly, setShowTopThreeOnly] = useState(false);
  const [activeDetailTab, setActiveDetailTab] = useState<'about' | 'company' | 'aiAdvice'>('about');
  const [isDescExpanded, setIsDescExpanded] = useState(false);
  const [favorites, setFavorites] = useState<Record<string, boolean>>({});
  const [selectedPreviewPhoto, setSelectedPreviewPhoto] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  // The server is only asked once the student stops typing.
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // The parent rebuilds arrays/objects on render: depend on a stable profile signature.
  const skillsKey = (studentProfile.skills ?? []).join('|');
  const matchProfile = useMemo(
    () => ({
      major: studentProfile.major,
      educationLevel: studentProfile.educationLevel,
      university: studentProfile.university,
      skills: studentProfile.skills,
    }),
    [studentProfile.major, studentProfile.educationLevel, studentProfile.university, skillsKey],
  );
  const profileSig = profileMatchSignature(matchProfile);
  const [aiRankMatches, setAiRankMatches] = useState<Record<string, AiMatchResult>>(
    () => peekAiRankMatches(matchProfile) ?? {},
  );
  const [detailAiMatch, setDetailAiMatch] = useState<AiMatchResult | null>(null);
  const [detailAiLoading, setDetailAiLoading] = useState(false);
  const { openOnSite, trackOnSite } = useApplyOnSite();
  const requestId = React.useRef(0);

  const loadData = async (force = false) => {
    const params = {
      query: debouncedQuery,
      sector: activeSector,
      kind: activeKind,
      userSkills: studentProfile.skills,
      studentProfile: matchProfile,
    };
    const cached = peekStageJobs(params);
    if (cached) {
      setJobs(cached);
      setLoading(false);
      setLoadError(null);
      if (!force && isStageJobsCacheFresh(params)) {
        setRefreshing(false);
        return;
      }
    }
    const current = ++requestId.current;
    setLoadError(null);
    try {
      const data = await fetchStageJobs({ ...params, force });
      if (current !== requestId.current) return;
      setJobs(data);
    } catch (e) {
      if (current !== requestId.current) return;
      console.warn('[StagesScreen] loading jobs failed:', e);
      // Keep the offers already on screen; only an empty list shows the error.
      if (!cached) {
        setJobs([]);
        setLoadError(e instanceof Error ? e.message : 'Offres indisponibles pour le moment.');
      }
    } finally {
      if (current === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, [debouncedQuery, activeSector, activeKind, profileSig]);

  useEffect(() => {
    let active = true;
    const cached = peekAiRankMatches(matchProfile);
    if (cached) {
      setAiRankMatches(cached);
      return;
    }
    setAiRankMatches({});
    if (jobs.length === 0) return;
    void fetchAiRankMatches(matchProfile).then((next) => {
      if (active && Object.keys(next).length > 0) setAiRankMatches(next);
    });
    return () => { active = false; };
  }, [profileSig, jobs.length]);

  const mergedJobs = useMemo(
    () => mergeAiMatchIntoJobs(jobs, aiRankMatches),
    [jobs, aiRankMatches],
  );

  const displayedJobs = useMemo(() => {
    if (showTopThreeOnly) {
      return [...mergedJobs].sort((a, b) => (b.matchScore || 0) - (a.matchScore || 0)).slice(0, 3);
    }
    return mergedJobs;
  }, [mergedJobs, showTopThreeOnly]);

  // On desktop web, keep the first matching offer open in the right pane automatically.
  const activeDetailJob = isDesktopWeb
    ? (selectedDetailJob && displayedJobs.some((j) => j.id === selectedDetailJob.id)
        ? selectedDetailJob
        : selectedDetailJob ?? displayedJobs[0] ?? null)
    : selectedDetailJob;

  useEffect(() => {
    let active = true;
    if (!activeDetailJob) {
      setDetailAiMatch(null);
      setDetailAiLoading(false);
      return;
    }
    const cached = peekAiDetailMatch(activeDetailJob.id, matchProfile);
    if (cached) {
      setDetailAiMatch(cached);
      setDetailAiLoading(false);
      return;
    }
    setDetailAiMatch(null);
    setDetailAiLoading(true);
    void fetchAiDetailMatch(activeDetailJob.id, matchProfile).then((next) => {
      if (!active) return;
      if (next) setDetailAiMatch(next);
      setDetailAiLoading(false);
    });
    return () => { active = false; };
  }, [activeDetailJob?.id, profileSig]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData(true);
    void fetchAiRankMatches(matchProfile, true).then((next) => {
      if (Object.keys(next).length > 0) setAiRankMatches(next);
    });
  };

  const toggleFavorite = (jobId: string) => {
    setFavorites((prev) => ({
      ...prev,
      [jobId]: !prev[jobId],
    }));
  };

  const handleShareJob = async (job?: StageJob | null) => {
    if (!job) return;
    try {
      await Share.share({
        title: job.title,
        message: `Découvre cette offre de stage sur Campus 360 : "${job.title}" chez ${job.company?.name || 'Entreprise'}.\nPostule en 1 clic : https://campus360.app/stages/${job.id}`,
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpenDirections = (address?: string) => {
    const loc = address || activeDetailJob?.location || activeDetailJob?.company?.address || 'Douala, Cameroun';
    const query = encodeURIComponent(loc);
    const url = Platform.select({
      ios: `maps:0,0?q=${query}`,
      android: `geo:0,0?q=${query}`,
      default: `https://maps.google.com/?q=${query}`,
    });
    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://maps.google.com/?q=${query}`).catch(() => {});
    });
  };

  const handleRecruiterWhatsapp = () => {
    if (!activeDetailJob) return;
    const phone = companyWhatsapp(activeDetailJob.company);
    if (!phone) return;
    const clean = cleanPhoneNumber(phone);
    const candidateName = studentProfile?.fullName ? `${studentProfile.fullName}, ` : '';
    const textMsg = encodeURIComponent(
      `Bonjour, je suis ${candidateName}candidat sur Campus 360 pour l'offre "${activeDetailJob.title}" au sein de ${activeDetailJob.company?.name || 'votre structure'}.`
    );
    const url = `https://wa.me/${clean}?text=${textMsg}`;
    Linking.openURL(url).catch(() => {
      AppAlert.alert('WhatsApp', 'Impossible d\'ouvrir WhatsApp. Vérifiez que l\'application est installée.');
    });
  };

  const handleRecruiterEmail = () => {
    if (!activeDetailJob) return;
    const email = companyEmail(activeDetailJob.company);
    if (!email) return;
    const subject = encodeURIComponent(`Candidature Stage : ${activeDetailJob.title}`);
    const body = encodeURIComponent(
      `Bonjour,\n\nJe souhaite postuler au poste de ${activeDetailJob.title} publié sur Campus 360.\n\nCordialement,\n${studentProfile.fullName}`
    );
    const url = `mailto:${email}?subject=${subject}&body=${body}`;
    Linking.openURL(url).catch(() => {
      AppAlert.alert('Email', 'Impossible d\'ouvrir votre client de messagerie.');
    });
  };

  const handleApplyFromDetail = () => {
    const job = activeDetailJob;
    if (!job) return;
    if (isLinkApply(job) && isOfferExpired(job)) {
      openOnSite(job);
      return;
    }
    if (isDesktopWeb) {
      setApplyingJob(job);
      return;
    }
    if (Platform.OS === 'ios') {
      setSelectedDetailJob(null);
      setTimeout(() => {
        setApplyingJob(job);
      }, 350);
    } else {
      setSelectedDetailJob(null);
      setTimeout(() => {
        setApplyingJob(job);
      }, 200);
    }
  };

  const handleShareReferral = (job: StageJob) => {
    const company = job.company?.name ? ` chez ${job.company.name}` : '';
    void Share.share({
      message: `Offre de stage « ${job.title} »${company}, à retrouver dans l'app Campus 360 : https://campus360b.site`,
    }).catch(() => undefined);
  };

  // A notification about a precise offer opens its detail once the list contains it.
  useEffect(() => {
    if (!focusJobId) return;
    const target = jobs.find((job) => job.id === focusJobId);
    if (!target) return;
    setSelectedDetailJob(target);
    onFocusHandled?.();
  }, [focusJobId, jobs]);

  // One clock reading per list refresh, shared by every card's "added X ago" label.
  const listNow = useMemo(() => new Date(), [displayedJobs]);

  const detailMatch = useMemo(() => {
    if (!activeDetailJob) return null;
    const base = analyzeJobMatch(activeDetailJob, matchProfile);
    const ai = detailAiMatch ?? aiRankMatches[activeDetailJob.id];
    if (!ai) return base;
    return {
      ...base,
      score: ai.score,
      headline: `${ai.verdict} (${ai.score}%)`,
      matchedPoints: ai.reasons.length > 0 ? ai.reasons : base.matchedPoints,
      strategicAdvice: ai.advice || base.strategicAdvice,
      keyStrengths: ai.matchedSkills.length > 0 ? ai.matchedSkills : base.keyStrengths,
      matchedSkills: ai.matchedSkills.length > 0 ? ai.matchedSkills : base.matchedSkills,
      missingSkills: ai.missingSkills,
      source: ai.source,
    };
  }, [activeDetailJob, matchProfile, detailAiMatch, aiRankMatches]);

  const handleSelectJob = useCallback((job: StageJob) => {
    setSelectedDetailJob(job);
  }, []);

  const handleApplyJob = useCallback((job: StageJob) => {
    setApplyingJob(job);
  }, []);

  const renderFeedHeader = useCallback(() => (
    <>
      {/* An offer seen outside the app: its flyer, screenshot or text becomes a tailored CV */}
      <Pressable
        style={styles.externalOfferCard}
        onPress={() => setShowExternalOffer(true)}
        testID="btn-external-offer"
        accessibilityRole="button"
      >
        <View style={styles.externalOfferIcon}>
          <ImagePlus size={20} color={stitchColors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.externalOfferTitle}>Une offre vue ailleurs ?</Text>
          <Text style={styles.externalOfferText}>
            Ajoute l’affiche, la capture ou le texte : ton CV est adapté à l’offre.
          </Text>
        </View>
        <ChevronRight size={18} color={stitchColors.inkMuted} />
      </Pressable>

      {/* Results count bar */}
      <View style={styles.resultsBar}>
        <Text style={styles.resultsCountText}>
          {displayedJobs.length} opportunité{displayedJobs.length > 1 ? 's' : ''} disponible{displayedJobs.length > 1 ? 's' : ''}
        </Text>
      </View>
    </>
  ), [displayedJobs.length]);

  const renderFeedEmpty = useCallback(() => {
    if (loading) {
      return (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={stitchColors.sienna} />
          <Text style={styles.loadingText}>Calcul des meilleures affinités de stage...</Text>
        </View>
      );
    }
    if (loadError) {
      return (
        <View style={styles.emptyBox}>
          <View style={styles.emptyIconCircle}>
            <Building2 size={36} color={stitchColors.sienna} />
          </View>
          <Text style={styles.emptyTitle}>Impossible de charger les offres</Text>
          <Text style={styles.emptySubtitle}>{loadError}</Text>
          <Pressable
            style={styles.resetFiltersBtn}
            onPress={() => {
              setLoading(true);
              loadData(true);
            }}
          >
            <Text style={styles.resetFiltersBtnText}>Réessayer</Text>
          </Pressable>
        </View>
      );
    }
    return (
      <View style={styles.emptyBox}>
        <View style={styles.emptyIconCircle}>
          <Building2 size={36} color={stitchColors.sienna} />
        </View>
        {searchQuery.trim() || activeSector !== 'Tous' || activeKind !== 'Tous' || showTopThreeOnly ? (
          <>
            <Text style={styles.emptyTitle}>Aucune offre trouvée</Text>
            <Text style={styles.emptySubtitle}>
              Essaie de réinitialiser la recherche ou de changer les filtres de secteur.
            </Text>
            <Pressable
              style={styles.resetFiltersBtn}
              onPress={() => {
                setSearchQuery('');
                setActiveSector('Tous');
                setActiveKind('Tous');
                setShowTopThreeOnly(false);
              }}
            >
              <Text style={styles.resetFiltersBtnText}>Réinitialiser les filtres</Text>
            </Pressable>
          </>
        ) : (
          <Text style={styles.emptyTitle}>Aucune offre publiée pour le moment.</Text>
        )}
      </View>
    );
  }, [loading, loadError, searchQuery, activeSector, activeKind, showTopThreeOnly]);

  const renderJobItem = useCallback(
    ({ item, index }: { item: StageJob; index: number }) => isDesktopWeb ? (
      <OfferRow job={item} now={listNow} selected={activeDetailJob?.id === item.id} onSelect={handleSelectJob} />
    ) : (
      <StageJobCard
        job={item}
        index={index}
        listNow={listNow}
        isWide={isWide}
        cardWidth={cardWidth}
        onSelect={handleSelectJob}
        onApply={handleApplyJob}
        onOpenOnSite={openOnSite}
      />
    ),
    [listNow, isWide, cardWidth, isDesktopWeb, activeDetailJob?.id, handleSelectJob, handleApplyJob, openOnSite],
  );

  // Shared detail body: rendered inline in the right split pane on desktop web, or inside a Modal on mobile.
  const renderDetailBody = (selectedDetailJob: StageJob, inline: boolean) => {
    const detailHasFlyer = hasCustomFlyer(selectedDetailJob);
    const detailBannerUri = getRotatingJobBanner(selectedDetailJob);
    const detailFallbackUri = getSectorFallbackBanner(selectedDetailJob);
    return (
      <View style={[styles.detailModalContainer, inline && styles.desktopDetailContainer]}>
        <ScrollView
          style={styles.detailScroll}
          contentContainerStyle={[
            styles.detailScrollContent,
            inline && styles.desktopDetailScrollContent,
            isLinkApply(selectedDetailJob) && !isOfferExpired(selectedDetailJob) && { paddingBottom: 170 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Feature 1: Full adaptive flyer when DB flyerUrl exists; cover hero otherwise */}
          {inline ? null : detailHasFlyer ? (
            <View>
              <View
                style={[
                  styles.detailTopBarClean,
                  { paddingTop: Math.max(Platform.OS === 'ios' ? 48 : 36, insets.top + 8) },
                ]}
              >
                <Pressable
                  testID="btn-detail-back"
                  style={styles.detailCircleBtn}
                  onPress={() => setSelectedDetailJob(null)}
                >
                  <ChevronLeft size={22} color={stitchColors.ink} />
                </Pressable>

                <Text style={styles.detailTopBarTitle} numberOfLines={1}>
                  Affiche de l'offre
                </Text>

                <View style={styles.detailHeaderActions}>
                  <Pressable
                    testID="btn-detail-share"
                    style={styles.detailCircleBtn}
                    onPress={() => handleShareJob(selectedDetailJob)}
                  >
                    <Share2 size={19} color={stitchColors.ink} />
                  </Pressable>

                  <Pressable
                    testID="btn-detail-favorite"
                    accessibilityRole="button"
                    accessibilityLabel={favorites[selectedDetailJob.id] ? "Retirer des favoris" : "Ajouter aux favoris"}
                    accessibilityState={{ selected: !!favorites[selectedDetailJob.id] }}
                    style={styles.detailCircleBtn}
                    onPress={() => toggleFavorite(selectedDetailJob.id)}
                  >
                    <Heart
                      size={19}
                      color={favorites[selectedDetailJob.id] ? stitchColors.error : stitchColors.ink}
                      fill={favorites[selectedDetailJob.id] ? stitchColors.error : 'transparent'}
                    />
                  </Pressable>
                </View>
              </View>

              <View style={styles.detailFlyerStage}>
                <AdaptiveOfferImage
                  testID="detail-offer-flyer"
                  uri={detailBannerUri}
                  fallbackUri={detailFallbackUri}
                  width={detailHeroWidth}
                  defaultAspectRatio={0.85}
                  minAspectRatio={0.45}
                  maxAspectRatio={2.5}
                  maxHeight={detailMaxFlyerHeight}
                  fallbackHeight={heroHeight}
                  style={styles.detailFlyerFrame}
                  showZoomHint
                  accessibilityLabel={`Affiche de l'offre ${selectedDetailJob.title}`}
                  onPress={() => setSelectedPreviewPhoto(detailBannerUri)}
                />
              </View>
            </View>
          ) : (
            <View style={[styles.detailHeroContainer, { height: heroHeight }]}>
              <Image
                source={{ uri: detailBannerUri }}
                style={styles.detailHeroImage}
                resizeMode="cover"
              />
              <LinearGradient
                colors={['rgba(15, 23, 42, 0.50)', 'rgba(15, 23, 42, 0.05)', 'rgba(15, 23, 42, 0.40)']}
                style={styles.detailHeroOverlay}
              />

              {/* Floating Circular Action Buttons: Back, Share, Favorite */}
              <View
                style={[
                  styles.detailFloatingHeader,
                  { top: Math.max(Platform.OS === 'ios' ? 48 : 36, insets.top + 8) },
                ]}
              >
                <Pressable
                  testID="btn-detail-back"
                  style={styles.detailCircleBtn}
                  onPress={() => setSelectedDetailJob(null)}
                >
                  <ChevronLeft size={22} color={stitchColors.ink} />
                </Pressable>

                <View style={styles.detailHeaderActions}>
                  <Pressable
                    testID="btn-detail-share"
                    style={styles.detailCircleBtn}
                    onPress={() => handleShareJob(selectedDetailJob)}
                  >
                    <Share2 size={19} color={stitchColors.ink} />
                  </Pressable>

                  <Pressable
                    testID="btn-detail-favorite"
                    accessibilityRole="button"
                    accessibilityLabel={favorites[selectedDetailJob.id] ? "Retirer des favoris" : "Ajouter aux favoris"}
                    accessibilityState={{ selected: !!favorites[selectedDetailJob.id] }}
                    style={styles.detailCircleBtn}
                    onPress={() => toggleFavorite(selectedDetailJob.id)}
                  >
                    <Heart
                      size={19}
                      color={favorites[selectedDetailJob.id] ? stitchColors.error : stitchColors.ink}
                      fill={favorites[selectedDetailJob.id] ? stitchColors.error : 'transparent'}
                    />
                  </Pressable>
                </View>
              </View>
            </View>
          )}

          {/* Detail Content Container */}
          <View style={[styles.detailContent, inline && styles.desktopDetailContent]}>
            {inline ? (
              <>
                <OfferHead
                  job={selectedDetailJob}
                  score={detailMatch?.score ?? selectedDetailJob.matchScore ?? 0}
                  favorite={!!favorites[selectedDetailJob.id]}
                  onApply={handleApplyFromDetail}
                  onOpenSite={() => openOnSite(selectedDetailJob)}
                  onShare={() => handleShareJob(selectedDetailJob)}
                  onFavorite={() => toggleFavorite(selectedDetailJob.id)}
                  onDirections={() => handleOpenDirections(selectedDetailJob.location || selectedDetailJob.company?.address)}
                />
                {detailHasFlyer && (
                  <View style={styles.desktopFlyer}>
                    <AdaptiveOfferImage
                      testID="detail-offer-flyer"
                      uri={detailBannerUri}
                      fallbackUri={detailFallbackUri}
                      width={detailHeroWidth}
                      defaultAspectRatio={0.85}
                      minAspectRatio={0.45}
                      maxAspectRatio={2.5}
                      maxHeight={detailMaxFlyerHeight}
                      fallbackHeight={heroHeight}
                      showZoomHint
                      accessibilityLabel={`Affiche de l'offre ${selectedDetailJob.title}`}
                      onPress={() => setSelectedPreviewPhoto(detailBannerUri)}
                    />
                  </View>
                )}
              </>
            ) : (
              <>
            {/* Feature 3: Domain Pill Badge & AI Match Rating Badge */}
            <View style={styles.detailBadgesRow}>
              <View style={styles.domainPill}>
                <Briefcase size={12} color={stitchColors.sienna} style={{ marginRight: 4 }} />
                <Text style={styles.domainPillText}>
                  {selectedDetailJob.contractType || 'Stage Pré-embauche'} • {selectedDetailJob.company?.industry || 'Informatique'}
                </Text>
              </View>

              <View style={styles.aiMatchPill}>
                <Star size={12} color={stitchColors.emeraldTone} fill={stitchColors.emeraldTone} style={{ marginRight: 4 }} />
                <Text style={styles.aiMatchPillText}>
                  {detailMatch?.source === 'ai' || detailMatch?.source === 'cache' ? 'IA · ' : ''}
                  {detailMatch?.score ?? selectedDetailJob.matchScore ?? 0}% Match
                </Text>
              </View>
            </View>

            {/* Feature 4: Prominent Job Title & Company Location with Direction Action */}
            <Text style={styles.detailJobTitle}>{selectedDetailJob.title}</Text>

            <View style={styles.companyDirectionRow}>
              <View style={styles.companyInfoLeft}>
                <View style={styles.companyAvatarBox}>
                  {selectedDetailJob.company?.logoUrl ? (
                    <Image
                      source={{ uri: selectedDetailJob.company.logoUrl }}
                      style={styles.companyLogoImg}
                      resizeMode="cover"
                    />
                  ) : (
                    <Text style={styles.companyInitialsText}>
                      {selectedDetailJob.company?.name ? selectedDetailJob.company.name.slice(0, 2).toUpperCase() : 'CP'}
                    </Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={styles.detailCompanyName} numberOfLines={1}>
                      {selectedDetailJob.company?.name || 'Entreprise Partenaire'}
                    </Text>
                    <CheckCircle2 size={14} color={stitchColors.emeraldTone} />
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                    <MapPin size={12} color={stitchColors.inkMuted} />
                    <Text style={styles.detailCompanyLocation} numberOfLines={1}>
                      {selectedDetailJob.location || selectedDetailJob.company?.address || 'Lieu à préciser'}
                    </Text>
                  </View>
                </View>
              </View>

              <Pressable
                testID="btn-detail-directions"
                style={styles.directionBtn}
                onPress={() => handleOpenDirections(selectedDetailJob.location || selectedDetailJob.company?.address)}
              >
                <Compass size={14} color={stitchColors.sienna} />
                <Text style={styles.directionBtnText}>Itinéraire ↗</Text>
              </Pressable>
            </View>

              </>
            )}

            {/* Feature 5: Segmented Tabs with Purple Underline Indicators */}
            <View style={[styles.segmentedTabsContainer, inline && styles.desktopTabs]}>
              <Pressable
                testID="tab-about"
                style={[styles.segmentedTab, inline && styles.desktopTab]}
                onPress={() => setActiveDetailTab('about')}
              >
                <Text
                  style={[
                    styles.segmentedTabText,
                    activeDetailTab === 'about' && styles.segmentedTabTextActive,
                  ]}
                >
                  À propos
                </Text>
                {activeDetailTab === 'about' && <View style={[styles.activeTabUnderline, inline && styles.desktopTabUnderline]} />}
              </Pressable>

              <Pressable
                testID="tab-company"
                style={[styles.segmentedTab, inline && styles.desktopTab]}
                onPress={() => setActiveDetailTab('company')}
              >
                <Text
                  style={[
                    styles.segmentedTabText,
                    activeDetailTab === 'company' && styles.segmentedTabTextActive,
                  ]}
                >
                  Entreprise
                </Text>
                {activeDetailTab === 'company' && <View style={[styles.activeTabUnderline, inline && styles.desktopTabUnderline]} />}
              </Pressable>

              <Pressable
                testID="tab-aiAdvice"
                style={[styles.segmentedTab, inline && styles.desktopTab]}
                onPress={() => setActiveDetailTab('aiAdvice')}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Sparkles
                    size={13}
                    color={activeDetailTab === 'aiAdvice' ? stitchColors.sienna : stitchColors.inkMuted}
                  />
                  <Text
                    style={[
                      styles.segmentedTabText,
                      activeDetailTab === 'aiAdvice' && styles.segmentedTabTextActive,
                    ]}
                  >
                    Conseils IA
                  </Text>
                </View>
                {activeDetailTab === 'aiAdvice' && <View style={[styles.activeTabUnderline, inline && styles.desktopTabUnderline]} />}
              </Pressable>
            </View>

            {/* Feature 6: Quick Metadata Pill Row */}
            {!inline && (
            <View style={styles.metadataGridRow}>
              <View style={styles.metadataCard}>
                <Clock size={16} color={stitchColors.sienna} />
                <Text style={styles.metadataCardLabel}>Durée</Text>
                <Text style={styles.metadataCardValue} numberOfLines={1}>
                  🏃 {selectedDetailJob.duration || 'À préciser'}
                </Text>
              </View>
              <View style={styles.metadataCard}>
                <MapPin size={16} color={stitchColors.sienna} />
                <Text style={styles.metadataCardLabel}>Lieu</Text>
                <Text style={styles.metadataCardValue} numberOfLines={1}>
                  📍 {selectedDetailJob.location || 'À préciser'}
                </Text>
              </View>
            </View>

            )}

            {/* Dynamic Tab Contents */}
            {/* ── Tab 1: À propos ── */}
            {activeDetailTab === 'about' && (
              <View style={styles.tabContentBlock}>
                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionTitle}>Description du poste</Text>
                  <Text
                    style={styles.detailDescriptionText}
                    numberOfLines={isDescExpanded || inline ? undefined : 4}
                  >
                    {selectedDetailJob.description || "Aucune description détaillée n'a été fournie pour cette offre de stage."}
                  </Text>
                  {!inline && (selectedDetailJob.description?.length || 0) > 180 && (
                    <Pressable
                      testID="btn-toggle-description"
                      style={styles.expandToggleBtn}
                      onPress={() => setIsDescExpanded(!isDescExpanded)}
                    >
                      <Text style={styles.expandToggleText}>
                        {isDescExpanded ? 'Voir moins' : 'Voir plus'}
                      </Text>
                      {isDescExpanded ? (
                        <ChevronUp size={15} color={stitchColors.sienna} />
                      ) : (
                        <ChevronDown size={15} color={stitchColors.sienna} />
                      )}
                    </Pressable>
                  )}
                </View>

                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionTitle}>Compétences &amp; Technologies requises</Text>
                  <View style={styles.skillsTagWrap}>
                    {selectedDetailJob.requirements.map((req, rIdx) => {
                      const isUserSkill =
                        isSkillCoveredByStudent(studentProfile.skills ?? [], req) ||
                        Boolean(detailMatch?.matchedSkills?.some((ms) => isSkillCoveredByStudent([ms], req)));
                      return (
                        <View
                          key={rIdx}
                          style={[
                            styles.detailSkillChip,
                            isUserSkill && styles.detailSkillChipMatched,
                          ]}
                        >
                          {isUserSkill && (
                            <CheckCircle2
                              size={11}
                              color={stitchColors.sienna}
                              style={{ marginRight: 4 }}
                            />
                          )}
                          <Text
                            style={[
                              styles.detailSkillChipText,
                              isUserSkill && styles.detailSkillChipTextMatched,
                            ]}
                          >
                            {req}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              </View>
            )}

            {/* ── Tab 2: Entreprise ── */}
            {activeDetailTab === 'company' && (
              <View style={styles.tabContentBlock}>
                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionTitle}>À propos de l'entreprise</Text>
                  <Text style={styles.detailDescriptionText}>
                    {selectedDetailJob.company?.name || "L'entreprise"} publie cette offre sur Campus 360.
                    {selectedDetailJob.company?.industry ? ` Secteur : ${selectedDetailJob.company.industry}.` : ''}
                  </Text>
                </View>

                <View style={styles.companyKybCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={styles.kybIconCircle}>
                      <ShieldCheck size={20} color={stitchColors.emeraldTone} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.kybTitle}>Audit &amp; Fiabilité KYB</Text>
                      <Text style={styles.kybSubtitle}>
                        {typeof selectedDetailJob.company?.kybScore === 'number'
                          ? `Score de conformité : ${selectedDetailJob.company.kybScore} %`
                          : 'Vérification de l’entreprise non encore faite'}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.detailSection}>
                  <Text style={styles.detailSectionTitle}>Siège &amp; Coordonnées</Text>
                  <View style={styles.companyAddressRow}>
                    <MapPin size={15} color={stitchColors.inkMuted} />
                    <Text style={styles.companyAddressText}>
                      {selectedDetailJob.company?.address || selectedDetailJob.location || 'Adresse non communiquée'}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* ── Tab 3: Conseils IA ── */}
            {activeDetailTab === 'aiAdvice' && (
              <View style={styles.tabContentBlock}>
                <View style={styles.aiAdviceBanner}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Sparkles size={16} color={stitchColors.emeraldTone} />
                      <Text style={styles.aiAdviceBannerTitle}>
                        {detailMatch?.source === 'ai' || detailMatch?.source === 'cache'
                          ? "Analyse d'Affinité IA"
                          : "Analyse de Compatibilité"}
                      </Text>
                    </View>
                    <Text style={styles.aiAdviceScoreBadge}>
                      {detailAiLoading ? 'Analyse IA… · ' : ''}
                      {detailMatch?.score ?? 0}% de compatibilité
                    </Text>
                  </View>
                  <Text style={styles.aiAdviceHeadline}>
                    {detailMatch?.headline || 'Analyse selon ton profil et tes compétences'}
                  </Text>
                </View>

                {detailMatch?.matchedSkills && detailMatch.matchedSkills.length > 0 && (
                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>Compétences alignées</Text>
                    <View style={styles.skillsTagWrap}>
                      {detailMatch.matchedSkills.map((skill, idx) => (
                        <View key={`m-${idx}`} style={[styles.detailSkillChip, styles.detailSkillChipMatched]}>
                          <CheckCircle2 size={11} color={stitchColors.sienna} style={{ marginRight: 4 }} />
                          <Text style={[styles.detailSkillChipText, styles.detailSkillChipTextMatched]}>{skill}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {detailMatch?.missingSkills && detailMatch.missingSkills.length > 0 && (
                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>Compétences à renforcer pour cette offre</Text>
                    <View style={styles.skillsTagWrap}>
                      {detailMatch.missingSkills.map((skill, idx) => (
                        <View key={`miss-${idx}`} style={styles.detailSkillChip}>
                          <Text style={styles.detailSkillChipText}>{skill}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {detailMatch && detailMatch.matchedPoints.length > 0 && (
                  <View style={styles.detailSection}>
                    <Text style={styles.detailSectionTitle}>Points clés de correspondance</Text>
                    <View style={{ gap: 8 }}>
                      {detailMatch.matchedPoints.map((pt, idx) => (
                        <View key={idx} style={styles.aiPointRow}>
                          <CheckCircle2 size={15} color={stitchColors.emeraldTone} style={{ marginTop: 2 }} />
                          <Text style={styles.aiPointText}>{pt}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {detailMatch?.strategicAdvice && (
                  <View style={styles.strategicAdviceBox}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                      <Sparkles size={14} color={stitchColors.sienna} />
                      <Text style={styles.strategicAdviceTitle}>Conseil Stratégique Entretien</Text>
                    </View>
                    <Text style={styles.strategicAdviceText}>
                      {detailMatch.strategicAdvice}
                    </Text>
                  </View>
                )}

                {!isLinkApply(selectedDetailJob) && (
                  <View style={styles.officialCvTipBox}>
                    <Text style={styles.officialCvTipTitle}>📄 Candidature Optimisée Campus 360</Text>
                    <Text style={styles.officialCvTipDesc}>
                      Postuler via le bouton « Postuler en 1 Clic » transmettra automatiquement votre CV officiel RH 2 colonnes avec lettre de motivation ciblée directement au recruteur.
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* Feature 8: Recruiter / Company Info Card */}
            <View style={styles.recruiterCard}>
              <View style={styles.recruiterHeaderRow}>
                <View style={styles.recruiterAvatarCircle}>
                  <Building2 size={20} color={stitchColors.sienna} />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={styles.recruiterTitle}>{selectedDetailJob.company?.name || 'Recruteur'}</Text>
                  </View>
                  {!isLinkApply(selectedDetailJob) &&
                  !companyWhatsapp(selectedDetailJob.company) &&
                  !companyEmail(selectedDetailJob.company) ? (
                    <Text style={styles.recruiterSubtitle}>{CONTACT_UNAVAILABLE}</Text>
                  ) : null}
                </View>
              </View>

              {isLinkApply(selectedDetailJob) ? (
                <>
                  <Text style={styles.recruiterSubtitle}>{APPLY_LINK_NOTICE}</Text>
                  <Pressable
                    testID="btn-track-on-site"
                    style={styles.trackOnSiteBtn}
                    onPress={() => void trackOnSite(selectedDetailJob)}
                  >
                    <CheckCircle2 size={15} color={stitchColors.primary} />
                    <Text style={styles.trackOnSiteText}>{APPLY_LINK_TRACK_LABEL}</Text>
                  </Pressable>
                </>
              ) : (
                <View style={styles.recruiterActionsRow}>
                  <Pressable
                    testID="btn-contact-whatsapp"
                    style={[styles.recruiterWhatsAppBtn, !companyWhatsapp(selectedDetailJob.company) && { opacity: 0.4 }]}
                    onPress={handleRecruiterWhatsapp}
                    disabled={!companyWhatsapp(selectedDetailJob.company)}
                  >
                    <MessageCircle size={16} color={stitchColors.emeraldDeep} />
                    <Text style={styles.recruiterWhatsAppText}>
                      {companyWhatsapp(selectedDetailJob.company) ? 'WhatsApp RH' : 'WhatsApp indisponible'}
                    </Text>
                  </Pressable>

                  <Pressable
                    testID="btn-contact-email"
                    style={[styles.recruiterEmailBtn, !companyEmail(selectedDetailJob.company) && { opacity: 0.4 }]}
                    onPress={handleRecruiterEmail}
                    disabled={!companyEmail(selectedDetailJob.company)}
                  >
                    <Mail size={16} color={stitchColors.sienna} />
                    <Text style={styles.recruiterEmailText}>
                      {companyEmail(selectedDetailJob.company) ? 'Email RH' : 'E-mail indisponible'}
                    </Text>
                  </Pressable>
                </View>
              )}
            </View>

            <View style={{ height: 30 }} />
          </View>
        </ScrollView>

        {/* Feature 9: Fixed Sticky Bottom Bar (on a computer the buttons are at the top) */}
        {!inline && (
        <View
          style={[
            styles.stickyBottomBar,
            ((isLinkApply(selectedDetailJob) && !isOfferExpired(selectedDetailJob)) || isCompact)
              ? styles.stickyBottomBarStacked
              : null,
            { paddingBottom: Math.max(Platform.OS === 'ios' ? 32 : 16, insets.bottom + 10) },
          ]}
        >
          <View style={[styles.stipendCol, !(isLinkApply(selectedDetailJob) && !isOfferExpired(selectedDetailJob)) && !isCompact && styles.stipendColInline]}>
            <Text style={styles.stipendLabel}>INDEMNITÉ</Text>
            <View style={styles.stipendValueRow}>
              <Text style={styles.stipendAmount}>
                {selectedDetailJob.stipend ? selectedDetailJob.stipend.replace(/\(.*\)/, '').trim() : 'Non précisée'}
              </Text>
              {selectedDetailJob.stipend ? <Text style={styles.stipendPeriod}> /mois</Text> : null}
            </View>
            <Text style={styles.applyPriceText} testID="detail-apply-price">
              {applyPriceLine(selectedDetailJob, isLinkApply(selectedDetailJob))}
            </Text>
          </View>

          {isLinkApply(selectedDetailJob) ? (
            <View style={styles.linkActionsCol}>
              {!isOfferExpired(selectedDetailJob) && (
                <Pressable
                  testID="btn-sticky-apply"
                  style={[styles.stickyApplyBtn, styles.applyBtnFull]}
                  onPress={handleApplyFromDetail}
                >
                  <Sparkles size={16} color={stitchColors.white} />
                  <Text style={styles.stickyApplyBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                    {formatKitButtonLabel(jobApplyPrice(selectedDetailJob))}
                  </Text>
                </Pressable>
              )}
              <Pressable
                testID="btn-sticky-site-direct"
                style={styles.directSiteLinkBtn}
                onPress={() => openOnSite(selectedDetailJob)}
              >
                <ExternalLink size={13} color={stitchColors.primary} />
                <Text style={styles.directSiteLinkText}>{APPLY_LINK_LABEL}</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable
              testID="btn-sticky-apply"
              style={[styles.stickyApplyBtn, isCompact && styles.applyBtnFull, !isCompact && { flexShrink: 0 }]}
              onPress={handleApplyFromDetail}
            >
              <Sparkles size={17} color={stitchColors.white} />
              <Text style={styles.stickyApplyBtnText}>Postuler en 1 Clic</Text>
            </Pressable>
          )}
        </View>
        )}
      </View>
    );
  };

  const photoPreview = selectedPreviewPhoto ? (
      <Modal
        visible={!!selectedPreviewPhoto}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedPreviewPhoto(null)}
      >
        <Pressable
          style={styles.photoPreviewOverlay}
          onPress={() => setSelectedPreviewPhoto(null)}
        >
          <Pressable
            style={[
              styles.photoPreviewCloseBtn,
              { top: Math.max(Platform.OS === 'ios' ? 48 : 32, insets.top + 10) },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Fermer l'aperçu de l'affiche"
            onPress={() => setSelectedPreviewPhoto(null)}
          >
            <X size={20} color={stitchColors.white} />
          </Pressable>
          <View style={styles.photoPreviewContainer}>
            <Image
              source={{ uri: selectedPreviewPhoto }}
              style={styles.photoPreviewImage}
              resizeMode="contain"
            />
          </View>
        </Pressable>
      </Modal>
  ) : null;

  return (
    <View style={styles.container}>
      {/* ── Search & Header Bar ──────────────────────────────────── */}
      <View style={[styles.header, isDesktopWeb && styles.desktopHeader]}>
        {!isDesktopWeb && (
          <View style={styles.greetingRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.greetingTitle}>Stages &amp; Emplois</Text>
              <Text style={styles.greetingSubtitle} numberOfLines={1}>
                {studentProfile.major
                  ? `Opportunités adaptées à votre profil (${studentProfile.major})`
                  : 'Opportunités adaptées à votre profil'}
              </Text>
            </View>
          </View>
        )}

        {/* Search Input (+ inline kind filters & external offer button on desktop web) */}
        {isDesktopWeb ? (
          <>
            <View style={styles.desktopTitleRow}>
              <Text style={styles.desktopTitle} role="heading" aria-level={1}>Stages et emplois</Text>
              <Pressable
                accessibilityRole="button"
                style={styles.desktopExternalBtn}
                onPress={() => setShowExternalOffer(true)}
                testID="btn-external-offer"
              >
                <ImagePlus size={17} color={stitchColors.ink} strokeWidth={1.9} />
                <Text style={styles.desktopExternalBtnText}>Ajouter une offre vue ailleurs</Text>
              </Pressable>
            </View>
            <View style={styles.desktopToolbarRow}>
              <View style={styles.desktopSearch}>
                <Search size={18} color={stitchColors.inkMuted} strokeWidth={1.9} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Poste, entreprise, ville"
                  placeholderTextColor={stitchColors.inkMuted}
                  style={styles.desktopSearchInput}
                  autoCorrect={false}
                />
              </View>
              <View style={styles.desktopKinds}>
                {KIND_FILTERS.map((filter) => {
                  const isActive = activeKind === filter.value;
                  return (
                    <Pressable
                      key={filter.value}
                      testID={`filter-kind-${filter.value}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                      style={[styles.desktopKind, isActive && styles.desktopKindActive]}
                      onPress={() => setActiveKind(filter.value)}
                    >
                      <Text style={[styles.desktopKindText, isActive && styles.desktopKindTextActive]}>{filter.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.desktopSectors}>
                {SECTORS.map((sector) => {
                  const isActive = activeSector === sector;
                  return (
                    <Pressable
                      key={sector}
                      testID={`filter-sector-${sector}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                      style={[styles.desktopSector, isActive && styles.desktopSectorActive]}
                      onPress={() => setActiveSector(sector)}
                    >
                      <Text style={[styles.desktopSectorText, isActive && styles.desktopSectorTextActive]}>
                        {sector === 'Tous' ? 'Toutes les filières' : sector}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </>
        ) : (
          <>
            <SearchFilterBar
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Poste, entreprise, compétences, ville..."
              onFilterPress={() => setShowTopThreeOnly(!showTopThreeOnly)}
              hasActiveFilters={showTopThreeOnly || activeSector !== 'Tous' || activeKind !== 'Tous'}
              style={{ paddingHorizontal: 0, marginBottom: 12 }}
            />

        {/* Filter Scroll: Sectors */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filtersScroll}
          contentContainerStyle={styles.filtersContent}
        >
          <Pressable
            testID="filter-top3"
            style={[styles.podiumChip, showTopThreeOnly && styles.podiumChipActive]}
            onPress={() => setShowTopThreeOnly(!showTopThreeOnly)}
          >
            <Star
              size={12}
              color={showTopThreeOnly ? stitchColors.white : stitchColors.warning}
              fill={showTopThreeOnly ? stitchColors.white : stitchColors.warning}
            />
            <Text style={[styles.podiumChipText, showTopThreeOnly && styles.podiumChipTextActive]}>
              Top 3
            </Text>
          </Pressable>

          {SECTORS.map((sector) => {
            const isActive = activeSector === sector && !showTopThreeOnly;
            return (
              <Pressable
                key={sector}
                testID={`filter-sector-${sector}`}
                style={[styles.filterChip, isActive && styles.filterChipActive]}
                onPress={() => {
                  setShowTopThreeOnly(false);
                  setActiveSector(sector);
                }}
              >
                <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                  {sector}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
          </>
        )}

        {/* Filter Scroll: Contract Types (mobile only; desktop renders inline above) */}
        {!isDesktopWeb && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.contractsScroll}
            contentContainerStyle={styles.filtersContent}
          >
            {KIND_FILTERS.map((filter) => {
              const isActive = activeKind === filter.value;
              return (
                <Pressable
                  key={filter.value}
                  testID={`filter-kind-${filter.value}`}
                  style={[styles.contractChip, isActive && styles.contractChipActive]}
                  onPress={() => setActiveKind(filter.value)}
                >
                  <Text style={[styles.contractChipText, isActive && styles.contractChipTextActive]}>
                    {filter.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* ── Main Content: Desktop Master-Detail Split-View vs Mobile FlatList ── */}
      {isDesktopWeb ? (
        <View style={styles.desktopSplitBody}>
          <View style={styles.desktopListCol}>
            <View style={styles.desktopListCountBar}>
              <Text style={styles.resultsCountText}>
                {displayedJobs.length} offre{displayedJobs.length > 1 ? 's' : ''}
              </Text>
              <Text style={styles.desktopSortText}>Les plus proches d’abord</Text>
            </View>
            <FlatList
              key="stages-desktop-split"
              data={loading || loadError ? [] : displayedJobs}
              keyExtractor={(item) => item.id}
              renderItem={renderJobItem}
              ListEmptyComponent={renderFeedEmpty}
              style={styles.feedScroll}
              contentContainerStyle={styles.desktopListContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={10}
              maxToRenderPerBatch={8}
              windowSize={7}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={stitchColors.sienna}
                  colors={[stitchColors.sienna]}
                />
              }
            />
          </View>

          <View style={styles.desktopDetailCol}>
            {activeDetailJob ? (
              renderDetailBody(activeDetailJob, true)
            ) : (
              <View style={styles.desktopEmptyDetail}>
                <Text style={styles.desktopEmptyDetailTitle}>Choisis une offre dans la liste pour l’ouvrir ici.</Text>
              </View>
            )}
          </View>
        </View>
      ) : (
        <FlatList
          key={isWide ? 'stages-grid' : 'stages-list'}
          data={loading || loadError ? [] : displayedJobs}
          keyExtractor={(item) => item.id}
          numColumns={isWide ? 2 : 1}
          columnWrapperStyle={isWide ? styles.gridRow : undefined}
          renderItem={renderJobItem}
          ListHeaderComponent={renderFeedHeader}
          ListEmptyComponent={renderFeedEmpty}
          style={styles.feedScroll}
          contentContainerStyle={styles.feedContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={5}
          maxToRenderPerBatch={4}
          windowSize={5}
          updateCellsBatchingPeriod={40}
          removeClippedSubviews={Platform.OS === 'android'}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={stitchColors.sienna}
              colors={[stitchColors.sienna]}
            />
          }
        />
      )}

      {/* ── Mobile Detail Modal (disabled on desktop where detail is rendered inline) ── */}
      {!isDesktopWeb && selectedDetailJob ? (
        <Modal
          visible={!!selectedDetailJob}
          animationType="slide"
          statusBarTranslucent
          onRequestClose={() => setSelectedDetailJob(null)}
        >
          {renderDetailBody(selectedDetailJob, false)}
          {photoPreview}
        </Modal>
      ) : null}

      {isDesktopWeb && photoPreview}

      {/* AI Apply Modal (1-Click Background Dispatch Flow) */}
      <AiApplyModal
        visible={!!applyingJob}
        job={applyingJob}
        studentProfile={studentProfile}
        onClose={() => setApplyingJob(null)}
        onProfileSaved={onProfileSaved}
      />

      <ExternalOfferModal
        visible={showExternalOffer}
        onClose={() => setShowExternalOffer(false)}
        onOfferReady={(job) => {
          setShowExternalOffer(false);
          setApplyingJob(job);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Root Screen
  container: {
    flex: 1,
    backgroundColor: stitchColors.paperDeep, // #F8FAFC
  },

  // Entry for an offer found outside the app
  externalOfferCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    marginBottom: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: stitchColors.primaryFixedDim,
    backgroundColor: stitchColors.surface,
  },
  externalOfferIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: stitchColors.primaryContainer,
  },
  externalOfferTitle: { fontFamily: fontFamilies.outfit, fontSize: 15, fontWeight: '700', color: stitchColors.ink },
  externalOfferText: { fontFamily: fontFamilies.inter, fontSize: 12, lineHeight: 17, color: stitchColors.inkMuted },

  // Feed Header & Search Bar
  header: {
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: stitchColors.paper, // #FFFFFF
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.paperSoft,
  },
  desktopHeader: { paddingHorizontal: 40, paddingTop: 26, paddingBottom: 18, backgroundColor: stitchColors.paper, borderBottomWidth: 1, borderBottomColor: stitchColors.glassBorder },
  desktopTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 20, marginBottom: 18 },
  desktopToolbarRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  desktopSearch: { width: 300, height: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: stitchRadius.sm, borderWidth: 1, borderColor: stitchColors.outline, backgroundColor: stitchColors.paper },
  desktopSearchInput: { flex: 1, minWidth: 0, height: 42, fontFamily: fontFamilies.inter, fontSize: 15, color: stitchColors.ink },
  desktopKinds: { flexDirection: 'row', padding: 3, borderRadius: stitchRadius.sm, backgroundColor: stitchColors.paperSoft },
  desktopKind: { height: 38, paddingHorizontal: 14, borderRadius: 9, justifyContent: 'center' },
  desktopKindActive: { backgroundColor: stitchColors.paper },
  desktopKindText: { fontFamily: fontFamilies.interMedium, fontSize: 14, color: stitchColors.inkMuted },
  desktopKindTextActive: { fontFamily: fontFamilies.interSemi, color: stitchColors.ink },
  desktopSectors: { alignItems: 'center', gap: 2 },
  desktopSector: { height: 38, paddingHorizontal: 12, borderRadius: stitchRadius.full, justifyContent: 'center' },
  desktopSectorActive: { backgroundColor: stitchColors.siennaBg },
  desktopSectorText: { fontFamily: fontFamilies.interMedium, fontSize: 14, color: stitchColors.inkMuted },
  desktopSectorTextActive: { fontFamily: fontFamilies.interSemi, color: stitchColors.siennaDeep },
  desktopTitle: { fontFamily: fontFamilies.display, fontSize: 30, lineHeight: 38, color: stitchColors.ink, letterSpacing: -0.9 },
  desktopExternalBtn: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 40, paddingHorizontal: 14, borderRadius: stitchRadius.sm, borderWidth: 1, borderColor: stitchColors.outline },
  desktopExternalBtnText: { fontFamily: fontFamilies.interSemi, fontSize: 13.5, color: stitchColors.ink },
  desktopSplitBody: { flex: 1, minHeight: 0, flexDirection: 'row', backgroundColor: stitchColors.paper },
  desktopListCol: { width: '38%', minWidth: 330, maxWidth: 440, minHeight: 0, borderRightWidth: 1, borderRightColor: stitchColors.glassBorder },
  desktopListCountBar: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingLeft: 40, paddingRight: 20, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: stitchColors.outlineVariant },
  desktopSortText: { fontFamily: fontFamilies.inter, fontSize: 13, color: stitchColors.inkMuted },
  desktopListContent: { paddingLeft: 24, paddingBottom: 40 },
  desktopDetailCol: { flex: 1, minWidth: 0, minHeight: 0 },
  desktopDetailContainer: { flex: 1, backgroundColor: stitchColors.paper },
  desktopDetailScrollContent: { width: '100%', maxWidth: 820, alignSelf: 'center', paddingBottom: 56 },
  desktopDetailContent: { paddingHorizontal: 44, paddingTop: 0 },
  desktopFlyer: { marginTop: 24, alignItems: 'flex-start' },
  desktopTabs: { justifyContent: 'flex-start', gap: 28, marginTop: 14 },
  desktopTab: { flex: undefined, flexGrow: 0, flexBasis: 'auto', paddingHorizontal: 0 },
  desktopTabUnderline: { left: 0, right: 0, width: '100%' },
  desktopEmptyDetail: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40 },
  desktopEmptyDetailTitle: { fontFamily: fontFamilies.interMedium, fontSize: 15, color: stitchColors.inkMuted },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  greetingTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: stitchColors.ink,
    letterSpacing: -0.4,
  },
  greetingSubtitle: {
    fontSize: 12.5,
    color: stitchColors.inkMuted,
    marginTop: 2,
  },
  filtersScroll: {
    marginTop: 6,
  },
  contractsScroll: {
    marginTop: 8,
  },
  filtersContent: {
    gap: 8,
    paddingRight: 16,
    alignItems: 'center',
  },
  podiumChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: stitchRadius.full,
    backgroundColor: 'rgba(245, 158, 11, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    gap: 5,
  },
  podiumChipActive: {
    backgroundColor: stitchColors.warning,
    borderColor: stitchColors.warning,
  },
  podiumChipText: {
    fontSize: 12,
    color: stitchColors.warning,
    fontWeight: '700',
  },
  podiumChipTextActive: {
    color: stitchColors.white,
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: stitchRadius.full,
    backgroundColor: stitchColors.paperSoft,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  filterChipActive: {
    backgroundColor: stitchColors.sienna,
    borderColor: stitchColors.sienna,
    ...stitchShadows.primary,
  },
  filterChipText: {
    fontSize: 12,
    color: stitchColors.inkMuted,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: stitchColors.white,
    fontWeight: '700',
  },
  contractChip: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: stitchRadius.full,
    backgroundColor: stitchColors.paperSoft,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  contractChipActive: {
    backgroundColor: stitchColors.siennaBg,
    borderColor: stitchColors.sienna,
  },
  contractChipText: {
    fontSize: 11.5,
    color: stitchColors.inkMuted,
    fontWeight: '500',
  },
  contractChipTextActive: {
    color: stitchColors.sienna,
    fontWeight: '700',
  },

  // Feed Scroll & Status
  feedScroll: {
    flex: 1,
  },
  feedContent: {
    padding: 16,
    gap: 16,
    paddingBottom: 120,
    width: '100%',
    maxWidth: 1040,
    alignSelf: 'center',
  },
  gridRow: {
    gap: 14,
    justifyContent: 'space-between',
  },
  resultsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginBottom: 2,
  },
  resultsCountText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: stitchColors.inkMuted,
  },
  loadingBox: {
    padding: 40,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    color: stitchColors.inkMuted,
    fontSize: 13,
  },
  emptyBox: {
    padding: 36,
    alignItems: 'center',
    gap: 10,
    backgroundColor: stitchColors.paper,
    borderRadius: stitchRadius.card,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    marginTop: 20,
    ...stitchShadows.card,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: stitchColors.siennaBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: stitchColors.ink,
  },
  emptySubtitle: {
    fontSize: 13,
    color: stitchColors.inkMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  resetFiltersBtn: {
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 10,
    backgroundColor: stitchColors.sienna,
    borderRadius: stitchRadius.button,
  },
  resetFiltersBtnText: {
    color: stitchColors.white,
    fontSize: 13,
    fontWeight: '700',
  },

  // ── Clean White Feed Cards (§R4) ──────────────────────────────────────────
  jobCard: {
    backgroundColor: stitchColors.paper, // #FFFFFF
    borderRadius: stitchRadius.card, // 20
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    ...stitchShadows.card,
  },
  jobCardWide: {
    flex: 1,
  },
  cardHeroImageContainer: {
    width: '100%',
    height: 155,
    position: 'relative',
    backgroundColor: stitchColors.paperSoft,
  },
  cardHeroImage: {
    width: '100%',
    height: '100%',
  },
  cardHeroOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  cardFlyerBadgeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: stitchColors.paper,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.paperSoft,
  },
  cardFlyerImageWrap: {
    backgroundColor: stitchColors.paperSoft,
  },
  floatingBadgesRow: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  floatingContractBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: stitchRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.9)',
  },
  floatingContractText: {
    color: stitchColors.ink,
    fontSize: 11.5,
    fontWeight: '700',
  },
  floatingMatchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 10,
    paddingVertical: 4.5,
    borderRadius: stitchRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  floatingMatchText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: stitchColors.emeraldTone,
  },
  cardBody: {
    padding: 16,
  },
  companyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    gap: 10,
  },
  companyAvatarBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: stitchColors.siennaBg,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  companyLogoImg: {
    width: '100%',
    height: '100%',
  },
  companyInitialsText: {
    color: stitchColors.sienna,
    fontSize: 13,
    fontWeight: '700',
  },
  companyNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardCompanyName: {
    fontSize: 13.5,
    color: stitchColors.ink,
    fontWeight: '700',
  },
  companyIndustry: {
    fontSize: 11.5,
    color: stitchColors.inkMuted,
    marginTop: 1,
  },
  cardJobTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: stitchColors.ink,
    lineHeight: 23,
    marginBottom: 6,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  metaText: {
    fontSize: 12,
    color: stitchColors.inkMuted,
    fontWeight: '500',
  },
  skillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  skillTag: {
    maxWidth: '100%',
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.paperSoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
  },
  trackOnSiteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: stitchColors.primary,
  },
  trackOnSiteText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    color: stitchColors.primary,
  },
  skillTagText: {
    fontSize: 11,
    color: '#475569',
    fontWeight: '500',
  },
  cardDivider: {
    height: 1,
    backgroundColor: stitchColors.paperSoft,
    marginBottom: 12,
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  cardBottomRowStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 12,
  },
  stipendCol: {
    width: '100%',
  },
  stipendColInline: {
    flex: 1,
    width: undefined,
  },
  applyPriceText: {
    fontSize: 11,
    color: stitchColors.sienna,
    fontWeight: '700',
    marginTop: 4,
    lineHeight: 15,
  },
  stipendLabel: {
    fontSize: 9.5,
    color: stitchColors.inkMuted,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  stipendAmount: {
    fontSize: 14.5,
    fontWeight: '800',
    color: stitchColors.emeraldTone,
    lineHeight: 20,
  },
  applyBtn: {
    backgroundColor: stitchColors.sienna,
    borderRadius: stitchRadius.button, // 16
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    ...stitchShadows.primary,
  },
  applyBtnFull: {
    width: '100%',
  },
  applyBtnText: {
    color: stitchColors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  linkActionsCol: {
    alignItems: 'center',
    gap: 6,
    width: '100%',
  },
  directSiteLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  directSiteLinkText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: stitchColors.primary,
    textDecorationLine: 'underline',
  },
  noRefundHintText: {
    fontSize: 10.5,
    color: stitchColors.inkMuted,
    marginTop: 8,
    lineHeight: 14,
  },

  // ── Immersive Stage Detail Screen Styles (§R3) ─────────────────────────────
  detailModalContainer: {
    flex: 1,
    backgroundColor: stitchColors.paper, // #FFFFFF
  },
  detailScroll: {
    flex: 1,
  },
  detailScrollContent: {
    paddingBottom: 110,
  },
  detailHeroContainer: {
    width: '100%',
    height: 290,
    position: 'relative',
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
    backgroundColor: stitchColors.ink,
  },
  detailHeroImage: {
    width: '100%',
    height: '100%',
  },
  detailHeroOverlay: {
    ...StyleSheet.absoluteFillObject,
  },
  detailFloatingHeader: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 48 : 36,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 10,
  },
  detailTopBarClean: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: stitchColors.paper,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.glassBorder,
    gap: 10,
  },
  detailTopBarTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 13.5,
    fontWeight: '700',
    color: stitchColors.inkMuted,
  },
  detailFlyerStage: {
    width: '100%',
    backgroundColor: stitchColors.paperSoft,
    alignItems: 'center',
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
  },
  detailFlyerFrame: {
    width: '100%',
    maxWidth: 680,
    alignSelf: 'center',
  },
  detailCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    ...stitchShadows.md,
  },
  detailHeaderActions: {
    flexDirection: 'row',
    gap: 10,
  },
  detailContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },

  // Feature 2: Workspace Photos
  workspaceSection: {
    marginBottom: 16,
  },
  workspaceTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: stitchColors.inkMuted,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  workspaceRow: {
    flexDirection: 'row',
    gap: 10,
  },
  workspaceThumbBox: {
    width: 74,
    height: 74,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.paperSoft,
    position: 'relative',
  },
  workspaceThumbImg: {
    width: '100%',
    height: '100%',
  },
  workspaceOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  workspaceOverlayText: {
    color: stitchColors.white,
    fontSize: 12,
    fontWeight: '800',
  },

  // Feature 3: Badges
  detailBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  domainPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: stitchColors.siennaBg,
    paddingHorizontal: 12,
    paddingVertical: 5.5,
    borderRadius: stitchRadius.full,
    flexShrink: 1,
  },
  domainPillText: {
    color: stitchColors.sienna,
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  aiMatchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 5.5,
    borderRadius: stitchRadius.full,
    flexShrink: 0,
  },
  aiMatchPillText: {
    color: stitchColors.emeraldTone,
    fontSize: 12,
    fontWeight: '700',
  },

  // Feature 4: Title & Direction
  detailJobTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: stitchColors.ink,
    lineHeight: 28,
    marginBottom: 12,
    letterSpacing: -0.4,
  },
  companyDirectionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.paperSoft,
  },
  companyInfoLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 180,
    paddingRight: 4,
  },
  detailCompanyName: {
    fontSize: 14.5,
    fontWeight: '700',
    color: stitchColors.ink,
  },
  detailCompanyLocation: {
    fontSize: 12,
    color: stitchColors.inkMuted,
  },
  directionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: stitchColors.siennaBg,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: stitchRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.18)',
  },
  directionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.sienna,
  },

  // Feature 5: Segmented Underline Tabs
  segmentedTabsContainer: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.paperSoft,
    marginTop: 14,
  },
  segmentedTab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    position: 'relative',
  },
  segmentedTabText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: stitchColors.inkMuted,
  },
  segmentedTabTextActive: {
    color: stitchColors.sienna,
    fontWeight: '700',
  },
  activeTabUnderline: {
    position: 'absolute',
    bottom: -1,
    left: 8,
    right: 8,
    height: 3,
    backgroundColor: stitchColors.sienna,
    borderRadius: 2,
  },

  // Feature 6: Metadata Grid
  metadataGridRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
    marginBottom: 6,
  },
  metadataCard: {
    flex: 1,
    backgroundColor: stitchColors.paperSoft,
    padding: 12,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  metadataCardLabel: {
    fontSize: 10.5,
    color: stitchColors.inkMuted,
    marginTop: 4,
    fontWeight: '500',
  },
  metadataCardValue: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.ink,
    marginTop: 2,
    textAlign: 'center',
  },

  // Feature 7: Tab Content & Description
  tabContentBlock: {
    marginTop: 14,
  },
  detailSection: {
    marginBottom: 16,
  },
  detailSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: stitchColors.ink,
    marginBottom: 8,
  },
  detailDescriptionText: {
    fontSize: 13.5,
    color: stitchColors.inkSoft,
    lineHeight: 22,
  },
  expandToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  expandToggleText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: stitchColors.sienna,
  },
  skillsTagWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  detailSkillChip: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: stitchColors.paperSoft,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  detailSkillChipMatched: {
    backgroundColor: stitchColors.siennaBg,
    borderColor: 'rgba(124, 58, 237, 0.25)',
  },
  detailSkillChipText: {
    flexShrink: 1,
    fontSize: 12,
    color: stitchColors.inkSoft,
    fontWeight: '500',
  },
  detailSkillChipTextMatched: {
    color: stitchColors.sienna,
    fontWeight: '700',
  },

  // Company Tab Elements
  companyKybCard: {
    backgroundColor: stitchColors.paperSoft,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  kybIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  kybTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: stitchColors.ink,
  },
  kybSubtitle: {
    fontSize: 11.5,
    color: stitchColors.inkMuted,
    marginTop: 2,
  },
  companyAddressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: stitchColors.paperSoft,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  companyAddressText: {
    fontSize: 12.5,
    color: stitchColors.inkSoft,
    flex: 1,
  },

  // AI Advice Tab Elements
  aiAdviceBanner: {
    backgroundColor: 'rgba(124, 58, 237, 0.06)',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.18)',
    marginBottom: 16,
  },
  aiAdviceBannerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: stitchColors.sienna,
  },
  aiAdviceScoreBadge: {
    fontSize: 11.5,
    fontWeight: '700',
    color: stitchColors.emeraldTone,
  },
  aiAdviceHeadline: {
    fontSize: 13,
    fontWeight: '600',
    color: stitchColors.ink,
    lineHeight: 18,
  },
  aiPointRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  aiPointText: {
    fontSize: 12.5,
    color: stitchColors.inkSoft,
    lineHeight: 18,
    flex: 1,
  },
  strategicAdviceBox: {
    backgroundColor: stitchColors.paperSoft,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    marginBottom: 16,
  },
  strategicAdviceTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: stitchColors.sienna,
  },
  strategicAdviceText: {
    fontSize: 12.5,
    color: stitchColors.inkSoft,
    lineHeight: 18,
  },
  officialCvTipBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.07)',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.20)',
    marginBottom: 16,
  },
  officialCvTipTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: stitchColors.emeraldTone,
    marginBottom: 4,
  },
  officialCvTipDesc: {
    fontSize: 12,
    color: stitchColors.inkSoft,
    lineHeight: 17,
  },

  // Feature 8: Recruiter Card
  recruiterCard: {
    backgroundColor: stitchColors.paper,
    borderRadius: 18,
    padding: 16,
    marginTop: 8,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    ...stitchShadows.card,
  },
  recruiterHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  recruiterAvatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: stitchColors.siennaBg,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.16)',
  },
  recruiterTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: stitchColors.ink,
  },
  recruiterSubtitle: {
    fontSize: 11.5,
    color: stitchColors.inkMuted,
    marginTop: 1,
  },
  recruiterActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  recruiterWhatsAppBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
  },
  recruiterWhatsAppText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: stitchColors.emeraldDeep,
  },
  recruiterEmailBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: stitchColors.siennaBg,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.20)',
  },
  recruiterEmailText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: stitchColors.sienna,
  },

  // Feature 9: Sticky Bottom Bar
  stickyBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: stitchColors.white,
    borderTopWidth: 1,
    borderTopColor: stitchColors.paperSoft,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 32 : 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    ...stitchShadows.floating,
  },
  stickyBottomBarStacked: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 10,
  },
  stipendValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  stipendPeriod: {
    fontSize: 12,
    color: stitchColors.inkMuted,
    fontWeight: '500',
  },
  stickyApplyBtn: {
    backgroundColor: stitchColors.sienna,
    borderRadius: stitchRadius.button, // 16
    paddingVertical: 13,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...stitchShadows.primary,
  },
  stickyApplyBtnText: {
    color: stitchColors.white,
    fontSize: 14.5,
    fontWeight: '700',
  },

  // Photo Preview Modal
  photoPreviewOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.90)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  photoPreviewContainer: {
    width: '100%',
    height: '88%',
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoPreviewImage: {
    width: '100%',
    height: '100%',
  },
  photoPreviewCloseBtn: {
    position: 'absolute',
    top: 32,
    right: 16,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
});

// Memoized: the tab container re-renders on every navigation tap, the list must not re-render with it.
const StagesScreenMemo = React.memo(StagesScreenBase);

export function StagesScreen(props: StagesScreenProps) {
  return <StagesScreenMemo {...props} />;
}
