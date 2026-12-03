// 작업일지 쓰기·수정·삭제. 원본 editLog, wlRow, wlFill입니다.
// 공정별 작업 줄과 사진은 입력 창 값 안에 _wl, _ph로 들고 있다가 저장할 때 items, photos로 넣습니다.
import { openForm } from "../components/form.jsx";
import { toast } from "../components/toast.js";
import { PhotoBox } from "../components/photos.jsx";
import { vendorsFor } from "../components/form.jsx";
import {
  byId,
  getState,
  getTrades,
  remove,
  save,
  useStore,
} from "../api/store.js";
import { can, deny, myId } from "../lib/perm.js";
import { today } from "../lib/util.js";
import { WEATHER, wlToday } from "../lib/defect.js";

const isEmptyRow = (r) =>
  ![r.trade, r.team, r.workers, r.work].some((x) => String(x ?? "").trim());

export function editLog(id, pid) {
  if (deny("log")) return;
  const S = getState();
  if (!S.projects.length) {
    toast("먼저 현장을 등록하세요.");
    return;
  }
  const live = S.projects.filter((p) => ["계약", "시공중"].includes(p.status));
  const l = id
    ? byId(S, "worklogs", id)
    : {
        projectId: pid || (live[0] || S.projects[0]).id,
        date: today(),
        weather: "맑음",
      };
  if (!l) return;
  // 공정별 줄: 저장된 줄 → (예전 일지) 투입 업체·인원 한 줄 → (새 일지) 오늘 공정으로 미리 채움
  const t0 = wlToday(S, l.projectId, l.date);
  const rows =
    l.items && l.items.length
      ? l.items
      : id
        ? l.crew || l.workers
          ? [
              {
                trade: "",
                team: l.crew || "",
                workers: l.workers ?? "",
                work: "",
              },
            ]
          : [{}]
        : t0.length
          ? t0
          : [{}];
  openForm({
    title: id ? "작업일지 수정" : "작업일지 쓰기",
    data: {
      ...l,
      _wl: rows.map((r) => ({ ...r })),
      _ph: (l.photos || []).slice(),
    },
    fields: [
      {
        k: "projectId",
        label: "현장",
        type: "select",
        options: S.projects.map((p) => [p.id, p.name]),
        full: 1,
      },
      { k: "date", label: "날짜", type: "date", req: 1 },
      { k: "weather", label: "날씨", type: "select", options: WEATHER },
      {
        k: "work",
        label: "전체 메모 (선택)",
        type: "textarea",
        full: 1,
        ph: "공정별로 적기 어려운 내용",
      },
      {
        k: "issue",
        label: "특이사항 (고객 요청, 문제, 내일 할 일)",
        type: "textarea",
        full: 1,
      },
    ],
    // 새 일지에서 줄을 아직 안 건드렸으면 현장·날짜를 바꿀 때 그 날 공정으로 다시 채웁니다.
    onChange: (v, k) => {
      if (id || v._wlTouched || (k !== "projectId" && k !== "date")) return v;
      const t = wlToday(getState(), v.projectId, v.date);
      return { ...v, _wl: t.length ? t : [{}] };
    },
    onRestore: (v) => ({ ...v, _wlTouched: true }),
    mid: {
      after: "weather",
      render: (v, setV) => <WlBox v={v} setV={setV} />,
    },
    extra: (v, setV) => (
      <PhotoBox
        photos={v._ph}
        setPhotos={(fn) => setV((x) => ({ ...x, _ph: fn(x._ph) }))}
      />
    ),
    onSave: async (o, v) => {
      const items = (v._wl || [])
        .map((r) => {
          const n = String(r.workers ?? "");
          return {
            trade: r.trade || "",
            team: String(r.team || "").trim(),
            workers: n === "" ? "" : +n,
            work: String(r.work || "").trim(),
          };
        })
        .filter((it) => it.trade || it.team || it.workers !== "" || it.work);
      if (!items.length && !o.work) {
        toast("공정별 작업을 한 줄 이상 넣거나 전체 메모를 적어 주세요.");
        return false;
      }
      delete o._wl;
      delete o._ph;
      delete o._wlTouched;
      o.items = items;
      if (items.length) {
        const n = items.reduce((a, it) => a + (+it.workers || 0), 0);
        o.workers = n || "";
        o.crew = items
          .map(
            (it) =>
              [it.trade, it.team].filter(Boolean).join(" ") +
              (it.workers !== "" ? ` ${it.workers}명` : ""),
          )
          .filter((x) => x.trim())
          .join(", ");
      }
      o.photos = (v._ph || []).slice();
      if (!id) o.author = myId();
      if (!(await save("worklogs", o))) return false;
      toast("작업일지를 저장했습니다.");
    },
    onDelete:
      id && (can("sites") || l.author === myId())
        ? () => remove("worklogs", id, l.updatedAt)
        : null,
  });
}

// 공정별 작업: 공종 · 업체·팀 · 인원 · 작업 내용
function WlBox({ v, setV }) {
  const S = useStore();
  const TR = getTrades(S);
  const rows = v._wl || [];
  const n = rows.reduce((a, r) => a + (+r.workers || 0), 0);
  const setRows = (fn, touched = true) =>
    setV((x) => ({
      ...x,
      _wl: fn(x._wl || []),
      ...(touched ? { _wlTouched: true } : {}),
    }));
  const setCell = (i, k, val) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: val } : r)));
  // 그날 그 현장 공정을 줄로 불러옵니다(이미 있는 공종·업체는 건너뜀).
  const fill = () => {
    if (!v.projectId || !v.date) return;
    const have = new Set(
      rows.map((r) => (r.trade || "") + "|" + String(r.team || "").trim()),
    );
    const kept = rows.filter((r) => !isEmptyRow(r));
    const add = wlToday(getState(), v.projectId, v.date).filter(
      (it) => !have.has(it.trade + "|" + it.team),
    );
    if (!add.length) {
      toast("그날 등록된 공정이 없거나 이미 다 들어가 있습니다.");
      setRows(() => (kept.length ? kept : [{}]), false);
      return;
    }
    setRows(() => [...kept, ...add], false);
  };
  const tradeOpts = (cur) => (cur && !TR.includes(cur) ? [...TR, cur] : TR);
  return (
    <div className="wl-box">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <b>공정별 작업</b>
        <span className="sub" id="wl-sum">
          {n ? `총 ${n}명` : ""}
        </span>
      </div>
      <div className="wl-head">
        <span>공종</span>
        <span>업체·팀</span>
        <span>인원</span>
        <span>작업 내용</span>
        <span></span>
      </div>
      <div id="wl-rows">
        {rows.map((r, i) => (
          <div className="wl-row" key={i}>
            <select
              className="wl-trade"
              aria-label="공종"
              value={r.trade || ""}
              onChange={(e) => setCell(i, "trade", e.target.value)}
            >
              <option value="">공종 선택</option>
              {tradeOpts(r.trade).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <input
              className="wl-team"
              list="wl-vendors"
              placeholder="업체·팀"
              aria-label="업체·팀"
              value={r.team || ""}
              onChange={(e) => setCell(i, "team", e.target.value)}
            />
            <input
              className="wl-n"
              type="number"
              inputMode="numeric"
              min="0"
              step="any"
              placeholder="인원"
              aria-label="인원"
              value={r.workers ?? ""}
              onChange={(e) => setCell(i, "workers", e.target.value)}
            />
            <input
              className="wl-work"
              placeholder="작업 내용 (예: 욕실 벽타일 시공)"
              aria-label="작업 내용"
              value={r.work || ""}
              onChange={(e) => setCell(i, "work", e.target.value)}
            />
            <button
              type="button"
              className="ghost wl-x"
              onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
              title="이 줄 지우기"
              aria-label="이 줄 지우기"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <div className="row">
        <button type="button" onClick={() => setRows((rs) => [...rs, {}])}>
          + 공정 추가
        </button>
        <button type="button" className="ghost" onClick={fill}>
          이 날 공정 불러오기
        </button>
      </div>
      <datalist id="wl-vendors">
        {vendorsFor(S, "").map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </div>
  );
}
