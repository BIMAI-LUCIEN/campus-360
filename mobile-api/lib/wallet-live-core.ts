// Temps réel du wallet : une seule connexion LISTEN par processus, partagée entre les abonnés.

export const WALLET_CHANNEL = 'wallet_changed';

// Le pooler Supabase en mode transaction (port 6543) ignore LISTEN ; le mode session (5432),
// sur le même hôte, le prend en charge. DATABASE_LISTEN_URL passe avant tout.
export const resolveListenUrl = (env: Record<string, string | undefined>): string | undefined => {
  if (env.DATABASE_LISTEN_URL) return env.DATABASE_LISTEN_URL;
  const url = env.DATABASE_URL;
  if (!url) return undefined;
  return url.replace(/(\.pooler\.supabase\.com):6543\b/, '$1:5432');
};

export type ListenClient = {
  connect: () => Promise<unknown>;
  query: (sql: string) => Promise<unknown>;
  end: () => Promise<unknown>;
  on: (event: string, handler: (arg?: any) => void) => unknown;
};

export const createWalletHub = (createClient: () => ListenClient, maxPerUser = 3) => {
  const subscribers = new Map<string, Set<{ notify: () => void; close: () => void }>>();
  let listening: Promise<ListenClient> | null = null;

  // Connexion perdue : on ferme les flux, l'app se reconnecte et relit son solde.
  const reset = () => {
    listening = null;
    const all = [...subscribers.values()].flatMap((set) => [...set]);
    subscribers.clear();
    all.forEach((subscriber) => subscriber.close());
  };

  const listen = () => {
    if (listening) return listening;
    const client = createClient();
    client.on('error', reset);
    client.on('end', reset);
    client.on('notification', (message) => {
      subscribers.get(String(message?.payload))?.forEach((subscriber) => subscriber.notify());
    });
    listening = client
      .connect()
      .then(() => client.query(`listen ${WALLET_CHANNEL}`))
      .then(() => client)
      .catch((error) => {
        listening = null;
        void client.end().catch(() => {});
        throw error;
      });
    return listening;
  };

  return {
    async subscribe(userId: string, notify: () => void, close: () => void): Promise<() => void> {
      await listen();
      const set = subscribers.get(userId) ?? new Set();
      subscribers.set(userId, set);
      // Au-delà du plafond, le plus ancien flux de cet utilisateur est fermé.
      while (set.size >= maxPerUser) {
        const oldest = set.values().next().value!;
        set.delete(oldest);
        oldest.close();
      }
      const subscriber = { notify, close };
      set.add(subscriber);
      return () => {
        set.delete(subscriber);
        if (set.size === 0 && subscribers.get(userId) === set) subscribers.delete(userId);
      };
    },
  };
};
