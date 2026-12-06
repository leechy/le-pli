// A sheet of paper bends only along straight lines. For a page that is fixed along its spine those lines all pass
// through one point of the spine line: the sheet is a cone. With that point far away the lines run parallel to the
// spine and the cone is the straight roll of a page turned squarely.
//
// Here the cone is a fan of flat wedges that meet in the apex. The wedges are what the segments of a chain — the
// sheet's cross-section along a "base line" across the page — look like from the apex; neighbouring wedges are
// hinged along the line ("ruling") between them by the chain's joint angle there. Every wedge is a rigid turn of a
// piece of the flat sheet, so no distance on the sheet changes.

export interface Fan {
  /** Number of wedges (the chain's segments). */
  readonly n: number;
  /** The apex is (0, apexY, 0). */
  apexY: number;
  /** 1: the apex is above the page (smaller y), -1: below it. */
  sign: 1 | -1;
  /** Distance from the apex to the base line. */
  far: number;
  /** Unit vector along ruling i: x, y, z at 3i. Ruling 0 is the spine. */
  u: Float64Array;
  /** Unit vector in wedge i, square to ruling i, pointing toward ruling i + 1: x, y, z at 3i. */
  t: Float64Array;
  /** Angle of ruling i from the spine, in the flat sheet. */
  phi: Float64Array;
}

export function createFan(segments: number): Fan {
  return { n: segments, apexY: 0, sign: 1, far: 1, u: new Float64Array((segments + 1) * 3), t: new Float64Array((segments + 1) * 3), phi: new Float64Array(segments + 1) };
}

/**
 * Builds the fan for a chain.
 * `x`, `z`: the chain, n + 1 points from the spine (0, 0), in the plane across the page; `seg`: its segment length.
 * `k`: the cone's curvature, 1 / (apexY − base), never 0 — negative puts the apex above the base line.
 * `base`: y of the base line, the line across the flat page that the chain is the section along.
 */
export function buildFan(fan: Fan, x: ArrayLike<number>, z: ArrayLike<number>, seg: number, k: number, base: number): void {
  const { n, u, t, phi } = fan, reach = -1 / k, sign = reach > 0 ? 1 : -1, far = Math.abs(reach);
  fan.apexY = base - reach; fan.sign = sign; fan.far = far;
  for (let i = 0; i <= n; i++) phi[i] = Math.atan((i * seg) / far);
  // The first ruling is the spine; the first wedge leaves it the way the chain leaves the spine.
  const lean = Math.atan2(z[1] - z[0], x[1] - x[0]);
  u[0] = 0; u[1] = sign; u[2] = 0; t[0] = Math.cos(lean); t[1] = 0; t[2] = Math.sin(lean);
  for (let i = 0; i < n; i++) {
    const a = i * 3, b = a + 3, d = phi[i + 1] - phi[i], c = Math.cos(d), s = Math.sin(d);
    // Across the wedge to its far ruling …
    const ux = c * u[a] + s * t[a], uy = c * u[a + 1] + s * t[a + 1], uz = c * u[a + 2] + s * t[a + 2];
    let tx = -s * u[a] + c * t[a], ty = -s * u[a + 1] + c * t[a + 1], tz = -s * u[a + 2] + c * t[a + 2];
    u[b] = ux; u[b + 1] = uy; u[b + 2] = uz;
    if (i + 1 < n) {
      // … and round that ruling by the chain's turn there, into the next wedge. (Seen along the spine from the apex,
      // the chain's plane is turned one way or the other: hence the sign.)
      const j = i + 1, ax = x[j] - x[j - 1], az = z[j] - z[j - 1], bx = x[j + 1] - x[j], bz = z[j + 1] - z[j];
      const turn = -sign * Math.atan2(ax * bz - az * bx, ax * bx + az * bz), ct = Math.cos(turn), st = Math.sin(turn);
      const cx = uy * tz - uz * ty, cy = uz * tx - ux * tz, cz = ux * ty - uy * tx;
      tx = tx * ct + cx * st; ty = ty * ct + cy * st; tz = tz * ct + cz * st;
    }
    t[b] = tx; t[b + 1] = ty; t[b + 2] = tz;
  }
}

/**
 * Where the point (X, Y) of the flat sheet is on the fan: x, y, z into out[o … o + 2].
 * Beyond the last ruling the sheet carries on in the last wedge's plane.
 */
export function fanPoint(fan: Fan, seg: number, X: number, Y: number, out: Float32Array | Float64Array, o: number): void {
  const { n, u, t, phi, far } = fan, down = Math.abs(Y - fan.apexY), rho = Math.sqrt(X * X + down * down), angle = Math.atan2(X, down);
  // The ruling through the point crosses the base line at tan(angle) · far: that is the wedge, give or take rounding.
  let i = Math.floor((X * far) / (down * seg)); if (!(i >= 0)) i = 0; if (i > n - 1) i = n - 1;
  while (i < n - 1 && phi[i + 1] <= angle) i++;
  while (i > 0 && phi[i] > angle) i--;
  const a = i * 3, d = angle - phi[i], c = Math.cos(d), s = Math.sin(d);
  out[o] = rho * (c * u[a] + s * t[a]);
  out[o + 1] = fan.apexY + rho * (c * u[a + 1] + s * t[a + 1]);
  out[o + 2] = rho * (c * u[a + 2] + s * t[a + 2]);
}
