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
  TradingViewChart: () => TradingViewChart,
  useTradingViewChart: () => useTradingViewChart
});
module.exports = __toCommonJS(index_exports);

// src/hooks/useTradingViewChart.ts
var import_react = require("react");
var import_core = require("@snk-tradingview-lib/core");
function useTradingViewChart(options) {
  const containerRef = (0, import_react.useRef)(null);
  const controllerRef = (0, import_react.useRef)(null);
  const [ready, setReady] = (0, import_react.useState)(false);
  const readyOptions = (0, import_react.useMemo)(() => options, [options]);
  (0, import_react.useEffect)(() => {
    let disposed = false;
    async function bootstrap() {
      if (!containerRef.current) {
        return;
      }
      await (0, import_core.loadTradingViewScript)(readyOptions.libraryPath);
      if (disposed || !containerRef.current) {
        return;
      }
      const controller = (0, import_core.createChartController)({
        ...readyOptions,
        container: containerRef.current
      });
      controllerRef.current = controller;
      controller.widget.onChartReady?.(() => {
        if (disposed) {
          return;
        }
        setReady(true);
        readyOptions.onReady?.(controller);
      });
    }
    void bootstrap();
    return () => {
      disposed = true;
      setReady(false);
      controllerRef.current?.destroy();
      controllerRef.current = null;
    };
  }, [readyOptions.datafeed, readyOptions.libraryPath]);
  (0, import_react.useEffect)(() => {
    if (!controllerRef.current) {
      return;
    }
    void controllerRef.current.setSymbol(readyOptions.symbol, readyOptions.interval);
  }, [readyOptions.symbol, readyOptions.interval]);
  (0, import_react.useEffect)(() => {
    if (!controllerRef.current || !readyOptions.theme) {
      return;
    }
    void controllerRef.current.setTheme(readyOptions.theme);
  }, [readyOptions.theme]);
  return {
    containerRef,
    controller: controllerRef.current,
    ready
  };
}

// src/TradingViewChart.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function TradingViewChart(props) {
  const { className, style, onReady, ...options } = props;
  const { containerRef } = useTradingViewChart({ ...options, onReady });
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { ref: containerRef, className, style });
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  TradingViewChart,
  useTradingViewChart
});
