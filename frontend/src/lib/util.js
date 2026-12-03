// 원본 interior-erp.html의 공통 함수(utils)를 그대로 옮겼습니다.
export const won = (n) => Math.round(+n || 0).toLocaleString("ko-KR");
export const man = (n) => {
  n = +n || 0;
  const a = Math.abs(n);
  if (a >= 1e8) return (n / 1e8).toFixed(2).replace(/\.?0+$/, "") + "억";
  if (a >= 1e4) return Math.round(n / 1e4).toLocaleString("ko-KR") + "만";
  return won(n);
};
export const pad = (n) => String(n).padStart(2, "0");
export const ymd = (d) =>
  d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
// 원본은 페이지를 열 때 한 번 정했습니다. 여기서는 부를 때마다 오늘 날짜를 줍니다(화면을 오래 켜 둬도 날짜가 맞게).
export const today = () => ymd(new Date());
export const parse = (s) => {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s, n) => {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const span = (a, b) =>
  !a || !b ? 0 : Math.round((parse(b) - parse(a)) / 864e5) + 1;
export const md = (s) => (s ? +s.slice(5, 7) + "." + +s.slice(8, 10) : "");
export const newId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const sum = (a, f) => a.reduce((s, x) => s + (+f(x) || 0), 0);
// 착공일 표시: 날짜가 없고 '미정'으로 표시했으면 '미정'
export const stTxt = (p, f) =>
  p.start ? (f ? f(p.start) : md(p.start)) : p.startTbd ? "미정" : "–";
