import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Bell, BookOpen, Briefcase, FileText, Home, Plus, Send, User } from 'lucide-react-native';

import { useInstantPress } from '../ui/useInstantPress';
import { fontFamilies, stitchColors, stitchRadius } from '../theme/stitch';

export const SIDEBAR_WIDTH = 248;

const formatCoins = (value: number) =>
  new Intl.NumberFormat('fr-CM', { maximumFractionDigits: 0 }).format(value);

const NAV = [
  { key: 'home', label: 'Accueil', Icon: Home },
  { key: 'stages', label: 'Stages et emplois', Icon: Briefcase },
  { key: 'applications', label: 'Mes candidatures', Icon: Send },
  { key: 'documents', label: 'Créer', Icon: FileText },
  { key: 'resources', label: 'Ressources', Icon: BookOpen },
  { key: 'account', label: 'Profil', Icon: User },
] as const;

const PAGE_TITLES: Record<string, string> = {
  documents: 'Créer',
  resources: 'Ressources',
  account: 'Profil',
  applications: 'Mes candidatures',
  explore: 'Catalogue PDF',
  library: 'Ma bibliothèque',
};

type HoverState = { pressed: boolean; hovered?: boolean };

type SidebarProps = {
  activeSection: string;
  onSelectSection: (section: string) => void;
  /** Mouse over an entry: its screen can start loading. */
  onAimSection?: (section: string) => void;
  onOpenRecharge: () => void;
  onBellPress: () => void;
  balance: number;
  unreadCount: number;
  studentName?: string;
  studentSubline?: string;
  avatarInitials: string;
};

export function WebSidebar({
  activeSection,
  onSelectSection,
  onAimSection,
  onOpenRecharge,
  onBellPress,
  balance,
  unreadCount,
  studentName,
  studentSubline,
  avatarInitials,
}: SidebarProps) {
  const instant = useInstantPress(onSelectSection);
  return (
    <View style={styles.sidebar} role="navigation" accessibilityLabel="Menu principal">
      <View style={styles.brandRow}>
        <Pressable onPress={() => onSelectSection('home')} accessibilityRole="link" accessibilityLabel="Campus 360, accueil">
          <Image source={{ uri: '/brand/logotype-couleur.svg' }} style={styles.logo} resizeMode="contain" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={unreadCount > 0 ? `${unreadCount} notifications non lues` : 'Notifications'}
          onPress={onBellPress}
          style={({ hovered }: HoverState) => [styles.bell, hovered && styles.hovered]}
        >
          <Bell size={19} color={stitchColors.inkSoft} strokeWidth={1.8} />
          {unreadCount > 0 && <View style={styles.bellDot} />}
        </Pressable>
      </View>

      <View style={styles.nav}>
        {NAV.map(({ key, label, Icon }) => {
          const active = activeSection === key;
          return (
            <Pressable
              key={key}
              testID={`nav-${key}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              {...instant(key)}
              onHoverIn={() => onAimSection?.(key)}
              style={({ hovered }: HoverState) => [styles.navItem, hovered && styles.hovered, active && styles.navItemActive]}
            >
              <Icon size={19} color={active ? stitchColors.primary : stitchColors.inkMuted} strokeWidth={active ? 2.2 : 1.8} />
              <Text style={[styles.navLabel, active && styles.navLabelActive]} numberOfLines={1}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.footer}>
        <View style={styles.wallet}>
          <View style={styles.flex}>
            <Text style={styles.walletLabel}>Solde</Text>
            <Text style={styles.walletAmount} numberOfLines={1}>
              {formatCoins(balance)}<Text style={styles.walletUnit}> FCFA</Text>
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={onOpenRecharge}
            style={({ hovered }: HoverState) => [styles.recharge, hovered && styles.rechargeHovered]}
          >
            <Plus size={14} color={stitchColors.primary} strokeWidth={2.4} />
            <Text style={styles.rechargeText}>Recharger</Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ouvrir mon profil"
          onPress={() => onSelectSection('account')}
          style={({ hovered }: HoverState) => [styles.student, hovered && styles.hovered]}
        >
          <View style={styles.avatar}><Text style={styles.avatarText}>{avatarInitials}</Text></View>
          <View style={styles.flex}>
            <Text style={styles.studentName} numberOfLines={1}>{studentName || 'Mon compte'}</Text>
            <Text style={styles.studentSub} numberOfLines={1}>{studentSubline || 'Compléter mon profil'}</Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

/** Title of the page. Home and offers have their own, inside the screen. */
export function WebPageTitle({ section }: { section: string }) {
  const title = PAGE_TITLES[section];
  if (!title) return null;
  return (
    <View style={styles.titleBar}>
      <Text style={styles.title} role="heading" aria-level={1}>{title}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  hovered: { backgroundColor: stitchColors.paperDeep },
  sidebar: {
    width: SIDEBAR_WIDTH,
    backgroundColor: stitchColors.paper,
    borderRightWidth: 1,
    borderRightColor: stitchColors.glassBorder,
    paddingHorizontal: 14,
    paddingTop: 22,
    paddingBottom: 14,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 10, marginBottom: 26 },
  logo: { width: 146, height: 23 },
  bell: { width: 38, height: 38, borderRadius: stitchRadius.sm, alignItems: 'center', justifyContent: 'center' },
  bellDot: {
    position: 'absolute', top: 8, right: 9, width: 9, height: 9, borderRadius: 5,
    backgroundColor: stitchColors.corail, borderWidth: 2, borderColor: stitchColors.paper,
  },
  nav: { flex: 1, gap: 2 },
  navItem: {
    flexDirection: 'row', alignItems: 'center', gap: 12, height: 44, paddingHorizontal: 12, borderRadius: stitchRadius.sm,
  },
  navItemActive: { backgroundColor: stitchColors.siennaBg },
  navLabel: { flex: 1, fontFamily: fontFamilies.interMedium, fontSize: 15, color: stitchColors.inkSoft },
  navLabelActive: { fontFamily: fontFamilies.interSemi, color: stitchColors.siennaDeep },
  footer: { gap: 6 },
  wallet: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 12, paddingVertical: 14,
    borderTopWidth: 1, borderTopColor: stitchColors.glassBorder,
  },
  walletLabel: { fontFamily: fontFamilies.inter, fontSize: 12.5, color: stitchColors.inkMuted },
  walletAmount: { fontFamily: fontFamilies.displaySemi, fontSize: 17, color: stitchColors.ink, letterSpacing: -0.3 },
  walletUnit: { fontFamily: fontFamilies.inter, fontSize: 12, color: stitchColors.inkMuted, letterSpacing: 0 },
  recharge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 34, borderRadius: stitchRadius.full, backgroundColor: stitchColors.siennaBg },
  rechargeHovered: { backgroundColor: stitchColors.siennaSoft },
  rechargeText: { fontFamily: fontFamilies.interSemi, fontSize: 13, color: stitchColors.siennaDeep },
  student: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: stitchRadius.sm },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: stitchColors.ink, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fontFamilies.displaySemi, fontSize: 13, color: stitchColors.white },
  studentName: { fontFamily: fontFamilies.interSemi, fontSize: 14, color: stitchColors.ink },
  studentSub: { fontFamily: fontFamilies.inter, fontSize: 12.5, color: stitchColors.inkMuted },
  titleBar: { paddingHorizontal: 40, paddingTop: 30, paddingBottom: 18, backgroundColor: stitchColors.paper },
  title: { fontFamily: fontFamilies.display, fontSize: 30, lineHeight: 38, color: stitchColors.ink, letterSpacing: -0.9 },
});
