// 화면 아래에 잠깐 뜨는 안내 문구. 원본 toast()와 같습니다.
export function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}
