import { useIsDesktopWeb } from '../../web/useWebLayout';
import { RowsSkeleton } from '../Skeleton';
import React, { useState, useEffect } from 'react';

import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Pressable,
  RefreshControl,
} from 'react-native';

import {

  Clock,

  CheckCircle2,

  XCircle,

  MessageSquare,

  Calendar,

  Send,

  Building2,

  HelpCircle,

  FileCheck,

  QrCode,

  MapPin,

  Briefcase,

  ChevronRight,

  ArrowLeft,

  Eye,

} from 'lucide-react-native';

import type { StageApplication, AppStatus } from '../../types';

import {

  fetchStudentApplications,
  peekStudentApplications,

  updateApplicationStatus,

  withdrawStageApplication,
  fetchStageKit,

  getDaysSinceApplication,

  getStoredApplicationsAsync,

} from '../../features/stages/stagesApi';

import { ApplicationDetailModal } from '../../features/stages/ApplicationDetailModal';

import { stitchColors } from '../../theme/stitch';

import { ApplicationFollowup } from '../../features/stages/ApplicationFollowup';
import { isLinkApply } from '../../features/stages/applyTarget';
import { AppAlert } from '../AppAlert';



interface ApplicationsTimelineProps {

  studentName: string;

  onBack?: () => void;

  onOpenOffers?: () => void;

}



export const APPLICATION_STATUS: Record<

  AppStatus,

  { label: string; bg: string; text: string; border: string; icon: any }

> = {

  PENDING: { label: 'En attente', bg: 'rgba(245, 158, 11, 0.12)', text: stitchColors.warningDeep, border: 'rgba(245, 158, 11, 0.25)', icon: Clock },

  SENT_PENDING: { label: 'En cours d’envoi', bg: 'rgba(59, 130, 246, 0.12)', text: stitchColors.tertiary, border: 'rgba(59, 130, 246, 0.25)', icon: Send },

  DELIVERED: { label: 'Envoyée', bg: 'rgba(16, 185, 129, 0.12)', text: stitchColors.mentheInk, border: 'rgba(16, 185, 129, 0.25)', icon: CheckCircle2 },

  FAILED: { label: 'Échec d’envoi', bg: 'rgba(239, 68, 68, 0.12)', text: stitchColors.corailInk, border: 'rgba(239, 68, 68, 0.25)', icon: XCircle },

  REVIEWING: { label: 'Réponse reçue', bg: 'rgba(59, 130, 246, 0.12)', text: stitchColors.tertiary, border: 'rgba(59, 130, 246, 0.25)', icon: FileCheck },

  INTERVIEW: { label: 'Entretien', bg: 'rgba(124, 58, 237, 0.12)', text: stitchColors.siennaDeep, border: 'rgba(124, 58, 237, 0.25)', icon: MessageSquare },

  ACCEPTED: { label: 'Acceptée', bg: 'rgba(16, 185, 129, 0.12)', text: stitchColors.mentheInk, border: 'rgba(16, 185, 129, 0.25)', icon: CheckCircle2 },

  REJECTED: { label: 'Non retenue', bg: 'rgba(239, 68, 68, 0.12)', text: stitchColors.corailInk, border: 'rgba(239, 68, 68, 0.25)', icon: XCircle },

  WITHDRAWN: { label: 'Retirée', bg: stitchColors.paperSoft, text: stitchColors.inkMuted, border: stitchColors.glassBorder, icon: XCircle },

};



export function ApplicationsTimelineScreen({ studentName, onBack, onOpenOffers }: ApplicationsTimelineProps) {
  const isDesktopWeb = useIsDesktopWeb();

  const [applications, setApplications] = useState<StageApplication[]>(() => peekStudentApplications() ?? []);

  const [refreshing, setRefreshing] = useState(false);

  const [selectedApp, setSelectedApp] = useState<StageApplication | null>(null);
  const [selectedInitialTab, setSelectedInitialTab] = useState<'cv' | 'letter' | 'company' | 'kit' | undefined>(undefined);
  const [kitJobIds, setKitJobIds] = useState<Record<string, boolean>>({});

  const [loadError, setLoadError] = useState<string | null>(null);
  // True until the server answered once: the empty state is only shown after that.
  const [loading, setLoading] = useState(() => peekStudentApplications() === null);



  const loadData = async () => {

    setLoadError(null);

    try {

      const data = await fetchStudentApplications();

      setApplications(data);
      const linkApps = data.filter((a) => isLinkApply(a.job) && a.jobId);
      if (linkApps.length > 0) {
        void Promise.all(
          linkApps.map(async (a) => {
            try {
              const res = await fetchStageKit(a.jobId);
              return [a.jobId, res.ok && Boolean(res.kit)] as const;
            } catch {
              return [a.jobId, false] as const;
            }
          }),
        ).then((entries) => {
          setKitJobIds(Object.fromEntries(entries));
        });
      }

    } catch (error) {

      setLoadError(error instanceof Error ? error.message : 'Candidatures indisponibles pour le moment.');

    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };



  useEffect(() => {
    // Last known list from the disk cache while the server answers (offline too).
    if (peekStudentApplications() === null) {
      void getStoredApplicationsAsync().then((stored) => {
        setApplications((current) => (current.length === 0 && stored.length > 0 ? stored : current));
      });
    }
    loadData();
  }, []);



  const onRefresh = () => {

    setRefreshing(true);

    loadData();

  };



  const handleWithdrawApplication = (appId: string) => {

    AppAlert.alert(

      'Retirer ma candidature',

      "Retirer cette candidature ? L'entreprise ne sera pas prévenue automatiquement.",

      [

        { text: 'Annuler', style: 'cancel' },

        {

          text: 'Retirer',

          style: 'destructive',

          onPress: async () => {

            // Shown at once; put back if the server refuses.
            const before = applications.find((a) => a.id === appId)?.status;
            patchApplication(appId, { status: 'WITHDRAWN' });

            const res = await withdrawStageApplication(appId);

            if (!res.success) {
              if (before) patchApplication(appId, { status: before });

              AppAlert.alert('Erreur', res.error || "Impossible de retirer la candidature.");

              return;

            }

            loadData();

          },

        },

      ]

    );

  };



  const patchApplication = (appId: string, patch: Partial<StageApplication>) => {
    setApplications((prev) => prev.map((a) => (a.id === appId ? { ...a, ...patch } : a)));
    setSelectedApp((current) => (current && current.id === appId ? { ...current, ...patch } : current));
  };

  return (

    <View style={[styles.container, isDesktopWeb && styles.desktopPage]}>

      {/* ── Modern Header ────────────────────────────────────────── */}

      {!isDesktopWeb && (
      <View style={styles.header}>

        {onBack && (

          <Pressable onPress={onBack} testID="btn-timeline-back" style={styles.backBtn}>

            <ArrowLeft size={18} color={stitchColors.ink} />

          </Pressable>

        )}

        <View style={{ flex: 1 }}>

          <Text style={styles.title}>Suivi des Candidatures</Text>

          <Text style={styles.subtitle}>

            Historique, statut d'examen et relances auprès des recruteurs

          </Text>

        </View>

      </View>
      )}



      {/* Only the cards near the screen are drawn. */}
      <FlatList
        data={applications}
        keyExtractor={(app) => app.id}
        extraData={kitJobIds}
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, isDesktopWeb && styles.desktopScrollContent]}
        showsVerticalScrollIndicator={false}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={stitchColors.secondary} />
        }
        ListHeaderComponent={
          <View style={styles.listHead}>
        {/* Motivation Card */}

        <View style={styles.duoCard}>

          <View style={styles.duoHeader}>

            <View style={styles.duoIconCircle}>

              <Briefcase size={14} color="#A78BFA" />

            </View>

            <Text style={styles.duoBadgeText}>Conseil candidature</Text>

          </View>

          <Text style={styles.duoMessage}>

            « Une semaine sans réponse ? Une relance courte remet ton dossier sous les yeux du recruteur. »

          </Text>

        </View>



        {loadError && applications.length > 0 ? (
          <Pressable style={styles.staleBanner} onPress={onRefresh} accessibilityRole="button">
            <Text style={styles.staleBannerText}>Liste pas à jour : {loadError} Touche pour réessayer.</Text>
          </Pressable>
        ) : null}
          </View>
        }
        ListEmptyComponent={
        loading ? (
          <RowsSkeleton label="Chargement de tes candidatures" />
        ) : loadError ? (
          <View style={styles.emptyBox}>

            <Text style={styles.emptyTitle}>Impossible de charger tes candidatures</Text>

            <Text style={styles.emptySubtitle}>{loadError}</Text>

            <Pressable style={styles.retryButton} onPress={onRefresh} accessibilityRole="button">

              <Text style={styles.retryText}>Réessayer</Text>

            </Pressable>

          </View>

        ) : (

          <View style={styles.emptyBox}>

            <View style={styles.emptyIconCircle}>

              <Clock size={36} color="#A78BFA" />

            </View>

            <Text style={styles.emptyTitle}>Aucune candidature enregistrée</Text>

            <Text style={styles.emptySubtitle}>

              Choisis une offre : ton CV et ta lettre sont adaptés avant l’envoi.

            </Text>

            {onOpenOffers ? (
              <Pressable
                testID="btn-empty-offers"
                accessibilityRole="button"
                onPress={onOpenOffers}
                style={({ pressed }) => [styles.retryButton, styles.emptyAction, pressed && { opacity: 0.85 }]}
              >
                <Text style={styles.retryText}>Voir les offres</Text>
              </Pressable>
            ) : null}

          </View>
        )
        }
        renderItem={({ item: app }) => {

            const conf = APPLICATION_STATUS[app.status] || APPLICATION_STATUS.PENDING;

            const StatusIcon = conf.icon;

            const daysElapsed = getDaysSinceApplication(app.appliedAt);

            const isWaiting = app.followup?.state === 'waiting';

            const refCode = `CAMPUS-${app.id.slice(0, 5).toUpperCase()}`;



            return (

              <View style={styles.ticketCard}>

                {/* Top Section: Ref & Status */}

                <View style={styles.ticketTopRow}>

                  <View style={styles.ticketRefBadge}>

                    <Text style={styles.ticketRefText}>{refCode}</Text>

                  </View>

                  <View

                    style={[styles.statusBadge, { backgroundColor: conf.bg, borderColor: conf.border }]}

                  >

                    <StatusIcon size={12} color={conf.text} />

                    <Text style={[styles.statusText, { color: conf.text }]}>{conf.label}</Text>

                  </View>

                </View>



                {/* Job Title & Company */}

                <Text style={styles.ticketJobTitle} numberOfLines={2}>{app.job?.title || 'Stage Professionnel'}</Text>

                <View style={styles.ticketCompanyBlock}>

                  <View style={styles.ticketCompanyRow}>

                    <Building2 size={13} color={stitchColors.inkSubtle} />

                    <Text style={styles.ticketCompanyName}>{app.job?.company?.name || 'Entreprise Partenaire'}</Text>

                  </View>

                  {app.job?.location && (

                    <View style={styles.ticketCompanyRow}>

                      <MapPin size={12} color={stitchColors.inkSubtle} />

                      <Text style={styles.ticketLocationText}>{app.job.location}</Text>

                    </View>

                  )}

                </View>



                {app.lastRemindedAt && (

                  <View style={styles.lastRemindedPill}>

                    <CheckCircle2 size={11} color="#A78BFA" />

                    <Text style={styles.lastRemindedText}>

                      Relance envoyée le {new Date(app.lastRemindedAt).toLocaleDateString('fr-FR')}

                    </Text>

                  </View>

                )}



                <ApplicationFollowup
                  application={app}
                  onChanged={(patch) => patchApplication(app.id, patch)}
                  onOpenOffers={onOpenOffers}
                />

                {/* Perforated / Cutout Ticket Separator */}

                <View style={styles.ticketSeparator}>

                  <View style={styles.cutoutLeft} />

                  <View style={styles.dashedLine} />

                  <View style={styles.cutoutRight} />

                </View>



                {/* Candidate & Application Specs */}

                <View style={styles.ticketCandidateSection}>

                  <View style={styles.ticketMetaCol}>

                    <Text style={styles.ticketMetaLabel}>Candidat</Text>

                    <Text style={styles.ticketMetaValue}>{studentName || 'Étudiant'}</Text>

                  </View>



                  <View style={styles.ticketMetaCol}>

                    <Text style={styles.ticketMetaLabel}>Date de dépôt</Text>

                    <Text style={styles.ticketMetaValue}>

                      {new Date(app.appliedAt).toLocaleDateString('fr-FR', {

                        day: 'numeric',

                        month: 'short',

                        year: 'numeric',

                      })}

                    </Text>

                  </View>



                  {/* QR Code Verification Preview */}

                  <View style={styles.qrBox}>

                    <QrCode size={28} color={stitchColors.outline} />

                    <Text style={styles.qrLabel}>Réf.</Text>

                  </View>

                </View>



                {app.notes && (

                  <View style={styles.notesBox}>

                    <Text style={styles.notesText}>{app.notes}</Text>

                  </View>

                )}



                {/* Primary Action: View Candidature Dossier (CV Officiel, Lettre RH, Entreprise & Notes) */}

                <Pressable

                  style={styles.viewDossierButton}

                  testID={`btn-view-dossier-${app.id}`}
                  onPress={() => {
                    setSelectedInitialTab(undefined);
                    setSelectedApp(app);
                  }}
                >

                  <View style={styles.viewDossierButtonLeft}>

                    <Eye size={15} color="#A78BFA" />

                    <Text style={styles.viewDossierButtonText}>

                      {isLinkApply(app.job) ? '👁️ Voir mon suivi' : '👁️ Voir ma candidature & CV officiel'}

                    </Text>

                  </View>

                  <ChevronRight size={16} color="#A78BFA" />

                </Pressable>

                {isLinkApply(app.job) && kitJobIds[app.jobId] && (
                  <Pressable
                    style={[styles.viewDossierButton, { marginTop: 8 }]}
                    testID={`btn-view-kit-${app.id}`}
                    onPress={() => {
                      setSelectedInitialTab('kit');
                      setSelectedApp(app);
                    }}
                  >
                    <View style={styles.viewDossierButtonLeft}>
                      <FileCheck size={15} color={stitchColors.sienna} />
                      <Text style={styles.viewDossierButtonText}>Voir mon dossier</Text>
                    </View>
                    <ChevronRight size={16} color={stitchColors.sienna} />
                  </Pressable>
                )}



                {/* Ticket Actions */}

                <View style={styles.ticketFooter}>

                  {['PENDING', 'SENT_PENDING', 'DELIVERED', 'FAILED', 'REVIEWING'].includes(app.status) && (

                    <Pressable

                      style={styles.changeStatusPill}

                      onPress={() => handleWithdrawApplication(app.id)}

                    >

                      <Text style={styles.changeStatusPillText}>Retirer ma candidature</Text>

                    </Pressable>

                  )}



                  {isWaiting ? (

                    <View style={styles.waitingBadge}>

                      <Clock size={11} color={stitchColors.inkSubtle} />

                      <Text style={styles.waitingBadgeText}>Envoyée il y a {daysElapsed}j</Text>

                    </View>

                  ) : null}

                </View>

              </View>

            );
        }}
      />



      {/* Modal Dossier Complet Candidature (CV Officiel, Lettre, Suivi & Notes RH) */}
      {Boolean(selectedApp) && (
      <ApplicationDetailModal
        visible={!!selectedApp}
        application={selectedApp}
        studentName={studentName}
        initialTab={selectedInitialTab}
        onClose={() => setSelectedApp(null)}
        onStatusUpdated={(appId, newStatus) => {
          setApplications((prev) =>
            prev.map((a) => (a.id === appId ? { ...a, status: newStatus } : a))
          );
          if (selectedApp && selectedApp.id === appId) {
            setSelectedApp({ ...selectedApp, status: newStatus });
          }
        }}
        onApplicationPatched={patchApplication}
        onNotesUpdated={(appId, notes) => {
          setApplications((prev) =>
            prev.map((a) => (a.id === appId ? { ...a, notes } : a))
          );
          if (selectedApp && selectedApp.id === appId) {
            setSelectedApp({ ...selectedApp, notes });
          }
        }}
      />
      )}

    </View>

  );

}



const styles = StyleSheet.create({
  listHead: { gap: 14 },
  staleBanner: {
    backgroundColor: stitchColors.warningBg,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    minHeight: 44,
    justifyContent: 'center',
  },
  staleBannerText: { color: stitchColors.warningDeep, fontSize: 13, fontWeight: '600' },

  container: {

    flex: 1,

    backgroundColor: stitchColors.background,

  },

  glowTop: {

    position: 'absolute',

    top: 0,

    right: 0,

    width: 250,

    height: 250,

    borderRadius: 125,

    backgroundColor: 'rgba(124, 58, 237, 0.08)',

  },

  header: {

    flexDirection: 'row',

    alignItems: 'center',

    gap: 12,

    paddingTop: 18,

    paddingHorizontal: 20,

    paddingBottom: 16,

    backgroundColor: stitchColors.background,

    borderBottomWidth: 0.5,

    borderBottomColor: stitchColors.glassBorder,

  },

  backBtn: {

    width: 34,

    height: 34,

    borderRadius: 8,

    backgroundColor: stitchColors.paperSoft,

    alignItems: 'center',

    justifyContent: 'center',

  },

  title: {

    fontSize: 20,

    fontWeight: '600',

    color: stitchColors.ink,

    letterSpacing: -0.2,

  },

  subtitle: {

    fontSize: 12.5,

    color: stitchColors.inkSubtle,

    marginTop: 3,

  },

  scroll: {

    flex: 1,

  },

  desktopPage: { backgroundColor: stitchColors.paper },
  desktopScrollContent: { maxWidth: 960, alignSelf: 'flex-start', paddingHorizontal: 40, paddingTop: 4 },
  scrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 120,
    width: '100%',
    maxWidth: 1040,
    alignSelf: 'center',
  },

  duoCard: {

    backgroundColor: stitchColors.background,

    borderWidth: 0.5,

    borderColor: stitchColors.glassBorder,

    borderRadius: 12,

    padding: 14,

  },

  duoHeader: {

    flexDirection: 'row',

    alignItems: 'center',

    gap: 8,

    marginBottom: 6,

  },

  duoIconCircle: {

    width: 26,

    height: 26,

    borderRadius: 6,

    backgroundColor: 'rgba(124, 58, 237, 0.14)',

    alignItems: 'center',

    justifyContent: 'center',

  },

  duoBadgeText: {

    color: '#A78BFA',

    fontSize: 11.5,

    fontWeight: '600',

  },

  duoMessage: {

    color: stitchColors.inkMuted,

    fontSize: 12.5,

    lineHeight: 18,

  },

  emptyBox: {

    padding: 32,

    alignItems: 'center',

    gap: 10,

    backgroundColor: stitchColors.background,

    borderRadius: 12,

    borderWidth: 0.5,

    borderColor: stitchColors.glassBorder,

    marginTop: 10,

  },

  emptyIconCircle: {

    width: 52,

    height: 52,

    borderRadius: 26,

    backgroundColor: 'rgba(124, 58, 237, 0.12)',

    alignItems: 'center',

    justifyContent: 'center',

  },

  emptyTitle: {

    fontSize: 15,

    fontWeight: '600',

    color: stitchColors.ink,

  },

  emptySubtitle: {

    fontSize: 12.5,

    color: stitchColors.inkSubtle,

    textAlign: 'center',

    lineHeight: 18,

  },

  retryButton: {

    marginTop: 6,

    paddingVertical: 10,

    paddingHorizontal: 18,

    borderRadius: 10,

    backgroundColor: stitchColors.primary,

  },

  emptyAction: { minHeight: 48, paddingHorizontal: 28, justifyContent: 'center' },

  retryText: {

    color: stitchColors.white,

    fontSize: 13.5,

    fontWeight: '700',

  },



  // Ticket Card (Anti-Saturation Calme)

  ticketCard: {

    backgroundColor: stitchColors.background,

    borderRadius: 12,

    borderWidth: 0.5,

    borderColor: stitchColors.glassBorder,

    padding: 16,

  },

  ticketTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },

  ticketRefBadge: {

    backgroundColor: stitchColors.paperSoft,

    paddingHorizontal: 8,

    paddingVertical: 3,

    borderRadius: 6,

    borderWidth: 0.5,

    borderColor: stitchColors.glassBorder,

  },

  ticketRefText: {

    fontSize: 10.5,

    fontWeight: '500',

    color: stitchColors.inkMuted,

    letterSpacing: 0.4,

  },

  statusBadge: {

    flexDirection: 'row',

    alignItems: 'center',

    paddingHorizontal: 8,

    paddingVertical: 3,

    borderRadius: 6,

    borderWidth: 0.5,

    gap: 4,

  },

  statusText: {

    fontSize: 11,

    fontWeight: '500',

  },

  ticketJobTitle: {

    fontSize: 15,

    fontWeight: '600',

    color: stitchColors.ink,

    lineHeight: 21,

    marginBottom: 4,

  },

  ticketCompanyBlock: {

    gap: 4,

    marginBottom: 12,

  },

  ticketCompanyRow: {

    flexDirection: 'row',

    alignItems: 'center',

    gap: 6,

  },

  ticketCompanyName: {

    flex: 1,

    fontSize: 12,

    color: stitchColors.inkSubtle,

    fontWeight: '500',

  },

  ticketLocationText: {

    flex: 1,

    fontSize: 11.5,

    color: stitchColors.inkSubtle,

  },



  // Perforated line

  ticketSeparator: {

    position: 'relative',

    height: 18,

    justifyContent: 'center',

    marginHorizontal: -16,

    marginVertical: 4,

  },

  cutoutLeft: {

    position: 'absolute',

    left: -1,

    width: 12,

    height: 18,

    borderTopRightRadius: 9,

    borderBottomRightRadius: 9,

    backgroundColor: stitchColors.background,

    borderWidth: 0.5,

    borderLeftWidth: 0,

    borderColor: stitchColors.glassBorder,

  },

  cutoutRight: {

    position: 'absolute',

    right: -1,

    width: 12,

    height: 18,

    borderTopLeftRadius: 9,

    borderBottomLeftRadius: 9,

    backgroundColor: stitchColors.background,

    borderWidth: 0.5,

    borderRightWidth: 0,

    borderColor: stitchColors.glassBorder,

  },

  dashedLine: {

    marginHorizontal: 20,

    borderBottomWidth: 0.5,

    borderBottomColor: stitchColors.glassBorder,

    borderStyle: 'dashed',

  },



  ticketCandidateSection: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
  },

  ticketMetaCol: {

    flex: 1,

  },

  ticketMetaLabel: {

    fontSize: 10,

    color: stitchColors.inkSubtle,

    fontWeight: '500',

    textTransform: 'uppercase',

    letterSpacing: 0.4,

    marginBottom: 2,

  },

  ticketMetaValue: {

    fontSize: 12.5,

    fontWeight: '600',

    color: stitchColors.ink,

  },

  qrBox: {

    alignItems: 'center',

    justifyContent: 'center',

    backgroundColor: stitchColors.paperSoft,

    borderRadius: 8,

    padding: 5,

    borderWidth: 0.5,

    borderColor: stitchColors.glassBorder,

  },

  qrLabel: {

    fontSize: 8.5,

    fontWeight: '500',

    color: stitchColors.inkSubtle,

    marginTop: 2,

  },



  notesBox: {

    backgroundColor: stitchColors.paperSoft,

    borderRadius: 8,

    padding: 8,

    marginBottom: 10,

    borderWidth: 0.5,

    borderColor: stitchColors.glassBorder,

  },

  notesText: {

    fontSize: 11.5,

    color: stitchColors.inkMuted,

  },

  ticketFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 0.5,
    borderTopColor: stitchColors.glassBorder,
  },

  changeStatusPill: {

    paddingHorizontal: 12,

    paddingVertical: 7,

    borderRadius: 6,

    backgroundColor: 'transparent',

    borderWidth: 0.5,

    borderColor: stitchColors.glassBorder,

  },

  changeStatusPillText: {

    fontSize: 11.5,

    color: stitchColors.inkSubtle,

    fontWeight: '500',

  },

  lastRemindedPill: {

    flexDirection: 'row',

    alignItems: 'center',

    gap: 5,

    marginTop: 6,

  },

  lastRemindedText: {

    fontSize: 10.5,

    color: '#A78BFA',

    fontStyle: 'italic',

  },

  waitingBadge: {

    flexDirection: 'row',

    alignItems: 'center',

    gap: 4,

    backgroundColor: stitchColors.paperSoft,

    paddingHorizontal: 8,

    paddingVertical: 5,

    borderRadius: 6,

  },

  waitingBadgeText: {

    fontSize: 11,

    color: stitchColors.inkSubtle,

  },

  viewDossierButton: {

    flexDirection: 'row',

    alignItems: 'center',

    justifyContent: 'space-between',

    backgroundColor: 'rgba(124, 58, 237, 0.12)',

    borderWidth: 1,

    borderColor: 'rgba(139, 92, 246, 0.35)',

    borderRadius: 8,

    paddingHorizontal: 12,

    paddingVertical: 10,

    marginTop: 10,

    marginBottom: 6,

  },

  viewDossierButtonLeft: {

    flex: 1,

    flexDirection: 'row',

    alignItems: 'center',

    gap: 8,

  },

  viewDossierButtonText: {

    flexShrink: 1,

    fontSize: 12.5,

    fontWeight: '600',

    color: stitchColors.primary,

  },

});

