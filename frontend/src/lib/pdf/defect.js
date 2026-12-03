// 하자 PDF. 원본 exportDefectPdf, dpInfo를 옮겼습니다.
// A4 세로. 여러 건이면 첫 쪽에 요약·목록, 그다음 하자마다 한 쪽씩(정보 카드 + 사진 크게). 사진이 많으면 다음 쪽으로 이어집니다.
import { getState, pName } from "../../api/store.js";
import { photoUrl } from "../../api/photos.js";
import { toast } from "../../components/toast.js";
import { defAge, defLate } from "../defect.js";
import { has } from "../perm.js";
import { won } from "../util.js";
import {
  dpBadge,
  dpDate,
  dpFoot,
  dpHead,
  dpKind,
  dpPhoto,
  dpSection,
  DP,
  DP_TOP,
  downloadFile,
  fontsReady,
  loadImg,
  loadJsPdf,
  loadLogo,
  LOAD_FAIL,
  MAKE_FAIL,
  pFont,
  pText,
  rr,
  safeName,
  tick,
  TODAY,
  wrapLines,
} from "./core.js";

// 한 건의 정보 부분을 그리고 사진이 시작할 y를 돌려줍니다.
function dpInfo(ctx, d, o, y) {
  const { W, m, k } = o,
    cols = 3,
    cw = (W - 2 * m) / cols,
    rh = 11.5 * k;
  const cost =
    has("money") && (d.charge || d.cost)
      ? `${d.charge || ""}${+d.cost ? ` · ${won(d.cost)}원` : ""}`
      : "";
  const pairs = [
    ["위치", d.location || "–"],
    ["공종", d.trade || "–"],
    ["처리 업체", d.team || "–"],
    ["접수일", dpDate(d.date)],
    ["접수자", d.reporter || "–"],
    ["연락처", d.phone || "–"],
    ["방문 예정일", dpDate(d.visitDate), defLate(d) ? "bad" : ""],
    ["처리 완료일", dpDate(d.doneDate), d.doneDate ? "ok" : ""],
    [
      "경과",
      d.status === "완료"
        ? `${defAge(d)}일 만에 처리`
        : `접수 후 ${defAge(d)}일째`,
    ],
    ...(cost ? [["비용 부담", cost]] : []),
  ];
  const rows = Math.ceil(pairs.length / cols),
    ch = rows * rh + 3 * k;
  rr(ctx, m, y, W - 2 * m, ch, 2.5 * k);
  ctx.fillStyle = DP.card;
  ctx.fill();
  ctx.strokeStyle = DP.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  pairs.forEach(([l, v, tone], i) => {
    const c = i % cols,
      r = Math.floor(i / cols),
      x = m + c * cw + 4 * k,
      yy = y + 1.5 * k + r * rh;
    if (c) {
      ctx.strokeStyle = "#e3e6df";
      ctx.beginPath();
      ctx.moveTo(m + c * cw, yy + 2.2 * k);
      ctx.lineTo(m + c * cw, yy + rh - 2.2 * k);
      ctx.stroke();
    }
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = DP.faint;
    pFont(ctx, 600, 2.4, k);
    ctx.fillText(l, x, yy + 4.6 * k);
    ctx.fillStyle = tone ? DP.kind[tone][0] : DP.ink;
    pFont(ctx, 600, 3.1, k);
    pText(ctx, v, x, yy + 9.2 * k, cw - 7 * k);
  });
  y += ch + 7 * k;
  const block = (label, text, maxLines, acc) => {
    if (!text) return;
    dpSection(ctx, label, m, y, k);
    y += 3 * k;
    pFont(ctx, 400, 3.1, k);
    let ls = wrapLines(ctx, text, W - 2 * m - 9 * k);
    if (ls.length > maxLines) {
      ls = ls.slice(0, maxLines);
      ls[maxLines - 1] += " …";
    }
    const bh = ls.length * 5.4 * k + 5 * k;
    rr(ctx, m, y, W - 2 * m, bh, 2.2 * k);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.strokeStyle = DP.line;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = acc;
    rr(ctx, m, y, 1.3 * k, bh, 0.6 * k);
    ctx.fill();
    ctx.fillStyle = DP.ink;
    pFont(ctx, 400, 3.1, k);
    ctx.textBaseline = "middle";
    ls.forEach((t, i) =>
      ctx.fillText(t, m + 5 * k, y + 2.5 * k + i * 5.4 * k + 2.7 * k),
    );
    y += bh + 7 * k;
  };
  block("하자 내용", d.content, 8, DP.kind.bad[0]);
  block("조치 내용 · 메모", d.memo, 6, DP.acc);
  return y;
}

let busy = false;
// list: 출력할 하자들(화면에 보이는 순서), scope: 목록 이름(예: '미처리')
export async function exportDefectPdf(list, scope) {
  const S = getState();
  list = (list || []).filter(Boolean);
  if (!list.length) {
    toast("출력할 하자가 없습니다.");
    return;
  }
  if (busy) return;
  busy = true;
  toast(`하자 ${list.length}건 PDF를 만드는 중…`);
  try {
    let jsPDF;
    try {
      jsPDF = await loadJsPdf();
    } catch {
      toast(LOAD_FAIL);
      return;
    }
    await fontsReady();
    const k = 6,
      W = 210 * k,
      H = 297 * k,
      m = 14 * k,
      footH = 9 * k,
      gap = 5 * k,
      capH = 7 * k,
      logo = await loadLogo(),
      base = { W, H, m, k, logo },
      top = DP_TOP * k;
    const bottom = H - m - footH;
    // 쪽 계획을 먼저 세운다(전체 쪽수를 알아야 쪽 번호를 찍을 수 있다)
    const plan = [],
      rowH = 10 * k,
      listTop = top + 30 * k;
    if (list.length > 1) {
      const first = Math.floor((bottom - listTop - rowH) / rowH),
        more = Math.floor((bottom - top - rowH) / rowH);
      let i = 0,
        pg = 0;
      while (i < list.length) {
        const per = pg ? more : first;
        plan.push({ type: "list", items: list.slice(i, i + per), from: i, pg });
        i += per;
        pg++;
      }
    }
    const probe = document.createElement("canvas");
    probe.width = W;
    probe.height = H;
    const pc = probe.getContext("2d");
    for (const d of list) {
      const n = (d.photos || []).length;
      const y0 = dpInfo(pc, d, base, top) + capH;
      if (n === 1) {
        const h = Math.min(135 * k, bottom - y0);
        if (h >= 70 * k) {
          plan.push({ type: "def", d, photos: [[0, "one", y0, h]] });
          continue;
        }
        plan.push({ type: "def", d, photos: [] });
        plan.push({
          type: "more",
          d,
          photos: [
            [0, "one", top + capH, Math.min(160 * k, bottom - top - capH)],
          ],
        });
        continue;
      }
      const cw = (W - 2 * m - gap) / 2,
        chh = cw * 0.75;
      let idx = 0,
        y = y0;
      const first = [];
      while (idx < n && y + chh <= bottom) {
        first.push([idx, "l", y, chh]);
        if (idx + 1 < n) first.push([idx + 1, "r", y, chh]);
        idx += 2;
        y += chh + gap;
      }
      plan.push({ type: "def", d, photos: first });
      while (idx < n) {
        const pg = [];
        y = top + capH;
        while (idx < n && y + chh <= bottom) {
          pg.push([idx, "l", y, chh]);
          if (idx + 1 < n) pg.push([idx + 1, "r", y, chh]);
          idx += 2;
          y += chh + gap;
        }
        plan.push({ type: "more", d, photos: pg });
      }
    }
    const total = plan.length;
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
    const imgCache = new Map();
    const img = async (p) => {
      if (!imgCache.has(p.id)) imgCache.set(p.id, await loadImg(photoUrl(p)));
      return imgCache.get(p.id);
    };
    const pids = [...new Set(list.map((d) => d.projectId))],
      oneSite = pids.length === 1 ? pName(S, pids[0]) : "";
    const nList = plan.filter((p) => p.type === "list").length;
    for (let i = 0; i < plan.length; i++) {
      const P = plan[i],
        o = { ...base, page: i + 1, total };
      if (P.type === "list") {
        const open = list.filter((d) => d.status !== "완료").length,
          late = list.filter(defLate).length;
        let y = dpHead(
          ctx,
          o,
          "하자 처리 내역",
          oneSite || `하자 목록${scope ? " · " + scope : ""}`,
          `${oneSite ? (scope ? scope + " · " : "") : ""}총 ${list.length}건${P.pg ? " · 목록 (이어서)" : ""}`,
        );
        if (!P.pg) {
          const cards = [
              ["전체", list.length, "ink"],
              ["미처리", open, "info"],
              ["방문일 지남", late, late ? "bad" : "mut"],
              ["처리 완료", list.length - open, "ok"],
            ],
            cw = (W - 2 * m - 3 * 4 * k) / 4;
          cards.forEach(([l, v, tone], j) => {
            const x = m + j * (cw + 4 * k);
            rr(ctx, x, y, cw, 20 * k, 2.5 * k);
            ctx.fillStyle = DP.card;
            ctx.fill();
            ctx.strokeStyle = DP.line;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = DP.faint;
            pFont(ctx, 600, 2.5, k);
            ctx.textBaseline = "alphabetic";
            ctx.fillText(l, x + 4 * k, y + 6.5 * k);
            ctx.fillStyle = tone === "ink" ? DP.ink : DP.kind[tone][0];
            pFont(ctx, 700, 7, k);
            ctx.fillText(String(v), x + 4 * k, y + 16 * k);
            const nw = ctx.measureText(String(v)).width;
            pFont(ctx, 400, 2.8, k);
            ctx.fillStyle = DP.mut;
            ctx.fillText("건", x + 4 * k + nw + 1.2 * k, y + 16 * k);
          });
          y += 30 * k;
        }
        const cols = [
          ["No", 9],
          ["접수일", 19],
          ...(oneSite ? [] : [["현장", 38]]),
          ["위치", 24],
          ["내용", oneSite ? 74 : 52],
          ["처리 업체", 22],
          ["상태", 0],
        ];
        const fixed = cols.reduce((a, c) => a + c[1], 0);
        cols[cols.length - 1][1] = (W - 2 * m) / k - fixed;
        rr(ctx, m, y, W - 2 * m, rowH, 2 * k);
        ctx.fillStyle = DP.accSoft;
        ctx.fill();
        let x = m;
        ctx.fillStyle = DP.acc;
        pFont(ctx, 700, 2.6, k);
        ctx.textBaseline = "middle";
        cols.forEach(([l, w]) => {
          ctx.fillText(l, x + 2 * k, y + rowH / 2);
          x += w * k;
        });
        y += rowH;
        P.items.forEach((d, j) => {
          x = m;
          const lt = defLate(d);
          const v = [
            String(P.from + j + 1),
            dpDate(d.date).slice(2),
            ...(oneSite ? [] : [pName(S, d.projectId)]),
            d.location || "–",
            String(d.content || "").replace(/\n/g, " "),
            d.team || "–",
          ];
          cols.forEach(([, w], c) => {
            if (c === cols.length - 1) {
              let bx = x + 2 * k;
              bx +=
                dpBadge(
                  ctx,
                  d.status || "–",
                  bx,
                  y + rowH / 2,
                  k,
                  dpKind(d.status),
                  false,
                  2.4,
                ) +
                1.2 * k;
              if (lt)
                dpBadge(ctx, "지연", bx, y + rowH / 2, k, "bad", false, 2.4);
              return;
            }
            ctx.fillStyle = c === 0 ? DP.faint : DP.ink;
            pFont(ctx, 400, 2.8, k);
            ctx.textBaseline = "middle";
            pText(ctx, v[c], x + 2 * k, y + rowH / 2, w * k - 4 * k);
            x += w * k;
          });
          ctx.strokeStyle = "#e6e8e3";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(m, y + rowH);
          ctx.lineTo(W - m, y + rowH);
          ctx.stroke();
          y += rowH;
        });
        if (i === nList - 1) {
          ctx.fillStyle = DP.faint;
          pFont(ctx, 400, 2.5, k);
          ctx.textBaseline = "alphabetic";
          ctx.fillText(
            "다음 쪽부터 하자마다 상세 내용과 사진이 이어집니다.",
            m,
            y + 7 * k,
          );
        }
      } else {
        const d = P.d,
          n = (d.photos || []).length,
          no = list.indexOf(d) + 1;
        const badges = [
          [d.status || "–", dpKind(d.status)],
          ...(defLate(d) ? [["방문일 지남", "bad"]] : []),
        ];
        let y = dpHead(
          ctx,
          o,
          `하자 처리 내역${list.length > 1 ? ` · ${no} / ${list.length}` : ""}`,
          pName(S, d.projectId),
          `${[d.location, d.trade].filter(Boolean).join(" · ") || "하자"} · 접수 ${dpDate(d.date)}${P.type === "more" ? " · 사진 이어서" : ""}`,
          badges,
        );
        if (P.type === "def") y = dpInfo(ctx, d, o, y);
        if (P.photos.length) {
          dpSection(
            ctx,
            "현장 사진",
            m,
            P.photos[0][2] - capH + 4.2 * k,
            k,
            `${n}장${P.type === "more" ? " · 이어서" : ""}`,
          );
        } else if (n) {
          dpSection(
            ctx,
            "현장 사진",
            m,
            y + 3 * k,
            k,
            `${n}장 · 다음 쪽에 이어집니다`,
          );
        }
        const cw = (W - 2 * m - gap) / 2;
        for (const [idx, pos, py, h] of P.photos) {
          const im = await img(d.photos[idx]);
          const x = pos === "r" ? m + cw + gap : m,
            w = pos === "one" ? W - 2 * m : cw;
          dpPhoto(ctx, im, x, py, w, h, k, `사진 ${idx + 1}`);
        }
      }
      dpFoot(ctx, o);
      if (i) pdf.addPage();
      pdf.addImage(
        cv.toDataURL("image/jpeg", 0.92),
        "JPEG",
        0,
        0,
        210,
        297,
        undefined,
        "FAST",
      );
      await tick();
    }
    const buf = pdf.output("arraybuffer");
    const name = `하자내역_${safeName(oneSite || scope || "전체")}_${TODAY()}.pdf`;
    downloadFile(buf, name);
    toast(`하자 PDF를 저장했습니다 (${total}쪽).`);
  } catch (e) {
    console.error(e);
    toast(MAKE_FAIL);
  } finally {
    busy = false;
  }
}
