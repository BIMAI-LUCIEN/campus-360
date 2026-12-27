import React from 'react';
import { ActivityIndicator, Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowLeft, Check, PenLine, Plus, Quote, Search, Trash2 } from 'lucide-react-native';

import { stitchColors, stitchRadius } from '../../theme/stitch';
import { AppAlert } from '../../ui/AppAlert';
import { KeyboardSafeView } from '../../ui/KeyboardSafeView';
import type { CitationStyle } from './citationStyle';
import {
  addReference, addReferenceByDoi, changeReference, fetchReferences, readReferences, removeReference, searchReferences, setReferenceStyle, switchToAutoBibliography,
  type DocumentReference, type FoundWork, type ReferencesView, type WorkFields,
} from './referencesApi';

// The works of the document. Only those cited in the text are printed; nothing is made up:
// what a source does not say is shown as missing until the student fills or confirms it.

type BibliographyScreenProps = {
  visible: boolean;
  documentId: string;
  /** Work to correct at opening (tapped in « À compléter »). */
  focusId?: string | null;
  onChange: (view: ReferencesView) => void;
  /** The automatic bibliography replaced the one of the student. */
  onSection: (section: { sectionId: string; html: string }) => void;
  /** Absent when no text is open to receive the citation. */
  onCite?: (reference: DocumentReference, page: number | null) => void;
  onClose: () => void;
};

type Form = { id: string | null; authors: string; year: string; title: string; container: string; publisher: string; doi: string; url: string };
const EMPTY: Form = { id: null, authors: '', year: '', title: '', container: '', publisher: '', doi: '', url: '' };
const formOf = (r: DocumentReference): Form => ({
  id: r.id, authors: r.authors.join('\n'), year: r.year ?? '', title: r.title, container: r.container ?? '', publisher: r.publisher ?? '', doi: r.doi ?? '', url: r.url ?? '',
});
const workOf = (f: Form): WorkFields => ({
  authors: f.authors.split('\n').map((a) => a.trim()).filter(Boolean),
  year: f.year.trim() || null,
  title: f.title.trim(),
  container: f.container.trim() || null,
  publisher: f.publisher.trim() || null,
  doi: f.doi.trim() || null,
  url: f.url.trim() || null,
});
const FIELDS: { key: Exclude<keyof Form, 'id'>; label: string; hint: string; multiline?: boolean }[] = [
  { key: 'authors', label: 'Auteurs, un par ligne', hint: 'Nom, Prénom', multiline: true },
  { key: 'year', label: 'Année', hint: 'Ex. : 2021' },
  { key: 'title', label: 'Titre', hint: 'Titre du livre ou de l’article', multiline: true },
  { key: 'container', label: 'Revue ou ouvrage', hint: 'Pour un article ou un chapitre' },
  { key: 'publisher', label: 'Éditeur', hint: 'Maison d’édition ou organisme' },
  { key: 'doi', label: 'DOI', hint: 'Ex. : 10.1000/xyz123' },
  { key: 'url', label: 'Adresse web', hint: 'https://…' },
];
const STYLES: { key: CitationStyle; label: string; example: string }[] = [
  { key: 'apa', label: 'APA', example: '(Nkolo, 2020, p. 3)' },
  { key: 'ieee', label: 'IEEE', example: '[1, p. 3]' },
];
const ORIGINS = { source: 'Lu dans ta source', crossref: 'Trouvé dans Crossref', manual: 'Saisi par toi' };
const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Réessaie dans un instant.');
const byline = (work: Pick<WorkFields, 'authors' | 'year' | 'container' | 'publisher'>) =>
  [work.authors.slice(0, 3).join(' ; ') + (work.authors.length > 3 ? ' et al.' : ''), work.year, work.container ?? work.publisher].filter(Boolean).join(' · ');

export function BibliographyScreen({ visible, documentId, focusId, onChange, onSection, onCite, onClose }: BibliographyScreenProps) {
  const [view, setView] = React.useState<ReferencesView | null>(null);
  const [mode, setMode] = React.useState<'list' | 'form' | 'search'>('list');
  const [form, setForm] = React.useState<Form>(EMPTY);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState('');
  const [words, setWords] = React.useState('');
  /** Null before the first search. */
  const [works, setWorks] = React.useState<FoundWork[] | null>(null);
  const [citing, setCiting] = React.useState<{ id: string; page: string } | null>(null);

  const show = React.useCallback((next: ReferencesView) => {
    setView(next);
    onChange(next);
  }, [onChange]);

  React.useEffect(() => {
    if (!visible) return;
    setMode('list');
    setCiting(null);
    setWorks(null);
    setWords('');
    setError('');
    setBusy('load');
    fetchReferences(documentId)
      .then((next) => {
        show(next);
        const focused = next.references.find((r) => r.id === focusId);
        if (focused) {
          setForm(formOf(focused));
          setMode('form');
        }
      })
      .catch((e) => setError(messageOf(e)))
      .finally(() => setBusy(null));
  }, [visible, documentId, focusId, show]);

  /** Runs one request at a time; a refusal is told, never hidden. */
  const run = async (name: string, work: () => Promise<void>) => {
    if (busy) return;
    setBusy(name);
    try {
      await work();
    } catch (e) {
      AppAlert.alert('Bibliographie', messageOf(e));
    } finally {
      setBusy(null);
    }
  };

  const read = () => run('read', async () => {
    const next = await readReferences(documentId);
    show(next);
    if (next.failed > 0) AppAlert.alert('Sources lues', `${next.read} lue${next.read > 1 ? 's' : ''}, ${next.failed} illisible${next.failed > 1 ? 's' : ''}. Saisis les autres à la main.`);
  });
  const save = (verified: boolean) => run(verified ? 'verify' : 'save', async () => {
    const changes = workOf(form);
    if (!changes.title) throw new Error('Indique le titre.');
    if (form.id) {
      show(await changeReference(documentId, form.id, { changes, ...(verified ? { verified: true } : {}) }));
    } else {
      const next = await addReference(documentId, changes);
      show(next);
      if (!next.added) AppAlert.alert('Déjà dans ta liste', 'Un ouvrage a déjà ce DOI.');
    }
    setMode('list');
  });
  const search = () => run('search', async () => {
    const q = words.trim();
    if (q.length < 3) throw new Error('Écris au moins 3 lettres.');
    setWorks(await searchReferences(documentId, q));
  });
  const addFound = (work: FoundWork) => run(`add-${work.doi ?? work.title}`, async () => {
    const { hasAbstract: _hasAbstract, added: _added, ...fields } = work;
    show(work.doi ? await addReferenceByDoi(documentId, work.doi) : await addReference(documentId, fields));
    setWorks((list) => list && list.map((w) => (w === work ? { ...w, added: true } : w)));
  });
  const remove = (r: DocumentReference) =>
    AppAlert.alert('Supprimer cet ouvrage ?', r.cited ? `« ${r.title} » est cité dans ton texte : ses citations deviendront « source à préciser ».` : `« ${r.title} » sort de ta liste.`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: () => void run(`remove-${r.id}`, async () => show(await removeReference(documentId, r.id))) },
    ]);
  const useAutomatic = () =>
    AppAlert.alert('Bibliographie automatique', 'Elle liste les ouvrages cités dans ton texte et remplace celle que tu as écrite. L’ancienne reste dans « Versions précédentes ».', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Remplacer', onPress: () => void run('auto', async () => {
        const next = await switchToAutoBibliography(documentId);
        onSection(next.section);
        show(next);
      }) },
    ]);

  const spinner = (name: string, color: string = stitchColors.primary) => (busy === name ? <ActivityIndicator size="small" color={color} /> : null);
  const action = (Icon: typeof Check, label: string, name: string, onPress: () => void, accessibilityLabel = label) => (
    <Pressable style={styles.action} onPress={onPress} disabled={Boolean(busy)} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      {spinner(name) ?? <Icon size={15} color={stitchColors.primary} />}
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );

  const card = (r: DocumentReference) => (
    <View key={r.id} style={styles.card} testID="reference">
      <View style={styles.badges}>
        {r.verified ? <Text style={[styles.badge, styles.badgeOk]}>Vérifié</Text> : <Text style={[styles.badge, styles.badgeWarn]}>À vérifier</Text>}
        <Text style={styles.origin}>{ORIGINS[r.origin]}</Text>
      </View>
      <Text style={styles.workTitle}>{r.title}</Text>
      {byline(r) ? <Text style={styles.muted}>{byline(r)}</Text> : null}
      {r.missing.length > 0 ? <Text style={styles.missing}>Manque : {r.missing.join(', ')}</Text> : null}
      <View style={styles.actions}>
        {onCite && view?.style ? action(Quote, 'Citer', 'cite', () => setCiting({ id: r.id, page: '' }), `Citer ${r.title}`) : null}
        {action(PenLine, 'Corriger', 'edit', () => { setForm(formOf(r)); setMode('form'); }, `Corriger ${r.title}`)}
        {r.verified ? null : action(Check, 'C’est exact', `ok-${r.id}`, () => void run(`ok-${r.id}`, async () => show(await changeReference(documentId, r.id, { verified: true }))), `Marquer comme vérifié : ${r.title}`)}
        <View style={styles.flex} />
        <Pressable style={styles.icon} onPress={() => remove(r)} disabled={Boolean(busy)} accessibilityRole="button" accessibilityLabel={`Supprimer ${r.title}`}>
          {spinner(`remove-${r.id}`) ?? <Trash2 size={16} color={stitchColors.error} />}
        </Pressable>
      </View>
      {citing?.id === r.id ? (
        <View style={styles.citeRow}>
          <TextInput
            style={[styles.input, styles.flex]}
            value={citing.page}
            onChangeText={(page) => setCiting({ id: r.id, page: page.replace(/\D/g, '').slice(0, 5) })}
            placeholder="Page (facultatif)"
            placeholderTextColor={stitchColors.inkMuted}
            keyboardType="number-pad"
            autoFocus
            accessibilityLabel="Page citée"
          />
          <Pressable style={styles.small} onPress={() => onCite?.(r, Number(citing.page) || null)} accessibilityRole="button" testID="btn-insert-citation">
            <Text style={styles.smallText}>Insérer dans le texte</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );

  const list = () => {
    if (!view) {
      return (
        <View style={styles.centered}>
          {error ? <Text style={styles.muted}>{error}</Text> : <ActivityIndicator size="large" color={stitchColors.primary} />}
        </View>
      );
    }
    const cited = view.references.filter((r) => r.cited);
    const others = view.references.filter((r) => !r.cited);
    return (
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.styleRow} accessibilityRole="radiogroup">
          {STYLES.map(({ key, label, example }) => (
            <Pressable
              key={key}
              style={[styles.styleBtn, view.style === key && styles.styleBtnOn]}
              disabled={Boolean(busy)}
              onPress={() => { if (view.style !== key) void run(`style-${key}`, async () => show(await setReferenceStyle(documentId, key))); }}
              accessibilityRole="radio"
              aria-checked={view.style === key}
              testID={`style-${key}`}
            >
              <Text style={styles.styleLabel}>{label}</Text>
              <Text style={styles.muted}>{example}</Text>
            </Pressable>
          ))}
        </View>
        {view.style ? null : <Text style={styles.muted}>Choisis la norme de ton école pour citer des ouvrages dans ce document.</Text>}
        {view.pending > 0 ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>{view.pending} source{view.pending > 1 ? 's' : ''} de référence pas encore relevée{view.pending > 1 ? 's' : ''}.</Text>
            <Pressable style={styles.small} onPress={() => void read()} disabled={Boolean(busy)} accessibilityRole="button" testID="btn-read-references">
              {spinner('read', stitchColors.white) ?? <Text style={styles.smallText}>Relever</Text>}
            </Pressable>
          </View>
        ) : null}
        {view.ownBibliography && view.style ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>Tu as écrit ta bibliographie toi-même : elle est gardée telle quelle.</Text>
            <Pressable style={styles.small} onPress={useAutomatic} disabled={Boolean(busy)} accessibilityRole="button" testID="btn-auto-bibliography">
              {spinner('auto', stitchColors.white) ?? <Text style={styles.smallText}>Passer à l’automatique</Text>}
            </Pressable>
          </View>
        ) : null}
        <View style={styles.row}>
          <Pressable style={styles.secondary} onPress={() => setMode('search')} accessibilityRole="button" testID="btn-search-reference">
            <Search size={16} color={stitchColors.primary} />
            <Text style={styles.actionText}>Chercher</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={() => { setForm(EMPTY); setMode('form'); }} accessibilityRole="button" testID="btn-type-reference">
            <Plus size={16} color={stitchColors.primary} />
            <Text style={styles.actionText}>Saisir</Text>
          </Pressable>
        </View>
        {view.references.length === 0 ? <Text style={styles.muted}>Aucun ouvrage pour l’instant. Ajoute ceux que tu as vraiment consultés.</Text> : null}
        {cited.length > 0 ? <Text style={styles.heading}>Cités dans ton texte ({cited.length})</Text> : null}
        {cited.map(card)}
        {others.length > 0 ? <Text style={styles.heading}>Pas encore cités ({others.length})</Text> : null}
        {others.length > 0 ? <Text style={styles.muted}>Ils n’apparaissent pas dans la bibliographie imprimée.</Text> : null}
        {others.map(card)}
      </ScrollView>
    );
  };

  const formView = () => (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {FIELDS.map(({ key, label, hint, multiline }) => (
        <View key={key} style={styles.field}>
          <Text style={styles.label}>{label}</Text>
          <TextInput
            style={[styles.input, multiline && styles.multiline]}
            value={form[key]}
            onChangeText={(text) => setForm((f) => ({ ...f, [key]: text }))}
            placeholder={hint}
            placeholderTextColor={stitchColors.inkMuted}
            multiline={multiline}
            autoCapitalize={key === 'doi' || key === 'url' ? 'none' : 'sentences'}
            accessibilityLabel={label}
          />
        </View>
      ))}
      <Text style={styles.muted}>Laisse vide ce que tu ne sais pas : rien n’est inventé à ta place.</Text>
      <Pressable style={styles.primary} onPress={() => void save(Boolean(form.id))} disabled={Boolean(busy)} accessibilityRole="button" testID="btn-save-reference">
        {spinner('save', stitchColors.white) ?? spinner('verify', stitchColors.white) ?? <Text style={styles.primaryText}>{form.id ? 'Enregistrer, c’est vérifié' : 'Ajouter à ma liste'}</Text>}
      </Pressable>
      {form.id ? (
        <Pressable style={styles.link} onPress={() => void save(false)} disabled={Boolean(busy)} accessibilityRole="button">
          <Text style={styles.actionText}>Enregistrer, à vérifier plus tard</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );

  const searchView = () => (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.row}>
        <TextInput
          style={[styles.input, styles.flex]}
          value={words}
          onChangeText={setWords}
          onSubmitEditing={() => void search()}
          placeholder="Titre, auteur ou DOI"
          placeholderTextColor={stitchColors.inkMuted}
          returnKeyType="search"
          autoFocus
          accessibilityLabel="Ouvrage à chercher"
          testID="input-search-reference"
        />
        <Pressable style={styles.small} onPress={() => void search()} disabled={Boolean(busy)} accessibilityRole="button" testID="btn-run-search">
          {spinner('search', stitchColors.white) ?? <Text style={styles.smallText}>Chercher</Text>}
        </Pressable>
      </View>
      <Text style={styles.muted}>Recherche dans Crossref, le registre des articles et livres publiés. N’ajoute que ce que tu as consulté.</Text>
      {works?.length === 0 ? (
        <View style={styles.card}>
          <Text style={styles.workTitle}>Aucun ouvrage trouvé</Text>
          <Text style={styles.muted}>Essaie avec le titre exact, ou saisis l’ouvrage toi-même.</Text>
          <View style={styles.actions}>{action(Plus, 'Saisir à la main', 'type', () => { setForm({ ...EMPTY, title: words.trim() }); setMode('form'); })}</View>
        </View>
      ) : null}
      {works?.map((work) => (
        <View key={work.doi ?? work.title} style={styles.card} testID="found-work">
          <Text style={styles.workTitle}>{work.title}</Text>
          <Text style={styles.muted}>{byline(work)}</Text>
          <View style={styles.actions}>
            {work.added ? <Text style={styles.addedText}>Dans ta liste</Text> : action(Plus, 'Ajouter', `add-${work.doi ?? work.title}`, () => void addFound(work), `Ajouter ${work.title}`)}
          </View>
        </View>
      ))}
    </ScrollView>
  );

  const back = () => (mode === 'list' ? onClose() : setMode('list'));
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={back}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          <Pressable style={styles.icon} onPress={back} accessibilityRole="button" accessibilityLabel={mode === 'list' ? 'Fermer la bibliographie' : 'Retour à la liste'}>
            <ArrowLeft size={18} color={stitchColors.ink} />
          </Pressable>
          <Text style={styles.headerTitle}>{mode === 'list' ? 'Bibliographie' : mode === 'search' ? 'Chercher un ouvrage' : form.id ? 'Corriger l’ouvrage' : 'Saisir un ouvrage'}</Text>
        </View>
        <KeyboardSafeView style={styles.flex}>{mode === 'list' ? list() : mode === 'form' ? formView() : searchView()}</KeyboardSafeView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: stitchColors.background },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, minHeight: 56, backgroundColor: stitchColors.surface, borderBottomWidth: 1, borderBottomColor: stitchColors.glassBorder },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: '800', color: stitchColors.ink },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  content: { padding: 14, paddingBottom: 32, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { marginTop: 8, fontSize: 16, fontWeight: '800', color: stitchColors.ink },
  muted: { fontSize: 13, lineHeight: 18, color: stitchColors.inkMuted },
  styleRow: { flexDirection: 'row', gap: 8 },
  styleBtn: { flex: 1, minHeight: 56, borderRadius: stitchRadius.sm, borderWidth: 1, borderColor: stitchColors.outline, backgroundColor: stitchColors.surface, paddingHorizontal: 12, justifyContent: 'center' },
  styleBtnOn: { borderColor: stitchColors.primary, backgroundColor: stitchColors.siennaBg },
  styleLabel: { fontSize: 15, fontWeight: '800', color: stitchColors.ink },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: stitchRadius.sm, backgroundColor: stitchColors.siennaBg },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 18, color: stitchColors.ink },
  secondary: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, borderRadius: stitchRadius.sm, borderWidth: 1, borderColor: stitchColors.primary, backgroundColor: stitchColors.surface },
  card: { backgroundColor: stitchColors.surface, borderRadius: stitchRadius.lg, borderWidth: 1, borderColor: stitchColors.glassBorder, padding: 14, gap: 4 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  badge: { fontSize: 12, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  badgeWarn: { color: stitchColors.warningDeep, backgroundColor: stitchColors.warningBg },
  badgeOk: { color: stitchColors.mentheInk, backgroundColor: stitchColors.emeraldBg },
  origin: { fontSize: 12, color: stitchColors.inkMuted },
  workTitle: { fontSize: 15, lineHeight: 21, fontWeight: '700', color: stitchColors.ink },
  missing: { fontSize: 13, fontWeight: '600', color: stitchColors.warningDeep },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 14 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44 },
  actionText: { fontSize: 14, fontWeight: '700', color: stitchColors.primary },
  addedText: { minHeight: 44, textAlignVertical: 'center', lineHeight: 44, fontSize: 14, fontWeight: '700', color: stitchColors.mentheInk },
  citeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  field: { gap: 5 },
  label: { fontSize: 13, fontWeight: '700', color: stitchColors.inkSoft },
  input: { minHeight: 46, minWidth: 0, borderWidth: 1, borderColor: stitchColors.outline, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: stitchColors.ink, backgroundColor: stitchColors.white },
  multiline: { minHeight: 68, textAlignVertical: 'top' },
  small: { minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, backgroundColor: stitchColors.primary },
  smallText: { fontSize: 13, fontWeight: '700', color: stitchColors.white },
  primary: { minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: stitchColors.primary },
  primaryText: { fontSize: 15, fontWeight: '800', color: stitchColors.white },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
