import { Platform, Share } from 'react-native';

import { publicEnv } from '../../config/env';
import { authFetch } from '../auth/betterAuth';

// Free coins of the day (opening the app, a friend opening the share link) and the free first part of
// a report or thesis. Amounts and limits come from the server.

export type DailyReward = { amount: number; claimed: boolean };
export type BonusState = {
  login: DailyReward;
  share: DailyReward & { code: string };
  firstPartFree: boolean;
  /** Daily coins received this calendar month, and their limit. */
  month: { earned: number; cap: number };
  /** Full reports already paid by a Pack Soutenance. */
  reportCredits: number;
  /** Consecutive days with a visit (absent from an older server). */
  streak?: number;
};
export type BonusClaim = { granted: boolean; amount: number; balance: number; state: BonusState };

export const fetchBonusState = async (): Promise<BonusState> =>
  (await authFetch('/api/mobile/wallet/bonus')).json() as Promise<BonusState>;

export const claimBonus = async (kind: 'login'): Promise<BonusClaim> =>
  (await authFetch('/api/mobile/wallet/bonus', {
    method: 'POST',
    body: JSON.stringify({ kind }),
  })).json() as Promise<BonusClaim>;

/**
 * Opens the share sheet with the student's own link. The coins come later, when
 * someone opens it: the phone cannot prove that a message was sent.
 */
export const shareApp = async (code: string): Promise<void> => {
  const message = `Je cherche mon stage et je prépare mon rapport avec Campus 360. Télécharge l'app : ${publicEnv.landingUrl}/telecharger?ami=${code}`;
  if (Platform.OS === 'web' && !(typeof navigator !== 'undefined' && 'share' in navigator)) {
    throw new Error('Le partage se fait depuis l’application sur ton téléphone.');
  }
  try {
    await Share.share({ message });
  } catch (error) {
    if (!(error instanceof Error && error.name === 'AbortError')) throw error;
  }
};
