import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { BookOpen, CheckCircle2, Clock, RotateCcw, Sparkles, XCircle } from 'lucide-react-native';

import { FormattedMarkdown } from '../../components/FormattedMarkdown';
import type { CampusDocument } from '../../types';
import { stitchColors } from '../../theme/stitch';
import { PassRequiredError } from './pdfAssistant';
import { scanMyCourse, type CourseScanProgress } from './coursesApi';
import {
  fetchPdfStudyStatus,
  generatePdfStudy,
  PdfStudyError,
  type StudyKind,
  type StudyProgress,
  type StudyQuizQuestion,
  type StudyStatus,
} from './pdfStudy';

type QuizRun = { number: number; questions: StudyQuizQuestion[]; answers: Record<number, number> };

type StudyState = {
  summary?: string;
  plan?: string[];
  quiz?: QuizRun;
  /** Every question already asked on this PDF, so a new quiz asks something else. */
  asked: string[];
};

// Kept while the app runs: switching tab or closing the reader does not lose a quiz in progress.
const studyCache = new Map<string, StudyState>();
const cacheKeyOf = (doc: CampusDocument) => (doc.courseId ? `course:${doc.courseId}` : `doc:${doc.id}`);
const readState = (doc: CampusDocument): StudyState => studyCache.get(cacheKeyOf(doc)) ?? { asked: [] };

type Props = {
  document: CampusDocument;
  kind: StudyKind;
  /** Free AI actions left today, or 'pass' when a Revision Pass is active. */
  onAllowance?: (value: number | 'pass') => void;
  onPassRequired?: (message: string) => void;
  /** Jumps the PDF reader directly to the page cited by a quiz question. */
  onJumpToPage?: (page: number) => void;
};

const KIND_LABEL: Record<StudyKind, { cta: string; loading: string; intro: string }> = {
  summary: {
    cta: 'Générer le résumé',
    loading: 'L’IA lit tout le cours et rédige le résumé…',
    intro: 'L’IA lit l’ensemble du PDF et en tire les notions clés à retenir.',
  },
  plan: {
    cta: 'Générer le plan de révision',
    loading: 'L’IA prépare ton plan de révision…',
    intro: 'Un parcours étape par étape, construit à partir du contenu complet du cours.',
  },
  quiz: {
    cta: 'Générer un quiz',
    loading: 'L’IA prépare tes questions sur tout le cours…',
    intro: 'Un QCM de 8 questions réparties sur tout le cours, corrigé avec la page correspondante.',
  },
};

export function PdfStudyPanel({ document, kind, onAllowance, onPassRequired, onJumpToPage }: Props) {
  const docKey = cacheKeyOf(document);
  const [state, setState] = useState<StudyState>(() => readState(document));
  const [status, setStatus] = useState<StudyStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<StudyProgress | null>(null);
  const [scanning, setScanning] = useState<CourseScanProgress | null | false>(false);
  const [error, setError] = useState<{ message: string; retryable: boolean } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState(readState(document));
    setStatus(null);
    setProgress(null);
    setError(null);

    const target = document.courseId ? { courseId: document.courseId } : { documentId: document.id };
    fetchPdfStudyStatus(target).then((fetched) => {
      if (cancelled || !fetched) return;
      setStatus(fetched);
      if (fetched.summary || fetched.plan?.length) {
        const current = readState(document);
        const merged: StudyState = {
          ...current,
          ...(fetched.summary && !current.summary ? { summary: fetched.summary } : {}),
          ...(fetched.plan?.length && !current.plan?.length ? { plan: fetched.plan } : {}),
        };
        studyCache.set(docKey, merged);
        setState(merged);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [docKey, document.courseId, document.id]);

  const update = (next: StudyState) => {
    studyCache.set(docKey, next);
    setState(next);
  };

  // A long catalogue course must not show an outdated partial aiSummary from the sheet.
  const canUseSheetFallback = !document.courseId && status !== null && !status.long;
  const summary = state.summary || (canUseSheetFallback ? document.aiSummary : '') || '';
  const plan = state.plan?.length ? state.plan : canUseSheetFallback ? (document.studyPlan ?? []) : [];

  const generate = async () => {
    if (loading) return;
    setLoading(true);
    setProgress(null);
    setError(null);
    try {
      const result = await generatePdfStudy({
        ...(document.courseId ? { courseId: document.courseId } : { documentId: document.id }),
        kind,
        avoid: state.asked,
        onProgress: (nextProgress) => setProgress(nextProgress),
      });
      if (typeof result.freeActionsLeft === 'number' || result.passActive) {
        onAllowance?.(result.passActive ? 'pass' : (result.freeActionsLeft as number));
      }
      const current = readState(document);
      if (kind === 'summary' && result.summary) update({ ...current, summary: result.summary });
      else if (kind === 'plan' && result.plan?.length) update({ ...current, plan: result.plan });
      else if (kind === 'quiz' && result.quiz?.length) {
        update({
          ...current,
          quiz: { number: (current.quiz?.number ?? 0) + 1, questions: result.quiz, answers: {} },
          asked: [...current.asked, ...result.quiz.map((q) => q.question)].slice(-40),
        });
      } else {
        setError({ message: "L'IA n'a pas pu préparer ce contenu. Réessaie dans un instant.", retryable: true });
      }
    } catch (err) {
      if (err instanceof PassRequiredError) {
        onAllowance?.(0);
        onPassRequired?.(err.message);
      }
      setError({
        message: err instanceof Error ? err.message : "L'IA n'a pas pu préparer ce contenu.",
        retryable: err instanceof PdfStudyError ? err.retryable : !(err instanceof PassRequiredError),
      });
    } finally {
      setLoading(false);
      setProgress(null);
    }
  };

  const runCourseScan = async () => {
    if (!document.courseId || scanning !== false) return;
    setError(null);
    setScanning(null);
    try {
      await scanMyCourse(document.courseId, (nextProgress) => setScanning(nextProgress));
      const refreshed = await fetchPdfStudyStatus({ courseId: document.courseId });
      if (refreshed) setStatus(refreshed);
    } catch (err) {
      if (err instanceof PassRequiredError) {
        onPassRequired?.(err.message);
      } else {
        setError({
          message: err instanceof Error ? err.message : 'Lecture du scan impossible.',
          retryable: true,
        });
      }
    } finally {
      setScanning(false);
    }
  };

  const generateButton = (label = KIND_LABEL[kind].cta, secondary = false) => (
    <Pressable
      style={[styles.button, secondary && styles.buttonSecondary, loading && styles.buttonDisabled]}
      onPress={() => void generate()}
      disabled={loading}
      accessibilityRole="button"
    >
      {loading ? (
        <ActivityIndicator size="small" color={secondary ? stitchColors.sienna : stitchColors.white} />
      ) : (
        <Sparkles size={16} color={secondary ? stitchColors.sienna : stitchColors.white} />
      )}
      <Text style={[styles.buttonText, secondary && styles.buttonTextSecondary]}>
        {loading ? 'Préparation en cours…' : label}
      </Text>
    </Pressable>
  );

  const loadingNotice = loading ? (
    <View style={styles.waitBox}>
      <ActivityIndicator size="small" color={stitchColors.sienna} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.waitTitle}>
          {progress
            ? `Lecture du cours : partie ${progress.done} sur ${progress.total}…`
            : KIND_LABEL[kind].loading}
        </Text>
        {status?.long ? (
          <Text style={styles.meta}>
            Ce cours est long ({status.pageCount || document.pageCount} pages) : l’IA le lit par parties pour ne rien rater. Une seule demande IA est comptée.
          </Text>
        ) : null}
      </View>
    </View>
  ) : null;

  const errorNotice = error ? (
    <View style={styles.errorBox}>
      <Text style={styles.error}>{error.message}</Text>
      {error.retryable ? (
        <Pressable style={styles.retryBtn} onPress={() => void generate()} accessibilityRole="button">
          <RotateCcw size={14} color={stitchColors.sienna} />
          <Text style={styles.retryText}>Réessayer</Text>
        </Pressable>
      ) : null}
    </View>
  ) : null;

  const emptyState = (
    <View style={styles.card}>
      <Text style={styles.body}>{KIND_LABEL[kind].intro}</Text>
      {status?.long ? (
        <View style={styles.longBanner}>
          <Clock size={15} color={stitchColors.sienna} />
          <Text style={styles.longBannerText}>
            Cours long ({status.pageCount || document.pageCount} pages) : la préparation prend plus de temps, mais ne compte que pour 1 seule demande IA.
          </Text>
        </View>
      ) : null}
      {status?.problem ? (
        <View style={styles.errorBox}>
          <Text style={styles.error}>{status.problem}</Text>
          {status.state === 'scan' && status.canScanWithPass && document.courseId ? (
            <Pressable
              style={[styles.button, scanning !== false && styles.buttonDisabled]}
              onPress={() => void runCourseScan()}
              disabled={scanning !== false}
              accessibilityRole="button"
            >
              {scanning !== false ? (
                <ActivityIndicator size="small" color={stitchColors.white} />
              ) : (
                <Sparkles size={16} color={stitchColors.white} />
              )}
              <Text style={styles.buttonText}>
                {scanning !== false
                  ? scanning
                    ? `Lecture du scan… ${scanning.done}/${scanning.total}`
                    : 'Lecture du scan…'
                  : 'Lire ce scan avec l’IA (Pass Révision)'}
              </Text>
            </Pressable>
          ) : status.state !== 'scan' ? (
            <Pressable style={styles.retryBtn} onPress={() => void generate()} accessibilityRole="button">
              <RotateCcw size={14} color={stitchColors.sienna} />
              <Text style={styles.retryText}>Réessayer</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <>
          <Text style={styles.meta}>
            Compte pour 1 demande IA (5 gratuites par jour, 40 par jour avec le Pass Révision).
          </Text>
          {generateButton()}
        </>
      )}
      {loadingNotice}
      {errorNotice}
    </View>
  );

  if (kind === 'summary') {
    if (!summary) return emptyState;
    return (
      <View style={styles.card}>
        <FormattedMarkdown content={summary} baseTextColor={stitchColors.ink} isDark={false} />
      </View>
    );
  }

  if (kind === 'plan') {
    if (!plan.length) return emptyState;
    return (
      <View style={styles.list}>
        {plan.map((step, index) => (
          <View key={`plan-${index}`} style={styles.planRow}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{index + 1}</Text>
            </View>
            <View style={[styles.card, styles.planCard]}>
              <Text style={styles.body}>{step}</Text>
            </View>
          </View>
        ))}
      </View>
    );
  }

  const run = state.quiz;
  if (!run) return emptyState;

  const answeredCount = Object.keys(run.answers).length;
  const finished = answeredCount === run.questions.length;
  const score = run.questions.reduce((sum, q, i) => sum + (run.answers[i] === q.correctIndex ? 1 : 0), 0);

  const choose = (questionIndex: number, optionIndex: number) => {
    if (run.answers[questionIndex] !== undefined) return;
    update({ ...state, quiz: { ...run, answers: { ...run.answers, [questionIndex]: optionIndex } } });
  };

  return (
    <View style={styles.list}>
      <View style={styles.quizHeader}>
        <Text style={styles.quizTitle}>Quiz n°{run.number}</Text>
        <Text style={styles.meta}>
          {answeredCount}/{run.questions.length} répondues
        </Text>
      </View>

      {run.questions.map((q, qi) => {
        const picked = run.answers[qi];
        const answered = picked !== undefined;
        return (
          <View key={`${run.number}-${qi}`} style={styles.card}>
            <View style={styles.questionHeaderRow}>
              <Text style={[styles.question, { flex: 1 }]}>
                {qi + 1}. {q.question}
              </Text>
              {q.page ? (
                <Pressable
                  style={styles.pagePill}
                  onPress={() => onJumpToPage?.(q.page as number)}
                  disabled={!onJumpToPage}
                  accessibilityRole="button"
                  accessibilityLabel={`Aller à la page ${q.page}`}
                >
                  <BookOpen size={11} color={stitchColors.sienna} />
                  <Text style={styles.pagePillText}>p. {q.page}</Text>
                </Pressable>
              ) : null}
            </View>
            {q.options.map((option, oi) => {
              const isCorrect = oi === q.correctIndex;
              const isPicked = oi === picked;
              return (
                <Pressable
                  key={oi}
                  onPress={() => choose(qi, oi)}
                  disabled={answered}
                  style={[
                    styles.option,
                    answered && isCorrect && styles.optionCorrect,
                    answered && isPicked && !isCorrect && styles.optionWrong,
                  ]}
                  accessibilityRole="button"
                >
                  <Text style={styles.optionLetter}>{String.fromCharCode(65 + oi)}</Text>
                  <Text style={styles.optionText}>{option}</Text>
                  {answered && isCorrect ? <CheckCircle2 size={16} color={stitchColors.emeraldDeep} /> : null}
                  {answered && isPicked && !isCorrect ? <XCircle size={16} color={stitchColors.error} /> : null}
                </Pressable>
              );
            })}
            {answered && q.explanation ? <Text style={styles.explanation}>{q.explanation}</Text> : null}
          </View>
        );
      })}

      {finished ? (
        <View style={[styles.card, styles.scoreCard]}>
          <Text style={styles.score}>
            Score : {score}/{run.questions.length}
          </Text>
          <Text style={styles.body}>
            {score === run.questions.length
              ? 'Parfait ! Passe à un nouveau quiz pour aller plus loin.'
              : score >= run.questions.length / 2
                ? 'Bien joué. Un nouveau quiz t’aidera à consolider.'
                : 'Relis les explications, puis retente avec un nouveau quiz.'}
          </Text>
          {generateButton('Générer un nouveau quiz')}
          <Pressable
            style={[styles.button, styles.buttonSecondary]}
            onPress={() => update({ ...state, quiz: { ...run, answers: {} } })}
            accessibilityRole="button"
          >
            <RotateCcw size={16} color={stitchColors.sienna} />
            <Text style={[styles.buttonText, styles.buttonTextSecondary]}>Refaire ce quiz</Text>
          </Pressable>
          {loadingNotice}
          {errorNotice}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10 },
  card: {
    backgroundColor: stitchColors.paper,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  body: { fontSize: 14, lineHeight: 21, color: stitchColors.ink },
  meta: { fontSize: 12, color: stitchColors.inkMuted, lineHeight: 17 },
  longBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: stitchColors.siennaBg,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
    borderRadius: 10,
    padding: 10,
  },
  longBannerText: { flex: 1, fontSize: 12.5, lineHeight: 18, color: stitchColors.ink, fontWeight: '500' },
  waitBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: stitchColors.paperDeep,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
    borderRadius: 10,
    padding: 10,
  },
  waitTitle: { fontSize: 13, fontWeight: '600', color: stitchColors.ink },
  errorBox: {
    backgroundColor: stitchColors.errorBg,
    borderRadius: 10,
    padding: 12,
    gap: 8,
  },
  error: { fontSize: 13, color: stitchColors.ink, lineHeight: 18 },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: stitchColors.paper,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
  },
  retryText: { fontSize: 12.5, fontWeight: '700', color: stitchColors.sienna },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: stitchColors.sienna,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  buttonSecondary: { backgroundColor: stitchColors.siennaBg },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: stitchColors.white, fontWeight: '700', fontSize: 14 },
  buttonTextSecondary: { color: stitchColors.sienna },
  planRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  planCard: { flex: 1 },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: stitchColors.siennaBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  badgeText: { color: stitchColors.sienna, fontWeight: '700', fontSize: 12 },
  quizHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  quizTitle: { fontSize: 15, fontWeight: '700', color: stitchColors.ink },
  questionHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  question: { fontSize: 14, fontWeight: '600', color: stitchColors.ink, lineHeight: 20 },
  pagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: stitchColors.siennaBg,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pagePillText: { fontSize: 11.5, fontWeight: '700', color: stitchColors.sienna },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    backgroundColor: stitchColors.paperDeep,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  optionCorrect: { borderColor: stitchColors.emerald, backgroundColor: stitchColors.emeraldBg },
  optionWrong: { borderColor: stitchColors.error, backgroundColor: stitchColors.errorBg },
  optionLetter: { fontWeight: '700', color: stitchColors.sienna, width: 16 },
  optionText: { flex: 1, fontSize: 13, color: stitchColors.ink, lineHeight: 18 },
  explanation: { fontSize: 13, color: stitchColors.inkSoft, lineHeight: 19, fontStyle: 'italic' },
  scoreCard: { borderColor: stitchColors.siennaSoft },
  score: { fontSize: 18, fontWeight: '800', color: stitchColors.sienna },
});
