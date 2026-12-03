// 공정 일정 계산과 화면 설정. 원본 interior-erp.html의 '공정 일정' 부분(mondayOf, holName, dayKind, 정렬, 칸 나누기)입니다.
import { byId } from "../api/store.js";
import { parse, ymd } from "./util.js";
import { tradeIdx } from "./trade.js";
import { getUi, initUi, setUi } from "./ui.js";

export const DOWK = "일월화수목금토";
export const mondayOf = (d) => {
  const x = parse(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return ymd(x);
};

// 기능 켜기·끄기(설정 '기능'). useLabor: 공정마다 인원·일당을 넣어 인건비를 계산
export const feat = (S) => byId(S, "settings", "features") || {};

// 공휴일 이름. 원본은 구글 '대한민국의 휴일' 캘린더를 먼저 보고, 없으면 settings/holidays를 봅니다.
// 지금(브라우저 저장 모드)은 원본의 로컬 모드처럼 settings/holidays만 봅니다. 구글 연동은 서버 단계에서 붙입니다.
export const holName = (S, d) =>
  (byId(S, "settings", "holidays")?.days || {})[d] || "";
export function dayKind(S, d) {
  if (holName(S, d)) return "hol";
  const w = parse(d).getDay();
  return w === 0 ? "sun" : w === 6 ? "sat" : "";
}

// 전체 현장 공정표는 현장마다 색을 달리합니다(현장 하나만 볼 때는 공종 색).
export const SITE_PAL = [
  "#2f6fb0",
  "#c0532b",
  "#2e8a4f",
  "#8a4fb8",
  "#b0801f",
  "#1f8a8a",
  "#c0477a",
  "#5d6e1f",
  "#7a5a40",
  "#4b5bd1",
];

// 정렬 방법. pend: 끌어서 옮긴 뒤 저장이 끝날 때까지 붙잡아 둔 순서
export function schCmp(sort, TR, pend = {}) {
  const ti = (t) => tradeIdx(t, TR);
  return (
    {
      date: (a, b) =>
        a.start.localeCompare(b.start) || ti(a.trade) - ti(b.trade),
      trade: (a, b) =>
        ti(a.trade) - ti(b.trade) || a.start.localeCompare(b.start),
      team: (a, b) =>
        (a.team || "￿").localeCompare(b.team || "￿", "ko") ||
        a.start.localeCompare(b.start),
      manual: (a, b) => {
        const o = (s) =>
          pend[s.id] ?? (typeof s.order === "number" ? s.order : 1e9);
        return o(a) - o(b) || a.start.localeCompare(b.start);
      },
    }[sort] || ((a, b) => a.start.localeCompare(b.start))
  );
}

// 같은 공종 공정을 한 줄에 모을 때, 날짜가 겹치면 그 줄 안에서 아래 칸으로 내립니다. 공정 id → 칸 번호
export function laneOf(arr) {
  const ends = [];
  const lane = new Map();
  arr.forEach((s) => {
    let k = ends.findIndex((e) => e < s.start);
    if (k < 0) {
      k = ends.length;
      ends.push(s.end);
    } else ends[k] = s.end;
    lane.set(s.id, k);
  });
  return { lane, n: ends.length };
}

// ===== 화면 설정(이 브라우저에 기억) =====
// 원본과 같은 저장 이름(erp-schProj 등)을 씁니다.
export function lsSet(k, v) {
  try {
    localStorage.setItem("erp-" + k, JSON.stringify(v));
  } catch {
    /* 무시 */
  }
}
function lsGet(k, d) {
  try {
    const v = localStorage.getItem("erp-" + k);
    return v == null ? d : JSON.parse(v);
  } catch {
    return d;
  }
}
// 공정 일정 화면 설정을 처음 한 번 불러옵니다.
export function loadSchPrefs() {
  if (getUi("schPrefs")) return;
  initUi("schPrefs", true);
  const narrow = typeof window !== "undefined" && window.innerWidth <= 640;
  initUi("schProj", lsGet("schProj", ""));
  initUi("schView", lsGet("schView", narrow ? "month" : "gantt"));
  initUi("schWeeks", lsGet("schWeeks", 4));
  initUi("schLabel", lsGet("schLabel", "trade"));
  initUi("schSort", lsGet("schSort", "date"));
  initUi("schZoom", lsGet("schZoom", "M"));
  initUi("schGroup", lsGet("schGroup", "trade"));
}
export function setSch(k, v) {
  setUi(k, v);
  lsSet(k, v);
}
