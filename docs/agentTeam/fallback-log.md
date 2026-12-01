# 代班登记表

## 简介

本表是代班切片的活登记册。规则见 [`TEAM_WORKFLOW.md` 第 7 节](./TEAM_WORKFLOW.md#7-额度不足代班机制)。每个代班切片登记一行；原执行者补审后更新「补审」列。原执行者额度恢复后，第一项任务是补审代班清单。

## 一、登记

每个代班切片在本表登记一行：日期、slug、替谁代班、改动文件数 / 行数、审核结论、补审状态。

## 二、回写审核结论

主审与二审结论回写到本表对应列（主审结论、验收）。

## 三、补审

原执行者额度恢复后补审本表中的「待补审」项，并更新「补审」列。补审状态取值：`待补审` / `补审通过` / `补审发现问题（见 fallback-audit-*.md）`。

```mermaid
sequenceDiagram
    participant Grok as Grok
    participant Log as 登记表
    participant Review as 主审与二审
    participant Owner as 原执行者

    Grok->>Log: 代班登记一行
    Review->>Log: 回写主审 / 二审结论
    Owner->>Log: 额度恢复后补审并更新
```

| 日期 | slug | 代班者 → 替谁 | 改动（文件 / 行） | 主审结论 | 验收 | 补审 |
|---|---|---|---|---|---|---|
| 2026-11-29 12:01 | review-fix-second-slice-frontend（M-1 续完） | Grok → agy | 产品文件 4（另测试 2、语言包 2）；因 mobile/ 无 git 历史，已有文件净增行数待 Codex 主审核对；Grok 本轮改了 holdingsFreshness.ts 与 WalletDashboardView.test.tsx | Codex 主审于 2026-11-29 12:12 退回（无 P0/P1，4 项 P2：F-01 采样时间、F-02 超 300 行、F-03 硬编码样式、F-04 缺正式 report）；独立二审与 agy 补审未开始 | 未验收 | 待补审 |
| 2026-11-29 13:08 | review-fix-second-slice-frontend-p2（F-01–F-04 整改） | Grok → agy | 产品文件 8（另测试 3、语言包 2）；三处超限组件已拆到 ≤300 行；因 mobile/ 无 git 历史，已有文件精确净增无法核对，新产品文件多为搬迁既有 UI | Codex 复审于 2026-11-29 13:15 有条件通过（F-01–F-04 已闭合，无 P0/P1/P2；观察项 O-01–O-04 仍开，净增改无可复核基线，agy 视觉补审未开始）；独立二审未开始 | 未验收 | 待补审 |

补审状态取值：`待补审` / `补审通过` / `补审发现问题（见 fallback-audit-*.md）`。

## 总结

本表只登记代班切片。每个代班切片一行，审核结论与补审结果都要回写；原执行者额度恢复后，第一项任务是补审本表中的待补审项。
