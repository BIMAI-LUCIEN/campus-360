import type { Metadata } from "next";
import Link from "next/link";
import {
  Download,
  ShieldCheck,
  Smartphone,
  Wifi,
  CheckCircle2,
  Globe,
  AlertTriangle,
  History,
  Bug,
  Sparkles,
} from "lucide-react";
import { webAppUrl } from "@/lib/site";
import { SiteShell } from "@/components/site-shell";
import { PageHero } from "@/components/landing/page-hero";
import { Button } from "@/components/ui/button";
import { ShareVisit } from "@/components/share-visit";

const APK_URL =
  process.env.NEXT_PUBLIC_APK_DOWNLOAD_URL ??
  "https://campus360b.site/downloads/campus-360.apk";

export const metadata: Metadata = {
  title: "Télécharger Campus 360 APK — Gratuit pour Android",
  description:
    "Télécharge l'app Campus 360 pour Android. Installation en 3 étapes. APK gratuit, sans pub, 1 000 coins offerts pendant le lancement.",
  alternates: { canonical: "/telecharger" },
  openGraph: {
    title: "Télécharger Campus 360 APK pour Android",
    description:
      "APK gratuit, sans publicité. 1 000 coins offerts pendant le lancement.",
    url: "/telecharger",
  },
};

const changelog = [
  { version: "1.2.0", date: "22 octobre 2026", changes: ["Toutes les fonctions gratuites pendant le lancement", "Nouvelle identité visuelle et nouvelle icône", "Section « Recommandé pour toi » avec ton vrai score de correspondance", "Coach de soutenance plus lisible"] },
  { version: "1.1.0", date: "23 juillet 2026", changes: ["Correction de la connexion et de la synchronisation du compte", "Éditeur de rédaction (CV, lettres, rapports) fiabilisé", "Assistant IA sur PDF : affichage correct des crédits restants", "Corrections de sécurité sur le portefeuille et les paiements", "Nouveau design épuré sur tout le parcours"] },
  { version: "1.0.1", date: "2 juillet 2026", changes: ["Renommage en Campus 360", "Corrections de bugs mineurs"] },
  { version: "1.0.0", date: "1 juillet 2026", changes: ["Version initiale", "Catalogue de PDF", "Assistant IA", "Wallet Mobile Money"] },
];

const requirements = [
  { label: "Android", value: "8.0 (Oreo) ou plus récent" },
  { label: "Stockage", value: "150 Mo libres" },
  { label: "RAM", value: "2 Go minimum" },
  { label: "Connexion", value: "Wi-Fi recommandé pour les téléchargements" },
];

export default function TelechargerPage() {
  return (
    <SiteShell>
      <ShareVisit />
      <PageHero kicker="Téléchargement direct" title="Télécharge Campus 360, gratuit pour" accent="Android." subtitle="Application Android gratuite, sans publicité. 1 000 coins offerts à l'inscription pendant le lancement.">
        <div className="flex flex-col sm:flex-row gap-3 justify-center mb-6">
          <a href={APK_URL} download="campus-360.apk">
            <Button size="lg" variant="primary" className="gap-2 w-full sm:w-auto">
              <Download className="w-5 h-5" />
              campus-360.apk (72 Mo)
            </Button>
          </a>
          <a href={webAppUrl}>
            <Button variant="outline" size="lg" className="gap-2 w-full sm:w-auto">
              <Globe className="w-5 h-5" />
              Ouvrir dans le navigateur
            </Button>
          </a>
        </div>
        <div className="mb-6 text-sm">
          <Link href="/contact" className="text-[var(--color-ink-muted)] underline underline-offset-4 hover:text-[var(--color-ink)]">
            Problème d&apos;installation ?
          </Link>
        </div>
        <div className="flex items-center justify-center gap-6 text-sm text-[var(--color-ink-muted)]">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[var(--color-emerald)]" />
            <span>APK signé</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[var(--color-sienna)]" />
            <span>v1.1.0</span>
          </div>
        </div>
      </PageHero>

      <section className="py-16 lg:py-24 bg-[var(--color-paper)]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-3xl font-extrabold tracking-[-0.02em] mb-3">
            Installation en 3 étapes
          </h2>
          <p className="text-[var(--color-ink-muted)] mb-10">
            Campus 360 n&apos;est pas encore sur le Play Store, donc tu dois
            autoriser les sources inconnues pour Android.
          </p>
          <div className="space-y-0">
            {[
              {
                step: "1",
                title: "Télécharge l'APK",
                desc: "Clique sur le bouton ci-dessus. Le fichier (72 Mo) s'enregistre dans ton dossier Téléchargements. Si ta connexion coupe, relance-le depuis tes téléchargements : il reprend là où il s'était arrêté.",
              },
              {
                step: "2",
                title: "Autorise cette source",
                desc: "À l'ouverture, Android peut afficher un avertissement. Va dans Paramètres → Apps → Accès spécial → Installer des apps inconnues, et autorise ton navigateur (Chrome, Firefox…).",
              },
              {
                step: "3",
                title: "Installe et lance",
                desc: "Ouvre le fichier .apk → « Installer » → « Ouvrir ». L'app Campus 360 apparaît dans ton menu d'apps.",
              },
            ].map((s, i, arr) => (
              <div key={s.step} className={`flex gap-5 py-6 ${i < arr.length - 1 ? "border-b border-[var(--color-ink)]/10" : ""}`}>
                <div
                  className="w-11 h-11 flex-shrink-0 rounded-[10px] text-white flex items-center justify-center font-display font-bold text-lg"
                  style={{ background: "var(--gradient-brand)" }}
                >
                  {s.step}
                </div>
                <div className="flex-1">
                  <h3 className="font-display font-bold text-lg mb-1">{s.title}</h3>
                  <p className="text-sm text-[var(--color-ink-muted)] leading-relaxed">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8 p-5 bg-[var(--color-sienna-bg)] border border-[var(--color-sienna)]/25 rounded-[var(--radius-editorial)] flex gap-3">
            <AlertTriangle className="w-5 h-5 text-[var(--color-sienna-deep)] flex-shrink-0 mt-0.5" />
            <div className="text-sm text-[var(--color-sienna-deep)]">
              <strong>Pourquoi pas le Play Store ?</strong> Frais d&apos;inscription
              + processus de revue trop long pour nos mises à jour fréquentes.
              On y travaille. En attendant, l&apos;APK est sécurisé par notre
              certificat.
            </div>
          </div>
        </div>
      </section>

      <section className="py-16 bg-[var(--color-paper)] border-y border-[var(--color-border)]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="kicker mb-5">Prérequis</p>
          <h2 className="font-display text-3xl font-extrabold tracking-[-0.02em] mb-8">
            Configuration requise
          </h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {requirements.map((r) => (
              <div key={r.label} className="reveal p-5 bg-[var(--color-paper-soft)] border border-[var(--color-ink)]/10 rounded-[var(--radius-editorial)] flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-[var(--color-emerald)] flex-shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm text-[var(--color-ink-subtle)]">{r.label}</div>
                  <div className="font-semibold text-[var(--color-ink)]">{r.value}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 lg:py-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5 mb-6">
            <History className="w-5 h-5 text-[var(--color-sienna)]" />
            <h2 className="font-display text-3xl font-extrabold tracking-[-0.02em]">Historique des versions</h2>
          </div>
          <div className="space-y-0">
            {changelog.map((v, i) => (
              <div key={v.version} className={`py-6 ${i < changelog.length - 1 ? "border-b border-[var(--color-ink)]/10" : ""}`}>
                <div className="flex items-center justify-between mb-3">
                  <div className="font-display font-bold text-lg">v{v.version}</div>
                  <div className="font-mono text-xs text-[var(--color-ink-subtle)]">{v.date}</div>
                </div>
                <ul className="space-y-1.5">
                  {v.changes.map((c) => (
                    <li key={c} className="flex items-start gap-2 text-sm text-[var(--color-ink-muted)]">
                      <Bug className="w-4 h-4 mt-0.5 text-[var(--color-sienna-tone)] flex-shrink-0" />
                      {c}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-16 bg-[var(--color-paper-deep)] border-t border-[var(--color-ink-faint)]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <Globe className="w-10 h-10 text-[var(--color-ink-subtle)] mx-auto mb-4" strokeWidth={1.5} />
          <h2 className="font-display text-2xl font-extrabold tracking-[-0.02em] mb-3">
            iPhone, iPad ou ordinateur ?
          </h2>
          <p className="text-[var(--color-ink-muted)] mb-6">
            Ouvre Campus 360 dans ton navigateur : rien à installer, et le même compte que sur Android.
          </p>
          <a href={webAppUrl}>
            <Button variant="primary">Ouvrir Campus 360</Button>
          </a>
        </div>
      </section>
    </SiteShell>
  );
}