/** Pose-guided localized warps. Coordinates, like the face renderer, are x * aspect, y. */
export function bodyWarps(landmarks, aspect, config) {
  if (!landmarks || landmarks.length < 33) return [];
  const visible = (...ids) => ids.every((i) => {
    const p = landmarks[i];
    return p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99
      && (p.visibility ?? 0) >= 0.65 && (p.presence ?? 1) >= 0.65;
  });
  const pt = (i) => [landmarks[i].x * aspect, landmarks[i].y];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const out = [];
  const move = (p, dx, dy, r) => {
    if (r < 0.015) return;
    const len = Math.hypot(dx, dy), cap = r * 0.2;
    const k = len > cap ? cap / len : 1;
    out.push({ cx: p[0], cy: p[1], dx: dx * k, dy: dy * k, r, mode: 2 });
  };
  if (config.bodySlim > 0 && visible(11, 12, 23, 24)) {
    const ls = pt(11), rs = pt(12), lh = pt(23), rh = pt(24);
    const width = Math.max(dist(ls, rs), dist(lh, rh));
    // A nearly side-on torso has no reliable left/right silhouette.
    if (width > 0.06) for (const t of [0.35, 0.7, 1]) {
      const l = mix(ls, lh, t), r = mix(rs, rh, t), mid = mix(l, r, 0.5);
      const strength = config.bodySlim / 100 * 0.18;
      move(l, (mid[0] - l[0]) * strength, (mid[1] - l[1]) * strength, width * 0.48);
      move(r, (mid[0] - r[0]) * strength, (mid[1] - r[1]) * strength, width * 0.48);
    }
  }
  if (config.legs > 0 && visible(23, 24, 25, 26, 27, 28)) {
    for (const [hip, knee, ankle] of [[23, 25, 27], [24, 26, 28]]) {
      const h = pt(hip), k = pt(knee), a = pt(ankle);
      // Standing/near-vertical legs only. No stretching an occluded or horizontal limb.
      if (a[1] - h[1] < 0.18 || Math.abs(a[0] - h[0]) > (a[1] - h[1]) * 0.8) continue;
      const dy = Math.min((a[1] - h[1]) * 0.07 * config.legs / 100, Math.max(0, (0.97 - a[1]) * 0.5));
      move(k, 0, dy * 0.45, dist(h, a) * 0.28);
      move(a, 0, dy, dist(h, a) * 0.26);
    }
  }
  return out;
}
