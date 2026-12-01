import { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import createQrCode from 'qrcode-generator';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';

/** Encode the actual payload locally, with a four-module quiet zone and no obscured modules. */
export function QrMatrixGraphic({ value, size = 160, variant = 'safevault' }: {
  value: string;
  size?: number;
  variant?: 'safevault' | 'scanner';
}) {
  const { colors } = useAppTheme();
  const uri = useMemo(() => {
    if (!value) return null;
    const qr = createQrCode(0, 'H');
    qr.addData(value);
    qr.make();
    return qr.createDataURL(4, 16);
  }, [value]);
  const scanner = variant === 'scanner';

  return (
    <View style={[
      styles.bezel,
      { backgroundColor: colors.surfaceLowest, padding: scanner ? 14 : 8 },
      webGlow('0 12px 32px rgba(0, 0, 0, 0.55)'),
    ]}>
      {scanner ? <>
        <View style={[styles.corner, styles.topLeft, { borderColor: colors.primary }]} />
        <View style={[styles.corner, styles.topRight, { borderColor: colors.primary }]} />
        <View style={[styles.corner, styles.bottomLeft, { borderColor: colors.primary }]} />
        <View style={[styles.corner, styles.bottomRight, { borderColor: colors.primary }]} />
      </> : null}
      {uri ? (
        <Image accessibilityLabel={`QR:${value}`} source={{ uri }}
          style={{ width: size, height: size }} resizeMode="contain" />
      ) : (
        <View style={[styles.placeholder, { width: size, height: size, borderColor: colors.hairlinePrimary }]}>
          <View style={[styles.lockBadge, { backgroundColor: colors.primarySoft }]}>
            <MaterialSymbol name="lock" size={42} color={colors.primary} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bezel: { position: 'relative', alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  placeholder: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 12 },
  lockBadge: { width: 80, height: 80, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', width: 15, height: 15 },
  topLeft: { top: -1, left: -1, borderTopWidth: 2, borderLeftWidth: 2 },
  topRight: { top: -1, right: -1, borderTopWidth: 2, borderRightWidth: 2 },
  bottomLeft: { bottom: -1, left: -1, borderBottomWidth: 2, borderLeftWidth: 2 },
  bottomRight: { bottom: -1, right: -1, borderBottomWidth: 2, borderRightWidth: 2 },
});
