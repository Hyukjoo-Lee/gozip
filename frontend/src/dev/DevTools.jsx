// 개발할 때만 보이는 도구(npm run dev). 운영 빌드에는 나타나지 않습니다.
//  - 역할 바꿔 보기: 관리자·실장·현장·보기 화면이 각각 어떻게 보이는지 확인
//  - 가짜 데이터 넣기 / 비우기: 이 브라우저에 저장된 내용을 바꿉니다
import { ROLES, myRole, DEV_ROLE_KEY } from "../lib/perm.js";
import { MODE, replaceAll } from "../api/store.js";
import { toast } from "../components/toast.js";
import { makeSample } from "./sample.js";

export default function DevTools() {
  const setRole = (r) => {
    localStorage.setItem(DEV_ROLE_KEY, r);
    location.reload();
  };
  const seed = () => {
    if (!confirm("이 브라우저에 저장된 내용을 지우고 가짜 데이터를 넣을까요?"))
      return;
    if (replaceAll(makeSample())) toast("가짜 데이터를 넣었습니다.");
  };
  const clear = () => {
    if (!confirm("이 브라우저에 저장된 내용을 모두 지울까요?")) return;
    if (replaceAll({})) toast("모두 지웠습니다.");
  };
  // 서버 저장 모드에서는 역할을 로그인한 계정으로 정하므로 바꿔 보기를 숨깁니다.
  if (MODE === "server") return null;
  return (
    <div className="dev-tools">
      <div className="nav-h">개발용</div>
      {MODE === "local" && (
        <label>
          역할{" "}
          <select
            value={myRole()}
            onChange={(e) => setRole(e.target.value)}
            aria-label="역할 바꿔 보기"
          >
            {ROLES.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
      )}
      {MODE === "local" && (
        <div className="row">
          <button type="button" onClick={seed}>
            가짜 데이터 넣기
          </button>
          <button type="button" onClick={clear}>
            비우기
          </button>
        </div>
      )}
    </div>
  );
}
