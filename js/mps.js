'use strict';
// Five stations of a small modular production system, as those schools teach PLCs with (Festo's MPS): dispenser, turnover, drilling, handling, sorting. They are
// machines (js/plc.js), and pass parts on as the conveyor does: a part is one number, k (its colour, 3 more upside down, 6 more drilled). Where nothing is joined
// to its IN, a station gets parts of its own. All are 44 × 22 steps; what a signal does is drawn between its pins. The first two have the same arm.
{
  const W = 21, nearly = (v, t) => Math.abs(v - t) < 0.02, step = (v, on, rate, dt) => clamp(v + (on ? rate : -rate) * dt, 0, 1);
  /** Its pins: { name: [x, y, line, line…] }, first those to the station, then those from it. */
  const pins = (ins, outs, links) => ({ ins: Object.keys(ins), outs: Object.keys(outs), at: [...Object.values(ins), ...Object.values(outs)].map((q) => [q[0], q[1]]), say: Object.fromEntries(Object.entries({ ...ins, ...outs }).map(([n, q]) => [n, q.slice(2)])), links, w: W, box: [-10, 10], over: true });

  /* ---------- what they share ---------- */
  const rnd = (st) => { st.k++; return Math.abs(Math.sin(st.k * 127.1 + 3.7) * 43758.5453) % 1; };
  const newPart = (st, p) => { const w = [p.red, p.black, p.silver].map((v) => Math.max(0, +v || 0)), q = rnd(st) * (w[0] + w[1] + w[2]), c = q < w[0] || !(w[1] + w[2]) ? 0 : q < w[0] + w[1] ? 1 : 2; return c + (p.flip > 0 && rnd(st) < p.flip ? 3 : 0) + (p.drilled > 0 && rnd(st) < p.drilled ? 6 : 0); };
  const COLOURS = ['red', 'black', 'silver'].map((k) => ({ key: k, label: `Share of ${k} parts`, def: 1, min: 0 })), EVERY = { key: 'every', label: 'A part every', unit: 's', def: 2, min: 0.2 }, flip = (def) => ({ key: 'flip', label: 'Upside down', type: 'range', def, min: 0, max: 1, step: 0.05 });
  const begin = () => ({ k: 0, next: 0.5, inn: null, off: [], pulse: [], pt: 0, gone: [0, 0, 0], lost: 0, bad: 0, why: '' });
  /** Something that mustn't be: a red ! for a while, and why in the side panel. */
  const fault = (st, why) => { st.bad = 1.5; st.why = why; }, both = (st, a, b) => { if (a && b) fault(st, 'both directions at once'); return a && b ? 0 : a - b; };
  /** Parts come in: from another machine, or its own. free: may one lie down now? T: how long it takes. → the part that has just arrived, or undefined. */
  function comeIn(type, st, el, c, p, dt, free, T) {
    const wired = el.idle[TYPES[type].shapeOf(c).in] === false; if (wired) boxesIn(st, el, M_LEVEL(p), dt);
    if (!wired || (st.k < 6 && ringOf(el))) { st.next -= dt; if (st.next <= 0 && free && !st.inn && !st.come.length) { st.come.push(newPart(st, p)); st.next = Math.max(0.2, +p.every || 0); } }
    if (!st.inn && st.come.length && free) st.inn = { k: st.come.shift(), t: 0 }; if (!st.inn) return undefined; st.inn.t = Math.min(1, st.inn.t + dt / T); if (st.inn.t < 1 || !free) return undefined; const k = st.inn.k; st.inn = null; return k;
  }
  /** What leaves by OUT: laid down, it slides off (off: [{ k, t }]). */
  const leave = (st, k) => st.off.push({ k, t: 0 }), goOut = (st, el, p, dt) => { for (const o of st.off) o.t += dt / 0.6; while (st.off.length && st.off[0].t >= 1) { const { k } = st.off.shift(); st.gone[colourOf(k)]++; boxOut(st, el, k); } boxPulse(st, M_LEVEL(p), dt); };
  const lose = (st, k, x, y) => { st.lost++; st.drop = { k, x, y, t: 0 }; }, falls = (st, dt) => { if (st.drop && (st.drop.t += dt) > 0.7) st.drop = null; st.bad = Math.max(0, st.bad - dt); };
  const told = (st) => [['Passed on', countOf(st.gone)], ...(st.lost ? [['Dropped', String(st.lost)]] : []), ...(st.bad > 0 ? [['Problem', st.why]] : []), ...(st.come?.length ? [['Waiting to come in', String(st.come.length)]] : [])];
  const TELLS = { IN: 'Parts in, instead of its own: one for each pulse. Its height tells what the part is', OUT: 'Parts out: a pulse for each. Its height tells what the part is', PART: 'On while a part lies here', ARMIN: 'Swings the arm to where parts are picked up', ARMOUT: 'Swings the arm to the next station', ARMATIN: 'On while the arm is where parts are picked up', ARMATOUT: 'On while the arm is at the next station', VACUUMOK: 'On while the suction cup holds a part' };

  /* ---------- drawing ---------- */
  const PW = 2.7, PH = 1.7, D = 1, GREEN = '#30b553';      // (a part from the side, and the height at which parts lie: their middle)
  const side = (g, x, y, k, turn) => drawBox(g, x, y, PW, PH, k, turn ?? (isDown(k) ? -1 : 1));
  /** A part from above: a ring, open or (upside down) closed; a drilled one has a hole in the middle. */
  const above = (g, x, y, k) => { const f = g.fg, c = colourOf(k); g.circle(x, y, 1, f, g.print ? ['#fff', '#555', '#ccc'][c] : BOXES[c][0]); if (!isDown(k)) g.circle(x, y, 0.56, f, g.bg); if (isDrilled(k)) g.circle(x, y, 0.2, f, isDown(k) ? g.bg : f); if (c === 2) g.shape((q) => q.arc(x, y, 0.78, -2.6, -1.9), '#fff'); };
  const dashed = (g, x1, y1, x2, y2, col, d = 0.3) => { const L = Math.hypot(x2 - x1, y2 - y1), u = (x2 - x1) / L, v = (y2 - y1) / L; g.shape((q) => { for (let a = 0; a < L; a += 2 * d) { const b = Math.min(L, a + d); q.moveTo(x1 + u * a, y1 + v * a); q.lineTo(x1 + u * b, y1 + v * b); } }, col); };      // (one stroke for all of it)
  const box = (g, x, y, w, h, name, col) => { g.roundRect(x - w / 2, y - h / 2, w, h, 0.2, g.fg, g.bg); if (name) g.text(name, x, y, { size: 0.55, weight: 700, color: col || g.fg, rotate: true }); };
  const eye = (g, x, y, on, w = 1.15, h = 0.9) => { if (on && !g.print) g.glow(x, y, 1.3, '48,209,88', 0.6); g.roundRect(x - w / 2, y - h / 2, w, h, 0.18, g.fg, on ? (g.print ? '#ccc' : GREEN) : g.bg); };
  const tray = (g, x, w = 4, y = D + PH / 2) => g.poly([[x - w / 2, y - 0.5], [x - w / 2, y + 0.05], [x + w / 2, y + 0.05], [x + w / 2, y - 0.5]], g.fg);
  const count = (g, st, x, y) => g.text(String(st.gone[0] + st.gone[1] + st.gone[2]), x, y, { size: 0.6, color: g.muted, rotate: true }), waits = (g, st, x, y) => { if (st.come?.length) g.text(`+${st.come.length}`, x, y, { size: 0.6, color: '#ff9500', rotate: true }); };
  const warn = (g, st, x, y) => { if (st.bad > 0) g.text('!', x, y, { size: 2, weight: 700, color: '#ff3b30' }); if (st.drop) side(g, st.drop.x, st.drop.y + 12 * st.drop.t ** 2, st.drop.k); };
  /** lead(name, [x, y]…): from a pin, below its name, on to what it belongs to. */
  const leads = (g, s, st) => (name, ...pts) => { const k = s.names.indexOf(name), [x, y] = s.terms[k], n = s.say?.[name]?.length || 1, L = (s.say?.[name]?.join(' ') || name).length * 0.33, from = y < -10 ? [x, -9.0 + 0.62 * (n - 1)] : y > 10 ? [x, 9.0 - 0.62 * (n - 1)] : x < 0 ? [x + 1.6 + L, y] : [x - 1.6 - L, y]; mLead(g, st.lit?.[k], from, ...pts); return st.lit?.[k]; };
  /** The parts' way, with an arrow at its end. */
  const lane = (g, ...pts) => { const col = g.print ? '#999' : '#a5883f'; for (let i = 1; i < pts.length; i++) g.line(...pts[i - 1], ...pts[i], col, 2.4); const [[a, b], [x, y]] = pts.slice(-2), L = Math.hypot(x - a, y - b), p = (0.45 * (x - a)) / L, q = (0.45 * (y - b)) / L; g.poly([[x + p, y + q], [x - p - q, y - q + p], [x - p + q, y - q - p]], col, true, col); };

  /* ---------- the arm with a suction cup (stations I and II) ---------- */
  const ARM = { x: 5.5, y: 3.2, r: 10.5, h: 4.45 }, armL = Math.hypot(ARM.r, ARM.h), arm0 = Math.atan2(ARM.h, ARM.r), IN = ARM.x - ARM.r, OUT = ARM.x + ARM.r, tipOf = (a) => { const f = arm0 + a * (Math.PI - 2 * arm0); return [ARM.x - armL * Math.cos(f), ARM.y - armL * Math.sin(f)]; };
  const armBegin = () => ({ a: 0.6, vac: 0, hold: null, tray: null });
  /** It swings, sucks and lets go. Without VACUUM it holds a part for a while longer, unless it blows. held: is the part in the tray held by something else? */
  function armGo(st, toIn, toOut, suck, blow, dt, held) {
    st.a = clamp(st.a + (both(st, toOut, toIn) * dt) / 1.2, 0, 1); const there = nearly(st.a, 0) && st.tray !== null && !held; if (suck && blow) fault(st, 'sucking and blowing at once');
    if (blow) st.vac = Math.max(0, st.vac - dt / 0.05); else if (suck && (st.hold !== null || there)) st.vac = Math.min(1, st.vac + dt / 0.25); else st.vac = st.hold === null ? 0 : Math.max(0, st.vac - dt / 1.5);
    if (st.hold === null && st.vac > 0.6) { st.hold = st.tray; st.tray = null; }
    if (st.hold !== null && st.vac < 0.35) { const [x, y] = tipOf(st.a); if (nearly(st.a, 1)) leave(st, st.hold); else if (nearly(st.a, 0) && st.tray === null) st.tray = st.hold; else lose(st, st.hold, x, y + D - PH / 2 + ARM.h - ARM.y + PH / 2); st.hold = null; st.vac = 0; }
    return [nearly(st.a, 0) ? 1 : 0, nearly(st.a, 1) ? 1 : 0, st.hold !== null && st.vac > 0.8 ? 1 : 0];
  }
  function drawArm(g, st, lead, names) {
    const f = g.fg, [x, y] = tipOf(st.a), t = Math.atan2(y - ARM.y, x - ARM.x), cup = D - PH / 2 - (ARM.y - ARM.h);
    eye(g, 1, 6.7, nearly(st.a, 0)); eye(g, 10, 6.7, nearly(st.a, 1)); g.roundRect(0.75, 5.75, 0.5, 0.5, 0.1, f, g.bg); g.roundRect(9.75, 5.75, 0.5, 0.5, 0.1, f, g.bg); lead('ARMATIN', [1, 7.15]); lead('ARMATOUT', [10, 7.15]); lead('ARMIN', [4, 5.6], [5, 4.2]); lead('ARMOUT', [7, 5.6], [6, 4.2]);
    dashed(g, 12.3, 6.6, 12, 6.6, g.muted); dashed(g, 12, 6.6, 12, 4.6, g.muted); dashed(g, 12, 4.6, 6.3, 4.6, g.muted); box(g, 16, 6.6, 7.4, 1.5, 'VACUUM', st.vac > 0.1 && !g.print ? GREEN : f); for (const [n, q] of names) lead(n, [q, 7.35]);
    tray(g, OUT); lane(g, [18.2, D], [18.9, D]); for (const o of st.off) side(g, OUT + 4 * Math.max(0, o.t - 0.3), D, o.k); if (st.hold !== null) side(g, x, y + cup + PH / 2, st.hold);
    g.shape((q) => { q.arc(ARM.x, ARM.y, 1.2, t + Math.PI / 2 - 0.05, t - Math.PI / 2 + 0.05); q.arc(x, y, 0.7, t - Math.PI / 2 - 0.05, t + Math.PI / 2 + 0.05); q.closePath(); }, f, g.bg); g.circle(ARM.x, ARM.y, 0.5, f, g.bg);
    g.circle(x, y, 0.28, f, g.bg); g.line(x, y + 0.28, x, y + cup - 0.5, f); g.shape((q) => { q.moveTo(x - 0.7, y + cup); q.quadraticCurveTo(x - 0.6, y + cup - 0.55, x, y + cup - 0.55); q.quadraticCurveTo(x + 0.6, y + cup - 0.55, x + 0.7, y + cup); q.closePath(); }, f, st.vac > 0.3 && !g.print ? GREEN : g.print ? '#ddd' : '#48484a');
    count(g, st, OUT, D + 1.6);
  }

  /* ---------- I: the dispenser ---------- */
  const IO1 = pins({ PUSHEROUT: [-19, 11, 'PUSHER', 'OUT'], ARMIN: [4, 11, 'ARM', 'IN'], ARMOUT: [7, 11, 'ARM', 'OUT'], VACUUM: [13, 11, 'VACUUM'], BLOWOFF: [16, 11, 'BLOW', 'OFF'] },
    { NOPARTS: [-22, -2, 'NO PARTS'], PUSHERATIN: [-16, 11, 'PUSHER', 'AT IN'], PUSHERATOUT: [-13, 11, 'PUSHER', 'AT OUT'], ARMATIN: [1, 11, 'ARM AT', 'IN'], ARMATOUT: [10, 11, 'ARM AT', 'OUT'], VACUUMOK: [19, 11, 'VACUUM', 'OK'] }, { out: [22, 1] });
  /* Parts are put into its magazine by hand: with the buttons in the side panel. What is in it at the start is in `load`: 'red, black down, silver drilled'. */
  const MAG = -10, MAG_MAX = 12, partsOf = (s) => String(s ?? '').toLowerCase().split(/[,;]/).map((q) => { const c = ['red', 'black', 'silver'].findIndex((n) => q.includes(n)); return c < 0 ? -1 : c + (/down/.test(q) ? 3 : 0) + (/drilled/.test(q) ? 6 : 0); }).filter((k) => k >= 0).slice(0, MAG_MAX);
  machine('mps1', {
    name: 'MPS I: dispenser', prefix: 'MPS', link: 'boxes', desc: 'The first of five stations. A pusher moves the lowest part out of the magazine, and an arm with a suction cup carries it to the next station. Put parts into the magazine with the buttons in the side panel.',
    io: () => IO1, props: [{ key: 'load', label: 'load', type: 'text', hidden: true, sep: ', ', tells: 'the parts in its magazine at the start', def: 'red, black down, red, silver' }],
    tells: { ...TELLS, PUSHEROUT: 'Pushes the lowest part out of the magazine while it is on', VACUUM: 'The suction cup sucks while it is on', BLOWOFF: 'Blows the part off the suction cup', NOPARTS: 'On while no part lies before the pusher', PUSHERATIN: 'On while the pusher is back', PUSHERATOUT: 'On while the pusher is out' },
    inspect(app, host, c) {
      const sec = app.section(host, 'Put into the magazine'), run = (fn) => { const st = app.elOf(c)?.st; if (st?.mag) { fn(st); app.live(true); app.refreshInspector(true); } };
      ['Right way up', 'Upside down'].forEach((label, j) => { const box = document.createElement('div'); box.className = 'mps-add'; ['Red', 'Black', 'Silver'].forEach((n, k) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'pill-btn'; b.title = `${n} — ${label}`; b.setAttribute('aria-label', b.title); b.innerHTML = `<i class="${j ? 'down' : ''}" style="--c:${BOXES[k][0]}"></i>`; b.onclick = () => run((st) => { if (st.mag.length < MAG_MAX) st.mag.push(k + 3 * j); else app.toast('The magazine is full'); }); box.append(b); }); app.row(sec, label, box); });
      app.actions(host, [['trash', 'Empty the magazine', () => run((st) => { st.mag = []; }), 'wide']]);
    },
    start(p) { const st = { ...begin(), ...armBegin(), mag: partsOf(p.load), pu: 0, sx: 0, slot: null, fall: 0 }; st.slot = st.mag.shift() ?? null; return st; },
    go(st, u, dt, p, c, el) {
      // the pusher takes along what lies before it, as far as there is room
      const jam = st.slot !== null && st.tray !== null; st.pu = Math.min(step(st.pu, u[0], 1.8, dt), jam ? Math.max(0.42, st.sx) : 1); if (jam && st.pu >= 0.42 && u[0]) fault(st, 'there is still a part in the way');
      if (st.slot !== null) { st.sx = Math.max(st.sx, st.pu); if (st.sx > 0.98) { st.tray = st.slot; st.slot = null; } } else if (st.pu > 0.02) st.fall = 0; else if (st.mag.length) { st.fall += dt / 0.2; if (st.fall >= 1) { st.slot = st.mag.shift(); st.sx = 0; st.fall = 0; } }
      const A = armGo(st, u[1], u[2], u[3], u[4], dt); goOut(st, el, p, dt); falls(st, dt); return [(st.slot !== null && st.sx < 0.5) || (st.mag.length && st.pu > 0.02) ? 0 : 1, st.pu < 0.02 ? 1 : 0, st.pu > 0.98 ? 1 : 0, ...A];
    },
    tell: (st) => [['In the magazine', countOf([...st.mag, ...(st.slot !== null ? [st.slot] : [])].reduce((a, k) => { a[colourOf(k)]++; return a; }, [0, 0, 0]))], ...told(st)],
    draw(g, c, st, p, s) {
      const f = g.fg, lead = leads(g, s, st), px = MAG - PW / 2 + (IN - MAG) * st.pu, under = st.slot !== null && st.sx < 0.5, y0 = under ? D - PH / 2 : D - PH / 2 + 0.2 + (st.fall ? 1.5 * st.fall : 0), n = Math.min(5, st.mag.length);
      lead('NOPARTS', [-12.3, -2], [-12.3, -0.35]); lead('PUSHEROUT', [-19, 2.1]); lead('PUSHERATIN', [-16, 6.5], [-17.5, 5], [-17.5, 2.9]); lead('PUSHERATOUT', [-13, 5.5], [-15, 4], [-15, 2.9]);
      g.text('PUSHER', -17.6, -0.55, { size: 0.55, weight: 700, color: g.muted, rotate: true }); g.roundRect(-20.2, D - 0.9, 5.6, 1.8, 0.2, f, g.bg); g.line(-20.2 + 0.5 + 4.6 * st.pu, D - 0.85, -20.2 + 0.5 + 4.6 * st.pu, D + 0.85, f, 1.8); g.line(-14.6, D, px, D, f, 2.6); g.roundRect(px - 0.3, D - 0.6, 0.3, 1.35, 0.05, f, f); eye(g, -17.5, 2.5, st.pu < 0.02, 0.9, 0.7); eye(g, -15, 2.5, st.pu > 0.98, 0.9, 0.7);
      g.line(MAG - 1.5, D + PH / 2 + 0.05, IN - 2, D + PH / 2 + 0.05, f); tray(g, IN); if (st.slot !== null) side(g, MAG + (IN - MAG) * st.sx, D, st.slot); if (st.tray !== null) side(g, IN, D, st.tray);
      for (let i = 0; i < n; i++) side(g, MAG, y0 - PH * (i + 0.5), st.mag[i]); g.line(MAG - 1.5, -8.8, MAG - 1.5, 0.05, f); g.line(MAG + 1.5, -8.8, MAG + 1.5, 0.05, f); g.text(`× ${st.mag.length}`, MAG + 2.9, -8.3, { size: 0.7, weight: 600, color: g.muted, rotate: true });
      const none = !st.mag.length && !under; eye(g, -12.3, 0, none, 1.1, 0.7); g.roundRect(MAG + 1.7, -0.35, 0.25, 0.7, 0.05, f, f); if (none) dashed(g, -11.7, 0, MAG + 1.7, 0, '#ff453a');
      drawArm(g, st, lead, [['VACUUM', 13], ['BLOWOFF', 16], ['VACUUMOK', 19]]); warn(g, st, -5, -4);
    },
  });

  /* ---------- II: turning parts over ---------- */
  const IO2 = pins({ TURNLEFT: [-19, -11, 'TURN', 'LEFT'], TURNRIGHT: [-17, -11, 'TURN', 'RIGHT'], GRIP: [-10, -11, 'GRIP'], LIFTUP: [-17, 11, 'LIFT', 'UP'], LIFTDOWN: [-14, 11, 'LIFT', 'DOWN'], ARMIN: [4, 11, 'ARM', 'IN'], ARMOUT: [7, 11, 'ARM', 'OUT'], VACUUMIN: [13, 11, 'VACUUM', 'IN'], VACUUMOUT: [16, 11, 'VACUUM', 'OUT'] },
    { ATLEFT: [-15, -11, 'AT', 'LEFT'], ATRIGHT: [-13, -11, 'AT', 'RIGHT'], CLOSED: [-8, -11, 'CLOSED'], OPEN: [-6, -11, 'OPEN'], UP: [-22, -3, 'UP'], DOWN: [-22, 1, 'DOWN'], PART: [-6, 11, 'PART'], RIGHTWAYUP: [-4, 11, 'RIGHT', 'WAY UP'], ARMATIN: [1, 11, 'ARM AT', 'IN'], ARMATOUT: [10, 11, 'ARM AT', 'OUT'], VACUUMOK: [19, 11, 'VACUUM', 'OK'] }, { in: [-22, -7], out: [22, 1] });
  machine('mps2', {
    name: 'MPS II: turnover', prefix: 'MPS', link: 'boxes', desc: 'Two sensors tell whether a part is there and whether it lies the right way up. If not, a gripper takes it, a lift raises it, and it is turned over by 180°. The arm then carries it to the next station.',
    io: () => IO2, props: [EVERY, ...COLOURS, flip(0.5)],
    tells: { ...TELLS, TURNLEFT: 'Turns the gripper to its left end', TURNRIGHT: 'Turns the gripper by 180° to its right end', GRIP: 'The gripper closes while it is on, and opens by itself', LIFTUP: 'Raises the gripper; it stays where it is without a signal', LIFTDOWN: 'Lowers the gripper; it stays where it is without a signal', VACUUMIN: 'The suction cup sucks while it is on', VACUUMOUT: 'Blows the part off the suction cup', ATLEFT: 'On while the gripper is turned to the left end', ATRIGHT: 'On while the gripper is turned to the right end', CLOSED: 'On while the gripper is closed', OPEN: 'On while the gripper is open', UP: 'On while it is at the top', DOWN: 'On while it is at the bottom', RIGHTWAYUP: 'On while the part here lies with its hole on top' },
    start: () => ({ ...begin(), ...armBegin(), tr: 0, gr: 0, h: 0, grip: false, tr0: 0 }),
    go(st, u, dt, p, c, el) {
      const [left, right, grip, lup, ldown, ain, aout, suck, blow] = u, turn = both(st, right, left), lift = both(st, lup, ldown); st.gr = step(st.gr, grip, 3, dt);
      if (st.gr > 0.9 && !st.grip && st.tray !== null && st.h < 0.03) { st.grip = true; st.tr0 = st.tr; }
      const flat = st.tr < 0.02 || st.tr > 0.98; if (st.grip && turn && st.h < 0.6 && !(turn > 0 ? st.tr >= 1 : st.tr <= 0)) fault(st, 'it can only turn a part once it is raised'); else st.tr = clamp(st.tr + (turn * dt) / 0.8, 0, 1);
      if (st.grip && lift < 0 && !flat && st.h < 0.6) fault(st, 'it is not fully turned'); else if (st.grip && lift > 0 && st.h < 0.5 && nearly(st.a, 0)) fault(st, 'the arm is in the way'); else st.h = clamp(st.h + (lift * dt) / 0.8, 0, 1);
      if (st.grip && st.gr < 0.7) { if (st.tr > 0.5 !== st.tr0 > 0.5) st.tray += isDown(st.tray) ? -3 : 3; st.grip = false; }          // (let go: it falls back into its place)
      const got = comeIn('mps2', st, el, c, p, dt, st.tray === null, 0.7); if (got !== undefined) st.tray = got; const A = armGo(st, ain, aout, suck, blow, dt, st.grip); goOut(st, el, p, dt); falls(st, dt); const lies = st.tray !== null && (!st.grip || st.h < 0.03);
      return [st.tr < 0.02, st.tr > 0.98, st.gr > 0.98, st.gr < 0.02, st.h > 0.98, st.h < 0.02, lies, lies && isDown(st.tray) === (st.grip && st.tr > 0.5 !== st.tr0 > 0.5)].map(Number).concat(A);
    },
    tell: (st) => told(st),
    draw(g, c, st, p, s) {
      const f = g.fg, lead = leads(g, s, st), y = D - 4 * st.h, t = st.grip ? Math.cos(Math.PI * (st.tr - st.tr0)) : 1;
      lane(g, [-19.6, -7], [IN, -7], [IN, -4.2]); waits(g, st, -18, -6.3); lead('UP', [-19.1, -3]); eye(g, -18.7, -3, st.h > 0.98, 0.7, 0.7); eye(g, -18.7, 1, st.h < 0.02, 0.7, 0.7); if (st.h < 0.6) dashed(g, -18.2, -3, -11, -3, g.muted);
      lead('TURNLEFT', [-19, -7.9], [-17.6, -6.5], [-17.6, y - 1.3]); lead('TURNRIGHT', [-17, -7.9], [-16.4, -7.3], [-16.4, y - 1.3]); lead('ATLEFT', [-15, y - 1.3]); lead('ATRIGHT', [-13, y - 1.3]); lead('GRIP', [-10, y - 0.95]); lead('CLOSED', [-8.6, -7.6], [-8.6, y - 0.95]); lead('OPEN', [-7.4, -7.6], [-7.4, y - 0.95]);
      lead('LIFTUP', [-17, 7.6], [-16.4, 7.6]); lead('LIFTDOWN', [-14, 4.6], [-14.6, 4.6]); g.roundRect(-16.4, 4.1, 1.8, 3.9, 0.2, f, g.bg); g.line(-16.35, 7.6 - 3 * st.h, -14.65, 7.6 - 3 * st.h, f, 1.8); g.line(-15.5, 7.6 - 3 * st.h, -15.5, y + 1.3, f, 2.6); g.text('LIFT', -12.9, 6, { size: 0.55, weight: 700, color: g.muted, rotate: true });
      box(g, -15.15, y, 5.7, 2.6, 'TURN 180°'); g.line(-12.3, y, -10.9, y, f, 3); box(g, -8.9, y, 4, 1.9, 'GRIPPER'); g.circle(-11.6, y - 0.7 * Math.cos(Math.PI * st.tr), 0.17, f, f); tray(g, IN);
      if (st.inn) { const q = st.inn.t, a = Math.min(1, q / 0.6); side(g, q < 0.6 ? -19.6 + (IN + 19.6) * a : IN, q < 0.6 ? -7 : -7 + (D + 7) * ((q - 0.6) / 0.4) ** 2, st.inn.k); } if (st.tray !== null) side(g, IN, st.grip ? y : D, st.tray, (isDown(st.tray) ? -1 : 1) * t);
      const o = 0.75 - 0.5 * st.gr; g.roundRect(-6.9, y - 0.2 - o, 0.9 + 1.7 * st.gr, 0.32, 0.1, f, g.print ? '#ddd' : '#48484a'); g.roundRect(-6.9, y - 0.12 + o, 0.9 + 1.7 * st.gr, 0.32, 0.1, f, g.print ? '#ddd' : '#48484a');
      const here = st.tray !== null && !(st.grip && st.h > 0.03); dashed(g, -6, 1.95, -6, 3.4, g.muted); dashed(g, -4, 1.95, -4, 3.4, g.muted); eye(g, -6, 3.9, here); eye(g, -4, 3.9, here && st.lit?.[s.names.indexOf('RIGHTWAYUP')]); lead('PART', [-6, 4.35]); lead('RIGHTWAYUP', [-4, 4.35]);
      drawArm(g, st, lead, [['VACUUMIN', 13], ['VACUUMOUT', 16], ['VACUUMOK', 19]]); warn(g, st, -5, -5.6);
    },
  });

  /* ---------- III: testing and drilling on a rotary table ---------- */
  const IO3 = pins({ TURNTABLE: [-10, 11, 'TURN', 'TABLE'], EJECT: [-10, -11, 'EJECT'], TESTDOWN: [1, -11, 'TEST', 'DOWN'], CLAMP: [7, -11, 'CLAMP'], DRILLLOWER: [10, -11, 'DRILL', 'LOWER'], DRILLRAISE: [12, -11, 'DRILL', 'RAISE'], DRILLON: [15, -11, 'DRILL', 'ON'] },
    { TABLEINPOSITION: [-3, 11, 'TABLE IN', 'POSITION'], PARTAT1: [-15, -11, 'PART', 'AT 1'], PARTAT3: [-7, -11, 'PART', 'AT 3'], HOLEONTOP: [4, -11, 'HOLE', 'ON TOP'], UP: [22, -7, 'UP'], DOWN: [22, -4, 'DOWN'] }, { in: [-22, 1], out: [22, 1] });
  const TB = { x: -10, y: 1, r: 5 }, slotAt = (i, turn) => { const a = Math.PI + ((i + turn) * Math.PI) / 3; return [TB.x + TB.r * Math.cos(a), TB.y + TB.r * Math.sin(a)]; };
  machine('mps3', {
    name: 'MPS III: drilling', prefix: 'MPS', link: 'boxes', desc: 'A rotary table takes each part, 60° at a time, from place to place: 1 it comes in, 2 a probe tests whether its hole is on top, 3 it is clamped and drilled, 4 it is pushed out. Testing, drilling and pushing out can run at the same time.',
    io: () => IO3, props: [EVERY, ...COLOURS, flip(0.2)],
    tells: { ...TELLS, TURNTABLE: 'The table turns while it is on; it stops where a place is reached', EJECT: 'Pushes the part at place 4 out', TESTDOWN: 'Lowers the probe while it is on', CLAMP: 'Clamps the part at place 3 while it is on', DRILLLOWER: 'Lowers the drill; it stays where it is without a signal', DRILLRAISE: 'Raises the drill; it stays where it is without a signal', DRILLON: 'The drill turns while it is on', TABLEINPOSITION: 'On while the table is exactly at a place', PARTAT1: 'On while a part lies at place 1', PARTAT3: 'On while a part lies at place 3', HOLEONTOP: 'On while the probe is in the part’s hole: it lies the right way up', UP: 'On while it is at the top', DOWN: 'On while it is at the bottom' },
    start: () => ({ ...begin(), at: [null, null, null, null, null, null], tb: 0, test: 0, d: 0, cl: 0, ej: 0, spin: 0 }),
    go(st, u, dt, p, c, el) {
      const [turn, eject, test, clampOn, lower, raise, on] = u, P = st.at; st.on = on; st.spin += on * dt * 14;
      // tools first: the table only turns when none is in a part
      if (turn) { if (st.test > 0.1 || st.d > 0.3 || st.cl > 0.5 || (st.ej > 0.1 && P[3] !== null)) fault(st, 'the table can’t turn while a tool is in a part'); else { st.tb += dt / 0.9; if (st.tb >= 1) { P.unshift(P.pop()); st.tb -= 1; } } } else if (st.tb < 0.06) st.tb = 0; else if (st.tb > 0.94) { P.unshift(P.pop()); st.tb = 0; }
      const home = st.tb < 0.025 || st.tb > 0.985, still = home && !turn, end = P[1] === null || !home ? 1 : isDown(P[1]) ? 0.5 : 0.85; st.test = test ? Math.min(end, st.test + 3 * dt) : Math.max(0, st.test - 3 * dt); st.cl = step(st.cl, clampOn, 4, dt); st.ej = step(st.ej, eject, 4, dt);
      const way = both(st, lower, raise), part = still && P[2] !== null; let to = clamp(st.d + way * dt * (st.d > 0.5 && part && !isDrilled(P[2]) ? 0.6 : 1.4), 0, 1);
      if (way > 0 && part && !isDrilled(P[2]) && to > 0.5 && (!on || st.cl < 0.95)) { to = Math.min(to, Math.max(0.5, st.d)); fault(st, on ? 'the part is not clamped' : 'the drill is not turning'); } st.d = to; if (part && st.d > 0.98 && !isDrilled(P[2])) P[2] += 6;
      if (still && st.ej > 0.7 && P[3] !== null) { leave(st, P[3]); P[3] = null; } const got = comeIn('mps3', st, el, c, p, dt, still && P[0] === null, 0.6); if (got !== undefined) P[0] = got; goOut(st, el, p, dt); falls(st, dt);
      return [home, home && P[0] !== null, home && P[2] !== null, home && P[1] !== null && !isDown(P[1]) && st.test > 0.84, st.d < 0.02, st.d > 0.98].map(Number);
    },
    tell: (st) => told(st),
    draw(g, c, st, p, s) {
      const f = g.fg, lead = leads(g, s, st), P = st.at, L = (n) => st.lit?.[s.names.indexOf(n)], no = (n, x, y, r = 0.5) => { g.circle(x, y, r, g.muted, g.bg); g.text(String(n), x, y, { size: 0.65, weight: 700, color: f, rotate: true }); };
      lane(g, [-19.6, 1], [-17, 1]); waits(g, st, -18.6, 1.9); lane(g, [-3.2, 1], [18.9, 1]); g.circle(TB.x, TB.y, 6.7, f, g.bg);
      for (let i = 0; i < 6; i++) { const [x, y] = slotAt(i, st.tb); g.circle(x, y, 1.3, g.muted); if (P[i] !== null) above(g, x, y, P[i]); }
      [[-15.9, 2.7], [-14.2, -4.36], [-5.8, -4.36], [-4.1, 2.7], [-7.5, 7.7], [-12.5, 7.7]].forEach(([x, y], i) => no(i + 1, x, y, 0.45));
      if (st.inn) above(g, -19.6 + 4.6 * st.inn.t, 1, st.inn.k); for (const o of st.off) above(g, -5 + 24 * o.t, 1, o.k); count(g, st, 19, 2); g.line(TB.x + 1.7, 1, TB.x + 2.4 + 1.6 * st.ej, 1, L('EJECT') ? '#ff9500' : f, 2.6); g.roundRect(TB.x + 0.9, 0.5, 1, 1, 0.15, f, g.bg); lead('EJECT', [-10, -1.6], [-8.6, -1.6], [-8.6, 0.5]);
      lead('TURNTABLE', [-10, 2]); g.circle(TB.x, TB.y, 0.95, f, st.lit?.[0] && !g.print ? GREEN : g.bg); g.text('M', TB.x, TB.y, { size: 0.8, weight: 700, color: f, rotate: true }); const [x5, y5] = slotAt(4, 0); lead('TABLEINPOSITION', [-3, 7]); dashed(g, -3.6, 6.4, x5 + 1.2, y5 + 0.7, g.muted); eye(g, -3, 6.6, L('TABLEINPOSITION'));
      const [x3, y3] = slotAt(2, 0); lead('PARTAT1', [-15, -7.2]); dashed(g, -15, -6.4, -15, -0.3, g.muted); eye(g, -15, -6.8, L('PARTAT1')); lead('PARTAT3', [-7, -7.2]); dashed(g, -7, -6.4, x3, y3 - 1.3, g.muted); eye(g, -7, -6.8, L('PARTAT3'));
      // places 2 and 3 from the side
      const F = -0.6, still = st.tb === 0, T = 1, tip = -4.7 + 3.35 * st.test; no(2, -1, -6.6); lead('TESTDOWN', [T, -7.6]); box(g, T, -6.7, 2.6, 1.8, 'TEST'); g.line(T, -5.8, T, tip, f, 2.6); g.line(T - 0.45, tip, T + 0.45, tip, f, 2); if (still && P[1] !== null) side(g, T, F - PH / 2, P[1]); g.line(T - 2.4, F + 0.05, T + 2.4, F + 0.05, f, 1.2);
      lead('HOLEONTOP', [4, -5.1]); dashed(g, 3.4, -4.6, T + 0.6, -4.6, g.muted); eye(g, 4, -4.65, L('HOLEONTOP'));
      const X = 15, dy = 1.75 * st.d, a = Math.sin(st.spin), bit = -4.15 + dy; no(3, 8.4, -6.9); lead('DRILLLOWER', [10, -7.6]); lead('DRILLRAISE', [12, -7.6]); box(g, 11, -6.5, 3, 2.2, 'LIFT', g.muted); lead('DRILLON', [15, -7.7 + dy]); g.line(12.5, -6.6 + dy, 13.6, -6.6 + dy, f, 2.6); box(g, X, -6.7 + dy, 2.8, 1.9, 'DRILL', st.on && !g.print ? GREEN : f);
      if (still && P[2] !== null) side(g, X, F - PH / 2, P[2]); g.line(X, -5.75 + dy, X, bit + 0.95, f, 1.8); for (let i = 0; i < 4; i++) g.line(X - 0.25 * (st.on ? a : 1), -5.5 + dy + 0.55 * i, X + 0.25 * (st.on ? a : 1), -5.2 + dy + 0.55 * i, f, 1); g.line(X - 2.4, F + 0.05, X + 2.4, F + 0.05, f, 1.2);
      lead('CLAMP', [7, F - 0.85], [9.2, F - 0.85]); box(g, 10.6, F - 0.85, 2.8, 1.1, 'CLAMP', g.muted); const cx = 12.4 + 1.1 * st.cl; g.line(12, F - 0.85, cx, F - 0.85, f, 2.4); g.line(cx, F - 1.4, cx, F - 0.3, f, 2);
      lead('UP', [18.9, -7]); lead('DOWN', [18.1, -4]); eye(g, 18.4, -7, L('UP'), 0.9, 0.8); eye(g, 17.6, -4, L('DOWN'), 0.9, 0.8);
      ['the part comes in', 'test: is the hole on top?', 'the part is clamped and drilled', 'the part is pushed out'].forEach((q, i) => { no(i + 1, 1.5, 3.4 + 1.3 * i, 0.42); g.text(q, 2.4, 3.4 + 1.3 * i, { size: 0.65, align: 'left', color: g.muted, rotate: true }); }); warn(g, st, 11, 5.4);
    },
  });

  /* ---------- IV: handling: a gripper on an axis ---------- */
  const IO4 = pins({ TOPICKUP: [-19, -11, 'TO', 'PICKUP'], TOOUT: [-17, -11, 'TO', 'OUT'], GRIPPEROPEN: [-10, -11, 'GRIPPER', 'OPEN'], GRIPPERDOWN: [-7, -11, 'GRIPPER', 'DOWN'] },
    { ATPICKUP: [-14, -11, 'AT', 'PICKUP'], ATUP: [-5, -11, 'AT', 'UP'], ATDOWN: [-3, -11, 'AT', 'DOWN'], LASER: [-1, -11, 'LASER'], METAL: [1, -11, 'METAL'], ATSLIDE: [3, -11, 'AT', 'SLIDE'], ATOUT: [15, -11, 'AT', 'OUT'], HOLE: [-17, 11, 'HOLE'], PART: [-14, 11, 'PART'], RIGHTWAYUP: [-11, 11, 'RIGHT', 'WAY UP'] }, { in: [-22, 5], out: [22, 5] });
  const PICK = -14, SLIDE = 3, LAST = 15, LOW = 5, HIGH = 0.4;
  machine('mps4', {
    name: 'MPS IV: handling', prefix: 'MPS', link: 'boxes', desc: 'A gripper on an axis takes the parts and puts them on the slide, or hands them to the next station: the program decides which. A laser and a metal sensor in the gripper tell their colour, two sensors below tell which way up they lie and whether a hole is drilled in them.',
    io: () => IO4, props: [EVERY, ...COLOURS, flip(0.25), { key: 'drilled', label: 'Drilled', type: 'range', def: 0.6, min: 0, max: 1, step: 0.05 }],
    tells: { ...TELLS, TOPICKUP: 'Moves the gripper towards where parts are picked up', TOOUT: 'Moves the gripper towards the slide and the next station', GRIPPEROPEN: 'The gripper opens while it is on, and closes by itself', GRIPPERDOWN: 'Lowers the gripper while it is on', ATPICKUP: 'On while the gripper is where parts are picked up', ATSLIDE: 'On while the gripper is over the slide', ATOUT: 'On while the gripper is at the next station', ATUP: 'On while it is at the top', ATDOWN: 'On while it is at the bottom', LASER: 'On while a red or silver part is in the gripper: a black one gives no light back', METAL: 'On while a silver part is in the gripper', RIGHTWAYUP: 'On while the part here lies with its hole on top', HOLE: 'On while a drilled part lies here: the light gets through' },
    start: () => ({ ...begin(), x: -8, z: 0, j: 0, hold: null, tray: null, bin: [0, 0, 0], last: [], slip: null }),
    go(st, u, dt, p, c, el) {
      const [toIn, toOut, open, down] = u, way = both(st, toOut, toIn), pick = Math.abs(st.x - PICK) < 0.4, out = Math.abs(st.x - LAST) < 0.4, slide = Math.abs(st.x - SLIDE) < 1; if (way && st.z > 0.1 && !(way > 0 ? st.x >= LAST : st.x <= PICK)) fault(st, 'the gripper is still down'); else st.x = clamp(st.x + way * 16 * dt, PICK, LAST);
      const shut = pick && st.tray !== null && st.j < 0.8 && st.hold === null, deep = pick || out ? 1 : 0.35; let z = step(st.z, down, 2, dt); if (down && shut && st.z < 0.62 && z >= 0.6) { z = 0.6; fault(st, 'the gripper is closed: it can’t go over the part'); } st.z = down ? Math.min(z, Math.max(deep, st.z)) : z; st.j = step(st.j, open, 5, dt);
      if (st.hold === null && st.tray !== null && pick && st.z > 0.95 && st.j < 0.35) { st.hold = st.tray; st.tray = null; }
      if (st.hold !== null && st.j > 0.5) { const k = st.hold; st.hold = null; if (slide) { st.bin[colourOf(k)]++; st.slip = { k, t: 0 }; } else if (st.z > 0.9 && out) leave(st, k); else if (st.z > 0.9 && pick && st.tray === null) st.tray = k; else lose(st, k, st.x, HIGH + (LOW - HIGH) * st.z); }
      if (st.slip && (st.slip.t += dt / 0.7) >= 1) { st.last = [st.slip.k, ...st.last].slice(0, 2); st.slip = null; } const got = comeIn('mps4', st, el, c, p, dt, st.tray === null && !(pick && st.z > 0.3), 0.6); if (got !== undefined) st.tray = got; goOut(st, el, p, dt); falls(st, dt);
      const sees = st.hold ?? (pick && st.z > 0.9 ? st.tray : null); return [st.x < PICK + 0.05, st.z < 0.02, st.z > 0.98, sees !== null && colourOf(sees) !== 1, sees !== null && colourOf(sees) === 2, Math.abs(st.x - SLIDE) < 0.4, st.x > LAST - 0.05, st.tray !== null && isDrilled(st.tray), st.tray !== null, st.tray !== null && !isDown(st.tray)].map(Number);
    },
    tell: (st) => [['On the slide', countOf(st.bin)], ...told(st)],
    draw(g, c, st, p, s) {
      const f = g.fg, lead = leads(g, s, st), L = (n) => st.lit?.[s.names.indexOf(n)], x = st.x, y = HIGH + (LOW - HIGH) * st.z, R = -6, base = LOW + PH / 2;
      lane(g, [-19.6, LOW], [-16.3, LOW]); waits(g, st, -18.6, LOW + 0.9); lane(g, [17.3, LOW], [18.9, LOW]); g.roundRect(-16.6, R - 0.35, 35.6, 0.7, 0.15, f, g.bg); box(g, -18.3, R, 3.4, 2, 'AXIS'); lead('TOPICKUP', [-19, R - 1]); lead('TOOUT', [-17, R - 1]);
      for (const [n, q] of [['ATPICKUP', PICK], ['ATSLIDE', SLIDE], ['ATOUT', LAST]]) { lead(n, [q, -7.7]); eye(g, q, -7.35, L(n), 1.15, 0.7); dashed(g, q, -7, q, R - 0.35, g.muted, 0.15); }
      // the gripper's signals go to it in a cable, which moves with it
      const C = [-10, -7, -5, -3, -1, 1], names = ['GRIPPEROPEN', 'GRIPPERDOWN', 'ATUP', 'ATDOWN', 'LASER', 'METAL']; names.forEach((n, i) => lead(n, [C[i], -7.9])); g.line(-10.2, -7.9, 1.2, -7.9, g.muted, 1.4); g.shape((q) => { q.moveTo(-5.5, -7.9); q.bezierCurveTo(-5.5, -6.9, x, -7.9, x, R - 0.9); }, g.muted);
      tray(g, PICK, 4, base); tray(g, LAST, 4, base); g.poly([[SLIDE - 2.2, 2.2], [SLIDE + 1.8, 7.6], [SLIDE + 5.8, 7.6]], f); g.line(SLIDE + 2.2, 2.2, SLIDE + 5.8, 7.0, f); g.text(String(st.bin[0] + st.bin[1] + st.bin[2]), SLIDE + 6.7, 7.2, { size: 0.7, weight: 600, color: g.muted, rotate: true });
      const down = (t) => [SLIDE + 0.1 + 3.4 * t, 2.7 + 4 * t]; st.last.forEach((k, i) => side(g, ...down(1 - 0.45 * i), k)); if (st.slip) side(g, ...down(st.slip.t), st.slip.k); if (st.tray !== null) side(g, PICK, LOW, st.tray); if (st.inn) side(g, -19.6 + (PICK + 19.6) * st.inn.t, LOW, st.inn.k); for (const o of st.off) side(g, LAST + 5 * Math.max(0, o.t - 0.3), LOW, o.k); count(g, st, LAST, LOW + 1.6);
      eye(g, PICK, 7.1, L('PART')); dashed(g, PICK, 6.6, PICK, base + 0.1, g.muted); lead('PART', [PICK, 7.55]); for (const [n, q, to] of [['HOLE', -17, PICK - 0.3], ['RIGHTWAYUP', -11, PICK + 0.8]]) { eye(g, q, 7.1, L(n)); dashed(g, q + 0.6 * Math.sign(PICK - q), 6.8, to, base + 0.1, g.muted); lead(n, [q, 7.55]); }
      g.roundRect(x - 2, R - 0.9, 4, 1.8, 0.2, f, g.bg); g.roundRect(x - 0.7, R + 0.9, 1.4, 2.4, 0.15, f, g.bg); g.line(x, R + 1.6, x, y - 3, f, 2.6); g.line(x - 0.65, R + 1.3 + 1.6 * st.z, x + 0.65, R + 1.3 + 1.6 * st.z, f, 1.8); if (st.hold !== null) side(g, x, y, st.hold); const o = 1.65 + 0.45 * st.j; for (const q of [-1, 1]) g.poly([[x + q * 1.1, y - 1.9], [x + q * o, y - 1.4], [x + q * o, y + 0.6]], f), g.line(x + q * o, y - 1.4, x + q * o, y + 0.6, f, 2.4);
      box(g, x, y - 2.45, 3.4, 1.2, 'GRIPPER'); eye(g, x - 3, y - 0.2, L('LASER'), 0.9, 0.8); eye(g, x + 3, y - 0.2, L('METAL'), 0.9, 0.8); g.text('L', x - 3, y - 0.2, { size: 0.5, weight: 700, color: f, rotate: true }); g.text('M', x + 3, y - 0.2, { size: 0.5, weight: 700, color: f, rotate: true }); warn(g, st, x, -4);
    },
  });

  /* ---------- V: sorting onto three slides ---------- */
  const IO5 = pins({ STOPPERBACK: [-8, -11, 'STOPPER', 'BACK'], GATE1OUT: [-3, -11, 'GATE 1', 'OUT'], GATE2OUT: [5, -11, 'GATE 2', 'OUT'], BELTON: [17, -11, 'BELT', 'ON'] },
    { PART: [-17, -11, 'PART'], METAL: [-13, -11, 'METAL'], NOTBLACK: [-11, -11, 'NOT', 'BLACK'], GATE1ATIN: [-1, -11, 'AT', 'IN'], GATE1ATOUT: [1, -11, 'AT', 'OUT'], GATE2ATIN: [7, -11, 'AT', 'IN'], GATE2ATOUT: [9, -11, 'AT', 'OUT'], SLIDEFULL: [-5, 11, 'SLIDE', 'FULL'] }, { in: [-22, -2] });
  const BY = -2, STOP = -9.35, SL = [-1, 7, 14], ROOM = 4, slY = (i) => 7 - 2.1 * i, slHit = (c, q) => (q[1] > -0.4 && q[1] < 8.4 ? SL.findIndex((x) => Math.abs(q[0] - x) < 1.6) : -1);
  machine('mps5', {
    name: 'MPS V: sorting', prefix: 'MPS', link: 'boxes', desc: 'A belt carries the parts to a stopper, where two sensors tell what they are. Then a gate leads each onto its slide; what no gate takes goes on to the last one. A light barrier across the slides sees when one is full. Tap a slide to empty it.',
    io: () => IO5, props: [EVERY, ...COLOURS, flip(0), { key: 'v', label: 'Belt speed', unit: 'm/s', def: 0.4, min: 0 }, { key: 'clear', label: 'A full slide is emptied after', unit: 's', def: 3, min: 0 }],
    tells: { ...TELLS, STOPPERBACK: 'Pulls the stopper back while it is on, and lets a part through', GATE: 'Leads the parts onto its slide while it is on', GATEOUT: 'Leads the parts onto its slide while it is on', BELTON: 'The belt runs while it is on', PART: 'On while a part passes the start of the belt', METAL: 'On while a silver part is at the stopper', NOTBLACK: 'On while a red or silver part is at the stopper', GATEATIN: 'On while the gate is back: parts pass it', GATEATOUT: 'On while the gate is out', SLIDEFULL: 'On while a part breaks the light barrier: one that slides past it, or the last on a full slide' },
    more: { interactive: true, grabs: (c, q) => slHit(c, q) >= 0, interact(c, phase, pos) { const i = slHit(c, pos); if (phase === 'down') { if (i < 0) return false; c._empty = i + 1; return true; } return phase === 'up' && i >= 0; } },
    start: () => ({ ...begin(), box: [], s: 0, g: [0, 0], bin: [[], [], []], all: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], full: [0, 0, 0], x: 0 }),
    go(st, u, dt, p, c, el) {
      const [back, g1, g2, on] = u, V = on * p.v * 20 * dt; st.x = (st.x + V) % 1000; st.s = step(st.s, back, 10, dt); [g1, g2].forEach((v, i) => { st.g[i] = step(st.g[i], v, 4, dt); }); if (c._empty) { st.bin[c._empty - 1] = []; c._empty = 0; }
      st.box.sort((a, b) => b.x - a.x); let ahead = Infinity;      // (each no further than the one ahead of it, the stopper and its own slide let it)
      for (const b of st.box) { if (b.on !== undefined) continue; let x = Math.min(b.x + V, ahead - 2.1); if (b.x <= STOP + 0.01 && st.s < 0.6) x = Math.min(x, STOP); const i = SL.findIndex((q, j) => b.x <= q && x >= q && (j > 1 || st.g[j] > 0.5)); if (i >= 0) { x = SL[i]; if (st.bin[i].length + st.box.filter((q) => q.on === i).length < ROOM) { b.on = i; b.y = BY; } else fault(st, 'the slide is full'); } b.x = Math.max(b.x, x); if (b.on === undefined) ahead = b.x; }
      for (const b of st.box) if (b.on !== undefined) b.y += 9 * dt; st.box = st.box.filter((b) => { if (b.on === undefined || b.y < slY(st.bin[b.on].length)) return true; st.bin[b.on].push(b.k); st.all[b.on][colourOf(b.k)]++; return false; });
      st.bin.forEach((l, i) => { st.full[i] = l.length >= ROOM ? st.full[i] + dt : 0; if (p.clear > 0 && st.full[i] >= p.clear) { st.bin[i] = []; st.full[i] = 0; } });
      const free = !st.box.some((b) => b.on === undefined && b.x < -16.6), got = comeIn('mps5', st, el, c, p, dt, free, 0.1); if (got !== undefined) st.box.push({ k: got, x: -18.8 }); falls(st, dt); const at = st.box.find((b) => b.on === undefined && Math.abs(b.x - STOP) < 0.4)?.k ?? 1;
      return [st.box.some((b) => b.on === undefined && Math.abs(b.x + 17) < 0.9), colourOf(at) === 2, colourOf(at) !== 1, st.g[0] < 0.02, st.g[0] > 0.98, st.g[1] < 0.02, st.g[1] > 0.98, st.bin.some((l) => l.length >= ROOM) || st.box.some((b) => b.on !== undefined && Math.abs(b.y - 1.3) < 1)].map(Number);
    },
    tell: (st) => [...st.all.map((l, i) => [`Slide ${i + 1}`, countOf(l)]), ...told(st).slice(1)],
    draw(g, c, st, p, s) {
      const f = g.fg, lead = leads(g, s, st), L = (n) => st.lit?.[s.names.indexOf(n)], H = 1.35; waits(g, st, -18.8, 0);
      SL.forEach((x, i) => { g.poly([[x - 1.35, BY + H], [x - 1.35, 8.1], [x + 1.35, 8.1], [x + 1.35, BY + H]], f); st.bin[i].forEach((k, j) => above(g, x, slY(j), k)); const n = st.all[i][0] + st.all[i][1] + st.all[i][2]; g.text(String(n), x + 2.1, 7.7, { size: 0.65, weight: 600, color: g.muted, rotate: true }); });
      g.roundRect(-19.9, BY - H, 35.5, 2 * H, 0.35, f, g.bg); const w = 1.8, o = ((st.x % w) + w) % w; for (let x = -19.7 + o; x < 15; x += w) g.poly([[x, BY - 0.7], [x + 0.3, BY], [x, BY + 0.7]], g.muted); for (const b of st.box) above(g, b.x, b.on === undefined ? BY : b.y, b.k);
      // sensors, stopper, gates
      lead('PART', [-17, -6]); eye(g, -17, -5.6, L('PART')); dashed(g, -17, -5.1, -17, BY - 0.7, g.muted); lead('METAL', [-13, -6]); eye(g, -13, -5.6, L('METAL')); dashed(g, -12.7, -5.1, -10, BY - 0.8, g.muted); lead('NOTBLACK', [-11, -6]); eye(g, -11, -5.6, L('NOTBLACK')); dashed(g, -10.8, -5.1, -9.5, BY - 0.9, g.muted);
      lead('STOPPERBACK', [-8, -6.6]); g.roundRect(-8.8, -6.6, 1.6, 2, 0.2, f, g.bg); g.line(-8, -4.6, -8, BY + 1 - 2.6 * st.s, f, 4);
      [0, 1].forEach((i) => { const x = SL[i], n = i + 1, q = 0.62 * st.g[i], X = x - 1.8, Y = BY - H - 0.1; lead(`GATE${n}OUT`, [x - 2, -6.7]); lead(`GATE${n}ATIN`, [x, -6.7]); lead(`GATE${n}ATOUT`, [x + 2, -6.7]); box(g, x, -5.9, 5, 1.6, `GATE ${n}`); g.line(X, -5.1, X, Y, f, 2); g.line(X, Y, X + 3.9 * Math.cos(q), Y + 3.9 * Math.sin(q), f, 2.6); g.circle(X, Y, 0.25, f, g.bg); for (const [a, k] of [[x + 0.35, st.g[i] < 0.02], [x + 1.95, st.g[i] > 0.98]]) lampOn(g, a, -4.7, 0.22, '48,209,88', k); });
      lead('BELTON', [17, BY - 1.1]); g.line(15.6, BY, 16, BY, f, 2.6); g.circle(17, BY, 1.1, f, L('BELTON') && !g.print ? GREEN : g.bg); g.text('M', 17, BY, { size: 0.85, weight: 700, color: f, rotate: true });
      const full = L('SLIDEFULL'); lead('SLIDEFULL', [-5, 1.75]); eye(g, -5, 1.3, full); dashed(g, -4.4, 1.3, 16.6, 1.3, full ? '#ff453a' : 'rgba(255,69,58,0.55)'); g.roundRect(16.6, 0.8, 0.3, 1, 0.05, f, f); warn(g, st, 19, 4);
    },
  });
}
