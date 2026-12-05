# 租房看板

深圳福保地铁站（3 号线西南端终点站）周边两室一厅整租的候选房源看板。两个页面：租房要求、房源列表。

线上地址（部署后）：<https://yatxuan123.github.io/Rental-House/>

## 数据与隐私

- 真实房源以**明文**存放在 `data/rental.json`，随公开仓库和 GitHub Pages 一起公开；页面启动时直接从 `raw.githubusercontent.com` 读取。
- `data/demo.json` 是**完全虚构**的模拟数据，仅在远端真实数据读取失败时兜底显示。
- 仓库历史提交中也包含明文房源数据。如果这些内容不应公开，仅删除当前文件不够，必须另行清理 Git 历史。
- 不保存任何口令。GitHub Token 只用于把 `data/rental.json` 写回仓库，以明文保存在本机 `localStorage`（`rental-token-v1`）；点「清除 Token」即移除。共享设备或来源不明的浏览器扩展环境中请勿配置 Token。

## 页面

- `#/listings` 房源页：概览统计、筛选排序、每套房的平台来源、最近地铁站与到福保的通勤估算、逐条条件核对、联系状态。
- `#/requirements` 需求页：P0/P1/P2/P3 条件分组、量化标准、核验方法、看房电话话术。

## 编辑与保存

1. 页面启动后直接读取远端 `data/rental.json`，不再需要解锁。
2. 未配置 Token 时可以浏览和编辑，改动只存在内存中；关闭页面前会提示未保存。
3. 配置 Token 后点「保存到 GitHub」，会把明文数据写回仓库，并递增 `version`。
4. 保存前会读取远端 `sha`；若其他设备已更新，会提示冲突并保留当前页面内容，需先「读取最新」。
5. 点「读取最新」拉取远端版本；本地有未保存修改时会先确认。

Token 建议使用仅授权 `Rental-House` 仓库 `Contents: Read and write` 的 fine-grained Personal Access Token。

## 本地运行

```bash
pnpm install
pnpm dev
```

页面默认读取 GitHub 上的真实数据；断网时会回退到 `data/demo.json`。修改 `data/rental.json` 后需提交并推送，页面刷新即可看到。

开发服务器监听所有网卡，局域网设备可用 `http://<本机 IP>:5173/Rental-House/` 访问。开发服务器没有鉴权，只建议在可信局域网使用；Windows 防火墙需允许 Node.js 的专用网络访问。

## 部署

推送到 `main` 后 GitHub Actions 自动构建并发布到 Pages，首次需要在仓库 Settings → Pages 里把 Source 设为 GitHub Actions。`paths-ignore` 只忽略 `data/rental.json`，因为页面从 GitHub 直接读取数据；改模拟数据或源码仍会重新部署。

## 发布前检查清单

- [ ] `pnpm test`、`pnpm build` 通过。
- [ ] `ls dist/data` 只有 `demo.json`。
- [ ] 已确认 `data/rental.json` 的内容可以公开（仓库与 Pages 均为公开）。
- [ ] GitHub Token 使用最小权限，泄露时及时撤销。
- [ ] 如需撤回历史明文，已单独评估 Git 历史清理；删除当前文件不等于撤回。

## 校验

```bash
pnpm test
pnpm build
```
