import { homes as homesApi, type Protocol, type EndpointResponse } from '@domotique/contract';

export const keys = {
  homes: ['homes'] as const,
  invitations: ['invitations'] as const,
  homeState: (homeId: string) => ['home-state', homeId] as const,
  automations: (homeId: string) => ['automations', homeId] as const,
  members: (homeId: string) => ['members', homeId] as const,
  alerts: (homeId: string) => ['alerts', homeId] as const,
  units: (homeId: string) => ['units', homeId] as const,
  history: (deviceId: string) => ['history', deviceId] as const,
  energy: (deviceId: string, bucket: string) => ['energy', deviceId, bucket] as const,
  integrations: (homeId: string) => ['integrations', homeId] as const,
};

/** Écosystèmes reliables par compte — Zigbee passe par un boîtier, pas par OAuth. */
export type ThirdPartyProviderName = Exclude<Protocol, 'zigbee'>;

export type HomeState = EndpointResponse<typeof homesApi.state>;
