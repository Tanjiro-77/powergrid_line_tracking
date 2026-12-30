import { Image, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

const APP_LOGO = require('../../assets/icon.png');

interface BrandLogoProps {
  size?: number;
  radius?: number;
  borderColor?: string;
  halo?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * Lightweight reusable GridTrace app logo badge using the optimized
 * `assets/icon.png` (framed cleanly against its native dark navy background).
 */
export function BrandLogo({
  size = 36,
  radius,
  borderColor,
  halo = false,
  style,
}: BrandLogoProps) {
  const corner = radius ?? Math.round(size * 0.28);

  const core = (
    <View
      style={[
        styles.core,
        {
          width: size,
          height: size,
          borderRadius: corner,
          borderColor: borderColor ?? 'rgba(56, 189, 248, 0.35)',
        },
        !halo && style,
      ]}
    >
      <Image source={APP_LOGO} style={styles.img} resizeMode="cover" />
    </View>
  );

  if (!halo) return core;

  return (
    <View
      style={[
        styles.halo,
        {
          width: size + 12,
          height: size + 12,
          borderRadius: corner + 6,
          backgroundColor: 'rgba(2, 132, 199, 0.14)',
          borderColor: borderColor ?? 'rgba(56, 189, 248, 0.32)',
        },
        style,
      ]}
    >
      {core}
    </View>
  );
}

const styles = StyleSheet.create({
  halo: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  core: {
    backgroundColor: '#06182C',
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  img: {
    width: '100%',
    height: '100%',
  },
});
