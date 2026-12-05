// 하자 접수·수정·삭제, 완료로 바꾸기·되돌리기. 원본 editDefect, doneDefect, reopenDefect입니다.
// 방문일을 넣으면 공정 일정에 하루짜리 '(하자)' 공정을 만들어 연결합니다(구글 캘린더 반영은 서버 단계에서).
import { openForm } from "../components/form.jsx";
import { toast } from "../components/toast.js";
import { PhotoBox } from "../components/photos.jsx";
import { Warranty } from "../components/defects.jsx";
import { MODE, byId, getState, getTrades, remove, save } from "../api/store.js";
import { deny, has } from "../lib/perm.js";
import { today } from "../lib/util.js";
import { D_CHARGE, D_PLACES, D_STATUS } from "../lib/defect.js";
import { exportDefectPdf } from "../lib/pdf/defect.js";

export async function doneDefect(id) {
  if (deny("defect")) return;
  const d = byId(getState(), "defects", id);
  if (!d) return;
  if (
    await save("defects", {
      ...d,
      status: "완료",
      doneDate: d.doneDate || today(),
    })
  )
    toast("처리 완료로 표시했습니다.");
}

// 완료 취소: 방문일이 아직 남았으면 '방문예정', 아니면 '접수'로 되돌리고 완료일을 지웁니다.
export async function reopenDefect(id) {
  if (deny("defect")) return;
  const d = byId(getState(), "defects", id);
  if (!d) return;
  const st = d.visitDate && d.visitDate >= today() ? "방문예정" : "접수";
  if (await save("defects", { ...d, status: st, doneDate: "" }))
    toast(`'${st}' 상태로 되돌렸습니다.`);
}

export function editDefect(id, pid) {
  if (deny("defect")) return;
  const S = getState();
  if (!S.projects.length) {
    toast("먼저 현장을 등록하세요.");
    return;
  }
  const TR = getTrades(S);
  const d = id
    ? byId(S, "defects", id)
    : {
        projectId:
          pid ||
          S.projects
            .slice()
            .sort((a, b) => (b.end || "").localeCompare(a.end || ""))[0]?.id,
        date: today(),
        status: "접수",
        charge: D_CHARGE[0],
        trade: TR[0],
        addSchedule: true,
      };
  if (!d) return;
  openForm({
    title: id ? "하자 수정" : "하자 접수",
    data: { ...d, _ph: (d.photos || []).slice() },
    fields: [
      {
        k: "projectId",
        label: "현장",
        type: "select",
        options: S.projects.map((p) => [p.id, p.name]),
        full: 1,
      },
      { k: "date", label: "접수일", type: "date", req: 1 },
      { k: "status", label: "상태", type: "select", options: D_STATUS },
      { k: "reporter", label: "접수자(고객)", ph: "예: 김OO 고객님" },
      { k: "phone", label: "연락처", type: "tel" },
      { k: "location", label: "위치", list: "places", ph: "예: 욕실1(공용)" },
      { k: "trade", label: "공종", type: "select", options: TR },
      { k: "content", label: "하자 내용 *", type: "textarea", req: 1, full: 1 },
      { k: "team", label: "처리 업체", vendorPick: true },
      { k: "visitDate", label: "방문(처리) 예정일", type: "date" },
      ...(has("money")
        ? [
            {
              k: "charge",
              label: "비용 부담",
              type: "select",
              options: D_CHARGE,
            },
            { k: "cost", label: "처리 비용(원)", type: "number" },
          ]
        : []),
      { k: "doneDate", label: "처리 완료일", type: "date" },
      {
        k: "addSchedule",
        label: "방문일을 공정 일정·구글 캘린더에 넣기",
        type: "check",
      },
      { k: "memo", label: "조치 내용·메모", type: "textarea", full: 1 },
    ],
    // 방문일을 넣으면 '접수'는 '방문예정'으로
    onChange: (v, k) =>
      k === "visitDate" && v.visitDate && v.status === "접수"
        ? { ...v, status: "방문예정" }
        : v,
    extra: (v, setV) => (
      <>
        {id && (
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={() => exportDefectPdf([byId(getState(), "defects", id)])}
              title="저장된 내용으로 만듭니다. 고친 내용은 먼저 저장하세요."
            >
              이 하자 PDF로 저장
            </button>
          </div>
        )}
        <datalist id="places">
          {D_PLACES.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
        <div className="sub" id="wty">
          <Warranty p={byId(getState(), "projects", v.projectId)} />
        </div>
        <PhotoBox
          photos={v._ph}
          setPhotos={(fn) => setV((x) => ({ ...x, _ph: fn(x._ph) }))}
        />
      </>
    ),
    onSave: async (o, v) => {
      delete o._ph;
      o.photos = (v._ph || []).slice();
      const T = today();
      if (o.status === "완료" && !o.doneDate) o.doneDate = T;
      if (o.status !== "완료" && d.status === "완료") o.doneDate = ""; // 완료를 다른 상태로 바꾸면 완료일을 비웁니다.
      if (o.visitDate && o.status === "접수") o.status = "방문예정";
      const did = await save("defects", o);
      if (!did) return false;
      // 방문 일정 연결: 공정 일정에 하루짜리 '(하자)' 공정으로 넣습니다.
      if (MODE === "local" && o.visitDate && o.addSchedule) {
        const S2 = getState();
        const ex =
          o.scheduleId &&
          (byId(S2, "schedules", o.scheduleId) ||
            S2.trash.find((x) => x.id === o.scheduleId));
        const sch = {
          ...(ex || {}),
          projectId: o.projectId,
          trade: o.trade,
          team: o.team || "",
          start: o.visitDate,
          end: o.visitDate,
          memo: `(하자) ${o.location ? o.location + " " : ""}${String(o.content).replace(/\s+/g, " ").slice(0, 40)}`,
          defectId: did,
          trashed: false,
          workers: ex?.workers ?? "",
          wage: ex?.wage ?? "",
          days: "",
        };
        if (ex) sch.id = ex.id;
        const sid = await save("schedules", sch);
        if (!sid) return false;
        if (
          sid !== o.scheduleId &&
          !(await save("defects", {
            ...byId(getState(), "defects", did),
            scheduleId: sid,
          }))
        )
          return false;
      }
      toast(id ? "하자 내용을 저장했습니다." : "하자를 접수했습니다.");
    },
    onDelete: id
      ? async () => {
          const s = d.scheduleId && byId(getState(), "schedules", d.scheduleId);
          if (MODE === "local" && s && !(await remove("schedules", s.id)))
            return false;
          return remove("defects", id, d.updatedAt);
        }
      : null,
  });
}
