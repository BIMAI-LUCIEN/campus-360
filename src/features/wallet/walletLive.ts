import { fetch as streamingFetch } from 'expo/fetch';
import { AppState } from 'react-native';

import { baseUrlFor, getAuthHeaders } from '../auth/betterAuth';
import { readWalletEvents } from './walletEvents';

// Une seule connexion pour tous les écrans, ouverte tant qu'il y a un abonné et que l'app est
// au premier plan. C'est un accélérateur : les vérifications périodiques restent en secours.

type Listener = (balanceCoins: number) => void;

const PATH = '/api/mobile/wallet/stream';
const listeners = new Set<Listener>();
let controller: AbortController | null = null;
let appStateSubscription: { remove: () => void } | null = null;

const stop = () => {
  controller?.abort();
  controller = null;
};

const run = async (signal: AbortSignal) => {
  let delay = 2_000;
  while (!signal.aborted) {
    try {
      const response = await streamingFetch(`${baseUrlFor(PATH)}${PATH}`, {
        headers: { ...(await getAuthHeaders()), Accept: 'text/event-stream' },
        credentials: 'include',
        signal,
      });
      if (response.ok && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          delay = 2_000;
          const read = readWalletEvents(buffer + decoder.decode(value, { stream: true }));
          buffer = read.rest;
          read.balances.forEach((balance) => listeners.forEach((listener) => listener(balance)));
        }
      }
    } catch {}
    if (signal.aborted) return;
    await new Promise((resolve) => setTimeout(resolve, delay));
    delay = Math.min(delay * 2, 60_000);
  }
};

const start = () => {
  if (controller) return;
  controller = new AbortController();
  void run(controller.signal);
};

export const subscribeWallet = (listener: Listener): (() => void) => {
  listeners.add(listener);
  if (!appStateSubscription) {
    appStateSubscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') start();
      else if (state === 'background') stop();
    });
  }
  if (AppState.currentState !== 'background') start();
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    stop();
    appStateSubscription?.remove();
    appStateSubscription = null;
  };
};
