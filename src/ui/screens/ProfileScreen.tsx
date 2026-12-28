import React from 'react';
import {
  Image,
  Platform,
  Pressable,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Bell,
  BookOpen,
  Briefcase,
  ChevronRight,
  Crown,
  FileText,
  LogIn,
  LogOut,
  MessageSquare,
  RefreshCw,
  Scale,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  User,
  type LucideIcon,
} from 'lucide-react-native';
import { TransactionRow } from '../GlassComponents';
import { CvBackgroundScreen } from '../../features/profile/CvBackgroundScreen';
import { DailyRewardsCard } from '../../features/wallet/DailyRewardsCard';
import { OffersModal } from '../../features/wallet/OffersModal';
import { fetchStudentApplications, peekStudentApplications } from '../../features/stages/stagesApi';
import type { StudentProfile } from '../../features/auth/betterAuth';
import type { Transaction } from '../../types';
import {
  brandGradient,
  fontFamilies,
  stitchColors,
  stitchRadius,
  stitchShadows,
  stitchSpacing,
  stitchTypography,
} from '../../theme/stitch';
import { legalLinks } from '../../config/legalLinks';
import { publicEnv } from '../../config/env';
import { WebProfileSettings } from '../../web/WebProfileSettings';

const formatCoins = (value: number) =>
  new Intl.NumberFormat('fr-CM', { maximumFractionDigits: 0 }).format(value);

const initialsOf = (name?: string | null) =>
  (name || '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || '?';

interface ProfileScreenProps {
  studentProfile: StudentProfile | null;
  balance: number;
  /** Offered part of the balance: it only pays for applications. */
  bonusCoins?: number;
  iaCredits: number;
  transactions: Transaction[];
  purchasedDocumentsCount: number;
  syncingAccount: boolean;
  onEditProfile: () => void;
  onManageSkills?: () => void;
  onOpenNotificationsSettings: () => void;
  onOpenSecuritySettings: () => void;
  onOpenSupport: () => void;
  onSync: () => void;
  onRecharge: () => void;
  onPremium: () => void;
  onLibrary: () => void;
  onDocuments: () => void;
  onApplications?: () => void;
  onSignInPress?: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
}

interface MenuRow {
  key: string;
  label: string;
  Icon: LucideIcon;
  iconBg: string;
  iconColor: string;
  onPress: () => void;
  danger?: boolean;
  testID?: string;
  badge?: React.ReactNode;
}

function MenuCardGroup({ title, rows }: { title: string; rows: MenuRow[] }) {
  return (
    <View style={styles.menuGroup}>
      <Text style={styles.menuGroupTitle}>{title}</Text>
      <View style={styles.menuCard}>
        {rows.map((row, i) => (
          <Pressable
            key={row.key}
            testID={row.testID || `menu-${row.key}`}
            onPress={row.onPress}
            style={({ pressed }) => [
              styles.menuItem,
              i > 0 && styles.menuItemDivider,
              pressed && { backgroundColor: 'rgba(124, 58, 237, 0.05)' },
            ]}
          >
            <View
              style={[
                styles.menuIconCircle,
                { backgroundColor: row.danger ? 'rgba(239, 68, 68, 0.1)' : row.iconBg },
              ]}
            >
              <row.Icon
                size={16}
                color={row.danger ? '#DC2626' : row.iconColor}
                strokeWidth={1.9}
              />
            </View>
            <Text style={[styles.menuItemText, row.danger && { color: '#DC2626' }]}>
              {row.label}
            </Text>
            {row.badge}
            <ChevronRight
              size={16}
              color={row.danger ? '#DC2626' : stitchColors.inkSubtle}
              strokeWidth={1.8}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function ProfileScreenBase({
  studentProfile,
  balance = 0,
  bonusCoins = 0,
  iaCredits = 0,
  transactions,
  purchasedDocumentsCount,
  syncingAccount,
  onEditProfile,
  onManageSkills,
  onOpenNotificationsSettings,
  onOpenSecuritySettings,
  onOpenSupport,
  onSync,
  onRecharge,
  onPremium,
  onLibrary,
  onDocuments,
  onApplications,
  onSignInPress,
  onSignOut,
  onDeleteAccount,
}: ProfileScreenProps) {
  const { width, height } = useWindowDimensions();
  const isDesktopWeb = Platform.OS === 'web' && width >= 1024;
  // Next to the menu, two columns need a wide window; below that the cards go above the settings.
  const isStacked = isDesktopWeb && width < 1240;
  const handle = studentProfile?.email
    ? `@${studentProfile.email.split('@')[0]}`
    : '@campus360';
  const subline = studentProfile?.university || '';

  // Real count from the same source as the applications timeline (no placeholder number).
  const [applicationsCount, setApplicationsCount] = React.useState<number | null>(
    () => peekStudentApplications()?.length ?? null,
  );
  React.useEffect(() => {
    const cached = peekStudentApplications();
    if (cached !== null) {
      setApplicationsCount(cached.length);
      return;
    }
    let active = true;
    fetchStudentApplications()
      .then((apps) => { if (active) setApplicationsCount(apps.length); })
      .catch(() => { if (active) setApplicationsCount(null); });
    return () => { active = false; };
  }, [studentProfile?.id]);

  const [backgroundOpen, setBackgroundOpen] = React.useState(false);
  const [offersOpen, setOffersOpen] = React.useState(false);

  const activityRows: MenuRow[] = [
    {
      key: 'offers',
      label: 'Packs de candidatures & Pass Révision',
      Icon: Sparkles,
      iconBg: stitchColors.siennaBg,
      iconColor: stitchColors.primary,
      onPress: () => setOffersOpen(true),
    },
    {
      key: 'background',
      label: 'Mon parcours (pour mes CV)',
      Icon: Briefcase,
      iconBg: stitchColors.siennaBg,
      iconColor: stitchColors.primary,
      onPress: () => setBackgroundOpen(true),
    },
    {
      key: 'applications',
      label: 'Mes candidatures & relances',
      Icon: TrendingUp,
      iconBg: 'rgba(124, 58, 237, 0.1)',
      iconColor: stitchColors.primary,
      onPress: onApplications || onSync,
    },
    {
      key: 'documents',
      label: 'Mes documents & CV officiel RH',
      Icon: FileText,
      iconBg: 'rgba(37, 99, 235, 0.1)',
      iconColor: '#2563EB',
      onPress: onDocuments,
    },
    {
      key: 'library',
      label: 'Ma bibliothèque de cours PDF',
      Icon: BookOpen,
      iconBg: 'rgba(5, 150, 105, 0.1)',
      iconColor: stitchColors.emeraldDeep,
      onPress: onLibrary,
    },
  ];

  const settingsRows: MenuRow[] = [
    // Liaison du compte WhatsApp (Evolution API) retirée de l'UI en attendant l'API officielle
    // WhatsApp Cloud. Pour la réintégrer : features/whatsapp/WhatsAppPairingModal.tsx + whatsappService.ts.
    {
      key: 'edit-profile',
      label: 'Mes informations personnelles',
      Icon: User,
      iconBg: stitchColors.siennaBg,
      iconColor: stitchColors.primary,
      onPress: onEditProfile,
    },
    {
      key: 'manage-skills',
      label: 'Mes compétences',
      Icon: Sparkles,
      iconBg: stitchColors.siennaBg,
      iconColor: stitchColors.primary,
      onPress: onManageSkills || onEditProfile,
      badge: (
        <View style={styles.skillsCountBadge}>
          <Text style={styles.skillsCountBadgeText}>
            {studentProfile?.skills?.length ? `${studentProfile.skills.length}` : 'À compléter'}
          </Text>
        </View>
      ),
    },
    {
      key: 'security',
      label: 'Sécurité & mot de passe',
      Icon: Shield,
      iconBg: 'rgba(100, 116, 139, 0.1)',
      iconColor: stitchColors.inkMuted,
      onPress: onOpenSecuritySettings,
    },
    {
      key: 'notifications',
      label: 'Notifications',
      Icon: Bell,
      iconBg: 'rgba(100, 116, 139, 0.1)',
      iconColor: stitchColors.inkMuted,
      onPress: onOpenNotificationsSettings,
    },
  ];

  const accountRows: MenuRow[] = [
    {
      key: 'support',
      label: 'Support WhatsApp Campus 360',
      Icon: MessageSquare,
      iconBg: 'rgba(16, 185, 129, 0.12)',
      iconColor: stitchColors.emeraldDeep,
      onPress: onOpenSupport,
    },
    ...(onSignInPress && !studentProfile?.email
      ? [
          {
            key: 'signin',
            label: 'Se connecter à un compte',
            Icon: LogIn,
            iconBg: 'rgba(124, 58, 237, 0.1)',
            iconColor: stitchColors.primary,
            onPress: onSignInPress,
          },
        ]
      : []),
    {
      key: 'sync',
      label: syncingAccount ? 'Synchronisation…' : 'Synchroniser le compte',
      Icon: RefreshCw,
      iconBg: 'rgba(100, 116, 139, 0.1)',
      iconColor: stitchColors.inkMuted,
      onPress: onSync,
    },
    {
      key: 'signout',
      label: 'Déconnexion',
      Icon: LogOut,
      iconBg: 'rgba(239, 68, 68, 0.1)',
      iconColor: '#DC2626',
      onPress: onSignOut,
      danger: true,
    },
    {
      key: 'delete-account',
      label: 'Supprimer mon compte',
      Icon: Trash2,
      iconBg: stitchColors.errorBg,
      iconColor: stitchColors.error,
      onPress: onDeleteAccount,
      danger: true,
    },
  ];

  const links = legalLinks(publicEnv.landingUrl);
  const legalRows: MenuRow[] = [
    {
      key: 'terms',
      label: "Conditions d'utilisation",
      Icon: FileText,
      iconBg: 'rgba(100, 116, 139, 0.1)',
      iconColor: stitchColors.inkMuted,
      onPress: () => {
        Linking.openURL(links.conditions).catch(() => {});
      },
    },
    {
      key: 'privacy',
      label: 'Politique de confidentialité',
      Icon: ShieldCheck,
      iconBg: 'rgba(100, 116, 139, 0.1)',
      iconColor: stitchColors.inkMuted,
      onPress: () => {
        Linking.openURL(links.privacy).catch(() => {});
      },
    },
    {
      key: 'legal-mentions',
      label: 'Mentions légales',
      Icon: Scale,
      iconBg: 'rgba(100, 116, 139, 0.1)',
      iconColor: stitchColors.inkMuted,
      onPress: () => {
        Linking.openURL(links.legal).catch(() => {});
      },
    },
  ];

  return (
    <>
      <ScrollView
        style={[styles.container, isDesktopWeb && styles.desktopPage]}
        contentContainerStyle={[styles.scrollContent, isDesktopWeb && styles.desktopScrollContent]}
        showsVerticalScrollIndicator={false}
      >
        {/* ── 1. En-tête Mon Profil (sur ordinateur, WebPageTitle le remplace) ── */}
        {!isDesktopWeb && (
          <View style={styles.headerRow}>
            <Text style={styles.headerTitle}>Mon Profil</Text>
            <Pressable
              onPress={onOpenNotificationsSettings}
              style={({ pressed }) => [styles.bellBtn, pressed && { opacity: 0.8 }]}
            >
              <Bell size={18} color={stitchColors.ink} strokeWidth={2} />
            </Pressable>
          </View>
        )}

        <View style={isDesktopWeb ? [styles.desktopSplit, isStacked && styles.desktopSplitStacked] : undefined}>
          <View style={isDesktopWeb ? (isStacked ? styles.desktopTopCards : [styles.desktopLeftCol, height >= 880 && styles.desktopSticky]) : undefined}>
        {/* ── 2. Carte d'Identité Étudiant Clean White ─────────────────── */}
        <View style={[styles.profileCard, isStacked && styles.desktopTopCard]}>
          <View style={styles.profileHeaderRow}>
            {(studentProfile as any)?.avatarUrl ? (
              <Image
                source={{ uri: (studentProfile as any).avatarUrl }}
                style={styles.avatarImage}
                resizeMode="cover"
              />
            ) : (
              <View style={[styles.avatarImage, styles.avatarInitials]} accessibilityLabel="Photo de profil">
                <Text style={styles.avatarInitialsText}>{initialsOf(studentProfile?.name)}</Text>
              </View>
            )}
            <View style={{ flex: 1, paddingLeft: 14 }}>
              <View style={styles.nameBadgeRow}>
                <Text style={styles.studentName} numberOfLines={1}>
                  {studentProfile?.name || 'Ton nom [à compléter]'}
                </Text>
                <View style={styles.premiumBadge}>
                  <Shield size={11} color={stitchColors.primary} />
                  <Text style={[styles.premiumBadgeText, { color: stitchColors.primary }]}>
                    Étudiant Vérifié
                  </Text>
                </View>
              </View>
              <Text style={styles.studentHandle} numberOfLines={1}>
                {handle}
              </Text>
              <Text style={styles.studentSubline} numberOfLines={1}>
                {subline}
              </Text>
            </View>
          </View>

          {/* Indicateurs Métier */}
          <View style={styles.statsRow}>
            <Pressable
              testID="stat-applications"
              style={({ pressed }) => [styles.statPill, pressed && { opacity: 0.8 }]}
              onPress={onApplications}
            >
              <Text style={styles.statNumber}>{applicationsCount ?? '–'}</Text>
              <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Candidatures</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.statPill, pressed && { opacity: 0.8 }]}
              onPress={onDocuments}
            >
              <Text style={styles.statNumber}>CV</Text>
              <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Officiel RH</Text>
            </Pressable>

            <Pressable
              style={({ pressed }) => [styles.statPill, pressed && { opacity: 0.8 }]}
              onPress={onLibrary}
            >
              <Text style={styles.statNumber}>{purchasedDocumentsCount}</Text>
              <Text style={styles.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>PDF enregistrés</Text>
            </Pressable>
          </View>
        </View>

        {/* ── 3. Carte Portefeuille Néobanque Dégradé Violet Royal ──────── */}
        <View style={[styles.neobankSection, isStacked && styles.desktopTopCard]}>
          <LinearGradient
            colors={brandGradient.colors}
            start={brandGradient.horizontal.start}
            end={brandGradient.horizontal.end}
            style={styles.neobankCard}
          >
            <View style={styles.neobankTopRow}>
              <View style={{ flex: 1, minWidth: 120, paddingRight: 8 }}>
                <Text style={styles.neobankLabel}>CAMPUS 360 PAY</Text>
                <Text style={styles.neobankHolder} numberOfLines={1}>{studentProfile?.name || 'Ajoute ton nom'}</Text>
              </View>
              <View style={styles.neobankIaPill}>
                <Sparkles size={11} color={stitchColors.white} strokeWidth={2.4} />
                <Text style={styles.neobankIaText}>{iaCredits} CRÉDIT{iaCredits > 1 ? 'S' : ''} CANDIDATURE</Text>
              </View>
            </View>

            <View style={styles.neobankBalanceRow}>
              <Text style={styles.neobankBalance}>{formatCoins(balance)}</Text>
              <Text style={styles.neobankCurrency}> FCFA</Text>
            </View>

            <View style={styles.neobankBottomRow}>
              <Text style={styles.neobankHint} testID="wallet-bonus">
                {bonusCoins > 0 && balance > 0
                  ? `Dont ${formatCoins(Math.min(bonusCoins, balance))} offerts, pour postuler`
                  : 'MoMo • Orange Money'}
              </Text>
              <Pressable
                style={({ pressed }) => [styles.neobankRechargeBtn, pressed && { opacity: 0.88 }]}
                onPress={onRecharge}
              >
                <Text style={styles.neobankRechargeText}>Recharger</Text>
              </Pressable>
            </View>
          </LinearGradient>
        </View>

        {studentProfile?.id ? <View style={isStacked && styles.desktopFullCol}><DailyRewardsCard balance={balance} onEarned={onSync} /></View> : null}
          </View>

          <View style={isDesktopWeb ? (isStacked ? styles.desktopFullCol : styles.desktopRightCol) : undefined}>
        {/* ── 4. Groupes de Menu Structurés Clean White ────────────────── */}
        {isDesktopWeb ? (
          <WebProfileSettings
            profile={studentProfile}
            syncing={syncingAccount}
            onEditProfile={onEditProfile}
            onManageSkills={onManageSkills || onEditProfile}
            onBackground={() => setBackgroundOpen(true)}
            onSecurity={onOpenSecuritySettings}
            onOffers={() => setOffersOpen(true)}
            onSupport={onOpenSupport}
            onSync={onSync}
            onSignIn={onSignInPress}
            onSignOut={onSignOut}
            onDeleteAccount={onDeleteAccount}
          />
        ) : (
          <>
            <MenuCardGroup title="ACTIVITÉ & OUTILS" rows={activityRows} />
            <MenuCardGroup title="PARAMÈTRES & SÉCURITÉ" rows={settingsRows} />
            <MenuCardGroup title="COMPTE & ASSISTANCE" rows={accountRows} />
            <MenuCardGroup title="INFORMATIONS LÉGALES" rows={legalRows} />
          </>
        )}

        {/* ── 5. Transactions Récentes ─────────────────────────────────── */}
        {transactions.length > 0 && (
          <View style={[styles.txSection, isDesktopWeb && styles.desktopTx]}>
            <Text style={styles.menuGroupTitle}>TRANSACTIONS RÉCENTES</Text>
            <View style={styles.txCard}>
              {transactions.slice(0, 3).map((tx) => (
                <TransactionRow
                  key={tx.id}
                  label={tx.label}
                  date={tx.date}
                  amount={tx.amount}
                  type={tx.type}
                  formatCoins={formatCoins}
                />
              ))}
            </View>
          </View>
        )}
          </View>
        </View>

        {/* Espace bas pour laisser respirer au-dessus de la BottomNav */}
        <View style={{ height: isDesktopWeb ? 48 : 120 }} />
      </ScrollView>

      {backgroundOpen && <CvBackgroundScreen visible={backgroundOpen} onClose={() => setBackgroundOpen(false)} />}
      {offersOpen && <OffersModal visible={offersOpen} onClose={() => setOffersOpen(false)} onPurchased={() => onSync?.()} />}
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: stitchColors.background, // #F8FAFC
  },
  scrollContent: {
    paddingHorizontal: stitchSpacing.containerMargin,
    paddingTop: Platform.OS === 'ios' ? 20 : 16,
    paddingBottom: 40,
    width: '100%',
    maxWidth: 1040,
    alignSelf: 'center',
  },
  desktopPage: { backgroundColor: stitchColors.paper },
  desktopScrollContent: { maxWidth: '100%', paddingHorizontal: 40, paddingTop: 6 },
  desktopSplit: { flexDirection: 'row', alignItems: 'flex-start', gap: 32, maxWidth: 1180 },
  desktopSplitStacked: { flexDirection: 'column', gap: 8 },
  desktopTopCards: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', columnGap: 20 },
  desktopTopCard: { flexGrow: 1, flexBasis: 320, minWidth: 0 },
  desktopFullCol: { width: '100%' },
  desktopTx: { marginTop: 28 },
  desktopLeftCol: { width: 380, flexShrink: 0 },
  // Browser-only value, unknown to React Native's types: the cards stay in view next to the settings.
  desktopSticky: { position: 'sticky' as 'relative', top: 6 },
  desktopRightCol: { flex: 1, minWidth: 0 },

  // 1. Header
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitle: {
    fontFamily: stitchTypography.displayHero.fontFamily,
    fontSize: 26,
    fontWeight: '700',
    color: stitchColors.ink,
    letterSpacing: -0.4,
  },
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: stitchColors.white,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    alignItems: 'center',
    justifyContent: 'center',
    ...stitchShadows.card,
  },

  // 2. Profile Card
  profileCard: {
    backgroundColor: stitchColors.white,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    borderRadius: 20,
    padding: 16,
    marginBottom: 16,
    ...stitchShadows.card,
  },
  profileHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  avatarInitials: { alignItems: 'center', justifyContent: 'center', backgroundColor: stitchColors.siennaBg },
  avatarInitialsText: { fontSize: 22, fontWeight: '800', color: stitchColors.siennaDeep },
  avatarImage: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: '#EDE9FE',
  },
  nameBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  studentName: {
    flex: 1,
    flexShrink: 1,
    minWidth: 110,
    fontFamily: stitchTypography.displayHero.fontFamily,
    fontSize: 16.5,
    fontWeight: '700',
    color: stitchColors.ink,
    letterSpacing: -0.2,
  },
  studentHandle: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 12,
    color: stitchColors.inkMuted,
    marginTop: 2,
  },
  studentSubline: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 11.5,
    color: stitchColors.inkSoft,
    marginTop: 1,
  },
  premiumBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    borderWidth: 0.5,
    borderColor: 'rgba(245, 158, 11, 0.3)',
    borderRadius: 6,
    paddingVertical: 2,
    paddingHorizontal: 7,
  },
  premiumBadgeText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 10.5,
    fontWeight: '700',
    color: stitchColors.warning,
  },

  // Stats Pills Row
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: stitchColors.paperSoft,
  },
  statPill: {
    flex: 1,
    backgroundColor: stitchColors.background,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statNumber: {
    fontFamily: stitchTypography.displayHero.fontFamily,
    fontSize: 17,
    fontWeight: '700',
    color: stitchColors.ink,
    letterSpacing: -0.3,
  },
  statLabel: {
    fontFamily: stitchTypography.labelSm.fontFamily,
    fontSize: 10.5,
    fontWeight: '600',
    color: stitchColors.inkMuted,
    marginTop: 2,
  },

  // 3. Virtual Neobank Wallet Card
  neobankSection: {
    marginBottom: 20,
  },
  neobankCard: {
    borderRadius: 22,
    padding: 18,
    ...stitchShadows.card,
  },
  neobankTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  neobankLabel: {
    fontFamily: fontFamilies.outfit,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    color: 'rgba(255, 255, 255, 0.75)',
  },
  neobankHolder: {
    fontFamily: stitchTypography.displayHero.fontFamily,
    fontSize: 14,
    fontWeight: '700',
    color: stitchColors.white,
    marginTop: 2,
  },
  neobankIaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    borderRadius: 14,
    paddingVertical: 3,
    paddingHorizontal: 9,
  },
  neobankIaText: {
    fontSize: 10,
    fontWeight: '700',
    color: stitchColors.white,
    letterSpacing: 0.5,
  },
  neobankBalanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 16,
  },
  neobankBalance: {
    fontFamily: stitchTypography.displayHero.fontFamily,
    fontSize: 28,
    fontWeight: '800',
    color: stitchColors.white,
    letterSpacing: -0.5,
  },
  neobankCurrency: {
    fontFamily: fontFamilies.outfit,
    fontSize: 13,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.85)',
    marginLeft: 4,
  },
  neobankBottomRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.18)',
  },
  neobankHint: {
    flexShrink: 1,
    fontFamily: fontFamilies.outfit,
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.8)',
  },
  neobankRechargeBtn: {
    backgroundColor: stitchColors.white,
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  neobankRechargeText: {
    fontFamily: stitchTypography.labelMd.fontFamily,
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.primary,
  },

  // 4. Menu Groups
  menuGroup: {
    marginBottom: 18,
  },
  menuGroupTitle: {
    fontFamily: fontFamilies.outfit,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: stitchColors.inkMuted,
    marginBottom: 8,
    paddingLeft: 4,
  },
  menuCard: {
    backgroundColor: stitchColors.white,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    borderRadius: 16,
    overflow: 'hidden',
    ...stitchShadows.card,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  menuItemDivider: {
    borderTopWidth: 1,
    borderTopColor: stitchColors.paperSoft,
  },
  menuIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  menuItemText: {
    flex: 1,
    fontFamily: stitchTypography.bodyMd.fontFamily,
    fontSize: 13.5,
    fontWeight: '600',
    color: stitchColors.ink,
  },

  // 5. Transactions Section
  txSection: {
    marginBottom: 18,
  },
  txCard: {
    backgroundColor: stitchColors.white,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    borderRadius: 16,
    paddingHorizontal: 14,
    ...stitchShadows.card,
  },

  // WhatsApp Status Badges
  skillsCountBadge: {
    backgroundColor: stitchColors.siennaBg,
    borderRadius: stitchRadius.full,
    paddingVertical: 3,
    paddingHorizontal: 9,
    marginRight: 6,
  },
  skillsCountBadgeText: {
    fontFamily: fontFamilies.interSemi,
    fontSize: 11,
    fontWeight: '700',
    color: stitchColors.primary,
  },
  whatsappConnectedBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 0.5,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    borderRadius: 8,
    paddingVertical: 3,
    paddingHorizontal: 9,
    marginRight: 6,
  },
  whatsappConnectedBadgeText: {
    fontFamily: fontFamilies.outfit,
    fontSize: 11,
    fontWeight: '700',
    color: stitchColors.emeraldDeep,
  },
  whatsappDisconnectedBadge: {
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    borderWidth: 0.5,
    borderColor: 'rgba(124, 58, 237, 0.22)',
    borderRadius: 8,
    paddingVertical: 3,
    paddingHorizontal: 9,
    marginRight: 6,
  },
  whatsappDisconnectedBadgeText: {
    fontFamily: stitchTypography.bodySm.fontFamily,
    fontSize: 11,
    fontWeight: '600',
    color: stitchColors.primary,
  },
});

export const ProfileScreen = React.memo(ProfileScreenBase);
