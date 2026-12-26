import { Pressable, TextInput, View } from 'react-native';
import type { RoomIcon } from '@domotique/contract';
import { Card, Txt } from '../components';
import { renderIcon, roomIcons } from '../lib/icons';
import { useTheme } from '../theme/ThemeProvider';
import { font, fontSize, radius, space } from '../theme/tokens';

export type Room = { id: string; name: string; icon: string };

/** Nom et pièce d'un appareil qu'on vient d'ajouter. */
export function NameAndRoom({
  name,
  onName,
  rooms,
  roomId,
  onRoom,
}: {
  name: string;
  onName: (value: string) => void;
  rooms: Room[];
  roomId: string | null;
  onRoom: (id: string) => void;
}) {
  const t = useTheme();

  return (
    <Card style={{ gap: space.md }}>
      <Txt variant="micro" tone="secondary">
        Nom
      </Txt>
      <TextInput
        value={name}
        onChangeText={onName}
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
        {rooms.map((room) => {
          const active = roomId === room.id;
          return (
            <Pressable
              key={room.id}
              onPress={() => onRoom(room.id)}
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
  );
}
