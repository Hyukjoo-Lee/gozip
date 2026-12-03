// 공종 색과 순서. 원본 tcol, tradeIdx입니다. 공종 목록(TR)은 getTrades(S)로 받아 넘깁니다.

// 공종 색: 목록 앞 10개는 정해 둔 색(--t0~--t9), 그 뒤는 고르게 흩어지는 색
export function tcol(t, TR) {
  const i = TR.indexOf(t);
  if (i < 0) return "var(--muted)";
  if (i < 10) return `var(--t${i})`;
  return `hsl(${Math.round((i * 137.508 + 20) % 360)} 52% var(--tl))`;
}

// 공종 목록 순서(목록에 없으면 맨 뒤)
export function tradeIdx(t, TR) {
  const i = TR.indexOf(t);
  return i < 0 ? 999 : i;
}
