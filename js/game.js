/* Spiellogik v3: Fixed-Timestep (60 Hz) + Render-Interpolation, Arcade-Fahrmodell im Streckenraum (s = Strecke, d = seitlicher Versatz),
   Getriebe/Drehzahl, KI, Menüfluss über 3D-Szene (Hauptmenü → Garage → Rennen einrichten → Rennen → Ergebnis), Gamepad/Touch/Tastatur. */
(() => {
  const $ = id => document.getElementById(id);
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  const mobile = isTouch && Math.min(screen.width, screen.height) < 900;
  const NCARS = 6, VMAX = 72, ROAD_HALF = Track.ROAD_W / 2, WALL = ROAD_HALF + 9, H = 1 / 60;
  const GEAR_TOP = [20, 34, 47, 58, 68, 80];           // m/s bei Drehzahlbegrenzer je Gang
  const PAINTS = [0xd7261e, 0x1f4fd8, 0xf2b705, 0x16a34a, 0x7c3aed, 0xf97316, 0xe5e7eb, 0x111827, 0x06b6d4];
  const AI_NAMES = ['Ansel', 'Muir', 'Cathedral', 'Merced', 'Sentinel'];

  // ---------- Einstellungen ----------
  const DEF = { quality: mobile ? 'mid' : 'high', car: 'falke', paint: 0, sound: true, music: true, autogas: isTouch, shadows: !mobile, weather: 'auto', tod: 'evening', laps: 2, difficulty: 'normal', steer: 'buttons' };
  let settings = { ...DEF };
  try { Object.assign(settings, JSON.parse(localStorage.getItem('racer3d.settings') || '{}')); } catch (e) {}
  const save = () => { try { localStorage.setItem('racer3d.settings', JSON.stringify(settings)); } catch (e) {} };
  let best = null; try { best = JSON.parse(localStorage.getItem('racer3d.best') || 'null'); } catch (e) {}
  const saveBest = () => { try { localStorage.setItem('racer3d.best', JSON.stringify(best)); } catch (e) {} };
  const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };
  const fmt3 = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };
  const TOD_NAMES = { morning: 'Morgen', noon: 'Mittag', evening: 'Abend' }, W_NAMES = { auto: 'Auto-Wetter', clear: 'Klar', rain: 'Regen', fog: 'Nebel' };

  // ---------- Zustand ----------
  const G = { mode: 'menu', prevMode: null, cars: [], player: null, t: 0, raceT: 0, lapStart: 0, cd: 0, weatherT: 0, acc: 0, frameMs: 16, orbit: 0, orbitDrag: false, hudT: 0, mapT: 0, lapTimes: [], lapNo: 1, newBest: false, camInit: false, showSel: 'falke' };
  const input = { left: 0, right: 0, gas: 0, brake: 0, boost: 0, steer: 0, slide: null };
  const keys = {};
  const colors = [0xd7261e, 0x1f4fd8, 0xf2b705, 0x16a34a, 0x7c3aed, 0xf97316];
  const AI_MODELS = ['ventura', 'pulse', 'bora', 'falke', 'ventura'];
  const modelFor = c => c.human ? settings.car : AI_MODELS[(c.id - 1) % AI_MODELS.length];
  const _w0 = {}, _w1 = {}, _w2 = {}, _w3 = {}, _look = {}, _bx = {}, _tmpAt = {};

  // ---------- Bildschirme ----------
  const SCREENS = ['menu', 'garage', 'setup', 'settings', 'pause', 'finish'];
  function screen(name) { SCREENS.forEach(s => $(s).classList.toggle('hidden', s !== name)); }
  function show(id, v) { $(id).classList.toggle('hidden', !v); }
  function toast(t, ms = 1600) { const el = $('toast'); el.textContent = t; el.classList.remove('hidden'); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.add('hidden'), ms); }
  function setMode(m) { G.mode = m; document.body.dataset.mode = m; if ((m === 'countdown' || m === 'race') && World.camera) { World.camera.clearViewOffset(); gShift = 0; } }

  function applySettings() {
    Sfx.setSound(settings.sound); Sfx.setMusic(settings.music);
    $('set-sound').checked = settings.sound; $('set-music').checked = settings.music; $('set-autogas').checked = settings.autogas; $('set-shadows').checked = settings.shadows;
    $('set-car').value = settings.car; $('set-quality').value = settings.quality; $('set-weather').value = settings.weather; $('set-steer').value = settings.steer;
    if (World.renderer) { if (World.quality !== settings.quality) { World.setQuality(settings.quality); World.resize(); } World.setShadows(settings.shadows); }
    $('quick-sum').textContent = Cars.def(settings.car).name + ' · ' + TOD_NAMES[settings.tod] + ' · ' + W_NAMES[settings.weather];
    $('best-sum').textContent = best ? 'Bestzeit  ' + fmt3(best.t) + '  ·  ' + Cars.def(best.car).name : 'Noch keine Bestzeit';
    document.querySelectorAll('.seg').forEach(sg => { const k = sg.dataset.key; sg.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(settings[k]) === b.dataset.v)); });
    if (G.cars.length) applyTod();
  }
  [['set-sound', 'sound'], ['set-music', 'music'], ['set-autogas', 'autogas'], ['set-shadows', 'shadows']].forEach(([id, k]) => $(id).addEventListener('change', e => { settings[k] = e.target.checked; save(); applySettings(); Sfx.ui('click'); }));
  [['set-quality', 'quality'], ['set-weather', 'weather'], ['set-steer', 'steer']].forEach(([id, k]) => $(id).addEventListener('change', e => { settings[k] = e.target.value; save(); applySettings(); updateTouchLayout(); }));
  $('set-car').addEventListener('change', e => { settings.car = e.target.value; save(); upgradeCars(); applySettings(); });
  document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => { const k = b.parentElement.dataset.key; settings[k] = (k === 'laps') ? +b.dataset.v : b.dataset.v; save(); applySettings(); Sfx.ui('click'); }));
  function applyTod() { World.setTimeOfDay && World.setTimeOfDay(settings.tod); }

  // ---------- Fahrzeuge ----------
  function buildCars() {
    G.cars.forEach(c => c.mesh && World.scene.remove(c.mesh)); G.cars = [];
    for (let i = 0; i < NCARS; i++) {
      const c = { id: i, name: i ? AI_NAMES[i - 1] : 'DU', mesh: null, modelId: null, dist: 0, d: 0, v: 0, vd: 0, yawOff: 0, human: i === 0, skill: 0, line: (Math.random() - 0.5) * 6, finished: false, finishT: 0, boost: 1, boosting: false, bumpCd: 0, gear: 1, rpm: 900, shiftT: 0, slip: 0, braking: false, pdist: 0, pd: 0, vPrev: 0, pitchBob: 0, throttle: 0 };
      if (i === 0) { c.d = 3.4; c.dist = -45; } else { const k = i - 1; c.d = (k % 2 ? -3.4 : 3.4); c.dist = -(Math.floor(k / 2) * 10 + (k % 2 ? 5 : 0)) - 6; }
      const dd = { easy: [0.78, 0.88], normal: [0.86, 0.97], hard: [0.94, 1.03] }[settings.difficulty] || [0.86, 0.97];
      c.skill = dd[0] + Math.random() * (dd[1] - dd[0]); c.pdist = c.dist; c.pd = c.d;
      G.cars.push(c);
    }
    G.player = G.cars[0]; upgradeCars();
  }
  function upgradeCars() {
    G.cars.forEach(c => {
      const id = modelFor(c); if (c.modelId === id && c.paintIdx === settings.paint) return;
      const col = c.human ? PAINTS[settings.paint % PAINTS.length] : colors[c.id];
      const m = Cars.instance(id, col); m.rotation.order = 'YXZ';
      if (c.mesh) { m.position.copy(c.mesh.position); m.rotation.copy(c.mesh.rotation); m.visible = c.mesh.visible; World.scene.remove(c.mesh); }
      World.scene.add(m); c.mesh = m; c.modelId = id; c.paintIdx = settings.paint; c.wbF = m.userData.wbF; c.wbR = m.userData.wbR; c.wheelR = m.userData.wheelRadius;
    });
  }

  // ---------- Eingabe ----------
  addEventListener('keydown', e => {
    keys[e.code] = true; Sfx.init();
    if (e.code === 'KeyP' || e.code === 'Escape') { if (G.mode === 'race' || G.mode === 'countdown') pause(); else if (G.mode === 'paused') resume(); }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  function bindBtn(id, key) {
    const el = $(id), on = e => { e.preventDefault(); Sfx.init(); input[key] = 1; el.classList.add('active'); try { el.setPointerCapture(e.pointerId); } catch (_) {} };
    const off = e => { e.preventDefault(); input[key] = 0; el.classList.remove('active'); };
    el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off); el.addEventListener('contextmenu', e => e.preventDefault());
  }
  bindBtn('t-left', 'left'); bindBtn('t-right', 'right'); bindBtn('t-gas', 'gas'); bindBtn('t-brake', 'brake'); bindBtn('t-boost', 'boost');
  (() => {   // Slide-Lenkrad: links ziehen
    const z = $('steer-zone'), knob = $('steer-knob'); let x0 = 0, id = -1;
    z.addEventListener('pointerdown', e => { Sfx.init(); id = e.pointerId; x0 = e.clientX; input.slide = 0; try { z.setPointerCapture(id); } catch (_) {} e.preventDefault(); });
    z.addEventListener('pointermove', e => { if (e.pointerId !== id) return; input.slide = Math.max(-1, Math.min(1, (e.clientX - x0) / 70)); knob.style.transform = 'rotate(' + (input.slide * 80) + 'deg)'; });
    const up = e => { if (e.pointerId !== id) return; id = -1; input.slide = null; knob.style.transform = ''; };
    z.addEventListener('pointerup', up); z.addEventListener('pointercancel', up);
  })();
  function updateTouchLayout() { const slide = settings.steer === 'slide'; $('steer-zone').classList.toggle('hidden', !slide); $('zone-left').classList.toggle('hidden', slide); }
  let padStartPrev = false;
  function pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : []; const p = pads && (pads[0] || pads[1] || pads[2] || pads[3]); if (!p) return null;
    const ax = Math.abs(p.axes[0]) > 0.12 ? p.axes[0] : 0, b = i => (p.buttons[i] ? p.buttons[i].value : 0);
    const st = p.buttons[9] && p.buttons[9].pressed; if (st && !padStartPrev) { if (G.mode === 'race' || G.mode === 'countdown') pause(); else if (G.mode === 'paused') resume(); } padStartPrev = !!st;
    return { steer: ax, gas: Math.max(b(7), b(5) > 0.5 ? 1 : 0), brake: b(6), boost: b(0) || b(2) ? 1 : 0 };
  }
  function readInput(h) {
    const pad = pollPad(), L = keys.ArrowLeft || keys.KeyA ? 1 : 0, R = keys.ArrowRight || keys.KeyD ? 1 : 0;
    let target = (R || input.right ? 1 : 0) - (L || input.left ? 1 : 0);
    if (input.slide !== null) target = input.slide; if (pad && Math.abs(pad.steer) > 0) target = pad.steer;
    input.steer += (target - input.steer) * Math.min(1, (Math.abs(target) < Math.abs(input.steer) ? 10 : 6.5) * h);
    const gas = keys.ArrowUp || keys.KeyW || input.gas || settings.autogas ? 1 : (pad ? pad.gas : 0), brake = keys.ArrowDown || keys.KeyS || input.brake ? 1 : (pad ? pad.brake : 0);
    return { steer: input.steer, gas, brake: brake > 0.1 ? 1 : 0, boost: keys.Space || keys.ShiftLeft || input.boost || (pad && pad.boost) ? 1 : 0 };
  }

  // ---------- Physik (Arcade) ----------
  function stepCar(c, inp, h, wet) {
    const grip = 1 - wet * 0.22, off = Math.abs(c.d) > ROAD_HALF, vmax = (VMAX + (c.boosting ? 22 : 0)) * (off ? 0.55 : 1);
    if (c.boosting) { c.boost = Math.max(0, c.boost - h * 0.35); if (c.boost <= 0) c.boosting = false; } else if (!inp.boost) c.boost = Math.min(1, c.boost + h * 0.08);
    if (inp.boost && c.boost > 0.2 && !c.boosting) { c.boosting = true; if (c.human) Sfx.boost(); }
    if (!inp.boost) c.boosting = false;
    const cut = c.shiftT > 0 ? 0.35 : 1, acc = inp.gas ? (c.boosting ? 52 : 30) * (1 - c.v / (vmax * 1.05)) * cut : 0, brk = inp.brake ? 46 : 0, drag = 0.0016 * c.v * c.v + 1.2 + (off ? 14 : 0);
    c.v = Math.max(0, c.v + (acc - brk - drag) * h); if (c.v > vmax) c.v -= (c.v - vmax) * Math.min(1, 2 * h);
    const lat = (7 + Math.min(c.v, 30) * 0.45 - Math.max(0, c.v - 30) * 0.1) * grip, cent = Track.at(c.dist, _tmpAt).k * c.v * c.v * 0.55 * (1 - 0.35 * grip + 0.35), tvd = inp.steer * lat + cent * 0.26;
    c.vd += (tvd - c.vd) * Math.min(1, (5.5 * grip) * h);
    c.slip = Math.max(0, Math.min(1, (Math.abs(c.vd) * c.v) / (grip * 650) - 0.22 + (off ? 0.5 : 0)));
    c.d += c.vd * h; c.dist += c.v * h;
    if (Math.abs(c.d) > WALL) { const sg = Math.sign(c.d); c.d = sg * WALL; if (c.vd * sg > 0) c.vd = -c.vd * 0.3; c.v *= 1 - 1.2 * h * 3; if (c.human && c.bumpCd <= 0) { Sfx.bump(); c.bumpCd = 0.5; } }
    c.bumpCd -= h; c.yawOff += ((Math.atan2(c.vd, Math.max(c.v, 8)) * 1.2) - c.yawOff) * Math.min(1, 8 * h);
    const rpmOf = (v, g) => 900 + (v / GEAR_TOP[g - 1]) * 6900;   // Getriebe/Drehzahl für HUD + Sound
    if (c.shiftT > 0) c.shiftT -= h;
    else { let g = c.gear; const r = rpmOf(c.v, g); if (r > 7400 && g < 6) { g++; c.shiftT = 0.22; c.shifted = 1; } else if (g > 1 && rpmOf(c.v, g - 1) < 6200 && r < 3400) { g--; c.shiftT = 0.14; c.shifted = -1; } c.gear = g; }
    let tgt = rpmOf(c.v, c.gear) - (c.shiftT > 0 ? 1500 : 0) + (inp.gas ? 0 : -250); if (tgt < 900) tgt = 900;
    c.rpm += (tgt - c.rpm) * Math.min(1, 13 * h); c.throttle = inp.gas ? 1 : 0; c.braking = !!inp.brake;
  }
  function aiInput(c) {
    const look = Track.at(c.dist + 40, _tmpAt).k, kk = Math.abs(look);
    let target = Math.max(-5, Math.min(5, c.line - Math.sign(look) * Math.min(3, kk * 600)));
    G.cars.forEach(o => { if (o === c) return; const ds = o.dist - c.dist; if (ds > 0 && ds < 16 && Math.abs(o.d - c.d) < 2.6) target = c.d + (c.d >= o.d ? 3.5 : -3.5); });
    const err = target - c.d, st = Math.max(-1, Math.min(1, err * 0.5 - c.vd * 0.15)), pl = G.player;
    const rubber = 1 + Math.max(-0.05, Math.min(0.06, (pl.dist - c.dist) * 0.0005)), vT = VMAX * c.skill * rubber * (1 - Math.min(0.35, kk * 700));
    return { steer: st, gas: c.v < vT ? 1 : 0, brake: c.v > vT * 1.15 ? 1 : 0, boost: 0 };
  }
  function collide() {
    for (let i = 0; i < G.cars.length; i++) for (let j = i + 1; j < G.cars.length; j++) {
      const a = G.cars[i], b = G.cars[j], ds = b.dist - a.dist, dd = b.d - a.d;
      if (Math.abs(ds) < 4.4 && Math.abs(dd) < 2.0) {
        const front = ds > 0 ? b : a, back = ds > 0 ? a : b;
        if (Math.abs(ds) > Math.abs(dd) * 1.6) { back.v = Math.min(back.v, front.v * 0.97); back.dist = front.dist - 4.4; }
        const push = (dd >= 0 ? 1 : -1) * 1.2; a.d -= push * 0.5; b.d += push * 0.5; a.vd -= push * 2; b.vd += push * 2;
        if ((a.human || b.human) && (a.bumpCd <= 0 && b.bumpCd <= 0)) { Sfx.bump(); a.bumpCd = b.bumpCd = 0.4; }
      }
    }
  }

  // ---------- Fahrzeug platzieren (interpoliert, ohne Allokation) ----------
  function placeCar(c, dt, alpha) {
    const ud = c.mesh.userData, bF = c.wbF || 1.35, bR = c.wbR || -1.4, dist = c.pdist + (c.dist - c.pdist) * alpha, d = c.pd + (c.d - c.pd) * alpha;
    Track.world(dist + bF, d, _w1); Track.world(dist + bR, d, _w2); Track.world(dist, d, _w0);
    c.mesh.position.set(_w0.x, (_w1.y + _w2.y) / 2 + 0.06, _w0.z);
    const accel = (c.v - c.vPrev) / H; c.vPrev = c.v; c.pitchBob += ((-accel * 0.0025) - c.pitchBob) * Math.min(1, 6 * dt);
    if (ud.setBrake && ud.brakeOn !== c.braking) ud.setBrake(c.braking);
    c.mesh.rotation.y = _w0.yaw - c.yawOff * 0.6;
    c.mesh.rotation.x = -Math.atan2(_w1.y - _w2.y, bF - bR) + Math.max(-0.02, Math.min(0.02, c.pitchBob));
    c.mesh.rotation.z = Math.max(-0.015, Math.min(0.015, -c.vd * 0.004 * Math.min(1, c.v / 40)));
    const wh = ud.wheels, sp = c.v * dt / (c.wheelR || 0.34); for (let i = 0; i < wh.length; i++) { const q = wh[i]; q.mesh.rotation.x += sp; if (q.front) q.pivot.rotation.y = -c.vd * 0.03; }
    if (ud.flame) ud.flame.visible = c.boosting;
  }

  // ---------- Ablauf ----------
  function startRace() {
    Sfx.init(); buildCars(); applyTod(); setMode('countdown'); G.cd = 3.99; G.raceT = 0; G.lapStart = 0; G.lapNo = 1; G.lapTimes = []; G.newBest = false; G.camInit = false; G.acc = 0;
    SCREENS.forEach(s => $(s).classList.add('hidden')); show('hud', true); show('countdown', true); show('touch', isTouch || window.__forceTouch); updateTouchLayout();
    $('lasttime').textContent = best ? 'BEST ' + fmt(best.t) : ''; G.weatherT = settings.weather === 'rain' ? 30 : 0; G.cars.forEach(c => { c.mesh.visible = true; });
    Sfx.setMode('race');
  }
  function toMenu() { setMode('menu'); ['hud', 'touch', 'countdown'].forEach(i => show(i, false)); screen('menu'); showroomCar(); Sfx.setMode('menu'); applySettings(); }
  function pause() { if (G.mode !== 'race' && G.mode !== 'countdown') return; G.prevMode = G.mode; setMode('paused'); screen('pause'); show('touch', false); }
  function resume() { if (G.mode !== 'paused') return; setMode(G.prevMode || 'race'); SCREENS.forEach(s => $(s).classList.add('hidden')); show('touch', isTouch || window.__forceTouch); }
  function openGarage() { setMode('garage'); G.showSel = settings.car; screen('garage'); showroomCar(); refreshGarage(); }
  function refreshGarage() {
    const d = Cars.def(G.showSel); $('gar-name').textContent = d.name; $('gar-cls').textContent = d.cls;
    $('st-speed').style.width = d.stats.speed * 100 + '%'; $('st-accel').style.width = d.stats.accel * 100 + '%'; $('st-grip').style.width = d.stats.grip * 100 + '%';
    const sw = $('swatches'); if (!sw.children.length) PAINTS.forEach((p, i) => { const b = document.createElement('button'); b.style.background = '#' + p.toString(16).padStart(6, '0'); b.onclick = () => { settings.paint = i; save(); upgradeCars(); refreshGarage(); Sfx.ui('click'); }; sw.appendChild(b); });
    [...sw.children].forEach((b, i) => b.classList.toggle('on', i === settings.paint));
  }
  function garageStep(dir) { const ids = Cars.defs.map(d => d.id), i = (ids.indexOf(G.showSel) + dir + ids.length) % ids.length; G.showSel = ids[i]; settings.car = G.showSel; save(); upgradeCars(); applySettings(); refreshGarage(); Sfx.ui('select'); }
  $('btn-start').onclick = () => { Sfx.init(); Sfx.ui('select'); startRace(); };
  $('btn-garage').onclick = () => { Sfx.init(); Sfx.ui('click'); openGarage(); };
  $('btn-setup').onclick = () => { Sfx.init(); Sfx.ui('click'); setMode('setup'); screen('setup'); };
  $('btn-settings-menu').onclick = () => { Sfx.init(); Sfx.ui('click'); G.settingsFrom = 'menu'; screen('settings'); };
  $('gar-prev').onclick = () => garageStep(-1); $('gar-next').onclick = () => garageStep(1);
  $('gar-ok').onclick = () => { Sfx.ui('select'); toMenu(); }; $('gar-back').onclick = () => { Sfx.ui('back'); toMenu(); };
  $('setup-go').onclick = () => { Sfx.ui('select'); startRace(); }; $('setup-back').onclick = () => { Sfx.ui('back'); toMenu(); };
  $('btn-settings-close').onclick = () => { Sfx.ui('back'); if (G.settingsFrom === 'pause') screen('pause'); else toMenu(); };
  $('btn-resume').onclick = resume; $('btn-restart').onclick = () => startRace();
  $('btn-settings-pause').onclick = () => { G.settingsFrom = 'pause'; screen('settings'); };
  $('btn-quit').onclick = () => toMenu(); $('btn-again').onclick = () => startRace(); $('btn-fin-menu').onclick = () => toMenu(); $('btn-fin-garage').onclick = () => openGarage();
  $('btn-pause').onclick = pause;
  ['pointerdown', 'click'].forEach(ev => document.addEventListener(ev, () => Sfx.init(), { passive: true }));

  function finish() {
    setMode('finish'); show('touch', false); show('hud', false);
    const order = G.cars.slice().sort((a, b) => (a.finished ? a.finishT : 1e9 - a.dist) - (b.finished ? b.finishT : 1e9 - b.dist));
    const me = order.indexOf(G.player) + 1; $('fin-title').textContent = me === 1 ? '🏆 Sieg!' : 'Platz ' + me + ' von ' + NCARS;
    $('fin-list').innerHTML = order.map((c, i) => `<div class="${c.human ? 'me' : ''}"><span>${i + 1}. ${c.human ? 'DU' : c.name}</span><span>${c.finished ? fmt(c.finishT) : '–'}</span></div>`).join('');
    const bl = Math.min(...G.lapTimes.concat([1e9]));
    $('fin-laps').innerHTML = '<div><b>Runden</b><span></span></div>' + G.lapTimes.map((t, i) => `<div class="${t === bl ? 'best' : ''}"><span>Runde ${i + 1}</span><span>${fmt3(t)}</span></div>`).join('') + (best ? `<div><span>Bestzeit</span><span>${fmt3(best.t)}</span></div>` : '');
    $('fin-best').classList.toggle('hidden', !G.newBest); screen('finish'); Sfx.lap(); applySettings();
  }
  function rank() { let r = 1; for (let i = 1; i < G.cars.length; i++) if (G.cars[i].dist > G.player.dist) r++; return r; }

  // ---------- Simulation (fester Schritt) ----------
  function simStep(h) {
    G.dt = h;
    if (G.mode === 'countdown') {
      const prev = Math.ceil(G.cd); G.cd -= h; const n = Math.ceil(G.cd);
      if (n !== prev && n > 0) Sfx.beep(false);
      if (G.cd <= 0) { setMode('race'); show('countdown', false); Sfx.beep(true); toast('LOS!', 800); } else $('countdown').textContent = n;
      G.cars.forEach(c => { c.pdist = c.dist; c.pd = c.d; }); return;
    }
    if (G.mode !== 'race') return;
    G.raceT += h; const wet = World.wet, laps = settings.laps;
    for (let i = 0; i < G.cars.length; i++) {
      const c = G.cars[i]; c.pdist = c.dist; c.pd = c.d;
      if (c.finished && !c.human) { stepCar(c, { steer: 0, gas: 0, brake: 1, boost: 0 }, h, wet); continue; }
      const inp = c.human ? (c.finished ? { steer: 0, gas: 0, brake: 1, boost: 0 } : readInput(h)) : aiInput(c);
      stepCar(c, inp, h, wet);
      if (!c.finished && c.dist >= laps * Track.L) { c.finished = true; c.finishT = G.raceT; if (c.human) { setTimeout(finish, 1800); toast('ZIEL!', 1800); } }
    }
    collide();
    const lap = Math.min(laps, Math.max(0, Math.floor(G.player.dist / Track.L)) + 1);
    if (lap > G.lapNo || (G.player.finished && G.lapTimes.length < laps)) {
      const t = G.raceT - G.lapStart; G.lapTimes.push(t); G.lapStart = G.raceT;
      if (!best || t < best.t) { best = { t, car: settings.car }; saveBest(); G.newBest = true; toast('★ Neue Bestzeit ' + fmt3(t), 2200); } else toast('Runde ' + G.lapTimes.length + ' · ' + fmt3(t) + '  (' + (t - best.t >= 0 ? '+' : '') + (t - best.t).toFixed(2) + ')', 2200);
      $('lasttime').textContent = 'BEST ' + fmt3(best.t); Sfx.lap(); G.lapNo = Math.max(G.lapNo, lap);
    }
  }

  // ---------- Darstellung ----------
  const camTarget = new THREE.Vector3(), tmpV = new THREE.Vector3(), fwdV = new THREE.Vector3(), menuFwd = new THREE.Vector3();
  let showroomS = 0;
  function pickShowroom() {
    const lm = Track.geo.landmarks['El Capitan (Gipfel)']; let bi = 0, bd = 1e18;
    for (let i = 0; i < Track.N; i += 4) { const d = (Track.px[i] - lm[0]) ** 2 + (Track.pz[i] - lm[1]) ** 2; if (d < bd) { bd = d; bi = i; } }
    showroomS = bi * Track.step;
  }
  function showroomCar() {   // Spielerauto steht auf der Straße, Rest der Starter unsichtbar
    if (!G.player) return; G.cars.forEach(c => { c.mesh.visible = c.human; }); const p = G.player; p.dist = showroomS; p.pdist = showroomS; p.d = 0; p.pd = 0; p.v = 0; p.vd = 0; p.yawOff = 0; p.pitchBob = 0; p.braking = false; p.mesh.visible = true; placeCar(p, 0.016, 1); G.camInit = false;
  }
  // Garage: Panel rechts verdeckt sonst das Auto → Bildmitte per View-Offset in die freie Fläche links verschieben und Abstand an deren Breite anpassen
  let gShift = 0, gRad = 7.6;
  function garageFrame(garage, dt) {
    const cam = World.camera, W = innerWidth, H = innerHeight, k = Math.min(1, dt * 5);
    let target = 0, rad = 7.6;
    if (garage) {
      const pr = document.querySelector('.gar-panel').getBoundingClientRect(), free = Math.max(160, pr.left - 12), arrow = 80;
      target = W / 2 - (free + arrow * 0.5) / 2;
      const len = (G.player.mesh.userData.length || 4.5) * 1.3, tanH = Math.tan(cam.fov * Math.PI / 360) * (W / H), usable = Math.max(120, free - arrow * 1.6);
      rad = Math.max(6.4, len * W / (usable * 2 * tanH));
    }
    gShift += (target - gShift) * k; gRad += (rad - gRad) * k;
    if (Math.abs(gShift) > 0.5) cam.setViewOffset(W, H, gShift, 0, W, H); else if (cam.view && cam.view.enabled) cam.clearViewOffset();
    return gRad;
  }
  function camShowroom(dt) {
    const p = G.player, cam = World.camera, garage = G.mode === 'garage'; if (!garage) G.orbit += dt * 0.11; else if (!G.orbitDrag) G.orbit += dt * 0.06;
    const rad = garage ? gRad : 7.8, a = G.orbit, y = garage ? 1.25 : 1.7;
    cam.position.set(p.mesh.position.x + Math.sin(a) * rad, p.mesh.position.y + y, p.mesh.position.z + Math.cos(a) * rad);
    cam.lookAt(p.mesh.position.x, p.mesh.position.y + 0.6, p.mesh.position.z); garageFrame(garage, dt); cam.fov += ((garage ? 38 : 46) - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix();
    World.followSun(p.mesh.position); menuFwd.set(0, 0, -1); World.updateRain(dt, cam.position, menuFwd, 0);
  }
  let dragX = null; $('garage').addEventListener('pointerdown', e => { if (e.target === $('garage')) { dragX = e.clientX; G.orbitDrag = true; } });
  addEventListener('pointermove', e => { if (dragX !== null) { G.orbit -= (e.clientX - dragX) * 0.01; dragX = e.clientX; } });
  addEventListener('pointerup', () => { dragX = null; G.orbitDrag = false; });

  function camFollow(dt, alpha) {
    const c = G.player, cam = World.camera, dist = c.pdist + (c.dist - c.pdist) * alpha, d = c.pd + (c.d - c.pd) * alpha;
    Track.world(dist, d, _w3); Track.world(dist + 14, d * 0.6, _look); fwdV.set(_w3.tx, 0, _w3.tz);
    const back = 9.2 + c.v * 0.03, h = 3.4 + c.v * 0.01; Track.world(dist - back, d * 0.92, _bx); tmpV.set(_bx.x, _bx.y + h, _bx.z);
    if (!G.camInit) { cam.position.copy(tmpV); G.camInit = true; } else cam.position.lerp(tmpV, 1 - Math.exp(-dt * 9));
    camTarget.set(_look.x, _look.y + 1.5, _look.z); cam.lookAt(camTarget);
    if (c.slip > 0.3 || c.boosting) { const sh = (c.slip * 0.03 + (c.boosting ? 0.03 : 0)); cam.position.x += (Math.random() - 0.5) * sh; cam.position.y += (Math.random() - 0.5) * sh; }
    const fov = 58 + (c.v / VMAX) * 11 + (c.boosting ? 8 : 0); cam.fov += (fov - cam.fov) * (1 - Math.exp(-dt * 4)); cam.updateProjectionMatrix();
    if (G.camOverride) { cam.position.set(...G.camOverride.p); cam.lookAt(...G.camOverride.t); }
    World.followSun(c.mesh.position); World.updateRain(dt, cam.position, fwdV, c.v);
  }

  const mm = $('minimap'), mg = mm.getContext('2d'), tc = $('tacho'), tg = tc.getContext('2d');
  function drawMini() {
    const W_ = mm.width, H_ = mm.height; mg.clearRect(0, 0, W_, H_);
    const B = Track.bounds, sc = Math.min((W_ - 14) / (B.xmax - B.xmin), (H_ - 14) / (B.zmax - B.zmin)), cx = (B.xmax + B.xmin) / 2, cz = (B.zmax + B.zmin) / 2, X = x => W_ / 2 + (x - cx) * sc, Z = z => H_ / 2 + (z - cz) * sc;
    mg.lineWidth = 4; mg.strokeStyle = 'rgba(255,255,255,.8)'; mg.beginPath();
    for (let i = 0; i <= Track.N; i += 12) { const k = i % Track.N; i === 0 ? mg.moveTo(X(Track.px[k]), Z(Track.pz[k])) : mg.lineTo(X(Track.px[k]), Z(Track.pz[k])); } mg.closePath(); mg.stroke();
    G.cars.forEach(c => { Track.world(c.dist, 0, _w0); mg.fillStyle = c.human ? '#ff5a1f' : '#' + colors[c.id].toString(16).padStart(6, '0'); mg.beginPath(); mg.arc(X(_w0.x), Z(_w0.z), c.human ? 5 : 3.2, 0, 7); mg.fill(); if (c.human) { mg.strokeStyle = '#fff'; mg.lineWidth = 1.5; mg.stroke(); } });
  }
  function drawTacho(p) {
    const w = tc.width, h = tc.height; tg.clearRect(0, 0, w, h); const cx = w / 2, cy = h - 6, R = h - 14, a0 = Math.PI * 1.03, a1 = Math.PI * 1.97, f = Math.max(0, Math.min(1, (p.rpm - 900) / 6900));
    tg.lineCap = 'round'; tg.lineWidth = 9; tg.strokeStyle = 'rgba(255,255,255,.16)'; tg.beginPath(); tg.arc(cx, cy, R, a0, a1); tg.stroke();
    const g = tg.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#3bd'); g.addColorStop(0.7, '#ffd24a'); g.addColorStop(1, '#ff3b2f');
    tg.strokeStyle = g; tg.beginPath(); tg.arc(cx, cy, R, a0, a0 + (a1 - a0) * f); tg.stroke();
    tg.strokeStyle = 'rgba(255,255,255,.5)'; tg.lineWidth = 2; for (let i = 0; i <= 8; i++) { const a = a0 + (a1 - a0) * i / 8; tg.beginPath(); tg.moveTo(cx + Math.cos(a) * (R - 10), cy + Math.sin(a) * (R - 10)); tg.lineTo(cx + Math.cos(a) * (R - 18), cy + Math.sin(a) * (R - 18)); tg.stroke(); }
  }

  function viewUpdate(dt, alpha) {
    const wm = settings.weather; G.weatherT += (G.mode === 'race' || G.mode === 'countdown') ? dt : 0;
    const cyc = G.weatherT % 120; G.rainTarget = wm === 'rain' ? 1 : (wm === 'auto' && cyc > 50 && cyc < 110) ? 1 : 0;
    const sm = World.rainAmtSm = (World.rainAmtSm || 0) + (G.rainTarget - (World.rainAmtSm || 0)) * Math.min(1, dt * 0.5);
    World.setMist && World.setMist(wm === 'fog' ? 1 : 0, dt); World.setWeather(sm, dt); World.update && World.update(dt);
    if (G.mode === 'menu' || G.mode === 'garage' || G.mode === 'setup' || G.mode === 'settings') { G.t += dt; camShowroom(dt); placeCar(G.player, dt, 1); Sfx.update(null, dt); return; }
    if (G.mode === 'paused') { Sfx.update(null, dt); return; }        // Pause: Motor/Fahrgeräusche aus, Musik läuft weiter
    for (let i = 0; i < G.cars.length; i++) placeCar(G.cars[i], dt, alpha);
    camFollow(dt, alpha);
    G.hudT += dt; const p = G.player;
    if (G.hudT > 0.066) {
      G.hudT = 0; $('kmh').textContent = Math.round(p.v * 3.6 * 1.05); $('pos').innerHTML = rank() + '<small>/' + NCARS + '</small>';
      $('lap').textContent = 'RUNDE ' + Math.min(settings.laps, G.lapNo) + '/' + settings.laps; $('time').textContent = fmt(G.mode === 'race' ? G.raceT - G.lapStart : 0);
      $('boostfill').style.width = (p.boost * 100) + '%'; $('geartxt').textContent = p.v < 0.5 ? 'N' : p.gear; $('weather-ind').textContent = World.rainAmt > 0.5 ? '🌧️' : ((World.mistAmt || 0) > 0.5 ? '🌫️' : '☀️');
      drawTacho(p);
    }
    G.mapT += dt; if (G.mapT > 0.1) { G.mapT = 0; drawMini(); }
    const ai = []; for (let i = 1; i < G.cars.length; i++) { const c = G.cars[i], dz = c.dist - p.dist, dx = c.d - p.d; if (Math.abs(dz) < 140) ai.push({ dz, dx, v: c.v, rpm: c.rpm, gear: c.gear }); }
    ai.sort((a, b) => Math.abs(a.dz) - Math.abs(b.dz));
    Sfx.update({ rpm: p.rpm, gear: p.gear, throttle: p.throttle, speedN: p.v / VMAX, wet: World.wet, slip: p.slip, boosting: p.boosting, racing: G.mode === 'race', shifted: p.shifted || 0, off: Math.abs(p.d) > ROAD_HALF, braking: p.braking, ai: ai.slice(0, 2), v: p.v }, dt); p.shifted = 0;
  }
  function frameLogic(dt) {
    dt = Math.min(dt, 0.1); G.acc += dt; let n = 0;
    while (G.acc >= H && n < 6) { simStep(H); G.acc -= H; n++; } if (n === 6) G.acc = 0;
    viewUpdate(dt, G.acc / H);
  }
  let last = performance.now();
  function frame(now) { const dt = (now - last) / 1000; last = now; G.frameMs += (dt * 1000 - G.frameMs) * 0.1; frameLogic(dt); World.render(); requestAnimationFrame(frame); }

  // ---------- Start ----------
  addEventListener('resize', () => { World.resize(); if (innerHeight > innerWidth && (G.mode === 'race' || G.mode === 'countdown')) pause(); });
  addEventListener('orientationchange', () => setTimeout(() => World.resize(), 200));
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  function boot() {
    World.init($('gl'), { mobile }); World.buildVegetation(); pickShowroom(); buildCars(); applySettings(); applyTod(); updateTouchLayout(); toMenu();
    $('loading').classList.add('hidden'); Sfx.setMode('menu'); requestAnimationFrame(frame);
  }
  Track.load().then(boot).catch(e => { $('loading').firstElementChild.textContent = 'Fehler: ' + e.message; console.error(e); });

  // ---------- Test-Hooks für tools/verify.mjs ----------
  window.__race = {
    get ready() { return !!World.renderer; },
    snapshot() {
      const p = G.player; return {
        mode: G.mode, dist: p.dist, v: p.v, d: p.d, lap: G.lapNo, rank: rank(), raceT: G.raceT, wet: World.wet, rainAmt: World.rainAmt, uWet: World.roadUni.uWet.value, frameMs: G.frameMs, laps: settings.laps,
        trackLength: Track.L, nCars: G.cars.length, aiDists: G.cars.slice(1).map(c => c.dist), settings: { ...settings }, audio: { ok: Sfx.ok, masterActive: Sfx.masterActive, musicActive: Sfx.musicActive }, touchVisible: !$('touch').classList.contains('hidden'), autogas: settings.autogas,
        gear: p.gear, rpm: p.rpm, best, rainVisible: World.rain.visible
      };
    },
    start: startRace, finishNow() { G.player.dist = settings.laps * Track.L - 2; G.player.pdist = G.player.dist; }, setWeather(w) { settings.weather = w; save(); applySettings(); }, skipCountdown() { G.cd = 0.01; },
    teleport(s) { G.player.dist = s; G.player.pdist = s; },
    look(v) {
      const LM = { elcap: 'El Capitan (Gipfel)', halfdome: 'Half Dome', cathedral: 'Cathedral Rocks' };
      if (LM[v]) { const [lx, lz] = Track.geo.landmarks[LM[v]]; let bi = 0, bd = 1e18; for (let i = 0; i < Track.N; i += 5) { const d = (Track.px[i] - lx) ** 2 + (Track.pz[i] - lz) ** 2; if (d < bd) { bd = d; bi = i; } } G.camOverride = { p: [Track.px[bi], Track.py[bi] + 4, Track.pz[bi]], t: [lx, Track.height(lx, lz), lz] }; }
      else if (v === 'river') { const r = Track.geo.river, i = Math.floor(r.x.length * 0.55); G.camOverride = { p: [r.x[i] + 25, r.y[i] - Track.BASE + 6, r.z[i] + 25], t: [r.x[i + 6], r.y[i + 6] - Track.BASE, r.z[i + 6]] }; } else G.camOverride = null;
    },
    geoCheck() {
      let maxGap = 0, gapAt = '', maxSlope = 0, ymin = 1e9, ymax = -1e9; const n = Math.floor(Track.L / 5);
      for (let i = 0; i < n; i++) { const a = Track.world(i * 5, 0); for (const d of [-7.5, 0, 7.5]) { const q = Track.world(i * 5, d), gp = Math.abs(Track.height(q.x, q.z) - q.y); if (gp > maxGap) { maxGap = gp; gapAt = i * 5 + ':' + d; } } maxSlope = Math.max(maxSlope, Math.abs(a.slope)); ymin = Math.min(ymin, a.y); ymax = Math.max(ymax, a.y); }
      let tmin = 1e9, tmax = -1e9; for (let x = -3000; x <= 3000; x += 100) for (let z = -2400; z <= 2400; z += 100) { const h = Track.height(x, z); tmin = Math.min(tmin, h); tmax = Math.max(tmax, h); }
      return { maxGap, gapAt, maxSlope, roadMin: ymin + Track.BASE, roadMax: ymax + Track.BASE, terrainMin: tmin + Track.BASE, terrainMax: tmax + Track.BASE, relief: tmax - tmin, trackLength: Track.L, terrainTris: World.terrainTris, demLoaded: !!Track.geo };
    },
    contactCheck() {
      let worst = 0; G.cars.forEach(c => { c.mesh.updateMatrixWorld(true); const ud = c.mesh.userData; ud.wheels.forEach(q => { const p = new THREE.Vector3(); q.mesh.getWorldPosition(p); const rw = Track.world(c.dist + (q.front ? ud.wbF : ud.wbR), c.d + q.side * 0.95); worst = Math.max(worst, Math.abs((p.y - ud.wheelRadius) - (rw.y + 0.06))); }); });
      return { worst, cars: G.cars.length, models: [...new Set(G.cars.map(c => c.mesh.userData.model))] };
    },
    lineup() {
      G.lineupGroup && World.scene.remove(G.lineupGroup); const grp = G.lineupGroup = new THREE.Group(); const p0 = 40;
      Cars.defs.forEach((d, i) => { const m = Cars.instance(d.id, PAINTS[(i * 2) % PAINTS.length]); const w = Track.world(p0, (i - 1.5) * 3.7); m.position.set(w.x, w.y + 0.06, w.z); m.rotation.y = w.yaw; m.rotation.x = -w.pitch; grp.add(m); });
      World.scene.add(grp); const a = Track.world(p0 + 11, -10), b = Track.world(p0, 0); G.camOverride = { p: [a.x, a.y + 2.2, a.z], t: [b.x, b.y + 0.8, b.z] }; window.__lineupReady = true;
    },
    showcase(id, view) {
      G.lineupGroup && World.scene.remove(G.lineupGroup); const grp = G.lineupGroup = new THREE.Group(); const p0 = 60, w = Track.world(p0, 0), m = Cars.instance(id, 0xd7261e);
      m.position.set(w.x, w.y + 0.06, w.z); m.rotation.y = w.yaw; m.rotation.x = -w.pitch; grp.add(m); World.scene.add(grp);
      const f = { x: Math.sin(w.yaw), z: Math.cos(w.yaw) }, r = { x: -f.z, z: f.x }, sd = view === 'side' ? 6.4 : (view === 'rear' ? -4.4 : 4.4), lg = view === 'side' ? 0 : (view === 'rear' ? -4.6 : 4.6);
      G.camOverride = { p: [w.x + r.x * sd + f.x * lg, w.y + 1.3, w.z + r.z * sd + f.z * lg], t: [w.x, w.y + 0.65, w.z] };
    },
    async pickCar(id) { settings.car = id; upgradeCars(); return G.player.mesh.userData.model; },
    facingSun() {
      let bi = 0, bd = -2; for (let i = 0; i < Track.N; i += 5) { const sd = World.sunDir, l = Math.hypot(sd.x, sd.z), d = (Track.tx[i] * sd.x + Track.tz[i] * sd.z) / l; if (d > bd) { bd = d; bi = i; } }
      G.player.dist = bi * Track.step; G.player.pdist = G.player.dist; G.player.d = 0; G.player.pd = 0; G.camInit = false; return bd;
    },
    carState() { const u = G.player.mesh.userData; return { shadow: !!u.shadow, brakeOn: !!u.brakeOn, env: !!World.scene.environment, post: !!World.composer, quality: World.quality, shadowExt: World.shadowExt, shadowMap: World.sun.shadow.mapSize.x }; },
    step(sec) { const n = Math.round(sec / H); for (let i = 0; i < n; i++) { simStep(H); if (i % 2 === 1 || i === n - 1) viewUpdate(2 * H, 1); } },
    info() { const i = World.renderer.info; return { calls: i.render.calls, tris: i.render.triangles }; },
    jitterTest() {   // K1: unregelmäßige Frame-Zeiten dürfen die sichtbare Bewegung nicht ruckeln lassen
      startRace(); this.skipCountdown(); keys.ArrowUp = true; G.cars.slice(1).forEach(c => { c.mesh.visible = false; }); for (let i = 0; i < 60 * 14; i++) simStep(H); G.camInit = false; for (let i = 0; i < 10; i++) frameLogic(0.016);
      const sp = [], off = [], p = G.player, cam = World.camera; let pp = null; const rnd = (() => { let s = 99; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
      for (let i = 0; i < 400; i++) {
        const dt = 0.008 + rnd() * 0.037; frameLogic(dt); const x = p.mesh.position.x, z = p.mesh.position.z;
        if (pp) sp.push(Math.hypot(x - pp[0], z - pp[1]) / dt); pp = [x, z];
        off.push(Math.hypot(cam.position.x - x, cam.position.z - z));
      }
      keys.ArrowUp = false; const mean = a => a.reduce((s, v) => s + v, 0) / a.length, sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };
      return { speedRelStd: sd(sp) / mean(sp), camOffsetStd: sd(off), meanSpeed: mean(sp) };
    },
    carStats() {
      return Cars.defs.map(d => { const m = Cars.instance(d.id, 0xff0000); let tris = 0, meshes = 0; m.traverse(o => { if (o.isMesh) { meshes++; const gm = o.geometry; tris += (gm.index ? gm.index.count : gm.attributes.position.count) / 3; } });
        const u = m.userData; return { id: d.id, name: d.name, tris: Math.round(tris), meshes, wheels: u.wheels.length, shadow: !!u.shadow, clearcoat: u.paint.clearcoat > 0, brake: typeof u.setBrake === 'function', lights: typeof u.setLights === 'function', fictional: !/ferrari|porsche|lambo|bmw|volkswagen|toyota|truck|milch|mercedes|audi/i.test(d.name), stats: d.stats }; });
    },
    vegInfo() { return World.vegInfo ? World.vegInfo() : { trees: World.treeCount || 0 }; },
    padSupported() { return typeof navigator.getGamepads === 'function'; },
    audioInfo() { return Sfx.audioInfo ? Sfx.audioInfo() : null; },
    fogInfo() { return World.fogInfo ? World.fogInfo() : null; },
    setTod(t) { settings.tod = t; save(); applySettings(); },
    menuState() { return { mode: G.mode, best, garageCars: Cars.defs.length }; },
    uiClick(id) { $(id).click(); }
  };
})();
