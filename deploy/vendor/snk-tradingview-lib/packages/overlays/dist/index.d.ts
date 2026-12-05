interface ExecutionMarker {
    id: string;
    time: number;
    price: number;
    side: 'buy' | 'sell';
    wallet?: string;
    quantity?: string;
    label?: string;
    color?: string;
}
interface PositionOverlay {
    averagePrice: number;
    quantity: string;
    pnlPercent?: number;
    label?: string;
    color?: string;
}
interface ChartEventMarker {
    id: string;
    time: number;
    kind: 'token-created' | 'graduated' | 'dev-sell' | 'smart-money';
    label: string;
    price?: number;
    color?: string;
}
type OverlayEntityId = string;
interface OverlayExecutionAdapter {
    remove(): void;
    setPrice(value: number): this;
    setTime(value: number): this;
    setDirection(value: 'buy' | 'sell'): this;
    setText(value: string): this;
    setTooltip(value: string): this;
    setTextColor(value: string): this;
    setArrowColor(value: string): this;
}
interface OverlayPositionAdapter {
    remove(): void;
    setPrice(value: number): this;
    setQuantity(value: string): this;
    setText(value: string): this;
    setTooltip(value: string): this;
}
interface OverlayChartApi {
    createExecutionShape?(): OverlayExecutionAdapter | null;
    createPositionLine?(): OverlayPositionAdapter | null;
    createShape?(point: {
        time: number;
        price?: number;
    }, options: {
        shape: string;
        text?: string;
        lock?: boolean;
        disableSelection?: boolean;
        disableSave?: boolean;
        disableUndo?: boolean;
        overrides?: Record<string, unknown>;
    }): OverlayEntityId | null;
    removeEntity?(entityId: OverlayEntityId): void;
}
interface OverlayManager {
    setExecutions(items: ExecutionMarker[]): void;
    setEvents(items: ChartEventMarker[]): void;
    setPosition(position: PositionOverlay | null): void;
    clear(): void;
    destroy(): void;
}

declare function createOverlayManager(chart: OverlayChartApi): OverlayManager;

export { type ChartEventMarker, type ExecutionMarker, type OverlayChartApi, type OverlayEntityId, type OverlayExecutionAdapter, type OverlayManager, type OverlayPositionAdapter, type PositionOverlay, createOverlayManager };
