// 데이터 저장층. 모든 화면은 여기를 거쳐서 데이터를 읽고 저장합니다.
//
// 지금(1단계): 원본의 '이 브라우저에만 저장' 모드처럼 localStorage에 저장합니다.
// 나중에(서버 연결): 이 파일 안의 load / save / remove만 client.js(백엔드 API)를 부르게 바꾸면
// 화면 코드는 고치지 않아도 됩니다.
import { COLS, DEFAULT_TRADES } from "../lib/constants.js";
import { newId } from "../lib/util.js";
import { toast } from "../components/toast.js";
import { watch } from "../lib/watch.js";

export const MODE = "local"; // 'local' = 이 브라우저에만 저장, 나중에 'server'
const LS = "interior-erp-local-v1"; // 원본과 같은 저장 이름

const empty = () =>
  Object.fromEntries([...COLS, "trash", "quotes"].map((c) => [c, []]));

// 화면이 바뀐 것을 알 수 있게, 바뀔 때마다 새 객체(S)로 바꿔 끼웁니다.
let S = empty();
const W = watch(() => S);

// 구글에서 지워진 공정(trashed)은 S.trash로 따로 둡니다(원본 splitTrash와 같음).
function splitTrash(next, all) {
  next.trash = all.filter((x) => x.trashed);
  next.schedules = all.filter((x) => !x.trashed);
}

function loadLocal() {
  const next = empty();
  try {
    const d = JSON.parse(localStorage.getItem(LS) || "{}");
    COLS.forEach((c) => (next[c] = d[c] || []));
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

loadLocal();
// 다른 탭에서 저장하면 이 탭도 바로 바뀌게 합니다.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === LS) {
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
  const row = { ...obj, id, updatedAt: new Date().toISOString() };
  const next = { ...S };
  const arr =
    col === "schedules" ? [...S.schedules, ...S.trash] : [...(S[col] || [])];
  const i = arr.findIndex((x) => x.id === id);
  if (i >= 0) arr[i] = row;
  else arr.push(row);
  if (col === "schedules") splitTrash(next, arr);
  else next[col] = arr;
  return commit(next) ? id : null;
}

// 삭제
export async function remove(col, id) {
  const next = { ...S, [col]: (S[col] || []).filter((x) => x.id !== id) };
  if (col === "schedules") next.trash = S.trash.filter((x) => x.id !== id);
  commit(next);
}

// 전체 바꾸기: 가짜 데이터 넣기·비우기(개발용), 나중에 기존 데이터 옮기기에서 씁니다.
// data에 없는 컬렉션은 빈 목록이 됩니다.
export function replaceAll(data) {
  const next = empty();
  COLS.forEach((c) => (next[c] = Array.isArray(data?.[c]) ? data[c] : []));
  splitTrash(next, next.schedules);
  return commit(next);
}
