import type {
  PaperPositionItem,
  PaperPositionTimelineResponse,
  PaperStrategyConfig,
  PaperTimelineStep,
  PaperTradeItem,
} from "../../../../packages/contracts/src/paper";

const ALERT_EXIT_REASONS = new Set([
  "STOP_LOSS",
  "SCANNER_INVALIDATED",
  "SMART_MONEY_EXIT",
  "TIME_STOP",
]);

function fmtUsd(v: number): string {
  return `$${v.toFixed(2)}`;
}

function fmtSignedPct(v: number): string {
  return `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
}

function fmtDuration(startIso: string, endIso: string): string {
  const mins = Math.max(
    1,
    Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60_000),
  );
  if (mins < 60) return `持仓 ${mins} 分钟`;
  const hrs = (mins / 60).toFixed(1);
  return `持仓 ${hrs} 小时`;
}

export function buildPositionTimeline(input: {
  position: PaperPositionItem;
  trades: PaperTradeItem[];
  config: PaperStrategyConfig;
  now?: Date;
}): PaperPositionTimelineResponse {
  const { position, trades, config, now = new Date() } = input;
  const buyTrade = trades.find((t) => t.side === "BUY") ?? null;
  const partialSell =
    trades.find(
      (t) => t.side === "SELL" && t.reason === "TAKE_PROFIT_PARTIAL",
    ) ?? null;
  const closeSell =
    position.status === "CLOSED"
      ? ([...trades].reverse().find((t) => t.side === "SELL") ?? null)
      : null;

  const isClosed = position.status === "CLOSED";
  const isAlertExit =
    isClosed &&
    position.exitReason !== null &&
    ALERT_EXIT_REASONS.has(position.exitReason);
  const currentGainPct =
    position.entryPriceUsd > 0
      ? ((position.currentPriceUsd - position.entryPriceUsd) /
          position.entryPriceUsd) *
        100
      : 0;
  const peakGainPct =
    position.entryPriceUsd > 0
      ? ((position.peakPriceUsd - position.entryPriceUsd) /
          position.entryPriceUsd) *
        100
      : 0;
  const drawdownFromPeakPct =
    position.peakPriceUsd > 0
      ? ((position.peakPriceUsd - position.currentPriceUsd) /
          position.peakPriceUsd) *
        100
      : 0;

  const sourceLabel =
    position.entrySource === "FUSION"
      ? "扫链 + 雷达双引擎共振"
      : position.entrySource === "SCANNER"
        ? "扫链多因子推荐"
        : "雷达聪明钱共振";

  // Step 1: Signal captured
  const step1: PaperTimelineStep = {
    stepNumber: 1,
    code: "SIGNAL_CAPTURED",
    title: "信号捕获与融合判定",
    status: "COMPLETED",
    timestamp: position.openedAt,
    metaLabel: sourceLabel,
    description:
      buyTrade?.reason ||
      `通过 ${sourceLabel} 捕获 ${position.symbol} 入场信号，触发策略准入流程。`,
    calloutText: null,
  };

  // Step 2: Risk check & sizing
  const step2: PaperTimelineStep = {
    stepNumber: 2,
    code: "RISK_CHECK",
    title: "风控安检与仓位核定",
    status: "COMPLETED",
    timestamp: position.openedAt,
    metaLabel: `仓位 ${fmtUsd(position.costUsd)} · 上限 ${fmtUsd(config.maxPositionUsd)}`,
    description: `通过 Stage 0 安全硬门槛、单日回撤熔断（-${config.dailyLossLimitPct}%）与冷却期校验，核定投入成本 ${fmtUsd(position.costUsd)}。`,
    calloutText: null,
  };

  // Step 3: Entry filled
  const frictionBuy = buyTrade
    ? buyTrade.feeUsd + buyTrade.slippageUsd + buyTrade.gasUsd
    : 0;
  const step3: PaperTimelineStep = {
    stepNumber: 3,
    code: "ENTRY_FILLED",
    title: "纸面模拟建仓成交",
    status: "COMPLETED",
    timestamp: buyTrade?.executedAt ?? position.openedAt,
    metaLabel: `成本价 $${position.entryPriceUsd.toPrecision(4)} · 摩擦 ${fmtUsd(frictionBuy)}`,
    description: buyTrade
      ? `按含滑点价格 $${buyTrade.priceUsd.toPrecision(4)} 模拟买入 ${buyTrade.quantity.toFixed(2)} ${position.symbol}（手续费 ${fmtUsd(buyTrade.feeUsd)} / 滑点 ${fmtUsd(buyTrade.slippageUsd)} / Gas ${fmtUsd(buyTrade.gasUsd)}）。`
      : `已完成模拟建仓，成本 ${fmtUsd(position.costUsd)}。`,
    calloutText: null,
  };

  // Step 4: Holding & TP1 partial exit
  const tpProgressPct = Math.max(
    0,
    Math.min(100, Math.round((Math.max(0, peakGainPct) / config.takeProfitPct) * 100)),
  );
  const step4: PaperTimelineStep = position.partialExitTaken
    ? {
        stepNumber: 4,
        code: "HOLDING_AND_TP",
        title: `分批止盈 TP1（+${config.takeProfitPct}%）`,
        status: "COMPLETED",
        timestamp: partialSell?.executedAt ?? position.openedAt,
        metaLabel: partialSell
          ? `已兑现 ${fmtUsd(partialSell.realizedPnlUsd ?? 0)}`
          : "已减仓 50%",
        description: `涨幅触及 +${config.takeProfitPct}% 目标，已自动卖出 50% 仓位锁定利润，剩余仓位交由移动止盈保护。`,
        calloutText: null,
      }
    : !isClosed
      ? {
          stepNumber: 4,
          code: "HOLDING_AND_TP",
          title: `持仓盯市与分批止盈（+${config.takeProfitPct}%）`,
          status: "ACTIVE",
          timestamp: now.toISOString(),
          metaLabel: fmtDuration(position.openedAt, now.toISOString()),
          description: `实时盯市监控中：现价 $${position.currentPriceUsd.toPrecision(4)}，峰值涨幅 ${fmtSignedPct(peakGainPct)}，目标 +${config.takeProfitPct}% 卖出 50%。`,
          calloutText: `当前节点 · TP1 进度 ${tpProgressPct}% · 实时盈亏 ${fmtSignedPct(position.pnlPct)}（${position.totalPnlUsd >= 0 ? "+" : ""}${fmtUsd(position.totalPnlUsd)}）`,
        }
      : {
          stepNumber: 4,
          code: "HOLDING_AND_TP",
          title: `分批止盈 TP1（+${config.takeProfitPct}%）`,
          status: "PENDING",
          timestamp: null,
          metaLabel: `峰值 ${fmtSignedPct(peakGainPct)}`,
          description: `平仓前未触及 +${config.takeProfitPct}% 分批止盈线，已提前由风控或手动规则退出。`,
          calloutText: null,
        };

  // Step 5: Trailing stop / Risk exit guard
  const isNearRisk =
    !isClosed &&
    (currentGainPct <= -config.stopLossPct * 0.65 ||
      (position.partialExitTaken &&
        drawdownFromPeakPct >= config.trailingStopPct * 0.65));

  const step5: PaperTimelineStep = isClosed
    ? {
        stepNumber: 5,
        code: "RISK_EXIT_GUARD",
        title: isAlertExit ? "风控止损 / 失效熔断" : "移动止盈 / 主动平仓",
        status: isAlertExit ? "ALERT" : "COMPLETED",
        timestamp: position.closedAt,
        metaLabel: position.exitReason ?? "CLOSED",
        description: isAlertExit
          ? `触发 ${position.exitReason} 风控退出条件，按含滑点价 $${(closeSell?.priceUsd ?? position.currentPriceUsd).toPrecision(4)} 全额平仓止损。`
          : `通过 ${position.exitReason} 完成剩余仓位退出，成交价 $${(closeSell?.priceUsd ?? position.currentPriceUsd).toPrecision(4)}。`,
        calloutText: isAlertExit
          ? `已触发风控退出（${position.exitReason}），实现盈亏 ${position.realizedPnlUsd >= 0 ? "+" : ""}${fmtUsd(position.realizedPnlUsd)}`
          : null,
      }
    : position.partialExitTaken
      ? {
          stepNumber: 5,
          code: "RISK_EXIT_GUARD",
          title: `移动止盈保护（回撤 -${config.trailingStopPct}%）`,
          status: isNearRisk ? "ALERT" : "ACTIVE",
          timestamp: now.toISOString(),
          metaLabel: `当前回撤 -${drawdownFromPeakPct.toFixed(1)}%`,
          description: `剩余 50% 仓位已进入移动止盈保护，自最高价 $${position.peakPriceUsd.toPrecision(4)} 回撤达 ${config.trailingStopPct}% 或触发扫链失效即全平。`,
          calloutText: isNearRisk
            ? `警戒：当前距峰值已回撤 -${drawdownFromPeakPct.toFixed(1)}%，接近 -${config.trailingStopPct}% 移动止盈线`
            : `当前节点 · 移动止盈监控中 · 硬止损 -${config.stopLossPct}%`,
        }
      : {
          stepNumber: 5,
          code: "RISK_EXIT_GUARD",
          title: `风控止损守卫（-${config.stopLossPct}%）`,
          status: isNearRisk ? "ALERT" : "PENDING",
          timestamp: null,
          metaLabel: `硬止损 -${config.stopLossPct}% / 超时 ${config.maxHoldHours}h`,
          description: `持续监听硬止损（-${config.stopLossPct}%）、扫链失效、聪明钱净卖出与 ${config.maxHoldHours}h 超时止损。`,
          calloutText: isNearRisk
            ? `风险预警：当前浮亏 ${fmtSignedPct(currentGainPct)}，已接近 -${config.stopLossPct}% 止损线`
            : null,
        };

  // Step 6: Settled & archived
  const totalFriction = trades.reduce(
    (acc, t) => acc + t.feeUsd + t.slippageUsd + t.gasUsd,
    0,
  );
  const step6: PaperTimelineStep = isClosed
    ? {
        stepNumber: 6,
        code: "SETTLED",
        title: "平仓结算与收益归档",
        status: "COMPLETED",
        timestamp: position.closedAt,
        metaLabel: position.closedAt
          ? fmtDuration(position.openedAt, position.closedAt)
          : null,
        description: `本笔交易已归档至纸面收益统计：净盈亏 ${position.realizedPnlUsd >= 0 ? "+" : ""}${fmtUsd(position.realizedPnlUsd)}（${fmtSignedPct(position.pnlPct)}），累计摩擦损耗 ${fmtUsd(totalFriction)}。`,
        calloutText: null,
      }
    : {
        stepNumber: 6,
        code: "SETTLED",
        title: "平仓结算与收益归档",
        status: "PENDING",
        timestamp: null,
        metaLabel: "待平仓",
        description: "全部仓位退出后自动结算最终盈亏、胜率与来源归因。",
        calloutText: null,
      };

  const steps = [step1, step2, step3, step4, step5, step6];
  const counts = {
    completed: steps.filter((s) => s.status === "COMPLETED").length,
    active: steps.filter((s) => s.status === "ACTIVE").length,
    alert: steps.filter((s) => s.status === "ALERT").length,
    pending: steps.filter((s) => s.status === "PENDING").length,
  };

  const progressPct = isClosed
    ? 100
    : Math.min(95, Math.round(((counts.completed + counts.active * 0.5) / steps.length) * 100));

  const activeStep =
    steps.find((s) => s.status === "ALERT") ??
    steps.find((s) => s.status === "ACTIVE") ??
    steps[steps.length - 1]!;

  return {
    position,
    progressPct,
    currentStageTitle: isClosed ? "交易已平仓结算" : `${activeStep.title}进行中`,
    counts,
    steps,
  };
}
