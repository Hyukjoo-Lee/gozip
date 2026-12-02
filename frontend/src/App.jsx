import { Routes, Route } from 'react-router-dom'
import MainLayout from './layouts/MainLayout.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Pending from './pages/Pending.jsx'
import NotFound from './pages/NotFound.jsx'

// 화면 주소. 원본의 #해시 주소와 짝: #projects → /projects, #p-<id> → /projects/<id>
export default function App() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="projects" element={<Pending title="현장 관리" />} />
        <Route path="projects/:id" element={<Pending title="현장 상세" />} />
        <Route path="quote" element={<Pending title="자동 견적" />} />
        <Route path="schedule" element={<Pending title="공정 일정" />} />
        <Route path="logs" element={<Pending title="작업일지" />} />
        <Route path="defects" element={<Pending title="하자 접수" />} />
        <Route path="payments" element={<Pending title="수금 관리" />} />
        <Route path="costs" element={<Pending title="원가·발주" />} />
        <Route path="partners" element={<Pending title="공종·업체" />} />
        <Route path="calendar" element={<Pending title="구글 캘린더" />} />
        <Route path="users" element={<Pending title="사용자·권한" />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
