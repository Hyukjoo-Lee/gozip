import { NavLink, Outlet } from 'react-router-dom'

const menus = [
  { to: '/', label: '대시보드' },
  // 메뉴는 기능이 생길 때마다 여기에 추가
]

export default function MainLayout() {
  return (
    <div className="layout">
      <aside className="sidebar">
        <h1 className="logo">Gozip ERP</h1>
        <nav>
          {menus.map((m) => (
            <NavLink key={m.to} to={m.to} end className="nav-link">
              {m.label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
