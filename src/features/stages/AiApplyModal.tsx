import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Linking,
  Platform,
  TextInput,
} from 'react-native';
import {
  CheckCircle2,
  Mail,
  X,
  Send,
  Building2,
  FileText,
  ShieldCheck,
  Edit3,
  Check,
  Copy,
  Download,
  Zap,
  AlertCircle,
  MessageSquare,
  Eye,
  Maximize2,
} from 'lucide-react-native';
import { CvFullPreviewModal } from './CvFullPreviewModal';
import type { OfficialCvData, StageJob } from '../../types';
import {
  generateIaApplication,
  fillCvWithAi,
  buildCvText,
  submitStageApplication,
  dispatchStageApplication,
  type GeneratedApplicationResult,
} from './stagesApi';
import { analyzeJobMatch, type MatchAnalysis } from './aiMatchEngine';
import { fetchAiDetailMatch, peekAiDetailMatch, type AiMatchResult } from './aiMatchApi';
import { APPLY_LINK_NO_REFUND_NOTICE, isLinkApply } from './applyTarget';
import { ApplyKitPanel } from './ApplyKitPanel';
import { useApplyOnSite } from './useApplyOnSite';
import { exportApplicationPdf, buildWhatsAppPitch, generateCvPdfBase64 } from './pdfExportService';
import { buildCoverLetterHtml, mergeAiCv, missingCvFields, normalizeCv, type CvStyle, type CvTemplateId } from './cvHtml';
import { CvTemplatePickerButton } from './CvTemplatePickerButton';
import { CvStylePicker } from './CvStylePicker';
import { CvTemplatePreview } from './CvTemplatePreview';
import { composeApplicationMail, type ApplicationMailResult } from './applicationMail';
import { StudentProfileExpressModal } from './StudentProfileExpressModal';
import { getStudentAccount, updateStudentProfile } from '../auth/betterAuth';
import { PaymentModal } from '../wallet/PaymentModal';
import { cleanPhoneNumber } from '../whatsapp/whatsappService';
import { stitchColors, fontFamilies, stitchRadius } from '../../theme/stitch';
import { fetchOffers } from '../wallet/offersApi';
import { OffersModal } from '../wallet/OffersModal';
import { applyPriceLabel, jobApplyCredits, jobApplyPrice, jobIsPaid } from './applyPrice';
import { saveCvToLibrary, updateCvInLibrary } from './cvLibrary';
import { CvEditor } from './CvEditor';
import { CvJuryPanel } from '../documents/CvJuryPanel';
import { judgeSnapshot, JuryApiError, reviewStageCv, type CvReview } from '../documents/cvJuryApi';
import { StageCvPrepWizard, type StageCvDraft } from './StageCvPrepWizard';
import { StageJuryPromptModal } from './StageJuryPromptModal';
import { STAGE_JURY_PRICE } from './stagePricing';
import type { CareerOffer } from '../documents/careerContextApi';
import { companyEmail, companyWhatsapp, CONTACT_UNAVAILABLE } from './contactTargets';
import { AppAlert } from '../../ui/AppAlert';
import { KeyboardSafeView } from '../../ui/KeyboardSafeView';

/** The offer the jury judges against: the job itself. */
const jobAsOffer = (job: StageJob | null): CareerOffer | null =>
  job
    ? {
      kind: job.kind === 'emploi' ? 'emploi' : 'stage',
      title: job.title,
      company: job.company?.name ?? '',
      location: job.location ?? '',
      duration: job.duration ?? '',
      description: (job.description || '').slice(0, 6000),
      requirements: (job.requirements ?? []).slice(0, 20),
      deadline: '',
    }
    : null;

interface AiApplyModalProps {
  visible: boolean;
  job: StageJob | null;
  studentProfile: {
    fullName: string;
    email: string;
    phoneWhatsapp?: string;
    university?: string;
    major: string;
    educationLevel: string;
    skills: string[];
    portfolioUrl?: string;
    tokens?: number;
  };
  onClose: () => void;
  onApplicationComplete?: () => void;
  onRecharge?: () => void;
  /** Called after the pre-application sheet saved missing profile data (WhatsApp, studies, skills). */
  onProfileSaved?: (patch: ApplicationProfilePatch) => void;
}

export interface ApplicationProfilePatch {
  whatsappPhone: string;
  faculty: string;
  level: string;
  skills: string[];
}

export function AiApplyModal({
  visible,
  job,
  studentProfile,
  onClose,
  onApplicationComplete,
  onRecharge,
  onProfileSaved,
}: AiApplyModalProps) {
  // 6-step funnel (contexte.md §25, Module 39):
  // 1. prep (infos offre) -> 2. generating -> 3. correct -> 4. jury-prompt / jury -> 5. verify -> 6. send -> sent
  const [step, setStep] = useState<'prep' | 'generating' | 'correct' | 'jury-prompt' | 'jury' | 'verify' | 'send' | 'sent'>('prep');
  const { openOnSite } = useApplyOnSite();
  const isSiteMode = isLinkApply(job);
  const [cvTemplate, setCvTemplate] = useState<CvTemplateId>('classic');
  const [cvStyle, setCvStyle] = useState<CvStyle>({});
  const [correctTab, setCorrectTab] = useState<'cv' | 'letter'>('cv');
  // Full-screen preview of the generated CV or letter (null: closed).
  const [fullPreview, setFullPreview] = useState<'cv' | 'letter' | null>(null);
  const progressTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [progressMsg, setProgressMsg] = useState("Analyse de l'offre et correspondance des compétences...");
  const [result, setResult] = useState<GeneratedApplicationResult | null>(null);
  const [activePreviewTab, setActivePreviewTab] = useState<'letter' | 'cv' | 'match' | 'jury'>('letter');
  // Optional jury before sending.
  const [cvReview, setCvReview] = useState<CvReview | undefined>(undefined);
  const [cvPreviousScore, setCvPreviousScore] = useState<number | undefined>(undefined);
  const [juryBusy, setJuryBusy] = useState(false);
  const juryPending = useRef(false);
  const generating = useRef(false);
  const savedCv = useRef<Promise<string | undefined>>(Promise.resolve(undefined));
  const [juryError, setJuryError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editableLetter, setEditableLetter] = useState('');
  const [editableCv, setEditableCv] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedPitch, setCopiedPitch] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Dynamic state for student profile if completed via express modal
  const [currentProfile, setCurrentProfile] = useState(studentProfile);
  const [showExpressModal, setShowExpressModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  // Wallet balance in coins (1 coin = 1 FCFA): the application is paid before the AI writes it.
  const [balanceCoins, setBalanceCoins] = useState<number | null>(null);
  // The jury is not an application: the offered coins do not pay for it.
  const [juryCoins, setJuryCoins] = useState<number | null>(null);
  // Pack credits valid now: used before the coins (1, or 2 for a paid offer).
  const [credits, setCredits] = useState(0);
  const [showOffers, setShowOffers] = useState(false);

  const refreshBalance = async () => {
    try {
      const account = await getStudentAccount();
      setBalanceCoins(account.wallet.balanceCoins);
      setJuryCoins(account.wallet.balanceCoins - (account.wallet.bonusCoins ?? 0));
    } catch {
      setBalanceCoins(null);
      setJuryCoins(null);
    }
    try {
      setCredits((await fetchOffers()).credits);
    } catch {
      setCredits(0);
    }
  };

  useEffect(() => {
    if (visible) void refreshBalance();
  }, [visible]);

  // E-mail : messagerie de l'étudiant en premier sur mobile (pièces jointes possibles), Campus 360 sur le web
  const studentMailFirst = Platform.OS !== 'web';
  // Canal d'envoi (la liaison du compte WhatsApp est retirée de l'UI en attendant l'API officielle)
  const [selectedChannel, setSelectedChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [dispatchReceipt, setDispatchReceipt] = useState<{
    applicationId: string;
    channel: 'whatsapp' | 'email' | 'whatsapp_manual' | 'email_manual' | 'inapp';
    status: string;
    appliedAt: string;
    message: string;
    companyName: string;
    jobTitle: string;
  } | null>(null);

  useEffect(() => {
    setCurrentProfile(studentProfile);
  }, [studentProfile]);

  // Sélectionne le canal par défaut
  useEffect(() => {
    if (visible && job) {
      if (job.applyMethod === 'EMAIL') {
        setSelectedChannel('email');
      } else {
        setSelectedChannel('whatsapp');
      }
    }
  }, [visible, job]);

  const [aiDetailMatch, setAiDetailMatch] = useState<AiMatchResult | null>(null);

  useEffect(() => {
    let active = true;
    if (!visible || !job) {
      setAiDetailMatch(null);
      return;
    }
    const cached = peekAiDetailMatch(job.id, currentProfile);
    if (cached) {
      setAiDetailMatch(cached);
      return;
    }
    void fetchAiDetailMatch(job.id, currentProfile).then((next) => {
      if (active && next) setAiDetailMatch(next);
    });
    return () => { active = false; };
  }, [visible, job?.id, currentProfile]);

  // Compute Match Analysis (strict deterministic baseline + AI semantic calibration)
  const matchAnalysis: MatchAnalysis | null = useMemo(() => {
    if (!job) return null;
    const base = analyzeJobMatch(job, currentProfile);
    if (!aiDetailMatch || aiDetailMatch.jobId !== job.id) return base;
    return {
      ...base,
      score: aiDetailMatch.score,
      headline: `${aiDetailMatch.verdict} (${aiDetailMatch.score}%)`,
      matchedPoints: aiDetailMatch.reasons.length > 0 ? aiDetailMatch.reasons : base.matchedPoints,
      strategicAdvice: aiDetailMatch.advice || base.strategicAdvice,
      keyStrengths: aiDetailMatch.matchedSkills.length > 0 ? aiDetailMatch.matchedSkills : base.keyStrengths,
      matchedSkills: aiDetailMatch.matchedSkills.length > 0 ? aiDetailMatch.matchedSkills : base.matchedSkills,
      missingSkills: aiDetailMatch.missingSkills,
      source: aiDetailMatch.source,
    };
  }, [job, currentProfile, aiDetailMatch]);

  // Check if profile is missing essentials (WhatsApp is first asked here, at the first application)
  const isProfileIncomplete = useMemo(() => {
    return (
      !currentProfile.phoneWhatsapp?.trim() ||
      !currentProfile.major ||
      currentProfile.major === 'Non renseigné' ||
      !currentProfile.skills ||
      currentProfile.skills.length === 0
    );
  }, [currentProfile]);

  const persistApplication = async () => {
    if (!result || !job) throw new Error('Candidature non générée.');
    setSubmitting(true);
    try {
      const applicationId = await submitStageApplication(job, editableCv, editableLetter, result.officialCv);
      setResult((current) => (current ? { ...current, applicationId } : current));
      return applicationId;
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (visible && job) {
      // If student has incomplete profile, prompt express modal first
      if (isProfileIncomplete && !isLinkApply(job)) {
        setShowExpressModal(true);
        return;
      }

      // The student fills in offer-specific info first; payment is asked right before generation.
      setStep('prep');
      setResult(null);
      setIsEditing(false);
      setCorrectTab('cv');
      setCopiedPitch(false);
    }
  }, [visible, job, isProfileIncomplete]);

  useEffect(() => () => progressTimers.current.forEach(clearTimeout), []);

  const applyPrice = job ? jobApplyPrice(job) : 0;
  const applyCredits = job ? jobApplyCredits(job) : 1;
  const mustPay = applyPrice > 0;
  const paysWithCredits = credits >= applyCredits;
  const canAfford = !mustPay || paysWithCredits || (balanceCoins !== null && balanceCoins >= applyPrice);
  const creditsLabel = `${applyCredits} crédit${applyCredits > 1 ? 's' : ''}`;

  const saveApplicationCv = (officialCv: OfficialCvData, review?: CvReview) => {
    if (!job) return;
    const entry = {
      templateId: cvTemplate,
      jobId: job.id,
      jobTitle: job.title,
      company: job.company?.name ?? '',
      officialCv,
      ...(review ? { review } : {}),
    };
    const previous = review ? savedCv.current : Promise.resolve(undefined);
    savedCv.current = previous.then(async (id) => {
      if (!id) return (await saveCvToLibrary(entry)).id;
      await updateCvInLibrary(id, entry);
      return id;
    }).catch(() => undefined);
  };

  const startGeneration = async (draft: StageCvDraft) => {
    if (!job || generating.current) return;
    if (!canAfford) {
      setShowPaymentModal(true);
      return;
    }
    generating.current = true;
    setStep('generating');
    setProgressMsg("Lecture de ton profil et de l'offre...");
    progressTimers.current.forEach(clearTimeout);
    progressTimers.current = [
      setTimeout(() => setProgressMsg("L'IA adapte ton CV à l'offre..."), 1200),
      setTimeout(() => setProgressMsg('Mise en page dans le modèle choisi...'), 4000),
    ];
    try {
      const res = await generateIaApplication(job, currentProfile);
      const { photoUrl, ...currentCv } = normalizeCv(draft.currentCv);
      const aiCv = await fillCvWithAi(job, currentProfile, '', { ...draft, currentCv });
      const officialCv = mergeAiCv({ ...draft.currentCv, photoUrl }, aiCv);
      const cvText = buildCvText(officialCv);
      setResult({ ...res, officialCv, cvText });
      setCvReview(undefined);
      setCvPreviousScore(undefined);
      setJuryError(null);
      saveApplicationCv(officialCv);
      setEditableLetter(res.letterText);
      setEditableCv(cvText);
      setActivePreviewTab('cv');
      setCorrectTab('cv');
      setStep('correct');
      void refreshBalance();
    } catch (err) {
      setStep('prep');
      const message = err instanceof Error ? err.message : 'Impossible de générer la candidature.';
      if (/solde insuffisant/i.test(message)) {
        setShowPaymentModal(true);
        void refreshBalance();
      } else {
        AppAlert.alert('Erreur', message);
      }
    } finally {
      generating.current = false;
      progressTimers.current.forEach(clearTimeout);
    }
  };

  const startStageJury = async () => {
    if (!job || !result?.officialCv || juryPending.current) return;
    if (juryCoins !== null && juryCoins < STAGE_JURY_PRICE) {
      setShowPaymentModal(true);
      return;
    }
    juryPending.current = true;
    setJuryBusy(true);
    setJuryError(null);
    try {
      const review = await reviewStageCv({ jobId: job.id, cv: result.officialCv, template: cvTemplate });
      setCvReview(review);
      saveApplicationCv(result.officialCv, review);
      setActivePreviewTab('jury');
      setStep('jury');
      void refreshBalance();
    } catch (err) {
      if (err instanceof JuryApiError && err.status === 409 && /solde insuffisant/i.test(err.message)) {
        setShowPaymentModal(true);
        void refreshBalance();
      } else {
        setJuryError(err instanceof Error ? err.message : 'Le jury est indisponible.');
      }
    } finally {
      juryPending.current = false;
      setJuryBusy(false);
    }
  };

  if (!visible || !job) return null;

  const handleExpressProfileSaved = (data: {
    fullName: string;
    phoneWhatsapp: string;
    university: string;
    major: string;
    level: string;
    skills: string[];
  }) => {
    setShowExpressModal(false);
    const patch: ApplicationProfilePatch = {
      whatsappPhone: data.phoneWhatsapp || currentProfile.phoneWhatsapp || '',
      faculty: data.major || currentProfile.major,
      level: data.level || currentProfile.educationLevel,
      skills: data.skills.length > 0 ? data.skills : currentProfile.skills,
    };
    setCurrentProfile((prev) => ({
      ...prev,
      phoneWhatsapp: patch.whatsappPhone,
      major: patch.faculty,
      educationLevel: patch.level,
      skills: patch.skills,
    }));
    // Persist on the account so the sheet is never shown again for the same data.
    updateStudentProfile({
      whatsappPhone: patch.whatsappPhone,
      phone: patch.whatsappPhone,
      faculty: patch.faculty,
      level: patch.level,
      skills: patch.skills,
    }).catch((error) => console.warn('[AiApplyModal] profile save failed:', error));
    onProfileSaved?.(patch);
  };

  const handleReformulateTone = (tone: 'formal' | 'concise' | 'impact') => {
    if (tone === 'formal') {
      setEditableLetter((prev) =>
        prev
          .replace(/Bonjour,/g, 'Madame, Monsieur le Responsable du Recrutement,')
          .replace(
            /Cordialement,/g,
            'Je vous prie d’agréer, Madame, Monsieur, l’expression de mes salutations distinguées.'
          )
      );
      AppAlert.alert('Ton formel appliqué', 'Formules protocolaires professionnelles insérées.');
    } else if (tone === 'concise') {
      setEditableLetter((prev) =>
        prev.split('\n\n').slice(0, 3).join('\n\n') +
        '\n\nRestant à votre entière disposition pour échanger lors d’un entretien.'
      );
      AppAlert.alert('Version concise', 'Format direct en 3 paragraphes opérationnels.');
    } else if (tone === 'impact') {
      const skillsHighlight = currentProfile.skills.slice(0, 3).join(', ');
      setEditableLetter((prev) =>
        prev + `\n\nCompétences clés directement opérationnelles : ${skillsHighlight}.`
      );
      AppAlert.alert('Compétences mises en avant', 'Compétences clés insérées dans le corps du texte.');
    }
  };

  // 1. Action: Copier le message WhatsApp d'accroche direct
  const handleCopyPitchForWhatsapp = async () => {
    const pitch = buildWhatsAppPitch({
      studentName: currentProfile.fullName,
      major: currentProfile.major,
      jobTitle: job.title,
      companyName: job.company?.name || "L'Entreprise",
      letterSummary: editableLetter,
    });

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(pitch);
    }
    setCopiedPitch(true);
    setTimeout(() => setCopiedPitch(false), 3000);
  };

  // 2. Action: Télécharger le PDF mis en page
  const handleDownloadPdf = async () => {
    if (result?.officialCv) {
      const missing = missingCvFields(result.officialCv);
      if (missing.length > 0) {
        AppAlert.alert('Profil incomplet', `Complète ton nom et ton contact (e-mail ou téléphone) dans ton profil avant d'envoyer ton CV. Manque : ${missing.join(', ')}.`);
        return;
      }
    }
    setDownloadingPdf(true);
    try {
      await exportApplicationPdf({
        studentName: currentProfile.fullName,
        studentEmail: currentProfile.email,
        studentPhone: currentProfile.phoneWhatsapp,
        major: currentProfile.major,
        educationLevel: currentProfile.educationLevel,
        jobTitle: job.title,
        companyName: job.company?.name || "L'Entreprise",
        letterText: editableLetter,
        cvText: editableCv,
        officialCv: result?.officialCv,
        cvTemplate,
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  // 3. Action: 1-Click Background Apply (WhatsApp or Email via /api/mobile/stages/dispatch)
  const handleOneClickApply = async (channel: 'whatsapp' | 'email') => {
    if (!result || !job) return;
    if (result?.officialCv) {
      const missing = missingCvFields(result.officialCv);
      if (missing.length > 0) {
        AppAlert.alert('Profil incomplet', `Complète ton nom et ton contact (e-mail ou téléphone) dans ton profil avant d'envoyer ton CV. Manque : ${missing.join(', ')}.`);
        return;
      }
    }
    setSubmitting(true);
    setDispatchReceipt(null);
    try {
      const studentPhone = currentProfile.phoneWhatsapp || '';
      const pdfBase64 = await generateCvPdfBase64({
        studentName: currentProfile.fullName,
        studentEmail: currentProfile.email,
        studentPhone,
        major: currentProfile.major,
        educationLevel: currentProfile.educationLevel,
        jobTitle: job.title,
        companyName: job.company?.name || "L'Entreprise",
        letterText: editableLetter,
        cvText: editableCv,
        officialCv: result.officialCv,
        cvTemplate,
      });

      if (!pdfBase64 && Platform.OS === 'web') {
        AppAlert.alert('Envoi impossible', "Ton CV n'a pas pu être mis en PDF : ta candidature n'est pas partie. Réessaie dans un instant.");
        return;
      }

      const pitch = buildWhatsAppPitch({
        studentName: currentProfile.fullName,
        major: currentProfile.major,
        jobTitle: job.title,
        companyName: job.company?.name || "L'Entreprise",
        letterSummary: editableLetter,
      });

      const res = await dispatchStageApplication({
        jobId: job.id,
        channel,
        whatsappPitch: pitch,
        letterText: editableLetter,
        cvPdfBase64: pdfBase64 || undefined,
        studentNotes: '',
        studentName: currentProfile.fullName,
        studentEmail: currentProfile.email,
        studentPhone,
        phoneNumber: studentPhone,
        officialCv: result.officialCv,
        cvText: editableCv,
        job,
      });

      setDispatchReceipt({
        applicationId: res.applicationId,
        channel,
        status: res.status,
        appliedAt: new Date().toISOString(),
        message: res.message,
        companyName: job.company?.name || 'Entreprise Partenaire',
        jobTitle: job.title,
      });

      setStep('sent');
    } catch (err) {
      console.error('[AiApplyModal] 1-Click apply error:', err);
      AppAlert.alert('Envoi impossible', err instanceof Error ? err.message : "La candidature n'a pas pu être enregistrée.");
    } finally {
      setSubmitting(false);
    }
  };

  // 4. Action: Fallback Manuel WhatsApp (Native Deep-link)
  const handleManualWhatsAppApply = async () => {
    if (!result || !job) return;
    setSubmitting(true);
    try {
      const applicationId = await persistApplication();
      const rawTarget = companyWhatsapp(job.company);
      if (!rawTarget) throw new Error(`${CONTACT_UNAVAILABLE} : pas de numéro WhatsApp.`);
      const cleanTarget = cleanPhoneNumber(rawTarget);
      const pitch = buildWhatsAppPitch({
        studentName: currentProfile.fullName,
        major: currentProfile.major,
        jobTitle: job.title,
        companyName: job.company?.name || "L'Entreprise",
        letterSummary: editableLetter,
      });
      const encodedPitch = encodeURIComponent(pitch);
      const nativeScheme = `whatsapp://send?phone=${cleanTarget}&text=${encodedPitch}`;
      const webUrl = result.whatsappUrl || `https://wa.me/${cleanTarget}?text=${encodedPitch}`;

      try {
        const canOpen = await Linking.canOpenURL(nativeScheme);
        if (canOpen) {
          await Linking.openURL(nativeScheme);
        } else {
          await Linking.openURL(webUrl);
        }
      } catch {
        await Linking.openURL(webUrl);
      }

      setDispatchReceipt({
        applicationId,
        channel: 'whatsapp_manual',
        status: 'SENT_PENDING',
        appliedAt: new Date().toISOString(),
        message: 'Candidature préparée dans WhatsApp.',
        companyName: job.company?.name || 'Entreprise Partenaire',
        jobTitle: job.title,
      });
      setStep('sent');
    } catch (err) {
      console.warn('[AiApplyModal] Manual WhatsApp error:', err);
      AppAlert.alert('Envoi impossible', err instanceof Error ? err.message : "La candidature n'a pas pu être enregistrée.");
    } finally {
      setSubmitting(false);
    }
  };

  // 5. Action: Fallback Manuel Email (mailto)
  const handleManualEmailApply = async () => {
    if (!result || !job) return;
    try {
      if (!result.recipientEmail) throw new Error(`${CONTACT_UNAVAILABLE} : pas d'adresse e-mail.`);
      if (result.officialCv) {
        const missing = missingCvFields(result.officialCv);
        if (missing.length > 0) {
          AppAlert.alert('Profil incomplet', `Complète ton nom et ton contact (e-mail ou téléphone) dans ton profil avant d'envoyer ton CV. Manque : ${missing.join(', ')}.`);
          return;
        }
      }
      const companyName = job.company?.name || "L'Entreprise";
      // Enregistrée (et débitée côté serveur) avant l'envoi, comme pour les autres canaux.
      const applicationId = await persistApplication();

      // Mobile : messagerie de l'étudiant avec CV + lettre en PDF joints. Web : mailto (sans pièce jointe).
      setSubmitting(true);
      let mailResult: ApplicationMailResult;
      try {
        mailResult = await composeApplicationMail({
          to: result.recipientEmail,
          subject: decodeURIComponent(result.emailSubject),
          body:
            `Bonjour,\n\nVeuillez trouver ci-joints mon CV et ma lettre de motivation pour l'offre « ${job.title} » chez ${companyName}.\n\n` +
            `Je reste à votre disposition pour un entretien.\n\nCordialement,\n${currentProfile.fullName}` +
            (currentProfile.phoneWhatsapp ? `\n${currentProfile.phoneWhatsapp}` : ''),
          data: {
            studentName: currentProfile.fullName,
            studentEmail: currentProfile.email,
            studentPhone: currentProfile.phoneWhatsapp,
            major: currentProfile.major,
            educationLevel: currentProfile.educationLevel,
            jobTitle: job.title,
            companyName,
            letterText: editableLetter,
            cvText: editableCv,
            officialCv: result.officialCv,
          },
        });
      } finally {
        setSubmitting(false);
      }
      if (mailResult === 'cancelled') {
        AppAlert.alert('Envoi annulé', 'Ta candidature est enregistrée dans ton suivi. Tu peux la renvoyer quand tu veux.');
        return;
      }
      if (mailResult === 'unavailable') {
        const mailto = `mailto:${result.recipientEmail}?subject=${result.emailSubject}&body=${encodeURIComponent(
          editableLetter
        )}`;
        await Linking.openURL(mailto);
      }
      setDispatchReceipt({
        applicationId,
        channel: 'email_manual',
        status: 'SENT_PENDING',
        appliedAt: new Date().toISOString(),
        message:
          mailResult === 'sent'
            ? 'Candidature envoyée depuis ta messagerie, CV et lettre joints.'
            : 'Candidature ouverte dans ta messagerie (joins ton CV).',
        companyName: job.company?.name || 'Entreprise Partenaire',
        jobTitle: job.title,
      });
      setStep('sent');
    } catch (err) {
      AppAlert.alert('Envoi impossible', err instanceof Error ? err.message : "La candidature n'a pas pu être enregistrée.");
    }
  };

  // 6. Action: Enregistrement In-App uniquement
  const handleInAppApply = async () => {
    try {
      const applicationId = await persistApplication();
      setDispatchReceipt({
        applicationId,
        channel: 'inapp',
        status: 'PENDING',
        appliedAt: new Date().toISOString(),
        message: 'Candidature enregistrée dans ton suivi.',
        companyName: job?.company?.name || 'Entreprise Partenaire',
        jobTitle: job?.title || 'Offre de stage',
      });
      setStep('sent');
    } catch (err) {
      AppAlert.alert('Erreur', err instanceof Error ? err.message : "La candidature n'a pas pu être enregistrée.");
    }
  };

  // Printed cover letter, for the full-screen preview.
  const letterPreviewHtml = fullPreview && job && editableLetter.trim()
    ? buildCoverLetterHtml({
        studentName: currentProfile.fullName,
        studentEmail: currentProfile.email,
        studentPhone: currentProfile.phoneWhatsapp,
        major: currentProfile.major,
        educationLevel: currentProfile.educationLevel,
        jobTitle: job.title,
        companyName: job.company?.name || "L'Entreprise",
        letterText: editableLetter,
        cvText: editableCv,
        officialCv: result?.officialCv,
        cvTemplate,
      })
    : null;

  // Aliases for compatibility
  const handleOpenWhatsapp = handleManualWhatsAppApply;
  const handleOpenEmail = handleManualEmailApply;

  return (
    <>
      <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
        <KeyboardSafeView style={styles.overlay}>
          <View style={styles.container}>
            {/* Header */}
            <View style={styles.header}>
              <View style={styles.headerTitleRow}>
                <View style={styles.aiBadge}>
                  <FileText size={13} color="#A78BFA" />
                  <Text style={styles.aiBadgeText}>Dossier de candidature</Text>
                </View>

                {matchAnalysis && (
                  <View style={styles.matchBadgeTop}>
                    <Text style={styles.matchBadgeTopText}>{matchAnalysis.score}% de correspondance</Text>
                  </View>
                )}

                <Pressable
                  onPress={() => setShowPaymentModal(true)}
                  style={styles.rechargeHeaderBtn}
                  testID="btn-open-payment"
                >
                  <Text style={styles.rechargeHeaderBtnText}>Recharge MoMo</Text>
                </Pressable>

                <Pressable
                  onPress={onClose}
                  hitSlop={12}
                  style={styles.closeBtn}
                  testID="ai-modal-close"
                  accessibilityLabel="Fermer"
                >
                  <X size={18} color={stitchColors.inkSubtle} />
                </Pressable>
              </View>

              <Text style={styles.jobTitle} numberOfLines={1}>
                {job.title}
              </Text>
              <Text style={styles.companyName}>
                {job.company?.name} • {job.location || 'Hybride / Présentiel'}
              </Text>
            </View>

            {step !== 'sent' && (
              <View style={styles.stepper} testID="apply-stepper">
                {([
                  'Infos',
                  'Générer',
                  'Corriger',
                  'Jury',
                  'Vérifier',
                  isSiteMode ? 'Dossier' : 'Postuler',
                ] as const).map((label, i) => {
                  const current =
                    step === 'prep'
                      ? 0
                      : step === 'generating'
                        ? 1
                        : step === 'correct'
                          ? 2
                          : step === 'jury-prompt' || step === 'jury'
                            ? 3
                            : step === 'verify'
                              ? 4
                              : 5;
                  return (
                    <View key={label} style={styles.stepperItem}>
                      <View style={[styles.stepperDot, i <= current && styles.stepperDotActive]}>
                        {i < current ? (
                          <Check size={12} color={stitchColors.white} strokeWidth={3} />
                        ) : (
                          <Text style={[styles.stepperDotText, i <= current && styles.stepperDotTextActive]}>{i + 1}</Text>
                        )}
                      </View>
                      <Text style={[styles.stepperLabel, i === current && styles.stepperLabelActive]} numberOfLines={1}>
                        {label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Étape 1 : Infos de l'étudiant en fonction de l'offre */}
            {(step === 'prep' || step === 'generating') && (
              <View style={[styles.previewContainer, step === 'generating' && { display: 'none' }]}>
                <StageCvPrepWizard
                  key={job.id}
                  offer={jobAsOffer(job)!}
                  base={async () => {
                    const { officialCv } = await generateIaApplication(job, currentProfile);
                    if (!officialCv) throw new Error('Impossible de préparer le CV.');
                    return officialCv;
                  }}
                  template={cvTemplate}
                  onTemplate={setCvTemplate}
                  generateLabel={canAfford ? `Payer ${paysWithCredits ? creditsLabel : applyPriceLabel(job)} et générer` : 'Recharger mon portefeuille'}
                  billing={mustPay ? (
                    <View style={styles.payGate} testID="apply-pay-gate">
                      <Text style={styles.payGateText}>Candidature : {applyPriceLabel(job)} ou {creditsLabel} · Solde : {balanceCoins ?? '…'} FCFA · Crédits : {credits}</Text>
                      {isSiteMode && <Text style={styles.payGateHint}>{APPLY_LINK_NO_REFUND_NOTICE}</Text>}
                      <Pressable onPress={() => setShowOffers(true)} testID="btn-open-packs">
                        <Text style={styles.payGateLink}>Voir les packs de candidature</Text>
                      </Pressable>
                    </View>
                  ) : null}
                  onGenerate={(draft) => void startGeneration(draft)}
                />
              </View>
            )}

            {/* Étape 3 : Correction du CV et de la lettre générés */}
            {step === 'correct' && result && (
              <View style={styles.previewContainer} testID="apply-step-correct">
                <View style={styles.tabBar}>
                  <View style={styles.tabGroup}>
                    <Pressable
                      testID="correct-tab-cv"
                      style={[styles.tabBtn, correctTab === 'cv' && styles.tabBtnActive]}
                      onPress={() => setCorrectTab('cv')}
                    >
                      <Building2 size={14} color={correctTab === 'cv' ? stitchColors.white : stitchColors.inkSubtle} />
                      <Text style={[styles.tabBtnText, correctTab === 'cv' && styles.tabBtnTextActive]}>Mon CV</Text>
                    </Pressable>
                    <Pressable
                      testID="correct-tab-letter"
                      style={[styles.tabBtn, correctTab === 'letter' && styles.tabBtnActive]}
                      onPress={() => setCorrectTab('letter')}
                    >
                      <FileText size={14} color={correctTab === 'letter' ? stitchColors.white : stitchColors.inkSubtle} />
                      <Text style={[styles.tabBtnText, correctTab === 'letter' && styles.tabBtnTextActive]}>Ma lettre</Text>
                    </Pressable>
                  </View>
                </View>

                {correctTab === 'letter' && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.aiToolbarScroll}
                    contentContainerStyle={styles.aiToolbarContent}
                  >
                    <Pressable style={styles.aiPill} onPress={() => handleReformulateTone('formal')}>
                      <Text style={styles.aiPillText}>Plus formel</Text>
                    </Pressable>
                    <Pressable style={styles.aiPill} onPress={() => handleReformulateTone('concise')}>
                      <Text style={styles.aiPillText}>Plus concis</Text>
                    </Pressable>
                    <Pressable style={styles.aiPill} onPress={() => handleReformulateTone('impact')}>
                      <Text style={styles.aiPillText}>Compétences clés</Text>
                    </Pressable>
                  </ScrollView>
                )}

                <ScrollView
                  style={styles.previewScroll}
                  contentContainerStyle={styles.previewScrollContent}
                  keyboardShouldPersistTaps="handled"
                >
                  <Text style={styles.cvAiNotice}>
                    Relis et corrige ton CV et ta lettre générés par l’IA avant le passage au Jury.
                  </Text>
                  {correctTab === 'cv' && result.officialCv ? (
                    <CvEditor
                      cv={result.officialCv}
                      onChange={(officialCv) => {
                        const nextText = buildCvText(officialCv);
                        setResult((current) => (current ? { ...current, officialCv, cvText: nextText } : current));
                        setEditableCv(nextText);
                        saveApplicationCv(officialCv, cvReview);
                      }}
                    />
                  ) : (
                    <TextInput
                      testID="correct-letter-input"
                      style={styles.editorTextInput}
                      multiline
                      value={editableLetter}
                      onChangeText={setEditableLetter}
                      placeholderTextColor={stitchColors.inkMuted}
                    />
                  )}
                </ScrollView>

                <View style={styles.stepFooter}>
                  <Pressable
                    testID="btn-correct-preview"
                    style={({ pressed }) => [styles.footerSecondaryBtn, pressed && { opacity: 0.85 }]}
                    onPress={() => setFullPreview(correctTab)}
                    accessibilityRole="button"
                    accessibilityLabel={correctTab === 'cv' ? 'Prévisualiser le CV' : 'Prévisualiser la lettre'}
                  >
                    <Eye size={16} color={stitchColors.primary} />
                    <Text style={styles.footerSecondaryBtnText}>Prévisualiser</Text>
                  </Pressable>
                  <Pressable
                    testID="btn-go-jury"
                    style={({ pressed }) => [styles.primaryOneClickBtn, styles.footerPrimaryBtn, pressed && { opacity: 0.9 }]}
                    onPress={() => setStep(cvReview ? 'jury' : 'jury-prompt')}
                  >
                    <Text style={styles.primaryOneClickBtnText}>
                      {cvReview ? `Continuer vers le Jury (${cvReview.score}/7)` : 'Continuer vers le Jury'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {/* Étape 4a : Proposition du Jury (optionnel · 200 FCFA) */}
            {step === 'jury-prompt' && (
              <View style={styles.previewContainer}>
                <StageJuryPromptModal
                  busy={juryBusy}
                  error={juryError}
                  balanceCoins={juryCoins}
                  onAccept={() => void startStageJury()}
                  onSkip={() => {
                    setActivePreviewTab('cv');
                    setStep('verify');
                  }}
                />
              </View>
            )}

            {/* Étape 4b : Verdict du Jury + correction post-jury incluse */}
            {step === 'jury' && result?.officialCv && (
              <View style={styles.previewContainer} testID="apply-step-jury">
                <ScrollView
                  style={styles.previewScroll}
                  contentContainerStyle={styles.previewScrollContent}
                  keyboardShouldPersistTaps="handled"
                >
                  <View testID="apply-jury">
                    <Text style={styles.cvAiNotice}>
                      Verdict du Jury : réponds aux questions pour lancer la réécriture corrective incluse, ou passe à la vérification finale.
                    </Text>
                    <CvJuryPanel
                      cv={result.officialCv}
                      template={cvTemplate}
                      offer={jobAsOffer(job)}
                      review={cvReview}
                      previousScore={cvPreviousScore}
                      student={{
                        fullName: currentProfile.fullName || undefined,
                        university: currentProfile.university || undefined,
                        major: currentProfile.major || undefined,
                        educationLevel: currentProfile.educationLevel || undefined,
                        skills: currentProfile.skills,
                      }}
                      onReviewed={(next, before) => { setCvReview(next); setCvPreviousScore(before); }}
                      stageCorrection={async (cv, answers, before) => {
                        const { photoUrl: _photo, ...currentCv } = normalizeCv(cv);
                        const fresh = await fillCvWithAi(job, currentProfile, '', { currentCv, answers });
                        const officialCv = mergeAiCv(cv, fresh);
                        const review = await reviewStageCv({ jobId: job.id, cv: officialCv, template: cvTemplate, second: true });
                        const next = { ...review, avant: { score: before.score, juges: judgeSnapshot(before) } };
                        const nextCvText = buildCvText(officialCv);
                        setResult((current) => (current ? { ...current, officialCv, cvText: nextCvText } : current));
                        setEditableCv(nextCvText);
                        saveApplicationCv(officialCv, next);
                        return next;
                      }}
                      onSwitchToAts={() => {
                        setCvTemplate('ats');
                        setActivePreviewTab('cv');
                        setStep('verify');
                      }}
                    />
                  </View>
                </ScrollView>
                <View style={styles.stepFooter}>
                  <Pressable
                    testID="btn-jury-to-verify"
                    style={({ pressed }) => [styles.primaryOneClickBtn, styles.footerPrimaryBtn, pressed && { opacity: 0.9 }]}
                    onPress={() => {
                      setActivePreviewTab('cv');
                      setStep('verify');
                    }}
                  >
                    <Text style={styles.primaryOneClickBtnText}>Passer à la vérification</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {/* Étape 1 : Génération & Analyse de correspondance */}
            {step === 'generating' && (
              <View style={styles.loadingContainer}>
                <View style={styles.loadingOrb}>
                  <ActivityIndicator size="large" color={stitchColors.primary} />
                </View>
                <Text style={styles.loadingTitle}>Préparation de ton dossier</Text>
                <Text style={styles.loadingSubtitle}>{progressMsg}</Text>

                {matchAnalysis && (
                  <View style={styles.matchBriefCard}>
                    <View style={styles.matchBriefHeader}>
                      <Text style={styles.matchBriefTitle}>
                        Correspondance de profil : {matchAnalysis.score}%
                      </Text>
                    </View>
                    {matchAnalysis.matchedPoints.slice(0, 2).map((point, idx) => (
                      <View key={idx} style={styles.matchPointRow}>
                        <CheckCircle2 size={13} color={stitchColors.emeraldDeep} />
                        <Text style={styles.matchPointText}>{point}</Text>
                      </View>
                    ))}
                    <Text style={styles.matchAdviceText}>
                      Conseil : {matchAnalysis.strategicAdvice}
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* Étape 5 : Vérification finale (aperçu CV, design & style, lettre, correspondance) */}
            {step === 'verify' && result && (
              <View style={styles.previewContainer} testID="apply-step-verify">
                {/* Tab Bar */}
                <View style={styles.tabBar}>
                  <View style={styles.tabGroup}>
                    <Pressable
                      testID="tab-letter"
                      style={[styles.tabBtn, activePreviewTab === 'letter' && styles.tabBtnActive]}
                      onPress={() => setActivePreviewTab('letter')}
                    >
                      <FileText
                        size={14}
                        color={activePreviewTab === 'letter' ? stitchColors.white : stitchColors.inkSubtle}
                      />
                      <Text
                        style={[
                          styles.tabBtnText,
                          activePreviewTab === 'letter' && styles.tabBtnTextActive,
                        ]}
                      >
                        Lettre
                      </Text>
                    </Pressable>

                    <Pressable
                      testID="tab-cv"
                      style={[styles.tabBtn, activePreviewTab === 'cv' && styles.tabBtnActive]}
                      onPress={() => setActivePreviewTab('cv')}
                    >
                      <Building2
                        size={14}
                        color={activePreviewTab === 'cv' ? stitchColors.white : stitchColors.inkSubtle}
                      />
                      <Text
                        style={[
                          styles.tabBtnText,
                          activePreviewTab === 'cv' && styles.tabBtnTextActive,
                        ]}
                      >
                        CV
                      </Text>
                    </Pressable>

                    {result.officialCv && cvReview ? (
                      <Pressable
                        testID="tab-jury"
                        style={[styles.tabBtn, activePreviewTab === 'jury' && styles.tabBtnActive]}
                        onPress={() => { setIsEditing(false); setActivePreviewTab('jury'); }}
                      >
                        <ShieldCheck
                          size={14}
                          color={activePreviewTab === 'jury' ? stitchColors.white : stitchColors.inkSubtle}
                        />
                        <Text style={[styles.tabBtnText, activePreviewTab === 'jury' && styles.tabBtnTextActive]}>
                          {cvReview ? `Jury ${cvReview.score}/7` : 'Jury'}
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      testID="tab-match"
                      style={[styles.tabBtn, activePreviewTab === 'match' && styles.tabBtnActive]}
                      onPress={() => setActivePreviewTab('match')}
                    >
                      <ShieldCheck
                        size={14}
                        color={activePreviewTab === 'match' ? stitchColors.white : stitchColors.inkSubtle}
                      />
                      <Text
                        style={[
                          styles.tabBtnText,
                          activePreviewTab === 'match' && styles.tabBtnTextActive,
                        ]}
                      >
                        Correspondance
                      </Text>
                    </Pressable>
                  </View>

                  {activePreviewTab !== 'match' && activePreviewTab !== 'jury' && (
                    <Pressable
                      testID="verify-back-correct"
                      style={[styles.editToggleBtn, isEditing && styles.editToggleBtnActive]}
                      onPress={() => {
                        setIsEditing(false);
                        setCorrectTab(activePreviewTab === 'letter' ? 'letter' : 'cv');
                        setStep('correct');
                      }}
                    >
                      <Edit3 size={13} color={stitchColors.primary} />
                      <Text style={styles.editToggleText}>Corriger</Text>
                    </Pressable>
                  )}
                  {activePreviewTab === 'letter' && (
                    <Pressable
                      testID="verify-letter-fullscreen"
                      style={styles.editToggleBtn}
                      onPress={() => setFullPreview('letter')}
                      accessibilityLabel="Voir la lettre en entier"
                    >
                      <Eye size={13} color={stitchColors.primary} />
                      <Text style={styles.editToggleText}>Aperçu</Text>
                    </Pressable>
                  )}
                </View>

                {result.officialCv && missingCvFields(result.officialCv).length > 0 ? (
                  <View style={styles.missingFieldsBanner} testID="verify-missing-fields">
                    <AlertCircle size={14} color={stitchColors.warningDeep} />
                    <Text style={styles.missingFieldsText}>
                      Champs à compléter avant l’envoi : {missingCvFields(result.officialCv).join(', ')}.
                    </Text>
                  </View>
                ) : null}

                {/* Main Content Area */}
                {activePreviewTab === 'cv' && !isEditing && result.officialCv ? (
                  <View style={styles.cvPreviewArea}>
                    <CvTemplatePickerButton compact value={cvTemplate} onChange={setCvTemplate} label="Design du CV" />
                    <CvStylePicker value={cvStyle} onChange={setCvStyle} />
                    <View style={styles.cvPreviewPage}>
                      <CvTemplatePreview cv={result.officialCv} template={cvTemplate} style={cvStyle} />
                      <Pressable
                        testID="verify-cv-fullscreen"
                        style={({ pressed }) => [styles.expandPill, pressed && { opacity: 0.85 }]}
                        onPress={() => setFullPreview('cv')}
                        accessibilityRole="button"
                        accessibilityLabel="Voir le CV en entier"
                      >
                        <Maximize2 size={14} color={stitchColors.white} />
                        <Text style={styles.expandPillText}>Voir en entier</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                <ScrollView
                  style={styles.previewScroll}
                  contentContainerStyle={styles.previewScrollContent}
                  showsVerticalScrollIndicator={true}
                >
                  {activePreviewTab === 'jury' && result.officialCv ? (
                    <View testID="apply-jury">
                      <Text style={styles.cvAiNotice}>
                        Facultatif : le jury relit ton CV avant l’envoi. Tu peux corriger ou envoyer quand même.
                      </Text>
                      <CvJuryPanel
                        cv={result.officialCv}
                        template={cvTemplate}
                        offer={jobAsOffer(job)}
                        review={cvReview}
                        previousScore={cvPreviousScore}
                        student={{
                          fullName: currentProfile.fullName || undefined,
                          university: currentProfile.university || undefined,
                          major: currentProfile.major || undefined,
                          educationLevel: currentProfile.educationLevel || undefined,
                          skills: currentProfile.skills,
                        }}
                        onReviewed={(next, before) => { setCvReview(next); setCvPreviousScore(before); }}
                        stageCorrection={async (cv, answers, before) => {
                          const { photoUrl: _photo, ...currentCv } = normalizeCv(cv);
                          const fresh = await fillCvWithAi(job, currentProfile, '', { currentCv, answers });
                          const officialCv = mergeAiCv(cv, fresh);
                          const review = await reviewStageCv({ jobId: job.id, cv: officialCv, template: cvTemplate, second: true });
                          const next = { ...review, avant: { score: before.score, juges: judgeSnapshot(before) } };
                          const nextCvText = buildCvText(officialCv);
                          setResult((current) => current ? { ...current, officialCv, cvText: nextCvText } : current);
                          setEditableCv(nextCvText);
                          saveApplicationCv(officialCv, next);
                          return next;
                        }}
                        onSwitchToAts={() => { setCvTemplate('ats'); setActivePreviewTab('cv'); }}
                      />
                    </View>
                  ) : activePreviewTab === 'match' && matchAnalysis ? (
                    <View style={styles.matchTabCard}>
                      <View style={styles.matchHeaderScore}>
                        <Text style={styles.matchScoreBig}>{matchAnalysis.score}%</Text>
                        <Text style={styles.matchScoreHeadline}>
                          {matchAnalysis.source === 'ai' || matchAnalysis.source === 'cache' ? '✨ IA · ' : ''}
                          {matchAnalysis.headline}
                        </Text>
                      </View>

                      <View style={styles.divider} />

                      <Text style={styles.matchSectionTitle}>Points forts du profil :</Text>
                      {matchAnalysis.matchedPoints.map((p, i) => (
                        <View key={i} style={styles.matchPointItem}>
                          <CheckCircle2 size={15} color={stitchColors.emeraldDeep} />
                          <Text style={styles.matchPointItemText}>{p}</Text>
                        </View>
                      ))}

                      {matchAnalysis.matchedSkills && matchAnalysis.matchedSkills.length > 0 && (
                        <View style={{ marginTop: 8 }}>
                          <Text style={styles.matchSectionTitle}>Compétences alignées :</Text>
                          <Text style={styles.matchPointItemText}>
                            {matchAnalysis.matchedSkills.join(' · ')}
                          </Text>
                        </View>
                      )}

                      {matchAnalysis.missingSkills && matchAnalysis.missingSkills.length > 0 && (
                        <View style={{ marginTop: 8 }}>
                          <Text style={styles.matchSectionTitle}>Compétences à renforcer :</Text>
                          <Text style={styles.matchPointItemText}>
                            {matchAnalysis.missingSkills.join(' · ')}
                          </Text>
                        </View>
                      )}

                      <View style={styles.strategicBox}>
                        <Text style={styles.strategicTitle}>Stratégie recommandée</Text>
                        <Text style={styles.strategicText}>{matchAnalysis.strategicAdvice}</Text>
                      </View>
                    </View>
                  ) : isEditing && activePreviewTab === 'cv' && result.officialCv ? (
                    <CvEditor
                      cv={result.officialCv}
                      onChange={(officialCv) => {
                        setResult((current) => (current ? { ...current, officialCv } : current));
                        setEditableCv(buildCvText(officialCv));
                      }}
                    />
                  ) : isEditing ? (
                    <TextInput
                      style={styles.editorTextInput}
                      multiline
                      value={activePreviewTab === 'letter' ? editableLetter : editableCv}
                      onChangeText={
                        activePreviewTab === 'letter' ? setEditableLetter : setEditableCv
                      }
                      placeholderTextColor={stitchColors.inkMuted}
                    />
                  ) : (
                    <Text style={styles.previewText}>
                      {activePreviewTab === 'letter' ? editableLetter : editableCv}
                    </Text>
                  )}
                </ScrollView>
                )}

                {/* Vérifier -> Envoyer : l'envoi a son propre écran, plus rien ne s'empile ici. */}
                {!isEditing && (
                  <View style={styles.stepFooter}>
                    <Pressable
                      style={({ pressed }) => [styles.footerSecondaryBtn, pressed && { opacity: 0.85 }]}
                      onPress={handleDownloadPdf}
                      disabled={downloadingPdf}
                    >
                      {downloadingPdf ? (
                        <ActivityIndicator size="small" color={stitchColors.primary} />
                      ) : (
                        <Download size={16} color={stitchColors.primary} />
                      )}
                      <Text style={styles.footerSecondaryBtnText}>PDF</Text>
                    </Pressable>
                    <Pressable
                      testID="btn-go-send"
                      style={({ pressed }) => [styles.primaryOneClickBtn, styles.footerPrimaryBtn, pressed && { opacity: 0.9 }]}
                      onPress={() => setStep('send')}
                    >
                      <Text style={styles.primaryOneClickBtnText}>
                        {isSiteMode ? 'Voir mon dossier complet' : 'Postuler maintenant'}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}

            {/* Étape 6 : Postulation (canal, copie du texte, suivi) */}
            {step === 'send' && result && (
              <View style={styles.previewContainer}>
                <ScrollView style={styles.previewScroll} contentContainerStyle={styles.sendStepContent}>
                  <Pressable style={styles.backLink} onPress={() => setStep('verify')} hitSlop={8}>
                    <Text style={styles.backLinkText}>‹ Revenir à la vérification</Text>
                  </Pressable>
                  {isSiteMode ? (
                    <ApplyKitPanel
                      job={job}
                      letterText={editableLetter}
                      studentContext={{
                        fullName: currentProfile.fullName,
                        university: currentProfile.university,
                        major: currentProfile.major,
                        educationLevel: currentProfile.educationLevel,
                        skills: currentProfile.skills,
                      }}
                      downloadingPdf={downloadingPdf}
                      onDownloadPdf={handleDownloadPdf}
                      onOpenSite={(targetJob) => openOnSite(targetJob)}
                      onRecharge={() => setShowPaymentModal(true)}
                    />
                  ) : (
                    <>
                {/* Quick Utility Actions Row: Copier WhatsApp & Télécharger PDF */}
                <View style={styles.utilRow}>
                  <Pressable
                    style={({ pressed }) => [
                      styles.utilBtn,
                      copiedPitch && styles.utilBtnSuccess,
                      pressed && { opacity: 0.85 },
                    ]}
                    onPress={handleCopyPitchForWhatsapp}
                  >
                    {copiedPitch ? (
                      <Check size={14} color={stitchColors.emerald} />
                    ) : (
                      <Copy size={14} color="#A78BFA" />
                    )}
                    <Text style={[styles.utilBtnText, copiedPitch && { color: stitchColors.emerald }]}>
                      {copiedPitch ? 'Texte copié' : 'Copier le texte'}
                    </Text>
                  </Pressable>

                  <Pressable
                    style={({ pressed }) => [styles.utilBtn, pressed && { opacity: 0.85 }]}
                    onPress={handleDownloadPdf}
                    disabled={downloadingPdf}
                  >
                    {downloadingPdf ? (
                      <ActivityIndicator size="small" color="#A78BFA" />
                    ) : (
                      <Download size={14} color="#A78BFA" />
                    )}
                    <Text style={styles.utilBtnText}>Télécharger le PDF</Text>
                  </Pressable>
                </View>

                {/* Actions Box: Canaux d'expédition et 1-Clic */}
                <View style={styles.actionsBox}>
                  <Text style={styles.actionsTitle}>Envoyer par</Text>
                  <Text style={styles.applyPriceBanner} testID="apply-modal-price">
                    {jobApplyPrice(job) === 0
                      ? 'Cette candidature est gratuite.'
                      : `Cette candidature coûte ${applyPriceLabel(job)} ou ${creditsLabel} (${jobIsPaid(job) ? 'offre rémunérée' : 'offre non rémunérée'}), déjà réglée à la génération : l'envoi ne coûte rien de plus.`}
                  </Text>

                  {/* Segmented Channel Selector */}
                  <View style={styles.channelSegmentContainer}>
                    <Pressable
                      testID="channel-tab-whatsapp"
                      style={[
                        styles.channelSegmentPill,
                        selectedChannel === 'whatsapp' && styles.channelSegmentPillActiveWhatsApp,
                      ]}
                      onPress={() => setSelectedChannel('whatsapp')}
                    >
                      <MessageSquare
                        size={14}
                        color={selectedChannel === 'whatsapp' ? '#34D399' : stitchColors.inkSubtle}
                      />
                      <Text
                        style={[
                          styles.channelSegmentText,
                          selectedChannel === 'whatsapp' && styles.channelSegmentTextActiveWhatsApp,
                        ]}
                      >
                        WhatsApp
                      </Text>
                    </Pressable>

                    <Pressable
                      testID="channel-tab-email"
                      style={[
                        styles.channelSegmentPill,
                        selectedChannel === 'email' && styles.channelSegmentPillActiveEmail,
                      ]}
                      onPress={() => setSelectedChannel('email')}
                    >
                      <Mail
                        size={14}
                        color={selectedChannel === 'email' ? '#A78BFA' : stitchColors.inkSubtle}
                      />
                      <Text
                        style={[
                          styles.channelSegmentText,
                          selectedChannel === 'email' && styles.channelSegmentTextActiveEmail,
                        ]}
                      >
                        E-mail
                      </Text>
                    </Pressable>
                  </View>

                  {/* Dynamic Action Box based on Channel & Pairing status */}
                  {(selectedChannel === 'whatsapp' ? !companyWhatsapp(job?.company) : !companyEmail(job?.company)) ? (
                    <Text style={styles.subHintText}>
                      {CONTACT_UNAVAILABLE} pour ce canal : {selectedChannel === 'whatsapp' ? 'pas de numéro WhatsApp' : "pas d'adresse e-mail"}. Tu peux enregistrer la candidature dans ton suivi.
                    </Text>
                  ) : (
                    // The recipient is always shown before sending: for an imported offer it was
                    // read from a poster or a text and must be checked by the student.
                    <Text style={styles.recipientText} numberOfLines={2}>
                      Destinataire : {selectedChannel === 'whatsapp' ? `+${companyWhatsapp(job?.company)}` : companyEmail(job?.company)}
                    </Text>
                  )}
                  {selectedChannel === 'whatsapp' ? (
                    <View style={styles.oneClickBox}>
                      {/* TEMPORAIREMENT AJUSTÉ en attendant l'API officielle WhatsApp Cloud :
                          Bouton d'appairage Evolution API et bouton d'envoi automatique en arrière-plan
                          masqués pour préserver le numéro de téléphone contre les risques de ban.
                          L'envoi s'effectue via l'application WhatsApp officielle (wa.me)
                          ou par enregistrement dans le suivi in-app. Toute la logique sous-jacente est conservée. */}
                      <Pressable
                        testID="btn-fallback-manual-whatsapp"
                        style={({ pressed }) => [styles.primaryOneClickBtn, pressed && { opacity: 0.9 }]}
                        onPress={handleManualWhatsAppApply}
                        disabled={submitting || !companyWhatsapp(job?.company)}
                      >
                        {submitting ? (
                          <ActivityIndicator size="small" color={stitchColors.white} />
                        ) : (
                          <>
                            <MessageSquare size={16} color={stitchColors.white} />
                            <Text style={styles.primaryOneClickBtnText}>
                              Envoyer sur WhatsApp
                            </Text>
                          </>
                        )}
                      </Pressable>
                      <View style={styles.secondaryActionsRow}>
                        <Pressable
                          testID="btn-apply-inapp"
                          style={styles.textFallbackBtn}
                          onPress={handleInAppApply}
                          disabled={submitting}
                        >
                          <Text style={styles.textFallbackBtnText}>Enregistrer sans envoyer</Text>
                        </Pressable>
                      </View>
                      <Text style={styles.subHintText}>
                        Ta candidature et ton message sont pré-remplis : l'envoi se fait depuis ton application WhatsApp.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.emailBox}>
                      {/* Mobile : l'étudiant envoie depuis sa propre messagerie (CV + lettre joints),
                          l'envoi par Campus 360 (n8n) reste en option. Web : pas de pièce jointe
                          possible en mailto, l'envoi par Campus 360 reste le bouton principal. */}
                      <Pressable
                        testID={studentMailFirst ? 'btn-fallback-manual-email' : 'btn-apply-email-dispatch'}
                        style={({ pressed }) => [styles.primaryEmailBtn, pressed && { opacity: 0.9 }]}
                        onPress={studentMailFirst ? handleManualEmailApply : () => handleOneClickApply('email')}
                        disabled={submitting || !companyEmail(job?.company)}
                      >
                        {submitting ? (
                          <ActivityIndicator size="small" color={stitchColors.white} />
                        ) : (
                          <>
                            <Mail size={16} color={stitchColors.white} />
                            <Text style={styles.primaryEmailBtnText}>
                              {studentMailFirst ? 'Envoyer depuis ma messagerie' : 'Envoyer ma candidature'}
                            </Text>
                          </>
                        )}
                      </Pressable>
                      <View style={styles.secondaryActionsRow}>
                        <Pressable
                          testID={studentMailFirst ? 'btn-apply-email-dispatch' : 'btn-fallback-manual-email'}
                          style={styles.textFallbackBtn}
                          onPress={studentMailFirst ? () => handleOneClickApply('email') : handleManualEmailApply}
                          disabled={submitting || !companyEmail(job?.company)}
                        >
                          <Text style={styles.textFallbackBtnText}>
                            {studentMailFirst ? "Laisser Campus 360 l'envoyer pour moi" : 'Passer par ma messagerie'}
                          </Text>
                        </Pressable>
                        <Pressable
                          testID="btn-apply-inapp"
                          style={styles.textFallbackBtn}
                          onPress={handleInAppApply}
                          disabled={submitting}
                        >
                          <Text style={styles.textFallbackBtnText}>Enregistrer sans envoyer</Text>
                        </Pressable>
                      </View>
                      <Text style={styles.subHintText}>
                        {studentMailFirst
                          ? "Ta messagerie s'ouvre avec ton CV et ta lettre en PDF : il ne te reste qu'à appuyer sur Envoyer. Le recruteur te répondra directement."
                          : 'Campus 360 envoie ton CV en PDF et ta lettre au recruteur.'}
                      </Text>
                    </View>
                  )}
                </View>
                    </>
                  )}
                </ScrollView>
              </View>
            )}

            {/* Étape 4 : Confirmation & Accusé de réception officiel */}
            {step === 'sent' && (
              <View style={styles.receiptContainer}>
                <View style={styles.receiptIconCircle}>
                  <CheckCircle2 size={40} color={stitchColors.emerald} />
                </View>
                <Text style={styles.receiptTitle}>
                  {dispatchReceipt?.channel === 'whatsapp' || dispatchReceipt?.channel === 'email'
                    ? 'Bravo, ta candidature est partie !'
                    : dispatchReceipt?.channel === 'inapp'
                      ? 'Candidature enregistrée'
                      : 'Bravo, ton dossier est prêt !'}
                </Text>
                <Text style={styles.receiptSubtitle}>
                  {dispatchReceipt?.channel === 'whatsapp' || dispatchReceipt?.channel === 'email'
                    ? dispatchReceipt.status === 'DELIVERED'
                      ? 'Ton dossier a été délivré au recruteur.'
                      : "Ton dossier est en cours d'acheminement vers le recruteur."
                    : dispatchReceipt?.channel === 'inapp'
                      ? 'Elle est dans ton suivi. Pense à contacter le recruteur.'
                      : dispatchReceipt?.channel === 'email_manual'
                        ? `Appuie sur Envoyer dans ta messagerie si ce n'est pas déjà fait${studentMailFirst ? '' : ', en joignant ton CV'}.`
                        : "Appuie sur Envoyer dans WhatsApp si ce n'est pas déjà fait."}
                </Text>

                {/* Carte Accusé de Réception Officiel */}
                <View style={styles.receiptCard}>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Référence :</Text>
                    <Text style={styles.receiptValueBold}>
                      {dispatchReceipt?.applicationId ? `CAMPUS-${dispatchReceipt.applicationId.replace(/[^a-zA-Z0-9]/g, '').slice(-7).toUpperCase()}` : '—'}
                    </Text>
                  </View>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Poste :</Text>
                    <Text style={styles.receiptValue} numberOfLines={1}>
                      {dispatchReceipt?.jobTitle || job?.title}
                    </Text>
                  </View>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Entreprise :</Text>
                    <Text style={styles.receiptValue} numberOfLines={1}>
                      {dispatchReceipt?.companyName || job?.company?.name || "L'Entreprise"}
                    </Text>
                  </View>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Canal :</Text>
                    <Text style={styles.receiptValueChannel}>
                      {dispatchReceipt?.channel === 'whatsapp'
                        ? 'WhatsApp, par Campus 360'
                        : dispatchReceipt?.channel === 'email'
                        ? 'E-mail, par Campus 360'
                        : dispatchReceipt?.channel === 'whatsapp_manual'
                        ? 'Ton WhatsApp'
                        : dispatchReceipt?.channel === 'email_manual'
                        ? 'Ta messagerie'
                        : 'Suivi seulement'}
                    </Text>
                  </View>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Statut :</Text>
                    <View style={styles.receiptStatusBadge}>
                      <Text style={styles.receiptStatusBadgeText}>
                        {dispatchReceipt?.status === 'DELIVERED'
                          ? 'Envoyée'
                          : dispatchReceipt?.channel === 'whatsapp' || dispatchReceipt?.channel === 'email'
                            ? "En cours d'envoi"
                            : dispatchReceipt?.channel === 'inapp'
                              ? 'Enregistrée'
                              : 'Prête à envoyer'}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Relance :</Text>
                    <Text style={styles.receiptValueMuted}>Prévue à J+7 en l'absence de réponse</Text>
                  </View>
                </View>

                <Pressable
                  testID="btn-receipt-timeline"
                  style={styles.receiptTimelineBtn}
                  onPress={() => {
                    onClose();
                    onApplicationComplete?.();
                  }}
                >
                  <Text style={styles.receiptTimelineBtnText}>Suivre ma candidature</Text>
                </Pressable>

                <Pressable
                  testID="ai-modal-done"
                  style={styles.receiptCloseBtn}
                  onPress={onClose}
                >
                  <Text style={styles.receiptCloseBtnText}>Fermer</Text>
                </Pressable>
              </View>
            )}
          </View>
          <OffersModal
            visible={showOffers}
            focus="pack"
            reasonMessage="Un pack donne des crédits de candidature valables 30 jours : 1 crédit par offre non rémunérée, 2 par offre rémunérée."
            onClose={() => setShowOffers(false)}
            onPurchased={(state) => {
              setCredits(state.credits);
              void refreshBalance();
            }}
          />

          {/* Modal Paiement Mobile Money si solde épuisé */}
          <PaymentModal
            visible={showPaymentModal}
            defaultPhone={currentProfile.phoneWhatsapp || ''}
            minimumAmount={step === 'jury-prompt' ? Math.max(0, STAGE_JURY_PRICE - (juryCoins ?? 0)) : Math.max(0, applyPrice - (balanceCoins ?? 0))}
            reasonMessage={step === 'jury-prompt' ? `Jury (${STAGE_JURY_PRICE} FCFA). Recharge ton portefeuille pour continuer.` : `Candidature (${job ? applyPriceLabel(job) : ''}). Recharge ton portefeuille Mobile Money pour continuer.`}
            onClose={() => setShowPaymentModal(false)}
            onPaymentSuccess={async () => {
              setShowPaymentModal(false);
              await refreshBalance();
            }}
          />
        </KeyboardSafeView>
        {/* Plein écran : CV ou lettre, au-dessus de la candidature */}
        <CvFullPreviewModal
          visible={fullPreview !== null}
          onClose={() => setFullPreview(null)}
          cv={result?.officialCv}
          template={cvTemplate}
          style={cvStyle}
          letterHtml={letterPreviewHtml}
          initialTab={fullPreview ?? 'cv'}
          onTemplateChange={setCvTemplate}
          onStyleChange={setCvStyle}
        />
      </Modal>

      {/* Modal Express si profil incomplet */}
      <StudentProfileExpressModal
        visible={showExpressModal}
        initialFullName={currentProfile.fullName}
        initialPhoneWhatsapp={currentProfile.phoneWhatsapp}
        initialUniversity={currentProfile.university || ''}
        initialMajor={currentProfile.major}
        initialLevel={currentProfile.educationLevel}
        initialSkills={currentProfile.skills}
        onClose={() => {
          setShowExpressModal(false);
          onClose();
        }}
        onSaveAndContinue={handleExpressProfileSaved}
      />
    </>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.60)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: stitchColors.white, // Clean White
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    // Fixed height so each step's scroll area and footer get the room they need on phones;
    // capped width keeps it readable on tablets and the web.
    height: '94%',
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingBottom: Platform.OS === 'ios' ? 34 : 12,
    shadowColor: stitchColors.ink,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.paperSoft,
  },
  headerTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 8,
  },
  aiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.2)',
  },
  aiBadgeText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 11,
    fontWeight: '700',
    color: stitchColors.primary,
  },
  matchBadgeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: stitchColors.background,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  matchBadgeTopText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  rechargeHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.25)',
  },
  rechargeHeaderBtnText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 11,
    fontWeight: '700',
    color: stitchColors.primary,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: stitchColors.paperSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  jobTitle: {
    fontFamily: fontFamilies.serif,
    fontSize: 18,
    fontWeight: '700',
    color: stitchColors.ink,
    letterSpacing: -0.2,
  },
  companyName: {
    fontFamily: fontFamilies.inter,
    fontSize: 12.5,
    color: stitchColors.inkMuted,
    marginTop: 2,
    fontWeight: '500',
  },

  // Loading Screen
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
  },
  loadingOrb: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(124, 58, 237, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  loadingTitle: {
    fontFamily: fontFamilies.serif,
    fontSize: 18,
    fontWeight: '700',
    color: stitchColors.ink,
    marginBottom: 4,
  },
  loadingSubtitle: {
    fontFamily: fontFamilies.inter,
    fontSize: 13,
    color: stitchColors.inkMuted,
    textAlign: 'center',
    marginBottom: 16,
  },
  matchBriefCard: {
    width: '100%',
    backgroundColor: stitchColors.background,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 12,
    padding: 14,
    gap: 8,
  },
  matchBriefHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  matchBriefTitle: {
    fontFamily: fontFamilies.outfit,
    fontSize: 13,
    fontWeight: '700',
    color: stitchColors.ink,
  },
  matchPointRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  matchPointText: {
    fontFamily: fontFamilies.inter,
    fontSize: 12.5,
    color: stitchColors.inkSoft,
    flex: 1,
  },
  matchAdviceText: {
    fontFamily: fontFamilies.inter,
    fontSize: 12,
    color: stitchColors.primary,
    marginTop: 4,
    fontWeight: '500',
  },

  // Preview Container
  previewContainer: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.paperSoft,
  },
  tabGroup: {
    maxWidth: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: stitchColors.background,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  tabBtnActive: {
    backgroundColor: stitchColors.primary,
    borderColor: stitchColors.primary,
  },
  tabBtnText: {
    fontFamily: fontFamilies.inter,
    fontSize: 12,
    fontWeight: '600',
    color: stitchColors.inkMuted,
  },
  tabBtnTextActive: {
    color: stitchColors.white,
    fontWeight: '700',
  },
  editToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.2)',
  },
  editToggleBtnActive: {
    backgroundColor: stitchColors.primary,
    borderColor: stitchColors.primary,
  },
  editToggleText: {
    fontFamily: fontFamilies.inter,
    fontSize: 11.5,
    fontWeight: '600',
    color: stitchColors.primary,
  },
  editToggleTextActive: {
    color: stitchColors.white,
  },

  // AI Toolbar
  aiToolbarScroll: {
    maxHeight: 38,
    marginBottom: 6,
    marginTop: 4,
  },
  aiToolbarContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  aiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: stitchColors.background,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  aiPillText: {
    fontFamily: fontFamilies.inter,
    fontSize: 11.5,
    fontWeight: '500',
    color: '#475569',
  },

  // Text Content
  previewScroll: {
    flex: 1,
    paddingHorizontal: 16,
  },
  previewScrollContent: {
    paddingVertical: 10,
  },
  stepper: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.paperSoft,
  },
  stepperItem: { flex: 1, alignItems: 'center', gap: 3, minWidth: 0 },
  stepperDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: stitchColors.paperSoft,
  },
  stepperDotActive: { backgroundColor: stitchColors.primary },
  stepperDotText: { fontSize: 10, fontWeight: '700', color: stitchColors.inkMuted },
  stepperDotTextActive: { color: stitchColors.white },
  stepperLabel: { fontSize: 9.5, color: stitchColors.inkMuted, fontWeight: '600', textAlign: 'center' },
  stepperLabelActive: { color: stitchColors.ink, fontWeight: '700' },
  missingFieldsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: stitchRadius.sm,
    backgroundColor: stitchColors.paperSoft,
    borderWidth: 1,
    borderColor: stitchColors.warningDeep,
  },
  missingFieldsText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: stitchColors.warningDeep,
  },
  stepFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: stitchColors.white,
    borderTopWidth: 1,
    borderTopColor: stitchColors.outlineVariant,
    zIndex: 2,
  },
  footerSecondaryBtn: {
    minHeight: 50,
    paddingHorizontal: 16,
    borderRadius: stitchRadius.button,
    borderWidth: 1,
    borderColor: stitchColors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerSecondaryBtnText: { color: stitchColors.primary, fontSize: 14, fontWeight: '700' },
  footerPrimaryBtn: { flex: 1, minHeight: 50, marginTop: 0 },
  expandPill: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: stitchColors.primary,
    shadowColor: stitchColors.ink,
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  expandPillText: { color: stitchColors.white, fontSize: 13, fontWeight: '800' },
  sendStepContent: { padding: 16, paddingBottom: 24 },
  backLink: { alignSelf: 'flex-start', paddingVertical: 6, marginBottom: 8 },
  backLinkText: { color: stitchColors.primary, fontSize: 14, fontWeight: '600' },
  payGate: {
    marginBottom: 10,
    gap: 2,
  },
  payGateText: {
    fontSize: 13,
    fontWeight: '700',
    color: stitchColors.ink,
  },
  payGateHint: {
    fontSize: 12,
    color: stitchColors.inkMuted,
  },
  payGateLink: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.sienna,
    marginTop: 4,
  },
  cvPreviewArea: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 8,
  },
  cvAiNotice: {
    fontFamily: fontFamilies.inter,
    fontSize: 12,
    lineHeight: 17,
    color: stitchColors.warningDeep,
    backgroundColor: stitchColors.warningBg,
    borderRadius: stitchRadius.DEFAULT,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  cvPreviewPage: {
    flex: 1,
    minHeight: 260,
    borderRadius: stitchRadius.DEFAULT,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: stitchColors.outlineVariant,
  },
  previewText: {
    fontFamily: fontFamilies.inter,
    fontSize: 13.5,
    lineHeight: 22,
    color: '#1E293B',
    backgroundColor: stitchColors.background,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  editorTextInput: {
    fontFamily: fontFamilies.inter,
    fontSize: 13.5,
    lineHeight: 22,
    color: stitchColors.ink,
    backgroundColor: stitchColors.white,
    padding: 16,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: stitchColors.primary,
    minHeight: 220,
    textAlignVertical: 'top',
  },

  // Match Tab
  matchTabCard: {
    backgroundColor: stitchColors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    padding: 16,
  },
  matchHeaderScore: {
    alignItems: 'center',
    gap: 2,
    marginBottom: 10,
  },
  matchScoreBig: {
    fontFamily: fontFamilies.serif,
    fontSize: 32,
    fontWeight: '800',
    color: stitchColors.primary,
  },
  matchScoreHeadline: {
    fontFamily: fontFamilies.outfit,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#475569',
  },
  divider: {
    height: 1,
    backgroundColor: stitchColors.glassBorder,
    marginVertical: 12,
  },
  matchSectionTitle: {
    fontFamily: fontFamilies.outfit,
    fontSize: 13,
    fontWeight: '700',
    color: stitchColors.ink,
    marginBottom: 8,
  },
  matchPointItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 8,
  },
  matchPointItemText: {
    fontFamily: fontFamilies.inter,
    fontSize: 12.5,
    lineHeight: 18,
    color: stitchColors.inkSoft,
    flex: 1,
  },
  strategicBox: {
    marginTop: 10,
    backgroundColor: 'rgba(124, 58, 237, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.18)',
    borderRadius: 10,
    padding: 12,
  },
  strategicTitle: {
    fontFamily: fontFamilies.outfit,
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.primary,
    marginBottom: 4,
  },
  strategicText: {
    fontFamily: fontFamilies.inter,
    fontSize: 12,
    lineHeight: 17,
    color: '#4C1D95',
  },

  // Utility row (Copier WhatsApp & Télécharger PDF)
  utilRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
  },
  utilBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: stitchColors.background,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    paddingVertical: 10,
    borderRadius: 10,
  },
  utilBtnSuccess: {
    borderColor: stitchColors.emerald,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
  },
  utilBtnText: {
    fontFamily: fontFamilies.inter,
    fontSize: 12,
    fontWeight: '600',
    color: stitchColors.inkSoft,
  },

  // Actions Box & Channel Selector
  actionsBox: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: stitchColors.paperSoft,
  },
  actionsTitle: {
    fontFamily: fontFamilies.inter,
    fontSize: 11.5,
    fontWeight: '600',
    color: stitchColors.inkMuted,
    marginBottom: 8,
  },
  channelSegmentContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  channelSegmentPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: stitchColors.background,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  channelSegmentPillActiveWhatsApp: {
    backgroundColor: 'rgba(16, 185, 129, 0.10)',
    borderColor: stitchColors.emerald,
  },
  channelSegmentPillActiveEmail: {
    backgroundColor: 'rgba(124, 58, 237, 0.10)',
    borderColor: stitchColors.primary,
  },
  channelSegmentText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 12,
    fontWeight: '600',
    color: stitchColors.inkMuted,
  },
  channelSegmentTextActiveWhatsApp: {
    color: stitchColors.emeraldDeep,
    fontWeight: '700',
  },
  channelSegmentTextActiveEmail: {
    color: stitchColors.primary,
    fontWeight: '700',
  },

  // 1-Click WhatsApp Box
  oneClickBox: {
    gap: 8,
  },
  linkedBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  linkedBadgeText: {
    fontFamily: fontFamilies.inter,
    fontSize: 11.5,
    color: stitchColors.emeraldDeep,
    fontWeight: '600',
  },
  primaryOneClickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: stitchColors.emeraldDeep,
    paddingVertical: 13,
    borderRadius: 12,
    shadowColor: stitchColors.emerald,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  primaryOneClickBtnText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 14,
    fontWeight: '700',
    color: stitchColors.white,
  },

  // Unlinked WhatsApp Box
  unlinkedBox: {
    gap: 8,
    backgroundColor: 'rgba(245, 158, 11, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
    borderRadius: 12,
    padding: 12,
  },
  unlinkedWarningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  unlinkedWarningTitle: {
    fontFamily: fontFamilies.outfit,
    fontSize: 12.5,
    fontWeight: '700',
    color: stitchColors.warning,
  },
  unlinkedWarningDesc: {
    fontFamily: fontFamilies.inter,
    fontSize: 11.5,
    lineHeight: 16,
    color: '#475569',
  },
  unlinkedActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  pairingOfferBtn: {
    flex: 1.1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: stitchColors.primary,
    paddingVertical: 10,
    borderRadius: 10,
  },
  pairingOfferBtnText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.white,
  },
  manualFallbackBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: stitchColors.white,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    paddingVertical: 10,
    borderRadius: 10,
  },
  manualFallbackBtnText: {
    fontFamily: fontFamilies.inter,
    fontSize: 11.5,
    fontWeight: '600',
    color: stitchColors.inkSoft,
    textAlign: 'center',
  },

  // Email Box
  emailBox: {
    gap: 8,
  },
  primaryEmailBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: stitchColors.primary,
    paddingVertical: 13,
    borderRadius: 12,
    shadowColor: stitchColors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  primaryEmailBtnText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 14,
    fontWeight: '700',
    color: stitchColors.white,
  },

  // Secondary text buttons row
  secondaryActionsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    marginTop: 4,
  },
  textFallbackBtn: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  textFallbackBtnText: {
    fontFamily: fontFamilies.inter,
    fontSize: 11,
    color: stitchColors.inkMuted,
    textDecorationLine: 'underline',
  },
  applyPriceBanner: {
    fontFamily: fontFamilies.inter,
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.sienna,
    marginBottom: 8,
  },
  recipientText: { fontSize: 13, fontWeight: '700', color: stitchColors.ink, marginBottom: 10 },
  subHintText: {
    fontFamily: fontFamilies.inter,
    fontSize: 10.5,
    color: stitchColors.inkSubtle,
    textAlign: 'center',
    marginTop: 2,
  },

  // Legacy channel styles for compatibility
  channelRow: {
    flexDirection: 'row',
    gap: 8,
  },
  channelBtnInApp: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: stitchColors.primary,
    paddingVertical: 10,
    borderRadius: 8,
  },
  channelBtnWhatsapp: {
    flex: 1.15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: stitchColors.emeraldDeep,
    paddingVertical: 10,
    borderRadius: 8,
  },
  channelBtnEmail: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: stitchColors.background,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  channelBtnText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 11.5,
    fontWeight: '600',
    color: stitchColors.white,
  },
  savedHint: {
    fontFamily: fontFamilies.inter,
    fontSize: 10.5,
    color: stitchColors.inkMuted,
    textAlign: 'center',
    marginTop: 8,
  },

  // Rich Receipt Confirmation View
  receiptContainer: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  receiptIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  receiptTitle: {
    fontFamily: fontFamilies.outfit,
    fontSize: 18,
    fontWeight: '800',
    color: stitchColors.ink,
    marginBottom: 4,
    textAlign: 'center',
  },
  receiptSubtitle: {
    fontFamily: fontFamilies.inter,
    fontSize: 12.5,
    color: stitchColors.inkMuted,
    textAlign: 'center',
    marginBottom: 16,
    paddingHorizontal: 12,
  },
  receiptCard: {
    width: '100%',
    backgroundColor: stitchColors.background,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 12,
    padding: 16,
    gap: 10,
    marginBottom: 18,
  },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  receiptLabel: {
    fontFamily: fontFamilies.inter,
    fontSize: 12,
    color: stitchColors.inkMuted,
  },
  receiptValue: {
    fontFamily: fontFamilies.inter,
    fontSize: 12.5,
    color: stitchColors.ink,
    maxWidth: '65%',
    textAlign: 'right',
    fontWeight: '500',
  },
  receiptValueBold: {
    fontFamily: fontFamilies.outfit,
    fontSize: 13,
    fontWeight: '700',
    color: stitchColors.primary,
  },
  receiptValueChannel: {
    fontFamily: fontFamilies.inter,
    fontSize: 11.5,
    fontWeight: '600',
    color: stitchColors.emeraldDeep,
  },
  receiptStatusBadge: {
    backgroundColor: 'rgba(59, 130, 246, 0.12)',
    borderWidth: 0.5,
    borderColor: 'rgba(59, 130, 246, 0.3)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  receiptStatusBadgeText: {
    fontFamily: fontFamilies.inter,
    fontSize: 10.5,
    color: '#60A5FA',
    fontWeight: '600',
  },
  receiptValueMuted: {
    fontFamily: fontFamilies.inter,
    fontSize: 11,
    color: stitchColors.inkSubtle,
    fontStyle: 'italic',
  },
  receiptTimelineBtn: {
    width: '100%',
    minHeight: 48,
    justifyContent: 'center',
    backgroundColor: stitchColors.primary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 8,
  },
  receiptTimelineBtnText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 13,
    fontWeight: '600',
    color: stitchColors.white,
  },
  receiptCloseBtn: {
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  receiptCloseBtnText: {
    fontFamily: fontFamilies.inter,
    fontSize: 12.5,
    color: stitchColors.inkMuted,
    fontWeight: '600',
  },

  // Sent Confirmation
  sentContainer: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
  },
  sentIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  sentTitle: {
    fontFamily: fontFamilies.serif,
    fontSize: 19,
    fontWeight: '700',
    color: stitchColors.ink,
    marginBottom: 6,
    textAlign: 'center',
  },
  sentDesc: {
    fontFamily: fontFamilies.inter,
    fontSize: 13,
    lineHeight: 19,
    color: stitchColors.inkMuted,
    textAlign: 'center',
    marginBottom: 20,
  },
  doneBtn: {
    backgroundColor: stitchColors.primary,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 8,
  },
  doneBtnText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 13,
    fontWeight: '500',
    color: stitchColors.white,
  },

  // Official CV Card Preview styles (Gabarit 2 Colonnes)
});
