// 원가·발주. 원본 vCosts를 옮겼습니다.
import { byId, useStore } from "../api/store.js";
import { Pill } from "../components/ui.jsx";
import { CostTable, ProjSelect } from "../components/MoneyTabs.jsx";
import { editCost } from "../actions/money.js";
import { C_STATUS, C_TYPES } from "../lib/constants.js";
import { sum, won } from "../lib/util.js";
import { useUi } from "../lib/ui.js";

export default function Costs() {
  const S = useStore();
  const [costProj, setProj] = useUi("costProj", "");
  const [costFilter, setFilter] = useUi("costFilter");
  const [costType0, setType] = useUi("costType");
  const pid = costProj && byId(S, "projects", costProj) ? costProj : "";
  const all = S.costs
    .filter((c) => !pid || c.projectId === pid)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  // 예전 기록의 다른 구분(예: 외주)도 칩으로 보여 줍니다.
  const types = [
    ...C_TYPES,
    ...new Set(all.map((c) => c.type).filter((t) => t && !C_TYPES.includes(t))),
  ];
  const costType =
    costType0 !== "전체" && !types.includes(costType0) ? "전체" : costType0;
  const list = all.filter(
    (c) =>
      (costFilter === "전체" || c.status === costFilter) &&
      (costType === "전체" || c.type === costType),
  );
  const vendors = {};
  all.forEach((c) => {
    if (c.status !== "결제완료") {
      const v = c.vendor || "(미지정)";
      vendors[v] = (vendors[v] || 0) + (+c.amount || 0);
    }
  });
  const vv = Object.entries(vendors).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div className="head">
        <h1>원가·발주</h1>
        <button className="pri" onClick={() => editCost(null, pid)}>
          + 발주·지출 등록
        </button>
      </div>
      <div className="cols">
        <div className="panel">
          <h2>거래처별 미결제</h2>
          <div className="list">
            {vv.length ? (
              vv.map(([v, a]) => (
                <div key={v} className="it">
                  <span>{v}</span>
                  <span className="num">{won(a)}</span>
                </div>
              ))
            ) : (
              <div className="mut">미결제 거래처가 없습니다.</div>
            )}
          </div>
        </div>
        <div className="panel">
          <h2>상태별</h2>
          <div className="list">
            {C_STATUS.map((s) => {
              const l = all.filter((c) => c.status === s);
              return (
                <div key={s} className="it">
                  <span>
                    <Pill s={s} /> {l.length}건
                  </span>
                  <span className="num">{won(sum(l, (c) => c.amount))}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="row">
        <ProjSelect S={S} value={pid} onChange={setProj} />
        <span className="sub">
          {list.length}건 · 합계{" "}
          <b className="num">{won(sum(list, (c) => c.amount))}</b>원
        </span>
      </div>
      <div className="chips">
        <span
          className="sub"
          style={{ alignSelf: "center", minWidth: "2.5em" }}
        >
          구분
        </span>
        {["전체", ...types].map((t) => (
          <button
            key={t}
            className={`chip ${costType === t ? "on" : ""}`}
            onClick={() => setType(t)}
          >
            {t}
          </button>
        ))}
      </div>
      <div className="chips">
        <span
          className="sub"
          style={{ alignSelf: "center", minWidth: "2.5em" }}
        >
          상태
        </span>
        {["전체", ...C_STATUS].map((s) => (
          <button
            key={s}
            className={`chip ${costFilter === s ? "on" : ""}`}
            onClick={() => setFilter(s)}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="panel">
        <CostTable S={S} list={list} showProject />
      </div>
    </>
  );
}
