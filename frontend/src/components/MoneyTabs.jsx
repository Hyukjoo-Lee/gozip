// 현장 상세의 '수금', '원가·발주' 탭과 발주·지출 표. 원본 tPayments, tCosts, costTable을 옮겼습니다.
import { pName } from "../api/store.js";
import { EmptyBox, Pill } from "./ui.jsx";
import {
  autoPayments,
  editCost,
  editPayment,
  markPaid,
} from "../actions/money.js";
import { payState } from "../lib/calc.js";
import { md, sum, won } from "../lib/util.js";

const dot = (d) => (d || "").replace(/-/g, ".");

export function PaymentsTab({ S, p, f }) {
  const list = S.payments
    .filter((x) => x.projectId === p.id)
    .sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
  const planned = sum(list, (x) => x.amount);
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="sub">
          수금 계획 <b className="num">{won(planned)}</b>원 / 계약금액{" "}
          <b className="num">{won(f.contract)}</b>원{" "}
          {planned !== f.contract && f.contract ? (
            <span className="neg">(차이 {won(f.contract - planned)})</span>
          ) : null}
        </span>
        <div className="row">
          {!list.length && f.contract ? (
            <button onClick={() => autoPayments(p.id)}>
              3단계 자동 생성 (30/40/30)
            </button>
          ) : null}
          <button className="pri" onClick={() => editPayment(null, p.id)}>
            + 수금 단계
          </button>
        </div>
      </div>
      {list.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>단계</th>
                <th>예정일</th>
                <th>상태</th>
                <th>입금일</th>
                <th>메모</th>
                <th className="n">금액</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map((x) => (
                <tr key={x.id}>
                  <td className="click" onClick={() => editPayment(x.id)}>
                    <b>{x.stage}</b>
                  </td>
                  <td className="num">{dot(x.due)}</td>
                  <td>
                    <Pill s={payState(x)} />
                  </td>
                  <td className="num">{dot(x.paidDate)}</td>
                  <td>{x.memo}</td>
                  <td className="n">{won(x.amount)}</td>
                  <td>
                    {x.paid ? null : (
                      <button className="ghost" onClick={() => markPaid(x.id)}>
                        입금 확인
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyBox msg="수금 단계가 없습니다. 계약금·중도금·잔금 일정을 등록하세요." />
      )}
    </>
  );
}

export function CostsTab({ S, p, f }) {
  const list = S.costs
    .filter((c) => c.projectId === p.id)
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="sub">
          자재 발주·외주·경비 합계 <b className="num">{won(f.material)}</b>원 ·
          미결제{" "}
          <b className="num">
            {won(
              sum(
                list.filter((c) => c.status !== "결제완료"),
                (c) => c.amount,
              ),
            )}
          </b>
          원
        </span>
        <button className="pri" onClick={() => editCost(null, p.id)}>
          + 발주·지출 등록
        </button>
      </div>
      <CostTable S={S} list={list} />
    </>
  );
}

// 발주·지출 표. showProject면 현장 칸을 붙입니다(원가·발주 화면).
export function CostTable({ S, list, showProject }) {
  if (!list.length) return <EmptyBox msg="등록된 발주·지출이 없습니다." />;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th>일자</th>
            {showProject && <th>현장</th>}
            <th>공종</th>
            <th>구분</th>
            <th>품목</th>
            <th>거래처</th>
            <th>상태</th>
            <th className="n">금액</th>
          </tr>
        </thead>
        <tbody>
          {list.map((c) => (
            <tr key={c.id} className="click" onClick={() => editCost(c.id)}>
              <td className="num" style={{ textAlign: "left" }}>
                {md(c.date)}
              </td>
              {showProject && <td>{pName(S, c.projectId)}</td>}
              <td>{c.trade}</td>
              <td>{c.type}</td>
              <td>{c.item}</td>
              <td>{c.vendor}</td>
              <td>
                <Pill s={c.status} />
              </td>
              <td className="n">{won(c.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={showProject ? 7 : 6}>합계</td>
            <td className="n">{won(sum(list, (c) => c.amount))}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// 현장 고르기(수금 관리·원가·발주 화면 위)
export function ProjSelect({ S, value, onChange }) {
  const live = (s) => ["시공중", "계약"].includes(s);
  const projs = S.projects
    .slice()
    .sort(
      (a, b) =>
        live(b.status) - live(a.status) ||
        (b.start || "").localeCompare(a.start || ""),
    );
  return (
    <label className="sch-sel">
      현장
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">전체 현장</option>
        {projs.map((p) => (
          <option key={p.id} value={p.id}>
            [{p.status}] {p.name}
          </option>
        ))}
      </select>
    </label>
  );
}
