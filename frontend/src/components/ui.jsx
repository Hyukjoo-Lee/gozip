// 여러 화면에서 같이 쓰는 작은 조각들. 원본의 pill, rateCell, emptyBox, paged/pager를 옮겼습니다.
import { useState } from "react";

// 상태 표시 (예: 시공중, 확정, 연체). 색은 erp.css의 .pill.<상태> 에서 정합니다.
export const Pill = ({ s }) => <span className={`pill ${s ?? ""}`}>{s}</span>;

// 이익률 표시: 10% 미만 빨강, 20% 이상 초록
export const RateCell = ({ r }) =>
  r === null ? (
    <span className="mut">–</span>
  ) : (
    <span className={r < 10 ? "neg" : r >= 20 ? "pos" : ""}>
      {r.toFixed(1)}%
    </span>
  );

export const EmptyBox = ({ msg, children }) => (
  <div className="empty">
    <div>{msg}</div>
    {children}
  </div>
);

// 화면 제목 줄
export const Head = ({ title, sub, children }) => (
  <div className="head">
    <div>
      <h1>{title}</h1>
      {sub && <div className="sub">{sub}</div>}
    </div>
    {children && <div className="row">{children}</div>}
  </div>
);

// ===== 쪽 나누기 =====
// 8개 넘으면 페이지로 넘겨 봅니다. key마다(탭·필터별) 보던 쪽을 따로 기억합니다(다른 화면에 갔다 와도 유지).
export const PER = 8;
const pageMemo = {};
export function usePaged(list, key) {
  const [, force] = useState(0);
  const pages = Math.max(1, Math.ceil(list.length / PER));
  const p = Math.min(pageMemo[key] || 0, pages - 1);
  const go = (n) => {
    pageMemo[key] = n;
    force((x) => x + 1);
  };
  return {
    items: list.slice(p * PER, p * PER + PER),
    p,
    pages,
    total: list.length,
    go,
  };
}

export function Pager({ P, unit = "곳" }) {
  if (P.pages <= 1) return null;
  const from = P.p * PER + 1;
  const to = Math.min(P.total, (P.p + 1) * PER);
  const nums = [];
  for (let i = 0; i < P.pages; i++) {
    if (P.pages > 7 && i > 1 && i < P.pages - 2 && Math.abs(i - P.p) > 1) {
      if (nums[nums.length - 1] !== "…") nums.push("…");
      continue;
    }
    nums.push(i);
  }
  return (
    <div className="pager">
      <span className="sub">
        {P.total}
        {unit} 중 {from}–{to}
      </span>
      <div className="row" style={{ gap: 4 }}>
        <button
          onClick={() => P.go(P.p - 1)}
          disabled={P.p === 0}
          aria-label="이전 쪽"
        >
          ‹ 이전
        </button>
        {nums.map((i, k) =>
          i === "…" ? (
            <span key={"e" + k} className="mut">
              …
            </span>
          ) : (
            <button
              key={i}
              className={i === P.p ? "on" : ""}
              onClick={() => P.go(i)}
            >
              {i + 1}
            </button>
          ),
        )}
        <button
          onClick={() => P.go(P.p + 1)}
          disabled={P.p >= P.pages - 1}
          aria-label="다음 쪽"
        >
          다음 ›
        </button>
      </div>
    </div>
  );
}
