// 공종 목록 저장, 업체 등록·수정·삭제. 원본의 saveTrades, editVendor, deleteVendor입니다.
// 이름을 바꾸면 그 이름이 쓰인 공정·발주·견적 기록도 함께 바꿉니다.
import { openForm } from "../components/form.jsx";
import { toast } from "../components/toast.js";
import { byId, getState, getTrades, remove, save } from "../api/store.js";
import { deny } from "../lib/perm.js";
import { getUi, setUi } from "../lib/ui.js";

// 공종 목록 편집 중인 내용: [{old: 원래 이름 또는 null(새 공종), name, del}]
export function tradeDraft() {
  if (!getUi("tdraft"))
    setUi(
      "tdraft",
      getTrades(getState()).map((t) => ({ old: t, name: t, del: false })),
    );
  return getUi("tdraft");
}
export function changeDraft(fn) {
  setUi("tdraft", fn(tradeDraft().map((t) => ({ ...t }))));
}
export function moveTrade(i, d) {
  if (deny("settings")) return;
  changeDraft((td) => {
    const j = i + d;
    if (j >= 0 && j < td.length) [td[i], td[j]] = [td[j], td[i]];
    return td;
  });
}

export async function saveTrades() {
  if (deny("settings")) return;
  const td = tradeDraft();
  const seen = new Set();
  const list = [];
  const ren = [];
  for (const t of td) {
    const n = (t.name || "").trim();
    if (t.del || !n) continue;
    if (seen.has(n)) {
      toast(`'${n}' 공종이 두 번 들어 있습니다.`);
      return;
    }
    seen.add(n);
    list.push(n);
    if (t.old && t.old !== n) ren.push([t.old, n]);
  }
  if (!list.length) {
    toast("공종이 하나 이상 있어야 합니다.");
    return;
  }
  setUi("busy", true);
  const cur = byId(getState(), "settings", "trades") || {};
  if (!(await save("settings", { ...cur, id: "trades", list }))) {
    setUi("busy", false);
    return;
  }
  let n = 0;
  for (const [a, b] of ren) {
    const S = getState();
    for (const x of S.schedules.filter((x) => x.trade === a)) {
      await save("schedules", { ...x, trade: b });
      n++;
    }
    for (const x of S.costs.filter((x) => x.trade === a)) {
      await save("costs", { ...x, trade: b });
      n++;
    }
    for (const e of S.estimates.filter((e) =>
      (e.items || []).some((i) => i.trade === a),
    )) {
      await save("estimates", {
        ...e,
        items: e.items.map((i) => (i.trade === a ? { ...i, trade: b } : i)),
      });
      n++;
    }
  }
  setUi("busy", false);
  setUi("tdraft", null);
  toast(
    ren.length
      ? `공종 목록을 저장하고 기록 ${n}건의 공종 이름을 바꿨습니다.`
      : "공종 목록을 저장했습니다.",
  );
}

export async function deleteVendor(name, clear) {
  if (deny("vendors")) return;
  setUi("busy", true);
  setUi("delVendor", null);
  let n = 0;
  for (const v of getState().vendors.filter((v) => v.name === name))
    await remove("vendors", v.id);
  if (clear) {
    for (const x of getState().schedules.filter((x) => x.team === name)) {
      await save("schedules", { ...x, team: "" });
      n++;
    }
    for (const x of getState().costs.filter((x) => x.vendor === name)) {
      await save("costs", { ...x, vendor: "" });
      n++;
    }
  }
  setUi("busy", false);
  toast(
    clear
      ? `'${name}'을(를) 삭제하고 기록 ${n}건의 업체명을 비웠습니다.`
      : `'${name}' 등록 정보를 삭제했습니다.`,
  );
}

// 다른 공종 업체로 합칠 때 경고를 이미 본 경우(한 번 더 저장하면 합칩니다). 창을 새로 열면 처음부터.
let mergeOk = false;

export function editVendor(id, name, trade) {
  if (deny("vendors")) return;
  mergeOk = false;
  const S = getState();
  const v = id
    ? byId(S, "vendors", id)
    : { name: name || "", trade: trade || "" };
  const oldName = v.name;
  const usedS = oldName ? S.schedules.filter((x) => x.team === oldName) : [];
  const usedC = oldName ? S.costs.filter((x) => x.vendor === oldName) : [];
  const uses = usedS.length + usedC.length;
  const usedTr = [
    ...new Set([...usedS, ...usedC].map((x) => x.trade).filter(Boolean)),
  ].join(", ");
  openForm({
    title: id
      ? `업체 정보 수정: ${oldName}`
      : oldName
        ? `'${oldName}' 등록·이름 변경`
        : "업체 등록",
    data: v,
    extra:
      oldName && uses
        ? () => (
            <div className="sub">
              '{oldName}'은(는) 공정 {usedS.length}건·발주 {usedC.length}건(
              {usedTr})에 쓰이고 있습니다. 이름을 바꾸면 이 기록도 새 이름으로
              바뀌고, 이미 있는 업체 이름을 넣으면 그 업체로 합쳐집니다.
            </div>
          )
        : null,
    fields: [
      { k: "name", label: "업체명 *", req: 1, full: 1, ph: "예: DK전기" },
      {
        k: "trade",
        label: "주 공종",
        type: "select",
        blank: 1,
        options: getTrades(S),
      },
      { k: "phone", label: "연락처", type: "tel" },
      { k: "owner", label: "담당자" },
      { k: "account", label: "결제 계좌 메모" },
      { k: "memo", label: "메모", type: "textarea", full: 1 },
    ],
    onSave: async (o) => {
      const target = getState().vendors.find(
        (x) => x.name === o.name && x.id !== id,
      );
      if (target && o.name !== oldName) {
        // 이미 있는 업체 이름 → 그 업체로 합칩니다(등록 정보는 기존 업체 것을 유지)
        if (
          target.trade &&
          usedTr &&
          !usedTr.split(", ").includes(target.trade) &&
          !mergeOk
        ) {
          mergeOk = true;
          toast(
            `'${o.name}'은(는) ${target.trade} 업체인데, 이 기록은 ${usedTr} 공종입니다. 맞으면 저장을 한 번 더 누르세요.`,
          );
          return false;
        }
        mergeOk = false;
        if (id && !(await remove("vendors", id, v.updatedAt))) return false;
      } else {
        const nid = await save("vendors", o);
        if (!nid) return false;
      }
      if (oldName && o.name !== oldName) {
        let n = 0;
        for (const x of getState().schedules.filter(
          (x) => x.team === oldName,
        )) {
          await save("schedules", { ...x, team: o.name });
          n++;
        }
        for (const x of getState().costs.filter((x) => x.vendor === oldName)) {
          await save("costs", { ...x, vendor: o.name });
          n++;
        }
        toast(
          target
            ? `'${oldName}'을(를) '${o.name}'(으)로 합치고 기록 ${n}건에 반영했습니다.`
            : `업체 이름을 바꾸고 기록 ${n}건에 반영했습니다.`,
        );
      } else toast("업체 정보를 저장했습니다.");
    },
    onDelete: id ? () => remove("vendors", id, v.updatedAt) : null,
  });
}
