// 금액 계산. 원본 interior-erp.html의 calculations 부분을 그대로 옮겼습니다.
// estCalc는 원본과 결과가 정확히 같아야 합니다. 바꾸지 마세요.
import { span, sum, today } from "./util.js";

export function estCalc(e) {
  const sub = sum(e.items || [], (i) => (+i.qty || 0) * (+i.price || 0));
  const margin = Math.round((sub * (+e.marginRate || 0)) / 100);
  const raw = sub + margin;
  const U = +e.roundUnit || 10000; // 절사 단위: 기본 만원, 엑셀에서 가져온 견적은 엑셀과 같은 단위(예: 십만원)
  const supply = e.roundDown ? Math.floor(raw / U) * U : raw;
  const vat = e.vat ? Math.round(supply * 0.1) : 0;
  return { sub, margin, adj: supply - raw, supply, vat, total: supply + vat };
}

export const laborDays = (s) =>
  s.days !== undefined && s.days !== "" && s.days !== null
    ? +s.days
    : span(s.start, s.end);
export const laborCost = (s) =>
  (+s.workers || 0) * (+s.wage || 0) * laborDays(s);

// 현장 하나의 돈 계산. 원본의 finCalc(p)와 같고, 데이터(S)를 함께 받습니다.
export function finCalc(S, p) {
  const costs = S.costs.filter((c) => c.projectId === p.id);
  const sch = S.schedules.filter((s) => s.projectId === p.id);
  const pays = S.payments.filter((x) => x.projectId === p.id);
  const material = sum(costs, (c) => c.amount);
  const labor = sum(sch, laborCost);
  const cost = material + labor;
  const contract = +p.contract || 0;
  const paid = sum(
    pays.filter((x) => x.paid),
    (x) => x.amount,
  );
  // 원가를 하나도 안 넣었으면 이익률을 계산하지 않는다(100%로 보이는 착시 방지)
  const profit = contract - cost;
  const rate = contract && cost > 0 ? (profit / contract) * 100 : null;
  return {
    material,
    labor,
    cost,
    contract,
    paid,
    unpaid: Math.max(0, contract - paid),
    profit,
    rate,
  };
}

export function progress(p) {
  if (!p.start || !p.end) return null;
  const t = span(p.start, p.end);
  const d = span(p.start, today());
  return Math.max(0, Math.min(100, Math.round((d / t) * 100)));
}

export function payState(x) {
  if (x.paid) return "수금완료";
  if (x.due && x.due < today()) return "연체";
  return "예정";
}
