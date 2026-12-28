import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { BadgeCheck, ExternalLink, Heart, MapPin, Maximize2, Share2 } from 'lucide-react-native';

import { formatAddedAgo } from '../features/stages/addedAt';
import { applyPriceLine, jobApplyPrice } from '../features/stages/applyPrice';
import { APPLY_LINK_LABEL, formatKitButtonLabel, isLinkApply, isOfferExpired } from '../features/stages/applyTarget';
import { fontFamilies, stitchColors, stitchRadius } from '../theme/stitch';
import type { StageJob } from '../types';
import { hasCustomFlyer } from '../ui/AdaptiveOfferImage';
import { initialsOf, pickAccent } from '../ui/GlassComponents';
import { ScoreRing } from './OrbitProgress';
import { webCard } from './webCard';

type HoverState = { pressed: boolean; hovered?: boolean };

const companyName = (job: StageJob) => job.company?.name || 'Entreprise partenaire';
const contractLabel = (job: StageJob) => (job.kind === 'emploi' ? 'Emploi' : job.contractType || 'Stage');
const stipendLabel = (job: StageJob) => job.stipend?.replace(/\(.*\)/, '').trim() || '';

/**
 * Picture of an offer: its flyer shown whole on a blurred copy of itself, or the photo of its sector.
 * Flyers copied from Facebook or LinkedIn stop working after some time: the photo then takes over.
 */
export function OfferVisual({ job, photo, height, large = false, onZoom, testID }: {
  job: StageJob;
  photo: string;
  height: number;
  large?: boolean;
  onZoom?: (uri: string) => void;
  testID?: string;
}) {
  const [brokenFlyer, setBrokenFlyer] = React.useState('');
  const flyer = hasCustomFlyer(job) && job.flyerUrl !== brokenFlyer ? job.flyerUrl! : '';
  const accent = pickAccent(companyName(job));
  // Seen while the picture loads on a slow connection, and if it never comes.
  const waiting = (
    <View style={[StyleSheet.absoluteFill, styles.waiting, { backgroundColor: accent.tint }]}>
      <Text style={[styles.initials, { color: accent.icon }]}>{initialsOf(companyName(job))}</Text>
    </View>
  );
  if (!flyer) {
    return (
      <View style={[styles.visual, { height }]}>
        {waiting}
        <Image source={{ uri: large ? photo : photo.replace('w=900', 'w=640') }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel="" />
      </View>
    );
  }
  return (
    <View style={[styles.visual, { height }]}>
      {waiting}
      <Image source={{ uri: flyer }} style={[StyleSheet.absoluteFill, styles.flyerBack]} resizeMode="cover" blurRadius={18} accessibilityLabel="" />
      <Image
        testID={testID}
        source={{ uri: flyer }}
        style={StyleSheet.absoluteFill}
        resizeMode="contain"
        onError={() => setBrokenFlyer(flyer)}
        accessibilityLabel={`Affiche de l’offre ${job.title}`}
      />
      {onZoom && (
        <Pressable accessibilityRole="button" onPress={() => onZoom(flyer)} style={styles.zoom}>
          <Maximize2 size={14} color={stitchColors.ink} strokeWidth={2} />
          <Text style={styles.zoomText}>Agrandir l’affiche</Text>
        </Pressable>
      )}
    </View>
  );
}

/** One offer in a frame: its picture, what it is, where, and how well it fits. */
export const OfferCard = React.memo(function OfferCard({ job, now, photo, width, onSelect }: {
  job: StageJob;
  now: Date;
  photo: string;
  width?: number;
  onSelect: (job: StageJob) => void;
}) {
  const details = [job.location, formatAddedAgo(job.createdAt, now).replace(/ à \d+ h \d+$/, '')].filter(Boolean);
  return (
    <Pressable
      testID={`card-job-${job.id}`}
      accessibilityRole="button"
      onPress={() => onSelect(job)}
      style={({ hovered }: HoverState) => [webCard.frame, width ? { width } : styles.flex, hovered && webCard.hovered]}
    >
      <OfferVisual job={job} photo={photo} height={176} />
      <View style={styles.contract}><Text style={styles.contractText}>{contractLabel(job)}</Text></View>
      <View style={styles.cardScore}><ScoreRing score={job.matchScore ?? 0} size={46} /></View>
      <View style={styles.cardBody}>
        <View style={styles.cardCompanyRow}>
          <Text style={styles.cardCompany} numberOfLines={1}>{companyName(job)}</Text>
          {job.company?.status === 'VERIFIED' && <BadgeCheck size={15} color={stitchColors.emeraldDeep} strokeWidth={2} />}
        </View>
        <Text style={styles.cardTitle} numberOfLines={2}>{job.title}</Text>
        <Text style={styles.cardDetails} numberOfLines={1}>{details.join(' · ')}</Text>
        <View style={styles.cardFoot}>
          <Text style={stipendLabel(job) ? styles.stipend : styles.noStipend} numberOfLines={1}>
            {stipendLabel(job) || 'Indemnité non précisée'}
          </Text>
          <Text style={styles.open}>Voir l’offre</Text>
        </View>
      </View>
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
  rowHovered: { backgroundColor: stitchColors.paperDeep },
  visual: { width: '100%', overflow: 'hidden', backgroundColor: stitchColors.paper },
  waiting: { alignItems: 'center', justifyContent: 'center' },
  initials: { fontFamily: fontFamilies.display, fontSize: 40, letterSpacing: -1 },
  // Opaque: hides the initials behind a flyer that does not fill the frame.
  flyerBack: { transform: [{ scale: 1.15 }] },
  zoom: {
    position: 'absolute', right: 16, bottom: 16, flexDirection: 'row', alignItems: 'center', gap: 7, height: 36, paddingHorizontal: 13,
    borderRadius: stitchRadius.full, backgroundColor: stitchColors.paper,
    shadowColor: stitchColors.ink, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.18, shadowRadius: 5,
  },
  zoomText: { fontFamily: fontFamilies.interSemi, fontSize: 13, color: stitchColors.ink },
  contract: {
    position: 'absolute', left: 12, top: 12, maxWidth: '65%', height: 28, paddingHorizontal: 11, justifyContent: 'center',
    borderRadius: stitchRadius.full, backgroundColor: stitchColors.paper,
    shadowColor: stitchColors.ink, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.18, shadowRadius: 5,
  },
  contractText: { fontFamily: fontFamilies.interSemi, fontSize: 12.5, color: stitchColors.ink },
  // Sits across the picture and the text.
  cardScore: { position: 'absolute', right: 14, top: 176 - 29, padding: 5, borderRadius: stitchRadius.full, backgroundColor: stitchColors.paper },
  cardBody: { flex: 1, padding: 18, paddingTop: 16 },
  cardCompanyRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingRight: 58 },
  cardCompany: { flexShrink: 1, fontFamily: fontFamilies.interMedium, fontSize: 13.5, color: stitchColors.inkSoft },
  cardTitle: { fontFamily: fontFamilies.displaySemi, fontSize: 16, lineHeight: 22, minHeight: 44, color: stitchColors.ink, letterSpacing: -0.3, marginTop: 7 },
  cardDetails: { fontFamily: fontFamilies.inter, fontSize: 13, lineHeight: 19, color: stitchColors.inkMuted, marginTop: 8 },
  cardFoot: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12,
    marginTop: 'auto', paddingTop: 14,
  },
  stipend: { flexShrink: 1, fontFamily: fontFamilies.interSemi, fontSize: 13.5, color: stitchColors.mentheInk },
  noStipend: { flexShrink: 1, fontFamily: fontFamilies.inter, fontSize: 13, color: stitchColors.inkMuted },
  open: { fontFamily: fontFamilies.interSemi, fontSize: 13.5, color: stitchColors.primary },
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
