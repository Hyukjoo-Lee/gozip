// 입력 창. 원본의 openForm({title,fields,data,onSave,onDelete,extra})을 옮겼습니다.
//
// 쓰는 법 (어느 화면에서든):
//   openForm({
//     title: '새 현장 등록',
//     data: { status: '상담' },
//     fields: [{ k: 'name', label: '현장명 *', req: 1, full: 1 }, ...],
//     onSave: async (out, values) => { ...; return false 이면 창을 닫지 않음 },
//     onDelete: async () => { ... },               // 있으면 '삭제' 버튼이 나옵니다
//     onChange: (values, key) => values,           // 칸 하나가 바뀔 때 다른 칸을 같이 바꿀 때
//     extra: (values, setValues) => <JSX/>,         // 칸 아래에 붙는 추가 입력(작업 표, 사진 등)
//     mid: { after: 'weather', render: (values, setValues) => <JSX/> }, // 특정 칸 바로 뒤에 끼우는 추가 입력
//     onRestore: (values) => values,                // 임시 저장한 내용을 다시 불러올 때 값을 손볼 때
//     wide: true,                                   // 넓은 창(견적서 편집)
//   })
//
// 칸(field) 설정: k, label, type(text/number/date/tel/select/textarea/check), options, blank,
//   full(한 줄 전체), req(필수), ph(예시 문구), list(datalist id), disabled(values => true/false),
//   vendorPick(true면 칸 아래에 업체 버튼 — 같은 창의 'trade' 칸 공종으로 고릅니다)
//
// 작성 중인 내용은 이 브라우저에 계속 임시 저장합니다(3일). 같은 창을 다시 열면 이어서 쓸 수 있습니다.
import { Fragment, useEffect, useRef, useState } from "react";
import { getState, useStore } from "../api/store.js";
import { readOnly } from "../lib/perm.js";
import { toast } from "./toast.js";
import { watch } from "../lib/watch.js";

// ===== 창 열기/닫기 (화면 어디서든 부를 수 있게) =====
let current = null;
let seq = 0;
const W = watch(() => current);
const emit = W.emit;

export function openForm(cfg) {
  current = { ...cfg, _id: ++seq };
  emit();
}
// 입력 칸 목록으로 만들 수 없는 큰 창(예: 견적서 편집기)을 띄웁니다. render는 창 내용을 돌려주는 함수입니다.
export function openSheet(render) {
  current = { _custom: render, _id: ++seq };
  emit();
}
// 창을 닫을 때(저장·취소·닫기) 임시 저장한 내용도 지웁니다.
export function closeLayer() {
  if (current?._draftKey) {
    try {
      localStorage.removeItem(current._draftKey);
    } catch {
      /* 무시 */
    }
  }
  current = null;
  emit();
}

export function FormHost() {
  const cfg = W.use();
  if (!cfg) return null;
  if (cfg._custom) return <CustomSheet key={cfg._id} render={cfg._custom} />;
  return <FormSheet key={cfg._id} cfg={cfg} />;
}

// openSheet로 연 창. 함수 안에서 화면 데이터(useStore 등)를 쓸 수 있게 컴포넌트로 감쌉니다.
function CustomSheet({ render }) {
  return render();
}

// ===== 업체 추천 =====
// 고른 공종의 업체만 보여 줍니다(등록 업체의 주 공종 + 그 공종으로 쓰인 적 있는 이름).
export function vendorsFor(S, trade) {
  if (!trade)
    return [
      ...new Set(
        [
          ...S.vendors.map((v) => v.name),
          ...S.schedules.map((x) => x.team),
          ...S.costs.map((x) => x.vendor),
        ].filter(Boolean),
      ),
    ];
  const reg = S.vendors.filter((v) => v.trade === trade).map((v) => v.name);
  // 주 공종이 달라도 이 공종에 실제로 들어온 적 있는 업체는 추천한다(예: 설비 업체가 방수도 하는 경우)
  const used = [
    ...S.schedules.filter((x) => x.trade === trade).map((x) => x.team),
    ...S.costs.filter((x) => x.trade === trade).map((x) => x.vendor),
  ].filter(Boolean);
  return [...new Set([...reg, ...used].filter(Boolean))];
}

// 휴대폰에서는 datalist 추천이 잘 안 떠서, 입력 칸 바로 아래에 누르면 들어가는 업체 버튼을 둡니다.
function VendorPick({ trade, value, onPick }) {
  const S = useStore();
  const [all, setAll] = useState(false);
  const list = all ? vendorsFor(S, "") : vendorsFor(S, trade);
  const cur = (value || "").trim();
  return (
    <div className="vpick">
      <div className="sub">
        {all ? "전체 업체" : `'${trade || ""}' 업체`} — 눌러서 고르세요
        {list.length ? "" : ". 아직 등록된 업체가 없습니다."}
      </div>
      <div className="vp-list">
        {list.map((v) => (
          <button
            type="button"
            key={v}
            className={`chip ${v === cur ? "on" : ""}`}
            onClick={() => onPick(v)}
          >
            {v}
          </button>
        ))}
        {!all && vendorsFor(S, "").length > list.length && (
          <button
            type="button"
            className="chip ghost"
            onClick={() => setAll(true)}
          >
            다른 공종 업체도 보기
          </button>
        )}
        {all && trade && (
          <button
            type="button"
            className="chip ghost"
            onClick={() => setAll(false)}
          >
            '{trade}' 업체만
          </button>
        )}
      </div>
      <div className="sub">
        목록에 없으면 위 칸에 직접 입력하세요. 새 업체는 '공종·업체' 메뉴에서
        등록할 수 있습니다.
      </div>
    </div>
  );
}

// ===== 칸 하나 =====
function Field({ f, value, values, set }) {
  const id = "f-" + f.k;
  const cls = f.full ? "full" : "";
  const disabled =
    typeof f.disabled === "function" ? f.disabled(values) : !!f.disabled;
  if (f.type === "select") {
    const norm = f.options.map((o) => (Array.isArray(o) ? o : [o, o]));
    const hasV = norm.some(([v]) => String(v) === String(value ?? ""));
    const list = value && !hasV ? [...norm, [value, value]] : norm;
    return (
      <label className={cls}>
        {f.label}
        <select
          id={id}
          value={value ?? ""}
          disabled={disabled}
          onChange={(e) => set(f.k, e.target.value)}
        >
          {f.blank && <option value="">선택</option>}
          {list.map(([v, lab]) => (
            <option key={v} value={v}>
              {lab}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (f.type === "textarea")
    return (
      <label className={cls}>
        {f.label}
        <textarea
          id={id}
          value={value ?? ""}
          disabled={disabled}
          onChange={(e) => set(f.k, e.target.value)}
        />
      </label>
    );
  if (f.type === "check")
    return (
      <label className={`chk ${cls}`}>
        <input
          type="checkbox"
          id={id}
          checked={!!value}
          disabled={disabled}
          onChange={(e) => set(f.k, e.target.checked)}
        />
        {f.label}
      </label>
    );
  return (
    <label className={cls}>
      {f.label}
      <input
        id={id}
        type={f.type || "text"}
        autoComplete={
          f.type === "password" ? f.ac || "new-password" : undefined
        }
        inputMode={f.type === "number" ? "numeric" : undefined}
        step={f.type === "number" ? "any" : undefined}
        list={f.list || (f.vendorPick ? "dl-" + f.k : undefined)}
        placeholder={f.ph || ""}
        value={value ?? ""}
        disabled={disabled}
        onChange={(e) => set(f.k, e.target.value)}
      />
    </label>
  );
}

// ===== 입력 창 =====
function FormSheet({ cfg }) {
  const { title, fields, onSave, onDelete, extra, onChange, wide, mid } = cfg;
  const data = cfg.data || {};
  const draftKey = "erp-draft:" + title + ":" + (data.id || "new");
  cfg._draftKey = draftKey;

  // 처음 값: 임시 저장한 내용이 있으면(3일 안) 그것으로 시작
  const [init] = useState(() => {
    // 원본처럼 '선택' 칸이 없는 고르기 칸이 비어 있으면 첫 항목이 골라진 상태로 시작
    const base = { ...data };
    fields.forEach((f) => {
      if (
        f.type === "select" &&
        !f.blank &&
        (base[f.k] === undefined || base[f.k] === null || base[f.k] === "") &&
        f.options.length
      ) {
        const o = f.options[0];
        base[f.k] = Array.isArray(o) ? o[0] : o;
      }
    });
    try {
      const dr = cfg.noDraft
        ? null
        : JSON.parse(localStorage.getItem(draftKey) || "null");
      if (dr && Date.now() - dr.t < 3 * 864e5) {
        const v = { ...base, ...dr.v };
        return { values: cfg.onRestore ? cfg.onRestore(v) : v, restored: true };
      }
    } catch {
      /* 무시 */
    }
    return { values: base, restored: false };
  });
  const [values, setValuesRaw] = useState(init.values);
  const [dirty, setDirty] = useState(init.restored);
  const [confirmDel, setConfirmDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const formRef = useRef(null);
  const S = useStore();

  useEffect(() => {
    // 안내는 창 하나에 한 번만(개발 모드에서 두 번 실행돼도)
    if (init.restored && !init.told) {
      init.told = true;
      setTimeout(() => toast("작성하던 내용을 다시 불러왔습니다."), 60);
    }
    const first = formRef.current?.querySelector("input,select");
    if (first) first.focus();
  }, [init.restored]);

  // 입력할 때마다 임시 저장
  // 비밀번호 칸은 임시 저장하지 않습니다.
  const keepDraft = (v) => {
    if (cfg.noDraft) return;
    const safe = { ...v };
    fields.forEach((f) => f.type === "password" && delete safe[f.k]);
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({ t: Date.now(), v: safe }),
      );
    } catch {
      /* 무시 */
    }
  };
  const setValues = (upd) => {
    setValuesRaw((prev) => {
      const next = typeof upd === "function" ? upd(prev) : upd;
      keepDraft(next);
      return next;
    });
    setDirty(true);
  };
  const set = (k, v) => {
    setValues((prev) => {
      let next = { ...prev, [k]: v };
      if (onChange) next = onChange(next, k) || next;
      return next;
    });
    // 공종을 바꿨는데 이미 적힌 업체가 다른 공종 업체면 알려 줍니다.
    if (k === "trade") {
      const vf = fields.find((f) => f.vendorPick);
      const name = vf && values[vf.k];
      const vd = name && getState().vendors.find((x) => x.name === name);
      if (vd && vd.trade && vd.trade !== v)
        toast(
          `'${name}'은(는) ${vd.trade} 업체입니다. 업체를 다시 확인하세요.`,
        );
    }
  };

  // Esc: 입력 중이거나 넓은 창(견적서 편집)이면 닫지 않습니다(실수로 내용이 사라지지 않게).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      if (dirty || wide) {
        toast("작성 중인 내용이 있습니다. 닫으려면 닫기나 취소를 누르세요.");
        return;
      }
      closeLayer();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [dirty, wide]);

  const submit = async (e) => {
    e.preventDefault();
    const out = { ...data };
    if (values.updatedAt) out.updatedAt = values.updatedAt;
    fields.forEach((f) => {
      const v = values[f.k];
      out[f.k] =
        f.type === "check"
          ? !!v
          : f.type === "number"
            ? v === "" || v === undefined || v === null
              ? ""
              : +v
            : String(v ?? "").trim();
    });
    const miss = fields.filter((f) => f.req && !out[f.k]);
    if (miss.length) {
      toast(miss.map((f) => f.label).join(", ") + "을(를) 입력하세요.");
      return;
    }
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      const r = await onSave(out, values);
      if (r !== false && r !== null) closeLayer();
    } catch {
      toast("저장하지 못했습니다. 입력 내용을 확인하고 다시 시도해 주세요.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="ov">
      <form
        className={`sheet${wide ? " wide" : ""}`}
        id="frm"
        ref={formRef}
        onSubmit={submit}
      >
        <div className="head">
          <h2>{title}</h2>
          <button
            type="button"
            className="ghost"
            onClick={closeLayer}
            disabled={busy}
          >
            닫기
          </button>
        </div>
        <div className="form">
          {fields.map((f) => [
            <Field
              key={f.k}
              f={f}
              value={values[f.k]}
              values={values}
              set={set}
            />,
            f.vendorPick && (
              <datalist key={"dl" + f.k} id={"dl-" + f.k}>
                {vendorsFor(S, values.trade).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            ),
            f.vendorPick && (
              <VendorPick
                key={"vp" + f.k}
                trade={values.trade}
                value={values[f.k]}
                onPick={(v) => set(f.k, v)}
              />
            ),
            mid && mid.after === f.k && (
              <Fragment key={"mid" + f.k}>
                {mid.render(values, setValues)}
              </Fragment>
            ),
          ])}
        </div>
        {extra && extra(values, setValues)}
        {confirmDel && (
          <div className="confirm">
            삭제하면 되돌릴 수 없습니다.{" "}
            <button
              type="button"
              className="danger"
              disabled={busy}
              onClick={async () => {
                if (submitting.current) return;
                submitting.current = true;
                setBusy(true);
                try {
                  const r = await onDelete();
                  if (r !== false && r !== null) closeLayer();
                } catch {
                  toast("삭제하지 못했습니다. 다시 시도해 주세요.");
                } finally {
                  submitting.current = false;
                  setBusy(false);
                }
              }}
            >
              삭제 확인
            </button>
            <button type="button" onClick={() => setConfirmDel(false)}>
              취소
            </button>
          </div>
        )}
        <div className="row" style={{ justifyContent: "space-between" }}>
          {onDelete ? (
            <button
              type="button"
              className="danger"
              onClick={() => setConfirmDel(true)}
            >
              삭제
            </button>
          ) : (
            <span />
          )}
          <div className="row">
            <button type="button" onClick={closeLayer} disabled={busy}>
              취소
            </button>
            <button className="pri" disabled={readOnly || busy}>
              {busy ? "처리 중…" : "저장"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
