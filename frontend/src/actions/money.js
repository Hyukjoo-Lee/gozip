// 수금·원가 입력. 원본의 editPayment, markPaid, autoPayments, editCost입니다.
// 구글 캘린더 반영(afterSave, gcDelQuiet)은 서버 단계에서 붙입니다(docs/later.md).
import { openForm } from "../components/form.jsx";
import { toast } from "../components/toast.js";
import { byId, getState, getTrades, remove, save } from "../api/store.js";
import { deny } from "../lib/perm.js";
import { C_STATUS, C_TYPES, PAY_STAGES } from "../lib/constants.js";
import { addDays, span, today } from "../lib/util.js";

const projOpts = (S) => S.projects.map((p) => [p.id, p.name]);

export function editPayment(id, pid) {
  if (deny("moneyEdit")) return;
  const S = getState();
  const x = id
    ? byId(S, "payments", id)
    : { projectId: pid, stage: "계약금", due: today(), paid: false };
  if (!x) return;
  openForm({
    title: id ? "수금 단계 수정" : "수금 단계 추가",
    data: x,
    fields: [
      {
        k: "projectId",
        label: "현장",
        type: "select",
        options: projOpts(S),
        full: 1,
      },
      { k: "stage", label: "단계", type: "select", options: PAY_STAGES },
      { k: "amount", label: "금액(원) *", type: "number", req: 1 },
      { k: "due", label: "예정일", type: "date" },
      { k: "paidDate", label: "입금일", type: "date" },
      { k: "paid", label: "입금 완료", type: "check", full: 1 },
      { k: "memo", label: "메모", full: 1 },
    ],
    onSave: async (o) => {
      if (o.paid && !o.paidDate) o.paidDate = today();
      return !!(await save("payments", o));
    },
    onDelete: id ? async () => remove("payments", id, x.updatedAt) : null,
  });
}

export async function markPaid(id) {
  if (deny("moneyEdit")) return;
  const x = byId(getState(), "payments", id);
  if (!x) return;
  if (await save("payments", { ...x, paid: true, paidDate: today() }))
    toast("입금 확인으로 표시했습니다.");
}

// 계약금 30% · 중도금 40% · 잔금(나머지). 만 원 단위로 반올림합니다.
export async function autoPayments(pid) {
  if (deny("moneyEdit")) return;
  const p = byId(getState(), "projects", pid);
  const c = +p.contract || 0;
  const a = Math.round((c * 0.3) / 10000) * 10000;
  const b = Math.round((c * 0.4) / 10000) * 10000;
  const mid =
    p.start && p.end
      ? addDays(p.start, Math.floor(span(p.start, p.end) / 2))
      : "";
  for (const o of [
    { projectId: pid, stage: "계약금", amount: a, due: today(), paid: false },
    { projectId: pid, stage: "중도금", amount: b, due: mid, paid: false },
    {
      projectId: pid,
      stage: "잔금",
      amount: c - a - b,
      due: p.end || "",
      paid: false,
    },
  ])
    if (!(await save("payments", o))) return;
  toast("계약금·중도금·잔금을 만들었습니다.");
}

export function editCost(id, pid) {
  if (deny("moneyEdit")) return;
  const S = getState();
  const TR = getTrades(S);
  let c = id
    ? byId(S, "costs", id)
    : {
        projectId: pid || S.projects[0]?.id,
        date: today(),
        type: "자재",
        status: "발주",
      };
  if (!c) return;
  if (!S.projects.length) {
    toast("먼저 현장을 등록하세요.");
    return;
  }
  if (!c.trade) c = { ...c, trade: TR[0] };
  openForm({
    title: id ? "발주·지출 수정" : "발주·지출 등록",
    data: c,
    fields: [
      {
        k: "projectId",
        label: "현장",
        type: "select",
        options: projOpts(S),
        full: 1,
      },
      { k: "date", label: "일자", type: "date" },
      { k: "trade", label: "공종", type: "select", options: TR },
      { k: "type", label: "구분", type: "select", options: C_TYPES },
      { k: "status", label: "상태", type: "select", options: C_STATUS },
      {
        k: "item",
        label: "품목 *",
        req: 1,
        full: 1,
        ph: "예: 포세린 타일 600각 30박스",
      },
      { k: "vendor", label: "거래처", vendorPick: true },
      { k: "amount", label: "금액(원) *", type: "number", req: 1 },
      { k: "memo", label: "메모", type: "textarea", full: 1 },
    ],
    onSave: (o) => save("costs", o),
    onDelete: id ? () => remove("costs", id, c.updatedAt) : null,
  });
}
