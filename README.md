# 租房看板

深圳福保地铁站（3 号线西南端终点站）周边两室一厅整租的候选房源看板。两个页面：租房要求、房源列表；数据保存在仓库的 `data/rental.json`，可以在页面上直接增删改，并保存回 GitHub。

线上地址（部署后）：<https://yatxuan123.github.io/Rental-House/>

## 页面

- `#/listings` 房源页：概览统计、筛选排序、每套房的平台来源、最近地铁站与到福保的通勤估算、逐条条件核对、联系状态。
- `#/requirements` 需求页：P0/P1/P2/P3 条件分组、量化标准、核验方法、看房电话话术。

## 数据

`data/rental.json` 是唯一数据源：

```jsonc
{
  "version": 1,                 // 每次保存 +1，用来判断远端是否更新
  "updatedAt": "2026-12-03",
  "meta": { "target": "福保地铁站…", "budgetMax": 3000, "commuteLimitMinutes": 55 },
  "requirements": [ { "id": "p0-squat-toilet", "priority": "P0", "name": "蹲厕", ... } ],
  "listings": [ { "id": "listing-001", "checks": [ { "requirementId": "p0-squat-toilet", "status": "unknown" } ], ... } ]
}
```

房源里的 `checks` 用 `requirementId` 关联条件，状态只有 `match` / `mismatch` / `unknown` 三种。删条件时会同步清掉房源上的对应核对记录。

## 本地运行

```bash
pnpm install
pnpm dev
```

## 保存到 GitHub

1. 在仓库页面创建一个 fine-grained Personal Access Token，权限限定为 `Rental-House` 仓库的 `Contents: Read and write`。
2. 页面右上角点「配置 Token」，粘贴后保存。
3. 修改房源或条件后点「保存到 GitHub」。

保存前会先读取远端版本号，与本地不一致就中止并提示冲突，避免覆盖别的设备刚提交的修改。Token 只存在浏览器 localStorage，可以随时清除。

## 部署

推送到 `main` 后 GitHub Actions 自动构建并发布到 Pages，首次需要在仓库 Settings → Pages 里把 Source 设为 GitHub Actions。只改 `data/**` 的提交不会触发重建，页面启动时自己拉最新数据。

## 校验

```bash
pnpm test
pnpm build
```
