#!/usr/bin/env node
/**
 * Prints a Markdown shadow-evaluation report from the local SNK API for multi-agent Stage C calibration.
 * Usage: node scripts/scanner-shadow-report.mjs [--chain bsc|solana|all] [--days 7] [--api http://127.0.0.1:9010]
 */
const args = process.argv.slice(2);
function getArg(name, fallback) {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const chainArg = getArg("chain", "all");
const days = Math.min(30, Math.max(1, Number(getArg("days", "7")) || 7));
const apiBase = getArg("api", process.env.SNK_API_BASE || "http://127.0.0.1:9010").replace(/\/$/, "");
const chains = chainArg === "all" ? ["bsc", "solana"] : [chainArg];

const fmtPct = (v) => (v == null ? "—" : `${v >= 0 ? "+" : ""}${Number(v).toFixed(2)}%`);
const fmtMs = (v) => (v == null ? "—" : `${(Number(v) / 1000).toFixed(1)}s`);

for (const chain of chains) {
  const url = `${apiBase}/api/v1/scanner/shadow-report?chain=${encodeURIComponent(chain)}&days=${days}`;
  const res = await fetch(url);
  if (!res.ok) {
    console.error(`Failed to fetch ${url}: HTTP ${res.status}`);
    process.exitCode = 1;
    continue;
  }
  const payload = await res.json();
  const d = payload.data;
  console.log(`\n## 扫链影子评估报告 · ${chain.toUpperCase()}（近 ${d.windowDays} 天）`);
  console.log(`- 生成时间：${d.generatedAt}`);
  console.log(`- 追踪标的：${d.totalSignals} · 已触发影子样本：${d.evaluatedCount} · 失效保护均值：${fmtPct(d.avgInvalidationProtectionPct)} · 扫描轮次：${d.health.runCount}`);
  console.log(`- 单轮耗时：均值 ${fmtMs(d.health.avgDurationMs)} / P95 ${fmtMs(d.health.p95DurationMs)} · Regime 分布：HOT=${d.health.regimeCounts.HOT} / NORMAL=${d.health.regimeCounts.NORMAL} / COLD=${d.health.regimeCounts.COLD}`);
  console.log("\n### 档位区分度（Tier Lift）");
  console.log("| 档位/状态 | 样本数 | ≥15% 胜率 | 平均 MFE | 中位 MFE | 平均 MAE |");
  console.log("|---|---:|---:|---:|---:|---:|");
  for (const row of d.tierLift) {
    console.log(`| ${row.bucket} | ${row.count} | ${fmtPct(row.winRate15Pct)} | ${fmtPct(row.avgMfePercent)} | ${fmtPct(row.medianMfePercent)} | ${fmtPct(row.avgMaePercent)} |`);
  }
  if (d.gateFunnel.length > 0) {
    console.log("\n### Stage 0 硬门槛拦截分布");
    for (const g of d.gateFunnel) {
      console.log(`- \`${g.code}\`: FAIL=${g.failCount}, UNKNOWN=${g.unknownCount}`);
    }
  }
  if (d.health.sourceReliability.length > 0) {
    console.log("\n### 上游数据源可靠性");
    for (const s of d.health.sourceReliability) {
      console.log(`- \`${s.source}\`: 成功 ${s.okCount}/${s.total}（失败 ${s.failCount}）`);
    }
  }
}
