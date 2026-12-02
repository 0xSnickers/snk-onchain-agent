# API 契约 v0.2


前缀 `/api/v1`。成功 `{ code: 0, message: "OK", data }`；失败 `{ code: "ERROR_CODE", message, data: null }`。业务错误使用有意义 HTTP 状态。GET/DELETE 成功 200；POST 成功 201。仅支持本机单用户会话，CORS 不对外开放，Host/Origin 限制由 `setup-app.ts` 统一实现。

| Method / path | 输入 | data |
|---|---|---|
| GET /health | — | `{ status: "ok", database: "connected", mode }`；实际执行 SELECT 1 |
| GET /wallet/status | — | 当前身份唯一事实源：`{ status, login, addresses?, statusError? }`。状态为 CONNECTED / UNCONNECTED / CREATING / AUTHORIZING；只投影 CLI 状态与公开地址，不返回凭证 |
| POST /wallet/signin | — | 发起本机扫码配对并异步 verify，返回 WalletStatus；官方配对信息只交本机客户端，不写日志 |
| POST /wallet/signout | — | 退出本机 CLI 会话并失效连接缓存，返回 WalletStatus |
| GET /wallet/overview | — | 409 `WALLET_DELEGATED`。不读取 baw 会话 |
| GET /wallet/holdings | chain=bsc/solana，默认 bsc | 当前连接钱包的原生 BNB / SOL 链上余额；`coverage=NATIVE_ONLY`。含 `stale`、`refreshError`、`maxAgeMs`，详见下文；不从账本补余额/身份 |
| GET /market/pairs | q: 1–80 字符，默认 BNB；chain 默认 bsc | `{ source, fetchedAt, query, chain, pairs }` |
| GET /market/native-prices | — | 公开官方 BNB/SOL 美元单价（无需钱包）：`{ source: "CHAINLINK", quoteChain: "bsc", bnbPriceUsd, solPriceUsd, fetchedAt }`；单路失败为 null，两路不可用报错 |
| GET /kols | — | `{ accounts: Kol[], x: { configured, state: "READY" | "OPTIONAL" } }`。`OPTIONAL` 表示未配置 XAPI_KEY，列表和日报仍可用 |
| POST /kols | `{ handle, note? }` | Kol；相同 handle 更新备注，大小写不敏感 |
| DELETE /kols/:id | UUID | `{ removed: true }`，幂等 |

市场 `chain` 枚举：bsc / solana（BNB Chain / SOL）；其余值返回 400。市场值为空时返回 null，零值不等于缺失。USD 由前端格式化；币价未知的余额价值显示 `—`。

`Kol = { id, handle, note, createdAt }`。handle 为 1–15 位 ASCII 字母、数字、下划线；不含 @。note 最多 500 字符，默认空串；额外 body 字段拒绝。
当前身份只由 `GET /wallet/status` 驱动。CONNECTED 状态与地址投影进程内缓存 2 秒，同一在途请求合并；非连接态/失败不缓存，signin/signout 与连接版本变化失效。CLI 凭证只留 CLI。`GET /wallet/identity?chain=bsc|solana&walletScope=...` 返回当前链 `{scope,address,addresses,addressSource:"WALLET_STATUS_ADDRESSES"}`；可选 scope 只用于比对当前身份，不用于选择历史钱包。不匹配为409 `WALLET_CHANGED`；链地址缺失/非法/不唯一为409 `WALLET_ADDRESS_MISSING`。

未连接（含 AUTHORIZING / CREATING）访问 identity / holdings 固定409 `WALLET_NOT_CONNECTED`、`data:null`；status 上游失败明确报错，既有账本或缓存不授予连接身份。`GET /wallet/overview`、`POST /wallet/activity/sync`及旧 Mint 执行入口仍409 `WALLET_DELEGATED`，这是保留入口的拒绝码，不是当前钱包状态。历史活动/运行分区与当前身份分开，见多钱包章节；market 报价/兑换见下文。

市场 pair：`{ chainId, dex, pairAddress, symbol, name, tokenAddress, quote, priceUsd, volume24h, liquidityUsd, change24h, url }`。完整合约地址用于核对，外链固定生成至 dexscreener.com；只取来源搜索集合中按流动性排序最多 15 项。缓存上限 100 个查询、TTL 60 秒、仅进程内。

## 当前持仓快照与 last-good（2026-11-28）

`WalletHoldings` 共享类型位于 `packages/contracts/src/wallet.d.ts`。当前接口每次都返回以下字段；新增字段在共享类型中可选，仅兼容旧快照/旧客户端夹具，不表示服务端可以省略：

- `fetchedAt`：余额成功解析时的 ISO 采样时间。仅更新价格、缓存命中、刷新失败和 backoff 都不重写该时间；不代表本次请求时间。
- `stale: boolean`：本次返回 last-good 且余额刷新失败，或余额年龄达到/超过 `maxAgeMs` 时为 true；成功刷新且未超龄时为 false。15 秒 backoff 内同样保留 stale/失败码。
- `refreshError: string | null`：最近一次余额刷新失败的固定错误码（`TOKEN_RPC_ERROR` / `TOKEN_RPC_RATE_LIMITED`）；成功后为 null。不返回上游原始错误；报价失败独立用 null 表达。
- `maxAgeMs: number`：固定 **180000 毫秒（3 分钟）**，从 `fetchedAt` 起算。`now >= Date.parse(fetchedAt) + maxAgeMs` 即超龄。超龄快照可继续供历史展示，但不是可接受的新鲜余额；连续失败不会延长此期限。客户端也应在本地随时间重新计算超龄。

余额缓存按 chain+当前钱包 scope+连接版本分区，TTL 3 分钟，在途合并；每次请求和读链完成后都核对当前身份。未到余额 TTL 时可仅更新价格；同钱包瞬时余额 RPC 失败可 HTTP200 返回 last-good（保持余额、原时间和旧估值，明确 stale/refreshError），并 backoff 15 秒，内部 fresh 刷新也遵守 backoff。无快照、配置/链错误或非法余额明确失败；身份变化/断开使相应快照失效；status 失败不使用缓存授权本次响应。HTTP200 不保证本次余额 RPC 成功。

当前仅返回已核实的原生币（真实零余额也返回），不枚举 ERC-20 / SPL Token / NFT；缺失 BSC USDT 是未知，不能当作零。`holdersSnapshot=null`、`failures=[]`，刷新失败由 refreshError 表达，不能从空 failures 推断成功。`addressSource=WALLET_STATUS_ADDRESSES`，source 为 BSC_RPC / SOLANA_RPC。`bnbPriceUsd`、`solPriceUsd` 为独立 Chainlink 官方单价，`assets[].valueUsd` 只用该资产对应单价计算；报价缺失/失败为 null，不退回行情价或零。价格 provider 自有缓存及 feed 新鲜度校验，不提供独立报价采样时间，因此 fetchedAt 只描述余额。last-good 返回的旧价格同属历史快照，不能解释为本次成功报价。

## 保留的 NFT metadata 实现（非当前 holdings 路径）

以下是保留源码的图片解析能力说明，当前 `NATIVE_ONLY` 持仓入口不调用它，不承诺枚举或展示 NFT。

- 旧账本 NFT 图片路径的所有权发现可使用同钱包历史回执；它不作为当前 identity / holdings 的身份回退。图片错误与余额错误分别表达。
- 仅对 DexScreener 缺图的 NFT 查询 `contractURI()` 集合图。集合无可用图时，按 ERC-165 检查 ERC-721 / ERC-1155（ABI bytes4 左对齐），优先 `tokenOfOwnerByIndex(owner,0)`、`tokensOfOwner(owner)`。枚举失败时可用同钱包账本中的合法 txHash 读取真实成功交易回执，筛选该合约发给 owner 的 Transfer / TransferSingle / TransferBatch，再以当前 `ownerOf` 或 `balanceOf(owner,id)>0` 核验。回执不是所有权证明，也不信任账本里的数量或 tokenId。
- 仍未发现时，仅查询最近 5000 区块至 owner 的日志（不声称完整历史覆盖）；最多检查最近128条日志、8个候选 tokenId，并核验当前所有权。取不到实际持有 ID 时仅允许集合图，绝不默认 ID=1；日志受限/上游故障明确列为图片失败。确认持有后才调用 `tokenURI(id)` / `uri(id)`；ERC-1155 `{id}` 替换为64位小写十六进制。
- 允许解码 `data:application/json`（base64 或百分号编码，解码上限256 KiB）中的 `image` / `imageUrl` / `image_url`。最终图片必须通过公共 `imageUrl()` sanitizer 和 GMGN 域名屏蔽：HTTPS only、无凭证，拒绝 `http:`、`data:`、`gmgn.ai` 及其子域。内联 SVG 保持 null，不新增图片转存接口。
- 本仓库按本轮 brief 明确允许的 Protocol Labs 公共网关仅为 `https://ipfs.io/ipfs/`、`https://dweb.link/ipfs/`，常量在 `holdings-metadata-uri.ts`。`ipfs://<cid>/...`、`ipfs://ipfs/<cid>/...`、`/ipfs/<cid>/...` 统一改写到前者；metadata HTTP 请求仅在前者返回429/5xx时尝试后者，其他错误不换网关。图片字段只改写到首选网关，不把字段可用性宣称为浏览器加载成功；不使用 Pinata 或其他第三方网关。依据：[IPFS 公共设施](https://docs.ipfs.tech/concepts/public-utilities/)、[ERC-721](https://eips.ethereum.org/EIPS/eip-721)、[ERC-1155](https://eips.ethereum.org/EIPS/eip-1155)。
- metadata 缓存独立：链+小写合约+`collection`/tokenId 分区，有图24小时、缺图1小时、失败60秒，条目上限2000，在途合并。owner发现缓存另含规范化 owner，已确认 ID 60秒后重新验证；无 ID 1小时、失败60秒。NFT整条解析按链+合约+owner合并在途，跨钱包不复用所有权结论。
- RPC 每批≤20、全 provider 并发≤2、单批超时2秒；metadata解析/HTTP并发≤4、每次HTTP（含条件重试）超时2.5秒。整个metadata阶段12秒总预算，排队计入预算，过期不再发起新RPC/HTTP；超时资产保持 null 并列 `HOLDINGS_METADATA_TIMEOUT`。限流列 `HOLDINGS_METADATA_RATE_LIMITED`，其他RPC/JSON/HTTP故障保留明确图片错误，不清空或改写任何余额。

## 错误

| code | HTTP | 触发 |
|---|---|---|
| VALIDATION_ERROR | 400 | DTO / UUID / 查询枚举不合法 |
| LOCAL_ONLY | 403 | 非本机 Host 或不允许的 Origin |
| WALLET_NOT_CONNECTED | 409 | 未连接时请求 identity / holdings / market quote；data:null |
| WALLET_ADDRESS_MISSING | 409 | CONNECTED 但请求链的有效地址缺失/不唯一 |
| WALLET_CHANGED | 409 | scope 不匹配或读取期间身份改变 |
| WALLET_DELEGATED | 409 | overview、原生同步、旧 Mint 执行入口固定拒绝；不是 status |
| EXECUTION_DISABLED | 409 | market swap 精确确认与输入/时间校验通过后固定拒绝，与执行开关无关 |
| LOGIN_IN_PROGRESS | 409 | 已有 signin 请求处理中 |
| INVALID_PAIRING | 400 | verify 的内部配对 ID 不合法 |
| INVALID_LOGIN_URL | 502 | CLI 登录 URL 非预期官方 HTTPS 域名 |
| WALLET_UNAVAILABLE | 502 | baw 缺失、超时或非 JSON |
| provider 错误码（如 NETWORK_ERROR） | 502 | CLI success=false；message 经脱敏，不透传原始输出或凭证 |
| MARKET_UPSTREAM_ERROR | 502 | DEX Screener 非 2xx |
| MARKET_UNAVAILABLE | 502 | DEX 网络或超时 |
| TOKEN_RPC_UNSET | 409 | 服务端未配置对应链 RPC（如 `GET /market/native-prices` 缺少 `BSC_RPC_URL`）；data:null |
| NATIVE_PRICES_UNAVAILABLE | 502 | `BSC_RPC_URL` 已配置但 BNB/USD 与 SOL/USD 两路 Chainlink 官方单价均不可用；data:null |
| REQUEST_FAILED | 对应状态，未知为 500 | 非业务异常；内部细节不发前端 |

尚未实现的 X 授权和同步不注册假接口，`configured` 只表示环境配置存在，并不表示连接或采集成功。


## v0.2 当前钱包日志与 Mint/投研

| Method / path | 契约 |
|---|---|
| GET /wallet/identity | chain=bsc/solana（默认 bsc）、walletScope?；当前 CONNECTED 钱包的 `{ scope, address, addresses, addressSource }`，与 status 同源；未连接409/data:null |
| GET /wallet/activity | type=ALL/TRADE/MINT/TRANSFER/CONTRACT，cursor?=UUID；返回 `{ walletScope, walletAddress, source, items, nextCursor }`，每页 20 |
| POST /wallet/activity/sync | 409 `WALLET_DELEGATED`。流水只经 `npm run import:baw-mints` 入库 |
| GET /agent/config | 开关、间隔、Gas 预算与 rpcConfigured，不返回密钥或 RPC URL |
| GET /agent/runs | limit=1–50（默认 20），cursor?=UUID；返回当前钱包的 `{ walletScope, items, nextCursor }` |
| GET /agent/runs/:id | UUID；Run + 有序 Actions + 确认记录投影，隐藏执行 context；拒绝其他钱包的 Run |
| POST /agent/scan | 空 body，202 `{ id, status, failures }`；本机只读检测，逐来源记录真实结果，无钱包要求 |
| POST /agent/reconcile | 409 `WALLET_DELEGATED`，不调用 CLI |
| GET /mint/candidates | 最近 100 个项目级候选 |
| POST /mint/candidates | chainId=56，完整非零 EVM contractAddress，name?/symbol?/class?/inputData?/autoExecute?；链+合约去重，重复添加不改写权限 |
| POST /mint/free/:id/retry | 409 `WALLET_DELEGATED`，不重放执行 |
| POST /mint/:id/research | 生成真实审计/meta/dynamic/可选 X 数据的简报；缺失明确标注 |
| GET /research/briefs | 最近 50 份项目级简报 |
| POST /research/briefs/:id/confirm-buy | 409 `WALLET_DELEGATED`；离线意图另用 delegation 接口，不在此报价 |
| POST /agent/runs/:id/execute | DTO 校验后409 `WALLET_DELEGATED`，不直接执行 |
| GET /agent/notifications | 当前钱包最近 50 条站内通知 |
| POST /agent/notifications/:id/read | UUID；`{ read: true }` |

日志以当前钱包地址规范化后的 scope 分区，前端 Query key 也包含 scope。历史以 `(walletScope, chainId, txHash)` 去重，返回原生 providerType、规范 type、链、状态、时间（未知为 null）、完整哈希、完整代币合约、精确资产数量、网络费/decimals、采集时间、关联 runIds。MINT 只取钱包明确给出的分类，不猜测普通合约调用。

来源 `BINANCE_AGENTIC_WALLET` 为真实钱包交易历史；AgentRun/AgentAction 为本项目运行记录。原生接口不是所有过去 CLI 调用的完整审计日志，页面明确标注此边界。候选和简报是本机项目级数据，运行和交易历史是钱包分区数据。

执行状态：AWAITING_CONFIRMATION → EXECUTING → SUBMITTED → SUCCEEDED/FAILED。SUBMITTED/BROADCASTED 不代表成功；免费须 receipt 成功、规范区块 hash 一致并有后续确认；付费须订单终态。App 待确认且没有 txHash 时保持等待，不猜测交易。执行中断/超时为 UNKNOWN，禁止自动重试。

真实执行、自动免费 Mint、定时扫描、meme 发现和外部社媒查询默认关闭；本轮保持执行关闭。旧 Mint 直接执行 API 固定拒绝，market swap 按下文固定 `EXECUTION_DISABLED`；保留的执行实现与状态模型不代表可发布广播能力。站外执行通过独立 delegation 领取/回写，UNKNOWN 不自动重放。

保留的执行实现包含零价/零 value/预演/Gas/审计与确认原子消费校验，供后续独立授权评审；本次不启用、不实况验收，也不把 Agent ID 特殊内盘路由降级为普通市价成交。

增量错误：RUN_NOT_FOUND/CANDIDATE_NOT_FOUND/BRIEF_NOT_FOUND（404）；CONFIRM_REQUIRED、CONFIRM_CONSUMED、EXECUTION_DISABLED、WALLET_CHANGED、AGENT_BUSY、CANDIDATE_BUSY、DEV_MODE_OFF、NOT_FREE、PRICE_UNVERIFIED、PRICE_AMBIGUOUS、PREVIEW_RISKY、PREVIEW_EXPIRED、RESEARCH_REQUIRED、TOKEN_HIGH_RISK、AUDIT_CHANGED、EXCLUSIVE_ROUTE_REQUIRES_REVIEW、RPC_NOT_CONFIGURED、RPC_CHAIN_MISMATCH、NOT_A_CONTRACT、GAS_LIMIT_EXCEEDED、ABORTED_INSUFFICIENT_GAS（409）；无效参数（400）；上游不可用/限流/CLI 非预期响应（502），不伪装成成功空列表。

### 登录配对恢复

`GET /wallet/status` 在已有未过期、WAITING 的新配对且旧会话查询失败时，返回 `{ status: "AUTHORIZING", login, statusError: { code, message } }`。AUTHORIZING 不表示 CONNECTED；错误字段明确保留上游失败，前端继续展示官方链接和配对码。无有效配对时仍按原 HTTP 错误返回，不伪装成未连接或空资产。登录成功后不等待旧状态刷新即可解除按钮 loading；用户点击时预留新标签页，成功后跳转原样官方 URL，浏览器拦截时提供显式链接。

## v0.3 SOL / BNB 市场与 KOL 公开推文

| 接口 | 输入 | 返回 |
|---|---|---|
| GET /market/tokens | chain=bsc/solana，默认 bsc | MemeMarket：source=GMGN、chain、interval=1h、fetchedAt、tokens |
| GET /kols/:id/posts | UUID | source=xapi.to、kolId、posts（最近100）、nextCursor、lastSyncedAt、error |
| POST /kols/:id/sync | UUID，body={more?:boolean}，默认false | source=xapi.to、imported（本页观察条数，可能包含更新）、fetchedAt |
| GET /market/kline | chain、完整 address、resolution=30s/1m/5m/15m/1h/4h/1d（默认15m），from?/to? Unix秒，source?=GMGN/GECKOTERMINAL | MarketKline：source、chain、address、resolution、fetchedAt、candles、可选 stale |

MemeToken 含 chain/address/symbol/name/priceUsd/changePercent/volumeUsd/liquidityUsd/marketCapUsd/holders/platform/url；涨跌和成交量为1h；`/market/pairs` 搜索仍为24h数据，页面分开标明窗口。榜单不限 MEME 标签。K 线包含 Unix 秒 time、open/high/low/close（USD）、volumeUsd；最多500根、时间升序去重，毫秒时间规范到秒，畸形OHLC报错，不填充虚构蜡烛。交易价格数据保留源精度。页面按数量级显示：不小于 0.000001 的价格最多 6 位小数并去掉尾随 0，更小的价格继续保留有效数字，不把非零价格收成 0.000000。

GMGN `market trending/kline --raw` 通过固定参数 execFile 执行，接收现有CLI的直接data及code/data格式；私钥不参与读取。市场 service 缓存最多250项，同key在途合并；tokens TTL 60秒、额外 stale 宽限120秒；实时 kline TTL 12秒、额外宽限60秒；to 早于当前120秒的历史窗 TTL 300秒、额外宽限900秒。历史窗按 resolution 对齐时间桶；key含来源、完整chain/address/resolution/from/to（SOL保留大小写）。上游失败时宽限内可返回 `stale=true` 的原快照，保留 fetchedAt，不代表本次供应商成功。

xapi.to仅调用官方能力网关 `https://action.xapi.to/v1/actions/execute` 的 `twitter.user_by_screen_name`、`twitter.user_tweets`，认证头读取服务端XAPI_KEY，不允许前端传任意action/URL。只采集选中账号本人公开推文，忽略其他作者的会话/转推条目，不导入个人关注列表。正文作为普通不可信文本展示，无钱包执行关联。posts含id/kolId/postId/text/authorId/authorHandle/postedAt/likes/reposts/replies/fetchedAt；未知时间/计数为null。先取稳定userId，本页upsert及账号检查点在同一事务提交，唯一键kolId+postId；删除KOL级联删除其推文。失败保留旧数据、记录error，不推进成功时间或分页cursor。每账号60秒冷却，单页最多200条、GET最近100条；未做后台调度。XAPI_NOT_CONFIGURED/KOL_SYNC_BUSY/KOL_NO_MORE（409）、KOL_SYNC_COOLDOWN（429）、KOL_NOT_FOUND（404），上游失败502，不返回伪成功空列表。
默认优先 GMGN；无可用 GMGN 缓存且发生允许的限流/超时/不可用/未配置错误时，可返回独立 GeckoTerminal 全序列（仅其支持周期且未冷却时）。显式 source 会固定供应商，不混合两个来源的蜡烛。GMGN CLI 串行；限流冷却拒绝新 CLI 请求，不自动重试失败调用。错误GMGN_NOT_CONFIGURED（409）、GMGN_RATE_LIMITED（429）、GMGN_UNAVAILABLE/GMGN_INVALID_RESPONSE（502）、INVALID_MARKET_ADDRESS（400）、INVALID_KLINE_RANGE（400）；Gecko 不支持周期为400 `GECKO_UNSUPPORTED_RESOLUTION`、无可用池为404 `GECKO_NO_POOL`。DEX 搜索缓存仍为60秒/100查询，与上述市场缓存分开。

xapi.to Action 网关认证使用官方 CLI 对应的 `XAPI-Key` 头。网关可能以HTTP200返回 `{success:false,error:{code,...}}`；服务端显式映射为XAPI_AUTH_FAILED（409）、XAPI_QUOTA_EXCEEDED（402）、XAPI_RATE_LIMITED（429）或XAPI_UPSTREAM_ERROR（502），不误报成功或空数据，不向页面透传原始敏感错误字段。

### KOL 昵称

`Kol` 新增 `displayName: string | null`，来自 xapi.to profile 的 `name`，不使用示例或推测昵称。未知时前端回退handle。手动同步时对缺少昵称的账号补查profile；稳定userId不匹配时返回KOL_IDENTITY_CHANGED（409），拒绝将观察对象替换为被重新分配handle的账号。昵称与本页推文/成功检查点在同一事务更新，不在页面加载时触发付费profile调用。

### KOL 分类与编辑

`Kol` 的 category 为 DAILY/MEME/AIRDROP/AGENT_WALLET_MINT，默认 DAILY，分别展示为日常关注/MEME/撸空投/Agent Wallet 打新。POST /kols 支持 category；PATCH /kols/:id 接收 `{handle,category}`，返回公开 Kol 字段。重复 handle 返回 KOL_ALREADY_EXISTS（409）。修改分类保留昵称和推文；更换 handle 时清除旧身份和该条目的推文缓存，等待重新同步。UI 保存前显示该行为提示。编辑与同步落库使用同一行锁，旧 handle 的在途同步返回 KOL_CHANGED（409），不会把旧账号推文写到新账号。研究备注入口及展示移除；legacy note 字段仅为兼容保留，不用于分类。

`GET /kols` 的每条 Kol 还包含 `source`（`MANUAL` 或 `SHARED`）、`lastSyncedAt`（无成功同步时为 null）和 `syncError`（最近一次推文同步错误，无则为 null）。`source=SHARED` 表示该 handle 来自共享观察名单；手工添加且未被同 handle 覆盖的账号保持 `MANUAL`。

### 共享观察名单

`POST /kols/sync-shared` 无业务 body。读取 `KOL_SHARED_WATCHLIST_PATH`，未设置时默认 `/home/box/.config/shared/x-mint-bloggers.json`。文件 schema 必须为 `agent-wallet-manager/x-mint-bloggers@1`。分类优先用文件内 `snkKolHint.categoryMap` 的合法值，否则使用：

| 文件分类 | 应用分类 |
|---|---|
| daily | DAILY |
| meme | MEME |
| airdrop | AIRDROP |
| agent_wallet_mint | AGENT_WALLET_MINT |

账号对象为 `{ handle, xUrl, notes, projects[] }`。文件若另有这些字段，一并入库，没有则留空，不编造：顶层 `dailySummary` / `summary` / `digest`、`reportDate` 或 `date`（`YYYY-MM-DD`）、`generatedAt`、`updatedAt`；分类上的 `label`、`summary`、`highlights[]`、`actions[]` / `actionableNotes[]`；账号上的 `summary` / `highlight`、`tweetUrl` / `tweetUrls` / `statusUrl` / `postUrl`、`posts[].url`，以及 `projects` 里的 `https://x.com|twitter.com/{handle}/status/{id}`。handle 可带或不带 `@`，入库为小写且不含 `@`。按 handle 大小写不敏感 upsert 当前行：缺失则创建，已存在则更新 category、note、profileUrl、projects、账号 summary 和 `source=SHARED`。不删除文件里没有的账号，不改昵称、头像、已采集推文或 xapi 检查点，也不调用 xapi。

每次内容哈希变化都会新增一份快照（`KolSharedReport` + 分类段 + 账号行），旧快照保留。相同哈希只补当前行，不复制快照。`reportDate` 是 Asia/Shanghai 日历日：优先文件里的 `reportDate`/`date`，否则用 `generatedAt` 或 `updatedAt` 换算，都没有时用本次入库时刻。账号从文件消失不会抹掉已入库快照。

成功 201，data 为 `{ created, updated, skipped, categories, report }`。`report` 为 `{ id, ingested, reportDate, entries }`。`categories` 是四个应用分类下、文件中有效且唯一的账号数。`skipped` 包含非法 handle、与 xUrl 冲突、未知分类、文件内重复项，以及当前行已与文件一致的账号。文件缺失、不是普通文件或不可读：409 `SHARED_WATCHLIST_UNAVAILABLE`。JSON 非法、schema 不符或超过 500 条：409 `SHARED_WATCHLIST_INVALID`。不以空名单伪装成功。

`GET /kols/reports` 只读数据库，按 `reportDate` 倒序最多 30 个上海日。每天 `latest` 是该日最晚入库的快照，`earlier` 最多 5 份更早快照，`earlierCount` 是该日更早快照总数。快照含 `summary`（每日总结）和 `sections[]`（分类、要点 highlights、可执行备注 actions、账号 note / 出处链接）。不调用 xapi。

`POST /kols/:id/sync` 仍是可选的实时推文拉取。`XAPI_KEY` 未设置或只有空白时返回 200 `{ source:"xapi.to", imported:0, skipped:true, reason:"XAPI_OPTIONAL" }`，不写 `syncError`，不请求上游。配置了 key 之后的错误码不变。观察页不要求先配置该 key。

### 头像与代币图片

- `Kol.avatarUrl?: string | null`：xapi.to 公开资料头像。手动同步时补齐缺少的昵称/头像；更改账号会清除旧头像。
- `MemeToken.imageUrl?` / `MarketPair.imageUrl?`：GMGN `logo` / DexScreener `info.imageUrl`。仅保留 HTTPS 图片 URL。
- 图片由浏览器按需加载，不发送 Referer；缺图或失败回退简称，不以链图标代替代币图片。
- `GET /market/kline/avatar?url=...` 成功为图片字节，不包 JSON 信封；Content-Type 为上游已检查的图片类型，`Cache-Control: public, max-age=1800`。仅接受现有 HTTPS 主机白名单入口；这不承诺逐跳重定向核验或下载前体积限制，相关增强不在本片。失败仍走统一错误信封。

### 按地址解析、链上报价与市场兑换（2026-11-27）

market 提供只读真实报价与未签名路由；本次发布面保留 swap 拒绝入口，始终不签名、不广播、不创建委托意图或出箱。`MarketExecutionProvider` 未注册，执行实现源码仅保留供后续单独授权评审；普通环境开关不能启用市场成交。原 `/market/pairs|tokens|kline` 行为不变。

报价身份只取与 `GET /wallet/status` 同源的 `ConnectedWalletService.current(chain)`：每笔报价读取一次身份快照，供应商请求与路由共用该链地址。非 CONNECTED 返回409 `WALLET_NOT_CONNECTED`，缺少唯一有效链地址返回409 `WALLET_ADDRESS_MISSING`；失败 `data:null`，不读取历史账本补地址。身份/holdings 的现有未连接契约保持409 `WALLET_NOT_CONNECTED`、`data:null`。

- `GET /market/token?chain=bsc|solana&address=<contract-or-mint>`：chain 必填。成功 HTTP200，标准信封的 data 为 `MarketToken`（`packages/contracts/src/market.ts`）。包含 chain、address、symbol、name、decimals、imageUrl、pair、sources、fetchedAt。BSC 地址规范为小写；Solana 保持大小写，并检查 base58 解码长度为32字节。缺失/跨链/非法地址返回400 `TOKEN_ADDRESS_INVALID`，不会尝试另一条链。
- BSC 验证 chainId=56、合约 bytecode 与 ERC-20 `symbol/decimals/totalSupply`；symbol 和 decimals 必须来自 RPC `eth_call`，不猜18。name 不可读时可为 null。Solana 验证 mainnet genesis、原 SPL Token/Token-2022 owner、已初始化 mint 类型及链上 decimals；symbol/name 优先读取并校验 Metaplex PDA 的 owner、discriminator 和 mint。SPL mint 本身无 symbol，缺 Metaplex 元数据时 symbol 为 null，不用 DexScreener symbol 冒充链上字段；Token-2022 内嵌 metadata 扩展本轮未解析。
- RPC 验证通过后，才调用官方 DexScreener REST token 接口补 name/imageUrl；元数据失败不会抹掉成功的 RPC 解析。图片走 `imageUrl()`，仅 HTTPS、无凭证，拒绝 gmgn.ai 及子域；没有则 null。不抓页面，不读取该接口价格用于报价。`pair` 本轮固定 null：解析代币不等于核验当前支付资产的报价路径。Pancake 报价单独提供实际 factory 验证的 pairAddress；Li.Fi 没有可证明的单池地址时保持空字符串。
- `POST /market/quote`：成功 HTTP200（只读 POST 的例外），body 为 `{chain, tokenAddress, payAsset, amount, slippage?}`。BSC 仅 BNB/USDT，Solana 仅 SOL；不匹配返回400 `QUOTE_PAY_ASSET_INVALID`。amount 为正十进制字符串，最多120字符，不接受数值、指数、负数；超出支付资产精度/uint256 范围返回400 `QUOTE_AMOUNT_INVALID`，SOL 还限制为 u64 lamports。slippage 为 `"0.2"|"0.5"|"1.0"`，默认 `"0.5"`，换算20/50/100 bps。
- BSC 保留 PancakeSwap V2 **直接两代币路径**：BNB 视为 WBNB，USDT 使用 Binance Pegged USDT。核对官方 Router 的 factory/WETH 和 factory `getPair`，在同一 RPC 区块调用 `getAmountsOut`。每次重新读取，无报价缓存。相同资产、无直连 V2 池、仅 V3/多跳、revert/无效输出仅使 Pancake 供应商不可用，不代表 Li.Fi 也不可用；两家都失败才返回409 `QUOTE_UNAVAILABLE`，不回退行情价。`minOutAmount` 按整数基点向下取整，最小输出为零则拒绝。
- BSC 同时请求官方 Li.Fi `GET https://li.quest/v1/quote` 并与上述 Pancake V2 比价。只做 `fromChain=toChain=56`；输入为已验证支付精度的 `fromAmount` 最小单位整数，BNB 使用 `0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE`，USDT 请求保持官方 `0x55d398326f99059fF775485246999027B3197955`。`fromAddress/toAddress` 来自上述当前已连接 BSC 钱包身份快照，不硬编码、不读账本。滑点20/50/100 bps映射为0.002/0.005/0.01。
- Li.Fi 先请求 `allowExchanges=fly`；仅官方404无路由时再请求一次去掉此参数的不限交易所报价。429/网络/超时/其他HTTP失败不重试。每笔用户 quote 最多两次 Li.Fi 调用，无轮询；两个请求共用不超过12秒且不超过剩余15秒报价窗的 abort deadline。无 key 仍允许；仅非空环境变量 `LIFI_API_KEY` 加入服务端 `x-lifi-api-key` header，不进 URL、日志、错误、warning 或前端响应。未认证额度按 brief 的2026-11-27探测为75次/2小时，不能据此假定永久额度。
- Li.Fi 校验 action 的链、输入整数、输入/输出地址与已验证 decimals，及返回时存在的 estimate.fromAmount、钱包地址、slippage。官方返回的零地址仅在原生 BNB 输入时视为 Eeee 原生地址别名；ERC-20 不能借此替代。`estimate.toAmount` 必须为正 uint256 十进制整数字符串；`toAmountMin` 存在时验证正整数且不高于输出，缺失则按 `floor(toAmount*(10000-bps)/10000)` 本地计算并明确 warning，最小输出为0则不可用。输出只用链上验证的 token decimals 经整数格式化，绝不用行情价。
- Li.Fi 必须有合法的 `transactionRequest.to/data/value` 才能参与比较，存在的 from/chainId 也须匹配；缺少或非法则视为该供应商未完成。两家成功按同一输入的 `outAmountRaw` 用 BigInt 选更高者，完全相等固定选择 Li.Fi；仅返回赢家整笔报价和该笔路由，绝不混用金额与 calldata。单家失败在成功响应 warning 中给出脱敏原因；两家失败409 `QUOTE_UNAVAILABLE`，message 同时说明两家原因，data=null，无 DexScreener/行情回退。读取期间整体15秒窗过期仍拒绝，不因已有一家的成功而返回过期报价。
- Solana 先经现有 RPC 验证 mainnet/mint/decimals，再请求官方 `GET https://api.jup.ag/swap/v2/order`：`inputMint=So11111111111111111111111111111111111111112`、已验证的 `outputMint`、lamports 整数 `amount`、`slippageBps`。不传 taker、API key，不调用 execute；要求当前 status 含有效 Solana 地址；不构建或伪造交易。使用 Jupiter 的 `outAmount` / `otherAmountThreshold`，后者缺失则 `minOutAmount=null` 并 warning；不从行情价格折算。校验返回输入/输出 mint、输入金额、正整数输出、已知 winning router；空路由/错误/不匹配返回409 `QUOTE_UNAVAILABLE`。HTTP/超时/认证失败502 `QUOTE_UPSTREAM_UNAVAILABLE`，429 为502 `QUOTE_UPSTREAM_RATE_LIMITED`；不自动重试或降级。
- 成功 data 为共享 `MarketQuote`（`packages/contracts/src/market-swap.d.ts`，经 market/index 导出）：chain、tokenAddress、tokenSymbol、tokenDecimals、payAsset、payAmount（原样）、outAmount、outAmountRaw、minOutAmount、feeAmount、可选 feeAsset、dex、可选 venue、routerOrPool、pairAddress、path、source、blockNumber、fetchedAt、expiresAt、warning、可选 unsignedRoute。Pancake BSC `dex=PANCAKESWAP_V2`、`source=BSC_RPC_PANCAKE_V2_GETAMOUNTSOUT`、blockNumber 为 RPC hex；Li.Fi 为 `dex=LIFI,source=LIFI_V1_QUOTE,venue=<官方tool>`（如fly/sushiswap），routerOrPool=transactionRequest.to，pairAddress 与 blockNumber 为空字符串，path 仅为两端地址，不声称完整路径/池/区块；Solana `dex=JUPITER`、`source=JUPITER_SWAP_V2_ORDER`、routerOrPool 为 winning router、pairAddress 为空字符串、path 仅包含两端 mint（不冒充单池/完整跳数），blockNumber 为 contextSlot 十进制串，缺失为空字符串。报价有效窗15秒，读取期间过期则拒绝，不承诺窗口内可成交。
- feeAmount：Pancake/Li.Fi 为 null；Li.Fi 当前不推断平台/路由费，warning 明确费用未知且不含 gas，绝不把 estimate.gasCosts 当成 feeAmount；Solana 仅在官方 `platformFee.amount` 和可核验 feeMint（输入/输出 mint）存在时，用该 mint 的已验证 decimals 格式化，并以 `feeAsset` 标注 mint；其他为 null。不从 feeBps 推算或编造总费。warning 明确转账税、gas、优先费/小费及通道费用未核验/未知，不保证实际到账。
- `unsignedRoute`：`{available,chain,kind,to?,valueWei?,data?,minOutAmount?,minOutAmountRaw?,deadline?,recipient?,transactionBase64?,reason?,warning?}`。Pancake BSC 为 `EVM_CALL`，to 为官方 Router，recipient 使用本次报价的已连接 BSC 钱包身份快照；BNB 编码 `swapExactETHForTokens` 且 valueWei=输入 wei，USDT 编码 `swapExactTokensForTokens` 且 valueWei="0"。calldata 与报价使用同一 minOut/path；deadline 为报价过期时间的 Unix 秒向下取整，最长约15秒。USDT warning 明示需 spender=Router 的足额 allowance，本机不发送 approve。Gas 未估计，需另留 BNB；普通 Router 方法对转账税代币可能 revert。Li.Fi BSC 为 `available=true,kind=EVM_CALL`，to/data 直接来自赢家 transactionRequest（非零40位十六进制地址、至少4字节偶数十六进制calldata），valueWei 由官方十进制或hex value转为十进制uint256字符串，不重编码为Pancake ABI；recipient为同一已连接钱包快照，deadline为报价过期Unix秒向下取整（本地草稿有效期，不声称官方calldata包含此deadline）。minOut 字段与该报价一致；官方最低值缺失时本地计算仅为草稿显示边界，不声称已改写官方calldata。非原生支付warning列出合法的estimate.approvalAddress为spender（缺失则未知），本应用仍不发送approve。quote与route均标明未签名、未广播、税和gas未验证。Solana 保持 `available=false,kind=UNAVAILABLE,reason=SOLANA_UNSIGNED_ROUTE_UNAVAILABLE,transactionBase64=null`，recipient 为已连接 Solana 钱包地址；当前只读报价不构建未签名 Solana 交易，不传 taker、不调用 execute。
- `POST /market/swap`：body 为 quote 输入加 `{confirmationText,quoteFetchedAt?}`；拒绝未知字段，不接受客户端余额、outAmount、calldata、密钥或交易回执。confirmationText 必须逐字等于 `确认兑换 {amount} {payAsset}`，不 trim/重写输入金额，否则409 `CONFIRM_REQUIRED`。保留 quote 输入校验；可选 quoteFetchedAt 为 ISO 时间，未来/超过或等于15秒返回409 `QUOTE_EXPIRED`。
- 上述校验通过后，BSC / Solana 均固定409 `EXECUTION_DISABLED`，message 明示本次发布只提供只读报价；即使进程内执行开关误为 true 也相同。入口不读取余额、不重新报价、不探测 sessions、不消费确认、不写账本/订单、不调用 baw；不存在旧文档中的 fresh HoldingsService 余额门禁、`WALLET_DELEGATED` / `EXECUTION_CHANNEL_UNAVAILABLE` 探测链。错误信封 `data:null`，不返回 txHash/orderId。`MarketSwapResult` 类型和未注册执行源码保留，不代表当前发布面支持成功成交。
- `GET /market/kline/positions` 不在本次发布面：路由与 provider 已卸载，默认返回404；service、calc、测试、DTO 和共享类型保留供后续独立评审，不作为已验收持仓/盈亏能力。
- `server/scripts/market-live-swap-execution.mjs` 是发送精确确认 swap 请求的**真实写操作**，须单独授权，本轮禁止运行。脚本可能访问旧版可执行服务，不能按只读探针验收；根/server npm scripts 与 `scripts/check-all.sh` 的默认核验均不运行它。
- RPC 仅用服务端既有 BSC_RPC_URL/SOLANA_RPC_URL，HTTPS 或 loopback HTTP；拒绝 URL 用户名/密码、fragment。绝不返回或记录 RPC URL/上游原始错误。未配置409 `TOKEN_RPC_UNSET`，非法409 `TOKEN_RPC_INVALID`，非目标主网409 `TOKEN_RPC_CHAIN_MISMATCH`，上游/超时502 `TOKEN_RPC_ERROR`，限流502 `TOKEN_RPC_RATE_LIMITED`。格式正确但无代币/非 mint/不可读 ERC-20 返回404 `TOKEN_NOT_FOUND`。所有失败均 `data:null`。

Li.Fi 依据：[官方报价参数与Step/transactionRequest](https://docs.li.fi/api-reference/get-a-quote-for-a-token-transfer)、[认证与服务端key边界](https://docs.li.fi/api-reference/introduction)。fly仅为可用工具之一，2026-11-27一次探测无路由不代表永久不可用。

Jupiter 依据：[官方 Swap V2（keyless、无 taker quote）](https://developers.jup.ag/docs/swap)、[Order / Execute（阈值、费用、路由与签名边界）](https://developers.jup.ag/docs/swap/order-and-execute)。Pancake calldata 依据：[官方 IPancakeRouter01 ABI](https://github.com/pancakeswap/pancake-swap-periphery/blob/master/contracts/interfaces/IPancakeRouter01.sol)。

官方合约依据：[Pancake Router/WBNB 部署配置](https://github.com/pancakeswap/pancake-smart-contracts/blob/master/projects/exchange-protocol/config.ts)、[V2 Factory 与费率常量](https://github.com/pancakeswap/pancake-swap-sdk/blob/master/src/constants.ts)、[官方 USDT token list](https://github.com/pancakeswap/token-list/blob/main/lists/pancakeswap-extended.json)、[Router getAmountsOut](https://github.com/pancakeswap/pancake-swap-periphery/blob/master/contracts/PancakeRouter.sol)、[Solana mint](https://solana.com/docs/core/tokens)、[Metaplex 链上布局/PDA](https://github.com/metaplex-foundation/mpl-token-metadata/blob/main/programs/token-metadata/program/src/state/metadata.rs)。地址也在 provider 注释中列出。

## BNB Agent 专属发射盘（2026-10-28）

`GET /market/agent-launches?chain=bsc`：仅支持 BNB；其他 chain、额外参数返回400。
返回 `AgentLaunchMarket = { chain: bsc, scope: AGENT_LAUNCHPADS, coverage: BOUNDED_SAMPLE, fetchedAt, tokens, sources }`，领域类型见 `packages/contracts/src/launch.d.ts`，供前后端共享。

- `tokens` 含市场基础字段及 `source=FOUR_AGENT/FLAP_AGENT/GANG/GANG_V2`、`stage=NEW/FINALIZING/MIGRATED`、`progress`（0–100百分数或null）、`marketAddress`、`tokenDeployed`、`evidence`。按BNB完整合约小写去重；Four多个阶段重叠时保留已迁移优先、即将发射其次。价格/市值/数量未知为null，不虚构数据。涨跌/成交量如供应商提供，窗口为24h。
- AI范围由用户确认为TMTN的Agent专属盘，并非AI题材关键词：Four同时提交protocol2004及`openfour.meme.AgentIdExclusive`过滤，响应再次验证链/协议/模板/迁移状态；Flap只读TMTN所用Agent Reader登记；Gang读取Agent平台公开列表。
- Four通过Binance公共Pulse接口每阶段最多100项；Flap同一区块读取最近64个市场（16个一页）；Gang老盘/V2各读取最近100项。有限供应商采样，不表示完整历史或全链覆盖。Flap phase2或进度≥80%、Gang进度≥80%归FINALIZING；Four使用供应商阶段榜单。
- Flap内盘的predictedToken明确标为尚未部署，保留marketAddress，不拿市场合约当作Token。Reader未提供可靠USD指标时保持null；内盘不请求GMGN K线，迁移且已部署后允许查询GMGN。
- `sources[] = { source, status: OK/ERROR, count, error: null | {code,message} }`；部分失败HTTP200但明确标出来源错误，成功空采样仍为OK。全部失败HTTP502 `LAUNCH_UNAVAILABLE`。不透传RPC地址、供应商原始错误或敏感配置。
- 进程内缓存30秒，同一在途请求合并；前端每60秒刷新，失败保留旧数据显示刷新错误。来源并行；外部单次请求上限12秒，Flap整条读链上限25秒。`MARKET_BSC_RPC_URL`可覆盖市场只读RPC，未配置则使用BSC_RPC_URL或公共节点；每次校验chainId=56。该接口不依赖钱包，不触发报价/签名/交易。

## v0.4 多钱包检测与执行委托（2026-10-29）

`POST /agent/scan` 仅本机只读检测，HTTP202，返回 `{id,status,failures}`；本轮检测完成后返回，逐来源/逐候选动作入库，失败时 status=FAILED，不伪装成空成功。无需钱包或账本。`RESEARCH` 同样不依赖钱包。overview、原生同步、旧 Mint retry/confirm-buy/execute 仍409 WALLET_DELEGATED；当前扫码登录和市场只读报价可用，市场 swap 固定409 EXECUTION_DISABLED，不能套用旧的委托身份说明。

| 接口 | 输入 / data |
|---|---|
| GET /delegation/scans | 最近20条无钱包SCAN和有序动作，来源失败与空结果分开展示 |
| GET /delegation/sessions | 执行端数组，id 动态、role=MONITOR/FREE_MINT/PAID、label、isDefault、walletScope、state、paused、heartbeatAt、online |
| POST /delegation/sessions/:id | `{walletScope,state:CONNECTED/UNCONNECTED,paused?}`；id 须已注册（`POST /delegation/executors`）；scope 完整小写 EVM；绑定后不可改绑；地址全局唯一。普通心跳保留 paused。在线判定120秒 |
| POST /delegation/executors | 注册执行端 `{id,walletScope,role,label?,isDefault?}` |
| PATCH /delegation/executors/:id | 更新 label/role/isDefault/paused |
| GET /delegation/outbox | executorId?=动态 id；最近100条；返回 CandidateOutbox，不返回claimToken。超时任务进入UNKNOWN且通知，不重新排队 |
| POST /delegation/candidates/:id/queue | UUID；只读RPC分类后按角色/钱包生成出站项；零价、显式FREE_MINT、非空calldata、可信新鲜holders>100才FREE_MINT，否则PAID_RESEARCH；失败明确报错 |
| POST /delegation/briefs/:id/confirm-buy | `{walletScope,amount,asset:BNB/USDT,slippage?:auto,confirmationText}`；文案严格 `确认买入 {amount} {asset}`，金额>0，绑定默认 PAID 执行端（或请求里的 walletScope），要求15分钟内可用审计/dynamic且severity<4；创建5分钟PAID_BUY意图，无报价/广播。相同意图幂等；已消费/不同意图拒绝 |
| POST /delegation/outbox/:id/claim | `{executorId,walletScope}`；原子领取，校验在线/暂停、角色、scope、候选状态及有效期；仅返回一次claimToken。PAID_BUY确认在领取时原子消费，UNKNOWN/已领取不重放 |
| POST /delegation/outbox/:id/result | `{executorId,walletScope,claimToken,status,txHash?,errorCode?,previewClean?,priceWei?,holders?,previewRequestId?,orderId?,orderStatus?}`；status=SUBMITTED/SUCCEEDED/FAILED/UNKNOWN；免费成功必有clean preview报告/0价/>100holders；付费成功必有订单终态报告。成功需RPC回执核实。结果按钱包隔离、终态不可改写、重复成功幂等；免费成功回写账本失败返回502 LEDGER_SYNC_FAILED，DB结果保留 |

领域声明见 `packages/contracts/src/delegation.ts`。候选名称/符号都不可信；队列不接受命令、URL、凭证、原始stdout。只使用本机Host/Origin规则，无公网回调。前端状态和查询按walletScope分区。历史 `GET /wallet/activity`、`GET /agent/runs`、`GET /agent/runs/:id`、`GET /agent/notifications` 支持可选walletScope：显式 scope 可读当前已连接链身份或已登记/已导入的历史钱包分区，未知为404 WALLET_SCOPE_UNKNOWN；不传保留历史账本默认分区，缺账本为409 LEDGER_MISSING。该历史读取不授权当前身份、持仓或收款地址；`GET /wallet/identity` 只按上文当前连接契约校验 scope，不走此历史分区逻辑。项目级候选/简报/检测记录不属于执行钱包私有数据。

免费回执验证 chainId、receipt成功/规范块/后续确认、from、to、value=0、calldata；付费订单/审计/preview属于执行端报告，RPC仅独立验证其成功交易和发送钱包，不伪称验证了成交数量。WalletActivity来源为GROK_BOT_LEDGER、providerType=DELEGATED，未知资产变化为空且有来源标识。交易时间使用回执块时间；导入只接受实际mintedAt。账本@1支持每条记录的walletScope/可选walletAddress、batchId、holdersSnapshot，兼容顶层默认钱包；按(walletScope,chainId,txHash)事务去重，拒绝scope/地址冲突或无效记录。

错误：EXECUTOR_NOT_CONFIGURED/EXECUTOR_OFFLINE/EXECUTOR_WALLET_BOUND/SESSION_SHARED/EXECUTOR_ROLE、CANDIDATE_PROCESSED、OUTBOX_CONSUMED、CONFIRM_REQUIRED、RESEARCH_REQUIRED、AUDIT_UNAVAILABLE、WALLET_CHANGED、RESULT_CONFLICT、RESULT_UNVERIFIED、GATE_EVIDENCE_REQUIRED、ORDER_NOT_FINAL、TX_ALREADY_IMPORTED（409）；OUTBOX_NOT_FOUND（404）；TX_REQUIRED/VALIDATION_ERROR（400）；LEDGER_SYNC_FAILED（502）；FAIR_MINT_NOT_CONFIGURED/FAIR_MINT_INVALID（409）；RPC来源失败保持原错误，不当作0价。运行方式见 EXECUTOR_RUNBOOK.md。

## v0.5 动态执行端（2026-10-30）

本节取代v0.4中固定w1/w2的约束。ExecutorId为 `^[a-z][a-z0-9_-]{0,31}$`，支持w3/w4和自定义ID，不再从ID推断权限。ExecutorSession增加label（最多80字）、role=MONITOR/FREE_MINT/PAID、isDefault。迁移保留原w1/w2角色和默认路由。

- POST `/delegation/executors`：`{id,walletScope,label?,role,isDefault?}`，201，创建UNCONNECTED钱包，不读取baw或伪造在线。相同ID/地址409 EXECUTOR_EXISTS/SESSION_SHARED。
- PATCH `/delegation/executors/:id`：`{label?,role?,isDefault?,paused?}`，200；ID/钱包地址不可改绑。有效PENDING或CLAIMED/SUBMITTED/UNKNOWN任务存在时，角色变更409 EXECUTOR_BUSY。设置默认在事务内清除同角色旧默认，部分唯一索引保证最多一个。MONITOR不可设执行默认。
- POST `/delegation/sessions/:id`：动态ID，必须事先登记，否则404 EXECUTOR_NOT_FOUND。只更新连接状态和心跳，保留用户暂停；旧paused字段只有与当前值相同时接受，改变须走PATCH（409 EXECUTOR_CONFIG_REQUIRED）。
- GET `/delegation/sessions` / `/delegation/outbox?executorId=`：动态列表与ID过滤；回写仍绑定原executorId、walletScope、claimToken。
- POST `/delegation/candidates/:id/queue`：body可选`{executorId}`；未指定按角色默认选择，无默认且仅一个角色钱包时选该钱包，多个无默认409 EXECUTOR_REQUIRED。离线/暂停不会自动切钱包。已有任务绑定其他明确目标时409 OUTBOX_BOUND，不修改旧队列。
- POST `/delegation/briefs/:id/confirm-buy`：walletScope必须对应已登记PAID角色；前端明确选钱包，变更目标清空确认。未登记404；MONITOR/不匹配角色409 EXECUTOR_ROLE。付费意图仍须精确金额确认且只消费一次。

角色、默认配置、入队和领取共享事务锁，防止并发改角色绕过领取校验；监控钱包无法领取任意执行任务。登记导入客户端仅接受loopback HTTP，完整校验文件，不按ID设置默认，不将enabled同步解释为解除用户暂停。

## Grok 多角色登记数据兼容（2026-10-30）

`executor-registry@1` 的roles支持FREE_MINT、PAID、MONITOR、STANDBY、COLLAB。COLLAB为协作元数据；STANDBY映射本机MONITOR（即使同时出现执行角色，也不作为自动执行端）。非备用项按唯一执行角色FREE_MINT/PAID映射，否则MONITOR；同时指定FREE_MINT与PAID拒绝，不猜测执行权限。

ExecutorSession、POST/PATCH执行端接口增加可选sourceRoles（最多5个去重枚举）、agentId（最多100位字母/数字/点/下划线/连字符，可为null）。导入保留原始Grok角色与Agent ID；本机实际权限仍取role。导入缺少agentId时保留旧值，显式null可清除。UI展示两者，不将COLLAB等同于交易授权。

文件导入只写登记元数据，不写CONNECTED或心跳。首次登记保持UNCONNECTED/heartbeatAt=null，界面显示尚未收到心跳；这不证明远端Grok会话已掉线。只有执行端真实上报心跳后才按本机规则显示在线。

### 旧账本 checksum scope 兼容

账本读取、账本导入和文件回写去重接受EVM地址checksum大小写；比较前统一规范为 `EVM:` + 小写地址。钱包地址确实不同、零地址或畸形scope仍返回LEDGER_INVALID。行级scope同样规范后按钱包过滤，不混入其他钱包合约。接口、数据库和前端Query key仍使用规范小写scope，兼容逻辑不重写历史交易文件。

动态钱包管理查询独立于默认账本身份/配置加载；默认账本失败时保留明确错误，同时仍可查看、编辑和切换已登记钱包。

## 狙击手（2026-11-01）

对照 agentid-sniper 的监视规则，不移植它的全区块扫描、自动铸造、止盈或 Telegram。名单来自币安公开 Pulse 的 Four.meme `openfour.meme.AgentIdExclusive`（NEW / FINALIZING，最多各 100）。MIGRATED 只用来把已经见过的目标标成已开池。手动合约可选 RPC 只读 `eth_getCode`，核对 bytecode 是否包含登记合约 `0x60b9262456de011f7d15a54cdd8c48baaa8b022f`。公开 `holders` 不是 Agent ID 付费钱包数，不能互相代替。未知的上限、钱包数、资金留存、费用或身份保持观察或跳过，不会当成通过。

`GET /sniper/board`：`SniperBoard`。`broadcast` 恒为 false。`coverage=BOUNDED_SAMPLE`。`controls` 默认未武装，进度 65（允许 60–70）、钱包 115（允许 100–130）、单目标 20 USDT、每日 60 USDT，且单目标不能大于每日。`targets[]` 含状态 `WATCHING/NOTIFY_ONLY/THRESHOLD/ARMED/AWAITING_CONFIRM/CONFIRMED/SKIPPED`、`reasons`、`signals`。进程内 30 秒合并刷新。NEW 与 FINALIZING 都失败时，若库里已有目标则 HTTP 200 且 `refreshError` 不为空，不把名单清空；若没有目标则 HTTP 502 `SNIPER_UPSTREAM_ERROR`。某一阶段失败记在 `sources[]`，不丢弃另一阶段的结果。

| 方法 | 行为 |
|---|---|
| PATCH /sniper/controls | 保存总开关和门槛，并按新门槛重算。关闭总开关时，已武装 / 待确认回到门槛态并清掉预览 |
| POST /sniper/targets | `{contractAddress}`。已存在则返回原行。RPC 缺失时身份为未核实；RPC 失败返回 502/409，不把失败写成“不是 Agent ID” |
| POST /sniper/targets/:id/arm | 总开关已武装且状态为 THRESHOLD 才变成 ARMED，否则 409 `SNIPER_DISARMED` 或 `SNIPER_NOT_READY` |
| POST /sniper/targets/:id/disarm | 从 ARMED / AWAITING_CONFIRM 回到 THRESHOLD |
| POST /sniper/targets/:id/preview | `{amount}` USDT，大于 0 且不超过单目标和当日剩余。状态须为 ARMED。写入 5 分钟预览并变为 AWAITING_CONFIRM |
| POST /sniper/targets/:id/confirm | `{amount, asset: "USDT", confirmationText}`。文案必须等于 `确认狙击 {amount} USDT`，且与预览金额一致。原子消费后状态 CONFIRMED，意图 `broadcast: false`、`reason: WALLET_DELEGATED`。过期 409 `PREVIEW_EXPIRED`，文案不对 409 `CONFIRM_REQUIRED`，重复消费 409 `CONFIRM_CONSUMED`，超额 409 `DAILY_CAP` |

免费（显式 0 wei）永远是 `NOTIFY_ONLY`，不能武装。已迁移、超过 48 小时、进度已满、资金被转走、或明确没有上限，状态为 `SKIPPED`。确认按 Asia/Shanghai 自然日累计已记录的 USDT 意图。本接口不调用 baw，不报价，不广播。


## 观察钱包发布排除边界


历史 backfill / live 脚本仅作历史实现记录，不是本片执行指令；本片仅用隔离夹具验证，不操作默认库或受保护名单。

## P0 观察钱包名单（2026-11-27）

独立 `WatchedWallet` 表；与委托钱包身份和 `WalletActivity` 无关，不需要账本或RPC。无默认/示例钱包。不接 GMGN Follow / Tracker；动态采集契约见后续 P1 章节。

| Method / path | 输入 | data |
|---|---|---|
| GET /watch/wallets | 必填 chain=bsc/solana | `{ chain, items: WatchedWallet[], limit: 100 }`，createdAt 倒序，同时间按 id 倒序 |
| POST /watch/wallets | `{ chain, address, label?, note? }` | 新建 `WatchedWallet`，HTTP 201；重复不覆盖 |
| PATCH /watch/wallets/:id | UUID；只允许 `{ label?, note? }` | 更新后的 `WatchedWallet`；地址与链不可改 |
| DELETE /watch/wallets/:id | UUID | `{ id, deleted: true }`，物理删除该名单记录 |

`WatchedWallet`：`{ id, chain, address, addressNormalized, label, note, createdAt, updatedAt }`。时间为ISO字符串。EVM地址校验 `0x`+40位十六进制，展示保存EIP-55 checksum，去重按小写；Solana校验base58解码后为32字节，保留大小写。地址去首尾空白。label≤64、note≤280，允许null或空白以清除（存null），PATCH未传字段保持原值。额外字段拒绝。共享 `WatchChain` 预留ethereum/base，但当前输入只接受bsc/solana。

`(chain,addressNormalized)` 唯一，索引 `(chain,createdAt)`；数据库事务内按链advisory lock序列化去重/计数/插入，单链最多100条（并发请求同样受限）。重复先于上限判断。

错误：400 `VALIDATION_ERROR`（链/地址/长度/类型/UUID/未知字段）；409 `WATCH_WALLET_EXISTS`（已在名单中）、`WATCH_WALLET_LIMIT`（单链100条）；404 `WATCH_WALLET_NOT_FOUND`（更新/删除不存在记录）。数据库故障遵循现有500错误风格，不返回空成功。


## P1 观察钱包动态（2026-11-27，取代上文 P0 的动态占位）


- `GET /watch/activity?chain=bsc|solana&direction=ALL|BUY|SELL&cursor=...`：chain 必填；direction 默认 ALL；cursor 可选。仅合并该链当前名单的动态。
- `GET /watch/wallets/:id/activity?direction=ALL|BUY|SELL&cursor=...`：UUID、同样的筛选与分页，按名单钱包的实际链查询；不存在返回 404 `WATCH_WALLET_NOT_FOUND`。不接受额外 chain 参数。
- `GET /watch/stream?chain=bsc|solana`（可选 `chain`）：本机 SSE 实时推送流（`text/event-stream`），连上立即发送 `event: connected`，当后台采集写入新成交/转账时发送 `event: activity`（`WatchStreamUpdate`），并每 25s 发送心跳注释；不消耗额外链上 RPC，前端收到后直接刷新本机缓存列表。此流不包标准 JSON 信封，断开时移除订阅与心跳；建流前参数错误仍返回普通失败信封。
- 两条 Activity JSON 路由返回共享 `WatchActivityList`：`{ chain, walletId, direction, items, nextCursor, limit:20, state, source:"CHAIN_RPC", fetchedAt, collection, coverage }`。合并流 walletId=null；单钱包为该 UUID。按 blockTime/id 双倒序的键集分页，nextCursor=null 表示此页结束；游标绑定链、钱包、筛选条件，换条件须清空游标。游标不是 RPC 分页，也不会触发历史回填。
- `items` 为 `WatchedWalletEvent`：id、walletId、`wallet:{id,address,label}`、chain、txHash、logIndex、blockTime、direction、tokenAddress、tokenSymbol/tokenName/imageUrl、amountRaw/amountUi/valueUsd、counterparty、source、fetchedAt、explorerUrl。时间为 ISO 字符串，金额为精确十进制字符串。数量表示该钱包的**有符号变化**（正入负出），不代表成交量/余额；未知字段为 null，EVM 未读取 decimals 时 amountUi=null。Solana 原生代币 tokenAddress=`native`。浏览器链接固定生成到 solscan.io / bscscan.com。
- imageUrl 经过现有 `imageUrl()` 的 HTTPS/凭证清洗，并拒绝 gmgn.ai 及子域。本次不请求市场图片/估价，symbol/name 除原生 SOL 外为 null，imageUrl/valueUsd 为 null；调用方按合约/glyph 回退。不输出持仓、盈亏、胜率或聪明钱标签。

状态与错误必须分别展示：

- `NO_WALLETS`：该链没有观察钱包（RPC 配置仍先检查）。
- `COLLECTING`：至少一个钱包尚未成功采集，或正在追赶持久化游标；items 可含已采集记录，不得显示“已采集无交易”。
- `EMPTY`：所有钱包有成功采集且已追赶完成，本页/当前筛选无匹配事件；仅代表下述有限覆盖，不能称“该地址从未交易”。
- `READY`：成功采集且本页有事件。
- `collection[]`：walletId、lastAttemptAt、lastSuccessAt、nextRunAt（可为 null）、catchingUp。顶层 fetchedAt 为所选钱包中最近成功采集时间，items 自带各自实际入库采集时间；不是行情时间或缓存读取时间。
- 任一所选钱包采集失败，动态 API 返回失败 envelope，**不返回空成功或悄悄漏掉失败钱包**；特例：当仅发生瞬时限流 `WATCH_RPC_RATE_LIMITED` 且该钱包已有历史成功采集与非空本地缓存时，返回 `state="READY"`、已缓存 `items` 及 `warningCode="WATCH_RPC_RATE_LIMITED"`（缓存为空时仍返回 502）。名单 CRUD 不受 RPC 状态影响；缓存不删除，后续成功采集清除作业错误。
- RPC 节流与备用池：可选配置逗号分隔的 `SOLANA_RPC_FALLBACK_URLS` / `BSC_RPC_FALLBACK_URLS`（同源 HTTPS/loopback 安全校验），遇 429 标记当前节点冷却并切备用重试（现有实现不保证冷却节点完全停止请求，也不保证逐 endpoint 链验证）；批量 JSON-RPC 按 ≤8 条分片节流，后台轮询按前端活跃度自适应降频（活跃 45s / 空闲 10~15min，页面访问时自动唤醒当日同步）。
- WebSocket 实时订阅（默认开启，可设 `WATCH_WS_ENABLED=false` 关闭）：通过 `SOLANA_RPC_WS_URL` / `BSC_RPC_WS_URL`（或自动将主 RPC 升为 `wss://`）订阅已监控钱包（Solana `logsSubscribe(finalized)`、BSC `eth_subscribe("logs")`）；检测到链上新动静时按需唤醒当日采集任务（BSC 延迟 32s 等待 64 块安全缓冲），WebSocket 在线时空闲兜底轮询降至 30 分钟。
- HTTP 409 `WATCH_RPC_UNSET`（文案 `RPC UNSET`）、`WATCH_RPC_INVALID`（配置不安全）；HTTP 502 `WATCH_RPC_CHAIN_MISMATCH`、`WATCH_RPC_RATE_LIMITED`、`WATCH_RPC_ERROR`、`WATCH_RPC_DATA_UNAVAILABLE`（交易/区块数据缺失）、`WATCH_STORAGE_ERROR`（本地持久化失败）。错误只包含固定脱敏文案，不转发上游 message/body/URL。DTO、非法/跨筛选游标为 400 `VALIDATION_ERROR`。

采集边界与分类：

- Solana：校验 mainnet genesis；仅对名单地址调用 finalized `getSignaturesForAddress` / `getTransaction(encoding=jsonParsed,maxSupportedTransactionVersion=1)`。首次取最近 10 条签名（含失败签名计入覆盖），随后持久化 head/before/target 分页追赶，排空到旧 head 才更新 head；重启恢复，不丢弃中间满页。coverage=`SOLANA_LATEST_10_THEN_INCREMENTAL`。该地址签名索引不承诺覆盖仅引用 ATA 而未引用 owner 的全部历史。
- Solana 成功交易按 owner 聚合 SPL pre/postTokenBalances 的 mint 净变动，source=`SOLANA_RPC_TOKEN_BALANCE_DELTA`；明确的 System Program transfer（含 inner instructions）为 `SOLANA_RPC_SYSTEM_TRANSFER`，不拿 SOL 余额差猜 gas/rent/交易。失败交易不生成成交，null 交易或缺必要 metadata 不推进游标，而是明确报错重试。一次交易可产生多条资产事件，零净变动无事件。
- BSC：核对 chainId=56，仅扫描比最新区块落后 64 块的有界窗口。首次从最近 100 个安全区块开始，每次最多 10 块，仅按用户名单地址的 sender/receiver topics 调 `eth_getLogs`；持久化 nextBlock 增量追赶。source=`BSC_RPC_ERC20_TRANSFER`，coverage=`BSC_RECENT_100_BLOCKS_THEN_INCREMENTAL_ERC20`。核对区块 hash/时间，排除 ERC721、removed、零变动及自转；不扫描完整区块，不包含原生 BNB、内部调用和全部历史。64 块缓冲降低重组风险，不提供深度重组回滚承诺。
- P1.1 仅在下述已验证 swap 证据成立时标 `BUY`/`SELL`；其余为 `TRANSFER`，**不把转入/转出等同买入/卖出**。BUY/SELL 筛选可能诚实为空。UNKNOWN 为契约预留。不以行情信息推断方向。

P1.1 RPC swap 解码（2026-11-27）：

- Solana 的 PumpSwap 解码支持程序 `pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA` 的 `buy` / `buy_exact_quote_in` / `sell`，source=`SOLANA_RPC_PUMPSWAP_SWAP`。依据官方 [IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump_amm.json)：8字节 discriminator 分别为 `66063d1201daebea` / `c62e1552b4d9e870` / `33e685a4017f83ad`，随后两个 LE u64；buy 兼容24/25字节，sell 为24字节。核对账户槽位的 user signer、两种 mint、用户 token account、池 vault、SPL Token/Token-2022 program 和 self program。必须在同次调用的直接子 CPI 中找到用户→池与池→用户的两条实际 token 转账，并核对指令数量约束；用户 token account 所有权来自 RPC token balances 或明确的 initializeAccount 指令。嵌套调用还要求 stackHeight、完整的运行时调用栈，以及 swap 与全部祖先调用的 `Program … success`；被捕获的失败 CPI 或祖先回滚不算成功。仅程序出现在交易中、对向余额变化、单腿转账均不成立。
- Solana 仍沿用 `token:<mint>` 的 owner/mint 有符号净变化，正数且已证明收到腿为 BUY，负数且已证明付出腿为 SELL；不将 swap 数量改写为净变化，不新增虚构成交量。同 mint 同交易有已解码的相反方向时保守保持 TRANSFER。临时 WSOL 的收付可证明另一条腿，但缺少 pre/post 净变化时不虚构 WSOL/native 事件；已有原生 System transfer 只有精确匹配下述原生报价证据才可升级，gas/rent 不解码成买卖。Jupiter RouteV2 支持范围见下文；Raydium、独立 Orca、Meteora 和其他未核验布局不在本轮解码范围。Pump.fun 联合曲线支持范围见下一条。
- Pump.fun 联合曲线程序 `6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P`，source=`SOLANA_RPC_PUMPFUN_BONDING_SWAP`，依据官方 [pump.json IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json) 与仓库摘录夹具。支持 `buy_v2` / `buy_v3`（`b817ee6167c5d33d` / `07051dc4f5176550`）、`buy_exact_quote_in_v2` / `buy_exact_quote_in_v3`（`c2ab1c46684d5b2f` / `e1f7501ed5b38488`）、`sell_v2` / `sell_v3`（`5df6823ce7e940b2` / `1c92de7726c469d5`）。两 LE u64 后买入带 OptionBool（单 bool struct），长度严格25；固定 base 的 buy 仍要求 partial_fill=false，exactQuote 允许 true/false，但实际 quoteFlow 必须 >0 且 <= spendable_quote_in，base 到账 >= min_tokens_out；卖出严格24。公共槽位1/2=mint、3/4=token program；v2 的 curve=10、curve ATA=11/12、user signer=13、user ATA=14/15，v3 为5、6/7、8、9/10。v2 买入 self=26/system=24/fee=23，卖出25/23/22，ATA program=5；v3 self=16/system=14。观察地址必须为官方 user 槽位且为 message signer，完整 runtime trace 与 RPC 指令逐项匹配，swap、祖先和证据 CPI 全部 committed。
- Pump SPL quote 路径继续要求四个 token account 的 owner/mint 无冲突且互异、两条直接 SPL CPI、两个 mint 的观察净变动符号一致，quote 最大花费包含直接 quote 费用，base 指定数量与 quote 最小到账约束不变。WSOL quote 的原生路径允许共用 quote ATA，但 base 用户/curve ATA 必须互异且验证 owner/mint。买入 quote 仅累加 Pump 的 committed 直接 System CPI `user → bonding_curve`；wrap、tip、router 同级转账不借作报价。卖出可用官方 curve 账户 pre/post lamports 减少量，但仅在完整交易中不存在其他可能写该 curve 的调用时使用（直接 token CPI 仅以 authority 引用 curve 可接受）；不使用 owner lamports、TradeEvent 或程序日志文案。当前不透明 router 祖先同样引用 curve 的 SellV3 无法排除其他写入，故本轮真实嵌套卖单保守保持 TRANSFER。原生证据成立后只升级符号一致的 base token 净事件；已有原生事件还须精确匹配直接 System CPI 的 logIndex、方向和报价总量才升级，不新增卖出到账事件。经典 `buy` / `buy_exact_sol_in` / `sell` 仍不支持。`distribute_fee_to_holders`（`623691610246ad2b`）和 Anchor event CPI（`e445a52e51cb9a1d`，保留256字符 data 上限）永不作为买卖证据。
- Jupiter 只支持 `JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4` 的 RouteV2（`bb64facc31c4af14`），source=`SOLANA_RPC_JUPITER_ROUTE_SWAP`。依据 [RouteV2 布局](https://docs.rs/carbon-jupiter-swap-decoder/latest/src/carbon_jupiter_swap_decoder/instructions/route_v2.rs.html) 与 [Carbon decoder](https://carbon.sevenlabs.org/decoders/jupiter-swap)：前10槽为 user_transfer_authority、用户source/destination token account、source/destination mint、两个token program、optional destination token account、event_authority、self。slot7为self表示None；非None目前仅接受用户destination本身。要求签名者为观察钱包（无需为手续费支付者）、mint不同、两个用户账户owner/mint核实、Token/Token-2022 program、Route及祖先成功。只读固定参数前缀，不猜 route_plan 的 Swap enum；仅沿 Route 子树累计 committed token CPI，核实实际 source outflow == in_amount，destination inflow >0 且 >= quoted_out_amount*(10000-slippage_bps)/10000（整数）。Orca 仅作为该已证明 Route 下的 CPI hop，不宣称独立支持。目标 mint 正净额标 BUY，源 mint 负净额标 SELL；源为临时 WSOL且无 token净事件时，仅精确匹配 owner→source账户的原生 System transfer 身份与金额才标 SELL。后续 DepositForSwap 等转出不改写观察净额：真实 USDC +251810878 保持该数量，不能替换为swap毛到账13042571753。
- 后续采集对 destination=owner、close owner=钱包的 Token/Token-2022 closeAccount，通过闭合账户自身 pre/post lamports、完整 committed trace、明确 System funding / WSOL token 流重建退回 lamports，不能证明就跳过close补记。新建并同交易关闭的自有 WSOL账户将明确wrap funding与已证明退款相抵，剩余退款 source=`SOLANA_RPC_TOKEN_CLOSE`、logIndex=`native:close:<外层index>[:<内层index>]`，始终为 TRANSFER。不包含交易fee，也不从 owner余额差补齐程序直接移动的lamports。因此这是明确资金流覆盖，不承诺等于钱包含gas的总SOL净变化。旧wrap/rent/tip/缺close原生碎片保留原有金额、身份和TRANSFER；本轮回填不插入close、不删除、不重写历史数量。未接入或抓取 GMGN / DexScreener。

- BSC 保持 chainId=56、64块滞后。
  - 当使用 Alchemy 索引时，增量与按日采集通过 `alchemy_getAssetTransfers`（`external` + `internal` + `erc20`）按地址拉取，并在每笔交易内按 `(txHash, tokenAddress)` 聚合有符号净变动（原生 BNB 使用 `tokenAddress="native"`，合并税费拆分转账与 BNB 退款）。默认仅输出 `TRANSFER`，source 为 `BSC_RPC_NATIVE_TRANSFER` / `BSC_RPC_ERC20_TRANSFER`，不把对向净额或同交易任意 Swap topic 当成已验证方向，不补推测的成交数量/报价/历史 USD。
  - **H3 隔离**：默认采集不再调用通用 `classifyEvmDexSwaps`；`BSC_RPC_DEX_SWAP` 已从 BSC 已验证升级允许列表移除。通用实现保留供后续独立收紧与验收；仅 topic 匹配不能证明事件地址、ABI、官方 factory 或钱包与池的资金关系。既有历史记录本片不回写/删除，旧来源标签不构成新的已验证证明。严格 V2、严格 Pump / Jupiter 不受该隔离影响；通用 Solana 的现有代码与资格本片保持原状，不视为本片新增验收结论。
  - 当 `BSC_RPC_URL` 为非 Alchemy 普通节点时，回退至既有 10 块窗口按钱包 topic 的 `eth_getLogs` 与直连 PancakeSwap V2 校验（`source="BSC_RPC_PANCAKE_V2_SWAP"`）。RPC 错误保持既有明确错误，不作空成功。
- 缓存只允许“更强证据”升级：同 `(walletId,chain,txHash,logIndex)`、tokenAddress、amountRaw 匹配，现有 direction=TRANSFER 且新结果来自上述对应链的解码 source，才原子更新 direction/source。不改 ID、数量、blockTime、fetchedAt 或分页位置；已验证 BUY/SELL 不降级、不翻转，解码失败或不支持则保持原值。正常采集的重放沿用原租约与事务；一次性 `server/scripts/watch-swap-decode-backfill.mjs` 对 brief 指定现有 Solana 钱包的全部缓存 txHash 重拉已配置 RPC（jsonParsed、finalized、maxSupportedTransactionVersion=1），必须包含今日三笔夹具交易，不再仅取最新10/20笔。每笔只经 upgradeWatchSwaps 条件更新已有TRANSFER，不插入记录、不修改游标/名单/任务；逐笔区分外部与本地失败，输出脱敏摘要及历史身份/金额核对结果。此为缓存覆盖，不承诺链上全历史。
- 响应字段与两个动态路由不变；无新增市场/钱包历史供应商、价格、图片或绩效估算。可通过 source 验证方向来自具体 RPC 解码器。

持久化、并发与删除：

- `WatchedWalletEvent` 字段见共享类型；幂等键 `(walletId,chain,txHash,logIndex)` 是按观察视角分区的等价键，避免同一交易涉及两条观察地址时相互覆盖。EVM logIndex=`log:<整数>`；Solana SPL=`token:<mint>`（交易内 owner/mint 的净变动）、原生=`native:<外层index>[:<内层index>]`，不是虚构的 Solana 链上日志序号。索引按 chain/blockTime/id、walletId/blockTime/id。
- 单实例串行调度，PostgreSQL advisory lock 保护全局 claim；作业逐钱包唯一，120 秒租约/token fencing 防并发 worker/旧 worker 提交。RPC 单次 5 秒超时，一轮最多 10 个 Solana 交易或 10 个 BSC 区块；成功后通常 30 秒，追赶中 1 秒。失败指数 backoff 从 15 秒到 15 分钟；events/checkpoint/成功状态同事务提交，失败不推进游标，不丢缓存；进程中断后过期租约可恢复。
- 删除名单时，**该钱包全部缓存事件和采集作业一并外键级联删除**，含已通过 API 展示过的缓存；不保留“已移除钱包”或回收站。不会删除其他钱包同交易的事件。
- 迁移 `20261127010000_watched_wallet_events` 仅新增上述两表和约束。`server/scripts/watch-activity-smoke.mjs` 使用隔离 PostgreSQL schema 验证幂等、并发租约、事务回滚、重启、分页及删除隔离，不操作真实名单，不监听第二个 Nest 服务。

RPC 依据：[Solana signatures](https://solana.com/developers/docs/rpc/http/getsignaturesforaddress)、[Solana transaction/metadata](https://solana.com/developers/docs/rpc/http/gettransaction)、[EVM JSON-RPC](https://ethereum.org/developers/docs/apis/json-rpc/)。


## P1 观察钱包成交补齐（2026-11-27，覆盖前述无价格/图片与嵌套 SellV3 的限制）

两条 Activity 路由、分页、筛选与原有净变动字段不变。新增可空字段：

- `tradeId`：同一 txHash 内的已核实指令身份，例如 `pump:1:4` / `jupiter:4`；跨钱包仍各自分区。同一净事件关联多次兑换时不填成交详情。
- `tradeAmountUi`：该事件资产的正数兑换执行数量；`amountUi` 仍是钱包有符号净变动。Jupiter 后续 DepositForSwap 可使二者不同：USDC 净入 251.810878，但该 Route 实际收到 13042.571753 USDC；不改写净变动。
- `quoteTokenAddress` / `quoteTokenSymbol`、`quoteAmountUi`（Total）：该事件对应兑换的另一侧资产及正数数量。原生 SOL 地址为 `native`。`priceQuote` 为 `quoteAmountUi / tradeAmountUi`，单位为报价资产/该事件资产，使用整数有理数截取36位小数。双方事件的报价资产互为对侧，配合 tradeId 可组合为一笔兑换。报价不是 USD；`valueUsd` 本轮继续 null，不将 USDC 强行按1美元计价，不采用当前市价冒充历史价格，无盈亏字段。
- `metadataSource` / `metadataFetchedAt` / `metadataErrorCode`：元数据来源、独立采样时间及脱敏上游错误。来源 `DEXSCREENER` 只用于名称/符号/图片，不参与方向或历史估价；缺失字段为 null。元数据失败不会清空链上事件，错误保存在对应事件。

Pump native SellV3 增加严格的自 CPI 交叉证明：保留官方账户槽位、签名者、参数边界、base token 直接 CPI、完整 committed runtime trace；仅接受直接成功 Pump self-CPI 的 Anchor event 前缀 `e445a52e51cb9a1d` + 官方 TradeEvent `bddb7fd34ee661ee`，唯一账户必须为官方 event-authority PDA `Ce6TQqeHC9p8KetsN6JsjHK7UTZk7nasjjnr7XxXp9F1`。独立有界读取事件（391/399字节的已核验布局），常规指令解码仍保持256字符上限。核对 mint/user/时间/非buy/实际 token数量/quote数量/费用向上取整/买回费用向下取整；仅支持无 shareholders、cashback、holder rewards、mayhem 的 native quote 子集。验证 `net = gross - fee - creatorFee`、曲线账户减少 `net + buybackFee`、官方买回收款账户增加 `buybackFee`，以及随后用户自有WSOL账户的准确包装数量、初始化与可完整重建的成功close。任何一项缺失/冲突仍为 TRANSFER；不信任 router 日志或钱包总余额差，既有 isolated-curve 证明仍只提供方向，不据此猜净成交金额。

上述证据成立后，升级对应 base token SELL，并新增一条独立稳定身份的 SOL BUY `native:pump:<外层index>[:<内层index>]`，source 仍为 `SOLANA_RPC_PUMPFUN_BONDING_SWAP`；这是 Pump 直接 lamport 到账证据，不是 System transfer 的伪造序号。wrap/rent/tip 保持 TRANSFER。Total/价格仅在同一条已核实指令上有准确双侧数量时填入，不从同txHash的任意相反净变动拼凑。新字段只回填匹配钱包/链/txHash/logIndex/token/amountRaw、且方向/source与当前解码证据一致的记录；不翻转旧 BUY/SELL，不改历史金额、时间、ID或分页位置。

元数据使用 [DexScreener 官方 API](https://docs.dexscreener.com/api/reference) 的 `/tokens/v1/{chain}/{addresses}`（每批≤30），按精确 chain+mint 匹配 base/quote 名称；pair 图片仅归属 base。缺图再用官方 `/token-profiles/latest/v1`、`/token-profiles/recent-updates/v1` 的精确地址 `icon`，不构造猜测的logo URL。只保留无凭证HTTPS，屏蔽 gmgn.ai及子域，不用链logo冒充代币。独立chain/mint缓存≤2000项，有名称和图24小时、部分/无结果1小时、错误60秒；全provider串行并合并排队请求，每次HTTP4秒。限流停止当前批次后续请求，保留明确错误。正常采集与一次性受控脚本均可补齐已入库事件。

迁移 `20261127020000_watch_trade_details` 只对 WatchedWalletEvent 添加9个可空列；通过非交互 `prisma migrate deploy` 应用。`server/scripts/watch-activity-trades-live.mjs` 只处理已存在的受保护钱包，优先重拉三笔验收交易、再核验其已缓存成交及指定mint交易，回填所有已缓存mint元数据；只新增经上述证明的native Pump credit，不推进游标、不修改名单或作业。`server/scripts/watch-trade-details-smoke.mjs` 使用独立schema验证迁移、原子升级/成交字段保护、跨钱包隔离及重复回填，不发送交易或启动服务。Gas本轮未增加。

依据：[Pump 官方 IDL](https://github.com/pump-fun/pump-public-docs/blob/main/idl/pump.json)、[Solana 交易 metadata](https://solana.com/developers/docs/rpc/http/gettransaction)。

## 保留的 Solana 通用解码与批量拉取现状（2026-11-28）

以下记录已有实现边界；本片不修改或重新验收通用 Solana（M6）。程序白名单不等于具体 swap 指令证明，不能仅因数据来自 RPC 就声称方向已获独立证明。严格 Pump / Jupiter 的既有验证保持不变。

不改变响应字段或路由契约，纯基于服务端已配置 `SOLANA_RPC_URL`（如 Alchemy RPC）提升买卖识别率与拉取吞吐：

- **PumpSwap AMM v2 兼容与成交详情**：`SOLANA_RPC_PUMPSWAP_SWAP` 新增 `buy_v2`（`b817ee6167c5d33d`）、`buy_exact_quote_in_v2`（`c2ab1c46684d5b2f`）、`sell_v2`（`5df6823ce7e940b2`），token program 槽位为 9/10 且核验 slot11 为 System Program；计入用户 quote ATA 的直接费用转账，并补齐 `tradeId`（`pumpswap:<key>`）、`tradeAmountUi`、`quoteTokenAddress`/`quoteTokenSymbol`、`quoteAmountUi`、`priceQuote` 及临时 WSOL 对应的 `native:<key>` / `native:close:<key>` 腿升级。
- **Pump.fun 兼容增强**：`buy_v2` / `buy_exact_quote_in_v2` 兼容 24/25 字节（`v3` 仍严格 25 字节）；`SellV3` 在 `TradeEvent` 的 `holder_rewards` 为 `0` 或精确等于 `creator_fee` 且 `curvePre - curvePost === net + buyback`、`feePost - feePre === buyback`、后续 WSOL wrap/close 精确等于 `net` 时允许通过，其余非守恒或篡改仍严格回退 `TRANSFER`。
- **通用 Layer-2 Solana DEX 与多跳路由解码（`SOLANA_RPC_DEX_SWAP`）**：在 Pump/Jupiter RouteV2 严格解码未命中、且不含被拒 Jupiter 严格指令或纯单跳被拒 Pump 指令时运行（包含多跳路由器同时调用 Raydium/Meteora/Orca 与 Pump 的场景）；要求 `meta.err === null`、观察钱包为 `signer`、完整 committed runtime trace，且调用了白名单主流 DEX/聚合器/发射盘/路由程序（Raydium AMM v4/CLMM/CPMM/LaunchLab/Route、Meteora DLMM/DAMM v1/DAMM v2/DBC、Orca Whirlpool/TokenSwap v2、Jupiter v6 其他官方路由如 `route`/`shared_accounts_route`/`exact_out_route`/`shared_accounts_route_v2` 及 v4/Limit/DCA、Moonshot、Boop、Phoenix、Lifinity、OpenBook v2、Stabble、Sanctum、OKX DEX、DFlow、Padre/Terminal、Photon、Bloom、Trojan、Maestro）。仅依据该子树内 committed SPL Token / Token-2022 及直接 System transfer CPI 的双侧净流量升级匹配符号事件，并补齐双侧 `tradeId`（`dex:<key>`）与币本位成交价；支持 `SOL`/`USDC`/`USDT` 报价符号。`upgradeWatchSwaps` 白名单新增 `SOLANA_RPC_DEX_SWAP`。
- **JSON-RPC 批量拉取**：`WatchRpcProvider.readBatch` 支持每批最多 20 笔 `getTransaction` 单次 HTTP 批量请求（10 秒超时、校验返回 `id`、沿用固定脱敏错误码与限流判定），供 `WatchSolanaAdapter` 与 `WatchDaySolana` 提升吞吐。
- **单行买卖视图收口与历史 1 分钟 USD 估值**：
  - 在 `direction=TRADE|BUY|SELL` 筛选下，自动过滤与目标代币配对的原生对侧腿（`tokenAddress="native"` 且 `tradeId` 与 `quoteTokenAddress` 均非空），使每笔兑换如 Solscan Summary / GMGN 一样展示为单一目标币记录；`direction=ALL` 保留完整双侧与转账原始记录。
  - `WatchHistoricalPriceProvider` 通过 Binance 官方公开行情历史 K 线（`https://data-api.binance.vision/api/v3/klines`，免 Key、仅服务端访问、1 分钟级 `SOLUSDT`/`BNBUSDT`/`USDCUSDT` 收盘价按 `blockTime` 精确匹配）以整数十进制运算回填已验证买卖事件的 `valueUsd`；按 `(symbol, minute)` 进程内缓存 24 小时（失败 60 秒、上限 2000 项、4 秒超时、遇 429 停止当批），上游不可用时保持 `valueUsd=null`，绝不以当前市价冒充历史价或清空链上事件。
  - 移动端 `WatchActivityEventRow` 优先展示美元成交单价/总额（副行显示币本位如 `4.95 SOL`），无 `valueUsd` 时回退显示 `priceQuote` 与 `quoteAmountUi`。

## 按日期获取当天链上买卖（2026-11-27）

扩展既有两条观察钱包动态接口（仍以本机已配置 RPC + PostgreSQL 缓存为唯一成交来源，不以 GMGN/DexScreener 替代成交列表）：

- `GET /watch/activity?chain=bsc|solana&direction=ALL|BUY|SELL|TRADE&date=YYYY-MM-DD&cursor=...`
- `GET /watch/wallets/:id/activity?direction=ALL|BUY|SELL|TRADE&date=YYYY-MM-DD&cursor=...`

参数与契约变化：

- `direction` 新增 `TRADE`：仅返回已核实的 `BUY` 与 `SELL`（按 `blockTime desc, id desc` 排序）。保留 `ALL|BUY|SELL` 原行为；不传 `date` 时沿用旧增量覆盖（`SOLANA_LATEST_10_THEN_INCREMENTAL` / `BSC_RECENT_100_BLOCKS_THEN_INCREMENTAL_ERC20`）。
- `date` 可选，格式严格 `YYYY-MM-DD`（Asia/Shanghai 自然日，窗口 `[YYYY-MM-DD 00:00+08:00, 次日 00:00+08:00)`）。非法日期返回 400 `VALIDATION_ERROR`。
- 游标绑定 `chain`、`walletId`、`direction` 与 `date`；切换任一筛选或日期须清空游标，否则 400 `VALIDATION_ERROR`。
- 请求带 `date` 时：为所选钱包持久化独立的 `WatchDayJob`（与增量 `WatchCollectionJob` 互不覆盖游标），按链从 RPC 回填该日窗口：
  - Solana：`coverage="SOLANA_DAY_ADDRESS_SIGNATURES"`，使用 finalized `getSignaturesForAddress`（分页越过首次 10 条限制直到 `blockTime < fromTime` 或地址签名索引耗尽）+ `getTransaction(encoding=jsonParsed,commitment=finalized,maxSupportedTransactionVersion=1)`；失败交易跳过，`tx==null` 报 `WATCH_RPC_DATA_UNAVAILABLE` 且不推进游标。
  - BSC：`coverage="BSC_DAY_ERC20_LOGS"`，在 64 块安全高度内分段估算并二分定位当日区块范围；Alchemy 节点单轮调用 `alchemy_getAssetTransfers` 覆盖整日（超大地址按安全截止块分页），非 Alchemy 节点回退每次最多 10 块的有界 `eth_getLogs` 分页推进，不扫描全链；未采完前保持 `complete=false` 与 `state=COLLECTING`。
- 响应新增可选 `date`、`dayWindow: { date, timeZone: "Asia/Shanghai", fromTime, toTime, complete }`，以及 `collection[]` 中的 `complete`、`coveredThrough`。未采完时返回诚实的 `state="COLLECTING"`（同时返回已入库的当日匹配记录）；全部所选钱包采完且无匹配记录返回 `EMPTY`，有匹配记录返回 `READY`；任一钱包日作业报错返回对应 502/409 错误，不以空列表掩盖失败。
- 幂等与方向保护：回填与增量共享 `(walletId, chain, txHash, logIndex)` 幂等键，已核实 `BUY`/`SELL` 永不降级或翻转，证不了的方向保持 `TRANSFER`。`valueUsd` 仅在有真实证据时填充，不以当前市价冒充历史成交价，不编造 Profit。

## 公开官方原生币美元单价（2026-12-02）

- `GET /market/native-prices`：公开只读接口，**不要求钱包连接**、无需 query，不读取 `GET /wallet/status`、`GET /wallet/holdings` 或 `baw` 会话。响应头为 `Cache-Control: no-store`。
- 共享类型 `MarketNativePrices` 位于 `packages/contracts/src/market-native-prices.d.ts`（并经 `packages/contracts/src/market.ts` 与 `packages/contracts/src/index.ts` 导出）：
  - `source`: `"CHAINLINK"`（固定）
  - `quoteChain`: `"bsc"`（BNB/USD 与 SOL/USD 两个官方 Chainlink feed 均在 BSC 主网读取；仅依赖 `BSC_RPC_URL`，不要求配置或调用 `SOLANA_RPC_URL`）
  - `bnbPriceUsd`: `string | null`（十进制字符串，与 `WalletHoldings.bnbPriceUsd` 同源同格式；单路失败或缺失为 `null`）
  - `solPriceUsd`: `string | null`（十进制字符串，与 `WalletHoldings.solPriceUsd` 同源同格式；单路失败或缺失为 `null`）
  - `fetchedAt`: `string`（ISO 时间戳，表示本次成功组装响应的时间，不表示两个 feed 各自的链上采样时刻）
- 定价与缓存：直接复用既有 `ChainlinkPriceProvider.quote("bsc" | "solana")` 的官方 proxy、运行时 `decimals`、新鲜度校验、进程内缓存与在途合并。**不使用 GMGN、DEX Screener、GeckoTerminal 或其他 DEX 行情价冒充官方价**，缺失或失败时永不返回 `"0"` 或空字符串。
- 部分失败：仅 BNB 或仅 SOL 一路失败、另一路成功时，仍返回 HTTP 200，失败路为 `null`，成功路为非空十进制字符串。
- 全部失败：
  - `BSC_RPC_URL` 未配置或为空：HTTP 409 `TOKEN_RPC_UNSET`（message 为 `Configure this chain RPC on the local server`），`data: null`。
  - `BSC_RPC_URL` 已配置但两路官方价均不可用（超时、新鲜度校验失败、RPC URL 非法、链不匹配或上游错误等）：HTTP 502 `NATIVE_PRICES_UNAVAILABLE`（message 为 `Official native USD prices are unavailable`），`data: null`。
- 安全与边界：响应与日志绝不输出 RPC URL、密钥、钱包地址或 feed 原始上游报文。`GET /wallet/holdings` 的连接态校验、409 `WALLET_NOT_CONNECTED` 与 last-good 语义保持不变。
