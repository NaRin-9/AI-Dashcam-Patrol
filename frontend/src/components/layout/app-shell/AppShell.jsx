import Sidebar from '@/components/sidebar/Sidebar'
import AppHeader from './AppHeader'
import './app-shell.css'

export default function AppShell({ activePage, title, backLink, onBack, backLabel, query, onQueryChange, searchAction, children }) {
  return (
    <div className="patrol-dashboard" data-page={activePage}>
      <Sidebar activePage={activePage} />
      <main className="dash-main">
        <AppHeader
          activePage={activePage}
          title={title}
          backLink={backLink}
          onBack={onBack}
          backLabel={backLabel}
          query={query}
          onQueryChange={onQueryChange}
          searchAction={searchAction}
        />
        <div className="dash-scroll" key={activePage}>
          <div className="dash-content">{children}</div>
        </div>
      </main>
    </div>
  )
}
