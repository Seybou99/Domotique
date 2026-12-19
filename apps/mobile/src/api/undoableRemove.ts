import { useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useToast } from '../components/Toast';
import { haptic } from '../lib/haptics';
import { messageFor } from './errors';
import {
  keys,
  useAutomationMutations,
  useDeviceMutations,
  useMemberMutations,
  useRoomMutations,
  type HomeState,
} from './hooks';

/** Délai pendant lequel la suppression peut encore être annulée. */
export const UNDO_WINDOW_MS = 6000;

/**
 * Suppression avec annulation, à la place d'une boîte de confirmation.
 *
 * Une confirmation interrompt tout le monde pour protéger de l'erreur de
 * quelques-uns, et on l'accepte par réflexe. Ici l'élément disparaît aussitôt,
 * et l'appel au serveur ne part qu'au bout de `UNDO_WINDOW_MS` : annuler, c'est
 * simplement ne pas l'envoyer, rien n'est à « restaurer » côté serveur.
 *
 * Si l'appel échoue malgré tout, l'élément réapparaît et on le dit.
 * Si l'app est tuée pendant le délai, la suppression n'a pas eu lieu : le
 * mauvais cas est de garder un élément, jamais d'en perdre un.
 */
export function useUndoableRemove(homeId: string | undefined) {
  const client = useQueryClient();
  const toast = useToast();
  const devices = useDeviceMutations(homeId);
  const rooms = useRoomMutations(homeId);
  const automations = useAutomationMutations(homeId);
  const members = useMemberMutations(homeId);

  const schedule = useCallback(
    (args: {
      message: string;
      /** Retire l'élément de l'affichage ; renvoie de quoi le remettre. */
      hide: () => () => void;
      commit: () => Promise<unknown>;
    }) => {
      const restore = args.hide();
      let cancelled = false;

      const timer = setTimeout(() => {
        if (cancelled) return;
        args.commit().catch((error: unknown) => {
          restore();
          haptic.error();
          toast.show(`${messageFor(error)} L’élément a été remis.`);
        });
      }, UNDO_WINDOW_MS);

      haptic.warning();
      toast.show(args.message, {
        tone: 'neutral',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Annuler',
          onPress: () => {
            cancelled = true;
            clearTimeout(timer);
            restore();
            haptic.success();
          },
        },
      });
    },
    [toast],
  );

  const removeDevice = useCallback(
    (device: { id: string; name: string }) => {
      if (!homeId) return;
      schedule({
        message: `« ${device.name} » retiré`,
        hide: () => {
          const key = keys.homeState(homeId);
          const previous = client.getQueryData<HomeState>(key);
          if (previous) {
            client.setQueryData<HomeState>(key, {
              ...previous,
              devices: previous.devices.filter((d) => d.id !== device.id),
            });
          }
          return () => previous && client.setQueryData(key, previous);
        },
        commit: () => devices.remove.mutateAsync(device.id),
      });
    },
    [client, devices.remove, homeId, schedule],
  );

  const removeRoom = useCallback(
    (room: { id: string; name: string }) => {
      if (!homeId) return;
      schedule({
        message: `Pièce « ${room.name} » supprimée`,
        hide: () => {
          const key = keys.homeState(homeId);
          const previous = client.getQueryData<HomeState>(key);
          if (previous) {
            client.setQueryData<HomeState>(key, {
              ...previous,
              rooms: previous.rooms.filter((r) => r.id !== room.id),
            });
          }
          return () => previous && client.setQueryData(key, previous);
        },
        commit: () => rooms.remove.mutateAsync(room.id),
      });
    },
    [client, homeId, rooms.remove, schedule],
  );

  const removeAutomation = useCallback(
    (automation: { id: string; name: string }) => {
      if (!homeId) return;
      schedule({
        message: `Scénario « ${automation.name} » supprimé`,
        hide: () => {
          const key = keys.automations(homeId);
          const previous = client.getQueryData<{ items: { id: string }[] }>(key);
          if (previous) {
            client.setQueryData(key, {
              ...previous,
              items: previous.items.filter((a) => a.id !== automation.id),
            });
          }
          return () => previous && client.setQueryData(key, previous);
        },
        commit: () => automations.remove.mutateAsync(automation.id),
      });
    },
    [automations.remove, client, homeId, schedule],
  );

  const removeMember = useCallback(
    (member: { user_id: string; display_name: string }) => {
      if (!homeId) return;
      schedule({
        message: `${member.display_name} retiré du foyer`,
        hide: () => {
          const key = keys.members(homeId);
          const previous = client.getQueryData<{ items: { user_id: string }[] }>(key);
          if (previous) {
            client.setQueryData(key, {
              ...previous,
              items: previous.items.filter((m) => m.user_id !== member.user_id),
            });
          }
          return () => previous && client.setQueryData(key, previous);
        },
        commit: () => members.remove.mutateAsync(member.user_id),
      });
    },
    [client, homeId, members.remove, schedule],
  );

  return { removeDevice, removeRoom, removeAutomation, removeMember };
}
