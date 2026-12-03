// 공종·업체 관리. 원본 vPartners를 옮겼습니다.
// 왼쪽: 공종 목록(이름 바꾸기, 순서, 추가, 삭제) / 오른쪽: 업체 목록(등록 업체 + 공정·발주에 입력된 이름)
import { Fragment, useEffect, useRef } from "react";
import { useStore, getTrades } from "../api/store.js";
import { Head, EmptyBox } from "../components/ui.jsx";
import { can, readOnly } from "../lib/perm.js";
import { useUi } from "../lib/ui.js";
import {
  changeDraft,
  deleteVendor,
  editVendor,
  moveTrade,
  saveTrades,
} from "../actions/partners.jsx";

// 업체 이름별로 모읍니다: 등록 정보(reg), 공정 건수(s), 발주 건수(c), 공종별 사용 횟수(trades)
function collectVendors(S) {
  const names = new Map();
  S.vendors.forEach((v) => names.set(v.name, { reg: v }));
  const use = (name, trade, k) => {
    if (!name) return;
    const r = names.get(name) || {};
    r[k] = (r[k] || 0) + 1;
    r.trades = r.trades || {};
    r.trades[trade] = (r.trades[trade] || 0) + 1;
    names.set(name, r);
  };
  S.schedules.forEach((x) => use(x.team, x.trade, "s"));
  S.costs.forEach((x) => use(x.vendor, x.trade, "c"));
  return names;
}
// 업체의 공종: 등록한 주 공종, 없으면 가장 많이 쓰인 공종
const topTrade = (r) =>
  r.reg?.trade ||
  Object.entries(r.trades || {}).sort((a, b) => b[1] - a[1])[0]?.[0] ||
  "";

export default function Partners() {
  const S = useStore();
  const TR = getTrades(S);
  const [draft] = useUi("tdraft");
  const td = draft || TR.map((t) => ({ old: t, name: t, del: false }));
  const [busy] = useUi("busy");
  const [vq, setVq] = useUi("vq", "");
  const [delVendor, setDelVendor] = useUi("delVendor");
  const focusLast = useRef(false);
  const lastInput = useRef(null);
  useEffect(() => {
    if (focusLast.current && lastInput.current) lastInput.current.focus();
    focusLast.current = false;
  });

  const useCount = (t) => ({
    s: S.schedules.filter((x) => x.trade === t).length,
    c: S.costs.filter((x) => x.trade === t).length,
    e: S.estimates.reduce(
      (a, e) => a + (e.items || []).filter((i) => i.trade === t).length,
      0,
    ),
  });
  const q = vq.trim();
  // 사용 건수가 아니라 공종 순서 → 이름순으로 고정 정렬(저장 도중 줄이 움직여 다른 업체를 누르는 일을 막습니다)
  const ix = (t) => {
    const i = TR.indexOf(t);
    return i < 0 ? 999 : i;
  };
  const rows = [...collectVendors(S).entries()]
    .filter(([n]) => !q || n.includes(q))
    .sort(
      (a, b) =>
        ix(topTrade(a[1])) - ix(topTrade(b[1])) ||
        a[0].localeCompare(b[0], "ko"),
    );
  const edit = (i, patch) =>
    changeDraft((d) => Object.assign(d[i], patch) && d);

  return (
    <>
      <Head
        title="공종·업체 관리"
        sub="공종 이름을 바꾸면 공정·발주·견적에 쓰인 이름도 함께 바뀝니다. 업체 이름을 바꾸면 공정의 작업자·팀과 발주의 거래처도 함께 바뀝니다."
      />
      <div className="cols">
        <div className="panel">
          <h2>공종 목록</h2>
          <div className="list">
            {td.map((t, i) => {
              const u = t.old ? useCount(t.old) : null;
              const nm = t.name.trim();
              return (
                <div
                  className="it trade-row"
                  key={i}
                  style={t.del ? { opacity: 0.45 } : undefined}
                >
                  <span className="row" style={{ gap: 2, flexWrap: "nowrap" }}>
                    <button
                      className="ghost mv"
                      title="위로"
                      aria-label="위로"
                      onClick={() => moveTrade(i, -1)}
                      disabled={i === 0}
                    >
                      ↑
                    </button>
                    <button
                      className="ghost mv"
                      title="아래로"
                      aria-label="아래로"
                      onClick={() => moveTrade(i, 1)}
                      disabled={i === td.length - 1}
                    >
                      ↓
                    </button>
                  </span>
                  <input
                    id={"tr-" + i}
                    ref={i === td.length - 1 ? lastInput : undefined}
                    value={t.name}
                    placeholder="공종 이름"
                    onChange={(e) => edit(i, { name: e.target.value })}
                    disabled={t.del}
                  />
                  <span className="cnt">
                    {u ? `공정 ${u.s} · 발주 ${u.c} · 견적 ${u.e}` : "새 공종"}
                  </span>
                  {t.old && nm && nm !== t.old && (
                    <span className="pill 제출">{t.old} → 변경</span>
                  )}
                  <button
                    className={`ghost ${t.del ? "" : "danger"}`}
                    onClick={() => edit(i, { del: !t.del })}
                  >
                    {t.del ? "되살리기" : "삭제"}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="row">
            <button
              onClick={() => {
                focusLast.current = true;
                changeDraft((d) => [...d, { old: null, name: "", del: false }]);
              }}
            >
              + 공종 추가
            </button>
            <button
              className="pri"
              onClick={saveTrades}
              disabled={!can("settings") || busy}
            >
              공종 목록 저장
            </button>
            <button className="ghost" onClick={() => changeDraft(() => null)}>
              변경 취소
            </button>
          </div>
          <div className="sub">
            ↑↓로 순서를 바꾸고 저장하면 선택 목록, 공정 일정의 '공종순' 정렬, 색
            순서에 그대로 적용됩니다. 삭제한 공종이 이미 쓰인 기록은 그대로 남고
            목록에서만 빠집니다.
          </div>
        </div>
        <div className="panel">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h2>업체 목록</h2>
            <button
              className="pri"
              onClick={() => editVendor()}
              hidden={!can("vendors")}
            >
              + 업체 등록
            </button>
          </div>
          <input
            id="vq"
            placeholder="업체명 검색"
            value={vq}
            onChange={(e) => setVq(e.target.value)}
          />
          {rows.length ? (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th>업체명</th>
                    <th>공종</th>
                    <th>연락처</th>
                    <th className="n">공정</th>
                    <th className="n">발주</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([n, r]) => (
                    <Fragment key={n}>
                      <tr>
                        <td>
                          <b>{n}</b>
                          {!r.reg && <span className="sub"> 미등록</span>}
                        </td>
                        <td>{topTrade(r)}</td>
                        <td className="num">{r.reg?.phone || ""}</td>
                        <td className="n">{r.s || 0}</td>
                        <td className="n">{r.c || 0}</td>
                        <td>
                          <div
                            className="row"
                            style={{
                              justifyContent: "flex-end",
                              flexWrap: "nowrap",
                              gap: 2,
                            }}
                          >
                            <button
                              className="ghost"
                              onClick={() =>
                                editVendor(
                                  r.reg ? r.reg.id : null,
                                  n,
                                  topTrade(r),
                                )
                              }
                            >
                              {r.reg ? "수정" : "등록·이름 변경"}
                            </button>
                            <button
                              className="ghost danger"
                              onClick={() => setDelVendor(n)}
                              disabled={readOnly || busy}
                            >
                              삭제
                            </button>
                          </div>
                        </td>
                      </tr>
                      {delVendor === n && (
                        <tr>
                          <td colSpan={6}>
                            <VendorDelConfirm n={n} r={r} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyBox msg="업체가 없습니다. 공정의 작업자·팀이나 발주의 거래처로 입력한 이름이 여기에 모입니다." />
          )}
        </div>
      </div>
    </>
  );
}

function VendorDelConfirm({ n, r }) {
  const [, setDel] = useUi("delVendor");
  const cancel = <button onClick={() => setDel(null)}>취소</button>;
  const uses = (r.s || 0) + (r.c || 0);
  if (!uses)
    return (
      <div className="confirm">
        <span>'{n}' 업체 등록 정보를 삭제합니다. 되돌릴 수 없습니다.</span>
        <button className="danger" onClick={() => deleteVendor(n, false)}>
          삭제
        </button>
        {cancel}
      </div>
    );
  return (
    <div className="confirm">
      <span>
        '{n}'은(는) 공정 {r.s || 0}건·발주 {r.c || 0}건에 쓰이고 있습니다.
        {r.reg
          ? ""
          : " 등록되지 않은 이름이라, 목록에서 없애려면 기록의 업체명을 비워야 합니다."}
      </span>
      {r.reg && (
        <button className="danger" onClick={() => deleteVendor(n, false)}>
          등록 정보만 삭제
        </button>
      )}
      <button className="danger" onClick={() => deleteVendor(n, true)}>
        기록의 업체명까지 비우기
      </button>
      {cancel}
    </div>
  );
}
