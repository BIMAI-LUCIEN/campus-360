import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Platform,
  Pressable,
  useWindowDimensions,
} from 'react-native';
import { BookOpen, Sparkles, FileText, Layers, GraduationCap, FolderLock } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ExploreScreen } from './ExploreScreen';
import { LibraryScreen } from './LibraryScreen';
import { ScrapedReportsView } from './ScrapedReportsView';
import { MyCoursesScreen } from '../../features/pdf/MyCoursesScreen';
import type { CampusDocument, CampusPdfPack, ScrapedStageReport } from '../../types';
import { WritingWorkshopModal } from './WritingWorkshopModal';
import { stitchColors } from '../../theme/stitch';

interface ResourcesScreenProps {
  documents: CampusDocument[];
  packs: CampusPdfPack[];
  purchasedDocumentIds: string[];
  purchasedPackIds: string[];
  ownedDocuments: CampusDocument[];
  documentsLoading?: boolean;
  documentsError?: string;
  purchasingDocumentId?: string | null;
  purchasingPackId?: string | null;
  onBuyDocument?: (doc: CampusDocument) => void;
  onBuyPack?: (pack: CampusPdfPack) => void;
  onOpenPdf: (doc: CampusDocument) => void;
  onRefreshDocuments?: () => void;
  onOpenAssistant?: () => void;
  onOpenWallet?: () => void;
  onEditDocument: (documentId: string) => void;
  onSharePdfs?: () => void;
  onOpenContributions?: () => void;
  onOpenCatalogueDocument?: (documentId: string) => void;
}

function ResourcesScreenBase({
  documents = [],
  packs = [],
  purchasedDocumentIds = [],
  purchasedPackIds = [],
  ownedDocuments = [],
  documentsLoading = false,
  documentsError = '',
  purchasingDocumentId = null,
  purchasingPackId = null,
  onBuyDocument = () => {},
  onBuyPack = () => {},
  onOpenPdf,
  onRefreshDocuments = () => {},
  onOpenAssistant,
  onOpenWallet,
  onEditDocument,
  onSharePdfs,
  onOpenContributions,
  onOpenCatalogueDocument,
}: ResourcesScreenProps) {
  const [activeSubTab, setActiveSubTab] = useState<'catalogue' | 'courses' | 'library' | 'reports'>('catalogue');
  const [writingModalVisible, setWritingModalVisible] = useState(false);
  const [templateReport, setTemplateReport] = useState<ScrapedStageReport | null>(null);
  const { width } = useWindowDimensions();
  const compact = width < 400;
  const isDesktopWeb = Platform.OS === 'web' && width >= 1024;

  const ownedCount = ownedDocuments.length || purchasedDocumentIds.length;

  return (
    <View style={styles.container}>
      {/* Background ambient glow */}
      <View style={styles.glowTop} />

      {/* ── Refined Header (compact toolbar on desktop web) ─────── */}
      <View style={[styles.header, isDesktopWeb && styles.desktopHeader]}>
        <View style={[styles.headerInner, isDesktopWeb && styles.desktopHeaderInner]}>
          <View style={[styles.titleRow, isDesktopWeb && styles.desktopTitleRow]}>
            {!isDesktopWeb ? (
              <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 220 }}>
                <View style={styles.titleBadgeRow}>
                  <GraduationCap size={18} color={stitchColors.secondary} />
                  <Text style={styles.title} numberOfLines={2}>Ressources Académiques</Text>
                </View>
                <Text style={styles.subtitle} numberOfLines={2}>
                  Annales d'examens, fiches de révision et rapports de référence
                </Text>
              </View>
            ) : (
              <View style={styles.desktopTabs}>
                {([
                  ['catalogue', `Épreuves et cours (${documents.length})`],
                  ['courses', 'Mes cours'],
                  ['library', `Bibliothèque (${ownedCount})`],
                  ['reports', 'Rapports de stage'],
                ] as const).map(([key, label]) => (
                  <Pressable
                    key={key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: activeSubTab === key }}
                    style={[styles.desktopTab, activeSubTab === key && styles.desktopTabActive]}
                    onPress={() => setActiveSubTab(key)}
                  >
                    <Text style={[styles.desktopTabText, activeSubTab === key && styles.desktopTabTextActive]}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {!isDesktopWeb && (
            <View style={styles.headerActions}>
              <Pressable
                style={styles.writingBtn}
                onPress={() => {
                  setTemplateReport(null);
                  setWritingModalVisible(true);
                }}
              >
                <FileText size={13} color={stitchColors.primary} />
                <Text style={styles.writingBtnText}>Atelier IA</Text>
              </Pressable>

              {onOpenAssistant && (
                <Pressable style={styles.assistantBtn} onPress={onOpenAssistant}>
                  <Sparkles size={13} color={stitchColors.emeraldDeep} />
                  <Text style={styles.assistantBtnText}>Chat IA</Text>
                </Pressable>
              )}
            </View>
            )}
          </View>

          {/* Modern Sub-Tab Pill Bar (mobile only; desktop renders it inline above) */}
          {!isDesktopWeb && (
          <View style={styles.subTabBar}>
            <Pressable
              style={[styles.subTab, activeSubTab === 'catalogue' && styles.subTabActive]}
              onPress={() => setActiveSubTab('catalogue')}
            >
              <Layers
                size={14}
                color={activeSubTab === 'catalogue' ? stitchColors.white : stitchColors.inkSubtle}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={[
                  styles.subTabText,
                  activeSubTab === 'catalogue' && styles.subTabTextActive,
                ]}
              >
                {compact ? 'Épreuves' : `Épreuves (${documents.length})`}
              </Text>
            </Pressable>

            <Pressable
              style={[styles.subTab, activeSubTab === 'courses' && styles.subTabActive]}
              onPress={() => setActiveSubTab('courses')}
            >
              <FolderLock
                size={14}
                color={activeSubTab === 'courses' ? stitchColors.white : stitchColors.inkSubtle}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[
                  styles.subTabText,
                  activeSubTab === 'courses' && styles.subTabTextActive,
                ]}
              >
                Mes cours
              </Text>
            </Pressable>

            <Pressable
              style={[styles.subTab, activeSubTab === 'library' && styles.subTabActive]}
              onPress={() => setActiveSubTab('library')}
            >
              <BookOpen
                size={14}
                color={activeSubTab === 'library' ? stitchColors.white : stitchColors.inkSubtle}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[
                  styles.subTabText,
                  activeSubTab === 'library' && styles.subTabTextActive,
                ]}
              >
                {compact ? 'Biblio' : `Bibliothèque (${ownedCount})`}
              </Text>
            </Pressable>

            <Pressable
              style={[styles.subTab, activeSubTab === 'reports' && styles.subTabActive]}
              onPress={() => setActiveSubTab('reports')}
            >
              <FileText
                size={14}
                color={activeSubTab === 'reports' ? stitchColors.white : stitchColors.inkSubtle}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.82}
                style={[
                  styles.subTabText,
                  activeSubTab === 'reports' && styles.subTabTextActive,
                ]}
              >
                {compact ? 'Rapports' : 'Rapports de Stage'}
              </Text>
            </Pressable>
          </View>
          )}
        </View>
      </View>

      {/* ── Screen Body (without duplicate nested headers) ──────── */}
      <View style={styles.body}>
        {activeSubTab === 'catalogue' ? (
          <ExploreScreen
            documents={documents}
            packs={packs}
            purchasedDocumentIds={purchasedDocumentIds}
            loading={documentsLoading}
            error={documentsError}
            onBuyDocument={onBuyDocument}
            onBuyPack={onBuyPack}
            purchasingDocumentId={purchasingDocumentId}
            purchasingPackId={purchasingPackId}
            onRefresh={onRefreshDocuments}
            onSharePdfs={onSharePdfs}
            hideHeader={true}
          />
        ) : activeSubTab === 'courses' ? (
          <MyCoursesScreen
            onOpenPdf={onOpenPdf}
            onOpenCatalogueDocument={(documentId) => {
              const found = documents.find((d) => d.id === documentId);
              if (found) onOpenPdf(found);
              else onOpenCatalogueDocument?.(documentId);
            }}
            onSharePdfs={onSharePdfs}
          />
        ) : activeSubTab === 'library' ? (
          <LibraryScreen
            ownedDocuments={ownedDocuments}
            onOpenDocument={onOpenPdf}
            onExplore={() => setActiveSubTab('catalogue')}
            onSharePdfs={onSharePdfs}
            onOpenContributions={onOpenContributions}
            hideHeader={true}
          />
        ) : (
          <ScrapedReportsView
            onUseStructure={(report) => {
              setTemplateReport(report);
              setWritingModalVisible(true);
            }}
          />
        )}
      </View>

      {/* Writing Workshop Modal */}
      {writingModalVisible && (
        <WritingWorkshopModal
          visible={writingModalVisible}
          onClose={() => setWritingModalVisible(false)}
          onOpenWallet={onOpenWallet}
          onOpenDocument={(id) => {
            setWritingModalVisible(false);
            onEditDocument(id);
          }}
          templateReport={templateReport}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: stitchColors.background,
    overflow: 'hidden',
  },
  glowTop: {
    position: 'absolute',
    // Kept inside the screen: a negative offset widened it and shifted the content on phones.
    top: -50,
    right: 0,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(124, 58, 237, 0.05)',
  },
  header: {
    // The TopBar above already handles the safe area.
    paddingTop: 14,
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: stitchColors.white,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.paperSoft,
  },
  desktopPage: { backgroundColor: stitchColors.paper },
  desktopHeader: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, backgroundColor: stitchColors.paper, borderBottomWidth: 1, borderBottomColor: stitchColors.glassBorder },
  desktopHeaderInner: { maxWidth: '100%', paddingHorizontal: 40 },
  desktopTitleRow: { marginBottom: 0 },
  desktopTabs: { flexDirection: 'row', gap: 30 },
  desktopTab: { paddingBottom: 13, paddingTop: 4, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  desktopTabActive: { borderBottomColor: stitchColors.primary },
  desktopTabText: { fontSize: 15, fontWeight: '500', color: stitchColors.inkMuted },
  desktopTabTextActive: { fontSize: 15, fontWeight: '600', color: stitchColors.ink },
  headerInner: {
    width: '100%',
    maxWidth: 1040,
    alignSelf: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    rowGap: 10,
    columnGap: 8,
    marginBottom: 12,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: stitchColors.ink,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    color: stitchColors.inkMuted,
    marginTop: 3,
    lineHeight: 16,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  writingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    gap: 5,
    borderWidth: 1,
    borderColor: 'rgba(124, 58, 237, 0.2)',
  },
  writingBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: stitchColors.primary,
  },
  assistantBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 12,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
  },
  assistantBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: stitchColors.emeraldDeep,
  },
  subTabBar: {
    flexDirection: 'row',
    backgroundColor: stitchColors.paperSoft,
    borderRadius: 14,
    padding: 3,
    gap: 4,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
  },
  subTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 11,
    gap: 6,
  },
  subTabActive: {
    backgroundColor: stitchColors.primary,
    shadowColor: stitchColors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  subTabText: {
    fontSize: 12,
    color: stitchColors.inkMuted,
    fontWeight: '600',
    flexShrink: 1,
  },
  subTabTextActive: {
    color: stitchColors.white,
    fontWeight: '700',
  },
  body: {
    flex: 1,
  },
});

export const ResourcesScreen = React.memo(ResourcesScreenBase);
