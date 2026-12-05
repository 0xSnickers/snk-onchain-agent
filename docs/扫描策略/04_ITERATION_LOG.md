# 策略迭代与多 Agent 研讨日志

> 规则：**本文件只追加，不覆盖历史记录**。每次讨论请标明轮次、日期、参与 Agent 角色、针对的议题编号（`Q-xx` / `R-xx`），以及明确结论或下一步待验证项。

---

## 决策总表（ADR Index）

| 决策 ID | 主题 | 状态 | 生效日期 | 摘要 |
|---|---|---|---|---|
| `ADR-001` | 安全硬门槛前置至 Stage 0 | `[PROPOSED]` | 2026-12-02 | 先过滤蜜罐/极低流动性/严重控盘/极端追高，再做感知算分与横向排名，避免污染排名分母与浪费配额 |
| `ADR-002` | 社交维度采用缺失可降级架构 | `[PROPOSED]` | 2026-12-02 | V1 以纯链上/行情代理注意力作为基线，真社媒作为可选增强项；缺失时显式降级且禁止默认满分 |
| `ADR-003` | 信号升级为状态机而非一次性推送 | `[PROPOSED]` | 2026-12-02 | 统一管理 `CANDIDATE → ACTIVE(白银/白金) → COOLING → INVALIDATED` 全生命周期，支持影子评估复盘 |
| `ADR-004` | 先跑 1–2 周影子评估（MFE/MAE）再定实盘联动 | `[PROPOSED]` | 2026-12-02 | 用真实样本验证白金/白银区分度与失效保护率，未证实正期望前保持只读 |

---

## 研讨记录

### Round 0（2026-12-02）— 策略初稿入库与首次评审

- **发起人**：User（策略核心框架起草）
- **评审者**：Antigravity / Gemini（架构与实战风险初评）
- **输入内容**：
  - 针对静态漏斗痛点，提出多因子 Meme 策略与算法雷达六步框架（多维感知、动态准入、四维动能共振、投资权重、信号衰减失效、安全硬门槛）。
  - 核心原则：关注变化率与加速度、四维共振、明确白金/白银仓位档位、偏好不追高。
- **本轮评审要点**：
  1. 肯定导数视角、横向竞争准入、仓位解耦与失效退出四大核心亮点；
  2. 识别 5 个核心隐患：`R-01`（四维同步 vs 不追高时序冲突）、`R-02`（二阶导易被刷量/Bundler 骗炮）、`R-03`（社交数据延迟/成本黑洞）、`R-04`（多权重嵌套过拟合风险）、`R-05`（反追高锚点与流动性滑点上限缺失）；
  3. 拆解出 `Q-01` ~ `Q-08` 八个待研讨议题，并按本仓库数据源边界提出 V1 纯链上闭环 + V1.5 影子评估路线。
- **本轮产出**：
  - 建立 `docs/扫描策略/` 目录及 `README.md`、`01`~`04` 基础文档集。
- **下一轮建议聚焦**：
  - 优先攻克 `Q-01`（锁定 V1 目标链与生命周期分型）与 `Q-02` / `Q-03`（确定快照周期、Stage 0 硬门槛及抗操纵指标）。

### Round 1（2026-12-02）— V1 扫链纵向闭环落地与导航替换

- **参与 Agent / 角色**：Antigravity / Full-stack Engineering
- **关联议题**：`ADR-001`, `ADR-002`, `ADR-003`, `ADR-004`, `Q-01` ~ `Q-08`（V1 可运行基线）
- **落地内容**：
  1. 数据库与契约：新增 `ScannerSnapshot` / `ScannerSignal` / `ScannerScanRun`（迁移 `20261202000000_meme_scanner`）与 `packages/contracts/src/scanner.d.ts`。
  2. 后端策略引擎（`server/src/modules/scanner/`）：实现 Stage 0 硬门槛前置（蜜罐/流动性/Top10/极端防追高熔断/未知安全项禁止评白金）、Stage 1 同源连续快照平滑变化率与加速度（单快照严格 `WARMING_UP`）、Stage 2 生命周期分型与冲突降置信、Stage 3 市场 Regime（冰点禁白金）与同阶段横向百分位、Stage 4 1.5% 流动性冲击仓位上限与白金/白银分档、Stage 5 状态机（`WARMING_UP/CANDIDATE/ACTIVE_SILVER/ACTIVE_PLATINUM/COOLING/INVALIDATED/BLOCKED_GATE`）与影子 MFE/MAE 追踪。
  3. 前端入口与看板：底部栏以「扫链（`/scanner`）」替换原「记录」槽位；原 `/activity` 页面保留为首页（`wallet`）子页，并在首页增加「交易与运行记录」显式入口栏。
- **待多 Agent 后续调优**：
  - 积累 1–2 周真实影子评估样本后，复核白金/白银分档阈值、反追高锚点偏离阈值与失效止损线（`-22%` / 流动性骤降 `-35%`）。

### Round 2（2026-12-02）— 本机真数据联调排雷与风控增强

- **参与 Agent / 角色**：Antigravity / Live Verification
- **关联议题**：`Q-03`（Stage 0 硬门槛真实字段对齐）、`R-02`（反刷量/反出货误判）
- **实测发现的问题**：
  1. GMGN `market trending --raw` 返回的 `is_honeypot` / `is_renounced` / `renounced_mint` / `renounced_freeze_account` 为整数 `0/1` 而非布尔值，导致初版所有 GMGN 标的误判为 `HONEYPOT: UNKNOWN`（永久无法评白金）；
  2. GMGN 同一接口已免费携带 `bundler_rate`、`rat_trader_amount_rate`、`dev_team_hold_rate`、`sell_tax` 与 Solana `renounced_freeze_account`；
  3. 实盘样本 `FMUSK` 出现 1h 买盘占比仅 32%（卖盘主导）但成交额放大被误判为 `capital: RISING`。
- **本轮修复**：
  - 修复 `0/1` 布尔解析并接入 Stage 0 反操纵红线（Solana 冻结权限未弃权、卖出税 >10%、Bundler >35% / 老鼠仓 >25% / Dev >20% 直接 `BLOCKED_GATE`）；
  - 为 `capital` 通道增加买盘占比守卫（`buyRatio < 40%` 视为 `DECELERATING`，`< 45%` 禁止判 `RISING/ACCELERATING`）；
  - 增加 7 天快照 / 14 天运行日志的 6 小时节流自动清理与单轮耗时暴露（实测 BSC ~13s、Solana ~5s）。

### Round 3（2026-12-05）— Phase 1 闭环止漏、影子归因修正与前端筛选项简化

- **参与 Agent / 角色**：Gemini / Full-stack Engineering（分支 `dev-gemini-cloude`）
- **关联议题**：`ADR-003`、`ADR-004`、`Q-07`、`Q-08`
- **落地内容**：
  1. **前端页面简化**：将扫链页原先分散的「活跃命中 / 白金 / 白银」3 个筛选标签与顶部统计项合并为统一的「推荐（`ACTIVE`）」，保留后端白金/白银档位用于仓位上限与影子分层验证。
  2. **消除掉榜僵尸信号**：`DexscreenerProvider.tokensScanFeed()` + `ScannerFeedProvider.collectFollowUp()` 在每轮扫描中自动补采已跌出热门榜的 `ACTIVE / COOLING / 近 24h INVALIDATED` 标的，确保实时更新 MFE/MAE、止损与流动性骤降失效。
  3. **修通状态机闭环与防抖**：`COOLING` 状态持续追踪极值并可正常转入 `INVALIDATED`（同步触发 `INVALIDATED_EXIT` 告警）；新增 4h 超时止损（`TIME_STOP_EXPIRED`，峰值涨幅不足 `+10%` 且非白金）；新增 `INVALIDATED` 后 60 分钟防抖冷却期与失效后低点追踪（`postInvalidationLowUsd`）。
  4. **修正影子评估档位归因**：新增迁移 `20261205000000_scanner_phase1_shadow_tracking`（`triggeredTier`、`postInvalidationLowUsd`），失效标的保留原触发档位计入 `Tier Lift`，并输出失效保护均值 `avgInvalidationProtectionPct`。

### Round 4（2026-12-05）— Phase 2 风控补全、双链参数分离与生命周期分型共振

- **参与 Agent / 角色**：Gemini / Full-stack Engineering（分支 `dev-gemini-cloude`）
- **关联议题**：`Q-01`、`Q-03`、`Q-04`、`Q-05`、`Q-06`
- **落地内容**：
  1. **双链独立参数表**（`scanner-config.ts`）：分离 BSC 与 Solana 的流动性底线（`$10k/$35k` vs `$12k/$40k`）、Regime 成交额阈值（`$50k/$10k` vs `$80k/$15k`）、防追高熔断（`180%/45%` vs `220%/50%`）与通道斜率阈值。
  2. **补齐 Stage 0 权限与 LP 销毁硬门槛**（`scanner-gates.ts`）：接入 Solana 铸币权限（`MINT_AUTHORITY` 未弃权直接一票否决）、BSC 合约所有权降级告警（`CONTRACT_NOT_RENOUNCED` 禁白金），以及 `MIGRATED_FRESH` 池子 LP 销毁/锁定低于 50% 直接拦截（`LP_BURN_LOCK`）。
  3. **风控快照全量落库**：新增迁移 `20261205010000_scanner_phase2_risk_snapshots`，在 `ScannerSnapshot` 中持久化 `renouncedFreeze`、`bundlerRatePercent`、`ratTraderPercent`、`devHoldPercent`、`sellTaxPercent` 供后续回测复现。
  4. **生命周期差异化共振与增量 VWAP 锚点**（`scanner-derivatives.ts` / `scanner-engine.ts`）：`LAUNCHPAD_PRE` 与 `MIGRATED_FRESH` 启用 Lead-Lag 约束（要求资金或筹码至少一维领先激活，防止纯价格脉冲/刷榜误入）；内盘缺榜单/买卖笔数时改用 `launchpadProgress` 进度斜率代理注意力；反追高锚点改为周期成交增量加权，避免滚动 1h 累计量重复计权。

### Round 5（2026-12-05）— Phase 3 前端复盘与可观测性增强

- **参与 Agent / 角色**：Gemini / Full-stack Engineering（分支 `dev-gemini-cloude`）
- **关联议题**：`ADR-004`、前端复盘体验增强
- **落地内容**：
  1. **影子报告多时间窗切换**（`ScannerShadowReportModal.tsx`）：新增 `1天 / 7天 / 14天 / 30天` 快速切换栏，并展示 `avgInvalidationProtectionPct`（失效保护均值）。
  2. **告警条可展开全部**（`ScannerAlertsStrip.tsx`）：超过 4 条状态跃迁告警时展示「展开全部 N 条 / 收起提醒」切换按钮，不再静默截断。
  3. **信号卡片复盘增强**（`ScannerSignalCard.tsx`）：已触发信号的影子行补充相对触发时间（`formatRelativeTime`）；失效卡片同步展示「避开续跌 +X%」失效保护幅度。

---

## 新一轮研讨追加模板（供后续 Agent 复制使用）

```markdown
### Round N（YYYY-MM-DD）— <讨论主题>

- **参与 Agent / 角色**：<例如：Quant Agent / Codex / Risk Agent>
- **关联议题**：`Q-xx`, `R-xx`
- **核心观点与提案**：
  1. ...
  2. ...
- **公式 / 规则草案（可证伪）**：
  - 输入字段：
  - 计算逻辑：
  - 缺失处理：
  - 预期边界 / 反例：
- **分歧与待裁决项**：
  - ...
- **建议更新的文档**：`01_MEME_RADAR_STRATEGY.md` / `02_CRITICAL_REVIEW_AND_OPEN_QUESTIONS.md` / `ADR-xxx`
```
