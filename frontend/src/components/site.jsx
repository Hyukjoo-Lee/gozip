// 현장 관리·현장 상세·대시보드에서 같이 쓰는 조각. 원본의 stagePill, delConfirm, statusHints, newSiteBtns입니다.
import { Link, useNavigate } from "react-router-dom";
import { Pill } from "./ui.jsx";
import { readOnly, can, has } from "../lib/perm.js";
import { md } from "../lib/util.js";
import { setUi } from "../lib/ui.js";
import {
  siteSpan,
  stageClass,
  stageLabel,
  suggestStatus,
  SITE_COLS,
} from "../lib/site.js";
import {
  applyAllStatus,
  applyStatus,
  deleteProject,
  editProject,
} from "../actions/sites.js";

// 세부 단계 표시(예: 견적 2차 제출완료)
export const StagePill = ({ S, p }) => (
  <span className={`pill ${stageClass(S, p)}`} title={`단계: ${p.status}`}>
    {stageLabel(S, p)}
  </span>
);

// 현장 삭제 확인
export function DelConfirm({ S, p }) {
  const navigate = useNavigate();
  const n = SITE_COLS.reduce(
    (a, c) => a + S[c].filter((x) => x.projectId === p.id).length,
    0,
  );
  const qn = (S.quotes || []).filter((q) => q.projectId === p.id).length;
  return (
    <div className="confirm" onClick={(e) => e.stopPropagation()}>
      <span>
        <b>{p.name}</b>을(를) 삭제합니다. 견적·원가·일정·수금 {n}건도 함께
        지워지며 되돌릴 수 없습니다.
        {qn ? ` 자동견적 ${qn}건도 함께 지웁니다.` : ""}
      </span>
      <button className="danger" onClick={() => deleteProject(navigate, p.id)}>
        삭제 확인
      </button>
      <button onClick={() => setUi("delProj", null)}>취소</button>
    </div>
  );
}

// 공정 날짜로 보면 단계를 바꿔야 하는 현장 목록
export function StatusHints({ S }) {
  const hs = S.projects
    .map((p) => ({ p, s: suggestStatus(S, p) }))
    .filter((x) => x.s);
  if (!hs.length || readOnly) return null;
  return (
    <div className="panel hint-panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>단계 확인 필요 {hs.length}곳</h2>
        {hs.length > 1 && <button onClick={applyAllStatus}>모두 바꾸기</button>}
      </div>
      <div className="list">
        {hs.map(({ p, s }) => {
          const { a, b } = siteSpan(S, p);
          return (
            <div className="it" key={p.id}>
              <div>
                <Link to={`/projects/${p.id}`}>
                  <b>{p.name}</b>
                </Link>{" "}
                <Pill s={p.status} /> → <Pill s={s} />
                <div className="sub">
                  {s === "시공중"
                    ? `첫 공정 ${md(a)} 시작됨`
                    : `마지막 공정 ${md(b)} 끝남`}
                </div>
              </div>
              <button className="pri" onClick={() => applyStatus(p.id, s)}>
                {s}(으)로 바꾸기
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// 새 현장 버튼. 금액을 보는 사람은 보통 자동 견적에서 시작하고, 견적 없이 등록할 때만 '현장만 등록'
export function NewSiteBtns() {
  const navigate = useNavigate();
  if (!can("sites")) return null;
  if (!has("money"))
    return (
      <button className="pri" onClick={() => editProject(navigate)}>
        + 새 현장
      </button>
    );
  return (
    <div className="row">
      <button onClick={() => editProject(navigate)}>현장만 등록</button>
      <button className="pri" onClick={() => navigate("/quote")}>
        + 새 견적으로 시작
      </button>
    </div>
  );
}
