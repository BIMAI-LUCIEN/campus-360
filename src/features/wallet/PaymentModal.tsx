import React, { useEffect, useRef, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import {
  Modal,
  View,
  Text,
  Pressable,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Linking,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {
  X,
  Smartphone,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
  Zap,
  ArrowRight,
  ExternalLink,
} from 'lucide-react-native';
import {
  PAYMENT_PACKS,
  type PaymentPack,
  type MobileMoneyOperator,
  budgetWithFees,
  feesNote,
  initiateMobileMoneyPayment,
  pollPaymentStatus,
} from './walletApi';
import { subscribeWallet } from './walletLive';
import { stitchColors } from '../../theme/stitch';
import { newPurchaseId } from './offersApi';
import { OPERATOR_LABELS, operatorMismatchMessage, parseCameroonMobile } from './cameroonPhone';
import { KeyboardSafeView } from '../../ui/KeyboardSafeView';

/** Code USSD Orange Money Cameroun pour valider un débit en attente. */
export const ORANGE_MONEY_APPROVAL_USSD = '#150*50#';

interface PaymentModalProps {
  visible: boolean;
  onClose: () => void;
  onPaymentSuccess?: () => void;
  defaultPhone?: string;
  reasonMessage?: string;
  /** Amount the user is topping up for: the smallest pack that covers it is preselected. */
  minimumAmount?: number;
}

const packFor = (minimumAmount?: number): PaymentPack =>
  (minimumAmount ? PAYMENT_PACKS.find((pack) => pack.priceFcfa >= minimumAmount) : undefined) ??
  (minimumAmount ? PAYMENT_PACKS[PAYMENT_PACKS.length - 1] : PAYMENT_PACKS[0]);

export function PaymentModal({
  visible,
  onClose,
  onPaymentSuccess,
  defaultPhone = '',
  reasonMessage,
  minimumAmount,
}: PaymentModalProps) {
  const [selectedPack, setSelectedPack] = useState<PaymentPack>(() => packFor(minimumAmount));
  const [operator, setOperator] = useState<MobileMoneyOperator>('mtn');
  const [phone, setPhone] = useState(defaultPhone);
  const [loading, setLoading] = useState(false);
  const [waitingUssd, setWaitingUssd] = useState(false);
  const [currentRef, setCurrentRef] = useState<string | null>(null);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [instruction, setInstruction] = useState<string | null>(null);
  const [debitedAmount, setDebitedAmount] = useState<number | null>(null);
  const parsedPhone = parseCameroonMobile(phone);
  const showPhoneHint = phone.replace(/\D/g, '').length >= 9;

  const handlePhoneChange = (value: string) => {
    setPhone(value);
    setNoticeMessage(null);
    const parsed = parseCameroonMobile(value);
    // The number decides the operator: switch the toggle instead of failing later.
    if (parsed.ok) setOperator(parsed.operator);
  };
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // One id per top-up intention (pack + operator + number). A retry after a lost
  // response or a server crash reuses it, so the operator never receives two debits.
  const pendingRequest = useRef<{ key: string; id: string } | null>(null);
  const initiatingRef = useRef(false);
  const requestIdFor = (key: string) => {
    if (pendingRequest.current?.key !== key) pendingRequest.current = { key, id: newPurchaseId() };
    return pendingRequest.current.id;
  };
  const forgetRequest = () => {
    pendingRequest.current = null;
  };

  const wakeRef = useRef<(() => void) | null>(null);

  const stopPolling = () => {
    wakeRef.current?.();
    wakeRef.current = null;
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  // Polling and in-app browser cleanup.
  useEffect(() => {
    return () => {
      stopPolling();
      try {
        void WebBrowser.dismissBrowser();
      } catch {}
    };
  }, []);
  useEffect(() => {
    if (visible) setSelectedPack(packFor(minimumAmount));
  }, [visible, minimumAmount]);
  useEffect(() => {
    if (!visible) {
      stopPolling();
      try {
        void WebBrowser.dismissBrowser();
      } catch {}
    }
  }, [visible]);

  const handleInitiate = async () => {
    const parsed = parseCameroonMobile(phone);
    if (!parsed.ok) {
      setNoticeMessage(parsed.error);
      return;
    }
    const mismatch = operatorMismatchMessage(parsed.operator, operator);
    if (mismatch) {
      setNoticeMessage(mismatch);
      return;
    }

    if (initiatingRef.current) return;
    initiatingRef.current = true;
    setNoticeMessage(null);
    setPaymentUrl(null);
    setCurrentRef(null);
    setLoading(true);

    try {
      const response = await initiateMobileMoneyPayment({
        packType: selectedPack.id,
        amount: selectedPack.priceFcfa,
        operator,
        phone: parsed.e164,
        requestId: requestIdFor(`${selectedPack.id}|${operator}|${parsed.e164}`),
      });

      setLoading(false);
      setCurrentRef(response.reference);
      setInstruction(response.message || null);
      setDebitedAmount(response.debitedAmount ?? null);
      setPaymentUrl(response.paymentUrl || null);
      setWaitingUssd(true);

      if (response.paymentUrl) {
        try {
          void WebBrowser.openBrowserAsync(response.paymentUrl);
        } catch {
          Linking.openURL(response.paymentUrl).catch(() => {});
        }
      }

      let attempts = 0;
      const maxAttempts = 60;
      stopPolling();
      let checking = false;
      const checkStatus = async () => {
        // Arrêtée (succès, échec, fermeture) ou déjà en cours : rien à faire.
        if (checking || pollRef.current !== timer) return;
        checking = true;
        try {
          const statusRes = await pollPaymentStatus(response.reference);
          if (pollRef.current !== timer) return;
          const status = statusRes.status;
          if (status === 'success') {
            forgetRequest();
            stopPolling();
            setWaitingUssd(false);
            setSuccess(true);
            try {
              void WebBrowser.dismissBrowser();
            } catch {}
          } else if (status === 'failed') {
            forgetRequest();
            stopPolling();
            setWaitingUssd(false);
            try {
              void WebBrowser.dismissBrowser();
            } catch {}
            setNoticeMessage(
              statusRes.failureMessage ||
                (operator === 'orange'
                  ? `Le paiement a été refusé ou a expiré. Avec Orange Money, valide le débit en composant ${ORANGE_MONEY_APPROVAL_USSD} puis réessaie.`
                  : 'Le paiement a été refusé ou a expiré. Vérifie ton solde MTN MoMo puis réessaie.'),
            );
          } else if (attempts >= maxAttempts) {
            stopPolling();
            setWaitingUssd(false);
            try {
              void WebBrowser.dismissBrowser();
            } catch {}
            setNoticeMessage("Paiement en attente. Ton solde sera mis à jour dès que l'opérateur confirme.");
          }
        } catch (pollError) {
          stopPolling();
          setWaitingUssd(false);
          try {
            void WebBrowser.dismissBrowser();
          } catch {}
          setNoticeMessage(pollError instanceof Error ? pollError.message : 'Paiement introuvable.');
        } finally {
          checking = false;
        }
      };
      const timer = setInterval(() => {
        attempts += 1;
        void checkStatus();
      }, 3000);
      pollRef.current = timer;
      wakeRef.current = subscribeWallet(() => void checkStatus());
    } catch (error) {
      setLoading(false);
      // A clear refusal (insufficient balance, wrong number...) ends this attempt; a network
      // error or a 5xx keeps the id so the retry lands on the same transaction.
      const status = (error as { status?: number } | null)?.status;
      if (status && status >= 400 && status < 500) forgetRequest();
      setNoticeMessage(error instanceof Error ? error.message : 'Paiement impossible pour le moment. Réessaie.');
    } finally {
      initiatingRef.current = false;
    }
  };

  const handleResetAndClose = () => {
    stopPolling();
    try {
      void WebBrowser.dismissBrowser();
    } catch {}
    setWaitingUssd(false);
    setCurrentRef(null);
    setPaymentUrl(null);
    setSuccess(false);
    setNoticeMessage(null);
    setInstruction(null);
    onClose();
  };

  const handleSuccessContinue = () => {
    setWaitingUssd(false);
    setCurrentRef(null);
    setPaymentUrl(null);
    setSuccess(false);
    setNoticeMessage(null);
    if (onPaymentSuccess) {
      onPaymentSuccess();
    } else {
      onClose();
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={handleResetAndClose}
    >
      <KeyboardSafeView style={styles.modalOverlay}>
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Recharge Mobile Money</Text>
              <Text style={styles.subtitle}>
                {reasonMessage || 'Recharge ton solde pour postuler, prendre un pack de candidatures ou un Pass Révision.'}
              </Text>
            </View>
            <Pressable
              testID="payment-modal-close"
              accessibilityLabel="Fermer"
              style={styles.closeBtn}
              onPress={handleResetAndClose}
              disabled={loading || waitingUssd}
            >
              <X size={18} color={stitchColors.inkSubtle} />
            </Pressable>
          </View>

          {success ? (
            <View style={styles.successContainer}>
              <View style={styles.successIconCircle}>
                <CheckCircle2 size={44} color={stitchColors.emerald} />
              </View>
              <Text style={styles.successTitle}>Recharge confirmée</Text>
              <Text style={styles.successText}>
                {`L'opérateur a confirmé ton paiement de ${selectedPack.priceFcfa.toLocaleString()} FCFA.`}
              </Text>
              <Pressable style={styles.actionBtn} onPress={handleSuccessContinue}>
                <Text style={styles.actionBtnText}>Continuer</Text>
              </Pressable>
            </View>
          ) : waitingUssd ? (
            <View style={styles.waitingContainer}>
              <ActivityIndicator size="large" color={stitchColors.secondary} style={{ marginBottom: 16 }} />
              <Text style={styles.waitingTitle}>Paiement {OPERATOR_LABELS[operator]} en attente</Text>
              <Text style={styles.waitingText}>
                {instruction ||
                  `Termine le paiement sur la page sécurisée SasPay, puis valide le débit avec ton code secret ${OPERATOR_LABELS[operator]}.`}
              </Text>
              <View style={styles.pinInstructionBox}>
                <Text style={styles.pinInstructionText}>
                  {operator === 'orange'
                    ? `Orange Money : si aucune fenêtre ne s'affiche, compose ${ORANGE_MONEY_APPROVAL_USSD} pour valider le débit de `
                    : "MTN MoMo : si aucune fenêtre ne s'affiche, compose *126# pour valider le débit de "}
                  <Text style={{ fontWeight: '700', color: stitchColors.emerald }}>
                    {debitedAmount ?? `${selectedPack.priceFcfa} à ${budgetWithFees(selectedPack.priceFcfa)}`} FCFA
                  </Text>.
                </Text>
              </View>

              {paymentUrl ? (
                <Pressable
                  style={styles.checkoutLinkBtn}
                  onPress={() => {
                    Linking.openURL(paymentUrl).catch(() => {});
                  }}
                >
                  <ExternalLink size={15} color={stitchColors.primary} style={{ marginRight: 6 }} />
                  <Text style={styles.checkoutLinkText}>Ouvrir la page de paiement SasPay</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
              {/* 1. Sélection du Pack */}
              <Text style={styles.sectionLabel}>1. Choisissez votre formule</Text>
              <View style={styles.packsRow}>
                {PAYMENT_PACKS.map((pack) => {
                  const isSelected = selectedPack.id === pack.id;
                  return (
                    <Pressable
                      key={pack.id}
                      style={[
                        styles.packCard,
                        isSelected && styles.packCardSelected,
                        pack.highlight && !isSelected && styles.packCardHighlight,
                      ]}
                      onPress={() => setSelectedPack(pack)}
                    >
                      <View style={styles.packBadgeRow}>
                        <Text style={[styles.packBadge, isSelected && styles.packBadgeSelected]}>
                          {pack.badge}
                        </Text>
                        {pack.highlight && (
                          <View style={styles.popularBadge}>
                            <Sparkles size={11} color="#A78BFA" />
                            <Text style={styles.popularBadgeText}>Recommandé</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.packTitle}>{pack.title}</Text>
                      <Text style={styles.packPrice}>
                        {pack.priceFcfa.toLocaleString()} <Text style={styles.packCurrency}>FCFA</Text>
                      </Text>
                      <Text style={styles.packDesc}>{pack.description}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* 2. Sélection de l'Opérateur */}
              <Text style={styles.sectionLabel}>2. Opérateur Mobile Money</Text>
              <View style={styles.operatorRow}>
                <Pressable
                  style={[
                    styles.operatorBtn,
                    operator === 'mtn' && styles.operatorBtnMtn,
                  ]}
                  onPress={() => setOperator('mtn')}
                >
                  <Text style={[styles.operatorText, operator === 'mtn' && styles.operatorTextActive]}>
                    MTN MoMo
                  </Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.operatorBtn,
                    operator === 'orange' && styles.operatorBtnOrange,
                  ]}
                  onPress={() => setOperator('orange')}
                >
                  <Text style={[styles.operatorText, operator === 'orange' && styles.operatorTextActive]}>
                    Orange Money
                  </Text>
                </Pressable>
              </View>

              {/* 3. Numéro de Téléphone */}
              <Text style={styles.sectionLabel}>3. Numéro de compte Mobile Money</Text>
              <View style={styles.phoneInputContainer}>
                <Smartphone size={18} color={stitchColors.inkSubtle} style={{ marginRight: 10 }} />
                <TextInput
                  style={styles.phoneInput}
                  placeholder="Ex. 6XX XX XX XX"
                  placeholderTextColor={stitchColors.inkMuted}
                  value={phone}
                  onChangeText={handlePhoneChange}
                  keyboardType="phone-pad"
                  editable={!loading}
                />
              </View>
              {showPhoneHint ? (
                <Text style={parsedPhone.ok ? styles.phoneHintOk : styles.errorNoticeText}>
                  {parsedPhone.ok
                    ? `Numéro ${OPERATOR_LABELS[parsedPhone.operator]} détecté (${parsedPhone.e164})`
                    : parsedPhone.error}
                </Text>
              ) : null}

              {noticeMessage && (
                <Text style={styles.errorNoticeText}>{noticeMessage}</Text>
              )}

              <Text style={styles.feesNote} testID="payment-fees">{feesNote(selectedPack.priceFcfa)}</Text>

              {/* Bouton de paiement */}
              <Pressable
                style={({ pressed }) => [
                  styles.actionBtn,
                  pressed && { opacity: 0.9 },
                  loading && { opacity: 0.7 },
                ]}
                onPress={handleInitiate}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator size="small" color={stitchColors.white} />
                ) : (
                  <>
                    <Zap size={16} color={stitchColors.white} style={{ marginRight: 8 }} />
                    <Text style={styles.actionBtnText}>
                      Payer {selectedPack.priceFcfa.toLocaleString()} FCFA par Mobile Money
                    </Text>
                    <ArrowRight size={16} color={stitchColors.white} style={{ marginLeft: 8 }} />
                  </>
                )}
              </Pressable>

              <View style={styles.securityRow}>
                <ShieldCheck size={14} color={stitchColors.inkMuted} />
                <Text style={styles.securityText}>
                  Paiement sécurisé via SasPay. Numéros MTN et Orange du Cameroun uniquement.
                </Text>
              </View>
            </ScrollView>
          )}
        </View>
      </KeyboardSafeView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: stitchColors.background,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    padding: 20,
    maxHeight: '90%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: stitchColors.glassBorder,
    paddingBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: stitchColors.ink,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12.5,
    color: stitchColors.inkSubtle,
    marginTop: 2,
    lineHeight: 18,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: stitchColors.paperSoft,
  },
  scrollBody: {
    paddingBottom: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: stitchColors.inkMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginTop: 10,
    marginBottom: 10,
  },
  packsRow: {
    gap: 10,
    marginBottom: 14,
  },
  packCard: {
    backgroundColor: stitchColors.surface,
    borderWidth: 1.5,
    borderColor: stitchColors.glassBorder,
    borderRadius: 14,
    padding: 14,
  },
  packCardSelected: {
    borderColor: stitchColors.secondary,
    backgroundColor: 'rgba(139, 92, 246, 0.12)',
  },
  packCardHighlight: {
    borderColor: 'rgba(167, 139, 250, 0.3)',
  },
  packBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  packBadge: {
    fontSize: 10.5,
    fontWeight: '700',
    color: stitchColors.inkSubtle,
    backgroundColor: stitchColors.paperSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  packBadgeSelected: {
    color: '#C4B5FD',
    backgroundColor: 'rgba(139, 92, 246, 0.25)',
  },
  popularBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(139, 92, 246, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  popularBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#A78BFA',
  },
  packTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: stitchColors.ink,
    marginBottom: 2,
  },
  packPrice: {
    fontSize: 20,
    fontWeight: '800',
    color: stitchColors.ink,
    marginBottom: 4,
  },
  packCurrency: {
    fontSize: 12,
    fontWeight: '600',
    color: stitchColors.inkSubtle,
  },
  packDesc: {
    fontSize: 11.5,
    color: stitchColors.inkSubtle,
    lineHeight: 16,
  },
  operatorRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  operatorBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  operatorBtnMtn: {
    borderColor: '#FACC15',
    backgroundColor: 'rgba(250, 204, 21, 0.15)',
  },
  operatorBtnOrange: {
    borderColor: '#FB923C',
    backgroundColor: 'rgba(251, 146, 60, 0.15)',
  },

  operatorText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: stitchColors.inkSubtle,
  },
  operatorTextActive: {
    color: stitchColors.ink,
    fontWeight: '700',
  },
  phoneInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 46,
    marginBottom: 12,
  },
  phoneInput: {
    flex: 1,
    color: stitchColors.ink,
    fontSize: 14,
  },
  feesNote: {
    fontSize: 12.5,
    color: stitchColors.inkMuted,
    lineHeight: 18,
    marginBottom: 10,
  },
  phoneHintOk: {
    fontSize: 12,
    color: stitchColors.emerald,
    fontWeight: '600',
    marginBottom: 10,
  },
  errorNoticeText: {
    fontSize: 12,
    color: stitchColors.error,
    marginBottom: 10,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: stitchColors.primary,
    paddingVertical: 13,
    borderRadius: 12,
    marginTop: 6,
    marginBottom: 12,
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: stitchColors.white,
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 4,
  },
  securityText: {
    fontSize: 11,
    color: stitchColors.inkMuted,
  },
  waitingContainer: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  waitingTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: stitchColors.ink,
    marginBottom: 8,
  },
  waitingText: {
    fontSize: 13,
    color: stitchColors.inkSubtle,
    textAlign: 'center',
    marginBottom: 16,
  },
  pinInstructionBox: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    borderRadius: 10,
    padding: 12,
    width: '100%',
  },
  pinInstructionText: {
    fontSize: 12.5,
    color: stitchColors.emerald,
    lineHeight: 18,
    textAlign: 'center',
  },
  simulateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(139, 92, 246, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.3)',
    width: '100%',
  },
  simulateBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: stitchColors.secondary,
  },
  checkoutLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: stitchColors.surface,
    borderWidth: 1,
    borderColor: stitchColors.glassBorder,
    width: '100%',
  },
  checkoutLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: stitchColors.primary,
  },
  successContainer: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  successIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  successTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: stitchColors.ink,
    marginBottom: 8,
  },
  successText: {
    fontSize: 13,
    color: stitchColors.inkSubtle,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
    paddingHorizontal: 8,
  },
});
