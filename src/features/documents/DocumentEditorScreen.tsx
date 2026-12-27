/**
 * Word-like WYSIWYG Report & Thesis Editor — Campus 360
 * Authentic Rich Text Editor with real Bold, Headings (H2, H3),
 * genuine bullet and numbered lists, tables, callouts, and native Cover Page.
 */
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Pressable,
  SafeAreaView,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Modal,
  AppState,
  Platform,
  KeyboardAvoidingView,
  Switch,
} from 'react-native';
import { mobileApiFetch as authFetch } from '../auth/betterAuth';
import { EditorAiChat } from './EditorAiChat';
import type { CampusDocument } from '../../types';
import { DocumentSourcesPanel } from './DocumentSourcesModal';
import { KeyboardSafeView } from '../../ui/KeyboardSafeView';
import { DocumentImagesModal, type InsertFigurePayload } from './DocumentImagesModal';
import { listDocumentImages, resolveFileUrls, type DocumentFile } from './documentFilesApi';
import { buildPreviewHtml, buildWysiwygHtml } from './editorTemplate';
import { applyStylePatch, resolveStyle, type DocumentStylePatch } from './documentStyle';
import { classifySection } from './documentRender';
import { insertableHtml } from './aiHtml';
import { shareDocument, type ExportFormat } from './shareExport';
import { PlanEditorScreen, type WritingScope } from './PlanEditorScreen';
import type { ChapterOffer } from './planOutline';
import { fetchPlan } from './planApi';
import { applyCitations, citeTag, isBibliography, relinkCitations } from './citationStyle';
import { BibliographyScreen } from './BibliographyScreen';
import { citationLabels, fetchReferences, type DocumentReference, type ReferencesView } from './referencesApi';
import { DocumentStylePanel } from './DocumentStylePanel';
import { EditorSurface, type EditorSurfaceHandle } from './EditorSurface';
import { confirmTodoMarker, fillAllTodoMarkers, fillTodoMarker, findTodoMarkers, numberDocument } from './documentNumbering';
import { DocumentTodoPanel } from './DocumentTodoPanel';
import type { TodoGroup, TodoItem } from './todoGroups';
import { createSectionSaver, type SaveReason, type SaveState } from './sectionSaves';
import { AiEditSheet, type EditTarget } from './AiEditSheet';
import { SectionHistoryModal } from './SectionHistoryModal';
import { SectionManagerModal } from './SectionManagerModal';
import { DocumentOutlineView } from './DocumentOutlineView';
import { DefenseCoachModal } from '../../ui/screens/DefenseCoachModal';
import {
  Sparkles, Send, ArrowLeft, Plus, Trash2, FileText, Image as ImageIcon, BookOpen, Eye, ClipboardList, AlertCircle, School, GraduationCap, History, ListOrdered, PenLine, Quote,
} from 'lucide-react-native';
import { stitchColors } from '../../theme/stitch';
import { AppAlert } from '../../ui/AppAlert';
import { PRICE_REPORT, PRICE_THESIS, PRICE_THESIS_CHAPTER } from '../../types';
import { assistantFetch, fetchWriting, writeDocument, WritingLockedError, type WritingProgress, type WrittenSection } from './fullWritingApi';
import { fetchBonusState } from '../wallet/bonusApi';
import { IdentityWatermark } from '../security/IdentityWatermark';

const WRITING_POLL_MS = 4_000;
// The cover is saved like a section, under this id.
const COVER = '@cover';
// Asked in the bottom bar about the text already there: shown as before / after, never as a new draft.
const EDIT_REQUEST = /^\s*(corrige|am[ée]liore|reformule|raccourci|simplifie|d[ée]veloppe)/i;

type Document = {
  id: string;
  title: string;
  description?: string;
  template_type: string;
  font_family: string;
  line_spacing: number;
  margins: string;
  cover_template: string;
  cover_data: Record<string, string | boolean>;
  // Raw stored style; read through resolveStyle().
  document_style?: unknown;
  // The AI may write everywhere: paid report or thesis, CV, letter.
  writing_unlocked?: boolean;
};

// Cover fields. Examples are generic: nothing here is printed unless the student types it.
const COVER_FIELDS: { key: string; label: string; placeholder: string; multiline?: boolean; stageOnly?: boolean }[] = [
  { key: 'university', label: 'Université', placeholder: 'Ex. : Université de …' },
  { key: 'school', label: 'École / Institut', placeholder: 'Ex. : Institut universitaire de technologie' },
  { key: 'faculty', label: 'Faculté / Département', placeholder: 'Ex. : Département de génie informatique' },
  { key: 'degree', label: 'Diplôme préparé', placeholder: 'Ex. : Licence professionnelle' },
  { key: 'title', label: 'Titre (thème)', placeholder: 'Ex. : Mise en place d’un tableau de bord qualité' },
  { key: 'subtitle', label: 'Sous-titre', placeholder: 'Ex. : Cas du service qualité de …', multiline: true },
  { key: 'studentName', label: 'Nom et prénom', placeholder: 'Votre nom complet' },
  { key: 'matricule', label: 'Matricule', placeholder: 'Votre matricule' },
  { key: 'specialty', label: 'Filière / spécialité', placeholder: 'Ex. : Gestion des entreprises' },
  { key: 'company', label: 'Entreprise d’accueil', placeholder: 'Nom de l’entreprise', stageOnly: true },
  { key: 'period', label: 'Période du stage', placeholder: 'Ex. : du 3 juin au 30 août 2026', stageOnly: true },
  { key: 'tutorCorporate', label: 'Encadreur professionnel', placeholder: 'Nom et fonction', stageOnly: true },
  { key: 'tutorAcademic', label: 'Encadreur académique', placeholder: 'Ex. : Dr …' },
  { key: 'year', label: 'Année académique', placeholder: 'Ex. : 2025-2026' },
];

type DocumentSection = {
  id: string;
  title: string;
  content_html: string;
  sort_order: number;
  is_system: boolean;
};

type DocumentEditorScreenProps = {
  documentId: string;
  onClose: () => void;
  onOpenWallet?: () => void;
  catalogueDocuments?: CampusDocument[];
};

/** What has just been written: only the whole document is « Document rédigé ». */
const writtenTitle = (scope: 'first_part' | 'full' | 'chapter') =>
  scope === 'first_part' ? 'Première partie rédigée' : scope === 'chapter' ? 'Chapitre rédigé' : 'Document rédigé';

const hasText = (html?: string) => !!html?.replace(/<[^>]*>|&nbsp;/g, '').trim();
// Pages that say nothing about how far the writing went.
const isSidePage = (title: string) =>
  /^(page de garde|sommaire|table des mati|liste des|annexe|bibliographie|webographie|r[ée]f[ée]rences|d[ée]dicace|remerciement|r[ée]sum[ée]|abstract|fiche d)/i.test(title.trim());

export function DocumentEditorScreen({ documentId, onClose, onOpenWallet, catalogueDocuments }: DocumentEditorScreenProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [report, setReport] = useState<Document | null>(null);
  const [sections, setSections] = useState<DocumentSection[]>([]);
  const [currentSectionId, setCurrentSectionId] = useState<string | null>(null);

  // `sections` always holds the latest text, saved or not. `editorSeed` is the HTML the
  // WebView is built from: it only changes when a section is (re)opened, never
  // on keystrokes, otherwise the editor would reload and lose the cursor.
  const [editorSeed, setEditorSeed] = useState('');
  const [wordCount, setWordCount] = useState(0);
  const [editorTab, setEditorTab] = useState<'document' | 'sources' | 'assistant'>('document');
  const [selectedSources, setSelectedSources] = useState<DocumentFile[]>([]);

  // What is not on the server yet, section by section (sectionSaves.ts).
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const sectionsRef = useRef<DocumentSection[]>([]);
  const putSections = useCallback((next: DocumentSection[]) => {
    sectionsRef.current = next;
    setSections(next);
  }, []);
  // Works of the document. The text keeps which work is cited; how it reads is computed here.
  const refsRef = useRef<ReferencesView | null>(null);
  const [refs, setRefs] = useState<ReferencesView | null>(null);
  const [bibliography, setBibliography] = useState<{ focusId: string | null } | null>(null);
  const withCitations = useCallback(
    (list: DocumentSection[]) => (refsRef.current ? applyCitations(list, refsRef.current.references, refsRef.current.style) : list),
    [],
  );
  const [saver] = useState(() =>
    createSectionSaver({
      onState: setSaveState,
      send: async (sectionId, html, reason) => {
        const path = `/api/mobile/documents/${documentId}${sectionId === COVER ? '' : `/sections/${sectionId}`}`;
        const res = await authFetch(path, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(sectionId === COVER ? { cover_data: JSON.parse(html) } : { content_html: html, snapshot: reason }),
        });
        if (!res.ok) throw new Error('Enregistrement refusé.');
      },
    }),
  );
  // Leaving the app or the screen saves at once.
  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => { if (state !== 'active') void saver.flush(); });
    return () => {
      listener.remove();
      void saver.flush();
    };
  }, [saver]);
  // Set just before the page applies an AI edit: the change it sends back keeps the old text.
  const nextReason = useRef<SaveReason | undefined>(undefined);
  // Set just before a citation is inserted: the numbers after it may change.
  const citationAdded = useRef(false);
  // Gap to show once the section that holds it is open.
  const pendingFocus = useRef<{ raw: string; occurrence: number } | null>(null);
  const [todoFocus, setTodoFocus] = useState<{ sectionId: string; raw: string; occurrence: number } | null>(null);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [managerVisible, setManagerVisible] = useState(false);
  const [planVisible, setPlanVisible] = useState(false);
  // A plan was proposed and never validated: the document opens on it.
  const [planWaiting, setPlanWaiting] = useState(false);
  const [writing, setWriting] = useState<WritingProgress | null>(null);
  const followed = useRef<string | null>(null);

  // AI states
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  // Images modal
  const [imagesModalVisible, setImagesModalVisible] = useState(false);
  const [imagesCount, setImagesCount] = useState(0);

  // Section modal
  const [showAddSection, setShowAddSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [addingSection, setAddingSection] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [writingRest, setWritingRest] = useState(false);
  const [styleVisible, setStyleVisible] = useState(false);
  const [coverLogoUrls, setCoverLogoUrls] = useState<{ school?: string | null; company?: string | null; department?: string | null }>({});
  const [exportVisible, setExportVisible] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [todoVisible, setTodoVisible] = useState(false);
  const [coachVisible, setCoachVisible] = useState(false);
  // Figure suggested by the AI card the student tapped, shown in the images sheet.
  const [imageSuggestion, setImageSuggestion] = useState<string | null>(null);
  const previewSurfaceRef = useRef<EditorSurfaceHandle | null>(null);

  const editorSurfaceRef = useRef<EditorSurfaceHandle | null>(null);
  const pendingEditorScripts = useRef<string[]>([]);

  // Runs the commands queued while another tab was shown, once the editor is visible again.
  useEffect(() => {
    if (editorTab !== 'document' || pendingEditorScripts.current.length === 0) return;
    const timer = setTimeout(() => {
      const scripts = pendingEditorScripts.current.splice(0);
      scripts.forEach((script) => editorSurfaceRef.current?.injectJavaScript(script));
    }, 80);
    return () => clearTimeout(timer);
  }, [editorTab]);

  // Source count comes from the Sources panel (always mounted); images are counted here.
  const loadCounts = useCallback(() => {
    listDocumentImages(documentId)
      .then((images) => setImagesCount(images.length))
      .catch(() => {});
  }, [documentId]);

  // Signed URLs for the images of the open section, pushed into the editor once it is ready.
  const resolveEditorImages = useCallback(async (html: string) => {
    const ids = Array.from(html.matchAll(/data-file-id="([0-9a-fA-F-]{36})"/g), (m) => m[1].toLowerCase());
    if (ids.length === 0) return;
    try {
      const urls = await resolveFileUrls(ids);
      editorSurfaceRef.current?.injectJavaScript(`applyImageUrls(${JSON.stringify(urls)}); true;`);
    } catch (e) {
      console.warn('[editor] image URL resolution failed:', e);
    }
  }, []);

  // The works changed (corrected, other style, cited elsewhere): the citations follow, on screen only.
  const applyReferences = useCallback((view: ReferencesView) => {
    refsRef.current = view;
    setRefs(view);
    const next = withCitations(sectionsRef.current);
    if (next.every((s, i) => s === sectionsRef.current[i])) return;
    putSections(next);
    setCurrentSectionId((open) => {
      const shown = next.find((s) => s.id === open);
      if (shown && isBibliography(shown.title)) setEditorSeed(shown.content_html);
      else if (shown) editorSurfaceRef.current?.injectJavaScript(`setCitationLabels(${JSON.stringify(citationLabels(shown.content_html))}); true;`);
      return open;
    });
  }, [putSections, withCitations]);
  const loadReferences = useCallback(
    () => fetchReferences(documentId).then(applyReferences).catch(() => undefined),
    [applyReferences, documentId],
  );

  // Load report data
  const loadReport = useCallback(async () => {
    try {
      setError('');
      const res = await authFetch(`/api/mobile/documents/${documentId}`);
      if (!res.ok) throw new Error('Impossible de charger le document.');
      const data = await res.json();
      const { cover_data: savedCover, ...rest } = data.document;
      const waiting = saver.pending(COVER);
      setReport({ ...rest, cover_data: waiting ? JSON.parse(waiting) : savedCover });
      // Text not saved yet is newer than the server's.
      const fetched = withCitations((data.sections || []).map((s: DocumentSection) => ({ ...s, content_html: saver.pending(s.id) ?? s.content_html ?? '' })));
      if (data.document.template_type === 'stage' || data.document.template_type === 'memoire') void loadReferences();
      putSections(fetched);
      // Stay on the open section when the document is loaded again.
      setCurrentSectionId((open) => {
        const shown = fetched.find((s) => s.id === open) ?? fetched[0];
        setEditorSeed(shown?.content_html ?? '');
        return shown?.id ?? null;
      });
      loadCounts();
    } catch (err: any) {
      setError(err.message || 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [documentId, loadCounts, loadReferences, putSections, saver, withCitations]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const flushPendingSave = () => saver.flush();

  // Sections the AI has just written: they fill the empty ones, never the student's text.
  const receiveSections = useCallback((written: WrittenSection[]) => {
    const local = new Map(sectionsRef.current.map((s) => [s.id, s]));
    const next = withCitations(written.map((s) => {
      const mine = local.get(s.id);
      const typed = saver.pending(s.id);
      return { ...s, content_html: typed ?? (hasText(mine?.content_html) ? mine!.content_html : s.content_html ?? '') };
    }));
    setCurrentSectionId((open) => {
      const shown = next.find((s) => s.id === open) ?? next[0];
      if (shown && shown.content_html !== (local.get(shown.id)?.content_html ?? '')) setEditorSeed(shown.content_html);
      return shown?.id ?? null;
    });
    putSections(next);
  }, [putSections, saver, withCitations]);

  // What the AI read in the discussion fills the empty cover fields, never what is typed.
  const receiveCover = useCallback((found: Record<string, string | boolean>) => {
    setReport((prev) => {
      if (!prev) return prev;
      const missing = Object.entries(found).filter(([key]) => prev.cover_data?.[key] === undefined);
      return missing.length > 0 ? { ...prev, cover_data: { ...(prev.cover_data ?? {}), ...Object.fromEntries(missing) } } : prev;
    });
  }, []);

  // `asked`: the student has just started it. It may already be over: its end is told all the same.
  const checkWriting = useCallback(async (asked = false) => {
    const data = await fetchWriting(documentId);
    receiveSections(data.sections);
    receiveCover(data.cover_data ?? {});
    setWriting(data.writing);
    const job = data.writing;
    if (!job) return;
    if (asked || job.state === 'running') followed.current = job.id;
    if (job.state === 'running') return;
    if (followed.current !== job.id) return;
    followed.current = null;
    void loadReferences();
    if (job.state !== 'failed' && job.scope === 'full') setReport((prev) => (prev ? { ...prev, writing_unlocked: true } : prev));
    if (job.state === 'done') AppAlert.alert(writtenTitle(job.scope), 'Relis chaque section et complète les passages entre crochets.');
    if (job.state === 'failed') {
      setReport((prev) => (prev && job.scope === 'full' ? { ...prev, writing_unlocked: false } : prev));
      AppAlert.alert('Rédaction impossible', 'L’IA n’a rien pu écrire. Ce que tu avais utilisé t’a été rendu : réessaie dans un instant.');
    }
  }, [documentId, loadReferences, receiveCover, receiveSections]);

  // Once at opening (a writing may be running), then until it ends.
  const running = writing?.state === 'running';
  useEffect(() => {
    if (loading || error) return;
    if (!running) {
      checkWriting().catch(() => undefined);
      return;
    }
    const timer = setInterval(() => void checkWriting().catch(() => undefined), WRITING_POLL_MS);
    return () => clearInterval(timer);
  }, [loading, error, running, checkWriting]);

  // The first part is written and chapters are still empty: the AI can write the rest, paid once.
  const isAcademic = report?.template_type === 'stage' || report?.template_type === 'memoire' || report?.template_type === 'blank';
  const bodySections = sections.filter((s) => !isSidePage(s.title));
  const canWriteRest =
    isAcademic &&
    bodySections.some((s) => hasText(s.content_html)) &&
    bodySections.some((s) => !hasText(s.content_html));
  const alreadyPaid = report?.writing_unlocked === true;
  const hasPlan = report?.template_type === 'stage' || report?.template_type === 'memoire';
  useEffect(() => {
    if (!hasPlan) return;
    fetchPlan(documentId)
      .then((view) => {
        const waiting = Boolean(view.plan) && !view.validatedAt;
        setPlanWaiting(waiting);
        if (waiting) setPlanVisible(true);
      })
      .catch(() => undefined);
  }, [documentId, hasPlan]);
  const restPrice = report?.template_type === 'memoire' ? PRICE_THESIS : PRICE_REPORT;

  const [reportCredits, setReportCredits] = useState(0);
  const inPack = report?.template_type === 'stage' && reportCredits > 0;
  useEffect(() => {
    if (report?.template_type !== 'stage' || alreadyPaid) return;
    fetchBonusState().then((state) => setReportCredits(state.reportCredits)).catch(() => undefined);
  }, [report?.template_type, alreadyPaid]);

  const writeRest = async (scope: WritingScope = 'full', sectionId?: string) => {
    if (!report || writingRest) return;
    setWritingRest(true);
    try {
      if (!(await saver.flush())) throw new Error('Ton texte n’est pas encore enregistré. Vérifie ta connexion, puis réessaie.');
      const result = await writeDocument({ documentId, documentType: report.template_type, scope, sectionId, background: true });
      if (result.ok && result.running) {
        await checkWriting(true);
      } else if (result.ok) {
        await loadReport();
        if (result.unlockedOnly) {
          AppAlert.alert('Document débloqué', 'L’IA peut maintenant rédiger chaque section avec toi, sans nouveau paiement.');
        } else {
          AppAlert.alert(writtenTitle(scope), 'Relis chaque section et complète les passages entre crochets.');
        }
      } else if (result.code === 'WRITING_RUNNING') {
        await checkWriting(true);
      } else if (result.code === 'INSUFFICIENT_COINS' && onOpenWallet) {
        AppAlert.alert('Solde insuffisant', result.message, [
          { text: 'Annuler', style: 'cancel' },
          { text: 'Recharger', onPress: onOpenWallet },
        ]);
      } else {
        AppAlert.alert('Rédaction impossible', result.message);
      }
    } catch (e) {
      AppAlert.alert('Rédaction impossible', e instanceof Error ? e.message : 'Réessaie dans un instant.');
    } finally {
      setWritingRest(false);
    }
  };

  const confirmWriteRest = () =>
    AppAlert.alert(
      'Rédiger la suite',
      alreadyPaid
        ? `L'IA rédige toutes les sections encore vides. C'est déjà payé. Ton texte actuel n'est pas modifié.`
        : inPack
        ? `L'IA rédige toutes les sections encore vides. C'est inclus dans ton Pack Soutenance. Ton texte actuel n'est pas modifié.`
        : `L'IA rédige toutes les sections encore vides pour ${restPrice.toLocaleString('fr-FR')} FCFA, débités une seule fois de ton solde. Ton texte actuel n'est pas modifié.`,
      [
        { text: 'Annuler', style: 'cancel' },
        ...(report?.template_type === 'memoire' && !alreadyPaid ? [{ text: 'Payer par chapitre', onPress: () => { setTimeout(() => setPlanVisible(true), 350); } }] : []),
        { text: alreadyPaid || inPack ? 'Rédiger' : 'Payer', onPress: () => void writeRest() },
      ],
    );
  const confirmChapter = (chapter: ChapterOffer) =>
    AppAlert.alert(
      'Rédiger un chapitre',
      `L'IA rédige « ${chapter.title} »${chapter.extra ? ` avec ${chapter.extra}` : ''} pour ${PRICE_THESIS_CHAPTER.toLocaleString('fr-FR')} FCFA, débités une seule fois de ton solde et rendus si l'IA échoue.`,
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Payer', onPress: () => void writeRest('chapter', chapter.sectionId) },
      ],
    );

  // Asked from the plan, once it is closed: an alert under a modal would not show.
  const writeFromPlan = (scope: WritingScope, chapter?: ChapterOffer) => {
    setPlanVisible(false);
    setTimeout(() => (chapter ? confirmChapter(chapter) : scope === 'first_part' ? void writeRest('first_part') : confirmWriteRest()), 350);
  };

  // The server refused to write this section: offer to pay the document, once.
  const showLocked = (message: string) =>
    AppAlert.alert('Rédaction payante', `${message}\n\nL'IA rédige alors les sections encore vides, puis t'aide partout sans nouveau paiement.`, [
      { text: 'Plus tard', style: 'cancel' },
      { text: 'Payer', onPress: () => void writeRest() },
    ]);

  const [closing, setClosing] = useState(false);
  const handleClose = async () => {
    if (closing) return;
    setClosing(true);
    const saved = await saver.flush();
    setClosing(false);
    if (saved) {
      onClose();
      return;
    }
    AppAlert.alert('Texte non enregistré', 'La connexion a échoué. Si tu quittes maintenant, tes dernières modifications sont perdues.', [
      { text: 'Quitter quand même', style: 'destructive', onPress: onClose },
      { text: 'Réessayer', onPress: () => void handleClose() },
    ]);
  };

  const handleSelectSection = (sectionId: string) => {
    if (currentSectionId === sectionId) return;
    void saver.flush();
    putSections(withCitations(sectionsRef.current));
    setCurrentSectionId(sectionId);
    setEditorSeed(sectionsRef.current.find((s) => s.id === sectionId)?.content_html || '');
    setEditorTab('document');
  };

  // New text of a section: in the app at once, on the server after a pause (or now, with
  // the old text kept, when something else than typing replaced it).
  const editSection = (sectionId: string, html: string, reason?: SaveReason) => {
    putSections(sectionsRef.current.map((s) => (s.id === sectionId ? { ...s, content_html: html } : s)));
    saver.edit(sectionId, html, { reason, now: Boolean(reason) });
  };

  const currentSection = sections.find(s => s.id === currentSectionId);
  const currentTitle = currentSection?.title ?? '';
  const currentHtml = currentSection?.content_html ?? '';
  const isSummarySection = /^(r[ée]sum[ée]|abstract)(?![a-zà-ÿ])/i.test(currentTitle.trim());

  // Message handler from WYSIWYG editor
  const handleEditorMessage = (event: any) => {
    try {
      const rawData = event.nativeEvent.data;
      const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
      if (data.type === 'ready') {
        resolveEditorImages(editorSeed);
        const spot = pendingFocus.current;
        pendingFocus.current = null;
        if (spot) editorSurfaceRef.current?.injectJavaScript(`focusTodo(${JSON.stringify(spot.raw)}, ${spot.occurrence}); true;`);
        return;
      }
      if (data.type === 'todo') {
        if (!currentSectionId) return;
        setTodoFocus({ sectionId: currentSectionId, raw: String(data.raw), occurrence: Number(data.occurrence) || 0 });
        setTodoVisible(true);
        return;
      }
      if (data.type === 'edit-target') {
        if (!data.html && !isSummarySection) AppAlert.alert('Section vide', 'Écris d’abord un texte : l’IA le corrige ou le reformule ensuite.');
        else setEditTarget({ html: String(data.html || ''), whole: data.whole === true });
        return;
      }
      if (data.type === 'edit-stale') {
        nextReason.current = undefined;
        AppAlert.alert('Texte modifié entre-temps', 'Le passage a changé pendant la demande : rien n’a été remplacé. Recommence sur le texte actuel.');
        return;
      }
      if (data.type === 'stats') {
        setWordCount(data.wordCount || 0);
        return;
      }
      if (data.type === 'suggestion') {
        const isTable = data.kind === 'table';
        const title = typeof data.title === 'string' ? data.title : '';
        AppAlert.alert(isTable ? 'Tableau conseillé' : 'Figure conseillée', typeof data.text === 'string' ? data.text : '', [
          {
            text: isTable ? 'Insérer le tableau' : 'Ajouter l’image',
            onPress: () => {
              if (isTable) {
                editorSurfaceRef.current?.injectJavaScript(`insertSuggestedTable(${JSON.stringify(title)}); true;`);
              } else {
                setImageSuggestion(typeof data.text === 'string' ? data.text : title);
                setImagesModalVisible(true);
              }
            },
          },
          { text: 'Retirer le conseil', style: 'destructive', onPress: () => editorSurfaceRef.current?.injectJavaScript('dismissSuggestion(); true;') },
          { text: 'Plus tard', style: 'cancel' },
        ]);
        return;
      }
      if (data.type === 'change') {
        setWordCount(data.wordCount || 0);
        if (!currentSectionId) return;
        const reason = nextReason.current;
        nextReason.current = undefined;
        editSection(currentSectionId, data.html || '', reason);
        if (citationAdded.current) {
          citationAdded.current = false;
          void saver.flush().then(loadReferences);
        }
      }
    } catch (e) {
      // Ignored
    }
  };

  // Debounced auto-save for cover data
  const handleCoverDataChange = (field: string, value: string | boolean) => {
    if (!report) return;
    const updatedCover = { ...(report.cover_data || {}), [field]: value };
    setReport(prev => prev ? { ...prev, cover_data: updatedCover } : prev);

    saver.edit(COVER, JSON.stringify(updatedCover));
  };

  // AI Prompt generation with WYSIWYG HTML insertion
  const handleRunAi = async (promptToSend: string) => {
    const prompt = promptToSend.trim();
    if (!prompt) {
      AppAlert.alert('Prompt requis', 'Décrivez ce que vous souhaitez rédiger.');
      return;
    }

    if (EDIT_REQUEST.test(prompt) && hasText(currentHtml)) {
      editorSurfaceRef.current?.injectJavaScript('requestEdit(); true;');
      return;
    }

    setAiLoading(true);
    try {
      const currentSec = sections.find(s => s.id === currentSectionId);
      const data = await assistantFetch<{ html?: string; text?: string }>('/api/mobile/documents/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'draft',
          prompt: prompt,
          sectionTitle: currentSec ? currentSec.title : 'Section',
          documentId,
          sectionId: currentSec?.id,
        }),
      });

      const generatedHtml = data.html || (data.text ? `<p>${data.text.replace(/\\n/g, '<br/>')}</p>` : '');
      if (generatedHtml) {
        editorSurfaceRef.current?.injectJavaScript(`insertAiContent(${JSON.stringify(generatedHtml)}); true;`);
        setAiPrompt('');
        AppAlert.alert('✨ IA', 'Contenu rédigé et inséré dans votre document !');
      } else {
        AppAlert.alert('Erreur IA', 'L’IA n’a rien renvoyé. Ton texte n’a pas changé, réessaie.');
      }
    } catch (err: any) {
      if (err instanceof WritingLockedError) showLocked(err.message);
      else AppAlert.alert('Erreur IA', err.message);
    } finally {
      setAiLoading(false);
    }
  };

  // Add new section
  const handleAddSection = async () => {
    if (!newSectionTitle.trim()) return;
    setAddingSection(true);
    try {
      const nextOrder = sections.length > 0 ? Math.max(...sections.map(s => s.sort_order)) + 1 : 0;
      const res = await authFetch(`/api/mobile/documents/${documentId}/sections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: newSectionTitle.trim(), sort_order: nextOrder }),
      });
      if (!res.ok) throw new Error("Impossible d'ajouter la section.");
      const data = await res.json();
      const newSec: DocumentSection = data.section;
      // Right after the open section, not behind the table of contents.
      const list = sectionsRef.current;
      const at = list.findIndex((s) => s.id === currentSectionId);
      const place = at < 0 ? list.length : at + 1;
      putSections([...list, newSec]);
      setNewSectionTitle('');
      setShowAddSection(false);
      handleSelectSection(newSec.id);
      if (place < list.length) await saveOrder([...list.slice(0, place), newSec, ...list.slice(place)]);
    } catch (err: any) {
      AppAlert.alert('Erreur', err.message);
    } finally {
      setAddingSection(false);
    }
  };

  // The whole order in one request; the old one comes back when it fails.
  const saveOrder = async (next: DocumentSection[]) => {
    const before = sectionsRef.current;
    putSections(next.map((s, index) => ({ ...s, sort_order: index })));
    try {
      const res = await authFetch(`/api/mobile/documents/${documentId}/sections`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orders: next.map((s, index) => ({ id: s.id, sort_order: index })) }),
      });
      if (!res.ok) throw new Error();
    } catch {
      const text = new Map(sectionsRef.current.map((s) => [s.id, s.content_html]));
      putSections(before.map((s) => ({ ...s, content_html: text.get(s.id) ?? s.content_html })));
      AppAlert.alert('Ordre non enregistré', 'La connexion a échoué : l’ancien ordre est remis.');
    }
  };
  const moveSection = (sectionId: string, step: -1 | 1) => {
    const next = [...sectionsRef.current];
    const at = next.findIndex((s) => s.id === sectionId);
    if (at < 0 || !next[at + step]) return;
    [next[at], next[at + step]] = [next[at + step], next[at]];
    void saveOrder(next);
  };
  const renameSection = async (sectionId: string, title: string) => {
    const old = sectionsRef.current.find((s) => s.id === sectionId)?.title;
    if (!old || old === title) return;
    const put = (value: string) => putSections(sectionsRef.current.map((s) => (s.id === sectionId ? { ...s, title: value } : s)));
    if (sectionId === currentSectionId) setEditorSeed(currentHtml);
    put(title);
    try {
      const res = await authFetch(`/api/mobile/documents/${documentId}/sections/${sectionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) throw new Error();
    } catch {
      put(old);
      AppAlert.alert('Titre non enregistré', 'La connexion a échoué : l’ancien titre est remis.');
    }
  };

  // Delete section
  const handleDeleteSection = async (sectionId: string) => {
    const sec = sections.find(s => s.id === sectionId);
    if (!sec) return;
    if (sec.is_system) {
      AppAlert.alert('Section obligatoire', 'Cette section fait partie du modèle officiel.');
      return;
    }
    AppAlert.alert(
      'Supprimer la section',
      `Voulez-vous supprimer "${sec.title}" ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer', style: 'destructive',
          onPress: async () => {
            try {
              const res = await authFetch(`/api/mobile/documents/${documentId}/sections/${sectionId}`, {
                method: 'DELETE',
              });
              if (!res.ok) throw new Error();
              saver.forget(sectionId);
              const remaining = sectionsRef.current.filter(s => s.id !== sectionId);
              putSections(remaining);
              if (currentSectionId === sectionId) {
                handleSelectSection(remaining[0]?.id ?? '');
              }
            } catch {
              AppAlert.alert('Erreur', 'Impossible de supprimer cette section.');
            }
          }
        }
      ]
    );
  };

  const exportDocument = async (format: ExportFormat) => {
    if (!report || sections.length === 0) return;
    setExporting(true);
    try {
      await shareDocument(documentId, report.title, format);
    } catch (error) {
      AppAlert.alert('Export', error instanceof Error ? error.message : 'Export impossible. Réessaie dans un instant.');
    } finally {
      setExporting(false);
    }
  };

  const style = useMemo(() => resolveStyle(report?.document_style), [report?.document_style]);
  const styleKey = useMemo(() => JSON.stringify(style), [style]);
  const editorHtml = useMemo(
    () => buildWysiwygHtml(editorSeed, currentTitle, style),
    // styleKey: rebuild only when a style value really changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editorSeed, currentTitle, styleKey],
  );

  // Cover logos shown in the preview.
  useEffect(() => {
    if (!previewVisible) return;
    const ids = [style.cover.schoolLogoFileId, style.cover.companyLogoFileId, style.cover.departmentLogoFileId].filter((v): v is string => Boolean(v));
    if (ids.length === 0) {
      setCoverLogoUrls({});
      return;
    }
    resolveFileUrls(ids)
      .then((urls) => setCoverLogoUrls({
        school: style.cover.schoolLogoFileId ? urls[style.cover.schoolLogoFileId] : null,
        company: style.cover.companyLogoFileId ? urls[style.cover.companyLogoFileId] : null,
        department: style.cover.departmentLogoFileId ? urls[style.cover.departmentLogoFileId] : null,
      }))
      .catch(() => setCoverLogoUrls({}));
  }, [previewVisible, style.cover.schoolLogoFileId, style.cover.companyLogoFileId, style.cover.departmentLogoFileId]);

  // Whole document, read-only, with the section being edited at its latest state.
  const previewHtml = useMemo(() => {
    if (!previewVisible || !report) return '';
    return buildPreviewHtml(
      { title: report.title, template_type: report.template_type, cover_data: report.cover_data || {} },
      (refs ? applyCitations(sections, refs.references, refs.style, true) : sections).map((s) => ({ title: s.title, html: s.content_html || '' })),
      style,
      coverLogoUrls,
    );
  }, [previewVisible, report, sections, refs, style, coverLogoUrls]);

  // Document style: applied at once (optimistic), saved in the background.
  const updateStyle = async (patch: DocumentStylePatch) => {
    if (!report) return;
    flushPendingSave();
    setEditorSeed(currentHtml);
    setReport({ ...report, document_style: applyStylePatch(report.document_style, patch) });
    try {
      await authFetch(`/api/mobile/documents/${documentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ document_style: patch }),
      });
    } catch (err) {
      AppAlert.alert('Style du document', err instanceof Error ? err.message : 'Réglage non enregistré.');
    }
  };

  // Editing commands need a visible editor (a hidden one cannot take focus), so
  // commands sent from another tab are queued and run once Document is shown.
  const runInEditor = (script: string) => {
    if (editorTab === 'document') {
      editorSurfaceRef.current?.injectJavaScript(script);
      return;
    }
    pendingEditorScripts.current.push(script);
    setEditorTab('document');
  };

  const insertFigure = (figure: InsertFigurePayload) =>
    runInEditor(
      `insertFigure(${JSON.stringify(figure.fileId)}, ${JSON.stringify(figure.displayUrl)}, ${JSON.stringify(figure.caption)}, ${JSON.stringify(figure.width)}); true;`
    );

  const replaceSectionContent = (html: string, reason: SaveReason = 'ai_replace') => {
    runInEditor(`setEditorContent(${JSON.stringify(html)}); true;`);
    if (currentSectionId) editSection(currentSectionId, html, reason);
  };

  const insertAtCursor = (html: string) => runInEditor(`insertAiContent(${JSON.stringify(html)}); true;`);

  // The list says which works are cited: what was just typed must be saved first.
  const openBibliography = async (focusId: string | null = null) => {
    await saver.flush();
    setBibliography({ focusId });
  };
  const insertCitation = (reference: DocumentReference, page: number | null) => {
    setBibliography(null);
    if (!refs) return;
    const mark = { title: '', content_html: citeTag([{ id: reference.id, page }], '') };
    const cited = applyCitations([...sectionsRef.current, mark], refs.references, refs.style);
    // Once the screen is closed: a page under a modal cannot take the focus.
    setTimeout(() => {
      citationAdded.current = true;
      runInEditor(`insertCitation(${JSON.stringify(cited[cited.length - 1].content_html)}); true;`);
    }, 350);
  };

  const liveSections = sections;
  // What the defense coach needs, read from the cover and the sections as they stand now.
  const coachInput = useMemo(() => {
    const cover = report?.cover_data || {};
    const text = (key: string) => (typeof cover[key] === 'string' ? (cover[key] as string).trim() : '');
    const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
    const summary =
      liveSections.find((s) => /^(résumé|resume|abstract)/i.test(s.title.trim())) ||
      liveSections.find((s) => /introduction/i.test(s.title));
    return {
      title: text('title') || report?.title || '',
      field: text('specialty') || undefined,
      company: report?.template_type === 'stage' ? text('company') || undefined : undefined,
      level: text('degree') || undefined,
      abstract: summary ? plain(summary.content_html || '').slice(0, 3000) || undefined : undefined,
      tableOfContents: liveSections
        .map((s) => s.title.trim())
        .filter((t) => t && !/^(page de garde|sommaire|table des matières|liste)/i.test(t))
        .slice(0, 30),
    };
  }, [report, liveSections]);
  // Gaps the AI left between brackets, section by section.
  const todoGroups = useMemo<TodoGroup[]>(
    () => liveSections
      .map((s) => ({ sectionId: s.id, title: s.title, todos: findTodoMarkers(s.content_html || '') }))
      .filter((g) => g.todos.length > 0),
    [liveSections],
  );
  const incomplete = useMemo(() => (refs?.references ?? []).filter((r) => r.cited && r.missing.length > 0), [refs]);
  const todoTotal = todoGroups.reduce((n, g) => n + g.todos.length, 0) + incomplete.length;
  const todoCountBySection = useMemo(() => new Map(todoGroups.map((g) => [g.sectionId, g.todos.length])), [todoGroups]);

  const applyTodo = (sectionId: string, change: (html: string) => string): boolean => {
    const html = sectionsRef.current.find((s) => s.id === sectionId)?.content_html || '';
    const next = change(html);
    if (next === html) return false;
    if (sectionId === currentSectionId) runInEditor(`setEditorContent(${JSON.stringify(next)}); true;`);
    editSection(sectionId, next);
    return true;
  };
  // Replaces one gap with the student's answer, or every identical one in the document.
  const fillTodo = (sectionId: string, todo: TodoItem, value: string, all: boolean): boolean => {
    if (!all) return applyTodo(sectionId, (html) => fillTodoMarker(html, todo.raw, value, todo.occurrence));
    return sectionsRef.current.map((s) => applyTodo(s.id, (html) => fillAllTodoMarkers(html, todo.raw, value))).some(Boolean);
  };
  const confirmTodo = (sectionId: string, todo: TodoItem) =>
    applyTodo(sectionId, (html) => confirmTodoMarker(html, todo.raw, todo.occurrence));
  const showTodo = (sectionId: string, todo?: TodoItem) => {
    setTodoVisible(false);
    const spot = todo ? { raw: todo.raw, occurrence: todo.occurrence } : null;
    if (sectionId !== currentSectionId) {
      pendingFocus.current = spot;
      handleSelectSection(sectionId);
    } else if (spot) {
      // Once the panel is closed: a page under a modal cannot take the focus.
      setTimeout(() => runInEditor(`focusTodo(${JSON.stringify(spot.raw)}, ${spot.occurrence}); true;`), 350);
    }
  };
  const isCoverSection = currentTitle.toLowerCase().includes('page de garde');
  const isTocSection = classifySection(currentTitle).kind === 'toc';
  const isListsSection = classifySection(currentTitle).kind === 'lists';
  // Table of contents and lists of figures/tables, as the export will build them.
  const outline = useMemo(
    () => (isTocSection || isListsSection)
      ? numberDocument(liveSections.map((s) => ({ id: s.id, title: s.title, content_html: s.content_html || '' })), style, { markers: false })
      : null,
    [isTocSection, isListsSection, liveSections, style],
  );
  // Sections written through the interview: everything the student writes in
  // prose (not the cover, the generated pages, references or appendices).
  const interviewSectionId =
    currentSectionId && !isCoverSection && !isTocSection && !isListsSection &&
    (report?.template_type === 'stage' || report?.template_type === 'memoire') &&
    !/^(bibliographie|webographie|annexe|liste des abr)/i.test(currentTitle.trim())
      ? currentSectionId
      : undefined;

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={stitchColors.primary} />
          <Text style={styles.loadingText}>Ouverture de votre document...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Pressable style={styles.headerBtn} onPress={onClose}>
            <ArrowLeft size={18} color={stitchColors.ink} />
            <Text style={styles.headerBtnText}>Retour</Text>
          </Pressable>
        </View>
        <View style={styles.centered}>
          <AlertCircle size={28} color={stitchColors.error} />
          <Text style={styles.errorText}>{error}</Text>
          <Pressable style={styles.retryBtn} onPress={loadReport}>
            <Text style={styles.retryBtnText}>Réessayer</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const cover = report?.cover_data || {};

  return (
    <SafeAreaView style={styles.container}>
      {/* ── Top Header ──────────────────────────────────────────────── */}
      <View style={styles.header}>
        {/* Close + title/status, exports on the right (the title truncates first). */}
        <View style={styles.headerTopRow}>
          <Pressable style={styles.headerBtn} onPress={handleClose} accessibilityLabel="Fermer l’éditeur">
            <ArrowLeft size={18} color={stitchColors.ink} />
          </Pressable>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {report?.title || 'Document'}
            </Text>
            {saveState === 'error' ? (
              <Text style={[styles.saveStatus, styles.saveStatusError]}>Non enregistré</Text>
            ) : (
              <Text style={styles.saveStatus}>{saveState === 'saving' ? 'Enregistrement…' : '✓ Enregistré'}</Text>
            )}
          </View>

        <View style={styles.headerActions}>
          <Pressable
            style={[styles.headerActionBtn, styles.layoutBtn]}
            onPress={() => setStyleVisible(true)}
            accessibilityLabel="Style du document"
          >
            <Text style={styles.layoutBtnText}>Aa</Text>
          </Pressable>
          <Pressable
            style={[styles.headerActionBtn, styles.layoutBtn]}
            onPress={() => {
              flushPendingSave();
              setPreviewVisible(true);
            }}
            accessibilityLabel="Aperçu du document"
          >
            <Eye size={16} color={stitchColors.siennaDeep} />
            <Text style={styles.previewBtnText}>Aperçu</Text>
          </Pressable>
          <Pressable
            style={[styles.headerActionBtn, styles.pdfBtn]}
            onPress={() => setExportVisible(true)}
            disabled={exporting}
            accessibilityLabel="Exporter"
          >
            {exporting ? (
              <ActivityIndicator size="small" color={stitchColors.white} />
            ) : (
              <Text style={styles.actionBtnText}>Exporter</Text>
            )}
          </Pressable>
        </View>
        </View>
      </View>

      {/* ── Horizontal Section Tabs (Document tab only) ─────────────── */}
      <View style={[styles.sectionTabsWrap, editorTab !== 'document' && styles.hidden]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.sectionTabsContent}
        >
          {sections.map(sec => {
            const active = currentSectionId === sec.id;
            return (
              <Pressable
                key={sec.id}
                style={[styles.tabPill, active && styles.tabPillActive]}
                onPress={() => handleSelectSection(sec.id)}
              >
                <Text
                  style={[styles.tabPillText, active && styles.tabPillTextActive]}
                  numberOfLines={1}
                >
                  {sec.title}
                </Text>
                {todoCountBySection.get(sec.id) ? (
                  <View style={styles.tabTodoDot} accessibilityLabel={`${todoCountBySection.get(sec.id)} infos à compléter`}>
                    <Text style={styles.tabTodoDotText}>{todoCountBySection.get(sec.id)}</Text>
                  </View>
                ) : null}
                {!sec.is_system && active && (
                  <Pressable
                    hitSlop={8}
                    onPress={() => handleDeleteSection(sec.id)}
                    style={styles.tabDeleteBtn}
                  >
                    <Trash2 size={13} color="#F87171" />
                  </Pressable>
                )}
              </Pressable>
            );
          })}

          <Pressable style={styles.addTabBtn} onPress={() => setManagerVisible(true)} accessibilityRole="button" accessibilityLabel="Plan du document">
            <ListOrdered size={14} color={stitchColors.secondary} />
            <Text style={styles.addTabBtnText}>Plan</Text>
          </Pressable>
          <Pressable style={styles.addTabBtn} onPress={() => setShowAddSection(true)}>
            <Plus size={14} color={stitchColors.secondary} />
            <Text style={styles.addTabBtnText}>Section</Text>
          </Pressable>
        </ScrollView>
      </View>

      {saveState === 'error' ? (
        <View style={[styles.restBar, styles.errorBar]} accessibilityRole="alert">
          <Text style={styles.restText}>Tes dernières modifications ne sont pas enregistrées. Elles restent dans l’app tant que tu ne la fermes pas.</Text>
          <Pressable style={styles.restBtn} onPress={() => void saver.flush()} accessibilityRole="button" testID="btn-save-retry">
            <Text style={styles.restBtnText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : null}

      {running && writing ? (
        <View style={styles.restBar} testID="writing-progress">
          <ActivityIndicator size="small" color={stitchColors.primary} />
          <Text style={styles.restText}>
            {writing.done} section{writing.done > 1 ? 's' : ''} sur {writing.total} rédigée{writing.done > 1 ? 's' : ''}. Tu peux quitter, la rédaction continue.
          </Text>
        </View>
      ) : writing && writing.owed.length > 0 ? (
        <View style={styles.restBar} testID="writing-owed">
          <Text style={styles.restText}>
            {writing.state === 'interrupted' ? 'La rédaction s’est interrompue. ' : ''}À relancer, sans nouveau paiement : {writing.owed.map((s) => s.title).join(', ')}.
          </Text>
          <Pressable style={styles.restBtn} onPress={() => void writeRest(writing.scope)} disabled={writingRest} accessibilityRole="button" testID="btn-write-owed">
            {writingRest ? <ActivityIndicator size="small" color={stitchColors.white} /> : <Text style={styles.restBtnText}>Relancer</Text>}
          </Pressable>
        </View>
      ) : planWaiting ? (
        <View style={styles.restBar} testID="plan-waiting">
          <Text style={styles.restText}>Ton plan attend ta validation avant la rédaction.</Text>
          <Pressable style={styles.restBtn} onPress={() => setPlanVisible(true)} accessibilityRole="button" testID="btn-open-plan">
            <Text style={styles.restBtnText}>Voir le plan</Text>
          </Pressable>
        </View>
      ) : canWriteRest && editorTab === 'document' ? (
        <View style={styles.restBar}>
          <Text style={styles.restText}>Il reste des sections à rédiger.</Text>
          <Pressable
            style={styles.restBtn}
            onPress={confirmWriteRest}
            disabled={writingRest}
            accessibilityRole="button"
            testID="btn-write-rest"
          >
            {writingRest ? (
              <ActivityIndicator size="small" color={stitchColors.white} />
            ) : (
              <Text style={styles.restBtnText}>Rédiger la suite{alreadyPaid || inPack ? '' : ` · ${restPrice.toLocaleString('fr-FR')} F`}</Text>
            )}
          </Pressable>
        </View>
      ) : null}

      {/* ── Workspace Area (Native Cover vs Native TOC vs Word-like WYSIWYG) */}
      {/* All three tabs stay mounted (hidden when inactive) so the editor keeps
          its cursor, the chat its conversation and the sources their state. */}
      <KeyboardSafeView
        style={[styles.workspace, editorTab !== 'document' && styles.hidden]}
      >
        {isCoverSection ? (
          /* ── 1. NATIVE COVER PAGE FORM ──────────────────────────────── */
          <ScrollView
            style={styles.scrollContent}
            contentContainerStyle={styles.formContainer}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.cardHeader}>
              <View style={styles.cardTitleRow}>
                <School size={18} color={stitchColors.primary} />
                <Text style={styles.cardTitle}>Page de garde</Text>
              </View>
              <Text style={styles.cardSubtitle}>
                Renseignez les informations officielles de présentation de votre établissement.
              </Text>
            </View>

            {COVER_FIELDS.filter((f) => !(f.stageOnly && report?.template_type === 'memoire')).map((field) => (
              <View key={field.key} style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>{field.label}</Text>
                <TextInput
                  style={[styles.fieldInput, field.multiline && styles.fieldTextArea]}
                  multiline={field.multiline}
                  placeholder={field.placeholder}
                  placeholderTextColor={stitchColors.inkMuted}
                  value={typeof cover[field.key] === 'string' ? (cover[field.key] as string) : ''}
                  onChangeText={(v) => handleCoverDataChange(field.key, v)}
                />
              </View>
            ))}

            <View style={styles.coverToggle}>
              <Text style={styles.coverToggleText}>En-tête « République du Cameroun » (modèles Classique et Institutionnel)</Text>
              <Switch
                value={cover.nationalHeader !== false}
                onValueChange={(value) => handleCoverDataChange('nationalHeader', value)}
                trackColor={{ true: stitchColors.siennaSoft, false: stitchColors.glassBorder }}
                thumbColor={cover.nationalHeader !== false ? stitchColors.primary : stitchColors.surface}
              />
            </View>

            <Pressable style={styles.coverStyleBtn} onPress={() => setStyleVisible(true)}>
              <Text style={styles.coverStyleBtnText}>Modèle de page de garde, logos et lignes du jury →</Text>
            </Pressable>
          </ScrollView>
        ) : (isListsSection || isTocSection) && outline ? (
          /* ── 2. SOMMAIRE ET LISTES, générés en direct ─────────────────── */
          <DocumentOutlineView
            mode={isTocSection ? 'toc' : 'lists'}
            sectionTitle={currentTitle}
            numbered={outline}
            onOpenSection={handleSelectSection}
          />
        ) : (
          /* ── 3. WORD-LIKE WYSIWYG SHEET EDITOR ────────────────────────── */
          <View style={styles.editorFlex}>
            {/* Meta info: Section title & Word count */}
            <View style={styles.editorMetaRow}>
              <Text style={styles.currentSectionTitle} numberOfLines={1}>{currentTitle}</Text>
              {todoCountBySection.get(currentSectionId || '') ? (
                <Pressable
                  style={styles.todoChip}
                  onPress={() => { setTodoFocus(null); setTodoVisible(true); }}
                  accessibilityRole="button"
                  accessibilityLabel="Voir les informations à compléter"
                  hitSlop={8}
                >
                  <ClipboardList size={13} color={stitchColors.warningDeep} />
                  <Text style={styles.todoChipText}>{todoCountBySection.get(currentSectionId || '')} à compléter</Text>
                </Pressable>
              ) : null}
              <Text style={styles.wordCountBadge}>{wordCount} mots</Text>
            </View>

            {/* WYSIWYG Surface */}
            <View style={styles.wysiwygContainer}>
              <EditorSurface
                key={currentSectionId || 'default-editor'}
                ref={editorSurfaceRef}
                html={editorHtml}
                onMessage={handleEditorMessage}
              />
            </View>

            {/* Document actions: section, image from the phone, assistant */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.docActionsScroll} contentContainerStyle={styles.docActions}>
              <Pressable
                style={styles.docActionBtn}
                onPress={() => editorSurfaceRef.current?.injectJavaScript('requestEdit(); true;')}
                accessibilityRole="button"
                accessibilityLabel="Corriger ou reformuler avec l’IA"
              >
                <PenLine size={14} color={stitchColors.primary} />
                <Text style={styles.docActionText}>Corriger</Text>
              </Pressable>
              <Pressable style={styles.docActionBtn} onPress={() => { setImageSuggestion(null); setImagesModalVisible(true); }}>
                <ImageIcon size={14} color={stitchColors.primary} />
                <Text style={styles.docActionText}>Image{imagesCount > 0 ? ` (${imagesCount})` : ''}</Text>
              </Pressable>
              {hasPlan ? (
                <Pressable style={styles.docActionBtn} onPress={() => void openBibliography()} accessibilityRole="button" testID="btn-bibliography">
                  <Quote size={14} color={stitchColors.primary} />
                  <Text style={styles.docActionText}>Citer</Text>
                </Pressable>
              ) : null}
              <Pressable
                style={[styles.docActionBtn, todoTotal > 0 && styles.docActionWarn]}
                onPress={() => { setTodoFocus(null); setTodoVisible(true); }}
                accessibilityLabel="Informations à compléter"
              >
                <ClipboardList size={14} color={todoTotal > 0 ? stitchColors.warningDeep : stitchColors.primary} />
                <Text style={[styles.docActionText, todoTotal > 0 && styles.docActionWarnText]}>
                  À compléter{todoTotal > 0 ? ` (${todoTotal})` : ''}
                </Text>
              </Pressable>
              {(report?.template_type === 'stage' || report?.template_type === 'memoire') && (
                <Pressable
                  style={styles.docActionBtn}
                  onPress={() => {
                    flushPendingSave();
                    setCoachVisible(true);
                  }}
                  accessibilityLabel="Coach de soutenance"
                >
                  <GraduationCap size={14} color={stitchColors.primary} />
                  <Text style={styles.docActionText}>Soutenance</Text>
                </Pressable>
              )}
              <Pressable style={styles.docActionBtn} onPress={() => setHistoryVisible(true)} accessibilityRole="button">
                <History size={14} color={stitchColors.primary} />
                <Text style={styles.docActionText}>Versions précédentes</Text>
              </Pressable>
            </ScrollView>

            {/* Bottom Quick AI Action Bar */}
            <View style={styles.aiDock}>
              <TextInput
                style={styles.aiDockInput}
                placeholder="Demande à l'IA de rédiger, compléter ou corriger..."
                placeholderTextColor={stitchColors.inkMuted}
                value={aiPrompt}
                onChangeText={setAiPrompt}
                returnKeyType="send"
                onSubmitEditing={() => { if (!aiLoading && aiPrompt.trim()) handleRunAi(aiPrompt); }}
                accessibilityLabel="Demande à l’IA"
              />
              <Pressable
                style={[styles.aiDockBtn, aiLoading && { opacity: 0.5 }]}
                disabled={aiLoading}
                onPress={() => handleRunAi(aiPrompt)}
              >
                {aiLoading ? (
                  <ActivityIndicator size="small" color={stitchColors.white} />
                ) : (
                  <Send size={16} color={stitchColors.white} />
                )}
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardSafeView>

      {/* ── Sources tab ─────────────────────────────────────────────── */}
      <KeyboardSafeView style={[styles.workspace, editorTab !== 'sources' && styles.hidden]}>
        <DocumentSourcesPanel
          documentId={documentId}
          onSelectionChange={setSelectedSources}
          catalogueDocuments={catalogueDocuments}
        />
      </KeyboardSafeView>

      {/* ── Assistant tab ───────────────────────────────────────────── */}
      <KeyboardSafeView
        style={[styles.workspace, editorTab !== 'assistant' && styles.hidden]}
      >
        <EditorAiChat
          documentId={documentId}
          currentSectionTitle={currentTitle}
          currentSectionId={currentSectionId ?? undefined}
          interviewSectionId={interviewSectionId}
          onLocked={showLocked}
          selectedSources={selectedSources}
          onInsert={insertAtCursor}
          onReplaceSection={isCoverSection || isTocSection ? undefined : replaceSectionContent}
          onOpenSources={() => setEditorTab('sources')}
          onBeforeAsk={flushPendingSave}
          onEditText={!isCoverSection && !isTocSection && !isListsSection && hasText(currentHtml) ? () => runInEditor('requestEdit(); true;') : undefined}
        />
      </KeyboardSafeView>

      {/* ── Editor tabs: Document | Sources | Assistant ─────────────── */}
      <View style={styles.editorTabBar}>
        {([
          { key: 'document', label: 'Document', Icon: FileText },
          { key: 'sources', label: selectedSources.length > 0 ? `Sources (${selectedSources.length})` : 'Sources', Icon: BookOpen },
          { key: 'assistant', label: 'Assistant', Icon: Sparkles },
        ] as const).map(({ key, label, Icon }) => {
          const active = editorTab === key;
          return (
            <Pressable
              key={key}
              style={[styles.editorTab, active && styles.editorTabActive]}
              onPress={() => setEditorTab(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Icon size={17} color={active ? stitchColors.primary : stitchColors.inkMuted} />
              <Text style={[styles.editorTabText, active && styles.editorTabTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* ── Add Section Modal ───────────────────────────────────────── */}
      <Modal visible={showAddSection} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Nouvelle Section</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="Ex: Analyse des besoins, Conclusion..."
              placeholderTextColor={stitchColors.inkMuted}
              value={newSectionTitle}
              onChangeText={setNewSectionTitle}
              autoFocus
            />
            <View style={styles.modalButtons}>
              <Pressable style={styles.modalBtnCancel} onPress={() => setShowAddSection(false)}>
                <Text style={styles.modalBtnCancelText}>Annuler</Text>
              </Pressable>
              <Pressable
                style={[styles.modalBtnConfirm, addingSection && { opacity: 0.6 }]}
                disabled={addingSection}
                onPress={handleAddSection}
              >
                <Text style={styles.modalBtnConfirmText}>
                  {addingSection ? 'Ajout...' : 'Créer'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── Export: PDF or Word ─────────────────────────────────────── */}
      <Modal visible={exportVisible} transparent animationType="slide" onRequestClose={() => setExportVisible(false)}>
        <Pressable style={styles.layoutBackdrop} onPress={() => setExportVisible(false)}>
          <Pressable style={styles.layoutSheet} onPress={() => undefined}>
            <Text style={styles.layoutTitle}>Exporter le document</Text>
            <Text style={styles.layoutHint}>Mise en page, images, sommaire et listes des figures et tableaux inclus. Les conseils de l’IA ne sont pas imprimés.</Text>
            {todoTotal > 0 ? (
              <Pressable
                style={styles.exportWarn}
                onPress={() => { setExportVisible(false); setTodoFocus(null); setTodoVisible(true); }}
                accessibilityRole="button"
              >
                <ClipboardList size={16} color={stitchColors.warningDeep} />
                <Text style={styles.exportWarnText}>
                  {todoTotal} info{todoTotal > 1 ? 's' : ''} encore à compléter. Touche ici pour les compléter avant d’exporter.
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              style={styles.layoutDone}
              onPress={() => {
                setExportVisible(false);
                void flushPendingSave().then(() => exportDocument('pdf'));
              }}
            >
              <Text style={styles.layoutDoneText}>PDF — pour imprimer ou envoyer</Text>
            </Pressable>
            <Pressable
              style={[styles.layoutDone, styles.exportSecondary]}
              onPress={() => {
                setExportVisible(false);
                void flushPendingSave().then(() => exportDocument('docx'));
              }}
            >
              <Text style={[styles.layoutDoneText, styles.exportSecondaryText]}>Word (.docx) — pour continuer à modifier</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ── Read-only preview of the whole document ─────────────────── */}
      <Modal visible={previewVisible} animationType="slide" onRequestClose={() => setPreviewVisible(false)}>
        <SafeAreaView style={styles.container}>
          <View style={styles.previewHeader}>
            <Pressable style={styles.headerBtn} onPress={() => setPreviewVisible(false)} accessibilityLabel="Fermer l’aperçu">
              <ArrowLeft size={18} color={stitchColors.ink} />
            </Pressable>
            <Text style={styles.headerTitle} numberOfLines={1}>Aperçu du document</Text>
          </View>
          {previewVisible ? (
            <EditorSurface
              ref={previewSurfaceRef}
              html={previewHtml}
              onMessage={(event: any) => {
                try {
                  const data = JSON.parse(event.nativeEvent.data);
                  if (data.type !== 'ready') return;
                  const ids = Array.from(previewHtml.matchAll(/data-file-id="([0-9a-fA-F-]{36})"/g), (m) => m[1].toLowerCase());
                  if (ids.length === 0) return;
                  resolveFileUrls(ids)
                    .then((urls) => previewSurfaceRef.current?.injectJavaScript(`applyImageUrls(${JSON.stringify(urls)}); true;`))
                    .catch(() => undefined);
                } catch {
                  // Ignored
                }
              }}
            />
          ) : null}
          {isAcademic ? <IdentityWatermark /> : null}
        </SafeAreaView>
      </Modal>

      {/* ── Document style ──────────────────────────────────────────── */}
      <DocumentStylePanel
        visible={styleVisible}
        onClose={() => setStyleVisible(false)}
        documentId={documentId}
        style={style}
        onChange={updateStyle}
        onTemplateApplied={loadReport}
        establishment={report?.cover_data?.university as string | undefined}
      />

      {/* ── Images from the phone ───────────────────────────────────── */}
      <DocumentImagesModal
        visible={imagesModalVisible}
        onClose={() => setImagesModalVisible(false)}
        documentId={documentId}
        onInsertFigure={insertFigure}
        onImagesUpdated={setImagesCount}
        suggestion={imageSuggestion}
      />

      {/* Mounted only while open: each opening coaches the document as it is now. */}
      {coachVisible && coachInput.title.length >= 3 && (
        <DefenseCoachModal
          visible
          onClose={() => setCoachVisible(false)}
          reportTitle={coachInput.title}
          field={coachInput.field}
          company={coachInput.company}
          level={coachInput.level}
          abstract={coachInput.abstract}
          tableOfContents={coachInput.tableOfContents}
        />
      )}

      <DocumentTodoPanel
        visible={todoVisible}
        groups={todoGroups}
        cover={report?.cover_data ?? {}}
        focus={todoFocus}
        onClose={() => setTodoVisible(false)}
        onFill={fillTodo}
        onConfirm={confirmTodo}
        onOpenSection={showTodo}
        references={incomplete}
        onOpenReference={(id) => { setTodoVisible(false); setTimeout(() => void openBibliography(id), 350); }}
      />

      <BibliographyScreen
        visible={bibliography !== null}
        documentId={documentId}
        focusId={bibliography?.focusId}
        onChange={applyReferences}
        onSection={({ sectionId, html }) => {
          saver.forget(sectionId);
          putSections(sectionsRef.current.map((s) => (s.id === sectionId ? { ...s, content_html: html } : s)));
          if (sectionId === currentSectionId) setEditorSeed(html);
        }}
        onCite={!isCoverSection && !isTocSection && !isListsSection && currentSectionId && !isBibliography(currentTitle) ? insertCitation : undefined}
        onClose={() => setBibliography(null)}
      />

      <AiEditSheet
        target={editTarget}
        documentId={documentId}
        sectionId={currentSectionId ?? undefined}
        sectionTitle={currentTitle}
        summary={isSummarySection && editTarget?.whole === true}
        onAccept={(html) => {
          nextReason.current = 'ai_edit';
          setEditTarget(null);
          runInEditor(`applyEdit(${JSON.stringify(relinkCitations(insertableHtml(html), editTarget?.html ?? ''))}); true;`);
        }}
        onClose={() => setEditTarget(null)}
        onLocked={showLocked}
      />

      <SectionHistoryModal
        visible={historyVisible}
        documentId={documentId}
        sectionId={currentSectionId ?? ''}
        sectionTitle={currentTitle}
        onRestore={(html) => {
          setHistoryVisible(false);
          replaceSectionContent(html, 'restore');
        }}
        onClose={() => setHistoryVisible(false)}
      />

      <PlanEditorScreen
        visible={planVisible}
        documentId={documentId}
        title={report?.title || 'Document'}
        onBeforeValidate={async () => {
          if (!(await saver.flush())) throw new Error('Ton texte n’est pas encore enregistré. Vérifie ta connexion, puis réessaie.');
        }}
        onValidated={() => {
          setPlanWaiting(false);
          void loadReport();
        }}
        onWrite={writeFromPlan}
        onClose={() => setPlanVisible(false)}
      />

      <SectionManagerModal
        visible={managerVisible}
        onOpenPlan={hasPlan ? () => { setManagerVisible(false); setTimeout(() => setPlanVisible(true), 350); } : undefined}
        sections={sections}
        currentId={currentSectionId}
        onOpen={(id) => { setManagerVisible(false); handleSelectSection(id); }}
        onRename={(id, title) => void renameSection(id, title)}
        onMove={moveSection}
        onDelete={handleDeleteSection}
        onAdd={() => { setManagerVisible(false); setShowAddSection(true); }}
        onClose={() => setManagerVisible(false)}
      />
      {isAcademic ? <IdentityWatermark /> : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: stitchColors.background,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  loadingText: {
    color: stitchColors.inkSubtle,
    fontSize: 14,
    marginTop: 12,
  },
  errorText: {
    color: stitchColors.ink,
    marginTop: 10,
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryBtn: {
    backgroundColor: stitchColors.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryBtnText: {
    color: stitchColors.white,
    fontWeight: '700',
    fontSize: 14,
  },

  // Header
  header: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.background,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  headerBtnText: {
    color: stitchColors.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  headerCenter: {
    flex: 1,
    minWidth: 0,
  },
  headerTitle: {
    color: stitchColors.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  layoutBtn: {
    backgroundColor: stitchColors.siennaBg,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
  },
  layoutBtnText: {
    color: stitchColors.siennaDeep,
    fontWeight: '800',
    fontSize: 14,
  },
  layoutBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: stitchColors.glassOverlay,
  },
  layoutSheet: {
    backgroundColor: stitchColors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 28,
    gap: 8,
  },
  layoutTitle: {
    color: stitchColors.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  layoutHint: {
    color: stitchColors.inkMuted,
    fontSize: 12.5,
    marginBottom: 6,
  },
  layoutLabel: {
    color: stitchColors.inkSoft,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    marginTop: 8,
  },
  layoutChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  layoutChip: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.paperDeep,
  },
  layoutChipActive: {
    borderColor: stitchColors.primary,
    backgroundColor: stitchColors.siennaBg,
  },
  layoutChipText: {
    color: stitchColors.inkSoft,
    fontSize: 13.5,
    fontWeight: '600',
  },
  layoutChipTextActive: {
    color: stitchColors.siennaDeep,
    fontWeight: '800',
  },
  layoutDone: {
    marginTop: 16,
    backgroundColor: stitchColors.primary,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  layoutDoneText: {
    color: stitchColors.white,
    fontWeight: '800',
    fontSize: 14,
  },
  exportSecondary: {
    marginTop: 10,
    backgroundColor: stitchColors.siennaBg,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
  },
  exportSecondaryText: {
    color: stitchColors.siennaDeep,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.background,
  },
  coverToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
    marginBottom: 12,
  },
  coverToggleText: {
    flex: 1,
    color: stitchColors.inkSoft,
    fontSize: 13,
  },
  coverStyleBtn: {
    backgroundColor: stitchColors.siennaBg,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
    borderRadius: 10,
    padding: 12,
  },
  coverStyleBtnText: {
    color: stitchColors.siennaDeep,
    fontWeight: '700',
    fontSize: 13,
  },
  saveStatusError: {
    color: stitchColors.error,
  },
  saveStatus: {
    color: stitchColors.emeraldDeep,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  headerActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    minWidth: 44,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  pdfBtn: {
    backgroundColor: stitchColors.siennaDeep,
  },
  actionBtnText: {
    color: stitchColors.white,
    fontSize: 12,
    fontWeight: '700',
  },

  // Section Tabs
  sectionTabsWrap: {
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.surface,
  },
  sectionTabsContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  tabPillActive: {
    backgroundColor: stitchColors.paperSoft,
    borderColor: stitchColors.primary,
  },
  tabPillText: {
    color: stitchColors.inkSubtle,
    fontSize: 12.5,
    fontWeight: '600',
    maxWidth: 160,
  },
  tabPillTextActive: {
    color: stitchColors.primary,
    fontWeight: '700',
  },
  tabDeleteBtn: {
    padding: 2,
  },
  tabTodoDot: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: stitchColors.warningTone,
  },
  tabTodoDotText: {
    color: stitchColors.white,
    fontSize: 10.5,
    fontWeight: '800',
  },
  previewBtnText: {
    color: stitchColors.siennaDeep,
    fontWeight: '800',
    fontSize: 13,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  todoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: stitchColors.warningBg,
    borderWidth: 1,
    borderColor: stitchColors.warningTone,
  },
  todoChipText: {
    color: stitchColors.warningDeep,
    fontSize: 12,
    fontWeight: '800',
  },
  docActionWarn: {
    borderColor: stitchColors.warningTone,
    backgroundColor: stitchColors.warningBg,
  },
  docActionWarnText: {
    color: stitchColors.warningDeep,
  },
  exportWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: stitchColors.warningTone,
    backgroundColor: stitchColors.warningBg,
    marginBottom: 4,
  },
  exportWarnText: {
    flex: 1,
    color: stitchColors.warningDeep,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  addTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.3)',
    borderStyle: 'dashed',
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
  },
  addTabBtnText: {
    color: stitchColors.secondary,
    fontSize: 12,
    fontWeight: '700',
  },

  // Workspace
  workspace: {
    flex: 1,
  },
  scrollContent: {
    flex: 1,
  },
  formContainer: {
    padding: 18,
    paddingBottom: 100,
  },
  cardHeader: {
    marginBottom: 20,
  },
  cardTitle: {
    color: stitchColors.ink,
    fontSize: 18,
    fontWeight: '800',
  },
  cardSubtitle: {
    color: stitchColors.inkSubtle,
    fontSize: 13,
    marginTop: 4,
    lineHeight: 18,
  },
  fieldGroup: {
    marginBottom: 16,
  },
  fieldLabel: {
    color: stitchColors.inkMuted,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  fieldInput: {
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: stitchColors.ink,
    fontSize: 14,
  },
  fieldTextArea: {
    minHeight: 70,
    textAlignVertical: 'top',
  },
  twoColRow: {
    flexDirection: 'row',
    gap: 12,
  },

  // TOC
  tocList: {
    gap: 8,
  },
  tocItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  tocItemNumber: {
    color: stitchColors.secondary,
    fontWeight: '700',
    fontSize: 14,
    width: 26,
  },
  tocItemTitle: {
    flex: 1,
    color: stitchColors.ink,
    fontSize: 14,
    fontWeight: '600',
  },
  tocItemArrow: {
    color: stitchColors.secondary,
    fontSize: 12,
    fontWeight: '700',
  },

  // WYSIWYG Editor
  editorFlex: {
    flex: 1,
    paddingBottom: 10,
  },
  editorMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: stitchColors.surface,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.glassBorder,
  },
  currentSectionTitle: {
    flex: 1,
    color: stitchColors.ink,
    fontSize: 15,
    fontWeight: '700',
  },
  wordCountBadge: {
    color: stitchColors.inkMuted,
    fontSize: 12,
  },
  wysiwygContainer: {
    flex: 1,
    backgroundColor: stitchColors.background,
  },
  webView: {
    flex: 1,
    backgroundColor: stitchColors.background,
  },
  aiDock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginTop: 8,
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.25)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  aiDockInput: {
    flex: 1,
    color: stitchColors.ink,
    fontSize: 15,
    paddingVertical: 8,
  },
  aiDockBtn: {
    backgroundColor: stitchColors.primary,
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // Inactive tabs stay mounted but take no space.
  hidden: {
    display: 'none',
  },

  // Document actions row (above the quick AI dock)
  docActionsScroll: { flexGrow: 0, backgroundColor: stitchColors.background },
  docActions: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    backgroundColor: stitchColors.background,
  },
  docActionBtn: {
    // The row scrolls: a button never shrinks under its text.
    flexGrow: 1,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
    backgroundColor: stitchColors.siennaBg,
  },
  docActionText: {
    color: stitchColors.primary,
    fontSize: 12.5,
    fontWeight: '700',
  },

  // Editor tabs: Document | Sources | Assistant
  editorTabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.surface,
    paddingBottom: Platform.OS === 'ios' ? 4 : 0,
  },
  editorTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 52,
    paddingVertical: 8,
    borderTopWidth: 2,
    borderTopColor: 'transparent',
  },
  editorTabActive: {
    borderTopColor: stitchColors.primary,
  },
  editorTabText: {
    color: stitchColors.inkMuted,
    fontSize: 11.5,
    fontWeight: '600',
  },
  editorTabTextActive: {
    color: stitchColors.primary,
    fontWeight: '800',
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  restBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: stitchColors.siennaBg,
  },
  errorBar: { backgroundColor: stitchColors.errorBg },
  restText: { flex: 1, fontSize: 13, color: stitchColors.inkSoft },
  restBtn: {
    minHeight: 40,
    minWidth: 120,
    borderRadius: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: stitchColors.primary,
  },
  restBtnText: { color: stitchColors.white, fontSize: 13, fontWeight: '700' },
  modalContent: {
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 340,
  },
  modalTitle: {
    color: stitchColors.ink,
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 14,
  },
  modalInput: {
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: stitchColors.ink,
    fontSize: 14,
    marginBottom: 16,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  modalBtnCancel: {
    flex: 1,
    backgroundColor: stitchColors.paperSoft,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  modalBtnCancelText: {
    color: stitchColors.inkSubtle,
    fontWeight: '600',
    fontSize: 13,
  },
  modalBtnConfirm: {
    flex: 1,
    backgroundColor: stitchColors.primary,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  modalBtnConfirmText: {
    color: stitchColors.white,
    fontWeight: '700',
    fontSize: 13,
  },
});
