// 하자 접수. 원본 vDefects를 옮겼습니다.
// 큰 탭: 미처리 / 처리 완료 / 전체. 미처리 탭 안에서만 세부 상태로 거릅니다(완료는 섞이지 않게).
import { pName, useStore } from "../api/store.js";
import { DefTable } from "../components/defects.jsx";
import { editDefect } from "../actions/defects.jsx";
import { exportDefectPdf } from "../lib/pdf/defect.js";
import { readOnly } from "../lib/perm.js";
import { addDays, sum, today } from "../lib/util.js";
import { useUi } from "../lib/ui.js";
import { defAge, defLate } from "../lib/defect.js";

const TAB = {
  미처리: (d) => d.status !== "완료",
  완료: (d) => d.status === "완료",
  전체: () => true,
};
const SUB = {
  "": () => true,
  지연: defLate,
  접수: (d) => d.status === "접수",
  방문예정: (d) => d.status === "방문예정",
  처리중: (d) => d.status === "처리중",
  보류: (d) => d.status === "보류",
};

export default function Defects() {
  const S = useStore();
  const [dTab, setTab] = useUi("dTab", "미처리");
  const [dFilter, setFilter] = useUi("dFilter", "");
  const [dq, setQ] = useUi("dq", "");
  const TODAY = today();
  const tab = TAB[dTab] ? dTab : "미처리";
  const sub = tab === "미처리" && SUB[dFilter] ? dFilter || "" : "";
  const q = (dq || "").trim();
  const list = S.defects
    .filter(
      (d) =>
        TAB[tab](d) &&
        SUB[sub](d) &&
        (!q ||
          [pName(S, d.projectId), d.content, d.location, d.team, d.reporter]
            .join(" ")
            .includes(q)),
    )
    .sort(
      tab === "완료"
        ? (a, b) => (b.doneDate || "").localeCompare(a.doneDate || "")
        : (a, b) =>
            defLate(b) - defLate(a) ||
            (a.status === "완료") - (b.status === "완료") ||
            (b.date || "").localeCompare(a.date || ""),
    );
  const open = S.defects.filter(TAB.미처리);
  const wkEnd = addDays(TODAY, 6);
  const thisMonth = TODAY.slice(0, 7);
  const done = S.defects.filter((d) => d.status === "완료" && d.doneDate);
  const avg = done.length ? Math.round(sum(done, defAge) / done.length) : null;
  const subCnt = (s) => open.filter(SUB[s]).length;
  const lateN = S.defects.filter(defLate).length;
  const go = (t, f) => {
    setTab(t);
    setFilter(f);
  };
  return (
    <>
      <div className="head">
        <div>
          <h1>하자 접수</h1>
          <div className="sub">
            고객 하자 접수부터 방문·처리 완료까지 관리합니다. 방문일을 넣으면
            공정 일정과 구글 캘린더에도 들어갑니다.
          </div>
        </div>
        <div className="row">
          <button
            onClick={() =>
              exportDefectPdf(
                list,
                tab === "미처리"
                  ? "미처리"
                  : tab === "완료"
                    ? "처리 완료"
                    : "전체",
              )
            }
            disabled={!list.length}
            title="지금 보이는 하자 목록을 사진과 함께 PDF로 저장합니다"
          >
            PDF로 저장
          </button>
          <button
            className="pri"
            onClick={() => editDefect()}
            disabled={readOnly}
          >
            + 하자 접수
          </button>
        </div>
      </div>
      <div className="kpis">
        <button className="kpi link" onClick={() => go("미처리", "")}>
          <span className="l">미처리</span>
          <span className="v">
            {open.length}
            <small>건</small>
          </span>
        </button>
        <button className="kpi link" onClick={() => go("미처리", "지연")}>
          <span className="l">방문일 지남</span>
          <span className={`v ${lateN ? "neg" : ""}`}>
            {lateN}
            <small>건</small>
          </span>
        </button>
        <div className="kpi">
          <span className="l">이번 주 방문</span>
          <span className="v">
            {
              S.defects.filter(
                (d) =>
                  d.status !== "완료" &&
                  d.visitDate &&
                  d.visitDate >= TODAY &&
                  d.visitDate <= wkEnd,
              ).length
            }
            <small>건</small>
          </span>
        </div>
        <div className="kpi">
          <span className="l">평균 처리 기간</span>
          <span className="v">
            {avg === null ? (
              "–"
            ) : (
              <>
                {avg}
                <small>일</small>
              </>
            )}
          </span>
          <span className="sub">
            이번 달 완료{" "}
            {done.filter((d) => d.doneDate.slice(0, 7) === thisMonth).length}건
          </span>
        </div>
      </div>
      <div className="tabs">
        {[
          ["미처리", "미처리", open.length],
          ["완료", "처리 완료", S.defects.length - open.length],
          ["전체", "전체", S.defects.length],
        ].map(([k, l, n]) => (
          <button
            key={k}
            className={tab === k ? "on" : ""}
            onClick={() => go(k, "")}
          >
            {l} <span className="cnt-b">{n}</span>
          </button>
        ))}
      </div>
      <div className="row">
        {tab === "미처리" ? (
          <div className="chips">
            {[
              ["", "미처리 전체"],
              ["지연", "방문일 지남"],
              ["접수", "접수"],
              ["방문예정", "방문예정"],
              ["처리중", "처리중"],
              ["보류", "보류"],
            ].map(([k, l]) => (
              <button
                key={k}
                className={`chip ${sub === k ? "on" : ""}`}
                onClick={() => setFilter(k)}
              >
                {l} {subCnt(k)}
              </button>
            ))}
          </div>
        ) : (
          <span className="sub">
            {tab === "완료"
              ? "처리 완료된 하자입니다. 잘못 완료했다면 오른쪽 '미처리로 되돌리기'를 누르세요."
              : "모든 하자를 보여 줍니다."}
          </span>
        )}
        <div
          style={{
            flex: 1,
            minWidth: 180,
            maxWidth: 280,
            marginLeft: "auto",
          }}
        >
          <input
            id="dq"
            placeholder="현장·내용·업체 검색"
            value={dq || ""}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      <div className="panel">
        <DefTable
          S={S}
          list={list}
          showProj
          pageKey={"def:t:" + tab + ":" + sub + ":" + q}
          empty={
            tab === "미처리"
              ? "처리할 하자가 없습니다."
              : tab === "완료"
                ? "처리 완료된 하자가 없습니다."
                : "접수된 하자가 없습니다."
          }
        />
      </div>
    </>
  );
}
