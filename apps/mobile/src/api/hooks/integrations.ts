import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { integrations as integrationsApi, units as unitsApi } from '@domotique/contract';
import { useSession } from '../session';
import { keys, ThirdPartyProviderName } from './keys';

// ──────────────────────────────────────────────────── Ajout d'appareil

/** Ouverture et fermeture de la fenêtre d'association Zigbee (écran 2.5). */
export function usePairing() {
  const { api } = useSession();

  const start = useMutation({
    mutationFn: ({ unitId, durationS = 60 }: { unitId: string; durationS?: number }) =>
      api.call(unitsApi.startPairing, {
        params: { unit_id: unitId },
        body: { duration_s: durationS },
      }),
  });

  const stop = useMutation({
    mutationFn: (unitId: string) => api.call(unitsApi.stopPairing, { params: { unit_id: unitId } }),
  });

  return { start, stop };
}

export function useIntegrations(homeId: string | undefined) {
  const { api } = useSession();
  const client = useQueryClient();

  const accounts = useQuery({
    queryKey: keys.integrations(homeId ?? ''),
    enabled: Boolean(homeId),
    queryFn: () => api.call(integrationsApi.list, { params: { home_id: homeId! } }),
    select: (data) => data.items,
  });

  /** Écosystèmes reliés hors application (Tuya) : on enregistre le rattachement. */
  const linkConsole = useMutation({
    mutationFn: (provider: ThirdPartyProviderName) =>
      api.call(integrationsApi.link, { params: { home_id: homeId!, provider }, body: {} }),
    onSuccess: () => {
      if (homeId) void client.invalidateQueries({ queryKey: keys.integrations(homeId) });
    },
  });

  /** Compte technique du SDK natif — émis et conservé par le serveur. */
  const appCredentials = useMutation({
    mutationFn: (provider: ThirdPartyProviderName) =>
      api.call(integrationsApi.appCredentials, { params: { provider } }),
  });

  /**
   * Identifiant que le fournisseur attribue au compte technique.
   *
   * Il n'est connu qu'après la connexion du SDK, et le serveur en a besoin pour
   * lister les appareils : celui qu'il a émis sert à ouvrir le compte, pas à
   * l'interroger.
   */
  const reportSdkAccount = useMutation({
    mutationFn: ({ provider, remoteUid }: { provider: ThirdPartyProviderName; remoteUid: string }) =>
      api.call(integrationsApi.reportSdkAccount, {
        params: { provider },
        body: { remote_uid: remoteUid },
      }),
  });

  const oauthUrl = useMutation({
    mutationFn: (provider: ThirdPartyProviderName) =>
      api.call(integrationsApi.oauthUrl, { params: { home_id: homeId!, provider } }),
  });

  const complete = useMutation({
    mutationFn: ({ provider, code, state }: { provider: ThirdPartyProviderName; code: string; state: string }) =>
      api.call(integrationsApi.oauthCallback, {
        params: { home_id: homeId!, provider },
        body: { code, state },
      }),
    onSuccess: () => {
      if (homeId) void client.invalidateQueries({ queryKey: keys.integrations(homeId) });
    },
  });

  const importDevices = useMutation({
    mutationFn: ({ accountId, externalIds }: { accountId: string; externalIds: string[] }) =>
      api.call(integrationsApi.importDevices, {
        params: { account_id: accountId },
        body: { external_ids: externalIds },
      }),
    onSuccess: () => {
      if (homeId) {
        void client.invalidateQueries({ queryKey: keys.homeState(homeId) });
        void client.invalidateQueries({ queryKey: keys.integrations(homeId) });
      }
    },
  });

  const unlink = useMutation({
    mutationFn: (accountId: string) =>
      api.call(integrationsApi.unlink, {
        params: { account_id: accountId },
        body: { devices: 'delete' },
      }),
    onSuccess: () => {
      if (homeId) {
        void client.invalidateQueries({ queryKey: keys.homeState(homeId) });
        void client.invalidateQueries({ queryKey: keys.integrations(homeId) });
      }
    },
  });

  return {
    accounts,
    linkConsole,
    appCredentials,
    reportSdkAccount,
    oauthUrl,
    complete,
    importDevices,
    unlink,
  };
}

export function useDiscoveredDevices(accountId: string | undefined) {
  const { api } = useSession();
  return useQuery({
    queryKey: ['discover', accountId ?? ''],
    enabled: Boolean(accountId),
    queryFn: () => api.call(integrationsApi.discover, { params: { account_id: accountId! } }),
    select: (data) => data.items,
  });
}
