import { useEffect, useState } from 'react';
import { Linking, Pressable, TextInput, View } from 'react-native';
import { AlertTriangle, Check, Eye, EyeOff, Wifi } from 'lucide-react-native';
import { Button, Card, DeviceAvatar, RadarSweep, StatusChip, Txt } from '../components';
import { deviceIcons } from '../lib/icons';
import { useTheme } from '../theme/ThemeProvider';
import { font, fontSize, iconStroke, radius, space } from '../theme/tokens';
import type { DiscoveredDevice } from '../../modules/tuya-pairing';

/**
 * Les six étapes de l'appairage Wi-Fi (`app/device-pair-wifi.tsx`).
 *
 * Composants de module, et non fonctions internes de l'écran : déclarés dans le
 * composant, ils seraient recréés à chaque rendu et React démonterait leur
 * sous-arbre — un champ de saisie perdrait le focus à chaque frappe.
 */

export type Prefill = 'none' | 'remembered' | 'detected';

// ───────────────────────────────────────────────────────────── étape 1 : préparer

export function PrepareStep({ onSearch, disabled }: { onSearch: () => void; disabled?: boolean }) {
  const t = useTheme();

  return (
    <View style={{ gap: space.md }}>
      <Card style={{ gap: space.md, alignItems: 'center', paddingVertical: space.xl }}>
        <DeviceAvatar icon={deviceIcons.plug} size={72} tone="network" />
        <Txt variant="card">Préparez l’appareil</Txt>
        <Txt variant="caption" tone="secondary" style={{ textAlign: 'center' }}>
          Deux gestes, puis l’application le trouvera toute seule.
        </Txt>
      </Card>

      <Card style={{ gap: space.md }}>
        <Instruction index={1} text="Branchez l’appareil et attendez qu’il s’allume." />
        <Instruction
          index={2}
          text="Maintenez son bouton environ 5 secondes, jusqu’à ce que le voyant clignote rapidement."
        />
      </Card>

      {/* Le 2,4 GHz est la première cause d'échec, et elle est invisible :
          le téléphone marche très bien en 5 GHz, l'appareil n'y arrive pas. */}
      <Card tint="network" style={{ flexDirection: 'row', gap: space.md }}>
        <Wifi size={20} color={t.network} strokeWidth={iconStroke} />
        <View style={{ flex: 1, gap: space.xs }}>
          <Txt variant="bodyStrong">Réseau 2,4 GHz obligatoire</Txt>
          <Txt variant="caption" tone="secondary">
            Ces appareils ne captent pas le 5 GHz. Si votre box diffuse deux réseaux, choisissez
            celui en 2,4 GHz — souvent le même nom, sans le suffixe « 5G ».
          </Txt>
        </View>
      </Card>

      <Card style={{ flexDirection: 'row', gap: space.md }}>
        <AlertTriangle size={20} color={t.textSecondary} strokeWidth={iconStroke} />
        <Txt variant="caption" tone="secondary" style={{ flex: 1 }}>
          Le Bluetooth doit être activé : c’est par lui que l’appareil se signale, avant même d’avoir
          un réseau.
        </Txt>
      </Card>

      <Button label="Rechercher les appareils" full disabled={disabled} onPress={onSearch} />
    </View>
  );
}

// ──────────────────────────────────────────────────────────── étape 2 : recherche

export function ScanningStep({
  devices,
  onPick,
  onRestart,
}: {
  devices: DiscoveredDevice[];
  onPick: (device: DiscoveredDevice) => void;
  onRestart: () => void;
}) {
  return (
    <View style={{ gap: space.md }}>
      <Card style={{ gap: space.md, alignItems: 'center', paddingVertical: space.xl }}>
        <RadarSweep size={160} />
        <Txt variant="card">Recherche en cours</Txt>
        <Txt variant="caption" tone="secondary" style={{ textAlign: 'center' }}>
          Restez près de l’appareil. Il apparaîtra dès qu’il se sera signalé.
        </Txt>
      </Card>

      {devices.length === 0 ? (
        <Card style={{ gap: space.sm }}>
          <Txt variant="caption" tone="secondary">
            Aucun appareil pour l’instant. Vérifiez que le voyant clignote rapidement — sans quoi
            l’appareil n’émet rien. Au besoin, refaites la manipulation du bouton.
          </Txt>
          <Button label="Relancer la recherche" variant="secondary" full onPress={onRestart} />
        </Card>
      ) : (
        <View style={{ gap: space.sm }}>
          <Txt variant="card">
            {devices.length} appareil{devices.length > 1 ? 's' : ''} trouvé
            {devices.length > 1 ? 's' : ''}
          </Txt>
          {devices.map((device) => (
            <Card
              key={device.uuid}
              onPress={() => onPick(device)}
              accessibilityLabel={`Appairer l’appareil ${device.mac}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
            >
              <DeviceAvatar icon={deviceIcons.plug} size={44} active tone="network" />
              <View style={{ flex: 1 }}>
                <Txt variant="bodyStrong">Appareil à appairer</Txt>
                <Txt variant="dataMicro" tone="secondary" numberOfLines={1}>
                  {device.mac || device.uuid}
                </Txt>
              </View>
              <Txt variant="micro" tone="energy">
                Choisir
              </Txt>
            </Card>
          ))}
        </View>
      )}
    </View>
  );
}

// ─────────────────────────────────────────────────────────────── étape 3 : réseau

export function NetworkStep({
  device,
  ssid,
  password,
  revealed,
  prefill,
  nearby,
  busy,
  onSsid,
  onPassword,
  onReveal,
  onLaunch,
}: {
  device: DiscoveredDevice;
  ssid: string;
  password: string;
  revealed: boolean;
  prefill: Prefill;
  nearby: string[];
  busy: boolean;
  onSsid: (value: string) => void;
  onPassword: (value: string) => void;
  onReveal: () => void;
  onLaunch: () => void;
}) {
  const t = useTheme();
  const field = fieldStyle(t);

  return (
    <View style={{ gap: space.md }}>
      <Card style={{ gap: space.sm }}>
        <Txt variant="card">Votre réseau Wi-Fi</Txt>
        <Txt variant="caption" tone="secondary">
          L’appareil a besoin de ces identifiants pour rejoindre votre réseau. Ils lui sont transmis
          par Bluetooth, sans passer par nos serveurs.
        </Txt>
        {!device.supports5G && (
          <Txt variant="micro" tone="network">
            Cet appareil ne capte que le 2,4 GHz.
          </Txt>
        )}
      </Card>

      {/* Les réseaux que l'appareil capte lui-même : un choix dans cette liste ne
          peut pas être une faute de frappe, ni un réseau hors de portée. */}
      {nearby.length > 0 && (
        <Card style={{ gap: space.sm }}>
          <Txt variant="micro" tone="secondary">
            Réseaux vus par l’appareil
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {nearby.map((name) => {
              const active = ssid === name;
              return (
                <Pressable
                  key={name}
                  onPress={() => onSsid(name)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={{
                    height: 36,
                    paddingHorizontal: space.md - 4,
                    borderRadius: radius.pill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: active ? t.energyRing : t.lineStrong,
                    backgroundColor: active ? t.energySoft : 'transparent',
                  }}
                >
                  <Txt variant="micro" tone={active ? 'energy' : 'secondary'}>
                    {name}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        </Card>
      )}

      <Card style={{ gap: space.md }}>
        <View style={{ gap: space.sm }}>
          <Txt variant="micro" tone="secondary">
            Nom du réseau
          </Txt>
          <TextInput
            value={ssid}
            onChangeText={onSsid}
            placeholder="Le nom exact, majuscules comprises"
            placeholderTextColor={t.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Nom du réseau Wi-Fi"
            style={field}
          />
          {prefill === 'detected' && (
            <Txt variant="micro" tone="network">
              Réseau détecté — vérifiez qu’il s’agit bien du 2,4 GHz
            </Txt>
          )}
        </View>

        <View style={{ gap: space.sm }}>
          <Txt variant="micro" tone="secondary">
            Mot de passe
          </Txt>
          <View style={{ justifyContent: 'center' }}>
            <TextInput
              value={password}
              onChangeText={onPassword}
              placeholder="Mot de passe du réseau"
              placeholderTextColor={t.textMuted}
              secureTextEntry={!revealed}
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Mot de passe du réseau Wi-Fi"
              style={[field, { paddingRight: space.xxl }]}
            />
            {/* Révélation plutôt que double saisie : une faute de frappe ici
                ne se voit qu'après deux minutes d'attente et un échec muet. */}
            <Pressable
              onPress={onReveal}
              accessibilityRole="button"
              accessibilityLabel={revealed ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
              hitSlop={12}
              style={{ position: 'absolute', right: space.md }}
            >
              {revealed ? (
                <EyeOff size={20} color={t.textSecondary} strokeWidth={iconStroke} />
              ) : (
                <Eye size={20} color={t.textSecondary} strokeWidth={iconStroke} />
              )}
            </Pressable>
          </View>
        </View>

        {/* Dire d'où viennent ces valeurs : un mot de passe déjà rempli sans
            explication laisse croire à une saisie précédente non effacée. */}
        {prefill === 'remembered' && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Check size={16} color={t.success} strokeWidth={2} />
            <Txt variant="micro" tone="secondary" style={{ flex: 1 }}>
              Réseau du dernier appairage réussi — modifiez-le si besoin.
            </Txt>
          </View>
        )}
      </Card>

      <Button
        label="Lancer l’appairage"
        full
        loading={busy}
        disabled={ssid.trim().length === 0}
        onPress={onLaunch}
      />
    </View>
  );
}

// ──────────────────────────────────────────────────────────── étape 4 : appairage

export function PairingStep({ progress }: { progress: 'connecting' | 'binding' }) {
  // Un décompte plutôt qu'une attente muette : sans lui, une association qui
  // traîne ne se distingue pas d'une application figée.
  const [remaining, setRemaining] = useState(135);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setTimeout(() => setRemaining((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);

  return (
    <View style={{ gap: space.md }}>
      <Card style={{ gap: space.md, alignItems: 'center', paddingVertical: space.xl }}>
        <DeviceAvatar icon={deviceIcons.plug} size={72} active tone="network" />
        <Txt variant="card">Appairage en cours</Txt>
        <Txt variant="section" tone={remaining > 20 ? 'network' : 'danger'} tight>
          {remaining} s
        </Txt>
      </Card>

      {/* Deux étapes nommées plutôt qu'une attente muette : quand ça échoue,
          savoir laquelle des deux a bloqué oriente la correction. */}
      <Card style={{ gap: space.md }}>
        <Phase
          label="L’appareil rejoint votre Wi-Fi"
          done={progress === 'binding'}
          active={progress === 'connecting'}
        />
        <Phase label="L’appareil s’associe à votre foyer" active={progress === 'binding'} />
      </Card>

      <Txt variant="caption" tone="muted" style={{ textAlign: 'center' }}>
        Laissez l’application ouverte et restez près de l’appareil.
      </Txt>
    </View>
  );
}

// ───────────────────────────────────────────────────────────── étape 5 : trouvé

export function FoundStep({
  device,
  importing,
  error,
  onAdd,
}: {
  device: { deviceId: string; name: string };
  importing: boolean;
  error: string | null;
  onAdd: () => void;
}) {
  return (
    <View style={{ gap: space.md }}>
      <Card style={{ gap: space.md, alignItems: 'center', paddingVertical: space.xl }}>
        <DeviceAvatar icon={deviceIcons.plug} size={72} active />
        <Txt variant="card">Appareil appairé</Txt>
        <Txt variant="body" tone="secondary" style={{ textAlign: 'center' }}>
          {device.name || 'Appareil sans nom'}
        </Txt>
        <StatusChip label={device.deviceId} tone="online" dot={false} />
      </Card>

      {error && (
        <Card tint="danger" style={{ gap: space.sm }}>
          <Txt variant="caption">{error}</Txt>
        </Card>
      )}

      <Card style={{ gap: space.sm }}>
        <Txt variant="caption" tone="secondary">
          Il reste à le faire entrer dans votre foyer : c’est ce qui le rendra pilotable par vos
          scénarios, et par les autres membres du foyer même téléphone éteint. Vous pourrez le
          renommer et le ranger dans une pièce ensuite.
        </Txt>
      </Card>

      <Button
        label={error ? 'Réessayer' : 'Ajouter à mon foyer'}
        full
        loading={importing}
        onPress={onAdd}
      />
    </View>
  );
}

// ───────────────────────────────────────────────────────────── étape 6 : échec

export function FailedStep({
  message,
  openSettings,
  onRetry,
  onGiveUp,
}: {
  message: string;
  openSettings?: boolean;
  onRetry: () => void;
  onGiveUp: () => void;
}) {
  return (
    <View style={{ gap: space.md }}>
      <Card tint="danger" style={{ gap: space.sm }}>
        <Txt variant="bodyStrong">L’appairage n’a pas abouti</Txt>
        <Txt variant="caption" tone="secondary">
          {message}
        </Txt>
      </Card>

      {/* Les causes, par fréquence réelle. Un message d'erreur seul renvoie
          l'utilisateur à lui-même : ces quatre points couvrent l'essentiel. */}
      <Card style={{ gap: space.md }}>
        <Txt variant="bodyStrong">Ce qu’il faut vérifier</Txt>
        <Instruction index={1} text="Le réseau choisi est bien en 2,4 GHz, pas en 5 GHz." />
        <Instruction index={2} text="Le mot de passe du Wi-Fi est exact — casse comprise." />
        <Instruction index={3} text="Le Bluetooth du téléphone est actif, et l’appareil est proche." />
        <Instruction index={4} text="Le voyant clignotait rapidement au moment du lancement." />
      </Card>

      <View style={{ gap: space.sm }}>
        {openSettings && (
          <Button label="Ouvrir les Réglages" full onPress={() => void Linking.openSettings()} />
        )}
        <Button
          label="Recommencer"
          full
          variant={openSettings ? 'secondary' : 'primary'}
          onPress={onRetry}
        />
        <Button label="Abandonner" variant="ghost" full onPress={onGiveUp} />
      </View>
    </View>
  );
}

// ────────────────────────────────────────────────────────────────── fragments

function Instruction({ index, text }: { index: number; text: string }) {
  const t = useTheme();

  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: radius.pill,
          backgroundColor: t.surfaceSunken,
          borderWidth: 1,
          borderColor: t.lineStrong,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Txt variant="micro" tone="secondary">
          {index}
        </Txt>
      </View>
      <Txt variant="caption" tone="secondary" style={{ flex: 1 }}>
        {text}
      </Txt>
    </View>
  );
}

/** Étape d'appairage : faite, en cours, ou à venir — jamais par la seule couleur. */
function Phase({ label, done, active }: { label: string; done?: boolean; active?: boolean }) {
  const t = useTheme();

  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: radius.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: done ? t.networkSoft : 'transparent',
          borderWidth: 1,
          borderColor: done || active ? t.networkRing : t.lineStrong,
        }}
      >
        {done && <Check size={14} color={t.network} strokeWidth={2} />}
      </View>
      <Txt variant="caption" tone={done || active ? 'primary' : 'muted'} style={{ flex: 1 }}>
        {label}
      </Txt>
      {active && (
        <Txt variant="micro" tone="network">
          en cours
        </Txt>
      )}
    </View>
  );
}

function fieldStyle(t: ReturnType<typeof useTheme>) {
  return {
    height: 52,
    borderRadius: radius.control,
    borderCurve: 'continuous',
    backgroundColor: t.surfaceSunken,
    borderWidth: 1,
    borderColor: t.lineStrong,
    paddingHorizontal: space.md,
    color: t.text,
    ...font.body.regular,
    fontSize: fontSize.body,
  } as const;
}
