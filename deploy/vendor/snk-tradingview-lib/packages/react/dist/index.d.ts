import * as React from 'react';
import React__default, { CSSProperties } from 'react';
import { TvWidgetOptionsInput, ChartController } from '@snk-tradingview-lib/core';

interface TradingViewChartProps extends Omit<TvWidgetOptionsInput, 'container'> {
    className?: string;
    style?: CSSProperties;
    onReady?: (controller: ChartController) => void;
}
declare function TradingViewChart(props: TradingViewChartProps): React__default.JSX.Element;

interface UseTradingViewChartOptions extends Omit<TvWidgetOptionsInput, 'container'> {
    onReady?: (controller: ChartController) => void;
}
declare function useTradingViewChart(options: UseTradingViewChartOptions): {
    containerRef: React.RefObject<HTMLDivElement | null>;
    controller: ChartController | null;
    ready: boolean;
};

export { TradingViewChart, type TradingViewChartProps, type UseTradingViewChartOptions, useTradingViewChart };
