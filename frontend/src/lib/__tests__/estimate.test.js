// 엑셀 견적서 불러오기 검증: 원본 interior-erp.html의 parseEstimateBook과 옮긴 함수(lib/estimate.js)가
// 같은 엑셀 파일에서 같은 결과를 내는지 비교합니다. 엑셀 파일은 테스트 안에서 가짜로 만듭니다.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { parseEstimateBook, estGroups, mapTrade } from "../estimate.js";
import { estCalc } from "../calc.js";
import { DEFAULT_TRADES } from "../constants.js";
import { today } from "../util.js";

// ---- 원본에서 함수 꺼내기 ----
const html = readFileSync(
  fileURLToPath(new URL("../../../../interior-erp.html", import.meta.url)),
  "utf8",
);
const between = (a, b) => {
  const i = html.indexOf(a);
  const j = html.indexOf(b, i);
  if (i < 0 || j < 0)
    throw new Error(`원본에서 "${a}" 부분을 찾지 못했습니다.`);
  return html.slice(i, j);
};
const line = (start) => {
  const i = html.indexOf(start);
  if (i < 0) throw new Error(`원본에서 "${start}" 줄을 찾지 못했습니다.`);
  return html.slice(i, html.indexOf("\n", i));
};
const src = [
  ...[
    "const won=",
    "const sum=",
    "const tradeIdx=",
    "const estGroups=",
    "const itemAmt=",
  ].map(line),
  between("function estCalc(e){", "const laborDays="),
  between("const TRADE_RULES=", "async function xlPick"),
].join("\n");
function original(TRADES) {
  return new Function(
    "XLSX",
    "TRADES",
    "TODAY",
    `${src}\nreturn {parseEstimateBook,estGroups,mapTrade}`,
  )(XLSX, TRADES, today());
}

// ---- 가짜 엑셀 만들기 (파일로 썼다가 다시 읽어서, 실제 파일을 넣을 때와 같게) ----
function book(sheets) {
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of sheets)
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return XLSX.read(XLSX.write(wb, { type: "array", bookType: "xlsx" }), {
    type: "array",
  });
}

// 1) 머리줄 두 줄(합계 → 단가/금액), 코드 1000·2000…, 소계, 미포함, 소계 0인 공종, [B] 간접공사비에서 끝
function detailRows() {
  return [
    ["상세내역서"],
    [],
    ["코드", "품 명", "상세내용", "단위", "수량", "합계", ""],
    ["", "", "", "", "", "단가", "금액"],
    ["1000", "가설공사", "", "", "", "", ""],
    ["1001", "엘리베이터 보양", "복도 포함", "식", 1, 350000, 350000],
    ["1002", "타일공사", "현관 바닥", "m2", 3.3, 52000, 171600],
    ["", "소계", "", "", "", "", 521600],
    ["2000", "철거공사", "", "", "", "", ""],
    ["2001", "주방 철거", "", "식", 1, 900000, 900000],
    ["2002", "욕실 철거", "2개소", "개소", 2, 450000, 900000],
    ["2003", "창호 철거(선택안)", "", "식", 0, 300000, 0],
    ["", "소계", "", "", "", "", 1800000],
    ["3000", "목 공 사", "", "", "", "", ""],
    ["3001", "천장 평탄화", "석고보드  9.5T", "㎡", 72.5, 32000, 2320000],
    ["3002", "아트월", "", "ea", 1, 1200000, 1200000],
    ["3003", "붙박이장 (미포함)", "", "식", 1, 800000, 800000],
    ["", "소계", "", "", "", "", 3520000],
    ["4000", "도장공사", "", "", "", "", ""],
    ["4001", "탄성코트", "", "식", 1, 400000, 400000],
    ["", "소계", "", "", "", "", 0],
    ["5000", "욕실공사", "", "", "", "", ""],
    ["5001", "양변기", "", "EA", 2, 280000, 560000],
    ["5002", "세면대", "", "EA", 2, 190000, 380001],
    ["", "소계", "", "", "", "", 940020], // 20원 차이: 알림이 떠야 함
    ["", "직접공사비 합계", "", "", "", "", 6791601],
    ["[B]", "간접공사비", "", "", "", "", ""],
    ["", "산재보험", "", "식", 1, 100000, 100000],
  ];
}
function summaryRows(total) {
  return [
    ["공 사 견 적 서"],
    ["2026년 3월 5일"],
    ["직접공사비", "", 6791601],
    ["이윤", "직접공사비의 8%"],
    ["관리비", "직접 공사비 4.5 %"],
    ["총 공사비 합계 [A]", "십만원 미만 절삭", total],
    ["부가세 포함 총공사비", "", ""],
  ];
}
// 1)의 총공사비: 십만원 단위 절사로 맞도록 원본으로 한 번 계산해서 넣습니다(절사 단위 찾기도 확인).
function book1() {
  const O = original(DEFAULT_TRADES);
  const r = O.parseEstimateBook(
    book([
      ["갑지", summaryRows(0)],
      ["상세내역서", detailRows()],
    ]),
    "x.xlsx",
  );
  const total = estCalc({
    items: r.items,
    marginRate: r.marginRate,
    roundDown: true,
    roundUnit: 100000,
  }).supply;
  return book([
    ["갑지", summaryRows(total)],
    ["상세내역서", detailRows()],
  ]);
}

// 2) 머리줄 한 줄, 코드 칸 없음, 단가와 금액이 안 맞는 줄, 소계가 다른 공종, 공종 제목만 있는 줄
function book2() {
  return book([
    [
      "내역",
      [
        ["품목", "규격", "단위", "수량", "단가", "금액", "비고"],
        ["전기공사", "", "", "", "", "", ""],
        ["콘센트 교체", "", "EA", "38", "18,000", "684,000", ""],
        ["조명 교체", "LED", "EA", 12, 0, 540000, ""],
        ["분전반", "", "식", 1, 330000, 333000, ""],
        ["소계", "", "", "", "", 1500000, ""],
        ["바닥공사", "", "", "", "", "", ""],
        ["강마루", "", "평", 28, 135000, 3780000, ""],
        ["걸레받이", "", "m", 60, 9000, 540000, "안내용(미합계)"],
        ["시스템 에어컨", "", "", "", "", "", ""],
        ["천장형 2way", "", "대", 3, 1450000, 4350000, ""],
        ["합계", "", "", "", "", 9705000, ""],
      ],
    ],
  ]);
}

const pick = (r) => JSON.parse(JSON.stringify(r)); // 결과 비교용(정규식 등 제외)

describe("엑셀 견적 불러오기(parseEstimateBook)는 원본과 같다", () => {
  const lists = [DEFAULT_TRADES, ["철거", "목수", "타일", "바닥", "청소"]]; // 기본 공종 목록, 바꾼 공종 목록
  for (const TR of lists) {
    const O = original(TR);
    it(`요약 시트 + 상세내역서 (공종 ${TR.length}개)`, () => {
      const wb = book1();
      const a = parseEstimateBook(XLSX, wb, "견적서(가짜 고객) 최종.xlsx", TR);
      const b = O.parseEstimateBook(wb, "견적서(가짜 고객) 최종.xlsx");
      expect(pick(a)).toStrictEqual(pick(b));
      expect(estGroups(a.items, TR)).toStrictEqual(O.estGroups(b.items));
    });
    it(`머리줄 한 줄짜리 내역 (공종 ${TR.length}개)`, () => {
      const wb = book2();
      expect(pick(parseEstimateBook(XLSX, wb, "quote.xls", TR))).toStrictEqual(
        pick(O.parseEstimateBook(wb, "quote.xls")),
      );
    });
    it(`읽을 수 없는 엑셀은 같은 이유로 실패 (공종 ${TR.length}개)`, () => {
      const bad = [
        book([
          [
            "a",
            [
              ["이름", "전화"],
              ["가", "010"],
            ],
          ],
        ]), // 머리줄 없음
        book([
          [
            "a",
            [
              ["품명", "단위", "수량"],
              ["x", "식", 1],
            ],
          ],
        ]), // 단가·금액 칸 없음
        book([
          [
            "a",
            [
              ["품명", "단위", "수량", "단가"],
              ["x", "식", 0, 100],
            ],
          ],
        ]), // 항목 없음
      ];
      for (const wb of bad) {
        let ea, eb;
        try {
          parseEstimateBook(XLSX, wb, "a.xlsx", TR);
        } catch (e) {
          ea = e;
        }
        try {
          O.parseEstimateBook(wb, "a.xlsx");
        } catch (e) {
          eb = e;
        }
        expect(ea).toBeTruthy();
        expect(ea).toStrictEqual(eb);
      }
    });
  }
  it("공종 이름 분류(mapTrade)", () => {
    const names = [
      "가설공사",
      "철거 공사",
      "방수/미장",
      "샷시",
      "전기공사",
      "조명",
      "냉난방",
      "설비공사",
      "타일",
      "욕실",
      "필름",
      "도배",
      "마루",
      "페인트",
      "싱크대",
      "입주청소",
      "목공사",
      "목 공 사",
      "기타공사",
      "알 수 없음",
      "",
    ];
    for (const TR of lists) {
      const O = original(TR);
      for (const n of names) expect(mapTrade(n, TR), n).toBe(O.mapTrade(n));
    }
  });
  it("가짜 엑셀이 정말 여러 경우를 지나간다", () => {
    const r = parseEstimateBook(
      XLSX,
      book1(),
      "견적서(가짜 고객) 최종.xlsx",
      DEFAULT_TRADES,
    );
    expect(r.roundUnit).toBe(100000); // 십만원 절사를 찾음
    expect(r.marginRate).toBe(12.5); // 8% + 4.5%
    expect(r.date).toBe("2026-03-05");
    expect(r.skipped).toBeGreaterThan(0); // 0원·미포함·소계 0인 줄을 뺌
    expect(r.warns.length).toBeGreaterThan(0); // 소계가 다른 공종을 알림
    expect(r.title).toBe("가짜 고객 견적");
    const r2 = parseEstimateBook(XLSX, book2(), "quote.xls", DEFAULT_TRADES);
    expect(r2.warns.length).toBeGreaterThan(0);
  });
});
