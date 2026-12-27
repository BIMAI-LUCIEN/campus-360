import React from 'react';
import { ActivityIndicator, AppState, Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { ArrowDown, ArrowLeft, ArrowUp, Check, CheckCircle2, HelpCircle, Lock, Minus, PenLine, Plus, RefreshCw, Share2, Trash2 } from 'lucide-react-native';

import { stitchColors, stitchRadius } from '../../theme/stitch';
import { AppAlert } from '../../ui/AppAlert';
import { KeyboardSafeView } from '../../ui/KeyboardSafeView';
import { fetchBonusState } from '../wallet/bonusApi';
import { PRICE_THESIS_CHAPTER } from '../../types';
import { LengthPicker } from './LengthPicker';
import { MissingMaterialSheet } from './MissingMaterialSheet';
import {
  checkPlan, fetchPlan, proposePlan, savePlan, validatePlan, WrittenChangesError,
  type PlanPart, type PlanSubpart, type PlanView,
} from './planApi';
import { chapterOffers, type ChapterOffer } from './planOutline';
import { sharePlanPdf } from './shareExport';
import { lengthError } from './writingLength';

// The plan of a report or thesis: proposed for free, corrected and saved as the student goes,
// then validated. Nothing is paid and no section moves before the validation.

const MAX_CHAPTERS = 8;
const MAX_SUBPARTS = 10;
const PAGE_STEP = 0.5;
const SAVE_DELAY_MS = 700;

export type WritingScope = 'first_part' | 'full' | 'chapter';
type PlanEditorScreenProps = {
  visible: boolean;
  documentId: string;
  title: string;
  /** Saves what is typed in the document before the sections move. */
  onBeforeValidate?: () => Promise<unknown>;
  onValidated: (view: PlanView) => void;
  /** Starts the writing; the host shows the price and asks before any payment. */
  onWrite: (scope: WritingScope, chapter?: ChapterOffer) => void;
  onClose: () => void;
};

export const pagesLabel = (pages: number) => `${String(pages).replace('.', ',')} p.`;
const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Réessaie dans un instant.');
const tempId = () => `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const chapterPages = (part: PlanPart) => (part.subparts.length > 0 ? part.subparts.reduce((sum, s) => sum + s.pages, 0) : part.pages);
const moved = <T,>(list: T[], from: number, to: number): T[] => {
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

/** Row being changed; its title only joins the plan once confirmed. */
type Open = { id: string; title: string } | null;

export function PlanEditorScreen({ visible, documentId, title, onBeforeValidate, onValidated, onWrite, onClose }: PlanEditorScreenProps) {
  const [view, setView] = React.useState<PlanView | null>(null);
  const [parts, setParts] = React.useState<PlanPart[]>([]);
  const [loadError, setLoadError] = React.useState('');
  const [busy, setBusy] = React.useState<'load' | 'propose' | 'check' | 'validate' | 'share' | null>('load');
  const [saveState, setSaveState] = React.useState<'saved' | 'saving' | 'error'>('saved');
  const [open, setOpen] = React.useState<Open>(null);
  const [adding, setAdding] = React.useState<{ chapterId: string | null; title: string } | null>(null);
  const [length, setLength] = React.useState('');
  const [questions, setQuestions] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [byChapter, setByChapter] = React.useState(false);
  const [bonus, setBonus] = React.useState({ firstPartFree: false, reportCredits: 0 });

  const partsRef = React.useRef<PlanPart[]>([]);
  const unsaved = React.useRef<PlanPart[] | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = React.useRef<Promise<boolean> | null>(null);

  const show = React.useCallback((next: PlanView) => {
    setView(next);
    partsRef.current = next.plan?.parts ?? [];
    setParts(partsRef.current);
  }, []);

  // ── Loading ───────────────────────────────────────────────────────────────
  const load = React.useCallback(async () => {
    setBusy('load');
    setLoadError('');
    try {
      const next = await fetchPlan(documentId);
      show(next);
      setLength(String(Math.min(next.limits.max, Math.max(next.limits.min, next.targetPages || next.limits.suggested))));
      setDone(Boolean(next.plan && next.validatedAt && !next.plan.draft));
    } catch (error) {
      setLoadError(messageOf(error));
    } finally {
      setBusy(null);
    }
  }, [documentId, show]);

  React.useEffect(() => {
    if (!visible) return;
    setOpen(null);
    setAdding(null);
    setQuestions(false);
    void load();
    fetchBonusState().then(({ firstPartFree, reportCredits }) => setBonus({ firstPartFree, reportCredits })).catch(() => undefined);
  }, [visible, load]);

  // ── Saving as the student goes ────────────────────────────────────────────
  const flush = React.useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    running.current ??= (async () => {
      while (unsaved.current) {
        const sent = unsaved.current;
        unsaved.current = null;
        setSaveState('saving');
        try {
          const next = await savePlan(documentId, sent);
          // A newer correction is on its way: the screen keeps it.
          if (unsaved.current) continue;
          show(next);
          if (next.merged.length > 0) AppAlert.alert('Titre en double', `« ${next.merged.join(' », « ')} » était déjà dans le plan : je ne l’ai gardé qu’une fois.`);
          if (next.restored.length > 0) AppAlert.alert('Partie obligatoire', `« ${next.restored.join(' », « ')} » reste dans le plan.`);
        } catch {
          unsaved.current ??= sent;
          setSaveState('error');
          return false;
        }
      }
      setSaveState('saved');
      return true;
    })().finally(() => { running.current = null; });
    return running.current;
  }, [documentId, show]);

  const change = (next: PlanPart[]) => {
    partsRef.current = next;
    unsaved.current = next;
    setParts(next);
    setDone(false);
    setSaveState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  React.useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => { if (state !== 'active') void flush(); });
    return () => {
      listener.remove();
      void flush();
    };
  }, [flush]);

  // ── Corrections ───────────────────────────────────────────────────────────
  const updatePart = (id: string, patch: Partial<PlanPart>) => change(partsRef.current.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const updateSubparts = (partId: string, edit: (list: PlanSubpart[]) => PlanSubpart[]) =>
    change(partsRef.current.map((p) => (p.id === partId ? { ...p, subparts: edit(p.subparts) } : p)));

  /** The title typed in the open row, or in the line being added, joins the plan. */
  const confirmTitle = () => {
    if (adding) add();
    if (!open) return;
    const clean = open.title.trim();
    setOpen(null);
    if (!clean) return;
    const part = partsRef.current.find((p) => p.id === open.id);
    if (part) {
      if (part.title !== clean) updatePart(part.id, { title: clean });
      return;
    }
    const chapter = partsRef.current.find((p) => p.subparts.some((s) => s.id === open.id));
    if (chapter && chapter.subparts.find((s) => s.id === open.id)?.title !== clean) {
      updateSubparts(chapter.id, (list) => list.map((s) => (s.id === open.id ? { ...s, title: clean } : s)));
    }
  };
  const openRow = (row: { id: string; title: string }) => {
    confirmTitle();
    setAdding(null);
    setOpen({ id: row.id, title: row.title });
  };

  const moveChapter = (id: string, step: -1 | 1) => {
    const list = partsRef.current;
    const from = list.findIndex((p) => p.id === id);
    if (list[from + step]?.kind === 'chapter') change(moved(list, from, from + step));
  };
  const removePart = (part: PlanPart) => {
    const remove = () => {
      setOpen(null);
      change(partsRef.current.filter((p) => p.id !== part.id));
    };
    if (part.kind !== 'chapter') {
      remove();
      return;
    }
    AppAlert.alert('Retirer ce chapitre ?', `« ${part.title} » sort du plan avec ses sous-parties.${part.written ? ' Il contient déjà ton texte : je te demanderai ton accord à la validation.' : ''}`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Retirer', style: 'destructive', onPress: remove },
    ]);
  };

  const add = () => {
    const clean = adding?.title.trim();
    const target = adding?.chapterId;
    setAdding(null);
    if (!clean) return;
    if (target) {
      updateSubparts(target, (list) => [...list, { id: tempId(), title: clean, pages: 1 }]);
      return;
    }
    const list = partsRef.current;
    const at = list.reduce((last, p, i) => (p.kind === 'chapter' || p.kind === 'introduction' || p.kind === 'front' ? i : last), -1) + 1;
    change([...list.slice(0, at), { id: tempId(), sectionId: null, title: clean, kind: 'chapter', locked: false, written: false, pages: 3, subparts: [] }, ...list.slice(at)]);
  };

  // ── Requests ──────────────────────────────────────────────────────────────
  const propose = async (another: boolean) => {
    setBusy('propose');
    try {
      if (!(await flush())) throw new Error('Tes changements ne sont pas enregistrés. Vérifie ta connexion.');
      const next = await proposePlan(documentId, another ? { another: true } : { targetPages: Number(length) });
      show(next);
      setDone(false);
      setOpen(null);
      if (next.notice) AppAlert.alert('Plan habituel', next.notice);
    } catch (error) {
      AppAlert.alert('Plan', messageOf(error));
    } finally {
      setBusy(null);
    }
  };
  const askAnother = () =>
    AppAlert.alert('Autre proposition', 'Les chapitres pas encore écrits seront remplacés, avec tes changements. Tes chapitres écrits et les parties obligatoires restent.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Proposer', onPress: () => void propose(true) },
    ]);

  const finish = async (choice: { keep?: boolean; accept?: boolean } = {}) => {
    setBusy('validate');
    try {
      await onBeforeValidate?.();
      const next = await validatePlan(documentId, choice);
      show(next);
      setQuestions(false);
      setDone(true);
      onValidated(next);
    } catch (error) {
      if (error instanceof WrittenChangesError) {
        const lines = error.changes.map((c) => (c.change === 'removed' ? `• « ${c.title} » serait supprimé avec son texte` : `• « ${c.title} » deviendrait « ${c.to} »`));
        AppAlert.alert('Tu as déjà écrit ces parties', lines.join('\n'), [
          { text: 'Revoir le plan', style: 'cancel', onPress: () => setQuestions(false) },
          { text: 'Garder mon texte', onPress: () => void finish({ keep: true }) },
          { text: 'Changer quand même', style: 'destructive', onPress: () => void finish({ accept: true }) },
        ]);
      } else {
        AppAlert.alert('Plan non validé', messageOf(error));
      }
    } finally {
      setBusy(null);
    }
  };

  const validate = async () => {
    confirmTitle();
    setBusy('check');
    try {
      if (!(await flush())) throw new Error('Tes changements ne sont pas enregistrés. Vérifie ta connexion.');
      const next = await checkPlan(documentId);
      show(next);
      if (next.plan?.waiting) {
        setBusy(null);
        setQuestions(true);
        return;
      }
    } catch (error) {
      setBusy(null);
      AppAlert.alert('Plan non validé', messageOf(error));
      return;
    }
    await finish();
  };

  const share = async () => {
    setBusy('share');
    try {
      confirmTitle();
      if (!(await flush())) throw new Error('Tes changements ne sont pas enregistrés. Vérifie ta connexion.');
      await sharePlanPdf(documentId, title);
    } catch (error) {
      AppAlert.alert('Partage du plan', messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  const close = async () => {
    confirmTitle();
    if (await flush()) {
      onClose();
      return;
    }
    AppAlert.alert('Plan non enregistré', 'La connexion a échoué. Si tu quittes maintenant, tes derniers changements sont perdus.', [
      { text: 'Quitter quand même', style: 'destructive', onPress: () => { unsaved.current = null; onClose(); } },
      { text: 'Réessayer', onPress: () => void close() },
    ]);
  };

  // ── Display ───────────────────────────────────────────────────────────────
  const plan = view?.plan;
  const chapters = parts.filter((p) => p.kind === 'chapter');
  const total = parts.reduce((sum, p) => sum + (p.kind === 'chapter' ? chapterPages(p) : p.pages), 0);
  // While a correction is being saved the server's verdict is about the previous plan.
  const problem = plan && saveState === 'saved' ? plan.error : chapters.length === 0 ? 'Ajoute au moins un chapitre.' : null;
  const what = view?.kind === 'memoire' ? 'mémoire' : 'rapport';

  const stepper = (label: string, pages: number, onPages: (pages: number) => void, max: number) => (
    <View style={styles.stepper}>
      <Pressable style={[styles.icon, pages <= PAGE_STEP && styles.off]} disabled={pages <= PAGE_STEP} onPress={() => onPages(pages - PAGE_STEP)} accessibilityRole="button" accessibilityLabel={`Moins de pages : ${label}`}>
        <Minus size={16} color={stitchColors.ink} />
      </Pressable>
      <Text style={styles.stepperText}>{pagesLabel(pages)}</Text>
      <Pressable style={[styles.icon, pages >= max && styles.off]} disabled={pages >= max} onPress={() => onPages(pages + PAGE_STEP)} accessibilityRole="button" accessibilityLabel={`Plus de pages : ${label}`}>
        <Plus size={16} color={stitchColors.ink} />
      </Pressable>
    </View>
  );
  const iconButton = (Icon: typeof ArrowUp, label: string, onPress: () => void, off = false, color: string = stitchColors.ink) => (
    <Pressable style={[styles.icon, off && styles.off]} disabled={off} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Icon size={17} color={color} />
    </Pressable>
  );
  const titleInput = (
    <View style={styles.inputRow}>
      <TextInput
        style={styles.input}
        value={open?.title ?? ''}
        onChangeText={(text) => setOpen((row) => (row ? { ...row, title: text } : row))}
        onSubmitEditing={confirmTitle}
        maxLength={160}
        accessibilityLabel="Titre"
      />
      {iconButton(Check, 'Valider le titre', confirmTitle, false, stitchColors.emeraldDeep)}
    </View>
  );
  const addInput = (label: string) => (
    <View style={styles.inputRow}>
      <TextInput
        style={styles.input}
        value={adding?.title ?? ''}
        onChangeText={(text) => setAdding((row) => (row ? { ...row, title: text } : row))}
        onSubmitEditing={add}
        placeholder={label}
        placeholderTextColor={stitchColors.inkMuted}
        maxLength={160}
        autoFocus
        accessibilityLabel={label}
      />
      {iconButton(Check, 'Ajouter', add, false, stitchColors.emeraldDeep)}
    </View>
  );
  const lockedInfo = (part: PlanPart) =>
    AppAlert.alert('Partie obligatoire', `« ${part.title} » est demandée dans un ${what}, ou par le modèle de ton établissement : elle reste dans le plan.`);
  const lock = (part: PlanPart) => (
    <Pressable style={styles.icon} onPress={() => lockedInfo(part)} accessibilityRole="button" accessibilityLabel={`${part.title} : partie obligatoire`}>
      <Lock size={15} color={stitchColors.inkMuted} />
    </Pressable>
  );

  const sideCard = (heading: string, list: PlanPart[]) =>
    list.length === 0 ? null : (
      <View style={styles.card}>
        <Text style={styles.cardHeading}>{heading}</Text>
        {list.map((part) => (
          <View key={part.id} style={styles.sideRow}>
            <Text style={styles.sideText} numberOfLines={2}>{part.title}</Text>
            {part.locked ? lock(part) : iconButton(Trash2, `Retirer ${part.title}`, () => removePart(part), false, stitchColors.inkMuted)}
          </View>
        ))}
      </View>
    );

  // Introduction and conclusion: only their length changes.
  const bodyPage = (part: PlanPart) => (
    <View key={part.id} style={[styles.card, styles.bodyRow]}>
      <Text style={styles.bodyTitle} numberOfLines={2}>{part.title}</Text>
      {stepper(part.title, part.pages, (pages) => updatePart(part.id, { pages }), 10)}
      {part.locked ? lock(part) : iconButton(Trash2, `Retirer ${part.title}`, () => removePart(part), false, stitchColors.inkMuted)}
    </View>
  );

  const subpartRow = (chapter: PlanPart, chapterNumber: number, subpart: PlanSubpart, index: number) => {
    const editing = open?.id === subpart.id;
    const label = `${chapterNumber}.${index + 1}`;
    const waiting = Boolean(subpart.questions?.length) && !subpart.accepted && !Object.values(subpart.answers ?? {}).some((a) => a.trim());
    if (!editing) {
      return (
        <Pressable key={subpart.id} style={styles.subRow} onPress={() => openRow(subpart)} accessibilityRole="button" accessibilityLabel={`Modifier ${label} ${subpart.title}`}>
          <Text style={styles.subNumber}>{label}</Text>
          <Text style={styles.subTitle}>{subpart.title}</Text>
          {waiting ? <HelpCircle size={15} color={stitchColors.warningDeep} accessibilityLabel="À préciser" /> : null}
          <Text style={styles.subPages}>{pagesLabel(subpart.pages)}</Text>
          <PenLine size={14} color={stitchColors.inkSubtle} />
        </Pressable>
      );
    }
    const edit = (patch: Partial<PlanSubpart>) => updateSubparts(chapter.id, (list) => list.map((s) => (s.id === subpart.id ? { ...s, ...patch } : s)));
    return (
      <View key={subpart.id} style={styles.editBox}>
        {titleInput}
        <View style={styles.tools}>
          {stepper(subpart.title, subpart.pages, (pages) => edit({ pages }), 20)}
          <View style={styles.flex} />
          {iconButton(ArrowUp, `Monter ${subpart.title}`, () => updateSubparts(chapter.id, (list) => moved(list, index, index - 1)), index === 0)}
          {iconButton(ArrowDown, `Descendre ${subpart.title}`, () => updateSubparts(chapter.id, (list) => moved(list, index, index + 1)), index === chapter.subparts.length - 1)}
          {iconButton(Trash2, `Retirer ${subpart.title}`, () => { setOpen(null); updateSubparts(chapter.id, (list) => list.filter((s) => s.id !== subpart.id)); }, false, stitchColors.error)}
        </View>
      </View>
    );
  };

  const chapterCard = (part: PlanPart, index: number) => {
    const editing = open?.id === part.id;
    return (
      <View key={part.id} style={styles.card} testID="plan-chapter">
        <View style={styles.chapterTop}>
          <Text style={styles.chapterNumber}>Chapitre {index + 1}</Text>
          {part.written ? <Text style={styles.written}>Déjà écrit</Text> : null}
          <View style={styles.flex} />
          <Text style={styles.chapterPages}>{pagesLabel(chapterPages(part))}</Text>
        </View>
        {editing ? titleInput : <Text style={styles.chapterTitle}>{part.title}</Text>}
        <View style={styles.tools}>
          {part.subparts.length === 0 ? stepper(part.title, part.pages, (pages) => updatePart(part.id, { pages }), 20) : null}
          <View style={styles.flex} />
          {iconButton(ArrowUp, `Monter ${part.title}`, () => moveChapter(part.id, -1), index === 0)}
          {iconButton(ArrowDown, `Descendre ${part.title}`, () => moveChapter(part.id, 1), index === chapters.length - 1)}
          {part.locked ? lock(part) : (
            <>
              {iconButton(PenLine, `Renommer ${part.title}`, () => openRow(part))}
              {iconButton(Trash2, `Retirer ${part.title}`, () => removePart(part), false, stitchColors.error)}
            </>
          )}
        </View>
        {part.subparts.map((s, i) => subpartRow(part, index + 1, s, i))}
        {adding?.chapterId === part.id ? addInput('Titre de la sous-partie') : part.subparts.length < MAX_SUBPARTS ? (
          <Pressable style={styles.addLine} onPress={() => { confirmTitle(); setAdding({ chapterId: part.id, title: '' }); }} accessibilityRole="button" accessibilityLabel={`Ajouter une sous-partie au chapitre ${index + 1}`}>
            <Plus size={15} color={stitchColors.primary} />
            <Text style={styles.addLineText}>Sous-partie</Text>
          </Pressable>
        ) : null}
      </View>
    );
  };

  const nextStep = () => {
    if (!view) return null;
    const body = parts.filter((p) => p.kind === 'introduction' || p.kind === 'chapter' || p.kind === 'conclusion');
    const some = body.some((p) => p.written);
    const all = body.every((p) => p.written);
    const inPack = view.kind === 'stage' && bonus.reportCredits > 0;
    const cost = view.paid ? 'déjà payé' : inPack ? 'inclus dans ton Pack' : `${view.price.toLocaleString('fr-FR')} FCFA`;
    const free = bonus.firstPartFree && !some && !view.paid;
    const offers = view.kind === 'memoire' && !view.paid && !free ? chapterOffers(parts) : [];
    return (
      <>
        {free ? (
          <Pressable style={styles.primary} onPress={() => onWrite('first_part')} accessibilityRole="button" testID="btn-plan-first-part">
            <Text style={styles.primaryText}>Rédiger la première partie (gratuit)</Text>
          </Pressable>
        ) : null}
        {all ? null : (
          <Pressable style={free ? styles.secondary : styles.primary} onPress={() => onWrite('full')} accessibilityRole="button" testID="btn-plan-full">
            <Text style={free ? styles.secondaryText : styles.primaryText}>{some ? 'Rédiger la suite' : `Rédiger tout le ${what}`} ({cost})</Text>
          </Pressable>
        )}
        {offers.length > 0 ? (
          <Pressable style={styles.textButton} onPress={() => setByChapter((shown) => !shown)} accessibilityRole="button" accessibilityState={{ expanded: byChapter }} testID="btn-plan-by-chapter">
            <Text style={styles.secondaryText}>Payer chapitre par chapitre ({PRICE_THESIS_CHAPTER.toLocaleString('fr-FR')} FCFA)</Text>
          </Pressable>
        ) : null}
        {byChapter && offers.length > 0 ? (
          <ScrollView style={styles.offers}>
            {offers.map((offer) => (
              <Pressable key={offer.sectionId} style={styles.offer} onPress={() => onWrite('chapter', offer)} accessibilityRole="button" accessibilityLabel={`Rédiger ${offer.title}`} testID="btn-plan-chapter">
                <View style={styles.offerText}>
                  <Text style={styles.offerTitle} numberOfLines={2}>{offer.title}</Text>
                  <Text style={styles.muted}>{pagesLabel(offer.pages)}{offer.extra ? `, avec ${offer.extra}` : ''}</Text>
                </View>
                <Text style={styles.offerAction}>Rédiger</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </>
    );
  };

  const body = () => {
    if (busy === 'load' || (busy === 'propose' && !plan)) {
      return (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={stitchColors.primary} />
          <Text style={styles.muted}>{busy === 'load' ? 'Ouverture du plan…' : 'L’IA prépare ton plan…'}</Text>
        </View>
      );
    }
    if (loadError || !view) {
      return (
        <View style={styles.centered}>
          <Text style={styles.muted}>{loadError || 'Plan indisponible.'}</Text>
          <Pressable style={styles.secondary} onPress={() => void load()} accessibilityRole="button">
            <Text style={styles.secondaryText}>Réessayer</Text>
          </Pressable>
        </View>
      );
    }
    if (!plan) {
      return (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.lead}>Combien de pages veux-tu ?</Text>
          <LengthPicker documentType={view.kind} value={length} onChange={setLength} />
          <Text style={styles.muted}>L’IA propose des chapitres à partir de ton sujet, de ta filière et de tes sources. C’est gratuit, et ton texte ne bouge pas.</Text>
          <Pressable
            style={[styles.primary, lengthError(view.kind, Number(length)) ? styles.off : null]}
            disabled={Boolean(lengthError(view.kind, Number(length)))}
            onPress={() => void propose(false)}
            accessibilityRole="button"
            testID="btn-plan-propose"
          >
            <Text style={styles.primaryText}>Proposer un plan</Text>
          </Pressable>
        </ScrollView>
      );
    }
    return (
      <>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.summary}>
            <Text style={styles.summaryPages}>{pagesLabel(total).replace(' p.', ' pages')}</Text>
            <Text style={styles.muted}>
              {chapters.length} chapitre{chapters.length > 1 ? 's' : ''} · {view.limits.max} pages au plus, 20 par chapitre
            </Text>
          </View>
          {sideCard('Avant le texte', parts.filter((p) => p.kind === 'front'))}
          {parts.filter((p) => p.kind === 'introduction').map(bodyPage)}
          {chapters.map(chapterCard)}
          {adding && adding.chapterId === null ? <View style={styles.card}>{addInput('Titre du chapitre')}</View> : chapters.length < MAX_CHAPTERS ? (
            <Pressable style={styles.addChapter} onPress={() => { confirmTitle(); setAdding({ chapterId: null, title: '' }); }} accessibilityRole="button" testID="btn-plan-add-chapter">
              <Plus size={17} color={stitchColors.primary} />
              <Text style={styles.addLineText}>Ajouter un chapitre</Text>
            </Pressable>
          ) : null}
          {parts.filter((p) => p.kind === 'conclusion').map(bodyPage)}
          {sideCard('Après le texte', parts.filter((p) => p.kind === 'back'))}
        </ScrollView>
        <View style={styles.footer}>
          {done ? (
            <>
              <View style={styles.doneRow}>
                <CheckCircle2 size={18} color={stitchColors.emeraldDeep} />
                <Text style={styles.doneText}>Plan validé. Tu peux encore le changer.</Text>
              </View>
              {nextStep()}
              <Pressable style={styles.textButton} onPress={() => void close()} accessibilityRole="button" testID="btn-plan-open">
                <Text style={styles.secondaryText}>Écrire moi-même</Text>
              </Pressable>
            </>
          ) : (
            <>
              {problem ? <Text style={styles.problem} accessibilityRole="alert">{problem}</Text> : null}
              <Pressable
                style={[styles.primary, (problem || busy) ? styles.off : null]}
                disabled={Boolean(problem || busy)}
                onPress={() => void validate()}
                accessibilityRole="button"
                testID="btn-plan-validate"
              >
                {busy === 'check' || busy === 'validate' ? <ActivityIndicator size="small" color={stitchColors.white} /> : <Text style={styles.primaryText}>Valider le plan</Text>}
              </Pressable>
              <Pressable style={[styles.textButton, busy ? styles.off : null]} disabled={Boolean(busy)} onPress={askAnother} accessibilityRole="button" testID="btn-plan-another">
                {busy === 'propose' ? <ActivityIndicator size="small" color={stitchColors.primary} /> : <RefreshCw size={15} color={stitchColors.primary} />}
                <Text style={styles.secondaryText}>{busy === 'propose' ? 'L’IA prépare un autre plan…' : 'Autre proposition'}</Text>
              </Pressable>
              <Text style={styles.free}>Gratuit : rien n’est débité avant que tu lances la rédaction.</Text>
            </>
          )}
        </View>
      </>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => void close()}>
      <SafeAreaView style={styles.screen}>
        <View style={styles.header}>
          {iconButton(ArrowLeft, 'Fermer le plan', () => void close())}
          <View style={styles.flex}>
            <Text style={styles.headerTitle} numberOfLines={1}>Plan de ton {what}</Text>
            {plan ? (
              saveState === 'error' ? (
                <Pressable onPress={() => void flush()} accessibilityRole="button"><Text style={styles.saveError}>Non enregistré. Réessayer</Text></Pressable>
              ) : (
                <Text style={styles.saved}>{saveState === 'saving' ? 'Enregistrement…' : 'Enregistré'}</Text>
              )
            ) : null}
          </View>
          {plan ? (
            <Pressable style={styles.share} disabled={Boolean(busy)} onPress={() => void share()} accessibilityRole="button" accessibilityLabel="Partager le plan en PDF" testID="btn-plan-share">
              {busy === 'share' ? <ActivityIndicator size="small" color={stitchColors.primary} /> : <Share2 size={16} color={stitchColors.primary} />}
              <Text style={styles.shareText}>PDF</Text>
            </Pressable>
          ) : null}
        </View>
        <KeyboardSafeView style={styles.flex}>{body()}</KeyboardSafeView>
        <MissingMaterialSheet
          visible={questions}
          documentId={documentId}
          parts={parts}
          busy={busy === 'validate'}
          onChange={show}
          onContinue={() => void finish()}
          onClose={() => setQuestions(false)}
        />
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: stitchColors.background },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 56, backgroundColor: stitchColors.surface, borderBottomWidth: 1, borderBottomColor: stitchColors.glassBorder },
  headerTitle: { fontSize: 17, fontWeight: '800', color: stitchColors.ink },
  saved: { fontSize: 12, color: stitchColors.inkMuted },
  saveError: { fontSize: 12, fontWeight: '700', color: stitchColors.onErrorContainer },
  share: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12 },
  shareText: { fontSize: 14, fontWeight: '700', color: stitchColors.primary },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 },
  content: { padding: 14, paddingBottom: 28, gap: 10 },
  lead: { fontSize: 18, fontWeight: '800', color: stitchColors.ink },
  muted: { fontSize: 13, lineHeight: 19, color: stitchColors.inkMuted },
  summary: { paddingHorizontal: 2, paddingBottom: 2 },
  summaryPages: { fontSize: 24, fontWeight: '800', color: stitchColors.ink },
  card: { backgroundColor: stitchColors.surface, borderRadius: stitchRadius.lg, borderWidth: 1, borderColor: stitchColors.glassBorder, padding: 12, gap: 4 },
  cardHeading: { fontSize: 13, fontWeight: '700', color: stitchColors.inkMuted },
  sideRow: { flexDirection: 'row', alignItems: 'center', minHeight: 40 },
  sideText: { flex: 1, fontSize: 14, color: stitchColors.inkSoft },
  bodyRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  bodyTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: stitchColors.ink },
  chapterTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chapterNumber: { fontSize: 13, fontWeight: '700', color: stitchColors.primary },
  written: { fontSize: 12, fontWeight: '700', color: stitchColors.mentheInk, backgroundColor: stitchColors.emeraldBg, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: 'hidden' },
  chapterPages: { fontSize: 13, fontWeight: '700', color: stitchColors.inkSoft },
  chapterTitle: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: stitchColors.ink },
  tools: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  icon: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.35 },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  stepperText: { minWidth: 48, textAlign: 'center', fontSize: 14, fontWeight: '700', color: stitchColors.ink },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 6, borderTopWidth: 1, borderTopColor: stitchColors.outlineVariant },
  subNumber: { fontSize: 13, fontWeight: '700', color: stitchColors.inkMuted, minWidth: 26 },
  subTitle: { flex: 1, fontSize: 14, lineHeight: 20, color: stitchColors.ink },
  subPages: { fontSize: 13, color: stitchColors.inkMuted },
  editBox: { borderRadius: stitchRadius.DEFAULT, backgroundColor: stitchColors.siennaBg, padding: 8 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  input: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: stitchColors.outline, borderRadius: 10, paddingHorizontal: 10, fontSize: 15, color: stitchColors.ink, backgroundColor: stitchColors.white },
  addLine: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  addLineText: { fontSize: 14, fontWeight: '700', color: stitchColors.primary },
  addChapter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, borderRadius: stitchRadius.lg, borderWidth: 1, borderColor: stitchColors.primary, backgroundColor: stitchColors.surface },
  footer: { padding: 14, gap: 6, backgroundColor: stitchColors.surface, borderTopWidth: 1, borderTopColor: stitchColors.glassBorder },
  problem: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: stitchColors.onErrorContainer },
  primary: { minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, backgroundColor: stitchColors.primary },
  offers: { maxHeight: 216 },
  offer: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, borderTopWidth: 1, borderTopColor: stitchColors.glassBorder },
  offerText: { flex: 1 },
  offerTitle: { fontSize: 14, fontWeight: '700', color: stitchColors.ink },
  offerAction: { fontSize: 14, fontWeight: '800', color: stitchColors.primary },
  primaryText: { fontSize: 15, fontWeight: '800', color: stitchColors.white, textAlign: 'center' },
  secondary: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, borderWidth: 1, borderColor: stitchColors.primary },
  secondaryText: { fontSize: 14, fontWeight: '700', color: stitchColors.primary, textAlign: 'center' },
  textButton: { flexDirection: 'row', gap: 8, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  free: { fontSize: 12, color: stitchColors.inkMuted, textAlign: 'center' },
  doneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 4 },
  doneText: { flex: 1, fontSize: 14, fontWeight: '700', color: stitchColors.mentheInk },
});
