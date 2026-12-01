/* Selbst modellierte PKW: Karosserie und Kabine werden aus Querschnitts-Splines gelooft (Superellipsen-Profile),
   Radhäuser sind in den Profilen ausgespart, Räder mit Reifenprofil, Felgen mit Speichen, Bremsscheibe/Sattel.
   Keine fremden Modelle, keine Marken – alle Namen fiktiv. Y=0 ist die Fahrbahn (Reifen-Unterkante). */
const Cars = (() => {
  const C = { defs: [], loaded: {}, tpl: {} };
  const M = 24;                                   // Punkte pro Querschnitt (Dach = Quads 5,6 → Lack)
  // ---------- Hilfen ----------
  function spline(tab, col, t) {                   // kubisch-hermitesche Interpolation (Cardinal) über Zeilen [t, v1, v2 …]
    const n = tab.length; if (t <= tab[0][0]) return tab[0][col]; if (t >= tab[n - 1][0]) return tab[n - 1][col];
    let i = 0; while (i < n - 2 && t > tab[i + 1][0]) i++;
    const p0 = tab[Math.max(i - 1, 0)], p1 = tab[i], p2 = tab[i + 1], p3 = tab[Math.min(i + 2, n - 1)];
    const h = p2[0] - p1[0], u = (t - p1[0]) / h;
    const m1 = (p2[col] - p0[col]) / (p2[0] - p0[0]) * h, m2 = (p3[col] - p1[col]) / (p3[0] - p1[0]) * h;
    const u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * p1[col] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[col] + (u3 - u2) * m2;
  }
  function loft(st, section) {                     // st: Stationen [{z,...}] -> BufferGeometry (offene Enden werden mit Fächer geschlossen)
    const pos = [], idx = [];
    st.forEach(s => { for (let j = 0; j < M; j++) { const p = section(s, j / M * Math.PI * 2); pos.push(p[0], p[1], s.z); } });
    const groups = { all: [], roof: [] };
    for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < M; j++) {
      const a = i * M + j, b = i * M + (j + 1) % M, c = (i + 1) * M + j, d = (i + 1) * M + (j + 1) % M;
      const g = (j === 4 || j === 5 || j === 6 || j === 7) ? groups.roof : groups.all; g.push(a, b, c, b, d, c);
    }
    const capC = (i, front) => { let cx = 0, cy = 0; for (let j = 0; j < M; j++) { cx += pos[(i * M + j) * 3]; cy += pos[(i * M + j) * 3 + 1]; } pos.push(cx / M, cy / M, st[i].z); const ci = pos.length / 3 - 1;
      for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M; groups.all.push(...(front ? [ci, a, b] : [ci, b, a])); } };
    capC(st.length - 1, true); capC(0, false);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const all = groups.all.concat(groups.roof); geo.setIndex(all); geo.addGroup(0, groups.all.length, 0); geo.addGroup(groups.all.length, groups.roof.length, 1);
    geo.computeVertexNormals(); return geo;
  }
  const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);

  // ---------- Modelldefinitionen (Tabellen: t = 0 Heck … 1 Front) ----------
  // Proportionen nach Fotos/Maßen realer Vorbilder (nur Referenz, keine Modelle): GT-Coupé mit Fließheck (911-Klasse), Mittelmotor-Keil (Huracán-Klasse),
  // Kompaktsportler (Golf-GTI-Klasse), Sportlimousine (M3-Klasse). Tabellen: t = 0 Heck … 1 Front.
  C.defs = [
    { id: 'falke', name: 'Falke GT', cls: 'Supersportwagen', L: 4.52, W: 1.94, r: 0.36, tw: 0.33, axF: 0.80, axR: 0.205, roof: 1.17, wing: 'big', stats: { speed: 0.95, accel: 0.9, grip: 0.8 },
      body: [[0, .74, .30, .70, .02], [.03, .90, .22, .82, .02], [.12, 1, .16, .90, .04], [.28, 1, .14, .88, .04], [.50, 1, .13, .82, .04], [.68, .99, .13, .80, .03], [.78, .97, .13, .72, .03], [.88, .86, .14, .60, .03], [.95, .66, .15, .50, .02], [1, .34, .16, .42, .01]],
      cab: [[.30, .60, .0], [.38, .72, 1.05], [.48, .78, 1.17], [.58, .78, 1.14], [.66, .74, 1.02], [.74, .68, .0]] },
    { id: 'ventura', name: 'Ventura RS', cls: 'GT-Coupé', L: 4.52, W: 1.85, r: 0.35, tw: 0.29, axF: 0.85, axR: 0.24, roof: 1.30, wing: 'duck', stats: { speed: 0.85, accel: 0.78, grip: 0.86 },
      body: [[0, .80, .30, .80, .02], [.03, .92, .22, .92, .03], [.10, .98, .17, .97, .04], [.24, 1, .14, .95, .04], [.45, 1, .14, .88, .03], [.62, 1, .14, .90, .04], [.70, .99, .14, .96, .04], [.80, .96, .15, .86, .04], [.90, .84, .17, .72, .03], [.96, .64, .20, .60, .02], [1, .34, .22, .50, .01]],
      cab: [[.12, .62, .0], [.20, .74, 1.12], [.32, .80, 1.26], [.44, .80, 1.30], [.55, .78, 1.25], [.64, .72, 1.10], [.72, .66, .0]] },
    { id: 'pulse', name: 'Pulse R', cls: 'Hot Hatch', L: 4.30, W: 1.80, r: 0.335, tw: 0.25, axF: 0.83, axR: 0.15, roof: 1.46, wing: 'roof', stats: { speed: 0.65, accel: 0.8, grip: 0.95 },
      body: [[0, .82, .30, .96, .02], [.03, .94, .22, 1.0, .03], [.12, 1, .17, 1.0, .03], [.40, 1, .15, .96, .03], [.65, 1, .15, .94, .03], [.78, .99, .15, .98, .03], [.86, .88, .16, .90, .03], [.95, .70, .18, .80, .02], [1, .40, .20, .70, .01]],
      cab: [[.02, .72, .0], [.06, .78, 1.22], [.14, .82, 1.40], [.30, .84, 1.46], [.55, .82, 1.44], [.66, .78, 1.30], [.74, .70, 1.05], [.78, .66, .0]] },
    { id: 'bora', name: 'Bora S', cls: 'Sport-Limousine', L: 4.80, W: 1.90, r: 0.345, tw: 0.28, axF: 0.80, axR: 0.19, roof: 1.43, wing: 'lip', stats: { speed: 0.8, accel: 0.7, grip: 0.75 },
      body: [[0, .84, .28, .98, .02], [.04, .94, .20, 1.0, .02], [.14, 1, .16, 1.0, .03], [.30, 1, .15, .98, .03], [.55, 1, .15, .96, .03], [.74, .99, .15, .98, .03], [.86, .88, .16, .90, .03], [.95, .70, .18, .78, .02], [1, .40, .20, .66, .01]],
      cab: [[.20, .66, .0], [.26, .78, 1.20], [.36, .84, 1.38], [.52, .84, 1.43], [.62, .80, 1.32], [.70, .72, 1.10], [.74, .66, .0]] },
  ];
  C.def = id => C.defs.find(d => d.id === id) || C.defs[0];

  // ---------- Materialien ----------
  const mats = {};
  function sharedMats() {
    if (mats.tire) return mats;
    mats.tire = new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: 0.92, metalness: 0, side: THREE.DoubleSide });
    mats.rim = new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.2, metalness: 1, envMapIntensity: 1.6 });
    mats.rimDark = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.4, metalness: 0.9 });
    mats.disc = new THREE.MeshStandardMaterial({ color: 0x6d6f73, roughness: 0.5, metalness: 0.9 });
    mats.caliper = new THREE.MeshStandardMaterial({ color: 0xd01a14, roughness: 0.4, metalness: 0.3 });
    mats.glass = new THREE.MeshPhysicalMaterial({ color: 0x0b1015, roughness: 0.05, metalness: 0.9, envMapIntensity: 1.1, clearcoat: 1, clearcoatRoughness: 0.02 });
    mats.trim = new THREE.MeshStandardMaterial({ color: 0x0e0f11, roughness: 0.55, metalness: 0.25 });
    mats.chrome = new THREE.MeshStandardMaterial({ color: 0xdadde2, roughness: 0.12, metalness: 1, envMapIntensity: 1.6 });
    mats.arch = new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 1, metalness: 0 });
    return mats;
  }

  // ---------- Räder ----------
  function wheelGeo(r, tw) {
    const g = {};
    const prof = []; const sw = tw / 2, rim = r * 0.68;
    prof.push(new THREE.Vector2(rim, -sw * 0.95), new THREE.Vector2(r * 0.86, -sw), new THREE.Vector2(r * 0.97, -sw * 0.82), new THREE.Vector2(r, -sw * 0.45), new THREE.Vector2(r, sw * 0.45), new THREE.Vector2(r * 0.97, sw * 0.82), new THREE.Vector2(r * 0.86, sw), new THREE.Vector2(rim, sw * 0.95));
    g.tire = new THREE.LatheGeometry(prof, 28).rotateZ(Math.PI / 2);           // Achse = X
    // Tread-Rillen: dunkle Ringe auf der Lauffläche
    g.tread = new THREE.TorusGeometry(r * 0.995, 0.006, 4, 28).rotateY(Math.PI / 2);
    g.barrel = new THREE.CylinderGeometry(rim, rim, tw * 0.82, 24, 1, true).rotateZ(Math.PI / 2);
    g.face = new THREE.CylinderGeometry(rim * 0.99, rim * 0.99, 0.02, 24, 1, true).rotateZ(Math.PI / 2); g.lip = new THREE.TorusGeometry(rim * 0.97, 0.014, 6, 28).rotateY(Math.PI / 2);
    g.spoke = new THREE.BoxGeometry(0.03, rim * 0.9, rim * 0.17);
    g.hub = new THREE.CylinderGeometry(rim * 0.17, rim * 0.17, 0.04, 16).rotateZ(Math.PI / 2);
    g.disc = new THREE.CylinderGeometry(rim * 0.86, rim * 0.86, 0.025, 24).rotateZ(Math.PI / 2);
    g.caliper = new THREE.BoxGeometry(0.06, rim * 0.5, rim * 0.34);
    return g;
  }
  function makeWheel(def, side, front, m) {
    const g = def._wg || (def._wg = wheelGeo(def.r, def.tw)), r = def.r, tw = def.tw, rim = r * 0.68;
    const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.add(spin);
    spin.add(new THREE.Mesh(g.tire, m.tire)); const tr = new THREE.Mesh(g.tread, m.trim); tr.position.x = 0; spin.add(tr);
    const t2 = tr.clone(); t2.position.x = tw * 0.2; spin.add(t2); const t3 = tr.clone(); t3.position.x = -tw * 0.2; spin.add(t3);
    spin.add(new THREE.Mesh(g.barrel, m.rimDark));
    const fx = side * (tw * 0.41);                                              // Felgenfläche außen
    const face = new THREE.Mesh(g.face, m.rimDark); face.position.x = fx - side * 0.015; spin.add(face); const lip = new THREE.Mesh(g.lip, m.rim); lip.position.x = fx; spin.add(lip);
    for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(g.spoke, m.rim); const a = i / 5 * Math.PI * 2; s.position.set(fx + side * 0.012, Math.cos(a) * rim * 0.5, Math.sin(a) * rim * 0.5); s.rotation.x = -a; spin.add(s); }
    const hub = new THREE.Mesh(g.hub, m.chrome); hub.position.x = fx + side * 0.02; spin.add(hub);
    const disc = new THREE.Mesh(g.disc, m.disc); disc.position.x = side * tw * 0.3; spin.add(disc);
    const cal = new THREE.Mesh(g.caliper, m.caliper); cal.position.set(side * tw * 0.3, rim * 0.28, front ? rim * 0.2 : -rim * 0.2); pivot.add(cal);
    return { pivot, spin };
  }

  // ---------- Aufbau ----------
  function build(def) {
    const L = def.L, W = def.W, hw = W / 2, r = def.r, zf = (def.axF - 0.5) * L, zr = (def.axR - 0.5) * L, ra = r * 1.14;
    const N = 96, st = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, z = (t - 0.5) * L;
      let w = spline(def.body, 1, t) * hw, yb = spline(def.body, 2, t), ys = spline(def.body, 3, t), cr = spline(def.body, 4, t);
      for (const zc of [zf, zr]) { const dz = Math.abs(z - zc); if (dz < ra) yb = Math.max(yb, r + Math.sqrt(ra * ra - dz * dz) * 0.96); }
      yb = Math.min(yb, ys - 0.07);
      st.push({ z, w, yb, ys, cr, t });
    }
    const bodySec = (s, a) => { const c = Math.cos(a), sn = Math.sin(a), n = sn >= 0 ? 7 : 9; const px = spow(c, 2 / n), py = spow(sn, 2 / n), yc = (s.yb + s.ys) / 2, hh = (s.ys - s.yb) / 2; let y = yc + py * hh; if (sn > 0) y += s.cr * 0.3 * (1 - px * px) * sn; return [px * s.w, y]; };
    const bodyGeo = loft(st, bodySec);
    // Kabine
    const t0 = def.cab[0][0], t1 = def.cab[def.cab.length - 1][0], cst = [], K = 44;
    for (let i = 0; i <= K; i++) {
      const t = t0 + (t1 - t0) * i / K, z = (t - 0.5) * L, bw = spline(def.body, 1, t) * hw, ys = spline(def.body, 3, t);
      let top = spline(def.cab, 2, t), wf = spline(def.cab, 1, t); const base = ys - 0.04; if (top < base + 0.06) top = base + 0.06;
      cst.push({ z, w: bw * wf * 0.93, yb: base, ys: Math.max(top, base + 0.06), cr: 0.006, t });
    }
    const cabSec = (s, a) => { const c = Math.cos(a), sn = Math.sin(a); const px = spow(c, 0.5), py = spow(sn, 0.42), yc = (s.yb + s.ys) / 2, hh = (s.ys - s.yb) / 2; const tum = 1 - 0.17 * Math.max(0, sn); const y = sn > 0 ? yc + py * hh + s.cr * sn : s.yb - 0.0 + (py + 1) * 0.001; return [px * s.w * tum, sn > 0 ? y : s.yb]; };
    const cabGeo = loft(cst, cabSec);
    return { bodyGeo, cabGeo, st, zf, zr };
  }

  C.load = () => Promise.resolve(true);
  C.preload = C.load;
  C.defs.forEach(d => { C.loaded[d.id] = true; });
  C.paints = [0xd7261e, 0x1f4fd8, 0xf2b705, 0x16a34a, 0x7c3aed, 0xf97316, 0xe5e7eb, 0x111827, 0x06b6d4];

  C.instance = function (id, colorHex) {
    const def = C.def(id), m = sharedMats();
    const tpl = C.tpl[id] || (C.tpl[id] = build(def));
    const car = new THREE.Group(), L = def.L, W = def.W, hw = W / 2;
    const paint = new THREE.MeshPhysicalMaterial({ color: colorHex != null ? colorHex : 0xd7261e, roughness: 0.3, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.5 });
    paint.color.convertSRGBToLinear();
    const body = new THREE.Mesh(tpl.bodyGeo, [paint, paint]); car.add(body);
    const cab = new THREE.Mesh(tpl.cabGeo, [m.glass, paint]); car.add(cab);
    const ud = { wheels: [], model: id, wheelRadius: def.r, wbF: tpl.zf, wbR: tpl.zr, paint };
    // Räder
    const stAt = z => tpl.st.reduce((b, s) => Math.abs(s.z - z) < Math.abs(b.z - z) ? s : b);
    [[tpl.zf, true], [tpl.zr, false]].forEach(([zc, front]) => {
      const s = stAt(zc + def.r * 1.4), xw = s.w - def.tw * 0.5 + 0.015;
      [-1, 1].forEach(side => {
        const w = makeWheel(def, side, front, m); w.pivot.position.set(side * xw, def.r, zc); car.add(w.pivot);
        ud.wheels.push({ pivot: w.pivot, mesh: w.spin, front, side });
      });
    });
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); car.add(o); return o; };
    const zFront = L / 2, zRear = -L / 2, ysF = spline(def.body, 3, 0.93), ysR = spline(def.body, 3, 0.06);
    // Scheinwerfer (emissiv, HDR für Bloom), Grill, Splitter
    const hlMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.5, 2.2) });
    [-1, 1].forEach(s => { add(new THREE.BoxGeometry(0.36, 0.055, 0.2), hlMat, s * hw * 0.66, ysF - 0.05, zFront - 0.42, -0.35, s * 0.25, 0); });
    add(new THREE.BoxGeometry(hw * 1.25, 0.16, 0.08), m.trim, 0, spline(def.body, 2, 0.97) + 0.2, zFront - 0.07);
    [-1, 1].forEach(s => add(new THREE.BoxGeometry(0.34, 0.09, 0.07), m.trim, s * hw * 0.72, spline(def.body, 2, 0.96) + 0.2, zFront - 0.12));
    add(new THREE.BoxGeometry(W * 0.92, 0.025, 0.34), m.trim, 0, spline(def.body, 2, 0.97) + 0.02, zFront - 0.2);                 // Frontsplitter
    // Rückleuchtenband + Diffusor + Auspuff
    const tlMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.03, 0.02) });
    add(new THREE.BoxGeometry(W * 0.78, 0.07, 0.05), tlMat, 0, ysR - 0.1, zRear + 0.06, 0.35, 0, 0);
    add(new THREE.BoxGeometry(W * 0.7, 0.03, 0.4), m.trim, 0, spline(def.body, 2, 0.02) + 0.03, zRear + 0.2, -0.28, 0, 0);
    [-1, 1].forEach(s => { add(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 14).rotateX(Math.PI / 2), m.chrome, s * hw * 0.42, spline(def.body, 2, 0.02) + 0.1, zRear + 0.02); });
    // Seitenschweller + Spiegel
    [-1, 1].forEach(s => {
      const sz = (tpl.zf + tpl.zr) / 2, sw = stAt(sz).w;
      add(new THREE.BoxGeometry(0.06, 0.07, (tpl.zf - tpl.zr) * 0.62), m.trim, s * (sw - 0.02), 0.2, sz);
      const t = def.cab[def.cab.length - 1][0] - 0.05; const mz = (t - 0.5) * L, mw = spline(def.body, 1, t) * hw;
      add(new THREE.BoxGeometry(0.16, 0.09, 0.1), paint, s * (mw * 0.95), spline(def.body, 3, t) + 0.1, mz);
    });
    // Türfugen, Griffe, Seitenlufteinlass, Haubenentlüftung
    [-1, 1].forEach(s => {
      const z0 = ((def.cab[1][0] + 0.02) - 0.5) * L, z1 = ((def.cab[def.cab.length - 2][0] - 0.02) - 0.5) * L, sw0 = stAt(z0).w, sw1 = stAt(z1).w, ymid = (stAt(z0).yb + stAt(z0).ys) / 2;
      [[z0, sw0], [z1, sw1]].forEach(([z, w]) => add(new THREE.BoxGeometry(0.012, 0.36, 0.012), m.trim, s * (w * 0.985), ymid + 0.02, z));
      add(new THREE.BoxGeometry(0.012, 0.012, (z0 - z1) * 0.98), m.trim, s * (sw0 * 0.985), stAt(z0).ys - 0.08, (z0 + z1) / 2);
      add(new THREE.BoxGeometry(0.02, 0.025, 0.14), m.chrome, s * (stAt((z0 + z1) / 2).w * 0.99), stAt(z0).ys - 0.14, (z0 + z1) / 2 + 0.2);
      if (def.id === 'falke') add(new THREE.BoxGeometry(0.03, 0.2, 0.6), m.arch, s * (stAt(tpl.zr + 0.9).w * 0.985), (stAt(tpl.zr + 0.9).yb + stAt(tpl.zr + 0.9).ys) / 2, tpl.zr + 0.95);
    });
    add(new THREE.BoxGeometry(hw * 0.6, 0.012, 0.5), m.trim, 0, spline(def.body, 3, 0.82) + 0.035 + spline(def.body, 4, 0.82) * 0.7, (0.82 - 0.5) * L);
    // Heckflügel
    const wy = spline(def.body, 3, 0.07);
    if (def.wing === 'big') { add(new THREE.BoxGeometry(W * 0.94, 0.04, 0.4), m.trim, 0, wy + 0.28, zRear + 0.2, 0.05, 0, 0); [-1, 1].forEach(s => add(new THREE.BoxGeometry(0.05, 0.3, 0.2), m.trim, s * hw * 0.55, wy + 0.12, zRear + 0.22)); [-1, 1].forEach(s => add(new THREE.BoxGeometry(0.03, 0.14, 0.44), paint, s * W * 0.47, wy + 0.28, zRear + 0.2)); }
    else if (def.wing === 'duck') add(new THREE.BoxGeometry(W * 0.8, 0.05, 0.22), paint, 0, wy + 0.04, zRear + 0.18, 0.25, 0, 0);
    else if (def.wing === 'roof') add(new THREE.BoxGeometry(W * 0.76, 0.05, 0.3), paint, 0, spline(def.cab, 2, 0.12) - 0.04, (0.08 - 0.5) * L + 0.1, 0.35, 0, 0);
    else add(new THREE.BoxGeometry(W * 0.7, 0.035, 0.16), paint, 0, wy + 0.025, zRear + 0.12, 0.2, 0, 0);
    // Kennzeichen-Platte (hinten/vorn neutral)
    add(new THREE.BoxGeometry(0.36, 0.1, 0.01), new THREE.MeshStandardMaterial({ color: 0xdddddd, roughness: 0.6 }), 0, wy - 0.12, zRear + 0.015);
    car.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    const flame = World.makeFlame(); flame.position.z = zRear; car.add(flame);
    const shadow = World.makeShadow(L * 0.98, W * 1.04); car.add(shadow);
    ud.flame = flame; ud.shadow = shadow; ud.brakeOn = false;
    ud.setBrake = on => { tlMat.color.setRGB(on ? 3.0 : 0.5, on ? 0.12 : 0.03, on ? 0.06 : 0.02); ud.brakeOn = on; };
    ud.setLights = on => { hlMat.color.setRGB(on ? 3.4 : 2.0, on ? 3.2 : 1.9, on ? 2.8 : 1.7); };
    car.userData = ud;
    // Größe für Garage/Kollision
    ud.length = L; ud.width = W; ud.def = def;
    return car;
  };
  return C;
})();
