// 로그인한 사람(서버 저장 모드에서만). 브라우저 저장 모드에서는 로그인이 없습니다.
//   checkSession()  처음 열 때 서버에 "누구로 로그인했나" 물어봄
//   login(id, pw)   로그인 / logout() 로그아웃
//   useSession()    화면에서 { checked, me } 읽기. me가 null이면 로그인 화면
import { api, setUnauthorizedHandler } from "./client.js";
import { watch } from "../lib/watch.js";

let state = { checked: false, me: null, error: "" };
let lastId = null; // 화면을 연 뒤 처음 로그인했던 사람
const W = watch(() => state);
export const useSession = W.use;
export const getMe = () => state.me;

function set(next) {
  state = { ...state, ...next };
  W.emit();
}

// 다른 요청에서 401이 나면 로그인 화면으로 돌아갑니다.
setUnauthorizedHandler(() => {
  if (state.me)
    set({ me: null, error: "로그인이 풀렸습니다. 다시 로그인해 주세요." });
});

export async function checkSession() {
  try {
    const me = await api.get("/auth/me");
    lastId = me.id;
    set({ checked: true, me, error: "" });
  } catch (e) {
    set({
      checked: true,
      me: null,
      error:
        e.status === 401
          ? ""
          : "서버에 연결하지 못했습니다. 백엔드 실행 상태를 확인하고 다시 시도해 주세요.",
    });
  }
}

export async function login(loginId, password) {
  // CSRF 쿠키가 아직 없으면 먼저 받아 둡니다.
  if (!document.cookie.includes("XSRF-TOKEN"))
    await api.get("/auth/me").catch(() => {});
  const me = await api.post("/auth/login", { loginId, password });
  // 다른 사람으로 다시 들어오면 앞사람 기록이 화면에 남지 않게 새로 엽니다.
  if (lastId && lastId !== me.id) {
    location.reload();
    return me;
  }
  lastId = me.id;
  set({ me, error: "" });
  return me;
}

export async function logout() {
  await api.post("/auth/logout").catch(() => {});
  location.replace("/");
}

export const changeMyPassword = (current, next) =>
  api.post("/auth/password", { current, next });

// '사용자·권한' 화면(관리자)
export const accounts = {
  list: () => api.get("/accounts"),
  create: (o) => api.post("/accounts", o),
  update: (id, o) => api.put(`/accounts/${encodeURIComponent(id)}`, o),
  resetPassword: (id, password) =>
    api.post(`/accounts/${encodeURIComponent(id)}/password`, { password }),
};
