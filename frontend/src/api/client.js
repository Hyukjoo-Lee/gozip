// 백엔드 API 공통 클라이언트 (fetch 기반)
export const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "/api";

// 서버가 준 CSRF 쿠키(XSRF-TOKEN) 값. 저장·삭제 요청에 헤더로 붙여야 서버가 받아 줍니다.
export function csrfHeader() {
  const m = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
  return m ? { "X-XSRF-TOKEN": decodeURIComponent(m[1]) } : {};
}

// 로그인이 풀렸을 때(401) 부를 함수. session.js가 정합니다.
let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}
export function unauthorized() {
  onUnauthorized();
}

async function request(method, path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(method === "GET" ? {} : csrfHeader()),
    },
    body: body ? JSON.stringify(body) : undefined,
    credentials: "include",
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    const e = new Error(error.message || "서버 요청을 처리하지 못했습니다.");
    e.status = res.status;
    if (res.status === 401 && !path.startsWith("/auth/")) {
      e.message = "로그인이 풀렸습니다. 다시 로그인해 주세요.";
      onUnauthorized();
    }
    throw e;
  }
  if (res.status === 204) return null;
  const type = res.headers.get("content-type") ?? "";
  return type.includes("application/json") ? res.json() : res.text();
}

export const api = {
  get: (path) => request("GET", path),
  post: (path, body) => request("POST", path, body),
  put: (path, body) => request("PUT", path, body),
  delete: (path) => request("DELETE", path),
};
