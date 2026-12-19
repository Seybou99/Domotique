import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { alerts as alertsApi, automations as automationsApi, devices as devicesApi, homes as homesApi, units as unitsApi } from '@domotique/contract';
import { useSession } from '../session';
import { keys } from './keys';

export function useHomes() {
  const { api, status } = useSession();
  return useQuery({
    queryKey: keys.homes,
    // Sans cette garde, la requête part pendant la restauration de session,
    // prend un 401, et React Query met l'erreur en cache sans jamais réessayer :
    // l'utilisateur se retrouve connecté devant un écran vide.
    enabled: status === 'signed-in',
    queryFn: () => api.call(homesApi.list),
    select: (data) => data.items,
  });
}

export function useHomeState(homeId: string | undefined) {
  const { api } = useSession();
  return useQuery({
    queryKey: keys.homeState(homeId ?? ''),
    enabled: Boolean(homeId),
    queryFn: () => api.call(homesApi.state, { params: { home_id: homeId! } }),
    // Le temps réel maintient ces données à jour ; on ne resonde pas en boucle.
    staleTime: 60_000,
  });
}

export function useAutomations(homeId: string | undefined) {
  const { api } = useSession();
  return useQuery({
    queryKey: keys.automations(homeId ?? ''),
    enabled: Boolean(homeId),
    queryFn: () => api.call(automationsApi.list, { params: { home_id: homeId! } }),
    select: (data) => data.items,
  });
}

export function useAlerts(homeId: string | undefined) {
  const { api } = useSession();
  return useQuery({
    queryKey: keys.alerts(homeId ?? ''),
    enabled: Boolean(homeId),
    queryFn: () => api.call(alertsApi.list, { params: { home_id: homeId! }, query: { limit: 50, unread_only: false } }),
  });
}

export function useUnits(homeId: string | undefined) {
  const { api } = useSession();
  return useQuery({
    queryKey: keys.units(homeId ?? ''),
    enabled: Boolean(homeId),
    queryFn: () => api.call(unitsApi.list, { params: { home_id: homeId! } }),
    select: (data) => data.items,
  });
}

export function useDeviceHistory(deviceId: string | undefined) {
  const { api } = useSession();
  return useQuery({
    queryKey: keys.history(deviceId ?? ''),
    enabled: Boolean(deviceId),
    queryFn: () => api.call(devicesApi.history, { params: { device_id: deviceId! }, query: { limit: 20 } }),
    select: (data) => data.items,
  });
}

/** Fenêtres proposées sur l'écran de détail — l'API n'agrège que par heure ou par jour. */
export type EnergyRange = '24h' | '7d';

/**
 * Consommation agrégée d'un appareil.
 *
 * Les bornes sont calculées à l'ouverture et **mémorisées pour la durée du
 * montage** : les recalculer à chaque rendu produirait un `queryKey` toujours
 * différent, donc une requête en boucle.
 *
 * `staleTime` d'une minute : la consommation d'une heure écoulée ne change plus,
 * et celle en cours ne bouge pas assez vite pour justifier de resonder.
 */
export function useDeviceEnergy(deviceId: string | undefined, range: EnergyRange) {
  const { api } = useSession();
  const window = useMemo(() => {
    const to = new Date();
    const from = new Date(to);
    if (range === '24h') from.setHours(from.getHours() - 24);
    else from.setDate(from.getDate() - 7);
    return { from: from.toISOString(), to: to.toISOString() };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range, deviceId]);

  return useQuery({
    queryKey: keys.energy(deviceId ?? '', range),
    enabled: Boolean(deviceId),
    queryFn: () =>
      api.call(devicesApi.energy, {
        params: { device_id: deviceId! },
        query: { bucket: range === '24h' ? 'hour' : 'day', from: window.from, to: window.to },
      }),
    staleTime: 60_000,
  });
}
