import { ApiException } from './client';
import { API_URL } from './session';

/**
 * Phrase affichable pour une erreur d'API ou de réseau. Séparée des écrans pour
 * que les hooks puissent s'en servir sans dépendre de l'interface.
 */
export function messageFor(error: unknown): string {
  if (!(error instanceof ApiException)) {
    // En développement, on affiche l'adresse visée : la cause la plus fréquente
    // est un `localhost` inatteignable depuis un téléphone physique.
    return __DEV__
      ? `Le serveur est injoignable (${API_URL}).`
      : 'Le serveur est injoignable — vérifiez votre connexion.';
  }
  switch (error.code) {
    case 'unit_offline':
      return 'L’appareil est hors ligne.';
    case 'command_timeout':
      return 'La commande n’a pas atteint l’appareil.';
    case 'device_rejected':
      return 'L’appareil a refusé la commande.';
    case 'connector_quota_exceeded':
      return 'Trop de commandes envoyées au fabricant — patientez un instant.';
    case 'third_party_reauth_required':
      return 'Un compte connecté doit être relié à nouveau.';
    case 'forbidden':
      return 'Vous n’avez pas les droits pour cette action.';
    case 'not_found':
      return 'Cet élément n’existe plus.';
    default:
      return 'L’action a échoué.';
  }
}
