import React from 'react';
import { Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { publicEnv } from '../config/env';
import { legalLinks } from '../config/legalLinks';
import { fetchRemindersEnabled, saveRemindersEnabled, type StudentProfile } from '../features/auth/betterAuth';
import { fontFamilies, stitchColors, stitchRadius } from '../theme/stitch';
import { webCard } from './webCard';

type HoverState = { pressed: boolean; hovered?: boolean };

type Props = {
  profile: StudentProfile | null;
  syncing: boolean;
  onEditProfile: () => void;
  onManageSkills: () => void;
  onBackground: () => void;
  onSecurity: () => void;
  onOffers: () => void;
  onSupport: () => void;
  onSync: () => void;
  onSignIn?: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
};

const SHOWN_SKILLS = 12;

function Action({ label, onPress, testID, danger }: { label: string; onPress: () => void; testID: string; danger?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ hovered }: HoverState) => [styles.action, hovered && (danger ? styles.actionDangerHovered : styles.actionHovered)]}
    >
      <Text style={[styles.actionText, danger && styles.dangerText]}>{label}</Text>
    </Pressable>
  );
}

function Card({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={[webCard.frame, styles.card]}>
      <View style={styles.cardHead}>
        <Text style={styles.cardTitle} role="heading" aria-level={2}>{title}</Text>
        {action}
      </View>
      {children}
    </View>
  );
}

function Row({ title, detail, children }: { title: string; detail: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <View style={styles.flex}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDetail}>{detail}</Text>
      </View>
      {children}
    </View>
  );
}

/** Settings of the profile page on a computer: the student sees each value, with its action beside it. */
export function WebProfileSettings({
  profile, syncing, onEditProfile, onManageSkills, onBackground, onSecurity, onOffers, onSupport, onSync, onSignIn, onSignOut, onDeleteAccount,
}: Props) {
  const signedIn = Boolean(profile?.email);
  const [reminders, setReminders] = React.useState<boolean | null>(null);
  const [reminderError, setReminderError] = React.useState(false);

  React.useEffect(() => {
    if (!signedIn) return undefined;
    let active = true;
    fetchRemindersEnabled().then((on) => { if (active) setReminders(on); }).catch(() => undefined);
    return () => { active = false; };
  }, [signedIn, profile?.id]);

  const toggleReminders = (next: boolean) => {
    setReminders(next);
    setReminderError(false);
    saveRemindersEnabled(next).catch(() => {
      setReminders(!next);
      setReminderError(true);
    });
  };

  const fields: [string, string | undefined][] = [
    ['Nom complet', profile?.name],
    ['Adresse e-mail', profile?.email],
    ['Téléphone', profile?.phone],
    ['WhatsApp', profile?.whatsappPhone],
    ['Établissement', profile?.university],
    ['Filière', profile?.faculty],
    ['Niveau', profile?.level],
  ];
  const skills = profile?.skills ?? [];
  const links = legalLinks(publicEnv.landingUrl);

  return (
    <View style={styles.stack}>
      {signedIn ? (
        <>
          <Card title="Informations personnelles" action={<Action testID="menu-edit-profile" label="Modifier" onPress={onEditProfile} />}>
            <View style={styles.fields}>
              {fields.map(([label, value]) => (
                <View key={label} style={styles.field}>
                  <Text style={styles.fieldLabel}>{label}</Text>
                  <Text style={[styles.fieldValue, !value?.trim() && styles.fieldMissing]} numberOfLines={1}>{value?.trim() || 'À compléter'}</Text>
                </View>
              ))}
            </View>
          </Card>

          <Card title={skills.length > 0 ? `Compétences (${skills.length})` : 'Compétences'} action={<Action testID="menu-manage-skills" label={skills.length > 0 ? 'Gérer' : 'Ajouter'} onPress={onManageSkills} />}>
            {skills.length > 0 ? (
              <View style={styles.skills}>
                {skills.slice(0, SHOWN_SKILLS).map((skill) => <Text key={skill} style={styles.skill} numberOfLines={1}>{skill}</Text>)}
                {skills.length > SHOWN_SKILLS && <Text style={styles.skill}>+{skills.length - SHOWN_SKILLS}</Text>}
              </View>
            ) : null}
            <Text style={styles.note}>Elles servent à classer les offres et à remplir tes CV.</Text>
            <Row title="Mon parcours" detail="Expériences, formations et langues reprises dans tes CV.">
              <Action testID="menu-background" label="Ouvrir" onPress={onBackground} />
            </Row>
          </Card>

          <Card title="Sécurité et notifications">
            <Row title="Mot de passe" detail="8 caractères au moins.">
              <Action testID="menu-security" label="Changer" onPress={onSecurity} />
            </Row>
            {reminders !== null && (
              <Row
                title="Rappels quotidiens"
                detail={reminderError ? 'Réglage non enregistré. Réessaie.' : 'Deux par jour au plus, dans l’application mobile.'}
              >
                <Switch
                  testID="switch-reminders"
                  accessibilityLabel="Rappels quotidiens"
                  value={reminders}
                  onValueChange={toggleReminders}
                  trackColor={{ false: stitchColors.outline, true: stitchColors.primary }}
                  thumbColor={stitchColors.white}
                  {...({ activeThumbColor: stitchColors.white } as object)}
                />
              </Row>
            )}
          </Card>
        </>
      ) : null}

      <Card title="Packs et aide">
        <Row title="Packs de candidatures et Pass Révision" detail="Paie moins cher chaque candidature ou révise avec l’IA.">
          <Action testID="menu-offers" label="Voir les packs" onPress={onOffers} />
        </Row>
        <Row title="Support WhatsApp" detail="Une question sur une recharge, un PDF ou une candidature.">
          <Action testID="menu-support" label="Écrire" onPress={onSupport} />
        </Row>
      </Card>

      <Card title="Compte">
        {signedIn ? (
          <>
            <Row title="Synchronisation" detail="Actualise ton solde, tes PDF et tes candidatures.">
              <Action testID="menu-sync" label={syncing ? 'En cours…' : 'Synchroniser'} onPress={onSync} />
            </Row>
            <Row title="Déconnexion" detail="Sur cet ordinateur seulement.">
              <Action testID="menu-signout" label="Se déconnecter" onPress={onSignOut} />
            </Row>
            <Row title="Supprimer mon compte" detail="Efface tes données pour toujours.">
              <Action testID="menu-delete-account" label="Supprimer" onPress={onDeleteAccount} danger />
            </Row>
          </>
        ) : onSignIn ? (
          <Row title="Tu n’es pas connecté" detail="Connecte-toi pour retrouver ton solde et tes candidatures.">
            <Action testID="menu-signin" label="Se connecter" onPress={onSignIn} />
          </Row>
        ) : null}
      </Card>

      <View style={styles.legal}>
        {([['Conditions d’utilisation', links.conditions], ['Confidentialité', links.privacy], ['Mentions légales', links.legal]] as const).map(([label, url]) => (
          <Pressable key={label} accessibilityRole="link" onPress={() => { Linking.openURL(url).catch(() => undefined); }}>
            {({ hovered }: HoverState) => <Text style={[styles.legalText, hovered && styles.legalHovered]}>{label}</Text>}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  stack: { gap: 20 },
  card: { paddingHorizontal: 24, paddingTop: 18, paddingBottom: 10 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 38, marginBottom: 6 },
  cardTitle: { flexShrink: 1, fontFamily: fontFamilies.displaySemi, fontSize: 17, color: stitchColors.ink, letterSpacing: -0.3 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -12, paddingBottom: 6 },
  field: { width: '50%', paddingHorizontal: 12, paddingVertical: 10 },
  fieldLabel: { fontFamily: fontFamilies.inter, fontSize: 13, color: stitchColors.inkMuted, marginBottom: 4 },
  fieldValue: { fontFamily: fontFamilies.interSemi, fontSize: 15, color: stitchColors.ink },
  fieldMissing: { fontFamily: fontFamilies.interMedium, color: stitchColors.warningDeep },
  skills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4, paddingBottom: 12 },
  skill: {
    maxWidth: 260, paddingHorizontal: 12, paddingVertical: 7, borderRadius: stitchRadius.full, overflow: 'hidden',
    backgroundColor: stitchColors.siennaBg, fontFamily: fontFamilies.interMedium, fontSize: 13.5, color: stitchColors.siennaDeep,
  },
  note: { fontFamily: fontFamilies.inter, fontSize: 13.5, lineHeight: 20, color: stitchColors.inkMuted, paddingBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 20, minHeight: 68, paddingVertical: 12, borderTopWidth: 1, borderTopColor: stitchColors.outlineVariant },
  rowTitle: { fontFamily: fontFamilies.interSemi, fontSize: 15, color: stitchColors.ink },
  rowDetail: { fontFamily: fontFamilies.inter, fontSize: 13.5, lineHeight: 20, color: stitchColors.inkMuted, marginTop: 2 },
  action: {
    height: 38, paddingHorizontal: 16, borderRadius: stitchRadius.sm, borderWidth: 1, borderColor: stitchColors.outline,
    alignItems: 'center', justifyContent: 'center', backgroundColor: stitchColors.paper,
  },
  actionHovered: { borderColor: stitchColors.siennaTone, backgroundColor: stitchColors.siennaBg },
  actionDangerHovered: { borderColor: stitchColors.error, backgroundColor: stitchColors.errorBg },
  actionText: { fontFamily: fontFamilies.interSemi, fontSize: 14, color: stitchColors.ink },
  dangerText: { color: stitchColors.onErrorContainer },
  legal: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, paddingHorizontal: 4, paddingTop: 4 },
  legalText: { fontFamily: fontFamilies.inter, fontSize: 13.5, color: stitchColors.inkMuted },
  legalHovered: { color: stitchColors.primary, textDecorationLine: 'underline' },
});
