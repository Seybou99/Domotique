import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/**
 * Retours haptiques. Réservés aux moments qui comptent (bascule, conclusion d'un
 * appairage, erreur) : en mettre partout apprend à les ignorer.
 *
 * Jamais bloquants : un échec du moteur haptique (simulateur, Android ancien,
 * mode économie d'énergie) ne doit pas faire échouer l'action qui l'a déclenché.
 */
function fire(run: () => Promise<void>) {
  if (Platform.OS !== 'ios') return;
  run().catch(() => {});
}

export const haptic = {
  /** Une bascule, un choix dans une liste. */
  selection: () => fire(() => Haptics.selectionAsync()),
  /** Une action aboutie : appareil appairé, suppression annulée. */
  success: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Une action refusée : commande non partie, appairage échoué. */
  error: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
  /** Un avertissement : suppression en attente d'annulation. */
  warning: () => fire(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
