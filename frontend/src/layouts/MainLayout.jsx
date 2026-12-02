// 화면 틀: 왼쪽 메뉴(휴대폰에서는 위쪽 탭 줄) + 본문. 원본의 .app / .rail / #view 구조와 같습니다.
import { useEffect, useRef } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { MODE } from '../api/store.js'
import { has, myRole, readOnly } from '../lib/perm.js'
import { FormHost } from '../components/form.jsx'

// 메뉴. need: 이 권한이 있어야 보입니다(원본 data-need).
const MENU = [
  { h: '현장 운영' },
  { to: '/', v: 'dashboard', label: '대시보드', end: true },
  { to: '/projects', v: 'projects', label: '현장 관리' },
  { to: '/quote', v: 'quote', label: '자동 견적', need: 'money' },
  { to: '/schedule', v: 'schedule', label: '공정 일정' },
  { to: '/logs', v: 'logs', label: '작업일지' },
  { to: '/defects', v: 'defects', label: '하자 접수' },
  { h: '돈 관리', need: 'money' },
  { to: '/payments', v: 'payments', label: '수금 관리', need: 'money' },
  { to: '/costs', v: 'costs', label: '원가·발주', need: 'money' },
  { h: '설정', need: 'sites' },
  { to: '/partners', v: 'partners', label: '공종·업체', need: 'vendors' },
  { to: '/calendar', v: 'calendar', label: '구글 캘린더', need: 'sites' },
  { to: '/users', v: 'users', label: '사용자·권한', need: 'users' },
]

// 주소 → 화면 이름(원본 body[data-view], 화면별 색에 씁니다)
function viewOf(path) {
  if (path.startsWith('/projects/')) return 'project'
  const m = MENU.find((x) => x.to && x.to !== '/' && path.startsWith(x.to))
  return m ? m.v : 'dashboard'
}

// 휴대폰에서는 표를 카드로 바꿔 보여 줍니다. 칸마다 머리글 이름을 붙여 둡니다(원본 labelTables, CSS가 좁은 화면에서만 사용).
function labelTables(root) {
  root.querySelectorAll('table').forEach((t) => {
    const hs = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim())
    t.querySelectorAll('tbody tr, tfoot tr').forEach((tr) => {
      let i = 0
      ;[...tr.children].forEach((td) => {
        const sp = +td.getAttribute('colspan') || 1
        if (sp === 1 && hs[i] && td.dataset.l !== hs[i]) td.dataset.l = hs[i]
        i += sp
      })
    })
  })
}

export default function MainLayout() {
  const { pathname } = useLocation()
  const viewRef = useRef(null)
  const role = myRole()

  // 화면이 바뀌면 맨 위로, 화면 이름 표시
  useEffect(() => {
    document.body.dataset.view = viewOf(pathname)
    window.scrollTo(0, 0)
  }, [pathname])

  // 표가 새로 그려질 때마다 휴대폰용 칸 이름을 붙입니다.
  useEffect(() => {
    const el = viewRef.current
    if (!el) return
    labelTables(el)
    const mo = new MutationObserver(() => labelTables(el))
    mo.observe(el, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [])

  return (
    <>
      <div className="app">
        <nav className="rail" id="rail">
          <div className="brand">
            <span>GOZIP STUDIO</span>
            <small className="erp">현장장부 ERP</small>
          </div>
          {MENU.filter((m) => !m.need || has(m.need)).map((m) =>
            m.h ? (
              <div key={m.h} className="nav-h">
                {m.h}
              </div>
            ) : (
              <NavLink key={m.to} to={m.to} end={m.end} data-v={m.v} className={({ isActive }) => (isActive ? 'on' : '')}>
                {m.label}
              </NavLink>
            ),
          )}
          <div className="foot">
            <div id="whoami">{MODE === 'server' ? role : ''}</div>
            <div id="mode">{MODE === 'local' ? '이 브라우저에만 저장' : '서버에 저장'}</div>
          </div>
        </nav>
        <main>
          <div className="wrap" id="view" ref={viewRef}>
            {MODE === 'local' && <div className="banner">아직 서버에 연결하지 않아 이 브라우저에만 저장됩니다. 다른 기기나 팀원에게는 보이지 않습니다.</div>}
            {readOnly && <div className="banner">보기 전용입니다. 수정하려면 관리자에게 권한을 요청하세요.</div>}
            <Outlet />
          </div>
        </main>
      </div>
      <div id="layer">
        <FormHost />
      </div>
    </>
  )
}
