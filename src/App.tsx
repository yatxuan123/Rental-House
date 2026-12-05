import { useRoute } from './lib/router'
import { useStore } from './state/store'
import { SyncBar } from './components/SyncBar'
import { ListingsPage } from './pages/ListingsPage'
import { RequirementsPage } from './pages/RequirementsPage'

export default function App() {
  const [route] = useRoute()
  const { data, loading, error, retry } = useStore()

  return (
    <div className="app">
      <header className="site-head">
        <div className="brand">
          <p className="brand-kicker">深圳 · 福保站</p>
          <h1>
            <span className="brand-mark" aria-hidden="true">
              租
            </span>
            租房看板
          </h1>
          <p className="brand-sub">3 号线终点 · 两室一厅整租 · 逐条核对</p>
        </div>
        <nav className="tabs" aria-label="页面">
          <a href="#/listings" className={route === 'listings' ? 'tab active' : 'tab'}>
            房源
            {data && <span className="tab-count">{data.listings.length}</span>}
          </a>
          <a href="#/requirements" className={route === 'requirements' ? 'tab active' : 'tab'}>
            租房要求
            {data && <span className="tab-count">{data.requirements.length}</span>}
          </a>
        </nav>
      </header>

      <SyncBar />

      <main className="main">
        {!data && loading && <p className="loading">正在读取房源数据…</p>}
        {!data && !loading && (
          <div className="load-error">
            <h2>房源数据读取失败</h2>
            <p>{error}</p>
            <button type="button" className="button primary" onClick={retry}>
              重试
            </button>
          </div>
        )}
        {data && route === 'listings' && <ListingsPage />}
        {data && route === 'requirements' && <RequirementsPage />}
      </main>

      <footer className="site-foot">
        <p>
          真实房源直接存放在公开仓库的 <code>data/rental.json</code>，页面启动时读取；编辑后需配置 GitHub
          Token 才能保存。
        </p>
        <p>房源来自公开平台挂牌与小红书笔记，价格与状态可能变动，签约前请以现场为准；通勤时间为估算，未实地实测。</p>
      </footer>
    </div>
  )
}
