# 部署与宿主机运行时准备清单

本文档说明测试 / 预发（以及未来的新服务器）一次性宿主机准备步骤，以及官方 CD（`.github/workflows/cd.yml` → `deploy/deploy.sh` → `deploy/verify.sh`）如何自动消费这些不能入库的宿主机材料。

> 生产主机尚未指定。`.github/workflows/cd.yml` 仍拒绝 `main` 分支自动发布；测试与默认发布镜像保持 `AGENT_EXECUTION_ENABLED=false`。

## 1. 网络与公开路径约定

- 容器运行时：Docker Engine + Docker Compose（支持 BuildKit `additional_contexts`），宿主机具备 `bash`、`python3`、`curl`、`openssl`。
- 外部网络：`snk-ingress`（不存在时 `deploy.sh` 会自动创建，也可提前 `docker network create snk-ingress`）。
- 公开路径：
  - UI：`/snk-onchain-agent/`
  - API：`/snk-onchain-agent/api/v1/`
- 与 `mark-six` 共用主机时：
  - 本项目前端容器仅挂在 `snk-ingress` 内部别名 `onchain-agent-frontend-internal`，**不要**发布宿主机 80 端口，也**不要**修改或破坏 `/mark-six/` 路由。
  - `deploy/hook-gateway.sh` 会把 `deploy/nginx-location.conf` 写入共享网关的 extra 目录并保留 `/mark-six/`；如网关路径不同，可通过 `GATEWAY_NGINX_CONF`、`GATEWAY_CONTAINER`、`GATEWAY_EXTRA` 覆盖。

## 2. 新服务器一次性准备清单

以下三份运行时材料均包含许可文件、本地二进制或密钥，**禁止提交进 git**。所有路径均可通过环境变量（runner 环境或耐久 `deploy/.env`）配置；下文出现的 `/home/josen/...` 仅为现有测试机示例。

### 2.1 耐久环境文件与 RPC（`chmod 600`）

在仓库外的持久路径（或持久检出目录）准备 `deploy/.env`（权限 `600`），可从 [`deploy/.env.example`](./.env.example) 复制后填写：

- 数据库：`POSTGRES_USER`、`POSTGRES_PASSWORD`（不要使用 `change-me`）、`POSTGRES_DB`、`DATABASE_URL`
- 应用：`PORT=9010`、`APP_BIND=0.0.0.0`、`APP_PUBLIC_ORIGIN=http://<host>`、`AGENT_EXECUTION_ENABLED=false`
- 链上 RPC（必填）：
  - `BSC_RPC_URL`（必须为 `https://...` 或本机 loopback `http://127.0.0.1` / `http://localhost`，供 `/api/v1/market/native-prices` 等链路使用）
  - `SOLANA_RPC_URL`（`https://...` 或 `http://...`）
- 可选拆分：也可把 `BSC_RPC_URL`、`SOLANA_RPC_URL` 单独放在 mode `600` 文件中，并通过 `RPC_ENV_FILE=/path/to/api-rpc.env` 指定。
- 可选 `GMGN_API_KEY`：如果未放在下文的 gmgn 状态目录 `.env` 中，也可放在耐久 `deploy/.env` 或 `RPC_ENV_FILE` 里，由 `deploy.sh` 自动合并进 runner `.env`（不打印任何值）。

### 2.2 宿主机 CLI 前缀与状态目录（BAW / GMGN）

官方发布始终同时加载 `deploy/docker-compose.yml` 与 `deploy/docker-compose.clis.yml`，并将以下三个宿主机目录挂载进 `api` 容器：

| 环境变量 | 容器内挂载点 | 用途与要求 | 测试机示例路径 |
| --- | --- | --- | --- |
| `CLI_HOST_PREFIX` | `/opt/snk-clis:ro` | 必须包含可执行文件 `bin/baw` 与 `bin/gmgn-cli` | `/home/josen/snk-testhost-clis` |
| `CLI_STATE_BAW_DIR` | `/var/lib/snk-cli-state/baw` | `baw` 持久化状态目录（容器内 `BINANCE_BAW_DIR`） | `/home/josen/snk-testhost-cli-state/baw` |
| `CLI_STATE_GMGN_DIR` | `/root/.config/gmgn` | `gmgn-cli` 持久化状态与凭据目录（可放 `.env`） | `/home/josen/snk-testhost-cli-state/gmgn` |

如果任一目录不存在或 `bin/baw`、`bin/gmgn-cli` 不可执行，`deploy.sh` 会直接报错退出，不会静默发布缺少 CLI 的 API 容器。

### 2.3 许可的 TradingView Charting Library 静态资源

K 线页面从 `/snk-onchain-agent/tradingview/charting_library/` 加载静态脚本，但 `mobile/public/tradingview/` 在根 `.gitignore` 中，干净 checkout 不包含该目录。

- 在宿主机持久位置准备许可静态资源目录，确保其中存在哨兵文件：`charting_library/charting_library.standalone.js`（可通过 `snk-tradingview-lib` 的 `sync-assets --to <dest>` 生成，或直接指向包含 `charting_library/` 的持久副本）。
- 用 `TV_ASSETS_DIR=/path/to/tradingview` 告知 `deploy.sh`。
- 构建时 `deploy/Dockerfile.frontend` 通过 Docker `additional_contexts`（`tvassets`）把资源拷入构建阶段镜像的 `mobile/public/tradingview/` 并执行 `npm run build:web`，不会把许可文件写进 git 工作区。

## 3. 环境变量与搜索顺序

`deploy/deploy.sh` 读取配置变量的优先级统一为：**进程环境变量（如 Actions runner env） → 当前工作区 `deploy/.env` → `EXISTING_ENV_FILE` → 默认值**。

| 变量 | 说明 | 默认值（仅测试机示例） |
| --- | --- | --- |
| `EXISTING_ENV_FILE` | 宿主机耐久 `deploy/.env` 路径 | `/home/josen/0xSnickers/snk-onchain-agent/deploy/.env` |
| `RPC_ENV_FILE` | 独立 RPC 环境文件路径（mode 600） | `/home/josen/0xSnickers/snk-onchain-agent-recovery/api-rpc.env` |
| `TV_ASSETS_DIR` | 许可 TradingView 静态资源宿主机目录 | 见下方搜索顺序 |
| `TVLIB_ROOT` | `snk-tradingview-lib` 源码/产物根目录（slim 包） | 自动探测 sibling / `deploy/vendor/snk-tradingview-lib` |
| `CLI_HOST_PREFIX` | 宿主机 CLI 前缀目录 | `/home/josen/snk-testhost-clis` |
| `CLI_STATE_BAW_DIR` | 宿主机 baw 状态目录 | `/home/josen/snk-testhost-cli-state/baw` |
| `CLI_STATE_GMGN_DIR` | 宿主机 gmgn 状态目录 | `/home/josen/snk-testhost-cli-state/gmgn` |
| `GATEWAY_NGINX_CONF` / `GATEWAY_CONTAINER` / `GATEWAY_EXTRA` | 共享网关配置、容器名与 extra 目录 | `/home/josen/snk-mark-six/nginx.conf` / `snk-mark-six-gateway-1` / `/home/josen/gateway-extra` |

- **TradingView 静态资源搜索顺序**（未显式设置 `TV_ASSETS_DIR` / `TV_ASSETS_CONTEXT` 时，要求命中 `charting_library/charting_library.standalone.js`）：
  1. `$REPO/mobile/public/tradingview`
  2. `$TVLIB_ROOT/vendor/tradingview/v28.3`（若设置了 `TVLIB_ROOT`）
  3. `$REPO/../snk-tradingview-lib/vendor/tradingview/v28.3`
  4. `DURABLE_TV_ASSETS_DIR`（默认取 `EXISTING_ENV_FILE` 对应仓库的 `mobile/public/tradingview`）
  5. `HOST_TVLIB_ASSETS_DIR`（默认 `/home/josen/0xSnickers/snk-tradingview-lib/vendor/tradingview/v28.3`）
  > 若显式设置了 `TV_ASSETS_DIR`（或 `TV_ASSETS_CONTEXT`）但缺少哨兵文件，`deploy.sh` 直接报错，不回退到其他路径。
- **RPC 合并顺序**（当当前工作区 `deploy/.env` 缺少有效值时）：
  - 若显式配置了 `RPC_ENV_FILE`：`RPC_ENV_FILE` → `EXISTING_ENV_FILE` → 进程环境变量。
  - 否则：`EXISTING_ENV_FILE` → 默认 `RPC_ENV_FILE` → 进程环境变量。
  - 合并后仍缺 `BSC_RPC_URL` 或 `SOLANA_RPC_URL`（或格式非法）即报错退出，不打印任何 URL 或密钥值。

新服务器只需把上述路径写入 runner 的环境变量（例如 systemd `Environment=` / runner `.env`）或写入耐久 `deploy/.env`，后续走官方 CD 即可自动复用，无需发布后手工 `docker cp`、补挂 volume 或补 RPC。

## 4. 官方 CD 执行与发布后验证

1. `bash deploy/deploy.sh`：
   - 生成/复用 mode `600` 的 `deploy/.env` 并合并 RPC / 可选 `GMGN_API_KEY`，拒绝占位密码与 `AGENT_EXECUTION_ENABLED=true`。
   - 暂存 slim `tvlib`，解析 `TV_ASSETS_CONTEXT`，校验宿主机 CLI 目录及可执行文件。
   - 执行 `docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.clis.yml up -d --build --wait`。
   - 执行 `deploy/hook-gateway.sh` 与 `deploy/verify.sh`（验证失败自动回滚网关）。
2. `BASE_URL=http://127.0.0.1 bash deploy/verify.sh`（独立校验项）：
   - 保留根索引、`/mark-six/`、UI、`/mobile` 重定向、`/api/v1/health` 检查。
   - 校验 `/snk-onchain-agent/tradingview/charting_library/charting_library.standalone.js` 返回 `200`、JavaScript `Content-Type` 且响应体不是 HTML（防 SPA 回退）。
   - 校验 `/snk-onchain-agent/api/v1/market/native-prices` 返回 `200`、不含 `TOKEN_RPC_UNSET` 且返回 Chainlink 报价结构（不打印 RPC URL）。
   - 通过 Compose 标签自动发现运行中的 `api` 容器（可用 `API_CONTAINER` / `COMPOSE_PROJECT_NAME` 覆盖），检查三个挂载点存在且 `/opt/snk-clis/bin/baw` 与 `/opt/snk-clis/bin/gmgn-cli` 可执行。

## 5. 不部署时的离线自检

- 仅校验宿主机材料与 Compose 配置（不启动容器、不改网关）：
  ```bash
  bash deploy/deploy.sh --check-only
  ```
- 运行离线脚本测试（使用临时目录和 mock，不访问网络、不触碰运行中容器、不打印密钥）：
  ```bash
  bash deploy/deploy.test.sh
  ```
