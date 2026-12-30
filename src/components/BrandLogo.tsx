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
  const corner = radius ?? Math.round(size * 0.24);

  const core = (
    <View
      style={[
        styles.core,
        {
          width: size,
          height: size,
          borderRadius: corner,
          borderColor: borderColor ?? 'rgba(255, 255, 255, 0.22)',
          borderTopColor: borderColor ?? 'rgba(255, 255, 255, 0.36)',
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
          width: size + 10,
          height: size + 10,
          borderRadius: corner + 5,
          backgroundColor: 'rgba(10, 132, 255, 0.12)',
          borderColor: borderColor ?? 'rgba(10, 132, 255, 0.28)',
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
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  core: {
    backgroundColor: '#06182C',
    borderWidth: StyleSheet.hairlineWidth,
    borderTopWidth: 1,
    borderCurve: 'continuous',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  img: {
    width: '100%',
    height: '100%',
  },
});
