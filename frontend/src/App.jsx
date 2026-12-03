import { Routes, Route } from "react-router-dom";
import MainLayout from "./layouts/MainLayout.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Pending from "./pages/Pending.jsx";
import Projects from "./pages/Projects.jsx";
import Project from "./pages/Project.jsx";
import Partners from "./pages/Partners.jsx";
import Schedule from "./pages/Schedule.jsx";
import NotFound from "./pages/NotFound.jsx";
import RequirePerm from "./components/RequirePerm.jsx";
import { VIEW_NEED } from "./lib/perm.js";

// 모든 화면을 RequirePerm으로 감쌉니다. 필요한 권한은 VIEW_NEED(lib/perm.js)에서 정하고, 없으면 누구나 봅니다.
// 메뉴에서 숨겨도 주소를 직접 치면 들어올 수 있기 때문입니다.
const guard = (v, el) => <RequirePerm need={VIEW_NEED[v]}>{el}</RequirePerm>;

// 화면 주소. 원본의 #해시 주소와 짝: #projects → /projects, #p-<id> → /projects/<id>
export default function App() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="projects" element={guard("projects", <Projects />)} />
        <Route path="projects/:id" element={<Project />} />
        <Route
          path="quote"
          element={guard("quote", <Pending title="자동 견적" />)}
        />
        <Route path="schedule" element={guard("schedule", <Schedule />)} />
        <Route
          path="logs"
          element={guard("logs", <Pending title="작업일지" />)}
        />
        <Route
          path="defects"
          element={guard("defects", <Pending title="하자 접수" />)}
        />
        <Route
          path="payments"
          element={guard("payments", <Pending title="수금 관리" />)}
        />
        <Route
          path="costs"
          element={guard("costs", <Pending title="원가·발주" />)}
        />
        <Route path="partners" element={guard("partners", <Partners />)} />
        <Route
          path="calendar"
          element={guard("calendar", <Pending title="구글 캘린더" />)}
        />
        <Route
          path="users"
          element={guard("users", <Pending title="사용자·권한" />)}
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
