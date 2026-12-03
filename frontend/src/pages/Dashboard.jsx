// 대시보드. 원본 vDash, dashSites, todayPanel, fieldDash를 옮겼습니다.
// 금액을 볼 수 없는 역할(현장)은 금액 없이 오늘·이번 주·진행 중 현장만 봅니다.
import { Link, useNavigate } from "react-router-dom";
import { getTrades, pName, useStore } from "../api/store.js";
import {
  EmptyBox,
  Pager,
  Pill,
  RateCell,
  usePaged,
} from "../components/ui.jsx";
import { StagePill, StatusHints } from "../components/site.jsx";
import { toast } from "../components/toast.js";
import { SpendCell } from "./Projects.jsx";
import { editProject } from "../actions/sites.js";
import { can, has, myRole } from "../lib/perm.js";
import { estCalc, finCalc, payState, progress } from "../lib/calc.js";
import { P_STATUS } from "../lib/constants.js";
import {
  addDays,
  man,
  md,
  span,
  stTxt,
  sum,
  today,
  won,
  parse,
} from "../lib/util.js";
import { setUi, useUi } from "../lib/ui.js";
import { DOWK, holName } from "../lib/schedule.js";
import { tcol } from "../lib/trade.js";
import { todayWork } from "../lib/site.js";
import { goPays, goProjTab, goSites } from "../lib/nav.js";

// 작업일지·하자는 5단계에서 옮깁니다.
const later5 = (what) =>
  toast(`${what}는 아직 옮기지 않았습니다. 5단계(작업일지·하자)에서 옮깁니다.`);
const defLate = (d, T) =>
  d.status !== "완료" && d.status !== "보류" && d.visitDate && d.visitDate < T;

export default function Dashboard() {
  const S = useStore();
  const navigate = useNavigate();
  if (!has("money")) return <FieldDash S={S} navigate={navigate} />;
  const TODAY = today();
  const fin = (p) => finCalc(S, p);
  const active = S.projects.filter((p) =>
    ["계약", "시공중"].includes(p.status),
  );
  const month = TODAY.slice(0, 7);
  const dueMonth = sum(
    S.payments.filter((x) => !x.paid && x.due && x.due.slice(0, 7) <= month),
    (x) => x.amount,
  );
  const overdue = S.payments.filter((x) => !x.paid && x.due && x.due < TODAY);
  const totUnpaid = sum(
    S.projects.filter((p) => p.status !== "보류"),
    (p) => fin(p).unpaid,
  );
  const fins = active.map(fin).filter((f) => f.contract && f.cost > 0);
  const avg = fins.length
    ? (sum(fins, (f) => f.profit) / sum(fins, (f) => f.contract)) * 100
    : null;
  const upcoming = S.payments
    .filter((x) => !x.paid)
    .sort((a, b) => (a.due || "9").localeCompare(b.due || "9"))
    .slice(0, 6);
  const wkEnd = addDays(TODAY, 6);
  const week = S.schedules
    .filter((s) => s.start && s.end && s.start <= wkEnd && s.end >= TODAY)
    .sort((a, b) => a.start.localeCompare(b.start));
  if (!S.projects.length)
    return (
      <>
        <div className="head">
          <h1>대시보드</h1>
        </div>
        <div className="panel">
          <EmptyBox msg="아직 등록된 현장이 없습니다. 첫 현장을 등록하면 공사 현황·수금·이익률이 여기에 모입니다.">
            {can("sites") && (
              <button className="pri" onClick={() => editProject(navigate)}>
                + 새 현장 등록
              </button>
            )}
          </EmptyBox>
        </div>
      </>
    );
  const od = S.defects.filter(
    (d) => d.status !== "완료" && d.status !== "보류",
  );
  const late = od.filter((d) => defLate(d, TODAY)).length;
  return (
    <>
      <div className="head">
        <div>
          <h1>대시보드</h1>
          <div className="sub">
            {TODAY.replace(/-/g, ".")} 기준 · 금액은 VAT 포함
          </div>
        </div>
      </div>
      <TodayPanel S={S} navigate={navigate} />
      <div className="kpis">
        <button
          className="kpi link"
          onClick={() => goSites(navigate, "진행중")}
          title="현장 관리에서 진행 중 현장 보기"
        >
          <span className="l">진행 중 현장 →</span>
          <span className="v">
            {active.length}
            <small>곳</small>
          </span>
        </button>
        <button
          className="kpi link"
          onClick={() => goPays(navigate, "미수")}
          title="수금 관리에서 보기"
        >
          <span className="l">이번 달까지 받을 돈 →</span>
          <span className="v">
            {man(dueMonth)}
            <small>원</small>
          </span>
        </button>
        <button
          className="kpi link"
          onClick={() => goSites(navigate, "미수금")}
          title="미수금 있는 현장 보기"
        >
          <span className="l">전체 미수금 →</span>
          <span className="v">
            {man(totUnpaid)}
            <small>원</small>
          </span>
        </button>
        <button
          className="kpi link"
          onClick={() => goSites(navigate, "진행중")}
        >
          <span className="l">진행 현장 예상 이익률 →</span>
          <span className="v">
            {avg === null ? (
              <small>원가 입력 전</small>
            ) : (
              <>
                {avg.toFixed(1)}
                <small>%</small>
              </>
            )}
          </span>
        </button>
      </div>
      <div className="stage-strip">
        {P_STATUS.map((s) => (
          <button
            key={s}
            className={`stage ${s}`}
            onClick={() => goSites(navigate, s)}
          >
            <span>{s}</span>
            <b>{S.projects.filter((p) => p.status === s).length}</b>
          </button>
        ))}
        <button className="stage" onClick={() => goSites(navigate, "전체")}>
          <span>전체 현장</span>
          <b>{S.projects.length}</b>
        </button>
      </div>
      {overdue.length > 0 && (
        <div className="banner">
          연체된 수금 {overdue.length}건 · {won(sum(overdue, (x) => x.amount))}
          원.{" "}
          <Link to="/payments" onClick={() => setUi("payFilter", "연체")}>
            수금 관리에서 확인
          </Link>
        </div>
      )}
      {od.length > 0 && (
        <div
          className="banner"
          style={{ background: "var(--bad-soft)", color: "var(--bad)" }}
        >
          처리 안 된 하자 {od.length}건
          {late ? ` (방문일 지난 것 ${late}건)` : ""}.{" "}
          <Link
            to="/defects"
            onClick={() => {
              setUi("dTab", "미처리");
              setUi("dFilter", "");
            }}
          >
            하자 접수에서 확인
          </Link>
        </div>
      )}
      <StatusHints S={S} />
      <DashSites S={S} navigate={navigate} />
      <div className="cols">
        <div className="panel">
          <h2>다가오는 수금</h2>
          <div className="list">
            {upcoming.length ? (
              upcoming.map((x) => (
                <div
                  key={x.id}
                  className="it click"
                  onClick={() => goProjTab(navigate, x.projectId, "payments")}
                >
                  <div>
                    <b>{pName(S, x.projectId)}</b> · {x.stage}
                    <div className="sub">
                      {x.due ? x.due.replace(/-/g, ".") : "기일 미정"}
                    </div>
                  </div>
                  <div className="row">
                    <span className="num">{won(x.amount)}</span>
                    <Pill s={payState(x)} />
                  </div>
                </div>
              ))
            ) : (
              <div className="mut">예정된 수금이 없습니다.</div>
            )}
          </div>
        </div>
        <div className="panel">
          <h2>이번 주 작업 (7일)</h2>
          <div className="list">
            {week.length ? (
              week.map((s) => (
                <WeekItem key={s.id} S={S} s={s} navigate={navigate} workers />
              ))
            ) : (
              <div className="mut">이번 주 잡힌 공정이 없습니다.</div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function WeekItem({ S, s, navigate, workers }) {
  return (
    <div
      className="it click"
      onClick={() => goProjTab(navigate, s.projectId, "schedules")}
    >
      <div>
        <b>{s.trade}</b> · {pName(S, s.projectId)}
        <div className="sub">
          {s.team || "담당 미정"}
          {workers && +s.workers ? ` · ${+s.workers}명` : ""}
          {s.memo ? ` · ${s.memo}` : ""}
        </div>
      </div>
      <span className="num sub">
        {md(s.start)}~{md(s.end)}
      </span>
    </div>
  );
}

// ===== 오늘 할 일 =====
function TodayPanel({ S, navigate }) {
  const d = today();
  const w = DOWK[parse(d).getDay()];
  const TR = getTrades(S);
  const work = S.schedules.filter((s) => s.start <= d && s.end >= d);
  const bySite = new Map();
  work.forEach((s) => {
    if (!bySite.has(s.projectId)) bySite.set(s.projectId, []);
    bySite.get(s.projectId).push(s);
  });
  const visits = S.defects
    .filter(
      (x) =>
        !["완료", "보류"].includes(x.status) && x.visitDate && x.visitDate <= d,
    )
    .sort((a, b) => a.visitDate.localeCompare(b.visitDate));
  const pays = has("money")
    ? S.payments.filter((x) => !x.paid && x.due && x.due <= d)
    : [];
  const logged = (pid) =>
    S.worklogs.some((l) => l.projectId === pid && l.date === d);
  const sites = [...bySite.keys()];
  const hn = holName(S, d);
  return (
    <div className="panel today">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>
          오늘 · {md(d)} ({w})
          {hn && (
            <>
              {" "}
              <span className="hn">{hn}</span>
            </>
          )}
        </h2>
        {can("log") && (
          <button onClick={() => later5("작업일지")}>+ 작업일지 쓰기</button>
        )}
      </div>
      <div className="today-grid">
        <div>
          <div className="sub" style={{ marginBottom: 6 }}>
            현장 작업 {work.length}건
          </div>
          {sites.length ? (
            sites.map((pid) => (
              <div key={pid} className="tw-site">
                <div
                  className="row"
                  style={{ justifyContent: "space-between" }}
                >
                  <Link to={`/projects/${pid}`}>
                    <b>{pName(S, pid)}</b>
                  </Link>
                  {logged(pid) ? (
                    <button
                      className="ghost"
                      onClick={() => {
                        setUi("logProj", pid);
                        navigate("/logs");
                      }}
                    >
                      일지 보기
                    </button>
                  ) : can("log") ? (
                    <button
                      className="ghost"
                      onClick={() => later5("작업일지")}
                    >
                      일지 쓰기
                    </button>
                  ) : null}
                </div>
                {bySite.get(pid).map((s) => (
                  <div key={s.id} className="tw-it">
                    <i
                      className="tchip"
                      style={{ "--tc": tcol(s.trade, TR) }}
                    />
                    <b>{s.trade}</b> {s.team || ""}{" "}
                    <span className="sub">
                      {s.memo || ""}
                      {s.start !== s.end
                        ? ` · ${span(s.start, d)}/${span(s.start, s.end)}일차`
                        : ""}
                    </span>
                  </div>
                ))}
              </div>
            ))
          ) : (
            <div className="mut">오늘 잡힌 공정이 없습니다.</div>
          )}
        </div>
        <div>
          <div className="sub" style={{ marginBottom: 6 }}>
            하자 방문 {visits.length}건
          </div>
          {visits.length ? (
            visits.map((x) => (
              <div
                key={x.id}
                className="tw-it click"
                onClick={() => later5("하자 접수")}
              >
                <b>{pName(S, x.projectId)}</b> {x.location || ""}{" "}
                <span className="sub">
                  {String(x.content || "").slice(0, 30)}
                </span>{" "}
                {x.visitDate < d && <Pill s="지연" />}
              </div>
            ))
          ) : (
            <div className="mut">오늘 방문할 하자가 없습니다.</div>
          )}
          {pays.length > 0 && (
            <>
              <div className="sub" style={{ margin: "10px 0 6px" }}>
                받을 돈 {pays.length}건
              </div>
              {pays.map((x) => (
                <div
                  key={x.id}
                  className="tw-it click"
                  onClick={() => goProjTab(navigate, x.projectId, "payments")}
                >
                  <b>{pName(S, x.projectId)}</b> {x.stage}{" "}
                  <span className="num">{won(x.amount)}원</span>{" "}
                  {x.due < d && <Pill s="연체" />}
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ===== 현장 역할용: 금액 없이 오늘·이번 주·진행 중 현장 =====
function FieldDash({ S, navigate }) {
  const TODAY = today();
  const wkEnd = addDays(TODAY, 6);
  const week = S.schedules
    .filter(
      (s) =>
        s.start &&
        s.end &&
        s.start <= wkEnd &&
        s.end >= TODAY &&
        !(s.start <= TODAY && s.end >= TODAY),
    )
    .sort((a, b) => a.start.localeCompare(b.start));
  const live = S.projects.filter((p) => ["계약", "시공중"].includes(p.status));
  return (
    <>
      <div className="head">
        <div>
          <h1>대시보드</h1>
          <div className="sub">
            {TODAY.replace(/-/g, ".")} · 내 권한: {myRole()}
          </div>
        </div>
      </div>
      <TodayPanel S={S} navigate={navigate} />
      <div className="cols">
        <div className="panel">
          <h2>앞으로 7일 작업</h2>
          <div className="list">
            {week.length ? (
              week.map((s) => (
                <WeekItem key={s.id} S={S} s={s} navigate={navigate} />
              ))
            ) : (
              <div className="mut">잡힌 공정이 없습니다.</div>
            )}
          </div>
        </div>
        <div className="panel">
          <h2>진행 중 현장</h2>
          <div className="list">
            {live.length ? (
              live.map((p) => (
                <div
                  key={p.id}
                  className="it click"
                  onClick={() => navigate("/projects/" + p.id)}
                >
                  <div>
                    <b>{p.name}</b>
                    <div className="sub">{p.address || ""}</div>
                  </div>
                  <div className="row">
                    <Pill s={p.status} />
                    <span className="num sub">
                      {stTxt(p)}~{md(p.end)}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="mut">진행 중인 현장이 없습니다.</div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// ===== 현장 현황 표: 단계별 탭 =====
// 첫 화면(전체)에서는 완료·미계약·보류를 빼고, 각 탭에서는 봅니다.
const DTABS = [
  ["전체", "전체", (p) => !["완료", "미계약", "보류"].includes(p.status)],
  ["진행중", "진행 중", (p) => ["계약", "시공중"].includes(p.status)],
  ["상담", "상담", (p) => p.status === "상담"],
  ["견적", "견적", (p) => p.status === "견적"],
  ["미계약", "미계약", (p) => p.status === "미계약"],
  ["보류", "보류", (p) => p.status === "보류"],
  ["완료", "완료", (p) => p.status === "완료"],
];
const ORDER = ["시공중", "계약", "견적", "상담", "미계약", "보류", "완료"];

function DashSites({ S, navigate }) {
  const [dashTab, setTab] = useUi("dashTab", "전체");
  const cur = DTABS.find((t) => t[0] === (dashTab || "전체")) || DTABS[0];
  const o = (s) => ORDER.indexOf(s);
  const list = S.projects
    .filter(cur[2])
    .sort(
      (a, b) =>
        (cur[0] === "전체" ? o(a.status) - o(b.status) : 0) ||
        (b.start || "").localeCompare(a.start || ""),
    );
  const est = (p) => {
    const es = S.estimates.filter((e) => e.projectId === p.id);
    const e =
      es.find((x) => x.status === "확정") ||
      es.sort((a, b) => (b.date || "").localeCompare(a.date || ""))[0];
    return e ? estCalc(e).total : 0;
  };
  const fin = (p) => finCalc(S, p);
  const sales = ["상담", "견적", "미계약", "보류"].includes(cur[0]);
  const PG = usePaged(list, "dash:" + cur[0]);
  const go = (p) => navigate("/projects/" + p.id);
  const mut = (t = "–") => <span className="mut">{t}</span>;
  const bar = (g) => (
    <>
      <div className="bar">
        <i style={{ width: g + "%" }} />
      </div>
      <span className="sub">{g}%</span>
    </>
  );
  const top = (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h2>현장 현황</h2>
        <button className="ghost" onClick={() => goSites(navigate, cur[0])}>
          현장 관리에서 보기 →
        </button>
      </div>
      <div className="tabs">
        {DTABS.map((t) => (
          <button
            key={t[0]}
            className={t === cur ? "on" : ""}
            onClick={() => setTab(t[0])}
          >
            {t[1]}{" "}
            <span className="cnt-b">{S.projects.filter(t[2]).length}</span>
          </button>
        ))}
      </div>
    </>
  );
  const newBtn = (label) => (
    <button className="pri" onClick={() => editProject(navigate)}>
      {label}
    </button>
  );

  if (cur[0] === "전체") {
    // 전체: 단계와 상관없이 공통 칸(금액은 계약금액, 없으면 견적금액)
    const T = {
      amt: sum(list, (p) => fin(p).contract || est(p)),
      cost: sum(list, (p) => fin(p).cost),
      unpaid: sum(list, (p) => (fin(p).contract ? fin(p).unpaid : 0)),
    };
    return (
      <div className="panel">
        {top}
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>현장</th>
                <th>단계</th>
                <th>고객 · 연락처</th>
                <th>공사기간</th>
                <th>공정률</th>
                <th className="n">금액</th>
                <th className="n">지출</th>
                <th className="n">미수금</th>
              </tr>
            </thead>
            <tbody>
              {list.length ? (
                PG.items.map((p) => {
                  const f = fin(p);
                  const g = progress(p);
                  const tw = todayWork(S, p.id);
                  const amt = f.contract || est(p);
                  const live = ["계약", "시공중"].includes(p.status);
                  return (
                    <tr key={p.id} className="click" onClick={() => go(p)}>
                      <td>
                        <b>{p.name}</b>
                        <div className="sub">
                          {tw.length
                            ? `오늘: ${tw.join(", ")}`
                            : p.address || ""}
                        </div>
                      </td>
                      <td>
                        <StagePill S={S} p={p} />
                      </td>
                      <td>
                        {p.client || "–"}
                        <div className="sub num">{p.phone || ""}</div>
                      </td>
                      <td className="num">
                        {stTxt(p)}
                        {p.end ? "~" + md(p.end) : ""}
                      </td>
                      <td>{live && g !== null ? bar(g) : mut()}</td>
                      <td className="n">
                        {amt ? won(amt) : mut()}
                        {!f.contract && amt ? (
                          <div className="sub">견적</div>
                        ) : null}
                      </td>
                      <td className="n">
                        <SpendCell S={S} p={p} f={f} />
                      </td>
                      <td className="n">
                        {f.contract ? won(f.unpaid) : mut()}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8}>
                    <div className="empty" style={{ padding: 16 }}>
                      등록된 현장이 없습니다. {newBtn("+ 새 현장 등록")}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
            {list.length > 0 && (
              <tfoot>
                <tr>
                  <td colSpan={5}>합계 ({list.length}곳)</td>
                  <td className="n">{won(T.amt)}</td>
                  <td className="n">{won(T.cost)}</td>
                  <td className="n">{won(T.unpaid)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <Pager P={PG} />
      </div>
    );
  }
  const FS = list.map(fin);
  const fr = FS.filter((f) => f.contract && f.cost > 0);
  return (
    <div className="panel">
      {top}
      <div className="scroll">
        <table>
          <thead>
            {sales ? (
              <tr>
                <th>현장</th>
                <th>단계</th>
                <th>고객 · 연락처</th>
                <th>예정 공사기간</th>
                <th className="n">견적금액</th>
                <th>메모</th>
              </tr>
            ) : (
              <tr>
                <th>현장</th>
                <th>단계</th>
                <th>공기</th>
                <th>공정률</th>
                <th className="n">계약금액</th>
                <th className="n">지출</th>
                <th className="n">이익률</th>
                <th className="n">미수금</th>
              </tr>
            )}
          </thead>
          <tbody>
            {list.length ? (
              PG.items.map((p) => {
                const f = fin(p);
                if (sales)
                  return (
                    <tr key={p.id} className="click" onClick={() => go(p)}>
                      <td>
                        <b>{p.name}</b>
                        <div className="sub">{p.address || ""}</div>
                      </td>
                      <td>
                        <StagePill S={S} p={p} />
                      </td>
                      <td>
                        {p.client || "–"}
                        <div className="sub num">{p.phone || ""}</div>
                      </td>
                      <td className="num">
                        {stTxt(p)}
                        {p.end ? "~" + md(p.end) : ""}
                      </td>
                      <td className="n">
                        {est(p) ? won(est(p)) : mut("견적 없음")}
                      </td>
                      <td
                        className="sub"
                        style={{ maxWidth: 260, whiteSpace: "normal" }}
                      >
                        {p.memo || ""}
                      </td>
                    </tr>
                  );
                const g = progress(p);
                const tw = todayWork(S, p.id);
                return (
                  <tr key={p.id} className="click" onClick={() => go(p)}>
                    <td>
                      <b>{p.name}</b>
                      <div className="sub">
                        {tw.length ? `오늘: ${tw.join(", ")}` : p.client || ""}
                      </div>
                    </td>
                    <td>
                      <StagePill S={S} p={p} />
                    </td>
                    <td className="num">
                      {stTxt(p)}~{md(p.end)}
                    </td>
                    <td>{g === null ? "–" : bar(g)}</td>
                    <td className="n">{won(f.contract)}</td>
                    <td className="n">
                      <SpendCell S={S} p={p} f={f} />
                    </td>
                    <td className="n">
                      <RateCell r={f.rate} />
                    </td>
                    <td className="n">{won(f.unpaid)}</td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={sales ? 6 : 8}>
                  <div className="empty" style={{ padding: 16 }}>
                    {cur[1]} 단계 현장이 없습니다.
                    {["상담", "견적"].includes(cur[0]) && (
                      <> {newBtn("+ 새 현장(상담) 등록")}</>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
          {!sales && list.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={4}>합계 ({list.length}곳)</td>
                <td className="n">{won(sum(FS, (f) => f.contract))}</td>
                <td className="n">{won(sum(FS, (f) => f.cost))}</td>
                <td className="n">
                  {fr.length ? (
                    <RateCell
                      r={
                        (sum(fr, (f) => f.profit) /
                          sum(fr, (f) => f.contract)) *
                        100
                      }
                    />
                  ) : (
                    "–"
                  )}
                </td>
                <td className="n">{won(sum(FS, (f) => f.unpaid))}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <Pager P={PG} />
    </div>
  );
}
