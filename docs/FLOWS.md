# SNK Onchain Agent 项目流程与架构时序图

本文汇总当前仓库已落地的 CI/CD、分支晋升、团队开发协作、本机与预发请求路径，以及钱包、未连接官方价与市场核心运行时调用链。所有流程图均采用 Mermaid `sequenceDiagram` 并与当前代码、工作流和部署脚本逐项核对；详细接口字段与团队细则仍以 [`docs/API_CONTRACT.md`](./API_CONTRACT.md) 及 [`docs/agentTeam/README.md`](./agentTeam/README.md) 为准。

---

## 1. CI（持续集成）

- **触发条件**：向 `dev` / `test` / `main` 发起 `pull_request`，或 `push` 到 `dev`、`feature/**`、`fix/**`；同一分支并发运行自动取消旧任务（`cancel-in-progress: true`）。
- **执行环境**：GitHub 托管 runner（`ubuntu-latest`，非自托管 runner），配套服务容器 `postgres:16-alpine`（映射端口 `55432`），固定 `AGENT_EXECUTION_ENABLED="false"`。
- **对照文件**：[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)、[`scripts/check-all.sh`](../scripts/check-all.sh)、[`mobile/package.json`](../mobile/package.json)。

```mermaid
sequenceDiagram
    participant GH as GitHub 事件
    participant Runner as GitHub 托管 Runner
    participant PG as Postgres 16 服务容器
    participant Checks as check-all 脚本

    GH->>Runner: 触发 CI（PR 到 dev/test/main 或 push 到 dev/feature/fix）
    Note over Runner,PG: ubuntu-latest 与 postgres:16-alpine（55432），AGENT_EXECUTION_ENABLED=false
    Runner->>PG: 等待 pg_isready 健康检查通过
    PG-->>Runner: 数据库就绪
    Runner->>Runner: Checkout、安装 Node 22.22 与 npm 11.21.1
    Runner->>Runner: 分别执行 server 与 mobile 的 npm ci
    Runner->>PG: 执行 server prisma:deploy 应用迁移
    PG-->>Runner: 迁移完成
    Runner->>Runner: 将 deploy/vendor/snk-tradingview-lib 复制到兄弟目录
    Runner->>Checks: 执行 bash scripts/check-all.sh
    Checks->>Checks: server typecheck、lint、test（连 55432 库）、build
    Checks->>Checks: mobile check（lint、typecheck、test、build:web）
    Checks->>Checks: node --test scripts/executor-registry.test.mjs
    alt 全部检查通过
        Checks-->>Runner: 退出码 0
        Runner-->>GH: 上报 lint-test-build 通过
    else 任一步骤失败
        Checks-->>Runner: 非零退出码
        Runner-->>GH: 上报检查失败（不合并、不部署）
    end
```

---

## 2. CD（预发部署）与 `main` 拒绝自动部署

- **触发条件**：`push` 到 `test` / `main`，或手动 `workflow_dispatch`（`environment=test`）；同一分支并发排队不取消（`cancel-in-progress: false`）。
- **运行边界**：
  - 预发部署仅在预发主机自托管 runner（标签 `self-hosted, linux, x64, snk-test`）上运行；`IMAGE_TAG` 取 commit SHA，强制 `AGENT_EXECUTION_ENABLED="false"`。
  - 官方 `deploy/deploy.sh` 会叠加 `deploy/docker-compose.clis.yml` 挂载 `baw` / `gmgn-cli` 的 bind mount，并从主机耐久环境或 `RPC_ENV_FILE` 合并 RPC（不打印、不写入 Git）；许可图表资源经构建上下文打进前端镜像，也不进仓库。预发主机上的路径、RPC 与网关变量属于主机运行时配置，仓库只保留占位；缺必填项时官方 CD 按设计失败退出。
  - 公开访问路径为 UI `/snk-onchain-agent/`、API `/snk-onchain-agent/api/v1/`（健康检查 `/snk-onchain-agent/api/v1/health`）；项目 `frontend` nginx 不占用宿主机 80，由现有共享入口网关接入且不得影响同机已有站点路径。
  - `push` 到 `main` 时由独立 job 明确拒绝（生产主机尚未指定，不会自动部署）；打开 `test` → `main` 的 Compare / PR 也不会触发发布。
- **对照文件**：[`.github/workflows/cd.yml`](../.github/workflows/cd.yml)、[`deploy/deploy.sh`](../deploy/deploy.sh)、[`deploy/docker-compose.yml`](../deploy/docker-compose.yml)、[`deploy/docker-compose.clis.yml`](../deploy/docker-compose.clis.yml)、[`deploy/hook-gateway.sh`](../deploy/hook-gateway.sh)、[`deploy/verify.sh`](../deploy/verify.sh)、[`deploy/api-entrypoint.sh`](../deploy/api-entrypoint.sh)、[`deploy/README.md`](../deploy/README.md)、[`docs/agentTeam/DEPLOY.md`](./agentTeam/DEPLOY.md)。

```mermaid
sequenceDiagram
    participant GH as GitHub 事件
    participant TestRunner as 预发自托管 Runner
    participant Deploy as deploy.sh
    participant Compose as Docker Compose 栈
    participant Gateway as 共享入口网关
    participant Verify as verify.sh
    participant MainRunner as GitHub 托管 Runner

    alt push 到 test 或手动 workflow_dispatch（environment=test）
        GH->>TestRunner: 调度 deploy-test（标签 self-hosted,linux,x64,snk-test）
        Note over TestRunner: IMAGE_TAG=commit SHA，AGENT_EXECUTION_ENABLED=false
        TestRunner->>Deploy: Checkout 后执行 bash deploy/deploy.sh
        Deploy->>Deploy: 准备或复用 deploy/.env 数据库凭证（权限 600，拒绝占位口令）
        Deploy->>Deploy: 校验 AGENT_EXECUTION_ENABLED 关闭（开启则中止）
        Deploy->>Deploy: 合并主机 RPC、校验 CLI 目录，暂存精简图表资源构建上下文并确保 snk-ingress 网络
        Deploy->>Compose: docker compose -f docker-compose.yml -f docker-compose.clis.yml up -d --build --wait
        Compose->>Compose: 启动 db（postgres:16-alpine）并等待健康
        Compose->>Compose: 启动 api（entrypoint 先执行 prisma migrate deploy 再启服务）
        Compose->>Compose: 启动 frontend（nginx 托管静态 H5 并挂载 snk-ingress）
        Compose-->>Deploy: 全部容器健康就绪
        Deploy->>Gateway: 执行 deploy/hook-gateway.sh（备份、写 extra 配置、更新根索引）
        Gateway->>Gateway: nginx -t 校验、nginx -s reload 并等待新 worker 生效
        Gateway-->>Deploy: 共享入口网关已接入（不影响同机已有站点路径）
        Deploy->>Verify: 执行 deploy/verify.sh（BASE_URL=http://127.0.0.1）
        Verify->>Gateway: 校验根索引、同机已有站点路径、UI 200、旧 /mobile 308、API health 200、图表资源、官方报价与 CLI 挂载
        alt 校验通过
            Verify-->>Deploy: 全部断言通过
            Deploy-->>TestRunner: 部署完成
            TestRunner->>Verify: Workflow 独立步再跑一次 verify.sh
            Verify-->>TestRunner: 公开路径校验通过（不等于产品验收）
            TestRunner-->>GH: 上报 deploy-test 成功
        else 校验失败
            Verify-->>Deploy: 返回非零退出码
            Deploy->>Gateway: 恢复备份配置并重新加载网关
            Deploy-->>TestRunner: 中止并失败退出
            TestRunner-->>GH: 上报 deploy-test 失败
        end
    else push 到 main
        GH->>MainRunner: 调度 refuse-prod-until-host-exists（ubuntu-latest）
        MainRunner->>MainRunner: 输出「生产主机尚未指定，不自动部署」并 exit 1
        MainRunner-->>GH: 明确拒绝自动部署生产
    end
```

---

## 3. 分支晋升与授权发布

- **触发条件**：功能或修复从干净的 `dev` 拉出短分支，每一步合入与晋升均须用户明确授权；本图与 [`docs/agentTeam/GITHUB.md`](./agentTeam/GITHUB.md) 互补，突出已落地的 CI / CD 触发节点。
- **核心边界**：合入 `dev` 不等于已部署；预发健康检查 200 不等于产品验收或发布批准；`main` 当前不会自动部署。
- **对照文件**：[`docs/agentTeam/GITHUB.md`](./agentTeam/GITHUB.md)、[`docs/agentTeam/DEPLOY.md`](./agentTeam/DEPLOY.md)、[`.github/workflows/ci.yml`](../.github/workflows/ci.yml)、[`.github/workflows/cd.yml`](../.github/workflows/cd.yml)。

```mermaid
sequenceDiagram
    participant User as 用户
    participant Feat as feature/fix 短分支
    participant CI as GitHub CI
    participant Dev as dev 分支
    participant Test as test 分支
    participant CD as GitHub CD
    participant PreProd as 预发环境（预发主机）
    participant Main as main 分支

    User->>Feat: 授权提交并推送短分支（已过岗位检查与三方审核）
    Feat->>CI: push 触发 CI
    CI-->>Feat: 返回检查结果
    User->>Dev: 授权开 PR（短分支 -> dev）
    Dev->>CI: pull_request 触发 CI
    CI-->>Dev: 检查通过
    User->>Dev: 批准合并到 dev
    Dev->>CI: push dev 触发 CI
    Note over Dev: 合入 dev 不等于已部署，不触发 CD

    User->>Test: 另一次授权：开 PR（dev -> test）
    Test->>CI: pull_request 触发 CI
    CI-->>Test: 检查通过
    User->>Test: 批准合并到 test
    Test->>CD: push test 触发预发 CD
    CD->>PreProd: 自托管 runner 部署并校验 /snk-onchain-agent/
    PreProd-->>User: 可在预发验证（健康检查不替代产品验收）

    User->>Main: 另一次授权：开 PR（test -> main）
    Main->>CI: pull_request 触发 CI
    CI-->>Main: 检查通过
    User->>Main: 批准合并到 main
    Main->>CD: push main 触发 refuse-prod-until-host-exists
    CD-->>Main: 明确拒绝自动部署（待指定生产主机）
```

---

## 4. 开发架构与切片生命周期

- **适用范围**：所有需求切片的派发、开发、三方只读审核与验收；详细岗位约束、代班限额与文件命名见 [`docs/agentTeam/TEAM_WORKFLOW.md`](./agentTeam/TEAM_WORKFLOW.md)、[`DEV_GUIDE_FRONTEND_AGY.md`](./agentTeam/DEV_GUIDE_FRONTEND_AGY.md)、[`DEV_GUIDE_BACKEND_CODEX.md`](./agentTeam/DEV_GUIDE_BACKEND_CODEX.md)。
- **角色边界**：
  - **Grok（PM / 负责人）**：需求澄清、拆片写冻结 brief、派发与跟踪、组织三方审核并综合结论；默认不改产品代码，不验收自己代班的前端代码。
  - **Codex（后端）**：负责 `server/`、`server/prisma/`、`packages/contracts/`、`scripts/`、`docs/API_CONTRACT.md`。
  - **agy（前端）**：只负责 `mobile/`，只读消费 `packages/contracts/`。
  - 同一切片一端一次仅开一个执行会话；执行开关全程保持关闭。

```mermaid
sequenceDiagram
    participant User as 用户
    participant Grok as Grok（PM）
    participant Codex as Codex（后端）
    participant Agy as agy（前端）

    User->>Grok: 提出需求与目标
    Grok->>Grok: 拆切片并写入冻结 brief（跨端拆后端与前端）

    opt 涉及后端或契约变更
        Grok->>Codex: 派发后端 brief（一端一次一个会话）
        Codex->>Codex: 改 server/prisma/contracts/API 契约并跑后端 check
        Codex-->>Grok: 交付 notes、progress、report（含已读规范）
    end

    opt 涉及前端改动
        Grok->>Agy: 派发前端 brief（依赖契约落地后）
        Agy->>Agy: 只改 mobile/ 并跑前端 lint/typecheck/test
        Agy-->>Grok: 交付 notes、progress、report（含已读规范）
    end

    Note over Grok,Agy: 进入三方只读交叉审核（任何人不审自己代码）
    par 三方只读审核
        Grok->>Codex: 审前端改动（契约、错误处理、数据语义）
        Codex-->>Grok: review-codex
    and
        Grok->>Agy: 审后端改动（契约可用性、字段与错误码）
        Agy-->>Grok: review-agy
    and
        Grok->>Grok: 审产品语义、验收覆盖与安全红线
    end

    Grok->>Grok: 综合 review-summary 与 pm-report
    alt 已验收 或 有条件验收
        Grok-->>User: 汇报结论（代班切片最终验收归用户）
        Note over User: 提交、推送、部署须用户另一次授权
    else 退回
        Grok->>Codex: 按 P0/P1/P2 派发修复 brief（或退回 agy）
    end
```

---

## 5. 本机开发启动与请求路径

- **触发条件**：开发者在本机执行 `npm run setup` 初始化环境后，运行 `npm run dev` 启动后端与移动 H5 工作台（仓库唯一前端为 `mobile/`）。
- **核心边界**：后端默认监听 `127.0.0.1:9010`，全局前缀 `/api/v1`；`setup-app.ts` 仅允许本机 Host/Origin（否则 403 `LOCAL_ONLY`），统一校验 DTO 并包装 `{ code, message, data }` 信封。移动 H5 监听 `http://127.0.0.1:8081`，接口只能通过唯一客户端 `@/services/http` 发起。
- **对照文件**：[`package.json`](../package.json)、[`scripts/setup.sh`](../scripts/setup.sh)、[`scripts/dev.sh`](../scripts/dev.sh)、[`server/src/common/setup-app.ts`](../server/src/common/setup-app.ts)、[`mobile/src/services/http.ts`](../mobile/src/services/http.ts)。

```mermaid
sequenceDiagram
    participant Dev as 开发者
    participant Scripts as setup.sh / dev.sh
    participant LocalPG as 本机 Postgres（55432）
    participant API as NestJS API（9010）
    participant H5 as Mobile H5（8081）
    participant Browser as 本机浏览器

    Dev->>Scripts: npm run setup
    Scripts->>Scripts: 复制 .env.example、安装 server/mobile 依赖、prisma:generate
    Scripts->>LocalPG: docker compose up -d --wait 并执行 prisma:deploy
    LocalPG-->>Scripts: 本机开发库就绪

    Dev->>Scripts: npm run dev
    Scripts->>API: 后台启动 server dev（监听 127.0.0.1:9010）
    loop 最多 90 秒轮询健康检查
        Scripts->>API: GET http://127.0.0.1:9010/api/v1/health
        API->>LocalPG: SELECT 1
        LocalPG-->>API: OK
        API-->>Scripts: 200 { status: "ok", database: "connected" }
    end
    Scripts->>H5: 后台启动 mobile Expo Web（http://127.0.0.1:8081）

    Browser->>H5: 打开 http://127.0.0.1:8081
    H5-->>Browser: 返回 Expo H5 应用
    Browser->>API: 经 @/services/http 请求 http://127.0.0.1:9010/api/v1/*
    API->>API: setup-app.ts 校验本机 Host/Origin 与 DTO
    alt Host/Origin 合法
        API->>LocalPG: 按业务模块读写数据或调用供应商
        API-->>Browser: { code: 0, message: "OK", data }（异常返错误码与 data: null）
    else 非本机 Host 或非法 Origin
        API-->>Browser: 403 { code: "LOCAL_ONLY", data: null }
    end
```

---

## 6. 预发 HTTP 请求路径

- **触发条件**：浏览器访问预发公开入口 `http://<preprod-host>/snk-onchain-agent/` 及其同源 API `/snk-onchain-agent/api/v1/*`。
- **核心边界**：
  - 宿主机 80 端口由共享入口网关统一对外服务；本项目 `frontend` 容器不绑定宿主机 80，通过 `snk-ingress` 网络别名 `onchain-agent-frontend-internal` 承接反代。
  - `api` 与 `db` 仅在项目 `internal` 网络内通信，不暴露宿主机公网端口；`api` 容器监听 `0.0.0.0:9010`，`setup-app.ts` 仅放行 `APP_PUBLIC_ORIGIN` 对应 Host/Origin 以及容器内健康检查用 `127.0.0.1` / `localhost`。
- **对照文件**：[`deploy/docker-compose.yml`](../deploy/docker-compose.yml)、[`deploy/nginx-location.conf`](../deploy/nginx-location.conf)、[`deploy/nginx.conf`](../deploy/nginx.conf)、[`deploy/Dockerfile.frontend`](../deploy/Dockerfile.frontend)、[`server/src/common/setup-app.ts`](../server/src/common/setup-app.ts)、[`docs/agentTeam/DEPLOY.md`](./agentTeam/DEPLOY.md)。

```mermaid
sequenceDiagram
    participant Browser as 浏览器
    participant SharedGW as 共享入口网关（宿主机 80）
    participant ProjNginx as 项目 Frontend Nginx
    participant API as 项目 API 容器（internal:9010）
    participant DB as Postgres 容器（internal:5432）

    alt 访问移动 H5 页面或静态资源
        Browser->>SharedGW: GET /snk-onchain-agent/（或静态资源）
        SharedGW->>ProjNginx: 经 snk-ingress 反代至 onchain-agent-frontend-internal:80
        ProjNginx->>ProjNginx: try_files 读取 /usr/share/nginx/html/snk-onchain-agent
        ProjNginx-->>SharedGW: 返回静态资源或 SPA index.html
        SharedGW-->>Browser: 200 HTML / JS / 字体 / 资源
    else 访问已废弃旧路径
        Browser->>SharedGW: GET /snk-onchain-agent/mobile 或 /mobile/
        SharedGW->>ProjNginx: 反代至项目 Nginx
        ProjNginx-->>SharedGW: 308 永久重定向到 /snk-onchain-agent/
        SharedGW-->>Browser: 308 Location: /snk-onchain-agent/
    else 前端同源调用后端 API
        Browser->>SharedGW: GET/POST /snk-onchain-agent/api/v1/*
        SharedGW->>ProjNginx: 经 snk-ingress 反代（保留 Host 与 Forwarded 头）
        ProjNginx->>API: 经 internal 网络 proxy_pass http://api:9010/api/v1/*
        API->>API: setup-app.ts 校验 APP_PUBLIC_ORIGIN 对应的 Host/Origin
        API->>DB: 按需访问内部数据库
        DB-->>API: 查询结果
        API-->>ProjNginx: JSON 统一信封响应
        ProjNginx-->>SharedGW: 透传响应
        SharedGW-->>Browser: 返回 API 响应
    end
```

---

## 7. 钱包连接与持仓

- **触发条件**：前端工作台查询连接状态、发起扫码配对登录/退出、读取当前链身份或原生持仓。扫码登录在预发上同样可用（依赖运行时主机/容器的 `baw` CLI 配置）。
- **核心边界**：
  - `GET /wallet/status` 是当前身份唯一事实源；`CONNECTED` 状态与地址在服务端内存缓存 2 秒并合并在途请求，非连接态与失败不缓存。
  - 服务端通过 `BawService` 仅执行白名单命令（`status`、`address`、`signin`、`verify`、`signout`），凭证明确留在 CLI，不记录原始 stdout/stderr。
  - 未连接（含 `AUTHORIZING`、`CREATING`）访问 `GET /wallet/identity` 或 `GET /wallet/holdings` 固定返回 409 `WALLET_NOT_CONNECTED`、`data: null`，绝不借历史账本回退。
  - `GET /wallet/holdings` 仅返回当前连接钱包的原生 BNB / SOL 链上余额（`coverage: "NATIVE_ONLY"`），不枚举 ERC-20 / SPL / NFT；余额缓存 3 分钟（`maxAgeMs=180000`），按 `chain:scope` 与连接版本分区，读链前后均核对身份。报价来自独立 Chainlink feed，失败为 `null`（不为 `0`）。瞬时 RPC 失败且有同钱包旧快照时返回 200 last-good（保留原 `fetchedAt`、`stale: true`、`refreshError` 并 backoff 15 秒）。
  - `GET /wallet/overview` 等保留入口固定返回 409 `WALLET_DELEGATED`，不调用 `baw`。
- **对照文件**：[`server/src/modules/wallet/wallet.controller.ts`](../server/src/modules/wallet/wallet.controller.ts)、[`wallet.service.ts`](../server/src/modules/wallet/wallet.service.ts)、[`connected-wallet.service.ts`](../server/src/modules/wallet/connected-wallet.service.ts)、[`wallet-identity.service.ts`](../server/src/modules/wallet/wallet-identity.service.ts)、[`holdings.service.ts`](../server/src/modules/wallet/holdings.service.ts)、[`baw.service.ts`](../server/src/modules/wallet/baw.service.ts)、[`mobile/src/features/wallet/hooks/useWalletData.ts`](../mobile/src/features/wallet/hooks/useWalletData.ts)、[`docs/API_CONTRACT.md`](./API_CONTRACT.md)。

```mermaid
sequenceDiagram
    participant Mobile as Mobile 前端
    participant Ctrl as WalletController
    participant Svc as Wallet / Holdings 服务
    participant BAW as baw CLI（白名单）
    participant Chain as 链 RPC 与 Chainlink

    Note over Mobile,BAW: 1) 当前身份事实源与扫码登录 / 退出
    Mobile->>Ctrl: GET /wallet/status
    Ctrl->>Svc: status()（CONNECTED 缓存 2 秒并合并在途）
    Svc->>BAW: execFile baw status（CONNECTED 时再调 baw address）
    BAW-->>Svc: 公开状态与地址（凭证留 CLI，不记原始输出）
    Svc-->>Mobile: 200 { status, login, addresses?, statusError? }

    opt 发起扫码登录与轮询
        Mobile->>Ctrl: POST /wallet/signin
        Ctrl->>Svc: signin()
        Svc->>BAW: baw signin 获取配对信息并后台异步 baw verify
        Svc-->>Mobile: 201 { status: "AUTHORIZING", login }
        loop 处于 AUTHORIZING 时每 2.5 秒轮询
            Mobile->>Ctrl: GET /wallet/status
            Ctrl-->>Mobile: 返回 AUTHORIZING（失败时带 statusError）或 CONNECTED
        end
    end

    opt 退出连接
        Mobile->>Ctrl: POST /wallet/signout
        Ctrl->>Svc: 中止 verify、调 baw signout 并失效服务端缓存
        Svc-->>Mobile: 201 更新后的 WalletStatus（前端清除 holdings 缓存）
    end

    Note over Mobile,Chain: 2) 身份核对与原生持仓读取（按 chain 与 scope 分区）
    Mobile->>Ctrl: GET /wallet/holdings?chain=bsc|solana（或 /wallet/identity）
    Ctrl->>Svc: 先经 ConnectedWalletService.current(chain) 校验 status
    alt 未连接（含 AUTHORIZING/CREATING）
        Svc-->>Mobile: 409 WALLET_NOT_CONNECTED（data: null，不回退账本）
    else 已连接且链地址唯一有效
        Svc->>Chain: 读取原生 BNB/SOL 余额（未过 3 分钟 TTL 可复用余额）
        alt 余额读取成功
            Svc->>Chain: 并行读取 Chainlink BNB/SOL 单价（失败独立返回 null）
            Svc->>Svc: 二次核验当前钱包身份未切换（否则 409 WALLET_CHANGED）
            Svc-->>Mobile: 200 WalletHoldings（coverage=NATIVE_ONLY, maxAgeMs=180000）
        else 瞬时 RPC 失败（TOKEN_RPC_ERROR / RATE_LIMITED）
            Svc->>Svc: 再次核验身份；若有同钱包快照则置 stale=true、refreshError 并 backoff 15 秒
            Svc-->>Mobile: 200 last-good 快照（保留原 fetchedAt）或无快照时 502 报错
        end
    end

    Note over Mobile,Ctrl: 3) 保留拒绝入口
    Mobile->>Ctrl: GET /wallet/overview
    Ctrl-->>Mobile: 409 WALLET_DELEGATED（不读取 baw 会话）
```

### 7.1 未连接官方价与首页价格条

- **触发条件**：首页价格条在未连接（以及已连接但持仓快照缺少对应官方单价）时读取公开的 BNB/SOL 美元单价。该接口已随 `dev`/`test` 上的官方价改动合入（`b2f0c10`）。
- **核心边界**：
  - `GET /api/v1/market/native-prices` 为公开只读接口：无需钱包、无 query，不读取 `GET /wallet/status`、`GET /wallet/holdings` 或 `baw` 会话；响应头 `Cache-Control: no-store`。
  - 两条 Chainlink 喂价都在 BSC，响应固定 `source: "CHAINLINK"`、`quoteChain: "bsc"`；`bnbPriceUsd` / `solPriceUsd` 为字符串或 `null`，`fetchedAt` 为 ISO 时间。
  - 未配置 `BSC_RPC_URL` 返回 409 `TOKEN_RPC_UNSET`；RPC 已配置但两路均不可用返回 502 `NATIVE_PRICES_UNAVAILABLE`；单路失败时仍返回 200，失败字段为 `null`。
  - 不得用 DEX / GMGN 行情顶替官方价，也不得把 `null` 显示成 `0`。前端未连接时价格条只用该接口，`null` 或请求失败显示 `—`；已连接时优先使用持仓快照中的非空官方单价，缺失时再按资产回退到该公开接口。退出登录只清持仓查询缓存，保留公开官方价缓存。
  - `BSC_RPC_URL` / `SOLANA_RPC_URL` 属于主机运行时配置，不入库；官方 CD 会从主机耐久环境或 `RPC_ENV_FILE` 合并进发布，缺必填项时按设计失败退出，无需发布后再另行恢复。
- **对照文件**：[`server/src/modules/market/market-native-prices.service.ts`](../server/src/modules/market/market-native-prices.service.ts)、[`market.controller.ts`](../server/src/modules/market/market.controller.ts)、[`mobile/src/features/wallet/components/WalletNativePricePills.tsx`](../mobile/src/features/wallet/components/WalletNativePricePills.tsx)、[`mobile/src/features/wallet/hooks/useWalletData.ts`](../mobile/src/features/wallet/hooks/useWalletData.ts)、[`docs/API_CONTRACT.md`](./API_CONTRACT.md)。

```mermaid
sequenceDiagram
    participant Mobile as Mobile 首页价格条
    participant Ctrl as MarketController
    participant Svc as MarketNativePrices 服务
    participant Feed as BSC 上的 Chainlink 喂价

    Note over Mobile,Feed: 公开接口，不读钱包会话
    Mobile->>Ctrl: GET /market/native-prices（无 query、无需钱包）
    alt 未配置 BSC_RPC_URL
        Ctrl-->>Mobile: 409 TOKEN_RPC_UNSET（data: null）
    else 已配置 RPC
        Ctrl->>Svc: 并行读取 BNB/USD 与 SOL/USD（两条喂价都在 BSC）
        Svc->>Feed: 查询 Chainlink 官方单价
        alt 至少一路成功
            Feed-->>Svc: 成功路为字符串单价，失败路为 null
            Svc-->>Mobile: 200 source=CHAINLINK、quoteChain=bsc、单价或 null、fetchedAt
        else 两路均不可用
            Svc-->>Mobile: 502 NATIVE_PRICES_UNAVAILABLE（data: null）
        end
    end

    Note over Mobile: 前端展示规则
    alt 未连接
        Mobile->>Mobile: 价格条只用该公开官方价；null 或请求失败显示 —
    else 已连接
        Mobile->>Mobile: 优先用持仓快照里的非空官方单价，缺失时再按资产回退到该公开接口
    end
```

---

## 8. 市场列表、K 线与兑换（执行关闭）

为便于阅读，将市场链路分为「行情列表、发射盘与 K 线」和「代币解析、只读报价与兑换拒绝」两张时序图。所有失败均显式上报错误码或标注来源错误，不以 `0` 或静默空列表掩盖失败。

### 8.1 市场列表、搜索、发射盘与 K 线

- **触发条件**：移动端行情页切换链（`bsc` / `solana`）、搜索代币、查看 BNB Agent 专属发射盘、或在代币详情页加载 TradingView K 线。
- **核心边界**：
  - `GET /market/tokens`：GMGN 1h 活跃榜单（缓存 60s + 宽限 120s，在途合并）。
  - `GET /market/pairs`：DEX Screener 24h 搜索（独立缓存 60s / 100 查询，按流动性最多 15 项）。
  - `GET /market/agent-launches?chain=bsc`：并行拉取 Four Agent、Flap Agent、Gang、Gang V2（缓存 30s）；部分来源失败在 `sources[]` 显式标 `ERROR`，全部失败返回 502 `LAUNCH_UNAVAILABLE`。
  - `GET /market/kline`：默认优先 GMGN（实时 TTL 12s / 宽限 60s；历史窗按周期对齐桶 TTL 300s / 宽限 900s）；仅当无可用 GMGN 缓存且发生允许的限流/超时/不可用/未配置错误时，才返回独立的 GeckoTerminal 完整序列；显式传 `source` 时严格固定来源，绝不混合两家蜡烛。
- **对照文件**：[`server/src/modules/market/market.controller.ts`](../server/src/modules/market/market.controller.ts)、[`market.service.ts`](../server/src/modules/market/market.service.ts)、[`agent-launch.service.ts`](../server/src/modules/market/agent-launch.service.ts)、[`mobile/src/features/market/hooks/useMarketData.ts`](../mobile/src/features/market/hooks/useMarketData.ts)、[`docs/API_CONTRACT.md`](./API_CONTRACT.md)。

```mermaid
sequenceDiagram
    participant Mobile as Mobile 行情页
    participant Ctrl as MarketController
    participant Svc as Market / Launch 服务
    participant GMGN as GMGN CLI（白名单）
    participant DEX as DEX Screener / 发射盘源
    participant Gecko as GeckoTerminal

    alt 1h 活跃榜单
        Mobile->>Ctrl: GET /market/tokens?chain=bsc|solana
        Ctrl->>Svc: trending(chain)（TTL 60s + 宽限 120s）
        Svc->>GMGN: gmgn-cli market trending
        alt 上游成功
            GMGN-->>Svc: 1h 活跃代币集合
            Svc-->>Mobile: 200 MemeMarket（source=GMGN）
        else 上游失败
            Svc-->>Mobile: 宽限内返 stale=true 快照，否则显式 409/429/502
        end
    else 代币搜索（24h）
        Mobile->>Ctrl: GET /market/pairs?q=...&chain=bsc|solana
        Ctrl->>Svc: search(q, chain)（独立缓存 60s）
        Svc->>DEX: 查询 DEX Screener 搜索接口
        DEX-->>Svc: 交易对列表（按流动性最多 15 项）
        Svc-->>Mobile: 200 MarketResult（异常返 502）
    else BNB Agent 专属发射盘
        Mobile->>Ctrl: GET /market/agent-launches?chain=bsc
        Ctrl->>Svc: list()（TTL 30s，在途合并）
        Svc->>DEX: 并行读取 Four Agent、Flap Agent（读链）、Gang、Gang V2
        DEX-->>Svc: 各来源结果或单项错误
        alt 至少一个来源成功
            Svc-->>Mobile: 200 AgentLaunchMarket（sources[] 显式标出 OK/ERROR）
        else 全部来源失败
            Svc-->>Mobile: 502 LAUNCH_UNAVAILABLE
        end
    else K 线加载（不混合蜡烛）
        Mobile->>Ctrl: GET /market/kline?chain&address&resolution&source?
        Ctrl->>Svc: kline(...)
        alt 显式指定 source=GMGN 或 GECKOTERMINAL
            Svc->>GMGN: 仅请求指定供应商（或仅请求 GeckoTerminal）
            Svc-->>Mobile: 返回单一来源序列或显式报错
        else 默认加载（优先 GMGN）
            Svc->>GMGN: 检查缓存并在未冷却时调 gmgn-cli market kline
            alt GMGN 命中缓存或请求成功
                GMGN-->>Svc: GMGN 蜡烛序列
                Svc-->>Mobile: 200 MarketKline（source=GMGN）
            else GMGN 冷却且有宽限内 stale 缓存
                Svc-->>Mobile: 200 GMGN stale=true 缓存保持连续性
            else GMGN 发生允许降级的失败且无缓存
                Svc->>Gecko: 请求独立完整 GeckoTerminal 序列（支持周期且未冷却）
                alt GeckoTerminal 有池且成功
                    Gecko-->>Svc: 纯 GeckoTerminal 蜡烛序列
                    Svc-->>Mobile: 200 MarketKline（source=GECKOTERMINAL）
                else 不可用或无池
                    Svc-->>Mobile: 显式抛出原 GMGN 错误（409/429/502）
                end
            end
        end
    end
```

### 8.2 代币解析、链上只读报价与兑换（执行关闭）

- **触发条件**：用户在快速兑换/行情面板输入合约地址解析代币、请求实时链上报价，或提交兑换确认。
- **核心边界**：
  - `POST /market/quote` 要求当前钱包已连接（经 `ConnectedWalletService.current(chain)`），BSC 仅支持 `BNB` / `USDT` 并行比价 Li.Fi 与 PancakeSwap V2（取输出更高者，相等选 Li.Fi，15 秒窗口）；Solana 仅支持 `SOL` 并通过 Jupiter `/swap/v2/order` 获取只读报价（`unsignedRoute.available=false`）。报价均无行情价回退。
  - `POST /market/swap` 须逐字匹配确认口令 `确认兑换 {amount} {payAsset}`（不 trim）且报价未超 15 秒；校验通过后无论环境开关如何均固定返回 409 `EXECUTION_DISABLED`（`data: null`），不签名、不广播、不调用 `baw`、不写订单。
- **对照文件**：[`server/src/modules/market/market.controller.ts`](../server/src/modules/market/market.controller.ts)、[`market-token.service.ts`](../server/src/modules/market/market-token.service.ts)、[`market-quote.service.ts`](../server/src/modules/market/market-quote.service.ts)、[`market-swap.service.ts`](../server/src/modules/market/market-swap.service.ts)、[`docs/API_CONTRACT.md`](./API_CONTRACT.md)。

```mermaid
sequenceDiagram
    participant Mobile as Mobile 兑换面板
    participant Ctrl as MarketController
    participant TokenSvc as MarketToken / Quote 服务
    participant Wallet as ConnectedWalletService
    participant Chain as 链 RPC 与报价商
    participant SwapSvc as MarketSwapService

    Note over Mobile,Chain: 1) 按地址解析代币
    Mobile->>Ctrl: GET /market/token?chain=bsc|solana&address=...
    Ctrl->>TokenSvc: resolve(chain, address)
    TokenSvc->>Chain: 校验链 ID/mint 与链上 symbol、decimals（不猜 18）
    alt 链上校验通过
        TokenSvc->>Chain: 可选查询 DexScreener 补 name/imageUrl（失败不影响主结果）
        TokenSvc-->>Mobile: 200 MarketToken（pair 固定 null）
    else 地址非法或非有效代币
        TokenSvc-->>Mobile: 400 TOKEN_ADDRESS_INVALID / 404 TOKEN_NOT_FOUND / 409/502 RPC 错误
    end

    Note over Mobile,Chain: 2) 获取只读链上报价（有效期 15 秒）
    Mobile->>Ctrl: POST /market/quote { chain, tokenAddress, payAsset, amount, slippage }
    Ctrl->>TokenSvc: validate 参数并核验当前钱包
    TokenSvc->>Wallet: current(chain)
    alt 钱包未连接或缺少该链地址
        Wallet-->>Mobile: 409 WALLET_NOT_CONNECTED 或 WALLET_ADDRESS_MISSING（data: null）
    else 钱包已连接
        Wallet-->>TokenSvc: 当前链收款地址快照
        alt BSC（BNB / USDT）
            par 并行比价（共享 15 秒窗）
                TokenSvc->>Chain: Li.Fi /v1/quote（先试 fly，仅 404 时再试不限交易所）
            and
                TokenSvc->>Chain: 同区块 PancakeSwap V2 直连 getAmountsOut
            end
            alt 至少一家成功且未超 15 秒
                TokenSvc-->>Mobile: 200 赢家 MarketQuote + 未签名 unsignedRoute（单家失败写入 warning）
            else 两家均失败或超时
                TokenSvc-->>Mobile: 409 QUOTE_UNAVAILABLE（无行情价回退）
            end
        else Solana（仅 SOL）
            TokenSvc->>Chain: RPC 校验 mint 后请求 Jupiter /swap/v2/order（无 taker，不 execute）
            alt 报价有效
                TokenSvc-->>Mobile: 200 MarketQuote（unsignedRoute.available=false）
            else 失败或限流
                TokenSvc-->>Mobile: 409 QUOTE_UNAVAILABLE 或 502 QUOTE_UPSTREAM_*
            end
        end
    end

    Note over Mobile,SwapSvc: 3) 提交兑换（当前发布面执行关闭）
    Mobile->>Ctrl: POST /market/swap { ..., confirmationText, quoteFetchedAt? }
    Ctrl->>SwapSvc: swap(body)
    alt 确认口令未逐字匹配「确认兑换 {amount} {payAsset}」
        SwapSvc-->>Mobile: 409 CONFIRM_REQUIRED（不 trim）
    else quoteFetchedAt 缺失合法性或已达到 15 秒
        SwapSvc-->>Mobile: 409 QUOTE_EXPIRED
    else 校验全部通过
        SwapSvc-->>Mobile: 409 EXECUTION_DISABLED（data: null，不调 baw、不签名、不广播）
    end
```

---

## 9. 其他运行时模块边界说明

以下模块同样遵循「只读检测 / 不自动广播 / 错误显式暴露」原则，具体接口与字段语义详见对应契约文档：

- **钱包活动、Agent Runs 与多钱包委托**：`GET /wallet/activity`、`GET /agent/runs`、`GET /agent/notifications` 按 `walletScope` 分区展示，区分原生历史（如经 `npm run import:baw-mints` 导入的账本与委托回写记录）与本项目运行记录；`POST /wallet/activity/sync`、`POST /agent/reconcile` 与旧 Mint 执行入口固定返回 409 `WALLET_DELEGATED`。本机 `POST /agent/scan` 为无钱包只读检测；跨会话执行委托通过 `/delegation/*` 领取与回写，确认在领取时原子消费，`UNKNOWN` 不自动重放。详见 [`docs/API_CONTRACT.md`](./API_CONTRACT.md)、[`docs/MINT_MONITOR_AGENT.md`](./MINT_MONITOR_AGENT.md) 与 [`docs/MULTI_WALLET_DETECTION_EXECUTION.md`](./MULTI_WALLET_DETECTION_EXECUTION.md)。
- **共享 KOL 观察名单与日报**：`POST /kols/sync-shared` 读取共享名单文件（`KOL_SHARED_WATCHLIST_PATH`）按内容哈希入库快照，`GET /kols/reports` 只读数据库按 Asia/Shanghai 日期返回每日总结与分类要点，不依赖 `XAPI_KEY`；文件缺失或格式非法返回 409 `SHARED_WATCHLIST_UNAVAILABLE` / `SHARED_WATCHLIST_INVALID`。`POST /kols/:id/sync` 为可选 xapi.to 公开推文拉取，未配置 key 时跳过而不报错。详见 [`docs/KOL_SHARED_WATCHLIST.md`](./KOL_SHARED_WATCHLIST.md) 与 [`docs/API_CONTRACT.md`](./API_CONTRACT.md)。
- **狙击手看板（只读观察）**：`/sniper/*`（`GET /sniper/board`、`PATCH /sniper/controls`、`POST /sniper/targets` 及 `arm/disarm/preview/confirm`）用于观察 Four.meme Agent ID 专属新盘；总开关默认关闭，未知条件不当作通过，确认只记录意向而不触发本机链上广播。详见 [`docs/API_CONTRACT.md`](./API_CONTRACT.md) 与 [`server/src/modules/sniper/sniper.controller.ts`](../server/src/modules/sniper/sniper.controller.ts)。
