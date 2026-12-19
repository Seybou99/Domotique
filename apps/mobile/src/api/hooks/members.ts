import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { homes as homesApi, type HomeRole } from '@domotique/contract';
import { useSession } from '../session';
import { keys } from './keys';

/** Membres du foyer et leurs rôles (écran 5.2). */
export function useMembers(homeId: string | undefined) {
  const { api } = useSession();
  return useQuery({
    queryKey: keys.members(homeId ?? ''),
    enabled: Boolean(homeId),
    queryFn: () => api.call(homesApi.members, { params: { home_id: homeId! } }),
    select: (data) => data.items,
  });
}

export function useMemberMutations(homeId: string | undefined) {
  const { api } = useSession();
  const client = useQueryClient();
  const refresh = () => {
    if (homeId) void client.invalidateQueries({ queryKey: keys.members(homeId) });
  };

  const invite = useMutation({
    mutationFn: (input: { email: string; role: Exclude<HomeRole, 'owner'> }) =>
      api.call(homesApi.invite, { params: { home_id: homeId! }, body: input }),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (userId: string) =>
      api.call(homesApi.removeMember, { params: { home_id: homeId!, user_id: userId } }),
    onSuccess: refresh,
  });

  return { invite, remove };
}
