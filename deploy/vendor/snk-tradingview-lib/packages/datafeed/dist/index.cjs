"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  aggregateBars: () => aggregateBars,
  createPollingSubscription: () => createPollingSubscription,
  createUdfCompatibleDatafeed: () => createUdfCompatibleDatafeed,
  dedupeBarsByTime: () => dedupeBarsByTime,
  fetchSegmentedHistory: () => fetchSegmentedHistory,
  normalizeResolution: () => normalizeResolution,
  resolutionToMilliseconds: () => resolutionToMilliseconds,
  selectBarsForPeriod: () => selectBarsForPeriod,
  sortBars: () => sortBars
});
module.exports = __toCommonJS(index_exports);

// src/utils.ts
var RESOLUTION_ALIASES = {
  D: "1D",
  W: "1W",
  M: "1M"
};
function normalizeResolution(resolution) {
  const upper = resolution.toUpperCase();
  return RESOLUTION_ALIASES[upper] ?? upper;
}
function resolutionToMilliseconds(resolution) {
  const normalized = normalizeResolution(resolution);
  if (/^\d+$/.test(normalized)) {
    return Number(normalized) * 6e4;
  }
  const match = normalized.match(/^(\d+)([DWM])$/);
  if (!match) {
    throw new Error(`Unsupported resolution: ${resolution}`);
  }
  const amount = Number(match[1]);
  const unit = match[2];
  if (unit === "D") {
    return amount * 24 * 60 * 6e4;
  }
  if (unit === "W") {
    return amount * 7 * 24 * 60 * 6e4;
  }
  return amount * 30 * 24 * 60 * 6e4;
}
function sortBars(bars) {
  return [...bars].sort((a, b) => a.time - b.time);
}
function dedupeBarsByTime(bars) {
  const deduped = /* @__PURE__ */ new Map();
  for (const bar of bars) {
    deduped.set(bar.time, bar);
  }
  return sortBars(Array.from(deduped.values()));
}
function floorTimeToBucket(time, bucketSizeMs) {
  return Math.floor(time / bucketSizeMs) * bucketSizeMs;
}
function aggregateBars(bars, targetResolution) {
  const bucketSizeMs = resolutionToMilliseconds(targetResolution);
  const sortedBars = dedupeBarsByTime(bars);
  const aggregated = /* @__PURE__ */ new Map();
  for (const bar of sortedBars) {
    const bucketTime = floorTimeToBucket(bar.time, bucketSizeMs);
    const existing = aggregated.get(bucketTime);
    if (!existing) {
      aggregated.set(bucketTime, {
        time: bucketTime,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        volume: bar.volume
      });
      continue;
    }
    existing.high = Math.max(existing.high, bar.high);
    existing.low = Math.min(existing.low, bar.low);
    existing.close = bar.close;
    existing.volume = (existing.volume ?? 0) + (bar.volume ?? 0);
  }
  return sortBars(Array.from(aggregated.values()));
}
function selectBarsForPeriod(bars, input) {
  const sortedBars = dedupeBarsByTime(bars);
  const fromMs = input.from * 1e3;
  const toMs = input.to * 1e3;
  const earliestBarTime = sortedBars[0]?.time;
  const inRange = sortedBars.filter((bar) => bar.time >= fromMs && bar.time < toMs);
  let selectedBars = inRange;
  if (input.countBack > 0 && inRange.length < input.countBack) {
    const missing = input.countBack - inRange.length;
    const olderBars = sortedBars.filter((bar) => bar.time < fromMs).slice(-missing);
    selectedBars = [...olderBars, ...inRange];
  }
  if (input.countBack > 0 && selectedBars.length > input.countBack) {
    selectedBars = selectedBars.slice(-input.countBack);
  }
  const reachedStartOfHistory = selectedBars.length > 0 && selectedBars[0]?.time === earliestBarTime;
  return {
    bars: selectedBars,
    noData: selectedBars.length === 0 || reachedStartOfHistory,
    earliestBarTime
  };
}
function createPollingSubscription(options) {
  const intervalMs = options.intervalMs ?? 5e3;
  let timer = null;
  let stopped = false;
  let previousBar = null;
  let inflight = false;
  const tick = async () => {
    if (stopped || inflight) {
      return;
    }
    inflight = true;
    try {
      const nextBar = await options.getLatestBar();
      if (stopped || !nextBar) {
        return;
      }
      if (options.shouldResetCache?.(previousBar, nextBar)) {
        options.callbacks.onResetCache();
      }
      options.callbacks.onBar(nextBar);
      previousBar = nextBar;
    } finally {
      inflight = false;
    }
  };
  void tick();
  timer = setInterval(() => {
    void tick();
  }, intervalMs);
  return () => {
    stopped = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

// src/create-udf-datafeed.ts
var DEFAULT_RESOLUTIONS = ["1", "5", "15", "30", "60", "120", "240", "720", "1D", "1W", "1M"];
function toLibrarySymbolInfo(info) {
  return {
    name: info.name,
    ticker: info.ticker ?? info.name,
    description: info.description ?? info.name,
    session: info.session ?? "24x7",
    timezone: info.timezone ?? "Etc/UTC",
    exchange: info.exchange ?? "",
    listed_exchange: info.listed_exchange ?? "",
    minmov: info.minmov ?? 1,
    pricescale: info.pricescale ?? 100,
    has_intraday: info.has_intraday ?? true,
    has_daily: info.has_daily ?? true,
    has_weekly_and_monthly: info.has_weekly_and_monthly ?? true,
    has_seconds: info.has_seconds ?? false,
    volume_precision: info.volume_precision ?? 2,
    supported_resolutions: info.supported_resolutions ?? DEFAULT_RESOLUTIONS,
    format: info.format ?? "price",
    type: info.type ?? "crypto"
  };
}
function getEarliestBarTime(bars) {
  return bars.length ? bars[0].time : void 0;
}
function toHistoryMetadata(result) {
  return { noData: result.noData ?? result.bars.length === 0 };
}
function getHistoryStateKey(symbol, resolution) {
  return `${symbol}::${resolution}`;
}
function getRequestCacheKey(symbol, resolution, from, to, countBack) {
  return `${symbol}::${resolution}::${from}::${to}::${countBack}`;
}
function createHistoryState() {
  return {
    consecutiveUnchangedEarliestCount: 0,
    exhausted: false
  };
}
function normalizeGetBarsResult(rawResult) {
  const bars = dedupeBarsByTime(rawResult.bars);
  const earliestBarTime = rawResult.earliestBarTime ?? getEarliestBarTime(bars);
  return {
    ...rawResult,
    bars,
    earliestBarTime
  };
}
function updateHistoryState(historyState, result) {
  const { bars, earliestBarTime } = result;
  if (earliestBarTime !== void 0) {
    historyState.earliestKnownBarTime = historyState.earliestKnownBarTime === void 0 ? earliestBarTime : Math.min(historyState.earliestKnownBarTime, earliestBarTime);
  }
  if (bars.length === 0) {
    historyState.exhausted = result.noData ?? true;
    return;
  }
  if (historyState.lastReturnedEarliestBarTime === earliestBarTime) {
    historyState.consecutiveUnchangedEarliestCount += 1;
  } else {
    historyState.consecutiveUnchangedEarliestCount = 0;
  }
  historyState.lastReturnedEarliestBarTime = earliestBarTime;
  historyState.exhausted = historyState.consecutiveUnchangedEarliestCount >= 2;
}
function createUdfCompatibleDatafeed(adapter) {
  const unsubscribers = /* @__PURE__ */ new Map();
  const historyStateCache = /* @__PURE__ */ new Map();
  const requestCache = /* @__PURE__ */ new Map();
  return {
    onReady(callback) {
      const config = adapter.getConfiguration?.();
      callback({
        supported_resolutions: config?.supported_resolutions ?? DEFAULT_RESOLUTIONS,
        supports_time: config?.supports_time ?? false,
        supports_search: config?.supports_search ?? Boolean(adapter.searchSymbols),
        supports_marks: config?.supports_marks ?? Boolean(adapter.getMarks),
        supports_timescale_marks: config?.supports_timescale_marks ?? Boolean(adapter.getTimescaleMarks)
      });
    },
    async resolveSymbol(symbolName, onResolve, onError) {
      try {
        const symbolInfo = await adapter.getSymbolInfo(symbolName);
        onResolve(toLibrarySymbolInfo(symbolInfo));
      } catch (error) {
        onError(error instanceof Error ? error.message : "Failed to resolve symbol");
      }
    },
    async getBars(symbolInfo, resolution, periodParams, onResult, onError) {
      try {
        const stateKey = getHistoryStateKey(symbolInfo.name, resolution);
        const historyState = historyStateCache.get(stateKey) ?? createHistoryState();
        if (historyState.exhausted && historyState.earliestKnownBarTime !== void 0 && periodParams.to * 1e3 <= historyState.earliestKnownBarTime) {
          onResult([], { noData: true });
          return;
        }
        const requestCacheKey = getRequestCacheKey(
          symbolInfo.name,
          resolution,
          periodParams.from,
          periodParams.to,
          periodParams.countBack
        );
        const cachedRequest = requestCache.get(requestCacheKey);
        const request = cachedRequest ?? adapter.getBars({
          symbol: symbolInfo.name,
          resolution,
          from: periodParams.from,
          to: periodParams.to,
          countBack: periodParams.countBack,
          firstDataRequest: periodParams.firstDataRequest
        });
        if (!cachedRequest) {
          requestCache.set(requestCacheKey, request);
        }
        let rawResult;
        try {
          rawResult = await request;
        } finally {
          requestCache.delete(requestCacheKey);
        }
        const normalizedResult = normalizeGetBarsResult(rawResult);
        updateHistoryState(historyState, normalizedResult);
        historyStateCache.set(stateKey, historyState);
        if (normalizedResult.bars.length === 0) {
          onResult([], toHistoryMetadata(normalizedResult));
          return;
        }
        onResult(normalizedResult.bars, toHistoryMetadata({
          ...normalizedResult,
          noData: normalizedResult.noData && normalizedResult.bars.length === 0
        }));
      } catch (error) {
        onError(error instanceof Error ? error.message : "Failed to fetch bars");
      }
    },
    subscribeBars(symbolInfo, resolution, onTick, listenerGuid, onResetCacheNeededCallback) {
      if (!adapter.subscribeBars) {
        return;
      }
      const unsubscribe = adapter.subscribeBars(
        {
          symbol: symbolInfo.name,
          resolution,
          listenerGuid
        },
        {
          onBar: onTick,
          onResetCache: () => {
            historyStateCache.delete(getHistoryStateKey(symbolInfo.name, resolution));
            onResetCacheNeededCallback?.();
          }
        }
      );
      if (typeof unsubscribe === "function") {
        unsubscribers.set(listenerGuid, unsubscribe);
      }
    },
    unsubscribeBars(listenerGuid) {
      const localUnsubscribe = unsubscribers.get(listenerGuid);
      if (localUnsubscribe) {
        localUnsubscribe();
        unsubscribers.delete(listenerGuid);
      }
      adapter.unsubscribeBars?.(listenerGuid);
    },
    async searchSymbols(userInput, exchange, symbolType, onResult) {
      if (!adapter.searchSymbols) {
        onResult([]);
        return;
      }
      const items = await adapter.searchSymbols({ userInput, exchange, symbolType });
      onResult(
        items.map((item) => ({
          symbol: item.symbol,
          full_name: item.full_name ?? item.symbol,
          description: item.description ?? item.symbol,
          exchange: item.exchange ?? "",
          ticker: item.ticker ?? item.symbol,
          type: item.type ?? "crypto"
        }))
      );
    },
    async getMarks(symbolInfo, from, to, onResult, onError, resolution) {
      if (!adapter.getMarks) {
        onResult([]);
        return;
      }
      try {
        onResult(await adapter.getMarks({ symbol: symbolInfo.name, resolution, from, to }));
      } catch (error) {
        onError(error instanceof Error ? error.message : "Failed to fetch marks");
      }
    },
    async getTimescaleMarks(symbolInfo, from, to, onResult, onError, resolution) {
      if (!adapter.getTimescaleMarks) {
        onResult([]);
        return;
      }
      try {
        onResult(await adapter.getTimescaleMarks({ symbol: symbolInfo.name, resolution, from, to }));
      } catch (error) {
        onError(error instanceof Error ? error.message : "Failed to fetch timescale marks");
      }
    }
  };
}

// src/history.ts
function normalizeHistoryResult(result) {
  const bars = dedupeBarsByTime(result.bars);
  return {
    ...result,
    bars,
    earliestBarTime: result.earliestBarTime ?? bars[0]?.time
  };
}
function shouldUseAggregation(sourceResolution, targetResolution) {
  return normalizeResolution(sourceResolution) !== normalizeResolution(targetResolution);
}
function getPreparedBars(collectedBars, sourceResolution, targetResolution) {
  const normalized = dedupeBarsByTime(collectedBars);
  if (!shouldUseAggregation(sourceResolution, targetResolution)) {
    return normalized;
  }
  return aggregateBars(normalized, targetResolution);
}
async function fetchSegmentedHistory(fetchSegment, input, options = {}) {
  const targetResolution = normalizeResolution(input.resolution);
  const sourceResolution = normalizeResolution(options.sourceResolution ?? input.resolution);
  const targetBucketMs = resolutionToMilliseconds(targetResolution);
  const sourceBucketMs = resolutionToMilliseconds(sourceResolution);
  if (sourceBucketMs > targetBucketMs) {
    throw new Error(`sourceResolution ${sourceResolution} cannot be coarser than target resolution ${targetResolution}`);
  }
  const maxBarsPerRequest = options.maxBarsPerRequest ?? Math.max(input.countBack || 0, 500);
  const maxRequests = options.maxRequests ?? 10;
  const desiredBars = Math.max(input.countBack || 0, 1);
  const collectedBars = [];
  let earliestKnownBarTime;
  let cursorToMs = input.to > 0 ? input.to * 1e3 : Date.now();
  let reachedStartOfHistory = false;
  let lastPreparedEarliestBarTime;
  let consecutiveUnchangedPreparedCount = 0;
  for (let requestIndex = 0; requestIndex < maxRequests; requestIndex += 1) {
    const fromMs = Math.max(0, cursorToMs - maxBarsPerRequest * sourceBucketMs);
    const segmentResult = normalizeHistoryResult(await fetchSegment({
      ...input,
      resolution: sourceResolution,
      from: Math.floor(fromMs / 1e3),
      to: Math.ceil(cursorToMs / 1e3),
      countBack: maxBarsPerRequest,
      firstDataRequest: input.firstDataRequest && requestIndex === 0
    }));
    if (segmentResult.earliestBarTime !== void 0) {
      earliestKnownBarTime = earliestKnownBarTime === void 0 ? segmentResult.earliestBarTime : Math.min(earliestKnownBarTime, segmentResult.earliestBarTime);
    }
    if (segmentResult.bars.length === 0) {
      reachedStartOfHistory = segmentResult.noData ?? true;
      break;
    }
    collectedBars.push(...segmentResult.bars);
    const preparedBars2 = getPreparedBars(collectedBars, sourceResolution, targetResolution);
    const selection2 = selectBarsForPeriod(preparedBars2, {
      ...input,
      resolution: targetResolution
    });
    if (selection2.earliestBarTime === lastPreparedEarliestBarTime) {
      consecutiveUnchangedPreparedCount += 1;
    } else {
      consecutiveUnchangedPreparedCount = 0;
    }
    lastPreparedEarliestBarTime = selection2.earliestBarTime;
    if (selection2.bars.length >= desiredBars) {
      return {
        bars: selection2.bars,
        noData: false,
        earliestBarTime: selection2.earliestBarTime ?? earliestKnownBarTime
      };
    }
    if (segmentResult.noData) {
      reachedStartOfHistory = true;
      break;
    }
    if (consecutiveUnchangedPreparedCount >= 2) {
      reachedStartOfHistory = true;
      break;
    }
    if (segmentResult.earliestBarTime === void 0 || segmentResult.earliestBarTime >= cursorToMs) {
      reachedStartOfHistory = true;
      break;
    }
    cursorToMs = Math.max(0, segmentResult.earliestBarTime - 1);
  }
  const preparedBars = getPreparedBars(collectedBars, sourceResolution, targetResolution);
  const selection = selectBarsForPeriod(preparedBars, {
    ...input,
    resolution: targetResolution
  });
  return {
    bars: selection.bars,
    noData: reachedStartOfHistory && selection.bars.length === 0,
    earliestBarTime: selection.earliestBarTime ?? earliestKnownBarTime
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  aggregateBars,
  createPollingSubscription,
  createUdfCompatibleDatafeed,
  dedupeBarsByTime,
  fetchSegmentedHistory,
  normalizeResolution,
  resolutionToMilliseconds,
  selectBarsForPeriod,
  sortBars
});
