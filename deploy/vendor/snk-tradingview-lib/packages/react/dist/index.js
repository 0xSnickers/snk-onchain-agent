// src/hooks/useTradingViewChart.ts
import { useEffect, useMemo, useRef, useState } from "react";
import { createChartController, loadTradingViewScript } from "@snk-tradingview-lib/core";
function useTradingViewChart(options) {
  const containerRef = useRef(null);
  const controllerRef = useRef(null);
  const [ready, setReady] = useState(false);
  const readyOptions = useMemo(() => options, [options]);
  useEffect(() => {
    let disposed = false;
    async function bootstrap() {
      if (!containerRef.current) {
        return;
      }
      await loadTradingViewScript(readyOptions.libraryPath);
      if (disposed || !containerRef.current) {
        return;
      }
      const controller = createChartController({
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
  useEffect(() => {
    if (!controllerRef.current) {
      return;
    }
    void controllerRef.current.setSymbol(readyOptions.symbol, readyOptions.interval);
  }, [readyOptions.symbol, readyOptions.interval]);
  useEffect(() => {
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
import { jsx } from "react/jsx-runtime";
function TradingViewChart(props) {
  const { className, style, onReady, ...options } = props;
  const { containerRef } = useTradingViewChart({ ...options, onReady });
  return /* @__PURE__ */ jsx("div", { ref: containerRef, className, style });
}
export {
  TradingViewChart,
  useTradingViewChart
};
