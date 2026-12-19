import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Radio, Cloud, Wifi } from 'lucide-react-native';
import { Button, Card, DeviceAvatar, ScreenHeader, Txt } from '../src/components';
import { deviceIcons } from '../src/lib/icons';
import { Screen, messageFor } from '../src/screens/shared';
import { CloudStep, NamingStep, SourceCard } from '../src/screens/DeviceAddSteps';
import { useTheme } from '../src/theme/ThemeProvider';
import { iconStroke, space } from '../src/theme/tokens';
import { useHome } from '../src/api/HomeProvider';
import {
  useHomeState,
  useIntegrations,
  usePairing,
  useUnits,
  type ThirdPartyProviderName,
} from '../src/api/hooks';
import { useRealtime } from '../src/api/RealtimeProvider';

/**
 * Écrans 2.4 à 2.8 — Ajout d'un appareil.
 *
 * Trois chemins, présentés comme des cartes égales (écran 2.4) :
 *  - **Zigbee** : ouvrir la fenêtre d'association du boîtier, attendre que
 *    l'appareil se manifeste, le nommer.
 *  - **Wi-Fi** : appairer un appareil neuf depuis le téléphone, sans passer par
 *    l'application du fabricant (`device-pair-wifi`).
 *  - **Compte tiers** : relier un compte par OAuth, puis choisir quels appareils
 *    importer — pour les appareils déjà installés.
 *
 * Ce ne sont pas trois façons d'ajouter le même appareil : un appareil Zigbee n'a
 * pas de Wi-Fi, et un appareil déjà appairé ailleurs n'a plus à l'être. Le
 * matériel et son état décident.
 */
type Step = 'source' | 'zigbee' | 'naming' | 'cloud';

export default function DeviceAdd() {
  const t = useTheme();
  const router = useRouter();
  const { home } = useHome();
  const state = useHomeState(home?.id);
  const units = useUnits(home?.id);
  const pairing = usePairing();
  const integrations = useIntegrations(home?.id);
  const { discovered, clearDiscovered, pairingClosed } = useRealtime();

  const [step, setStep] = useState<Step>('source');
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [selectedExternal, setSelectedExternal] = useState<Set<string>>(new Set());

  const unit = units.data?.find((u) => u.online) ?? units.data?.[0];
  const rooms = state.data?.rooms ?? [];

  // Décompte de la fenêtre d'association (écran 2.5).
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  // Dès qu'un appareil se manifeste, on passe au nommage.
  useEffect(() => {
    if (step === 'zigbee' && discovered.length > 0) setStep('naming');
  }, [step, discovered.length]);

  async function startPairing() {
    if (!unit) return;
    setError(null);
    clearDiscovered();
    try {
      const { session } = await pairing.start.mutateAsync({ unitId: unit.id, durationS: 60 });
      const remaining = Math.max(0, Math.round((new Date(session.expires_at).getTime() - Date.now()) / 1000));
      setCountdown(remaining);
      setStep('zigbee');
    } catch (caught) {
      setError(messageFor(caught));
    }
  }

  /**
   * Tuya se relie depuis la console du fournisseur, pas depuis l'application :
   * son projet n'expose aucune page d'autorisation. On enregistre simplement le
   * rattachement, puis on liste les appareils du compte associé.
   */
  async function linkConsole(provider: ThirdPartyProviderName) {
    setError(null);
    try {
      const { account } = await integrations.linkConsole.mutateAsync(provider);
      setAccountId(account.id);
      setStep('cloud');
    } catch (caught) {
      setError(messageFor(caught));
    }
  }

  async function linkAccount(provider: ThirdPartyProviderName) {
    if (provider === 'tuya') return linkConsole(provider);
    setError(null);
    try {
      const { url, redirect_uri } = await integrations.oauthUrl.mutateAsync(provider);

      // Session d'authentification du système plutôt qu'une WebView embarquée :
      // l'utilisateur voit la vraie barre d'URL du fournisseur, et l'app n'a
      // jamais accès à ce qu'il y saisit.
      const result = await WebBrowser.openAuthSessionAsync(url, redirect_uri);
      if (result.type !== 'success') return;

      const returned = new URL(result.url);
      const code = returned.searchParams.get('code');
      const returnedState = returned.searchParams.get('state');
      if (!code || !returnedState) throw new Error('Réponse d’autorisation incomplète');

      const { account } = await integrations.complete.mutateAsync({
        provider,
        code,
        state: returnedState,
      });
      setAccountId(account.id);
      setStep('cloud');
    } catch (caught) {
      setError(messageFor(caught));
    }
  }

  return (
    <Screen isLoading={state.isLoading || units.isLoading}>
      <ScreenHeader
        title="Ajouter un appareil"
        onBack={() => {
          // Le retour défait une étape à la fois. Depuis les appareils d'un
          // compte, il ramène à la liste des comptes : sauter jusqu'au choix du
          // mode obligerait à refaire deux écrans pour changer d'avis sur un
          // seul. La sélection est vidée au passage — elle appartenait au compte
          // qu'on vient de quitter.
          if (step === 'cloud' && accountId) {
            setAccountId(null);
            setSelectedExternal(new Set());
            return;
          }
          if (step === 'source') {
            router.back();
            return;
          }
          if (unit && step !== 'cloud') void pairing.stop.mutateAsync(unit.id).catch(() => {});
          setStep('source');
        }}
      />

      {error && (
        <Card tint="danger">
          <Txt variant="caption">{error}</Txt>
        </Card>
      )}

      {step === 'source' && (
        <View style={{ gap: space.sm }}>
          <SourceCard
            icon={<Radio size={24} color={t.energy} strokeWidth={iconStroke} />}
            title="Appareil Zigbee"
            description={
              unit
                ? `Via ${unit.name}${unit.online ? '' : ' — hors ligne'}`
                : 'Aucun boîtier associé à ce foyer'
            }
            disabled={!unit?.online}
            onPress={startPairing}
          />
          <SourceCard
            icon={<Wifi size={24} color={t.network} strokeWidth={iconStroke} />}
            title="Appareil connecté"
            description="Prise, ampoule ou capteur neuf — le trouver et l’appairer depuis ici"
            onPress={() => router.push('/device-pair-wifi')}
          />
          <SourceCard
            icon={<Cloud size={24} color={t.network} strokeWidth={iconStroke} />}
            title="Compte connecté"
            description="Importer des appareils déjà appairés dans une autre application"
            onPress={() => setStep('cloud')}
          />

          {!unit && (
            <Txt variant="caption" tone="muted">
              Les appareils Zigbee ont besoin d’un boîtier pour communiquer. Les appareils Wi-Fi
              n’en ont pas besoin : ils passent par le compte de leur fabricant.
            </Txt>
          )}
        </View>
      )}

      {step === 'zigbee' && (
        <View style={{ gap: space.md }}>
          <Card style={{ gap: space.md, alignItems: 'center', paddingVertical: space.xl }}>
            <DeviceAvatar icon={deviceIcons.hub} size={72} active={countdown > 0} tone="network" />
            <Txt variant="card">Recherche en cours</Txt>
            <Txt variant="caption" tone="secondary" style={{ textAlign: 'center' }}>
              Mettez l’appareil en mode association — souvent en maintenant son bouton quelques
              secondes, jusqu’à ce qu’il clignote.
            </Txt>
            <Txt variant="section" tone={countdown > 10 ? 'network' : 'danger'} tight>
              {countdown} s
            </Txt>
          </Card>

          {(countdown === 0 || pairingClosed) && (
            <Card tint="danger" style={{ gap: space.md }}>
              <Txt variant="body">
                La fenêtre s’est refermée sans qu’aucun appareil ne se manifeste.
              </Txt>
              <Button label="Relancer la recherche" variant="secondary" onPress={startPairing} />
            </Card>
          )}
        </View>
      )}

      {step === 'naming' && (
        <NamingStep
          discovered={discovered[0]!}
          rooms={rooms}
          devices={state.data?.devices ?? []}
          unitId={unit?.id}
          onError={setError}
          onCancel={() => setStep('source')}
          onDone={() => router.back()}
        />
      )}

      {step === 'cloud' && (
        <CloudStep
          accountId={accountId}
          accounts={integrations.accounts.data ?? []}
          onLink={linkAccount}
          onPick={setAccountId}
          selected={selectedExternal}
          onToggle={(externalId: string) =>
            setSelectedExternal((previous) => {
              const next = new Set(previous);
              if (next.has(externalId)) next.delete(externalId);
              else next.add(externalId);
              return next;
            })
          }
          importing={integrations.importDevices.isPending}
          onImport={async () => {
            if (!accountId) return;
            setError(null);
            try {
              await integrations.importDevices.mutateAsync({
                accountId,
                externalIds: [...selectedExternal],
              });
              router.back();
            } catch (caught) {
              setError(messageFor(caught));
            }
          }}
        />
      )}
    </Screen>
  );
}
