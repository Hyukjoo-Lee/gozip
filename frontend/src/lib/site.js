// 현장 단위로 보여 주는 값들. 원본 interior-erp.html의 같은 이름 함수를 옮겼습니다(데이터 S를 함께 받습니다).
import { estCalc } from "./calc.js";
import { today } from "./util.js";

// 공정 날짜로 본 공사 기간: 현장 착공·준공일과 공정 일정 중 가장 이른 날 ~ 가장 늦은 날
export function siteSpan(S, p) {
  const its = S.schedules.filter(
    (s) => s.projectId === p.id && s.start && s.end,
  );
  const a =
    [p.start, ...its.map((s) => s.start)].filter(Boolean).sort()[0] || "";
  const b =
    [p.end, ...its.map((s) => s.end)].filter(Boolean).sort().pop() || "";
  return { a, b, n: its.length };
}

// '지금 단계' 제안: 공정이 시작됐는데 계약 이전 단계면 시공중, 마지막 공정이 끝났으면 완료
export function suggestStatus(S, p) {
  if (p.status === "보류") return null;
  const { a, b, n } = siteSpan(S, p);
  if (!n) return null;
  const T = today();
  if (
    ["상담", "견적", "계약"].includes(p.status) &&
    a &&
    T >= a &&
    (!b || T <= b)
  )
    return "시공중";
  if (["계약", "시공중"].includes(p.status) && b && T > b) return "완료";
  return null;
}

// 대시보드·현장 목록의 세부 단계: 계약완료 / 견적 N차 제출완료 / 견적 확정 / 견적 작성중
export function stageLabel(S, p) {
  const s = p.status;
  if (s === "계약") return "계약완료";
  if (!["상담", "견적"].includes(s)) return s;
  const es = S.estimates.filter((e) => e.projectId === p.id);
  if (!es.length) return s;
  if (es.some((e) => e.status === "확정")) return "견적 확정";
  const n = es.filter((e) => e.status === "제출").length;
  if (n) return `견적 ${n}차 제출완료`;
  return "견적 작성중";
}
// 단계 표시의 색: '견적…'은 견적 색, 계약완료는 계약 색
export function stageClass(S, p) {
  const l = stageLabel(S, p);
  return l.startsWith("견적") ? "견적" : l === "계약완료" ? "계약" : p.status;
}

// 계약 전 현장은 확정 견적(없으면 가장 최근 견적)의 합계를 보여 줍니다.
export function estAmt(S, p) {
  const es = S.estimates.filter((e) => e.projectId === p.id);
  if (!es.length) return 0;
  const e =
    es.find((x) => x.status === "확정") ||
    es
      .slice()
      .sort(
        (a, b) =>
          (b.date || "").localeCompare(a.date || "") ||
          (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      )[0];
  return estCalc(e).total;
}

// 오늘 작업 중인 공종
export function todayWork(S, pid) {
  const T = today();
  return S.schedules
    .filter((s) => s.projectId === pid && s.start <= T && s.end >= T)
    .map((s) => s.trade);
}

// 아직 결제하지 않은 원가·발주 금액
export function unpaidCost(S, pid) {
  return S.costs
    .filter((c) => c.projectId === pid && c.status !== "결제완료")
    .reduce((a, c) => a + (+c.amount || 0), 0);
}

// 이미 있는 현장 찾기: 이름(띄어쓰기 무시)이 같거나, 긴 이름이 서로 포함되거나, 연락처가 같으면 같은 현장으로 봅니다. strict면 이름이 같을 때만
const normNm = (s) =>
  String(s || "")
    .replace(/\s+/g, "")
    .toLowerCase();
export function dupProject(S, o, except, strict) {
  const k = normNm(o.name);
  const ph = String(o.phone || "").replace(/\D/g, "");
  if (!k && !ph) return null;
  return (
    S.projects.find((x) => {
      if (x.id === except) return false;
      const n = normNm(x.name);
      if (k && n === k) return true;
      if (strict) return false;
      if (k.length >= 6 && n.length >= 6 && (n.includes(k) || k.includes(n)))
        return true;
      return ph.length >= 9 && String(x.phone || "").replace(/\D/g, "") === ph;
    }) || null
  );
}

// 현장에 딸린 기록 컬렉션(현장을 지우면 함께 지웁니다)
export const SITE_COLS = [
  "estimates",
  "costs",
  "schedules",
  "payments",
  "defects",
  "worklogs",
];
