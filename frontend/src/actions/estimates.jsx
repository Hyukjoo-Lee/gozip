// 견적 열기·확정·삭제·엑셀로 새 견적. 원본의 editEstimate, confirmEstimate, delEstimate, xlPick입니다.
import { openSheet, closeLayer } from "../components/form.jsx";
import { toast } from "../components/toast.js";
import EstimateEditor from "../components/EstimateEditor.jsx";
import { byId, getState, getTrades, remove, save } from "../api/store.js";
import { deny } from "../lib/perm.js";
import { estCalc } from "../lib/calc.js";
import { readEstimateFile, xlErr } from "../lib/estimate.js";
import { today, won } from "../lib/util.js";

// 견적서 편집기 열기. id가 없으면 pid 현장의 새 견적. imported가 있으면 엑셀에서 읽은 내용을 바로 넣습니다.
export function editEstimate(id, pid, imported) {
  if (deny("moneyEdit")) return;
  const e = id
    ? byId(getState(), "estimates", id)
    : {
        projectId: pid,
        title: "기본 견적",
        date: today(),
        status: "작성중",
        marginRate: 10,
        vat: true,
        roundDown: true,
        items: [],
      };
  if (!e) return;
  openSheet(() => <EstimateEditor est={e} isNew={!id} imported={imported} />);
}

// 엑셀 파일로 새 견적(현장 상세 '견적' 탭의 '엑셀로 새 견적')
export async function estimateFromExcel(file, pid) {
  if (!file || deny("moneyEdit")) return;
  toast("엑셀 견적서를 읽는 중…");
  try {
    const r = await readEstimateFile(file, getTrades(getState()));
    editEstimate(null, pid, r);
  } catch (e) {
    console.warn("xls import", e);
    toast(xlErr(e));
  }
}

// 견적 확정: 같은 현장의 다른 확정 견적은 '제출'로 돌리고, 합계를 현장 계약금액으로 넣습니다.
export async function confirmEstimate(id) {
  if (deny("moneyEdit")) return;
  const S = getState();
  const e = byId(S, "estimates", id);
  const c = estCalc(e);
  for (const o of S.estimates.filter(
    (x) => x.projectId === e.projectId && x.status === "확정" && x.id !== id,
  ))
    if (!(await save("estimates", { ...o, status: "제출" }))) return;
  if (!(await save("estimates", { ...e, status: "확정" }))) return;
  const p = byId(getState(), "projects", e.projectId);
  if (p)
    if (
      !(await save("projects", {
        ...p,
        contract: c.total,
        status: ["상담", "견적"].includes(p.status) ? "계약" : p.status,
      }))
    )
      return;
  toast("견적을 확정하고 계약금액을 " + won(c.total) + "원으로 반영했습니다.");
}

// 견적 삭제: 자동견적에서 만든 견적이면 자동견적 원본도 함께 지웁니다.
export async function delEstimate(id, cur) {
  if (deny("moneyEdit")) return;
  const e = byId(getState(), "estimates", id) || cur;
  if (!(await remove("estimates", id, cur?.updatedAt))) return false;
  if (e && e.quoteId && !(await remove("quotes", e.quoteId))) return false;
  closeLayer();
  toast(
    e && e.quoteId
      ? "견적과 자동견적 원본을 함께 지웠습니다."
      : "견적을 지웠습니다.",
  );
}
