// 금액 계산 검증: 원본 interior-erp.html의 계산 함수와 옮긴 함수(lib/calc.js)가 같은 답을 내는지 비교합니다.
// 원본 파일에서 계산 부분을 그대로 꺼내 실행하므로, 원본과 한 원이라도 다르면 이 테스트가 실패합니다.
// 실행: frontend 폴더에서 npm test
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import {
  estCalc,
  finCalc,
  laborCost,
  laborDays,
  progress,
  payState,
} from "../calc.js";
import { today } from "../util.js";
import { makeSample } from "../../dev/sample.js";

// ---- 원본에서 계산 함수 꺼내기 ----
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
const utilSrc = [
  "const pad=",
  "const ymd=",
  "const parse=",
  "const span=",
  "const sum=",
]
  .map(line)
  .join("\n");
const calcSrc = between("// ===== calculations =====", "// ===== store =====");
function original(S) {
  // 원본은 S(데이터)와 TODAY(오늘)를 전역으로 씁니다.
  return new Function(
    "S",
    "TODAY",
    `${utilSrc}\n${calcSrc}\nreturn {estCalc,finCalc,laborCost,laborDays,progress,payState}`,
  )(S, today());
}
const O = original({ projects: [], costs: [], schedules: [], payments: [] });

// ---- 같은 무작위 값이 매번 나오게(실패하면 다시 재현할 수 있게) ----
function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}
const pick = (r, a) => a[Math.floor(r() * a.length)];

function randomEstimate(r) {
  const n = Math.floor(r() * 40);
  const items = Array.from({ length: n }, () => ({
    trade: pick(r, ["철거", "목공", "타일", "도배"]),
    name: "항목",
    unit: pick(r, ["식", "m²", "평", "EA"]),
    // 소수 수량, 빈 값, 문자 숫자, 음수(할인 줄)까지 섞습니다.
    qty: pick(r, [1, 2, 3.5, 0.3, 12.75, "", "4", 0, 100, 33.3]),
    price: pick(r, [
      0,
      1000,
      12345,
      87000,
      1530000,
      "",
      "25000",
      -50000,
      999999,
      3333,
    ]),
  }));
  return {
    items,
    marginRate: pick(r, [0, 5, 10, 12.5, 15, "", "8", 33.3]),
    vat: r() < 0.5,
    roundDown: r() < 0.5,
    roundUnit: pick(r, [undefined, "", 10000, 100000, 1000, "100000"]),
  };
}

describe("견적 금액 계산(estCalc)은 원본과 같다", () => {
  it("정해 둔 예시", () => {
    const cases = [
      {},
      { items: [] },
      {
        items: [{ qty: 1, price: 1234567 }],
        marginRate: 10,
        vat: true,
        roundDown: true,
      },
      {
        items: [
          { qty: 3.3, price: 45000 },
          { qty: 1, price: 2500000 },
        ],
        marginRate: 12.5,
        vat: true,
        roundDown: true,
        roundUnit: 100000,
      },
      {
        items: [{ qty: "2", price: "15000" }],
        marginRate: "7",
        vat: false,
        roundDown: false,
      },
      { items: [{ qty: 1, price: 999999 }], roundDown: true, roundUnit: 1000 },
    ];
    for (const e of cases) expect(estCalc(e)).toStrictEqual(O.estCalc(e));
  });
  it("무작위 견적 5,000건", () => {
    const r = rng(20261203);
    for (let k = 0; k < 5000; k++) {
      const e = randomEstimate(r);
      expect(estCalc(e), JSON.stringify(e)).toStrictEqual(O.estCalc(e));
    }
  });
});

describe("공정 인건비·진행률·수금 상태는 원본과 같다", () => {
  const r = rng(7);
  const days = [
    "2026-01-01",
    "2026-02-28",
    "2026-03-01",
    "2026-12-31",
    "",
    undefined,
  ];
  it("laborDays / laborCost", () => {
    for (let k = 0; k < 1000; k++) {
      const s = {
        start: pick(r, days),
        end: pick(r, days),
        workers: pick(r, [0, 1, 2, "3", ""]),
        wage: pick(r, [0, 180000, "250000", ""]),
        days: pick(r, [undefined, "", null, 0, 2, "5", 1.5]),
      };
      expect(laborDays(s)).toStrictEqual(O.laborDays(s));
      expect(laborCost(s)).toStrictEqual(O.laborCost(s));
    }
  });
  it("progress / payState", () => {
    for (let k = 0; k < 500; k++) {
      const p = { start: pick(r, days), end: pick(r, days) };
      expect(progress(p)).toStrictEqual(O.progress(p));
      const x = { paid: r() < 0.4, due: pick(r, days) };
      expect(payState(x)).toStrictEqual(O.payState(x));
    }
  });
});

describe("현장 돈 계산(finCalc)은 원본과 같다", () => {
  it("가짜 데이터의 모든 현장", () => {
    const S = makeSample();
    const OS = original(S);
    expect(S.projects.length).toBeGreaterThan(0);
    for (const p of S.projects)
      expect(finCalc(S, p), p.name).toStrictEqual(OS.finCalc(p));
  });
  it("가짜 견적도 원본과 같다", () => {
    const S = makeSample();
    for (const e of S.estimates)
      expect(estCalc(e), e.title).toStrictEqual(O.estCalc(e));
  });
});
