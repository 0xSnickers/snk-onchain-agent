import { createElement } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useAppTheme } from '@/theme/useAppTheme';

export { QrMatrixGraphic } from './QrMatrixGraphic';

/**
 * 资产英雄卡片霓虹紫色折线趋势图：
 * Web 使用真实 SVG 渐变贝塞尔曲线 + 柔光面积填充 + 脉冲光点（还原 binance_agentic_1 与 image.png）；
 * 原生/Jest 回退为轻量 View 柱条，零额外依赖。
 */
export function SparklineGraphic({
  heights = [28, 34, 24, 42, 38, 56, 52, 68, 64, 84, 96],
}: {
  heights?: number[];
}) {
  const { colors } = useAppTheme();

  if (Platform.OS === 'web') {
    return (
      <View style={styles.svgWrap} accessibilityElementsHidden>
        {createElement(
          'svg',
          {
            viewBox: '0 0 128 46',
            width: 118,
            height: 44,
            fill: 'none',
            style: { overflow: 'visible', display: 'block' },
          },
          createElement(
            'defs',
            null,
            createElement(
              'linearGradient',
              { id: 'snk-hero-stroke', x1: '0', y1: '0', x2: '1', y2: '0' },
              createElement('stop', { offset: '0%', stopColor: '#842bd2' }),
              createElement('stop', { offset: '50%', stopColor: '#b76dff' }),
              createElement('stop', { offset: '100%', stopColor: '#ddb7ff' }),
            ),
            createElement(
              'linearGradient',
              { id: 'snk-hero-area', x1: '0', y1: '0', x2: '0', y2: '1' },
              createElement('stop', { offset: '0%', stopColor: '#b76dff', stopOpacity: '0.32' }),
              createElement('stop', { offset: '100%', stopColor: '#b76dff', stopOpacity: '0' }),
            ),
          ),
          createElement('path', {
            d: 'M 2 36 Q 26 39 46 25 T 88 17 T 122 6 L 122 44 L 2 44 Z',
            fill: 'url(#snk-hero-area)',
          }),
          createElement('path', {
            d: 'M 2 36 Q 26 39 46 25 T 88 17 T 122 6',
            fill: 'none',
            stroke: 'url(#snk-hero-stroke)',
            strokeWidth: '2.6',
            strokeLinecap: 'round',
          }),
          createElement('circle', { cx: '122', cy: '6', r: '6', fill: 'rgba(221, 183, 255, 0.25)' }),
          createElement('circle', { cx: '122', cy: '6', r: '3.2', fill: '#f0dbff' }),
        )}
      </View>
    );
  }

  return (
    <View style={styles.sparkRow} accessibilityElementsHidden>
      {heights.map((pct, index) => {
        const isLast = index === heights.length - 1;
        return (
          <View
            key={`${index}-${pct}`}
            style={[
              styles.sparkBar,
              {
                height: Math.max(6, Math.round((pct / 100) * 34)),
                backgroundColor: isLast ? colors.primary : colors.primaryContainer,
                opacity: 0.35 + (index / heights.length) * 0.65,
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  svgWrap: { width: 118, height: 44, alignItems: 'flex-end', justifyContent: 'flex-end' },
  sparkRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 36 },
  sparkBar: { width: 5, borderRadius: 999 },
});
