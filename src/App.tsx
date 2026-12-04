import { useRoute } from './lib/router'
import { useStore } from './state/store'
import { LockBar } from './components/LockBar'
import { ListingsPage } from './pages/ListingsPage'
import { RequirementsPage } from './pages/RequirementsPage'

export default function App() {
  const [route] = useRoute()
  const { demo, demoError, lock, sessionId, retryDemo } = useStore()
  const data = lock.data ?? demo
  const isDemo = lock.data === null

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

      <LockBar />

      {isDemo && (
        <p className="mode-banner" role="note">
          当前显示模拟数据，未包含任何真实房源
        </p>
      )}

      <main className="main">
        {!data && !demoError && <p className="loading">正在读取模拟数据…</p>}
        {!data && demoError && (
          <div className="load-error">
            <h2>模拟数据读取失败</h2>
            <p>{demoError}</p>
            <button type="button" className="button primary" onClick={retryDemo}>
              重试
            </button>
          </div>
        )}
        {data && route === 'listings' && <ListingsPage key={`listings-${sessionId}`} />}
        {data && route === 'requirements' && <RequirementsPage key={`requirements-${sessionId}`} />}
      </main>

      <footer className="site-foot">
        <p>
          解锁前只展示 <code>data/demo.json</code> 的模拟数据；真实数据以加密文件存放在仓库，需口令在本地解密。
        </p>
        <p>房源来自公开平台挂牌信息，价格与状态可能变动，签约前请以现场为准；通勤时间为估算，未实地实测。</p>
      </footer>
    </div>
  )
}
