// 공정 추가·수정·삭제, 일정표로 크게 보기, 줄 순서 저장. 원본의 editSchedule, openSchedule, dragEnd입니다.
// 구글 캘린더 반영(afterSave, gcDelQuiet)은 서버 단계에서 붙입니다(docs/later.md).
import { openForm } from "../components/form.jsx";
import { toast } from "../components/toast.js";
import { byId, getState, getTrades, remove, save } from "../api/store.js";
import { deny, has } from "../lib/perm.js";
import { today } from "../lib/util.js";
import { feat, lsSet, setSch } from "../lib/schedule.js";
import { setUi } from "../lib/ui.js";

export function editSchedule(id, pid) {
  if (deny("sched")) return;
  const S = getState();
  const L = feat(S).useLabor && has("money");
  const TR = getTrades(S);
  let s;
  if (id) {
    s = byId(S, "schedules", id);
    if (!s) return;
  } else {
    const p = byId(S, "projects", pid);
    s = {
      projectId: pid,
      start: p?.start || today(),
      end: p?.start || today(),
      ...(L ? { workers: 1, wage: 250000 } : {}),
    };
  }
  if (!s.trade) s = { ...s, trade: TR[0] };
  openForm({
    title: id ? "공정 수정" : "공정 추가",
    data: s,
    fields: [
      {
        k: "projectId",
        label: "현장",
        type: "select",
        options: S.projects.map((p) => [p.id, p.name]),
        full: 1,
      },
      { k: "trade", label: "공종", type: "select", options: TR },
      { k: "team", label: "작업자·팀", ph: "예: 김목수 팀", vendorPick: true },
      { k: "start", label: "시작일", type: "date", req: 1 },
      { k: "end", label: "종료일", type: "date", req: 1 },
      ...(L
        ? [
            { k: "workers", label: "투입 인원(명)", type: "number" },
            { k: "wage", label: "1인 일당(원)", type: "number" },
            { k: "days", label: "작업일수(선택)", type: "number" },
          ]
        : []),
      { k: "memo", label: "작업 내용", type: "textarea", full: 1 },
    ],
    extra: L
      ? () => (
          <div className="sub">
            작업일수를 비우면 시작~종료 기간(일)으로 계산합니다. 주말 휴무면
            직접 입력하세요.
          </div>
        )
      : null,
    onSave: async (o) => {
      if (o.end < o.start) {
        toast("종료일이 시작일보다 빠릅니다.");
        return false;
      }
      return !!(await save("schedules", o));
    },
    onDelete: id ? async () => remove("schedules", id, s.updatedAt) : null,
  });
}

// 현장 상세 '일정·인력' 탭의 '일정표로 크게 보기'
export function openSchedule(navigate, pid) {
  setUi("schProj", pid);
  lsSet("schProj", pid);
  navigate("/schedule");
}

// 줄을 끌어서 옮긴 뒤: ids는 그 현장 줄의 새 순서. 화면에 먼저 반영(pend)하고 바뀐 줄만 저장합니다.
export async function saveOrder(ids, setPend) {
  const S = getState();
  const pend = {};
  const changed = [];
  ids.forEach((sid, i) => {
    pend[sid] = i + 1;
    const s = byId(S, "schedules", sid);
    if (s && s.order !== i + 1) changed.push({ ...s, order: i + 1 });
  });
  setPend(pend);
  setSch("schSort", "manual");
  let ok = true;
  for (const s of changed) {
    if (!(await save("schedules", s))) {
      ok = false;
      break;
    }
  }
  setPend({});
  if (ok) toast("줄 순서를 저장했습니다.");
}
