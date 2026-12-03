import { useRoute } from './lib/router'
import { useStore } from './state/store'
import { SyncBar } from './components/SyncBar'
import { ListingsPage } from './pages/ListingsPage'
import { RequirementsPage } from './pages/RequirementsPage'

export default function App() {
  const [route] = useRoute()
  const { data, sync, retryLoad } = useStore()

  return (
    <div className="app">
      <header className="site-head">
        <div className="brand">
          <p className="brand-kicker">深圳 · 福保站</p>
          <h1>租房看板</h1>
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
        {!data && sync.status === 'loading' && <p className="loading">正在读取房源数据…</p>}
        {!data && sync.status === 'error' && (
          <div className="load-error">
            <h2>数据读取失败</h2>
            <p>{sync.message}</p>
            <button type="button" className="button primary" onClick={retryLoad}>
              重试
            </button>
          </div>
        )}
        {data && route === 'listings' && <ListingsPage />}
        {data && route === 'requirements' && <RequirementsPage />}
      </main>

      <footer className="site-foot">
        <p>
          数据文件 <code>data/rental.json</code> · 房源来自公开平台挂牌信息，价格与状态可能变动，签约前请以现场为准。
        </p>
        <p>通勤时间为站序估算，未实地实测。</p>
      </footer>
    </div>
  )
}
