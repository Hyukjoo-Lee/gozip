// 데이터 저장층. 모든 화면은 여기를 거쳐서 데이터를 읽고 저장합니다.
//
// VITE_STORE_MODE=server일 때 API를 쓰며, 기본값은 기존 브라우저 저장 방식입니다.
import { COLS, DEFAULT_TRADES } from "../lib/constants.js";
import { newId } from "../lib/util.js";
import { toast } from "../components/toast.js";
import { watch } from "../lib/watch.js";
import { api, BASE_URL } from "./client.js";
import { SITE_COLS } from "../lib/site.js";

export const MODE = import.meta.env.VITE_STORE_MODE || "local";
if (!["local", "server"].includes(MODE)) {
  throw new Error("VITE_STORE_MODE는 local 또는 server여야 합니다.");
}
const COLLECTIONS = [...COLS, "quotes"];
const LS = "interior-erp-local-v1"; // 원본과 같은 저장 이름

const empty = () =>
  Object.fromEntries([...COLLECTIONS, "trash"].map((c) => [c, []]));

// 화면이 바뀐 것을 알 수 있게, 바뀔 때마다 새 객체(S)로 바꿔 끼웁니다.
let S = empty();
const W = watch(() => S);
let status = { ready: MODE === "local", error: "" };
const statusWatch = watch(() => status);
export const useStoreStatus = statusWatch.use;
let loading;
let writes = 0;
let generation = 0;

function setStatus(next) {
  status = { ...status, ...next };
  statusWatch.emit();
}

// 기록을 한 번에 읽습니다. 실패해도 표시 중인 데이터를 비우지 않습니다.
export function loadStore() {
  if (MODE !== "server") return Promise.resolve(true);
  if (loading) return loading;
  const started = generation;
  loading = (async () => {
    try {
      const data = await api.get("/store");
      if (writes || started !== generation) return false;
      const next = empty();
      COLLECTIONS.forEach((c) => {
        if (!Array.isArray(data[c]))
          throw new Error("서버에서 받은 기록을 확인할 수 없습니다.");
        next[c] = data[c];
      });
      splitTrash(next, next.schedules);
      S = next;
      setStatus({ ready: true, error: "" });
      W.emit();
      return true;
    } catch (e) {
      setStatus({
        error: e.status
          ? e.message
          : "서버에서 기록을 불러오지 못했습니다. 백엔드 실행 상태를 확인하고 다시 시도해 주세요.",
      });
      return false;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

function failed(e) {
  toast(
    e.status
      ? e.message
      : "서버에 연결하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.",
  );
}

// 저장 중이거나 저장 직전에 시작된 조회가 응답으로 돌아와 화면을 되돌리지 않게 합니다.
async function writeServer(fn) {
  if (!status.ready) throw new Error("기록을 먼저 불러와 주세요.");
  writes++;
  generation++;
  try {
    return await fn();
  } finally {
    writes--;
    generation++;
  }
}

// 구글에서 지워진 공정(trashed)은 S.trash로 따로 둡니다(원본 splitTrash와 같음).
function splitTrash(next, all) {
  next.trash = all.filter((x) => x.trashed);
  next.schedules = all.filter((x) => !x.trashed);
}

function loadLocal() {
  const next = empty();
  try {
    const d = JSON.parse(localStorage.getItem(LS) || "{}");
    COLLECTIONS.forEach((c) => (next[c] = Array.isArray(d[c]) ? d[c] : []));
  } catch {
    /* 저장된 내용이 깨졌으면 빈 상태로 시작 */
  }
  splitTrash(next, next.schedules);
  S = next;
}

function saveLocal() {
  try {
    localStorage.setItem(
      LS,
      JSON.stringify({
        ...S,
        schedules: [...S.schedules, ...S.trash],
        trash: undefined,
      }),
    );
  } catch {
    toast("저장 공간이 가득 찼습니다. 오래된 기록을 정리해 주세요.");
    return false;
  }
  return true;
}

if (MODE === "local") loadLocal();
// 다른 탭에서 저장하면 이 탭도 바로 바뀌게 합니다.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (MODE === "local" && e.key === LS) {
      loadLocal();
      W.emit();
    }
  });
}

// 화면에서 데이터 읽기: const S = useStore()  →  S.projects, S.estimates ...
export const useStore = W.use;
// 화면 밖(함수 안)에서 지금 데이터를 읽을 때
export const getState = () => S;

export const byId = (S, col, id) => S[col].find((x) => x.id === id);
export const pName = (S, id) =>
  byId(S, "projects", id)?.name || "(삭제된 현장)";

// 공종 목록: '공종·업체' 화면에서 바꾼 목록(settings/trades)이 있으면 그것을 씁니다.
export function getTrades(S) {
  const tr = byId(S, "settings", "trades");
  return tr && Array.isArray(tr.list) && tr.list.length
    ? tr.list
    : DEFAULT_TRADES;
}

// 바뀐 데이터(next)로 바꿔 끼우고 브라우저에 저장합니다. 저장에 실패하면 원래대로 되돌리고 false.
function commit(next) {
  const prev = S;
  S = next;
  if (!saveLocal()) {
    S = prev;
    return false;
  }
  W.emit();
  return true;
}

// 저장(새로 만들기 / 고치기). 저장한 기록의 id를 돌려주고, 실패하면 null을 돌려줍니다.
export async function save(col, obj) {
  const id = obj.id || newId();
  let row = { ...obj, id, updatedAt: new Date().toISOString() };
  if (MODE === "server") {
    try {
      row = await writeServer(() =>
        api.put(`/${col}/${encodeURIComponent(id)}`, { ...obj, id }),
      );
    } catch (e) {
      failed(e);
      return null;
    }
  }
  const next = withRow(col, row);
  if (MODE === "server") {
    S = next;
    W.emit();
    // 서버가 하자·방문 공정을 한 번에 저장하므로 연결된 기록의 새 버전도 읽습니다.
    if (col === "defects" || col === "schedules") {
      if (loading) await loading;
      await loadStore();
    }
    return id;
  }
  return commit(next) ? id : null;
}

// 지금 데이터(S)에 기록 하나를 넣거나 바꾼 새 데이터
function withRow(col, row) {
  const next = { ...S };
  const arr =
    col === "schedules" ? [...S.schedules, ...S.trash] : [...(S[col] || [])];
  const i = arr.findIndex((x) => x.id === row.id);
  if (i >= 0) arr[i] = row;
  else arr.push(row);
  if (col === "schedules") splitTrash(next, arr);
  else next[col] = arr;
  return next;
}

// 지금 데이터(S)에서 기록 하나를 뺀 새 데이터. 현장이면 딸린 기록도 뺍니다(서버와 같음).
function withoutRow(col, id) {
  const next = { ...S, [col]: (S[col] || []).filter((x) => x.id !== id) };
  if (col === "schedules") next.trash = S.trash.filter((x) => x.id !== id);
  if (col === "projects") {
    for (const c of [...SITE_COLS, "quotes", "trash"]) {
      next[c] = S[c].filter((x) => x.projectId !== id);
    }
  }
  return next;
}

// 삭제
export async function remove(col, id, expectedUpdatedAt) {
  if (MODE === "server") {
    const row = (
      col === "schedules" ? [...S.schedules, ...S.trash] : S[col]
    )?.find((x) => x.id === id);
    if (!row) return true;
    try {
      await writeServer(() =>
        api.delete(
          `/${col}/${encodeURIComponent(id)}?updatedAt=${encodeURIComponent(expectedUpdatedAt ?? row.updatedAt ?? "")}`,
        ),
      );
    } catch (e) {
      failed(e);
      return false;
    }
  }
  if (MODE === "server") {
    S = withoutRow(col, id);
    W.emit();
    if (col === "defects" || col === "schedules") {
      if (loading) await loading;
      await loadStore();
    }
    return true;
  }
  const next = { ...S, [col]: (S[col] || []).filter((x) => x.id !== id) };
  if (col === "schedules") next.trash = S.trash.filter((x) => x.id !== id);
  return commit(next);
}

// 전체 바꾸기: 가짜 데이터 넣기·비우기(개발용), 나중에 기존 데이터 옮기기에서 씁니다.
// data에 없는 컬렉션은 빈 목록이 됩니다.
export function replaceAll(data) {
  if (MODE === "server") {
    toast(
      "가짜 데이터 넣기와 비우기는 브라우저 저장 모드에서만 사용할 수 있습니다.",
    );
    return false;
  }
  const next = empty();
  COLLECTIONS.forEach(
    (c) => (next[c] = Array.isArray(data?.[c]) ? data[c] : []),
  );
  splitTrash(next, next.schedules);
  return commit(next);
}

// ===== 실시간 반영 (서버 저장 모드) =====
// 서버가 "무엇이 바뀌었다"를 보내면(/api/events), 그 기록만 다시 받아 화면에 반영합니다.
// 알림은 받은 순서대로 하나씩 처리해서, 늦게 온 응답이 새 내용을 덮지 않게 합니다.
let queue = Promise.resolve();
const rowOf = (col, id) =>
  (col === "schedules" ? [...S.schedules, ...S.trash] : S[col] || []).find(
    (x) => x.id === id,
  );

async function applyChange(e) {
  if (!status.ready || !COLLECTIONS.includes(e.collection)) return;
  const cur = rowOf(e.collection, e.id);
  if (e.op === "delete") {
    if (!cur && e.collection !== "projects") return;
    S = withoutRow(e.collection, e.id);
    W.emit();
    return;
  }
  // 내가 방금 저장한 것처럼 이미 같은 내용이면 건너뜁니다.
  if (cur && cur.updatedAt === e.updatedAt) return;
  let row;
  try {
    row = await api.get(`/${e.collection}/${encodeURIComponent(e.id)}`);
  } catch (err) {
    if (err.status === 404 && cur) {
      S = withoutRow(e.collection, e.id);
      W.emit();
    }
    return;
  }
  S = withRow(e.collection, row);
  W.emit();
}

let source = null;
// 연결을 엽니다. 끊겼다가 다시 붙으면 그사이 놓친 것이 있을 수 있어 전체를 새로 읽습니다.
export function startLive() {
  if (MODE !== "server" || source || typeof EventSource === "undefined")
    return () => {};
  let opened = false;
  source = new EventSource(`${BASE_URL}/events`, { withCredentials: true });
  source.addEventListener("ready", () => {
    if (opened) loadStore();
    opened = true;
  });
  source.addEventListener("change", (m) => {
    let e;
    try {
      e = JSON.parse(m.data);
    } catch {
      return;
    }
    queue = queue.then(() => applyChange(e)).catch(() => {});
  });
  const s = source;
  return () => {
    s.close();
    if (source === s) source = null;
  };
}
