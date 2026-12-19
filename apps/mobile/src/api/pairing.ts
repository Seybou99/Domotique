/**
 * Tolérance sur l'écart entre l'horloge du téléphone et celle du serveur Tuya.
 *
 * La date d'activation vient du serveur, l'instant de référence du téléphone.
 * Quelques secondes de décalage suffiraient à faire manquer l'appareil, et ce
 * rendez-vous manqué se lirait comme un échec d'appairage.
 */
export const PAIRING_CLOCK_SLACK_S = 60;

/**
 * L'appareil qu'on vient d'appairer parmi ceux du foyer : le premier activé
 * depuis le lancement de la tentative (`startedAt`, en secondes).
 *
 * Chercher un identifiant inconnu ne marchait que pour un tout premier
 * appairage : un appareil réappairé était déjà dans la liste.
 */
export function findAddedDevice<T extends { activeTime?: number }>(
  devices: T[],
  startedAt: number,
): T | undefined {
  return devices.find((device) => (device.activeTime ?? 0) >= startedAt - PAIRING_CLOCK_SLACK_S);
}
