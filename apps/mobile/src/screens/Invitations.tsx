import { useState } from 'react';
import { View } from 'react-native';
import { Button, Card, Txt } from '../components';
import { space } from '../theme/tokens';
import { useInvitationMutations, useInvitations } from '../api/hooks';
import { messageFor } from '../api/errors';

const ROLE: Record<string, string> = {
  admin: 'administrateur',
  member: 'membre',
  guest: 'invité',
};

/** Invitations en attente de réponse. N'affiche rien quand il n'y en a pas. */
export function Invitations({ onAccepted }: { onAccepted: (homeId: string) => void }) {
  const invitations = useInvitations();
  const { accept, decline } = useInvitationMutations();
  const [error, setError] = useState<string | null>(null);
  const busy = accept.isPending || decline.isPending;

  async function answer(homeId: string, accepted: boolean) {
    setError(null);
    try {
      if (accepted) {
        await accept.mutateAsync(homeId);
        onAccepted(homeId);
      } else {
        await decline.mutateAsync(homeId);
      }
    } catch (caught) {
      setError(messageFor(caught));
    }
  }

  if (!invitations.data?.length) return null;

  return (
    <View style={{ gap: space.sm }}>
      {invitations.data.map((invitation) => (
        <Card key={invitation.home_id} style={{ gap: space.sm }}>
          <Txt variant="card">{invitation.home_name}</Txt>
          <Txt variant="caption" tone="secondary">
            Vous êtes invité à rejoindre ce foyer comme {ROLE[invitation.role] ?? invitation.role}.
          </Txt>
          <Button
            label="Rejoindre"
            full
            disabled={busy}
            onPress={() => void answer(invitation.home_id, true)}
          />
          <Button
            label="Refuser"
            variant="ghost"
            full
            disabled={busy}
            onPress={() => void answer(invitation.home_id, false)}
          />
        </Card>
      ))}
      {error && (
        <Txt variant="caption" tone="danger">
          {error}
        </Txt>
      )}
    </View>
  );
}
