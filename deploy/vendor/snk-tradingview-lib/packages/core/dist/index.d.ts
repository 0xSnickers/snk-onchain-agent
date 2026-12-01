import * as _snk_tradingview_lib_overlays from '@snk-tradingview-lib/overlays';
export * from '@snk-tradingview-lib/overlays';
export * from '@snk-tradingview-lib/datafeed';

type TvTheme = 'light' | 'dark' | 'Light' | 'Dark';
type TvPresetName = 'desktop' | 'mobile' | 'minimal';
type TradingViewEntityId = string;
type TradingViewDirection = 'buy' | 'sell';
interface TradingViewExecutionLineAdapterLike {
    remove(): void;
    setPrice(value: number): this;
    setTime(value: number): this;
    setDirection(value: TradingViewDirection): this;
    setText(value: string): this;
    setTooltip(value: string): this;
    setTextColor(value: string): this;
    setArrowColor(value: string): this;
}
interface TradingViewPositionLineAdapterLike {
    remove(): void;
    setPrice(value: number): this;
    setQuantity(value: string): this;
    setText(value: string): this;
    setTooltip(value: string): this;
}
interface TradingViewShapePoint {
    time: number;
    price?: number;
}
interface TradingViewCreateShapeOptions {
    shape: string;
    text?: string;
    lock?: boolean;
    disableSelection?: boolean;
    disableSave?: boolean;
    disableUndo?: boolean;
    overrides?: Record<string, unknown>;
}
interface TvWidgetOverrides {
    [key: string]: string | number | boolean;
}
interface TvPresetConfig {
    disabled_features?: string[];
    enabled_features?: string[];
    overrides?: TvWidgetOverrides;
}
interface TvWidgetOptionsInput {
    container: HTMLElement;
    libraryPath: string;
    datafeed: unknown;
    symbol: string;
    interval?: string;
    locale?: string;
    timezone?: string;
    theme?: TvTheme;
    autosize?: boolean;
    fullscreen?: boolean;
    preset?: TvPresetName;
    disabledFeatures?: string[];
    enabledFeatures?: string[];
    overrides?: TvWidgetOverrides;
    customCssUrl?: string;
    loadingScreen?: {
        backgroundColor?: string;
        foregroundColor?: string;
    };
}
interface TradingViewActiveChartLike {
    setSymbol?: (symbol: string, callback?: () => void) => void;
    setResolution?: (resolution: string, callback?: () => void) => void;
    resetData?: () => void;
    createExecutionShape?: () => TradingViewExecutionLineAdapterLike;
    createPositionLine?: () => TradingViewPositionLineAdapterLike;
    createShape?: (point: TradingViewShapePoint, options: TradingViewCreateShapeOptions) => TradingViewEntityId | null;
    removeEntity?: (entityId: TradingViewEntityId) => void;
}
interface TradingViewWidgetLike {
    remove?: () => void;
    changeTheme?: (theme: string) => Promise<void> | void;
    activeChart?: () => TradingViewActiveChartLike;
    onChartReady?: (callback: () => void) => void;
}
interface TvChartInstance {
    widget: TradingViewWidgetLike;
    options: TvWidgetOptionsInput;
}
interface ChartController {
    widget: TradingViewWidgetLike;
    chart(): TradingViewActiveChartLike | null;
    setSymbol(symbol: string, interval?: string): Promise<void>;
    setTheme(theme: TvTheme): Promise<void>;
    resetData(): void;
    setExecutions(items: _snk_tradingview_lib_overlays.ExecutionMarker[]): void;
    setEvents(items: _snk_tradingview_lib_overlays.ChartEventMarker[]): void;
    setPosition(position: _snk_tradingview_lib_overlays.PositionOverlay | null): void;
    destroy(): void;
}
interface TradingViewGlobalLike {
    widget: new (options: Record<string, unknown>) => TradingViewWidgetLike;
}
declare global {
    interface Window {
        TradingView?: TradingViewGlobalLike;
    }
}

declare const desktopPreset: TvPresetConfig;

declare const mobilePreset: TvPresetConfig;

declare const minimalPreset: TvPresetConfig;

declare const PRESETS: Record<TvPresetName, TvPresetConfig>;
declare function getPresetConfig(preset?: TvPresetName): TvPresetConfig;

declare function createTvChart(options: TvWidgetOptionsInput): TvChartInstance;

declare function createChartController(options: TvWidgetOptionsInput): ChartController;

declare function updateTvSymbol(instance: TvChartInstance, symbol: string, interval?: string): void;
declare function updateTvTheme(instance: TvChartInstance, theme: TvTheme): Promise<void>;

declare function destroyTvChart(instance?: TvChartInstance | null): void;

declare function ensureBrowserEnvironment(): void;
declare function loadTradingView(): TradingViewGlobalLike;
declare function loadTradingViewScript(libraryPath: string): Promise<TradingViewGlobalLike>;

export { type ChartController, PRESETS, type TradingViewActiveChartLike, type TradingViewCreateShapeOptions, type TradingViewDirection, type TradingViewEntityId, type TradingViewExecutionLineAdapterLike, type TradingViewGlobalLike, type TradingViewPositionLineAdapterLike, type TradingViewShapePoint, type TradingViewWidgetLike, type TvChartInstance, type TvPresetConfig, type TvPresetName, type TvTheme, type TvWidgetOptionsInput, type TvWidgetOverrides, createChartController, createTvChart, desktopPreset, destroyTvChart, ensureBrowserEnvironment, getPresetConfig, loadTradingView, loadTradingViewScript, minimalPreset, mobilePreset, updateTvSymbol, updateTvTheme };
