import { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Cloud } from 'lucide-react-native';
import type { DeviceKind, RoomIcon } from '@domotique/contract';
import { Button, Card, DeviceAvatar, StatusChip, Txt } from '../components';
import { messageFor } from './shared';
import { deviceIcons, renderIcon, roomIcons } from '../lib/icons';
import { useTheme } from '../theme/ThemeProvider';
import { font, fontSize, iconStroke, radius, space } from '../theme/tokens';
import { useHome } from '../api/HomeProvider';
import {
  useDeviceMutations,
  useDiscoveredDevices,
  usePairing,
  type ThirdPartyProviderName,
} from '../api/hooks';

/**
 * Étapes de « Ajouter un appareil » (`app/device-add.tsx`).
 *
 * Composants de module : déclarés dans l'écran, ils étaient recréés à chaque
 * rendu et React les remontait — le nom en cours de saisie dans NamingStep
 * repartait à zéro au moindre événement temps réel ou tic du décompte.
 */

export function NamingStep({
  discovered: found,
  rooms: roomList,
  devices,
  unitId,
  onCancel,
  onDone,
  onError,
}: {
  discovered: { externalId: string; suggestedName: string; kind: string };
  rooms: { id: string; name: string; icon: string }[];
  /** Appareils du foyer, pour retrouver celui que le connecteur vient de créer. */
  devices: { id: string; source: { external_id?: string | null } }[];
  /** Boîtier dont la fenêtre d'association est ouverte, à refermer à la fin. */
  unitId?: string;
  onCancel: () => void;
  onDone: () => void;
  onError: (message: string) => void;
}) {
  const t = useTheme();
  const { home } = useHome();
  const deviceMutations = useDeviceMutations(home?.id);
  const pairing = usePairing();
  const [name, setName] = useState(found.suggestedName);
  const [roomId, setRoomId] = useState<string | null>(roomList[0]?.id ?? null);

  // L'appareil a été créé côté serveur par le connecteur ; on le retrouve par
  // son identifiant externe pour le nommer et le ranger.
  const created = useMemo(
    () => devices.find((d) => d.source.external_id === found.externalId),
    [devices, found.externalId],
  );

  return (
    <View style={{ gap: space.md }}>
      <Card style={{ gap: space.md, alignItems: 'center' }}>
        <DeviceAvatar
          icon={deviceIcons[(found.kind as DeviceKind) in deviceIcons ? (found.kind as 'plug') : 'plug']}
          size={64}
          active
        />
        <Txt variant="card">Appareil détecté</Txt>
        <StatusChip label={found.externalId} tone="online" dot={false} />
      </Card>

      <Card style={{ gap: space.md }}>
        <Txt variant="micro" tone="secondary">
          Nom
        </Txt>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Nom de l’appareil"
        accessibilityLabel="Nom de l’appareil"
          placeholderTextColor={t.textMuted}
          style={{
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
          }}
        />

        <Txt variant="micro" tone="secondary">
          Pièce
        </Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {roomList.map((room) => {
            const active = roomId === room.id;
            return (
              <Pressable
                key={room.id}
                onPress={() => setRoomId(room.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.sm - 2,
                  height: 40,
                  paddingHorizontal: space.md - 4,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  borderColor: active ? t.energyRing : t.lineStrong,
                  backgroundColor: active ? t.energySoft : 'transparent',
                }}
              >
                {renderIcon(
                  roomIcons[(room.icon as RoomIcon) ?? 'autre'] ?? roomIcons.autre,
                  16,
                  active ? t.energy : t.textSecondary,
                )}
                <Txt variant="micro" tone={active ? 'energy' : 'secondary'}>
                  {room.name}
                </Txt>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <View style={{ gap: space.sm }}>
        <Button
          label="Ajouter l’appareil"
          full
          disabled={!created || name.trim().length === 0}
          loading={deviceMutations.update.isPending}
          onPress={async () => {
            if (!created) return;
            try {
              await deviceMutations.update.mutateAsync({
                id: created.id,
                name: name.trim(),
                room_id: roomId,
              });
              if (unitId) await pairing.stop.mutateAsync(unitId).catch(() => {});
              onDone();
            } catch (caught) {
              onError(messageFor(caught));
            }
          }}
        />
        {!created && (
          <Txt variant="caption" tone="secondary">
            L’appareil se déclare encore auprès du boîtier — patientez quelques secondes.
          </Txt>
        )}
        <Button label="Annuler" variant="ghost" onPress={onCancel} full />
      </View>
    </View>
  );
}

export function CloudStep(props: {
  accountId: string | null;
  accounts: { id: string; provider: string; account_label: string; device_count: number }[];
  onLink: (provider: ThirdPartyProviderName) => void;
  onPick: (id: string) => void;
  selected: Set<string>;
  onToggle: (externalId: string) => void;
  importing: boolean;
  onImport: () => void;
}) {
  const t = useTheme();
  const discoveredDevices = useDiscoveredDevices(props.accountId ?? undefined);

  if (!props.accountId) {
    return (
      <View style={{ gap: space.md }}>
        {props.accounts.length > 0 && (
          <View style={{ gap: space.sm }}>
            <Txt variant="card">Comptes déjà reliés</Txt>
            {props.accounts.map((account) => (
              <Card
                key={account.id}
                onPress={() => props.onPick(account.id)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
              >
                <View style={{ flex: 1 }}>
                  <Txt variant="bodyStrong">{account.account_label}</Txt>
                  <Txt variant="dataMicro" tone="secondary">
                    {account.provider} · {account.device_count} appareil
                    {account.device_count > 1 ? 's' : ''}
                  </Txt>
                </View>
                <Txt variant="micro" tone="energy">
                  Importer
                </Txt>
              </Card>
            ))}
          </View>
        )}

        <View style={{ gap: space.sm }}>
          <Txt variant="card">Relier un compte</Txt>
          {(['tuya', 'hue', 'tapo'] as const).map((provider) => (
            <SourceCard
              key={provider}
              icon={<Cloud size={22} color={t.network} strokeWidth={iconStroke} />}
              title={providerLabel(provider)}
              description={
                provider === 'tuya'
                  ? 'Appairez d’abord vos appareils dans l’app Smart Life, puis touchez ici'
                  : 'Se connecter et importer les appareils du compte'
              }
              onPress={() => props.onLink(provider)}
            />
          ))}

          <Card style={{ gap: space.sm }}>
            <Txt variant="micro" tone="secondary">
              Appareils Tuya, Smart Life, LSC…
            </Txt>
            <Txt variant="caption" tone="secondary">
              Ces appareils s’appairent dans l’application de leur fabricant, sur votre réseau
              Wi-Fi 2,4 GHz. Une fois appairés, ils apparaissent ici et tout se pilote depuis
              cette application.
            </Txt>
          </Card>
        </View>
      </View>
    );
  }

  const items = discoveredDevices.data ?? [];
  return (
    <View style={{ gap: space.md }}>
      <Txt variant="card">Appareils du compte</Txt>
      {discoveredDevices.isLoading ? (
        <Card>
          <Txt variant="caption" tone="secondary">
            Lecture du compte en cours…
          </Txt>
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <Txt variant="caption" tone="secondary">
            Aucun appareil sur ce compte.
          </Txt>
        </Card>
      ) : (
        <Card style={{ gap: space.md }}>
          {items.map((device) => {
            const active = props.selected.has(device.external_id);
            const disabled = device.imported || !device.supported;
            return (
              <Pressable
                key={device.external_id}
                disabled={disabled}
                onPress={() => props.onToggle(device.external_id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active, disabled }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.sm + 2,
                  minHeight: 44,
                  opacity: disabled ? 0.5 : 1,
                }}
              >
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 7,
                    borderWidth: 1.5,
                    borderColor: active ? t.energy : t.lineStrong,
                    backgroundColor: active ? t.energy : 'transparent',
                  }}
                />
                <View style={{ flex: 1 }}>
                  <Txt variant="body" numberOfLines={1}>
                    {device.name}
                  </Txt>
                  {/* Un appareil non pris en charge reste visible, grisé :
                      le faire disparaître laisserait l'utilisateur le chercher. */}
                  {(device.imported || !device.supported) && (
                    <Txt variant="dataMicro" tone="muted">
                      {device.imported ? 'déjà importé' : 'aucune capacité prise en charge'}
                    </Txt>
                  )}
                </View>
              </Pressable>
            );
          })}
        </Card>
      )}

      <Button
        label={`Importer ${props.selected.size} appareil${props.selected.size > 1 ? 's' : ''}`}
        full
        disabled={props.selected.size === 0}
        loading={props.importing}
        onPress={props.onImport}
      />
    </View>
  );
}

export function SourceCard({
  icon,
  title,
  description,
  onPress,
  disabled,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Card
      onPress={disabled ? undefined : onPress}
      accessibilityLabel={title}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {icon}
      <View style={{ flex: 1 }}>
        <Txt variant="bodyStrong">{title}</Txt>
        <Txt variant="caption" tone="secondary">
          {description}
        </Txt>
      </View>
    </Card>
  );
}

function providerLabel(provider: string): string {
  const labels: Record<string, string> = { tuya: 'Tuya / Smart Life', hue: 'Philips Hue', tapo: 'TP-Link Tapo' };
  return labels[provider] ?? provider;
}
