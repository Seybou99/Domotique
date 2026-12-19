import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { useTheme } from '../theme/ThemeProvider';
import { motion } from '../theme/tokens';

/**
 * Radar de recherche : cercles fixes, et une aiguille qui fait un tour complet
 * en boucle, suivie d'une traînée qui s'estompe.
 *
 * Seule la couche de l'aiguille tourne (`transform: rotate`, sur le fil de
 * l'interface) ; le fond ne bouge pas. Rotation `linear` : un mouvement
 * constant ne doit ni accélérer ni ralentir.
 *
 * À n'afficher que pendant une recherche active : le démontage arrête la boucle.
 * Si « réduire les animations » est actif, l'aiguille reste fixe — la
 * libellé « Recherche en cours » porte l'information.
 */
export function RadarSweep({ size = 160 }: { size?: number }) {
  const t = useTheme();
  const reduceMotion = useReducedMotion();
  const angle = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) return;
    angle.value = 0;
    angle.value = withRepeat(
      withTiming(360, { duration: motion.radarDuration, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(angle);
  }, [reduceMotion, angle]);

  const sweepStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${angle.value}deg` }],
  }));

  const c = size / 2;
  const r = c - 2;

  // Traînée : tranches de 10° derrière l'aiguille, de plus en plus transparentes.
  const SLICES = 7;
  const STEP = 10;
  const point = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${c + r * Math.cos(rad)} ${c + r * Math.sin(rad)}`;
  };
  const trail = Array.from({ length: SLICES }, (_, i) => {
    const from = -(i + 1) * STEP;
    const to = -i * STEP;
    return {
      d: `M ${c} ${c} L ${point(from)} A ${r} ${r} 0 0 1 ${point(to)} Z`,
      opacity: 0.32 * (1 - i / SLICES),
    };
  });

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={c} cy={c} r={r} stroke={t.lineStrong} strokeWidth={1.5} fill="none" />
        <Circle cx={c} cy={c} r={r * 0.66} stroke={t.line} strokeWidth={1} fill="none" />
        <Circle cx={c} cy={c} r={r * 0.33} stroke={t.line} strokeWidth={1} fill="none" />
        <Line x1={c} y1={c - r} x2={c} y2={c + r} stroke={t.line} strokeWidth={1} />
        <Line x1={c - r} y1={c} x2={c + r} y2={c} stroke={t.line} strokeWidth={1} />
        <Circle cx={c} cy={c} r={3} fill={t.network} />
      </Svg>

      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', width: size, height: size }, sweepStyle]}
      >
        <Svg width={size} height={size}>
          {trail.map((s, i) => (
            <Path key={i} d={s.d} fill={t.network} fillOpacity={s.opacity} />
          ))}
          <Line
            x1={c}
            y1={c}
            x2={c}
            y2={c - r}
            stroke={t.network}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}
