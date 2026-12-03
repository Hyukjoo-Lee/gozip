// 수금 관리. 원본 vPayments를 옮겼습니다.
import { Link } from "react-router-dom";
import { byId, pName, useStore } from "../api/store.js";
import { EmptyBox, Pill } from "../components/ui.jsx";
import { ProjSelect } from "../components/MoneyTabs.jsx";
import { editPayment, markPaid } from "../actions/money.js";
import { payState } from "../lib/calc.js";
import { man, sum, today, won } from "../lib/util.js";
import { useUi } from "../lib/ui.js";

const dot = (d) => (d || "").replace(/-/g, ".");

export default function Payments() {
  const S = useStore();
  const [payProj, setProj] = useUi("payProj", "");
  const [payFilter, setFilter] = useUi("payFilter");
  const TODAY = today();
  const pid = payProj && byId(S, "projects", payProj) ? payProj : "";
  const P = pid ? byId(S, "projects", pid) : null;
  const all = S.payments
    .filter((x) => !pid || x.projectId === pid)
    .sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
  const list = all.filter(
    (x) =>
      payFilter === "전체" ||
      (payFilter === "미수"
        ? !x.paid
        : payFilter === "연체"
          ? payState(x) === "연체"
          : x.paid),
  );
  const unpaid = all.filter((x) => !x.paid);
  const over = all.filter((x) => payState(x) === "연체");
  const paid = all.filter((x) => x.paid);
  return (
    <>
      <div className="head">
        <h1>수금 관리</h1>
      </div>
      <div className="kpis">
        <div className="kpi">
          <span className="l">미수 예정</span>
          <span className="v">
            {man(sum(unpaid, (x) => x.amount))}
            <small>원 · {unpaid.length}건</small>
          </span>
        </div>
        <div className="kpi">
          <span className="l">연체</span>
          <span className={`v ${over.length ? "neg" : ""}`}>
            {man(sum(over, (x) => x.amount))}
            <small>원 · {over.length}건</small>
          </span>
        </div>
        <div className="kpi">
          <span className="l">이번 달 입금</span>
          <span className="v">
            {man(
              sum(
                paid.filter(
                  (x) => (x.paidDate || "").slice(0, 7) === TODAY.slice(0, 7),
                ),
                (x) => x.amount,
              ),
            )}
            <small>원</small>
          </span>
        </div>
        <div className="kpi">
          <span className="l">누적 입금</span>
          <span className="v">
            {man(sum(paid, (x) => x.amount))}
            <small>원</small>
          </span>
        </div>
      </div>
      <div className="row">
        <ProjSelect S={S} value={pid} onChange={setProj} />
        {P && (
          <span className="sub">
            계약금액 <b className="num">{won(+P.contract || 0)}</b>원 · 입금{" "}
            <b className="num">{won(sum(paid, (x) => x.amount))}</b>원 · 남은
            금액{" "}
            <b className="num">
              {won(
                Math.max(
                  0,
                  (+P.contract || sum(all, (x) => x.amount)) -
                    sum(paid, (x) => x.amount),
                ),
              )}
            </b>
            원
          </span>
        )}
      </div>
      <div className="chips">
        {["미수", "연체", "완료", "전체"].map((s) => (
          <button
            key={s}
            className={`chip ${payFilter === s ? "on" : ""}`}
            onClick={() => setFilter(s)}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="panel">
        {list.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>현장</th>
                  <th>단계</th>
                  <th>예정일</th>
                  <th>상태</th>
                  <th>입금일</th>
                  <th className="n">금액</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.id}>
                    <td>
                      <Link to={`/projects/${x.projectId}`}>
                        {pName(S, x.projectId)}
                      </Link>
                    </td>
                    <td className="click" onClick={() => editPayment(x.id)}>
                      {x.stage}
                    </td>
                    <td className="num">{dot(x.due)}</td>
                    <td>
                      <Pill s={payState(x)} />
                    </td>
                    <td className="num">{dot(x.paidDate)}</td>
                    <td className="n">{won(x.amount)}</td>
                    <td>
                      {x.paid ? null : (
                        <button
                          className="ghost"
                          onClick={() => markPaid(x.id)}
                        >
                          입금 확인
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5}>합계</td>
                  <td className="n">{won(sum(list, (x) => x.amount))}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <EmptyBox msg="해당하는 수금 내역이 없습니다." />
        )}
      </div>
    </>
  );
}
