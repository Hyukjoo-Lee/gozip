// 견적 계산 외의 견적 도구. 원본 interior-erp.html의 같은 이름 함수를 옮겼습니다.
// 엑셀 불러오기(parseEstimateBook)는 원본과 결과가 같아야 합니다(calc.test.js에서 비교).
import { estCalc } from "./calc.js";
import { today, won } from "./util.js";
import { tradeIdx } from "./trade.js";

export const itemAmt = (i) => (+i.qty || 0) * (+i.price || 0);

// 견적 항목을 공종별로 묶습니다: [[공종, [항목 번호…]], …] (공종 목록 순서)
export function estGroups(items, TR) {
  const m = new Map();
  (items || []).forEach((i, n) => {
    const t = i.trade || "기타";
    if (!m.has(t)) m.set(t, []);
    m.get(t).push(n);
  });
  return [...m].sort((a, b) => tradeIdx(a[0], TR) - tradeIdx(b[0], TR));
}

// 절사 단위 이름
export const unitName = (u) =>
  ({ 100000: "십만원", 1000000: "백만원", 1000: "천원" })[+u] || "만원";

// ===== 엑셀 견적서 불러오기 =====
// '상세내역서'처럼 품명·단위·수량 머리줄이 있는 시트를 찾아, 공종 제목줄(1000·2000…) 아래 항목을 그 공종으로 넣습니다.
// 수량 0이거나 금액이 없는 줄(선택안·미포함)은 빼고, 요약 시트의 '직접공사비 N%'를 이윤·관리비로, '절삭'이 있으면 만원 미만 절사로 맞춥니다.
const TRADE_RULES = [
  [/가설|대관|보양/, "기타"],
  [/철거/, "철거"],
  [/방수|미장|조적/, "방수"],
  [/창호|샷시|섀시/, "창호"],
  [/전기/, "전기"],
  [/조명/, "조명"],
  [/공조|냉난방|에어컨/, "시스템에어컨"],
  [/설비|배관|난방/, "설비"],
  [/타일/, "타일"],
  [/욕실|도기|수전/, "도기/수전"],
  [/필름/, "필름"],
  [/도배/, "도배"],
  [/바닥|마루|장판/, "바닥"],
  [/도장|페인트|탄성/, "도장"],
  [/가구|싱크/, "가구"],
  [/청소/, "청소"],
  [/목/, "목공"],
];
// 엑셀의 공종 이름 → 우리 공종 목록의 공종
export function mapTrade(name, TR) {
  const n = String(name || "").replace(/\s/g, "");
  const d = TR.find((t) => n === t || n === t + "공사");
  if (d) return d;
  for (const [re, t] of TRADE_RULES) if (re.test(n) && TR.includes(t)) return t;
  return TR.includes("기타") ? "기타" : TR[0];
}
const xNum = (v) =>
  typeof v === "number" ? v : +String(v ?? "").replace(/[,\s\\₩원]/g, "") || 0;
export const normUnit = (u) => {
  u = String(u || "").trim();
  if (/^(m2|M2|㎡|m\^2|헤베)$/.test(u)) return "m²";
  if (/^ea$/i.test(u)) return "EA";
  return u || "식";
};

// 엑셀 파일(wb) → 견적 내용. XLSX는 SheetJS 라이브러리, TR은 공종 목록입니다.
// 실패하면 {code: 'no_table' | 'no_price' | 'no_items'}를 던집니다.
export function parseEstimateBook(XLSX, wb, fileName, TR) {
  const rowsOf = (n) =>
    XLSX.utils.sheet_to_json(wb.Sheets[n], {
      header: 1,
      raw: true,
      defval: "",
    });
  const flat = (a) => a.map((c) => String(c ?? "").replace(/\s/g, ""));
  let D = null;
  for (const n of wb.SheetNames) {
    const R = rowsOf(n);
    for (let r = 0; r < Math.min(R.length, 60); r++) {
      const h = flat(R[r]);
      const iN = h.findIndex(
        (c) => c === "품명" || c === "품목" || c === "공종명",
      );
      const iU = h.indexOf("단위");
      const iQ = h.indexOf("수량");
      if (iN >= 0 && iU >= 0 && iQ >= 0) {
        D = { R, r, h, iN, iU, iQ };
        break;
      }
    }
    if (D) break;
  }
  if (!D) throw { code: "no_table" };
  const { R, r, h, iN, iU, iQ } = D;
  const s2 = flat(R[r + 1] || []);
  const twoRow = s2.includes("단가");
  const iC = h.findIndex(
    (c) => c === "코드" || c === "번호" || c === "No" || c === "NO",
  );
  const iS = h.findIndex((c) =>
    /^(상세내용|내용|규격|사양|규격·사양|규격사양|비고내용)$/.test(c),
  );
  let iP = -1;
  let iA = -1;
  const iT = h.findIndex((c) => c === "합계" || c === "계");
  if (iT >= 0 && s2[iT] === "단가") {
    iP = iT;
    iA = s2[iT + 1] === "금액" ? iT + 1 : -1;
  } else {
    iP = h.indexOf("단가");
    if (iP < 0) iP = s2.lastIndexOf("단가");
    iA = h.indexOf("금액");
    if (iA < 0) iA = s2.lastIndexOf("금액");
  }
  if (iP < 0 && iA < 0) throw { code: "no_price" };
  let trade = TR.includes("기타") ? "기타" : TR[0];
  const items = [];
  const heads = [];
  const warns = [];
  let skipped = 0;
  let gStart = 0;
  let gName = "";
  for (let k = r + (twoRow ? 2 : 1); k < R.length; k++) {
    const x = R[k];
    const code = String(x[iC] ?? "").trim();
    const name = String(x[iN] ?? "").trim();
    if (
      /^\[B\]/.test(code) ||
      /^\[B\]/.test(name) ||
      /간접\s*공사비/.test(name)
    )
      break;
    if (!name && !code) continue;
    // 공종 소계로 맞춰 보기: 소계가 0이면 그 공종은 견적에서 뺀 것이므로 항목도 뺍니다. 다르면 알려 줍니다.
    if (/소계/.test(name) || /소계/.test(code)) {
      if (iA >= 0 && items.length > gStart) {
        const st = xNum(x[iA]);
        const gs = items.slice(gStart).reduce((a, i) => a + itemAmt(i), 0);
        if (!(st > 0)) {
          skipped += items.length - gStart;
          items.splice(gStart);
        } else if (Math.abs(st - gs) > 5)
          warns.push(
            `${gName || trade}: 엑셀 소계 ${won(st)}원 / 가져온 합계 ${won(gs)}원`,
          );
      }
      gStart = items.length;
      continue;
    }
    if (
      /합계/.test(name) ||
      /합계/.test(code) ||
      /^\[/.test(code) ||
      /^\[/.test(name)
    )
      continue;
    const qs = String(x[iQ] ?? "").trim();
    const u = String(x[iU] ?? "").trim();
    const q = xNum(x[iQ]);
    // 공종 제목줄: 코드가 1000·2000…이거나, 코드가 숫자가 아니면서 단위·수량이 비어 있는 줄
    if ((code && /^\d+000$/.test(code)) || (!qs && !u && !/^\d+$/.test(code))) {
      if (name) {
        trade = mapTrade(name, TR);
        gName = name;
        gStart = items.length;
        if (!heads.includes(name + " → " + trade))
          heads.push(name + " → " + trade);
      }
      continue;
    }
    let price = iP >= 0 ? xNum(x[iP]) : 0;
    const amt = iA >= 0 ? xNum(x[iA]) : null;
    // 금액 칸이 있으면 그 금액을 기준으로 합니다(서비스·미포함처럼 금액 0인 줄은 뺍니다)
    if (amt !== null) {
      if (!(amt > 0) || !(q > 0)) {
        skipped++;
        continue;
      }
      if (!price || Math.abs(q * price - amt) > 1)
        price = Math.round((amt / q) * 100) / 100;
    }
    if (!(q > 0) || !(price > 0)) {
      skipped++;
      continue;
    }
    // '미포함(금액안내)'·'안내용(미합계)' 줄은 소계에 들어가지 않습니다
    if (x.some((c) => /미포함|미합계|안내용/.test(String(c)))) {
      skipped++;
      continue;
    }
    // '복도 벽장식'처럼 묶음 제목 아래 '타일공사'·'목공사' 같은 줄은 그 공종으로 넣습니다
    const own = /공사$/.test(name.replace(/\s/g, ""))
      ? mapTrade(name, TR)
      : null;
    items.push({
      trade: own && own !== "기타" && trade === "기타" ? own : trade,
      name,
      spec:
        iS >= 0
          ? String(x[iS] ?? "")
              .trim()
              .replace(/\s+/g, " ")
          : "",
      unit: normUnit(u),
      qty: Math.round(q * 10000) / 10000,
      price: Math.round(price * 100) / 100,
    });
  }
  if (!items.length) throw { code: "no_items" };
  // 요약 시트: 작성일, 이윤·관리비(%), 절삭, 총공사비
  let margin = 0;
  let date = "";
  let total = 0;
  let round = false;
  let vatIncl = false;
  for (const n of wb.SheetNames) {
    let sm = 0;
    for (const row of rowsOf(n)) {
      const t = row.map((c) => String(c ?? "")).join(" ");
      [...t.matchAll(/직접\s*공사비(?:의)?\s*(\d+(?:\.\d+)?)\s*%/g)].forEach(
        (m) => (sm += +m[1]),
      );
      if (!date) {
        const d = t.match(/(20\d\d)\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
        if (d)
          date = `${d[1]}-${d[2].padStart(2, "0")}-${d[3].padStart(2, "0")}`;
      }
      if (/절삭|절사/.test(t)) round = true;
      if (
        !total &&
        /총\s*공사비\s*합계/.test(t) &&
        /\[A\]|절삭|부가세/.test(t)
      ) {
        const nums = row.map(xNum).filter((v) => v > 1000);
        if (nums.length) total = Math.round(nums[0]);
      }
      if (/부가세\s*포함/.test(t) && /총\s*공사비/.test(t)) vatIncl = true;
    }
    if (!margin && sm) margin = sm;
  }
  const base = String(fileName || "").replace(/\.(xlsx?|xlsm)$/i, "");
  const pm = base.match(/\(([^()]*)\)[^()]*$/);
  // 엑셀 총공사비와 맞는 절사 단위 찾기(만원 → 십만원 → 백만원)
  let roundUnit = 10000;
  margin = Math.round(margin * 100) / 100;
  if (round && total) {
    for (const U of [10000, 100000, 1000000]) {
      if (
        estCalc({ items, marginRate: margin, roundDown: true, roundUnit: U })
          .supply === total
      ) {
        roundUnit = U;
        break;
      }
    }
  }
  return {
    title: (pm ? pm[1].trim() : "엑셀") + " 견적",
    date: date || today(),
    marginRate: margin,
    roundDown: round,
    roundUnit,
    vat: false,
    vatIncl,
    items,
    skipped,
    heads,
    warns,
    total,
  };
}

// 엑셀 읽기 실패 안내
export function xlErr(e) {
  const c = e && e.code;
  if (c === "load")
    return "엑셀 읽기 도구를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.";
  if (c === "no_table")
    return "품명·단위·수량 머리줄이 있는 시트를 찾지 못했습니다.";
  if (c === "no_price") return "단가·금액 칸을 찾지 못했습니다.";
  if (c === "no_items") return "수량과 금액이 있는 항목이 없습니다.";
  return "엑셀 파일을 읽지 못했습니다. .xls 또는 .xlsx 파일인지 확인해 주세요.";
}

// 엑셀 파일 읽기: 처음 쓸 때만 엑셀 읽기 도구를 불러옵니다(첫 화면을 가볍게).
export async function readEstimateFile(file, TR) {
  let XLSX;
  try {
    XLSX = await import("xlsx");
  } catch {
    throw { code: "load" };
  }
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  return parseEstimateBook(XLSX, wb, file.name, TR);
}

// ===== 견적 문자(메신저로 보내기) / CSV =====
export function estText(e, projectName) {
  const c = estCalc(e);
  const g = {};
  e.items
    .filter((i) => i.name || i.price)
    .forEach((i) => (g[i.trade] = g[i.trade] || []).push(i));
  let t = `[견적서] ${projectName || ""}\n${e.title} · ${e.date}\n\n`;
  Object.keys(g).forEach((k) => {
    t += `■ ${k} (${won(g[k].reduce((a, i) => a + (+(i.qty * i.price) || 0), 0))}원)\n`;
    g[k].forEach(
      (i) =>
        (t += ` - ${i.name}${i.spec ? " (" + i.spec + ")" : ""} ${i.qty}${i.unit} × ${won(i.price)} = ${won(i.qty * i.price)}\n`),
    );
    t += "\n";
  });
  t += `직접공사비 ${won(c.sub)}원\n이윤·관리비 ${won(c.margin)}원\n${e.roundDown ? `단수정리 ${won(c.adj)}원\n` : ""}공급가액 ${won(c.supply)}원\n${e.vat ? `부가세 ${won(c.vat)}원\n` : ""}합계 ${won(c.total)}원`;
  return t;
}

export function estCsv(e, projectName) {
  const c = estCalc(e);
  const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const rows = [
    ["현장", projectName || ""],
    ["견적명", e.title],
    ["작성일", e.date],
    [],
    ["공종", "품명", "규격", "단위", "수량", "단가", "금액"],
    ...e.items.map((i) => [
      i.trade,
      i.name,
      i.spec,
      i.unit,
      i.qty,
      i.price,
      i.qty * i.price,
    ]),
    [],
    ["직접공사비", "", "", "", "", "", c.sub],
    ["이윤·관리비", "", "", "", "", "", c.margin],
    ["단수정리", "", "", "", "", "", c.adj],
    ["공급가액", "", "", "", "", "", c.supply],
    ["부가세", "", "", "", "", "", c.vat],
    ["합계", "", "", "", "", "", c.total],
  ];
  return "﻿" + rows.map((r) => r.map(q).join(",")).join("\r\n");
}
