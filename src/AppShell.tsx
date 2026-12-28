// AppShell.tsx — New glassmorphism design, same business logic as App.tsx
import React from 'react';
import {
  StatusBar,
  AppState,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Notifications from 'expo-notifications';
import * as Updates from 'expo-updates';
import * as WebBrowser from 'expo-web-browser';
import {
  SafeAreaView,
  SafeAreaProvider,
  initialWindowMetrics,
} from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import {
  Bell,
  Shield,
  MessageSquare,
  Smartphone,
  Wallet,
  Crown,
  Check,
  Sparkles,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFonts } from 'expo-font';
import { Sora_400Regular } from '@expo-google-fonts/sora/400Regular';
import { Sora_600SemiBold } from '@expo-google-fonts/sora/600SemiBold';
import { Sora_700Bold } from '@expo-google-fonts/sora/700Bold';
import { InstrumentSerif_400Regular_Italic } from '@expo-google-fonts/instrument-serif/400Regular_Italic';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';

import {
  clearStudentSession,
  EmailVerificationRequiredError,
  getAuthCapabilities,
  getStudentAccount,
  loadCachedStudentSession,
  loadStudentSession,
  checkStudentPasswordResetOtp,
  requestStudentPasswordReset,
  resendStudentEmailOtp,
  resetStudentPassword,
  verifyStudentEmailOtp,
  signInStudent,
  signInWithGoogle,
  signUpStudent,
  topUpStudentWallet,
  checkTopUpStatus,
  completeStudentOnboarding,
  registerPushToken,
  unregisterPushToken,
  sendTestPushNotification,
  fetchRemindersEnabled,
  saveRemindersEnabled,
  fetchNotificationsInbox,
  markNotificationsRead,
  clearNotificationsInbox,
  type AuthCapabilities,
  type StudentProfile,
  type StudentSession,
  updateStudentProfile,
  changeStudentPassword,
} from './features/auth/betterAuth';
import { OnboardingScreen as IntroSliderScreen } from './features/onboarding/OnboardingScreen';
import { OnboardingScreen } from './ui/screens/OnboardingScreen';
import { fetchStageJobs, hydrateStageJobs } from './features/stages/stagesApi';
import { forgetPersonalData, prefetchSection } from './features/prefetch';
import type { ApplicationProfilePatch } from './features/stages/AiApplyModal';
import { DeleteAccountModal } from './features/account/DeleteAccountModal';
import { Toast, type ToastMessage, type ToastVariant } from './ui/Toast';
import { PdfStudentSection } from './features/pdf/PdfStudentSection';
import {
  listPublishedPdfCatalog,
  readStoredPdfCatalog,
  recordPdfAnalyticsEvent,
} from './features/pdf/pdfApi';
import type { CampusDocument, CampusPdfPack, Transaction } from './types';
import {
  stitchColors,
  stitchSpacing,
  stitchRadius,
  stitchTypography,
  glassPanel,
  glassCard,
  brandGradient,
  fontFamilies,
} from './theme/stitch';
import { publicEnv } from './config/env';

const SERIF = fontFamilies.serif;
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', web: 'monospace' }) as string;
const SANS = fontFamilies.display;

import { TopBar, BottomNav } from './ui/GlassComponents';
import { WebPageTitle, WebSidebar } from './web/WebDesktopShell';
import { sectionFromAddress, useWebHistory } from './web/useWebHistory';
import { HomeScreen } from './ui/screens/HomeScreen';
import { ExploreScreen } from './ui/screens/ExploreScreen';
import { LibraryScreen } from './ui/screens/LibraryScreen';
import { SimplePdfReaderModal } from './features/pdf/SimplePdfReaderModal';
import { SharePdfsModal } from './features/pdf/SharePdfsModal';
import { MyContributionsScreen } from './features/pdf/MyContributionsScreen';
import { ProfileScreen } from './ui/screens/ProfileScreen';
import { EditProfileModal } from './features/profile/EditProfileModal';
import { SkillsManagerModal } from './features/profile/SkillsManagerModal';
import { AuthScreen } from './ui/screens/AuthScreen';
import { DocumentsScreen } from './features/documents/DocumentsScreen';
import { StagesScreen } from './ui/screens/StagesScreen';
import { ApplicationsTimelineScreen } from './ui/screens/ApplicationsTimelineScreen';
import { ResourcesScreen } from './ui/screens/ResourcesScreen';
import { setFreeLaunch } from './config/launch';
import { claimBonus } from './features/wallet/bonusApi';
import { setWatermarkIdentity } from './features/security/IdentityWatermark';
import { blockScreenCapture } from './features/security/screenCapture';
import { OPERATOR_LABELS, operatorMismatchMessage, parseCameroonMobile } from './features/wallet/cameroonPhone';
import { feesNote } from './features/wallet/walletApi';
import { ORANGE_MONEY_APPROVAL_USSD } from './features/wallet/PaymentModal';
import { fetchOffers } from './features/wallet/offersApi';
import { subscribeWallet } from './features/wallet/walletLive';
import { AppAlert, AppAlertHost } from './ui/AppAlert';
import { KeyboardSafeView, useKeyboardOpen } from './ui/KeyboardSafeView';
import { BootSplash } from './ui/BootSplash';

const ONBOARDING_COMPLETED_KEY = 'campus360_onboarding_completed_permanent';
const onboardingStorageKey = 'campus-bordes.onboarding-seen';
const introSeenStorageKey = 'campus-bordes.intro-seen';

const getOnboardingCompletedPermanently = async (): Promise<boolean> => {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        return (
          localStorage.getItem(ONBOARDING_COMPLETED_KEY) === '1' ||
          localStorage.getItem(onboardingStorageKey) === '1'
        );
      }
      return false;
    }
    const [perm, legacy] = await Promise.all([
      SecureStore.getItemAsync(ONBOARDING_COMPLETED_KEY).catch(() => null),
      SecureStore.getItemAsync(onboardingStorageKey).catch(() => null),
    ]);
    return perm === '1' || legacy === '1';
  } catch {
    return false;
  }
};

const setOnboardingCompletedPermanent = async () => {
  try {
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(ONBOARDING_COMPLETED_KEY, '1');
        localStorage.setItem(onboardingStorageKey, '1');
        localStorage.setItem(introSeenStorageKey, '1');
      }
    } else {
      await Promise.all([
        SecureStore.setItemAsync(ONBOARDING_COMPLETED_KEY, '1').catch(() => {}),
        SecureStore.setItemAsync(onboardingStorageKey, '1').catch(() => {}),
        SecureStore.setItemAsync(introSeenStorageKey, '1').catch(() => {}),
      ]);
    }
  } catch {}
};

const bonusLabel = (reference?: string | null): string => {
  if (reference?.startsWith('daily-login:')) return 'Connexion du jour';
  if (reference?.startsWith('daily-share:')) return 'Partage de l’app';
  if (reference?.startsWith('first-part:')) return 'Première partie offerte';
  return 'Coins offerts';
};

const coinsFormatter = new Intl.NumberFormat('fr-CM', { maximumFractionDigits: 0 });
const formatCoins = (value: number) => coinsFormatter.format(value);

const makeTransaction = (label: string, amount: number, type: Transaction['type']): Transaction => ({
  id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
  label,
  amount,
  type,
  status: 'success',
  date: new Date().toLocaleDateString('fr-CM', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }),
});

type ClientCatalogTab = 'packs' | 'catalog' | 'library';
// Matches the server-side OTP rate limit (3 codes / 60 s).
const OTP_RESEND_COOLDOWN_SECONDS = 60;

type AppSection = 'stages' | 'applications' | 'resources' | 'account' | 'home' | 'explore' | 'library' | 'documents' | 'premium';

// Onglets principaux : une fois ouverts, ils restent montés dans leur propre calque pour que le
// basculement soit instantané sans recalcul de mise en page ni rechargement réseau.
const KEEP_ALIVE_SECTIONS: AppSection[] = ['home', 'stages', 'documents', 'resources', 'account'];
const EMPTY_SKILLS: string[] = [];

// Callback stable (identité constante) qui appelle toujours la dernière version de `fn`.
// Permet de passer des props stables à un composant mémoïsé sans figer son comportement.
function useLatestCallback<A extends unknown[], R>(fn: (...args: A) => R) {
  const ref = React.useRef(fn);
  ref.current = fn;
  return React.useCallback((...args: A) => ref.current(...args), []);
}

function TabPane({ active, children }: { active: boolean; children: React.ReactNode }) {
  if (Platform.OS === 'web') {
    return (
      <View style={[styles.tabPaneWeb, !active && styles.tabPaneHiddenWeb]}>
        {children}
      </View>
    );
  }
  return (
    <View
      style={[styles.tabPaneNative, active ? styles.tabPaneVisible : styles.tabPaneHidden]}
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'yes' : 'no-hide-descendants'}
    >
      {children}
    </View>
  );
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// Bottom sheet that scrolls on short screens and stays above the keyboard
// (the recharge sheet is taller than a 640 px phone with its phone field focused).
function ModalCard({ children }: { children: React.ReactNode }) {
  return (
    <KeyboardSafeView style={styles.modalBackdrop}>
      <View style={[styles.modalCard, glassCard.light, styles.modalCardBounded]}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {children}
        </ScrollView>
      </View>
    </KeyboardSafeView>
  );
}

function ModalSectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <Text style={{ ...stitchTypography.labelSm, color: stitchColors.onSurfaceVariant, fontWeight: '700', marginBottom: 8, letterSpacing: 0.5 }}>
      {children}
    </Text>
  );
}

function PrimaryButtonLocal({
  label,
  onPress,
  variant = 'primary',
  fluid,
  disabled,
  loading,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  fluid?: boolean;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        variant === 'secondary'
          ? { backgroundColor: 'transparent', borderWidth: 1, borderColor: stitchColors.primary, borderRadius: stitchRadius.lg, paddingVertical: 14, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center' }
          : variant === 'danger'
            ? { backgroundColor: stitchColors.error, borderRadius: stitchRadius.lg, paddingVertical: 14, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center' }
            : { backgroundColor: stitchColors.primary, borderRadius: stitchRadius.lg, paddingVertical: 14, paddingHorizontal: 24, alignItems: 'center', justifyContent: 'center', shadowColor: stitchColors.primary, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 16, elevation: 4 },
        fluid && { width: '100%' },
        (disabled || loading) && { opacity: 0.5 },
        pressed && !disabled && { transform: [{ scale: 0.96 }] },
      ]}
    >
      <Text style={{ fontFamily: fontFamilies.interSemi, fontSize: 14, lineHeight: 20, letterSpacing: 0.14, fontWeight: '600', color: variant === 'secondary' ? stitchColors.primary : stitchColors.paper }}>
        {loading ? 'Patiente...' : label}
      </Text>
    </Pressable>
  );
}

export function AppShell() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AppShellInner />
    </SafeAreaProvider>
  );
}

function AppShellInner() {
  // Browser: fonts come from public/index.html, preloaded before the app itself.
  const [fontsLoaded, fontError] = useFonts(Platform.OS === 'web' ? {} : {
    Sora_400Regular,
    Sora_600SemiBold,
    Sora_700Bold,
    InstrumentSerif_400Regular_Italic,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });

  const keyboardOpen = useKeyboardOpen();
  const { width: windowWidth } = useWindowDimensions();

  // ── State (copied verbatim from App.tsx) ────────────────────────────────
  const [toast, setToast] = React.useState<ToastMessage | null>(null);
  const toastId = React.useRef(0);
  const showToast = React.useCallback(
    (message: string, variant: ToastVariant = 'info', title?: string) => {
      toastId.current += 1;
      setToast({ id: toastId.current, message, variant, title });
    },
    [],
  );
  const [hasSeenOnboarding, setHasSeenOnboarding] = React.useState<boolean>(() => {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      return (
        localStorage.getItem(introSeenStorageKey) === '1' ||
        localStorage.getItem(ONBOARDING_COMPLETED_KEY) === '1'
      );
    }
    return false;
  });
  React.useEffect(blockScreenCapture, []);
  const [notificationsVisible, setNotificationsVisible] = React.useState(false);
  const [notificationsSeenAt, setNotificationsSeenAt] = React.useState(0);
  const [notificationsSettingsVisible, setNotificationsSettingsVisible] = React.useState(false);
  const [editingDocumentId, setEditingDocumentId] = React.useState<string | null>(null);
  const [securitySettingsVisible, setSecuritySettingsVisible] = React.useState(false);
  const [editProfileVisible, setEditProfileVisible] = React.useState(false);
  const [skillsManagerVisible, setSkillsManagerVisible] = React.useState(false);
  const [deleteAccountVisible, setDeleteAccountVisible] = React.useState(false);
  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [updatingPassword, setUpdatingPassword] = React.useState(false);
  // Real permission state of the phone; there are no per-topic preferences on the server.
  const [notifPermission, setNotifPermission] = React.useState<'granted' | 'denied' | 'unknown'>('unknown');
  const [fontTimeout, setFontTimeout] = React.useState(false);
  const [splashDone, setSplashDone] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => setFontTimeout(true), 4000);
    return () => clearTimeout(timer);
  }, []);
  const [supportModalVisible, setSupportModalVisible] = React.useState(false);
  const [balance, setBalance] = React.useState(0);
  const [bonusCoins, setBonusCoins] = React.useState(0);
  // Application credits from packs (modèle v2), shown where the old AI credits were.
  const [iaCredits, setIaCredits] = React.useState(0);
  const [transactions, setTransactions] = React.useState<Transaction[]>([]);
  const [purchasedDocuments, setPurchasedDocuments] = React.useState<string[]>([]);
  const [purchasedPacks, setPurchasedPacks] = React.useState<string[]>([]);
  const [pdfDocuments, setPdfDocuments] = React.useState<CampusDocument[]>([]);
  const [pdfPacks, setPdfPacks] = React.useState<CampusPdfPack[]>([]);
  const [documentsLoading, setDocumentsLoading] = React.useState(true);
  const [documentsError, setDocumentsError] = React.useState('');
  const [purchasingDocumentId, setPurchasingDocumentId] = React.useState<string | null>(null);
  const [purchasingPackId, setPurchasingPackId] = React.useState<string | null>(null);
  const [rechargeVisible, setRechargeVisible] = React.useState(false);
  const [shareVisible, setShareVisible] = React.useState(false);
  const [contributionsVisible, setContributionsVisible] = React.useState(false);
  const syncAccountRef = React.useRef<() => void>(() => undefined);
  // Stable for MyContributionsScreen's effect; points at the latest sync.
  const refreshAfterContributions = React.useCallback(() => syncAccountRef.current(), []);
  const [rechargeAmount, setRechargeAmount] = React.useState('1000');
  const [provider, setProvider] = React.useState<'MTN MoMo' | 'Orange Money'>('MTN MoMo');
  const [insufficientVisible, setInsufficientVisible] = React.useState(false);
  const [accountVisible, setAccountVisible] = React.useState(false);
  const [authVisible, setAuthVisible] = React.useState(false);
  const [authMode, setAuthMode] = React.useState<'sign-in' | 'sign-up' | 'reset' | 'reset-code' | 'new-password' | 'verify-email'>('sign-in');
  // Latest auth step, readable after an await: a slow request must not override a step the
  // student already left (e.g. "Retour à la connexion" tapped while the code is being sent).
  const authModeRef = React.useRef(authMode);
  authModeRef.current = authMode;
  const [authPasswordConfirm, setAuthPasswordConfirm] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [authEmail, setAuthEmail] = React.useState('');
  const [authPassword, setAuthPassword] = React.useState('');
  const [authName, setAuthName] = React.useState('');
  const [authLoading, setAuthLoading] = React.useState(false);
  const [authNotice, setAuthNotice] = React.useState('');
  const [authCapabilities, setAuthCapabilities] = React.useState<AuthCapabilities>({ passwordReset: false, emailOtp: false, google: false });
  // Sign-up waits for the real capabilities: without them it would skip the e-mail code.
  const authCapabilitiesLoaded = React.useRef(false);
  const pushTokenRef = React.useRef<string | null>(null);
  const [authOtp, setAuthOtp] = React.useState('');
  const [otpCooldown, setOtpCooldown] = React.useState(0);
  const [otpContext, setOtpContext] = React.useState<'sign-up' | 'sign-in'>('sign-up');

  // Resend countdown for email OTP codes.
  React.useEffect(() => {
    if (otpCooldown <= 0) return;
    const timer = setTimeout(() => setOtpCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);
  const [onboardingVisible, setOnboardingVisible] = React.useState(false);
  const [isOnboardingCompleted, setIsOnboardingCompleted] = React.useState<boolean>(() => {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      return (
        localStorage.getItem(ONBOARDING_COMPLETED_KEY) === '1' ||
        localStorage.getItem(onboardingStorageKey) === '1'
      );
    }
    return false;
  });
  // Closing screen of the onboarding: kept on screen although the profile is already saved.
  const [onboardingClosing, setOnboardingClosing] = React.useState(false);
  const [onboardingIndex, setOnboardingIndex] = React.useState(0);
  const [studentSession, setStudentSession] = React.useState<StudentSession | null>(null);
  const [studentProfile, setStudentProfile] = React.useState<StudentProfile | null>(null);
  React.useEffect(() => {
    setWatermarkIdentity(studentProfile?.name, studentProfile?.email);
  }, [studentProfile?.name, studentProfile?.email]);
  const [syncingAccount, setSyncingAccount] = React.useState(false);
  const [clientTab, setClientTab] = React.useState<ClientCatalogTab>('packs');
  const [activeSection, setActiveSection] = React.useState<AppSection>(sectionFromAddress);
  const [readingDocument, setReadingDocument] = React.useState<CampusDocument | null>(null);
  const [isSessionRestoring, setIsSessionRestoring] = React.useState(true);
  const [rechargePhone, setRechargePhone] = React.useState('');
  const [rechargeLoading, setRechargeLoading] = React.useState(false);
  const [pollingMessage, setPollingMessage] = React.useState('');
  const [rechargePaymentUrl, setRechargePaymentUrl] = React.useState<string | null>(null);
  const rechargePollRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const rechargeWakeRef = React.useRef<(() => void) | null>(null);
  const [updateAvailable, setUpdateAvailable] = React.useState(false);
  const [updateLoading, setUpdateLoading] = React.useState(false);
  const [notifications, setNotifications] = React.useState<Array<{
    id: string;
    title: string;
    body: string;
    receivedAt: string;
    data?: unknown;
    read?: boolean;
  }>>([]);
  // Unread count of the server inbox (null until it answered once).
  const [serverUnread, setServerUnread] = React.useState<number | null>(null);
  // Offer to open in the stages screen (tap on a « nouveau stage » notification).
  const [focusJobId, setFocusJobId] = React.useState<string | null>(null);
  // Stable object: StagesScreen re-scores its list whenever this identity changes.
  const stagesStudentProfile = React.useMemo(
    () => ({
      // Real values only: these feed the CV / application sent to recruiters and exact matching.
      fullName: studentProfile?.name || '',
      email: studentProfile?.email || '',
      phoneWhatsapp: studentProfile?.whatsappPhone || studentProfile?.phone,
      major: studentProfile?.faculty || '',
      educationLevel: studentProfile?.level || '',
      university: studentProfile?.university || '',
      skills: studentProfile?.skills ?? [],
      tokens: iaCredits,
    }),
    [studentProfile, iaCredits],
  );
  // Why this phone gets no push (shown in the notification settings), or null.
  const [pushIssue, setPushIssue] = React.useState<string | null>(null);
  const [pushRegistered, setPushRegistered] = React.useState(false);
  const [pushBusy, setPushBusy] = React.useState(false);
  // Daily reminders, chosen by the student (null until the server answered).
  const [remindersOn, setRemindersOn] = React.useState<boolean | null>(null);
  const [pushTestState, setPushTestState] = React.useState<{ ok: boolean; message: string } | null>(null);

  // ── Effects ──────────────────────────────────────────────────────────────
  // Asks the phone for permission (once) and sends the Expo push token to the API.
  const registerForPush = React.useCallback(async (askPermission: boolean) => {
    if (Platform.OS === 'web') return;
    setPushBusy(true);
    setPushTestState(null);
    try {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Campus 360',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: stitchColors.sienna,
        });
      }
      const current = await Notifications.getPermissionsAsync();
      let granted = current.granted;
      if (!granted && askPermission && current.canAskAgain) {
        granted = (await Notifications.requestPermissionsAsync()).granted;
      }
      setNotifPermission(granted ? 'granted' : 'denied');
      if (!granted) {
        setPushRegistered(false);
        return;
      }
      const projectId =
        Constants.expoConfig?.extra?.eas?.projectId ??
        Constants.easConfig?.projectId;
      if (!projectId) {
        setPushRegistered(false);
        setPushIssue('Configuration push absente de cette version de l’app (projectId manquant).');
        return;
      }

      let token = '';
      try {
        const tokenResult = await Notifications.getExpoPushTokenAsync({ projectId });
        token = tokenResult.data;
      } catch (tokenError) {
        const raw = tokenError instanceof Error ? tokenError.message : String(tokenError);
        console.warn('[push] token retrieval failed:', raw);
        setPushRegistered(false);
        if (/Default FirebaseApp is not initialized|Firebase|FCM|google-services/i.test(raw)) {
          setPushIssue(
            'L’APK installé sur ton téléphone ne contient pas encore Firebase (FCM). Télécharge la dernière version sur campus360b.site/telecharger pour recevoir les alertes hors de l’app.',
          );
        } else {
          setPushIssue(
            `Impossible d’activer les alertes push sur cet appareil (${raw.slice(0, 140)}). Tes notifications restent visibles dans la cloche.`,
          );
        }
        return;
      }

      pushTokenRef.current = token;
      try {
        await registerPushToken(
          token,
          Platform.OS === 'android' ? 'Android Device' : Platform.OS === 'ios' ? 'iOS Device' : 'Web Device',
          Platform.OS === 'android' ? 'android' : Platform.OS === 'ios' ? 'ios' : 'web',
        );
        setPushRegistered(true);
        setPushIssue(null);
      } catch (apiError) {
        const raw = apiError instanceof Error ? apiError.message : String(apiError);
        console.warn('[push] token server registration failed:', raw);
        setPushRegistered(false);
        setPushIssue(`Appareil prêt, mais l’enregistrement serveur a échoué (${raw.slice(0, 120)}). Appuie sur Réessayer.`);
      }
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error);
      console.warn('[push] registration failed:', raw);
      setPushRegistered(false);
      setPushIssue(`Activation des notifications impossible (${raw.slice(0, 140)}).`);
    } finally {
      setPushBusy(false);
    }
  }, []);

  const handleTestPush = React.useCallback(async () => {
    setPushBusy(true);
    setPushTestState(null);
    try {
      const report = await sendTestPushNotification();
      if (report.ok) {
        setPushTestState({
          ok: true,
          message: `Alerte test envoyée sur ${report.delivered} appareil(s). Si tu ne la vois pas écran verrouillé, désactive l’économie de batterie pour Campus 360.`,
        });
      } else {
        setPushTestState({
          ok: false,
          message: `Envoi non livré (${report.errors.join(', ') || 'erreur Expo/FCM'}). Appuie sur Réessayer l’activation.`,
        });
      }
    } catch (error) {
      setPushTestState({
        ok: false,
        message: error instanceof Error ? error.message : 'Test push impossible.',
      });
    } finally {
      setPushBusy(false);
    }
  }, []);

  // The bell reads the server inbox: notifications survive a restart and appear even
  // when the push could not reach the phone.
  const refreshInbox = React.useCallback(async () => {
    try {
      const inbox = await fetchNotificationsInbox();
      setServerUnread(inbox.unread);
      setNotifications(
        inbox.notifications.map((item) => ({
          id: item.id,
          title: item.title,
          body: item.body,
          receivedAt: item.createdAt,
          data: item.data,
          read: item.read,
        })),
      );
    } catch {
      // Offline: keep what is shown.
    }
  }, []);

  React.useEffect(() => {
    if (!studentSession) return undefined;
    void refreshInbox();
    // Back in the app: without push on this phone, this is what updates the bell.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshInbox();
    });
    return () => subscription.remove();
  }, [studentSession, refreshInbox]);

  React.useEffect(() => {
    if (studentSession) void registerForPush(true);
  }, [studentSession, registerForPush]);

  React.useEffect(() => {
    if (rechargeVisible) {
      const profilePhone = studentProfile?.phone || studentProfile?.whatsappPhone || '';
      setRechargePhone(profilePhone);
      const parsed = parseCameroonMobile(profilePhone);
      if (parsed.ok) setProvider(OPERATOR_LABELS[parsed.operator] as 'MTN MoMo' | 'Orange Money');
    }
  }, [rechargeVisible, studentProfile]);

  // The number decides the operator: switch the toggle as soon as it is recognised.
  const handleRechargePhoneChange = (value: string) => {
    setRechargePhone(value);
    const parsed = parseCameroonMobile(value);
    if (parsed.ok) setProvider(OPERATOR_LABELS[parsed.operator] as 'MTN MoMo' | 'Orange Money');
  };
  const rechargePhoneCheck = parseCameroonMobile(rechargePhone);

  const addNotification = React.useCallback((notif: Notifications.Notification) => {
    const entry = {
      id: notif.request.identifier,
      title: notif.request.content.title || 'Notification',
      body: notif.request.content.body || '',
      receivedAt: new Date(notif.date || Date.now()).toISOString(),
      data: notif.request.content.data,
    };
    setNotifications((prev) => [entry, ...prev.filter((item) => item.id !== entry.id)]);
    // The push is also in the server inbox: reload it to get its id and the unread count.
    void refreshInbox();
  }, [refreshInbox]);

  // Latest tap handler, readable from the listeners registered once at launch.
  const notificationTapRef = React.useRef<(data: unknown) => void>(() => {});
  const pendingNotificationData = React.useRef<unknown>(undefined);

  React.useEffect(() => {
    if (Platform.OS === 'web') return;
    const received = Notifications.addNotificationReceivedListener(addNotification);
    const tapped = Notifications.addNotificationResponseReceivedListener((response) => {
      addNotification(response.notification);
      notificationTapRef.current(response.notification.request.content.data);
    });
    // Notifications still in the phone tray, and the one that opened the app.
    Notifications.getPresentedNotificationsAsync()
      .then((list) => list.forEach(addNotification))
      .catch(() => undefined);
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response) return;
        addNotification(response.notification);
        notificationTapRef.current(response.notification.request.content.data);
      })
      .catch(() => undefined);
    return () => {
      received.remove();
      tapped.remove();
    };
  }, [addNotification]);

  React.useEffect(() => {
    let mounted = true;

    const restoreSession = async () => {
      try {
        // Phone storage only: the server checks the session afterwards, in the background.
        const [isPermCompleted, isIntroSeen, cachedSession] = await Promise.all([
          getOnboardingCompletedPermanently(),
          Platform.OS === 'web'
            ? Promise.resolve(
                typeof localStorage !== 'undefined' &&
                  (localStorage.getItem(introSeenStorageKey) === '1' ||
                    localStorage.getItem(ONBOARDING_COMPLETED_KEY) === '1'),
              )
            : SecureStore.getItemAsync(introSeenStorageKey)
                .then((v) => v === '1')
                .catch(() => false),
          loadCachedStudentSession().catch(() => null),
          // Offers of the last visit: the first screen opens on them.
          hydrateStageJobs().catch(() => undefined),
        ]);

        if (!mounted) return;

        if (isPermCompleted) {
          setIsOnboardingCompleted(true);
          setOnboardingVisible(false);
          setHasSeenOnboarding(true);
        }
        if (isIntroSeen) {
          setHasSeenOnboarding(true);
        }

        const openSession = (storedSession: StudentSession) => {
          setStudentSession(storedSession);
          setStudentProfile({
            id: storedSession.user.id,
            name: storedSession.user.name || 'Étudiant',
            role: storedSession.user.role || 'STUDENT',
            email: storedSession.user.email,
            phone: storedSession.user.phone,
            whatsappPhone: storedSession.user.whatsappPhone,
            university: storedSession.user.university,
            faculty: storedSession.user.faculty,
            level: storedSession.user.level,
            skills: storedSession.user.skills,
          });
          if (storedSession.user.skills && storedSession.user.skills.length > 0) {
            setIsOnboardingCompleted(true);
            setOnboardingVisible(false);
          }
          setHasSeenOnboarding(true);
          // Open the account at once; wallet and purchases refresh in the background.
          setIsSessionRestoring(false);
          void syncStudentAccount(storedSession);
        };

        if (cachedSession) openSession(cachedSession);
        const session = await loadStudentSession();
        if (!mounted) return;
        if (session && session.user.id !== cachedSession?.user.id) {
          if (cachedSession) forgetPersonalData();
          openSession(session);
        } else if (!session && cachedSession) {
          // Expired or revoked on the server: back to the sign-in screen.
          forgetPersonalData();
          setStudentSession(null);
          setStudentProfile(null);
        }
      } catch {
        await clearStudentSession().catch(() => undefined);
      } finally {
        if (mounted) setIsSessionRestoring(false);
      }
    };

    restoreSession();
    refreshDocuments(mounted);
    getAuthCapabilities()
      .then((caps) => { authCapabilitiesLoaded.current = true; setAuthCapabilities(caps); })
      .catch(() => undefined);

    return () => { mounted = false; };
  }, []);

  React.useEffect(() => {
    if (Platform.OS === 'web') return;
    // Skip when running in Expo Go / dev where updates are managed by the packager.
    if (__DEV__ || !Updates.isEnabled) return;
    const checkForUpdates = async () => {
      try {
        const update = await Updates.checkForUpdateAsync();
        if (!update.isAvailable) return;
        // Download silently; the update applies at the next cold start, or right away from the
        // banner. Never reload by itself: it blanked the screen and restarted the app in use.
        await Updates.fetchUpdateAsync().catch(() => undefined);
        setUpdateAvailable(true);
      } catch {}
    };
    checkForUpdates();
  }, []);

  // Anyone who has a session has, by definition, already passed the intro — mark
  // it seen (and persist) so it can never come back after the first connection.
  React.useEffect(() => {
    if (!studentSession) return;
    setHasSeenOnboarding(true);
    (async () => {
      try {
        if (Platform.OS === 'web') {
          if (typeof localStorage !== 'undefined') localStorage.setItem(introSeenStorageKey, '1');
        } else {
          await SecureStore.setItemAsync(introSeenStorageKey, '1');
        }
      } catch {}
    })();
  }, [studentSession]);

  React.useEffect(() => {
    if (!studentSession) { setOnboardingVisible(false); return; }
    if (isOnboardingCompleted || (studentSession.user.skills && studentSession.user.skills.length > 0)) {
      setIsOnboardingCompleted(true);
      setOnboardingVisible(false);
      return;
    }
    let active = true;
    const checkOnboarding = async () => {
      try {
        const completed = await getOnboardingCompletedPermanently();
        if (active) {
          setOnboardingVisible(!completed);
          if (completed) setIsOnboardingCompleted(true);
        }
      } catch {
        if (active) setOnboardingVisible(false);
      }
    };
    checkOnboarding();
    return () => { active = false; };
  }, [studentSession]);

  // ── Handlers (copied verbatim from App.tsx) ──────────────────────────────
  const refreshDocuments = async (mounted = true, force = false) => {
    setDocumentsLoading(true);
    setDocumentsError('');
    // Catalogue of the last visit first; the server answer replaces it.
    void readStoredPdfCatalog().then((stored) => {
      if (!stored || !mounted) return;
      setPdfDocuments((current) => (current.length > 0 ? current : stored.documents));
      setPdfPacks((current) => (current.length > 0 ? current : stored.packs));
    });
    listPublishedPdfCatalog({ force })
      .then(({ documents, packs }) => {
        if (mounted) setPdfDocuments(documents);
        if (mounted) setPdfPacks(packs);
        recordPdfAnalyticsEvent({ eventType: 'catalog_view', accessToken: studentSession ? 'better-auth' : undefined, metadata: { documentCount: documents.length, packCount: packs.length } });
      })
      .catch((error) => {
        // What is already on screen stays there without a connection.
        if (mounted) setDocumentsError(error instanceof Error ? error.message : 'Chargement impossible.');
      })
      .finally(() => { if (mounted) setDocumentsLoading(false); });
  };

  syncAccountRef.current = () => void syncStudentAccount(studentSession ?? undefined);
  // Coins of the daily visit: asked at every sync, credited once a day by the server.
  const collectDailyVisit = async (): Promise<{ balance: number; amount: number } | null> => {
    try {
      const claim = await claimBonus('login');
      if (!claim.granted) return null;
      showToast(`+${claim.amount} coins pour ta connexion du jour.`, 'success');
      return { balance: claim.balance, amount: claim.amount };
    } catch {
      return null; // Offline or server busy: the next sync asks again.
    }
  };

  // Solde en temps réel : bonus, achat ou recharge confirmée s'affichent sans rafraîchir.
  const signedIn = !!studentSession;
  // The stream only carries the balance: the offered part is read again after each change.
  const showBalance = (next: number, skipAccountRefetch = false) => {
    setBalance(next);
    if (!skipAccountRefetch) {
      void getStudentAccount().then((account) => setBonusCoins(account.wallet.bonusCoins ?? 0)).catch(() => undefined);
    }
  };
  React.useEffect(() => (signedIn ? subscribeWallet((next) => showBalance(next)) : undefined), [signedIn]);

  const syncStudentAccount = async (_session?: StudentSession): Promise<boolean> => {
    setSyncingAccount(true);
    try {
      // Load account and pack credits in parallel instead of sequentially.
      const [account, offersState] = await Promise.all([
        getStudentAccount(),
        fetchOffers().catch(() => null),
      ]);
      // Daily login coins only add bonusCoins; apply locally instead of refetching the full account.
      void collectDailyVisit().then((claim) => {
        if (claim !== null) {
          setBalance(claim.balance);
          setBonusCoins((prev) => Math.min(claim.balance, prev + claim.amount));
        }
      });
      setStudentProfile(account.user);
      if (account.user?.skills && account.user.skills.length > 0) {
        setIsOnboardingCompleted(true);
        setOnboardingVisible(false);
        void setOnboardingCompletedPermanent();
      }
      setBalance(account.wallet.balanceCoins);
      setBonusCoins(account.wallet.bonusCoins ?? 0);
      setIaCredits(offersState?.credits ?? 0);
      setFreeLaunch(account.wallet.freeLaunch === true, account.wallet.freeLaunchUntil ?? null);
      setPurchasedDocuments(account.purchasedDocumentIds);
      setPurchasedPacks(account.purchasedPackIds);
      setTransactions(
        account.transactions.map((row) => ({
          id: row.id,
          label: row.type === 'bonus'
            ? bonusLabel(row.reference_id)
            : row.type === 'purchase' && /^(doc-full|workshop):/.test(row.reference_id ?? '')
            ? 'Rédaction IA'
            : row.type === 'pack_purchase'
            ? 'Achat de pack'
            : row.type === 'pass_purchase'
            ? 'Pass Révision'
            : row.type === 'purchase'
            ? row.reference_title
              ? `${row.reference_kind === 'pack' ? 'Pack' : 'PDF'} - ${row.reference_title}`
              : `Achat PDF ${row.reference_id ?? ''}`.trim()
            : row.type === 'topup'
              ? 'Recharge wallet PDF'
              : row.type === 'withdrawal'
                ? 'Retrait wallet'
                : row.type === 'contribution_reward'
                  ? 'Récompense contribution PDF'
                  : 'Commission PDF',
          amount: row.amount_coins,
          type: row.type,
          status: row.status,
          date: new Date(row.created_at).toLocaleDateString('fr-CM', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }),
        })),
      );
      return true;
    } catch (err) {
      console.warn('[AppShell] syncStudentAccount offline fallback:', err);
      return false;
    } finally { setSyncingAccount(false); }
  };

  const submitAuth = async () => {
    const email = authEmail.trim();
    const password = authPassword.trim();
    const name = authName.trim();

    const otp = authOtp.replace(/\D/g, '');

    if (authMode === 'verify-email') {
      if (otp.length !== 6) { AppAlert.alert('Code de confirmation', 'Entre les 6 chiffres reçus par email.'); return; }
      setAuthLoading(true);
      try {
        const session = await verifyStudentEmailOtp(email, otp);
        if (!session) {
          // Verified, but no session was opened: let the student sign in normally.
          setAuthOtp('');
          setAuthMode('sign-in');
          setAuthNotice('Email confirmé. Connecte-toi pour continuer.');
          return;
        }
        await completeAuthenticatedSession(session, otpContext === 'sign-up');
      } catch (error) {
        AppAlert.alert('Code invalide', error instanceof Error ? error.message : 'Demande un nouveau code.');
      } finally { setAuthLoading(false); }
      return;
    }

    // Step 2 of reset: the code is checked alone, before any password is asked.
    if (authMode === 'reset-code') {
      if (otp.length !== 6) { AppAlert.alert('Code de vérification', 'Entre les 6 chiffres reçus par email.'); return; }
      setAuthLoading(true);
      try {
        await checkStudentPasswordResetOtp(email, otp);
        setAuthPassword('');
        setAuthPasswordConfirm('');
        setAuthMode('new-password');
        setAuthNotice('Code validé. Choisis ton nouveau mot de passe.');
      } catch (error) {
        AppAlert.alert('Code invalide', error instanceof Error ? error.message : 'Demande un nouveau code.');
      } finally { setAuthLoading(false); }
      return;
    }

    // Step 3 of reset: new password + confirmation, sent together with the code.
    if (authMode === 'new-password') {
      if (otp.length !== 6) { AppAlert.alert('Code de vérification', 'Le code a expiré ou est absent. Redemande un code.'); return; }
      if (password.length < 8) { AppAlert.alert('Nouveau mot de passe', 'Choisis au moins 8 caractères.'); return; }
      if (password !== authPasswordConfirm.trim()) { AppAlert.alert('Nouveau mot de passe', 'Les deux mots de passe ne sont pas identiques.'); return; }
      setAuthLoading(true);
      try {
        await resetStudentPassword(email, otp, password);
        setAuthOtp('');
        setAuthPassword('');
        setAuthPasswordConfirm('');
        setAuthMode('sign-in');
        setAuthNotice('Mot de passe modifié. Tu peux te connecter.');
      } catch (error) {
        AppAlert.alert('Code invalide', error instanceof Error ? error.message : 'Demande un nouveau code.');
      } finally { setAuthLoading(false); }
      return;
    }

    if (!email) { AppAlert.alert('Connexion', 'Entre ton email.'); return; }
    if ((authMode === 'sign-in' || authMode === 'sign-up') && !password) { AppAlert.alert('Connexion', 'Entre ton mot de passe.'); return; }
    if (authMode === 'sign-up' && name.length < 2) { AppAlert.alert('Création du compte', 'Entre ton nom.'); return; }
    if (authMode === 'sign-up' && password.length < 8) { AppAlert.alert('Création du compte', 'Choisis un mot de passe d’au moins 8 caractères.'); return; }
    if (authMode === 'sign-up' && password !== authPasswordConfirm.trim()) { AppAlert.alert('Création du compte', 'Les deux mots de passe ne sont pas identiques.'); return; }

    setAuthLoading(true);
    setAuthNotice('');
    try {
      if (authMode === 'reset') {
        await requestStudentPasswordReset(email);
        if (authModeRef.current !== 'reset') return; // The student navigated away meanwhile.
        setAuthOtp('');
        setAuthPassword('');
        setOtpCooldown(OTP_RESEND_COOLDOWN_SECONDS);
        setAuthMode('reset-code');
        setAuthNotice(`Si un compte existe pour ${email}, un code à 6 chiffres vient de partir par email.`);
        return;
      }
      let capabilities = authCapabilities;
      if (authMode === 'sign-up' && !authCapabilitiesLoaded.current) {
        capabilities = await getAuthCapabilities().catch(() => {
          throw new Error('Inscription momentanément indisponible. Vérifie ta connexion et réessaie.');
        });
        authCapabilitiesLoaded.current = true;
        setAuthCapabilities(capabilities);
      }
      const session =
        authMode === 'sign-in'
          ? await signInStudent(email, password)
          : await signUpStudent(
              email,
              password,
              name,
              undefined,
              { requireEmailVerification: Boolean(capabilities.emailOtp) },
            );
      if (!session) {
        openOtpStep(email, authMode === 'sign-up' ? 'sign-up' : 'sign-in');
        return;
      }
      await completeAuthenticatedSession(session, authMode === 'sign-up');
    } catch (error) {
      if (error instanceof EmailVerificationRequiredError) {
        // Legacy/unverified account: the server already emailed a code on this sign-in attempt.
        openOtpStep(error.email, 'sign-in');
        return;
      }
      AppAlert.alert('Connexion impossible', error instanceof Error ? error.message : 'Réessaie dans un instant.');
    } finally { setAuthLoading(false); }
  };

  const openOtpStep = (email: string, context: 'sign-up' | 'sign-in') => {
    setOtpContext(context);
    setAuthOtp('');
    setOtpCooldown(OTP_RESEND_COOLDOWN_SECONDS);
    setAuthMode('verify-email');
    setAuthNotice(`Nous avons transmis un code à 6 chiffres à ${email}. Il expire dans 10 minutes.`);
  };

  // Data saved by the pre-application sheet (WhatsApp, studies, skills): keep the shell profile in sync
  // so the sheet is not shown again on the next application.
  const applyApplicationProfilePatch = (patch: ApplicationProfilePatch) => {
    setStudentProfile((prev) => (prev ? {
      ...prev,
      whatsappPhone: patch.whatsappPhone || prev.whatsappPhone,
      phone: prev.phone || patch.whatsappPhone,
      faculty: patch.faculty || prev.faculty,
      level: patch.level || prev.level,
      skills: patch.skills.length > 0 ? patch.skills : prev.skills,
    } : prev));
  };

  // Shared ending for every successful authentication (password, OTP, sign-up).
  const completeAuthenticatedSession = async (session: StudentSession, isNewAccount: boolean) => {
    setStudentSession(session);
    // The name is stored at sign-up; studies are collected by the onboarding right after.
    const synced = await syncStudentAccount(session);
    setAuthOtp('');
    setAuthNotice('');
    setAuthVisible(false);
    setActiveSection(sectionFromAddress());
    if (!synced) {
      AppAlert.alert('Connecté', "Ton solde n'a pas pu être chargé. Touche « Synchroniser le compte » dans ton profil.");
    } else if (!isNewAccount) {
      showToast('Content de te revoir.', 'success', 'Connecté');
    }
  };

  const resendAuthOtp = async () => {
    const email = authEmail.trim();
    if (!email || otpCooldown > 0) return;
    setAuthLoading(true);
    try {
      if (authMode === 'reset-code' || authMode === 'new-password') await requestStudentPasswordReset(email);
      else await resendStudentEmailOtp(email);
      setOtpCooldown(OTP_RESEND_COOLDOWN_SECONDS);
      setAuthNotice(`Nouveau code transmis à ${email}.`);
    } catch (error) {
      AppAlert.alert('Code non transmis', error instanceof Error ? error.message : 'Réessaie dans un instant.');
    } finally { setAuthLoading(false); }
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthNotice('');
    try {
      const session = await signInWithGoogle();
      if (!session) { setAuthNotice('Erreur lors de la connexion Google.'); return; }
      setStudentSession(session);
      await syncStudentAccount(session);
      setAuthVisible(false);
      setActiveSection('home');
      showToast('Connexion avec Google réussie.', 'success', 'Connecté');
    } catch (error) {
      AppAlert.alert('Connexion impossible', error instanceof Error ? error.message : 'Réessaie dans un instant.');
    } finally { setAuthLoading(false); }
  };

  const finishOnboarding = async () => {
    setIsOnboardingCompleted(true);
    setOnboardingVisible(false);
    await setOnboardingCompletedPermanent();
  };

  const signOutStudent = async () => {
    setOnboardingClosing(false);
    // Before the session is cleared: the server only removes the token of this account.
    if (pushTokenRef.current) await unregisterPushToken(pushTokenRef.current);
    pushTokenRef.current = null;
    setStudentSession(null);
    setNotifications([]);
    setServerUnread(null);
    forgetPersonalData();
    await clearStudentSession().catch(() => undefined);
    setStudentProfile(null);
    setPurchasedDocuments([]); setPurchasedPacks([]);
    setBalance(0); setBonusCoins(0); setIaCredits(0);
    setTransactions([]);
    setAccountVisible(false);
    setActiveSection('home');
    setAuthMode('sign-in');
    setAuthNotice('');
  };

  const handleUpdatePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) { AppAlert.alert('Changement de mot de passe', 'Remplis les trois champs.'); return; }
    if (newPassword.length < 8) { AppAlert.alert('Changement de mot de passe', 'Le nouveau mot de passe doit faire au moins 8 caractères.'); return; }
    if (newPassword !== confirmPassword) { AppAlert.alert('Changement de mot de passe', 'Les nouveaux mots de passe ne correspondent pas.'); return; }
    setUpdatingPassword(true);
    try {
      await changeStudentPassword(currentPassword, newPassword);
      AppAlert.alert('Succès', 'Ton mot de passe est à jour.');
      setSecuritySettingsVisible(false);
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
    } catch (error) { AppAlert.alert('Erreur', error instanceof Error ? error.message : 'Impossible de changer le mot de passe.'); }
    finally { setUpdatingPassword(false); }
  };

  // Model v2 (contexte.md §19): every PDF is free to read, there is nothing to buy.
  const buyDocument = (document: CampusDocument) => {
    setPurchasedDocuments((current) => (current.includes(document.id) ? current : [document.id, ...current]));
    setReadingDocument(document);
  };

  // A pack is a selection of free PDFs: opening it adds them all to the library.
  const buyPack = (pack: CampusPdfPack) => {
    setPurchasedPacks((current) => (current.includes(pack.id) ? current : [pack.id, ...current]));
    setPurchasedDocuments((current) => Array.from(new Set([...pack.documentIds, ...current])));
    showToast(`Les ${pack.documentCount} PDF de « ${pack.title} » sont gratuits et dans ta bibliothèque.`, 'success', 'Pack ajouté');
  };

  const rechargeWallet = async () => {
    const amount = Number.parseInt(rechargeAmount, 10);
    if (!Number.isFinite(amount) || amount < 500) { AppAlert.alert('Montant invalide', 'Le minimum de recharge est 500 FCFA.'); return; }
    if (!studentSession) { setAuthMode('sign-in'); setAuthNotice('Connecte-toi pour recharger ton wallet PDF.'); setAuthVisible(true); return; }
    const parsedPhone = parseCameroonMobile(rechargePhone);
    if (!parsedPhone.ok) { AppAlert.alert('Numéro invalide', parsedPhone.error); return; }
    const mismatch = operatorMismatchMessage(parsedPhone.operator, provider === 'Orange Money' ? 'orange' : 'mtn');
    if (mismatch) { AppAlert.alert('Opérateur différent', mismatch); return; }
    try {
      setRechargeLoading(true);
      setPollingMessage('Initialisation de la transaction...');
      const res = await topUpStudentWallet(amount, provider, parsedPhone.e164);
      const reference = res.reference;
      setRechargePaymentUrl(res.paymentUrl || null);
      let attempts = 0;
      const maxAttempts = 60;
      setPollingMessage(
        `Valide sur ton téléphone le débit de ${formatCoins(res.debitedAmount ?? amount)} FCFA${res.debitedAmount ? ', frais compris' : ', plus les frais de ton opérateur'}.`,
      );

      if (res.paymentUrl) {
        try {
          void WebBrowser.openBrowserAsync(res.paymentUrl);
        } catch {
          Linking.openURL(res.paymentUrl).catch(() => {});
        }
      }

      let checking = false;
      let settled = false;
      const stopWatching = () => {
        settled = true;
        rechargeWakeRef.current?.();
        rechargeWakeRef.current = null;
      };
      const checkStatus = async () => {
        if (checking || settled) return;
        checking = true;
        try {
          const statusRes = await checkTopUpStatus(reference);
          if (settled) return;
          if (statusRes.status === 'success') {
            stopWatching();
            clearInterval(pollInterval);
            rechargePollRef.current = null;
            setRechargeLoading(false);
            setPollingMessage('');
            setRechargeVisible(false);
            try {
              void WebBrowser.dismissBrowser();
            } catch {}
            if (statusRes.balanceCoins !== undefined) setBalance(statusRes.balanceCoins);
            await syncStudentAccount(studentSession);
            AppAlert.alert('Recharge réussie', `${formatCoins(amount)} FCFA ajoutés via ${provider}.`);
          } else if (statusRes.status === 'failed') {
            stopWatching();
            clearInterval(pollInterval);
            rechargePollRef.current = null;
            setRechargeLoading(false);
            setPollingMessage('');
            AppAlert.alert(
              'Paiement non validé',
              statusRes.failureMessage ||
                (provider === 'Orange Money'
                  ? `La transaction a été rejetée ou a expiré. Avec Orange Money, compose ${ORANGE_MONEY_APPROVAL_USSD} pour valider, ou rouvre la page de paiement SasPay.`
                  : 'La transaction a été rejetée ou a expiré. Vérifie ton solde MTN MoMo, ou rouvre la page de paiement SasPay.'),
            );
          } else if (attempts >= maxAttempts) {
            stopWatching();
            clearInterval(pollInterval);
            rechargePollRef.current = null;
            setRechargeLoading(false);
            setPollingMessage('');
            AppAlert.alert('Paiement en attente', "L'opérateur n'a pas encore répondu. Ton solde se met à jour dès qu'il confirme.");
          }
        } catch {} finally {
          checking = false;
        }
      };
      const pollInterval = setInterval(() => {
        attempts++;
        void checkStatus();
      }, 3000);
      rechargePollRef.current = pollInterval;
      // Le serveur signale le changement : on vérifie tout de suite, sans attendre le prochain tour.
      rechargeWakeRef.current?.();
      rechargeWakeRef.current = subscribeWallet(() => void checkStatus());
    } catch (error) {
      setRechargeLoading(false);
      setPollingMessage('');
      AppAlert.alert('Recharge impossible', error instanceof Error ? error.message : 'Réessayez dans un instant.');
    }
  };

  const cancelRechargePolling = () => {
    rechargeWakeRef.current?.();
    rechargeWakeRef.current = null;
    if (rechargePollRef.current) {
      clearInterval(rechargePollRef.current);
      rechargePollRef.current = null;
    }
    try {
      void WebBrowser.dismissBrowser();
    } catch {}
    setRechargeLoading(false);
    setPollingMessage('');
    setRechargeVisible(false);
  };

  React.useEffect(() => () => {
    if (rechargePollRef.current) clearInterval(rechargePollRef.current);
    rechargeWakeRef.current?.();
  }, []);

  const handleDownloadUpdate = async () => {
    setUpdateLoading(true);
    try {
      await Updates.fetchUpdateAsync();
      await Updates.reloadAsync();
    } catch { AppAlert.alert('Erreur', 'Impossible de télécharger la mise à jour.'); setUpdateLoading(false); }
  };

  // ── Derived state ────────────────────────────────────────────────────────
  // 100 % wallet: a PDF is owned only when bought (individually or via a pack).
  const effectivePurchasedDocuments = purchasedDocuments;
  const ownedLibrary = React.useMemo(
    () => pdfDocuments.filter((d) => effectivePurchasedDocuments.includes(d.id)),
    [pdfDocuments, effectivePurchasedDocuments],
  );
  const openSection = (section: AppSection) => {
    if (section === 'home') { setActiveSection(section); setClientTab('packs'); return; }
    if (section === 'explore') { setActiveSection(section); setClientTab('catalog'); return; }
    if (section === 'library') {
      if (!studentSession) { setActiveSection('account'); setAuthMode('sign-in'); setAuthNotice('Connecte-toi pour ouvrir ta bibliothèque.'); setAuthVisible(true); return; }
      setActiveSection(section); setClientTab('library'); return;
    }
    if (section === 'documents') {
      if (!studentSession) { setActiveSection('account'); setAuthMode('sign-in'); setAuthNotice('Connecte-toi pour rédiger tes documents.'); setAuthVisible(true); return; }
      setActiveSection(section); return;
    }
    if (section === 'premium') { setActiveSection('account'); setRechargeVisible(true); return; }
    setActiveSection(section);
  };
  // Stable handlers for memoized screens (must stay above the early returns below).
  const openSectionStable = useLatestCallback(openSection);
  useWebHistory(activeSection, openSectionStable);
  const openNavSectionStable = React.useCallback((key: string) => openSectionStable(key as AppSection), [openSectionStable]);
  const goStages = React.useCallback(() => openSectionStable('stages'), [openSectionStable]);
  const openOfferStable = React.useCallback((jobId: string) => { setFocusJobId(jobId); openSectionStable('stages'); }, [openSectionStable]);
  const goApplications = React.useCallback(() => openSectionStable('applications'), [openSectionStable]);
  const goDocuments = React.useCallback(() => openSectionStable('documents'), [openSectionStable]);
  const goResources = React.useCallback(() => openSectionStable('resources'), [openSectionStable]);
  const goAccount = React.useCallback(() => openSectionStable('account'), [openSectionStable]);
  const goPremium = React.useCallback(() => openSectionStable('premium'), [openSectionStable]);
  const openRecharge = React.useCallback(() => setRechargeVisible(true), []);
  const openShare = React.useCallback(() => setShareVisible(true), []);
  const openContributions = React.useCallback(() => setContributionsVisible(true), []);
  const openEditProfile = React.useCallback(() => setEditProfileVisible(true), []);
  const openSkillsManager = React.useCallback(() => setSkillsManagerVisible(true), []);
  const openSecurity = React.useCallback(() => setSecuritySettingsVisible(true), []);
  const openSupport = React.useCallback(() => setSupportModalVisible(true), []);
  const openDeleteAccount = React.useCallback(() => setDeleteAccountVisible(true), []);
  const openSignIn = React.useCallback(() => {
    setAuthMode('sign-in');
    setAuthNotice('');
    setAuthVisible(true);
  }, []);
  const openNotifSettings = React.useCallback(() => {
    Notifications.getPermissionsAsync()
      .then((perm) => setNotifPermission(perm.granted ? 'granted' : 'denied'))
      .catch(() => setNotifPermission('unknown'));
    setRemindersOn(null);
    if (studentSession) fetchRemindersEnabled().then(setRemindersOn).catch(() => undefined);
    setNotificationsSettingsVisible(true);
  }, [studentSession]);
  const toggleReminders = (next: boolean) => {
    setRemindersOn(next);
    saveRemindersEnabled(next).catch(() => {
      setRemindersOn(!next);
      showToast('Réglage non enregistré. Réessaie.', 'error');
    });
  };
  const openBellStable = useLatestCallback(() => {
    setNotificationsVisible(true);
    setNotificationsSeenAt(Date.now());
    if (studentSession) {
      void refreshInbox().then(() => markNotificationsRead()).then(() => setServerUnread(0));
    }
  });
  const refreshDocsStable = useLatestCallback(() => refreshDocuments(true, true));
  const syncAccountStable = useLatestCallback(() => syncStudentAccount(studentSession ?? undefined));
  const buyDocumentStable = useLatestCallback(buyDocument);
  const buyPackStable = useLatestCallback(buyPack);
  const signOutStable = useLatestCallback(signOutStudent);
  const clearFocusJobStable = React.useCallback(() => setFocusJobId(null), []);
  const applyProfilePatchStable = useLatestCallback(applyApplicationProfilePatch);
  const onSplashDone = React.useCallback(() => setSplashDone(true), []);
  const locationNameStable = React.useMemo(
    () =>
      studentProfile?.university
        ? [studentProfile.university, studentProfile.faculty].filter(Boolean).join(' • ')
        : 'Campus 360',
    [studentProfile?.university, studentProfile?.faculty],
  );
  const profileCompleteStable = Boolean(
    studentProfile?.name &&
      studentProfile?.university &&
      studentProfile?.faculty &&
      studentProfile?.level &&
      studentProfile?.skills?.length,
  );
  const studentSkillsStable = studentProfile?.skills ?? EMPTY_SKILLS;

  // The nav bar follows `activeSection` at once; the screen itself renders right after, in an
  // interruptible pass, so a heavy first opening never freezes the tap.
  const shownSection = React.useDeferredValue(activeSection);

  // Main tabs stay mounted once opened; the others mount on demand.
  const [visitedSections, setVisitedSections] = React.useState<AppSection[]>(() => [sectionFromAddress()]);
  React.useEffect(() => {
    if (!KEEP_ALIVE_SECTIONS.includes(shownSection)) return;
    setVisitedSections((prev) => (prev.includes(shownSection) ? prev : [...prev, shownSection]));
  }, [shownSection]);
  const isSectionRendered = (section: AppSection) =>
    shownSection === section || (KEEP_ALIVE_SECTIONS.includes(section) && visitedSections.includes(section));

  // Opens the screen a push notification is about (data.type set by mobile-api sendPushToUser).
  const openFromNotification = (data: unknown) => {
    const type = data && typeof data === 'object' ? (data as { type?: unknown }).type : undefined;
    setNotificationsVisible(false);
    // App opened from a notification: wait for the session to be restored.
    if (!studentSession) { pendingNotificationData.current = data; return; }
    pendingNotificationData.current = undefined;
    if (type === 'job_match') {
      const jobId = (data as { jobId?: unknown }).jobId;
      if (typeof jobId === 'string' && jobId) setFocusJobId(jobId);
      openSection('stages');
    } else if (type === 'job_digest' || type === 'welcome') openSection('stages');
    else if (type === 'STAGE_REPORT') openSection('resources');
    else if (type === 'reminder') {
      const screen = (data as { screen?: unknown }).screen;
      openSection(screen === 'stages' || screen === 'documents' || screen === 'account' ? screen : 'home');
    }
    else if (type === 'wallet_topup' || type === 'share_bonus') { openSection('account'); void syncStudentAccount(studentSession); }
    else if (type === 'purchase' || type === 'pack_purchase') { openSection('library'); void syncStudentAccount(studentSession); }
    else if (type === 'contribution_published') { setContributionsVisible(true); void syncStudentAccount(studentSession); }
    else if (type === 'document_generated') {
      const documentId = (data as { documentId?: unknown }).documentId;
      if (typeof documentId === 'string' && documentId) setEditingDocumentId(documentId);
      else openSection('documents');
    } else if (type === 'application' || type === 'application_status' || type === 'application_followup') openSection('applications');
    else {
      // Admin campaign with a link: web pages only.
      const url = data && typeof data === 'object' ? (data as { url?: unknown }).url : undefined;
      if (typeof url === 'string' && /^https:\/\//i.test(url)) Linking.openURL(url).catch(() => undefined);
    }
  };
  notificationTapRef.current = openFromNotification;
  React.useEffect(() => {
    if (studentSession && pendingNotificationData.current !== undefined) {
      notificationTapRef.current(pendingNotificationData.current);
    }
  }, [studentSession]);
  const unreadNotifications = React.useMemo(
    () => serverUnread ?? notifications.filter((notif) => new Date(notif.receivedAt).getTime() > notificationsSeenAt).length,
    [serverUnread, notifications, notificationsSeenAt],
  );

  // ── Render ────────────────────────────────────────────────────────────────
  const fontsReady = Boolean(fontsLoaded || fontError || fontTimeout);
  const bootReady = fontsReady && !isSessionRestoring;

  if (bootReady && editingDocumentId) {
    const { DocumentEditorScreen } = require('./features/documents/DocumentEditorScreen');
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: stitchColors.background }}>
        <StatusBar barStyle="dark-content" />
        <DocumentEditorScreen
          documentId={editingDocumentId}
          onClose={() => { setEditingDocumentId(null); void syncStudentAccount(studentSession ?? undefined); }}
          onOpenWallet={() => { setEditingDocumentId(null); goAccount(); openRecharge(); }}
          catalogueDocuments={pdfDocuments}
        />
        <AppAlertHost />
      </SafeAreaView>
    );
  }

  // Computer screen: the menu sits on the left, like any website.
  const wideWeb = Platform.OS === 'web' && windowWidth >= 1024;
  const showAuthGate = !studentSession;
  // Real initials only; while the profile loads the avatar stays empty instead of fake letters.
  const initials = studentProfile?.name?.trim()
    ? studentProfile.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
    : '';

  return (
    <View style={styles.rootFull}>
      <SafeAreaView style={styles.safeArea}>
        <StatusBar
          barStyle="dark-content"
          backgroundColor={splashDone ? stitchColors.surface : stitchColors.paper}
          translucent={false}
        />

        <Toast toast={toast} onDismiss={() => setToast(null)} />
        <AppAlertHost />

        {/* Update Banner */}
        {bootReady && updateAvailable && (
          <View style={{ backgroundColor: stitchColors.surfaceContainerHigh, paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={{ color: stitchColors.ink, fontSize: 14, fontWeight: '600', flex: 1 }}>Nouvelle version disponible !</Text>
            <Pressable onPress={handleDownloadUpdate} disabled={updateLoading} style={{ backgroundColor: stitchColors.paper, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 }}>
              {updateLoading ? <ActivityIndicator size="small" color={stitchColors.ink} /> : <Text style={{ color: stitchColors.ink, fontSize: 13, fontWeight: '700' }}>Mettre à jour</Text>}
            </Pressable>
          </View>
        )}

        {/* Boot wait keeps white fallback behind animated BootSplash so zero flash occurs */}
        {!bootReady ? (
          <View style={styles.bootFallback} />
        ) : !hasSeenOnboarding && !wideWeb ? (
          <IntroSliderScreen
            onFinish={() => {
              setHasSeenOnboarding(true);
              (async () => {
                try {
                  if (Platform.OS === 'web') {
                    if (typeof localStorage !== 'undefined') localStorage.setItem(introSeenStorageKey, '1');
                  } else {
                    await SecureStore.setItemAsync(introSeenStorageKey, '1');
                  }
                } catch {}
              })();
            }}
          />
        ) : showAuthGate ? (
          <AuthScreen
            mode={authMode}
            email={authEmail}
            password={authPassword}
            name={authName}
            loading={authLoading}
            notice={authNotice}
            canGoogle={authCapabilities.google}
            canPasswordReset={authCapabilities.passwordReset}
            passwordConfirm={authPasswordConfirm}
            onPasswordConfirmChange={setAuthPasswordConfirm}
            otp={authOtp}
            otpCooldown={otpCooldown}
            onOtpChange={setAuthOtp}
            onResendOtp={resendAuthOtp}
            onModeChange={(nextMode) => { setAuthNotice(''); setAuthOtp(''); setAuthMode(nextMode); }}
            onEmailChange={setAuthEmail}
            onPasswordChange={setAuthPassword}
            onNameChange={setAuthName}
            onSubmit={submitAuth}
            onGoogle={handleGoogleSignIn}
          />
        ) : studentSession && (onboardingClosing || (!isOnboardingCompleted && (!studentProfile?.skills || studentProfile.skills.length === 0))) ? (
          <OnboardingScreen
            initialName={studentProfile?.name || studentSession.user.name || ''}
            initialUniversity={studentProfile?.university || ''}
            initialFaculty={studentProfile?.faculty || ''}
            initialLevel={studentProfile?.level || ''}
            onSkip={finishOnboarding}
            loadOffersCount={() => fetchStageJobs().then((jobs) => jobs.length)}
            onFinish={() => {
              setOnboardingClosing(false);
              openSectionStable('stages');
            }}
            onCompleteOnboarding={async (onboardingData) => {
              setOnboardingClosing(true);
              await finishOnboarding();
              // Only the study fields are collected here: name comes from sign-up,
              // WhatsApp is asked at the first application.
              const updated: StudentProfile = {
                ...(studentProfile || {
                  id: studentSession.user.id,
                  name: studentSession.user.name || '',
                  email: studentSession.user.email,
                  role: 'STUDENT',
                }),
                university: onboardingData.university,
                faculty: onboardingData.faculty,
                level: onboardingData.level,
                skills: onboardingData.skills,
              };
              setStudentProfile(updated);
              updateStudentProfile({
                university: onboardingData.university,
                faculty: onboardingData.faculty,
                level: onboardingData.level,
                skills: onboardingData.skills,
              }).catch((e) => console.warn('Sync profile error:', e));
              // Welcome message with matched internships + skills stored for new-offer alerts.
              completeStudentOnboarding(onboardingData.skills).catch((e) => console.warn('Onboarding automation error:', e));
            }}
          />
        ) : (
          <View style={[styles.appShell, wideWeb && styles.appShellWide]}>
            {wideWeb && (
              <WebSidebar
                activeSection={activeSection}
                onSelectSection={openNavSectionStable}
                onAimSection={prefetchSection}
                onOpenRecharge={openRecharge}
                onBellPress={openBellStable}
                balance={balance}
                unreadCount={unreadNotifications}
                studentName={studentProfile?.name}
                studentSubline={locationNameStable}
                avatarInitials={initials}
              />
            )}
            <View style={styles.appShellMain}>
            {wideWeb ? (
              <WebPageTitle section={shownSection} />
            ) : shownSection !== 'account' ? (
              <TopBar
                appName="Campus 360"
                onBellPress={openBellStable}
                hasUnread={unreadNotifications > 0}
                unreadCount={unreadNotifications}
                onAvatarPress={goAccount}
                avatarInitials={initials}
                locationName={locationNameStable}
                onLocationPress={goAccount}
                iaCredits={iaCredits}
                onWalletPress={goAccount}
                showSearch={false}
              />
            ) : null}

            {/* Content: chaque onglet principal garde son état et défilement dans son propre calque */}
            <KeyboardSafeView style={styles.stageContainer}>
              {isSectionRendered('stages') && (
                <TabPane active={shownSection === 'stages'}>
                  <StagesScreen
                    focusJobId={focusJobId}
                    onFocusHandled={clearFocusJobStable}
                    studentProfile={stagesStudentProfile}
                    onOpenWallet={goAccount}
                    onOpenApplications={goApplications}
                    onProfileSaved={applyProfilePatchStable}
                  />
                </TabPane>
              )}

              {shownSection === 'applications' && (
                <View style={styles.tabPaneOverlay}>
                  <ApplicationsTimelineScreen
                    studentName={studentProfile?.name || 'Étudiant'}
                    onBack={goAccount}
                    onOpenOffers={goStages}
                  />
                </View>
              )}

              {isSectionRendered('resources') && (
                <TabPane active={shownSection === 'resources'}>
                  <ResourcesScreen
                    documents={pdfDocuments}
                    packs={pdfPacks}
                    purchasedDocumentIds={effectivePurchasedDocuments}
                    purchasedPackIds={purchasedPacks}
                    ownedDocuments={ownedLibrary}
                    documentsLoading={documentsLoading && pdfDocuments.length === 0}
                    documentsError={pdfDocuments.length === 0 ? documentsError : ''}
                    purchasingDocumentId={purchasingDocumentId}
                    purchasingPackId={purchasingPackId}
                    onBuyDocument={buyDocumentStable}
                    onBuyPack={buyPackStable}
                    onOpenPdf={setReadingDocument}
                    onRefreshDocuments={refreshDocsStable}
                    onOpenAssistant={goDocuments}
                    onOpenWallet={openRecharge}
                    onEditDocument={setEditingDocumentId}
                    onSharePdfs={openShare}
                    onOpenContributions={openContributions}
                    onOpenCatalogueDocument={(documentId) => {
                      const found = pdfDocuments.find((d) => d.id === documentId);
                      if (found) setReadingDocument(found);
                    }}
                  />
                </TabPane>
              )}

              {isSectionRendered('home') && (
                <TabPane active={shownSection === 'home'}>
                  <HomeScreen
                    // Another account starts from an empty home, not from the previous student's.
                    key={studentSession?.user.id ?? 'guest'}
                    studentProfile={studentProfile}
                    studentName={studentProfile?.name}
                    studentSkills={studentSkillsStable}
                    profileComplete={profileCompleteStable}
                    balance={balance}
                    iaCredits={iaCredits}
                    transactions={transactions}
                    onRecharge={openRecharge}
                    onStages={goStages}
                    onApplications={goApplications}
                    onProfileSaved={applyProfilePatchStable}
                    onOpenOffer={openOfferStable}
                    onDocuments={goDocuments}
                    onResources={goResources}
                    onProfile={goAccount}
                  />
                </TabPane>
              )}

              {shownSection === 'explore' && (
                <View style={styles.tabPaneOverlay}>
                  <ExploreScreen
                    documents={pdfDocuments}
                    packs={pdfPacks}
                    purchasedDocumentIds={effectivePurchasedDocuments}
                    loading={documentsLoading && pdfDocuments.length === 0}
                    error={pdfDocuments.length === 0 ? documentsError : ''}
                    onBuyDocument={buyDocumentStable}
                    onBuyPack={buyPackStable}
                    purchasingDocumentId={purchasingDocumentId}
                    purchasingPackId={purchasingPackId}
                    onRefresh={refreshDocsStable}
                    onSharePdfs={openShare}
                  />
                </View>
              )}

              {shownSection === 'library' && (
                <View style={styles.tabPaneOverlay}>
                  <LibraryScreen
                    ownedDocuments={ownedLibrary}
                    onOpenDocument={setReadingDocument}
                    onExplore={goResources}
                    onSharePdfs={openShare}
                    onOpenContributions={openContributions}
                  />
                </View>
              )}

              {isSectionRendered('documents') && (
                <TabPane active={shownSection === 'documents'}>
                  <DocumentsScreen
                    onEditDocument={setEditingDocumentId}
                    accountProfile={studentProfile}
                  />
                </TabPane>
              )}

              {isSectionRendered('account') && (
                <TabPane active={shownSection === 'account'}>
                  <ProfileScreen
                    studentProfile={studentProfile}
                    balance={balance}
                    bonusCoins={bonusCoins}
                    iaCredits={iaCredits}
                    transactions={transactions}
                    purchasedDocumentsCount={ownedLibrary.length}
                    syncingAccount={syncingAccount}
                    onEditProfile={openEditProfile}
                    onManageSkills={openSkillsManager}
                    onOpenNotificationsSettings={openNotifSettings}
                    onOpenSecuritySettings={openSecurity}
                    onOpenSupport={openSupport}
                    onSync={syncAccountStable}
                    onRecharge={openRecharge}
                    onPremium={goPremium}
                    onLibrary={goResources}
                    onDocuments={goDocuments}
                    onApplications={goApplications}
                    onSignInPress={openSignIn}
                    onSignOut={signOutStable}
                    onDeleteAccount={openDeleteAccount}
                  />
                </TabPane>
              )}

              {shownSection !== 'stages' && shownSection !== 'applications' && shownSection !== 'resources' && shownSection !== 'premium' && shownSection !== 'account' && shownSection !== 'home' && shownSection !== 'explore' && shownSection !== 'library' && shownSection !== 'documents' ? (
                <ScrollView style={styles.tabPaneOverlay} showsVerticalScrollIndicator={false}>
                  <PdfStudentSection
                    documents={pdfDocuments}
                    packs={pdfPacks}
                    purchasedDocumentIds={effectivePurchasedDocuments}
                    purchasedPackIds={purchasedPacks}
                    onBuyDocument={buyDocument}
                    onBuyPack={buyPack}
                    formatCoins={formatCoins}
                    accessToken={studentSession ? 'better-auth' : undefined}
                    loading={documentsLoading && pdfDocuments.length === 0}
                    error={pdfDocuments.length === 0 ? documentsError : ''}
                    purchasingDocumentId={purchasingDocumentId}
                    purchasingPackId={purchasingPackId}
                    onRefresh={refreshDocsStable}
                    externalTab={shownSection === 'explore' ? 'packs' : 'library'}
                  />
                </ScrollView>
              ) : null}
            </KeyboardSafeView>

            {readingDocument ? (
              <SimplePdfReaderModal
                document={readingDocument}
                accessToken={studentSession ? 'better-auth' : undefined}
                onClose={() => setReadingDocument(null)}
              />
            ) : null}

            {shareVisible ? (
              <SharePdfsModal
                visible={shareVisible}
                onClose={() => setShareVisible(false)}
                onOpenContributions={() => {
                  setShareVisible(false);
                  setContributionsVisible(true);
                }}
                onOpenDocument={(documentId) => {
                  const doc = pdfDocuments.find((d) => d.id === documentId);
                  if (doc) {
                    setShareVisible(false);
                    setReadingDocument(doc);
                  }
                }}
              />
            ) : null}

            {contributionsVisible ? (
              <MyContributionsScreen
                visible={contributionsVisible}
                onClose={() => setContributionsVisible(false)}
                onShare={() => {
                  setContributionsVisible(false);
                  setShareVisible(true);
                }}
                onRefreshAccount={refreshAfterContributions}
              />
            ) : null}

            {/* BottomNav */}
            {!keyboardOpen && !wideWeb && (
              <BottomNav
                activeSection={activeSection}
                onPress={openNavSectionStable}
              />
            )}
            </View>
          </View>
        )}

        {/* ── Modals ── */}

        {/* Account Modal */}
        {accountVisible && (
          <Modal transparent animationType="slide" visible>
            <ModalCard>
              <Text style={styles.modalTitle}>Mon compte</Text>
              <View style={styles.accountHeader}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{initials}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{studentProfile?.name ?? 'Étudiant Campus 360'}</Text>
                  <Text style={{ ...stitchTypography.bodyMd, color: stitchColors.onSurfaceVariant }}>{studentProfile?.email ?? studentSession?.user.email ?? 'Connecte'}{syncingAccount ? ' - sync...' : ''}</Text>
                </View>
              </View>
              <View style={styles.walletPanel}>
                <View style={styles.walletPanelTop}>
                  <Text style={styles.kicker}>Solde du wallet</Text>
                  <Pressable onPress={() => syncStudentAccount(studentSession ?? undefined)}>
                    <Text style={styles.inlineUtilityText}>{syncingAccount ? 'Sync...' : 'Actualiser'}</Text>
                  </Pressable>
                </View>
                <Text style={styles.walletAmount}>{formatCoins(balance)} FCFA</Text>
                <Text style={styles.walletHint}>Portefeuille prépayé • {iaCredits} crédit{iaCredits > 1 ? 's' : ''} IA</Text>
              </View>
              <View style={styles.accountQuickRow}>
                <Pressable style={styles.accountQuickAction} onPress={() => { setAccountVisible(false); openSection('library'); }}>
                  <Text style={styles.accountQuickActionLabel}>Bibliothèque</Text>
                  <Text style={styles.accountQuickActionValue}>{`${purchasedDocuments.length} PDF`}</Text>
                </Pressable>
                <Pressable style={styles.accountQuickAction} onPress={() => { setAccountVisible(false); setRechargeVisible(true); }}>
                  <Text style={styles.accountQuickActionLabel}>Wallet</Text>
                  <Text style={styles.accountQuickActionValue}>{`${formatCoins(balance)} FCFA`}</Text>
                </Pressable>
              </View>
              <View style={{ marginTop: 8 }}>
                <PrimaryButtonLocal label="Recharger mon portefeuille (MoMo / OM)" fluid onPress={() => { setAccountVisible(false); setRechargeVisible(true); }} />
              </View>
              {!studentProfile?.email && (
                <View style={{ marginTop: 8 }}>
                  <PrimaryButtonLocal
                    label="Se connecter avec mon compte existant"
                    variant="secondary"
                    fluid
                    onPress={() => {
                      setAccountVisible(false);
                      setAuthMode('sign-in');
                      setAuthNotice('');
                      setAuthVisible(true);
                    }}
                  />
                </View>
              )}
              <View style={styles.modalFooterRow}>
                <Pressable style={styles.ghostAction} onPress={() => setAccountVisible(false)}><Text style={styles.ghostActionText}>Fermer</Text></Pressable>
                <Pressable style={styles.ghostDangerAction} onPress={signOutStudent}><Text style={styles.ghostDangerActionText}>Déconnexion</Text></Pressable>
              </View>
            </ModalCard>
          </Modal>
        )}

        {/* Recharge Modal */}
        {rechargeVisible && (
          <Modal transparent animationType="slide" visible>
          <ModalCard>
            <View style={styles.rechargeHero}>
              <View style={styles.rechargeHeroBadge}><Text style={styles.rechargeHeroBadgeText}>C</Text></View>
              <Text style={styles.modalTitle}>Recharger mon wallet</Text>
              <Text style={{ ...stitchTypography.bodyMd, color: stitchColors.onSurfaceVariant }}>Ajoute des coins pour postuler, rédiger avec l’IA et acheter tes PDF.</Text>
            </View>
            <View style={styles.walletPanel}>
              <Text style={styles.kicker}>Solde actuel</Text>
              <Text style={styles.walletAmount}>{formatCoins(balance)} FCFA</Text>
            </View>
            <View style={{ backgroundColor: stitchColors.emeraldBg, borderRadius: 12, padding: 10, marginBottom: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ fontSize: 16 }}>💡</Text>
              <Text style={{ fontSize: 13, color: stitchColors.emeraldDeep, fontWeight: '600', flex: 1, lineHeight: 18 }}>
                Wallet rechargeable des <Text style={{ fontWeight: '900', color: stitchColors.emeraldTone }}>500 FCFA minimum</Text>
              </Text>
            </View>
            <View style={{ marginBottom: 12 }}>
              <Text style={{ ...stitchTypography.labelSm, color: stitchColors.onSurfaceVariant, fontWeight: '600', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>Montant à ajouter</Text>
              <TextInput keyboardType="numeric" value={rechargeAmount} onChangeText={setRechargeAmount} style={{ backgroundColor: stitchColors.surfaceContainerLow, borderWidth: 1, borderColor: stitchColors.outlineVariant, borderRadius: stitchRadius.md, paddingVertical: 14, paddingHorizontal: 16, fontSize: 16, color: stitchColors.onSurface, outlineStyle: 'none', outlineWidth: 0 } as any} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
              {[500, 1000, 2500].map((amount) => {
                const active = rechargeAmount === String(amount);
                const isMin = amount === 500;
                return (
                  <Pressable key={amount} style={[styles.rechargePreset, active && styles.rechargePresetActive, isMin && { backgroundColor: stitchColors.emeraldBg, borderColor: stitchColors.emeraldTone, borderWidth: 2 }]} onPress={() => setRechargeAmount(String(amount))}>
                    <Text style={[styles.rechargePresetText, active && styles.rechargePresetTextActive, isMin && { color: stitchColors.emeraldTone, fontWeight: '800' }]}>{isMin ? '✨ ' : ''}{formatCoins(amount)} FCFA{isMin ? ' min' : ''}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ marginBottom: 12 }}>
              <Text style={{ ...stitchTypography.labelSm, color: stitchColors.onSurfaceVariant, fontWeight: '600', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }}>Moyen de paiement</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['MTN MoMo', 'Orange Money'] as const).map((item) => (
                  <Pressable key={item} style={[styles.providerButton, provider === item && styles.providerButtonActive]} onPress={() => setProvider(item)}>
                    <Text style={[styles.providerButtonText, provider === item && styles.providerButtonActiveText]}>{item}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <View style={{ marginBottom: 12 }}>
              <Text style={{ ...stitchTypography.labelSm, color: stitchColors.onSurfaceVariant, fontWeight: '600', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 }}>Numéro Mobile Money</Text>
              <TextInput keyboardType="phone-pad" placeholder="Ex. 6XX XX XX XX" placeholderTextColor={stitchColors.inkSubtle} value={rechargePhone} onChangeText={handleRechargePhoneChange} style={{ backgroundColor: stitchColors.surfaceContainerLow, borderWidth: 1, borderColor: stitchColors.outlineVariant, borderRadius: stitchRadius.md, paddingVertical: 14, paddingHorizontal: 16, fontSize: 16, color: stitchColors.onSurface, outlineStyle: 'none', outlineWidth: 0 } as any} />
              {rechargePhone.replace(/\D/g, '').length >= 9 ? (
                <Text style={{ marginTop: 6, fontSize: 12, fontWeight: '600', color: rechargePhoneCheck.ok ? stitchColors.emeraldTone : stitchColors.error }}>
                  {rechargePhoneCheck.ok ? `Numéro ${OPERATOR_LABELS[rechargePhoneCheck.operator]} détecté (${rechargePhoneCheck.e164})` : rechargePhoneCheck.error}
                </Text>
              ) : null}
            </View>
            {Number.parseInt(rechargeAmount, 10) >= 500 ? (
              <Text testID="recharge-fees" style={{ fontSize: 12.5, lineHeight: 18, color: stitchColors.onSurfaceVariant, marginBottom: 12 }}>{feesNote(Number.parseInt(rechargeAmount, 10))}</Text>
            ) : null}
            {rechargeLoading ? (
              <View style={{ paddingVertical: 12, alignItems: 'center', gap: 8 }}>
                <ActivityIndicator size="small" color={stitchColors.emeraldTone} />
                <Text style={{ color: stitchColors.emeraldTone, fontSize: 13, fontWeight: '700', textAlign: 'center' }}>{pollingMessage}</Text>
                {rechargePaymentUrl ? (
                  <PrimaryButtonLocal label="Ouvrir la page de paiement SasPay" variant="secondary" fluid onPress={() => { Linking.openURL(rechargePaymentUrl).catch(() => {}); }} />
                ) : null}
                <PrimaryButtonLocal label="Annuler" variant="secondary" fluid onPress={cancelRechargePolling} />
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                {/* Two equal columns: each "fluid" button would otherwise take the full row. */}
                <View style={{ flex: 1 }}>
                  <PrimaryButtonLocal label="Annuler" variant="secondary" fluid onPress={cancelRechargePolling} />
                </View>
                <View style={{ flex: 1 }}>
                  <PrimaryButtonLocal label="Valider" fluid onPress={rechargeWallet} />
                </View>
              </View>
            )}
          </ModalCard>
        </Modal>
        )}

        {/* Insufficient Modal */}
        {insufficientVisible && (
          <Modal transparent animationType="fade" visible>
          <ModalCard>
            <View style={styles.rechargeHero}>
              <View style={[styles.rechargeHeroBadge, styles.rechargeHeroAlert]}><Text style={styles.rechargeHeroBadgeText}>!</Text></View>
              <Text style={styles.modalTitle}>Solde insuffisant</Text>
              <Text style={{ ...stitchTypography.bodyMd, color: stitchColors.onSurfaceVariant }}>Recharge via MTN MoMo ou Orange Money pour continuer cet achat PDF.</Text>
            </View>
            <View style={{ backgroundColor: stitchColors.errorBg, borderRadius: 12, padding: 16, marginBottom: 16 }}>
              <Text style={{ ...stitchTypography.labelMd, fontWeight: '600', color: stitchColors.error }}>Action recommandée</Text>
              <Text style={{ ...stitchTypography.bodyMd, color: stitchColors.error, marginTop: 4 }}>Ajoute des coins puis reviens sur ton achat.</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <PrimaryButtonLocal label="Fermer" variant="secondary" fluid onPress={() => setInsufficientVisible(false)} />
              <PrimaryButtonLocal label="Recharger" fluid onPress={() => { setInsufficientVisible(false); setRechargeVisible(true); }} />
            </View>
          </ModalCard>
        </Modal>
        )}

        {/* Notifications Modal */}
        {notificationsVisible && (
          <Modal transparent animationType="slide" visible onRequestClose={() => setNotificationsVisible(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setNotificationsVisible(false)}>
            <Pressable style={[styles.dropdownModalCard, { height: '65%', padding: 0 }]} onPress={() => {}}>
              <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: stitchColors.inkFaint, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: stitchColors.inkSoft }}>Notifications</Text>
                <View style={{ flex: 1 }} />
                {notifications.length > 0 && (
                  <Pressable
                    onPress={() => {
                      setNotifications([]);
                      setServerUnread(0);
                      if (studentSession) void clearNotificationsInbox();
                      if (Platform.OS !== 'web') void Notifications.dismissAllNotificationsAsync().catch(() => undefined);
                    }}
                    style={{ paddingHorizontal: 12, paddingVertical: 6, marginRight: 8 }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: stitchColors.sienna }}>Tout effacer</Text>
                  </Pressable>
                )}
                <Pressable onPress={() => setNotificationsVisible(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fermer">
                  <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: `${stitchColors.ink}0D`, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 14, color: stitchColors.inkMuted }}>✕</Text>
                  </View>
                </Pressable>
              </View>
              <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
                <View style={{ padding: 20, gap: 16 }}>
                  {notifications.length === 0 ? (
                    <View style={{ padding: 40, alignItems: 'center' }}><Text style={{ fontSize: 15, color: stitchColors.inkMuted }}>Aucune notification</Text></View>
                  ) : notifications.map((notif) => {
                    let emoji = '🔔';
                    let bgColor = `${stitchColors.ink}0D`;
                    const lowerTitle = notif.title.toLowerCase();
                    if (lowerTitle.includes('recharge') || lowerTitle.includes('crédité')) { emoji = '💸'; bgColor = stitchColors.emeraldBg; }
                    else if (lowerTitle.includes('pack') || lowerTitle.includes('iut')) { emoji = '✨'; bgColor = stitchColors.siennaBg; }
                    else if (lowerTitle.includes('premium')) { emoji = '👑'; bgColor = stitchColors.warningBg; }
                    else if (lowerTitle.includes('stage') || lowerTitle.includes('candidature') || lowerTitle.includes('réponse')) { emoji = '💼'; bgColor = stitchColors.siennaBg; }
                    else if (lowerTitle.includes('document')) { emoji = '📄'; bgColor = stitchColors.siennaBg; }
                    let timeStr = 'Récemment';
                    try { const diffMs = Date.now() - new Date(notif.receivedAt).getTime(); const diffMins = Math.floor(diffMs / 60000); const diffHrs = Math.floor(diffMins / 60); if (diffMins < 1) timeStr = 'À l’instant'; else if (diffMins < 60) timeStr = `Il y a ${diffMins} min`; else if (diffHrs < 24) timeStr = `Il y a ${diffHrs} h`; else timeStr = `Il y a ${Math.floor(diffHrs / 24)} j`; } catch {}
                    return (
                      <Pressable key={notif.id} onPress={() => openFromNotification(notif.data)} style={({ pressed }) => ({ flexDirection: 'row', gap: 12, opacity: pressed ? 0.7 : 1 })}>
                        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: bgColor, alignItems: 'center', justifyContent: 'center' }}>
                          <Text style={{ fontSize: 24 }}>{emoji}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 15, fontWeight: '700', color: stitchColors.inkSoft }}>{notif.title}</Text>
                          <Text style={{ fontSize: 14, color: stitchColors.inkMuted, marginTop: 2 }}>{notif.body}</Text>
                          <Text style={{ fontSize: 12, color: stitchColors.inkSubtle, marginTop: 4 }}>{timeStr}</Text>
                        </View>
                        {notif.read === false ? (
                          <View accessibilityLabel="Non lue" style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: stitchColors.sienna, marginTop: 6 }} />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>
        )}

        {editProfileVisible && (
          <EditProfileModal
            visible={editProfileVisible}
            profile={studentProfile}
            onClose={() => setEditProfileVisible(false)}
            onSaved={(updated) => {
              setStudentProfile(updated);
              showToast('Informations mises à jour.', 'success');
            }}
            onManageSkills={() => {
              setEditProfileVisible(false);
              setSkillsManagerVisible(true);
            }}
          />
        )}

        {skillsManagerVisible && (
          <SkillsManagerModal
            visible={skillsManagerVisible}
            profile={studentProfile}
            onClose={() => setSkillsManagerVisible(false)}
            onSaved={(updated) => {
              setStudentProfile(updated);
              showToast('Compétences mises à jour.', 'success');
            }}
          />
        )}

        {/* Notifications Settings */}
        {notificationsSettingsVisible && (
          <Modal transparent animationType="slide" visible onRequestClose={() => setNotificationsSettingsVisible(false)}>
          <Pressable style={styles.modalBackdrop} onPress={() => setNotificationsSettingsVisible(false)}>
            <Pressable style={[styles.dropdownModalCard, { height: '55%', padding: 0 }]} onPress={() => {}}>
              <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: stitchColors.inkFaint, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: stitchColors.inkSoft }}>Gérer les notifications</Text>
                <Pressable onPress={() => setNotificationsSettingsVisible(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fermer">
                  <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: `${stitchColors.ink}0D`, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 14, color: stitchColors.inkMuted }}>✕</Text>
                  </View>
                </Pressable>
              </View>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, gap: 14 }}>
                <Text style={{ fontSize: 16, fontWeight: '600', color: stitchColors.inkSoft }}>
                  {notifPermission === 'granted'
                    ? 'Notifications activées'
                    : notifPermission === 'denied'
                      ? 'Notifications désactivées'
                      : 'État des notifications inconnu'}
                </Text>
                <Text testID="push-status-summary" style={{ fontSize: 12.5, fontWeight: '600', color: pushRegistered ? stitchColors.emeraldDeep : stitchColors.inkMuted }}>
                  {Platform.OS === 'web'
                    ? `Version web · v${Constants.expoConfig?.version ?? '1.2.0'} (alertes push actives sur l’application Android/iOS)`
                    : pushRegistered
                      ? `Appareil enregistré pour les alertes hors app · v${Constants.expoConfig?.version ?? '1.2.0'}`
                      : `Appareil non encore enregistré · v${Constants.expoConfig?.version ?? '1.2.0'}`}
                </Text>
                <Text style={{ fontSize: 13, color: stitchColors.inkMuted, lineHeight: 19 }}>
                  Campus 360 te prévient des nouveaux stages qui te correspondent, de tes candidatures et de tes recharges. Pour tout activer ou tout couper, passe par les réglages de ton téléphone.
                </Text>
                {remindersOn !== null ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: stitchColors.inkSoft }}>Rappels quotidiens</Text>
                      <Text style={{ fontSize: 12.5, color: stitchColors.inkMuted, lineHeight: 18 }}>Deux par jour au plus, seulement si tu n’es pas encore passé.</Text>
                    </View>
                    <Switch
                      testID="switch-reminders"
                      accessibilityLabel="Rappels quotidiens"
                      value={remindersOn}
                      onValueChange={toggleReminders}
                      trackColor={{ false: stitchColors.inkFaint, true: stitchColors.sienna }}
                      thumbColor={stitchColors.white}
                    />
                  </View>
                ) : null}
                {pushIssue ? (
                  <Text testID="push-issue-text" style={{ fontSize: 13, color: stitchColors.warningDeep, lineHeight: 19 }}>{pushIssue}</Text>
                ) : null}
                {pushTestState ? (
                  <Text
                    testID="push-test-result"
                    style={{
                      fontSize: 13,
                      lineHeight: 19,
                      color: pushTestState.ok ? stitchColors.emeraldDeep : stitchColors.error,
                    }}
                  >
                    {pushTestState.message}
                  </Text>
                ) : null}
                {Platform.OS !== 'web' && (notifPermission !== 'granted' || Boolean(pushIssue) || !pushRegistered) && (
                  <PrimaryButtonLocal
                    label={pushBusy ? 'Activation en cours…' : notifPermission !== 'granted' ? 'Activer les notifications' : 'Réessayer l’activation'}
                    onPress={() => { if (!pushBusy) void registerForPush(true); }}
                  />
                )}
                {/* Phone app only: a browser has no push device, and Linking.openSettings does not exist there. */}
                {Platform.OS !== 'web' && (
                  <>
                    <PrimaryButtonLocal
                      label={pushBusy ? 'Envoi en cours…' : 'Envoyer une alerte test'}
                      variant={pushRegistered ? 'primary' : 'secondary'}
                      onPress={() => { if (!pushBusy) void handleTestPush(); }}
                    />
                    <PrimaryButtonLocal
                      label="Ouvrir les réglages"
                      variant="secondary"
                      onPress={() => { Linking.openSettings().catch(() => {}); }}
                    />
                  </>
                )}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>
        )}

        {/* Security Settings */}
        {securitySettingsVisible && (
          <Modal transparent animationType="slide" visible onRequestClose={() => setSecuritySettingsVisible(false)}>
          <Pressable style={[styles.modalBackdrop, wideWeb && styles.modalBackdropWide]} onPress={() => setSecuritySettingsVisible(false)}>
            <Pressable style={[styles.dropdownModalCard, { height: wideWeb ? 420 : '85%', padding: 0 }]} onPress={() => {}}>
              <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: stitchColors.inkFaint, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: stitchColors.inkSoft }}>Sécurité</Text>
                <Pressable onPress={() => setSecuritySettingsVisible(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fermer">
                  <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: `${stitchColors.ink}0D`, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 14, color: stitchColors.inkMuted }}>✕</Text>
                  </View>
                </Pressable>
              </View>
              <ScrollView style={{ flex: 1, padding: 20 }} showsVerticalScrollIndicator={false}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: stitchColors.inkMuted, marginBottom: 16 }}>CHANGER LE MOT DE PASSE</Text>
                <View style={{ gap: 12, marginBottom: 32 }}>
                  {[
                    { placeholder: 'Mot de passe actuel', value: currentPassword, onChange: setCurrentPassword },
                    { placeholder: 'Nouveau mot de passe', value: newPassword, onChange: setNewPassword },
                    { placeholder: 'Confirmer le nouveau mot de passe', value: confirmPassword, onChange: setConfirmPassword },
                  ].map(({ placeholder, value, onChange }, i) => (
                    <TextInput key={i} style={{ backgroundColor: stitchColors.surface, borderWidth: 1, borderColor: stitchColors.inkFaint, borderRadius: stitchRadius.md, paddingVertical: 14, paddingHorizontal: 16, fontSize: 16, color: stitchColors.onSurface, outlineStyle: 'none', outlineWidth: 0 } as any} placeholder={placeholder} secureTextEntry value={value} onChangeText={onChange} editable={!updatingPassword} />
                  ))}
                  <PrimaryButtonLocal label={updatingPassword ? 'Mise à jour...' : 'Mettre à jour'} onPress={handleUpdatePassword} disabled={updatingPassword} loading={updatingPassword} />
                </View>
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>
        )}

        {/* Support Modal */}
        {supportModalVisible && (
          <Modal transparent animationType="slide" visible onRequestClose={() => setSupportModalVisible(false)}>
          <Pressable style={[styles.modalBackdrop, wideWeb && styles.modalBackdropWide]} onPress={() => setSupportModalVisible(false)}>
            <Pressable style={[styles.dropdownModalCard, { padding: 0 }]} onPress={() => {}}>
              <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: stitchColors.inkFaint, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 20, fontWeight: '800', color: stitchColors.inkSoft }}>Support Client</Text>
                <Pressable onPress={() => setSupportModalVisible(false)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Fermer">
                  <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: `${stitchColors.ink}0D`, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 14, color: stitchColors.inkMuted }}>✕</Text>
                  </View>
                </Pressable>
              </View>
              <View style={{ padding: 20, alignItems: 'center' }}>
                <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: stitchColors.emeraldBg, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                  <Text style={{ fontSize: 40 }}>💬</Text>
                </View>
                <Text style={{ fontSize: 18, fontWeight: '700', color: stitchColors.inkSoft, textAlign: 'center', marginBottom: 8 }}>Besoin d'aide ?</Text>
                <Text style={{ fontSize: 14, color: stitchColors.inkMuted, textAlign: 'center', marginBottom: 24, lineHeight: 20 }}>Notre équipe est disponible sur WhatsApp pour t'aider avec tes recharges, tes PDF ou tout autre problème.</Text>
                {publicEnv.supportWhatsapp ? (
                  <Pressable style={{ backgroundColor: '#25D366', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 14, borderRadius: 24, width: '100%', justifyContent: 'center' }} onPress={() => Linking.openURL(`https://wa.me/${publicEnv.supportWhatsapp}`)}>
                    <Text style={{ fontSize: 20, marginRight: 8 }}>📱</Text>
                    <Text style={{ color: stitchColors.white, fontSize: 16, fontWeight: '700' }}>Discuter sur WhatsApp</Text>
                  </Pressable>
                ) : (
                  <Text style={{ fontSize: 14, color: stitchColors.inkMuted, textAlign: 'center' }}>Support WhatsApp indisponible pour le moment.</Text>
                )}
              </View>
            </Pressable>
          </Pressable>
        </Modal>
        )}

        {/* Delete Account Modal */}
        {deleteAccountVisible && (
          <DeleteAccountModal
            visible={deleteAccountVisible}
            onClose={() => setDeleteAccountVisible(false)}
            onAccountDeleted={signOutStudent}
          />
        )}

        {/* Auth Modal when triggered from within the application */}
        {authVisible && (
          <Modal
            visible
            animationType="slide"
            onRequestClose={() => setAuthVisible(false)}
          >
            <SafeAreaView style={styles.safeArea}>
              <AuthScreen
                mode={authMode}
                email={authEmail}
                password={authPassword}
                name={authName}
                loading={authLoading}
                notice={authNotice}
                canGoogle={authCapabilities.google}
                canPasswordReset={authCapabilities.passwordReset}
                passwordConfirm={authPasswordConfirm}
                onPasswordConfirmChange={setAuthPasswordConfirm}
                otp={authOtp}
                otpCooldown={otpCooldown}
                onOtpChange={setAuthOtp}
                onResendOtp={resendAuthOtp}
                onModeChange={(nextMode) => { setAuthNotice(''); setAuthOtp(''); setAuthMode(nextMode); }}
                onEmailChange={setAuthEmail}
                onPasswordChange={setAuthPassword}
                onNameChange={setAuthName}
                onSubmit={submitAuth}
                onGoogle={handleGoogleSignIn}
                onClose={() => setAuthVisible(false)}
              />
            </SafeAreaView>
          </Modal>
        )}

      </SafeAreaView>

      {!splashDone && (
        <BootSplash fontsReady={fontsReady} ready={bootReady} onDone={onSplashDone} />
      )}
    </View>
  );
}

// ── Shared styles (from original App.tsx) ────────────────────────────────────
const styles = StyleSheet.create({
  rootFull: { flex: 1, backgroundColor: stitchColors.paper },
  safeArea: { flex: 1, backgroundColor: stitchColors.surface },
  appShell: { flex: 1, backgroundColor: stitchColors.background },
  appShellWide: { flexDirection: 'row' },
  appShellMain: { flex: 1, minWidth: 0, minHeight: 0 },
  bootFallback: { flex: 1, backgroundColor: stitchColors.paper },
  stageContainer: { flex: 1, minHeight: 0, position: 'relative' },
  tabPaneWeb: { flex: 1, minHeight: 0, width: '100%' },
  tabPaneHiddenWeb: { display: 'none' },
  tabPaneNative: { ...StyleSheet.absoluteFillObject, backgroundColor: stitchColors.background },
  tabPaneVisible: { opacity: 1, zIndex: 1 },
  tabPaneHidden: { opacity: 0, zIndex: 0 },
  tabPaneOverlay: { flex: 1, minHeight: 0, width: '100%', backgroundColor: stitchColors.background },
  modalCardBounded: { maxHeight: '92%' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(19, 27, 46, 0.32)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: stitchColors.surfaceContainerLowest, borderTopLeftRadius: stitchRadius.xl, borderTopRightRadius: stitchRadius.xl, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, shadowColor: stitchColors.ink, shadowOffset: { width: 0, height: -8 }, shadowOpacity: 0.12, shadowRadius: 24, elevation: 16 },
  modalTitle: { ...stitchTypography.headlineMd, color: stitchColors.onSurface, marginBottom: 16, textAlign: 'center' },

  accountHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: stitchColors.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: stitchColors.surfaceContainerHighest },
  avatarText: { color: stitchColors.white, fontSize: 16, fontWeight: '800' },
  cardTitle: { ...stitchTypography.labelMd, fontWeight: '700', color: stitchColors.onSurface },

  walletPanel: { backgroundColor: stitchColors.surfaceContainerLow, borderRadius: stitchRadius.lg, padding: 16, marginBottom: 16 },
  walletPanelTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  kicker: { ...stitchTypography.labelSm, color: stitchColors.onSurfaceVariant, textTransform: 'uppercase', letterSpacing: 0.5 },
  inlineUtilityText: { ...stitchTypography.labelSm, color: stitchColors.primary, fontWeight: '600' },
  walletAmount: { ...stitchTypography.headlineMd, color: stitchColors.primary, fontWeight: '700' },
  walletHint: { ...stitchTypography.labelSm, color: stitchColors.onSurfaceVariant, marginTop: 2 },

  accountQuickRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  accountQuickAction: { flex: 1, backgroundColor: stitchColors.surfaceContainerHigh, borderRadius: stitchRadius.md, padding: 12, alignItems: 'center' },
  accountQuickActionLabel: { ...stitchTypography.labelSm, color: stitchColors.onSurfaceVariant },
  accountQuickActionValue: { ...stitchTypography.labelMd, fontWeight: '700', color: stitchColors.onSurface, marginTop: 2 },

  modalFooterRow: { flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 16 },
  ghostAction: { paddingVertical: 10, paddingHorizontal: 16 },
  ghostActionText: { ...stitchTypography.labelMd, color: stitchColors.onSurfaceVariant, fontWeight: '600' },
  ghostDangerAction: { paddingVertical: 10, paddingHorizontal: 16 },
  ghostDangerActionText: { ...stitchTypography.labelMd, color: stitchColors.error, fontWeight: '600' },

  rechargeHero: { alignItems: 'center', marginBottom: 16, gap: 8 },
  rechargeHeroBadge: { width: 48, height: 48, borderRadius: 24, backgroundColor: stitchColors.primary, alignItems: 'center', justifyContent: 'center' },
  rechargeHeroAlert: { backgroundColor: stitchColors.error },
  rechargeHeroBadgeText: { color: stitchColors.white, fontSize: 20, fontWeight: '900' },

  rechargePreset: { flex: 1, backgroundColor: stitchColors.surfaceContainerHigh, borderRadius: stitchRadius.md, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center', borderWidth: 1, borderColor: stitchColors.outlineVariant },
  rechargePresetActive: { backgroundColor: stitchColors.primaryFixed, borderColor: stitchColors.primary },
  rechargePresetText: { ...stitchTypography.labelSm, fontWeight: '600', color: stitchColors.onSurfaceVariant },
  rechargePresetTextActive: { color: stitchColors.primary, fontWeight: '700' },

  providerButton: { flex: 1, backgroundColor: stitchColors.surfaceContainerHigh, borderRadius: stitchRadius.md, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: stitchColors.outlineVariant },
  providerButtonActive: { backgroundColor: stitchColors.primaryFixed, borderColor: stitchColors.primary },
  providerButtonText: { ...stitchTypography.labelMd, color: stitchColors.onSurfaceVariant, fontWeight: '600' },
  providerButtonActiveText: { color: stitchColors.primary, fontWeight: '700' },

  modalBackdropWide: { justifyContent: 'center' },
  dropdownModalCard: { backgroundColor: stitchColors.surfaceContainerLowest, borderTopLeftRadius: stitchRadius.xl, borderTopRightRadius: stitchRadius.xl, padding: 20, shadowColor: stitchColors.ink, shadowOffset: { width: 0, height: -8 }, shadowOpacity: 0.15, shadowRadius: 24, elevation: 16 },

  dropdownItem: { paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: stitchColors.outlineVariant },
  dropdownItemActive: { backgroundColor: `${stitchColors.primary}10` },
  dropdownItemText: { ...stitchTypography.bodyMd, color: stitchColors.onSurface },
  dropdownItemTextActive: { color: stitchColors.primary, fontWeight: '700' },

  // Premium section — direct, bold sans, dark tiles + gradient accents
  premiumContainer: { flex: 1, backgroundColor: stitchColors.background },
  premiumContent: { padding: 24, paddingBottom: 160, width: '100%', maxWidth: 1040, alignSelf: 'center' },

  premiumHero: { marginBottom: 28 },
  premiumEyebrow: { fontFamily: MONO, fontSize: 11, letterSpacing: 1.6, color: stitchColors.sienna, fontWeight: '700', marginBottom: 8, textTransform: 'uppercase' },
  premiumTitle: { fontFamily: SANS, fontSize: 30, fontWeight: '700', color: stitchColors.ink, lineHeight: 36, letterSpacing: -0.6, marginBottom: 8 },
  premiumSubtitle: { fontFamily: fontFamilies.inter, fontSize: 14, color: stitchColors.inkMuted, lineHeight: 21 },

  blockTitle: { fontFamily: SANS, fontSize: 18, fontWeight: '700', color: stitchColors.ink, letterSpacing: -0.3, marginBottom: 14 },

  passStack: { gap: 14, marginBottom: 36 },
  passCard: {
    backgroundColor: stitchColors.surface,
    borderRadius: stitchRadius.card,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    padding: 22,
    position: 'relative',
  },
  passCardFeatured: { borderColor: stitchColors.siennaDeep, backgroundColor: stitchColors.surfaceContainer },
  passCardCurrent: { borderColor: stitchColors.emerald },
  passRibbon: { position: 'absolute', top: -12, right: 22, paddingHorizontal: 12, paddingVertical: 6, borderRadius: stitchRadius.full },
  passRibbonText: { color: stitchColors.white, fontFamily: SANS, fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
  passCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  passKicker: { fontFamily: fontFamilies.inter, fontSize: 12, letterSpacing: 0.2, color: stitchColors.inkMuted, fontWeight: '600' },
  passCurrentTag: { fontFamily: MONO, fontSize: 9, fontWeight: '700', color: stitchColors.emerald, letterSpacing: 1.2 },
  passName: { fontFamily: SANS, fontSize: 22, fontWeight: '700', color: stitchColors.ink, letterSpacing: -0.4, marginBottom: 12 },
  passPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginBottom: 14 },
  passPrice: { fontFamily: SANS, fontSize: 32, fontWeight: '800', color: stitchColors.ink, letterSpacing: -0.8 },
  passPriceUnit: { fontFamily: fontFamilies.inter, fontSize: 13, color: stitchColors.inkMuted },
  passBody: { fontFamily: fontFamilies.inter, fontSize: 14, color: stitchColors.inkMuted, lineHeight: 20, marginBottom: 16 },
  passBullets: { gap: 10, marginBottom: 20 },
  passBulletRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  passBulletIcon: {
    width: 20, height: 20, borderRadius: 10,
    backgroundColor: stitchColors.emeraldBg,
    alignItems: 'center', justifyContent: 'center',
  },
  passBulletIconFeatured: { backgroundColor: stitchColors.siennaSoft },
  passBulletText: { flex: 1, fontFamily: fontFamilies.inter, fontSize: 13.5, color: stitchColors.inkSoft, lineHeight: 19 },
  passCta: {
    backgroundColor: stitchColors.surfaceContainerHigh,
    paddingVertical: 14, alignItems: 'center', borderRadius: stitchRadius.button,
  },
  passCtaText: { color: stitchColors.ink, fontFamily: SANS, fontSize: 14, fontWeight: '700' },
  passCtaFeatured: { paddingVertical: 14, alignItems: 'center', borderRadius: stitchRadius.button },
  passCtaFeaturedText: { color: stitchColors.white, fontFamily: SANS, fontSize: 14, fontWeight: '700' },

  // IA top-up — icon-tile grid
  iaSection: { marginBottom: 28 },
  iaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  iaTile: {
    width: '31%',
    backgroundColor: stitchColors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    paddingVertical: 16,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 4,
  },
  iaTilePressed: { backgroundColor: stitchColors.surfaceContainerHigh },
  iaTileIcon: {
    width: 38, height: 38, borderRadius: 12,
    backgroundColor: stitchColors.siennaBg,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 6,
  },
  iaTileCredits: { fontFamily: SANS, fontSize: 20, fontWeight: '800', color: stitchColors.ink, letterSpacing: -0.4 },
  iaTileCreditsLabel: { fontFamily: MONO, fontSize: 8, color: stitchColors.inkMuted, letterSpacing: 1, marginBottom: 4 },
  iaTileName: { fontFamily: fontFamilies.inter, fontSize: 12, fontWeight: '600', color: stitchColors.inkSoft },
  iaTilePrice: { fontFamily: SANS, fontSize: 12, fontWeight: '700', color: stitchColors.sienna, marginTop: 2 },

  // Wallet callout
  walletCallout: {
    backgroundColor: stitchColors.surface,
    borderRadius: stitchRadius.card,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    padding: 22,
    marginBottom: 32,
  },
  walletCalloutTitle: { fontFamily: SANS, fontSize: 19, fontWeight: '700', color: stitchColors.ink, letterSpacing: -0.3, marginBottom: 6 },
  walletCalloutBody: { fontFamily: fontFamilies.inter, fontSize: 13.5, color: stitchColors.inkMuted, lineHeight: 20, marginBottom: 16 },
  walletCalloutCta: { paddingVertical: 14, alignItems: 'center', borderRadius: stitchRadius.button },
  walletCalloutCtaText: { fontFamily: SANS, fontSize: 14, fontWeight: '700', color: stitchColors.white },
});
