import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { motion } from '../theme/tokens';
import { PressableScale } from './PressableScale';

/**
 * Pastille de l'application : un point ambre (la lumière) sous deux arcs sarcelle
 * (le réseau) — la maison qui veille.
 *
 * Entrée, une seule fois à l'affichage : la pastille se pose (ressort critique,
 * 0,94 → 1), puis le point apparaît, puis chaque arc, à 90 ms d'écart. L'ordre
 * raconte le produit : l'appareil d'abord, la connexion ensuite. Rien ne boucle —
 * le seul mouvement continu de l'app reste le BreathingRing.
 *
 * Un appui fait réagir la pastille comme n'importe quel bouton (PressableScale).
 * « Réduire les animations » : tout apparaît en fondu, sans déplacement.
 */
export function BrandMark({ size = 88 }: { size?: number }) {
  const t = useTheme();
  const reduce = useReducedMotion();

  const tile = useSharedValue(reduce ? 1 : 0);
  const dot = useSharedValue(0);
  const arc1 = useSharedValue(0);
  const arc2 = useSharedValue(0);

  useEffect(() => {
    const fade = { duration: motion.transition + 60 };
    tile.value = reduce ? withTiming(1, fade) : withSpring(1, { duration: 500, dampingRatio: 1 });
    dot.value = withDelay(reduce ? 0 : 160, withTiming(1, fade));
    arc1.value = withDelay(reduce ? 0 : 250, withTiming(1, fade));
    arc2.value = withDelay(reduce ? 0 : 340, withTiming(1, fade));
  }, [reduce, tile, dot, arc1, arc2]);

  const tileStyle = useAnimatedStyle(() => ({
    opacity: tile.value,
    transform: reduce ? [] : [{ scale: 0.94 + tile.value * 0.06 }],
  }));
  const layer = (v: typeof dot) =>
    useAnimatedStyle(() => ({
      opacity: v.value,
      transform: reduce ? [] : [{ translateY: (1 - v.value) * 4 }],
    }));
  const dotStyle = layer(dot);
  const arc1Style = layer(arc1);
  const arc2Style = layer(arc2);

  const fill = { position: 'absolute', left: 0, top: 0, width: size, height: size } as const;
  const common = { width: size, height: size, viewBox: '0 0 88 88' } as const;
  const stroke = { stroke: t.network, strokeWidth: 4.5, strokeLinecap: 'round', fill: 'none' } as const;

  return (
    <PressableScale accessibilityRole="image" accessibilityLabel="Veille active" scaleTo={0.94}>
      <Animated.View
        style={[
          {
            width: size,
            height: size,
            borderRadius: size * 0.225,
            borderCurve: 'continuous',
            backgroundColor: t.surfaceRaised,
            borderWidth: 1,
            borderColor: t.lineStrong,
          },
          tileStyle,
        ]}
      >
        <View style={fill}>
          <Animated.View style={[fill, arc2Style]}>
            <Svg {...common}>
              <Path d="M 22 40 A 31 31 0 0 1 66 40" {...stroke} strokeOpacity={0.45} />
            </Svg>
          </Animated.View>
          <Animated.View style={[fill, arc1Style]}>
            <Svg {...common}>
              <Path d="M 31 46 A 18 18 0 0 1 57 46" {...stroke} />
            </Svg>
          </Animated.View>
          <Animated.View style={[fill, dotStyle]}>
            <Svg {...common}>
              <Circle cx={44} cy={58} r={6.5} fill={t.energy} />
            </Svg>
          </Animated.View>
        </View>
      </Animated.View>
    </PressableScale>
  );
}
