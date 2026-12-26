import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import type { HomeRole } from '@domotique/contract';
import { Button, Card, Divider, FilterChip, ScreenHeader, StatusChip, Txt } from '../src/components';
import { Screen, messageFor } from '../src/screens/shared';
import { useTheme } from '../src/theme/ThemeProvider';
import { font, fontSize, iconStroke, radius, space } from '../src/theme/tokens';
import { useHome } from '../src/api/HomeProvider';
import { useSession } from '../src/api/session';
import { useMemberMutations, useMembers } from '../src/api/hooks';
import { useUndoableRemove } from '../src/api/undoableRemove';
import { formatDateTime } from '../src/lib/dates';

/**
 * Écran 5.2 — Membres du foyer et leurs permissions.
 *
 * Inviter et retirer demandent d'être administrateur ; les autres consultent.
 * Le propriétaire et soi-même ne se retirent pas d'ici : le propriétaire parce
 * que le foyer n'aurait plus de responsable, soi-même parce que « quitter le
 * foyer » est une autre décision, qui mérite son propre écran.
 */
const ROLES: { key: Exclude<HomeRole, 'owner'>; label: string; hint: string }[] = [
  { key: 'admin', label: 'Administrateur', hint: 'Gère appareils, boîtiers et membres' },
  { key: 'member', label: 'Membre', hint: 'Pilote les appareils, crée des scénarios' },
  { key: 'guest', label: 'Invité', hint: 'Pilote seulement, ne modifie rien' },
];

const ROLE_LABEL: Record<HomeRole, string> = {
  owner: 'Propriétaire',
  admin: 'Administrateur',
  member: 'Membre',
  guest: 'Invité',
};

export default function Members() {
  const t = useTheme();
  const router = useRouter();
  const { user } = useSession();
  const { home } = useHome();
  const members = useMembers(home?.id);
  const mutations = useMemberMutations(home?.id);
  const { removeMember } = useUndoableRemove(home?.id);

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Exclude<HomeRole, 'owner'>>('member');
  const [error, setError] = useState<string | null>(null);

  const canManage = home?.my_role === 'owner' || home?.my_role === 'admin';
  const emailValid = /^\S+@\S+\.\S+$/.test(email.trim());

  async function invite() {
    setError(null);
    try {
      await mutations.invite.mutateAsync({ email: email.trim().toLowerCase(), role });
      setEmail('');
    } catch (caught) {
      setError(messageFor(caught));
    }
  }

  return (
    <Screen
      isLoading={members.isLoading}
      refreshing={members.isFetching}
      onRefresh={() => void members.refetch()}
    >
      <ScreenHeader title="Membres" subtitle={home?.name} onBack={() => router.back()} />

      <Card style={{ gap: space.md }}>
        {(members.data ?? []).map((member, index, all) => {
          const self = member.user_id === user?.id;
          const removable = canManage && member.role !== 'owner' && !self;
          return (
            <View key={member.user_id} style={{ gap: space.md }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <View style={{ flex: 1 }}>
                  <Txt variant="bodyStrong" numberOfLines={1}>
                    {member.display_name}
                    {self ? ' (vous)' : ''}
                  </Txt>
                  <Txt variant="dataMicro" tone="secondary" numberOfLines={1}>
                    {member.email}
                  </Txt>
                  {!member.joined_at && (
                    <Txt variant="dataMicro" tone="muted">
                      Invité le {formatDateTime(member.invited_at)}
                    </Txt>
                  )}
                </View>
                <StatusChip
                  label={member.joined_at ? ROLE_LABEL[member.role] : 'En attente'}
                  tone={member.joined_at ? 'online' : 'energy'}
                  dot={false}
                />
                {removable && (
                  <Pressable
                    onPress={() => removeMember(member)}
                    accessibilityRole="button"
                    accessibilityLabel={`Retirer ${member.display_name}`}
                    hitSlop={12}
                  >
                    <Trash2 size={18} color={t.danger} strokeWidth={iconStroke} />
                  </Pressable>
                )}
              </View>
              {index < all.length - 1 && <Divider />}
            </View>
          );
        })}
      </Card>

      {canManage ? (
        <Card style={{ gap: space.md }}>
          <Txt variant="card">Inviter quelqu’un</Txt>
          <Txt variant="caption" tone="secondary">
            La personne doit déjà avoir un compte. Elle rejoint le foyer après avoir accepté l’invitation.
          </Txt>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Adresse e-mail"
            accessibilityLabel="Adresse e-mail de la personne à inviter"
            placeholderTextColor={t.textMuted}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            style={{
              height: 52,
              borderRadius: radius.control,
              borderCurve: 'continuous',
              backgroundColor: t.surfaceSunken,
              borderWidth: 1,
              borderColor: t.lineStrong,
              paddingHorizontal: space.md,
              color: t.text,
              ...font.body.regular,
              fontSize: fontSize.body,
            }}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {ROLES.map((r) => (
              <FilterChip key={r.key} label={r.label} selected={role === r.key} onPress={() => setRole(r.key)} />
            ))}
          </View>
          <Txt variant="dataMicro" tone="muted">
            {ROLES.find((r) => r.key === role)?.hint}
          </Txt>
          {error && (
            <Txt variant="caption" tone="danger">
              {error}
            </Txt>
          )}
          <Button
            label="Inviter"
            full
            disabled={!emailValid}
            loading={mutations.invite.isPending}
            onPress={invite}
          />
        </Card>
      ) : (
        <Txt variant="caption" tone="muted">
          Seuls le propriétaire et les administrateurs peuvent inviter ou retirer des membres.
        </Txt>
      )}
    </Screen>
  );
}
