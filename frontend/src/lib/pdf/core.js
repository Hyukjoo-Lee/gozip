// PDF 공통 도구. 원본 interior-erp.html의 공정표·하자·견적서 PDF가 함께 쓰던 부분입니다.
// 한글 글꼴을 PDF에 넣는 대신 쪽을 캔버스에 큰 그림으로 그려 넣으므로 어떤 기기에서도 글자가 깨지지 않습니다.
// 1mm = 6px(약 150dpi)로 그립니다.
import { today } from "../util.js";
import logoUrl from "../../assets/logo.png";

// jsPDF는 PDF를 처음 만들 때만 불러옵니다(처음 화면을 빨리 열려고).
let jsPdfP = null;
export function loadJsPdf() {
  return (
    jsPdfP ||
    (jsPdfP = import("jspdf")
      .then((m) => m.jsPDF)
      .catch((e) => {
        jsPdfP = null;
        throw e;
      }))
  );
}
export async function fontsReady() {
  try {
    await Promise.all(
      ["400", "600", "700"].map((w) =>
        document.fonts.load(`${w} 16px "IBM Plex Sans KR"`),
      ),
    );
  } catch {
    /* 무시 */
  }
}
export const LOAD_FAIL =
  "PDF 도구를 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.";
export const MAKE_FAIL =
  "PDF를 만들다가 문제가 생겼습니다. 다시 시도해 주세요.";

// 원본 downloads.save 대신 브라우저 기본 다운로드
export function downloadFile(data, name, type = "application/pdf") {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const u = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = u;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 10000);
}
export const safeName = (s) => String(s || "").replace(/[\\/:*?"<>|]/g, "");
export const TODAY = () => today();
export const tick = () => new Promise((r) => setTimeout(r, 0));

// ===== 글자 =====
const PF =
  '"IBM Plex Sans KR","Malgun Gothic","Apple SD Gothic Neo",sans-serif';
export function pFont(ctx, w, mm, k) {
  ctx.font = `${w} ${Math.round(mm * k)}px ${PF}`;
}
// 칸보다 길면 뒤를 …로 줄입니다.
export function pText(ctx, t, x, y, maxW) {
  if (maxW && ctx.measureText(t).width > maxW) {
    while (t.length > 1 && ctx.measureText(t + "…").width > maxW)
      t = t.slice(0, -1);
    t += "…";
  }
  ctx.fillText(t, x, y);
}
export function wrapLines(ctx, t, maxW) {
  const out = [];
  String(t || "")
    .split("\n")
    .forEach((par) => {
      let line = "";
      for (const ch of par) {
        if (line && ctx.measureText(line + ch).width > maxW) {
          out.push(line);
          line = ch;
        } else line += ch;
      }
      out.push(line);
    });
  return out;
}
// 둥근 네모
export function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
export function loadImg(src) {
  return new Promise((ok) => {
    if (!src) return ok(null);
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = () => ok(null);
    im.src = src;
  });
}

// 인쇄용 공종 색(화면 색보다 진하게)
const PRINT_PAL = [
  "#2f6fb0",
  "#b5522b",
  "#3d8a4f",
  "#8a5cb8",
  "#b0801f",
  "#2a8a8a",
  "#c0477a",
  "#66762d",
  "#7a6450",
  "#4b5bd1",
];
export function tcolPrint(t, TR) {
  const i = TR.indexOf(t);
  if (i < 0) return "#8a8f89";
  if (i < 10) return PRINT_PAL[i];
  return `hsl(${Math.round((i * 137.508 + 20) % 360)},52%,42%)`;
}

// ===== 하자·견적서 PDF 양식(A4 세로) =====
export const DP = {
  acc: "#2f5d50",
  accSoft: "#dfe9e4",
  ink: "#1d221f",
  mut: "#646b65",
  faint: "#8a8f89",
  line: "#d6d9d1",
  card: "#f6f7f4",
  kind: {
    ok: ["#2e7d4f", "#dcefe2"],
    info: ["#33608f", "#dde7f2"],
    warn: ["#a86a12", "#f6e8cf"],
    bad: ["#b23a2e", "#f6dcd8"],
    mut: ["#646b65", "#eceee9"],
  },
};
export const dpKind = (s) =>
  s === "완료"
    ? "ok"
    : s === "접수"
      ? "info"
      : s === "방문예정" || s === "처리중"
        ? "warn"
        : s === "지연"
          ? "bad"
          : "mut";
export const DP_TOP = 40; // 머리 아래 내용 시작(mm)
// 회사 로고(GOZIP STUDIO). 원본은 claude.ai에 올린 로고 그림을 썼고, 새 화면은 왼쪽 메뉴와 같은 로고 파일을 씁니다.
export const loadLogo = () => loadImg(logoUrl);
export const dpDate = (d) => (d ? d.replace(/-/g, ".") : "–");

// 상태 배지. 그린 너비를 돌려줍니다. onDark면 흰 바탕 배지
export function dpBadge(ctx, t, x, cy, k, kind, onDark, mm) {
  mm = mm || 2.6;
  pFont(ctx, 700, mm, k);
  const [fg, bg] = DP.kind[kind] || DP.kind.mut;
  const w = ctx.measureText(t).width + mm * 1.5 * k,
    h = mm * 1.9 * k;
  rr(ctx, x, cy - h / 2, w, h, h / 2);
  ctx.fillStyle = onDark ? "#ffffff" : bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(t, x + mm * 0.75 * k, cy + 0.15 * k);
  return w;
}
export function dpHead(ctx, o, kicker, title, sub, badges) {
  const { W, H, m, k } = o;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = "left";
  let tx = m;
  const lh = 24 * k;
  if (o.logo) {
    const lw = (lh * o.logo.naturalWidth) / o.logo.naturalHeight;
    ctx.drawImage(o.logo, m - 1 * k, 5 * k, lw, lh);
    tx = m + lw + 4 * k;
    ctx.strokeStyle = DP.line;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tx - 1 * k, 9 * k);
    ctx.lineTo(tx - 1 * k, 26 * k);
    ctx.stroke();
    tx += 4 * k;
  }
  ctx.fillStyle = DP.acc;
  pFont(ctx, 700, 2.6, k);
  ctx.textBaseline = "alphabetic";
  ctx.fillText(kicker, tx, 13 * k);
  ctx.fillStyle = DP.faint;
  pFont(ctx, 400, 2.4, k);
  ctx.textAlign = "right";
  ctx.fillText(`출력 ${TODAY().replace(/-/g, ".")}`, W - m, 13 * k);
  ctx.textAlign = "left";
  let bw = 0;
  (badges || []).forEach(([t]) => {
    pFont(ctx, 700, 2.8, k);
    bw += ctx.measureText(t).width + 2.8 * 1.5 * k + 2 * k;
  });
  ctx.fillStyle = DP.ink;
  pFont(ctx, 700, 5.4, k);
  pText(ctx, title, tx, 21 * k, W - m - tx - bw - 3 * k);
  let bx = W - m - bw + 2 * k;
  (badges || []).forEach(([t, kd]) => {
    bx += dpBadge(ctx, t, bx, 19.2 * k, k, kd, false, 2.8) + 2 * k;
  });
  if (sub) {
    ctx.fillStyle = DP.mut;
    pFont(ctx, 400, 2.8, k);
    ctx.textBaseline = "alphabetic";
    pText(ctx, sub, tx, 27.5 * k, W - m - tx);
  }
  ctx.fillStyle = DP.acc;
  ctx.fillRect(m, 32 * k, W - 2 * m, 0.9 * k);
  ctx.fillStyle = DP.accSoft;
  ctx.fillRect(m, 32.9 * k, W - 2 * m, 0.6 * k);
  return DP_TOP * k;
}
export function dpFoot(ctx, o) {
  const { W, H, m, k } = o;
  const y = H - m + 1 * k;
  ctx.strokeStyle = DP.line;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(m, y - 4 * k);
  ctx.lineTo(W - m, y - 4 * k);
  ctx.stroke();
  ctx.fillStyle = DP.faint;
  pFont(ctx, 400, 2.3, k);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillText(
    "GOZIP STUDIO · Interior & Design  |  " + (o.foot || "하자 처리 내역"),
    m,
    y,
  );
  ctx.textAlign = "right";
  ctx.fillText(`${o.page} / ${o.total}`, W - m, y);
  ctx.textAlign = "left";
}
export function dpSection(ctx, label, x, y, k, extra) {
  ctx.fillStyle = DP.acc;
  rr(ctx, x, y - 3.2 * k, 1.1 * k, 4 * k, 0.5 * k);
  ctx.fill();
  ctx.fillStyle = DP.ink;
  pFont(ctx, 700, 3.2, k);
  ctx.textBaseline = "alphabetic";
  ctx.fillText(label, x + 2.8 * k, y);
  if (extra) {
    const w = ctx.measureText(label).width;
    ctx.fillStyle = DP.faint;
    pFont(ctx, 400, 2.7, k);
    ctx.fillText(extra, x + 2.8 * k + w + 2 * k, y);
  }
}
export function dpPhoto(ctx, im, x, y, w, h, k, cap) {
  ctx.save();
  rr(ctx, x, y, w, h, 2.2 * k);
  ctx.clip();
  ctx.fillStyle = "#eceee9";
  ctx.fillRect(x, y, w, h);
  if (im) {
    const r = Math.min(w / im.naturalWidth, h / im.naturalHeight),
      dw = im.naturalWidth * r,
      dh = im.naturalHeight * r;
    ctx.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = DP.faint;
    pFont(ctx, 400, 2.8, k);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("사진을 불러오지 못했습니다", x + w / 2, y + h / 2);
    ctx.textAlign = "left";
  }
  if (cap) {
    pFont(ctx, 700, 2.4, k);
    const tw = ctx.measureText(cap).width;
    rr(ctx, x + 2 * k, y + 2 * k, tw + 3.2 * k, 5 * k, 2.5 * k);
    ctx.fillStyle = "rgba(29,34,31,.68)";
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textBaseline = "middle";
    ctx.fillText(cap, x + 3.6 * k, y + 4.6 * k);
  }
  ctx.restore();
  ctx.strokeStyle = DP.line;
  ctx.lineWidth = 1.5;
  rr(ctx, x, y, w, h, 2.2 * k);
  ctx.stroke();
}
