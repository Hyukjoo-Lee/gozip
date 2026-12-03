// 견적서 PDF. 원본 exportEstimatePdf를 옮겼습니다.
// 1쪽 요약(현장 정보·합계·공종별 금액), 다음 쪽부터 공종별 상세 내역. 미리보기 창(pvOpen/pvFill)을 거쳐 저장합니다.
// 원본은 자동 견적에서 만든 견적(quoteId)이면 자동 견적 양식으로 만들었습니다. 자동 견적은 아직 옮기지 않아 지금은 모두 ERP 양식입니다.
import { byId, getState, getTrades } from "../../api/store.js";
import { toast } from "../../components/toast.js";
import { pvFail, pvFill, pvOpen } from "../../components/pdf.jsx";
import { estCalc } from "../calc.js";
import { estGroups, itemAmt } from "../estimate.js";
import { won } from "../util.js";
import {
  dpDate,
  dpFoot,
  dpHead,
  dpSection,
  DP,
  DP_TOP,
  fontsReady,
  loadJsPdf,
  loadLogo,
  LOAD_FAIL,
  MAKE_FAIL,
  pFont,
  pText,
  rr,
  safeName,
  tcolPrint,
  tick,
  TODAY,
} from "./core.js";

let busy = false;
export async function exportEstimatePdf(id) {
  const S = getState();
  const TR = getTrades(S);
  const e = byId(S, "estimates", id);
  if (!e) {
    toast("견적을 찾을 수 없습니다.");
    return;
  }
  const items = e.items || [];
  if (!items.length) {
    toast("견적 항목이 없습니다.");
    return;
  }
  if (busy) return;
  busy = true;
  pvOpen("견적서", "견적서를 만드는 중…");
  const PVP = [],
    pv = (x) => {
      const u = x.toDataURL("image/jpeg", 0.92);
      PVP.push(u);
      return u;
    };
  try {
    let jsPDF;
    try {
      jsPDF = await loadJsPdf();
    } catch {
      pvFail(LOAD_FAIL);
      return;
    }
    await fontsReady();
    const p = byId(S, "projects", e.projectId) || {},
      c = estCalc(e),
      G = estGroups(items, TR);
    const k = 6,
      W = 210 * k,
      H = 297 * k,
      m = 14 * k,
      footH = 9 * k,
      bottom = H - m - footH,
      top = DP_TOP * k,
      CW = W - 2 * m;
    const logo = await loadLogo(),
      base = { W, H, m, k, logo, foot: "견적서" };
    // 상세 쪽 나누기
    const rowH = 7.4 * k,
      grpH = 8.4 * k,
      headH = 8 * k,
      flat = [];
    let no = 0;
    G.forEach(([t, ns]) => {
      flat.push({
        g: t,
        n: ns.length,
        s: ns.reduce((a, n) => a + itemAmt(items[n]), 0),
      });
      ns.forEach((n) => flat.push({ i: items[n], no: ++no, t }));
    });
    const pages = [];
    let cur = [],
      y = top + headH,
      lastG = null;
    flat.forEach((r) => {
      const h = r.g ? grpH : rowH,
        need = r.g ? h + rowH : h;
      if (y + need > bottom) {
        pages.push(cur);
        cur = [];
        y = top + headH;
        if (!r.g && lastG) {
          cur.push({ ...lastG, cont: true });
          y += grpH;
        }
      }
      cur.push(r);
      y += h;
      if (r.g) lastG = r;
    });
    if (cur.length) pages.push(cur);
    const total = 1 + pages.length;
    const pdf = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
      compress: true,
    });
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext("2d");
    const T = (t, x, yy, o = {}) => {
      ctx.fillStyle = o.c || DP.ink;
      pFont(ctx, o.w || 400, o.s || 2.8, k);
      ctx.textBaseline = o.b || "middle";
      ctx.textAlign = o.a || "left";
      pText(ctx, String(t ?? ""), x, yy, o.max);
      ctx.textAlign = "left";
    };
    const hline = (yy, col, lw) => {
      ctx.strokeStyle = col || "#e6e8e3";
      ctx.lineWidth = lw || 1;
      ctx.beginPath();
      ctx.moveTo(m, yy);
      ctx.lineTo(W - m, yy);
      ctx.stroke();
    };
    const kind =
      e.status === "확정" ? "ok" : e.status === "제출" ? "info" : "mut";
    const period =
      p.start || p.end
        ? `${p.startTbd ? "착공 미정" : dpDate(p.start)} ~ ${p.end ? dpDate(p.end) : ""}`
        : "–";
    // ── 1쪽: 요약
    let o = { ...base, page: 1, total };
    y = dpHead(
      ctx,
      o,
      "견 적 서",
      p.name || "현장",
      `${e.title || "견적"} · 작성일 ${dpDate(e.date)}`,
      [[e.status || "작성중", kind]],
    );
    const bh = 40 * k,
      lw = CW * 0.56,
      rx = m + lw + 5 * k,
      rw = CW - lw - 5 * k;
    rr(ctx, m, y, lw, bh, 2.5 * k);
    ctx.fillStyle = DP.card;
    ctx.fill();
    ctx.strokeStyle = DP.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    [
      ["고객", p.client],
      ["연락처", p.phone],
      ["주소", p.address],
      ["면적", p.area ? p.area + "평" : ""],
      ["공사기간", period],
    ].forEach(([l, v], j) => {
      const yy = y + 5.5 * k + j * 7.2 * k;
      T(l, m + 4 * k, yy, { c: DP.faint, s: 2.5, w: 600 });
      T(v || "–", m + 20 * k, yy, { s: 2.9, max: lw - 24 * k });
    });
    rr(ctx, rx, y, rw, bh, 2.5 * k);
    ctx.fillStyle = DP.acc;
    ctx.fill();
    T(
      "견적 합계" + (e.vat ? " (부가세 포함)" : " (부가세 별도)"),
      rx + 5 * k,
      y + 8 * k,
      { c: "#dfe9e4", s: 2.7, w: 600 },
    );
    T("₩ " + won(c.total), rx + 5 * k, y + 19 * k, {
      c: "#fff",
      s: 7,
      w: 700,
      max: rw - 10 * k,
    });
    T(`공급가액 ${won(c.supply)}원`, rx + 5 * k, y + 29 * k, {
      c: "#dfe9e4",
      s: 2.5,
    });
    if (e.vat)
      T(`부가세 ${won(c.vat)}원`, rx + 5 * k, y + 34 * k, {
        c: "#dfe9e4",
        s: 2.5,
      });
    y += bh + 11 * k;
    dpSection(
      ctx,
      "공종별 금액",
      m,
      y,
      k,
      `${G.length}개 공종 · ${items.length}개 항목`,
    );
    y += 4 * k;
    const totH =
        (4 + (e.roundDown ? 1 : 0) + (e.vat ? 1 : 0)) * 6.4 * k + 6 * k,
      availS = bottom - y - totH - 10 * k;
    const sH = Math.max(5 * k, Math.min(7.6 * k, availS / (G.length + 1)));
    rr(ctx, m, y, CW, sH, 2 * k);
    ctx.fillStyle = DP.accSoft;
    ctx.fill();
    const cx = [m + 3 * k, m + 60 * k, m + 78 * k, W - m - 3 * k];
    T("공종", cx[0], y + sH / 2, { c: DP.acc, w: 700, s: 2.6 });
    T("항목", cx[1], y + sH / 2, { c: DP.acc, w: 700, s: 2.6 });
    T("비율", cx[2], y + sH / 2, { c: DP.acc, w: 700, s: 2.6 });
    T("금액(원)", cx[3], y + sH / 2, { c: DP.acc, w: 700, s: 2.6, a: "right" });
    y += sH;
    const base1 = c.sub || 1,
      fs = Math.min(2.9, (sH / k) * 0.42);
    G.forEach(([t, ns]) => {
      const s = ns.reduce((a, n) => a + itemAmt(items[n]), 0),
        pc = s / base1;
      const cy = y + sH / 2;
      ctx.fillStyle = tcolPrint(t, TR);
      rr(ctx, cx[0], cy - 1.3 * k, 2.6 * k, 2.6 * k, 0.6 * k);
      ctx.fill();
      T(t, cx[0] + 4.5 * k, cy, { w: 600, s: fs, max: 50 * k });
      T(ns.length, cx[1], cy, { c: DP.mut, s: fs });
      const bw = 58 * k;
      rr(ctx, cx[2], cy - 1.2 * k, bw, 2.4 * k, 1.2 * k);
      ctx.fillStyle = "#eceee9";
      ctx.fill();
      if (pc > 0) {
        rr(
          ctx,
          cx[2],
          cy - 1.2 * k,
          Math.max(1.2 * k, bw * Math.min(1, pc)),
          2.4 * k,
          1.2 * k,
        );
        ctx.fillStyle = tcolPrint(t, TR);
        ctx.fill();
      }
      T((pc * 100).toFixed(1) + "%", cx[2] + bw + 3 * k, cy, {
        c: DP.mut,
        s: fs * 0.9,
      });
      T(won(s), cx[3], cy, { s: fs, w: 600, a: "right" });
      hline(y + sH);
      y += sH;
    });
    y += 6 * k;
    const tl = [
      ["직접공사비", c.sub],
      [`이윤·관리비 ${e.marginRate || 0}%`, c.margin],
      ...(e.roundDown ? [["단수 정리", c.adj]] : []),
      ["공급가액", c.supply],
      ...(e.vat ? [["부가세 10%", c.vat]] : []),
    ];
    const tx = m + CW * 0.48;
    tl.forEach(([l, v]) => {
      T(l, tx, y + 3.2 * k, { c: DP.mut, s: 2.8 });
      T(won(v), W - m - 3 * k, y + 3.2 * k, { s: 2.9, a: "right" });
      y += 6.4 * k;
    });
    ctx.fillStyle = DP.acc;
    ctx.fillRect(tx, y + 0.5 * k, W - m - tx, 0.6 * k);
    y += 2 * k;
    T("합계", tx, y + 4 * k, { w: 700, s: 3.4 });
    T("₩ " + won(c.total), W - m - 3 * k, y + 4 * k, {
      w: 700,
      s: 3.8,
      a: "right",
      c: DP.acc,
    });
    T("상세 내역은 다음 쪽부터 이어집니다.", m, y + 4 * k, {
      c: DP.faint,
      s: 2.4,
    });
    dpFoot(ctx, o);
    pdf.addImage(pv(cv), "JPEG", 0, 0, 210, 297, undefined, "FAST");
    // ── 상세 쪽
    const cols = [
      ["No", 9, "l"],
      ["품명", 52, "l"],
      ["규격·사양", 38, "l"],
      ["단위", 12, "l"],
      ["수량", 15, "r"],
      ["단가", 25, "r"],
      ["금액", 0, "r"],
    ];
    cols[6][1] = CW / k - cols.reduce((a, x) => a + x[1], 0);
    for (let pi = 0; pi < pages.length; pi++) {
      await tick();
      o = { ...base, page: pi + 2, total };
      y = dpHead(
        ctx,
        o,
        "견적 상세 내역",
        p.name || "현장",
        `${e.title || "견적"} · 공종 ${G.length}개 · 항목 ${items.length}개`,
      );
      rr(ctx, m, y, CW, headH, 2 * k);
      ctx.fillStyle = DP.accSoft;
      ctx.fill();
      let x = m;
      cols.forEach(([l, w, al]) => {
        T(l, al === "r" ? x + w * k - 2 * k : x + 2 * k, y + headH / 2, {
          c: DP.acc,
          w: 700,
          s: 2.6,
          a: al === "r" ? "right" : "left",
        });
        x += w * k;
      });
      y += headH;
      for (const r of pages[pi]) {
        if (r.g) {
          ctx.fillStyle = "#f3f4f0";
          ctx.fillRect(m, y, CW, grpH);
          ctx.fillStyle = tcolPrint(r.g, TR);
          ctx.fillRect(m, y, 1.2 * k, grpH);
          T(r.g + (r.cont ? " (이어서)" : ""), m + 4 * k, y + grpH / 2, {
            w: 700,
            s: 3,
          });
          T(
            `${r.n}항목`,
            m +
              4 * k +
              ctx.measureText(r.g + (r.cont ? " (이어서)" : "")).width +
              3 * k,
            y + grpH / 2,
            { c: DP.faint, s: 2.5 },
          );
          T("소계 " + won(r.s), W - m - 2 * k, y + grpH / 2, {
            w: 700,
            s: 2.9,
            a: "right",
          });
          y += grpH;
          continue;
        }
        const i = r.i,
          v = [
            r.no,
            i.name || "(품명 없음)",
            i.spec || "",
            i.unit || "",
            String(+i.qty || 0),
            won(i.price),
            won(itemAmt(i)),
          ];
        x = m;
        cols.forEach(([, w, al], j) => {
          T(v[j], al === "r" ? x + w * k - 2 * k : x + 2 * k, y + rowH / 2, {
            c: j === 0 || j === 2 || j === 3 ? DP.mut : DP.ink,
            s: j === 0 ? 2.4 : 2.7,
            w: j === 6 ? 600 : 400,
            a: al === "r" ? "right" : "left",
            max: w * k - 4 * k,
          });
          x += w * k;
        });
        hline(y + rowH);
        y += rowH;
      }
      if (pi === pages.length - 1 && y + 12 * k <= bottom) {
        y += 3 * k;
        ctx.fillStyle = DP.acc;
        ctx.fillRect(m, y, CW, 0.6 * k);
        y += 2 * k;
        T(
          `공급가액 ${won(c.supply)}${e.vat ? ` + 부가세 ${won(c.vat)}` : ""}`,
          m + 2 * k,
          y + 4 * k,
          { c: DP.mut, s: 2.7 },
        );
        T("합계 ₩ " + won(c.total), W - m - 2 * k, y + 4 * k, {
          w: 700,
          s: 3.4,
          a: "right",
          c: DP.acc,
        });
      }
      dpFoot(ctx, o);
      pdf.addPage();
      pdf.addImage(pv(cv), "JPEG", 0, 0, 210, 297, undefined, "FAST");
    }
    const buf = pdf.output("arraybuffer");
    const name = `견적서_${safeName(p.name || "현장")}_${safeName(e.title || "")}_${TODAY()}.pdf`;
    pvFill({
      pages: PVP,
      data: buf,
      file: name,
      info: `A4 ${total}쪽 · 합계 ${won(c.total)}원${e.vat ? " (부가세 포함)" : ""}`,
    });
  } catch (x) {
    console.error(x);
    pvFail(MAKE_FAIL);
  } finally {
    busy = false;
  }
}
