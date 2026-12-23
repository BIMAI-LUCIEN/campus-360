// Daily reminders: when to write, and what to say. Self-contained (no imports) for tests.
// Every message states a fact read from the database, or says nothing factual.

export type ReminderSlot = 'midday' | 'evening';
export type ReminderScreen = 'home' | 'stages' | 'documents' | 'account';

export type ReminderFacts = {
  /** Consecutive days up to yesterday (the student has not opened the app today). */
  streak: number;
  inactiveDays: number;
  newOffers: number;
  documentTitle: string | null;
  coins: number;
  hasSkills: boolean;
  hasApplied: boolean;
};

export type ReminderMessage = { key: string; title: string; body: string; screen: ReminderScreen };

/** Douala is UTC+1 all year. Outside the two windows, nothing is sent. */
export const slotAt = (now: Date): ReminderSlot | null => {
  const hour = new Date(now.getTime() + 60 * 60 * 1000).getUTCHours();
  if (hour === 12 || hour === 13) return 'midday';
  if (hour >= 18 && hour < 21) return 'evening';
  return null;
};

type Variant = Omit<ReminderMessage, 'key'>;
type Candidate = { key: string; variants: Variant[] };

const plural = (n: number, one: string, many: string) => (n > 1 ? many : one);
const short = (text: string) => (text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text);

const candidatesFor = (facts: ReminderFacts): Candidate[] => {
  const list: Candidate[] = [];
  if (facts.newOffers > 0) {
    const n = facts.newOffers;
    list.push({
      key: 'offers',
      variants: [
        { title: `📬 ${n} ${plural(n, 'nouvelle offre', 'nouvelles offres')} sans toi`, body: `${plural(n, 'Elle est arrivée', 'Elles sont arrivées')} depuis ta dernière visite. Va voir avant les autres !`, screen: 'stages' },
        { title: '👀 Ça bouge côté offres', body: `${n} ${plural(n, 'offre publiée', 'offres publiées')} depuis ton dernier passage. Deux minutes suffisent pour trier.`, screen: 'stages' },
      ],
    });
  }
  if (facts.documentTitle) {
    const title = short(facts.documentTitle);
    list.push({
      key: 'document',
      variants: [
        { title: '📄 Ton document prend la poussière', body: `« ${title} » n’a pas bougé depuis un moment. Un paragraphe aujourd’hui ?`, screen: 'documents' },
        { title: '✍️ Juste un paragraphe', body: `« ${title} » t’attend là où tu l’as laissé. Il ne va pas s’écrire en te regardant.`, screen: 'documents' },
      ],
    });
  }
  if (facts.coins > 0) {
    list.push({
      key: 'coins',
      variants: [
        { title: `💰 ${facts.coins} coins à ramasser`, body: 'Ouvre l’app aujourd’hui et ils sont à toi. Demain, ceux-là auront disparu.', screen: 'account' },
        { title: '🪙 Tes coins du jour t’attendent', body: `+${facts.coins} coins juste pour passer dire bonjour. Ils servent à postuler.`, screen: 'account' },
      ],
    });
  }
  if (!facts.hasSkills) {
    list.push({
      key: 'skills',
      variants: [
        { title: '🕵️ Profil mystère', body: 'Sans tes compétences, impossible de te trouver le bon stage. Ajoute-les en une minute.', screen: 'account' },
      ],
    });
  }
  if (!facts.hasApplied) {
    list.push({
      key: 'first_application',
      variants: [
        { title: '🎯 Ta première candidature ?', body: 'Zéro envoyée pour l’instant. Le plus dur, c’est la première : choisis une offre.', screen: 'stages' },
      ],
    });
  }
  if (facts.inactiveDays >= 3) {
    list.push({
      key: 'missing',
      variants: [
        { title: `🥲 ${facts.inactiveDays} jours sans toi`, body: 'On ne boude pas. Enfin, un peu. Reviens faire un tour !', screen: 'home' },
      ],
    });
  }
  list.push(
    { key: 'two_minutes', variants: [{ title: '⏱️ Deux minutes, pas plus', body: 'Une offre lue ou une phrase de rapport : ça compte pour aujourd’hui.', screen: 'home' }] },
    { key: 'future_you', variants: [{ title: '🎓 Un message de toi en juillet', body: '« Merci d’avoir avancé un peu chaque jour. » Allez, on s’y met ?', screen: 'home' }] },
    { key: 'scroll', variants: [{ title: '📱 Tant qu’à scroller…', body: 'Autant scroller des stages. Tes réseaux seront encore là après.', screen: 'stages' }] },
  );
  return list;
};

/**
 * Evening with a streak of 2 days or more: always the streak. Otherwise the message used the
 * longest ago (never used first), so two reminders in a row never look the same.
 * `recentKeys` goes from the latest to the oldest.
 */
export const pickReminder = (slot: ReminderSlot, facts: ReminderFacts, recentKeys: string[], dayNumber: number): ReminderMessage => {
  if (slot === 'evening' && facts.streak >= 2) {
    const variants: Variant[] = [
      { title: `🔥 Ta série de ${facts.streak} jours est en danger`, body: 'Elle s’éteint à minuit. Ouvre l’app une seconde pour la sauver !', screen: 'home' },
      { title: `🧯 ${facts.streak} jours d’affilée… et ce soir ?`, body: 'Ne laisse pas ta série partir en fumée. Un petit passage suffit.', screen: 'home' },
    ];
    return { key: 'streak', ...variants[dayNumber % variants.length] };
  }
  const age = (key: string) => {
    const index = recentKeys.indexOf(key);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  const best = candidatesFor(facts).reduce((a, b) => (age(b.key) > age(a.key) ? b : a));
  return { key: best.key, ...best.variants[dayNumber % best.variants.length] };
};
