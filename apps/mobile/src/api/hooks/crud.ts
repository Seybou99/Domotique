import { useMutation, useQueryClient } from '@tanstack/react-query';
import { automations as automationsApi, devices as devicesApi, rooms as roomsApi, type AutomationAction, type AutomationCondition, type AutomationTrigger, type DeviceKind, type RoomIcon, type SceneIcon } from '@domotique/contract';
import { useSession } from '../session';
import { keys } from './keys';

// ───────────────────────────────────────────────────────────── Pièces (CRUD)

export function useRoomMutations(homeId: string | undefined) {
  const { api } = useSession();
  const client = useQueryClient();
  // Les compteurs de pièce et la liste d'appareils vivent dans le même
  // instantané : toute modification de pièce l'invalide.
  const refresh = () => {
    if (!homeId) return;
    void client.invalidateQueries({ queryKey: keys.homeState(homeId) });
  };

  const create = useMutation({
    mutationFn: (input: { name: string; icon: RoomIcon; device_ids: string[] }) =>
      api.call(roomsApi.create, { params: { home_id: homeId! }, body: input }),
    onSuccess: refresh,
  });

  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; icon?: RoomIcon }) =>
      api.call(roomsApi.update, { params: { room_id: id }, body }),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.call(roomsApi.remove, { params: { room_id: id } }),
    onSuccess: refresh,
  });

  return { create, update, remove };
}

/** Rattache ou détache un appareil d'une pièce (écrans 1.5 et 2.3). */
export function useDeviceMutations(homeId: string | undefined) {
  const { api } = useSession();
  const client = useQueryClient();
  const refresh = () => {
    if (!homeId) return;
    void client.invalidateQueries({ queryKey: keys.homeState(homeId) });
  };

  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; room_id?: string | null; kind?: DeviceKind }) =>
      api.call(devicesApi.update, { params: { device_id: id }, body }),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.call(devicesApi.remove, { params: { device_id: id } }),
    onSuccess: refresh,
  });

  return { update, remove };
}

// ────────────────────────────────────────────────────────── Scénarios (CRUD)

export type AutomationInput = {
  name: string;
  icon: SceneIcon;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  enabled: boolean;
};

export function useAutomationMutations(homeId: string | undefined) {
  const { api } = useSession();
  const client = useQueryClient();
  const refresh = () => {
    if (!homeId) return;
    void client.invalidateQueries({ queryKey: keys.automations(homeId) });
  };

  const create = useMutation({
    mutationFn: (input: AutomationInput) =>
      api.call(automationsApi.create, { params: { home_id: homeId! }, body: input }),
    onSuccess: refresh,
  });

  const update = useMutation({
    mutationFn: ({ id, ...body }: Partial<AutomationInput> & { id: string }) =>
      api.call(automationsApi.update, { params: { automation_id: id }, body }),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) => api.call(automationsApi.remove, { params: { automation_id: id } }),
    onSuccess: refresh,
  });

  return { create, update, remove };
}
