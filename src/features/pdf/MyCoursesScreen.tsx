import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AlertCircle,
  BookOpen,
  Edit3,
  FileText,
  Lock,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react-native';

import { authStorage } from '../auth/betterAuth';
import { OffersModal } from '../wallet/OffersModal';
import type { CampusDocument } from '../../types';
import { fontFamilies, stitchColors, stitchRadius, stitchSpacing } from '../../theme/stitch';
import { SecondaryButton, SiennaButton } from '../../ui/GlassComponents';
import { ContributionStatusChip } from './ContributionStatus';
import { type PickedPdf } from './contributionsApi';
import { PassRequiredError } from './pdfAssistant';
import {
  CourseLimitClientError,
  courseToCampusDocument,
  deleteMyCourse,
  formatCourseBytes,
  importMyCourse,
  listMyCourses,
  MAX_COURSE_MB,
  MAX_COURSE_SCAN_PAGES,
  pickCoursePdf,
  renameMyCourse,
  scanMyCourse,
  type CourseScanProgress,
  type CourseSpace,
  type StudentCourse,
} from './coursesApi';
import { ProposeCourseSheet, type CourseSheetState } from './ProposeCourseSheet';

const DECLINED_PROPOSE_KEY = 'campus360_courses_propose_declined_v1';

const loadDeclinedIds = async (): Promise<string[]> => {
  try {
    const raw = await authStorage.getItemAsync(DECLINED_PROPOSE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
};

const rememberDeclinedId = async (courseId: string) => {
  const existing = await loadDeclinedIds();
  if (existing.includes(courseId)) return;
  await authStorage.setItemAsync(DECLINED_PROPOSE_KEY, JSON.stringify([...existing.slice(-100), courseId])).catch(() => undefined);
};

type Props = {
  onOpenPdf: (doc: CampusDocument) => void;
  onOpenCatalogueDocument?: (documentId: string) => void;
  onSharePdfs?: () => void;
};

// « Mes cours » (Modules 45.12 & 45.13): private PDFs of the signed-in student.
export function MyCoursesScreen({ onOpenPdf, onOpenCatalogueDocument, onSharePdfs }: Props) {
  const [courses, setCourses] = useState<StudentCourse[]>([]);
  const [space, setSpace] = useState<CourseSpace>({ count: 0, limit: 3, passActive: false });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [uploadState, setUploadState] = useState<{ name: string; progress: number } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [limitNotice, setLimitNotice] = useState<{ message: string; passRequired: boolean } | null>(null);
  const [passOffer, setPassOffer] = useState<string | null>(null);

  // Sheet for proposing a newly imported course or handling a catalogue duplicate.
  const [sheet, setSheet] = useState<CourseSheetState>(null);
  const [duplicateFile, setDuplicateFile] = useState<PickedPdf | null>(null);

  // In-app rename & delete confirmation modals (work identically on mobile and web).
  const [renaming, setRenaming] = useState<{ course: StudentCourse; value: string; saving: boolean; error: string | null } | null>(null);
  const [deleting, setDeleting] = useState<{ course: StudentCourse; busy: boolean; error: string | null } | null>(null);
  const [scanning, setScanning] = useState<{ courseId: string; progress: CourseScanProgress | null } | null>(null);
  const [scanNotice, setScanNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await listMyCourses();
      setCourses(data.courses);
      setSpace({ count: data.count, limit: data.limit, passActive: data.passActive });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const sendFile = async (file: PickedPdf, keep = false) => {
    setImportError(null);
    setLimitNotice(null);
    setUploadState({ name: file.name, progress: 0 });
    try {
      const result = await importMyCourse(file, {
        keep,
        onProgress: (progress) => setUploadState({ name: file.name, progress }),
      });
      setUploadState(null);

      if (result.duplicate) {
        setDuplicateFile(file);
        setSheet({ kind: 'duplicate', duplicate: result.duplicate, fileName: file.name });
        return;
      }

      const course = result.course;
      setCourses((prev) => [course, ...prev.filter((c) => c.id !== course.id)]);
      if (result.created) {
        setSpace((prev) => ({ ...prev, count: prev.count + 1 }));
        const declined = await loadDeclinedIds();
        if (!course.proposal && !declined.includes(course.id)) {
          setSheet({ kind: 'propose', course });
        }
      }
    } catch (err) {
      setUploadState(null);
      if (err instanceof CourseLimitClientError) {
        setSpace(err.space);
        setLimitNotice({ message: err.message, passRequired: err.code === 'PASS_REQUIRED' });
      } else {
        setImportError(err instanceof Error ? err.message : 'Import impossible.');
      }
    }
  };

  const handleImportPress = async () => {
    if (uploadState) return;
    setImportError(null);
    setLimitNotice(null);
    try {
      const picked = await pickCoursePdf();
      if (!picked) return;
      await sendFile(picked, false);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Sélection impossible.');
    }
  };

  const handleRenameSubmit = async () => {
    if (!renaming || renaming.saving) return;
    const trimmed = renaming.value.trim();
    if (!trimmed) {
      setRenaming({ ...renaming, error: 'Donne un titre à ton cours.' });
      return;
    }
    setRenaming({ ...renaming, saving: true, error: null });
    try {
      const updated = await renameMyCourse(renaming.course.id, trimmed);
      setCourses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setRenaming(null);
    } catch (err) {
      setRenaming({
        ...renaming,
        saving: false,
        error: err instanceof Error ? err.message : 'Modification impossible.',
      });
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleting || deleting.busy) return;
    setDeleting({ ...deleting, busy: true, error: null });
    try {
      await deleteMyCourse(deleting.course.id);
      setCourses((prev) => prev.filter((c) => c.id !== deleting.course.id));
      setSpace((prev) => ({ ...prev, count: Math.max(0, prev.count - 1) }));
      setLimitNotice(null);
      setDeleting(null);
    } catch (err) {
      setDeleting({
        ...deleting,
        busy: false,
        error: err instanceof Error ? err.message : 'Suppression impossible.',
      });
    }
  };

  const handleScanCourse = async (course: StudentCourse) => {
    if (scanning) return;
    setImportError(null);
    setScanNotice(null);
    setScanning({ courseId: course.id, progress: null });
    try {
      const { course: updated, scan } = await scanMyCourse(course.id, (progress) =>
        setScanning({ courseId: course.id, progress }),
      );
      setCourses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setScanNotice(
        scan.unreadable.length > 0
          ? `« ${updated.title} » est prêt pour l’IA (${scan.readable}/${scan.pageCount} pages lisibles ; page(s) illisible(s) : ${scan.unreadable.join(', ')}).`
          : `« ${updated.title} » est prêt pour l’IA (${scan.readable} pages lues).`,
      );
    } catch (err) {
      if (err instanceof PassRequiredError) {
        setPassOffer(err.message);
      } else {
        setImportError(err instanceof Error ? err.message : 'Lecture du scan impossible.');
      }
    } finally {
      setScanning(null);
    }
  };

  const atLimit = space.count >= space.limit;

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Space Summary & Import Bar */}
        <View style={styles.summaryCard}>
          <View style={styles.summaryTop}>
            <View style={{ flex: 1 }}>
              <View style={styles.spaceTitleRow}>
                <Lock size={14} color={stitchColors.sienna} />
                <Text style={styles.spaceTitle}>Mes cours privés</Text>
              </View>
              <Text style={styles.spaceCounter}>
                {space.count} sur {space.limit} PDF
                {space.passActive ? ' · Pass Révision actif' : ' · Gratuit'}
              </Text>
            </View>
            <Pressable
              style={[styles.importBtn, Boolean(uploadState) && styles.disabled]}
              onPress={() => void handleImportPress()}
              disabled={Boolean(uploadState)}
              accessibilityRole="button"
            >
              <Upload size={15} color={stitchColors.white} />
              <Text style={styles.importBtnText}>Importer un PDF</Text>
            </Pressable>
          </View>

          <Text style={styles.spaceHint}>
            Tes PDF restent privés (max {MAX_COURSE_MB} Mo) et profitent des mêmes outils IA : résumé, plan, quiz et chat cité.
          </Text>

          {onSharePdfs ? (
            <Pressable style={styles.shareCatalogLink} onPress={onSharePdfs}>
              <Plus size={14} color={stitchColors.sienna} />
              <Text style={styles.shareCatalogText}>Ajouter des PDF au catalogue (50 coins / 5 PDF)</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Active upload progress */}
        {uploadState ? (
          <View style={styles.progressCard}>
            <View style={styles.inlineRow}>
              <ActivityIndicator size="small" color={stitchColors.sienna} />
              <Text style={styles.progressTitle} numberOfLines={1}>
                {uploadState.progress < 1
                  ? `Envoi de ${uploadState.name}… ${Math.round(uploadState.progress * 100)} %`
                  : `Lecture et préparation de ${uploadState.name}…`}
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.max(8, uploadState.progress * 100)}%` }]} />
            </View>
          </View>
        ) : null}

        {/* Import / scan error */}
        {importError ? (
          <View style={styles.errorBanner}>
            <AlertCircle size={16} color={stitchColors.error} />
            <Text style={styles.errorText}>{importError}</Text>
          </View>
        ) : null}

        {scanNotice ? (
          <View style={styles.successBanner}>
            <Sparkles size={16} color={stitchColors.emeraldDeep} />
            <Text style={styles.successText}>{scanNotice}</Text>
          </View>
        ) : null}

        {/* Limit reached banner (never forced; Pass offered when free limit reached) */}
        {limitNotice || (!space.passActive && atLimit && courses.length > 0) ? (
          <View style={styles.limitBanner}>
            <View style={styles.inlineRow}>
              <Sparkles size={16} color={stitchColors.sienna} />
              <Text style={styles.limitTitle}>Limite de {space.limit} cours atteinte</Text>
            </View>
            <Text style={styles.limitText}>
              {limitNotice?.message ||
                (space.passActive
                  ? `Tu as atteint le maximum de ${space.limit} cours. Supprime un cours pour en importer un autre.`
                  : 'Tu gardes l’accès complet à tes cours. Avec le Pass Révision, tu peux enregistrer jusqu’à 20 cours privés.')}
            </Text>
            {!space.passActive ? (
              <SiennaButton
                label="Passer à 20 cours avec le Pass Révision"
                onPress={() =>
                  setPassOffer("Pass Révision : jusqu'à 20 cours privés et 40 demandes IA par jour sur tous tes PDF.")
                }
                fluid
              />
            ) : null}
          </View>
        ) : null}

        {/* Loading / Load error / Empty / List */}
        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={stitchColors.sienna} />
            <Text style={styles.mutedText}>Chargement de tes cours…</Text>
          </View>
        ) : loadError ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Chargement impossible</Text>
            <Text style={styles.mutedText}>{loadError}</Text>
            <Pressable style={styles.retryBtn} onPress={() => void load()}>
              <RotateCcw size={14} color={stitchColors.sienna} />
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
          </View>
        ) : courses.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconWrap}>
              <FileText size={28} color={stitchColors.sienna} />
            </View>
            <Text style={styles.emptyTitle}>Aucun cours importé</Text>
            <Text style={styles.emptyDesc}>
              Importe tes propres PDF de cours, TD ou fiches (jusqu’à 3 gratuitement, 20 avec le Pass). Ils restent privés
              et tu peux poser tes questions à l’IA dessus.
            </Text>
            <SiennaButton
              label="Importer mon premier cours"
              icon={<Upload size={16} color={stitchColors.paper} />}
              onPress={() => void handleImportPress()}
              fluid
            />
          </View>
        ) : (
          <View style={styles.list}>
            {courses.map((course) => (
              <View key={course.id} style={styles.courseCard}>
                <Pressable
                  style={styles.courseMain}
                  onPress={() => onOpenPdf(courseToCampusDocument(course))}
                  accessibilityRole="button"
                >
                  <View style={styles.courseIconBox}>
                    <BookOpen size={20} color={stitchColors.sienna} />
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.courseTitle} numberOfLines={2}>
                      {course.title}
                    </Text>
                    <Text style={styles.courseMeta}>
                      {course.pageCount > 0 ? `${course.pageCount} page${course.pageCount > 1 ? 's' : ''} · ` : ''}
                      {formatCourseBytes(course.bytes)}
                    </Text>
                    <View style={styles.badgesRow}>
                      {course.readable === false ? (
                        <View style={styles.scanBadge}>
                          <Text style={styles.scanBadgeText}>
                            {course.pageCount > MAX_COURSE_SCAN_PAGES
                              ? `Scan (> ${MAX_COURSE_SCAN_PAGES} p.) · lecture seule pour l’IA`
                              : space.passActive
                                ? 'Scan · prêt à lire par l’IA'
                                : 'Scan · lisible par l’IA (Pass)'}
                          </Text>
                        </View>
                      ) : course.readable === null ? (
                        <View style={styles.prepBadge}>
                          <Text style={styles.prepBadgeText}>Texte en préparation</Text>
                        </View>
                      ) : null}
                      {course.proposal ? <ContributionStatusChip status={course.proposal.status} /> : null}
                    </View>
                    {scanning?.courseId === course.id ? (
                      <View style={styles.inlineRow}>
                        <ActivityIndicator size="small" color={stitchColors.sienna} />
                        <Text style={styles.courseMeta}>
                          {scanning.progress
                            ? `Lecture du scan… page ${scanning.progress.done} / ${scanning.progress.total}`
                            : 'Lecture des pages scannées par l’IA…'}
                        </Text>
                      </View>
                    ) : null}
                    {course.proposal?.status === 'rejected' && course.proposal.reason ? (
                      <Text style={styles.rejectReason}>Motif : {course.proposal.reason}</Text>
                    ) : null}
                  </View>
                </Pressable>

                <View style={styles.courseActions}>
                  <Pressable
                    style={styles.actionBtnPrimary}
                    onPress={() => onOpenPdf(courseToCampusDocument(course))}
                    accessibilityRole="button"
                  >
                    <BookOpen size={13} color={stitchColors.white} />
                    <Text style={styles.actionBtnPrimaryText}>Ouvrir</Text>
                  </Pressable>

                  {course.readable === false && course.pageCount <= MAX_COURSE_SCAN_PAGES ? (
                    <Pressable
                      style={[styles.actionBtn, Boolean(scanning) && styles.disabled]}
                      onPress={() => void handleScanCourse(course)}
                      disabled={Boolean(scanning)}
                      accessibilityRole="button"
                    >
                      <Sparkles size={13} color={stitchColors.sienna} />
                      <Text style={styles.actionBtnText}>
                        {scanning?.courseId === course.id ? 'Lecture…' : 'Lire le scan (IA)'}
                      </Text>
                    </Pressable>
                  ) : null}

                  {!course.proposal ? (
                    <Pressable
                      style={styles.actionBtn}
                      onPress={() => setSheet({ kind: 'propose', course })}
                      accessibilityRole="button"
                    >
                      <Share2 size={13} color={stitchColors.sienna} />
                      <Text style={styles.actionBtnText}>Proposer</Text>
                    </Pressable>
                  ) : null}

                  <Pressable
                    style={styles.actionBtn}
                    onPress={() => setRenaming({ course, value: course.title, saving: false, error: null })}
                    accessibilityRole="button"
                    accessibilityLabel={`Renommer ${course.title}`}
                  >
                    <Edit3 size={13} color={stitchColors.inkSoft} />
                    <Text style={styles.actionBtnMutedText}>Renommer</Text>
                  </Pressable>

                  <Pressable
                    style={styles.actionBtnDanger}
                    onPress={() => setDeleting({ course, busy: false, error: null })}
                    accessibilityRole="button"
                    accessibilityLabel={`Supprimer ${course.title}`}
                  >
                    <Trash2 size={13} color={stitchColors.error} />
                  </Pressable>
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Propose / Duplicate sheet (45.13) */}
      <ProposeCourseSheet
        sheet={sheet}
        onClose={() => {
          setSheet(null);
          setDuplicateFile(null);
        }}
        onProposed={(updated) => {
          setCourses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
          setSheet(null);
        }}
        onDeclinePropose={(courseId) => {
          void rememberDeclinedId(courseId);
          setSheet(null);
        }}
        onOpenCatalogue={(documentId) => {
          setSheet(null);
          setDuplicateFile(null);
          onOpenCatalogueDocument?.(documentId);
        }}
        onKeepPrivateCopy={() => {
          const pending = duplicateFile;
          setSheet(null);
          setDuplicateFile(null);
          if (pending) void sendFile(pending, true);
        }}
      />

      {/* In-app Rename Modal */}
      <Modal
        visible={Boolean(renaming)}
        transparent
        animationType="fade"
        onRequestClose={() => !renaming?.saving && setRenaming(null)}
      >
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>Renommer le cours</Text>
            <TextInput
              value={renaming?.value ?? ''}
              onChangeText={(text) => renaming && setRenaming({ ...renaming, value: text, error: null })}
              placeholder="Nouveau titre"
              placeholderTextColor={stitchColors.inkMuted}
              style={styles.dialogInput}
              maxLength={200}
              autoFocus
            />
            {renaming?.error ? <Text style={styles.errorText}>{renaming.error}</Text> : null}
            <View style={styles.dialogActions}>
              <SecondaryButton
                label="Annuler"
                onPress={() => setRenaming(null)}
                disabled={renaming?.saving}
              />
              <SiennaButton
                label={renaming?.saving ? 'Enregistrement…' : 'Enregistrer'}
                onPress={() => void handleRenameSubmit()}
                disabled={renaming?.saving}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* In-app Delete Confirmation Modal */}
      <Modal
        visible={Boolean(deleting)}
        transparent
        animationType="fade"
        onRequestClose={() => !deleting?.busy && setDeleting(null)}
      >
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialogCard}>
            <Text style={styles.dialogTitle}>Supprimer ce cours ?</Text>
            <Text style={styles.dialogText}>
              « {deleting?.course.title} » et son texte seront supprimés de ton espace privé. Cette action est définitive.
            </Text>
            {deleting?.error ? <Text style={styles.errorText}>{deleting.error}</Text> : null}
            <View style={styles.dialogActions}>
              <SecondaryButton
                label="Annuler"
                onPress={() => setDeleting(null)}
                disabled={deleting?.busy}
              />
              <Pressable
                style={[styles.deleteConfirmBtn, deleting?.busy && styles.disabled]}
                onPress={() => void handleDeleteConfirm()}
                disabled={deleting?.busy}
                accessibilityRole="button"
              >
                <Text style={styles.deleteConfirmText}>
                  {deleting?.busy ? 'Suppression…' : 'Supprimer'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Revision Pass modal */}
      <OffersModal
        visible={Boolean(passOffer)}
        focus="pass"
        reasonMessage={passOffer ?? undefined}
        onClose={() => setPassOffer(null)}
        onPurchased={() => {
          setPassOffer(null);
          setLimitNotice(null);
          void load();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: stitchColors.background },
  scroll: { flex: 1 },
  content: { padding: 16, gap: 12, paddingBottom: 40, maxWidth: 1040, width: '100%', alignSelf: 'center' },
  summaryCard: {
    backgroundColor: stitchColors.white,
    borderRadius: stitchRadius.lg,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    padding: 14,
    gap: 10,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    flexWrap: 'wrap',
  },
  spaceTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  spaceTitle: { fontFamily: fontFamilies.interSemi, fontWeight: '700', fontSize: 15, color: stitchColors.ink },
  spaceCounter: { fontFamily: fontFamilies.interSemi, fontSize: 13, color: stitchColors.sienna, marginTop: 2 },
  spaceHint: { fontFamily: fontFamilies.inter, fontSize: 12.5, lineHeight: 18, color: stitchColors.inkMuted },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: stitchColors.sienna,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: stitchRadius.md,
  },
  importBtnText: { fontFamily: fontFamilies.interSemi, fontWeight: '700', fontSize: 13, color: stitchColors.white },
  shareCatalogLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: stitchColors.paperSoft,
  },
  shareCatalogText: { fontFamily: fontFamilies.interSemi, fontSize: 12.5, color: stitchColors.sienna },
  disabled: { opacity: 0.55 },
  progressCard: {
    backgroundColor: stitchColors.white,
    borderRadius: stitchRadius.md,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
    padding: 12,
    gap: 8,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  progressTitle: { flex: 1, fontFamily: fontFamilies.interSemi, fontSize: 13, color: stitchColors.ink },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: stitchColors.paperSoft, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: stitchColors.sienna },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: stitchColors.errorBg,
    borderWidth: 1,
    borderColor: stitchColors.error,
    borderRadius: stitchRadius.md,
    padding: 12,
  },
  errorText: { flex: 1, fontFamily: fontFamilies.interSemi, fontSize: 12.5, color: stitchColors.error, lineHeight: 18 },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: stitchColors.emeraldBg,
    borderWidth: 1,
    borderColor: stitchColors.emerald,
    borderRadius: stitchRadius.md,
    padding: 12,
  },
  successText: { flex: 1, fontFamily: fontFamilies.interSemi, fontSize: 12.5, color: stitchColors.emeraldDeep, lineHeight: 18 },
  limitBanner: {
    backgroundColor: stitchColors.siennaBg,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
    borderRadius: stitchRadius.lg,
    padding: 14,
    gap: 8,
  },
  limitTitle: { fontFamily: fontFamilies.interSemi, fontWeight: '700', fontSize: 14, color: stitchColors.ink },
  limitText: { fontFamily: fontFamilies.inter, fontSize: 13, lineHeight: 19, color: stitchColors.inkSoft },
  centered: { paddingVertical: 40, alignItems: 'center', gap: 10 },
  mutedText: { fontFamily: fontFamilies.inter, fontSize: 13, color: stitchColors.inkMuted, textAlign: 'center' },
  emptyCard: {
    backgroundColor: stitchColors.white,
    borderRadius: stitchRadius.lg,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: stitchColors.siennaBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontFamily: fontFamilies.interSemi, fontWeight: '700', fontSize: 16, color: stitchColors.ink, textAlign: 'center' },
  emptyDesc: { fontFamily: fontFamilies.inter, fontSize: 13, lineHeight: 20, color: stitchColors.inkMuted, textAlign: 'center' },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: stitchRadius.md,
    backgroundColor: stitchColors.siennaBg,
  },
  retryText: { fontFamily: fontFamilies.interSemi, fontWeight: '700', fontSize: 13, color: stitchColors.sienna },
  list: { gap: 10 },
  courseCard: {
    backgroundColor: stitchColors.white,
    borderRadius: stitchRadius.lg,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    padding: 14,
    gap: 12,
  },
  courseMain: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  courseIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: stitchColors.siennaBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  courseTitle: { fontFamily: fontFamilies.interSemi, fontWeight: '700', fontSize: 14.5, color: stitchColors.ink, lineHeight: 20 },
  courseMeta: { fontFamily: fontFamilies.inter, fontSize: 12, color: stitchColors.inkMuted },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  scanBadge: {
    backgroundColor: stitchColors.warningBg,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  scanBadgeText: { fontFamily: fontFamilies.interSemi, fontSize: 11.5, color: stitchColors.warningDeep },
  prepBadge: {
    backgroundColor: stitchColors.paperSoft,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  prepBadgeText: { fontFamily: fontFamilies.interSemi, fontSize: 11.5, color: stitchColors.inkMuted },
  rejectReason: { fontFamily: fontFamilies.inter, fontSize: 12, color: stitchColors.error, marginTop: 2 },
  courseActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: stitchColors.paperSoft,
  },
  actionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: stitchColors.sienna,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  actionBtnPrimaryText: { fontFamily: fontFamilies.interSemi, fontWeight: '700', fontSize: 12.5, color: stitchColors.white },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: stitchColors.paperSoft,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
  },
  actionBtnText: { fontFamily: fontFamilies.interSemi, fontSize: 12.5, color: stitchColors.sienna },
  actionBtnMutedText: { fontFamily: fontFamilies.interSemi, fontSize: 12.5, color: stitchColors.inkSoft },
  actionBtnDanger: {
    marginLeft: 'auto',
    padding: 7,
    borderRadius: 9,
    backgroundColor: stitchColors.errorBg,
  },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: stitchColors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: stitchSpacing.gutter,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: stitchColors.paper,
    borderRadius: stitchRadius.lg,
    padding: 18,
    gap: 12,
  },
  dialogTitle: { fontFamily: fontFamilies.interSemi, fontWeight: '700', fontSize: 16, color: stitchColors.ink },
  dialogText: { fontFamily: fontFamilies.inter, fontSize: 13.5, lineHeight: 20, color: stitchColors.inkSoft },
  dialogInput: {
    backgroundColor: stitchColors.paperDeep,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
    borderRadius: stitchRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fontFamilies.inter,
    fontSize: 14,
    color: stitchColors.ink,
  },
  dialogActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 4,
  },
  deleteConfirmBtn: {
    backgroundColor: stitchColors.error,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: stitchRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteConfirmText: { fontFamily: fontFamilies.interSemi, fontWeight: '700', fontSize: 13.5, color: stitchColors.white },
});
