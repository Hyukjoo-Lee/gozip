// 작업일지. 원본 vLogs를 옮겼습니다.
import { byId, useStore } from "../api/store.js";
import { EmptyBox, Pager, usePaged } from "../components/ui.jsx";
import { LogCard } from "../components/defects.jsx";
import { ProjSelect } from "../components/MoneyTabs.jsx";
import { editLog } from "../actions/logs.jsx";
import { can } from "../lib/perm.js";
import { useUi } from "../lib/ui.js";

export default function Logs() {
  const S = useStore();
  const [logProj, setProj] = useUi("logProj", "");
  const pid = logProj && byId(S, "projects", logProj) ? logProj : "";
  const list = S.worklogs
    .filter((l) => !pid || l.projectId === pid)
    .sort(
      (a, b) =>
        (b.date || "").localeCompare(a.date || "") ||
        (b.updatedAt || "").localeCompare(a.updatedAt || ""),
    );
  const PG = usePaged(list, "logs:" + pid);
  const add = (label) =>
    can("log") && (
      <button className="pri" onClick={() => editLog(null, pid)}>
        {label}
      </button>
    );
  return (
    <>
      <div className="head">
        <div>
          <h1>작업일지</h1>
          <div className="sub">
            현장에서 그날 한 일, 투입 인원, 특이사항, 사진을 남깁니다.
          </div>
        </div>
        {add("+ 작업일지 쓰기")}
      </div>
      <div className="row">
        <ProjSelect S={S} value={pid} onChange={setProj} />
        <span className="sub">
          {list.length}건
          {pid && list.some((l) => +l.workers) ? (
            <>
              {" "}
              · 누적 작업 인원{" "}
              <b>{list.reduce((a, l) => a + (+l.workers || 0), 0)}명</b>
            </>
          ) : null}
        </span>
      </div>
      {list.length ? (
        <>
          <div className="log-list">
            {PG.items.map((l) => (
              <LogCard key={l.id} S={S} l={l} showProj={!pid} />
            ))}
          </div>
          <Pager P={PG} />
        </>
      ) : (
        <div className="panel">
          <EmptyBox msg="작성된 작업일지가 없습니다.">
            {add("+ 첫 작업일지 쓰기")}
          </EmptyBox>
        </div>
      )}
    </>
  );
}
