import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_FIELD, fieldFromProfile, STUDY_FIELDS, STUDY_FIELD_LABELS, type StudyField } from './documentOutlines';
import {
  StyleSheet,
  View,
  Text,
  Pressable,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  Modal,
  TextInput,
  Linking,
  KeyboardAvoidingView,
  Platform,
  useWindowDimensions,
} from 'react-native';

import { FileText, Mail, Briefcase, GraduationCap, Sparkles, Edit3, Download, Trash2, Eye, X } from 'lucide-react-native';
import { authBaseUrl, authFetch, authClient, type StudentProfile } from '../auth/betterAuth';
import { stitchColors, stitchShadows, stitchRadius, fontFamilies } from '../../theme/stitch';
import { GradientText } from '../../ui/GlassComponents';
import { KeyboardSafeView } from '../../ui/KeyboardSafeView';
import { DocGenChat, type CareerContext, type GenAttachment } from './DocGenChat';
import { CvBuilderModal } from './CvBuilderModal';
import { CvJuryPanel } from './CvJuryPanel';
import { addUrlSource, uploadDocumentFile } from './documentFilesApi';
import { TemplateGallery } from './TemplateGallery';
import type { TemplateCard } from './templatesApi';
import { CvTemplatePreview } from '../stages/CvTemplatePreview';
import { CvExpandPill, CvFullPreviewModal } from '../stages/CvFullPreviewModal';
import { CvTemplatePickerButton } from '../stages/CvTemplatePickerButton';
import { exportOfficialCvPdf } from '../stages/pdfExportService';
import { loadCvLibrary, removeCvFromLibrary, saveCvToLibrary, savedCvTitle, updateCvInLibrary, type SavedCv } from '../stages/cvLibrary';
import { findCvTemplate, missingCvFields, type CvStyle, type CvTemplateId } from '../stages/cvHtml';
import { deleteCvPhoto, fetchCvPhoto, pickCvPhoto, saveCvPhoto } from '../stages/cvPhoto';
import type { OfficialCvData } from '../../types';
import { isFreeLaunch } from '../../config/launch';
import { PRICE_REPORT, PRICE_THESIS } from '../../types';
import { writeDocument } from './fullWritingApi';
import { AppAlert } from '../../ui/AppAlert';

const getDocBadgeTheme = (type: string) => {
  switch (type) {
    case 'cv':
      return { bg: 'rgba(99, 102, 241, 0.15)', text: stitchColors.secondary, border: 'rgba(255, 255, 255, 0.1)' };
    case 'lettre_motivation':
      return { bg: 'rgba(56, 189, 248, 0.15)', text: '#38BDF8', border: 'rgba(255, 255, 255, 0.1)' };
    case 'stage':
      return { bg: 'rgba(251, 191, 36, 0.15)', text: '#FBBF24', border: 'rgba(255, 255, 255, 0.1)' };
    case 'memoire':
      return { bg: 'rgba(168, 85, 247, 0.15)', text: '#C084FC', border: 'rgba(255, 255, 255, 0.1)' };
    default:
      return { bg: 'rgba(99, 102, 241, 0.15)', text: stitchColors.secondary, border: 'rgba(255, 255, 255, 0.1)' };
  }
};

const TYPE_TILES = [
  { key: 'cv', label: 'CV', Icon: FileText, color: '#60A5FA', tint: 'rgba(96,165,250,0.14)', hasAi: true, priceLabel: 'Inclus' },
  { key: 'lettre_motivation', label: 'Lettre IA', Icon: Mail, color: '#F472B6', tint: 'rgba(244,114,182,0.14)', hasAi: true, priceLabel: 'Inclus' },
  { key: 'stage', label: 'Rapport de stage', Icon: Briefcase, color: '#FBBF24', tint: 'rgba(251,191,36,0.14)', hasAi: true, get priceLabel() { return 'Plan gratuit · 2 000 FCFA'; } },
  { key: 'memoire', label: 'Mémoire Complet', Icon: GraduationCap, color: '#A855F7', tint: 'rgba(168,85,247,0.14)', hasAi: true, get priceLabel() { return 'Plan gratuit · dès 1 000 F/chapitre'; } },
] as const;

const SERIF = Platform.select({ ios: 'Georgia', android: 'serif', web: 'Georgia, serif' }) as string;
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', web: 'monospace' }) as string;
const SANS = fontFamilies.display;

type Document = {
  id: string;
  title: string;
  description?: string;
  template_type: string;
  font_family: string;
  line_spacing: number;
  margins: string;
  cover_template: string;
  cover_data: Record<string, any>;
  created_at: string;
  updated_at: string;
};

// Session cache so returning to the "Créer" tab renders instantly with zero loading flash.
let cachedDocumentsList: Document[] | null = null;
let cachedIaCreditsValue: number | null = null;
let cachedSavedCvsList: SavedCv[] | null = null;

type CreateStep = 'type-select' | 'form' | 'generating' | null;

type DocumentsScreenProps = {
  onEditDocument: (id: string) => void;
  /** Profile already loaded by the shell: used until (or if not) this screen's own fetch answers. */
  accountProfile?: StudentProfile | null;
};


// ─── Type cards ────────────────────────────────────────────────────────────────
// Each type is rendered in its own typographic voice — like a poster series.
// No emoji, no random color. The typography IS the personality.
const DOCUMENT_TYPES = [
  {
    key: 'cv',
    label: 'CV',
    kicker: 'Pour postuler',
    desc: 'Une page. Des faits. Format 2 colonnes officiel RH.',
    voice: 'sans' as const,
    voiceStyle: { fontFamily: SANS, fontWeight: '700' as const, letterSpacing: -0.5 },
    badge: 'OFFERT',
    hasAi: true,
  },
  {
    key: 'lettre_motivation',
    label: 'Lettre de motivation',
    kicker: 'Pour convaincre',
    desc: 'Une voix, une histoire, personnalisée selon l’entreprise.',
    voice: 'script' as const,
    voiceStyle: { fontFamily: SERIF, fontStyle: 'italic' as const, fontWeight: '500' as const },
    badge: 'OFFERT',
    hasAi: true,
  },
  {
    key: 'stage',
    label: 'Rapport de stage',
    kicker: 'Atelier complet 25-45 pages',
    desc: 'Rédaction assistée, plan académique structuré, remerciements et annexes.',
    voice: 'mono' as const,
    voiceStyle: { fontFamily: MONO, fontWeight: '500' as const, letterSpacing: 0.5 },
    get badge() { return 'Plan gratuit · 2 000 FCFA'; },
    hasAi: true,
  },
  {
    key: 'memoire',
    label: 'Mémoire',
    kicker: 'Thèse académique 50-100 pages',
    desc: 'Problématique, cadre théorique, méthodologie et bibliographie aux normes.',
    voice: 'display' as const,
    voiceStyle: { fontFamily: SERIF, fontWeight: '900' as const, letterSpacing: -1.5 },
    get badge() { return 'Plan gratuit · dès 1 000 F/chapitre'; },
    hasAi: true,
  },
] as const;


// ─── Skills common options ────────────────────────────────────────────────────
const COMMON_SKILLS = [
  'HTML / CSS', 'JavaScript', 'React', 'Node.js', 'Python',
  'SQL / Base de données', 'Git / GitHub', 'Figma / UI Design',
  'Analyse de données', 'Marketing digital', 'Communication',
  'Travail en équipe', 'Gestion de projet', 'Excel / Tableur',
  'Power BI', 'Réseaux sociaux',
];

function DocumentsScreenBase({ onEditDocument, accountProfile }: DocumentsScreenProps) {
  const { width } = useWindowDimensions();
  const isCompact = width < 370;
  const isWide = width >= 720;

  const [documents, setDocuments] = useState<Document[]>(() => cachedDocumentsList ?? []);
  const [loading, setLoading] = useState(() => cachedDocumentsList === null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Create flow state
  const [createStep, setCreateStep] = useState<CreateStep>(null);
  const [selectedType, setSelectedType] = useState<string | null>(null);

  // Form state — shared
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [studyField, setStudyField] = useState<StudyField | null>(null);
  // Module 24: report template of the student's school (optional).
  const [pickedTemplate, setPickedTemplate] = useState<TemplateCard | null>(null);
  const [galleryVisible, setGalleryVisible] = useState(false);
  const [creating, setCreating] = useState(false);
  const [iaCredits, setIaCredits] = useState<number | null>(() => cachedIaCreditsValue);
  const [fetchedProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const studentProfile = fetchedProfile ?? accountProfile ?? null;

  // CV form state
  const [cvFullName, setCvFullName] = useState('');
  const [cvUniversity, setCvUniversity] = useState('');
  const [cvFaculty, setCvFaculty] = useState('');
  const [cvLevel, setCvLevel] = useState('');
  const [cvPosition, setCvPosition] = useState('');
  const [cvSkills, setCvSkills] = useState<string[]>([]);
  const [cvLanguages, setCvLanguages] = useState<string[]>([]);
  const [cvExperiences, setCvExperiences] = useState<string[]>(['']);

  // Lettre form state
  const [lettrePosition, setLettrePosition] = useState('');
  const [lettreCompany, setLettreCompany] = useState('');
  const [lettreSector, setLettreSector] = useState('');
  const [lettreMotivation, setLettreMotivation] = useState('');

  // AI generation state
  const [generating, setGenerating] = useState(false);
  // Guided "one conversation -> full document" flow (stage / mémoire / vierge).
  const [genChatVisible, setGenChatVisible] = useState(false);
  const [generatingFull, setGeneratingFull] = useState(false);
  const [cvPreviewVisible, setCvPreviewVisible] = useState(false);
  const [cvBuilderVisible, setCvBuilderVisible] = useState(false);
  const [builderKind, setBuilderKind] = useState<'cv' | 'lettre_motivation'>('cv');
  // Layout of the official CV and the student's photo (kept for this session only).
  const [cvTemplate, setCvTemplate] = useState<CvTemplateId>('classic');
  const [cvPhoto, setCvPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  // CV library: every CV generated for a job, plus the one being previewed.
  const [savedCvs, setSavedCvs] = useState<SavedCv[]>(() => cachedSavedCvsList ?? []);
  const [selectedSavedCv, setSelectedSavedCv] = useState<SavedCv | null>(null);
  // Full-screen preview of a CV, opened from the saved-CV sheet or the official-CV sheet.
  const [cvFullPreview, setCvFullPreview] = useState<{ source: 'saved' | 'official'; cv: OfficialCvData; template: CvTemplateId; style: CvStyle | null } | null>(null);
  const [savedCvTab, setSavedCvTab] = useState<'preview' | 'jury'>('preview');

  // Jury verdicts and corrections are kept in "Mes CV" at once (local library).
  const patchSavedCv = (id: string, patch: Partial<Omit<SavedCv, 'id' | 'createdAt'>>) => {
    setSelectedSavedCv((current) => (current && current.id === id ? { ...current, ...patch } : current));
    setSavedCvs((list) => list.map((cv) => (cv.id === id ? { ...cv, ...patch } : cv)));
    void updateCvInLibrary(id, patch).catch(() => AppAlert.alert('Mes CV', 'Ce changement n’a pas pu être enregistré.'));
  };

  // Only what the profile really knows: missing fields print "[à compléter]".
  const officialCvData: OfficialCvData = useMemo(() => {
    const nameParts = (studentProfile?.name || '').trim().split(/\s+/).filter(Boolean);
    const level = studentProfile?.level?.trim() || '';
    const faculty = studentProfile?.faculty?.trim() || '';
    return {
      titrePoste: faculty ? `Étudiant en ${faculty}` : '',
      photoUrl: cvPhoto || undefined,
      detailsPersonnels: {
        nom: nameParts[0] || '',
        prenom: nameParts.slice(1).join(' '),
        email: studentProfile?.email || '',
        telephone: studentProfile?.whatsappPhone || studentProfile?.phone || '',
      },
      experiences: [],
      formations: level || studentProfile?.university
        ? [{ diplome: [level, faculty].filter(Boolean).join(' en '), etablissement: studentProfile?.university || '', ville: '', periode: 'En cours' }]
        : [],
      competences: {
        professionnelles: studentProfile?.skills?.length ? studentProfile.skills : [],
        habilitesRelationnelles: [],
        logiciels: [],
      },
      langues: [],
      loisirs: [],
    };
  }, [studentProfile, cvPhoto]);

  const selectedTemplate = findCvTemplate(cvTemplate);

  const onPickPhoto = async () => {
    try {
      setPhotoBusy(true);
      const dataUri = await pickCvPhoto();
      if (!dataUri) return;
      await saveCvPhoto(dataUri);
      setCvPhoto(dataUri);
    } catch (err: any) {
      AppAlert.alert('Photo', err?.message || 'Impossible d’ajouter la photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const onRemovePhoto = async () => {
    try {
      setPhotoBusy(true);
      await deleteCvPhoto();
      setCvPhoto(null);
    } catch (err: any) {
      AppAlert.alert('Photo', err?.message || 'Impossible de retirer la photo.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const renderPhotoControls = () => (
    <View style={styles.cvPhotoRow}>
      <Pressable
        style={({ pressed }) => [styles.cvPhotoBtn, pressed && { opacity: 0.88 }, photoBusy && styles.buttonDisabled]}
        onPress={onPickPhoto}
        disabled={photoBusy}
      >
        {photoBusy ? <ActivityIndicator size="small" color={stitchColors.primary} /> : null}
        <Text style={styles.cvPhotoBtnText}>{cvPhoto ? 'Changer ma photo' : 'Ajouter ma photo'}</Text>
      </Pressable>
      {cvPhoto ? (
        <Pressable onPress={onRemovePhoto} disabled={photoBusy} style={styles.cvPhotoRemove}>
          <Text style={styles.cvPhotoRemoveText}>Retirer</Text>
        </Pressable>
      ) : null}
    </View>
  );

  const guessedField = useMemo(
    () => fieldFromProfile(studentProfile?.faculty, studentProfile?.level, studentProfile?.university),
    [studentProfile],
  );
  const effectiveField: StudyField = studyField ?? guessedField ?? DEFAULT_FIELD;
  const isAcademicType = selectedType === 'stage' || selectedType === 'memoire';

  // ─── Fetch ────────────────────────────────────────────────────────────────────
  const fetchDocuments = useCallback(async (isRefresh = false) => {
    try {
      if (!isRefresh && cachedDocumentsList === null) setLoading(true);
      setError('');
      const res = await authFetch('/api/mobile/documents');
      if (!res.ok) throw new Error('Impossible de récupérer vos documents.');
      const data = await res.json();
      const nextDocs = data.documents || [];
      cachedDocumentsList = nextDocs;
      setDocuments(nextDocs);
    } catch (err: any) {
      if (cachedDocumentsList === null) {
        setError(err.message || 'Erreur de connexion.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const fetchIaCredits = useCallback(async () => {
    try {
      const res = await authFetch('/api/mobile/account');
      if (res.ok) {
        const data = await res.json();
        const nextCredits = data.wallet?.iaCredits ?? 0;
        cachedIaCreditsValue = nextCredits;
        setIaCredits(nextCredits);
        setStudentProfile(data.user ?? null);
      }
    } catch {}
  }, []);

  useEffect(() => {
    void fetchDocuments();
    void fetchIaCredits();
    fetchCvPhoto().then(setCvPhoto).catch(() => {});
    loadCvLibrary().then((list) => {
      cachedSavedCvsList = list;
      setSavedCvs(list);
    }).catch(() => {});
  }, [fetchDocuments, fetchIaCredits]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void fetchDocuments(true);
    void fetchIaCredits();
  }, [fetchDocuments, fetchIaCredits]);

  // A CV follows its own path (like an application), not the document editor.
  const chooseType = (key: string) => {
    if (key === 'cv' || key === 'lettre_motivation') {
      setBuilderKind(key);
      setCreateStep(null);
      setCvBuilderVisible(true);
      return;
    }
    setSelectedType(key);
    setCreateStep('form');
  };

  // ─── Reset form ───────────────────────────────────────────────────────────────
  const resetForm = () => {
    setNewTitle(''); setNewDesc('');
    setCvFullName(''); setCvUniversity(''); setCvFaculty('');
    setCvLevel(''); setCvPosition('');
    setCvSkills([]); setCvLanguages([]); setCvExperiences(['']);
    setLettrePosition(''); setLettreCompany(''); setLettreSector('');
    setLettreMotivation('');
    setSelectedType(null);
    setStudyField(null);
    setPickedTemplate(null);
    setCreateStep(null);
  };

  // ─── Create + generate the WHOLE document from the onboarding chat ──────────
  const openGenChat = () => {
    if (!newTitle.trim()) {
      AppAlert.alert('Titre requis', 'Donne un titre à ton document.');
      return;
    }
    setGenChatVisible(true);
  };

  // First part free once per account; when it is used, the student chooses to pay
  // for the whole document or keeps the empty outline.
  const writeFirstPart = async (
    documentId: string,
    documentType: string,
    messages: Array<{ role: 'user' | 'assistant'; content: string }>,
  ) => {
    let result = await writeDocument({ documentId, documentType, scope: 'first_part', messages });
    if (!result.ok && result.code === 'FIRST_PART_USED') {
      const accepted = await new Promise<boolean>((resolve) => {
        AppAlert.alert(
          'Première partie déjà utilisée',
          `La rédaction complète de ce document coûte ${(result as { price?: number }).price?.toLocaleString('fr-FR') ?? ''} FCFA, débités de ton solde.`,
          [
            { text: 'Plus tard', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Payer', onPress: () => resolve(true) },
          ],
          { onDismiss: () => resolve(false) },
        );
      });
      if (!accepted) return;
      result = await writeDocument({ documentId, documentType, scope: 'full', messages });
    }
    if (!result.ok) {
      AppAlert.alert('Rédaction impossible', `${result.message}\n\nTon document est créé avec son plan.`);
    }
  };

  const handleGenerateFull = async (
    messages: Array<{ role: 'user' | 'assistant'; content: string }>,
    attachments: GenAttachment[] = [],
    careerContext: CareerContext = { offer: null, background: null },
  ) => {
    if (!selectedType) return;
    setGeneratingFull(true);
    let createdId: string | null = null;
    try {
      // 1. Create the document (sections come from the template).
      const createRes = await authFetch('/api/mobile/documents', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          description: newDesc.trim(),
          templateType: selectedType,
          field: isAcademicType ? effectiveField : undefined,
          templateId: isAcademicType && pickedTemplate ? pickedTemplate.id : undefined,
        }),
      });
      if (!createRes.ok) {
        const err = await createRes.json().catch(() => ({ error: 'Erreur' }));
        throw new Error(err.error || 'Erreur lors de la création.');
      }
      const { document: doc } = await createRes.json();
      createdId = doc.id;

      // 2. Send the student's files and reference links: the generation reads them.
      const unreadable: string[] = [];
      for (const attachment of attachments) {
        const name = attachment.type === 'url' ? attachment.url : attachment.picked.name;
        try {
          const source = attachment.type === 'url'
            ? await addUrlSource(doc.id, attachment.url, attachment.role)
            : await uploadDocumentFile(doc.id, attachment.picked, 'source', undefined, attachment.role);
          if (source.status !== 'ready') unreadable.push(`${name} : ${source.error || 'lecture impossible'}`);
        } catch (error) {
          unreadable.push(`${name} : ${error instanceof Error ? error.message : 'envoi impossible'}`);
        }
      }
      if (unreadable.length > 0) {
        AppAlert.alert(
          'Documents non pris en compte',
          `${unreadable.join('\n')}\n\nLa rédaction continue sans eux. Tu pourras les rajouter dans l’onglet Sources du document.`,
        );
      }

      const isCareerDocument = selectedType === 'cv' || selectedType === 'lettre_motivation';
      if (!isCareerDocument) {
        await writeFirstPart(doc.id, selectedType, messages);
        return;
      }
      const generationId = `${selectedType}-${doc.id}-${Date.now()}`;
      const genRes = await authFetch(
        '/api/mobile/documents/generate',
        {
        method: 'POST',
        body: JSON.stringify({
          type: isCareerDocument ? selectedType : undefined,
          messages,
          answers: isCareerDocument
            ? {
                conversation: messages.map((message) => `${message.role}: ${message.content}`).join('\n'),
                fullName: studentProfile?.name ?? '',
                email: studentProfile?.email ?? '',
                phone: studentProfile?.phone ?? '',
                university: studentProfile?.university ?? '',
                faculty: studentProfile?.faculty ?? '',
                level: studentProfile?.level ?? '',
              }
            : undefined,
          documentId: doc.id,
          documentType: selectedType,
          generationId,
          ...(isCareerDocument ? careerContext : {}),
        }),
      });
      if (genRes.ok) {
        const genData = await genRes.json().catch(() => ({}));
        if (genData.remainingCredits !== undefined) setIaCredits(genData.remainingCredits);
      } else {
        // Document exists — open it anyway so the work isn't lost.
        const err = await genRes.json().catch(() => ({ error: '' }));
        AppAlert.alert(
          'Génération partielle',
          err.error || "L'IA n'a pas pu tout rédiger. Le document est créé, tu peux le compléter.",
        );
      }
    } catch (err: any) {
      AppAlert.alert('Erreur', err.message || 'Une erreur est survenue.');
    } finally {
      setGeneratingFull(false);
      setGenChatVisible(false);
      resetForm();
      fetchDocuments();
      if (createdId) onEditDocument(createdId);
    }
  };

  // ─── Create without AI ──────────────────────────────────────────────────────
  const handleCreate = async () => {
    if (!selectedType || !newTitle.trim()) {
      AppAlert.alert('Titre requis', 'Donne un titre à ton document.');
      return;
    }

    setCreating(true);
    try {
      const res = await authFetch('/api/mobile/documents', {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          description: newDesc.trim(),
          templateType: selectedType,
          field: isAcademicType ? effectiveField : undefined,
          templateId: isAcademicType && pickedTemplate ? pickedTemplate.id : undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Erreur' }));
        throw new Error(err.error || 'Erreur lors de la création.');
      }

      const { document: doc } = await res.json();
      resetForm();
      fetchDocuments();
      onEditDocument(doc.id);
    } catch (err: any) {
      AppAlert.alert('Erreur de création', err.message);
    } finally {
      setCreating(false);
    }
  };

  // ─── Toggle skill/language tag ────────────────────────────────────────────────
  const toggleTag = (tag: string, current: string[], setter: (v: string[]) => void) => {
    if (current.includes(tag)) {
      setter(current.filter((t) => t !== tag));
    } else {
      setter([...current, tag]);
    }
  };

  // ─── Template label helper ───────────────────────────────────────────────────
  const templateLabel = (t: string) => {
    if (t === 'cv') return 'CV';
    if (t === 'lettre_motivation') return 'Lettre de motivation';
    if (t === 'memoire') return 'Mémoire';
    if (t === 'blank') return 'Personnalisé';
    return 'Stage';
  };

  // Rapports de stage get their own section; the rest stays under "Mes documents récents".
  const reportDocs = documents.filter((doc) => doc.template_type === 'stage');
  const otherDocs = documents.filter((doc) => doc.template_type !== 'stage');

  // ─── Render ─────────────────────────────────────────────────────────────────
  if (loading && documents.length === 0) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={stitchColors.emeraldTone} />
        <Text style={styles.loadingText}>Chargement de vos documents...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[stitchColors.primary]}
          tintColor={stitchColors.primary}
        />
      }
    >
      {/* Header — greeting + gradient question */}
      <View style={styles.header}>
        <Text style={styles.greeting}>Atelier de rédaction</Text>
        <GradientText text="Qu'écris-tu aujourd'hui ?" size={isCompact ? 21 : 26} weight="700" style={styles.headerQuestion} />
        {iaCredits !== null && iaCredits > 0 && (
          <View style={styles.creditsPill}>
            <Sparkles size={12} color={stitchColors.sienna} strokeWidth={2} />
            <Text style={styles.creditsPillText}>{iaCredits} crédits IA</Text>
          </View>
        )}
      </View>

      {/* Options de rédaction — icon tile grid */}
      <View style={styles.optionsCard}>
        <Text style={styles.optionsTitle}>Options de rédaction</Text>
        <View style={styles.tileGrid}>
          {TYPE_TILES.map((tile) => (
            <Pressable
              key={tile.key}
              style={({ pressed }) => [styles.tile, isWide && styles.tileWide, pressed && styles.tilePressed]}
              onPress={() => chooseType(tile.key)}
            >
              <View style={[styles.tileIcon, { backgroundColor: tile.tint }]}>
                <tile.Icon size={20} color={tile.color} strokeWidth={2} />
              </View>
              <Text style={styles.tileLabel} numberOfLines={2}>{tile.label}</Text>
              {tile.hasAi ? <Text style={styles.tileBadge}>IA</Text> : null}
            </Pressable>
          ))}
        </View>
      </View>

      {/* ── Vitrine CV Officiel RH : choix du gabarit et de la photo ──── */}
      <View style={styles.cvShowcaseCard}>
        <View style={styles.cvShowcaseHeader}>
          <View style={styles.cvShowcaseBadge}>
            <Sparkles size={11} color={stitchColors.primary} />
            <Text style={styles.cvShowcaseBadgeText}>Modèle {selectedTemplate.label}</Text>
          </View>
          <Text style={styles.cvShowcaseFormat}>{selectedTemplate.description}</Text>
        </View>
        <Text style={styles.cvShowcaseTitle}>Curriculum vitae</Text>
        <Text style={styles.cvShowcaseDesc}>
          Choisis la mise en page, ajoute ta photo. Ce qui manque reste marqué [à compléter].
        </Text>
        <View style={styles.cvTemplateGallery}>
          <CvTemplatePickerButton value={cvTemplate} onChange={setCvTemplate} />
        </View>
        {renderPhotoControls()}
        <View style={styles.cvShowcaseActions}>
          <Pressable
            style={({ pressed }) => [styles.cvPreviewBtn, pressed && { opacity: 0.88 }]}
            onPress={() => setCvPreviewVisible(true)}
          >
            <Eye size={15} color={stitchColors.white} strokeWidth={2.2} style={{ marginRight: 6 }} />
            <Text style={styles.cvPreviewBtnText}>Aperçu du CV Officiel RH</Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.sectionLabel}>Mes CV</Text>
      {savedCvs.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>Aucun CV enregistré</Text>
          <Text style={styles.emptyText}>
            Chaque CV créé pour une candidature ou exporté en PDF apparaît ici.
          </Text>
        </View>
      ) : (
        <View style={styles.listContainer}>
          {savedCvs.map((cv) => (
            <View key={cv.id} style={styles.documentCard}>
              <View style={styles.cardHeader}>
                <View style={[styles.templateBadge, { backgroundColor: 'rgba(99, 102, 241, 0.15)', borderColor: 'rgba(255, 255, 255, 0.1)' }]}>
                  <Text style={[styles.templateBadgeText, { color: stitchColors.secondary }]}>
                    {cv.jobId ? 'Candidature' : 'CV général'}
                  </Text>
                </View>
                <Text style={styles.cardDate}>
                  {new Date(cv.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                </Text>
              </View>
              <Text style={styles.cardTitle}>{savedCvTitle(cv)}</Text>
              <Pressable
                testID={`saved-cv-jury-${cv.id}`}
                onPress={() => { setSavedCvTab('jury'); setSelectedSavedCv(cv); }}
                style={styles.juryLink}
              >
                <Text style={styles.juryLinkText}>
                  {cv.review ? `Jury : ${cv.review.score}/7 retiennent ce CV · revoir` : 'Faire juger ce CV'}
                </Text>
              </Pressable>
              <View style={styles.cardActions}>
                <Pressable style={[styles.actionButton, styles.editButton]} onPress={() => { setSavedCvTab('preview'); setSelectedSavedCv(cv); }}>
                  <Eye size={13} color={stitchColors.white} strokeWidth={2.2} style={{ marginRight: 6 }} />
                  <Text style={styles.editButtonText}>Voir</Text>
                </Pressable>
                <Pressable
                  style={[styles.actionButton, styles.pdfButton]}
                  onPress={async () => {
                    try {
                      await exportOfficialCvPdf(cv.officialCv, cv.templateId, cv.style);
                    } catch {
                      AppAlert.alert('Erreur', 'Impossible d’exporter ce CV.');
                    }
                  }}
                >
                  <Download size={13} color="#38BDF8" strokeWidth={2.2} style={{ marginRight: 6 }} />
                  <Text style={styles.pdfButtonText}>PDF</Text>
                </Pressable>
                <Pressable
                  style={[styles.actionButton, styles.deleteButton]}
                  onPress={() => {
                    AppAlert.alert('Confirmer', `Supprimer le CV « ${savedCvTitle(cv)} » ?`, [
                      { text: 'Annuler', style: 'cancel' },
                      {
                        text: 'Supprimer', style: 'destructive',
                        onPress: async () => {
                          const next = await removeCvFromLibrary(cv.id);
                          setSavedCvs(next);
                        },
                      },
                    ]);
                  }}
                >
                  <Trash2 size={14} color={stitchColors.error} strokeWidth={1.8} />
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}

      <Text style={styles.sectionLabel}>Mes rapports de stage</Text>
      {reportDocs.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>Aucun rapport de stage</Text>
          <Text style={styles.emptyText}>Tes rapports de stage créés apparaissent ici.</Text>
        </View>
      ) : (
        <View style={styles.listContainer}>
          {reportDocs.map((doc) => (
            <View key={doc.id} style={styles.documentCard}>
              <View style={styles.cardHeader}>
                <View style={[styles.templateBadge, { backgroundColor: 'rgba(251, 191, 36, 0.15)', borderColor: 'rgba(255, 255, 255, 0.1)' }]}>
                  <Text style={[styles.templateBadgeText, { color: '#FBBF24' }]}>Rapport de stage</Text>
                </View>
                <Text style={styles.cardDate}>
                  {new Date(doc.updated_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
                </Text>
              </View>
              <Text style={styles.cardTitle}>{doc.title}</Text>
              <View style={styles.cardActions}>
                <Pressable style={[styles.actionButton, styles.editButton]} onPress={() => onEditDocument(doc.id)}>
                  <Edit3 size={13} color={stitchColors.white} strokeWidth={2.2} style={{ marginRight: 6 }} />
                  <Text style={styles.editButtonText}>Éditer</Text>
                </Pressable>
                <Pressable
                  style={[styles.actionButton, styles.deleteButton]}
                  onPress={() => {
                    AppAlert.alert('Confirmer', `Supprimer "${doc.title}" ?`, [
                      { text: 'Annuler', style: 'cancel' },
                      {
                        text: 'Supprimer', style: 'destructive',
                        onPress: async () => {
                          try {
                            await authFetch(`/api/mobile/documents/${doc.id}`, { method: 'DELETE' });
                            setDocuments((p) => p.filter((d) => d.id !== doc.id));
                          } catch { AppAlert.alert('Erreur', 'Suppression impossible.'); }
                        },
                      },
                    ]);
                  }}
                >
                  <Trash2 size={14} color={stitchColors.error} strokeWidth={1.8} />
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      )}

      <Text style={styles.sectionLabel}>Mes documents récents</Text>

      {error ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryButton} onPress={() => void fetchDocuments()}>
            <Text style={styles.retryText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : documents.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>Aucun document récent</Text>
          <Text style={styles.emptyText}>
            Commence par créer un CV ou une lettre ci-dessus.
          </Text>
        </View>
      ) : (
        <View style={styles.listContainer}>
          {otherDocs.map((doc) => {
            const dateStr = new Date(doc.updated_at).toLocaleDateString('fr-FR', {
              day: 'numeric', month: 'short',
            });
            const badgeTheme = getDocBadgeTheme(doc.template_type);
            return (
              <View key={doc.id} style={styles.documentCard}>
                <View style={styles.cardHeader}>
                  <View style={[styles.templateBadge, {
                    backgroundColor: badgeTheme.bg,
                    borderColor: badgeTheme.border,
                  }]}>
                    <Text style={[styles.templateBadgeText, {
                      color: badgeTheme.text,
                    }]}>{templateLabel(doc.template_type)}</Text>
                  </View>
                  <Text style={styles.cardDate}>{dateStr}</Text>
                </View>
                <Text style={styles.cardTitle}>{doc.title}</Text>
                <View style={styles.cardActions}>
                  <Pressable style={[styles.actionButton, styles.editButton]} onPress={() => onEditDocument(doc.id)}>
                    <Edit3 size={13} color={stitchColors.white} strokeWidth={2.2} style={{ marginRight: 6 }} />
                    <Text style={styles.editButtonText}>Éditer</Text>
                  </Pressable>
                  <Pressable style={[styles.actionButton, styles.pdfButton]} onPress={() => {
                    AppAlert.alert('Ouvrir', 'Veuillez ouvrir le document en cliquant sur "Éditer" pour générer et exporter le PDF nativement.');
                  }}>
                    <Download size={13} color="#38BDF8" strokeWidth={2.2} style={{ marginRight: 6 }} />
                    <Text style={styles.pdfButtonText}>PDF</Text>
                  </Pressable>
                  <Pressable style={[styles.actionButton, styles.deleteButton]} onPress={() => {
                    AppAlert.alert('Confirmer', `Supprimer "${doc.title}" ?`, [
                      { text: 'Annuler', style: 'cancel' },
                      {
                        text: 'Supprimer', style: 'destructive',
                        onPress: async () => {
                          try {
                            await authFetch(`/api/mobile/documents/${doc.id}`, { method: 'DELETE' });
                            setDocuments((p) => p.filter((d) => d.id !== doc.id));
                          } catch { AppAlert.alert('Erreur', 'Suppression impossible.'); }
                        },
                      },
                    ]);
                  }}>
                    <Trash2 size={14} color={stitchColors.error} strokeWidth={1.8} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* ─── SAVED CV PREVIEW ──────────────────────────────────────────── */}
      {selectedSavedCv !== null && (
      <Modal
        visible={selectedSavedCv !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedSavedCv(null)}
      >
        <CvFullPreviewModal
          visible={cvFullPreview?.source === 'saved'}
          onClose={() => setCvFullPreview(null)}
          cv={cvFullPreview?.cv}
          template={cvFullPreview?.template ?? 'classic'}
          style={cvFullPreview?.style}
        />
        <View style={styles.officialCvModalOverlay}>
          <View style={styles.officialCvModalSheet}>
            <View style={styles.officialCvModalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.officialCvModalTitle} numberOfLines={2}>
                  {selectedSavedCv ? savedCvTitle(selectedSavedCv) : ''}
                </Text>
                <Text style={styles.officialCvModalSub}>
                  {selectedSavedCv ? `Modèle ${findCvTemplate(selectedSavedCv.templateId).label}` : ''}
                </Text>
              </View>
              <Pressable style={styles.officialCvCloseBtn} onPress={() => setSelectedSavedCv(null)}>
                <X size={18} color={stitchColors.ink} />
              </Pressable>
            </View>
            {selectedSavedCv ? (
              <>
                <View style={styles.savedCvTabs}>
                  <Pressable testID="saved-cv-tab-preview" style={[styles.savedCvTab, savedCvTab === 'preview' && styles.savedCvTabOn]} onPress={() => setSavedCvTab('preview')}>
                    <Text style={styles.savedCvTabText}>Aperçu</Text>
                  </Pressable>
                  <Pressable testID="saved-cv-tab-jury" style={[styles.savedCvTab, savedCvTab === 'jury' && styles.savedCvTabOn]} onPress={() => setSavedCvTab('jury')}>
                    <Text style={styles.savedCvTabText}>{selectedSavedCv.review ? `Jury ${selectedSavedCv.review.score}/7` : 'Jury'}</Text>
                  </Pressable>
                </View>
                {savedCvTab === 'jury' ? (
                  <ScrollView style={styles.officialCvPreviewBox} contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
                    <CvJuryPanel
                      cv={selectedSavedCv.officialCv}
                      template={selectedSavedCv.templateId}
                      offer={selectedSavedCv.offer ?? null}
                      sourceGenerationId={selectedSavedCv.sourceGenerationId}
                      review={selectedSavedCv.review}
                      previousScore={selectedSavedCv.previousScore}
                      student={{
                        fullName: studentProfile?.name || undefined,
                        university: studentProfile?.university || undefined,
                        major: studentProfile?.faculty || undefined,
                        educationLevel: studentProfile?.level || undefined,
                        skills: studentProfile?.skills ?? [],
                      }}
                      onReviewed={(review, previousScore) => patchSavedCv(selectedSavedCv.id, { review, previousScore })}
                      onCorrected={(officialCv, sourceGenerationId) => patchSavedCv(selectedSavedCv.id, { officialCv, sourceGenerationId })}
                      onSwitchToAts={() => { patchSavedCv(selectedSavedCv.id, { templateId: 'ats' }); setSavedCvTab('preview'); }}
                      onCreditsChange={setIaCredits}
                    />
                  </ScrollView>
                ) : (
                  <View style={styles.officialCvPreviewBox}>
                    <CvTemplatePreview cv={selectedSavedCv.officialCv} template={selectedSavedCv.templateId} style={selectedSavedCv.style} />
                    <CvExpandPill testID="saved-cv-fullscreen" onPress={() => setCvFullPreview({ source: 'saved', cv: selectedSavedCv.officialCv, template: selectedSavedCv.templateId, style: selectedSavedCv.style ?? null })} />
                  </View>
                )}
                <View style={styles.officialCvFooter}>
                  <Pressable
                    style={({ pressed }) => [styles.officialCvDownloadBtn, pressed && { opacity: 0.88 }]}
                    onPress={async () => {
                      try {
                        await exportOfficialCvPdf(selectedSavedCv.officialCv, selectedSavedCv.templateId, selectedSavedCv.style);
                      } catch {
                        AppAlert.alert('Erreur', 'Impossible d’exporter ce CV.');
                      }
                    }}
                  >
                    <Download size={15} color={stitchColors.white} strokeWidth={2.2} />
                    <Text style={styles.officialCvDownloadBtnText}>Télécharger le PDF</Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
      )}

      {/* ─── TYPE SELECTOR MODAL — Editorial poster series ─────────────── */}
      <Modal
        visible={createStep === 'type-select'}
        transparent animationType="slide"
        onRequestClose={resetForm}
        statusBarTranslucent
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={styles.modalBackdropDismiss} onPress={resetForm} />
          <View style={styles.posterSheet}>
            <View style={styles.modalHandle} />

            {/* Scrollable content */}
            <ScrollView
              style={styles.posterScroll}
              contentContainerStyle={styles.posterScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* Editorial header */}
              <View style={styles.posterHeader}>
                <Text style={styles.posterEyebrow}>DOSSIER · No. 01</Text>
                <View style={styles.posterHeaderRule} />
                <Text style={styles.posterTitle}>Que veux-tu écrire ?</Text>
                <Text style={styles.posterSubtitle}>
                  Quatre intentions, quatre voix. Choisis celle qui te ressemble.
                </Text>
              </View>

              {/* The poster grid */}
              <View style={styles.posterGrid}>
                {DOCUMENT_TYPES.map((t, i) => (
                  <Pressable
                    key={t.key}
                    style={({ pressed }) => [
                      styles.posterCard,
                      i % 2 === 0 ? styles.posterCardLeft : styles.posterCardRight,
                      pressed && styles.posterCardPressed,
                    ]}
                    onPress={() => chooseType(t.key)}
                  >
                    {/* Folio number — sets the editorial tone */}
                    <Text style={styles.posterFolio}>— 0{i + 1}</Text>

                    {/* The typographic statement — this is the signature */}
                    <Text
                      style={[styles.posterVoice, t.voiceStyle]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {t.label}
                    </Text>

                    {/* Kicker + description */}
                    <View style={styles.posterKickerRow}>
                      <View style={styles.posterKickerRule} />
                      <Text style={styles.posterKicker}>{t.kicker.toUpperCase()}</Text>
                    </View>
                    <Text style={styles.posterDesc}>{t.desc}</Text>

                    {/* Footer with IA badge if applicable */}
                    <View style={styles.posterFooter}>
                      {t.badge ? (
                        <View style={styles.posterAiBadge}>
                          <Text style={styles.posterAiBadgeText}>✦ {t.badge}</Text>
                        </View>
                      ) : (
                        <View style={styles.posterDot} />
                      )}
                      <Text style={styles.posterArrow}>→</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            </ScrollView>

            {/* Sticky footer with the close button — always visible */}
            <View style={styles.posterFooterBar}>
              <View style={styles.posterFooterRule} />
              <Pressable style={styles.posterCloseBtn} onPress={resetForm}>
                <Text style={styles.posterCloseBtnText}>Annuler</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ─── FORM MODAL — Editorial form ────────────────────────────────── */}
      <Modal
        visible={createStep === 'form'}
        transparent animationType="slide"
        onRequestClose={resetForm}
        statusBarTranslucent
      >
        <KeyboardSafeView
          style={{ flex: 1 }}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 24}
        >
          <View style={styles.modalBackdrop}>
            {/* Backdrop tap area — top half dismisses */}
            <Pressable style={styles.modalBackdropDismiss} onPress={resetForm} />
            <View style={styles.formSheet}>
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={styles.formScrollContent}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="interactive"
              >
                <View style={styles.modalHandle} />

                {/* Editorial header for form */}
                <View style={styles.formHeader}>
                  <View style={styles.formHeaderTopRow}>
                    <Text style={styles.formEyebrow}>DOSSIER · No. 0{DOCUMENT_TYPES.findIndex(t => t.key === selectedType) + 1}</Text>
                    <Pressable onPress={resetForm} hitSlop={12}>
                      <Text style={styles.formCloseLink}>✕ Fermer</Text>
                    </Pressable>
                  </View>
                  <View style={styles.formHeaderRule} />
                  {(() => {
                    const t = DOCUMENT_TYPES.find(d => d.key === selectedType);
                    if (!t) return <Text style={styles.formTitle}>Créer un document</Text>;
                    return (
                      <>
                        <Text style={[styles.formTitle, t.voiceStyle]} numberOfLines={1} adjustsFontSizeToFit>
                          {t.label}
                        </Text>
                        <Text style={styles.formKicker}>{t.kicker.toUpperCase()}</Text>
                      </>
                    );
                  })()}
                </View>

                {/* Title */}
                <Text style={styles.fieldLabel}>TITRE DU DOCUMENT</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="Ex: CV - Miguel Melago"
                  placeholderTextColor={stitchColors.inkSubtle}
                  value={newTitle}
                  onChangeText={setNewTitle}
                />

                {isAcademicType && (
                  <>
                    <Text style={styles.fieldLabel}>MODÈLE DE TON ÉTABLISSEMENT</Text>
                    <Pressable style={styles.templatePick} onPress={() => setGalleryVisible(true)} accessibilityRole="button">
                      <Text style={styles.templatePickText} numberOfLines={1}>
                        {pickedTemplate ? pickedTemplate.name : 'Sans modèle (styles prêts)'}
                      </Text>
                      <Text style={styles.templatePickAction}>Choisir</Text>
                    </Pressable>
                    <Text style={styles.fieldHelp}>
                      {pickedTemplate
                        ? 'La mise en page, la page de garde et le plan suivent ce modèle. Tu pourras tout modifier.'
                        : 'Un modèle reprend la mise en page exigée par ton établissement.'}
                    </Text>
                    <TemplateGallery
                      visible={galleryVisible}
                      onClose={() => setGalleryVisible(false)}
                      establishment={studentProfile?.university}
                      kind={selectedType === 'memoire' ? 'memoire' : 'stage'}
                      onPick={(template) => {
                        setPickedTemplate(template);
                        setGalleryVisible(false);
                      }}
                    />

                    <Text style={styles.fieldLabel}>TA FILIÈRE</Text>
                    <View style={styles.fieldChips}>
                      {STUDY_FIELDS.map((key) => {
                        const active = effectiveField === key;
                        return (
                          <Pressable
                            key={key}
                            style={[styles.fieldChip, active && styles.fieldChipActive]}
                            onPress={() => setStudyField(key)}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: active }}
                          >
                            <Text style={[styles.fieldChipText, active && styles.fieldChipTextActive]}>
                              {STUDY_FIELD_LABELS[key]}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Text style={styles.fieldHelp}>
                      {studyField === null && guessedField
                        ? 'Proposée d’après ton profil. Le plan des chapitres et les questions de rédaction suivent ta filière.'
                        : 'Le plan des chapitres et les questions de rédaction suivent ta filière.'}
                    </Text>
                  </>
                )}

                {(selectedType === 'cv' || selectedType === 'lettre_motivation') && (
                  <View style={styles.creditsInfo}>
                    <Text style={styles.creditsInfoText}>
                      La conversation réutilisera ton profil et te posera une question à la fois.
                    </Text>
                  </View>
                )}

                {/* Price of the AI writing */}
                {selectedType !== 'cv' && selectedType !== 'lettre_motivation' && (
                  <View style={styles.creditsInfo}>
                    <Text style={styles.creditsInfoText}>
                      Ta toute première partie est gratuite, jusqu’au chapitre 1. La suite coûte{' '}
                      {(selectedType === 'memoire' ? PRICE_THESIS : PRICE_REPORT).toLocaleString('fr-FR')} FCFA.
                    </Text>
                  </View>
                )}

                {/* Action buttons */}
                <View style={styles.modalButtons}>
                  <Pressable style={[styles.modalButton, styles.cancelBtn]} onPress={() => setCreateStep('type-select')}>
                    <Text style={styles.cancelBtnText}>Retour</Text>
                  </Pressable>
                  {(selectedType === 'cv' || selectedType === 'lettre_motivation') ? (
                    <Pressable
                      style={[styles.modalButton, styles.aiGenerateBtn, creating && styles.buttonDisabled]}
                      onPress={openGenChat}
                      disabled={creating}
                    >
                      {creating ? (
                        <ActivityIndicator size="small" color={stitchColors.white} />
                      ) : (
                        <Text style={styles.aiGenerateBtnText}>Commencer la conversation</Text>
                      )}
                    </Pressable>
                  ) : (
                    <>
                      <Pressable
                        style={[styles.modalButton, styles.cancelBtn, creating && styles.buttonDisabled]}
                        onPress={handleCreate}
                        disabled={creating}
                      >
                        {creating ? (
                          <ActivityIndicator size="small" color={stitchColors.ink} />
                        ) : (
                          <Text style={styles.cancelBtnText}>Plan vide</Text>
                        )}
                      </Pressable>
                      <Pressable
                        style={[styles.modalButton, styles.aiGenerateBtn, creating && styles.buttonDisabled]}
                        onPress={openGenChat}
                        disabled={creating}
                      >
                        <Text style={styles.aiGenerateBtnText}>🤖 Générer avec l&apos;IA</Text>
                      </Pressable>
                    </>
                  )}
                </View>
              </ScrollView>
            </View>
          </View>
        </KeyboardSafeView>
      </Modal>

      {cvBuilderVisible && (
        <CvBuilderModal
          kind={builderKind}
          onLetterReady={(id) => { fetchDocuments(); onEditDocument(id); }}
          visible={cvBuilderVisible}
          onClose={() => setCvBuilderVisible(false)}
          baseCv={officialCvData}
          profile={{
            fullName: studentProfile?.name ?? '',
            university: studentProfile?.university ?? '',
            major: studentProfile?.faculty ?? '',
            educationLevel: studentProfile?.level ?? '',
            skills: studentProfile?.skills ?? [],
          }}
          freeLaunch={isFreeLaunch()}
          onCreditsChange={setIaCredits}
          onLibraryChange={(next) => setSavedCvs((prev) => (Array.isArray(next) ? next : [next, ...prev]))}
        />
      )}

      {/* Guided onboarding chat → full document generation */}
      {genChatVisible && (
        <DocGenChat
          visible={genChatVisible}
          onClose={() => setGenChatVisible(false)}
          documentType={selectedType ?? 'blank'}
          generating={generatingFull}
          onGenerate={handleGenerateFull}
          sessionKey={`${selectedType ?? 'blank'}:${newTitle.trim()}`}
          profileContext={studentProfile ? {
            name: studentProfile.name ?? '',
            email: studentProfile.email ?? '',
            phone: studentProfile.phone ?? '',
            university: studentProfile.university ?? '',
            faculty: studentProfile.faculty ?? '',
            level: studentProfile.level ?? '',
          } : undefined}
        />
      )}

      {/* ── Modale Aperçu CV Officiel RH 2 Colonnes ─────────────────── */}
      {cvPreviewVisible && (
      <Modal
        visible={cvPreviewVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCvPreviewVisible(false)}
      >
        <CvFullPreviewModal
          visible={cvFullPreview?.source === 'official'}
          onClose={() => setCvFullPreview(null)}
          cv={cvFullPreview?.cv}
          template={cvFullPreview?.template ?? 'classic'}
          style={cvFullPreview?.style}
        />
        <View style={styles.officialCvModalOverlay}>
          <View style={styles.officialCvModalSheet}>
            <View style={styles.officialCvModalHeader}>
              <View>
                <Text style={styles.officialCvModalTitle}>Ton CV</Text>
                <Text style={styles.officialCvModalSub}>Modèle {selectedTemplate.label}</Text>
              </View>
              <Pressable
                style={({ pressed }) => [styles.officialCvCloseBtn, pressed && { opacity: 0.8 }]}
                onPress={() => setCvPreviewVisible(false)}
              >
                <X size={18} color={stitchColors.ink} />
              </Pressable>
            </View>

            <View style={styles.cvPreviewControls}>
              <CvTemplatePickerButton compact value={cvTemplate} onChange={setCvTemplate} />
              {renderPhotoControls()}
            </View>

            <View style={styles.officialCvPreviewBox}>
              <CvTemplatePreview cv={officialCvData} template={cvTemplate} />
              <CvExpandPill testID="official-cv-fullscreen" onPress={() => setCvFullPreview({ source: 'official', cv: officialCvData, template: cvTemplate, style: null })} />
            </View>

            <View style={styles.officialCvFooter}>
              <Pressable
                style={({ pressed }) => [styles.officialCvDownloadBtn, pressed && { opacity: 0.88 }]}
                onPress={async () => {
                  const missing = missingCvFields(officialCvData);
                  if (missing.length > 0) {
                    AppAlert.alert('Profil incomplet', `Complète ton nom et ton contact (e-mail ou téléphone) dans ton profil avant d'exporter ton CV. Manque : ${missing.join(', ')}.`);
                    return;
                  }
                  try {
                    const done = await exportOfficialCvPdf(officialCvData, cvTemplate);
                    if (done) {
                      const saved = await saveCvToLibrary({
                        templateId: cvTemplate,
                        jobTitle: '',
                        company: '',
                        officialCv: officialCvData,
                      }).catch(() => null);
                      if (saved) setSavedCvs((prev) => [saved, ...prev]);
                      AppAlert.alert('CV exporté', 'Ton CV a été exporté en PDF et ajouté à tes CV.');
                    }
                  } catch {
                    AppAlert.alert('Erreur', 'Impossible d’exporter le CV.');
                  }
                }}
              >
                <Download size={15} color={stitchColors.white} strokeWidth={2.2} />
                <Text style={styles.officialCvDownloadBtnText}>Télécharger le PDF</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      )}
    </ScrollView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: stitchColors.background },
  container: {
    padding: 16,
    paddingBottom: 120,
    width: '100%',
    maxWidth: 1040,
    alignSelf: 'center',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: stitchColors.background,
    gap: 16,
  },
  loadingText: {
    color: stitchColors.ink,
    fontSize: 14,
    fontWeight: '600',
    fontFamily: SERIF,
    fontStyle: 'italic',
  },

  header: {
    marginBottom: 20,
  },
  greeting: {
    fontFamily: SANS,
    fontSize: 14,
    color: stitchColors.inkMuted,
    fontWeight: '500',
    marginBottom: 4,
  },
  headerQuestion: {
    minHeight: 32,
  },
  creditsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 12,
    backgroundColor: stitchColors.siennaBg,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  creditsPillText: {
    color: stitchColors.sienna,
    fontFamily: SANS,
    fontSize: 12,
    fontWeight: '700',
  },

  // Options de rédaction — tile grid
  optionsCard: {
    backgroundColor: stitchColors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    padding: 16,
    marginBottom: 16,
    ...stitchShadows.card,
  },
  optionsTitle: {
    fontFamily: SANS,
    fontSize: 15,
    fontWeight: '700',
    color: stitchColors.ink,
    marginBottom: 14,
  },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    flexBasis: '47%',
    flexGrow: 1,
    backgroundColor: stitchColors.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    paddingVertical: 14,
    paddingHorizontal: 14,
    gap: 10,
  },
  tileWide: {
    flexBasis: '23%',
  },
  tilePressed: {
    backgroundColor: stitchColors.paperSoft,
    borderColor: stitchColors.outline,
  },
  tileIcon: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileLabel: {
    fontFamily: SANS,
    fontSize: 13.5,
    fontWeight: '600',
    color: stitchColors.ink,
  },
  tileBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    fontFamily: MONO,
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: stitchColors.primary,
    backgroundColor: 'rgba(124, 58, 237, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.25)',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },

  // Vitrine CV Officiel RH
  cvShowcaseCard: {
    backgroundColor: stitchColors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    padding: 16,
    marginBottom: 24,
    ...stitchShadows.card,
  },
  cvShowcaseHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  cvShowcaseBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(124, 58, 237, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.25)',
    borderRadius: 12,
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  cvShowcaseBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: stitchColors.primary,
  },
  cvShowcaseFormat: {
    fontFamily: MONO,
    fontSize: 10.5,
    fontWeight: '600',
    color: stitchColors.inkMuted,
  },
  cvShowcaseTitle: {
    fontFamily: SANS,
    fontSize: 15.5,
    fontWeight: '700',
    color: stitchColors.ink,
    marginBottom: 4,
  },
  cvShowcaseDesc: {
    fontFamily: SANS,
    fontSize: 12.5,
    color: stitchColors.inkMuted,
    lineHeight: 18,
    marginBottom: 14,
  },
  cvShowcaseActions: {
    flexDirection: 'row',
    gap: 10,
  },
  cvPreviewBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: stitchColors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cvPreviewBtnText: {
    color: stitchColors.white,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: SANS,
  },

  sectionLabel: {
    color: stitchColors.inkMuted,
    fontSize: 12,
    fontWeight: '700',
    fontFamily: MONO,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 14,
  },
  listContainer: { gap: 12, paddingBottom: 40 },

  documentCard: {
    backgroundColor: stitchColors.white,
    borderRadius: 16,
    padding: 18,
    borderColor: stitchColors.paperSoft,
    borderWidth: 1,
    ...stitchShadows.card,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  templateBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  templateBadgeText: {
    fontFamily: MONO,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  cardDate: {
    color: stitchColors.inkMuted,
    fontFamily: MONO,
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  cardTitle: {
    color: stitchColors.ink,
    fontSize: 16,
    fontWeight: '700',
    fontFamily: SANS,
    lineHeight: 22,
    marginBottom: 16,
  },
  // Wraps on narrow phones so "Voir / PDF / supprimer" never overflow the card.
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  actionButton: { height: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  editButton: { flexGrow: 1, flexBasis: 120, backgroundColor: stitchColors.primary },
  editButtonText: {
    color: stitchColors.white,
    fontSize: 13,
    fontWeight: '600',
    fontFamily: SANS,
  },
  pdfButton: {
    paddingHorizontal: 14,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderColor: 'rgba(56, 189, 248, 0.25)',
    borderWidth: 1,
  },
  pdfButtonText: {
    color: stitchColors.tertiary,
    fontSize: 12,
    fontWeight: '700',
    fontFamily: MONO,
    letterSpacing: 0.8,
  },
  deleteButton: {
    width: 38,
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.2)',
  },
  deleteButtonText: { color: stitchColors.error, fontSize: 13, fontWeight: 'bold' },

  emptyBox: {
    paddingVertical: 36,
    alignItems: 'center',
    paddingHorizontal: 24,
    backgroundColor: stitchColors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    ...stitchShadows.card,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: stitchColors.ink,
    fontFamily: SANS,
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 13,
    color: stitchColors.inkMuted,
    textAlign: 'center',
    lineHeight: 19,
    fontFamily: SANS,
    maxWidth: 280,
  },

  // Choix du gabarit et photo du CV
  cvTemplateGallery: { marginTop: 12 },
  cvPhotoRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 10 },
  cvPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: stitchColors.primary,
  },
  cvPhotoBtnText: { fontSize: 13, fontWeight: '700', color: stitchColors.primary },
  cvPhotoRemove: { height: 36, justifyContent: 'center' },
  cvPhotoRemoveText: { fontSize: 13, fontWeight: '600', color: stitchColors.inkMuted },
  cvPreviewControls: { paddingHorizontal: 16, paddingBottom: 4 },
  officialCvPreviewBox: { flex: 1, marginHorizontal: 12, marginBottom: 8, borderRadius: 12, overflow: 'hidden', backgroundColor: stitchColors.white },
  savedCvTabs: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 10 },
  savedCvTab: { flex: 1, minHeight: 40, borderRadius: 10, borderWidth: 1, borderColor: stitchColors.surfaceContainerHigh, alignItems: 'center', justifyContent: 'center' },
  savedCvTabOn: { borderColor: stitchColors.primary, backgroundColor: stitchColors.primaryContainer },
  savedCvTabText: { color: stitchColors.primary, fontWeight: '600' },
  juryLink: { paddingVertical: 6, marginBottom: 4 },
  juryLinkText: { color: stitchColors.primary, fontWeight: '600', fontSize: 13 },

  // Modale CV Officiel RH
  officialCvModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  officialCvModalSheet: {
    backgroundColor: stitchColors.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: '88%',
    maxHeight: '92%',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
  },
  officialCvModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.paperSoft,
  },
  officialCvModalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: stitchColors.ink,
  },
  officialCvModalSub: {
    fontSize: 11.5,
    color: stitchColors.inkMuted,
    marginTop: 2,
  },
  officialCvCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: stitchColors.paperSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  officialCvScroll: {
    flexGrow: 0,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  officialCvScrollContent: {
    paddingBottom: 20,
  },
  officialCvFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: stitchColors.paperSoft,
  },
  officialCvDownloadBtn: {
    height: 46,
    borderRadius: 12,
    backgroundColor: stitchColors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  officialCvDownloadBtnText: {
    color: stitchColors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  errorBox: { padding: 30, alignItems: 'center' },
  errorText: {
    color: stitchColors.sienna,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 16,
    fontFamily: SERIF,
    fontStyle: 'italic',
  },
  retryButton: {
    backgroundColor: stitchColors.surfaceContainerHigh,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 2,
  },
  retryText: {
    color: stitchColors.white,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: SERIF,
  },

  // Modal
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.6)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: stitchColors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, gap: 16 },
  formModalCard: { maxHeight: '90%' },
  modalHandle: { width: 40, height: 4, backgroundColor: stitchColors.inkFaint, borderRadius: 2, alignSelf: 'center', marginBottom: 8 },
  modalHeading: { fontSize: 20, fontWeight: '800', color: stitchColors.inkSoft, marginBottom: 8 },

  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  typeCard: { width: '47%', borderRadius: 16, padding: 16, borderWidth: 1.5, minHeight: 130 },
  typeCardLabel: { fontSize: 13, fontWeight: '800', marginBottom: 4 },
  typeCardDesc: { fontSize: 11, color: stitchColors.inkMuted, lineHeight: 15 },
  typeBadge: { marginTop: 8, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  typeBadgeText: { fontSize: 11, fontWeight: '700' },

  cancelLink: { alignItems: 'center', paddingVertical: 14, marginTop: 10 },
  cancelLinkText: {
    color: stitchColors.inkMuted,
    fontSize: 14,
    fontWeight: '600',
    fontFamily: SERIF,
    fontStyle: 'italic',
  },

  fieldLabel: {
    fontFamily: MONO,
    fontSize: 10,
    fontWeight: '700',
    color: stitchColors.ink,
    textTransform: 'uppercase',
    letterSpacing: 1.5,
    marginTop: 18,
    marginBottom: 8,
  },
  textInput: {
    backgroundColor: stitchColors.surface,
    borderColor: stitchColors.glassBorder,
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 15,
    fontFamily: SERIF,
    color: stitchColors.ink,
    marginBottom: 10,
    outlineStyle: 'none',
    outlineWidth: 0,
  } as any,
  fieldRow: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },

  tagGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  fieldChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  fieldChip: {
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.surface,
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  fieldChipActive: { backgroundColor: stitchColors.siennaBg, borderColor: stitchColors.sienna },
  fieldChipText: { fontSize: 13, color: stitchColors.inkSoft, fontWeight: '600' },
  fieldChipTextActive: { color: stitchColors.siennaDeep },
  fieldHelp: { fontSize: 12, color: stitchColors.inkMuted, lineHeight: 17, marginBottom: 12 },
  templatePick: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderWidth: 1, borderColor: stitchColors.glassBorder, borderRadius: stitchRadius.DEFAULT, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: stitchColors.surface, marginBottom: 6 },
  templatePickText: { flex: 1, fontSize: 14, color: stitchColors.ink },
  templatePickAction: { fontSize: 13, fontWeight: '700', color: stitchColors.primary },
  tagChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 2,
    backgroundColor: 'transparent',
    borderColor: stitchColors.glassBorder,
    borderWidth: 1,
  },
  tagChipActive: { backgroundColor: stitchColors.surfaceContainerHigh, borderColor: stitchColors.glassBorder },
  tagChipText: { fontSize: 12, color: stitchColors.ink, fontWeight: '600' },
  tagChipTextActive: { color: stitchColors.white },

  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  tagCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 2,
    borderWidth: 1.5,
    borderColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagCheckboxActive: { backgroundColor: stitchColors.surfaceContainerHigh, borderColor: stitchColors.glassBorder },
  tagCheckboxCheck: { color: stitchColors.white, fontSize: 11, fontWeight: 'bold' },
  tagRowLabel: { fontSize: 13, color: stitchColors.ink, fontWeight: '600' },

  addMoreText: {
    color: stitchColors.sienna,
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 10,
    fontFamily: SERIF,
    fontStyle: 'italic',
  },

  creditsInfo: {
    backgroundColor: 'transparent',
    borderRadius: 2,
    padding: 12,
    marginTop: 16,
    borderWidth: 1,
    borderColor: stitchColors.emerald,
    borderStyle: 'dashed',
  },
  creditsInfoText: {
    color: stitchColors.emerald,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    fontFamily: MONO,
    letterSpacing: 0.5,
  },

  modalButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: stitchColors.ink,
  },
  modalButton: {
    flexGrow: 1,
    flexBasis: 100,
    minHeight: 50,
    borderRadius: 2,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtn: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  cancelBtnText: { color: stitchColors.ink, fontSize: 14, fontWeight: '700', fontFamily: SERIF },
  confirmBtn: { backgroundColor: stitchColors.surfaceContainerHigh },
  confirmBtnText: { color: stitchColors.white, fontSize: 14, fontWeight: '700', fontFamily: SERIF },
  aiGenerateBtn: { backgroundColor: stitchColors.sienna, flexGrow: 2, flexBasis: 180 },
  aiGenerateBtnText: { color: stitchColors.white, fontSize: 14, fontWeight: '700', fontFamily: SERIF },
  buttonDisabled: { opacity: 0.5 },

  // ── Editorial poster sheet (type selector) ─────────────────────────────
  posterSheet: {
    backgroundColor: stitchColors.paper,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    paddingTop: 14,
    paddingBottom: 0,
    flex: 1,
    marginTop: 60,
  },
  posterScroll: {
    flex: 1,
    paddingHorizontal: 22,
  },
  posterScrollContent: {
    paddingBottom: 24,
  },
  posterFooterBar: {
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 28,
    backgroundColor: stitchColors.paper,
  },
  posterFooterRule: {
    height: 1,
    backgroundColor: stitchColors.surfaceContainerHigh,
    marginBottom: 12,
  },
  posterCloseBtn: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  posterCloseBtnText: {
    fontFamily: SERIF,
    fontSize: 15,
    fontStyle: 'italic',
    color: stitchColors.inkMuted,
    fontWeight: '600',
  },
  posterHeader: { marginTop: 18, marginBottom: 22 },
  posterEyebrow: {
    fontFamily: MONO,
    fontSize: 10,
    letterSpacing: 2,
    color: stitchColors.ink,
    fontWeight: '600',
    marginBottom: 10,
  },
  posterHeaderRule: {
    height: 1,
    backgroundColor: stitchColors.surfaceContainerHigh,
    marginBottom: 14,
  },
  posterTitle: {
    fontFamily: SERIF,
    fontSize: 32,
    fontWeight: '900',
    color: stitchColors.ink,
    lineHeight: 36,
    letterSpacing: -1,
    marginBottom: 6,
  },
  posterSubtitle: {
    fontFamily: SERIF,
    fontSize: 14,
    fontStyle: 'italic',
    color: stitchColors.inkMuted,
    lineHeight: 20,
  },
  posterGrid: { gap: 14 },
  posterCard: {
    backgroundColor: stitchColors.surface,
    borderRadius: 4,
    padding: 22,
    minHeight: 168,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  posterCardLeft: {},
  posterCardRight: {},
  posterCardPressed: { backgroundColor: stitchColors.paperDeep },
  posterFolio: {
    fontFamily: MONO,
    fontSize: 11,
    color: stitchColors.sienna,
    fontWeight: '600',
    letterSpacing: 1,
    marginBottom: 14,
  },
  posterVoice: {
    color: stitchColors.ink,
    fontSize: 30,
    lineHeight: 34,
    marginBottom: 14,
  },
  posterKickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  posterKickerRule: {
    width: 16,
    height: 1,
    backgroundColor: stitchColors.surfaceContainerHigh,
  },
  posterKicker: {
    fontFamily: MONO,
    fontSize: 10,
    letterSpacing: 1.5,
    color: stitchColors.ink,
    fontWeight: '700',
  },
  posterDesc: {
    fontFamily: SERIF,
    fontSize: 14,
    color: stitchColors.inkSoft,
    lineHeight: 20,
    marginBottom: 14,
  },
  posterFooter: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  posterAiBadge: {
    backgroundColor: stitchColors.emerald,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  posterAiBadgeText: {
    color: stitchColors.white,
    fontFamily: MONO,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
  },
  posterDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: stitchColors.inkSubtle,
  },
  posterArrow: {
    fontFamily: SERIF,
    fontSize: 22,
    color: stitchColors.ink,
  },

  // ── Editorial form sheet (creation form) ────────────────────────────────
  modalBackdropDismiss: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flex: 1,
  },
  formSheet: {
    backgroundColor: stitchColors.paper,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 16,
    flex: 1,
    marginTop: 60,
  },
  formScrollContent: { paddingBottom: 40 },
  formHeader: { marginTop: 12, marginBottom: 18 },
  formHeaderTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  formEyebrow: {
    fontFamily: MONO,
    fontSize: 10,
    letterSpacing: 1.5,
    color: stitchColors.ink,
    fontWeight: '600',
  },
  formCloseLink: {
    fontFamily: SERIF,
    fontSize: 13,
    color: stitchColors.inkMuted,
  },
  formHeaderRule: {
    height: 1,
    backgroundColor: stitchColors.surfaceContainerHigh,
    marginBottom: 14,
  },
  formTitle: {
    color: stitchColors.ink,
    fontSize: 32,
    lineHeight: 36,
    marginBottom: 6,
  },
  formKicker: {
    fontFamily: MONO,
    fontSize: 10,
    letterSpacing: 1.5,
    color: stitchColors.sienna,
    fontWeight: '700',
  },
});

export const DocumentsScreen = React.memo(DocumentsScreenBase);
