// 현장 관리(목록). 원본 vProjects를 옮겼습니다.
import { Fragment } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useStore } from "../api/store.js";
import {
  Head,
  EmptyBox,
  RateCell,
  usePaged,
  Pager,
} from "../components/ui.jsx";
import {
  StagePill,
  DelConfirm,
  StatusHints,
  NewSiteBtns,
} from "../components/site.jsx";
import { editProject } from "../actions/sites.js";
import { can, has } from "../lib/perm.js";
import { finCalc } from "../lib/calc.js";
import { P_STATUS } from "../lib/constants.js";
import { man, md, stTxt, sum, won } from "../lib/util.js";
import { useUi } from "../lib/ui.js";
import { estAmt, suggestStatus, todayWork, unpaidCost } from "../lib/site.js";

// 필터: 전체 / 진행 중 / 단계별 / 미수금
const FILTER = {
  전체: () => true,
  진행중: (p) => ["계약", "시공중"].includes(p.status),
};
// 정렬: 상담 → 시공중 → 견적을 맨 위로, 그다음 계약 → 미계약 → 보류 → 완료. 같은 단계 안에서는 착공일 최신순
const SORT_ST = ["상담", "시공중", "견적", "계약", "미계약", "보류", "완료"];
const so = (s) => {
  const i = SORT_ST.indexOf(s);
  return i < 0 ? 99 : i;
};

// 지출 = 원가·발주 금액 + 인건비. 결제 안 한 금액이 있으면 아래에 작게 보여 줍니다(원본 spendCell).
export function SpendCell({ S, p, f }) {
  if (!f.cost) return <span className="mut">–</span>;
  const due = unpaidCost(S, p.id);
  return (
    <>
      {won(f.cost)}
      {due ? <div className="sub">미결제 {won(due)}</div> : null}
    </>
  );
}

export default function Projects() {
  const S = useStore();
  const navigate = useNavigate();
  const [pFilter, setFilter] = useUi("pFilter");
  const [qRaw, setQ] = useUi("q");
  const [delProj, setDel] = useUi("delProj");
  const q = qRaw.trim();
  const M = has("money");
  const fin = (p) => finCalc(S, p);
  const test = (key) =>
    FILTER[key] ||
    (key === "미수금"
      ? (p) => fin(p).unpaid > 0 && p.status !== "보류"
      : (p) => p.status === key);
  const fit = test(pFilter);
  const list = S.projects
    .filter(
      (p) =>
        fit(p) && (!q || [p.name, p.client, p.address].join(" ").includes(q)),
    )
    .sort(
      (a, b) =>
        so(a.status) - so(b.status) ||
        (b.start || "").localeCompare(a.start || ""),
    );
  const cnt = (s) => S.projects.filter(test(s)).length;
  const chips = ["전체", "진행중", ...P_STATUS, "미수금"].filter(
    (s) => M || s !== "미수금",
  );
  const PG = usePaged(list, "sites:" + pFilter + ":" + q);

  return (
    <>
      <Head
        title="현장 관리"
        sub={
          <>
            <Link to="/">← 대시보드</Link> · 진행 중 {cnt("진행중")}곳
            {M
              ? ` · 미수금 ${man(sum(S.projects.filter(test("미수금")), (p) => fin(p).unpaid))}원`
              : ""}
          </>
        }
      >
        <NewSiteBtns />
      </Head>
      {can("sites") && <StatusHints S={S} />}
      <div className="row">
        <div className="chips">
          {chips.map((s) => (
            <button
              key={s}
              className={`chip ${pFilter === s ? "on" : ""}`}
              onClick={() => setFilter(s)}
            >
              {s === "진행중" ? "진행 중" : s} {cnt(s)}
            </button>
          ))}
        </div>
        <div
          style={{ flex: 1, minWidth: 180, maxWidth: 280, marginLeft: "auto" }}
        >
          <input
            id="q"
            placeholder="현장명·고객·주소 검색"
            value={qRaw}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      <div className="panel">
        {list.length ? (
          <>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>현장</th>
                    <th>고객</th>
                    <th>면적</th>
                    <th>단계</th>
                    <th>공사기간</th>
                    {M && (
                      <>
                        <th className="n">계약금액</th>
                        <th className="n">지출</th>
                        <th className="n">이익률</th>
                        <th className="n">미수금</th>
                      </>
                    )}
                    <th className="n">{can("sites") ? "관리" : ""}</th>
                  </tr>
                </thead>
                <tbody>
                  {PG.items.map((p) => {
                    const f = fin(p);
                    const tw = todayWork(S, p.id);
                    const sg = can("sites") && suggestStatus(S, p);
                    const ea = estAmt(S, p);
                    return (
                      <Fragment key={p.id}>
                        <tr
                          className="click"
                          onClick={() => navigate("/projects/" + p.id)}
                        >
                          <td>
                            <b>{p.name}</b>
                            <div className="sub">
                              {tw.length ? `오늘: ${tw.join(", ")}` : p.address}
                            </div>
                          </td>
                          <td>{p.client}</td>
                          <td className="num">
                            {p.area ? p.area + "평" : "–"}
                          </td>
                          <td>
                            <StagePill S={S} p={p} />
                            {sg && <div className="sub">→ {sg}?</div>}
                          </td>
                          <td className="num">
                            {stTxt(p, (d) => d.replace(/-/g, "."))}
                            {p.end ? " ~ " + md(p.end) : ""}
                          </td>
                          {M && (
                            <>
                              <td className="n">
                                {f.contract ? (
                                  won(f.contract)
                                ) : ea ? (
                                  <>
                                    {won(ea)}
                                    <div className="sub">견적 (계약 전)</div>
                                  </>
                                ) : (
                                  <span className="mut">–</span>
                                )}
                              </td>
                              <td className="n">
                                <SpendCell S={S} p={p} f={f} />
                              </td>
                              <td className="n">
                                <RateCell r={f.rate} />
                              </td>
                              <td className="n">{won(f.unpaid)}</td>
                            </>
                          )}
                          <td onClick={(e) => e.stopPropagation()}>
                            <div
                              className="row"
                              style={{
                                justifyContent: "flex-end",
                                flexWrap: "nowrap",
                              }}
                            >
                              <button
                                className="ghost"
                                onClick={() => editProject(navigate, p.id)}
                                hidden={!can("sites")}
                              >
                                수정
                              </button>
                              <button
                                className="ghost danger"
                                onClick={() => setDel(p.id)}
                                hidden={!can("del")}
                              >
                                삭제
                              </button>
                            </div>
                          </td>
                        </tr>
                        {delProj === p.id && (
                          <tr>
                            <td colSpan={10}>
                              <DelConfirm S={S} p={p} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pager P={PG} />
          </>
        ) : (
          <EmptyBox
            msg={
              S.projects.length
                ? "조건에 맞는 현장이 없습니다."
                : "등록된 현장이 없습니다."
            }
          >
            <button className="pri" onClick={() => editProject(navigate)}>
              + 새 현장 등록
            </button>
          </EmptyBox>
        )}
      </div>
    </>
  );
}
