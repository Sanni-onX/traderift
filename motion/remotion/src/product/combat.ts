export type Faction = 'long' | 'short';
export type Fighter = {
  id: number;
  side: Faction;
  lane: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  deadAt: number | null;
  attackAt: number;
  hitAt: number;
  active: boolean;
};
export type Strike = {
  attacker: Fighter;
  victim: Fighter;
  at: number;
  lethal: boolean;
  resolved: boolean;
};
export type Impact = {
  id: number;
  at: number;
  x: number;
  z: number;
  side: Faction;
  lethal: boolean;
};
export type Combat = {
  time: number;
  units: Record<Faction, Fighter[]>;
  strikes: Strike[];
  impacts: Impact[];
  budget: Record<Faction, number>;
  direction: Faction | null;
  lastPrice: number;
  nextStrike: number;
  routBudget: number;
  serial: number;
  front: number;
  strength: Record<Faction, number>;
};
export type CombatStats = {
  longAlive: number;
  shortAlive: number;
  longDead: number;
  shortDead: number;
  kills: number;
  lastKill: Faction | null;
  longStrength: number;
  shortStrength: number;
  frontline: number;
};
export const BATTLE_LANES = 24;
export const EMPTY_STATS: CombatStats = {
  longAlive: 80,
  shortAlive: 150,
  longDead: 0,
  shortDead: 0,
  kills: 0,
  lastKill: null,
  longStrength: 50,
  shortStrength: 50,
  frontline: 0,
};
const random = (n: number) => {
  const r = Math.sin(n * 127.1) * 43758.5453;
  return r - Math.floor(r);
};
export function createCombat(price = 0): Combat {
  return {
    time: 0,
    units: { long: [], short: [] },
    strikes: [],
    impacts: [],
    budget: { long: 0, short: 0 },
    direction: null,
    lastPrice: price,
    nextStrike: 0.3,
    routBudget: 0,
    serial: 0,
    front: 0,
    strength: { long: 50, short: 50 },
  };
}
export function syncArmy(c: Combat, side: Faction, count: number) {
  const units = c.units[side],
    sign = side === 'long' ? -1 : 1;
  // Withdrawn units leave the scene; casualties never revive within a round.
  for (let i = 0; i < Math.max(count, units.length); i++) {
    if (!units[i])
      units.push({
        id: i,
        side,
        lane: i % BATTLE_LANES,
        x: sign * (3.8 + Math.floor(i / BATTLE_LANES) * 0.92),
        z: ((i % BATTLE_LANES) - (BATTLE_LANES - 1) / 2) * 0.75,
        vx: 0,
        vz: 0,
        deadAt: null,
        attackAt: -100,
        hitAt: -100,
        active: true,
      });
    units[i].active = i < count;
  }
}
export function recordPrice(c: Combat, price: number) {
  if (!Number.isFinite(price) || price <= 0) return;
  if (c.lastPrice > 0 && price !== c.lastPrice) {
    const side = price > c.lastPrice ? 'long' : 'short';
    c.direction = side;
    const bps = Math.abs(price / c.lastPrice - 1) * 10000;
    const other = side === 'long' ? 'short' : 'long';
    c.budget[side] = Math.min(24, c.budget[side] + 0.2 + Math.min(4, bps * 10));
    c.budget[other] = Math.max(0, c.budget[other] - Math.min(1.5, bps * 3));
  }
  c.lastPrice = price;
}
export function combatStats(c: Combat): CombatStats {
  const alive = (side: Faction) =>
    c.units[side].filter((u) => u.active && u.deadAt === null).length;
  const dead = (side: Faction) =>
    c.units[side].filter((u) => u.active && u.deadAt !== null).length;
  const last = c.impacts.filter((i) => i.lethal).at(-1);
  return {
    longAlive: alive('long'),
    shortAlive: alive('short'),
    longDead: dead('long'),
    shortDead: dead('short'),
    kills:
      c.units.long.filter((u) => u.deadAt !== null).length +
      c.units.short.filter((u) => u.deadAt !== null).length,
    lastKill: last?.side ?? null,
    longStrength: c.strength.long,
    shortStrength: c.strength.short,
    frontline: c.front,
  };
}
export function stepCombat(
  c: Combat,
  dt: number,
  change: number,
  progress: number,
  resolvingWinner: Faction | null = null,
) {
  c.time += Math.max(0, Math.min(0.1, dt));
  const t = c.time;
  const tilt = Math.tanh(change * 14);
  const targetLongStrength = 50 + tilt * 50;
  c.strength.long +=
    (targetLongStrength - c.strength.long) * Math.min(1, dt * 4.5);
  c.strength.short = 100 - c.strength.long;
  const pressureSide: Faction | null =
    Math.abs(tilt) < 0.025 ? null : tilt > 0 ? 'long' : 'short';
  if (!resolvingWinner && pressureSide) {
    const other = pressureSide === 'long' ? 'short' : 'long';
    c.direction = pressureSide;
    c.budget[pressureSide] = Math.min(
      24,
      c.budget[pressureSide] +
        dt * (0.55 + Math.min(4.5, Math.abs(change) * 18)),
    );
    c.budget[other] = Math.max(0, c.budget[other] - dt * 0.3);
  }
  const frontTarget = resolvingWinner
    ? resolvingWinner === 'long'
      ? 8.5
      : -8.5
    : tilt * 7.5;
  c.front +=
    (frontTarget - c.front) * Math.min(1, dt * (resolvingWinner ? 0.7 : 2));
  const lines: Record<Faction, Fighter[][]> = {
    long: Array.from({ length: BATTLE_LANES }, () => []),
    short: Array.from({ length: BATTLE_LANES }, () => []),
  };
  for (const side of ['long', 'short'] as const) {
    const sign = side === 'long' ? -1 : 1;
    for (const u of c.units[side]) {
      if (!u.active) continue;
      if (u.deadAt !== null) {
        u.x += u.vx * dt;
        u.z += u.vz * dt;
        u.vx *= Math.exp(-dt * 5);
        u.vz *= Math.exp(-dt * 5);
        continue;
      }
      const lane = lines[side][u.lane],
        rank = lane.length;
      lane.push(u);
      const targetX =
        c.front +
        sign *
          (0.76 + Math.min(rank, 8) * 0.88 + Math.max(0, rank - 8) * 0.55) +
        Math.sin(u.lane * 1.7 + t * 0.7) * 0.27 +
        (random(u.id + 18) - 0.5) * 0.5;
      const targetZ =
        (u.lane - (BATTLE_LANES - 1) / 2) * 0.75 +
        Math.sin(u.id * 2.1 + t * (rank === 0 ? 1.2 : 0.5)) * 0.23;
      const damping = Math.exp(-dt * (rank === 0 ? 5.5 : 7));
      u.vx = (u.vx + (targetX - u.x) * dt * 19) * damping;
      u.vz = (u.vz + (targetZ - u.z) * dt * 17) * damping;
      const speed = Math.hypot(u.vx, u.vz);
      const limit = resolvingWinner ? 4.5 : 3.2;
      if (speed > limit) {
        u.vx *= limit / speed;
        u.vz *= limit / speed;
      }
      u.x += u.vx * dt;
      u.z += u.vz * dt;
    }
  }
  for (let lane = 0; lane < BATTLE_LANES; lane++) {
    const a = lines.long[lane][0];
    const b = lines.short[lane][0];
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 0.72 && distance > 0.001) {
      const push = (0.72 - distance) * 0.5;
      a.x -= (dx / distance) * push;
      a.z -= (dz / distance) * push;
      b.x += (dx / distance) * push;
      b.z += (dz / distance) * push;
    }
  }
  if (!resolvingWinner && t >= c.nextStrike) {
    c.nextStrike = t + 0.08;
    const side: Faction = pressureSide ?? (c.serial % 2 ? 'long' : 'short');
    const other = side === 'long' ? 'short' : 'long';
    const total = c.units[other].filter((u) => u.active).length;
    const pressure = Math.tanh(Math.abs(change) * 80);
    const casualtyFraction = pressureSide
      ? Math.min(0.97, pressure * (0.04 + progress * 0.93))
      : 0;
    const casualtyLimit = Math.floor(total * casualtyFraction);
    const deaths = c.units[other].filter(
      (u) => u.active && u.deadAt !== null,
    ).length;
    let pending = c.strikes.filter(
      (s) => !s.resolved && s.lethal && s.victim.side === other,
    ).length;
    // Headcount changes how many duels are visible, not how slowly an army loses.
    const parallelDuels = Math.max(2, Math.ceil(total / 24));
    const reserved = new Set(
      c.strikes
        .filter((s) => !s.resolved && s.lethal && s.victim.side === other)
        .map((s) => s.victim.id),
    );
    for (let duel = 0; duel < parallelDuels; duel++) {
      const lane = (c.serial++ * 7) % BATTLE_LANES;
      const attacker = lines[side][lane][0];
      const victim = attacker
        ? [lane - 1, lane, lane + 1]
            .filter((index) => index >= 0 && index < BATTLE_LANES)
            .map((index) => lines[other][index][0])
            .filter((unit): unit is Fighter => !!unit && !reserved.has(unit.id))
            .sort(
              (a, b) =>
                Math.hypot(attacker.x - a.x, attacker.z - a.z) -
                Math.hypot(attacker.x - b.x, attacker.z - b.z),
            )[0]
        : undefined;
      if (
        !attacker ||
        !victim ||
        Math.hypot(attacker.x - victim.x, attacker.z - victim.z) >= 2.5 ||
        t - attacker.attackAt <= 0.58
      )
        continue;
      const lethal = !!pressureSide && deaths + pending < casualtyLimit;
      if (lethal) {
        pending++;
        reserved.add(victim.id);
      }
      attacker.attackAt = t;
      attacker.vx += side === 'long' ? 1.1 : -1.1;
      c.strikes.push({
        attacker,
        victim,
        at: t + (lethal ? 0.2 : 0.28),
        lethal,
        resolved: false,
      });
    }
  }
  for (const s of c.strikes) {
    if (s.resolved || t < s.at) continue;
    s.resolved = true;
    if (
      s.attacker.deadAt !== null ||
      !s.attacker.active ||
      s.victim.deadAt !== null ||
      !s.victim.active
    )
      continue;
    s.victim.hitAt = t;
    const knockback = s.attacker.side === 'long' ? 1 : -1;
    s.victim.vx += knockback * (s.lethal ? 3 : 1.5);
    s.victim.vz += (random(s.victim.id + c.serial * 3) - 0.5) * 2.4;
    s.attacker.vx -= knockback * 0.45;
    if (s.lethal) s.victim.deadAt = t;
    c.impacts.push({
      id: ++c.serial,
      at: t,
      x: s.victim.x,
      z: s.victim.z,
      side: s.attacker.side,
      lethal: s.lethal,
    });
  }
  if (resolvingWinner) {
    const loser = resolvingWinner === 'long' ? 'short' : 'long';
    const attackers = c.units[resolvingWinner].filter(
      (u) => u.active && u.deadAt === null,
    );
    const pending = new Set(
      c.strikes.filter((s) => !s.resolved).map((s) => s.victim.id),
    );
    const survivors = c.units[loser].filter(
      (u) => u.active && u.deadAt === null && !pending.has(u.id),
    );
    c.routBudget +=
      dt * Math.max(5, c.units[loser].filter((u) => u.active).length / 3.2);
    const attacks = Math.min(survivors.length, 18, Math.floor(c.routBudget));
    for (let i = 0; i < attacks; i++) {
      const victim = survivors[i];
      const attacker = attackers
        .filter((u) => t - u.attackAt > 0.24)
        .sort(
          (a, b) =>
            Math.hypot(a.x - victim.x, a.z - victim.z) -
            Math.hypot(b.x - victim.x, b.z - victim.z),
        )[0];
      if (!attacker || !victim) continue;
      if (Math.hypot(attacker.x - victim.x, attacker.z - victim.z) > 2.6) {
        attacker.vx += (victim.x - attacker.x) * dt * 2;
        attacker.vz += (victim.z - attacker.z) * dt * 2;
        continue;
      }
      c.routBudget--;
      attacker.attackAt = t;
      c.strikes.push({
        attacker,
        victim,
        at: t + 0.24,
        lethal: true,
        resolved: false,
      });
    }
  }
  c.strikes = c.strikes.filter((s) => t - s.at < 1);
  c.impacts = c.impacts.filter((i) => t - i.at < 4);
}
