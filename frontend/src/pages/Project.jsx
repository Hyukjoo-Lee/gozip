// 현장 상세. 원본 vProject를 옮겼습니다.
// 아래 탭 중 작업일지·하자는 5단계에서 옮깁니다.
import { Link, useNavigate, useParams } from "react-router-dom";
import { useStore, getTrades } from "../api/store.js";
import { EmptyBox, Pill } from "../components/ui.jsx";
import { DelConfirm } from "../components/site.jsx";
import EstimatesTab from "../components/EstimatesTab.jsx";
import SchedulesTab from "../components/SchedulesTab.jsx";
import { CostsTab, PaymentsTab } from "../components/MoneyTabs.jsx";
import { DefectsTab, LogsTab } from "../components/defects.jsx";
import { editProject, setStatus } from "../actions/sites.js";
import { can, has } from "../lib/perm.js";
import { finCalc, laborCost } from "../lib/calc.js";
import { P_STATUS } from "../lib/constants.js";
import { man, span, stTxt, won } from "../lib/util.js";
import { useUi } from "../lib/ui.js";
import { estAmt } from "../lib/site.js";

// 탭: [키, 이름, 금액 권한이 있어야 보임, 옮길 단계]
const TABS = [
  ["estimates", "견적", 1, null],
  ["costs", "원가·발주", 1, null],
  ["schedules", "일정·인력", 0, null],
  ["logs", "작업일지", 0, null],
  ["payments", "수금", 1, null],
  ["compare", "공종별 손익", 1, null],
  ["defects", "하자", 0, null],
];

export default function Project() {
  const S = useStore();
  const navigate = useNavigate();
  const { id } = useParams();
  const [tab, setTab] = useUi("tab");
  const [delProj, setDel] = useUi("delProj");
  const p = S.projects.find((x) => x.id === id);
  if (!p)
    return (
      <EmptyBox msg="현장을 찾을 수 없습니다.">
        <Link to="/projects">현장 목록으로</Link>
      </EmptyBox>
    );
  const f = finCalc(S, p);
  const M = has("money");
  const ea = estAmt(S, p);
  const openD = S.defects.filter(
    (d) => d.projectId === p.id && d.status !== "완료",
  ).length;
  const nLogs = S.worklogs.filter((l) => l.projectId === p.id).length;
  const badge = { logs: nLogs, defects: openD };
  const tabs = TABS.filter((t) => M || !t[2]);
  const cur = tabs.find((t) => t[0] === tab) || tabs[0];
  const dot = (d) => d.replace(/-/g, ".");

  return (
    <>
      <div className="head">
        <div>
          <div className="sub">
            <Link to="/projects">현장 관리</Link> /
          </div>
          <h1>
            {p.name} <Pill s={p.status} />
          </h1>
        </div>
        <div className="row" hidden={!can("sites")}>
          <select
            id="pst"
            style={{ width: "auto" }}
            value={p.status}
            onChange={(e) => setStatus(p.id, e.target.value)}
            aria-label="단계 바꾸기"
          >
            {P_STATUS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button onClick={() => editProject(navigate, p.id)}>
            현장 정보 수정
          </button>
          <button
            className="danger"
            onClick={() => setDel(p.id)}
            hidden={!can("del")}
          >
            현장 삭제
          </button>
        </div>
      </div>
      {delProj === p.id && <DelConfirm S={S} p={p} />}
      <div className="panel">
        <div className="facts">
          <div>
            <span>고객</span>
            {p.client || "–"}
          </div>
          <div>
            <span>연락처</span>
            {p.phone ? (
              <a
                className="tel"
                href={"tel:" + String(p.phone).replace(/[^0-9+]/g, "")}
              >
                {p.phone}
              </a>
            ) : (
              "–"
            )}
          </div>
          <div className="f-wide">
            <span>주소</span>
            {p.address || "–"}
          </div>
          <div>
            <span>면적</span>
            {p.area ? p.area + "평" : "–"}
          </div>
          <div>
            <span>공사기간</span>
            {stTxt(p, dot)} ~ {p.end ? dot(p.end) : ""}{" "}
            {p.start && p.end ? <span>{span(p.start, p.end)}일</span> : null}
          </div>
          <div className="f-wide">
            <span>메모</span>
            {p.memo || "–"}
          </div>
        </div>
      </div>
      <div className="kpis" hidden={!M}>
        <div className="kpi">
          <span className="l">
            {f.contract
              ? "계약금액"
              : ea
                ? "계약금액 (계약 전 · 최근 견적)"
                : "계약금액"}
          </span>
          <span className="v">{won(f.contract || ea)}</span>
        </div>
        <div className="kpi">
          <span className="l">
            투입 원가 (자재 {man(f.material)} + 인건비 {man(f.labor)})
          </span>
          <span className="v">{won(f.cost)}</span>
        </div>
        <div className="kpi">
          <span className="l">예상 이익 · 이익률</span>
          <span className={`v ${f.profit < 0 ? "neg" : ""}`}>
            {won(f.profit)}
            <small>{f.rate === null ? "" : f.rate.toFixed(1) + "%"}</small>
          </span>
        </div>
        <div className="kpi">
          <span className="l">수금 / 미수금</span>
          <span className="v">
            {man(f.paid)}
            <small>/ {man(f.unpaid)}</small>
          </span>
        </div>
      </div>
      <div className="panel" style={{ paddingTop: 4 }}>
        <div className="tabs">
          {tabs.map(([k, l]) => (
            <button
              key={k}
              className={cur[0] === k ? "on" : ""}
              onClick={() => setTab(k)}
            >
              {l}
              {badge[k] ? (
                <>
                  {" "}
                  <span className="cnt-b">{badge[k]}</span>
                </>
              ) : null}
            </button>
          ))}
        </div>
        {cur[0] === "compare" ? (
          <Compare S={S} p={p} />
        ) : cur[0] === "estimates" ? (
          <EstimatesTab S={S} p={p} />
        ) : cur[0] === "logs" ? (
          <LogsTab S={S} p={p} />
        ) : cur[0] === "defects" ? (
          <DefectsTab S={S} p={p} />
        ) : cur[0] === "costs" ? (
          <CostsTab S={S} p={p} f={f} />
        ) : cur[0] === "payments" ? (
          <PaymentsTab S={S} p={p} f={f} />
        ) : cur[0] === "schedules" ? (
          <SchedulesTab S={S} p={p} />
        ) : (
          <EmptyBox msg={`이 탭은 ${cur[3]}에서 옮깁니다.`} />
        )}
      </div>
    </>
  );
}

// 공종별 손익: 기준 견적(확정, 없으면 최근)의 공종별 금액과 실제 원가(자재·외주 + 인건비)를 비교합니다. 원본 tCompare
function Compare({ S, p }) {
  const est = S.estimates.filter((e) => e.projectId === p.id);
  const base =
    est.find((e) => e.status === "확정") ||
    est.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
  const rows = {};
  const add = (t, k, v) => {
    t = t || "기타";
    rows[t] = rows[t] || { b: 0, m: 0, l: 0 };
    rows[t][k] += v;
  };
  if (base)
    (base.items || []).forEach((i) =>
      add(i.trade, "b", (+i.qty || 0) * (+i.price || 0)),
    );
  S.costs
    .filter((c) => c.projectId === p.id)
    .forEach((c) => add(c.trade, "m", +c.amount || 0));
  S.schedules
    .filter((s) => s.projectId === p.id)
    .forEach((s) => add(s.trade, "l", laborCost(s)));
  const TR = getTrades(S);
  const keys = Object.keys(rows).sort((a, b) => TR.indexOf(a) - TR.indexOf(b));
  if (!keys.length)
    return (
      <EmptyBox msg="견적이나 원가가 등록되면 공종별로 예산 대비 실제 원가를 비교합니다." />
    );
  const T = { b: 0, m: 0, l: 0 };
  keys.forEach((k) => {
    T.b += rows[k].b;
    T.m += rows[k].m;
    T.l += rows[k].l;
  });
  const line = (k, r, total) => {
    const a = r.m + r.l;
    const d = r.b - a;
    const u = r.b ? (a / r.b) * 100 : null;
    return (
      <tr key={k}>
        <td>{total ? <b>{k}</b> : k}</td>
        <td className="n">{won(r.b)}</td>
        <td className="n">{won(r.m)}</td>
        <td className="n">{won(r.l)}</td>
        <td className="n">{won(a)}</td>
        <td className={`n ${d < 0 ? "neg" : ""}`}>{won(d)}</td>
        <td>
          {u === null ? (
            <span className="sub">예산 없음</span>
          ) : (
            <>
              <div className={`bar ${u > 100 ? "over" : ""}`}>
                <i style={{ width: Math.min(100, u) + "%" }} />
              </div>
              <span className="sub">{u.toFixed(0)}%</span>
            </>
          )}
        </td>
      </tr>
    );
  };
  return (
    <>
      <div className="sub">
        기준 견적:{" "}
        {base ? (
          <>
            <b>{base.title}</b> ({base.status}) · 견적 단가 합계 기준, 이윤 제외
          </>
        ) : (
          "없음"
        )}
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>공종</th>
              <th className="n">견적 예산</th>
              <th className="n">자재·외주</th>
              <th className="n">인건비</th>
              <th className="n">실제 원가</th>
              <th className="n">잔여 예산</th>
              <th style={{ minWidth: 110 }}>집행률</th>
            </tr>
          </thead>
          <tbody>{keys.map((k) => line(k, rows[k]))}</tbody>
          <tfoot>{line("합계", T, true)}</tfoot>
        </table>
      </div>
    </>
  );
}
