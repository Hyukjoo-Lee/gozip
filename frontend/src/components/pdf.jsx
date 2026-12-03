// PDF 미리보기 창과 공정표 PDF 설정 창. 원본 pvOpen/pvFill/pvFail/pvClose/pvSave, openPdfDialog입니다.
// 미리보기 창은 쪽 그림을 보여 주고, 'PDF 다운로드'를 누르면 브라우저 기본 다운로드로 저장합니다.
import { useState } from "react";
import { getState, getTrades, useStore } from "../api/store.js";
import { downloadFile } from "../lib/pdf/core.js";
import { buildSchedulePdf, scheduleModel } from "../lib/pdf/schedule.js";
import { loadSchPrefs } from "../lib/schedule.js";
import { getUi, setUi } from "../lib/ui.js";
import { md } from "../lib/util.js";
import { watch } from "../lib/watch.js";
import { closeLayer, openSheet } from "./form.jsx";

// ===== 미리보기 창 =====
let pv = null; // { title, info, msg, pages, data, file, fail }
const PV = watch(() => pv);
const set = (o) => {
  pv = o ? { ...(pv || {}), ...o } : null;
  PV.emit();
};
export const pvOpen = (title, msg) => {
  pv = null;
  set({ title, info: msg || "", empty: msg || "PDF를 만드는 중…" });
};
export const pvFill = (o) =>
  pv &&
  set({
    pages: o.pages,
    data: o.data,
    file: o.file || "견적서.pdf",
    info: o.info || `${o.pages.length}쪽`,
  });
export const pvFail = (t) => pv && set({ pages: null, empty: t });
export const pvClose = () => set(null);

export function PdfPreviewHost() {
  const cur = PV.use();
  const [msg, setMsg] = useState("");
  if (!cur) return null;
  const save = () => {
    if (!cur.data) return;
    try {
      downloadFile(cur.data, cur.file);
      setMsg("PDF를 저장했습니다.");
    } catch {
      setMsg("파일을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    }
  };
  const close = () => {
    setMsg("");
    pvClose();
  };
  return (
    <div
      className="ov pv-ov"
      onClick={(e) => e.target === e.currentTarget && close()}
    >
      <div className="sheet pv-sheet">
        <div className="head">
          <div>
            <h2>{cur.title || "PDF"}</h2>
            <div className="sub" id="pv-info">
              {cur.info}
            </div>
          </div>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <button
              className="pri"
              id="pv-dl"
              onClick={save}
              disabled={!cur.data}
            >
              PDF 다운로드
            </button>
            <button className="ghost" onClick={close}>
              닫기
            </button>
          </div>
        </div>
        <div id="pv-msg">
          {msg && (
            <div
              className="banner"
              style={{ background: "var(--sunk)", color: "var(--fg)" }}
            >
              {msg}
            </div>
          )}
        </div>
        <div className="pv-pages" id="pv-pages">
          {cur.pages ? (
            cur.pages.map((u, i) => <img key={i} src={u} alt={`${i + 1}쪽`} />)
          ) : (
            <div className="empty">{cur.empty}</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ===== 공정표 PDF 설정 창 =====
// 지금 '공정 일정' 화면의 현장·기간·묶기·정렬 설정 그대로 출력합니다. pid를 주면 그 현장으로 바꿔서 엽니다(현장 상세 '일정·인력' 탭).
const schPrefs = () => {
  loadSchPrefs();
  return {
    schProj: getUi("schProj"),
    schLabel: getUi("schLabel"),
    schGroup: getUi("schGroup"),
    schSort: getUi("schSort"),
    schWeeks: getUi("schWeeks"),
    weekOffset: getUi("weekOffset"),
  };
};
export function openPdfDialog(pid) {
  loadSchPrefs();
  if (pid !== undefined) setUi("schProj", pid);
  openSheet(() => <SchedulePdfDialog />);
}
let busy = false;
function SchedulePdfDialog() {
  const S = useStore();
  const TR = getTrades(S);
  const M = scheduleModel(S, TR, schPrefs());
  const [paper, setPaper] = useState(getUi("pdfPaper") === "A3" ? "A3" : "A4");
  const [dw, setDw] = useState("5.5");
  const [list, setList] = useState(!!getUi("pdfList"));
  const [msg, setMsg] = useState("");
  const [going, setGoing] = useState(false);
  const go = async () => {
    if (busy) return;
    busy = true;
    setGoing(true);
    setUi("pdfPaper", paper);
    setUi("pdfList", list);
    try {
      const r = await buildSchedulePdf(
        getState(),
        getTrades(getState()),
        schPrefs(),
        { paper, list, minDw: +dw },
        setMsg,
      );
      if (r) {
        closeLayer();
        pvOpen("공정표", "");
        pvFill(r);
      }
    } finally {
      busy = false;
      setGoing(false);
    }
  };
  return (
    <div
      className="ov"
      onClick={(e) => e.target === e.currentTarget && closeLayer()}
    >
      <div className="sheet">
        <div className="head">
          <h2>공정표 PDF로 저장</h2>
          <button className="ghost" onClick={closeLayer}>
            닫기
          </button>
        </div>
        <div className="facts">
          <div>
            <span>현장</span>
            {M.P ? M.P.name : "전체 현장"}
          </div>
          <div>
            <span>기간</span>
            {md(M.start)} ~ {md(M.end)} ({M.N}일)
          </div>
          <div>
            <span>공정</span>
            {M.count}건 · {M.rows.length}줄
          </div>
        </div>
        <div className="sub">
          지금 화면의 현장·기간·묶기·정렬 설정 그대로 출력합니다. 날짜가 많으면
          기간을 나눠 여러 쪽으로 출력합니다.
        </div>
        <div className="form" style={{ gridTemplateColumns: "1fr 1fr" }}>
          <label>
            용지
            <select
              id="pdf-paper"
              value={paper}
              onChange={(e) => setPaper(e.target.value)}
            >
              <option value="A4">A4 가로</option>
              <option value="A3">A3 가로 (큰 공정표)</option>
            </select>
          </label>
          <label>
            날짜 칸 최소 너비
            <select
              id="pdf-dw"
              value={dw}
              onChange={(e) => setDw(e.target.value)}
            >
              <option value="4">좁게 (한 쪽에 더 많은 날)</option>
              <option value="5.5">보통</option>
              <option value="8">넓게 (글자 크게)</option>
            </select>
          </label>
          <label className="chk full">
            <input
              type="checkbox"
              id="pdf-list"
              checked={list}
              onChange={(e) => setList(e.target.checked)}
            />
            날짜별 작업 목록 쪽도 함께 넣기
          </label>
        </div>
        <div id="pdf-msg">
          {msg && (
            <div
              className="banner"
              style={{ background: "var(--sunk)", color: "var(--fg)" }}
            >
              {msg}
            </div>
          )}
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button onClick={closeLayer}>취소</button>
          <button className="pri" id="pdf-go" onClick={go} disabled={going}>
            PDF 만들기
          </button>
        </div>
      </div>
    </div>
  );
}
