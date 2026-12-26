import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  BookOpen,
  Calendar,
  ExternalLink,
  FileText,
  HelpCircle,
  MessageSquare,
  RotateCcw,
  Send,
  Sparkles,
} from 'lucide-react-native';
import { WebView } from 'react-native-webview';
import { authWebBaseUrl, mobileApiBaseUrl } from '../auth/betterAuth';
import { createSignedPdfUrl, recordPdfAnalyticsEvent } from './pdfApi';
import { getCourseFileUrl } from './coursesApi';
import {
  askPdfAssistant,
  extractCitedPages,
  PassRequiredError,
  PdfAssistantError,
  type PdfAssistantMessage,
  type PdfZone,
} from './pdfAssistant';
import { ZoneQuestionSheet } from './ZoneQuestionSheet';
import { KeyboardSafeView } from '../../ui/KeyboardSafeView';
import { PdfStudyPanel } from './PdfStudyPanel';
import { OffersModal } from '../wallet/OffersModal';
import { loadPdfChatHistory, savePdfChatHistory, clearPdfChatHistory } from './chatHistoryStorage';
import { FormattedMarkdown } from '../../components/FormattedMarkdown';
import type { CampusDocument } from '../../types';
import { stitchColors } from '../../theme/stitch';
import { AppAlert } from '../../ui/AppAlert';
import { IdentityWatermark } from '../security/IdentityWatermark';

type ReaderTool = 'pdf' | 'summary' | 'plan' | 'quiz' | 'assistant';

const viewerBaseUrl = () => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return authWebBaseUrl || mobileApiBaseUrl;
};

const trustedViewerOrigins = (): Set<string> => {
  const origins = new Set<string>();
  for (const candidate of [viewerBaseUrl(), mobileApiBaseUrl, authWebBaseUrl]) {
    try {
      if (candidate) origins.add(new URL(candidate).origin);
    } catch {
      // ignore invalid URL
    }
  }
  return origins;
};

type ViewerMessage =
  | { type: 'zone'; page: number; image: string }
  | { type: 'page'; page: number; totalPages?: number };

// Parses messages posted by pdf-viewer.html (zone capture + active page indicator).
const readViewerMessage = (data: unknown): ViewerMessage | null => {
  let value = data;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object') return null;
  const raw = value as { type?: unknown; page?: unknown; image?: unknown; totalPages?: unknown };
  if (raw.type === 'zone') {
    if (typeof raw.page !== 'number' || !Number.isInteger(raw.page) || raw.page < 1) return null;
    if (typeof raw.image !== 'string' || !/^data:image\/(jpeg|png);base64,/.test(raw.image)) return null;
    return { type: 'zone', page: raw.page, image: raw.image };
  }
  if (raw.type === 'page') {
    if (typeof raw.page !== 'number' || !Number.isInteger(raw.page) || raw.page < 1) return null;
    const totalPages = typeof raw.totalPages === 'number' && Number.isInteger(raw.totalPages) ? raw.totalPages : undefined;
    return { type: 'page', page: raw.page, totalPages };
  }
  return null;
};

interface SimplePdfReaderModalProps {
  document: CampusDocument | null;
  accessToken?: string;
  onClose: () => void;
}

export function SimplePdfReaderModal({ document, accessToken, onClose }: SimplePdfReaderModalProps) {
  const [activeTool, setActiveTool] = useState<ReaderTool>('pdf');
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const webViewRef = useRef<WebView | null>(null);

  // AI Chat state
  const [assistantMessages, setAssistantMessages] = useState<PdfAssistantMessage[]>([]);
  const [assistantInput, setAssistantInput] = useState('');
  const [zone, setZone] = useState<PdfZone | null>(null);
  const [assistantLoading, setAssistantLoading] = useState(false);
  // Free AI actions left today (null until the first answer), or 'pass' when a Revision Pass is active.
  const [aiAllowance, setAiAllowance] = useState<number | 'pass' | null>(null);
  const [passOffer, setPassOffer] = useState<string | null>(null);

  const buildViewerUrl = (pdfUrl: string, page?: number | null) => {
    const base = viewerBaseUrl();
    const params = new URLSearchParams({
      url: pdfUrl,
      id: document?.id || '',
      pages: document?.pageCount ? String(document.pageCount) : '',
      title: document?.title || '',
      api: mobileApiBaseUrl,
    });
    if (page && page >= 1) params.set('page', String(page));
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
      params.set('parent', window.location.origin);
    }
    return `${base}/pdf-viewer.html?${params.toString()}`;
  };

  const handleOpenExternal = () => {
    if (!url) return;
    if (url.includes('cloudinary.com')) {
      void Linking.openURL(buildViewerUrl(url, currentPage));
    } else {
      void Linking.openURL(url);
    }
  };

  const sendGoToPage = useCallback((page: number) => {
    if (Platform.OS === 'web') {
      const targetWindow = iframeRef.current?.contentWindow;
      if (targetWindow) {
        try {
          targetWindow.postMessage({ type: 'goToPage', page }, viewerBaseUrl());
        } catch {
          // ignore if iframe not yet ready
        }
      }
    } else if (webViewRef.current) {
      webViewRef.current.injectJavaScript(`window.__campusGoToPage && window.__campusGoToPage(${page}); true;`);
    }
  }, []);

  const jumpToPage = useCallback(
    (page: number) => {
      if (!Number.isInteger(page) || page < 1) return;
      setCurrentPage(page);
      setActiveTool('pdf');
      // Viewer stays mounted while switching tabs; wait for layout then jump directly without reload.
      setTimeout(() => sendGoToPage(page), 80);
      setTimeout(() => sendGoToPage(page), 260);
    },
    [sendGoToPage],
  );

  useEffect(() => {
    if (!document) {
      setUrl('');
      setError('');
      setActiveTool('pdf');
      setAssistantMessages([]);
      setZone(null);
      setCurrentPage(1);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    setUrl(!document.courseId && document.filePath?.startsWith('http') ? document.filePath : '');
    setActiveTool('pdf');
    setZone(null);
    setCurrentPage(1);

    // Load persistent chat history for this document or private course
    loadPdfChatHistory(document.id).then((history) => {
      if (!cancelled && history && history.length > 0) {
        setAssistantMessages(history);
      } else if (!cancelled) {
        setAssistantMessages([]);
      }
    });

    if (document.courseId) {
      getCourseFileUrl(document.courseId)
        .then(({ url: signedUrl }) => {
          if (!cancelled && signedUrl) setUrl(signedUrl);
        })
        .catch((err) => {
          if (!cancelled) {
            setError(err instanceof Error ? err.message : 'Impossible d’ouvrir ce cours.');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      recordPdfAnalyticsEvent({
        eventType: 'reader_open',
        documentId: document.id,
        accessToken,
      });

      createSignedPdfUrl('documents', document.filePath, accessToken, 1800)
        .then((signedUrl) => {
          if (!cancelled && signedUrl) setUrl(signedUrl);
        })
        .catch((err) => {
          if (!cancelled) {
            if (document.filePath?.startsWith('http')) {
              setUrl(document.filePath);
              return;
            }
            const raw = err instanceof Error ? err.message : String(err);
            if (raw.includes('Object not found') || raw.includes('404')) {
              setError(
                "Le fichier PDF physique est en cours de traitement sur le serveur. Explore le Résumé, le Plan de révision, le Quiz interactif et discute avec l'IA ci-dessus !",
              );
            } else if (raw.includes('Invalid compact JWS') || raw.includes('403')) {
              setError('Accès sécurisé au document en cours de renouvellement.');
            } else {
              setError(raw);
            }
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [document, accessToken]);

  const openZone = useCallback(
    (next: PdfZone | null) => {
      if (!next || !document) return;
      setZone(next);
      if (!document.courseId) {
        recordPdfAnalyticsEvent({
          eventType: 'assistant_question',
          documentId: document.id,
          accessToken,
          metadata: { zone: true, page: next.page },
        });
      }
    },
    [document, accessToken],
  );

  const handleViewerMessage = useCallback(
    (rawData: unknown) => {
      const msg = readViewerMessage(rawData);
      if (!msg) return;
      if (msg.type === 'zone') openZone({ page: msg.page, image: msg.image });
      else if (msg.type === 'page') setCurrentPage(msg.page);
    },
    [openZone],
  );

  // Web: the viewer iframe posts the circled zone and active page to this window.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !document) return;
    const allowed = trustedViewerOrigins();
    const onMessage = (event: MessageEvent) => {
      if (!allowed.has(event.origin)) return;
      handleViewerMessage(event.data);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [document, handleViewerMessage]);

  const handleClearChat = () => {
    if (!document || assistantMessages.length === 0) return;
    AppAlert.alert(
      'Nouvelle discussion',
      'Veux-tu réinitialiser cette discussion et effacer l’historique des messages pour ce document ?',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Réinitialiser',
          style: 'destructive',
          onPress: () => {
            void clearPdfChatHistory(document.id);
            setAssistantMessages([]);
          },
        },
      ],
    );
  };

  const handleAskAssistant = async (questionText: string, retryMessageId?: string) => {
    const cleanQuestion = questionText.trim();
    if (!cleanQuestion || !document || assistantLoading) return;

    const baseMessages = retryMessageId
      ? assistantMessages.filter((m) => m.id !== retryMessageId)
      : assistantMessages;
    const nextMessages: PdfAssistantMessage[] = retryMessageId
      ? baseMessages
      : [
          ...baseMessages,
          {
            id: `user-${Date.now()}`,
            role: 'user',
            content: cleanQuestion,
          },
        ];

    setAssistantMessages(nextMessages);
    if (!retryMessageId) setAssistantInput('');
    setAssistantLoading(true);
    void savePdfChatHistory(document.id, nextMessages);

    if (!document.courseId) {
      recordPdfAnalyticsEvent({
        eventType: 'assistant_question',
        documentId: document.id,
        accessToken,
        metadata: {
          questionLength: cleanQuestion.length,
          page: currentPage,
        },
      });
    }

    try {
      const { answer, outside, pages, freeActionsLeft, passActive } = await askPdfAssistant({
        document,
        question: cleanQuestion,
        messages: nextMessages,
        page: currentPage,
      });
      setAiAllowance(passActive ? 'pass' : freeActionsLeft);
      const assistantMsg: PdfAssistantMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: answer,
        pages,
        outside,
      };
      const updated = [...nextMessages, assistantMsg];
      setAssistantMessages(updated);
      void savePdfChatHistory(document.id, updated);
    } catch (err) {
      if (err instanceof PassRequiredError) {
        setAiAllowance(0);
        setPassOffer(err.message);
      }
      const msg =
        err instanceof Error
          ? err.message
          : 'Je ne peux pas joindre le serveur IA actuellement. Réessaie dans un instant.';
      const retryable = err instanceof PdfAssistantError ? err.retryable : !(err instanceof PassRequiredError);
      const errorMsg: PdfAssistantMessage = {
        id: `assistant-${Date.now()}`,
        role: 'assistant',
        content: msg,
        errorQuestion: cleanQuestion,
        retryable,
      };
      const updated = [...nextMessages, errorMsg];
      setAssistantMessages(updated);
      void savePdfChatHistory(document.id, updated);
    } finally {
      setAssistantLoading(false);
    }
  };

  const handleZoneContinue = (zoneMessages: PdfAssistantMessage[]) => {
    if (!document) return;
    const updated = [...assistantMessages, ...zoneMessages];
    setAssistantMessages(updated);
    void savePdfChatHistory(document.id, updated);
    setZone(null);
    setActiveTool('assistant');
  };

  if (!document) return null;

  const viewerSrc = url ? buildViewerUrl(url) : '';

  return (
    <Modal animationType="slide" visible={Boolean(document)} onRequestClose={onClose}>
      <View style={styles.screen}>
        {/* Top Header */}
        <View style={styles.topBar}>
          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>Fermer</Text>
          </Pressable>
          <View style={styles.headerTitles}>
            <Text style={styles.title} numberOfLines={1}>
              {document.title}
            </Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {document.courseId
                ? `Mes cours • Page ${currentPage}${document.pageCount ? ` / ${document.pageCount}` : ''}`
                : `${document.subject} • ${document.level} • p. ${currentPage}`}
            </Text>
          </View>
          {url ? (
            <Pressable style={styles.openExternalBtn} onPress={handleOpenExternal}>
              <ExternalLink size={16} color={stitchColors.sienna} />
            </Pressable>
          ) : null}
        </View>

        {/* 5-Tool Tab Segment Strip */}
        <View style={styles.toolSegment}>
          {(['pdf', 'summary', 'plan', 'quiz', 'assistant'] as const).map((tool) => {
            const active = activeTool === tool;
            const iconColor = active ? stitchColors.sienna : stitchColors.inkMuted;
            const label =
              tool === 'pdf'
                ? 'PDF'
                : tool === 'summary'
                  ? 'Résumé'
                  : tool === 'plan'
                    ? 'Plan'
                    : tool === 'quiz'
                      ? 'Quiz'
                      : 'Chat IA';
            const IconComponent =
              tool === 'pdf'
                ? FileText
                : tool === 'summary'
                  ? Sparkles
                  : tool === 'plan'
                    ? Calendar
                    : tool === 'quiz'
                      ? HelpCircle
                      : MessageSquare;
            return (
              <Pressable
                key={tool}
                style={[styles.toolSegmentButton, active && styles.toolSegmentButtonActive]}
                onPress={() => setActiveTool(tool)}
              >
                <IconComponent size={15} color={iconColor} style={{ marginBottom: 2 }} />
                <Text style={[styles.toolSegmentText, active && styles.toolSegmentTextActive]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Body Viewport */}
        <View style={styles.body}>
          {/* ── TAB 1: PDF (kept mounted so jumping to a cited page is instant) ── */}
          <View style={[styles.tabContainer, activeTool !== 'pdf' && styles.hiddenTab]}>
            {loading ? (
              <View style={styles.centered}>
                <ActivityIndicator color={stitchColors.sienna} size="large" />
                <Text style={styles.bodyText}>Ouverture sécurisée du PDF...</Text>
              </View>
            ) : error ? (
              <ScrollView contentContainerStyle={styles.unavailableContainer} showsVerticalScrollIndicator={false}>
                <View style={styles.statusCard}>
                  <View style={styles.statusIconWrap}>
                    <BookOpen size={28} color={stitchColors.sienna} />
                  </View>
                  <Text style={styles.errorTitle}>Espace d'apprentissage actif</Text>
                  <Text style={styles.statusDescription}>{error}</Text>

                  <View style={styles.metaPillsRow}>
                    <View style={styles.metaPill}>
                      <Text style={styles.metaPillText}>{document.pageCount} Pages</Text>
                    </View>
                    <View style={styles.metaPill}>
                      <Text style={styles.metaPillText}>{document.level}</Text>
                    </View>
                    {document.teacher ? (
                      <View style={styles.metaPill}>
                        <Text style={styles.metaPillText}>Prof. {document.teacher}</Text>
                      </View>
                    ) : null}
                  </View>

                  <Text style={styles.quickActionsTitle}>Outils pédagogiques disponibles :</Text>
                  <View style={styles.quickActionsGrid}>
                    <Pressable style={styles.actionCard} onPress={() => setActiveTool('summary')}>
                      <Sparkles size={20} color={stitchColors.sienna} />
                      <Text style={styles.actionCardTitle}>Résumé IA</Text>
                      <Text style={styles.actionCardSub}>Synthèse des notions clés</Text>
                    </Pressable>

                    <Pressable style={styles.actionCard} onPress={() => setActiveTool('plan')}>
                      <Calendar size={20} color={stitchColors.sienna} />
                      <Text style={styles.actionCardTitle}>Plan de révision</Text>
                      <Text style={styles.actionCardSub}>Parcours étape par étape</Text>
                    </Pressable>

                    <Pressable style={styles.actionCard} onPress={() => setActiveTool('quiz')}>
                      <HelpCircle size={20} color={stitchColors.sienna} />
                      <Text style={styles.actionCardTitle}>Quiz interactif</Text>
                      <Text style={styles.actionCardSub}>Auto-évaluation rapide</Text>
                    </Pressable>

                    <Pressable style={styles.actionCard} onPress={() => setActiveTool('assistant')}>
                      <MessageSquare size={20} color={stitchColors.sienna} />
                      <Text style={styles.actionCardTitle}>Tuteur IA</Text>
                      <Text style={styles.actionCardSub}>Pose tes questions</Text>
                    </Pressable>
                  </View>
                </View>
              </ScrollView>
            ) : url ? (
              <View style={{ flex: 1 }}>
                <View style={styles.pdfToolbar}>
                  <Text style={styles.pageIndicatorText}>
                    Page {currentPage}
                    {document.pageCount ? ` / ${document.pageCount}` : ''}
                  </Text>
                  <Pressable style={styles.pdfToolbarBtn} onPress={handleOpenExternal}>
                    <ExternalLink size={14} color={stitchColors.sienna} />
                    <Text style={styles.pdfToolbarBtnText}>Plein écran / Lecteur externe</Text>
                  </Pressable>
                </View>
                {Platform.OS === 'web' ? (
                  createElement('iframe', {
                    ref: iframeRef,
                    src: viewerSrc,
                    title: document.title,
                    style: { width: '100%', height: '100%', border: '0', backgroundColor: stitchColors.paper },
                  })
                ) : (
                  <WebView
                    ref={webViewRef}
                    source={{ uri: viewerSrc }}
                    style={styles.webview}
                    startInLoadingState
                    renderLoading={() => (
                      <View style={styles.centered}>
                        <ActivityIndicator color={stitchColors.sienna} size="large" />
                        <Text style={styles.bodyText}>Affichage du cours...</Text>
                      </View>
                    )}
                    onMessage={(event) => handleViewerMessage(event.nativeEvent.data)}
                    javaScriptEnabled
                    domStorageEnabled
                    sharedCookiesEnabled
                    thirdPartyCookiesEnabled
                    scalesPageToFit={Platform.OS === 'android' ? false : true}
                    androidLayerType="hardware"
                    bounces={false}
                  />
                )}
              </View>
            ) : null}
          </View>

          {/* ── TAB 2: RÉSUMÉ IA ── */}
          {activeTool === 'summary' ? (
            <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              <View style={styles.sectionHeader}>
                <Sparkles size={20} color={stitchColors.sienna} />
                <Text style={styles.sectionHeading}>Résumé & Synthèse du cours</Text>
              </View>

              <PdfStudyPanel
                document={document}
                kind="summary"
                onAllowance={setAiAllowance}
                onPassRequired={setPassOffer}
                onJumpToPage={jumpToPage}
              />

              {document.description && document.description !== document.aiSummary ? (
                <View style={styles.cardStandard}>
                  <Text style={styles.cardStandardTitle}>Détails & Objectifs</Text>
                  <Text style={styles.bodyParagraph}>{document.description}</Text>
                </View>
              ) : null}

              <View style={styles.cardStandard}>
                <Text style={styles.cardStandardTitle}>Fiche technique du document</Text>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Matière :</Text>
                  <Text style={styles.infoValue}>{document.subject}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Niveau académique :</Text>
                  <Text style={styles.infoValue}>{document.level}</Text>
                </View>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Établissement :</Text>
                  <Text style={styles.infoValue}>{document.university}</Text>
                </View>
                {document.teacher ? (
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Enseignant :</Text>
                    <Text style={styles.infoValue}>{document.teacher}</Text>
                  </View>
                ) : null}
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Volume :</Text>
                  <Text style={styles.infoValue}>{document.pageCount} pages</Text>
                </View>
              </View>
            </ScrollView>
          ) : null}

          {/* ── TAB 3: PLAN DE RÉVISION ── */}
          {activeTool === 'plan' ? (
            <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              <View style={styles.sectionHeader}>
                <Calendar size={20} color={stitchColors.sienna} />
                <Text style={styles.sectionHeading}>Plan de révision recommandé</Text>
              </View>
              <Text style={styles.sectionSubtext}>
                Suis ce parcours méthodique pour maîtriser l'intégralité du cours avant les examens.
              </Text>

              <PdfStudyPanel
                document={document}
                kind="plan"
                onAllowance={setAiAllowance}
                onPassRequired={setPassOffer}
                onJumpToPage={jumpToPage}
              />
            </ScrollView>
          ) : null}

          {/* ── TAB 4: QUIZ INTERACTIF ── */}
          {activeTool === 'quiz' ? (
            <ScrollView style={styles.scrollArea} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              <View style={styles.sectionHeader}>
                <HelpCircle size={20} color={stitchColors.sienna} />
                <Text style={styles.sectionHeading}>Quiz d'auto-évaluation</Text>
              </View>
              <Text style={styles.sectionSubtext}>
                Réponds aux questions, touche une page citée pour vérifier dans le PDF, puis enchaîne avec un nouveau quiz.
              </Text>

              <PdfStudyPanel
                document={document}
                kind="quiz"
                onAllowance={setAiAllowance}
                onPassRequired={setPassOffer}
                onJumpToPage={jumpToPage}
              />
            </ScrollView>
          ) : null}

          {/* ── TAB 5: CHAT IA ASSISTANT ── */}
          {activeTool === 'assistant' ? (
            <KeyboardSafeView style={styles.chatContainer}>
              <View style={styles.chatHeader}>
                <View style={styles.chatAvatar}>
                  <Sparkles size={18} color={stitchColors.sienna} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.chatHeaderTitle}>Tuteur IA — Campus 360</Text>
                  <Text style={styles.chatHeaderSub}>
                    Répond à partir du texte réel du cours et cite la page (page ouverte : p. {currentPage}).
                  </Text>
                </View>
                {assistantMessages.length > 0 ? (
                  <Pressable
                    style={styles.resetChatButton}
                    onPress={handleClearChat}
                    accessibilityLabel="Réinitialiser la discussion"
                  >
                    <RotateCcw size={13} color={stitchColors.sienna} />
                    <Text style={styles.resetChatText}>Nouveau</Text>
                  </Pressable>
                ) : null}
              </View>

              <ScrollView
                style={styles.chatMessagesScroll}
                contentContainerStyle={styles.chatMessagesContent}
                showsVerticalScrollIndicator={false}
              >
                {assistantMessages.length === 0 ? (
                  <View style={styles.emptyChatPromptBox}>
                    <Text style={styles.emptyChatTitle}>Suggestions de questions :</Text>
                    {[
                      'Fais-moi un résumé synthétique des points clés',
                      'Explique les notions importantes de la page ouverte',
                      'Génère 3 questions d’examen typiques avec corrigé',
                    ].map((prompt) => (
                      <Pressable
                        key={prompt}
                        style={styles.quickPromptButton}
                        onPress={() => void handleAskAssistant(prompt)}
                      >
                        <Text style={styles.quickPromptText}>{prompt}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  assistantMessages.map((msg) => {
                    const citedPages =
                      msg.role === 'assistant' && !msg.errorQuestion
                        ? msg.pages?.length
                          ? msg.pages
                          : extractCitedPages(msg.content)
                        : [];
                    return (
                      <View
                        key={msg.id}
                        style={[
                          styles.messageRow,
                          msg.role === 'user' ? styles.messageRowUser : styles.messageRowAssistant,
                        ]}
                      >
                        <View
                          style={[
                            styles.messageBubble,
                            msg.role === 'user'
                              ? styles.messageBubbleUser
                              : msg.errorQuestion
                                ? styles.messageBubbleError
                                : styles.messageBubbleAssistant,
                          ]}
                        >
                          {msg.role === 'user' ? (
                            <>
                              {msg.zonePage ? <Text style={styles.zoneLabel}>Zone, page {msg.zonePage}</Text> : null}
                              <Text style={[styles.messageText, styles.messageTextUser]}>{msg.content}</Text>
                            </>
                          ) : (
                            <View style={{ gap: 8 }}>
                              <FormattedMarkdown content={msg.content} baseTextColor={stitchColors.ink} isDark={false} />
                              {citedPages.length > 0 ? (
                                <View style={styles.citedPagesRow}>
                                  {citedPages.map((pageNum) => (
                                    <Pressable
                                      key={pageNum}
                                      style={styles.pagePill}
                                      onPress={() => jumpToPage(pageNum)}
                                      accessibilityRole="button"
                                      accessibilityLabel={`Aller à la page ${pageNum}`}
                                    >
                                      <BookOpen size={12} color={stitchColors.sienna} />
                                      <Text style={styles.pagePillText}>p. {pageNum}</Text>
                                    </Pressable>
                                  ))}
                                </View>
                              ) : null}
                              {msg.outside ? (
                                <View style={styles.outsideCard}>
                                  <Text style={styles.outsideBadge}>Hors du cours</Text>
                                  <FormattedMarkdown
                                    content={msg.outside}
                                    baseTextColor={stitchColors.ink}
                                    isDark={false}
                                  />
                                </View>
                              ) : null}
                              {msg.errorQuestion && msg.retryable ? (
                                <Pressable
                                  style={styles.retryBtn}
                                  onPress={() => void handleAskAssistant(msg.errorQuestion as string, msg.id)}
                                  accessibilityRole="button"
                                >
                                  <RotateCcw size={13} color={stitchColors.sienna} />
                                  <Text style={styles.retryText}>Réessayer</Text>
                                </Pressable>
                              ) : null}
                            </View>
                          )}
                        </View>
                      </View>
                    );
                  })
                )}

                {assistantLoading ? (
                  <View style={styles.aiLoadingRow}>
                    <ActivityIndicator size="small" color={stitchColors.sienna} />
                    <Text style={styles.aiLoadingText}>L'IA cherche dans ton cours...</Text>
                  </View>
                ) : null}
              </ScrollView>

              {/* Free AI actions of the day, or the active Revision Pass */}
              <View style={styles.allowanceRow}>
                <Text style={styles.allowanceText}>
                  {aiAllowance === 'pass'
                    ? 'Pass Révision actif : 40 demandes IA par jour'
                    : aiAllowance === null
                      ? 'Lecture gratuite · 5 demandes IA gratuites par jour'
                      : `${aiAllowance} demande${aiAllowance > 1 ? 's' : ''} IA gratuite${aiAllowance > 1 ? 's' : ''} restante${aiAllowance > 1 ? 's' : ''} aujourd'hui`}
                </Text>
                {aiAllowance !== 'pass' ? (
                  <Pressable
                    onPress={() =>
                      setPassOffer("Pass Révision : l'IA sur tous tes PDF, jusqu'à 40 demandes par jour.")
                    }
                  >
                    <Text style={styles.allowanceLink}>Pass Révision</Text>
                  </Pressable>
                ) : null}
              </View>

              {/* Chat Input Bar */}
              <View style={styles.chatInputBar}>
                <TextInput
                  value={assistantInput}
                  onChangeText={setAssistantInput}
                  placeholder="Pose une question à l'IA sur ce cours..."
                  placeholderTextColor={stitchColors.inkMuted}
                  style={styles.chatTextInput}
                  multiline
                  maxLength={500}
                />
                <Pressable
                  style={[
                    styles.sendButton,
                    (!assistantInput.trim() || assistantLoading) && styles.sendButtonDisabled,
                  ]}
                  onPress={() => void handleAskAssistant(assistantInput)}
                  disabled={!assistantInput.trim() || assistantLoading}
                  accessibilityLabel="Envoyer la question"
                >
                  <Send size={16} color={stitchColors.white} />
                </Pressable>
              </View>
            </KeyboardSafeView>
          ) : null}
        </View>
        {activeTool === 'pdf' ? (
          <ZoneQuestionSheet
            document={document}
            zone={zone}
            onClose={() => setZone(null)}
            onContinue={handleZoneContinue}
            onAllowance={setAiAllowance}
            onPassRequired={setPassOffer}
            onJumpToPage={jumpToPage}
          />
        ) : null}
        <IdentityWatermark />
      </View>
      <OffersModal
        visible={Boolean(passOffer)}
        focus="pass"
        reasonMessage={passOffer ?? undefined}
        onClose={() => setPassOffer(null)}
        onPurchased={(state) => {
          if (state.passUntil) setAiAllowance('pass');
        }}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: stitchColors.paper },
  topBar: {
    paddingTop: Platform.OS === 'ios' ? 52 : 44,
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: stitchColors.paperDeep,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.inkFaint,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  closeBtn: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
    backgroundColor: stitchColors.paper,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  closeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.ink,
  },
  headerTitles: {
    flex: 1,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: stitchColors.ink,
  },
  subtitle: {
    fontSize: 11,
    color: stitchColors.inkMuted,
    marginTop: 2,
  },
  openExternalBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
    backgroundColor: stitchColors.paper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pdfToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: stitchColors.paperDeep,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.inkFaint,
  },
  pageIndicatorText: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.inkMuted,
  },
  pdfToolbarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: stitchColors.paperSoft,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
  },
  pdfToolbarBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: stitchColors.sienna,
  },

  // Tool segment bar
  toolSegment: {
    flexDirection: 'row',
    backgroundColor: stitchColors.paperDeep,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.inkFaint,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
  },
  toolSegmentButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'transparent',
  },
  toolSegmentButtonActive: {
    backgroundColor: stitchColors.paperSoft,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
  },
  toolSegmentText: {
    fontSize: 11,
    fontWeight: '600',
    color: stitchColors.inkMuted,
  },
  toolSegmentTextActive: {
    color: stitchColors.sienna,
    fontWeight: '700',
  },

  body: { flex: 1 },
  tabContainer: { flex: 1 },
  hiddenTab: { display: 'none' },
  webview: { flex: 1, backgroundColor: stitchColors.paper },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  bodyText: { fontSize: 13, color: stitchColors.inkMuted },
  errorTitle: { fontSize: 16, fontWeight: '700', color: stitchColors.ink, textAlign: 'center' },

  // Unavailable PDF fallback container
  unavailableContainer: { padding: 16, paddingBottom: 32 },
  statusCard: {
    backgroundColor: stitchColors.paperDeep,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
    alignItems: 'center',
  },
  statusIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: stitchColors.paperSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
  },
  statusDescription: {
    fontSize: 13,
    color: stitchColors.inkMuted,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  metaPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    marginVertical: 16,
  },
  metaPill: {
    backgroundColor: stitchColors.paperSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
  },
  metaPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: stitchColors.ink,
  },
  quickActionsTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: stitchColors.ink,
    alignSelf: 'flex-start',
    marginBottom: 10,
    marginTop: 4,
  },
  quickActionsGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  actionCard: {
    flexBasis: '48%',
    flexGrow: 1,
    backgroundColor: stitchColors.paper,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
    gap: 4,
  },
  actionCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: stitchColors.ink,
    marginTop: 4,
  },
  actionCardSub: {
    fontSize: 11,
    color: stitchColors.inkMuted,
  },

  // Shared scroll area
  scrollArea: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 40, gap: 14 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionHeading: { fontSize: 16, fontWeight: '700', color: stitchColors.ink },
  sectionSubtext: { fontSize: 12, color: stitchColors.inkMuted, lineHeight: 16, marginTop: -4 },

  cardStandard: {
    backgroundColor: stitchColors.paperDeep,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
  },
  cardStandardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: stitchColors.ink,
    marginBottom: 10,
  },
  bodyParagraph: {
    fontSize: 13,
    color: stitchColors.ink,
    lineHeight: 20,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.inkFaint,
  },
  infoLabel: { fontSize: 12, color: stitchColors.inkMuted },
  infoValue: { fontSize: 12, fontWeight: '600', color: stitchColors.ink },

  // Chat UI
  chatContainer: { flex: 1, backgroundColor: stitchColors.paper },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: stitchColors.paperDeep,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.inkFaint,
  },
  chatAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: stitchColors.paperSoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
  },
  chatHeaderTitle: { fontSize: 13, fontWeight: '700', color: stitchColors.ink },
  chatHeaderSub: { fontSize: 11, color: stitchColors.inkMuted, marginTop: 1 },
  resetChatButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: stitchColors.paperSoft,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
  },
  resetChatText: {
    fontSize: 11,
    fontWeight: '700',
    color: stitchColors.sienna,
  },
  chatMessagesScroll: { flex: 1 },
  chatMessagesContent: { padding: 16, paddingBottom: 24, gap: 12 },
  emptyChatPromptBox: { gap: 8, marginTop: 8 },
  emptyChatTitle: { fontSize: 12, fontWeight: '700', color: stitchColors.inkMuted, marginBottom: 4 },
  quickPromptButton: {
    backgroundColor: stitchColors.paperDeep,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
  },
  quickPromptText: { fontSize: 12, color: stitchColors.ink, lineHeight: 16 },

  messageRow: { flexDirection: 'row', width: '100%' },
  messageRowUser: { justifyContent: 'flex-end' },
  messageRowAssistant: { justifyContent: 'flex-start' },
  messageBubble: {
    maxWidth: '88%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
  },
  messageBubbleUser: {
    backgroundColor: stitchColors.sienna,
    borderBottomRightRadius: 4,
  },
  messageBubbleAssistant: {
    backgroundColor: stitchColors.paperDeep,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
    borderBottomLeftRadius: 4,
  },
  messageBubbleError: {
    backgroundColor: stitchColors.errorBg,
    borderWidth: 1,
    borderColor: stitchColors.error,
    borderBottomLeftRadius: 4,
  },
  messageText: { fontSize: 13, lineHeight: 19 },
  messageTextUser: { color: stitchColors.white },
  zoneLabel: { fontSize: 11, fontWeight: '700', color: stitchColors.white, opacity: 0.8, marginBottom: 4 },

  citedPagesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  pagePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: stitchColors.siennaBg,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pagePillText: { fontSize: 12, fontWeight: '700', color: stitchColors.sienna },
  outsideCard: {
    backgroundColor: stitchColors.warningBg,
    borderRadius: 10,
    padding: 10,
    gap: 6,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
  },
  outsideBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: stitchColors.warningDeep,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: stitchColors.paper,
    borderWidth: 1,
    borderColor: stitchColors.siennaSoft,
  },
  retryText: { fontSize: 12, fontWeight: '700', color: stitchColors.sienna },

  aiLoadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  aiLoadingText: { fontSize: 12, fontStyle: 'italic', color: stitchColors.inkMuted },

  chatInputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: stitchColors.paperDeep,
    borderTopWidth: 1,
    borderTopColor: stitchColors.inkFaint,
  },
  allowanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  allowanceText: { flex: 1, fontSize: 12, color: stitchColors.inkMuted },
  allowanceLink: { fontSize: 12, fontWeight: '700', color: stitchColors.sienna },
  chatTextInput: {
    flex: 1,
    backgroundColor: stitchColors.paper,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: stitchColors.inkFaint,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 13,
    color: stitchColors.ink,
    maxHeight: 90,
  },
  sendButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: stitchColors.sienna,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    opacity: 0.4,
  },
});
