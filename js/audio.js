/* Audio v3 (WebAudio, komplett synthetisiert): Mehrschicht-Motor mit Getriebe/Drehzahl (Harmonische, Ansaug-/Auspuffrauschen, Turbo-Pfeifen,
   Schubabschaltungs-Knallen, Blow-off), Reifenquietschen, Wind, Fahrbahn, Regen, räumliche KI-Motoren (PannerNode + Doppler),
   Kompressor + Hall, adaptive, komponierte Musik (Menü-Chill / Renn-Synthwave mit Abschnitten, Sidechain, Delay), UI-Sounds. Startet erst nach Benutzer-Geste. */
const Sfx = (() => {
  const S = { ctx: null, ok: false, sound: true, music: true, masterActive: false, musicActive: false, mode: 'menu', info: { gear: 1, rpm: 0, voices: 0, panners: 0 } };
  let master, comp, sfxBus, engBus, musicBus, rev, revSend, noiseBuf, timer, nextT = 0, step = 0, eng, ai = [], fx = {}, intensity = 0, lastThr = 0, lastRpm = 0;

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function mkNoise(ctx, sec = 2) { const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  function mkImpulse(ctx, sec, decay) { const n = ctx.sampleRate * sec, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); } return b; }
  function loopNoise(ctx, type, f, q) { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.loopStart = Math.random(); const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; if (q) fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); s.start(); return { src: s, filter: fl, gain: g }; }
  function shaper(ctx, k) { const w = ctx.createWaveShaper(), n = 512, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i * 2 / n - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); } w.curve = c; w.oversample = '2x'; return w; }

  function makeEngine(ctx, out, spatial) {
    const v = { o: [], g: ctx.createGain(), lp: ctx.createBiquadFilter(), sh: shaper(ctx, spatial ? 3 : 6) };
    v.lp.type = 'lowpass'; v.lp.frequency.value = 900; v.lp.Q.value = 0.8; v.g.gain.value = 0;
    const defs = [['sawtooth', 1, 0.55], ['square', 2, 0.22], ['sine', 0.5, 0.5], ['sawtooth', 3, 0.1]];
    defs.forEach(([t, m, a]) => { const o = ctx.createOscillator(); o.type = t; o.frequency.value = 40; const g = ctx.createGain(); g.gain.value = a; o.connect(g); g.connect(v.sh); o.start(); v.o.push({ o, m }); });
    v.sh.connect(v.lp); v.lp.connect(v.g); v.g.connect(out); return v;
  }
  function setEngine(v, rpm, thr, gainBase, t, doppler = 1) {
    const f0 = rpm / 60 * 3 * doppler;                      // 6-Zylinder-Viertakter: 3 Zündungen je Umdrehung
    v.o.forEach(x => x.o.frequency.setTargetAtTime(f0 * x.m, t, 0.03));
    v.lp.frequency.setTargetAtTime(400 + rpm * 0.35 + thr * 400, t, 0.05);
    v.g.gain.setTargetAtTime(gainBase * (0.55 + 0.45 * thr) * (0.6 + rpm / 14000), t, 0.04);
  }

  S.init = function () {
    if (S.ctx) { if (S.ctx.state === 'suspended') S.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const ctx = S.ctx = new AC();
      comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 20; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
      master = ctx.createGain(); master.connect(comp); comp.connect(ctx.destination);
      sfxBus = ctx.createGain(); engBus = ctx.createGain(); musicBus = ctx.createGain(); sfxBus.connect(master); engBus.connect(master); musicBus.connect(master); musicBus.gain.value = 1.0;
      rev = ctx.createConvolver(); rev.buffer = mkImpulse(ctx, 1.7, 2.6); revSend = ctx.createGain(); revSend.gain.value = 0.16; sfxBus.connect(revSend); engBus.connect(revSend); musicBus.connect(revSend); revSend.connect(rev); const rg = ctx.createGain(); rg.gain.value = 0.7; rev.connect(rg); rg.connect(master);
      noiseBuf = mkNoise(ctx); musicSetup(ctx);
      eng = makeEngine(ctx, engBus, false);
      fx.intake = loopNoise(ctx, 'bandpass', 900, 0.7); fx.intake.gain.connect(engBus);
      fx.exhaust = loopNoise(ctx, 'lowpass', 400, 0.5); fx.exhaust.gain.connect(engBus);
      fx.turbo = (() => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 1500; const g = ctx.createGain(); g.gain.value = 0; o.connect(g); g.connect(engBus); o.start(); return { o, g }; })();
      fx.squeal = loopNoise(ctx, 'bandpass', 2400, 6); fx.squeal.gain.connect(sfxBus);
      fx.wind = loopNoise(ctx, 'lowpass', 500, 0.4); fx.wind.gain.connect(sfxBus);
      fx.road = loopNoise(ctx, 'lowpass', 140, 0.6); fx.road.gain.connect(sfxBus);
      fx.gravel = loopNoise(ctx, 'bandpass', 1600, 0.5); fx.gravel.gain.connect(sfxBus);
      fx.rain = loopNoise(ctx, 'highpass', 1500, 0.4); fx.rain.gain.connect(sfxBus);
      // zwei räumliche KI-Motoren
      for (let i = 0; i < 2; i++) { const pn = ctx.createPanner(); pn.panningModel = 'HRTF'; pn.distanceModel = 'inverse'; pn.refDistance = 9; pn.rolloffFactor = 1.1; const o = makeEngine(ctx, pn, true); pn.connect(engBus); ai.push({ pn, v: o, lastDz: 0 }); }
      S.ok = true; S.apply(); nextT = ctx.currentTime + 0.1; timer = setInterval(sched, 60);
    } catch (e) { S.ok = false; console.warn('Audio nicht verfügbar', e); }
  };
  S.apply = function () {
    S.masterActive = !!(S.ok && S.sound); S.musicActive = !!(S.ok && S.music); if (!S.ok) return; const t = S.ctx.currentTime;
    sfxBus.gain.setTargetAtTime(S.sound ? 0.5 : 0, t, 0.05); engBus.gain.setTargetAtTime(S.sound ? 0.32 : 0, t, 0.05); musicBus.gain.setTargetAtTime(S.music ? 1.0 : 0, t, 0.05);
  };
  S.setSound = v => { S.sound = !!v; S.apply(); }; S.setMusic = v => { S.music = !!v; S.apply(); };
  S.setMode = m => { S.mode = m; };

  S.update = function (st, dt) {
    if (!S.ok) return; const ctx = S.ctx, t = ctx.currentTime;
    if (!st) { setEngine(eng, 1100, 0.2, 0, t); ['intake', 'exhaust', 'squeal', 'wind', 'road', 'gravel', 'rain'].forEach(k => fx[k].gain.gain.setTargetAtTime(0, t, 0.1)); fx.turbo.g.gain.setTargetAtTime(0, t, 0.1); ai.forEach(a => a.v.g.gain.setTargetAtTime(0, t, 0.1)); intensity += (0 - intensity) * 0.05; S.info.rpm = 1100; S.info.voices = 1; return; }
    const rpm = st.rpm, thr = st.throttle, sp = st.speedN, racing = st.racing;
    S.info.gear = st.gear; S.info.rpm = Math.round(rpm); S.info.voices = 1;
    setEngine(eng, rpm, thr, racing ? 0.11 : 0.04, t);
    fx.intake.filter.frequency.setTargetAtTime(500 + rpm * 0.4, t, 0.05); fx.intake.gain.gain.setTargetAtTime((racing ? 0.05 : 0.01) * (0.3 + thr), t, 0.05);
    fx.exhaust.gain.gain.setTargetAtTime((racing ? 0.12 : 0.02) * (0.3 + 0.7 * thr) * (rpm / 8000), t, 0.05); fx.exhaust.filter.frequency.setTargetAtTime(200 + rpm * 0.12, t, 0.05);
    // Turbo: Pfeifen steigt mit Last und Drehzahl, Blow-off beim Gaswegnehmen
    const spool = thr * Math.max(0, (rpm - 3000) / 5000); fx.turbo.o.frequency.setTargetAtTime(1200 + rpm * 0.9, t, 0.08); fx.turbo.g.gain.setTargetAtTime(racing ? spool * 0.018 : 0, t, 0.12);
    if (racing && lastThr > 0.5 && thr < 0.5 && rpm > 4200) { blow(t); }
    if (racing && thr < 0.5 && rpm > 4800 && Math.random() < dt * 9) pop(t);                // Schubabschaltungs-Knallen
    if (st.shifted) { eng.g.gain.cancelScheduledValues(t); eng.g.gain.setTargetAtTime(0.02, t, 0.015); if (st.shifted > 0 && Math.random() < 0.8) pop(t + 0.05); }
    lastThr = thr; lastRpm = rpm;
    // Fahrwerk / Umgebung
    fx.squeal.gain.gain.setTargetAtTime(racing ? st.slip * 0.16 : 0, t, 0.04); fx.squeal.filter.frequency.setTargetAtTime(1900 + st.slip * 1500 + Math.sin(t * 17) * 120, t, 0.05);
    fx.wind.gain.gain.setTargetAtTime(sp * sp * 0.13, t, 0.1); fx.wind.filter.frequency.setTargetAtTime(350 + sp * 1500, t, 0.1);
    fx.road.gain.gain.setTargetAtTime(racing ? sp * 0.2 : 0, t, 0.1); fx.gravel.gain.gain.setTargetAtTime(racing && st.off ? sp * 0.25 : 0, t, 0.08);
    fx.rain.gain.gain.setTargetAtTime(0.13 * st.wet, t, 0.4);
    // KI-Motoren, räumlich mit Doppler
    for (let i = 0; i < ai.length; i++) {
      const a = ai[i], o = st.ai[i];
      if (!o || !racing) { a.v.g.gain.setTargetAtTime(0, t, 0.1); continue; }
      const closing = -(o.dz - a.lastDz) / Math.max(dt, 1e-3), dop = 1 / (1 - Math.max(-60, Math.min(60, closing)) / 343); a.lastDz = o.dz;
      a.pn.positionX.setTargetAtTime(o.dx, t, 0.05); a.pn.positionY.setTargetAtTime(0.5, t, 0.05); a.pn.positionZ.setTargetAtTime(-o.dz, t, 0.05);
      setEngine(a.v, o.rpm, 0.6, 0.12, t, dop); S.info.voices++;
    }
    S.info.panners = ai.length; intensity += ((racing ? Math.min(1, sp * 1.2 + (st.boosting ? 0.3 : 0)) : 0) - intensity) * Math.min(1, dt * 0.8);
  };
  function burst(t, hp, vol, dur) { if (!S.ok) return; const n = S.ctx.createBufferSource(); n.buffer = noiseBuf; const f = S.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; const g = S.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(f); f.connect(g); g.connect(engBus); n.start(t, Math.random()); n.stop(t + dur + 0.02); }
  function blow(t) { burst(t, 2200, 0.11, 0.35); }
  function pop(t) { burst(t, 500 + Math.random() * 400, 0.16, 0.07); }
  function tone(f, t, dur, type, vol, bus, glide) { const o = S.ctx.createOscillator(), g = S.ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05); }
  function hit(t, hp, vol, dur, bus) { const n = S.ctx.createBufferSource(); n.buffer = noiseBuf; const f = S.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp; const g = S.ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(f); f.connect(g); g.connect(bus); n.start(t, Math.random()); n.stop(t + dur + 0.02); }

  // ---------- Musik v4: komponierte, mehrspurige Stücke ----------
  // Zwei Songs (Menü: entspannter Lo-Fi/Chill in F-Dur, 84 BPM mit Swing; Rennen: treibender Synthwave in a-Moll, 128 BPM, durchgehend im Stil des Anfangs).
  // Arrangement in Abschnitten (Intro/A/B/Break …) mit Fills, Crash und Riser; Instrumente: Kick mit Sidechain-Ducking, Snare, Hi-Hats, Filter-Bass,
  // Stereo-Pad (verstimmte Sägezähne), FM-E-Piano/Glocke, Arpeggio und Lead mit Vibrato über ein Ping-Pong-Delay. Die Renn-Intensität öffnet Filter
  // und schaltet zusätzliche Spuren zu.
  let mDuck, mDrums, mSend, curSong = null, sBar = 0, secI = 0, secBar = 0;
  const panNode = (c, v) => { if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = v; return p; } return c.createGain(); };
  function musicSetup(c) {
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 32;
    const sh = c.createBiquadFilter(); sh.type = 'highshelf'; sh.frequency.value = 7000; sh.gain.value = -2.5;
    hp.connect(sh); sh.connect(musicBus);
    mDuck = c.createGain(); mDuck.connect(hp); mDrums = c.createGain(); mDrums.connect(hp);
    mSend = c.createGain();                                       // Ping-Pong-Delay (punktierte Achtel)
    const dL = c.createDelay(2), dR = c.createDelay(2), fb = c.createGain(), lp = c.createBiquadFilter(), pL = panNode(c, -0.75), pR = panNode(c, 0.75), out = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 2600; fb.gain.value = 0.36; out.gain.value = 0.55;
    mSend.connect(dL); dL.connect(lp); lp.connect(dR); dR.connect(fb); fb.connect(dL); dL.connect(pL); dR.connect(pR); pL.connect(out); pR.connect(out); out.connect(mDuck);
    S._dly = [dL, dR];
  }
  function nz(t, type, f, q, vol, dur, bus, pan = 0) {
    const c = S.ctx, n = c.createBufferSource(); n.buffer = noiseBuf; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; if (q) fl.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); const p = panNode(c, pan);
    n.connect(fl); fl.connect(g); g.connect(p); p.connect(bus); n.start(t, Math.random() * 1.5); n.stop(t + dur + 0.02);
  }
  function kick(t, v, duck = true) {
    const c = S.ctx, o = c.createOscillator(), g = c.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(170, t); o.frequency.exponentialRampToValueAtTime(52, t + 0.09); o.frequency.exponentialRampToValueAtTime(40, t + 0.4);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.004); g.gain.setTargetAtTime(0.0001, t + 0.06, 0.11);
    o.connect(g); g.connect(mDrums); o.start(t); o.stop(t + 0.6); nz(t, 'highpass', 3000, 0, v * 0.18, 0.015, mDrums);
    if (duck) { const d = mDuck.gain; d.cancelScheduledValues(t); d.setValueAtTime(0.42, t); d.setTargetAtTime(1, t + 0.03, 0.085); }
  }
  function snare(t, v) { nz(t, 'bandpass', 1800, 0.8, v, 0.19, mDrums); nz(t, 'highpass', 5500, 0, v * 0.45, 0.1, mDrums, 0.1); tone(195, t, 0.11, 'triangle', v * 0.55, mDrums, 150); }
  function clap(t, v) { [0, 0.011, 0.022].forEach((o, i) => nz(t + o, 'bandpass', 1300, 1.4, v * (i === 2 ? 1 : 0.6), i === 2 ? 0.16 : 0.012, mDrums)); }
  function hat(t, v, open) { nz(t, 'highpass', 8000, 0.5, v, open ? 0.26 : 0.04, mDrums, 0.25); }
  function crash(t, v) { nz(t, 'highpass', 4200, 0, v, 1.8, mDrums, -0.2); nz(t, 'bandpass', 9000, 0.6, v * 0.6, 1.2, mDrums, 0.3); }
  function riser(t, dur, v) {
    const c = S.ctx, n = c.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const fl = c.createBiquadFilter(); fl.type = 'bandpass'; fl.Q.value = 2.5;
    fl.frequency.setValueAtTime(300, t); fl.frequency.exponentialRampToValueAtTime(7000, t + dur); const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + dur);
    n.connect(fl); fl.connect(g); g.connect(mDrums); g.connect(mSend); n.start(t); n.stop(t + dur + 0.01);
  }
  // generische subtraktive Stimme
  function voice(t, midi, dur, o) {
    const c = S.ctx, f = c.createBiquadFilter(), g = c.createGain(), p = panNode(c, o.pan || 0), fr = mtof(midi), a = o.a || 0.005, r = o.r || 0.1, end = t + dur + r * 4;
    f.type = 'lowpass'; f.Q.value = o.q || 0.7; f.frequency.setValueAtTime(Math.min(16000, o.cut + (o.env || 0)), t); if (o.env) f.frequency.setTargetAtTime(o.cut, t + a, o.envT || 0.08);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol, t + a); if (o.sus !== undefined) g.gain.setTargetAtTime(o.vol * o.sus, t + a, o.dec || 0.1); g.gain.setTargetAtTime(0.0001, t + dur, r);
    let lfo = null; if (o.vib) { lfo = c.createOscillator(); lfo.frequency.value = 5.2; const lg = c.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(fr * o.vib, t + Math.min(dur, 0.35)); lfo.connect(lg); lfo.start(t); lfo.stop(end); lfo._g = lg; }
    (o.osc || [['sawtooth', 0, 1]]).forEach(([w, det, mul]) => { const x = c.createOscillator(); x.type = w; x.frequency.value = fr * mul; x.detune.value = det; if (lfo) lfo._g.connect(x.frequency); x.connect(f); x.start(t); x.stop(end); });
    f.connect(g); g.connect(p); p.connect(o.bus || mDuck); if (o.send) { const sg = c.createGain(); sg.gain.value = o.send; g.connect(sg); sg.connect(mSend); }
  }
  function fm(t, midi, dur, vol, ratio, index, send, pan = 0) {   // FM: E-Piano (ratio 1) bzw. Glocke (ratio 3.5)
    const c = S.ctx, fr = mtof(midi), car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain(), p = panNode(c, pan), end = t + dur + 1.2;
    car.frequency.value = fr; mod.frequency.value = fr * ratio; mg.gain.setValueAtTime(fr * index, t); mg.gain.setTargetAtTime(fr * index * 0.12, t, 0.25);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.setTargetAtTime(vol * 0.35, t + 0.01, 0.4); g.gain.setTargetAtTime(0.0001, t + dur, 0.25);
    mod.connect(mg); mg.connect(car.frequency); car.connect(g); g.connect(p); p.connect(mDuck); if (send) { const sg = c.createGain(); sg.gain.value = send; g.connect(sg); sg.connect(mSend); }
    car.start(t); mod.start(t); car.stop(end); mod.stop(end);
  }
  function pad(t, notes, dur, vol, cut) {
    notes.forEach((m, i) => [-9, 9].forEach((det, k) => voice(t, m, dur, { osc: [['sawtooth', det + (i % 2 ? 3 : -3), 1]], vol, cut, a: 0.45, r: 0.5, pan: k ? 0.55 : -0.55, q: 0.5 })));
  }

  const MEL_RACE = [[[0, 76, 3], [3, 74, 1], [4, 72, 2], [6, 71, 2], [8, 72, 2], [10, 74, 2], [12, 76, 4]], [[0, 77, 4], [4, 76, 2], [6, 74, 2], [8, 72, 6], [14, 69, 2]],
    [[0, 72, 3], [3, 74, 1], [4, 76, 2], [6, 79, 2], [8, 76, 4], [12, 74, 2], [14, 72, 2]], [[0, 74, 6], [6, 71, 2], [8, 67, 4], [12, 71, 4]],
    [[0, 76, 3], [3, 74, 1], [4, 72, 2], [6, 71, 2], [8, 72, 2], [10, 76, 2], [12, 81, 4]], [[0, 79, 2], [2, 77, 2], [4, 76, 2], [6, 77, 2], [8, 81, 4], [12, 77, 4]],
    [[0, 77, 3], [3, 76, 1], [4, 74, 2], [6, 72, 2], [8, 74, 4], [12, 77, 4]], [[0, 76, 4], [4, 80, 4], [8, 83, 4], [12, 80, 2], [14, 76, 2]]];
  const MEL_MENU = [[[0, 76, 6], [6, 77, 2], [8, 79, 8]], [[0, 79, 4], [4, 76, 4], [8, 74, 8]], [[0, 72, 6], [6, 74, 2], [8, 77, 8]], [[0, 76, 12], [12, 74, 4]],
    [[0, 74, 6], [6, 72, 2], [8, 69, 8]], [[0, 72, 4], [4, 76, 4], [8, 79, 8]], [[0, 77, 6], [6, 74, 2], [8, 70, 8]], [[0, 72, 16]]];
  const SONGS = {
    race: { bpm: 128, swing: 0, chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62], [57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]], roots: [33, 29, 36, 31, 33, 29, 38, 40],
      secs: [['intro', 8], ['A', 8]], loopTo: 1 },   // nur der treibende Stil vom Anfang (Intro → A in Schleife), kein Lead
    menu: { bpm: 84, swing: 0.18, chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59], [46, 50, 53, 57], [45, 48, 52, 55], [43, 46, 50, 53], [48, 52, 55, 58]], roots: [41, 40, 38, 36, 34, 33, 31, 36],
      secs: [['m_intro', 8], ['m_A', 8], ['m_B', 8], ['m_A', 8]], loopTo: 1 }
  };
  const BASS_PAT = [[0, 0], [3, 0], [6, 12], [8, 0], [10, 0], [11, 12], [14, 0]];
  const ARP = [0, 1, 2, 1, 3, 2, 1, 2, 0, 2, 1, 3, 2, 1, 0, 1];
  const MENU_EP = [[0, 0], [3, 2], [6, 1], [8, 3], [10, 2], [14, 1]];

  function playStep(song, sec, chordI, st, t, s16, last, I) {
    const ch = song.chords[chordI], root = song.roots[chordI], fill = last && st >= 12;
    if (song === SONGS.race) {
      const drums = sec !== 'break', full = sec !== 'intro', lead = false;
      if (st === 0 && secBar === 0 && sec !== 'intro') crash(t, 0.12);
      if (st === 0) pad(t, ch.concat([ch[0] + 12]), s16 * 16 + 0.1, sec === 'break' ? 0.06 : 0.05, sec === 'break' ? 1800 : (sec === 'intro' ? 500 + secBar * 120 : 900 + I * 1700));
      if (drums) {
        if (st % 4 === 0 && !(fill && st > 12)) kick(t, 0.55);
        if (full || secBar >= 4) { if (st === 4 || st === 12) { snare(t, 0.34); clap(t, 0.12); } }
        if (fill) snare(t, 0.07 + (st - 12) * 0.035);
        const sixteenth = I > 0.4 || sec === 'B2'; if (st % 2 === 0 ? st % 4 === 2 : sixteenth) hat(t, st % 4 === 2 ? 0.1 : 0.05, false);
        if ((sec === 'B' || sec === 'B2') && st % 4 === 2 && st % 8 === 6) hat(t, 0.045, true);
      } else { if (last && st >= 8) snare(t, 0.04 + (st - 8) * 0.025); if (st === 0 && secBar === 0) riser(t, s16 * 16 * 4, 0.06); }
      if (sec !== 'break' || secBar >= 2) BASS_PAT.forEach(([bs, oct]) => { if (bs === st) voice(t, root + oct, s16 * 1.6, { osc: [['sawtooth', 0, 1], ['square', -8, 0.5]], vol: 0.075, cut: 260 + I * 340, env: 1600 + I * 1800, envT: 0.07, q: 7, r: 0.04 }); });
      if (full) { const n = ch[ARP[st] % 3] + 12 + (ARP[st] === 3 ? 12 : 0); voice(t, n, s16 * 0.85, { osc: [['square', 0, 1]], vol: sec === 'break' ? 0.06 : 0.052 + I * 0.02, cut: 1300 + I * 2400, env: 2200, envT: 0.05, q: 3, r: 0.05, send: 0.35, pan: st % 2 ? 0.35 : -0.35 }); }
      if (lead) MEL_RACE[chordI].forEach(([ms, m, len]) => { if (ms === st) voice(t, m + (sec === 'B2' ? 12 : 0), s16 * len * 0.95, { osc: [['sawtooth', -6, 1], ['square', 7, 1], ['sine', 0, 0.5]], vol: 0.07, cut: 2000 + I * 2000, env: 1800, envT: 0.12, q: 2, a: 0.012, r: 0.12, vib: 0.006, send: 0.42 }); });
    } else {
      const beat = sec !== 'm_intro';
      if (st === 0) { pad(t, ch, s16 * 16 + 0.2, 0.028, 1100); voice(t, root, s16 * 14, { osc: [['sine', 0, 1], ['triangle', 0, 2]], vol: beat ? 0.11 : 0.07, cut: 600, a: 0.02, r: 0.3 }); }
      if (beat && st === 10) voice(t, root, s16 * 5, { osc: [['sine', 0, 1]], vol: 0.08, cut: 500, a: 0.02, r: 0.2 });
      MENU_EP.forEach(([es, ni]) => { if (es === st) fm(t, ch[ni % ch.length] + 12, s16 * 3, 0.07, 1, 2.2, 0.3, (ni - 1.5) * 0.3); });
      if (sec === 'm_B') MEL_MENU[chordI].forEach(([ms, m, len]) => { if (ms === st) fm(t, m + 12, s16 * len, 0.045, 3.5, 1.6, 0.5, 0.15); });
      if (beat) {
        if (st === 0 || st === 10) kick(t, 0.32, false);
        if (st === 8) { nz(t, 'bandpass', 2400, 1.2, 0.07, 0.07, mDrums); tone(330, t, 0.05, 'triangle', 0.04, mDrums, 280); }
        if (st % 4 === 2) hat(t, 0.028, false); if (st === 14) hat(t, 0.016, false);
      }
      if (last && st === 12 && secI % 2 === 1) nz(t, 'highpass', 3000, 0, 0.03, 1.2, mSend);
    }
  }
  function sched() {
    if (!S.ok || !S.musicActive || S.ctx.state !== 'running') { if (S.ok) nextT = Math.max(nextT, S.ctx.currentTime); return; }
    const want = S.mode === 'race' ? SONGS.race : SONGS.menu;
    while (nextT < S.ctx.currentTime + 0.3) {
      const st = step % 16;
      if (st === 0 && curSong !== want) { curSong = want; sBar = 0; secI = 0; secBar = 0; S._dly.forEach(d => d.delayTime.setValueAtTime(60 / want.bpm * 0.75, nextT)); }
      const song = curSong || want, s16 = 60 / song.bpm / 4, sec = song.secs[secI];
      const t = nextT + (st % 2 ? song.swing * s16 : 0);
      playStep(song, sec[0], sBar % 8, st, t, s16, secBar === sec[1] - 1, song === SONGS.race ? intensity : 0);
      nextT += s16; step++;
      if (step % 16 === 0) { sBar++; secBar++; if (secBar >= sec[1]) { secBar = 0; secI++; if (secI >= song.secs.length) secI = song.loopTo; } }
    }
    S.info.section = (curSong && curSong.secs[secI][0]) || '';
  }
  // ---------- Einzelklänge ----------
  const ok_ = () => S.ok && S.sound;
  S.ui = function (kind) { if (!ok_()) return; const t = S.ctx.currentTime; if (kind === 'click') tone(1100, t, 0.06, 'sine', 0.07, sfxBus, 1500); else if (kind === 'select') { tone(660, t, 0.08, 'triangle', 0.09, sfxBus); tone(990, t + 0.07, 0.12, 'triangle', 0.09, sfxBus); } else tone(520, t, 0.09, 'sine', 0.07, sfxBus, 330); };
  S.beep = function (high) { if (ok_()) tone(high ? 880 : 440, S.ctx.currentTime, high ? 0.5 : 0.18, 'square', 0.1, sfxBus); };
  S.bump = function () { if (!ok_()) return; const t = S.ctx.currentTime; hit(t, 200, 0.35, 0.22, sfxBus); tone(90, t, 0.2, 'sine', 0.3, sfxBus, 40); };
  S.lap = function () { if (!ok_()) return; const t = S.ctx.currentTime; [72, 76, 79, 84].forEach((m, i) => tone(mtof(m), t + i * 0.09, 0.28, 'triangle', 0.09, sfxBus)); };
  S.boost = function () { if (!ok_()) return; const t = S.ctx.currentTime; hit(t, 800, 0.2, 0.55, sfxBus); tone(200, t, 0.55, 'sawtooth', 0.05, sfxBus, 900); };
  S.audioInfo = () => ({ ok: S.ok, state: S.ctx && S.ctx.state, gear: S.info.gear, rpm: S.info.rpm, voices: S.info.voices, panners: ai.length, layers: ['harmonics', 'intake', 'exhaust', 'turbo', 'squeal', 'wind', 'road', 'rain'], compressor: !!comp, reverb: !!rev, masterActive: S.masterActive, musicActive: S.musicActive, section: S.info.section, gears: 6 });
  return S;
})();
