# Agent 团队文档

## 简介

本目录存放 Agent 开发团队的工作与岗位规范，是切片派发、开发、审核、提交与部署时的规范入口。当前唯一前端是 `mobile/`（Expo SDK 58 / React Native / Expo Router 移动端 H5），后端为 `server/`（NestJS 11 / Prisma 6 / PostgreSQL 16）。本机开发入口为 Mobile H5 `http://127.0.0.1:8081`、后端 API `http://127.0.0.1:9010/api/v1/`（健康检查 `/api/v1/health`）；预发公开入口为 `/snk-onchain-agent/`，API 为 `/snk-onchain-agent/api/v1/`（未来生产主机尚未指定，届时沿用同一路径前缀）。

## 一、工作规范

[`TEAM_WORKFLOW.md`](./TEAM_WORKFLOW.md) 约定角色、brief、派发、三方交叉 review、红线与额度不足代班机制，所有人必须读。

## 二、GitHub 规范

[`GITHUB.md`](./GITHUB.md) 约定代码提交、GitHub Review、分支与版本控制（`dev` → `test` → `main`）、环境管理，所有人必须读。

## 三、两端开发规范

做前端的人（默认 agy，代班时 Grok）遵守 [`DEV_GUIDE_FRONTEND_AGY.md`](./DEV_GUIDE_FRONTEND_AGY.md)；做后端的人（默认 Codex，代班时 Grok）遵守 [`DEV_GUIDE_BACKEND_CODEX.md`](./DEV_GUIDE_BACKEND_CODEX.md)。代班切片清单见 [`fallback-log.md`](./fallback-log.md)，由 Grok 登记、原执行者补审。

## 四、部署规范

远程测试（预生产）与未来生产、以及 CI/CD 的范围见 [`DEPLOY.md`](./DEPLOY.md)。官方 CD 仅在推送 `test` 时自动部署预发，`main` 的自动部署未打开。提交与分支晋升仍以 [`GITHUB.md`](./GITHUB.md) 为准。

| 文档 | 谁必须读 | 内容 |
|---|---|---|
| [TEAM_WORKFLOW.md](./TEAM_WORKFLOW.md) | 所有人 | 角色、brief、派发、三方交叉 review、红线、额度不足代班机制 |
| [GITHUB.md](./GITHUB.md) | 所有人 | 代码提交、GitHub Review、分支与版本控制、环境管理 |
| [DEV_GUIDE_FRONTEND_AGY.md](./DEV_GUIDE_FRONTEND_AGY.md) | 做前端的人（默认 agy，代班时 Grok） | `mobile/` 开发规范 |
| [DEV_GUIDE_BACKEND_CODEX.md](./DEV_GUIDE_BACKEND_CODEX.md) | 做后端的人（默认 Codex，代班时 Grok） | `server/`、contracts、数据库开发规范 |
| [fallback-log.md](./fallback-log.md) | Grok 登记，原执行者补审 | 代班切片清单 |
| [DEPLOY.md](./DEPLOY.md) | 所有人（部署与 CI/CD 时必读） | 预发 / 未来生产拓扑、发布与 CI/CD 范围 |
| [../FLOWS.md](../FLOWS.md) | 所有人（查流程时参考） | 项目 CI/CD、分支晋升、开发协作与核心运行时时序图 |

```mermaid
sequenceDiagram
    participant Grok as Grok
    participant Exec as 执行者
    participant Docs as 规范

    Grok->>Docs: 按 TEAM_WORKFLOW 写 brief
    Docs->>Exec: 按对应 DEV_GUIDE 开发
    Exec->>Docs: 提交 / 发布按 GITHUB.md
```

规范按岗位生效，不按人：谁做前端就遵守前端规范，谁做后端就遵守后端规范。

## 总结

本目录是团队规范入口。做切片时先按 `TEAM_WORKFLOW.md` 写 brief 并组织审核，开发按对应岗位规范执行，提交与分支晋升按 `GITHUB.md`（`dev` → `test` → `main`），远程部署与 CI/CD 按 `DEPLOY.md`。规范按岗位生效，不按人。
