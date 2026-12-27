import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import {
  Sparkles,
  BookOpen,
  GraduationCap,
  FileText,
  X,
  CheckCircle2,
  Download,
  Copy,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { stitchColors } from '../../theme/stitch';
import { AppAlert } from '../AppAlert';
import { KeyboardSafeView } from '../KeyboardSafeView';
import { authFetch } from '../../features/auth/betterAuth';
import { IdentityWatermark } from '../../features/security/IdentityWatermark';
import { fieldFromProfile, OTHER_FIELD, type DocumentField } from '../../features/documents/documentOutlines';
import { FieldPicker, fieldProblem } from '../../features/documents/FieldPicker';
import { LengthPicker } from '../../features/documents/LengthPicker';
import { proposePlan } from '../../features/documents/planApi';
import { CHAPTER_MAX_PAGES, lengthError, lengthLimits } from '../../features/documents/writingLength';
import { copyToClipboard } from '../../features/whatsapp/whatsappService';
import type { ScrapedStageReport } from '../../types';

interface WritingWorkshopModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenWallet?: () => void;
  /** Opens the document created from the plan in the editor. */
  onOpenDocument: (documentId: string) => void;
  /** Reference report whose plan the AI follows ("Utiliser ce plan"). */
  templateReport?: ScrapedStageReport | null;
}

type WorkshopType = 'REPORT' | 'THESIS' | 'CV';

export function WritingWorkshopModal({
  visible,
  onClose,
  onOpenWallet,
  onOpenDocument,
  templateReport,
}: WritingWorkshopModalProps) {
  const [docType, setDocType] = useState<WorkshopType>('REPORT');
  const [topic, setTopic] = useState('');
  const [studyField, setStudyField] = useState<DocumentField | null>(null);
  const [customField, setCustomField] = useState('');
  const [pages, setPages] = useState(String(lengthLimits('stage').suggested));
  const [outlineNotes, setOutlineNotes] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  /** The CV; a report or a thesis opens in the editor instead. */
  const [generatedDoc, setGeneratedDoc] = useState<string | null>(null);
  // One id per document: tapping again never makes a second one, nor a second payment.
  const generationId = React.useRef('');
  const generationKey = React.useRef('');
  const outline = Array.isArray(templateReport?.table_of_contents) ? templateReport!.table_of_contents : [];

  const chooseType = (type: WorkshopType) => {
    setDocType(type);
    if (type !== 'CV') setPages(String(lengthLimits(type === 'THESIS' ? 'memoire' : 'stage').suggested));
  };

  // "Utiliser ce plan": start from the reference report's field and plan.
  React.useEffect(() => {
    if (!visible || !templateReport) return;
    setDocType('REPORT');
    setGeneratedDoc(null);
    setPages(String(lengthLimits('stage').suggested));
    const known = fieldFromProfile(templateReport.field);
    setStudyField(known ?? (templateReport.field ? OTHER_FIELD : null));
    setCustomField(known ? '' : templateReport.field || '');
  }, [visible, templateReport]);

  const pricing = {
    REPORT: { price: 'Plan gratuit, puis 2 000 FCFA', title: 'Rapport de Stage', icon: FileText, desc: 'Plan gratuit, puis rapport complet (Intro, Missions, Bilan, Recommandations)' },
    THESIS: { price: 'Plan gratuit, puis 4 000 F ou 1 000 F/chapitre', title: 'Mémoire / Soutenance', icon: GraduationCap, desc: 'Problématique et plan gratuits, puis rédaction chapitre par chapitre (forfait 4 000 F ou 1 000 F par chapitre)' },
    CV: { price: '300 FCFA', title: 'CV & Bio Professionnelle', icon: Sparkles, desc: 'CV percutant ATS-compatible avec accroche personnalisée' },
  };

  const writeCv = async (): Promise<string> => {
    const res = await authFetch('/api/mobile/documents/workshop', {
      method: 'POST',
      body: JSON.stringify({
        type: 'CV',
        step: 'full',
        topic: topic.trim(),
        field: customField.trim() || undefined,
        notes: outlineNotes.trim() || undefined,
        generationId: generationId.current,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { content?: string; error?: string; message?: string };
    if (!res.ok) throw new Error(data.error || data.message || 'Rédaction impossible pour le moment.');
    if (!data.content) throw new Error("L'IA n'a pas pu rédiger le document. Réessaie.");
    return data.content;
  };

  // A real document, kept in Documents, whose plan is corrected and validated in the editor.
  const createWithPlan = async (): Promise<string> => {
    const documentType = docType === 'THESIS' ? 'memoire' : 'stage';
    const targetPages = Number(pages);
    const res = await authFetch('/api/mobile/documents', {
      method: 'POST',
      body: JSON.stringify({
        title: topic.trim().slice(0, 200),
        templateType: documentType,
        field: studyField,
        customField: studyField === OTHER_FIELD ? customField.trim() : undefined,
        targetPages,
        citationStyle: 'apa',
        outline: docType === 'REPORT' && outline.length > 0 ? outline.slice(0, 30) : undefined,
        originKey: generationId.current,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!res.ok || !data.id) throw new Error(data.error || 'Le document n’a pas pu être créé.');
    const notes = outlineNotes.trim();
    await proposePlan(data.id, {
      targetPages,
      messages: [{ role: 'user', content: [`Sujet : ${topic.trim()}`, notes && `Consignes : ${notes}`].filter(Boolean).join('\n') }],
    });
    return data.id;
  };

  const handleGenerate = () => {
    if (!topic.trim()) {
      AppAlert.alert('Champs requis', 'Indique le thème ou le sujet principal.');
      return;
    }
    if (docType !== 'CV') {
      const unknown = fieldProblem(studyField, customField);
      if (unknown) {
        AppAlert.alert(unknown.title, unknown.message);
        return;
      }
      const refused = lengthError(docType === 'THESIS' ? 'memoire' : 'stage', Number(pages));
      if (refused) {
        AppAlert.alert('Longueur', refused);
        return;
      }
    }
    const key = [docType, topic.trim().toLowerCase(), docType === 'CV' ? '' : `${studyField} ${customField.trim()}`].join('|');
    if (!generationId.current || generationKey.current !== key) {
      generationId.current = `${docType}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      generationKey.current = key;
    }
    setIsGenerating(true);
    void (async () => {
      try {
        if (docType === 'CV') setGeneratedDoc(await writeCv());
        else onOpenDocument(await createWithPlan());
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Réessaie dans un instant.';
        if (/solde insuffisant/i.test(message) && onOpenWallet) {
          AppAlert.alert('Solde insuffisant', message, [
            { text: 'Annuler', style: 'cancel' },
            { text: 'Recharger', onPress: onOpenWallet },
          ]);
        } else {
          AppAlert.alert(docType === 'CV' ? 'Rédaction impossible' : 'Plan impossible', message);
        }
      } finally {
        setIsGenerating(false);
      }
    })();
  };

  const handleCopy = async () => {
    if (!generatedDoc) return;
    const result = await copyToClipboard(generatedDoc);
    if (result === 'copied') AppAlert.alert('Copié', 'Le document est dans le presse-papier.');
    else if (result === 'failed') AppAlert.alert('Copie impossible', 'Sélectionne le texte pour le copier.');
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardSafeView style={styles.overlay}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <View style={styles.badgeRow}>
                <Sparkles size={14} color="#C084FC" />
                <Text style={styles.badgeText}>Atelier d'Écriture IA</Text>
              </View>
              <Text style={styles.title}>Générateur Académique & Pro</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={12} style={styles.closeBtn}>
              <X size={20} color={stitchColors.inkSubtle} />
            </Pressable>
          </View>

          {!generatedDoc ? (
            <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
              {/* Doc Type Selector */}
              <Text style={styles.sectionLabel}>Type de document à rédiger</Text>
              <View style={styles.typeCardsRow}>
                {(['REPORT', 'THESIS', 'CV'] as WorkshopType[]).map((t) => {
                  const item = pricing[t];
                  const Icon = item.icon;
                  const isSelected = docType === t;
                  return (
                    <Pressable
                      key={t}
                      style={[styles.typeCard, isSelected && styles.typeCardSelected]}
                      onPress={() => chooseType(t)}
                    >
                      <Icon size={20} color={isSelected ? '#A855F7' : stitchColors.inkSubtle} />
                      <Text style={[styles.typeCardTitle, isSelected && styles.typeCardTitleSelected]}>
                        {item.title}
                      </Text>
                      <Text style={styles.typeCardPrice}>{item.price}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.docDesc}>{pricing[docType].desc}</Text>
              {docType === 'REPORT' && outline.length > 0 && (
                <Text style={styles.docDesc}>
                  Plan repris de « {templateReport?.title} » ({outline.length} parties).
                </Text>
              )}

              {/* Input Form */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Thème / Sujet du document *</Text>
                <TextInput
                  style={styles.textInput}
                  placeholder="ex: Impact de la digitalisation sur la performance financière..."
                  placeholderTextColor={stitchColors.inkMuted}
                  value={topic}
                  onChangeText={setTopic}
                />
              </View>

              {docType === 'CV' ? (
                <View style={styles.formGroup}>
                  <Text style={styles.inputLabel}>Filière ou établissement (facultatif)</Text>
                  <TextInput
                    style={styles.textInput}
                    placeholder="Ex. : Master Finance"
                    placeholderTextColor={stitchColors.inkMuted}
                    value={customField}
                    onChangeText={setCustomField}
                  />
                </View>
              ) : (
                <>
                  <View style={styles.formGroup}>
                    <Text style={styles.inputLabel}>Ta filière</Text>
                    <FieldPicker value={studyField} custom={customField} onChange={setStudyField} onCustomChange={setCustomField} />
                  </View>
                  <View style={styles.formGroup}>
                    <Text style={styles.inputLabel}>Longueur</Text>
                    <LengthPicker documentType={docType === 'THESIS' ? 'memoire' : 'stage'} value={pages} onChange={setPages} />
                    {docType === 'THESIS' ? <Text style={styles.lengthNote}>{CHAPTER_MAX_PAGES} pages au plus par chapitre, payé seul ou au forfait.</Text> : null}
                  </View>
                </>
              )}

              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Consignes particulières ou plan souhaité (Optionnel)</Text>
                <TextInput
                  style={[styles.textInput, styles.textArea]}
                  placeholder="ex: Mettre l'accent sur les outils SYSCOHADA et inclure 3 graphiques..."
                  placeholderTextColor={stitchColors.inkMuted}
                  multiline
                  value={outlineNotes}
                  onChangeText={setOutlineNotes}
                />
              </View>

              <Pressable
                style={styles.generateBtn}
                onPress={handleGenerate}
                disabled={isGenerating}
                accessibilityRole="button"
                testID="btn-workshop-generate"
              >
                <LinearGradient
                  colors={[stitchColors.secondary, stitchColors.siennaDeep]}
                  style={styles.btnGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                >
                  {isGenerating ? (
                    <ActivityIndicator size="small" color={stitchColors.white} />
                  ) : (
                    <>
                      <Sparkles size={18} color={stitchColors.white} />
                      <Text style={styles.btnText}>
                        {docType === 'CV' ? "Rédiger le CV avec l'IA (300 FCFA)" : 'Obtenir le plan (gratuit)'}
                      </Text>
                    </>
                  )}
                </LinearGradient>
              </Pressable>
            </ScrollView>
          ) : (
            <View style={styles.resultContainer}>
              <View style={styles.resultHeader}>
                <CheckCircle2 size={18} color={stitchColors.emerald} />
                <Text style={styles.resultHeaderText}>
                  Document rédigé
                </Text>
              </View>

              <ScrollView style={styles.resultScroll} showsVerticalScrollIndicator={false}>
                <Text style={styles.resultText}>{generatedDoc}</Text>
              </ScrollView>
              <IdentityWatermark />

              <View style={styles.resultFooter}>
                <Pressable style={styles.copyBtn} onPress={handleCopy}>
                  <Copy size={16} color={stitchColors.inkSubtle} />
                  <Text style={styles.copyBtnText}>Copier le texte</Text>
                </Pressable>
                <Pressable
                  style={styles.newDocBtn}
                  onPress={() => {
                    setGeneratedDoc(null);
                    setTopic('');
                    generationId.current = '';
                  }}
                >
                  <Text style={styles.newDocBtnText}>Nouveau Document</Text>
                </Pressable>
              </View>
            </View>
          )}
        </View>
      </KeyboardSafeView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: stitchColors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    maxHeight: '92%',
    padding: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.glassBorder,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 4,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#C084FC',
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: stitchColors.ink,
  },
  closeBtn: {
    padding: 6,
  },
  scroll: {
    marginBottom: 10,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.inkMuted,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  typeCardsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  typeCard: {
    flex: 1,
    backgroundColor: stitchColors.paperSoft,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
  },
  typeCardSelected: {
    backgroundColor: 'rgba(168, 85, 247, 0.15)',
    borderColor: '#A855F7',
  },
  typeCardTitle: {
    fontSize: 11,
    fontWeight: '600',
    color: stitchColors.inkSubtle,
    marginTop: 6,
    textAlign: 'center',
  },
  typeCardTitleSelected: {
    color: stitchColors.primary,
    fontWeight: '700',
  },
  typeCardPrice: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FBBF24',
    marginTop: 2,
  },
  docDesc: {
    fontSize: 11,
    color: stitchColors.inkSubtle,
    marginBottom: 16,
    fontStyle: 'italic',
  },
  formGroup: {
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: stitchColors.inkSoft,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: stitchColors.paperSoft,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: stitchColors.ink,
    fontSize: 13,
  },
  textArea: {
    minHeight: 60,
    textAlignVertical: 'top',
  },
  lengthNote: { marginTop: 6, fontSize: 13, color: stitchColors.inkMuted },
  generateBtn: {
    marginTop: 10,
    borderRadius: 14,
    overflow: 'hidden',
  },
  btnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  btnText: {
    color: stitchColors.white,
    fontSize: 14,
    fontWeight: '700',
  },
  resultContainer: {
    flex: 1,
  },
  resultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  resultHeaderText: {
    color: stitchColors.emeraldDeep,
    fontSize: 13,
    fontWeight: '700',
  },
  resultScroll: {
    backgroundColor: stitchColors.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    padding: 16,
    maxHeight: 280,
    marginBottom: 14,
  },
  resultText: {
    color: stitchColors.inkSoft,
    fontSize: 13,
    lineHeight: 20,
  },
  resultFooter: {
    flexDirection: 'row',
    gap: 10,
  },
  copyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: stitchColors.paperSoft,
    borderRadius: 12,
    paddingVertical: 12,
  },
  copyBtnText: {
    color: stitchColors.ink,
    fontSize: 13,
    fontWeight: '600',
  },
  newDocBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: stitchColors.primary,
    borderRadius: 12,
    paddingVertical: 12,
  },
  newDocBtnText: {
    color: stitchColors.white,
    fontSize: 13,
    fontWeight: '700',
  },
});
