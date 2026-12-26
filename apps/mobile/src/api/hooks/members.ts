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

/** Invitations reçues. Relues régulièrement : rien ne les annonce à l'invité. */
export function useInvitations() {
  const { api, status } = useSession();
  return useQuery({
    queryKey: keys.invitations,
    enabled: status === 'signed-in',
    queryFn: () => api.call(homesApi.invitations),
    refetchInterval: 30_000,
    select: (data) => data.items,
  });
}

export function useInvitationMutations() {
  const { api } = useSession();
  const client = useQueryClient();

  const accept = useMutation({
    mutationFn: (homeId: string) =>
      api.call(homesApi.acceptInvitation, { params: { home_id: homeId } }),
    // Attendus : la navigation qui suit doit trouver le nouveau foyer.
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: keys.homes }),
        client.invalidateQueries({ queryKey: keys.invitations }),
      ]),
  });

  const decline = useMutation({
    mutationFn: (homeId: string) =>
      api.call(homesApi.declineInvitation, { params: { home_id: homeId } }),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.invitations }),
  });

  return { accept, decline };
}
