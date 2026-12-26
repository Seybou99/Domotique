import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { Card, ScreenHeader, Txt } from '../src/components';
import { Screen, messageFor } from '../src/screens/shared';
import { space } from '../src/theme/tokens';
import { useHome } from '../src/api/HomeProvider';
import { useDeviceMutations, useHomeState, useIntegrations } from '../src/api/hooks';
import { useTuyaPairing } from '../src/api/useTuyaPairing';
import {
  FailedStep,
  FoundStep,
  NetworkStep,
  PairingStep,
  PrepareStep,
  ScanningStep,
  type Prefill,
} from '../src/screens/PairWifiSteps';
import type { DiscoveredDevice } from '../modules/tuya-pairing';

/**
 * Appairage d'un appareil connecté, depuis l'application.
 *
 * **On cherche d'abord, on saisit ensuite.** Les appareils récents s'annoncent en
 * Bluetooth tant qu'ils ne sont pas appairés : les découvrir avant toute saisie
 * évite de taper un réseau à l'aveugle sans savoir si quelqu'un écoute en face.
 * C'est ce que fait l'application du fabricant, et la raison pour laquelle elle
 * aboutit là où une saisie préalable échouait sans rien expliquer.
 *
 * Le réseau est demandé une fois l'appareil choisi, et l'appareil lui-même dit
 * quels réseaux il capte : la liste ne contient donc que des choix qui peuvent
 * marcher — un appareil qui ne voit pas le 5 GHz ne le proposera pas.
 *
 * **Les étapes sont des composants de module**, et non des fonctions internes.
 * Déclarées dans le composant, elles seraient recréées à chaque rendu : React y
 * verrait un nouveau type, démonterait le sous-arbre et le remonterait. Un champ
 * de saisie perdrait le focus à chaque caractère.
 */
type Step = 'prepare' | 'network';

const IMPORT_ATTEMPTS = 6;
const IMPORT_RETRY_MS = 3_000;

/** D'où vient une valeur préremplie — le dire évite de la prendre pour une saisie oubliée. */

export default function DevicePairWifi() {
  const router = useRouter();
  const { home } = useHome();
  const integrations = useIntegrations(home?.id);
  const pairing = useTuyaPairing();
  const rooms = useHomeState(home?.id).data?.rooms ?? [];
  const devicesApi = useDeviceMutations(home?.id);
  // Retenu si le nommage échoue après un import réussi : réimporter ne rendrait rien.
  const importedId = useRef<string | null>(null);

  const [step, setStep] = useState<Step>('prepare');
  const [selected, setSelected] = useState<DiscoveredDevice | null>(null);
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [prefill, setPrefill] = useState<Prefill>('none');
  const [nearby, setNearby] = useState<string[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // Lue dans une promesse résolue plus tard : la valeur capturée par la fermeture
  // serait celle du rendu qui a lancé la détection.
  const ssidRef = useRef('');
  ssidRef.current = ssid;

  // Capturé dans une constante : le narrowing d'une propriété d'objet ne survit
  // pas à une fermeture, et les gestionnaires ci-dessous en ont besoin.
  const state = pairing.state;

  /**
   * Préremplissage du réseau, à l'entrée de l'étape — pas au montage de l'écran :
   * la demande d'autorisation de localisation qu'il peut déclencher n'a de sens
   * qu'en regard d'un champ « nom du réseau ».
   *
   * Le réseau retenu d'un appairage précédent passe avant celui que détecte le
   * système : lui seul porte le mot de passe, et il a déjà fait ses preuves.
   */
  useEffect(() => {
    if (step !== 'network' || !selected) return;
    let cancelled = false;

    void (async () => {
      // Ce que l'appareil capte, demandé en premier : la réponse met quelques
      // secondes et la liste guide le choix mieux qu'un champ vide.
      void pairing.networksNearDevice(selected.uuid).then((list) => {
        if (!cancelled) setNearby(list);
      });

      const remembered = await pairing.rememberedNetwork();
      if (cancelled || ssidRef.current.length > 0) return;
      if (remembered) {
        setSsid(remembered.ssid);
        setPassword(remembered.password);
        setPrefill('remembered');
        return;
      }

      const found = await pairing.detectSsid();
      if (cancelled || !found || ssidRef.current.length > 0) return;
      setSsid(found);
      setPrefill('detected');
    })();

    return () => {
      cancelled = true;
    };
  }, [step, selected, pairing.detectSsid, pairing.rememberedNetwork, pairing.networksNearDevice]);

  /**
   * L'appareil appairé appartient au compte technique, dans le projet cloud du
   * fournisseur. L'import le fait entrer dans le foyer côté serveur — c'est lui
   * qui le rendra pilotable, le SDK ne servant qu'à l'appairage.
   *
   * Le fournisseur met quelques secondes à publier un appareil tout juste
   * appairé : on réessaie seul plutôt que de demander à l'utilisateur de le faire.
   */
  async function addToHome(deviceId: string, name: string, roomId: string | null) {
    setImportError(null);
    setImporting(true);
    try {
      if (!importedId.current) {
        const { account } = await integrations.linkConsole.mutateAsync('tuya');
        for (let attempt = 0; attempt < IMPORT_ATTEMPTS && !importedId.current; attempt += 1) {
          if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, IMPORT_RETRY_MS));
          const { devices } = await integrations.importDevices.mutateAsync({
            accountId: account.id,
            externalIds: [deviceId],
          });
          importedId.current = devices[0]?.id ?? null;
        }
      }
      if (!importedId.current) {
        setImportError(
          'L’appareil est appairé mais le fabricant ne le publie pas encore. Réessayez dans une minute.',
        );
        return;
      }
      await devicesApi.update.mutateAsync({ id: importedId.current, name, room_id: roomId });
      router.replace('/(tabs)');
    } catch (caught) {
      setImportError(messageFor(caught));
    } finally {
      setImporting(false);
    }
  }

  function back() {
    if (state.step === 'failed' || state.step === 'found' || state.step === 'pairing') {
      pairing.reset();
      setStep('prepare');
      setSelected(null);
      return;
    }
    if (step === 'network') {
      setStep('prepare');
      setSelected(null);
      pairing.reset();
      return;
    }
    if (state.step === 'scanning') {
      pairing.reset();
      return;
    }
    router.back();
  }

  return (
    <Screen>
      <ScreenHeader title="Nouvel appareil Wi-Fi" onBack={back} />

      {!pairing.isAvailable && (
        <Card tint="danger" style={{ gap: space.sm }}>
          <Txt variant="bodyStrong">Appairage indisponible</Txt>
          <Txt variant="caption" tone="secondary">
            Cette fonction demande un build de développement — elle n’existe pas dans Expo Go. Vous
            pouvez toujours appairer l’appareil dans l’application de son fabricant, puis l’importer
            depuis « Appareil déjà installé ».
          </Txt>
        </Card>
      )}

      {state.step === 'idle' && step === 'prepare' && (
        <PrepareStep onSearch={() => void pairing.scan()} disabled={!pairing.isAvailable} />
      )}

      {state.step === 'scanning' && step === 'prepare' && (
        <ScanningStep
          devices={state.devices}
          onPick={(device) => {
            setSelected(device);
            setStep('network');
          }}
          onRestart={() => void pairing.scan()}
        />
      )}

      {step === 'network' && selected && state.step !== 'pairing' && state.step !== 'found' && state.step !== 'failed' && (
        <NetworkStep
          device={selected}
          ssid={ssid}
          password={password}
          revealed={revealed}
          prefill={prefill}
          nearby={nearby}
          busy={state.step === 'preparing'}
          onSsid={(value) => {
            setSsid(value);
            setPrefill('none');
          }}
          onPassword={(value) => {
            setPassword(value);
            setPrefill('none');
          }}
          onReveal={() => setRevealed((shown) => !shown)}
          onLaunch={() => void pairing.pair(selected, ssid.trim(), password)}
        />
      )}

      {state.step === 'pairing' && <PairingStep progress={state.progress} />}

      {state.step === 'found' && (
        <FoundStep
          device={state.device}
          importing={importing}
          error={importError}
          rooms={rooms}
          onAdd={(name, roomId) => void addToHome(state.device.deviceId, name, roomId)}
        />
      )}

      {state.step === 'failed' && (
        <FailedStep
          message={state.message}
          openSettings={state.openSettings}
          onRetry={() => {
            pairing.reset();
            setSelected(null);
            setStep('prepare');
          }}
          onGiveUp={() => router.back()}
        />
      )}
    </Screen>
  );
}
