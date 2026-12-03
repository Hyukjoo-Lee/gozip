// 현장 상세의 '견적' 탭. 원본 tEstimates와 estBreak(공종별 내역)를 옮겼습니다.
import { exportEstimatePdf } from "../lib/pdf/estimate.js";
import { useNavigate } from "react-router-dom";
import { getTrades } from "../api/store.js";
import { EmptyBox, Pill } from "./ui.jsx";
import {
  confirmEstimate,
  editEstimate,
  estimateFromExcel,
} from "../actions/estimates.jsx";
import { can } from "../lib/perm.js";
import { estCalc } from "../lib/calc.js";
import { estGroups, itemAmt } from "../lib/estimate.js";
import { tcol } from "../lib/trade.js";
import { won } from "../lib/util.js";
import { useUi } from "../lib/ui.js";

const dot = (d) => (d || "").replace(/-/g, ".");

export default function EstimatesTab({ S, p }) {
  const navigate = useNavigate();
  const [estSel, setEstSel] = useUi("estSel", {});
  const list = S.estimates
    .filter((e) => e.projectId === p.id)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const sel =
    list.find((e) => e.id === estSel[p.id]) ||
    list.find((e) => e.status === "확정") ||
    list[0];
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="sub">
          확정된 견적을 계약금액으로 쓰고, 공종별 손익 비교의 예산으로
          사용합니다.
        </span>
        <div className="row">
          <span className="btn ph-add">
            📄 엑셀로 새 견적
            <input
              type="file"
              className="xl-in"
              accept=".xls,.xlsx,.xlsm"
              aria-label="엑셀 견적서로 새 견적 만들기"
              onChange={(e) => {
                const f = e.target.files && e.target.files[0];
                e.target.value = "";
                estimateFromExcel(f, p.id);
              }}
            />
          </span>
          <button onClick={() => navigate("/quote")} hidden={!can("moneyEdit")}>
            ⚡ 자동 견적으로 작성
          </button>
          <button className="pri" onClick={() => editEstimate(null, p.id)}>
            + 새 견적
          </button>
        </div>
      </div>
      {list.length ? (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>견적명</th>
                  <th>작성일</th>
                  <th>상태</th>
                  <th className="n">항목</th>
                  <th className="n">공급가</th>
                  <th className="n">합계</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {list.map((e) => {
                  const c = estCalc(e);
                  return (
                    <tr key={e.id}>
                      <td className="click" onClick={() => editEstimate(e.id)}>
                        <b>{e.title}</b>
                      </td>
                      <td className="num">{dot(e.date)}</td>
                      <td>
                        <Pill s={e.status} />
                      </td>
                      <td className="n">{(e.items || []).length}</td>
                      <td className="n">{won(c.supply)}</td>
                      <td className="n">
                        <b>{won(c.total)}</b>
                      </td>
                      <td>
                        <div
                          className="row"
                          style={{ justifyContent: "flex-end" }}
                        >
                          <button
                            className={`ghost${e.id === sel?.id ? " on" : ""}`}
                            onClick={() =>
                              setEstSel({ ...estSel, [p.id]: e.id })
                            }
                          >
                            공종별 보기
                          </button>
                          {e.quoteId && (
                            <button
                              className="ghost"
                              onClick={() => navigate("/quote")}
                            >
                              자동 견적에서 열기
                            </button>
                          )}
                          <button
                            className="ghost"
                            onClick={() => editEstimate(e.id)}
                          >
                            열기·수정
                          </button>
                          <button
                            className="ghost"
                            onClick={() => exportEstimatePdf(e.id)}
                          >
                            PDF
                          </button>
                          {e.status !== "확정" && (
                            <button
                              className="ghost"
                              onClick={() => confirmEstimate(e.id)}
                            >
                              확정·계약금액 반영
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {sel && <EstBreak key={sel.id} S={S} e={sel} />}
        </>
      ) : (
        <EmptyBox msg="작성된 견적이 없습니다. 공종별 품목·수량·단가로 견적을 만들어 보세요." />
      )}
    </>
  );
}

// 견적을 공종별 칸으로 나눠 보여 줍니다: 공종마다 소계·비율 막대, 누르면 품목이 펼쳐집니다.
function EstBreak({ S, e }) {
  const TR = getTrades(S);
  const c = estCalc(e);
  const items = e.items || [];
  const base = c.sub || 1;
  const G = estGroups(items, TR);
  const openAll = (on) =>
    document.querySelectorAll(".est-sec").forEach((d) => (d.open = on));
  return (
    <div className="panel">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h2 style={{ margin: 0 }}>{e.title} · 공종별 내역</h2>
          <div className="sub">
            <Pill s={e.status} /> {dot(e.date)} · 공종 {G.length}개 · 항목{" "}
            {items.length}개
          </div>
        </div>
        <div className="row">
          <button onClick={() => exportEstimatePdf(e.id)}>📄 견적서 PDF</button>
          <button className="ghost" onClick={() => openAll(true)}>
            모두 펼치기
          </button>
          <button className="ghost" onClick={() => openAll(false)}>
            모두 접기
          </button>
        </div>
      </div>
      <div className="est-secs">
        {G.map(([t, ns]) => {
          const arr = ns.map((n) => items[n]);
          const s = arr.reduce((a, i) => a + itemAmt(i), 0);
          const pc = (s / base) * 100;
          return (
            <details
              className="est-sec"
              key={t}
              style={{ "--tc": tcol(t, TR) }}
            >
              <summary>
                <span className="es-t">
                  <i className="tchip" />
                  <b>{t}</b>
                  <span className="sub">{arr.length}항목</span>
                </span>
                <span className="es-bar">
                  <i style={{ width: Math.min(100, pc).toFixed(1) + "%" }} />
                </span>
                <span className="es-pc sub num">{pc.toFixed(1)}%</span>
                <b className="es-amt num">{won(s)}원</b>
              </summary>
              <div className="es-items">
                {arr.map((i, k) => (
                  <div className="es-it" key={k}>
                    <div className="es-nm">
                      <b>{i.name || "(품명 없음)"}</b>
                      {i.spec && <span className="sub">{i.spec}</span>}
                    </div>
                    <div className="es-q sub num">
                      {String(+i.qty || 0)} {i.unit || ""} × {won(i.price)}
                    </div>
                    <div className="es-a num">{won(itemAmt(i))}</div>
                  </div>
                ))}
              </div>
            </details>
          );
        })}
      </div>
      <div className="totals" style={{ marginTop: 10 }}>
        <span>직접공사비</span>
        <span className="n">{won(c.sub)}</span>
        <span>이윤·관리비 {e.marginRate || 0}%</span>
        <span className="n">{won(c.margin)}</span>
        {e.roundDown && (
          <>
            <span>단수 정리</span>
            <span className="n">{won(c.adj)}</span>
          </>
        )}
        <span>공급가액</span>
        <span className="n">{won(c.supply)}</span>
        {e.vat && (
          <>
            <span>부가세</span>
            <span className="n">{won(c.vat)}</span>
          </>
        )}
        <span className="grand">합계</span>
        <span className="n grand">{won(c.total)}</span>
      </div>
    </div>
  );
}
