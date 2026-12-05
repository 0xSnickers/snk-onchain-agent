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
  createOverlayManager: () => createOverlayManager
});
module.exports = __toCommonJS(index_exports);

// src/overlay-manager.ts
function getExecutionText(item) {
  if (item.label) {
    return item.label;
  }
  const parts = [item.side.toUpperCase()];
  if (item.quantity) {
    parts.push(item.quantity);
  }
  return parts.join(" ");
}
function getExecutionTooltip(item) {
  const parts = [item.side.toUpperCase(), `@ ${item.price}`];
  if (item.wallet) {
    parts.push(item.wallet);
  }
  if (item.quantity) {
    parts.push(`qty ${item.quantity}`);
  }
  return parts.join(" \xB7 ");
}
function getExecutionColor(item) {
  if (item.color) {
    return item.color;
  }
  return item.side === "buy" ? "#22c55e" : "#ef4444";
}
function applyExecution(adapter, item) {
  const color = getExecutionColor(item);
  adapter.setDirection(item.side).setTime(item.time).setPrice(item.price).setText(getExecutionText(item)).setTooltip(getExecutionTooltip(item)).setArrowColor(color).setTextColor(color);
}
function getPositionText(position) {
  if (position.label) {
    return position.label;
  }
  if (typeof position.pnlPercent === "number") {
    return `Position ${position.pnlPercent > 0 ? "+" : ""}${position.pnlPercent.toFixed(2)}%`;
  }
  return "Position";
}
function getPositionTooltip(position) {
  const parts = [`avg ${position.averagePrice}`, `qty ${position.quantity}`];
  if (typeof position.pnlPercent === "number") {
    parts.push(`pnl ${position.pnlPercent > 0 ? "+" : ""}${position.pnlPercent.toFixed(2)}%`);
  }
  return parts.join(" \xB7 ");
}
function getPositionColor(position) {
  if (position.color) {
    return position.color;
  }
  if (typeof position.pnlPercent === "number") {
    return position.pnlPercent >= 0 ? "#22c55e" : "#ef4444";
  }
  return "#38bdf8";
}
function applyPosition(adapter, position) {
  adapter.setPrice(position.averagePrice).setQuantity(position.quantity).setText(getPositionText(position)).setTooltip(getPositionTooltip(position));
  const coloredAdapter = adapter;
  const color = getPositionColor(position);
  coloredAdapter.setLineColor?.(color);
  coloredAdapter.setBodyTextColor?.(color);
  coloredAdapter.setQuantityTextColor?.(color);
}
function getEventShape(_kind) {
  return "vertical_line";
}
function getEventColor(item) {
  if (item.color) {
    return item.color;
  }
  switch (item.kind) {
    case "token-created":
      return "#38bdf8";
    case "graduated":
      return "#a78bfa";
    case "dev-sell":
      return "#ef4444";
    case "smart-money":
      return "#22c55e";
  }
}
function createEventShape(chart, item) {
  if (!chart.createShape) {
    return null;
  }
  return chart.createShape(
    { time: item.time },
    {
      shape: getEventShape(item.kind),
      text: item.label,
      lock: true,
      disableSelection: true,
      disableSave: true,
      disableUndo: true,
      overrides: {
        color: getEventColor(item),
        textColor: getEventColor(item)
      }
    }
  );
}
function createOverlayManager(chart) {
  const executionAdapters = /* @__PURE__ */ new Map();
  const eventEntities = /* @__PURE__ */ new Map();
  let positionAdapter = null;
  return {
    setExecutions(items) {
      const nextIds = new Set(items.map((item) => item.id));
      for (const [id, adapter] of executionAdapters) {
        if (!nextIds.has(id)) {
          adapter.remove();
          executionAdapters.delete(id);
        }
      }
      if (!chart.createExecutionShape) {
        return;
      }
      for (const item of items) {
        const adapter = executionAdapters.get(item.id) ?? chart.createExecutionShape();
        if (!adapter) {
          continue;
        }
        applyExecution(adapter, item);
        executionAdapters.set(item.id, adapter);
      }
    },
    setEvents(items) {
      const nextIds = new Set(items.map((item) => item.id));
      for (const [id, entityId] of eventEntities) {
        if (!nextIds.has(id)) {
          chart.removeEntity?.(entityId);
          eventEntities.delete(id);
        }
      }
      if (!chart.createShape || !chart.removeEntity) {
        return;
      }
      for (const item of items) {
        const existingEntityId = eventEntities.get(item.id);
        if (existingEntityId) {
          chart.removeEntity(existingEntityId);
          eventEntities.delete(item.id);
        }
        const nextEntityId = createEventShape(chart, item);
        if (nextEntityId) {
          eventEntities.set(item.id, nextEntityId);
        }
      }
    },
    setPosition(position) {
      if (!position) {
        positionAdapter?.remove();
        positionAdapter = null;
        return;
      }
      if (!chart.createPositionLine) {
        return;
      }
      const adapter = positionAdapter ?? chart.createPositionLine();
      if (!adapter) {
        return;
      }
      applyPosition(adapter, position);
      positionAdapter = adapter;
    },
    clear() {
      for (const adapter of executionAdapters.values()) {
        adapter.remove();
      }
      executionAdapters.clear();
      if (positionAdapter) {
        positionAdapter.remove();
        positionAdapter = null;
      }
      for (const entityId of eventEntities.values()) {
        chart.removeEntity?.(entityId);
      }
      eventEntities.clear();
    },
    destroy() {
      this.clear();
    }
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  createOverlayManager
});
