import React from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, Gift, Share2 } from 'lucide-react-native';

import { fontFamilies, stitchColors, stitchShadows } from '../../theme/stitch';
import { AppAlert } from '../../ui/AppAlert';
import { fetchBonusState, shareApp, type BonusState } from './bonusApi';

/** Daily free coins: today's visit, and the share link, credited once a friend opens it. */
export function DailyRewardsCard({ balance, onEarned }: { balance: number; onEarned: () => void }) {
  const [state, setState] = React.useState<BonusState | null>(null);
  const [busy, setBusy] = React.useState(false);

  const shareClaimed = React.useRef<boolean | null>(null);
  const onEarnedRef = React.useRef(onEarned);
  onEarnedRef.current = onEarned;

  // Read again when the balance moves (the visit is credited at launch) and when the
  // student comes back to the app (a friend may have opened the link meanwhile).
  React.useEffect(() => {
    let active = true;
    const refresh = () =>
      fetchBonusState()
        .then((next) => {
          if (!active) return;
          if (shareClaimed.current === false && next.share.claimed) onEarnedRef.current();
          shareClaimed.current = next.share.claimed;
          setState(next);
        })
        .catch(() => undefined);
    void refresh();
    const subscription = AppState.addEventListener('change', (status) => { if (status === 'active') void refresh(); });
    return () => { active = false; subscription.remove(); };
  }, [balance]);

  if (!state) return null;
  const monthFull = state.month.earned + state.login.amount > state.month.cap;

  const share = async () => {
    setBusy(true);
    try {
      await shareApp(state.share.code);
    } catch (error) {
      AppAlert.alert('Partage', error instanceof Error ? error.message : 'Partage impossible pour le moment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card} testID="daily-rewards">
      <View style={styles.titleRow}>
        <Gift size={16} color={stitchColors.primary} strokeWidth={2} />
        <Text style={styles.title}>Tes coins du jour</Text>
        {state.streak ? (
          <Text style={styles.streak} testID="daily-streak">🔥 {state.streak} jour{state.streak > 1 ? 's' : ''} d’affilée</Text>
        ) : null}
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>Connexion du jour</Text>
        <Status claimed={state.login.claimed} amount={state.login.amount} full={monthFull} />
      </View>
      <View style={styles.row}>
        <View style={styles.labelBox}>
          <Text style={styles.labelText}>Partager l’app</Text>
          {state.share.claimed || monthFull ? null : <Text style={styles.hint}>Crédité quand un ami ouvre ton lien</Text>}
        </View>
        {state.share.claimed ? (
          <Status claimed amount={state.share.amount} />
        ) : (
          <Pressable
            style={({ pressed }) => [styles.button, pressed && { opacity: 0.88 }]}
            onPress={() => void share()}
            disabled={busy}
            accessibilityRole="button"
            testID="btn-share-app"
          >
            {busy ? (
              <ActivityIndicator size="small" color={stitchColors.white} />
            ) : (
              <>
                <Share2 size={14} color={stitchColors.white} strokeWidth={2.2} />
                <Text style={styles.buttonText}>{monthFull ? 'Partager' : `Partager · +${state.share.amount}`}</Text>
              </>
            )}
          </Pressable>
        )}
      </View>
      <Text style={styles.hint} testID="daily-month">
        {monthFull
          ? `Tu as reçu tes ${state.month.earned} coins du mois. Ils reviennent le mois prochain.`
          : `${state.month.earned} / ${state.month.cap} coins ce mois-ci. Ils servent à postuler.`}
      </Text>
    </View>
  );
}

function Status({ claimed, amount, full = false }: { claimed: boolean; amount: number; full?: boolean }) {
  return (
    <View style={styles.status}>
      {claimed ? <CheckCircle2 size={14} color={stitchColors.emerald} /> : null}
      <Text style={[styles.statusText, claimed && { color: stitchColors.emerald }]}>{claimed || !full ? `+${amount} coins` : 'Maximum atteint'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: stitchColors.white,
    borderWidth: 1,
    borderColor: stitchColors.paperSoft,
    borderRadius: 16,
    padding: 16,
    gap: 12,
    marginBottom: 20,
    ...stitchShadows.card,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: fontFamilies.outfit, fontSize: 15, fontWeight: '700', color: stitchColors.ink },
  streak: { marginLeft: 'auto', fontSize: 13, fontWeight: '700', color: stitchColors.warningDeep },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 36 },
  label: { flex: 1, fontSize: 14, color: stitchColors.inkSoft },
  labelBox: { flex: 1, gap: 2 },
  labelText: { fontSize: 14, color: stitchColors.inkSoft },
  hint: { fontSize: 12, color: stitchColors.inkMuted },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statusText: { fontSize: 13, fontWeight: '700', color: stitchColors.inkMuted },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 36,
    minWidth: 130,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: stitchColors.primary,
  },
  buttonText: { color: stitchColors.white, fontSize: 13, fontWeight: '700' },
});
