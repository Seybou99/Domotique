import { useCallback } from 'react';
import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { alerts as alertsApi, automations as automationsApi, devices as devicesApi, type CapabilityValue, type WritableCapabilityValue } from '@domotique/contract';
import { useSession } from '../session';
import { useToast } from '../../components/Toast';
import { messageFor } from '../errors';
import { haptic } from '../../lib/haptics';
import { keys, HomeState } from './keys';

/** Applique une valeur de capacité au cache, sans attendre le serveur. */
export function patchDeviceValue(
  client: QueryClient,
  homeId: string,
  deviceId: string,
  value: CapabilityValue,
) {
  client.setQueryData<HomeState>(keys.homeState(homeId), (previous) => {
    if (!previous) return previous;
    return {
      ...previous,
      devices: previous.devices.map((device) =>
        device.id !== deviceId
          ? device
          : {
              ...device,
              capabilities: device.capabilities.map((capability) =>
                capability.type !== value.type
                  ? capability
                  : { ...capability, value, updated_at: new Date().toISOString() },
              ),
            },
      ),
    };
  });
}

/**
 * Envoi d'une commande, en optimiste.
 *
 * Le design system §5 impose que « le changement visuel précède la confirmation
 * réseau ». On écrit donc la valeur dans le cache immédiatement, et on la
 * restaure si le serveur refuse. La confirmation réelle arrive plus tard par le
 * canal temps réel — c'est elle qui fait autorité.
 */
export function useSendCommand(homeId: string | undefined) {
  const { api } = useSession();
  const client = useQueryClient();
  const toast = useToast();

  const mutation = useMutation({
    mutationFn: ({ deviceId, target }: { deviceId: string; target: WritableCapabilityValue }) =>
      api.call(devicesApi.sendCommand, {
        params: { device_id: deviceId },
        // UUID généré côté app : rejouer la requête après une perte réseau ne
        // déclenche pas une seconde commande.
        body: { command_id: randomUuid(), target },
      }),

    onMutate: ({ deviceId, target }) => {
      if (!homeId) return;
      const previous = client.getQueryData<HomeState>(keys.homeState(homeId));
      patchDeviceValue(client, homeId, deviceId, target);
      return { previous };
    },

    onError: (error, _variables, context) => {
      // Le contrôle revient à sa valeur : on dit pourquoi, sinon cela passe pour un bug.
      haptic.error();
      toast.show(messageFor(error));
      // Retour à l'état connu : le design system §14 veut une erreur factuelle,
      // pas un contrôle qui reste sur une valeur qui n'a jamais été appliquée.
      if (homeId && context?.previous) {
        client.setQueryData(keys.homeState(homeId), context.previous);
      }
    },
  });

  const send = useCallback(
    (deviceId: string, target: WritableCapabilityValue) => mutation.mutate({ deviceId, target }),
    [mutation],
  );

  return { send, isPending: mutation.isPending, error: mutation.error };
}

export function useRunAutomation(homeId: string | undefined) {
  const { api } = useSession();
  const client = useQueryClient();

  return useMutation({
    mutationFn: (automationId: string) =>
      api.call(automationsApi.run, {
        params: { automation_id: automationId },
        body: { run_id: randomUuid() },
      }),
    onSuccess: () => {
      if (homeId) void client.invalidateQueries({ queryKey: keys.automations(homeId) });
    },
  });
}

export function useToggleAutomation(homeId: string | undefined) {
  const { api } = useSession();
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      api.call(automationsApi.update, { params: { automation_id: id }, body: { enabled } }),
    onSuccess: () => {
      if (homeId) void client.invalidateQueries({ queryKey: keys.automations(homeId) });
    },
  });
}

export function useMarkAlertsRead(homeId: string | undefined) {
  const { api } = useSession();
  const client = useQueryClient();

  return useMutation({
    mutationFn: () => api.call(alertsApi.markAllRead, { params: { home_id: homeId! } }),
    onSuccess: () => {
      if (homeId) void client.invalidateQueries({ queryKey: keys.alerts(homeId) });
    },
  });
}

/**
 * `crypto.randomUUID` n'existe pas dans Hermes. Version v4 conforme à partir de
 * `Math.random` : ces identifiants ne servent qu'à l'idempotence, pas à la
 * sécurité — leur imprévisibilité n'est pas un critère.
 */
export function randomUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0;
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}
