# 租房看板

深圳福保地铁站（3 号线西南端终点站）周边两室一厅整租的候选房源看板。两个页面：租房要求、房源列表。

线上地址（部署后）：<https://yatxuan123.github.io/Rental-House/>

## 数据与隐私

- 未解锁时，任何访问者只能看到 `data/demo.json` 的**完全虚构**模拟数据。
- 真实数据只以密文 `data/rental.enc.json` 存放在仓库，由解锁口令在浏览器本地解密，不进入构建产物、URL 或日志。
- 解锁口令用于本地加解密；GitHub Token 用于把新的密文写回仓库，也会在解锁读取时使用（带鉴权的 GitHub 配额更高）。两者在解锁或配置后以明文保存在本机 `localStorage`（`rental-session-v1`），刷新后自动恢复；点「锁定」或「清除 Token」即移除。
- 本机 `localStorage` 中的口令与 Token 可被同源脚本读取，请勿在共享设备或来源不明的浏览器扩展环境中使用。
- 编辑时会在 `localStorage` 保存一份**加密草稿**（`rental-draft-v2`），只能由同一口令解开。

## 页面

- `#/listings` 房源页：概览统计、筛选排序、每套房的平台来源、最近地铁站与到福保的通勤估算、逐条条件核对、联系状态。
- `#/requirements` 需求页：P0/P1/P2/P3 条件分组、量化标准、核验方法、看房电话话术。

## 解锁与保存

1. 在页面顶部输入解锁口令，点「解锁」。口令先去掉全部空白，不足 32 个字符自动补 `0`，再派生密钥解密远端密文。读取优先走不计入 GitHub API 配额的 raw CDN，配置了 Token 时走带鉴权的 Contents API；一条通道被限流或不可用时自动切换另一条。
2. 未配置 Token 时可以浏览和编辑，改动以加密草稿暂存在本机；点「保存到 GitHub」前需先配置 Token。
3. 保存前会读取远端 `sha` 与版本，若其他设备已更新则提示冲突并保留本地草稿。
4. 点「锁定」回到模拟数据，并清除本机 `localStorage` 中记住的口令与 Token。

Token 建议使用仅授权 `Rental-House` 仓库 `Contents: Read and write` 的 fine-grained Personal Access Token。

## 首次创建密文

两种方式二选一：

**在页面上创建（推荐日常使用）**

1. 打开站点，在顶部点「首次创建」。
2. 选择本机 `rental.json`，输入两遍解锁口令，粘贴 GitHub Token。
3. 点「加密并创建」。只有远端还没有 `data/rental.enc.json` 时才会创建；远端已有数据、断网、限流或无法确认远端状态时一律拒绝，不会覆盖。
4. 创建成功后自动进入解锁态，Token 与口令已保存在本机 `localStorage`，可直接继续编辑与保存。

文件只在浏览器内存中读取并加密，明文不落盘、不上传；口令与 Token 以明文保存在本机 `localStorage`，锁定或清除 Token 时移除。口令丢失后无法恢复。

**在终端离线创建**

真实数据首次加密、或更换口令后重新加密，也可以在本机离线执行，不联网：

```bash
# 随机生成 43 字符口令（只打印一次，请存入密码管理器）
node --experimental-strip-types scripts/init-cipher.mjs \
  --in data/rental.json --out data/rental.enc.json --random

# 或使用口令文件（内容同样会去空白、不足 32 字符补 0）
node --experimental-strip-types scripts/init-cipher.mjs \
  --in data/rental.json --out data/rental.enc.json --passphrase-file /path/to/pass.txt
```

- 不带 `--random` 和 `--passphrase-file` 时进入交互模式，终端不回显输入，需输入两遍确认。
- 目标文件已存在时拒绝覆盖（以 `wx` 打开），不会自动新建或改写。
- 输入与回读都会用网页同一套 `parseRentalData` 校验，校验失败不写文件。
- 口令丢失后旧数据无法恢复，工具无法帮你找回。

## 本地运行

```bash
pnpm install
pnpm dev
```

开发服务器只监听本机回环地址，不向局域网开放；解锁需要在 HTTPS 或 `localhost` 下进行（Web Crypto 要求安全上下文）。

## 部署

推送到 `main` 后 GitHub Actions 自动构建并发布到 Pages，首次需要在仓库 Settings → Pages 里把 Source 设为 GitHub Actions。`paths-ignore` 只忽略 `data/rental.enc.json`，改模拟数据或源码仍会重新部署。

## 发布前检查清单

- [ ] `pnpm test`、`pnpm build` 通过。
- [ ] `ls dist/data` 只有 `demo.json`，构建产物不含真实明文或凭据。
- [ ] `data/rental.json` 等明文文件不被 Git 跟踪，拟发布提交与历史中不含真实房源、Token 或旧明文。
- [ ] 已确认旧仓库或 Pages 是否曾公开过明文数据；若曾公开，先单独评估历史、缓存和旧 Token，不能把新加密版本当作撤回。
- [ ] GitHub Token 使用最小权限，泄露时及时撤销。

## 校验

```bash
pnpm test
pnpm build
```
