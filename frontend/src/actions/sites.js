// 현장 등록·수정·삭제·단계 바꾸기. 원본의 editProject, deleteProject, setStatus, applyStatus, applyAllStatus입니다.
// 화면 이동이 필요한 함수는 navigate(react-router의 useNavigate)를 받습니다.
import { openForm } from "../components/form.jsx";
import { toast } from "../components/toast.js";
import { byId, getState, MODE, remove, save } from "../api/store.js";
import { deny } from "../lib/perm.js";
import { P_STATUS } from "../lib/constants.js";
import { today } from "../lib/util.js";
import { setUi } from "../lib/ui.js";
import { dupProject, suggestStatus, SITE_COLS } from "../lib/site.js";

// 같은 이름 경고를 이미 본 현장명(한 번 더 저장하면 그대로 등록)
let dupOk = null;

export function editProject(navigate, id) {
  if (deny("sites")) return;
  const p = id
    ? byId(getState(), "projects", id)
    : { status: "상담", start: today() };
  openForm({
    title: id ? "현장 정보 수정" : "새 현장 등록",
    data: p,
    fields: [
      {
        k: "name",
        label: "현장명 *",
        req: 1,
        full: 1,
        ph: "예: 반포 래미안 32평",
      },
      { k: "client", label: "고객명" },
      { k: "phone", label: "연락처", type: "tel" },
      { k: "address", label: "주소", full: 1 },
      { k: "area", label: "면적(평)", type: "number" },
      { k: "status", label: "단계", type: "select", options: P_STATUS },
      // '착공일 미정'을 체크하면 날짜 칸을 비우고 잠급니다.
      {
        k: "start",
        label: "착공일",
        type: "date",
        disabled: (v) => !!v.startTbd,
      },
      { k: "end", label: "준공 예정일", type: "date" },
      {
        k: "startTbd",
        label: "착공일 미정 (날짜가 정해지면 체크를 풀고 넣으세요)",
        type: "check",
        full: 1,
      },
      { k: "contract", label: "계약금액(원, VAT 포함)", type: "number" },
      { k: "calKey", label: "캘린더 머리말", ph: '예: 장안 → "장안_타일공사"' },
      { k: "memo", label: "메모", type: "textarea", full: 1 },
    ],
    onChange: (v) => (v.startTbd && v.start ? { ...v, start: "" } : v),
    onSave: async (o) => {
      if (!id && dupOk !== o.name) {
        const d = dupProject(getState(), o);
        if (d) {
          dupOk = o.name;
          toast(
            `'${d.name}' 현장이 이미 있습니다. 같은 현장이면 닫고 기존 현장을 쓰세요. 다른 현장이면 저장을 한 번 더 누르세요.`,
          );
          return false;
        }
      }
      if (o.startTbd) o.start = "";
      if (o.start && o.end && o.end < o.start) {
        toast("준공일이 착공일보다 빠릅니다.");
        return false;
      }
      const nid = await save("projects", o);
      if (nid && !id) {
        setUi("tab", "estimates");
        navigate("/projects/" + nid);
      }
      return !!nid;
    },
    onDelete: id ? () => deleteProject(navigate, id, p.updatedAt) : null,
  });
}

// 현장과 딸린 기록(견적·원가·일정·수금·하자·작업일지, 자동견적 원본)을 모두 지웁니다.
// 구글 캘린더 일정 지우기는 캘린더 연동을 옮길 때 붙입니다.
export async function deleteProject(navigate, id, expectedUpdatedAt) {
  if (deny("del")) return;
  setUi("delProj", null);
  const S = getState();
  if (MODE === "server") {
    if (!(await remove("projects", id, expectedUpdatedAt))) return false;
    toast("현장을 삭제했습니다.");
    if (location.pathname !== "/projects") navigate("/projects");
    return true;
  }
  for (const c of SITE_COLS)
    for (const x of S[c].filter((x) => x.projectId === id))
      await remove(c, x.id);
  for (const x of S.trash.filter((x) => x.projectId === id))
    await remove("schedules", x.id);
  for (const q of (S.quotes || []).filter((q) => q.projectId === id))
    await remove("quotes", q.id);
  await remove("projects", id);
  toast("현장을 삭제했습니다.");
  if (location.pathname !== "/projects") navigate("/projects");
}

export async function setStatus(id, s) {
  if (deny("sites")) return;
  const p = byId(getState(), "projects", id);
  if (p && p.status !== s) await save("projects", { ...p, status: s });
}

export async function applyStatus(id, s) {
  if (deny("sites")) return;
  const p = byId(getState(), "projects", id);
  if (p && (await save("projects", { ...p, status: s })))
    toast(`'${p.name}'을(를) ${s}(으)로 바꿨습니다.`);
}

export async function applyAllStatus() {
  if (deny("sites")) return;
  let n = 0;
  for (const p of getState().projects.slice()) {
    const s = suggestStatus(getState(), p);
    if (s && (await save("projects", { ...p, status: s }))) n++;
  }
  toast(`현장 ${n}곳의 단계를 바꿨습니다.`);
}
