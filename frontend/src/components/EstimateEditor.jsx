// 견적서 편집기. 원본의 editEstimate / edRows / edRead / edTotals / applyImport를 옮겼습니다.
// 항목은 공종별 칸으로 묶어 보여 주고, 줄의 공종을 바꾸면 그 공종 칸으로 옮겨 갑니다.
import { useEffect, useRef, useState } from "react";
import { closeLayer } from "./form.jsx";
import { toast } from "./toast.js";
import { getTrades, save, useStore } from "../api/store.js";
import { delEstimate } from "../actions/estimates.jsx";
import { deny, readOnly } from "../lib/perm.js";
import { estCalc } from "../lib/calc.js";
import { E_STATUS, UNITS } from "../lib/constants.js";
import {
  estCsv,
  estGroups,
  estText,
  itemAmt,
  readEstimateFile,
  unitName,
  xlErr,
} from "../lib/estimate.js";
import { tcol } from "../lib/trade.js";
import { won } from "../lib/util.js";

// 고르기 칸 목록: 지금 값이 목록에 없으면 뒤에 붙입니다(원본 opts)
const withValue = (arr, v) => (v && !arr.includes(v) ? [...arr, v] : arr);
// 입력 칸 글자 → 숫자(원본 edRead와 같게 숫자가 아니면 0)
const num = (v) => +v || 0;
// 편집 중인 내용 → 숫자로 읽은 견적(원본 edRead)
const read = (ed) => ({
  ...ed,
  marginRate: num(ed.marginRate),
  items: ed.items.map((i) => ({ ...i, qty: num(i.qty), price: num(i.price) })),
});
const blankItem = (trade) => ({
  trade,
  name: "",
  spec: "",
  unit: "식",
  qty: 1,
  price: 0,
});

// 브라우저 다운로드로 파일 저장
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function EstimateEditor({ est, isNew, imported }) {
  const S = useStore();
  const TR = getTrades(S);
  const p = S.projects.find((x) => x.id === est.projectId);
  const [ed, setEd] = useState(() => {
    const e = JSON.parse(JSON.stringify(est));
    if (!e.items.length) e.items = [blankItem("철거")];
    return e;
  });
  const [imp, setImp] = useState(null); // 엑셀에서 가져온 결과 안내
  const [confirmDel, setConfirmDel] = useState(false);
  const [copyText, setCopyText] = useState(null);
  const focusRef = useRef(null); // 그린 뒤 포커스·스크롤할 칸 id
  const calc = estCalc(read(ed));

  useEffect(() => {
    const f = focusRef.current;
    if (!f) return;
    focusRef.current = null;
    const el = document.getElementById(f.id);
    if (!el) return;
    if (f.focus) el.focus();
    else el.scrollIntoView({ block: "center" });
  });

  // Esc로는 닫지 않습니다(편집 중인 견적이 사라지지 않게).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape")
        toast("작성 중인 내용이 있습니다. 닫으려면 닫기나 취소를 누르세요.");
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const set = (k, v) => setEd((e) => ({ ...e, [k]: v }));
  const setItem = (n, k, v) => {
    setEd((e) => ({
      ...e,
      items: e.items.map((i, m) => (m === n ? { ...i, [k]: v } : i)),
    }));
    // 공종을 바꾸면 그 줄이 다른 칸으로 옮겨 가므로, 옮겨 간 줄이 보이게 합니다.
    if (k === "trade") focusRef.current = { id: `ei-${n}-name` };
  };
  const add = (trade) => {
    setEd((e) => {
      const last = e.items[e.items.length - 1];
      focusRef.current = { id: `ei-${e.items.length}-name`, focus: true };
      return {
        ...e,
        items: [...e.items, blankItem(trade || last?.trade || "기타")],
      };
    });
  };
  const del = (n) =>
    setEd((e) => ({ ...e, items: e.items.filter((_, m) => m !== n) }));

  // 엑셀 내용 넣기: 이미 품명이 적힌 항목이 있으면 뒤에 덧붙이고, 없으면 견적명·날짜·이윤·절사까지 엑셀대로 맞춥니다.
  const applyImport = (r) => {
    const had = ed.items.some((i) => i.name);
    const next = had
      ? {
          ...ed,
          items: ed.items.filter((i) => i.name || num(i.price)).concat(r.items),
        }
      : {
          ...ed,
          title: r.title,
          date: r.date,
          marginRate: r.marginRate || ed.marginRate,
          roundDown: r.roundDown,
          vat: false,
          roundUnit: r.roundUnit,
          items: r.items,
        };
    setEd(next);
    setImp({ r, had, supply: estCalc(read(next)).supply });
    toast(`엑셀에서 ${r.items.length}개 항목을 가져왔습니다.`);
  };
  const pickXl = async (inp) => {
    const f = inp.files && inp.files[0];
    inp.value = "";
    if (!f || deny("moneyEdit")) return;
    toast("엑셀 견적서를 읽는 중…");
    try {
      applyImport(await readEstimateFile(f, TR));
    } catch (e) {
      console.warn("xls import", e);
      toast(xlErr(e));
    }
  };
  // 탭에서 '엑셀로 새 견적'으로 열었으면 처음에 한 번 넣습니다.
  const didImport = useRef(false);
  useEffect(() => {
    if (imported && !didImport.current) {
      didImport.current = true;
      applyImport(imported);
    }
  }, [imported]);

  const onSave = async () => {
    const out = read(ed);
    out.items = out.items.filter((i) => i.name || i.price);
    if (!out.title) {
      toast("견적명을 입력하세요.");
      return;
    }
    if (await save("estimates", out)) {
      closeLayer();
      toast("견적을 저장했습니다.");
    }
  };
  const onCopy = async () => {
    const t = estText(read(ed), p?.name);
    try {
      await navigator.clipboard.writeText(t);
      toast("견적 내용을 복사했습니다. 메신저에 붙여넣으세요.");
    } catch {
      setCopyText(t);
      toast("복사가 막혀 있어 텍스트를 선택해 두었습니다.");
    }
  };
  const onCsv = () => {
    const e = read(ed);
    download(
      `견적서_${(p?.name || "현장").replace(/[\\/:*?"<>|]/g, "")}_${e.date}.csv`,
      estCsv(e, p?.name),
      "text/csv;charset=utf-8",
    );
  };

  const G = estGroups(ed.items, TR);
  const nums = read(ed).items;
  return (
    <div className="ov">
      <div className="sheet wide">
        <div className="head">
          <div>
            <div className="sub">{p?.name || ""}</div>
            <h2>{isNew ? "새 견적서" : "견적서 편집"}</h2>
          </div>
          <button className="ghost" onClick={closeLayer}>
            닫기
          </button>
        </div>
        <div
          className="form"
          style={{ gridTemplateColumns: "2fr 1fr 1fr 1fr" }}
        >
          <label>
            견적명
            <input
              id="e-title"
              value={ed.title ?? ""}
              onChange={(e) => set("title", e.target.value)}
            />
          </label>
          <label>
            작성일
            <input
              id="e-date"
              type="date"
              value={ed.date ?? ""}
              onChange={(e) => set("date", e.target.value)}
            />
          </label>
          <label>
            상태
            <select
              id="e-status"
              value={ed.status}
              onChange={(e) => set("status", e.target.value)}
            >
              {withValue(E_STATUS, ed.status).map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <label>
            이윤·관리비(%)
            <input
              id="e-margin"
              type="number"
              step="any"
              value={ed.marginRate ?? ""}
              onChange={(e) => set("marginRate", e.target.value)}
            />
          </label>
        </div>
        <div className="row">
          <span className="btn ph-add">
            📄 엑셀 견적서 불러오기
            <input
              type="file"
              className="xl-in"
              accept=".xls,.xlsx,.xlsm"
              onChange={(e) => pickXl(e.target)}
              aria-label="엑셀 견적서 불러오기"
            />
          </span>
          <span className="sub">
            상세내역서(품명·단위·수량·단가)가 있는 .xls/.xlsx를 넣으면 공종별로
            자동 분류됩니다.
          </span>
        </div>
        {imp && <ImportNote imp={imp} />}
        <div className="row est-nav" id="e-nav">
          {G.length > 1 &&
            G.map(([t], g) => (
              <button
                key={t}
                className="ghost est-jump"
                style={{ "--tc": tcol(t, TR) }}
                onClick={() =>
                  document
                    .getElementById("eg-" + g)
                    .scrollIntoView({ block: "start", behavior: "smooth" })
                }
              >
                <i className="tchip" />
                {t}
              </button>
            ))}
        </div>
        <div className="scroll">
          <table className="est-items">
            <thead>
              <tr>
                <th>공종</th>
                <th>품명</th>
                <th>규격·사양</th>
                <th>단위</th>
                <th className="n">수량</th>
                <th className="n">단가</th>
                <th className="n">금액</th>
                <th></th>
              </tr>
            </thead>
            <tbody id="e-rows">
              {G.map(([t, ns], g) => [
                <tr
                  key={"g" + t}
                  className="est-grp"
                  id={"eg-" + g}
                  style={{ "--tc": tcol(t, TR) }}
                >
                  <td colSpan={8}>
                    <div
                      className="row"
                      style={{
                        justifyContent: "space-between",
                        flexWrap: "nowrap",
                      }}
                    >
                      <span
                        className="row"
                        style={{ gap: 8, flexWrap: "nowrap" }}
                      >
                        <i className="tchip" />
                        <b>{t}</b>
                        <span className="sub">{ns.length}항목</span>
                      </span>
                      <span
                        className="row"
                        style={{ gap: 10, flexWrap: "nowrap" }}
                      >
                        <b className="num">
                          {won(
                            nums
                              .filter((i) => (i.trade || "기타") === t)
                              .reduce((a, i) => a + itemAmt(i), 0),
                          )}
                          원
                        </b>
                        <button className="ghost" onClick={() => add(t)}>
                          + 항목
                        </button>
                      </span>
                    </div>
                  </td>
                </tr>,
                ...ns.map((n) => (
                  <ItemRow
                    key={n}
                    n={n}
                    i={ed.items[n]}
                    amt={itemAmt(nums[n])}
                    TR={TR}
                    setItem={setItem}
                    del={del}
                  />
                )),
              ])}
            </tbody>
          </table>
        </div>
        <div className="row">
          <button onClick={() => add()}>+ 항목 추가</button>
          <select
            id="e-addtrade"
            style={{ width: "auto" }}
            value=""
            onChange={(e) => e.target.value && add(e.target.value)}
            aria-label="공종 지정해 추가"
          >
            <option value="">공종 지정해 추가…</option>
            {TR.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </div>
        <div
          className="row"
          style={{ justifyContent: "space-between", alignItems: "flex-start" }}
        >
          <div className="row">
            <label className="row" style={{ gap: 6 }}>
              <input
                type="checkbox"
                id="e-vat"
                style={{ width: "auto" }}
                checked={!!ed.vat}
                onChange={(e) => set("vat", e.target.checked)}
              />
              부가세 10% 별도 가산
            </label>
            <label className="row" style={{ gap: 6 }}>
              <input
                type="checkbox"
                id="e-round"
                style={{ width: "auto" }}
                checked={!!ed.roundDown}
                onChange={(e) => set("roundDown", e.target.checked)}
              />
              <span id="e-round-l">{unitName(ed.roundUnit)} 미만 절사</span>
            </label>
          </div>
          <div className="totals" id="e-tot">
            <span>직접공사비</span>
            <span className="n">{won(calc.sub)}</span>
            <span>이윤·관리비 {num(ed.marginRate)}%</span>
            <span className="n">{won(calc.margin)}</span>
            {ed.roundDown && (
              <>
                <span>단수 정리</span>
                <span className="n">{won(calc.adj)}</span>
              </>
            )}
            <span>공급가액</span>
            <span className="n">{won(calc.supply)}</span>
            {ed.vat && (
              <>
                <span>부가세</span>
                <span className="n">{won(calc.vat)}</span>
              </>
            )}
            <span className="grand">합계</span>
            <span className="n grand">{won(calc.total)}</span>
          </div>
        </div>
        <div id="e-cf">
          {confirmDel && (
            <div className="confirm">
              이 견적서를 삭제합니다.
              {ed.quoteId ? " 자동견적에 있는 원본 견적도 함께 지웁니다." : ""}{" "}
              되돌릴 수 없습니다.{" "}
              <button className="danger" onClick={() => delEstimate(ed.id, ed)}>
                삭제 확인
              </button>
              <button onClick={() => setConfirmDel(false)}>취소</button>
            </div>
          )}
          {copyText !== null && (
            <textarea
              id="e-txt"
              style={{ minHeight: 200 }}
              defaultValue={copyText}
              ref={(el) => el && el.select()}
            />
          )}
        </div>
        <div className="row" style={{ justifyContent: "space-between" }}>
          {isNew ? (
            <span />
          ) : (
            <button className="danger" onClick={() => setConfirmDel(true)}>
              삭제
            </button>
          )}
          <div className="row">
            <button onClick={onCopy}>견적 문자 복사</button>
            <button onClick={onCsv}>CSV 저장</button>
            <button onClick={closeLayer}>취소</button>
            <button className="pri" onClick={onSave} disabled={readOnly}>
              저장
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ItemRow({ n, i, amt, TR, setItem, del }) {
  const on = (k) => (e) => setItem(n, k, e.target.value);
  return (
    <tr data-n={n}>
      <td className="w-trade">
        <select
          id={`ei-${n}-trade`}
          value={i.trade}
          onChange={on("trade")}
          aria-label="공종"
        >
          {withValue(TR, i.trade).map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </td>
      <td>
        <input
          id={`ei-${n}-name`}
          value={i.name ?? ""}
          placeholder="품명"
          onChange={on("name")}
        />
      </td>
      <td>
        <input
          id={`ei-${n}-spec`}
          value={i.spec ?? ""}
          placeholder="규격"
          onChange={on("spec")}
        />
      </td>
      <td className="w-unit">
        <select
          id={`ei-${n}-unit`}
          value={i.unit}
          onChange={on("unit")}
          aria-label="단위"
        >
          {[...new Set([...UNITS, i.unit].filter(Boolean))].map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      </td>
      <td className="w-qty">
        <input
          id={`ei-${n}-qty`}
          type="number"
          step="any"
          inputMode="decimal"
          value={i.qty ?? ""}
          onChange={on("qty")}
          aria-label="수량"
        />
      </td>
      <td className="w-price">
        <input
          id={`ei-${n}-price`}
          type="number"
          step="any"
          inputMode="numeric"
          value={i.price ?? ""}
          onChange={on("price")}
          aria-label="단가"
        />
      </td>
      <td className="n" id={`ei-${n}-amt`}>
        {won(amt)}
      </td>
      <td>
        <button className="ghost" title="행 삭제" onClick={() => del(n)}>
          ✕
        </button>
      </td>
    </tr>
  );
}

// 엑셀에서 가져온 결과 안내: 몇 항목을 가져왔는지, 엑셀 총공사비와 맞는지, 공종 분류
function ImportNote({ imp }) {
  const { r, had, supply } = imp;
  const nT = new Set(r.items.map((i) => i.trade)).size;
  return (
    <div id="e-imp">
      <div
        className="banner"
        style={{ background: "var(--sunk)", color: "var(--fg)" }}
      >
        엑셀에서 <b>{r.items.length}개 항목</b>(공종 {nT}개)을{" "}
        {had ? "기존 항목 뒤에 덧붙였습니다" : "가져왔습니다"}. 수량 0·금액 없는{" "}
        {r.skipped}줄(선택안·미포함)은 뺐습니다.{" "}
        {r.total && !had ? (
          supply === r.total ? (
            <b className="pos">엑셀 총공사비 {won(r.total)}원과 일치합니다.</b>
          ) : (
            <b className="neg">
              엑셀 총공사비 {won(r.total)}원과 {won(supply - r.total)}원 차이가
              납니다. 이윤·관리비(%)와 항목을 확인해 주세요.
            </b>
          )
        ) : null}
        {r.warns.length > 0 && (
          <>
            <br />
            <b className="neg">소계가 다른 공종: {r.warns.join(" · ")}</b>
          </>
        )}
        <br />
        <span className="sub">
          공종 분류: {r.heads.join(", ")} — 틀린 공종은 줄의 공종을 바꾸면 해당
          칸으로 옮겨집니다. 확인 후 <b>저장</b>을 눌러야 기록됩니다.
        </span>
      </div>
    </div>
  );
}
