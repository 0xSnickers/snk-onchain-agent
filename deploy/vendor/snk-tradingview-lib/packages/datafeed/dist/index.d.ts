interface SymbolInfoInput {
    name: string;
    ticker?: string;
    description?: string;
    session?: string;
    timezone?: string;
    exchange?: string;
    listed_exchange?: string;
    minmov?: number;
    pricescale?: number;
    has_intraday?: boolean;
    has_daily?: boolean;
    has_weekly_and_monthly?: boolean;
    has_seconds?: boolean;
    volume_precision?: number;
    supported_resolutions?: string[];
    format?: 'price' | 'volume';
    type?: string;
}
interface DatafeedBar {
    time: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volume?: number;
}
interface GetBarsInput {
    symbol: string;
    resolution: string;
    from: number;
    to: number;
    countBack: number;
    firstDataRequest: boolean;
}
interface GetBarsResult {
    bars: DatafeedBar[];
    noData?: boolean;
    earliestBarTime?: number;
}
interface MarksInput {
    symbol: string;
    resolution: string;
    from: number;
    to: number;
}
interface ChartMark {
    id: string | number;
    time: number;
    color?: string;
    text?: string;
    label?: string;
    minSize?: number;
}
interface TimescaleMark {
    id: string | number;
    time: number;
    color?: string;
    label?: string;
    tooltip?: string[];
}
interface SubscribeBarsInput {
    symbol: string;
    resolution: string;
    listenerGuid: string;
}
interface SubscribeBarsCallbacks {
    onBar(bar: DatafeedBar): void;
    onResetCache(): void;
}
interface DatafeedConfigurationInput {
    supported_resolutions?: string[];
    supports_time?: boolean;
    supports_search?: boolean;
    supports_marks?: boolean;
    supports_timescale_marks?: boolean;
}
interface SearchSymbolItem {
    symbol: string;
    full_name?: string;
    description?: string;
    exchange?: string;
    ticker?: string;
    type?: string;
}
interface MarketDataAdapter {
    getConfiguration?: () => DatafeedConfigurationInput;
    getSymbolInfo(symbol: string): Promise<SymbolInfoInput>;
    getBars(input: GetBarsInput): Promise<GetBarsResult>;
    subscribeBars?: (input: SubscribeBarsInput, callbacks: SubscribeBarsCallbacks) => void | (() => void);
    unsubscribeBars?: (listenerGuid: string) => void;
    searchSymbols?: (query: {
        userInput: string;
        exchange: string;
        symbolType: string;
    }) => Promise<SearchSymbolItem[]>;
    getMarks?: (input: MarksInput) => Promise<ChartMark[]>;
    getTimescaleMarks?: (input: MarksInput) => Promise<TimescaleMark[]>;
}

declare function toLibrarySymbolInfo(info: Awaited<ReturnType<NonNullable<MarketDataAdapter['getSymbolInfo']>>>): {
    name: string;
    ticker: string;
    description: string;
    session: string;
    timezone: string;
    exchange: string;
    listed_exchange: string;
    minmov: number;
    pricescale: number;
    has_intraday: boolean;
    has_daily: boolean;
    has_weekly_and_monthly: boolean;
    has_seconds: boolean;
    volume_precision: number;
    supported_resolutions: string[];
    format: "price" | "volume";
    type: string;
};
declare function createUdfCompatibleDatafeed(adapter: MarketDataAdapter): {
    onReady(callback: (config: {
        supported_resolutions: string[];
        supports_time: boolean;
        supports_search: boolean;
        supports_marks?: boolean;
        supports_timescale_marks?: boolean;
    }) => void): void;
    resolveSymbol(symbolName: string, onResolve: (symbolInfo: ReturnType<typeof toLibrarySymbolInfo>) => void, onError: (reason: string) => void): Promise<void>;
    getBars(symbolInfo: {
        name: string;
    }, resolution: string, periodParams: {
        from: number;
        to: number;
        countBack: number;
        firstDataRequest: boolean;
    }, onResult: (bars: DatafeedBar[], meta: {
        noData: boolean;
    }) => void, onError: (reason: string) => void): Promise<void>;
    subscribeBars(symbolInfo: {
        name: string;
    }, resolution: string, onTick: (bar: DatafeedBar) => void, listenerGuid: string, onResetCacheNeededCallback?: () => void): void;
    unsubscribeBars(listenerGuid: string): void;
    searchSymbols(userInput: string, exchange: string, symbolType: string, onResult: (items: Array<Record<string, string>>) => void): Promise<void>;
    getMarks(symbolInfo: {
        name: string;
    }, from: number, to: number, onResult: (marks: ChartMark[]) => void, onError: (reason: string) => void, resolution: string): Promise<void>;
    getTimescaleMarks(symbolInfo: {
        name: string;
    }, from: number, to: number, onResult: (marks: TimescaleMark[]) => void, onError: (reason: string) => void, resolution: string): Promise<void>;
};

interface SegmentedHistoryOptions {
    sourceResolution?: string;
    maxBarsPerRequest?: number;
    maxRequests?: number;
}
type SegmentedHistoryFetcher = (input: GetBarsInput) => Promise<GetBarsResult>;
declare function fetchSegmentedHistory(fetchSegment: SegmentedHistoryFetcher, input: GetBarsInput, options?: SegmentedHistoryOptions): Promise<GetBarsResult>;

declare function normalizeResolution(resolution: string): string;
declare function resolutionToMilliseconds(resolution: string): number;
declare function sortBars(bars: DatafeedBar[]): DatafeedBar[];
declare function dedupeBarsByTime(bars: DatafeedBar[]): DatafeedBar[];
declare function aggregateBars(bars: DatafeedBar[], targetResolution: string): DatafeedBar[];
declare function selectBarsForPeriod(bars: DatafeedBar[], input: GetBarsInput): GetBarsResult;
interface PollingSubscriptionOptions {
    intervalMs?: number;
    getLatestBar: () => Promise<DatafeedBar | null>;
    callbacks: SubscribeBarsCallbacks;
    shouldResetCache?: (previousBar: DatafeedBar | null, nextBar: DatafeedBar) => boolean;
}
declare function createPollingSubscription(options: PollingSubscriptionOptions): () => void;

export { type ChartMark, type DatafeedBar, type DatafeedConfigurationInput, type GetBarsInput, type GetBarsResult, type MarketDataAdapter, type MarksInput, type PollingSubscriptionOptions, type SearchSymbolItem, type SegmentedHistoryFetcher, type SegmentedHistoryOptions, type SubscribeBarsCallbacks, type SubscribeBarsInput, type SymbolInfoInput, type TimescaleMark, aggregateBars, createPollingSubscription, createUdfCompatibleDatafeed, dedupeBarsByTime, fetchSegmentedHistory, normalizeResolution, resolutionToMilliseconds, selectBarsForPeriod, sortBars };
