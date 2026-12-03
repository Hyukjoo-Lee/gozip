// 하자·작업일지 목록과 계산. 원본 interior-erp.html의 '하자 접수', '작업일지' 부분입니다.
import { parse, span, today, ymd } from "./util.js";

export const WEATHER = ["맑음", "흐림", "비", "눈", "폭염", "한파", "강풍"];
export const D_STATUS = ["접수", "방문예정", "처리중", "완료", "보류"];
export const D_CHARGE = ["무상(하자보수)", "고객 부담", "업체 부담"];
export const D_PLACES = [
  "거실",
  "주방",
  "욕실1(공용)",
  "욕실2(부부)",
  "안방",
  "침실",
  "현관",
  "발코니",
  "드레스룸",
  "세탁실",
  "공용부",
  "기타",
];
export const WARRANTY_YEARS = 1; // 하자보수 기간: 준공 후 1년 기준

// 방문일이 지났는데 아직 처리 안 된 하자
export const defLate = (d) =>
  d.status !== "완료" &&
  d.status !== "보류" &&
  d.visitDate &&
  d.visitDate < today();
// 접수 후 지난 날(완료면 완료일까지)
export const defAge = (d) =>
  d.date ? span(d.date, d.doneDate || today()) - 1 : 0;

export function warrantyOf(p) {
  if (!p || !p.end) return null;
  const x = parse(p.end);
  x.setFullYear(x.getFullYear() + WARRANTY_YEARS);
  const until = ymd(x);
  return { until, inside: today() <= until };
}

// 미처리 하자를 위로, 같은 상태면 최근 접수부터(현장 상세 '하자' 탭)
export const defSort = (a, b) =>
  (a.status === "완료") - (b.status === "완료") ||
  (b.date || "").localeCompare(a.date || "");

// 그 날 그 현장 공정을 작업일지 줄로
export const wlToday = (S, pid, date) =>
  S.schedules
    .filter((s) => s.projectId === pid && s.start <= date && s.end >= date)
    .map((s) => ({
      trade: s.trade,
      team: s.team || "",
      workers: "",
      work: s.memo && s.memo !== s.trade ? s.memo : "",
    }));
