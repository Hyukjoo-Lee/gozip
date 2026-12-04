// 사진 저장 창구. 화면은 이 파일의 함수만 씁니다.
//   photoUrl(p)       기록에 저장된 사진({id})의 화면 주소
//   uploadPhoto(file) 휴대폰 사진을 줄여서 올리고 {id}를 돌려줌 → 기록의 photos[]에 넣어 저장
//   photoErr(e)       실패했을 때 보여 줄 한국어 안내
//   usePhotos()       사진을 다 불러왔을 때 화면을 다시 그리게 함
//
// 원본은 claude.ai의 assets.upload로 올리고 '/_blob/<id>' 주소로 보여 줬습니다.
// 지금(브라우저 저장 모드): 이 브라우저의 IndexedDB에 저장합니다. 다른 기기에서는 보이지 않습니다.
// 나중에(서버 연결): MODE가 'server'가 되면 POST /api/photos 로 올리고 /api/photos/<id> 주소로 보여 줍니다.
//                    화면 코드는 고치지 않아도 됩니다.
import { MODE } from "./store.js";
import { BASE_URL, csrfHeader, unauthorized } from "./client.js";
import { watch } from "../lib/watch.js";
import { newId } from "../lib/util.js";

// ===== 사진 줄이기 (원본 shrink를 그대로 옮김) =====
// 휴대폰 사진(HEIC·큰 사진 포함)을 1600px JPEG로 줄입니다. 줄이기에 실패하면 원본이 올릴 수 있는 형식일 때 원본을 그대로 씁니다.
function decodeImg(file) {
  if (window.createImageBitmap)
    return createImageBitmap(file, { imageOrientation: "from-image" })
      .catch(() => createImageBitmap(file))
      .catch(() => decodeByTag(file));
  return decodeByTag(file);
}
function decodeByTag(file) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      ok(im);
      setTimeout(() => URL.revokeObjectURL(u), 1000);
    };
    im.onerror = () => {
      URL.revokeObjectURL(u);
      no({ code: "decode" });
    };
    im.src = u;
  });
}
export async function shrink(file) {
  const OK = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  try {
    const img = await decodeImg(file);
    const w = img.width || img.naturalWidth;
    const h = img.height || img.naturalHeight;
    if (!w || !h) throw { code: "decode" };
    const s = Math.min(1, 1600 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * s));
    c.height = Math.max(1, Math.round(h * s));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise((r) => {
      try {
        c.toBlob(r, "image/jpeg", 0.82);
      } catch {
        r(null);
      }
    });
    if (b && b.size) return { blob: b, type: "image/jpeg" };
    const du = c.toDataURL("image/jpeg", 0.82);
    const bin = atob(du.split(",")[1]);
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return { blob: new Blob([u8], { type: "image/jpeg" }), type: "image/jpeg" };
  } catch {
    if (OK.includes(file.type) && file.size <= 20 * 1024 * 1024)
      return { blob: file, type: file.type };
    throw { code: "decode" };
  }
}

// 원본 photoErr. claude.ai 전용 안내는 뺐습니다.
export function photoErr(e) {
  const c = e && e.code;
  if (c === "decode")
    return '이 사진 형식은 읽을 수 없습니다. 휴대폰 카메라 설정에서 사진 형식을 "호환성 우선(JPG)"으로 바꾸거나 다른 사진을 골라 주세요.';
  if (c === "too_large") return "사진이 너무 큽니다(20MB 이하).";
  if (c === "unsupported_type")
    return "올릴 수 없는 파일 형식입니다. JPG·PNG 사진을 골라 주세요.";
  if (c === "quota") return "사진 저장 공간이 가득 찼습니다.";
  if (c === "auth")
    return "로그인이 풀렸습니다. 페이지를 새로 고친 뒤 다시 해 주세요.";
  if (c === "no_store")
    return "이 브라우저에서는 사진을 저장할 수 없습니다. 크롬이나 삼성 인터넷에서 열어 주세요.";
  return (
    "사진을 올리지 못했습니다" + (c ? ` (${c})` : "") + ". 다시 시도해 주세요."
  );
}

// ===== 이 브라우저에 저장 (IndexedDB) =====
const DB_NAME = "gozip-photos";
const STORE = "photos";
let dbP = null;
function openDb() {
  if (dbP) return dbP;
  dbP = new Promise((ok, no) => {
    if (typeof indexedDB === "undefined") return no({ code: "no_store" });
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no({ code: "no_store" });
  });
  return dbP;
}
// 저장소 작업 한 번. fn이 돌려준 요청(하나 또는 여러 개)의 결과를 작업이 끝난 뒤 돌려줍니다.
async function tx(mode, fn) {
  const db = await openDb();
  return new Promise((ok, no) => {
    const t = db.transaction(STORE, mode);
    const r = fn(t.objectStore(STORE));
    t.oncomplete = () =>
      ok(Array.isArray(r) ? r.map((x) => x.result) : r?.result);
    t.onerror = () =>
      no({
        code: t.error?.name === "QuotaExceededError" ? "quota" : "no_store",
      });
  });
}

// 사진 id → 화면 주소(blob: URL). photoUrl이 바로 주소를 돌려줄 수 있게 처음에 한 번 다 읽어 둡니다.
const urls = new Map();
let version = 0;
const W = watch(() => version);
const changed = () => {
  version++;
  W.emit();
};
function keep(id, blob) {
  if (!urls.has(id)) urls.set(id, URL.createObjectURL(blob));
}
if (MODE === "local" && typeof window !== "undefined") {
  tx("readonly", (st) => [st.getAllKeys(), st.getAll()])
    .then(([keys, blobs]) => {
      keys.forEach((k, i) => keep(k, blobs[i]));
      changed();
    })
    .catch(() => {});
}

// 사진 주소. 아직 못 불러왔거나 없는 사진이면 빈 문자열입니다.
export function photoUrl(p) {
  if (!p || !p.id) return "";
  if (MODE === "server")
    return `${BASE_URL}/photos/${encodeURIComponent(p.id)}`;
  return urls.get(p.id) || "";
}

async function uploadToServer(blob, type) {
  const fd = new FormData();
  fd.append("file", blob, "photo." + (type.split("/")[1] || "jpg"));
  const res = await fetch(`${BASE_URL}/photos`, {
    method: "POST",
    body: fd,
    headers: csrfHeader(),
    credentials: "include",
  });
  if (res.status === 401) unauthorized();
  const code = { 401: "auth", 413: "too_large", 415: "unsupported_type" }[
    res.status
  ];
  if (code) throw { code };
  if (!res.ok) throw { code: String(res.status) };
  const { id } = await res.json();
  return id;
}

async function saveInBrowser(blob) {
  const id = "ph-" + newId();
  await tx("readwrite", (st) => st.put(blob, id));
  keep(id, blob);
  changed();
  return id;
}

// 사진 올리기: 줄인 뒤 저장하고 {id}를 돌려줍니다. 실패하면 {code}를 던집니다(photoErr로 안내).
export async function uploadPhoto(file) {
  const { blob, type } = await shrink(file);
  if (blob.size > 20 * 1024 * 1024) throw { code: "too_large" };
  const id =
    MODE === "server"
      ? await uploadToServer(blob, type)
      : await saveInBrowser(blob);
  return { id };
}

// 사진 지우기(브라우저 저장 모드만). 기록에서 뺀 사진을 정리할 때 씁니다.
export async function removePhoto(id) {
  if (MODE !== "local") return;
  await tx("readwrite", (st) => st.delete(id));
  const u = urls.get(id);
  if (u) URL.revokeObjectURL(u);
  urls.delete(id);
  changed();
}

// 사진을 보여 주는 화면에서: usePhotos() 한 줄을 넣으면 사진을 다 불러왔을 때 다시 그려집니다.
export const usePhotos = W.use;
