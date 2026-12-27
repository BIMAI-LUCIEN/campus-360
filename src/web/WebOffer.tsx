import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BadgeCheck, ExternalLink, Heart, MapPin, Share2 } from 'lucide-react-native';

import { formatAddedAgo } from '../features/stages/addedAt';
import { applyPriceLine, jobApplyPrice } from '../features/stages/applyPrice';
import { APPLY_LINK_LABEL, formatKitButtonLabel, isLinkApply, isOfferExpired } from '../features/stages/applyTarget';
import { fontFamilies, stitchColors, stitchRadius } from '../theme/stitch';
import type { StageJob } from '../types';
import { ScoreRing } from './OrbitProgress';

type HoverState = { pressed: boolean; hovered?: boolean };

const companyName = (job: StageJob) => job.company?.name || 'Entreprise partenaire';
const contractLabel = (job: StageJob) => (job.kind === 'emploi' ? 'Emploi' : job.contractType || 'Stage');
const stipendLabel = (job: StageJob) => job.stipend?.replace(/\(.*\)/, '').trim() || '';

/** One offer as a line: what it is, where, and how well it fits. */
export const OfferRow = React.memo(function OfferRow({
  job,
  now,
  selected = false,
  onSelect,
}: {
  job: StageJob;
  now: Date;
  selected?: boolean;
  onSelect: (job: StageJob) => void;
}) {
  const details = [contractLabel(job), job.location, formatAddedAgo(job.createdAt, now).replace(/ à \d+ h \d+$/, '')].filter(Boolean);
  return (
    <Pressable
      testID={`card-job-${job.id}`}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => onSelect(job)}
      style={({ hovered }: HoverState) => [styles.row, hovered && styles.rowHovered, selected && styles.rowSelected]}
    >
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={2}>{job.title}</Text>
        <Text style={styles.rowCompany} numberOfLines={1}>
          {companyName(job)}
          {stipendLabel(job) ? <Text style={styles.stipend}>{`  ${stipendLabel(job)}`}</Text> : null}
        </Text>
        <Text style={styles.rowDetails} numberOfLines={1}>{details.join(' · ')}</Text>
      </View>
      <ScoreRing score={job.matchScore ?? 0} />
    </Pressable>
  );
});

type OfferHeadProps = {
  job: StageJob;
  score: number;
  favorite: boolean;
  onApply: () => void;
  onOpenSite: () => void;
  onShare: () => void;
  onFavorite: () => void;
  onDirections: () => void;
};

/** Top of the offer sheet on a computer: title, known facts, and the two ways to apply. */
export function OfferHead({ job, score, favorite, onApply, onOpenSite, onShare, onFavorite, onDirections }: OfferHeadProps) {
  const link = isLinkApply(job);
  const expired = isOfferExpired(job);
  const place = job.location || job.company?.address;
  // Only what the posting really says: no "to be specified" boxes.
  const facts = [
    { label: 'Contrat', value: contractLabel(job) },
    { label: 'Durée', value: job.duration },
    { label: 'Indemnité', value: stipendLabel(job) },
    { label: 'Publication', value: formatAddedAgo(job.createdAt).replace(/^Ajouté /, '').replace(/ à \d+ h \d+$/, '') },
  ].filter((fact): fact is { label: string; value: string } => Boolean(fact.value));

  return (
    <View style={styles.head}>
      <View style={styles.headTop}>
        <View style={styles.flex}>
          <Text style={styles.headTitle} role="heading" aria-level={2}>{job.title}</Text>
          <View style={styles.headCompanyRow}>
            <Text style={styles.headCompany}>{companyName(job)}</Text>
            {job.company?.status === 'VERIFIED' && <BadgeCheck size={17} color={stitchColors.emeraldDeep} strokeWidth={2} />}
          </View>
          {place ? (
            <Pressable accessibilityRole="link" onPress={onDirections} style={styles.place}>
              <MapPin size={15} color={stitchColors.inkMuted} strokeWidth={1.8} />
              <Text style={styles.placeText}>{place}</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.scoreBox}>
          <ScoreRing score={score} size={76} />
          <Text style={styles.scoreCaption}>Correspondance</Text>
        </View>
      </View>

      <View style={styles.actions}>
        {link && expired ? null : (
          <Pressable
            testID="btn-sticky-apply"
            accessibilityRole="button"
            onPress={onApply}
            style={({ hovered }: HoverState) => [styles.primary, hovered && styles.primaryHovered]}
          >
            <Text style={styles.primaryText}>{link ? formatKitButtonLabel(jobApplyPrice(job)) : 'Postuler'}</Text>
          </Pressable>
        )}
        {link && (
          <Pressable
            testID="btn-sticky-site-direct"
            accessibilityRole="link"
            onPress={onOpenSite}
            style={({ hovered }: HoverState) => [styles.secondary, hovered && styles.rowHovered]}
          >
            <Text style={styles.secondaryText}>{APPLY_LINK_LABEL}</Text>
            <ExternalLink size={15} color={stitchColors.ink} strokeWidth={1.9} />
          </Pressable>
        )}
      </View>
      <View style={styles.priceRow}>
        <Text style={styles.price} testID="detail-apply-price">{applyPriceLine(job, link)}</Text>
        <Pressable testID="btn-detail-favorite" accessibilityRole="button" accessibilityLabel={favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} onPress={onFavorite} style={({ hovered }: HoverState) => [styles.icon, hovered && styles.rowHovered]}>
          <Heart size={19} color={favorite ? stitchColors.error : stitchColors.inkSoft} fill={favorite ? stitchColors.error : 'transparent'} strokeWidth={1.8} />
        </Pressable>
        <Pressable testID="btn-detail-share" accessibilityRole="button" accessibilityLabel="Partager l’offre" onPress={onShare} style={({ hovered }: HoverState) => [styles.icon, hovered && styles.rowHovered]}>
          <Share2 size={19} color={stitchColors.inkSoft} strokeWidth={1.8} />
        </Pressable>
      </View>

      <View style={styles.facts}>
        {facts.map((fact) => (
          <View key={fact.label} style={styles.fact}>
            <Text style={styles.factLabel}>{fact.label}</Text>
            <Text style={styles.factValue}>{fact.value.charAt(0).toUpperCase() + fact.value.slice(1)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 16,
    paddingVertical: 16, paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: stitchColors.outlineVariant,
  },
  rowHovered: { backgroundColor: stitchColors.paperDeep },
  rowSelected: { backgroundColor: stitchColors.siennaBg },
  rowTitle: { fontFamily: fontFamilies.displaySemi, fontSize: 15.5, lineHeight: 21, color: stitchColors.ink, letterSpacing: -0.2 },
  rowCompany: { fontFamily: fontFamilies.interMedium, fontSize: 14, lineHeight: 21, color: stitchColors.inkSoft, marginTop: 2 },
  rowDetails: { fontFamily: fontFamilies.inter, fontSize: 13, lineHeight: 19, color: stitchColors.inkMuted },
  stipend: { fontFamily: fontFamilies.interSemi, fontSize: 13, color: stitchColors.mentheInk },
  head: { paddingTop: 30 },
  headTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 28 },
  headTitle: { fontFamily: fontFamilies.display, fontSize: 28, lineHeight: 35, color: stitchColors.ink, letterSpacing: -0.8 },
  headCompanyRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  headCompany: { fontFamily: fontFamilies.interSemi, fontSize: 16, color: stitchColors.ink },
  place: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5, alignSelf: 'flex-start' },
  placeText: { fontFamily: fontFamilies.inter, fontSize: 14.5, color: stitchColors.inkMuted },
  scoreBox: { alignItems: 'center', gap: 6 },
  scoreCaption: { fontFamily: fontFamilies.inter, fontSize: 12.5, color: stitchColors.inkMuted },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 24, flexWrap: 'wrap' },
  primary: { height: 48, paddingHorizontal: 22, borderRadius: stitchRadius.sm, backgroundColor: stitchColors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryHovered: { backgroundColor: stitchColors.siennaDeep },
  primaryText: { fontFamily: fontFamilies.interSemi, fontSize: 15, color: stitchColors.white },
  secondary: { height: 48, paddingHorizontal: 18, borderRadius: stitchRadius.sm, borderWidth: 1, borderColor: stitchColors.outline, flexDirection: 'row', alignItems: 'center', gap: 8 },
  secondaryText: { fontFamily: fontFamilies.interSemi, fontSize: 15, color: stitchColors.ink },
  icon: { width: 44, height: 44, borderRadius: stitchRadius.sm, alignItems: 'center', justifyContent: 'center' },
  price: { fontFamily: fontFamilies.inter, fontSize: 13, color: stitchColors.inkMuted, flex: 1 },
  priceRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 40, rowGap: 14, marginTop: 12, paddingVertical: 18, borderTopWidth: 1, borderBottomWidth: 1, borderColor: stitchColors.glassBorder },
  fact: { gap: 3 },
  factLabel: { fontFamily: fontFamilies.inter, fontSize: 12.5, color: stitchColors.inkMuted },
  factValue: { fontFamily: fontFamilies.interSemi, fontSize: 14.5, color: stitchColors.ink },
});
