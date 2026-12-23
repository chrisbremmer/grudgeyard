// The arena: an outline of breakable wall panels with a drop outside it, plus pits and inner walls.
// Coordinates are metres. +x is right on screen, +z is towards the camera.

export const WALL_HALF = 0.35;

export const FIRST_YARD = {
  outline: [[-9, -8], [9, -8], [13, -4], [13, 4], [9, 8], [-9, 8], [-13, 4], [-13, -4]],
  panel: 4.5,
  pits: [{ x: -6.5, z: 2.6, r: 1.6 }, { x: 6.5, z: -2.6, r: 1.6 }],
  inner: [[-4.6, -3.4, -1, -3.4], [1, 3.4, 4.6, 3.4]],
  wallHp: 3,
};

export function createYard(plan = FIRST_YARD) {
  const walls = [];
  const add = (ax, az, bx, bz, outer) => walls.push({ id: walls.length, ax, az, bx, bz, outer, hp: plan.wallHp, max: plan.wallHp });
  plan.outline.forEach(([ax, az], i) => {
    const [bx, bz] = plan.outline[(i + 1) % plan.outline.length];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / plan.panel));
    for (let k = 0; k < n; k++) {
      add(ax + (bx - ax) * k / n, az + (bz - az) * k / n, ax + (bx - ax) * (k + 1) / n, az + (bz - az) * (k + 1) / n, true);
    }
  });
  for (const [ax, az, bx, bz] of plan.inner) add(ax, az, bx, bz, false);
  return { outline: plan.outline.map((p) => [...p]), pits: plan.pits.map((p) => ({ ...p })), walls };
}

/** The arena starts with numbered walls. Fighters can build more, which have text ids and crumble in the end. */
export const wallById = (yard, id) => yard.walls.find((w) => w.id === id) ?? null;
export function buildWall(yard, id, ax, az, bx, bz, lasts, hp = 2) {
  yard.walls.push({ id, ax, az, bx, bz, outer: false, hp, max: hp, built: true, left: lasts });
}

/** Signed distance to each edge of the (convex) outline, smallest first. Negative means outside. */
function nearestEdge(yard, x, z) {
  let best = { d: Infinity, nx: 0, nz: 0 };
  yard.outline.forEach(([ax, az], i) => {
    const [bx, bz] = yard.outline[(i + 1) % yard.outline.length];
    const len = Math.hypot(bx - ax, bz - az);
    const nx = -(bz - az) / len, nz = (bx - ax) / len; // points inwards for this winding
    const d = (x - ax) * nx + (z - az) * nz;
    if (d < best.d) best = { d, nx, nz };
  });
  return best;
}

export function overVoid(yard, x, z) {
  if (nearestEdge(yard, x, z).d < -0.25) return true;
  return yard.pits.some((p) => Math.hypot(x - p.x, z - p.z) < p.r - 0.15);
}

/** Move a point onto solid ground, at least `margin` from any drop. */
export function toGround(yard, x, z, margin) {
  for (let pass = 0; pass < 4; pass++) {
    const e = nearestEdge(yard, x, z);
    if (e.d < margin) { x += e.nx * (margin - e.d); z += e.nz * (margin - e.d); }
    for (const p of yard.pits) {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d < p.r + margin) {
        const ux = d > 1e-6 ? dx / d : 0, uz = d > 1e-6 ? dz / d : 1;
        x = p.x + ux * (p.r + margin); z = p.z + uz * (p.r + margin);
      }
    }
  }
  return { x, z };
}

/** How far a circle is inside a wall, and which way is out. Null when they don't touch. */
export function wallContact(wall, x, z, radius) {
  const ex = wall.bx - wall.ax, ez = wall.bz - wall.az;
  const t = Math.max(0, Math.min(1, ((x - wall.ax) * ex + (z - wall.az) * ez) / (ex * ex + ez * ez)));
  const dx = x - (wall.ax + ex * t), dz = z - (wall.az + ez * t), d = Math.hypot(dx, dz);
  const depth = radius + WALL_HALF - d;
  if (depth <= 0) return null;
  if (d > 1e-6) return { depth, nx: dx / d, nz: dz / d, t };
  const len = Math.hypot(ex, ez);
  return { depth, nx: -ez / len, nz: ex / len, t };
}
