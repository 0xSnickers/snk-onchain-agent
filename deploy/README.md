# 部署与宿主机运行时准备清单

本文档说明测试 / 预发（以及未来的新服务器）一次性宿主机准备步骤，以及官方 CD（`.github/workflows/cd.yml` → `deploy/deploy.sh` → `deploy/verify.sh`）如何自动消费这些不能入库的宿主机材料。

> 生产主机尚未指定。`.github/workflows/cd.yml` 仍拒绝 `main` 分支自动发布；测试与默认发布镜像保持 `AGENT_EXECUTION_ENABLED=false`。

## 1. 网络与公开路径约定

- 容器运行时：Docker Engine + Docker Compose（支持 BuildKit `additional_contexts`），宿主机具备 `bash`、`python3`、`curl`、`openssl`。
- 外部网络：`snk-ingress`（不存在时 `deploy.sh` 会自动创建，也可提前 `docker network create snk-ingress`）。
- 公开路径：
  - UI：`/snk-onchain-agent/`
  - API：`/snk-onchain-agent/api/v1/`
- 与同机已有站点共用共享入口网关时：
  - 本项目前端容器仅挂在 `snk-ingress` 内部别名 `onchain-agent-frontend-internal`，**不要**发布宿主机 80 端口，也**不要**修改或破坏同机已有站点路径的路由。
  - `deploy/hook-gateway.sh` 会把 `deploy/nginx-location.conf` 写入共享入口网关的 extra 目录并保留已有站点路由；网关路径与容器名通过宿主机环境变量或耐久 `deploy/.env` 提供（`GATEWAY_NGINX_CONF`、`GATEWAY_CONTAINER`、`GATEWAY_EXTRA` 为必填项，无宿主机硬编码默认值，缺失时直接报错并提示参考本文档）。
  - 可通过 `GATEWAY_PROTECTED_PATHS` 指定需要保护和发版后冒烟校验的同机已有站点路径（逗号或空格分隔，例如 `/existing-app/`）；`hook-gateway.sh` 还会自动校验改写前已存在的 `location` 块未被误删，可选用 `GATEWAY_ROOT_INDEX_PROJECTS` 显式指定根索引 `Available projects:` 列表（会自动保留 `/snk-onchain-agent/`）。

## 2. 新服务器一次性准备清单

以下三份运行时材料均包含许可文件、本地二进制或密钥，**禁止提交进 git**。所有路径均可通过环境变量（runner 环境或耐久 `deploy/.env`）配置；下文出现的 `/path/to/...` 仅为宿主机目录布局示例。

### 2.1 耐久环境文件与 RPC（`chmod 600`）

在仓库外的持久路径（或持久检出目录）准备 `deploy/.env`（权限 `600`），可从 [`deploy/.env.example`](./.env.example) 复制后填写：

- 数据库：`POSTGRES_USER`、`POSTGRES_PASSWORD`（不要使用 `change-me`）、`POSTGRES_DB`、`DATABASE_URL`
- 应用：`PORT=9010`、`APP_BIND=0.0.0.0`、`APP_PUBLIC_ORIGIN=http://<preprod-host>`（必填真实源地址，含占位符 `<...>` 时 `deploy.sh` 会直接报错退出）、`AGENT_EXECUTION_ENABLED=false`
- 链上 RPC（必填）：
  - `BSC_RPC_URL`（必须为 `https://...` 或本机 loopback `http://127.0.0.1` / `http://localhost`，供 `/api/v1/market/native-prices` 等链路使用）
  - `SOLANA_RPC_URL`（`https://...` 或 `http://...`）
- 可选拆分：也可把 `BSC_RPC_URL`、`SOLANA_RPC_URL` 单独放在 mode `600` 文件中，并通过 `RPC_ENV_FILE=/path/to/api-rpc.env` 指定。
- 可选 `GMGN_API_KEY`：如果未放在下文的 gmgn 状态目录 `.env` 中，也可放在耐久 `deploy/.env` 或 `RPC_ENV_FILE` 里，由 `deploy.sh` 自动合并进 runner `.env`（不打印任何值）。

### 2.2 宿主机 CLI 前缀与状态目录（BAW / GMGN）

官方发布始终同时加载 `deploy/docker-compose.yml` 与 `deploy/docker-compose.clis.yml`，并将以下三个宿主机目录挂载进 `api` 容器：

| 环境变量 | 容器内挂载点 | 用途与要求 | 宿主机示例路径 |
| --- | --- | --- | --- |
| `CLI_HOST_PREFIX` | `/opt/snk-clis:ro` | 必须包含可执行文件 `bin/baw` 与 `bin/gmgn-cli` | `/path/to/snk-clis` |
| `CLI_STATE_BAW_DIR` | `/var/lib/snk-cli-state/baw` | `baw` 持久化状态目录（容器内 `BINANCE_BAW_DIR`） | `/path/to/snk-cli-state/baw` |
| `CLI_STATE_GMGN_DIR` | `/root/.config/gmgn` | `gmgn-cli` 持久化状态与凭据目录（可放 `.env`） | `/path/to/snk-cli-state/gmgn` |

如果任一目录不存在或 `bin/baw`、`bin/gmgn-cli` 不可执行，`deploy.sh` 会直接报错退出，不会静默发布缺少 CLI 的 API 容器。

### 2.3 许可的 TradingView Charting Library 静态资源

K 线页面从 `/snk-onchain-agent/tradingview/charting_library/` 加载静态脚本，但 `mobile/public/tradingview/` 在根 `.gitignore` 中，干净 checkout 不包含该目录。

- 在宿主机持久位置准备许可静态资源目录，确保其中存在哨兵文件：`charting_library/charting_library.standalone.js`（可通过 `snk-tradingview-lib` 的 `sync-assets --to <dest>` 生成，或直接指向包含 `charting_library/` 的持久副本）。
- 用 `TV_ASSETS_DIR=/path/to/tradingview` 告知 `deploy.sh`。
- 构建时 `deploy/Dockerfile.frontend` 通过 Docker `additional_contexts`（`tvassets`）把资源拷入构建阶段镜像的 `mobile/public/tradingview/` 并执行 `npm run build:web`，不会把许可文件写进 git 工作区。

## 3. 环境变量与搜索顺序

`deploy/deploy.sh`、`deploy/hook-gateway.sh` 与 `deploy/verify.sh` 读取配置变量的优先级统一为：**进程环境变量（如 Actions runner env） → 当前工作区 `deploy/.env` → `EXISTING_ENV_FILE` → 默认值**。仓库内脚本不内置任何私有宿主机路径、私有 IP 或同机其他项目名称；缺少必填宿主机值时直接报错退出并指向本文档。

| 变量 | 说明 | Git 默认值 | 宿主机配置示例 |
| --- | --- | --- | --- |
| `APP_PUBLIC_ORIGIN` | 公开访问源（`http(s)://host[:port]`，无路径；必填） | `http://<preprod-host>`（占位符，发版时拒绝） | `http://<preprod-host>`（填入真实源） |
| `EXISTING_ENV_FILE` | 宿主机耐久 `deploy/.env` 路径（用于 runner 临时工作区复用） | 空（可选） | `/path/to/snk-onchain-agent/deploy/.env` |
| `RPC_ENV_FILE` | 独立 RPC 环境文件路径（mode 600） | 空（可选） | `/path/to/snk-onchain-agent-recovery/api-rpc.env` |
| `TV_ASSETS_DIR` | 许可 TradingView 静态资源宿主机目录 | 空（走下方搜索顺序） | `/path/to/tradingview` |
| `TVLIB_ROOT` | `snk-tradingview-lib` 源码/产物根目录（slim 包） | 自动探测 sibling / `deploy/vendor/snk-tradingview-lib` | `/path/to/snk-tradingview-lib` |
| `HOST_TVLIB_ROOT` / `HOST_TVLIB_ASSETS_DIR` | 宿主机持久 `snk-tradingview-lib` 根目录 / 静态资源回退目录 | 空（可选） | `/path/to/snk-tradingview-lib` / `/path/to/snk-tradingview-lib/vendor/tradingview/v28.3` |
| `CLI_HOST_PREFIX` | 宿主机 CLI 前缀目录（必填，需含 `bin/baw`、`bin/gmgn-cli`） | 空（必填） | `/path/to/snk-clis` |
| `CLI_STATE_BAW_DIR` | 宿主机 baw 状态目录（必填） | 空（必填） | `/path/to/snk-cli-state/baw` |
| `CLI_STATE_GMGN_DIR` | 宿主机 gmgn 状态目录（必填） | 空（必填） | `/path/to/snk-cli-state/gmgn` |
| `GATEWAY_NGINX_CONF` | 共享入口网关主 `nginx.conf` 路径（接入网关时必填） | 空（必填） | `/path/to/shared-gateway/nginx.conf` |
| `GATEWAY_CONTAINER` | 共享入口网关容器名（接入网关时必填） | 空（必填） | `<shared-gateway-container>` |
| `GATEWAY_EXTRA` | 共享入口网关 extra 配置目录（接入网关时必填） | 空（必填） | `/path/to/gateway-extra` |
| `BACKUP_ROOT` | 网关修改前备份根目录 | `/tmp/snk-onchain-agent-deploy-backups` | `/path/to/deploy-backups` |
| `INGRESS_NETWORK` | 共享入口网关 Docker 网络名 | `snk-ingress` | `snk-ingress` |
| `GATEWAY_PROTECTED_PATHS` | 需保护并冒烟校验的同机已有站点路径（逗号或空格分隔） | 空（未配置时自动保留已有 `location` 并冒烟根索引列出的已有路径） | `/existing-app/` |
| `GATEWAY_ROOT_INDEX_PROJECTS` | 可选：显式指定根索引 `Available projects:` 列表（自动包含 `/snk-onchain-agent/`） | 空（沿用原有列表并追加 `/snk-onchain-agent/`） | `/existing-app/,/snk-onchain-agent/` |

- **TradingView 静态资源搜索顺序**（未显式设置 `TV_ASSETS_DIR` / `TV_ASSETS_CONTEXT` 时，要求命中 `charting_library/charting_library.standalone.js`）：
  1. `$REPO/mobile/public/tradingview`
  2. `$TVLIB_ROOT/vendor/tradingview/v28.3`（若设置了 `TVLIB_ROOT`）
  3. `$REPO/../snk-tradingview-lib/vendor/tradingview/v28.3`
  4. `DURABLE_TV_ASSETS_DIR`（默认取 `EXISTING_ENV_FILE` 对应仓库的 `mobile/public/tradingview`）
  5. `HOST_TVLIB_ASSETS_DIR`（例如 `/path/to/snk-tradingview-lib/vendor/tradingview/v28.3`）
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
   - 校验根索引包含 `/snk-onchain-agent/` 及所有通过 `GATEWAY_PROTECTED_PATHS` 配置的同机已有站点路径，并对受保护路径（或未显式配置时根索引中列出的其他已有站点路径）做 HTTP 探测（拒绝 `404`/`000`/`502`/`503`）；同时检查 UI、`/mobile` 重定向、`/api/v1/health`。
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
