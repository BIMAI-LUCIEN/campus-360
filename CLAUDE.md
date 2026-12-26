# Campus 360 — Monorepo

Ce document décrit l'architecture exacte et actuelle du monorepo Campus 360 pour guider le travail des développeurs et des agents d'intelligence artificielle.

> **Carte de code :** avant de lire du code, consulter `contexte-code.md` (sommaire puis sections ciblées), puis le périmètre de `plan.md`.
> **Graphe sémantique :** consulter `graphify-out/GRAPH_REPORT.md` pour explorer les liens entre modules sans lire de fichiers inutiles.

---

## 1. Vue d'ensemble des 4 services

Le monorepo comprend **4 services applicatifs** hébergés sur un VPS Linux de production (`Ubuntu 24.04`, PM2, Nginx, PostgreSQL) :

1. **App Mobile Expo / React Native** (racine) :
   - Package : `campus-360` (version 1.2.0)
   - Plateformes : Android (APK/AAB), iOS, Web (Expo Web)
   - Lancement dev : `npm run start` / `npm run web`
   - Typecheck : `npm run typecheck` (`node --stack_size=8192 node_modules/typescript/bin/tsc --noEmit`)
   - Verrouillage design : `npm run lint:colors` (191 couleurs brutes autorisées, aucune addition sans thème)

2. **Backend API Mobile (`mobile-api/`)** :
   - Package : `campus-360-mobile-api` (Next.js 15, Node runtime, port local **3002**)
   - Production : `https://api.campus360b.site`
   - Rôle : Business logic mobile (authentification Better Auth, stages & candidatures, WhatsApp via Evolution API, gestion de compte & suppression RGPD, documents & IA, wallet en coins, paiements SasPay)
   - Typecheck : `cd mobile-api && npm run typecheck`
   - Migrations : `cd mobile-api && npm run migrate` (`scripts/migrate.mjs` vérifiant `public.schema_migrations`)
   - Tests : `cd mobile-api && npm test` (`node --test tests/*.test.mjs`, 188 tests automatisés)

3. **Portail Recruteur & Admin (`recruiter-web/`)** :
   - Package : `campus-360-admin` (Next.js 15 App Router, Tailwind CSS v4, port local **3001**)
   - Production : `https://admin.campus360b.site`
   - Rôle : Dashboard administrateur (gestion du catalogue PDF, validation des stages scrapés, suivi des utilisateurs et transactions)
   - Typecheck : `cd recruiter-web && npm run typecheck`
   - Build : `cd recruiter-web && npm run build` (20/20 pages statiques générées)
   - Architecture : Zéro doublon API mobile (toutes les routes `/api/mobile/*` et `/api/ai/*` ont été retirées en 23.22)

4. **Site Public & Landing (`landing-site/`)** :
   - Package : `landing-site` (Next.js 15, port local **3000**)
   - Production : `https://campus360b.site`
   - Rôle : Vitrine publique, présentation des fonctionnalités, téléchargement de l'APK, formulaire de contact et mentions légales

---

## 2. Articulation et Routage Réseau

### Routage Client App Mobile (`src/features/auth/betterAuth.ts`)
- `baseUrlFor(path)` route automatiquement :
  - Chemins `/api/mobile/*` et `/api/ai/*` → `mobileApiBaseUrl` (port **3002** en dev, `https://api.campus360b.site` en prod)
  - Chemins `/api/auth/*` → `authBaseUrl` (port **3001** en dev via Better Auth admin, `https://api.campus360b.site` en prod)
- En développement avec tunnel Expo (ngrok) : `metro.config.js` relaie automatiquement `/api/mobile/` et `/api/ai/` vers le port 3002 et `/api/auth/` vers le port 3001.

### Authentification & Sessions
- Moteur : **Better Auth** (PostgreSQL direct via `pg`).
- Cookie de session : `better-auth.session_token` (préfixé `__Secure-` en production HTTPS).
- Vérification d'e-mail : **obligatoire en production** (`requireEmailVerification: true` si `NODE_ENV === 'production'`).
- Rôles : `student` par défaut, `admin` pour l'accès au tableau de bord.
- Sécurité : Zéro repli fictif (`guest-student` et `student-offline` supprimés), tokens en URL refusés (authentification par Cookie ou Bearer uniquement).

---

## 3. Modèle Économique & Lancement

> Grille complète : `contexte.md` §19 (modèle v2, 2026-10-30) et §27 (modèle v3, 2026-12-22). Source de vérité des montants : `mobile-api/lib/pricing.ts` et `mobile-api/lib/stage-pricing.ts` (copie identique dans `src/features/stages/stagePricing.ts`).

- **Pas d'abonnement récurrent** : portefeuille prépayé en coins (1 coin = 1 FCFA). Packs et Pass s'achètent une seule fois.
- **Candidature** (CV adapté et lettre compris) : 300 FCFA (offre non rémunérée), 500 FCFA (offre rémunérée ou emploi). Packs : Starter 1 000 FCFA = 5 crédits, Recherche active 2 000 FCFA = 12 crédits + 1 jour de Pass Révision ; crédits valables 30 jours, consommés avant les coins (1 ou 2 par candidature), rendus si l'envoi échoue. Pack Soutenance 2 700 FCFA = 1 rapport complet + Pass 7 jours.
- **Coins offerts (`bonus_coins`)** : bienvenue et coins du jour, valables seulement pour les candidatures, 300 coins du jour par mois au plus.
- **Modèles IA** : Gemini Helium pour ce qui est payé (plafonds dans `lib/premium.ts`), Claude Haiku 5.5 pour le reste. Tout appel passe par `openRouterFetch`, qui enregistre le coût dans `app_ai_costs`.
- **Contribution PDF** : 50 coins tous les 5 PDF publiés (`CONTRIBUTION_REWARD`, `CONTRIBUTION_REWARD_EVERY`, règle du 2026-12-26), jamais 50 par PDF. Ne compte qu'un PDF utile, absent du catalogue et validé par l'admin.
- **Coins du jour** (2026-12-22) : +50 à la première ouverture, +50 quand une autre personne ouvre le lien de partage (`/telecharger?ami=<code>`, route publique `share/visit`), soit 100 par jour au plus (jour de Douala). `DAILY_LOGIN_REWARD` / `DAILY_SHARE_REWARD`, route `wallet/bonus`. L'app ne peut pas se créditer le partage elle-même.
- **Crédits IA (`ia_credits`)** : conservés pour l'éditeur et la génération de CV et de lettre (décision du 2026-11-01), non convertis en coins ni en Pass. La rédaction complète d'un rapport ou d'un mémoire se paie en coins depuis le 2026-12-22.
- **Rédaction** : plan gratuit ; première partie gratuite une fois par compte (rapport ou mémoire), jamais le document entier ; l'assistant de l'éditeur suit la même règle (3 rédactions gratuites dans la première partie, `lib/writing-access.ts`, puis 402 `WRITING_LOCKED`) ; un document payé est ouvert partout sans autre débit ; rapport 2 000 FCFA ; mémoire 4 000 FCFA au forfait ou 1 000 FCFA par chapitre.
- **PDF** : lecture gratuite. IA sur les PDF : 5 demandes gratuites par jour, puis Pass Révision 200 FCFA / 24 h ou 1 000 FCFA / 7 jours (40 demandes par jour).
- **Lancement** : `FREE_LAUNCH_MODE` / `FREE_LAUNCH_UNTIL` ne rendent plus rien gratuit ; ils fixent le bonus d'inscription (1 000 coins pendant le lancement, 300 ensuite ; `STARTING_COINS` le remplace s'il est posé).
- **Paiements réels** : recharge Mobile Money (MTN MoMo, Orange Money) via **SasPay** dès 500 FCFA, validée par webhook signé (HMAC-SHA256).
- **Plafond IA** : quota journalier anti-abus (60 requêtes IA par utilisateur et par 24 h) sur toutes les routes de génération et chat, Pass ou non.

---

## 4. Design System & Charte Graphique

- Fichier source : `src/theme/stitch.ts`
- Style : **Clean White & Royal Violet** (typographie soignée, contraste élevé, badges aux angles adoucis)
- Tokens principaux :
  - `sienna` / Primaire : `#7C3AED` (Violet Royal)
  - `paper` / Fond clair : `#FFFFFF` / `stitchColors.paperSoft` `#F8FAFC`
  - `ink` / Texte principal : `#0F172A`
  - `inkMuted` / Texte secondaire : `#64748B`
  - `emerald` / Succès & badges : `#047857`
- Verrouillage automatique : `npm run lint:colors` interdit l'ajout direct de couleurs hexadécimales brutes dans les composants React Native.

---

## 5. Base de Données & Migrations

- Moteur : PostgreSQL direct via `pg.Pool` (avec support SSL vérifié en production).
- Schéma de suivi : `public.schema_migrations` (numérotation séquentielle `0000_baseline.sql`, `0009_...`, etc.).
- Exécution : `cd mobile-api && npm run migrate`. Aucune instruction DDL dynamique (`create table`) n'est exécutée au runtime applicatif.

---

## 6. Fichiers Partagés (Jumeaux)

Certains utilitaires sont partagés entre `mobile-api/lib/` et `recruiter-web/lib/` :
- `lib/origins.ts` : Liste des origines autorisées et validation CORS stricte
- `lib/client-ip.ts` : Extraction sécurisée de l'adresse IP derrière proxy inverse
- `lib/db-ssl.ts` : Configuration SSL pour les connexions PostgreSQL

*Note : Les tests automatisés (`mobile-api/tests/sessions-origins.test.mjs`) vérifient en continu l'alignement strict de ces fichiers.*
