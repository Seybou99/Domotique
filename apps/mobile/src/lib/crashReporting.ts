/**
 * Point d'entrée unique pour signaler une erreur JavaScript non rattrapée.
 *
 * Aujourd'hui : journal local, et un seul endroit à brancher le jour où un
 * service de suivi (Sentry, par exemple) est choisi — il suffit d'y appeler son
 * `captureException`, sans toucher au reste de l'app.
 *
 * Limite à connaître : ceci ne voit que le JavaScript. Un plantage du code natif
 * (le SDK Tuya, un module Swift) tue le processus avant que le JS ne s'en
 * aperçoive. Ceux-là remontent par les rapports de TestFlight / App Store Connect,
 * ou par un SDK natif de suivi.
 */
type Context = { source: 'boundary' | 'global'; fatal?: boolean };

export function reportError(error: unknown, context: Context): void {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.error(`[crash:${context.source}${context.fatal ? ':fatal' : ''}]`, message);
}

/** À appeler une fois au démarrage : relaie aussi les erreurs hors rendu React. */
export function installGlobalErrorHandler(): void {
  const utils = (globalThis as { ErrorUtils?: {
    getGlobalHandler: () => (error: unknown, isFatal?: boolean) => void;
    setGlobalHandler: (handler: (error: unknown, isFatal?: boolean) => void) => void;
  } }).ErrorUtils;
  if (!utils) return;
  const previous = utils.getGlobalHandler();
  utils.setGlobalHandler((error, isFatal) => {
    reportError(error, { source: 'global', fatal: isFatal });
    previous(error, isFatal);
  });
}
