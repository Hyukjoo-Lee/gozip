// 공정표 PDF. 원본 scheduleModel, drawGanttPage, agendaPages, exportSchedulePdf를 옮겼습니다.
// 화면의 공정표와 같은 조건(현장·기간·묶기·정렬·표시 순서)으로 인쇄용 쪽을 그립니다.
import { byId, pName } from "../../api/store.js";
import { addDays, md, parse, span } from "../util.js";
import { dayKind, holName, mondayOf, SITE_PAL } from "../schedule.js";
import { tradeIdx } from "../trade.js";
import {
  fontsReady,
  loadJsPdf,
  LOAD_FAIL,
  MAKE_FAIL,
  pFont,
  pText,
  safeName,
  tcolPrint,
  tick,
  TODAY,
} from "./core.js";

const txtMm = (t) =>
  [...t].reduce((a, c) => a + (/[ㄱ-힣]/.test(c) ? 2.5 : 1.4), 0); // 막대 글자(2.5mm)의 대략 너비

// pr: 공정 일정 화면 설정 { schProj, schLabel, schGroup, schSort, schWeeks, weekOffset }
export function scheduleModel(S, TR, pr, dayMm = 8) {
  const TD = TODAY();
  let pid = pr.schProj || "";
  const P = pid ? byId(S, "projects", pid) : null;
  if (!P) pid = "";
  const teamFirst = pr.schLabel === "team",
    grouped = pr.schGroup !== "item";
  const ti = (t) => tradeIdx(t, TR);
  const cmp =
    {
      date: (a, b) =>
        a.start.localeCompare(b.start) || ti(a.trade) - ti(b.trade),
      trade: (a, b) =>
        ti(a.trade) - ti(b.trade) || a.start.localeCompare(b.start),
      team: (a, b) =>
        (a.team || "￿").localeCompare(b.team || "￿", "ko") ||
        a.start.localeCompare(b.start),
      manual: (a, b) =>
        (typeof a.order === "number" ? a.order : 1e9) -
          (typeof b.order === "number" ? b.order : 1e9) ||
        a.start.localeCompare(b.start),
    }[pr.schSort] || ((a, b) => a.start.localeCompare(b.start));
  let start, end, items;
  if (pid) {
    items = S.schedules.filter((s) => s.projectId === pid && s.start && s.end);
    const ds = [P.start, ...items.map((s) => s.start)].filter(Boolean).sort(),
      de = [P.end, ...items.map((s) => s.end)].filter(Boolean).sort();
    start = mondayOf(ds[0] || TD);
    end = addDays(mondayOf(de[de.length - 1] || addDays(start, 27)), 6);
  } else {
    const W = pr.schWeeks || 4;
    start = addDays(mondayOf(TD), (pr.weekOffset || 0) * 7);
    end = addDays(start, W * 7 - 1);
    items = S.schedules.filter(
      (s) => s.start && s.end && s.start <= end && s.end >= start,
    );
  }
  const N = span(start, end),
    days = [...Array(N)].map((_, i) => addDays(start, i));
  const clip = (a, b) => {
    const s = a < start ? start : a,
      e = b > end ? end : b;
    return {
      i0: span(start, s) - 1,
      i1: span(start, e) - 1,
      cutL: a < start,
      cutR: b > end,
    };
  };
  const pids = pid
    ? [pid]
    : [...new Set(items.map((s) => s.projectId))].sort((a, b) =>
        (byId(S, "projects", a)?.start || "").localeCompare(
          byId(S, "projects", b)?.start || "",
        ),
      );
  const rows = [];
  pids.forEach((id) => {
    const p = byId(S, "projects", id);
    const its = items.filter((s) => s.projectId === id).sort(cmp);
    const pc = pid ? null : SITE_PAL[pids.indexOf(id) % SITE_PAL.length];
    if (!pid && p)
      rows.push({
        type: "proj",
        color: pc,
        label: p.name,
        span:
          p.start && p.end && p.start <= end && p.end >= start
            ? clip(p.start, p.end)
            : null,
        lanes: 1,
        bars: [],
      });
    if (grouped) {
      const byT = new Map();
      its.forEach((s) => {
        if (!byT.has(s.trade)) byT.set(s.trade, []);
        byT.get(s.trade).push(s);
      });
      const first = (a) =>
        a.reduce((m, s) => (s.start < m ? s.start : m), "9999");
      [...byT.entries()]
        .sort(
          pr.schSort === "date"
            ? (a, b) =>
                first(a[1]).localeCompare(first(b[1])) || ti(a[0]) - ti(b[0])
            : (a, b) => ti(a[0]) - ti(b[0]),
        )
        .forEach(([t, arr]) => {
          arr.sort((a, b) => a.start.localeCompare(b.start));
          const ends = [];
          const teams = [...new Set(arr.map((s) => s.team).filter(Boolean))];
          const bars = arr.map((s) => {
            const text = `${s.team && teams.length > 1 ? s.team + " · " : ""}${s.memo || s.trade}${s.start !== s.end ? ` (${span(s.start, s.end)}일)` : ""}`;
            // 글자가 다음 막대에 가려지지 않게: 글자 길이만큼의 날이 지나야 같은 줄에 다음 막대를 놓는다
            const need = Math.ceil((txtMm(text) + 4) / dayMm),
              free = [addDays(s.end, 1), addDays(s.start, need)].sort()[1];
            let k = ends.findIndex((e) => e <= s.start);
            if (k < 0) {
              k = ends.length;
              ends.push(free);
            } else ends[k] = free;
            return { ...clip(s.start, s.end), lane: k, s, text };
          });
          // 같은 칸 다음 막대 시작까지 남은 칸 수(i)
          bars.forEach((b) => {
            const nx = bars
              .filter(
                (o) => o !== b && o.lane === b.lane && o.s.start > b.s.end,
              )
              .sort((x, y) => x.s.start.localeCompare(y.s.start))[0];
            b.nextI = nx ? nx.i0 : null;
          });
          rows.push({
            type: "grp",
            label: teamFirst ? teams.join(", ") || "업체 미정" : t,
            sub: teamFirst
              ? `${t} · ${arr.length}건`
              : [teams.join(", "), arr.length > 1 ? `${arr.length}건` : ""]
                  .filter(Boolean)
                  .join(" · "),
            color: pc || tcolPrint(t, TR),
            lanes: Math.max(1, ends.length),
            bars,
          });
        });
    } else
      its.forEach((s) =>
        rows.push({
          type: "item",
          label: teamFirst ? s.team || "업체 미정" : s.trade,
          sub: teamFirst ? s.trade : s.team || "",
          color: pc || tcolPrint(s.trade, TR),
          lanes: 1,
          bars: [
            {
              ...clip(s.start, s.end),
              lane: 0,
              text: `${s.memo || s.trade}${s.start !== s.end ? ` (${span(s.start, s.end)}일)` : ""}`,
            },
          ],
        }),
      );
  });
  const usedTrades = [...new Set(items.map((s) => s.trade))].sort(
    (a, b) => ti(a) - ti(b),
  );
  return {
    pid,
    P,
    start,
    end,
    N,
    days,
    rows,
    usedTrades,
    count: items.length,
    sites: pid
      ? []
      : pids.map((x, i) => {
          const n = pName(S, x) || "";
          return [
            n.length > 12 ? n.slice(0, 12) + "…" : n,
            SITE_PAL[i % SITE_PAL.length],
          ];
        }),
  };
}

function drawTitle(ctx, M, o, sub) {
  const { W, m, k, TR } = o;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, o.W, o.H);
  ctx.fillStyle = "#1d221f";
  ctx.textBaseline = "alphabetic";
  pFont(ctx, 700, 5.2, k);
  ctx.fillText(M.P ? `${M.P.name} 공정표` : "전체 현장 공정표", m, m + 5.5 * k);
  pFont(ctx, 400, 2.8, k);
  ctx.fillStyle = "#646b65";
  ctx.fillText(sub, m, m + 10.5 * k);
  ctx.textAlign = "right";
  ctx.fillText(
    `출력 ${TODAY().replace(/-/g, ".")}${M.P && M.P.address ? " · " + M.P.address : ""}`,
    W - m,
    m + 5 * k,
  );
  // 범례
  let x = W - m;
  const y = m + 10.5 * k;
  pFont(ctx, 400, 2.5, k);
  const items = [
    ...(M.P
      ? M.usedTrades.map((t) => [t, tcolPrint(t, TR)])
      : M.sites
    ).reverse(),
    ["일·공휴일", "#f6dcd8"],
    ["토", "#dde7f2"],
  ];
  items.forEach(([t, c]) => {
    const tw = ctx.measureText(t).width;
    ctx.fillStyle = "#46504a";
    ctx.fillText(t, x, y);
    x -= tw + 1.2 * k;
    ctx.fillStyle = c;
    ctx.fillRect(x - 2.6 * k, y - 2.4 * k, 2.6 * k, 2.6 * k);
    x -= 2.6 * k + 2.6 * k;
  });
  ctx.textAlign = "left";
}

function drawGanttPage(ctx, M, [d0, d1], rows, o) {
  const { S, W, m, k, labW, titleH, headH, laneH, projH } = o;
  const TD = TODAY();
  const n = d1 - d0;
  const dw = (W - 2 * m - labW) / n;
  const x0 = m + labW,
    y0 = m + titleH;
  const DOW = "일월화수목금토";
  const days = M.days.slice(d0, d1);
  drawTitle(
    ctx,
    M,
    o,
    `${md(days[0])} ~ ${md(days[n - 1])} · ${n}일 · 공정 ${M.count}건`,
  );
  const kind = (d) => dayKind(S, d);
  const bodyTop = y0 + headH;
  const bodyBot =
    bodyTop +
    rows.reduce((a, r) => a + (r.type === "proj" ? projH : r.lanes * laneH), 0); // 바탕색·세로줄은 표 끝까지만
  // 주말·공휴일 바탕
  days.forEach((d, i) => {
    const kd = kind(d);
    if (kd) {
      ctx.fillStyle = kd === "sat" ? "#e6eef8" : "#fbe4e1";
      ctx.fillRect(x0 + i * dw, y0, dw, bodyBot - y0);
    }
  });
  // 머리줄: 월
  ctx.fillStyle = "#1d221f";
  pFont(ctx, 700, 3, k);
  ctx.textBaseline = "middle";
  let i = 0;
  while (i < n) {
    const mo = days[i].slice(0, 7);
    let j = i;
    while (j < n && days[j].slice(0, 7) === mo) j++;
    if (j - i >= 3 || i === 0)
      ctx.fillText(`${+mo.slice(5)}월`, x0 + i * dw + 1 * k, y0 + 2.6 * k);
    i = j;
  }
  // 머리줄: 날짜·요일
  days.forEach((d, i) => {
    const kd = kind(d),
      cx = x0 + i * dw + dw / 2;
    if (d === TD) {
      ctx.fillStyle = "#2f5d50";
      ctx.fillRect(
        x0 + i * dw + 0.3 * k,
        y0 + 5 * k,
        dw - 0.6 * k,
        headH - 5.3 * k,
      );
    }
    ctx.fillStyle =
      d === TD
        ? "#ffffff"
        : kd === "sat"
          ? "#33608f"
          : kd
            ? "#b23a2e"
            : "#1d221f";
    ctx.textAlign = "center";
    pFont(ctx, 600, Math.min(3, (dw / k) * 0.55), k);
    ctx.fillText(String(+d.slice(8)), cx, y0 + 7.3 * k);
    pFont(ctx, 400, Math.min(2.3, (dw / k) * 0.45), k);
    ctx.fillText(
      holName(S, d) ? "휴" : DOW[parse(d).getDay()],
      cx,
      y0 + 10.3 * k,
    );
  });
  ctx.textAlign = "left";
  // 세로줄
  days.forEach((d, i) => {
    ctx.strokeStyle = parse(d).getDay() === 1 ? "#9aa098" : "#e2e5df";
    ctx.lineWidth = parse(d).getDay() === 1 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x0 + i * dw, y0 + 4.5 * k);
    ctx.lineTo(x0 + i * dw, bodyBot);
    ctx.stroke();
  });
  ctx.strokeStyle = "#1d221f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(m, bodyTop);
  ctx.lineTo(W - m, bodyTop);
  ctx.stroke();
  // 줄
  let y = bodyTop;
  rows.forEach((r) => {
    const rh = r.type === "proj" ? projH : r.lanes * laneH;
    if (r.type === "proj") {
      ctx.fillStyle = "#eef0ec";
      ctx.fillRect(m, y, W - 2 * m, rh);
      if (r.color) {
        ctx.fillStyle = r.color;
        ctx.fillRect(m, y, 0.9 * k, rh);
      }
      ctx.fillStyle = "#1d221f";
      pFont(ctx, 700, 3, k);
      ctx.textBaseline = "middle";
      pText(ctx, r.label, m + 1.5 * k, y + rh / 2, labW - 3 * k);
      if (r.span && r.span.i1 >= d0 && r.span.i0 < d1) {
        const a = Math.max(r.span.i0, d0) - d0,
          b = Math.min(r.span.i1, d1 - 1) - d0;
        ctx.fillStyle = r.color || "#9aa098";
        ctx.fillRect(
          x0 + a * dw + 1,
          y + rh / 2 - 0.7 * k,
          (b - a + 1) * dw - 2,
          1.4 * k,
        );
      }
    } else {
      const cy = y + rh / 2;
      ctx.fillStyle = r.color;
      ctx.fillRect(
        m + 1.2 * k,
        (r.sub ? cy - 1.25 * k : cy) - 1.2 * k,
        2.4 * k,
        2.4 * k,
      );
      ctx.fillStyle = "#1d221f";
      pFont(ctx, 700, 2.9, k);
      ctx.textBaseline = "middle";
      pFont(ctx, 700, r.sub ? 2.7 : 2.9, k);
      const ly = r.sub ? cy - 1.25 * k : cy;
      pText(ctx, r.label, m + 5 * k, ly, labW - 6.5 * k);
      if (r.sub) {
        ctx.fillStyle = "#646b65";
        pFont(ctx, 400, 2.1, k);
        pText(ctx, r.sub, m + 5 * k, cy + 1.55 * k, labW - 6.5 * k);
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y, W - m - x0, rh);
      ctx.clip();
      r.bars.forEach((b) => {
        if (b.i1 < d0 || b.i0 >= d1) return;
        const a = Math.max(b.i0, d0) - d0,
          e = Math.min(b.i1, d1 - 1) - d0;
        const bx = x0 + a * dw + 1.5,
          bw = (e - a + 1) * dw - 3,
          by = y + b.lane * laneH + 0.9 * k,
          bh = laneH - 1.8 * k;
        ctx.globalAlpha = 0.2;
        ctx.fillStyle = r.color;
        ctx.fillRect(bx, by, bw, bh);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = r.color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, by, bw, bh);
        ctx.fillStyle = r.color;
        ctx.fillRect(bx, by, 1.1 * k, bh);
        const contL = b.i0 < d0 || (b.cutL && b.i0 === d0),
          contR = b.i1 >= d1 || (b.cutR && b.i1 === d1 - 1);
        const t = (contL ? "‹ " : "") + b.text + (contR ? " ›" : "");
        pFont(ctx, 500, 2.5, k);
        ctx.textBaseline = "middle";
        let tt = t;
        {
          // 다음 막대나 쪽 끝에서 글자를 줄인다
          const maxW =
            ((b.nextI != null && b.nextI >= d0 && b.nextI < d1
              ? b.nextI - d0
              : n) -
              a) *
              dw -
            3 * k;
          if (ctx.measureText(tt).width > maxW) {
            while (tt.length > 1 && ctx.measureText(tt + "…").width > maxW)
              tt = tt.slice(0, -1);
            tt += "…";
          }
        }
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 5;
        ctx.strokeText(tt, bx + 2 * k, by + bh / 2);
        ctx.fillStyle = "#1d221f";
        ctx.fillText(tt, bx + 2 * k, by + bh / 2);
      });
      ctx.restore();
    }
    y += rh;
    ctx.strokeStyle = "#d6d9d1";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(m, y);
    ctx.lineTo(W - m, y);
    ctx.stroke();
  });
  // 오늘 선
  const ti = days.indexOf(TD);
  if (ti >= 0) {
    ctx.strokeStyle = "#2f5d50";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0 + ti * dw + dw / 2, bodyTop);
    ctx.lineTo(x0 + ti * dw + dw / 2, y);
    ctx.stroke();
  }
  // 테두리·이름칸 구분선
  ctx.strokeStyle = "#1d221f";
  ctx.lineWidth = 2;
  ctx.strokeRect(m, y0, W - 2 * m, y - y0);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x0, y);
  ctx.stroke();
  drawFoot(ctx, o);
}
function drawFoot(ctx, o) {
  const { W, H, m, k } = o;
  ctx.fillStyle = "#8a8f89";
  pFont(ctx, 400, 2.3, k);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillText("현장장부 ERP · 공정표", m, H - m);
  ctx.textAlign = "right";
  ctx.fillText(`${o.page} / ${o.total}`, W - m, H - m);
  ctx.textAlign = "left";
}
// 날짜별 작업 목록 쪽(2단)
function agendaPages(S, TR, M, W, H, m, k) {
  const items = S.schedules.filter(
    (s) =>
      (!M.pid || s.projectId === M.pid) &&
      s.start &&
      s.end &&
      s.start <= M.end &&
      s.end >= M.start,
  );
  const ti = (t) => tradeIdx(t, TR);
  const days = M.days
    .map((d) => ({
      d,
      its: items
        .filter((s) => s.start <= d && s.end >= d)
        .sort((a, b) => ti(a.trade) - ti(b.trade)),
    }))
    .filter((x) => x.its.length);
  const lineH = 5 * k,
    colH = H - 2 * m - 17 * k - 6 * k,
    perCol = Math.floor(colH / lineH);
  const pages = [];
  let cols = [[]],
    used = 0;
  days.forEach((x) => {
    const need = 1 + x.its.length;
    if (used + need > perCol && cols[cols.length - 1].length) {
      if (cols.length === 2) {
        pages.push(cols);
        cols = [[]];
      } else cols.push([]);
      used = 0;
    }
    cols[cols.length - 1].push(x);
    used += need;
  });
  if (cols[0].length) pages.push(cols);
  return pages;
}
function drawAgendaPage(ctx, M, cols, o) {
  const { S, TR, W, m, k } = o;
  const TD = TODAY();
  drawTitle(ctx, M, o, "날짜별 작업 목록");
  const lineH = 5 * k,
    colW = (W - 2 * m - 8 * k) / 2,
    DOW = "일월화수목금토";
  cols.forEach((col, ci) => {
    let x = m + ci * (colW + 8 * k),
      y = m + 19 * k;
    col.forEach(({ d, its }) => {
      const kd = dayKind(S, d);
      ctx.fillStyle = kd === "sat" ? "#e6eef8" : kd ? "#fbe4e1" : "#eef0ec";
      ctx.fillRect(x, y, colW, lineH - 0.6 * k);
      ctx.fillStyle = kd === "sat" ? "#33608f" : kd ? "#b23a2e" : "#1d221f";
      pFont(ctx, 700, 2.8, k);
      ctx.textBaseline = "middle";
      ctx.fillText(
        `${md(d)} (${DOW[parse(d).getDay()]})${holName(S, d) ? " " + holName(S, d) : ""}${d === TD ? "  · 오늘" : ""}`,
        x + 1.5 * k,
        y + lineH / 2 - 0.3 * k,
      );
      y += lineH;
      its.forEach((s) => {
        ctx.fillStyle = tcolPrint(s.trade, TR);
        ctx.fillRect(x + 1.5 * k, y + lineH / 2 - 1.2 * k, 2.4 * k, 2.4 * k);
        ctx.fillStyle = "#1d221f";
        pFont(ctx, 600, 2.6, k);
        const head = `${s.trade}${s.team ? " · " + s.team : ""}`;
        ctx.fillText(head, x + 5.5 * k, y + lineH / 2);
        const hw = ctx.measureText(head).width;
        ctx.fillStyle = "#46504a";
        pFont(ctx, 400, 2.5, k);
        pText(
          ctx,
          `${!M.pid ? pName(S, s.projectId) + " · " : ""}${s.memo || ""}${s.start !== s.end ? ` (${span(s.start, d)}/${span(s.start, s.end)}일차)` : ""}`,
          x + 5.5 * k + hw + 2 * k,
          y + lineH / 2,
          colW - hw - 9 * k,
        );
        y += lineH;
      });
    });
  });
  drawFoot(ctx, o);
}

// 공정표 PDF 만들기. opt: { paper:'A4'|'A3', list:bool, minDw:mm }. say(t)로 진행 상황을 알립니다.
// 성공하면 { pages(미리보기 그림), data, file, info }를, 실패하면 null을 돌려줍니다(이유는 say로 알림).
export async function buildSchedulePdf(S, TR, pr, opt, say) {
  try {
    let M = scheduleModel(S, TR, pr);
    if (!M.rows.length) {
      say("출력할 공정이 없습니다.");
      return null;
    }
    say("PDF를 만드는 중…");
    let jsPDF;
    try {
      jsPDF = await loadJsPdf();
    } catch {
      say(LOAD_FAIL);
      return null;
    }
    await fontsReady();
    const A3 = opt.paper === "A3",
      Wmm = A3 ? 420 : 297,
      Hmm = A3 ? 297 : 210,
      k = 6; // 1mm = 6px (약 150dpi)
    const W = Wmm * k,
      H = Hmm * k,
      m = 10 * k,
      labW = (A3 ? 62 : 48) * k,
      titleH = 17 * k,
      headH = 12 * k,
      footH = 6 * k,
      projH = 6 * k;
    let laneH = 6.6 * k;
    const minDw = +opt.minDw || 5.5;
    // 쪽이 나뉘면 주 단위로, 쪽마다 비슷한 날 수가 되게 끊는다
    const availW = W - 2 * m - labW,
      fit = Math.floor(availW / (minDw * k)),
      maxPer = Math.max(7, Math.floor(fit / 7) * 7),
      nPg = Math.ceil(M.N / maxPer),
      perPage = M.N <= fit ? M.N : Math.ceil(Math.ceil(M.N / 7) / nPg) * 7;
    M = scheduleModel(S, TR, pr, availW / perPage / k); // 실제 날짜 칸 너비로 막대 줄을 다시 나눈다
    const chunks = [];
    for (let i = 0; i < M.N; i += perPage)
      chunks.push([i, Math.min(M.N, i + perPage)]);
    const bodyH = H - 2 * m - titleH - headH - footH;
    {
      // 한 쪽에 다 들어가면 줄을 넓혀 빈 공간을 줄인다
      const L = M.rows.reduce(
          (a, r) => a + (r.type === "proj" ? 0 : r.lanes),
          0,
        ),
        P = M.rows.filter((r) => r.type === "proj").length;
      if (L && P * projH + L * laneH <= bodyH)
        laneH = Math.min(8 * k, (bodyH - P * projH) / L);
    }
    const rowH = (r) => (r.type === "proj" ? projH : r.lanes * laneH);
    const rowPages = [];
    let cur = [],
      h = 0;
    M.rows.forEach((r) => {
      const rh = rowH(r);
      if (h + rh > bodyH && cur.length) {
        rowPages.push(cur);
        cur = [];
        h = 0;
      }
      cur.push(r);
      h += rh;
    });
    if (cur.length) rowPages.push(cur);
    const pages = [];
    chunks.forEach((c) => rowPages.forEach((rp) => pages.push({ c, rp })));
    const listPages = opt.list ? agendaPages(S, TR, M, W, H, m, k) : [];
    const total = pages.length + listPages.length;
    const pdf = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: A3 ? "a3" : "a4",
      compress: true,
    });
    const PVS = [];
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext("2d");
    const base = {
      S,
      TR,
      W,
      H,
      m,
      k,
      labW,
      titleH,
      headH,
      footH,
      laneH,
      projH,
      total,
    };
    for (let i = 0; i < pages.length; i++) {
      say(`${i + 1} / ${total}쪽 그리는 중…`);
      drawGanttPage(ctx, M, pages[i].c, pages[i].rp, { ...base, page: i + 1 });
      PVS.push(cv.toDataURL("image/jpeg", 0.9));
      if (i) pdf.addPage();
      pdf.addImage(
        cv.toDataURL("image/png"),
        "PNG",
        0,
        0,
        Wmm,
        Hmm,
        undefined,
        "FAST",
      );
      await tick();
    }
    for (let j = 0; j < listPages.length; j++) {
      say(`${pages.length + j + 1} / ${total}쪽 그리는 중…`);
      drawAgendaPage(ctx, M, listPages[j], {
        ...base,
        page: pages.length + j + 1,
      });
      PVS.push(cv.toDataURL("image/jpeg", 0.9));
      pdf.addPage();
      pdf.addImage(
        cv.toDataURL("image/png"),
        "PNG",
        0,
        0,
        Wmm,
        Hmm,
        undefined,
        "FAST",
      );
    }
    const data = pdf.output("arraybuffer");
    const file = `공정표_${safeName(M.P ? M.P.name : "전체현장")}_${M.start}.pdf`;
    return {
      pages: PVS,
      data,
      file,
      info: `${A3 ? "A3" : "A4"} 가로 ${total}쪽 · ${M.P ? M.P.name : "전체 현장"}`,
    };
  } catch (e) {
    console.error(e);
    say(MAKE_FAIL);
    return null;
  }
}
