import { Routes, Route } from "react-router-dom";
import MainLayout from "./layouts/MainLayout.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Pending from "./pages/Pending.jsx";
import Projects from "./pages/Projects.jsx";
import Project from "./pages/Project.jsx";
import Users from "./pages/Users.jsx";
import Partners from "./pages/Partners.jsx";
import Schedule from "./pages/Schedule.jsx";
import Payments from "./pages/Payments.jsx";
import Costs from "./pages/Costs.jsx";
import Logs from "./pages/Logs.jsx";
import Defects from "./pages/Defects.jsx";
import NotFound from "./pages/NotFound.jsx";
import RequirePerm from "./components/RequirePerm.jsx";
import { VIEW_NEED } from "./lib/perm.js";
import { useEffect } from "react";
import { loadStore, MODE, startLive, useStoreStatus } from "./api/store.js";
import { checkSession, useSession } from "./api/session.js";
import Login from "./pages/Login.jsx";

// 모든 화면을 RequirePerm으로 감쌉니다. 필요한 권한은 VIEW_NEED(lib/perm.js)에서 정하고, 없으면 누구나 봅니다.
// 메뉴에서 숨겨도 주소를 직접 치면 들어올 수 있기 때문입니다.
const guard = (v, el) => <RequirePerm need={VIEW_NEED[v]}>{el}</RequirePerm>;

// 화면 주소. 원본의 #해시 주소와 짝: #projects → /projects, #p-<id> → /projects/<id>
export default function App() {
  if (MODE !== "server") return <Erp />;
  return <SessionGate />;
}

// 서버 저장 모드: 로그인해야 기록을 불러옵니다.
function SessionGate() {
  const { checked, me, error } = useSession();
  useEffect(() => {
    checkSession();
  }, []);
  if (!checked)
    return (
      <main className="wrap" role="status">
        <p>확인하고 있습니다.</p>
      </main>
    );
  if (!me) {
    if (error && !error.startsWith("로그인"))
      return (
        <main className="wrap" role="status">
          <p>{error}</p>
          <button onClick={() => checkSession()}>다시 시도</button>
        </main>
      );
    return <Login />;
  }
  // 사람이 바뀌면(다시 로그인) 기록을 새로 불러오도록 key를 줍니다.
  return <Erp key={me.id} />;
}

function Erp() {
  const { ready, error } = useStoreStatus();
  useEffect(() => {
    loadStore();
    if (MODE !== "server") return;
    const refresh = () => {
      if (!document.hidden) loadStore();
    };
    // 바뀐 내용은 실시간 연결로 바로 받습니다. 연결이 안 될 때를 대비해 1분마다, 창으로 돌아올 때도 새로 읽습니다.
    const stopLive = startLive();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      stopLive();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  if (!ready)
    return (
      <main className="wrap" role="status">
        <p>{error || "저장된 기록을 불러오고 있습니다."}</p>
        {error && <button onClick={() => loadStore()}>다시 불러오기</button>}
      </main>
    );
  return (
    <>
      {error && (
        <div className="banner" role="alert">
          기록을 새로 불러오지 못했습니다. {error}{" "}
          <button onClick={() => loadStore()}>다시 불러오기</button>
        </div>
      )}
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
          <Route path="logs" element={guard("logs", <Logs />)} />
          <Route path="defects" element={guard("defects", <Defects />)} />
          <Route path="payments" element={guard("payments", <Payments />)} />
          <Route path="costs" element={guard("costs", <Costs />)} />
          <Route path="partners" element={guard("partners", <Partners />)} />
          <Route
            path="calendar"
            element={guard("calendar", <Pending title="구글 캘린더" />)}
          />
          <Route path="users" element={guard("users", <Users />)} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  );
}
