# 部署与预发环境规范

## 简介

本文约定 `snk-onchain-agent` 的远程部署拓扑、测试（预生产）环境，以及下一步 CI/CD 的范围。代码提交、分支与晋升仍以 [`GITHUB.md`](./GITHUB.md) 为准。本文不替代产品审核；清单和流水线文件就位，不等于已经合入长期分支，也不等于已经对外发布。

## 一、环境与原则

## 1. 目的与适用范围

- 适用于远程测试、预生产，以及未来与之保持一致的生产部署。
- 不覆盖本机开发环境；本机端口、本地 compose 与 example 文件仍见 [`GITHUB.md`](./GITHUB.md) 第 7.1 节。
- 用户已在 2026-11-29（t117u）授权搭建整套 CI/CD，并同意公开路径 `/snk-onchain-agent/`。实施时仍不得抢端口或覆盖已有项目。首次在测试机上的接入与验证用于打通路径，不等于把短分支晋升为正式的 `test` / `main`。

## 2. 当前事实（2026-11-29 核验）

- 远程部署清单在 `deploy/`（Compose、Dockerfile、项目 nginx、共享网关 hook、部署脚本）。GitHub Actions 在 `.github/workflows/ci.yml`（PR / `dev` 检查）和 `cd.yml`（`test` 分支或手动 `workflow_dispatch` 部署到预发；`main` 在生产主机指定前拒绝自动部署）。根目录 `docker-compose.yml` 仍只提供本机 loopback 开发用 PostgreSQL（`127.0.0.1:55432`），不要把它的口令用到预发。
- 应用当前按本机伴随进程设计：NestJS 监听 `127.0.0.1:9010`，并拒绝非本机 Host / Origin（`LOCAL_ONLY`）。唯一前端是 mobile，本机 H5 默认 `127.0.0.1:8081`。这个形态还不能直接放到预发或生产。
- 用户指定的测试（预生产）主机为 `192.168.142.130`，入口 `http://192.168.142.130/`。该机与开发机 PersonalAgent（`192.168.142.132`）在同一网段，SSH（22）可达，HTTP 80 开放，443 未开放。API（9010）、Expo（8081）和数据库端口不对公网开放。
- 该机已有共享入口：Docker Compose 项目 `snk-mark-six` 的 `nginx:1.27-alpine` 网关绑定宿主机 `80`。根路径目前返回项目索引（现只列出 `/mark-six/`）。同机还运行着其他 Compose 项目（如 `snk-double-color-ball-lottery`），不得在部署本项目时覆盖或停掉它们。
- 未来生产主机与域名尚未指定。

## 3. 原则

- **测试环境等同预生产**：测试与未来生产使用同一套应用栈、同一套路径前缀、同一种入口方式（经反向代理对外只暴露 Web 端口）。两端只替换主机、域名、证书和密钥，不另做一套「测试专用架构」。
- **与现有站点共存**：不得占用或改写 `/mark-six/` 等已有路径，不得抢占该机已经绑定的 `80` 端口，不得删除他人容器或数据卷。
- **密钥不入库**：远程 `.env` 只留在服务器上；测试与生产使用彼此独立的凭证，不得沿用本机 `docker-compose.yml` 里的开发口令。
- **实盘默认关闭**：测试环境同样保持 `AGENT_EXECUTION_ENABLED` 关闭。打开实盘或运行 `server/scripts/market-live-swap-execution.mjs`，必须用户单独授权，且不得把开启状态写进镜像、仓库或默认 CI。
- **最小暴露面**：PostgreSQL 和 API 只出现在项目内部网络，不映射到宿主机公网地址。钱包桥接不暴露公网。日志与文档脱敏，不写 `.env` 值、配对码或 RPC / 代理 URL。

## 二、拓扑与分支映射

## 4. 环境与分支

长期分支与晋升规则见 [`GITHUB.md`](./GITHUB.md) 第 5 节。远程环境与之对应如下：

- **本机开发**：工作区或 `feature/`、`fix/` 短分支。只访问 `127.0.0.1` 上的移动 H5 与 API，使用本机开发库。
- **测试（预生产）**：用户授权将 `dev` 晋升到 `test` 后，把 `test` 分支部署到 `192.168.142.130`。计划入口为 `http://192.168.142.130/snk-onchain-agent/`（见第 5 节）。
- **生产**：用户授权将 `test` 晋升到 `main` 后，把 `main` 分支部署到尚未指定的生产主机。应用拓扑、路径前缀与测试环境保持一致。

未授权晋升的分支不得部署到测试机或生产机。合入 `dev` 本身不等于已部署。

```mermaid
sequenceDiagram
    participant User as 用户
    participant DevBr as dev
    participant TestBr as test
    participant TestEnv as 预发 192.168.142.130
    participant MainBr as main
    participant Prod as 未来生产

    User->>DevBr: 批准短分支合入 dev
    User->>TestBr: 授权 dev 晋升到 test
    User->>TestEnv: 授权后部署 test 分支
    User->>MainBr: 授权 test 晋升到 main
    User->>Prod: 授权后部署 main 分支（拓扑与预发一致）
```

## 5. 应用栈（测试与生产必须相同）

远程环境使用独立的部署清单（仓库 `deploy/`），与本机开发用的根目录 `docker-compose.yml` 分开。服务如下：

- **gateway**：项目内 `nginx:1.27-alpine`，对内反代静态资源与 API。
- **frontend**：Expo Web 生产构建的移动 H5（唯一前端）。
- **api**：NestJS，容器内监听，不对外映射端口。
- **postgres**：`postgres:16-alpine`，只挂内部网络与专用数据卷。

路径前缀与同机已有项目保持同一习惯（`/mark-six/` 这类 kebab-case 路径），本项目使用 `/snk-onchain-agent/`，避免与根路径或其他项目冲突：

- `http://192.168.142.130/snk-onchain-agent/`：移动工作台（Expo Web 导出）
- `http://192.168.142.130/snk-onchain-agent/api/v1/`：后端 API（健康检查为 `/snk-onchain-agent/api/v1/health`）

兼容旧路径：`/snk-onchain-agent/mobile` 与 `/snk-onchain-agent/mobile/` 以 308 转到 `/snk-onchain-agent/`。

测试机当前由 `snk-mark-six` 网关占用宿主机 `80`。本项目的 gateway **不**在这台共享主机上再绑定 `80`，而是加入共享 Docker 网络，由现有入口网关把 `/snk-onchain-agent/` 反代进来，并在根路径索引中追加该路径。未来生产若改为独立主机或独立域名，仍使用同一套 compose 与同一路径前缀，需要时再发布 `80`（以及之后的 `443`），只替换 `server_name`、证书和密钥。路径前缀一经首发，不轻易更改，因为它会写进前端构建时的 `base` 与 API 前缀。

若用户要求改用更短路径或独立域名，须在第一次部署前确定，并同步改本文与构建配置。

## 6. 上线前必须完成的改造

下列改动已在工作区落地（尚未提交到长期分支）。已合入的 `HEAD` 仍是本机伴随进程，不能直接对外服务。首次接到 `192.168.142.130` 与局域网 runner 仍须完成并核对。

- **后端**：容器内 `APP_BIND=0.0.0.0`（只暴露给项目网络与 nginx，不映射到宿主机公网）。`APP_PUBLIC_ORIGIN` 未设置时保持本机 `LOCAL_ONLY`；已设置时允许该 origin 的 Host，并始终允许 `127.0.0.1` / `localhost` 以便容器内健康检查。同域反代时前端与 API 同源，不依赖放开的 CORS；若仍需跨域，按环境白名单配置，禁止使用 `*`。
- **前端**：mobile 生产构建使用路径前缀 `/snk-onchain-agent/`（`EXPO_BASE_URL` 与 `EXPO_PUBLIC_BASE_URL` 均为 `/snk-onchain-agent`，无尾部斜杠），API 基址使用同域 `/snk-onchain-agent/api/v1`。`EXPO_PUBLIC_BASE_URL` 用于运行时拼接 `public/` 资源（字体 CSS、TradingView charting library）；本机开发不要设置，以保持 `/fonts/` 与 `/tradingview/` 根路径。不得把本机 `127.0.0.1:9010` 写进预发或生产构建。接入共享网关时，`hook-gateway.sh` 必须等到新 worker 真正开始提供更新后的根索引，再返回成功，避免 `nginx -s reload` 与校验抢跑旧 worker。
- **部署清单**：`deploy/` 下的 Compose、Dockerfile 与 nginx 配置；服务器上权限 `600` 的 `.env`（从 example 生成，使用独立数据库口令）；明确写入 `AGENT_EXECUTION_ENABLED=false`。前端镜像还依赖仓库旁的 `snk-tradingview-lib`（或 `deploy/vendor/snk-tradingview-lib` 中仅含 `package.json` + `dist` 的精简副本），因为 mobile Metro 要从该路径解析 `@snk-tradingview-lib/*`。`deploy/deploy.sh` 会先暂存该上下文再构建；`ci.yml` 会在 GitHub 托管 runner 上把 vendor 副本放到仓库的兄弟目录，以便 `build:web` 能跑通。

## 三、密钥、发布与 CI/CD

## 7. 配置与密钥

- 远程环境的真实配置只存在于对应主机，不进入 Git。权限保持仅为部署用户可读（建议 `600`）。
- 测试与生产必须使用不同的数据库口令、RPC 与第三方密钥。本机开发口令（包括根目录 compose 中的本地 PostgreSQL 口令）不得用于任一远程环境。
- 入库只提交 example 文件。example 只放键名与无害默认值，不从服务器 `.env` 回拷。
- CI 不得读取开发机 `.env`，不得使用生产密钥跑例行检查。密钥只放在 GitHub Secrets 或同等受控位置。

## 8. 发布流程

- 部署对象只能是用户已授权晋升的 `test`（预发）或 `main`（生产）。不得把短分支或未经晋升的 `dev` 直接发到测试机。
- 部署顺序：在目标环境执行 `prisma migrate deploy`，构建并启动 compose 服务，再检查 `/snk-onchain-agent/api/v1/health`。健康检查通过只说明进程起来了，不能代替产品验收，也不能当成已授权发布。
- 部署过程中不运行 `server/scripts/market-live-swap-execution.mjs`，不打开实盘开关。
- 更新前保留可回滚点（镜像标签与数据卷）。回滚不得误用其他项目的备份或数据卷。
- 首次在测试机接入共享网关时，把本项目 location 写入 `/home/josen/gateway-extra/snk-onchain-agent.conf`（由共享网关 `include`），并在根索引中列出 `/snk-onchain-agent/`。不要把路由写进 mark-six 主 `nginx.conf`，也不改写已有项目的反代规则。

## 9. CI/CD（已按授权搭建的清单）

经用户 t117u 授权，按下面范围实施，不超出本文拓扑：

- **CI**（`.github/workflows/ci.yml`）：对合入 `dev` / `test` / `main` 的 Pull Request，以及对 `dev` 与 `feature/**`、`fix/**` 的 push，在 GitHub 托管的 `ubuntu-latest` 上跑 `scripts/check-all.sh`（typecheck、lint、test、相关 build）。CI 中 `AGENT_EXECUTION_ENABLED` 关闭，不跑真实写链脚本。服务端测试使用独立的 PostgreSQL（`test`/`test`，只存在于 CI 作业，映射 `55432`），与本机开发口令、预发口令都不是同一套。
- **CD**（`.github/workflows/cd.yml`）：`test` 分支在用户授权晋升合入后，由标签为 `self-hosted,linux,x64,snk-test` 的局域网 runner 在预发主机执行 `deploy/deploy.sh`，并报告健康检查与 `/mark-six/` 仍然可访问。也可用 `workflow_dispatch` 对测试环境手动触发。GitHub 托管 runner 到不了 `192.168.142.0/24`，所以 CD 不能跑在 `ubuntu-latest` 上。
- **生产**：`main` 的自动部署在生产主机指定前会被拒绝，以免误发到测试机。主机确定后再把同一套清单补进本文「当前事实」。
- 部署脚本会：如缺少 `deploy/.env` 则从 example 生成（权限 600，数据库口令随机生成，不打印）；强制保持实盘关闭；创建或复用外部网络 `snk-ingress`；把共享网关容器接入该网络；把带 `# BEGIN snk-onchain-agent` 标记的 location 写入 `/home/josen/gateway-extra/snk-onchain-agent.conf`（不插入 mark-six 主 `nginx.conf`），并在根索引中列出 `/snk-onchain-agent/`；先备份再 `nginx -t`，失败则回滚配置。若主配置尚无 include 行，`hook-gateway.sh` 会暂时回退到旧的文件内写入并明确提示。
- 分支保护、必要审查人数或「CI 必过才能合并」须用户另行授权后再启用，启用后把规则补进 [`GITHUB.md`](./GITHUB.md) 的「当前事实」。
- 健康检查通过只说明进程和数据库起来了，不能代替产品验收，也不能当成已授权发布。


## 总结

测试环境就是预生产：主机目前是 `192.168.142.130`，与未来生产共用同一套应用栈和 `/snk-onchain-agent/` 路径前缀，只换主机、域名、证书和密钥。该机 80 端口已有共享网关和 `/mark-six/` 等项目，本项目以路径接入，不抢端口、不覆盖已有站点。已合入长期分支的代码仍是本机伴随进程；工作区已有监听与来源限制、前端路径前缀和 `deploy/` 清单，但尚未提交，局域网 runner 也尚未安装。完成提交、runner 注册与首次接入后，预发入口为 `http://192.168.142.130/snk-onchain-agent/`。分支晋升与提交仍按 `GITHUB.md`，健康检查不能代替验收或发布。
