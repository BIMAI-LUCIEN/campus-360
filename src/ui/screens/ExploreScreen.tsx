import { REWARD_LABEL } from '../../features/pdf/contributionsApi';
import { CardsSkeleton } from '../Skeleton';
import React, { useCallback, useDeferredValue, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  Pressable,
} from 'react-native';
import { Search, Package, Upload } from 'lucide-react-native';
import {
  GlassInput,
  GlassPill,
  DocumentGridCard,
  PackCard,
  ScreenMasthead,
  EmptyState,
  SearchFilterBar,
  SiennaButton,
  TrustBadgeStrip,
} from '../GlassComponents';
import type { CampusDocument, CampusPdfPack } from '../../types';
import { DocumentCard } from '../../web/WebDocumentCard';
import { WEB_GRID_GAP, WEB_GRID_PADDING, useWebGrid } from '../../web/useWebLayout';
import {
  stitchColors,
  stitchSpacing,
  stitchRadius,
  stitchTypography,
} from '../../theme/stitch';

const formatCoins = (value: number) =>
  new Intl.NumberFormat('fr-CM', { maximumFractionDigits: 0 }).format(value);

const FILTER_PILLS = ['Tous', 'Informatique', 'Mathématiques', 'Droit', 'Sciences Eco', 'Médecine', 'Physique', 'Autre'];

interface ExploreScreenProps {
  documents: CampusDocument[];
  packs: CampusPdfPack[];
  purchasedDocumentIds: string[];
  loading: boolean;
  error: string;
  onBuyDocument: (doc: CampusDocument) => void;
  onBuyPack: (pack: CampusPdfPack) => void;
  purchasingDocumentId?: string | null;
  purchasingPackId?: string | null;
  onRefresh: () => void;
  hideHeader?: boolean;
  /** Opens the sharing window (reward: REWARD_LABEL). */
  onSharePdfs?: () => void;
}

function ExploreScreenBase({
  documents,
  packs,
  purchasedDocumentIds,
  loading,
  error,
  onBuyDocument,
  onBuyPack,
  onRefresh,
  hideHeader = false,
  onSharePdfs,
}: ExploreScreenProps) {
  const [typed, setQuery] = useState('');
  // The field follows the keyboard; the grid follows as soon as the phone is free, on the last word only.
  const query = useDeferredValue(typed);
  const [activeFilter, setActiveFilter] = useState('Tous');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const { width } = useWindowDimensions();
  const isDesktopWeb = Platform.OS === 'web' && width >= 1024;

  const webGrid = useWebGrid(230, 6);
  const packGrid = useWebGrid(320, 3);
  const numColumns = isDesktopWeb ? webGrid.columns : width >= 960 ? 4 : width >= 640 ? 3 : 2;
  const horizontalPad = stitchSpacing.containerMargin;
  const columnGap = 12;
  const effectiveContainerWidth = Math.min(width, 1040);
  const gridItemWidth = Math.max(
    120,
    Math.floor((effectiveContainerWidth - horizontalPad * 2 - columnGap * (numColumns - 1)) / numColumns),
  );

  const filteredDocs = useMemo(
    () =>
      documents.filter((doc) => {
        const q = query.toLowerCase();
        const matchesQuery =
          !q ||
          doc.title.toLowerCase().includes(q) ||
          doc.subject.toLowerCase().includes(q) ||
          doc.university.toLowerCase().includes(q);

        const matchesFilter =
          activeFilter === 'Tous' ||
          doc.subject.toLowerCase().includes(activeFilter.toLowerCase()) ||
          doc.faculty.toLowerCase().includes(activeFilter.toLowerCase());

        return matchesQuery && matchesFilter;
      }),
    [documents, query, activeFilter],
  );

  const filteredPacks = useMemo(
    () =>
      packs.filter((pack) => {
        const q = query.toLowerCase();
        return (
          !q ||
          pack.title.toLowerCase().includes(q) ||
          pack.description?.toLowerCase().includes(q)
        );
      }),
    [packs, query],
  );

  const searching = query.trim() !== '' || activeFilter !== 'Tous';
  // The empty result carries the button itself: never twice on screen.
  const showShareButton = Boolean(onSharePdfs) && !(viewMode === 'grid' && filteredDocs.length === 0);

  const ownedSet = useMemo(() => new Set(purchasedDocumentIds), [purchasedDocumentIds]);

  const listHeader = useMemo(
    () => (
      <View style={styles.listHeaderWrap}>
        {!hideHeader && (
          <View style={styles.headerPad}>
            <ScreenMasthead
              kicker="Le Catalogue"
              title="Explorer"
              folio={`${documents.length} PDF`}
              subtitle="Cours, TD et annales d'examens."
            />
          </View>
        )}

        {/* Search + Share toolbar (side-by-side compact row on desktop web) */}
        {isDesktopWeb ? (
          <View style={styles.desktopToolbarRow}>
            <View style={{ flex: 1 }}>
              <SearchFilterBar
                value={typed}
                onChangeText={setQuery}
                placeholder="Matière, concours, établissement"
                style={{ paddingHorizontal: 0, marginBottom: 0 }}
              />
            </View>
            {showShareButton && onSharePdfs && (
              <Pressable
                accessibilityRole="button"
                onPress={onSharePdfs}
                style={({ pressed }) => [styles.desktopShareBtn, pressed && { opacity: 0.88 }]}
              >
                <Upload size={15} color={stitchColors.white} strokeWidth={2.2} />
                <Text style={styles.desktopShareBtnTitle}>Ajouter des PDF</Text>
              </Pressable>
            )}
          </View>
        ) : (
          <>
            <View style={[styles.searchSection, hideHeader && { paddingTop: 12 }]}>
              <SearchFilterBar
                value={typed}
                onChangeText={setQuery}
                placeholder="Université, matière, niveau…"
                style={{ paddingHorizontal: 0, marginBottom: 0 }}
              />
            </View>

            {showShareButton && onSharePdfs && (
              <View style={styles.shareSection}>
                <SiennaButton
                  label="Ajouter des PDF"
                  icon={<Upload size={16} color={stitchColors.paper} />}
                  onPress={onSharePdfs}
                  fluid
                />
                <Text style={styles.shareNote}>{REWARD_LABEL}</Text>
              </View>
            )}
          </>
        )}

        {/* Filter pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.filterRow, isDesktopWeb && styles.desktopPadH]}
        >
          {FILTER_PILLS.map((pill) => (
            <GlassPill
              key={pill}
              label={pill}
              active={activeFilter === pill}
              onPress={() => setActiveFilter(pill)}
              style={{ marginRight: 8 }}
            />
          ))}
        </ScrollView>

        {/* Count + PDF/Pack toggle */}
        <View style={[styles.viewToggle, isDesktopWeb && styles.desktopPadH]}>
          <Text style={styles.resultCount}>
            {filteredDocs.length} document{filteredDocs.length !== 1 ? 's' : ''} · {filteredPacks.length} pack{filteredPacks.length !== 1 ? 's' : ''}
          </Text>
          <View style={styles.toggleBtns}>
            <Pressable
              onPress={() => setViewMode('grid')}
              style={[styles.toggleBtn, viewMode === 'grid' && styles.toggleBtnActive]}
            >
              <Text style={[styles.toggleBtnText, viewMode === 'grid' && styles.toggleBtnTextActive]}>PDF</Text>
            </Pressable>
            <Pressable
              onPress={() => setViewMode('list')}
              style={[styles.toggleBtn, viewMode === 'list' && styles.toggleBtnActive]}
            >
              <Text style={[styles.toggleBtnText, viewMode === 'list' && styles.toggleBtnTextActive]}>Packs</Text>
            </Pressable>
          </View>
        </View>
      </View>
    ),
    [hideHeader, documents.length, typed, activeFilter, filteredDocs.length, filteredPacks.length, viewMode, showShareButton, onSharePdfs, isDesktopWeb],
  );

  const renderDocItem = useCallback(
    ({ item }: { item: CampusDocument }) => {
      const isOwned = ownedSet.has(item.id);
      if (isDesktopWeb) return <DocumentCard document={item} owned={isOwned} width={webGrid.itemWidth} onOpen={onBuyDocument} />;
      return (
        <View style={{ width: gridItemWidth, marginBottom: 12 }}>
          <DocumentGridCard
            title={item.title}
            subtitle={item.subject}
            price={isOwned ? undefined : `${formatCoins(item.price)} C`}
            isOwned={isOwned}
            onPress={() => onBuyDocument(item)}
          />
        </View>
      );
    },
    [gridItemWidth, webGrid.itemWidth, ownedSet, onBuyDocument, isDesktopWeb],
  );

  const renderPackItem = useCallback(
    ({ item }: { item: CampusPdfPack }) => (
      <View style={isDesktopWeb ? { width: packGrid.itemWidth } : styles.packItemWrap}>
        <PackCard
          title={item.title}
          description={item.description ?? ''}
          price={`${formatCoins(item.price)} C`}
          documentCount={item.documentCount}
          discountPercent={item.discountPercent}
          tag={item.packType === 'exam_prep' ? 'Examen' : 'Pack'}
          onPress={() => onBuyPack(item)}
          onBuy={() => onBuyPack(item)}
          style={{ width: '100%' }}
        />
      </View>
    ),
    [onBuyPack, isDesktopWeb, packGrid.itemWidth],
  );

  if (loading) {
    return (
      <View style={[styles.container, isDesktopWeb && styles.desktopPage]}>
        {listHeader}
        <CardsSkeleton
          label="Chargement du catalogue"
          count={numColumns * 2}
          itemWidth={isDesktopWeb ? webGrid.itemWidth : gridItemWidth}
          coverHeight={isDesktopWeb ? 196 : 90}
          gap={isDesktopWeb ? WEB_GRID_GAP : 12}
          style={{ paddingHorizontal: isDesktopWeb ? WEB_GRID_PADDING : stitchSpacing.containerMargin, paddingTop: stitchSpacing.stackSm }}
        />
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.centered, isDesktopWeb && styles.desktopPage]}>
        <EmptyState
          icon={<Search size={26} color={stitchColors.inkSubtle} strokeWidth={1.5} />}
          title="Catalogue indisponible"
          body={error}
          ctaLabel="Réessayer"
          onCta={onRefresh}
        />
      </View>
    );
  }

  if (viewMode === 'grid') {
    return (
      <FlatList
        key={`explore-grid-${numColumns}`}
        data={filteredDocs}
        keyExtractor={(item) => item.id}
        numColumns={numColumns}
        renderItem={renderDocItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <EmptyState
            icon={<Search size={26} color={stitchColors.inkSubtle} strokeWidth={1.5} />}
            title={searching ? 'Aucun résultat' : 'Aucun PDF pour l’instant'}
            body={
              onSharePdfs
                ? `${searching ? 'Essaie d’autres mots-clés ou change de filtre. ' : ''}Tu as ce cours ? Ajoute-le : ${REWARD_LABEL}.`
                : 'Essaie d’autres mots-clés ou change de filtre.'
            }
            ctaLabel={onSharePdfs ? 'Ajouter des PDF' : undefined}
            onCta={onSharePdfs}
          />
        }
        columnWrapperStyle={isDesktopWeb ? styles.desktopGridRow : styles.gridRow}
        style={[styles.container, isDesktopWeb && styles.desktopPage]}
        contentContainerStyle={[styles.listContent, isDesktopWeb && styles.desktopListContent]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={isDesktopWeb ? 4 : 8}
        maxToRenderPerBatch={isDesktopWeb ? 3 : 6}
        windowSize={5}
        removeClippedSubviews={Platform.OS === 'android'}
        refreshControl={
          <RefreshControl refreshing={false} onRefresh={onRefresh} colors={[stitchColors.primary]} />
        }
      />
    );
  }

  return (
    <FlatList
      key={`explore-packs-${isDesktopWeb ? packGrid.columns : 1}`}
      numColumns={isDesktopWeb ? packGrid.columns : 1}
      columnWrapperStyle={isDesktopWeb ? styles.desktopGridRow : undefined}
      data={filteredPacks}
      keyExtractor={(item) => item.id}
      renderItem={renderPackItem}
      ListHeaderComponent={listHeader}
      ListEmptyComponent={
        <EmptyState
          icon={<Package size={26} color={stitchColors.inkSubtle} strokeWidth={1.5} />}
          title="Aucun pack"
          body="Les bundles à prix réduit apparaîtront ici."
        />
      }
      style={[styles.container, isDesktopWeb && styles.desktopPage]}
      contentContainerStyle={[styles.listContent, isDesktopWeb && styles.desktopListContent]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={6}
      maxToRenderPerBatch={4}
      windowSize={5}
      removeClippedSubviews={Platform.OS === 'android'}
      refreshControl={
        <RefreshControl refreshing={false} onRefresh={onRefresh} colors={[stitchColors.primary]} />
      }
    />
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
    backgroundColor: stitchColors.background,
    gap: 12,
    paddingTop: 80,
  },
  loadingText: {
    ...stitchTypography.bodyMd,
    color: stitchColors.inkMuted,
  },
  headerPad: {
    paddingHorizontal: stitchSpacing.containerMargin,
    paddingTop: stitchSpacing.stackMd,
  },
  searchSection: {
    paddingHorizontal: stitchSpacing.containerMargin,
    paddingBottom: stitchSpacing.stackSm,
  },
  shareSection: {
    paddingHorizontal: stitchSpacing.containerMargin,
    paddingBottom: stitchSpacing.stackSm,
    gap: 6,
  },
  shareNote: {
    ...stitchTypography.labelSm,
    color: stitchColors.inkMuted,
    textAlign: 'center',
  },
  filterRow: {
    paddingHorizontal: stitchSpacing.containerMargin,
    paddingBottom: stitchSpacing.stackSm,
  },
  viewToggle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: stitchSpacing.containerMargin,
    paddingVertical: stitchSpacing.stackSm,
  },
  resultCount: {
    ...stitchTypography.labelSm,
    color: stitchColors.inkMuted,
  },
  toggleBtns: {
    flexDirection: 'row',
    backgroundColor: stitchColors.paperSoft,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 12,
    padding: 3,
  },
  toggleBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 9,
  },
  toggleBtnActive: {
    backgroundColor: stitchColors.primary,
  },
  toggleBtnText: {
    ...stitchTypography.labelSm,
    color: stitchColors.inkMuted,
    fontWeight: '700',
  },
  toggleBtnTextActive: {
    color: stitchColors.white,
  },
  listHeaderWrap: {
    width: '100%',
  },
  listContent: {
    width: '100%',
    maxWidth: 1040,
    alignSelf: 'center',
    paddingBottom: 120,
  },
  desktopPage: { backgroundColor: stitchColors.paperDeep },
  desktopGridRow: { gap: WEB_GRID_GAP, marginBottom: WEB_GRID_GAP, paddingHorizontal: WEB_GRID_PADDING },
  desktopListContent: { maxWidth: '100%', paddingBottom: 56 },
  desktopToolbarRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 40, paddingTop: 22, paddingBottom: 14 },
  desktopShareBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 20, borderRadius: stitchRadius.sm, backgroundColor: stitchColors.primary },
  desktopShareBtnTitle: { fontSize: 15, fontWeight: '600', color: stitchColors.white },
  desktopPadH: { paddingHorizontal: 40 },
  gridRow: {
    gap: 12,
    paddingHorizontal: stitchSpacing.containerMargin,
  },
  packItemWrap: {
    paddingHorizontal: stitchSpacing.containerMargin,
    marginBottom: 16,
  },
});

export const ExploreScreen = React.memo(ExploreScreenBase);
