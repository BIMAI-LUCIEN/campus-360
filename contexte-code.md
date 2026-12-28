# Contexte de code : Campus 360







> **Fichier pivot n°1.** Carte intelligente du code, lue en premier par tous les skills de développement (`/brainstorming` sur un projet existant, `/plan-task`, `/plan-detail`, `/execute`, `/test-and-verify`, `/cybersec`, `/vps-deploy`, `/apex`, `/oneshot`).



> **Écrit par :** `/code-analyzer-context`. **Mis à jour par :** chaque skill, en dernière étape, pour ce qu'il a changé ou appris.



> **Dernière mise à jour :** 2026-10-20 — **Commit analysé :** `fcd08ed` sur `main` (scan complet, Mode 1, vérifié contre le code).







## 0. Mode d'emploi



- Lire le **sommaire**, puis seulement les sections utiles à la tâche.



- Chaque fichier cité a son rôle en une ligne : ouvrir **uniquement** les fichiers désignés, pour vérifier ou modifier.



- Une information absente ou fausse ici : la corriger ici en fin de tâche et l'ajouter au journal (§13).



- Règle d'or : ne pas lire de code à l'aveugle sans consulter cette carte et `graphify-out/GRAPH_REPORT.md`.







> **Contrôle ciblé (2026-11-20, `e8fe6ed`) :** route et service de suggestions de missions (§6), tests `mobile-api/tests/cv-suggest.test.mjs` et filtre numérique `numbersGrounded` dans `mobile-api/lib/cv-fill.ts`. Le reste de la carte conserve son commit de référence.

## Sommaire



1. Identité et services · 2. Commandes vérifiées · 3. Carte des zones fonctionnelles (3.1 à 3.8) · 4. Flux principaux · 5. Données (tables, migrations) · 6. Index des routes API · 7. Conventions et garde-fous · 8. Fichiers jumeaux et copies divergentes · 9. Variables d'environnement · 10. Pièges connus et dette · 11. Sécurité · 12. Déploiement et vérifications · 13. Journal des mises à jour







---







## 1. Identité et services



| Service | Dossier | Rôle | Dev (port) | Prod (URL / hôte) |



|---|---|---|---|---|



| **Application mobile** | `src/` (racine) | App Expo / React Native pour étudiants (stages, CV officiel, documents IA, wallet, PDF) | `npm run start` (8081) | EAS / APK Android (`landing-site/public/downloads/campus-360.apk`) |



| **Backend API mobile** | `mobile-api/` | Next.js 15 App Router : Better Auth, Postgres direct, IA OpenRouter, paiements SasPay, WhatsApp Evolution API | 3002 | `https://api.campus360b.site` (VPS) |



| **Portail admin / recruteur** | `recruiter-web/` | Next.js 15 : tableau de bord admin, catalogue PDF, packs, stages, et **copies** des routes `/api/mobile/*` | 3001 | `https://admin.campus360b.site` (VPS) |



| **Site vitrine** | `landing-site/` | Next.js 15, Better Auth propre, formulaire de contact, téléchargement APK | 3000 | `https://campus360b.site` (VPS) |



| **Agents de scraping** | `scripts/agents/` | Python : collecte d'offres et rapports, pipeline 4 agents, ingestion Postgres (voir §3.7) | — | lancés à la main ou par planificateur (voir §12) |



| **Automatisations n8n** | `scripts/n8n/` | Workflows d'envoi des candidatures (WhatsApp + e-mail PDF) | 5678 | `https://n8n.blackcompany.site` (Docker VPS) |



| **Evolution API** | externe / Docker | Passerelle WhatsApp multi-instances | 8081 | `https://wa.blackcompany.site` (Docker VPS) |







- **Stack :** React Native 0.81.5, Expo SDK 54, React 19, Next.js 15, TypeScript 5.9, Better Auth, PostgreSQL (`pg`), Python 3.12 (scraping).



- **Cadrage produit :** `contexte.md`. **Plan :** `plan.md`. **Graphe :** `graphify-out/GRAPH_REPORT.md` (non vérifié dans ce scan).







---







> **Site web de l'app (2026-12-27, `feat/site-web`, en ligne) :** `app.campus360b.site` = export Expo web de `src/`. Adresses et bouton Retour : `src/web/webRoutes.ts`, `src/web/useWebHistory.ts` ; fenêtres centrées sur ordinateur : `src/web/centerSheets.ts` + `public/index.html` ; présentation ordinateur dès 1024 px (`useIsDesktopWeb`) : `src/web/WebDesktopShell.tsx` (menu), `WebHome.tsx`, `WebOffer.tsx`, `WebAuthPanel.tsx`, `OrbitProgress.tsx` ; police de marque sur tous les textes web : `webFonts.ts` (importé en premier dans `index.ts`). En web, connexion et données passent toutes les deux par l'API. CV en PDF : `POST /api/mobile/stages/cv-pdf` (`renderClientHtmlToPdf`, scripts et réseau coupés). Mise en ligne : `docs/deploy/WEB_APP.md`, `.github/workflows/deploy-web-app.yml`.
> **Cadres sur ordinateur (2026-12-27, en ligne le 2026-12-28) :** offres et PDF en grille de cadres. `src/web/webCard.ts` (cadre commun), `src/web/WebOffer.tsx` (`OfferCard`, `OfferVisual` avec secours si l'affiche a expiré), `src/web/WebDocumentCard.tsx` (vraie première page via `preview_path` Cloudinary), `src/web/WebPanel.tsx` (fiche d'offre en fenêtre), `useWebGrid` dans `src/web/useWebLayout.ts` (colonnes). Photos de secteur, app et site : `src/features/stages/offerVisuals.ts` (test `mobile-api/tests/offer-visuals.test.mjs`). `WebDocumentRow.tsx` et `OfferRow` supprimés.
>
> **Profil sur ordinateur (en ligne le 2026-12-28) :** `src/web/WebProfileSettings.tsx` remplace les listes de `ProfileScreen.tsx` à partir de 1024 px (valeurs visibles, bouton par réglage, rappels en interrupteur direct) ; mêmes `testID` `menu-*` que le téléphone. Sous 1240 px, les cartes passent au-dessus. `Linking.openSettings` n'existe pas sur le web : boutons masqués.

## 2. Commandes vérifiées



Lancées le 2026-10-20 sur `main` (`fcd08ed`) :







| But | Dossier | Commande | Résultat |



|---|---|---|---|



| Typecheck app | racine | `npx tsc --noEmit` | 🟢 code 0 |



| Typecheck mobile-api | `mobile-api/` | `npx tsc --noEmit` | 🟢 code 0 |



| Typecheck recruiter-web | `recruiter-web/` | `npx tsc --noEmit` | 🟢 code 0 |



| Typecheck landing-site | `landing-site/` | `npx tsc --noEmit` | 🟢 code 0 |



| Tests mobile-api | `mobile-api/` | `npm test` | 🟢 130 réussis, 0 échec, 10 ignorés (serveur ou clé IA absents) — 2026-10-20 |



| Couleurs en dur | racine | `npm run lint:colors` | 🟢 192 (base 192) |



| Tests Python scraping | `scripts/agents/` | `PYTHONUTF8=1 python -m unittest discover -s tests -p "test_*.py"` | 🟢 56 tests OK, sans réseau ni base (2026-10-20, module 25) ; appels réels : `python tests/test_llm_agents.py --live` |



| Test M1 tokens | racine | `node scripts/test-m1-tokens.mjs` | 🟢 7 suites réussies |



| Test adversarial M3 | racine | `node scripts/test-challenger-m3-adversarial.mjs` | 🟢 83/83 (2026-10-20, tâche 25.4) |







Santé production : non revérifiée dans ce scan (voir §12).







---







## 3. Carte des zones fonctionnelles







### 3.1 Authentification & sessions



- **But :** comptes étudiants et admin (Better Auth), vérification d'e-mail, sessions, protection contre la force brute.



- **Fichiers clés :**



  - `mobile-api/lib/auth.ts` — config Better Auth : plugins, origines de confiance (`trustedOriginList`), vérification d'e-mail obligatoire en production, throttle de connexion.



  - `mobile-api/lib/origins.ts` — **liste exacte** des origines de confiance (`isTrustedOrigin`, `trustedOriginList`), sans joker. Utilisée par `middleware.ts`, `mobile-access.ts` et `auth.ts`.



  - `mobile-api/lib/mobile-access.ts` — `requireMobileUser()` : session par cookie ou `Authorization: Bearer` uniquement (plus de `?token=` ni de session par identifiant interne). `ensureMobileUser()` : rattachement à `app_users`, données legacy seulement si e-mail vérifié, conflit d'e-mail → 409.



  - `mobile-api/lib/login-throttle.ts` — anti-force brute sur connexion (clé e-mail + IP du client).



  - `mobile-api/lib/client-ip.ts` — IP du client : `x-forwarded-for` (dernière entrée) **seulement** si `TRUST_PROXY=true`, sinon `unknown`.



  - `mobile-api/middleware.ts` — CORS et en-têtes de sécurité sur `/api/*` et `/auth/*`, via `isTrustedOrigin`.



  - `src/features/auth/betterAuth.ts` — client Better Auth côté app, gestion `EMAIL_NOT_VERIFIED`.



  - `src/ui/screens/AuthScreen.tsx` — connexion, inscription, vérification par code à 6 chiffres.



  - `recruiter-web/lib/auth.ts` — Better Auth admin (vérification e-mail obligatoire en production, origines via `origins.ts`).



  - `landing-site/lib/auth.ts` — Better Auth du site vitrine (vérification e-mail désactivée : aucun envoi d'e-mail sur ce site).



- **Routes :** `/api/auth/[...all]`, `/api/mobile/account`, `/api/mobile/auth-capabilities`, `/api/mobile/reset-password-redirect`.



- **Tables :** `user`, `session`, `account`, `verification` (Better Auth) ; `app_users`, `app_login_attempts`, `app_rate_limits`.







### 3.2 Stages : offres, candidatures et envoi



- **But :** offres de stage, matching, CV officiel, candidature en un clic (WhatsApp / e-mail), suivi.



- **Fichiers clés :**



  - `src/ui/screens/StagesScreen.tsx` — liste des offres, erreur réessayable, contacts désactivés si absents.



  - `src/features/stages/AiApplyModal.tsx` — candidature assistée, CV au gabarit officiel, lettre. Écran de fin : `onApplicationComplete` ouvre le suivi (`onOpenApplications` depuis `StagesScreen`).



  - `src/features/stages/useApplyOnSite.ts` — offres `LINK` : voie gratuite qui ouvre le site (https seulement), demande « Tu as postulé ? » au retour et ajoute au suivi via `/stages/apply-on-site`. Sur une offre `LINK` active, la carte propose aussi le kit payant (« Préparer mon dossier · 300/500 FCFA ») qui ouvre `AiApplyModal` en mode site et affiche `ApplyKitPanel.tsx` (CV PDF, lettre, 4 réponses prêtes et jusqu'à 5 questions collées).



  - `src/features/stages/stagesApi.ts` — client stages ; plus de données de démonstration (23.2).



  - `src/features/stages/applicationsCache.ts` — purge des candidatures fictives, budget de stockage sécurisé.



  - `src/features/stages/contactTargets.ts` — résolution des contacts entreprise (aucune valeur en dur).



  - `src/features/stages/cvHtml.ts` — génération HTML du CV, échappement, `[à compléter]` pour les champs manquants.



  - `src/features/stages/aiMatchEngine.ts` & `src/features/stages/stageMatchingCore.ts` — moteur déterministe strict (0–100 %, 50 % compétences composées/synonymes, 35 % 14 filières, 10 % ville/université, 5 % niveau/type, bornes de mots sans faux positifs) + client IA `src/features/stages/aiMatchApi.ts`.
  - `mobile-api/lib/stage-matching-core.ts` & `mobile-api/lib/stage-ai-match.ts` — cœur pur partagé (parité avec `src/features/stages/stageMatchingCore.ts`) et calibrage sémantique IA OpenRouter en cache (`POST /api/mobile/stages/ai-match`).



  - `src/features/stages/addedAt.ts` — `formatAddedAgo(createdAtIso, now)` : « Ajouté il y a … » puis date absolue en heure du Cameroun au-delà de 7 jours ; affiché sur la carte d'offre (`StagesScreen.tsx`).



  - `mobile-api/lib/stages-db.ts` — `listStageJobs`, `getStageJob` (null si id invalide ou inconnu), candidatures, dispatch. Plus de repli fictif (23.1).



  - `mobile-api/lib/stages-errors.ts` — `stageErrorStatus`, réexporte `isDatabaseUnavailable`.



  - `mobile-api/lib/dispatch-target.ts` — destinataire d'une candidature (e-mail ou WhatsApp), 422 si absent.



  - `mobile-api/lib/evolution-api.ts` — WhatsApp Evolution : jumelage, pas de code généré en local (23.6).



  - `mobile-api/lib/whatsapp-target.ts` — résolution de cible (`resolveWhatsAppTarget`), contrôle de propriété d'instance (`isOwnInstance`), normalisation de numéro (`normalizeTargetPhone`) (23.7).



  - `scripts/n8n/send_stage_application_workflow.json` — workflow n8n d'envoi WhatsApp et e-mail avec PDF.



- **Routes :** §6 (`/api/mobile/stages*`, `/api/mobile/whatsapp/instance`).



- **Tables :** `stage_jobs`, `stage_companies`, `stage_students`, `stage_applications` (statut `stage_app_status`), `stage_job_rejections` (migration 0005).







### 3.3 Documents académiques : rédaction, IA, export



- **But :** rapport de stage, mémoire, CV, lettre ; sections, sources, fichiers, export PDF et DOCX ; coach de soutenance.



- **Fichiers clés :**



  - `src/features/documents/DocumentEditorScreen.tsx` — éditeur WYSIWYG, plan interactif.



  - `src/features/documents/DocumentsScreen.tsx` — liste des documents, prix affichés via `freeLabel()`.



  - `src/features/documents/DocumentStylePanel.tsx` — réglages de style (police, interligne, marges).



  - `src/features/documents/SectionInterview.tsx`, `documentFilesApi.ts`, `aiHtml.ts` — entretien de section, fichiers, nettoyage HTML côté app.



  - `mobile-api/lib/documents-db.ts` — CRUD documents et sections (copie divergente dans `recruiter-web`, §8).



  - `mobile-api/lib/document-pdf.ts`, `document-docx.ts`, `pdf-render.ts` — rendus PDF (Puppeteer) et DOCX.



  - `mobile-api/lib/document-files-db.ts`, `file-storage.ts`, `file-signing.ts`, `file-urls.ts`, `file-validation.ts` — fichiers joints, URL signées.



  - `mobile-api/lib/source-extraction.ts`, `chunking.ts`, `safe-fetch.ts` — sources documentaires, découpage, récupération d'URL protégée.



  - `mobile-api/lib/interview.ts` — entretien de section et coach.



  - `mobile-api/lib/document-numbering.ts` ↔ `src/features/documents/documentNumbering.ts` (jumeaux, test `twin-files`) — numérotation des titres et légendes, **détection auto** des tableaux et images sans légende (`autoCaptionHtml` : `<caption>`, paragraphe « Tableau 3 : », titre le plus proche, `alt` de l'image), retrait des conseils IA à l'export (`stripAiSuggestions`, `<aside class="doc-ai-suggestion doc-suggest-figure|table">`), repères à compléter (`findTodoMarkers`, `fillTodoMarker`, `highlightTodoMarkers`, crochets hors citations `[1]` et `[Source 2]`). Utilisé par l'export PDF/DOCX et par l'aperçu de l'éditeur (`buildPreviewHtml`).

  - `src/features/documents/DocumentTodoPanel.tsx` (liste « À compléter » par section, remplit le crochet dans le texte), `DocumentOutlineView.tsx` (sommaire et listes des figures/tableaux en direct dans les sections Sommaire et Listes). Cartes de conseil IA dans l'éditeur (`editorTemplate.ts` : `insertSuggestedTable`, `dismissSuggestion`, message `suggestion`).

  - `src/features/stages/CvFullPreviewModal.tsx` — aperçu plein écran du CV (et de la lettre) : bouton « Prévisualiser » à l'étape Corriger, « Voir en entier » à Vérifier, dans Documents (CV enregistrés, CV officiel), le créateur de CV et le détail d'une candidature. `A4HtmlPreview` dans `CvTemplatePreview.tsx`.

  - **Modèles de CV (25)** — catalogue en base `public.cv_templates` (`sql/0035_cv_templates.sql` : 15 designs ; `sql/0036_cv_templates_pro.sql` : 10 designs inspirés de la « Bibliothèque de Templates PRO », ids `clinique`, `banque`, `fil`, `anthracite`, `cyan`, `jaune`, `bleu-ciel`, `azur`, `gris`, `arche`). Un design = `layout_family` (10 familles fixes) + `theme_config` (couleurs, police, densité, photo) + `custom_css` ≤ 4 Ko assaini (pas de `<`/`>`, donc pas de sélecteur enfant `>`). Rendu : `generateParametricCvHtml` dans `src/features/stages/cvHtml.ts`. Lecture : `GET /api/mobile/cv-templates` (`mobile-api/lib/cv-templates-core.ts`, repli `FALLBACK_CV_TEMPLATES`) → `src/features/stages/cvTemplatesApi.ts` → `CvTemplatePickerModal.tsx` (vignettes `assets/cv-templates/<id>.png` dans `BUNDLED_THUMBNAILS`, sinon schéma). **Trois copies à garder identiques** : `CV_TEMPLATES` (app), `FALLBACK_CV_TEMPLATES` (API), migrations SQL — test `tests/cv-templates.test.mjs`. Vignettes : `cd mobile-api && PUPPETEER_EXECUTABLE_PATH=<chrome> node scripts/render-cv-thumbnails.mjs --only id1,id2`.

  - `mobile-api/lib/writing-rules.ts` (`ACADEMIC_VISUALS_RULE` : tableaux légendés, figures conseillées, crochets `[À COMPLÉTER : …]`, injectée dans `generate-full`, `[id]/chat` draft_section et l'entretien), `document-numbering.ts`, `document-style-schema.ts`, `editor-html.ts`, `html-text.ts`, `academic-stage-template.ts` — règles d'écriture, gabarits, schéma de style.
  - `mobile-api/lib/acronyms.ts` : fonctions qui complètent la liste des sigles à partir du texte rédigé ; appelées par `completeAcronyms` dans `generate-full/route.ts` (test `acronyms.test.mjs`).



  - `mobile-api/lib/sanitize-html.ts` — assainissement HTML (liste blanche de balises). Appelée par les routes d'entretien, pas encore par toutes les routes IA (voir §10).



  - `mobile-api/lib/llm.ts` — client IA OpenRouter. Claude Haiku 5.5 (`PRIMARY_MODEL`) en tête de toutes les listes (`DRAFTING_MODELS`, `VISION_MODELS`, `CV_MODELS`, aussi `lib/pdf-zone.ts`), effort `high` (`reasoningEffort()`, variable `OPENROUTER_REASONING_EFFORT`), marge de réflexion ajoutée à `max_tokens` par `outputTokensFor()` : toute route qui appelle OpenRouter elle-même doit passer `outputTokensFor(model, n)` et `...modelRequestOptions(model)`, sinon Haiku peut rendre une réponse vide.



- **Routes :** §6 (`/api/mobile/documents*`).



- **Tables :** `app_documents`, `app_document_sections`, `app_document_files`, `app_document_sources`, `app_document_chunks`, `app_document_images`, `app_document_purchases`.







### 3.4 Monétisation, wallet et mode gratuit de lancement



- **But :** portefeuille en coins (1 coin = 1 FCFA), achats PDF et packs, crédits IA, recharge Mobile Money (**SasPay**, seule passerelle dans le code), mode gratuit de lancement.



- **Fichiers clés :**



  - `mobile-api/lib/free-launch.ts` — **source de vérité** du mode gratuit, copie identique dans `recruiter-web/lib/free-launch.ts` (test de parité). Exporte `resolveFreeLaunch` (lève une erreur en production si `FREE_LAUNCH_MODE` n'est pas `true`/`false`, ou si `true` sans `FREE_LAUNCH_UNTIL`), `isFreeLaunch`, `freeLaunchState`, `resolveStartingCoins` (1000 pendant le lancement, 300 ensuite), `resolveAiCost` / `aiCost` (0 pendant le gratuit ; 1 passage, 2 CV ou lettre, 3 document complet après).



  - `mobile-api/lib/bonus-core.ts` (SQL sur un client de transaction), `bonus.ts` : coins du jour (`daily-login:` / `daily-share:AAAA-MM-JJ`, jour de Douala) et première partie gratuite unique par compte (`first-part:doc:<id>` ou `first-part:workshop:<generationId>`). Tout est écrit en lignes `bonus` de `app_wallet_transactions`, portefeuille verrouillé `for update`.

  - `mobile-api/lib/document-unlock-core.ts` : `firstPartOf`, `sectionsToWrite` (sections vides seulement), `payForWritingOn` / `refundWritingOn` (référence `doc-full:<documentId>`), utilisés par `generate-full`.

  - `mobile-api/lib/writing-access-core.ts` (`reserveSectionDraftOn`, `FREE_SECTION_DRAFTS` = 3, `WritingLockedError`, `careerOnlyRule`) et `writing-access.ts` (`withSectionDraft`, `isWritingUnlocked`) : règle unique des routes `documents/ai`, `[id]/chat` (`draft_section`) et `interview`. Toute nouvelle route qui rédige une section doit passer par `withSectionDraft`.
  - `mobile-api/lib/share-core.ts` (`creditShareVisitOn`, `ownShareCodeOn`, `isBotAgent`), tables `app_share_links` et `app_share_visits` (`sql/0037_share_links.sql`) ; côté site : `landing-site/components/share-visit.tsx`. Demande `TRUST_PROXY=true`.
  - `src/features/security/IdentityWatermark.tsx` : filigrane nom et e-mail (identité posée par `AppShell`) sur l'éditeur, l'aperçu, l'atelier et le lecteur PDF.
  - `src/features/wallet/bonusApi.ts`, `DailyRewardsCard.tsx` (Profil), `src/features/documents/fullWritingApi.ts` (`writeDocument`), `src/features/security/screenCapture.ts` (`blockScreenCapture` : captures bloquées sur Android et iOS, module natif optionnel, inactif en dev et sur le web).

  - `src/config/launch.ts` — état gratuit côté app (désactivé par défaut, réglé par `setFreeLaunch` depuis `/api/mobile/account`), `freeLabel()`.



  - `mobile-api/lib/payment-rules.ts` — règles pures de paiement : `verifySaspaySignature` (validation HMAC-SHA256 sur `${timestamp}.${rawBody}` via `X-Webhook-Signature` + `X-Webhook-Timestamp` ou `X-Afriflow-Signature`, fenêtre anti-rejeu 300s, `timingSafeEqual`), `decideWebhookCredit` et `isMockAllowed`.

  - `mobile-api/lib/payments.ts` — initiation SasPay Checkout Sessions (`POST /checkout-sessions/` vers `https://api.saspay.me/api/v1` et ouverture hébergée sécurisée in-app via `WebBrowser.openBrowserAsync`), traitement transactionnel atomique du webhook (`processSaspayWebhook`, appelé par `verifyAndProcessMobilePaymentWebhook`) avec gestion de `failure_message` et séparation stricte des états de paiement.
  - **Temps réel du wallet (2026-12-22)** : `sql/0038_wallet_live_notify.sql` (déclencheurs `pg_notify('wallet_changed', user_id)`), `lib/wallet-live-core.ts` + `wallet-live.ts` (une connexion `LISTEN` par processus ; le pooler Supabase 6543 ignore `LISTEN`, bascule automatique sur 5432 ou `DATABASE_LISTEN_URL`), `GET /api/mobile/wallet/stream` (SSE) ; app : `src/features/wallet/walletLive.ts` (`subscribeWallet`, `expo/fetch`) et `walletEvents.ts`. Les vérifications toutes les 3 s restent en secours.



  - `mobile-api/lib/db-errors.ts` — détection de base indisponible.



  - `mobile-api/lib/rate-limit.ts`, `route-rate-limit.ts` — limiteur PostgreSQL ; `failMode: 'closed'` pour les seaux `ai-`, `payments-`, `purchase-`, `wallet-`, `whatsapp-`.



  - `src/features/wallet/PaymentModal.tsx`, `walletApi.ts`, `paymentStatus.ts` — recharge avec suivi réel (polling 3 s, 60 essais sur `/checkout-sessions/{id}/status/` ou webhook) et lien direct vers la page de paiement hébergée SasPay (`paymentUrl`).



  - `mobile-api/lib/mobile-access.ts` — solde de départ via `resolveStartingCoins`.



- **Routes :** `/api/mobile/wallet/topup`, `/api/mobile/wallet/topup/[reference]`, `/api/mobile/wallet/webhook`, `/api/mobile/payments/initiate`, `/api/mobile/payments/webhook`, `/api/mobile/purchase/document`, `/api/mobile/purchase/pack`, `/api/mobile/ia-packs/purchase`.



- **Tables :** `app_wallets`, `app_wallet_transactions`, `app_pack_purchases`, `app_document_purchases`, `app_ia_usage_logs`.



- **À savoir :** en production, sans `FREE_LAUNCH_MODE` explicite, le serveur refuse les appels IA et d'achat (erreur levée à l'usage, pas au démarrage).







### 3.5 Portail recruteur et admin (`recruiter-web/`)



- **But :** tableau de bord admin : analytics, candidatures, entreprises, paiements, stages, utilisateurs, catalogue PDF et packs.



- **Fichiers clés :**



  - `recruiter-web/app/admin/analytics/AnalyticsDashboard.tsx` — graphiques Recharts.



  - `recruiter-web/app/admin/{overview,users,payments,stages,companies,applications}` — pages d'administration.



  - `recruiter-web/lib/auth.ts`, `mobile-access.ts`, `access.ts` — authentification admin, rôles, solde de départ.



  - `recruiter-web/lib/supabase-pdf.ts`, `course-db.ts` — catalogue PDF et stockage.



- **Routes :** §6 (`/api/admin/*` pour l'administration, `/api/mobile/*` en copie, `/api/pdf/*`, `/api/packs/*`).



- **Attention :** `recruiter-web` n'a pas les routes `stages/ingest`, `stages/dispatch`, `stages/review`, `whatsapp/instance`, `documents/scraped-reports`. Les routes stages existantes sont des copies divergentes (§8).







### 3.6 Landing site et distribution



- **But :** vitrine, formulaire de contact, téléchargement APK, inscription.



- **Fichiers clés :**



  - `landing-site/app/page.tsx` — accueil ; pages `tarifs`, `fonctionnalites`, `inscription`, `telecharger`, `contact`, `aide`, `a-propos`, `blog`.



  - `landing-site/app/api/contact/route.ts` — formulaire de contact (Resend).



  - `landing-site/lib/auth.ts`, `db.ts` — Better Auth et pool Postgres (`DATABASE_SSL_REJECT_UNAUTHORIZED`).



  - `landing-site/public/downloads/campus-360.apk` — binaire Android distribué.



  - Pages légales : `confidentialite`, `cookies`, `conditions`, `remboursement`, `mentions-legales`, `suppression-compte` (gabarit `components/legal-page.tsx`) ; bandeau d'information `components/cookie-notice.tsx` (cookies indispensables seulement : ajouter un outil d'audience impose un vrai consentement).







- **Vitesse (2026-12-23), à respecter :** les pages publiques sont statiques (`revalidate` d'un jour dans `app/layout.tsx`). Ne jamais lire la session dans `Navbar`, `SiteShell` ou le layout : le navigateur la demande à `app/api/session/route.ts`. Captures importées depuis `public/images/screens` (nom haché, AVIF, cache d'un an) ; un `Image` caché sur mobile reste en `lazy`, sinon il est téléchargé. Film : chargé à l'approche de l'écran, version 540p `presentation-mobile.mp4` sous 768 px (à régénérer avec `presentation.mp4`). Pas d'animation d'entrée en opacité 0 en haut de page.

### 3.7 Agents de scraping (`scripts/agents/`)



- **But :** collecter des offres de stage et rapports de stage (Cameroun, LinkedIn, Facebook, TikTok, web académique), les analyser et les enregistrer dans Postgres (`stage_jobs`, `scraped_stage_reports`).



- **Point d'entrée :** `run_scraper.py` (CLI : `--live` pour les sources payantes, `--dry-run`, `--no-db`, `--from-fixture`, `--offline-llm`) ; `evaluate_pipeline.py` (mesure sur le jeu étiqueté, hors git) ; `orchestrator.py` (`ScraperOrchestrator.run_full_pipeline`) ; `daily_scheduler.py` (démon unique : fenêtre 10 h à 12 h heure du Cameroun, une fois par jour, close au plafond).



- **Collecte :** `cameroon_jobs_agent.py`, `linkedin_agent.py`, `facebook_agent.py`, `web_academic_agent.py`, `apify_agent.py` (LinkedIn, Facebook, TikTok via Apify si `APIFY_API_TOKEN` présent), `ocr_flyer_agent.py` (lecture de flyers).



- **LinkedIn via Treg :** `treg_linkedin_agent.py` (`TregLinkedInAgent.search_jobs(query, kind)`) : stages = `employmentType: internship` + Cameroun, emplois = Cameroun ; transport HTTP `https://treg.to/call/anyapi.linkedin.search.jobs` (`X-Treg-Token`, plafond `X-Treg-Route-Max-Cost`) ou CLI `treg --json call` (VPS) ; rien sans `live`, plafond d'appels par passage, arrêt sur 429, offres hors Cameroun écartées. Ordre dans l'orchestrateur : Treg → Apify → repli RSS (`linkedin_agent.py`).



- **Plafond, expiration, journal :** `daily_cap.py` (jour camerounais) ; `JobStore.count_added_today`, `expire_due_offers`, `start_run` / `finish_run` (table `stage_scrape_runs`, migration 0014) ; plafond `config.DAILY_OFFER_CAP` (20) vérifié **avant** la collecte et offre par offre. Ces appels n'interrompent jamais un passage.



- **Pipeline d'offre (4 agents, `offer_pipeline.py`) :** `filter_agent.py` (règles déterministes, sans IA) → `classifier_agent.py` (stage / emploi / concours / formation / bruit) → `extractor_agent.py` (champs avec preuves) → `verifier_agent.py` (décision finale) → `company_check_agent.py` (agent 5, contrôle terrain, seulement en `--live` : recherche Google Treg `anyapi.google.serp.organic` pour trouver site / page Facebook / page LinkedIn de l'entreprise → `kyb_score` et statut `VERIFIED` dans `stage_companies` ; lien de l'offre testé (404/410 ou « plus de candidatures » → rejet) ; contact, ville au Cameroun et âge de l'annonce vérifiés ; tout doute fait passer une offre publiée en `pending_review` ; preuves dans `stage_jobs.evidence.company_check` ; une recherche par entreprise et par passage, entreprises déjà vérifiées non recherchées). Si le LLM est indisponible, l'offre passe en `deferred` (aucune supposition). Un item avec `kind_hint` (source structurée, LinkedIn) passe par `structured_evaluation` : type donné par la source, champs recopiés, **sans appel d'IA**, puis vérificateur.



- **Texte complet des offres :** `offer_page_reader.py` (`OfferPageReader.enrich`, appelé par l'orchestrateur avant le pipeline) : une offre dont la description fait moins de 600 caractères (résumé du flux RSS Google News) est remplacée par le texte de sa vraie page. Le lien Google News est décodé vers l'adresse de l'éditeur (cookie de consentement, requête signée `batchexecute`), puis le bloc principal est lu en direct (gratuit, bibliothèque standard). Si le site bloque (emploi.cm répond 403) ou demande une connexion, lecture via Exa par Treg (`exa.web.contents.get`, 0,001 $, rien en cas d'échec, seulement en `--live`, plafond `TREG_MAX_PAGE_READS_PER_RUN` = 30). L'adresse réelle remplace le lien Google dans `source_url` ; email et WhatsApp trouvés sur la page sont ajoutés. Les posts Facebook restent souvent illisibles (résumé conservé).



- **Documents académiques :** `ai_analyzer_agent.py` puis `database_ingestor.py` (`save_stage_report`).



- **Persistance :** `job_store.py` (psycopg2 direct) pour les offres et les rejets ; `database_ingestor.py` pour les rapports.



- **Autres :** `company_direct_reach_agent.py`, `defense_coach_agent.py`, `in_app_push_notifier_agent.py` (`trigger_job_alerts` : un appel à `POST /api/mobile/stages/alerts` en fin de passage réel ; push direct pour les rapports seulement), `reprocess_existing.py` (relance du pipeline sur `stage_jobs`), `llm_client.py` (client LLM unique).



- **Tests :** `scripts/agents/tests/` — `test_filter.py`, `test_verifier.py`, `test_llm_agents.py` : **aucune fonction `test_` détectée**, donc non exécutés. Le classifieur et l'extracteur n'ont pas de test.







### 3.8 Contributions PDF et anti-doublon (Module 27)

- **But :** l'admin importe des PDF en lot et l'étudiant partage les siens (`Partager des PDF`) ; chaque fichier est vérifié (vrai PDF, 20 Mo max), comparé au catalogue et aux envois actifs, résumé par l'IA, puis publié par l'admin. L'étudiant reçoit 50 coins tous les 5 PDF publiés (`CONTRIBUTION_REWARD_EVERY`).
- **Flux :** app `SharePdfsModal` → `POST /api/mobile/contributions` (un PDF par requête, `batchId` commun au lot, case de droits obligatoire) → `recordIntake` → statut `duplicate` / `probable_duplicate` / `pending_review` / `rejected`. Admin `ContributionsReview` → relais `recruiter-web /api/pdf/intake/*` (session admin) → `mobile-api /api/admin/pdf-intake*` (secret de service) → `publishUpload` (document + crédit en une transaction) ou `rejectUpload` (motif obligatoire).
- **Fichiers clés :**
  - `mobile-api/lib/pdf-dedup.ts` : `sha256`, `normalizeText`, `textFingerprint`, `minhashSignature`, `similarity`, `classifyDuplicate` (seuils 0,9 doublon, 0,7 probable, cosinus 0,95).
  - `mobile-api/lib/pdf-intake.ts` : `analyzePdf` (`requireValue` pour les étudiants : `contentProblem` sans IA, puis `value` forte / moyenne / faible, faible refusé, moyenne à confirmer ; signature PDF, texte vide ou scanné, IA sur 5 pages au plus (3 premières, milieu, fin), `detectLocalFlags` ISBN et données personnelles).
  - `mobile-api/lib/contributions-db.ts` : `findDuplicates`, `countUploads`, `recordIntake`, `getUpload`, `listUploadsForUser`, `listUploadsForAdmin`, `isUploadOwner`, `updateUploadSheet`, `reanalyzeUpload` (`MAX_AI_ATTEMPTS`).
  - `contributions-db.ts` `fingerprintCatalogue` + `app/api/admin/pdf-intake/fingerprints/route.ts` : donne une empreinte aux PDF du catalogue qui n'en ont pas (ajout par l'onglet Catalogue), 3 par appel, lancé à l'ouverture de l'onglet « Contributions étudiantes ». `contributionReward` : compteur et gains lus par l'app.
  - `mobile-api/lib/contributions-rules.ts` : `MAX_PER_BATCH` 10, `MAX_PER_DAY` 30, `checkBatchAllowance`, `isUuid`, `sanitizeSheetPatch`, `sanitizeFileName`, `EDITABLE_STATUSES`.
  - `mobile-api/lib/contribution-publish.ts` : `publishUpload` (idempotent : `alreadyPublished` ; doublons recherchés à nouveau par `closestDocument` ; `rewardStudent` paie le lot complet et inscrit 10 coins par PDF dans `contribution_rewards` ; verrou `for no key update` sur l'étudiant, un `for update` bloque), `rejectUpload`, `PublishError` ; `CONTRIBUTION_REWARD_COINS` lu dans `lib/pricing.ts`.
  - `mobile-api/lib/file-validation.ts` : `MAX_SOURCE_BYTES` (20 Mo) ; `lib/ai-quota.ts` : `enforcePdfIntakeQuota` (étudiants seulement, pas l'import admin).
  - `recruiter-web/app/api/pdf/intake/[[...path]]/route.ts` : relais GET/POST/PATCH, préfixe `pdf-intake` via `forwardToMobileApi`.
  - `recruiter-web/app/admin/pdf/BatchImport.tsx`, `ContributionsReview.tsx`, `intakeApi.ts` : onglets « Import en lot » et « Contributions étudiantes » (À valider, En analyse, Publiés, Refusés).
  - `src/features/pdf/contributionsApi.ts` (`pickPdfs`, `uploadContribution` en XHR vers `filesBaseUrl`, `listContributions`, `updateContributionSheet`), `SharePdfsModal.tsx`, `MyContributionsScreen.tsx`, `ContributionStatus.tsx` (libellés) ; ouverts depuis `src/AppShell.tsx`.
- **Tests :** `mobile-api/tests/pdf-dedup.test.mjs`, `pdf-intake.test.mjs`, `contributions.test.mjs`, `contribution-publish.test.mjs` (palier, doublons à la publication, valeur du contenu).
- **Vérifié le 2026-11-09 (27.8) :** faux PDF → `rejected` sans fichier ni IA ; 21 Mo → 413 ; envoi d'un autre → 404 ; routes admin sans secret → 401 ; double clic « Publier » → une requête, rejeu → `alreadyPublished`, un seul crédit de 50.

---







## 4. Flux principaux







### Flux 1 : Inscription et profil étudiant



1. Écran `AuthScreen.tsx` → `src/features/auth/betterAuth.ts` (inscription e-mail et mot de passe).



2. `POST /api/auth/sign-up/email` (Better Auth, `mobile-api/app/api/auth/[...all]`) → code à 6 chiffres par e-mail si `RESEND_API_KEY` est défini.



3. Premier accès à `/api/mobile/account` → `mobile-access.ts:ensureMobileUser` (rattachement `app_users`, solde de départ).



4. Profil étudiant synchronisé dans `stage_students` (`stages-db.ts:ensureStageStudent`).







### Flux 2 : Candidature stage en un clic



1. `StagesScreen.tsx` → `[Postuler]` → `AiApplyModal.tsx` (CV officiel via `cvHtml.ts`, lettre).



2. Vérification du solde : `resolveAiCost` / `isFreeLaunch` (côté serveur) et `src/config/launch.ts` (côté app).



3. `POST /api/mobile/stages/apply` puis `POST /api/mobile/stages/dispatch` → `dispatch-target.ts` (destinataire ; 422 si absent).



4. Envoi via n8n (`scripts/n8n/send_stage_application_workflow.json`) : WhatsApp (Evolution API) et e-mail avec PDF.







### Flux 3 : Document académique assisté



1. `DocumentsScreen.tsx` → nouveau rapport ou mémoire → `POST /api/mobile/documents/generate-full`.



2. Plan en chapitres, sections générées (`documents-db.ts`, `TEMPLATE_SECTIONS`).



3. Édition dans `DocumentEditorScreen.tsx`, entretien de section (`interview.ts`).



4. Export `GET /api/mobile/documents/[id]/export/pdf` (Puppeteer) ou `/export/docx`.







### Flux 4 : Offre scrapée jusqu'à la base



1. Cron VPS unique (`/usr/local/bin/campus360-scraper-daily.sh`, 10 h heure de Douala, `--live`) ou `daily_scheduler.py` → `orchestrator.py` (collecte, puis texte complet de chaque offre via `offer_page_reader.py`).



2. `offer_pipeline.py` : filtre → classifieur → extracteur → vérificateur → contrôle terrain (`company_check_agent.py`).



3. `job_store.py` écrit `stage_jobs` (publié, en attente de relecture, rejeté ou différé).



4. Fin de passage → `in_app_push_notifier_agent.py` appelle `mobile-api` (`stages/alerts`, `lib/job-alerts.ts`), seul à prévenir les étudiants d'une offre.



5. Les offres de n8n arrivent aussi par `POST /api/mobile/stages/ingest` (secret `X-N8N-API-KEY`).







---







## 5. Données







- **Client SQL :** `pg` (pool) dans `mobile-api/lib/database.ts` ; TLS dans `lib/db-ssl.ts` (vérifié en production, dérogation explicite `DATABASE_SSL_REJECT_UNAUTHORIZED=false`, certificat `DATABASE_SSL_CA_FILE`). Scraping : psycopg2 (`job_store.py`).



- **Base partagée :** une seule base Postgres (Supabase) pour `mobile-api`, `recruiter-web` et les agents. Ne jamais appliquer de migration sans accord explicite.







### Tables clés



| Table | Rôle | Écrite par |



|---|---|---|



| `app_users` | Profil applicatif lié à Better Auth | `mobile-access.ts:ensureMobileUser` |



| `app_wallets`, `app_wallet_transactions` | Solde et historique en coins | `free-launch.ts` (solde de départ), `payments.ts`, `wallet/*` |



| `app_document_purchases`, `app_pack_purchases` | Achats PDF et packs | `purchase/*` |



| `app_ia_usage_logs` | Coût des appels IA | routes `documents/*` |



| `app_documents`, `app_document_sections` | Rapports et mémoires, chapitres en HTML | `documents-db.ts` |



| `app_document_files`, `app_document_sources`, `app_document_chunks`, `app_document_images` | Fichiers joints, sources, découpage, images | `document-files-db.ts`, `source-extraction.ts` |



| `app_user_push_tokens` | Jetons de notification | `notifications/register` |
| `app_daily_visits`, `app_reminders` (0040) | Jours d'ouverture (série) ; rappels réservés, un par jour et créneau | `lib/reminders.ts`, textes et créneaux dans `lib/reminders-core.ts`, envoi par `stages/alerts` |



| `app_login_attempts`, `app_rate_limits` | Anti-force brute et limiteur | `login-throttle.ts`, `rate-limit.ts` |



| `stage_jobs` | Offres de stage (statut, type `kind`) | `stages-db.ts`, `job_store.py`, `stages/ingest` |



| `stage_companies` | Entreprises | `stages-db.ts` |



| `stage_students` | Profils étudiants pour les stages | `stages-db.ts` |



| `stage_applications` | Candidatures (statut `stage_app_status`) | `stages/apply`, `stages/dispatch`, `stages/apply-on-site` |

| `stage_application_kits` | Kits de candidature pour les offres `LINK` (`letter`, `answers` jsonb, `questions_used` 0..5, unique `user_id, job_id`) | `stages/cv`, `stages/kit/answers` (`lib/stage-kits.ts`) |



| `stage_job_rejections` | Journal des offres rejetées par le pipeline | `job_store.py` |



| `scraped_stage_reports` | Rapports scrapés (fichier, sans statut de relecture pour l'instant) | `database_ingestor.py` |



| `user`, `session`, `account`, `verification` | Better Auth | Better Auth |
| `pdf_uploads` | Envois PDF (admin et étudiants) : statut, fiche IA `ai_sheet`, empreintes, `duplicate_of_upload` / `duplicate_of_document`, `batch_id`, motif de refus | `lib/contributions-db.ts`, `lib/contribution-publish.ts` |
| `contribution_rewards` | Un crédit par envoi publié (clé `upload_id`), garde anti double crédit | `lib/contribution-publish.ts` |
| `documents` (colonnes 0023) | `file_sha256` (unique), `text_fingerprint`, `minhash`, `embedding`, `source` (`admin` / `student`), `contributor_id` | `publishUpload` |







### Migrations



- **Présentes :** `mobile-api/sql/0004_add_document_editor_columns.sql`, `0005_stage_jobs_quality.sql`, `0006_document_files.sql`, `0007_document_style.sql`, `0008_section_interviews.sql`.



- **Appliquées sur Supabase :** `0009_document_kind.sql` (`kind`, `always_free` sur `documents`), `0010_wallet_transactions_hardening.sql` (`pack_type`, contraintes CHECK, index unique `reference_id`), `0011_scraped_reports_status.sql` (`WITHDRAWN` sur `stage_app_status`, `status` sur `scraped_stage_reports`), `0012_account_deletion.sql` (anonymisation transactions, FK `ON DELETE SET NULL`, journal `app_account_deletions`).

- **Écrite, non appliquée :** `0014_scrape_runs_and_expiry.sql` (module 25 : `stage_scrape_runs`, statut `expired`, index `created_at`). Accord requis avant application sur la base partagée.

- **Module 27 :** `0023_pdf_dedup_contributions.sql` (tables `pdf_uploads`, `contribution_rewards`, colonnes d'empreinte de `documents`, type de transaction `contribution_reward`) appliquée. Dernière migration présente : `0032_stage_application_kits.sql`.

- **Prochaines migrations prévues :** `0013_account_deletion_trigger.sql` (ou archivage réservé).

---







## 6. Index des routes API







### `mobile-api` (`app/api/`)



Méthodes relevées dans le code. Toutes les routes `mobile/*` exigent une session sauf mention contraire (vérification dans la route, via `requireMobileUser`).







| Méthodes | Chemin | Fichier (à partir de `mobile-api/app/api/`) | Auth |



|---|---|---|---|



| GET | `/api/health` | `health/route.ts` | Non (503 si base injoignable) |



| GET, POST | `/api/auth/*` | `auth/[...all]/route.ts` | Better Auth |



| GET | `/api/files/[fileId]` | `files/[fileId]/route.ts` | Signature de fichier |



| POST | `/api/ai/pdf-chat` | `ai/pdf-chat/route.ts` | Oui |



| GET, PATCH | `/api/mobile/account` | `mobile/account/route.ts` | Oui |



| GET | `/api/mobile/auth-capabilities` | `mobile/auth-capabilities/route.ts` | Non |



| GET | `/api/mobile/reset-password-redirect` | `mobile/reset-password-redirect/route.ts` | Non |



| POST | `/api/mobile/onboarding/complete` | `mobile/onboarding/complete/route.ts` | Oui |



| POST | `/api/mobile/events` | `mobile/events/route.ts` | Oui (analytics non bloquant) |



| POST | `/api/mobile/notifications/register` | `mobile/notifications/register/route.ts` | Oui |
| GET, PATCH | `/api/mobile/notifications/preferences` | `mobile/notifications/preferences/route.ts` (rappels quotidiens) | Oui |



| GET, POST | `/api/mobile/documents` | `mobile/documents/route.ts` | Oui |



| GET, PATCH, DELETE | `/api/mobile/documents/[id]` | `mobile/documents/[id]/route.ts` | Oui |



| POST | `/api/mobile/documents/generate` | `mobile/documents/generate/route.ts` | Oui (coût `aiCost('careerDoc')`) |



| POST | `/api/mobile/documents/generate-full` | `mobile/documents/generate-full/route.ts` | Oui (`scope: first_part` par défaut, gratuit une fois ; `full` : 2 000 ou 4 000 coins ; CV et lettre : `aiCost('fullDoc')`) |



| POST | `/api/mobile/documents/ai` | `mobile/documents/ai/route.ts` | Oui |



| POST | `/api/mobile/documents/ai/diagram` | `mobile/documents/ai/diagram/route.ts` | Oui |



| POST | `/api/mobile/documents/onboard-chat` | `mobile/documents/onboard-chat/route.ts` | Oui |



| POST | `/api/mobile/documents/defense-coach` | `mobile/documents/defense-coach/route.ts` | Oui |



| GET | `/api/mobile/documents/scraped-reports` | `mobile/documents/scraped-reports/route.ts` | Oui (voir §10 : pas encore durci) |



| POST, PATCH | `/api/mobile/documents/[id]/sections` | `mobile/documents/[id]/sections/route.ts` | Oui |



| PATCH, DELETE | `/api/mobile/documents/[id]/sections/[sectionId]` | `…/sections/[sectionId]/route.ts` | Oui |



| GET, POST, PUT | `/api/mobile/documents/[id]/sections/[sectionId]/interview` | `…/interview/route.ts` | Oui |



| POST | `/api/mobile/documents/[id]/chat` | `mobile/documents/[id]/chat/route.ts` | Oui |



| GET, POST | `/api/mobile/documents/[id]/sources` | `mobile/documents/[id]/sources/route.ts` | Oui |



| DELETE | `/api/mobile/documents/[id]/sources/[sourceId]` | `…/sources/[sourceId]/route.ts` | Oui |



| GET, POST, DELETE | `/api/mobile/documents/[id]/files` | `mobile/documents/[id]/files/route.ts` | Oui |



| GET, POST, PATCH, DELETE | `/api/mobile/documents/[id]/images` | `mobile/documents/[id]/images/route.ts` | Oui |



| GET | `/api/mobile/documents/[id]/export/pdf` | `mobile/documents/[id]/export/pdf/route.ts` | Oui |



| GET, POST | `/api/mobile/documents/[id]/export/docx` | `mobile/documents/[id]/export/docx/route.ts` | Oui |



| POST | `/api/mobile/files/sign` | `mobile/files/sign/route.ts` | Oui |



| GET | `/api/mobile/files/[fileId]/url` | `mobile/files/[fileId]/url/route.ts` | Oui |



| POST | `/api/mobile/pdf/signed-url` | `mobile/pdf/signed-url/route.ts` | Oui |



| GET | `/api/mobile/pdf/stream` | `mobile/pdf/stream/route.ts` | Oui (signature) |



| POST | `/api/mobile/purchase/document` | `mobile/purchase/document/route.ts` | Oui (prix 0 pendant le gratuit) |



| POST | `/api/mobile/purchase/pack` | `mobile/purchase/pack/route.ts` | Oui (prix 0 pendant le gratuit) |



| POST | `/api/mobile/ia-packs/purchase` | `mobile/ia-packs/purchase/route.ts` | Oui |



| GET, POST | `/api/mobile/wallet/bonus` | `mobile/wallet/bonus/route.ts` | Oui (POST : `login` seulement) |
| POST | `/api/mobile/share/visit` | `mobile/share/visit/route.ts` | Non (publique, 10/min par IP, répond toujours `ok`) |
| GET, POST | `/api/mobile/wallet/topup` | `mobile/wallet/topup/route.ts` | Oui |



| GET | `/api/mobile/wallet/topup/[reference]` | `mobile/wallet/topup/[reference]/route.ts` | Oui |
| GET | `/api/mobile/wallet/stream` | `mobile/wallet/stream/route.ts` (SSE, solde en direct) | Oui |



| POST | `/api/mobile/wallet/webhook` | `mobile/wallet/webhook/route.ts` | Signature |



| POST | `/api/mobile/payments/initiate` | `mobile/payments/initiate/route.ts` | Oui |



| POST | `/api/mobile/payments/webhook` | `mobile/payments/webhook/route.ts` | Signature HMAC |



| GET | `/api/mobile/stages` | `mobile/stages/route.ts` | Non |

| POST | `/api/mobile/stages/ai-match` | `mobile/stages/ai-match/route.ts` | Oui (modes `rank` et `detail`, cache TTL 6 h / 24 h, quota `stage-match` sur appel IA) |



| POST | `/api/mobile/stages/ingest` | `mobile/stages/ingest/route.ts` | Secret `X-N8N-API-KEY` |



| POST | `/api/mobile/stages/apply` | `mobile/stages/apply/route.ts` | Oui |



| POST | `/api/mobile/stages/apply-on-site` | `mobile/stages/apply-on-site/route.ts` | Oui (offre `LINK` seulement, gratuit, 422 sinon) |

| POST | `/api/mobile/documents/cv-suggest` | `mobile/documents/cv-suggest/route.ts` | Oui (suggestions de missions par poste, cachées par intitulé et soumises au quota sur appel IA) |
| POST | `/api/mobile/stages/cv` | `mobile/stages/cv/route.ts` | Oui (adapte le CV à l'offre, toutes méthodes y compris `LINK` non expirée, débit unique `stage-apply:<jobId>`, enregistre la lettre du kit `LINK`) |

| GET | `/api/mobile/stages/kit` | `mobile/stages/kit/route.ts` | Oui (renvoie le kit `LINK` de l'étudiant connecté, 404 sinon) |

| POST | `/api/mobile/stages/kit/answers` | `mobile/stages/kit/answers/route.ts` | Oui (génère les 4 réponses fixes ou répond à une question collée ≤ 500 car., plafond 5 questions, exige paiement `stage-apply:<jobId>`) |



| PATCH, POST | `/api/mobile/stages/dispatch` | `mobile/stages/dispatch/route.ts` | Oui |



| GET, PATCH | `/api/mobile/stages/applications` | `mobile/stages/applications/route.ts` | Oui |



| GET, POST | `/api/mobile/stages/review` | `mobile/stages/review/route.ts` | Secret `STAGES_REVIEW_SECRET` |



| GET, POST, DELETE | `/api/mobile/whatsapp/instance` | `mobile/whatsapp/instance/route.ts` | Oui (session obligatoire sans repli, rate limit fail-closed, cible profil) |







- **Contributions (Module 27) :** `GET`/`POST mobile/contributions` (liste de l'étudiant, envoi d'un PDF : multipart `file`, `batchId`, `rightsDeclared`, rate limit 20/min, quota PDF IA), `PATCH mobile/contributions/[id]` (fiche corrigée tant que l'envoi attend ; envoi d'un autre → 404). `GET`/`POST admin/pdf-intake` et `PATCH admin/pdf-intake/[id]` (`edit`, `publish` avec `force`, `reject`, `reanalyze`) : secret de service (`requireAdminService`), 401 sinon.

### `recruiter-web` (`app/api/`, 45 routes)



- **Admin :** `admin/analytics`, `admin/applications`, `admin/companies`, `admin/overview`, `admin/payments`, `admin/stages`, `admin/users`.
- **Relais Module 27 :** `pdf/intake/[[...path]]` (GET, POST, PATCH) → `mobile-api /api/admin/pdf-intake*`, session admin exigée.



- **Catalogue PDF :** `pdf`, `pdf/[id]`, `pdf/[id]/analyze`, `pdf/[id]/price`, `pdf/[id]/status`, `packs`, `packs/[id]`, `packs/[id]/status`.



- **Auth et santé :** `auth/[...all]`, `auth/diagnostic`, `bootstrap-admin`, `health`.



- **Copies de `mobile/*` :** `account`, `auth-capabilities`, `documents*`, `events`, `ia-packs/purchase`, `pdf/*`, `purchase/*`, `stages`, `stages/applications`, `stages/apply`, `wallet/topup*`, `ai/pdf-chat`. Ces copies divergent de `mobile-api` (§8).







---







## 7. Conventions et garde-fous







- **Langue :** interface en français, commentaires de code en anglais, messages d'erreur utilisateur en français.



- **Design :** palette et jetons dans `src/theme/stitch.ts` ; pas de couleur en dur hors fichiers listés dans `scripts/check-hardcoded-colors.mjs` (base 192, `npm run lint:colors`).



- **Vitesse de l'app :** dernier contenu vu dans `src/lib/screenCache.ts` ; préchargement d'une liste au survol/toucher par `prefetchSection` (`src/features/prefetch.ts`, `src/lib/prefetchOnce.ts`) ; toute donnée d'élève gardée sur le téléphone doit être effacée dans `forgetPersonalData` (même fichier) ; attentes en `CardsSkeleton`/`RowsSkeleton` (`src/ui/Skeleton.tsx`) ; photos par `ProgressiveImage` et `src/lib/imageUrl.ts` ; `useInstantPress` réservé à la navigation (jamais payer, envoyer, supprimer). Polices du web : `public/assets/brand-fonts-v1/` déclarées dans `public/index.html` (cache d'un an : changer le nom du dossier si un fichier change).
- **Validation :** schémas Zod sur les corps de requête ; taille de corps limitée.



- **Erreurs :** `mobileErrorResponse` côté serveur ; base indisponible → 503, jamais de faux succès.



- **Pas de données inventées :** aucun repli fictif (personne, entreprise, numéro, prix, document). Les champs absents sont vides ou marqués `[à compléter]`.



- **Modules tolérants au build :** `database.ts` et `auth.ts` lèvent une erreur seulement à l'usage, jamais au chargement (le build Next.js ne doit pas dépendre des variables d'environnement).



- **Coût IA et prix :** toujours évalués **à chaque requête** (`aiCost(...)`, `isFreeLaunch()`), jamais à l'import.



- **Origines :** liste exacte dans `origins.ts`, aucun joker. Un domaine de prévisualisation passe par `TRUSTED_EXTRA_ORIGINS`.



- **Commits :** conventionnels (`feat(...)`, `fix(...)`, `docs(...)`, `merge:`).







---







## 8. Fichiers jumeaux et copies divergentes







| Fichier A | Fichier B | Règle |



|---|---|---|



| `mobile-api/lib/free-launch.ts` | `recruiter-web/lib/free-launch.ts` | **Identiques.** Test de parité : `mobile-api/tests/free-launch.test.mjs`. Modifier les deux. |



| `mobile-api/lib/origins.ts` | `recruiter-web/lib/origins.ts` | **Identiques.** Test : `sessions-origins.test.mjs`. |



| `mobile-api/lib/client-ip.ts` | `recruiter-web/lib/client-ip.ts` | **Identiques.** Test : `sessions-origins.test.mjs`. |



| `mobile-api/lib/db-ssl.ts` | `recruiter-web/lib/db-ssl.ts` | **Identiques.** Test : `sessions-origins.test.mjs`. |



| `mobile-api/lib/documents-db.ts` | (Supprimé) | **Unique.** La copie recruiter-web a été supprimée en 23.22. |



| `mobile-api/app/api/mobile/*` | (Supprimé) | **Unique.** Toutes les routes mobiles de recruiter-web ont été supprimées en 23.22. |



| `mobile-api/lib/auth.ts` | `recruiter-web/lib/auth.ts` | Origines et vérification e-mail alignées sur `origins.ts`. Le reste diffère. |



| `mobile-api/lib/mobile-access.ts` | (Supprimé) | **Unique.** La copie recruiter-web a été supprimée en 23.22. |



| `src/theme/stitch.ts` | `recruiter-web/app/globals.css` | Les jetons de couleur doivent être identiques. |



| `src/features/stages/cvHtml.ts` | `mobile-api/lib/...` (aucun) | Un seul CV officiel côté app. Pas de copie serveur. |

| `mobile-api/lib/stage-matching-core.ts` | `src/features/stages/stageMatchingCore.ts` | **Identiques.** Test de parité : `mobile-api/tests/stage-matching.test.mjs`. Modifier les deux. |







---







## 9. Variables d'environnement



*(Noms uniquement. Aucune valeur n'est écrite ici, conformément à `.skills/environments.md`.)*







### `mobile-api`



| Variable | Rôle | Obligatoire en prod | Comportement si absente |



|---|---|---|---|



| `DATABASE_URL` | Connexion Postgres | Oui | Erreur levée à l'usage |



| `BETTER_AUTH_SECRET` | Secret des sessions | Oui | Refus au démarrage si placeholder |



| `BETTER_AUTH_URL` | URL publique de Better Auth | Oui | Détection depuis l'environnement |



| `EXPO_APP_ORIGIN` | Origine de l'app | Non | Ignorée |



| `TRUSTED_EXTRA_ORIGINS` | Origines web supplémentaires exactes, séparées par des virgules | Non | Seules les origines de `origins.ts` |



| `CORS_ALLOWED_ORIGINS` | **Obsolète**, lu pendant la transition | Non | Ignorée |



| `FREE_LAUNCH_MODE` | `true` ou `false` | **Oui** | Production : erreur à l'usage des routes IA et d'achat |



| `FREE_LAUNCH_UNTIL` | Date ISO de fin de gratuité | Oui si `FREE_LAUNCH_MODE=true` | Production : erreur |



| `STARTING_COINS` | Solde de départ (défaut 1000 pendant le lancement, 300 ensuite) ; remplace le code s'il est posé | Non | 1000 |



| `AI_COST_PASSAGE`, `AI_COST_CAREER_DOC`, `AI_COST_FULL_DOC` | Coûts IA après la gratuité (défaut 1, 2, 3) | Non | Valeurs par défaut |



| `TRUST_PROXY` | `true` seulement derrière Nginx | Oui sur le VPS | IP du client = `unknown` |



| `DATABASE_SSL_REJECT_UNAUTHORIZED` | `false` = dérogation explicite au TLS | Non | Vérifié en production |



| `DATABASE_SSL_CA_FILE` | Certificat CA de la base | Recommandé | Pas de CA personnalisée |



| `RESEND_API_KEY` | Envoi des e-mails | **Oui en production** | Production : erreur au démarrage de Better Auth |



| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` | Modèles IA (`OPENROUTER_MODEL` défaut `anthropic/claude-haiku-5.5` ; jamais un modèle `:free`) | Oui | Erreur à l'usage |
| `OPENROUTER_REASONING_EFFORT` | Effort de réflexion Claude : `low`, `medium`, `high` (défaut), `xhigh`, `max`. `max` = ~60 s par section, à éviter en interactif | Non | `high` |



| `GEMINI_API_KEY` | OCR et analyse | Non | Fonctions IA réduites |



| `SASPAY_API_KEY`, `SASPAY_WEBHOOK_SECRET`, `SASPAY_API_URL` | Paiement Mobile Money (SasPay) | Oui si paiements actifs | Paiements refusés |
| `N8N_STAGE_WEBHOOK_SECRET` | Secret partagé API → n8n pour l'envoi 1-clic (en-tête `x-campus360-secret`) | Oui | Envoi 1-clic en 503 |



| `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` | WhatsApp | Non | Jumelage refusé (503) |



| `N8N_INGESTION_SECRET` | Secret d'ingestion n8n | Oui | Ingestion refusée |



| `STAGES_REVIEW_SECRET` | Secret de relecture des offres | Oui | Relecture refusée |



| `FILES_SIGNING_SECRET`, `FILES_PUBLIC_URL`, `UPLOAD_ROOT` | Fichiers signés et stockage | Oui | Fichiers indisponibles |



| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Images | Selon usage | Images indisponibles |



| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_KEY`, `NEXT_PUBLIC_SUPABASE_URL` | Stockage catalogue PDF | Selon usage | Catalogue indisponible |



| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Connexion Google | Non | Google désactivé |



| `MAIL_FROM`, `ADMIN_ALERT_EMAIL` | Expéditeur et alertes | Non | Valeurs par défaut |



| `ADMIN_BOOTSTRAP_EMAIL`, `ADMIN_ALLOWED_EMAILS` | Administrateurs | Oui pour l'admin | Pas d'administrateur |



| `PUPPETEER_EXECUTABLE_PATH`, `CHROME_BIN` | Chromium pour les PDF | Oui sur le VPS | Export PDF impossible |



| `VERCEL`, `VERCEL_ENV`, `NODE_ENV` | Environnement d'exécution | Système | — |







### `recruiter-web`



Lit `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `EXPO_APP_ORIGIN`, `TRUSTED_EXTRA_ORIGINS`, `CORS_ALLOWED_ORIGINS`, `TRUST_PROXY`, `DATABASE_SSL_CA_FILE`, `DATABASE_SSL_REJECT_UNAUTHORIZED`, `FREE_LAUNCH_MODE`, `FREE_LAUNCH_UNTIL`, `STARTING_COINS`, `AI_COST_*`, `RESEND_API_KEY`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `SASPAY_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLOUDINARY_*`, `GOOGLE_CLIENT_*`, `ADMIN_*`, `MAIL_FROM`, `PUPPETEER_EXECUTABLE_PATH`, `CHROME_BIN`, `AUTH_FORCE_POSTGRES`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APK_*`.







### `landing-site`



`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `DATABASE_SSL_REJECT_UNAUTHORIZED`, `TRUSTED_EXTRA_ORIGINS`, `RESEND_API_KEY`, `CONTACT_FROM`, `CONTACT_TO`, `GOOGLE_CLIENT_*`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_AUTH_BASE_URL`, `NEXT_PUBLIC_APK_DOWNLOAD_URL`, `VERCEL_URL`.







### Application mobile (`EXPO_PUBLIC_*`)



`EXPO_PUBLIC_ADMIN_URL`, `EXPO_PUBLIC_AI_PROXY_URL`, `EXPO_PUBLIC_AUTH_URL`, `EXPO_PUBLIC_AUTH_WEB_URL`, `EXPO_PUBLIC_FILES_URL`, `EXPO_PUBLIC_NAME`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_SUPPORT_WHATSAPP`.







### Agents de scraping (`scripts/agents/`)



`DATABASE_URL`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, `SCRAPER_MODEL`, `SCRAPER_FALLBACK_MODEL`, `APIFY_API_TOKEN`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TREG_API_KEY`, `TREG_BASE_URL`, `TREG_CLI`, `TREG_MAX_CALLS_PER_RUN`, `TREG_MAX_COST_PER_CALL_USD`, `TREG_MAX_VERIFY_CALLS_PER_RUN`, `TREG_MAX_PAGE_READS_PER_RUN`, `DAILY_OFFER_CAP`, `MOBILE_API_URL` (défaut `https://api.campus360b.site`), `N8N_INGESTION_SECRET` (alertes stages ; absent = aucune alerte déclenchée).







---







## 10. Pièges connus et dette

- **Empreintes lisibles par la clé anon (constaté le 2026-11-09) :** l'app lit `documents` par l'API REST Supabase avec la clé publique ; `file_sha256`, `text_fingerprint`, `minhash`, `embedding` et `contributor_id` y sont sélectionnables (HTTP 200). Aucune valeur exposée tant qu'aucune contribution n'est publiée et visible ; correctif prévu en Tâche 27.9 (droits par colonne), migration à appliquer sur accord.
- **`expo-web-local` sans `EXPO_PUBLIC_FILES_URL` :** `filesBaseUrl` (`src/features/auth/betterAuth.ts`) retombe sur `files.campus360b.site` quand `EXPO_PUBLIC_AUTH_URL` vaut l'API locale ; `.claude/launch.json` pose `http://localhost:3002`.
- **PDF du catalogue Cloudinary :** non téléchargeables avec les clés locales (401 direct, 404 API `download`) ; à vérifier en production.







1. **Tests qui lisent des sources :** les fichiers sont en CRLF sous Windows ; un test qui cherche un extrait sur plusieurs lignes doit normaliser en LF (voir `readLf` dans `scripts/test-challenger-m3-adversarial.mjs`). `handleOpenDirections` (`StagesScreen.tsx`) ouvre la carte sur « Douala, Cameroun » quand l'offre n'a pas de lieu : dette à traiter.



2. **Tests Python :** depuis la tâche 25.1, `unittest` exécute 13 tests sans réseau. Le harnais de précision (25.3) et les tests de l'extracteur restent à écrire. Patcher `classifier_agent.call_json` / `extractor_agent.call_json`, jamais `llm_client.call_json`.



3. **Migrations en attente :** `0009`, `0010`, `0011` ne sont pas écrites ni appliquées (tâches 23.8, 23.12, 23.26). Ne rien appliquer sans accord explicite.



4. **Doublon recruiter-web résolu (23.22) :** toutes les routes `/api/mobile/*` et `/api/ai/*` de recruiter-web ont été supprimées, l'app mobile route tout vers `mobile-api` via `baseUrlFor`. Aucun doublon restant.



5. **`/api/mobile/documents/scraped-reports` :** durci (23.12) : rate limit (60/min), `source_url` masqué, filtre `status = 'published'`, session obligatoire.



6. **`stages/direct-reach` :** supprimée le 2026-11-02 (aucun appelant, créait une candidature gratuite sur n'importe quelle offre).



7. **Sanitization HTML unifiée :** `sanitize-html.ts` unifié sur toutes les routes IA (`documents/generate`, `documents/ai`, `documents/generate-full` et entretiens) (23.13 validé).



8. **TLS base :** en production, `DATABASE_SSL_REJECT_UNAUTHORIZED` vaut `true` par défaut. Sans `DATABASE_SSL_CA_FILE`, la connexion Supabase peut échouer. Sur le VPS, la variable est définie à `false` (dérogation volontaire, à traiter).



9. **Accès au VPS :** `FREE_LAUNCH_MODE`, `TRUST_PROXY` ont été ajoutés le 2026-10-15 aux environnements de production de `mobile-api` et `recruiter-web`. **Pas encore relancé** : ces valeurs prendront effet au prochain redémarrage.



10. **Builds Next.js sur le VPS :** un redémarrage PM2 pendant le build crée un `ENOENT` sur `prerender-manifest.json`. Arrêter le service avant un build lourd.



11. **Clavier Android :** ne jamais mettre `behavior="height"` ni `justifyContent: 'center'` sur le `ScrollView` d'un formulaire.



12. **Documents de référence périmés :** `README.md` et `PROJECT.md` décrivent encore Supabase Auth et `admin-app/` (qui n'existe plus). Les corrections du `CLAUDE.md` priment.



13. **Tests navigateur en local :** (a) la connexion web passe par `EXPO_PUBLIC_AUTH_WEB_URL`, donc recruiter-web doit tourner sur 3001 en plus de mobile-api sur 3002 ; (b) l'éditeur est une iframe `srcDoc` sandboxée (origine `null`, `EditorSurface.tsx`) : Chrome y bloque toute ressource `localhost` (Local Network Access), donc les images insérées s'affichent cassées dans l'éditeur en local seulement (l'export PDF les contient, la prod sur `files.campus360b.site` n'est pas touchée) ; (c) les sélecteurs web d'Expo créent un `<input type=file>` caché à la volée : un agent qui clique le bouton puis vise un input avec `file_upload` dépose son fichier dans un input mort (document-picker ne le retire pas après annulation). Pour automatiser, intercepter le `click` de l'input et lui fournir les fichiers avant `change`.







---







## 11. Sécurité







- **Statut :** code vérifié ; **aucun nouvel audit `/cybersec` lancé dans ce scan**. L'ancien mention « CONFORME » du 2026-10-15 n'a pas été relu.



- **En place dans le code :**



  - Session par cookie ou `Authorization: Bearer` uniquement ; plus de jeton dans l'URL.



  - Origines de confiance exactes, sans joker (`origins.ts`).



  - Données legacy réservées aux comptes à e-mail vérifié ; conflit d'e-mail refusé (409).



  - Limiteur fail-closed sur les routes d'argent et d'IA.



  - IP du client de confiance seulement derrière Nginx (`TRUST_PROXY`).



  - TLS de la base vérifié en production.



  - Signature HMAC SHA-256 des webhooks de paiement, comparaison en temps constant.



  - Secrets : noms seulement dans ce fichier ; aucune valeur de `.env*` ne doit apparaître dans le code ou les commits.



- **Points ouverts :** §10, éléments 4 à 7.







---







## 12. Déploiement et vérifications







- **Où tourne quoi (VPS Ubuntu 24.04, hôte dans `.skills/environments.md`) :**



  - PM2 : `campus360-mobile-api` (port 3002), `campus360-recruiter-web` (3001), `campus360-landing-site` (3000). Les trois sont `online` au moment de la vérification du 2026-10-20.



  - Nginx : `/etc/nginx/sites-available/campus360b` ajoute `X-Forwarded-For` et `X-Real-IP` sur tous les proxys.



  - Docker : n8n (5678), Evolution API (8081), Coolify, PostgreSQL et Redis locaux.



  - Dépôt de déploiement : `/opt/campus-360`, sur `main` au tag `v1.0.0` (commit `1c82286`).

- **Environnements :** `mobile-api/.env.local` et `recruiter-web/.env.production` sur le VPS. Variables vérifiées et présentes : `RESEND_API_KEY`, `OPENROUTER_API_KEY`, `FREE_LAUNCH_MODE=true`, `FREE_LAUNCH_UNTIL`, `TRUST_PROXY=true`, `FILES_SIGNING_SECRET`, `UPLOAD_ROOT=/var/lib/campus360/uploads`, `FILES_PUBLIC_URL=https://files.campus360b.site`, `PAYMENTS_ENABLED=false`.

- **Application mobile :** Expo OTA via EAS Updates (branche `production`).

- **Dernière release : `ef9eb7f` (serveur) + Push 2 OTA · main · 2026-12-26 · CI : Deploy to VPS (`51973712655`) réussi ; Push 2 (`src/` + docs) déclenche OTA EAS `production`/`preview`, Checks et Design guard · migrations appliquées : `0041_document_writing_safety.sql`, `0042_pdf_text_and_courses.sql` · cible : VPS (`campus360-mobile-api`, `campus360-recruiter-web`, `campus360-landing-site`) et EAS `production`/`preview` · catalogue : 59/61 PDF publiés indexés (0 $, 2 scans en attente de `--scans`, 0 échec) · sauvegarde : `/var/lib/campus360/uploads` ajouté à `/opt/sauvegarde/dossiers.txt` + `scripts/backup-uploads.sh` corrigé et testé OK · health : API 200 `db connected`, `/api/mobile/courses`, `writing`, `versions` → 401 sans session, `/pdf-viewer.html` 200, admin 200, landing 200 · retour arrière : `git revert <sha-push2> ef9eb7f` puis push (les tables `0041`/`0042` sont additives et inoffensives).**
- **Release précédente : `922bfb7` · main · 2026-11-12 · CI : Deploy to VPS, OTA EAS `production` et Design guard réussis, Deploy Mobile API to Vercel en échec (non utilisé) · cible : VPS (`campus360-mobile-api` reconstruit) et OTA · variable VPS : `OPENROUTER_MODEL=anthropic/claude-haiku-5.5` (sauvegarde `.env.local.bak-20261112-043859`) · health : API 200 `db connected`, admin 200, landing 200, `POST /api/mobile/documents/ai` sans session 401, appel OpenRouter avec la config de production servi par `anthropic/claude-haiku-5.5` · retour arrière : `git revert 922bfb7 a2391f6` puis push, et restaurer la sauvegarde `.env.local`.**
- **Release précédente : `2076322` · main · 2026-11-06 · CI : Deploy to VPS (5 min) et OTA EAS `production` réussis, Design guard OK, Vercel en échec comme avant · aucune migration · cible : VPS et EAS `production` · health : API 200 db connected, admin 200, landing 200 ; `documents/cv-review`, `cv-suggest`, `cv-fill` → 401 sans session · retour arrière : `git revert a22d270` puis push (redéploie VPS et OTA). Contenu : module 34 (jury CV, suggestions, rubriques, dates, modèle ATS, style, import LinkedIn) et parcours CV/lettre hors candidature.**
- **Release précédente : `2abf55a` · main · 2026-11-03 · CI : Deploy to VPS et OTA réussis, workflows Vercel en échec comme aux pushs précédents · migrations appliquées jusqu'à `0031` · cible : VPS (`campus360-mobile-api`, `campus360-recruiter-web`, `campus360-landing-site`) et EAS `production` (runtime 1.2.0, groupe `af02d658-f057-44f4-a556-0bb9bfcae712`) · health : API 200 db connected, admin 200, landing 200 · retour arrière : `git revert` puis push.**
  - Variables posées le 2026-10-23 : `ADMIN_SERVICE_SECRET` (mobile-api et recruiter-web, même valeur, 64 caractères) et `MOBILE_API_INTERNAL_URL=http://127.0.0.1:3002` (recruiter-web), sauvegardes `.env*.bak-<date>`, PM2 redémarrés avec `--update-env` ; `/api/admin/templates` 401 sans secret, 403 avec secret et utilisateur inconnu ; modèle IUT publié en base de production. OTA de l'app non faite.
  - *Note variables d'environnement atelier admin :* `ADMIN_SERVICE_SECRET` (dans `mobile-api/.env.local` et `recruiter-web/.env.production`) et `MOBILE_API_INTERNAL_URL` (dans `recruiter-web/.env.production`) restent à renseigner par l'utilisateur pour activer le relais `/api/admin/templates/*`.
- **Release précédente : `db93fd5` · main · 2026-10-22 · VPS synchronisé sur `db93fd5` (charte v1 dans l'app, logo Orbite) ; APK build 114 (SHA-256 `ddb0c495...`, 72 Mo) déployé sur le VPS (/var/www/campus360-downloads/campus-360.apk) · cible : VPS (landing, admin, API, téléchargements APK) + EAS Updates · health : API 200 db connected, landing 200, admin 200, APK download 200.**
  - Build APK EAS local (GitHub runner) : workflow `eas-android.yml` manuel, pré-release GitHub `apk-v1.2.0-114`.

- **Release précédente (2026-10-20, v1.0.0, commit 1c82286) :**

  - PM2 : `campus360-mobile-api` (online, port 3002), `campus360-recruiter-web` (online, port 3001), `campus360-landing-site` (online, port 3000). RAM stable (37-43% global).

  - Migrations base de données : 12 migrations versionnées appliquées (0000 à 0015).

  - `https://api.campus360b.site/api/health` : 🟢 HTTP 200 `{"status":"ok","db":"connected"}`.

  - `https://campus360b.site` : 🟢 HTTP 200 OK.

  - `https://admin.campus360b.site` : 🟢 HTTP 200 OK.

  - Retour arrière : `bash scripts/deploy-vps.sh --rollback` ou checkout commit précédent.







---







9. **Scraping : deux cadences contradictoires.** `daily_scheduler.py` fait une fenêtre par jour (10 h à 12 h) ; le cadrage parlait de quatre passages. Retenu : une fenêtre (contexte.md §15). Le plafond de 20 offres ajoutées par jour n'est pas encore codé.



10. **Scraping : identifiants de modèles non vérifiés.** `llm_client.py` utilise `anthropic/claude-haiku-5.5` et `google/gemini-3.8-flash` par défaut ; à confirmer sur le compte OpenRouter avant production.



11. **Date d'ajout invisible.** `stage_jobs.created_at` est renvoyé par l'API mais la carte (`StagesScreen.tsx`) ne l'affiche pas.







12. **Scraping : accès Treg.** Le connecteur MCP Treg n'est pas utilisable par le cron Python. Le CLI `treg` 0.26.0 est installé et connecté (équipe `bct`) sur le VPS dans `/opt/treg-cli` depuis le 2026-10-20 : le scraper peut l'appeler (`treg call …`) ou passer par `https://treg.to/call/<endpoint>` avec l'en-tête `X-Treg-Token`. treg.to est injoignable depuis le poste de dev.



13. **Migrations scraping :** la prochaine migration libre pour ce module est `0014` (0009 à 0013 déjà réservées par les modules 23 et 24).







14. **Offres à lien seul (LinkedIn) :** l'app ne connaît que `WHATSAPP`, `EMAIL`, `PHYSICAL` ; `job_store.save_offer` enregistre une offre LinkedIn en `PHYSICAL` et la candidature en un clic n'a aucun destinataire. Tâche 25.17.



15. **Replis inventés sur la carte d'offre** (`StagesScreen.tsx`) : `job.matchScore || 75`, « Douala », « 3 à 6 mois », lien de partage `campus360.app`, itinéraire vers Douala sans lieu.



16. **Ordre de mise en production du scraping :** appliquer 0014 **avant** de déployer le code du module 25 ; sinon expiration et journal échouent (journalisé, non bloquant) et le plafond reste actif.

17. **Scraping : déclencheur unique (fait le 2026-10-26, tâche 25.18).** Les 4 crons `--dry-run` du VPS sont remplacés par une seule ligne `0 9,10 * * * /usr/local/bin/campus360-scraper-daily.sh` : le script ne continue qu'à 10 h heure de Douala (le serveur est en Europe/Berlin), passe en `--live` avec `flock`, et écrit dans `/var/log/campus-scraper.log`. Sauvegarde : `/root/crontab.bak-20261026-112106`. Le cron GitHub `daily-scraper.yml` est désactivé (lancement manuel seulement).



## 13. Journal des mises à jour

- **2026-12-28** — Vitesse de l'app : cache d'écran, préchargement, squelettes, images progressives, polices web (§7).

- **2026-12-23** — Vitesse de la landing : pages statiques, session côté navigateur, images et film allégés (§3.6).

- **2026-12-06** — **10 modèles de CV « Templates PRO » :** migration `0036_cv_templates_pro.sql` (à appliquer au déploiement), copies dans `cvHtml.ts` et `cv-templates-core.ts`, vignettes `assets/cv-templates/*.png` branchées dans `CvTemplatePickerModal.tsx`, option `--only` de `render-cv-thumbnails.mjs`, test de parité app/API/SQL. Correctif : langues séparées par « · » dans la famille `timeline`. Voir §3 (Modèles de CV).
- **2026-12-05** — **Mise en forme des rapports/mémoires sur le rapport de référence :** `lib/document-outlines.ts` ↔ `src/features/documents/documentOutlines.ts` (ordre des pages de la référence, Table des matières en fin) ; nouveau `mobile-api/lib/reference-style.ts` (`referenceReportStyle()`), posé par `createDocument` (`documents-db.ts`) sur tout rapport ou mémoire sans modèle ; preset « classique » inchangé. Test `tests/reference-style.test.mjs`. Vérifié : typecheck app & API, `npm test` 536 pass / 0 fail.
- **2026-12-05** — **Rédaction : infos à compléter, conseils de figures/tableaux, sommaire et listes détectés en direct ; aperçu CV plein écran :** voir §3.3 (fichiers ajoutés `documentNumbering.ts` jumeau, `DocumentTodoPanel.tsx`, `DocumentOutlineView.tsx`, `CvFullPreviewModal.tsx`, test `mobile-api/tests/document-structure.test.mjs`). Aperçu du document (`buildPreviewHtml`) passé à la numérotation de l'export (`cssNumbering: false`). Vérifié : `typecheck` app & API, `lint:colors` 133/146, `npm test` 535 pass / 0 fail.

- **2026-11-29** — **Refonte du matching exact des stages + assistant IA sémantique (`stage-matching-core`, `ai-match`) :**
  - Cœur déterministe unifié (`mobile-api/lib/stage-matching-core.ts` ↔ `src/features/stages/stageMatchingCore.ts`, `job-alert-score.ts`, `match-score.ts`, `aiMatchEngine.ts`) : bornes de mots strictes (fin des faux positifs `ia` dans *stagiaire/commercial*, `soin` dans *besoin*, `Java`/`JavaScript`, `Automatismes & API`/`API REST`), normalisation des accents, support des compétences composées (`React / React Native`, `Node.js & APIs`, `Git & CI/CD`, etc.) et des 14 filières d’`academicCatalog.ts`, suppression des points gratuits sur `requirements: []` / champs absents, ville déduite de l’université (`AppShell.tsx` → `stagesStudentProfile`), mise en évidence des compétences couvertes dans `StagesScreen.tsx` et re-scoring immédiat sur changement de filière/niveau/compétences (`HomeScreen.tsx`, `StagesScreen.tsx`).
  - Couche IA OpenRouter (`mobile-api/lib/stage-ai-match.ts`, `POST /api/mobile/stages/ai-match`, quota `stage-match`, `src/features/stages/aiMatchApi.ts`) : reranking batch des top offres (cache 6 h) + analyse détaillée acquises/manquantes/conseil par offre (cache 24 h) avec repli déterministe automatique, intégrée dans `HomeScreen.tsx`, `StagesScreen.tsx` et `AiApplyModal.tsx`.
  - Vérifié : `typecheck` app & `mobile-api`, `lint:colors`, `test-challenger-m3-adversarial.mjs` (83/83), `mobile-api` `npm test` (dont `stage-matching.test.mjs`, `stage-ai-match.test.mjs`, `job-alert-score.test.mjs`, `match-score.test.mjs`).

- **2026-11-12** IA — Haiku 5.5 en modèle principal partout, effort `high`, marge de réflexion `outputTokensFor` (§3.3, §9). L'ancien `OPENROUTER_MODEL` (`meta-llama/llama-3.3-70b-instruct:free`) répondait 404.
- **2026-11-11** test navigateur rapport de stage — export PDF/DOCX : délai dédié de 120 s (`EXPORT_TIMEOUT_MS`, `fetchExport` dans `DocumentEditorScreen.tsx`) au lieu des 20 s de lecture de `authFetchRawAt` ; piège 13 (§10) sur les tests navigateur locaux.
- **2026-11-09** `/code-analyzer-context` zone — **Contributions PDF (Module 27) :** §3.8 créée, lignes `pdf_uploads`, `contribution_rewards`, colonnes 0023 de `documents` (§5), routes contributions et `admin/pdf-intake*` et relais `pdf/intake/*` (§6), pièges clé anon, `EXPO_PUBLIC_FILES_URL` et Cloudinary (§10). Vérifié contre le code au commit `88dd76d`.

- **2026-11-07** `/vps-deploy` — **Déploiement en production sur le VPS et OTA du commit `2016b97` (Module 35 : Kit de candidature pour les offres `LINK`, Tâche 35.12 🔒) :**
  - Synchronisation `/opt/campus-360` sur `2016b97` (`last-good-sha` mis à jour), migration `0032_stage_application_kits.sql` appliquée en production (30/30 dans `schema_migrations`), compilation Next.js de `campus360-mobile-api` et redémarrage PM2 (`pm2 save`), OTA EAS Update publiée sur `production`.
  - Sondes publiques vérifiées : `https://api.campus360b.site/api/health` 🟢 HTTP 200 `connected`, `https://admin.campus360b.site` 🟢 HTTP 200, `https://campus360b.site` 🟢 HTTP 200, `POST /api/mobile/stages/kit/answers` sans session → 401, `GET /api/mobile/stages/kit` sans session → 401.

- **2026-11-06** `/execute` — **Module 35 (Kit de candidature pour les offres `LINK`, tâches 35.1 à 35.11) :** migration `0032_stage_application_kits.sql` (écrite, à appliquer en 35.12 🔒), `lib/stage-kits-core.ts`, `lib/stage-kits.ts`, `lib/stage-kit-answers.ts`, routes `GET /api/mobile/stages/kit` et `POST /api/mobile/stages/kit/answers`, garde `LINK` levée dans `POST /api/mobile/stages/cv` (avec sauvegarde de la lettre du kit et refus 404 si offre expirée), composant `ApplyKitPanel.tsx`, deux boutons sur les cartes `LINK` (`StagesScreen.tsx`, `HomeScreen.tsx`) et réouverture depuis le suivi (`ApplicationsTimelineScreen.tsx`, `ApplicationDetailModal.tsx`).

- **2026-11-02** — Offres « sur le site » (`LINK`) : `useApplyOnSite`, route `stages/apply-on-site`, `direct-reach` supprimée, `/stages/cv` en 422, pas de relance ni de rappel, https exigé en admin et au scraping. Migration `0031` : plus d'adresses inventées pour une entreprise sans contact.

- **2026-10-25** — **Migration Passerelle de Paiement vers SasPay (docs.saspay.me).**
  - Passerelle principale configurée sur SasPay avec la clé live fournie.
  - Implémentation de `POST https://api.saspay.me/api/v1/checkout-sessions/` (Cameroun `CM`, devise `XAF`, MTN MoMo et Orange Money).
  - Validation HMAC-SHA256 des webhooks SasPay (`X-Webhook-Signature` + `X-Webhook-Timestamp`, fenêtre anti-rejeu 300s, comparaison en temps constant).
  - Polling de statut sur `GET /checkout-sessions/{id}/status/` avec crédit atomique PostgreSQL du portefeuille.
  - Rétro-compatibilité et replis préservés pour Nyole et NotchPay.
  - Tests unitaires (14/14 pass) et typechecks (app racine, `mobile-api`, `recruiter-web`) à 0 erreur.

- **2026-10-23** `/vps-deploy` — **Déploiement en production sur le VPS du commit `10e2be2` (Module 26 : durcissement intégration Checkout Nyole).**
  - Vérifications pré-vol locales : 9/9 tests unitaires passés dans `mobile-api/tests/payments.test.mjs`, `tsc --noEmit` à 0 erreur (racine, `mobile-api`, `recruiter-web`).
  - Synchronisation `/opt/campus-360` sur `10e2be2`, compilation Next.js de `mobile-api` réussie (40 routes générées), redémarrage PM2 (`campus360-mobile-api`) et `pm2 save`.
  - Contrôle de santé public : `https://api.campus360b.site/api/health` 🟢 HTTP 200 (`{"status":"ok","db":"connected"}`), portail admin 🟢 HTTP 200, vitrine 🟢 HTTP 200.

- **2026-10-23** `/vps-deploy` — **Déploiement en production sur le VPS du commit `ed520e4` (Module 24 App Docs / Galerie de modèles de rapports & Module 26 Nyole).**
  - Vérifications pré-vol locales (`tsc --noEmit` ×4 : app, `mobile-api`, `recruiter-web`, `landing-site`) : code 0.
  - Synchronisation `/opt/campus-360` sur `ed520e4`, vérification des 13 migrations (`0000` à `0015`, toutes appliquées dont `0013_document_templates.sql`).
  - Compilation Next.js en production sans interruption (`campus360-mobile-api` 40 routes, `campus360-recruiter-web` 21 pages + CSS compilé), redémarrage PM2 et `pm2 save`.
  - Santé publique vérifiée : `https://api.campus360b.site/api/health` 🟢 HTTP 200 (`{"status":"ok","db":"connected"}`), `https://admin.campus360b.site` 🟢 HTTP 200, `https://campus360b.site` 🟢 HTTP 200, `https://api.campus360b.site/api/mobile/templates` 🟢 HTTP 401 (`Session requise.`).

- **2026-10-22** `/test-and-verify` — **Module 26 : Migration Passerelle de Paiement Nyole VERIFIED.** Preuves concrètes : suite de tests `mobile-api` à 197 tests (179 pass, 0 fail, 18 skip), tests de paiement et signature `verifyNyoleSignature` (HMAC-SHA256, anti-rejeu 300s, timing-safe) et `env-check` (exigence `NYOLE_SECRET_KEY`) à 100% au vert ; session de test réelle exécutée contre l'API sandbox Nyole (`https://app.nyole.com/api/v1/checkout/sessions` `201 Created` avec session ID `cm...` et polling `/status` `200 OK`) ; typechecks complets (`mobile-api` et app) code 0 ; `npm run lint:colors` à 189 (zéro régression) ; sécurité : zéro fuite de secret dans les fichiers versionnés.

- **2026-10-22** `/plan-detail` — **Module 25 : Guide d'exécution de la tâche 25.18 (déclencheurs VPS).** Déclencheur unique formalisé (démon PM2 `campus360-scraper-daemon` ou cron unique 9h UTC) pour remplacer les 4 crons en `--dry-run` et désactiver le cron GitHub Actions en doublon.

- **2026-10-20** `/deploy-and-push` & `/vps-deploy` — **Livraison release V1 en production (tag `v1.0.0`, commit `1c82286`).**
  - 10 commits conventionnels atomiques poussés sur `origin/main` avec tag annoté `v1.0.0`.
  - 12 migrations versionnées appliquées avec succès (`0000_baseline` à `0015_apply_method_link`).
  - VPS synchronisé, services Next.js compilés et redémarrés sous PM2 (`campus360-landing-site`, `campus360-mobile-api`, `campus360-recruiter-web`).
  - Validation de santé publique : `https://api.campus360b.site/api/health` 🟢 HTTP 200 `connected`, vitrine et portail admin 🟢 HTTP 200.

- **2026-10-15 19:30** `/code-analyzer-context` — Première cartographie (Mode 1). Commit `651e296`.



- **2026-10-20** `/code-analyzer-context` — **Mise à jour complète (Mode 1), vérifiée contre le code.**



  - Ajouts : origines (`origins.ts`), IP client (`client-ip.ts`), TLS (`db-ssl.ts`), mode gratuit (`free-launch.ts` et parité), zone scraping (§3.7, pipeline 4 agents), solde et coûts IA (§3.4), limiteur fail-closed, routes complètes (§6, 50 routes `mobile-api`, 45 `recruiter-web`), variables réelles (§9), migrations 0004 à 0008.



  - Corrections : `isFreeLaunchActive()` n'existe pas ; le module est `free-launch.ts` (`isFreeLaunch`, `freeLaunchState`, `aiCost`). Les tables de stages incluent `stage_students`, `stage_job_rejections`. Les routes `payments/*` existent bien (fausse alerte levée).



  - Vérifications : typecheck ×4 OK ; `mobile-api` 116 réussis, 0 échec, 7 ignorés ; `lint:colors` 192 ; `test-m1-tokens` OK ; `test-challenger-m3-adversarial` **échoue** (test obsolète, §10.1) ; Python : 0 test exécuté (§10.2).



  - Problèmes ouverts : §10.



- **2026-10-20** `/execute` — tâches 25.1, 25.4, 25.13, 25.14 : tests Python en `unittest` (13), test M3 réparé (83/83), date d'ajout sur la carte. Dette repérée : repli `job.matchScore || 75` dans `StagesScreen.tsx` (score inventé).



- **2026-10-20** — Treg installé et connecté sur le VPS (`/opt/treg-cli`, équipe `bct`), paquet système `python3.12-venv` ajouté ; §10.12 mis à jour.



- **2026-10-20** `/plan-task` — Module 25 (scraping des offres) planifié dans plan.md (16 tâches) ; pièges §10.12 et §10.13 ajoutés.



- **2026-10-20** `/brainstorming` (voie Bounded) — cadrage du scraping ajouté dans contexte.md §15. Treg identifié comme connecteur MCP (passe-plat vers des APIs payantes à l'appel, LinkedIn compris) ; n'était pas dans le dépôt.



- **2026-10-20** `/execute` — Module 25 (scraping) : Treg LinkedIn, branchement, évaluation structurée sans IA, plafond quotidien, expiration, journal des passages, démon unique à l'heure du Cameroun, passage hors ligne. 56 tests Python, 124 tests mobile-api. Migration 0014 écrite (non appliquée). Pièges §10.14 à §10.16.



- **2026-10-20** `/test-and-verify` — **Audit QA complet de plan.md (toutes les tâches).** Typechecks ×4 au vert (`tsc --noEmit` app, mobile-api, recruiter-web, landing-site code 0) ; 140 tests mobile-api (130 pass, 0 fail, 10 skip) ; 56 tests Python scraping OK ; test M3 adversarial 83/83 ; test stage dispatch 36/36 ; test M1 tokens 36/36 (7 suites) ; `lint:colors` 192 (0 régression). Production VPS vérifiée via MCP : PM2 3 services online, API health 200 `connected`, landing et admin 200. Sécurité : zéro secret fuité, rate limits fail-closed confirmés. Verdict : 🟢 **VERIFIED** sur toutes les tâches [X] ; 🟠 **PARTIEL** sur les chantiers externes/cron/DNS ; ⚪ **NON ENTAMÉ** sur le module 24 et reste du Lot B (23.8, 23.10, 23.12-23.26).



- **2026-10-20** `/execute` — Tâche 23.7 (Appairage WhatsApp authentifié) : `whatsapp-target.ts` pur sans imports (`resolveWhatsAppTarget`, `isOwnInstance`, `normalizeTargetPhone`), `whatsapp/instance/route.ts` exigeant une session sans condition (`isStrictProd` et `VERCEL_ENV` supprimés, rate limits 5/10min pairing, 60/min status, 10/10min logout), `stages-db.ts` (`setStageStudentWhatsAppStatusById` et `getStageStudentWhatsAppStatusById` par `studentId` avec erreurs propagées), app `whatsappService.ts` et `WhatsAppPairingModal.tsx` (numéro en lecture seule lié au profil, lien de modification dans le profil, plus de saisie libre). 130 tests mobile-api réussis (+6 nouveaux dans `whatsapp-instance.test.mjs`), test-stage-dispatch 36/36, tsc ×4 OK.

- **2026-10-20** `/execute` — Tâches 23.8, 23.10, 23.12, 23.13, 23.26 validées :
  - Tâche 23.8 (Paiements durcis Notch Pay) : migration 0010, vérification HMAC SHA-256 en temps constant, transactions atomiques enregistrées avant appel tiers.
  - Tâche 23.10 (Quotas IA) : `ai-quota-rules.ts`, plafond global 60 appels/j et burst limits sur 9 routes IA, 0 occurrence de repli gratuit ou de fuite de clé.
  - Tâche 23.12 (Règles candidatures) : migration 0011, statut `WITHDRAWN`, restriction stricte des transitions étudiantes et des routes direct-reach / scraped-reports.
  - Tâche 23.13 (Assainisseur HTML unifié) : `sanitize-html.ts` (stripCodeFence, section, article...), suppression du code mort dans documents/{generate,ai,generate-full}.
  - Tâche 23.26 (PDF catalogue toujours gratuits) : migration 0009 (`kind`, `always_free`), `purchase-price.ts`, routes purchase/document sans ligne 0-coin inutile, admin recruiter-web et app adaptés. 163 tests mobile-api (148 pass, 0 fail, 15 skip), tsc ×3 code 0, lint:colors 191.
  - Tâche 23.14 (API suppression de compte) : migration 0012 appliquée ×2, lib/account-deletion.ts, route DELETE /api/mobile/account (rateLimit fail-closed 3/h, saisie SUPPRIMER, purge ordonnée et cookies expirés), tests 6/6 (5 pass, 1 skip), tsc ×3 code 0.
  - Tâche 23.15 (Suppression de compte et liens légaux app) : src/config/legalLinks.ts, DeleteAccountModal.tsx (2 étapes, SUPPRIMER, 0 hex hors tokens), ProfileScreen.tsx (Supprimer mon compte + INFORMATIONS LÉGALES), AppShell.tsx câblé, AuthScreen.tsx (liens sign-up), legal-links.test.mjs 2/2, tsc ×3 code 0, lint:colors 191.
  - Tâche 23.16 (Pages légales produit réel) : landing-site/components/legal-page.tsx, confidentialite, conditions, remboursement, mentions-legales, compte/page.tsx, suppression-compte/page.tsx créée, footer.tsx et sitemap.ts, zéro terme inventé (grep 0), next build 27/27 pages code 0.
  - Tâche 23.17 (Config build stores & schéma campus360) : eas.json (app-bundle, autoIncrement, submit internal), secrets/ gitignored, app.json (scheme campus360, v1.2.0, splash, plugin expo-notifications), package.json (v1.2.0), betterAuth.ts (scheme & URLs campus360://, clés locales campus-bordes_* préservées), origines unifiées, reset-password-redirect, sessions-origins test 6/6, tsc ×4 code 0, lint:colors 191.
  - Tâche 23.18 (Variables d'environnement démarrage) : mobile-api/lib/env-check.ts, instrumentation.ts, .env.example (34 variables), tests unitaires 6/6 pass, next build 35/35 pages, rejet startup certifié sans fuite de secrets, npm test 177/0 pass, tsc code 0.
  - Tâche 23.19 (Migrations versionnées) : mobile-api/sql/0000_baseline.sql, scripts/migrate.mjs (schema_migrations, SHA-256), package.json script migrate, suppression du DDL dynamique dans lib (grep create table lib 0 hit), deploy-vps.sh intègre migrate avant build, tests migrate.test.mjs 4/4 pass, npm test 182/0 pass, tsc code 0.
  - Tâche 23.20 (Export PDF opérationnel VPS) : lib/health-secret.ts (timing-safe), app/api/health/pdf/route.ts (x-health-secret, timeout 10s, 503 sans fuite technique), deploy-vps.sh (installation Chromium Puppeteer & vérification health check), tests health-pdf.test.mjs 2/2 pass, npm test 185/0 pass, tsc code 0.
  - Tâche 23.21 (Sauvegardes, surveillance et rollback) : scripts/backup-db.sh, backup-uploads.sh, purge-orphan-uploads.cjs (--max-delete, --force), deploy-vps.sh (PREV_SHA, health checks 5x5s, rollback automatique sans défaire les migrations), docs/deploy/OPERATIONS.md, bash -n code 0.

- **2026-10-29** — **Intégration d'épreuves authentiques d'enseignement supérieur (Concours & SN)** :
  - Collecte et scraping de 18 épreuves réelles scannées de l'enseignement supérieur camerounais (ENSP Yaoundé, FMSB Médecine, ENS Yaoundé, ENAM, IUT Douala, ENSET Bambili, UY1 Informatique & Mathématiques, UY2 Droit, Économie & Gestion). Zéro épreuve synthétique ou secondaire (zéro BAC/Probatoire).
  - Téléversement direct sur Cloudinary (`campus-360/annales/`) et miroir statique haute vitesse Nginx VPS (`/var/www/campus360-downloads/annales/`).
  - Base de données PostgreSQL (`public.documents`) synchronisée avec les vrais nombres de pages (1 à 20 pages), les vraies tailles de fichiers (209 KB à 3.8 MB) et les URLs Cloudinary.
  - Sécurité et affichage mobile : `public/pdf-viewer.html` optimisé avec `renderCloudinaryImages` pour le rendu pleine résolution page par page (`/pg_1/` à `/pg_N/`) évitant le blocage 401 de livraison directe PDF ; `SimplePdfReaderModal.tsx` sécurisé pour rediriger vers le visualiseur web enrichi.
  - Typecheck validé à 100% sans erreur : mobile app (`tsc --noEmit`), `mobile-api` (`tsc --noEmit`), `recruiter-web` (`tsc --noEmit`).

- **2026-11-18** — **UI Responsive, Démarrage Sans Clignotement (`BootSplash`) & Fluidité des Onglets** :
  - `src/ui/BootSplash.tsx` & `src/AppShell.tsx` : suppression du clignotement au démarrage via `SafeAreaProvider` (`initialWindowMetrics`) unique à la racine, fusion en un seul `Promise.all` (`getOnboardingCompletedPermanently`, `introSeen`, `loadStudentSession`), et overlay animé du logo Orbite (`assets/brand/logo-orbite.png` + halo + fondu sans flash de police) couvrant le montage jusqu'au rendu prêt.
  - Navigation multi-onglets ultra-rapide dans `AppShell.tsx` : suppression du `<ScrollView>` global externe qui bloquait la virtualisation et provoquait des recalculs Yoga sur changement d'onglet ; conservation en mémoire des 5 onglets principaux (`KEEP_ALIVE_SECTIONS = ['home', 'stages', 'documents', 'resources', 'account']`) via `TabPane` (calques natifs `opacity` + `zIndex` sans relayout / `display: 'none'` sur web), `React.memo` sur chaque écran, callbacks/tableaux stabilisés (`useLatestCallback`, `ownedLibrary`, `EMPTY_SKILLS`), et montage paresseux des modales fermées.
  - Responsive & correction visuelle : centrage dynamique de `AuthScreen.tsx` (espaceurs flexibles + `useKeyboardOpen()`, toggle `Connexion` / `Inscription` 50 % / 50 %), suppression de l'espace dupliqué dans `TopBar` (`GlassComponents.tsx`), empilement propre des actions `LINK` sur `HomeScreen.tsx` et `StagesScreen.tsx` (suppression de la double étoile `★ ★`), virtualisation `<FlatList>` (`StagesScreen`, `ExploreScreen`, `LibraryScreen`, `ScrapedReportsView`), `useWindowDimensions` & grilles adaptatives (`DocumentsScreen`, `ProfileScreen`, `ApplicationsTimelineScreen`, `OnboardingScreen`).
  - Vérifié : `npm run typecheck` (exit 0), `npm run lint:colors` (142 <= 146), `test-challenger-m3-adversarial.mjs` (83/83), `apply-method-link.test.mjs` (14/14), `test-m2-components.mjs` Suite 5 (TC 5.1–5.3), export Expo Web (`2716 modules`) et capture Playwright headless (`390x844`, `360x740`, `1280x800`, 0 erreur).

- **2026-11-19** — **Affichage intégral et adaptatif des affiches d'offres (`flyerUrl`)** :
  - `src/ui/AdaptiveOfferImage.tsx` (`hasCustomFlyer`, `computeAdaptiveImageHeight`, `AdaptiveOfferImage`) : mesure automatique des proportions naturelles de l'image (`Image.getSize` + `onLoad`, cache en mémoire à 300 entrées, `resizeMode="contain"`, repli sur visuel sectoriel `cover` si erreur réseau) pour afficher 100 % des vraies affiches sans rognage.
  - `src/ui/screens/StagesScreen.tsx` : séparation de la barre haute (`detailTopBarClean`, `cardFlyerBadgeHeader`) au-dessus de l'affiche afin que barre d'état, boutons et badges ne recouvrent plus le flyer ; tap sur l'affiche ouvre le lightbox agrandi (`height: '88%'`, bouton fermer en overlay hors affiche). Les offres sans `flyerUrl` gardent le bandeau `cover` compact.
  - `src/ui/screens/HomeScreen.tsx` : carrousel `Recommandé pour toi` adapte les cartes ayant un vrai `flyerUrl` (`carouselFlyerHeader` au-dessus + `carouselFlyerWrap` en `contain` sans dégradé sombre).
  - Vérifié : `scripts/test-adaptive-offer-image.mjs` (3/3), `npm run typecheck` (0), `npm run lint:colors` (142 <= 146), `test-challenger-m3-adversarial.mjs` (83/83), `apply-method-link.test.mjs` (14/14), export Expo Web (`2 717 modules`, exit 0).

- **2026-11-20** — **Correctif affiche blanche au clic (`AdaptiveOfferImage`) + repli `403` carrousel** :
  - `src/ui/AdaptiveOfferImage.tsx` : suppression du wrapper `<Pressable>`/`<View>` sans largeur qui écrasait l'affiche à `0 px` de large sous `detailFlyerStage` (`alignItems: 'center'`) ; `styles.frame` (`width: '100%'`) est désormais appliqué directement sur l'élément racine avec `onLoadEnd` pour clore le loader.
  - `src/ui/screens/StagesScreen.tsx` (`detailFlyerFrame`) : ajout explicite de `width: '100%'`.
  - `src/ui/screens/HomeScreen.tsx` (`failedFlyers`) : bascule automatique sur la bannière sectorielle `cover` lorsqu'une URL `flyerUrl` expirée (ex. `403` Facebook) échoue au chargement.
  - Vérifié : `scripts/test-adaptive-offer-image.mjs` (4/4), `npm run typecheck` (0), `npm run lint:colors` (142 <= 146), `test-challenger-m3-adversarial.mjs` (83/83), `apply-method-link.test.mjs` (14/14), export Expo Web (`2 717` modules).

- **2026-12-14** — **Lancement sans écran noir et navigation fluide** :
  - `app.json` : splash via le plugin `expo-splash-screen` (masquage natif automatique, aucun import JS : l'OTA reste compatible avec les anciens APK 1.2.0), `expo-system-ui`, `backgroundColor` blanc. Nouvel APK requis.
  - `src/AppShell.tsx` : `loadCachedStudentSession` ouvre l'app, `loadStudentSession` contrôle ensuite ; pas de `reloadAsync` automatique ; `activeSection` (barre) et `shownSection` (écran, différé).
  - `stageMatchingCore.ts` ↔ `stage-matching-core.ts` : caches de `normalizeText` et des groupes de synonymes ; `aiMatchEngine.ts` : cache d'analyse par offre. Ne pas les retirer : sans eux, environ 3 s de calcul bloquant pour 111 offres.

- **2026-12-23** — **Optimisations vitesse app mobile (`/accelerer-app mobile`, local non commité)** :
  - `src/AppShell.tsx` : imports ciblés `@expo-google-fonts/*` (28 → 7 polices, **6,51 → 1,24 Mo**, **−5,29 Mo** dans l'export ; ne jamais revenir aux imports racine), `Intl.NumberFormat` partagé, `setWatermarkIdentity` déplacé dans `useEffect`, `getStudentAccount()` + `fetchOffers()` en parallèle, fin du second appel compte après le bonus quotidien (`collectDailyVisit` met à jour `balance` et `bonusCoins` directement).
  - `src/features/stages/stagesApi.ts` : filtrage local à partir du cache complet `''` lorsqu'il est frais (TTL 5 min) au lieu de rappeler `/api/mobile/stages?sector=...&kind=...&q=...` à chaque filtre.
  - `src/features/pdf/pdfApi.ts` : `listPublishedPdfCatalog` charge `documents`, `pdf_packs` et `pdf_pack_items` en un seul `Promise.all` avec cache mémoire 5 min.
  - `src/ui/AdaptiveOfferImage.tsx` : suppression du `Image.getSize(uri)` en parallèle de `<Image onLoad>` (qui doublait les requêtes réseau/décodages par affiche).
  - `src/ui/screens/HomeScreen.tsx` : réutilisation des scores `job.matchScore` déjà calculés par `stagesApi.ts` quand `aiMatches[job.id]` est absent.
  - `mobile-api/app/api/mobile/stages/route.ts` : `Cache-Control: public, max-age=60, stale-while-revalidate=300`.
  - À valider : 12 images inutilisées dans `assets/` (**14,13 Mo**, 0 référence) non exclues de `.easignore` ; non supprimées sans accord.
