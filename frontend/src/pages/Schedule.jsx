// 공정 일정. 원본 vSchedule(일정표·날짜별), monthCal(달력), 줄 끌어서 옮기기(dragStart~dragEnd)를 옮겼습니다.
// 현장을 고르면 그 현장 전체 기간, '전체 현장'이면 이번 주부터 2·4·8주를 보여 줍니다.
import { useState } from "react";
import { Link } from "react-router-dom";
import { byId, getTrades, pName, useStore } from "../api/store.js";
import { EmptyBox, Pill } from "../components/ui.jsx";
import { openPdfDialog } from "../components/pdf.jsx";
import { editSchedule, saveOrder } from "../actions/schedules.jsx";
import { can, readOnly } from "../lib/perm.js";
import { addDays, md, parse, span, today } from "../lib/util.js";
import { tcol, tradeIdx } from "../lib/trade.js";
import { setUi, useUi } from "../lib/ui.js";
import {
  DOWK,
  SITE_PAL,
  dayKind,
  holName,
  laneOf,
  loadSchPrefs,
  mondayOf,
  schCmp,
  setSch,
} from "../lib/schedule.js";

const P_ORDER = ["시공중", "계약", "견적", "상담", "완료", "미계약", "보류"];
const dot = (d) => (d ? d.replace(/-/g, ".") : "");

export default function Schedule() {
  loadSchPrefs();
  const S = useStore();
  const [pend, setPend] = useState({});
  const [view] = useUi("schView");
  const [weeks] = useUi("schWeeks");
  const [label] = useUi("schLabel");
  const [sort] = useUi("schSort");
  const [zoom] = useUi("schZoom");
  const [group] = useUi("schGroup");
  const [schProj] = useUi("schProj");
  const [weekOffset, setOffset] = useUi("weekOffset");
  const TODAY = today();
  const TR = getTrades(S);
  const ti = (t) => tradeIdx(t, TR);

  const grouped = group !== "item";
  const isG = view !== "list" && view !== "month";
  const teamFirst = label === "team";
  const cmp = schCmp(sort, TR, pend);
  let pid = schProj || "";
  const P = pid && byId(S, "projects", pid);
  if (!P) pid = "";
  const projs = S.projects
    .slice()
    .sort(
      (a, b) =>
        P_ORDER.indexOf(a.status) - P_ORDER.indexOf(b.status) ||
        (b.start || "").localeCompare(a.start || ""),
    );

  let start, end, items;
  if (pid) {
    items = S.schedules.filter((s) => s.projectId === pid && s.start && s.end);
    const ds = [P.start, ...items.map((s) => s.start)].filter(Boolean).sort();
    const de = [P.end, ...items.map((s) => s.end)].filter(Boolean).sort();
    start = mondayOf(ds[0] || TODAY);
    end = addDays(mondayOf(de[de.length - 1] || addDays(start, 27)), 6);
  } else {
    const W = weeks || 4;
    start = addDays(mondayOf(TODAY), (weekOffset || 0) * 7);
    end = addDays(start, W * 7 - 1);
    items = S.schedules.filter(
      (s) => s.start && s.end && s.start <= end && s.end >= start,
    );
  }
  const N = span(start, end);
  const days = [...Array(N)].map((_, i) => addDays(start, i));
  const pids = pid
    ? [pid]
    : [...new Set(items.map((s) => s.projectId))].sort((a, b) =>
        (byId(S, "projects", a)?.start || "").localeCompare(
          byId(S, "projects", b)?.start || "",
        ),
      );
  const hols = days.filter((d) => holName(S, d));
  const usedTrades = [...new Set(items.map((s) => s.trade))].sort(
    (a, b) => TR.indexOf(a) - TR.indexOf(b),
  );
  const SCOL = pid
    ? null
    : new Map(pids.map((x, i) => [x, SITE_PAL[i % SITE_PAL.length]]));
  const icol = (s) => (SCOL && SCOL.get(s.projectId)) || tcol(s.trade, TR);

  const C = {
    S,
    TR,
    TODAY,
    pid,
    days,
    start,
    end,
    N,
    items,
    pids,
    grouped,
    teamFirst,
    cmp,
    sort,
    ti,
    SCOL,
    icol,
    setPend,
  };

  const add = pid && (
    <button className="pri" onClick={() => editSchedule(null, pid)}>
      + 공정 추가
    </button>
  );
  const W = weeks || 4;

  return (
    <>
      <div className="head">
        <div>
          <h1>공정 일정</h1>
          <div className="sub">
            {dot(start)} ~ {dot(end)} · {N}일
            {pid ? "" : ` · ${pids.length}개 현장`} · 공정 {items.length}건
          </div>
        </div>
        {add}
      </div>
      <div className="panel sch-ctl">
        <div className="row">
          <label className="sch-sel">
            현장
            <select
              id="sch-proj"
              value={pid}
              onChange={(e) => {
                setOffset(0);
                setSch("schProj", e.target.value);
              }}
            >
              <option value="">전체 현장 (기간별)</option>
              {projs.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.status}] {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="seg">
            <button
              className={isG ? "on" : ""}
              onClick={() => setSch("schView", "gantt")}
            >
              일정표
            </button>
            <button
              className={view === "month" ? "on" : ""}
              onClick={() => setSch("schView", "month")}
            >
              달력
            </button>
            <button
              className={view === "list" ? "on" : ""}
              onClick={() => setSch("schView", "list")}
            >
              날짜별
            </button>
          </div>
          <button
            className="pri"
            onClick={() => openPdfDialog()}
            disabled={!items.length}
          >
            PDF로 저장
          </button>
          {isG && (
            <div className="seg" title="줄 묶는 방식">
              <button
                className={grouped ? "on" : ""}
                onClick={() => setSch("schGroup", "trade")}
              >
                공종별로 합치기
              </button>
              <button
                className={!grouped ? "on" : ""}
                onClick={() => setSch("schGroup", "item")}
              >
                공정별로 펼치기
              </button>
            </div>
          )}
          <div className="seg" title="이름 표시 순서">
            <button
              className={!teamFirst ? "on" : ""}
              onClick={() => setSch("schLabel", "trade")}
            >
              공종 → 업체
            </button>
            <button
              className={teamFirst ? "on" : ""}
              onClick={() => setSch("schLabel", "team")}
            >
              업체 → 공종
            </button>
          </div>
          {isG && (
            <div className="seg" title="날짜 칸 너비">
              {[
                ["S", "좁게"],
                ["M", "보통"],
                ["L", "넓게"],
              ].map(([z, l]) => (
                <button
                  key={z}
                  className={(zoom || "M") === z ? "on" : ""}
                  onClick={() => setSch("schZoom", z)}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
          <label className="sch-sort">
            정렬
            <select
              id="sch-sort"
              value={sort}
              onChange={(e) => setSch("schSort", e.target.value)}
            >
              {[
                ["date", "날짜순"],
                ["trade", "공종순"],
                ["team", "업체순"],
                ["manual", "직접 정렬 (끌어서)"],
              ].map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {!pid && view !== "month" && (
            <>
              <div className="seg">
                {[2, 4, 8].map((w) => (
                  <button
                    key={w}
                    className={W === w ? "on" : ""}
                    onClick={() => setSch("schWeeks", w)}
                  >
                    {w}주
                  </button>
                ))}
              </div>
              <div className="row" style={{ gap: 4 }}>
                <button
                  onClick={() => setOffset((weekOffset || 0) - W)}
                  aria-label="이전 기간"
                >
                  ‹
                </button>
                <button onClick={() => setOffset(0)}>이번 주</button>
                <button
                  onClick={() => setOffset((weekOffset || 0) + W)}
                  aria-label="다음 기간"
                >
                  ›
                </button>
              </div>
            </>
          )}
        </div>
        {P && (
          <div className="facts">
            <div>
              <span>현장</span>
              <Link to={`/projects/${P.id}`}>{P.name}</Link>
            </div>
            <div>
              <span>단계</span>
              <Pill s={P.status} />
            </div>
            <div>
              <span>공사기간</span>
              {P.start ? dot(P.start) : "–"} ~ {P.end ? dot(P.end) : ""}
            </div>
            <div>
              <span>공정</span>
              {items.length}건 · 공종 {usedTrades.length}개
            </div>
            <div>
              <span>오늘 작업</span>
              {items
                .filter((s) => s.start <= TODAY && s.end >= TODAY)
                .map((s) => s.trade)
                .join(", ") || "없음"}
            </div>
          </div>
        )}
        <div className="legend">
          <span>
            <i className="k-sat" />
            토요일
          </span>
          <span>
            <i className="k-hol" />
            일요일·공휴일
          </span>
          <span>
            <i className="k-now" />
            오늘
          </span>
          {SCOL
            ? pids.map((x) => (
                <span key={x}>
                  <i style={{ background: SCOL.get(x) }} />
                  {pName(S, x)}
                </span>
              ))
            : usedTrades.map((t) => (
                <span key={t}>
                  <i style={{ background: tcol(t, TR) }} />
                  {t}
                </span>
              ))}
          {hols.length > 0 && (
            <span>
              공휴일:{" "}
              {hols.map((d, i) => (
                <span key={d}>
                  {i ? ", " : ""}
                  <span className="hn">
                    {md(d)} {holName(S, d)}
                  </span>
                </span>
              ))}
            </span>
          )}
        </div>
      </div>
      {view === "month" ? (
        <MonthCal C={C} />
      ) : !items.length ? (
        <div className="panel">
          <EmptyBox
            msg={
              pid
                ? "이 현장에 등록된 공정이 없습니다."
                : "이 기간에 잡힌 공정이 없습니다."
            }
          >
            {add}
          </EmptyBox>
        </div>
      ) : view === "list" ? (
        <div className="panel">
          <Agenda C={C} />
        </div>
      ) : (
        <>
          <div
            className="gwrap"
            style={{ "--dw": ({ S: 26, M: 36, L: 56 }[zoom] || 36) + "px" }}
          >
            <Gantt C={C} />
          </div>
          <div className="sub">
            {grouped
              ? "같은 공종의 공정을 한 줄에 모았습니다(숫자는 공정 건수, 날짜가 겹치면 같은 줄 안에서 아래로 내려 표시). 정렬은 '날짜순'이면 먼저 시작하는 공종부터, 그 외에는 공종 목록 순서입니다. 줄을 끌어서 옮기려면 '공정별로 펼치기'를 고르세요."
              : "왼쪽 ⠿ 손잡이를 잡고 위아래로 끌면 줄 순서가 바뀌고 '직접 정렬'로 저장됩니다(같은 현장 안에서)."}{" "}
            막대를 누르면 공정을 수정할 수 있습니다.
          </div>
        </>
      )}
    </>
  );
}

// 공정 한 건 이름(공종 → 업체 또는 업체 → 공종)
function Lab({ s, teamFirst }) {
  return teamFirst ? (
    <>
      <span className="tn">{s.team || "업체 미정"}</span>
      <span className="tm">{s.trade}</span>
    </>
  ) : (
    <>
      <span className="tn">{s.trade}</span>
      <span className="tm">{s.team || ""}</span>
    </>
  );
}
const tipOf = (s) =>
  `${s.trade} ${md(s.start)}~${md(s.end)}${s.team ? " · " + s.team : ""}${s.memo ? " · " + s.memo : ""}`;

// ===== 일정표(간트) =====
function Gantt({ C }) {
  const { S, TR, TODAY, pid, days, start, end, N, items, pids, grouped } = C;
  const { teamFirst, cmp, sort, ti, SCOL, icol } = C;
  const wk = (d) => (parse(d).getDay() === 1 ? "wk" : "");
  const todayIdx = TODAY >= start && TODAY <= end ? span(start, TODAY) - 1 : -1;
  const nowLine = todayIdx >= 0 && (
    <div
      className="g-now"
      style={{
        left: `calc(var(--dw) * ${todayIdx} + var(--dw) / 2 - 1px)`,
      }}
    />
  );
  // 열을 명시해야 막대와 겹쳐도 칸이 밀리지 않습니다.
  const cells = (rows) =>
    days.map((d, i) => (
      <div
        key={"c" + i}
        className={`g-c ${dayKind(S, d)} ${wk(d)}`}
        style={{
          gridColumn: i + 1,
          ...(rows ? { gridRow: `1 / span ${rows}` } : {}),
        }}
      />
    ));
  const clip = (a, b) => {
    const s = a < start ? start : a;
    const e = b > end ? end : b;
    return {
      c1: span(start, s),
      c2: span(start, e) + 1,
      cutL: a < start,
      cutR: b > end,
    };
  };
  const months = [];
  days.forEach((d) => {
    const k = d.slice(0, 7);
    if (months.length && months[months.length - 1].k === k)
      months[months.length - 1].n++;
    else months.push({ k, n: 1 });
  });
  const dur = (s) =>
    s.start !== s.end && (
      <>
        {" "}
        <span className="mut">({span(s.start, s.end)}일)</span>
      </>
    );

  const body = [];
  pids.forEach((id) => {
    const p = byId(S, "projects", id);
    const its = items.filter((s) => s.projectId === id).sort(cmp);
    if (!pid && p) {
      const c =
        p.start && p.end && p.start <= end && p.end >= start
          ? clip(p.start, p.end)
          : null;
      body.push(
        <div key={"p" + id} className="g-r g-proj">
          <div className="g-lab">
            <i className="tchip" style={{ "--tc": SCOL.get(id) }} />
            <Link to={`/projects/${id}`}>{p.name}</Link>
          </div>
          <div className="g-track" style={{ "--n": N }}>
            {cells()}
            {c && (
              <div
                className="g-span"
                style={{ gridColumn: `${c.c1}/${c.c2}` }}
              />
            )}
            {nowLine}
          </div>
        </div>,
      );
    }
    if (grouped) {
      // 공종별로 한 줄: 같은 공종 공정을 한 줄에 모으고, 날짜가 겹치면 그 줄 안에서 아래 칸으로 내립니다.
      const byT = new Map();
      its.forEach((s) => {
        if (!byT.has(s.trade)) byT.set(s.trade, []);
        byT.get(s.trade).push(s);
      });
      const first = (a) =>
        a.reduce((m, s) => (s.start < m ? s.start : m), "9999");
      const groups = [...byT.entries()].sort(
        sort === "date"
          ? (a, b) =>
              first(a[1]).localeCompare(first(b[1])) || ti(a[0]) - ti(b[0])
          : (a, b) => ti(a[0]) - ti(b[0]),
      );
      groups.forEach(([t, arr]) => {
        arr.sort((a, b) => a.start.localeCompare(b.start));
        const { lane, n: L } = laneOf(arr);
        // 같은 칸에서 바로 뒤에 오는 막대가 있으면 글자를 그 앞까지만 보여 줍니다(겹침 방지).
        const room = (s) => {
          const nx = arr.find(
            (o) =>
              o !== s && lane.get(o.id) === lane.get(s.id) && o.start > s.end,
          );
          return nx ? span(s.start, nx.start) - 1 : 0;
        };
        const teams = [...new Set(arr.map((s) => s.team).filter(Boolean))];
        const tipAll = arr
          .map((s) =>
            `${md(s.start)}~${md(s.end)} ${s.team || ""} ${s.memo || ""}`.trim(),
          )
          .join("\n");
        const col = SCOL ? SCOL.get(id) : tcol(t, TR);
        body.push(
          <div key={id + ":" + t} className="g-r g-grp" data-pid={id}>
            <div className="g-lab" title={t + "\n" + tipAll}>
              <i className="tchip" style={{ "--tc": col }} />
              {teamFirst ? (
                <>
                  <span className="tn">{teams.join(", ") || "업체 미정"}</span>
                  <span className="tm">
                    {t} · {arr.length}건
                  </span>
                </>
              ) : (
                <>
                  <span className="tn">
                    {t} <span className="cnt-b">{arr.length}</span>
                  </span>
                  <span className="tm">{teams.join(", ")}</span>
                </>
              )}
            </div>
            <div className="g-track g-lanes" style={{ "--n": N }}>
              {cells(L)}
              {arr.map((s) => {
                const c = clip(s.start, s.end);
                const r = room(s);
                return (
                  <div
                    key={s.id}
                    className="g-bar"
                    style={{
                      "--tc": col,
                      gridColumn: `${c.c1}/${c.c2}`,
                      gridRow: lane.get(s.id) + 1,
                    }}
                    onClick={() => editSchedule(s.id)}
                    title={tipOf(s)}
                  >
                    <span
                      className="bt"
                      style={
                        r
                          ? {
                              display: "inline-block",
                              verticalAlign: "top",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              maxWidth: `calc(var(--dw) * ${r} - 14px)`,
                            }
                          : undefined
                      }
                    >
                      {c.cutL ? "‹ " : ""}
                      {s.team && teams.length > 1 && (
                        <>
                          <b>{s.team}</b>{" "}
                        </>
                      )}
                      {s.memo || s.trade}
                      {dur(s)}
                      {c.cutR ? " ›" : ""}
                    </span>
                  </div>
                );
              })}
              {nowLine}
            </div>
          </div>,
        );
      });
      return;
    }
    its.forEach((s) => {
      const c = clip(s.start, s.end);
      body.push(
        <div key={s.id} className="g-r" data-sid={s.id} data-pid={s.projectId}>
          <div className="g-lab" title={tipOf(s)}>
            {!readOnly && (
              <span
                className="drag"
                onPointerDown={(e) => dragStart(e, C.setPend)}
                title="끌어서 순서 바꾸기"
                aria-label="끌어서 순서 바꾸기"
              >
                ⠿
              </span>
            )}
            <i className="tchip" style={{ "--tc": icol(s) }} />
            <Lab s={s} teamFirst={teamFirst} />
          </div>
          <div className="g-track" style={{ "--n": N }}>
            {cells()}
            <div
              className="g-bar"
              style={{ "--tc": icol(s), gridColumn: `${c.c1}/${c.c2}` }}
              onClick={() => editSchedule(s.id)}
              title={tipOf(s)}
            >
              <span className="bt">
                {c.cutL ? "‹ " : ""}
                {s.memo || s.trade}
                {dur(s)}
                {c.cutR ? " ›" : ""}
              </span>
            </div>
            {nowLine}
          </div>
        </div>,
      );
    });
  });

  return (
    <div className="gantt">
      <div className="g-r g-hd">
        <div className="g-lab g-lab-h">
          {pid ? "" : "현장 / "}
          {teamFirst ? "업체 / 공종" : "공종 / 업체"}
        </div>
        <div className="g-track g-track-h" style={{ "--n": N }}>
          {months.map((m) => (
            <div
              key={m.k}
              className="g-mo"
              style={{ gridColumn: `span ${m.n}` }}
            >
              {m.n >= 3 ? `${+m.k.slice(5)}월` : ""}
            </div>
          ))}
          {days.map((d, i) => {
            const h = holName(S, d);
            const w = parse(d).getDay();
            return (
              <div
                key={d}
                className={`g-d ${dayKind(S, d)} ${d === TODAY ? "today" : ""} ${wk(d)}`}
                style={{ gridRow: 2, gridColumn: i + 1 }}
                title={md(d) + " (" + DOWK[w] + ")" + (h ? " " + h : "")}
              >
                {+d.slice(8)}
                <small>{h ? "휴" : DOWK[w]}</small>
              </div>
            );
          })}
        </div>
      </div>
      {body}
      <div className="g-tail" />
    </div>
  );
}

// ===== 줄 끌어서 옮기기 (마우스·터치 모두 pointer 이벤트) =====
let DRAG = null;
function dragStart(e, setPend) {
  if (!can("sched")) return;
  if (readOnly || e.button > 0) return;
  e.preventDefault();
  const row = e.target.closest(".g-r");
  if (!row) return;
  DRAG = {
    id: row.dataset.sid,
    pid: row.dataset.pid,
    row,
    target: null,
    after: false,
    wrap: row.closest(".gwrap"),
    setPend,
  };
  row.classList.add("dragging");
  document.body.classList.add("dragging-on");
  window.addEventListener("pointermove", dragMove);
  window.addEventListener("pointerup", dragEnd);
  window.addEventListener("pointercancel", dragCancel);
}
function dragClear() {
  document
    .querySelectorAll(".g-r.drop-before,.g-r.drop-after")
    .forEach((r) => r.classList.remove("drop-before", "drop-after"));
}
function dragMove(e) {
  if (!DRAG) return;
  const w = DRAG.wrap;
  if (w) {
    const r = w.getBoundingClientRect();
    if (e.clientY < r.top + 40) w.scrollTop -= 12;
    else if (e.clientY > r.bottom - 40) w.scrollTop += 12;
  }
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const row = el && el.closest(".g-r[data-sid]");
  dragClear();
  DRAG.target = null;
  if (!row || row === DRAG.row || row.dataset.pid !== DRAG.pid) return;
  const rc = row.getBoundingClientRect();
  DRAG.after = e.clientY > rc.top + rc.height / 2;
  DRAG.target = row.dataset.sid;
  row.classList.add(DRAG.after ? "drop-after" : "drop-before");
}
function dragCancel() {
  if (!DRAG) return;
  DRAG.row.classList.remove("dragging");
  document.body.classList.remove("dragging-on");
  dragClear();
  window.removeEventListener("pointermove", dragMove);
  window.removeEventListener("pointerup", dragEnd);
  window.removeEventListener("pointercancel", dragCancel);
  DRAG = null;
}
function dragEnd() {
  if (!DRAG) return;
  const { id, pid, target, after, setPend } = DRAG;
  const ids = [...document.querySelectorAll(".g-r[data-sid]")]
    .filter((r) => r.dataset.pid === pid)
    .map((r) => r.dataset.sid);
  dragCancel();
  if (!target || target === id) return;
  const list = ids.filter((x) => x !== id);
  let k = list.indexOf(target);
  if (k < 0) return;
  if (after) k++;
  list.splice(k, 0, id);
  saveOrder(list, setPend);
}

// ===== 날짜별 목록 =====
function DayItems({ C, d, its }) {
  const { pid, teamFirst, icol, S } = C;
  return its.map((s) => (
    <button
      key={s.id}
      className="ag-it"
      style={{ "--tc": icol(s) }}
      onClick={() => editSchedule(s.id)}
    >
      <i className="tchip" />
      {teamFirst ? (
        <>
          <b>{s.team || "업체 미정"}</b>
          <span>{s.trade}</span>
        </>
      ) : (
        <>
          <b>{s.trade}</b>
          <span>{s.team || ""}</span>
        </>
      )}
      {!pid && <span className="ag-p">{pName(S, s.projectId)}</span>}
      <span className="mut">{s.memo || ""}</span>
      {s.start !== s.end && (
        <span className="ag-n">
          {span(s.start, d)}/{span(s.start, s.end)}일차
        </span>
      )}
    </button>
  ));
}
function DayHead({ C, d }) {
  const h = holName(C.S, d);
  return (
    <div className="ag-date">
      <b>{md(d)}</b> <span>{DOWK[parse(d).getDay()]}</span>
      {h && <em>{h}</em>}
      {d === C.TODAY && <em className="now">오늘</em>}
    </div>
  );
}
function Agenda({ C }) {
  const { S, days, items, sort, cmp, ti, TODAY } = C;
  const byDay = days
    .map((d) => ({
      d,
      its: items
        .filter((s) => s.start <= d && s.end >= d)
        .sort(sort === "date" ? (a, b) => ti(a.trade) - ti(b.trade) : cmp),
    }))
    .filter((x) => x.its.length);
  if (!byDay.length) return null;
  return (
    <div className="agenda">
      {byDay.map(({ d, its }) => (
        <div
          key={d}
          className={`ag-day ${dayKind(S, d)} ${d === TODAY ? "today" : ""}`}
        >
          <DayHead C={C} d={d} />
          <div className="ag-items">
            <DayItems C={C} d={d} its={its} />
          </div>
        </div>
      ))}
    </div>
  );
}

// ===== 달력(월간): 휴대폰에서 한눈에. 날짜를 누르면 그날 공정이 아래에 나옵니다. =====
function MonthCal({ C }) {
  const { S, TR, TODAY, pid, icol } = C;
  const [calMonth, setMonth] = useUi("calMonth");
  const [calDay, setDay] = useUi("calDay");
  const m = calMonth || TODAY.slice(0, 7);
  const first = m + "-01";
  const d0 = parse(first);
  const last =
    m +
    "-" +
    String(new Date(d0.getFullYear(), d0.getMonth() + 1, 0).getDate()).padStart(
      2,
      "0",
    );
  const s0 = addDays(first, -d0.getDay());
  const e0 = addDays(last, 6 - parse(last).getDay());
  const days = [...Array(span(s0, e0))].map((_, i) => addDays(s0, i));
  const ti = (t) => tradeIdx(t, TR);
  const its = S.schedules.filter(
    (s) =>
      s.start &&
      s.end &&
      (!pid || s.projectId === pid) &&
      s.start <= e0 &&
      s.end >= s0,
  );
  const on = (d) =>
    its
      .filter((s) => s.start <= d && s.end >= d)
      .sort(
        (a, b) => a.start.localeCompare(b.start) || ti(a.trade) - ti(b.trade),
      );
  const sel =
    calDay && calDay >= s0 && calDay <= e0
      ? calDay
      : TODAY.slice(0, 7) === m
        ? TODAY
        : first;
  const short = (id) => {
    const n = byId(S, "projects", id)?.name || "(삭제된 현장)";
    return n.length > 4 ? n.slice(0, 4) : n;
  };
  const shift = (n) => {
    const [y, mo] = m.split("-").map(Number);
    const d = new Date(y, mo - 1 + n, 1);
    setMonth(d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"));
    setDay(null);
  };
  const L = on(sel);
  return (
    <>
      <div className="panel">
        <div className="row mc-top">
          <button onClick={() => shift(-1)} aria-label="이전 달">
            ‹
          </button>
          <b className="mc-t">
            {+m.slice(0, 4)}년 {+m.slice(5)}월
          </b>
          <button onClick={() => shift(1)} aria-label="다음 달">
            ›
          </button>
          <button
            onClick={() => {
              setMonth(null);
              setDay(null);
            }}
          >
            오늘
          </button>
        </div>
        <div className="mcal">
          {[...DOWK].map((w, i) => (
            <div
              key={w}
              className={`mc-h ${i === 0 ? "sun" : i === 6 ? "sat" : ""}`}
            >
              {w}
            </div>
          ))}
          {days.map((d) => {
            const Ld = on(d);
            const h = holName(S, d);
            return (
              <button
                key={d}
                className={`mc-d ${dayKind(S, d)} ${d === TODAY ? "today" : ""} ${d.slice(0, 7) !== m ? "out" : ""} ${d === sel ? "sel" : ""}`}
                onClick={() => setDay(d)}
                aria-label={md(d) + " 공정 " + Ld.length + "건"}
              >
                <span className="mc-n">{+d.slice(8)}</span>
                {h && <span className="mc-hn">{h}</span>}
                {Ld.slice(0, 3).map((s) => (
                  <i key={s.id} className="mc-c" style={{ "--tc": icol(s) }}>
                    {(pid ? "" : short(s.projectId) + " ") + s.trade}
                  </i>
                ))}
                {Ld.length > 3 && (
                  <span className="mc-more">+{Ld.length - 3}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="panel">
        <div
          className={`ag-day ${dayKind(S, sel)} ${sel === TODAY ? "today" : ""}`}
        >
          <DayHead C={C} d={sel} />
          <div className="ag-items">
            {L.length ? (
              <DayItems C={C} d={sel} its={L} />
            ) : (
              <span className="sub">이 날은 잡힌 공정이 없습니다.</span>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
