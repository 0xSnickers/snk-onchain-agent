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
var __reExport = (target, mod, secondTarget) => (__copyProps(target, mod, "default"), secondTarget && __copyProps(secondTarget, mod, "default"));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/index.ts
var index_exports = {};
__export(index_exports, {
  PRESETS: () => PRESETS,
  createChartController: () => createChartController,
  createTvChart: () => createTvChart,
  desktopPreset: () => desktopPreset,
  destroyTvChart: () => destroyTvChart,
  ensureBrowserEnvironment: () => ensureBrowserEnvironment,
  getPresetConfig: () => getPresetConfig,
  loadTradingView: () => loadTradingView,
  loadTradingViewScript: () => loadTradingViewScript,
  minimalPreset: () => minimalPreset,
  mobilePreset: () => mobilePreset,
  updateTvSymbol: () => updateTvSymbol,
  updateTvTheme: () => updateTvTheme
});
module.exports = __toCommonJS(index_exports);
__reExport(index_exports, require("@snk-tradingview-lib/datafeed"), module.exports);

// src/presets/desktop.ts
var desktopPreset = {
  disabled_features: [],
  enabled_features: ["study_templates"],
  overrides: {}
};

// src/presets/mobile.ts
var mobilePreset = {
  disabled_features: [
    "header_widget",
    "left_toolbar",
    "timeframes_toolbar",
    "control_bar",
    "edit_buttons_in_legend",
    "context_menus"
  ],
  enabled_features: [],
  overrides: {}
};

// src/presets/minimal.ts
var minimalPreset = {
  disabled_features: [
    "header_widget",
    "left_toolbar",
    "timeframes_toolbar",
    "control_bar",
    "edit_buttons_in_legend",
    "context_menus",
    "display_market_status",
    "legend_context_menu"
  ],
  enabled_features: [],
  overrides: {}
};

// src/presets/index.ts
var PRESETS = {
  desktop: desktopPreset,
  mobile: mobilePreset,
  minimal: minimalPreset
};
function getPresetConfig(preset = "desktop") {
  return PRESETS[preset];
}

// src/runtime/load-tradingview.ts
var loadPromise = null;
function ensureBrowserEnvironment() {
  if (typeof window === "undefined") {
    throw new Error("TradingView chart must be created in a browser environment.");
  }
}
function normalizeLibraryPath(libraryPath) {
  return libraryPath.endsWith("/") ? libraryPath : `${libraryPath}/`;
}
function loadTradingView() {
  ensureBrowserEnvironment();
  const tradingView = window.TradingView;
  if (!tradingView?.widget) {
    throw new Error("window.TradingView.widget is not available. Check libraryPath and copied assets.");
  }
  return tradingView;
}
async function loadTradingViewScript(libraryPath) {
  ensureBrowserEnvironment();
  if (window.TradingView?.widget) {
    return window.TradingView;
  }
  if (loadPromise) {
    return loadPromise;
  }
  loadPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${normalizeLibraryPath(libraryPath)}charting_library.js`;
    script.async = true;
    script.onload = () => {
      if (!window.TradingView?.widget) {
        reject(new Error("TradingView script loaded but widget is unavailable."));
        return;
      }
      resolve(window.TradingView);
    };
    script.onerror = () => {
      reject(new Error(`Failed to load TradingView script from ${script.src}`));
    };
    document.head.appendChild(script);
  });
  return loadPromise;
}

// src/runtime/create-tv-chart.ts
function createTvChart(options) {
  const TradingView = loadTradingView();
  const preset = getPresetConfig(options.preset);
  const widgetOptions = {
    container: options.container,
    library_path: options.libraryPath,
    datafeed: options.datafeed,
    symbol: options.symbol,
    interval: options.interval ?? "1D",
    locale: options.locale ?? "en",
    timezone: options.timezone ?? "Etc/UTC",
    theme: options.theme ?? "Dark",
    autosize: options.autosize ?? true,
    fullscreen: options.fullscreen ?? false,
    custom_css_url: options.customCssUrl,
    loading_screen: options.loadingScreen,
    disabled_features: [...preset.disabled_features ?? [], ...options.disabledFeatures ?? []],
    enabled_features: [...preset.enabled_features ?? [], ...options.enabledFeatures ?? []],
    overrides: {
      ...preset.overrides ?? {},
      ...options.overrides ?? {}
    }
  };
  const widget = new TradingView.widget(widgetOptions);
  return { widget, options };
}

// src/runtime/create-chart-controller.ts
var import_overlays = require("@snk-tradingview-lib/overlays");

// src/runtime/destroy-tv-chart.ts
function destroyTvChart(instance) {
  instance?.widget.remove?.();
}

// src/runtime/update-tv-chart.ts
function updateTvSymbol(instance, symbol, interval) {
  const activeChart = instance.widget.activeChart?.();
  activeChart?.setSymbol?.(symbol, () => {
    if (interval) {
      activeChart.setResolution?.(interval, () => void 0);
    }
  });
  instance.options = { ...instance.options, symbol, interval: interval ?? instance.options.interval };
}
async function updateTvTheme(instance, theme) {
  await instance.widget.changeTheme?.(theme);
  instance.options = { ...instance.options, theme };
}

// src/runtime/create-chart-controller.ts
var TvChartController = class {
  constructor(options) {
    this.overlayManager = null;
    this.instance = createTvChart(options);
  }
  get widget() {
    if (!this.instance) {
      throw new Error("TradingView chart has been destroyed.");
    }
    return this.instance.widget;
  }
  chart() {
    return this.instance?.widget.activeChart?.() ?? null;
  }
  ensureOverlayManager() {
    if (this.overlayManager) {
      return this.overlayManager;
    }
    const chart = this.chart();
    if (!chart) {
      return null;
    }
    this.overlayManager = (0, import_overlays.createOverlayManager)({
      createExecutionShape: chart.createExecutionShape?.bind(chart),
      createPositionLine: chart.createPositionLine?.bind(chart),
      createShape: chart.createShape?.bind(chart),
      removeEntity: chart.removeEntity?.bind(chart)
    });
    return this.overlayManager;
  }
  async setSymbol(symbol, interval) {
    if (!this.instance) {
      return;
    }
    this.overlayManager?.clear();
    this.overlayManager = null;
    updateTvSymbol(this.instance, symbol, interval);
  }
  async setTheme(theme) {
    if (!this.instance) {
      return;
    }
    await updateTvTheme(this.instance, theme);
  }
  resetData() {
    this.chart()?.resetData?.();
  }
  setExecutions(items) {
    this.ensureOverlayManager()?.setExecutions(items);
  }
  setEvents(items) {
    this.ensureOverlayManager()?.setEvents(items);
  }
  setPosition(position) {
    this.ensureOverlayManager()?.setPosition(position);
  }
  destroy() {
    if (!this.instance) {
      return;
    }
    this.overlayManager?.destroy();
    this.overlayManager = null;
    destroyTvChart(this.instance);
    this.instance = null;
  }
};
function createChartController(options) {
  return new TvChartController(options);
}

// src/index.ts
__reExport(index_exports, require("@snk-tradingview-lib/overlays"), module.exports);
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  PRESETS,
  createChartController,
  createTvChart,
  desktopPreset,
  destroyTvChart,
  ensureBrowserEnvironment,
  getPresetConfig,
  loadTradingView,
  loadTradingViewScript,
  minimalPreset,
  mobilePreset,
  updateTvSymbol,
  updateTvTheme,
  ...require("@snk-tradingview-lib/datafeed"),
  ...require("@snk-tradingview-lib/overlays")
});
