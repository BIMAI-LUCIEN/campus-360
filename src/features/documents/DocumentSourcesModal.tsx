import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckSquare,
  FileText,
  FolderLock,
  Globe,
  Link2,
  RotateCcw,
  Search,
  Square,
  StickyNote,
  Trash2,
  Upload,
} from 'lucide-react-native';

import { authStorage } from '../auth/betterAuth';
import { listMyCourses, type StudentCourse } from '../pdf/coursesApi';
import { listPublishedPdfCatalog } from '../pdf/pdfApi';
import type { CampusDocument } from '../../types';
import { stitchColors } from '../../theme/stitch';
import {
  addCataloguePdfSource,
  addCoursePdfSource,
  addTextSource,
  addUrlSource,
  deleteSource,
  formatBytes,
  listDocumentSources,
  pickSourceFromPhone,
  roleOf,
  SOURCE_ROLE_LABEL,
  updateSourceRole,
  uploadDocumentFile,
  type DocumentFile,
  type PickedFile,
  type SourceRole,
} from './documentFilesApi';
import { AppAlert } from '../../ui/AppAlert';

// Sources tab of the editor: files from the phone, web pages and pasted notes.
// Each source is either one of the student's own documents (daily reports,
// notes: the facts) or a reference (course, article, supervisor's guidelines:
// the support). Ticked sources are the only ones the assistant reads; the
// choice is kept per document on the device (new sources are ticked by default).

const EXCLUDED_KEY = (documentId: string) => `campus360_doc_sources_excluded_v1_${documentId}`;

const loadExcluded = async (documentId: string): Promise<string[]> => {
  try {
    const raw = await authStorage.getItemAsync(EXCLUDED_KEY(documentId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
};

const saveExcluded = (documentId: string, ids: string[]) =>
  authStorage.setItemAsync(EXCLUDED_KEY(documentId), JSON.stringify(ids)).catch(() => undefined);

const kindLabel = (source: DocumentFile) => {
  if (source.origin === 'url') return 'Page web';
  if (source.origin === 'text') return 'Note';
  if (source.origin === 'catalogue') return 'Catalogue PDF';
  if (source.origin === 'course') return 'Mes cours';
  if (source.mime === 'application/pdf') return 'PDF';
  if (source.mime === 'text/plain') return 'Texte';
  return 'Word';
};

const SourceIcon = ({ source }: { source: DocumentFile }) => {
  const color = stitchColors.primary;
  if (source.origin === 'url') return <Globe size={16} color={color} />;
  if (source.origin === 'text') return <StickyNote size={16} color={color} />;
  if (source.origin === 'catalogue') return <BookOpen size={16} color={color} />;
  if (source.origin === 'course') return <FolderLock size={16} color={color} />;
  return <FileText size={16} color={color} />;
};

const foldSearch = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

type PendingFile = { picked: PickedFile; progress: number; error: string | null };

const ROLE_ORDER: SourceRole[] = ['personal', 'reference'];

const ROLE_HINT: Record<SourceRole, string> = {
  personal: 'Rapports journaliers, comptes rendus, notes, livrables : l’IA en tire les faits de ton stage ou projet.',
  reference: 'Cours, articles, normes, modèle ou consignes de l’encadreur : l’IA s’en sert comme appui et les cite.',
};
type AddMode = 'none' | 'url' | 'text' | 'catalogue' | 'course';

export type DocumentSourcesPanelProps = {
  documentId: string;
  // Ready + ticked sources, in display order (labels "Source 1, 2…" follow this order).
  onSelectionChange: (selected: DocumentFile[]) => void;
  /** Optional preloaded catalogue PDFs (avoids an extra fetch when already loaded in AppShell). */
  catalogueDocuments?: CampusDocument[];
};

export function DocumentSourcesPanel({ documentId, onSelectionChange, catalogueDocuments }: DocumentSourcesPanelProps) {
  const [sources, setSources] = useState<DocumentFile[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingFile | null>(null);
  const [mode, setMode] = useState<AddMode>('none');
  const [addRole, setAddRole] = useState<SourceRole>('personal');
  const [url, setUrl] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteText, setNoteText] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);
  const [catalogueList, setCatalogueList] = useState<CampusDocument[]>(catalogueDocuments ?? []);
  const [coursesList, setCoursesList] = useState<StudentCourse[]>([]);
  const [addingPdfId, setAddingPdfId] = useState<string | null>(null);
  const [addNotice, setAddNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [list, ex] = await Promise.all([listDocumentSources(documentId), loadExcluded(documentId)]);
      setSources(list);
      setExcluded(ex);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (catalogueDocuments?.length) setCatalogueList(catalogueDocuments);
  }, [catalogueDocuments]);

  const loadPickerItems = useCallback(
    async (target: 'catalogue' | 'course') => {
      setPickerLoading(true);
      setPickerError(null);
      try {
        if (target === 'catalogue') {
          if (catalogueDocuments?.length) {
            setCatalogueList(catalogueDocuments.filter((d) => d.status !== 'archived'));
          } else {
            const { documents } = await listPublishedPdfCatalog();
            setCatalogueList(documents.filter((d) => d.status !== 'archived'));
          }
        } else {
          const data = await listMyCourses();
          setCoursesList(data.courses);
        }
      } catch (error) {
        setPickerError(error instanceof Error ? error.message : 'Chargement impossible.');
      } finally {
        setPickerLoading(false);
      }
    },
    [catalogueDocuments],
  );

  const openPickerMode = (next: 'catalogue' | 'course') => {
    if (mode === next) {
      setMode('none');
      return;
    }
    setMode(next);
    setPickerQuery('');
    setAddError(null);
    setAddNotice(null);
    void loadPickerItems(next);
  };

  const addedCatalogueIds = useMemo(
    () => new Set(sources.map((s) => s.catalogue_id).filter((id): id is string => Boolean(id))),
    [sources],
  );
  const addedCourseIds = useMemo(
    () => new Set(sources.map((s) => s.course_id).filter((id): id is string => Boolean(id))),
    [sources],
  );

  const filteredCatalogue = useMemo(() => {
    const q = foldSearch(pickerQuery.trim());
    if (!q) return catalogueList;
    return catalogueList.filter((doc) =>
      foldSearch(`${doc.title} ${doc.subject} ${doc.university}`).includes(q),
    );
  }, [catalogueList, pickerQuery]);

  const filteredCourses = useMemo(() => {
    const q = foldSearch(pickerQuery.trim());
    if (!q) return coursesList;
    return coursesList.filter((course) => foldSearch(`${course.title} ${course.originalName}`).includes(q));
  }, [coursesList, pickerQuery]);

  const handleAddExistingPdf = async (kind: 'catalogue' | 'course', id: string) => {
    if (addingPdfId) return;
    setAddingPdfId(id);
    setAddError(null);
    setAddNotice(null);
    try {
      const { source, alreadyAdded } =
        kind === 'catalogue'
          ? await addCataloguePdfSource(documentId, id)
          : await addCoursePdfSource(documentId, id);
      upsert(source);
      setAddNotice(alreadyAdded ? `« ${source.title} » est déjà dans tes sources.` : `« ${source.title} » ajoutée aux références.`);
    } catch (error) {
      setAddError(error instanceof Error ? error.message : 'Ajout impossible.');
    } finally {
      setAddingPdfId(null);
    }
  };

  // The student's documents first, then references, oldest first in each group:
  // the same order the server numbers « Source 1, 2… » in.
  const ordered = useMemo(
    () =>
      [...sources].sort(
        (a, b) =>
          ROLE_ORDER.indexOf(roleOf(a)) - ROLE_ORDER.indexOf(roleOf(b)) || a.created_at.localeCompare(b.created_at),
      ),
    [sources],
  );
  const selected = useMemo(
    () => ordered.filter((s) => s.status === 'ready' && !excluded.includes(s.id)),
    [ordered, excluded],
  );

  useEffect(() => {
    onSelectionChange(selected);
  }, [selected, onSelectionChange]);

  const toggle = (id: string) => {
    setExcluded((prev) => {
      const next = prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id];
      saveExcluded(documentId, next);
      return next;
    });
  };

  const upsert = (source: DocumentFile) =>
    setSources((prev) => [source, ...prev.filter((s) => s.id !== source.id)]);

  const upload = async (picked: PickedFile) => {
    setPending({ picked, progress: 0, error: null });
    try {
      const file = await uploadDocumentFile(
        documentId,
        picked,
        'source',
        (progress) => setPending((current) => (current ? { ...current, progress } : current)),
        addRole,
      );
      upsert(file);
      setPending(null);
    } catch (error) {
      setPending({ picked, progress: 0, error: error instanceof Error ? error.message : 'Envoi impossible.' });
    }
  };

  const handlePickFile = async () => {
    try {
      const picked = await pickSourceFromPhone();
      if (picked) await upload(picked);
    } catch (error) {
      AppAlert.alert('Source', error instanceof Error ? error.message : 'Impossible d’ouvrir vos fichiers.');
    }
  };

  const handleAddUrl = async (value = url) => {
    const target = value.trim();
    if (!/^https?:\/\//i.test(target)) {
      setAddError('Collez une adresse complète qui commence par https://');
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      upsert(await addUrlSource(documentId, target, addRole));
      setUrl('');
      setMode('none');
    } catch (error) {
      setAddError(error instanceof Error ? error.message : 'Ajout impossible.');
    } finally {
      setAdding(false);
    }
  };

  const handleAddNote = async () => {
    if (!noteTitle.trim() || !noteText.trim()) {
      setAddError('Donnez un titre et collez le texte de la note.');
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      upsert(await addTextSource(documentId, noteTitle, noteText, addRole));
      setNoteTitle('');
      setNoteText('');
      setMode('none');
    } catch (error) {
      setAddError(error instanceof Error ? error.message : 'Ajout impossible.');
    } finally {
      setAdding(false);
    }
  };

  // A failed web page is fetched again; the failed row is then removed.
  const retryUrl = async (source: DocumentFile) => {
    if (!source.source_url) return;
    setAdding(true);
    try {
      const fresh = await addUrlSource(documentId, source.source_url, roleOf(source));
      await deleteSource(documentId, source).catch(() => undefined);
      setSources((prev) => [fresh, ...prev.filter((s) => s.id !== source.id && s.id !== fresh.id)]);
    } catch (error) {
      AppAlert.alert('Page web', error instanceof Error ? error.message : 'Nouvel essai impossible.');
    } finally {
      setAdding(false);
    }
  };

  const switchRole = async (source: DocumentFile) => {
    const next: SourceRole = roleOf(source) === 'reference' ? 'personal' : 'reference';
    try {
      upsert(await updateSourceRole(documentId, source.id, next));
    } catch (error) {
      AppAlert.alert('Source', error instanceof Error ? error.message : 'Changement impossible.');
    }
  };

  const handleDelete = (source: DocumentFile) => {
    AppAlert.alert('Retirer la source', `« ${source.title} » ne sera plus utilisée par l’assistant.`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Retirer',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteSource(documentId, source);
            setSources((prev) => prev.filter((s) => s.id !== source.id));
          } catch (error) {
            AppAlert.alert('Erreur', error instanceof Error ? error.message : 'Suppression impossible.');
          }
        },
      },
    ]);
  };

  const uploading = Boolean(pending && !pending.error);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.intro}>
        Ajoute tes propres documents (rapports journaliers, notes de stage) et tes références (cours, articles, liens,
        consignes de l’encadreur). L’assistant rédige à partir des sources cochées et cite la page utilisée.
      </Text>

      <Text style={styles.sectionLabel}>Ajouter dans</Text>
      <View style={styles.roleSwitch} accessibilityRole="radiogroup">
        {ROLE_ORDER.map((role) => (
          <Pressable
            key={role}
            style={[styles.roleOption, addRole === role && styles.roleOptionActive]}
            onPress={() => setAddRole(role)}
            accessibilityRole="radio"
            accessibilityState={{ selected: addRole === role }}
          >
            <Text style={[styles.roleOptionText, addRole === role && styles.roleOptionTextActive]}>
              {SOURCE_ROLE_LABEL[role]}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.hint}>{ROLE_HINT[addRole]}</Text>

      <View style={styles.addRow}>
        <Pressable style={[styles.addBtn, uploading && styles.disabled]} onPress={handlePickFile} disabled={uploading}>
          <Upload size={15} color={stitchColors.white} />
          <Text style={styles.addBtnText}>Fichier</Text>
        </Pressable>
        <Pressable
          style={[styles.addBtnOutline, mode === 'url' && styles.addBtnOutlineActive]}
          onPress={() => {
            setMode(mode === 'url' ? 'none' : 'url');
            setAddError(null);
          }}
        >
          <Link2 size={15} color={stitchColors.primary} />
          <Text style={styles.addBtnOutlineText}>Lien web</Text>
        </Pressable>
        <Pressable
          style={[styles.addBtnOutline, mode === 'text' && styles.addBtnOutlineActive]}
          onPress={() => {
            setMode(mode === 'text' ? 'none' : 'text');
            setAddError(null);
            setAddNotice(null);
          }}
        >
          <StickyNote size={15} color={stitchColors.primary} />
          <Text style={styles.addBtnOutlineText}>Note</Text>
        </Pressable>
        <Pressable
          style={[styles.addBtnOutline, mode === 'catalogue' && styles.addBtnOutlineActive]}
          onPress={() => openPickerMode('catalogue')}
        >
          <BookOpen size={15} color={stitchColors.primary} />
          <Text style={styles.addBtnOutlineText}>Depuis le catalogue</Text>
        </Pressable>
        <Pressable
          style={[styles.addBtnOutline, mode === 'course' && styles.addBtnOutlineActive]}
          onPress={() => openPickerMode('course')}
        >
          <FolderLock size={15} color={stitchColors.primary} />
          <Text style={styles.addBtnOutlineText}>Depuis Mes cours</Text>
        </Pressable>
      </View>
      <Text style={styles.hint}>PDF, Word (.docx) ou texte, 20 Mo maximum. Les PDF du catalogue et de Mes cours sont repris directement sans renvoi.</Text>

      {mode === 'catalogue' || mode === 'course' ? (
        <View style={styles.form}>
          <Text style={styles.pickerHeading}>
            {mode === 'catalogue' ? 'Choisir un PDF du catalogue' : 'Choisir un PDF dans Mes cours'}
          </Text>
          <View style={styles.searchRow}>
            <Search size={15} color={stitchColors.inkMuted} />
            <TextInput
              style={styles.searchInput}
              value={pickerQuery}
              onChangeText={setPickerQuery}
              placeholder="Rechercher par titre…"
              placeholderTextColor={stitchColors.inkMuted}
              autoCorrect={false}
            />
          </View>
          {pickerLoading ? (
            <View style={styles.pickerCenter}>
              <ActivityIndicator size="small" color={stitchColors.primary} />
            </View>
          ) : pickerError ? (
            <View style={styles.pickerCenter}>
              <Text style={styles.errorText}>{pickerError}</Text>
              <Pressable style={styles.linkBtn} onPress={() => void loadPickerItems(mode)}>
                <RotateCcw size={13} color={stitchColors.primary} />
                <Text style={styles.linkBtnText}>Réessayer</Text>
              </Pressable>
            </View>
          ) : mode === 'catalogue' ? (
            filteredCatalogue.length === 0 ? (
              <Text style={styles.hint}>
                {catalogueList.length === 0
                  ? 'Aucun PDF disponible dans le catalogue.'
                  : 'Aucun PDF du catalogue ne correspond à cette recherche.'}
              </Text>
            ) : (
              <View style={styles.pickerList}>
                {filteredCatalogue.slice(0, 25).map((doc) => {
                  const already = addedCatalogueIds.has(doc.id);
                  const busy = addingPdfId === doc.id;
                  return (
                    <View key={doc.id} style={styles.pickerRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitle} numberOfLines={2}>
                          {doc.title}
                        </Text>
                        <Text style={styles.meta} numberOfLines={1}>
                          {doc.subject}
                          {doc.pageCount > 0 ? ` · ${doc.pageCount} p.` : ''}
                        </Text>
                      </View>
                      {already ? (
                        <View style={styles.addedBadge}>
                          <Check size={13} color={stitchColors.emeraldDeep} />
                          <Text style={styles.addedBadgeText}>Ajouté</Text>
                        </View>
                      ) : (
                        <Pressable
                          style={[styles.pickBtn, Boolean(addingPdfId) && styles.disabled]}
                          onPress={() => void handleAddExistingPdf('catalogue', doc.id)}
                          disabled={Boolean(addingPdfId)}
                          accessibilityRole="button"
                        >
                          {busy ? (
                            <ActivityIndicator size="small" color={stitchColors.white} />
                          ) : (
                            <Text style={styles.pickBtnText}>Ajouter</Text>
                          )}
                        </Pressable>
                      )}
                    </View>
                  );
                })}
              </View>
            )
          ) : filteredCourses.length === 0 ? (
            <Text style={styles.hint}>
              {coursesList.length === 0
                ? 'Tu n’as encore aucun PDF dans Mes cours. Importe un cours dans Ressources → Mes cours.'
                : 'Aucun cours ne correspond à cette recherche.'}
            </Text>
          ) : (
            <View style={styles.pickerList}>
              {filteredCourses.map((course) => {
                const already = addedCourseIds.has(course.id);
                const busy = addingPdfId === course.id;
                const unreadable = course.readable === false;
                return (
                  <View key={course.id} style={styles.pickerRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {course.title}
                      </Text>
                      <Text style={styles.meta} numberOfLines={1}>
                        {course.pageCount > 0 ? `${course.pageCount} p. · ` : ''}
                        {formatBytes(course.bytes)}
                        {unreadable ? ' · Scan illisible' : ''}
                      </Text>
                    </View>
                    {already ? (
                      <View style={styles.addedBadge}>
                        <Check size={13} color={stitchColors.emeraldDeep} />
                        <Text style={styles.addedBadgeText}>Ajouté</Text>
                      </View>
                    ) : (
                      <Pressable
                        style={[styles.pickBtn, (Boolean(addingPdfId) || unreadable) && styles.disabled]}
                        onPress={() => void handleAddExistingPdf('course', course.id)}
                        disabled={Boolean(addingPdfId) || unreadable}
                        accessibilityRole="button"
                      >
                        {busy ? (
                          <ActivityIndicator size="small" color={stitchColors.white} />
                        ) : (
                          <Text style={styles.pickBtnText}>Ajouter</Text>
                        )}
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          )}
        </View>
      ) : null}

      {addNotice ? <Text style={styles.noticeText}>{addNotice}</Text> : null}

      {mode === 'url' ? (
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            value={url}
            onChangeText={setUrl}
            placeholder="https://exemple.com/article"
            placeholderTextColor={stitchColors.inkMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            onSubmitEditing={() => handleAddUrl()}
          />
          <Pressable style={[styles.formBtn, adding && styles.disabled]} onPress={() => handleAddUrl()} disabled={adding}>
            {adding ? <ActivityIndicator size="small" color={stitchColors.white} /> : <Text style={styles.formBtnText}>Ajouter la page</Text>}
          </Pressable>
        </View>
      ) : null}

      {mode === 'text' ? (
        <View style={styles.form}>
          <TextInput
            style={styles.input}
            value={noteTitle}
            onChangeText={setNoteTitle}
            placeholder="Titre (ex. Notes de réunion avec le tuteur)"
            placeholderTextColor={stitchColors.inkMuted}
            maxLength={200}
          />
          <TextInput
            style={[styles.input, styles.textArea]}
            value={noteText}
            onChangeText={setNoteText}
            placeholder="Collez ou saisissez le texte"
            placeholderTextColor={stitchColors.inkMuted}
            multiline
            textAlignVertical="top"
          />
          <Pressable style={[styles.formBtn, adding && styles.disabled]} onPress={handleAddNote} disabled={adding}>
            {adding ? <ActivityIndicator size="small" color={stitchColors.white} /> : <Text style={styles.formBtnText}>Ajouter la note</Text>}
          </Pressable>
        </View>
      ) : null}

      {addError ? <Text style={styles.errorText}>{addError}</Text> : null}

      {pending ? (
        <View style={[styles.card, pending.error ? styles.cardError : null]}>
          <FileText size={16} color={stitchColors.primary} />
          <View style={styles.cardBody}>
            <Text style={styles.cardTitle} numberOfLines={1}>{pending.picked.name}</Text>
            {pending.error ? (
              <>
                <Text style={styles.errorText}>{pending.error}</Text>
                <View style={styles.inlineRow}>
                  <Pressable style={styles.linkBtn} onPress={() => upload(pending.picked)}>
                    <RotateCcw size={13} color={stitchColors.primary} />
                    <Text style={styles.linkBtnText}>Réessayer</Text>
                  </Pressable>
                  <Pressable style={styles.linkBtn} onPress={() => setPending(null)}>
                    <Text style={styles.linkBtnText}>Retirer</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.meta}>
                  {pending.progress < 1 ? `Envoi… ${Math.round(pending.progress * 100)} %` : 'Lecture du document…'}
                </Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.max(4, pending.progress * 100)}%` }]} />
                </View>
              </>
            )}
          </View>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={stitchColors.primary} />
        </View>
      ) : loadError ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{loadError}</Text>
          <Pressable style={styles.linkBtn} onPress={load}>
            <Text style={styles.linkBtnText}>Réessayer</Text>
          </Pressable>
        </View>
      ) : ordered.length === 0 && !pending ? (
        <View style={styles.empty}>
          <FileText size={28} color={stitchColors.inkSubtle} />
          <Text style={styles.emptyTitle}>Aucune source</Text>
          <Text style={styles.emptyText}>
            Sans source, l’assistant rédige à partir du plan de votre document. Avec des sources, il s’appuie sur vos documents
            et indique d’où vient chaque information.
          </Text>
        </View>
      ) : (
        <>
          <Text style={styles.sectionLabel}>
            {selected.length} source{selected.length > 1 ? 's' : ''} utilisée{selected.length > 1 ? 's' : ''} par l’assistant
          </Text>
          {ordered.map((source, index) => {
            const role = roleOf(source);
            const groupStart = index === 0 || roleOf(ordered[index - 1]) !== role;
            const ready = source.status === 'ready';
            const checked = ready && !excluded.includes(source.id);
            const label = ready ? selected.findIndex((s) => s.id === source.id) + 1 : 0;
            return (
              <React.Fragment key={source.id}>
              {groupStart ? <Text style={styles.groupLabel}>{SOURCE_ROLE_LABEL[role]}</Text> : null}
              <View style={[styles.card, source.status === 'failed' && styles.cardError]}>
                <Pressable
                  onPress={() => ready && toggle(source.id)}
                  disabled={!ready}
                  hitSlop={8}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked, disabled: !ready }}
                  accessibilityLabel={`Utiliser ${source.title}`}
                >
                  {source.status === 'pending' ? (
                    <ActivityIndicator size="small" color={stitchColors.primary} />
                  ) : source.status === 'failed' ? (
                    <AlertCircle size={18} color={stitchColors.error} />
                  ) : checked ? (
                    <CheckSquare size={18} color={stitchColors.primary} />
                  ) : (
                    <Square size={18} color={stitchColors.inkSubtle} />
                  )}
                </Pressable>
                <View style={styles.cardBody}>
                  <View style={styles.inlineRow}>
                    <SourceIcon source={source} />
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {label > 0 ? `${label}. ` : ''}
                      {source.title}
                    </Text>
                  </View>
                  <Text style={styles.meta} numberOfLines={1}>
                    {kindLabel(source)}
                    {source.page_count > 0 ? ` · ${source.page_count} p.` : ''}
                    {source.origin === 'upload' && source.bytes > 0 ? ` · ${formatBytes(source.bytes)}` : ''}
                    {source.origin === 'url' && source.source_url ? ` · ${source.source_url.replace(/^https?:\/\//, '')}` : ''}
                  </Text>
                  {source.status === 'failed' ? (
                    <>
                      <Text style={styles.errorText}>{source.error || 'Lecture impossible.'}</Text>
                      {source.origin === 'url' ? (
                        <Pressable style={styles.linkBtn} onPress={() => retryUrl(source)} disabled={adding}>
                          <RotateCcw size={13} color={stitchColors.primary} />
                          <Text style={styles.linkBtnText}>Réessayer</Text>
                        </Pressable>
                      ) : null}
                    </>
                  ) : null}
                  <Pressable style={styles.linkBtn} onPress={() => switchRole(source)} hitSlop={6}>
                    <Text style={styles.linkBtnText}>
                      {role === 'reference' ? 'Classer dans Mes documents' : 'Classer en Référence'}
                    </Text>
                  </Pressable>
                </View>
                <Pressable onPress={() => handleDelete(source)} hitSlop={8} accessibilityLabel={`Retirer ${source.title}`}>
                  <Trash2 size={15} color={stitchColors.error} />
                </Pressable>
              </View>
              </React.Fragment>
            );
          })}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: stitchColors.background },
  content: { padding: 16, gap: 10, paddingBottom: 32 },
  intro: { color: stitchColors.inkSoft, fontSize: 13, lineHeight: 19 },
  addRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: stitchColors.primary,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  addBtnText: { color: stitchColors.white, fontWeight: '700', fontSize: 13 },
  addBtnOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    backgroundColor: stitchColors.surface,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  addBtnOutlineActive: { borderColor: stitchColors.primary, backgroundColor: stitchColors.siennaBg },
  addBtnOutlineText: { color: stitchColors.primary, fontWeight: '700', fontSize: 13 },
  disabled: { opacity: 0.5 },
  hint: { color: stitchColors.inkMuted, fontSize: 12 },
  form: {
    gap: 8,
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 12,
    padding: 12,
  },
  input: {
    backgroundColor: stitchColors.paperDeep,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: stitchColors.ink,
    fontSize: 13.5,
  },
  textArea: { minHeight: 110 },
  formBtn: {
    alignSelf: 'flex-end',
    backgroundColor: stitchColors.primary,
    borderRadius: 8,
    paddingVertical: 9,
    paddingHorizontal: 14,
    minWidth: 120,
    alignItems: 'center',
  },
  formBtnText: { color: stitchColors.white, fontWeight: '700', fontSize: 13 },
  center: { padding: 24, alignItems: 'center', gap: 8 },
  empty: {
    alignItems: 'center',
    gap: 8,
    padding: 24,
    backgroundColor: stitchColors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  emptyTitle: { color: stitchColors.ink, fontWeight: '700', fontSize: 15 },
  emptyText: { color: stitchColors.inkMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  sectionLabel: { color: stitchColors.inkMuted, fontSize: 12, fontWeight: '700', marginTop: 4 },
  groupLabel: { color: stitchColors.ink, fontSize: 12.5, fontWeight: '800', marginTop: 6, textTransform: 'uppercase' },
  roleSwitch: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 12,
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  roleOption: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 9 },
  roleOptionActive: { backgroundColor: stitchColors.primary },
  roleOptionText: { color: stitchColors.inkSoft, fontWeight: '700', fontSize: 13 },
  roleOptionTextActive: { color: stitchColors.white },
  card: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 12,
    padding: 12,
  },
  cardError: { borderColor: stitchColors.error, backgroundColor: stitchColors.errorBg },
  cardBody: { flex: 1, gap: 4 },
  cardTitle: { color: stitchColors.ink, fontWeight: '700', fontSize: 13.5, flexShrink: 1 },
  meta: { color: stitchColors.inkMuted, fontSize: 12 },
  errorText: { color: stitchColors.onErrorContainer, fontSize: 12.5, lineHeight: 17 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  linkBtnText: { color: stitchColors.primary, fontWeight: '700', fontSize: 12.5 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: stitchColors.glassBorder, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: stitchColors.primary },
  pickerHeading: { color: stitchColors.ink, fontWeight: '700', fontSize: 13.5 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: stitchColors.paperDeep,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 8,
    paddingHorizontal: 10,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 8,
    color: stitchColors.ink,
    fontSize: 13.5,
  },
  pickerCenter: { paddingVertical: 14, alignItems: 'center', gap: 6 },
  pickerList: { gap: 8 },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: stitchColors.paperDeep,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  pickBtn: {
    backgroundColor: stitchColors.primary,
    borderRadius: 8,
    paddingVertical: 7,
    paddingHorizontal: 12,
    minWidth: 74,
    alignItems: 'center',
  },
  pickBtnText: { color: stitchColors.white, fontWeight: '700', fontSize: 12.5 },
  addedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: stitchColors.emeraldBg,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  addedBadgeText: { color: stitchColors.emeraldDeep, fontWeight: '700', fontSize: 12 },
  noticeText: { color: stitchColors.emeraldDeep, fontSize: 12.5, fontWeight: '600' },
});
