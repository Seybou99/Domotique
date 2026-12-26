import { ApiException } from './client';

/**
 * Le serveur a-t-il refusé la session ?
 *
 * Seul un refus explicite justifie d'effacer les jetons. Un réseau coupé, un
 * serveur en panne ou un portail Wi-Fi ne disent rien de la validité de la
 * session : la déconnecter obligerait à ressaisir son mot de passe pour rien.
 */
export function isSessionRejected(error: unknown): boolean {
  return error instanceof ApiException && error.code === 'unauthorized';
}
