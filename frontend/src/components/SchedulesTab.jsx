// 현장 상세의 '일정·인력' 탭. 원본 tSchedules, schMobile을 옮겼습니다.
// 넓은 화면은 표(.sch-tbl), 휴대폰은 카드(.sch-m)로 보입니다(erp.css에서 나눔).
import { useNavigate } from "react-router-dom";
import { getTrades } from "../api/store.js";
import { EmptyBox } from "./ui.jsx";
import { toast } from "./toast.js";
import { editSchedule, openSchedule } from "../actions/schedules.jsx";
import { can, has } from "../lib/perm.js";
import { finCalc, laborCost, laborDays } from "../lib/calc.js";
import { feat } from "../lib/schedule.js";
import { tcol } from "../lib/trade.js";
import { md, span, today, won } from "../lib/util.js";

export const pdfLater = () =>
  toast("공정표 PDF는 아직 옮기지 않았습니다. 6단계(PDF)에서 옮깁니다.");

export default function SchedulesTab({ S, p }) {
  const navigate = useNavigate();
  const TODAY = today();
  const TR = getTrades(S);
  const f = finCalc(S, p);
  const list = S.schedules
    .filter((s) => s.projectId === p.id)
    .sort((a, b) => (a.start || "").localeCompare(b.start || ""));
  const a = [p.start, ...list.map((s) => s.start)].filter(Boolean).sort()[0];
  const b = [p.end, ...list.map((s) => s.end)].filter(Boolean).sort().pop();
  const tot = a && b ? span(a, b) : 0;
  const pos = (s) =>
    tot
      ? {
          l: ((span(a, s.start) - 1) / tot) * 100,
          w: (span(s.start, s.end) / tot) * 100,
        }
      : { l: 0, w: 0 };
  const todayL =
    tot && TODAY >= a && TODAY <= b
      ? ((span(a, TODAY) - 0.5) / tot) * 100
      : null;
  // 인건비 계산은 '사용자·권한 → 기능'에서 켤 때만 보입니다.
  const L = feat(S).useLabor && has("money");
  const nowB = todayL !== null && <b style={{ left: todayL + "%" }} />;

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="sub">
          {L ? (
            <>
              인건비 합계 <b className="num">{won(f.labor)}</b>원 = 인원 × 일당
              × 작업일수
            </>
          ) : (
            `공정 ${list.length}건`
          )}
        </span>
        <div className="row">
          <button onClick={() => openSchedule(navigate, p.id)}>
            일정표로 크게 보기
          </button>
          <button onClick={pdfLater}>📄 공정표 PDF</button>
          <button
            className="pri"
            onClick={() => editSchedule(null, p.id)}
            hidden={!can("sched")}
          >
            + 공정 추가
          </button>
        </div>
      </div>
      {list.length ? (
        <>
          <div className="scroll sch-tbl">
            <table>
              <thead>
                <tr>
                  <th>공종</th>
                  <th>작업자·팀</th>
                  <th>기간</th>
                  <th style={{ minWidth: 220 }}>
                    일정 ({md(a)}~{md(b)})
                  </th>
                  <th>내용</th>
                  {L && (
                    <>
                      <th className="n">인원</th>
                      <th className="n">일당</th>
                      <th className="n">일수</th>
                      <th className="n">인건비</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {list.map((s) => {
                  const g = pos(s);
                  return (
                    <tr
                      key={s.id}
                      className="click"
                      onClick={() => editSchedule(s.id)}
                    >
                      <td>
                        <b>{s.trade}</b>
                        {s.gcal?.eventId && (
                          <>
                            {" "}
                            <span
                              className="pill 확정"
                              title="구글 캘린더에 연결됨"
                            >
                              캘린더
                            </span>
                          </>
                        )}
                      </td>
                      <td>{s.team}</td>
                      <td className="num">
                        {md(s.start)}~{md(s.end)}
                      </td>
                      <td>
                        <div className="tl">
                          <i style={{ left: g.l + "%", width: g.w + "%" }} />
                          {nowB}
                        </div>
                      </td>
                      <td
                        className="sub"
                        style={{ whiteSpace: "normal", maxWidth: 240 }}
                      >
                        {s.memo || ""}
                      </td>
                      {L && (
                        <>
                          <td className="n">{+s.workers || 0}</td>
                          <td className="n">{won(s.wage)}</td>
                          <td className="n">{laborDays(s)}</td>
                          <td className="n">{won(laborCost(s))}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              {L && (
                <tfoot>
                  <tr>
                    <td colSpan={8}>합계</td>
                    <td className="n">{won(f.labor)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <div className="sch-m">
            {list.map((s) => {
              const g = pos(s);
              const st = s.end < TODAY ? "done" : s.start <= TODAY ? "now" : "";
              return (
                <div
                  key={s.id}
                  className={`sm-r ${st}`}
                  style={{ "--tc": tcol(s.trade, TR) }}
                  onClick={() => editSchedule(s.id)}
                >
                  <div className="sm-a">
                    <b>{s.trade}</b>
                    <span className="sm-tm">{s.team || ""}</span>
                    {st === "now" && (
                      <span className="pill 시공중">진행 중</span>
                    )}
                    <span className="sm-d num">
                      {md(s.start)}
                      {s.end !== s.start ? "~" + md(s.end) : ""}
                    </span>
                  </div>
                  <div className="tl sm-tl">
                    <i
                      style={{
                        left: g.l + "%",
                        width: Math.max(g.w, 1.2) + "%",
                      }}
                    />
                    {nowB}
                  </div>
                  {(s.memo || L) && (
                    <div className="sm-m">
                      {s.memo || ""}
                      {L && (
                        <span className="num">
                          {+s.workers || 0}명 · {won(laborCost(s))}원
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="sub">빨간 선은 오늘입니다.</div>
        </>
      ) : (
        <EmptyBox msg="등록된 공정이 없습니다. 철거부터 입주청소까지 공종별 일정을 넣어 보세요." />
      )}
    </>
  );
}
