// 작업일지 카드·하자 표와 현장 상세의 '작업일지', '하자' 탭. 원본 logCard, wlTable, tLogs, defRow, defTable, tDefects, warrantyText입니다.
import { exportDefectPdf } from "../lib/pdf/defect.js";
import { Link } from "react-router-dom";
import { pName } from "../api/store.js";
import { EmptyBox, Pager, Pill, usePaged } from "./ui.jsx";
import { Thumbs } from "./photos.jsx";
import { editLog } from "../actions/logs.jsx";
import { doneDefect, editDefect, reopenDefect } from "../actions/defects.jsx";
import { can, readOnly } from "../lib/perm.js";
import { md, parse, span, today } from "../lib/util.js";
import { setUi } from "../lib/ui.js";
import { DOWK } from "../lib/schedule.js";
import { defAge, defLate, defSort, warrantyOf } from "../lib/defect.js";

// ===== 하자보수 기간 =====
export function Warranty({ p }) {
  const w = warrantyOf(p);
  if (!w) return "준공일이 없어 하자보수 기간을 알 수 없습니다.";
  return (
    <>
      준공 {p.end.replace(/-/g, ".")} · 하자보수 {w.until.replace(/-/g, ".")}
      까지 (
      {w.inside ? (
        <>
          <b className="pos">기간 내</b>, {span(today(), w.until) - 1}일 남음
        </>
      ) : (
        <b className="neg">기간 지남</b>
      )}
      )
    </>
  );
}

// ===== 작업일지 =====
// 공정별 작업 줄: 공종 · 업체 · 인원 · 작업 내용
function WlTable({ items }) {
  return (
    <table className="wl-t">
      <tbody>
        {items.map((it, i) => (
          <tr key={i}>
            <td className="wl-tr">{it.trade || "–"}</td>
            <td>{it.team || ""}</td>
            <td className="num">
              {it.workers !== "" && it.workers != null ? it.workers + "명" : ""}
            </td>
            <td className="wl-wk">{it.work || ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function LogCard({ S, l, showProj }) {
  // 지금(브라우저 저장 모드)은 원본처럼 일지 권한만 있으면 고칠 수 있습니다. 로그인 뒤에는 '내가 쓴 일지 또는 현장 권한'으로 바꿉니다.
  const editable = can("log");
  const items = l.items || [];
  return (
    <div className="log-card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <b>
            {md(l.date)} ({DOWK[parse(l.date).getDay()]})
          </b>
          {showProj && (
            <>
              {" · "}
              <Link to={`/projects/${l.projectId}`}>
                {pName(S, l.projectId)}
              </Link>
            </>
          )}{" "}
          {l.weather && <span className="pill">{l.weather}</span>}
        </div>
        <div className="row">
          <span className="sub"></span>
          {editable && (
            <button className="ghost" onClick={() => editLog(l.id)}>
              수정
            </button>
          )}
        </div>
      </div>
      {items.length ? (
        l.workers ? (
          <div className="sub">
            <b>작업 인원 {l.workers}명</b> · 공정 {items.length}개
          </div>
        ) : null
      ) : l.workers || l.crew ? (
        <div className="sub">
          {l.workers ? <b>작업 인원 {l.workers}명</b> : null}
          {l.workers && l.crew ? " · " : ""}
          {l.crew ? `투입: ${l.crew}` : ""}
        </div>
      ) : null}
      {items.length > 0 && <WlTable items={items} />}
      {l.work && <div className="log-body">{l.work}</div>}
      {l.issue && <div className="log-issue">특이사항: {l.issue}</div>}
      <Thumbs list={l.photos} max={8} />
    </div>
  );
}

export function LogsTab({ S, p }) {
  const list = S.worklogs
    .filter((l) => l.projectId === p.id)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const PG = usePaged(list, "plogs:" + p.id);
  const manDays = list.reduce((a, l) => a + (+l.workers || 0), 0);
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="sub">
          작업일지 {list.length}건
          {manDays ? (
            <>
              {" "}
              · 누적 작업 인원 <b>{manDays}명</b>
            </>
          ) : null}
        </span>
        {can("log") && (
          <button className="pri" onClick={() => editLog(null, p.id)}>
            + 작업일지 쓰기
          </button>
        )}
      </div>
      {list.length ? (
        <>
          <div className="log-list">
            {PG.items.map((l) => (
              <LogCard key={l.id} S={S} l={l} />
            ))}
          </div>
          <Pager P={PG} />
        </>
      ) : (
        <EmptyBox msg="작성된 작업일지가 없습니다." />
      )}
    </>
  );
}

// ===== 하자 =====
function DefRow({ S, d, showProj }) {
  const late = defLate(d);
  return (
    <tr className="click" onClick={() => editDefect(d.id)}>
      <td className="num" style={{ textAlign: "left" }}>
        {md(d.date)}
      </td>
      {showProj && (
        <td>
          <Link
            to={`/projects/${d.projectId}`}
            onClick={(e) => {
              e.stopPropagation();
              setUi("tab", "defects");
            }}
          >
            {pName(S, d.projectId)}
          </Link>
        </td>
      )}
      <td>
        {d.location || ""}
        <div className="sub">{d.trade || ""}</div>
      </td>
      <td style={{ maxWidth: 320, whiteSpace: "normal" }}>
        {d.content || ""}
        {d.reporter && (
          <div className="sub">
            접수: {d.reporter}
            {d.phone ? " · " + d.phone : ""}
          </div>
        )}
      </td>
      <td style={{ whiteSpace: "normal", minWidth: 140 }}>
        {(d.photos || []).length ? (
          <Thumbs list={d.photos} max={3} />
        ) : (
          <span className="mut">–</span>
        )}
      </td>
      <td>{d.team || "–"}</td>
      <td className="num">{d.visitDate ? md(d.visitDate) : "–"}</td>
      <td>
        <Pill s={d.status} />
        {late && (
          <>
            {" "}
            <Pill s="지연" />
          </>
        )}
      </td>
      <td className="n">
        {d.status === "완료" ? (
          <span className="sub">{defAge(d)}일 만에</span>
        ) : (
          `${defAge(d)}일째`
        )}
      </td>
      <td onClick={(e) => e.stopPropagation()}>
        {readOnly ? null : d.status !== "완료" ? (
          <button
            className="act-done"
            onClick={() => doneDefect(d.id)}
            title="이 하자를 처리 완료로 바꿉니다"
          >
            ✓ 완료로 바꾸기
          </button>
        ) : (
          <button
            className="act-undo"
            onClick={() => reopenDefect(d.id)}
            title="완료를 취소하고 미처리로 되돌립니다"
          >
            ↺ 미처리로 되돌리기
          </button>
        )}
      </td>
    </tr>
  );
}

export function DefTable({ S, list, showProj, pageKey, empty }) {
  const PG = usePaged(list, pageKey);
  if (!list.length)
    return <EmptyBox msg={empty || "접수된 하자가 없습니다."} />;
  return (
    <>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>접수일</th>
              {showProj && <th>현장</th>}
              <th>위치·공종</th>
              <th>내용</th>
              <th>사진</th>
              <th>처리 업체</th>
              <th>방문일</th>
              <th>상태</th>
              <th className="n">경과</th>
              <th>바꾸기</th>
            </tr>
          </thead>
          <tbody>
            {PG.items.map((d) => (
              <DefRow key={d.id} S={S} d={d} showProj={showProj} />
            ))}
          </tbody>
        </table>
      </div>
      <Pager P={PG} />
    </>
  );
}

export function DefectsTab({ S, p }) {
  const list = S.defects.filter((d) => d.projectId === p.id).sort(defSort);
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="sub">
          <Warranty p={p} />
        </span>
        <div className="row">
          <button
            onClick={() => exportDefectPdf(list, "")}
            disabled={!list.length}
          >
            PDF로 저장
          </button>
          <button
            className="pri"
            onClick={() => editDefect(null, p.id)}
            disabled={readOnly}
          >
            + 하자 접수
          </button>
        </div>
      </div>
      <DefTable S={S} list={list} pageKey={"pdef:" + p.id} />
    </>
  );
}
