/* Vegetation & Wasserfälle: Bäume als Stamm-Mesh + gekreuzte, alpha-getestete Textur-Karten (prozedural gemalte Nadel-/Laubkronen) – wenige Polygone,
   viel Detail (Tricks aus der Spiele-Praxis: Alpha-Cards, Textur-Varianten, Instancing, Windschwingen im Vertex-Shader). Dazu Gras-/Buschkarten, Felsbrocken, Wasserfälle. */
(() => {
  const W = World; const C = W.C;
  W.timeU = { value: 0 };
  let counts = { trees: 0, trunks: true, species: 0, grass: 0, rocks: 0, waterfalls: 0, cragDetail: true };
  const rngMk = seed => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };

  // ---------- Texturen ----------
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function toTex(c) { const t = new THREE.CanvasTexture(c); t.anisotropy = 4; t.encoding = THREE.sRGBEncoding; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }
  function conifer(kind) {            // kind: 'fir' (dichte Fichte/Tanne), 'pine' (lichte Kiefer)
    const c = canvas(256, 512), g = c.getContext('2d'), R = rngMk(kind === 'fir' ? 11 : 29), tiers = kind === 'fir' ? 11 : 6;
    const base = kind === 'fir' ? [26, 62, 38] : [50, 86, 46];
    for (let t = 0; t < tiers; t++) {
      const f = t / (tiers - 1), yb = 470 - t * (kind === 'fir' ? 40 : 66), hw = (kind === 'fir' ? 108 : 120) * (1 - f * 0.86) + 10;
      // dunkler Kern, damit keine Löcher entstehen
      g.fillStyle = `rgb(${base[0] * 0.55 | 0},${base[1] * 0.55 | 0},${base[2] * 0.55 | 0})`; g.beginPath(); g.moveTo(128, yb - (kind === 'fir' ? 54 : 70)); g.lineTo(128 + hw * 0.9, yb + 16); g.lineTo(128 - hw * 0.9, yb + 16); g.closePath(); g.fill();
      const n = kind === 'fir' ? 330 : 190;
      for (let k = 0; k < n; k++) {
        const side = R() * 2 - 1, x = 128 + side * hw, ex = Math.abs(side), y = yb + ex * (kind === 'fir' ? 30 : 38) - R() * (kind === 'fir' ? 50 : 40) * (1 - ex * 0.5);
        const lit = 0.8 + 0.4 * R() + ex * 0.14 + f * 0.08, a = R() * Math.PI * 2, len = 7 + R() * (kind === 'fir' ? 11 : 15);
        g.strokeStyle = `rgb(${Math.min(255, base[0] * lit * 1.1) | 0},${Math.min(255, base[1] * lit * 1.25) | 0},${Math.min(255, base[2] * lit) | 0})`; g.lineWidth = 1.6 + R() * 1.6;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.abs(Math.sin(a)) * len * 0.8 + 2); g.stroke();
      }
      if (kind === 'pine') { g.strokeStyle = 'rgb(70,50,34)'; g.lineWidth = 3; for (let b = -1; b <= 1; b += 2) { g.beginPath(); g.moveTo(128, yb + 6); g.quadraticCurveTo(128 + b * hw * 0.55, yb - 6, 128 + b * hw, yb + 26); g.stroke(); } }
    }
    g.strokeStyle = 'rgb(30,70,40)'; g.lineWidth = 3; g.beginPath(); g.moveTo(128, 470 - (tiers - 1) * (kind === 'fir' ? 40 : 66) - 40); g.lineTo(128, 6); g.stroke();
    return toTex(c);
  }
  function broadleaf() {
    const c = canvas(256, 256), g = c.getContext('2d'), R = rngMk(47);
    g.strokeStyle = 'rgb(62,46,34)'; g.lineWidth = 6; g.beginPath(); g.moveTo(128, 256); g.lineTo(128, 150); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(128, 170); g.lineTo(80, 110); g.moveTo(128, 160); g.lineTo(176, 100); g.stroke();
    for (let k = 0; k < 900; k++) { const a = R() * Math.PI * 2, rr = Math.sqrt(R()) * 1, x = 128 + Math.cos(a) * rr * 112, y = 104 + Math.sin(a) * rr * 84, lit = 0.65 + 0.6 * (1 - (y - 20) / 170) + R() * 0.15, r = 5 + R() * 9;
      g.fillStyle = `rgb(${54 * lit | 0},${112 * lit | 0},${44 * lit | 0})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    for (let k = 0; k < 160; k++) { const a = R() * Math.PI * 2, rr = Math.sqrt(R()), x = 128 + Math.cos(a) * rr * 100, y = 90 + Math.sin(a) * rr * 66; g.fillStyle = `rgba(160,190,90,${0.25 + R() * 0.3})`; g.beginPath(); g.arc(x, y, 3 + R() * 4, 0, 7); g.fill(); }
    return toTex(c);
  }
  function grassTex(bush) {
    const c = canvas(128, 128), g = c.getContext('2d'), R = rngMk(bush ? 5 : 3);
    const n = bush ? 190 : 150; for (let k = 0; k < n; k++) { const x = 64 + (R() - 0.5) * (bush ? 100 : 108), h = (bush ? 40 : 55) + R() * (bush ? 50 : 62), l = 0.6 + R() * 0.7, bend = (R() - 0.5) * 26;
      g.strokeStyle = bush ? `rgb(${60 * l | 0},${96 * l | 0},${50 * l | 0})` : `rgb(${(88 + R() * 60) * l | 0},${(122 + R() * 40) * l | 0},${(48 + R() * 20) * l | 0})`; g.lineWidth = bush ? 4 : 1.3 + R() * 1.1; g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + bend * 0.4, 128 - h * 0.5, x + bend, 128 - h); g.stroke(); }
    return toTex(c);
  }
  function barkTex() { const c = canvas(64, 128), g = c.getContext('2d'), R = rngMk(9); g.fillStyle = '#4a3a2c'; g.fillRect(0, 0, 64, 128); for (let k = 0; k < 160; k++) { const x = R() * 64, l = 40 + R() * 70; g.fillStyle = `rgba(${R() > 0.5 ? '20,14,10' : '110,88,66'},${0.18 + R() * 0.25})`; g.fillRect(x, R() * 128, 1 + R() * 3, l); } const t = toTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }

  // ---------- Geometrie ----------
  function merge(list) {
    const pos = [], nor = [], uv = [], idx = []; let off = 0;
    list.forEach(g => { const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(u.getX(i), u.getY(i)); } g.index.array.forEach(i => idx.push(i + off)); off += p.count; });
    const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); m.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); m.setIndex(idx); return m;
  }
  function cardsGeo(wd, ht, y0, angles) {   // gekreuzte Karten (Normalen werden im Shader ersetzt, s. foliageMat)
    return merge(angles.map(a => new THREE.PlaneGeometry(wd, ht).translate(0, ht / 2 + y0, 0).rotateY(a)));
  }
  /* Laub-Beleuchtung ohne Hell/Dunkel-Bruch – Tricks aus der Spiele-Praxis (SpeedTree, Horizon Zero Dawn, Ghost of Tsushima, "foliage normals"):
     1) Normalen-Übertragung: statt der Kartennormale (dreht sich mit jeder Karte; DoubleSide kippt sie auf der Rückseite → eine Kartenhälfte hell,
        die andere dunkel) wird pro Pixel eine Kugel-/Ellipsoid-Normale vom Kronenmittelpunkt aus berechnet. Alle Karten eines Baums teilen sich so
        dieselbe glatte Volumen-Schattierung, unabhängig von Kartenlage, Instanz-Drehung und Blickrichtung (kein faceDirection-Flip).
     2) Wrap-Lighting: N·L wird "umwickelt", die Schattenseite bekommt noch einen Teil des Sonnenlichts (Laub streut Licht im Inneren).
     3) Transluzenz: im Gegenlicht scheint die Sonne durch die Nadeln/Blätter (Rückstreuung, Blick Richtung Sonne).
     4) Ambient Occlusion nach Kronenhöhe/-radius: unten/innen dunkler, außen/oben heller – statt einseitig gebackenem Licht in der Textur. */
  function foliageMat(tex, o = {}) {
    const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
    const U = { uCY: { value: o.cy || 0 }, uSph: { value: o.sph || 0 }, uWrap: { value: o.wrap ?? 0.6 }, uTrans: { value: o.trans ?? 0.35 }, uFill: { value: o.fill ?? 0.1 }, uAO: { value: new THREE.Vector4(...(o.ao || [0, 1, 1, 1])) } };
    m.onBeforeCompile = sh => {
      W._addFog(sh); sh.uniforms.uTime = W.timeU; Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform float uTime; uniform float uCY; varying vec3 vCtr; varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vLoc = position;
        #ifdef USE_INSTANCING
          float sw = sin(uTime * 1.4 + instanceMatrix[3].x * 0.07 + instanceMatrix[3].z * 0.05) * 0.06 * smoothstep(1.5, 12.0, position.y);
          transformed.x += sw * position.y * 0.5; transformed.z += sw * position.y * 0.3;
        #endif`).replace('#include <project_vertex>', `#include <project_vertex>
        vec4 ctrW = vec4(0.0, uCY, 0.0, 1.0);
        #ifdef USE_INSTANCING
          ctrW = instanceMatrix * ctrW;
        #endif
        vCtr = (modelViewMatrix * ctrW).xyz;`);
      sh.fragmentShader = 'uniform float uSph; uniform float uWrap; uniform float uTrans; uniform float uFill; uniform vec4 uAO; varying vec3 vCtr; varying vec3 vLoc;\n' + sh.fragmentShader
        .replace('#include <normal_fragment_begin>', `float faceDirection = 1.0;
          vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
          vec3 dd = -vViewPosition - vCtr; dd -= upV * dot(dd, upV) * 0.4;           // Ellipsoid (etwas flacher als Kugel)
          vec3 sphN = normalize(dd + upV * 0.0001) + normalize(vViewPosition) * 0.45;  // Vorderseite der Krone zeigt zur Kamera
          vec3 normal = normalize(mix(upV, normalize(sphN), uSph));
          vec3 geometryNormal = normal;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float aoH = smoothstep(uAO.x, uAO.x + uAO.y, vLoc.y), aoR = clamp(length(vLoc.xz) / uAO.z, 0.0, 1.0);
          diffuseColor.rgb *= mix(uAO.w, 1.0, clamp(aoH * 0.65 + aoR * 0.45, 0.0, 1.0));`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          {
            vec3 Ld = directionalLights[0].direction; float nl = dot(normal, Ld);
            float wrapX = max(0.0, clamp((nl + uWrap) / (1.0 + uWrap), 0.0, 1.0) - clamp(nl, 0.0, 1.0));
            float tr = pow(clamp(dot(-geometry.viewDir, Ld), 0.0, 1.0), 4.0) * uTrans;
            reflectedLight.directDiffuse += directionalLights[0].color * material.diffuseColor * (wrapX + tr + uFill);
          }
          #endif`);
    };
    return m;
  }

  function buildTrees() {
    const R = rngMk(20251127), geo = Track.geo, rv = geo.river;
    // Belegungsraster: Straße/Fluss freihalten (O(1)-Abfrage statt Brute-Force)
    const HX = 3200, HZ = 2600, CS = 8, GW = Math.ceil(2 * HX / CS), GH = Math.ceil(2 * HZ / CS), occ = new Uint8Array(GW * GH);
    const mark = (x, z, r, v) => { const cx = Math.floor((x + HX) / CS), cz = Math.floor((z + HZ) / CS), k = Math.ceil(r / CS); for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { if (i * i + j * j > k * k) continue; const a = cx + i, b = cz + j; if (a < 0 || b < 0 || a >= GW || b >= GH) continue; occ[b * GW + a] |= v; } };
    for (let i = 0; i < Track.N; i += 2) mark(Track.px[i], Track.pz[i], 14, 1);
    for (let i = 0; i < rv.x.length; i++) mark(rv.x[i], rv.z[i], 24, 2);
    const occAt = (x, z) => { const a = Math.floor((x + HX) / CS), b = Math.floor((z + HZ) / CS); return (a < 0 || b < 0 || a >= GW || b >= GH) ? 3 : occ[b * GW + a]; };
    W.occAt = occAt;
    const TREES = 26000, lists = { fir: [], pine: [], oak: [] }; let tries = 0, total = 0;
    while (total < TREES && tries++ < 600000) {
      const x = (R() - 0.5) * 6300, z = (R() - 0.5) * 5100, o = occAt(x, z); if (o) continue;
      const h = Track.height(x, z), elev = h + Track.BASE; if (elev > 2080) continue;
      const sx = Track.height(x + 7, z) - Track.height(x - 7, z), sz = Track.height(x, z + 7) - Track.height(x, z - 7), slope = Math.hypot(sx, sz) / 14; if (slope > 0.9) continue;
      const n1 = Track.fbm(x * 0.011, z * 0.011, 3);
      if (elev < 1216) { if (n1 < 0.47 && R() > 0.06) continue; }                 // Talboden: Wiesen mit Hainen
      else if (R() > 1 - Track.sstep(1750, 2080, elev) * 0.85) continue;           // Baumgrenze: lichter werdend
      const nearRiver = (occ[Math.floor((z + HZ) / CS) * GW + Math.floor((x + HX) / CS)] & 2) !== 0;
      const rr = R(); let sp;
      if (elev < 1216) sp = (n1 > 0.62 && rr < 0.5) ? 'oak' : (rr < 0.62 ? 'pine' : (rr < 0.8 ? 'fir' : 'oak')); else if (elev < 1700) sp = rr < 0.58 ? 'fir' : (rr < 0.9 ? 'pine' : 'oak'); else sp = rr < 0.7 ? 'pine' : 'fir';
      lists[sp].push([x, h, z, 0.75 + R() * 0.95 + (sp === 'pine' ? 0.2 : 0), R() * 6.28, 0.85 + R() * 0.3]); total++;
    }
    const bark = barkTex(), trunkMat = new THREE.MeshStandardMaterial({ map: bark, roughness: 1 });
    const defs = { fir: { tex: conifer('fir'), w: 7.2, h: 15, y0: 1.8, trunk: [0.12, 0.36, 7] }, pine: { tex: conifer('pine'), w: 9, h: 15.5, y0: 3.2, trunk: [0.15, 0.4, 11] }, oak: { tex: broadleaf(), w: 12, h: 11, y0: 3.4, trunk: [0.22, 0.5, 6] } };
    const dummy = new THREE.Object3D(), col = new THREE.Color(); counts.trees = 0;
    Object.entries(lists).forEach(([k, list]) => {
      if (!list.length) return; const d = defs[k];
      const cg = cardsGeo(d.w, d.h, d.y0, [0, Math.PI / 3, 2 * Math.PI / 3]), cm = new THREE.InstancedMesh(cg, foliageMat(d.tex, { cy: d.y0 + d.h * (k === 'oak' ? 0.55 : 0.4), sph: 0.75, wrap: 0.5, trans: 0.22, fill: 0.03, ao: [d.y0, d.h * 0.8, d.w * 0.45, 0.55] }), list.length);
      const tg = new THREE.CylinderGeometry(d.trunk[0], d.trunk[1], d.trunk[2], 7).translate(0, d.trunk[2] / 2, 0), tm = new THREE.InstancedMesh(tg, trunkMat, list.length);
      list.forEach((t, i) => { dummy.position.set(t[0], t[1] - 0.2, t[2]); dummy.rotation.set(0, t[4], 0); dummy.scale.set(t[3], t[3] * t[5], t[3]); dummy.updateMatrix(); cm.setMatrixAt(i, dummy.matrix); tm.setMatrixAt(i, dummy.matrix); const v = 0.82 + (i * 37 % 100) / 100 * 0.3; col.setRGB(v, v * (0.96 + (i % 7) * 0.01), v * 0.95); cm.setColorAt(i, col); });
      cm.frustumCulled = tm.frustumCulled = false; cm.castShadow = true; tm.castShadow = true;
      cm.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: d.tex, alphaTest: 0.42, side: THREE.DoubleSide });
      W.scene.add(cm); W.scene.add(tm); counts.trees += list.length; counts.species++;
    });
    W.treeCount = counts.trees;
  }

  function buildGround() {
    const R = rngMk(777), dummy = new THREE.Object3D(), col = new THREE.Color();
    // Gras-/Buschkarten in einem Korridor um die Strecke (nur ebene Wiese)
    const gTex = grassTex(false), bTex = grassTex(true), gl = [], bl = [], rl = [];
    for (let k = 0; k < 90000 && gl.length < 14000; k++) {
      const s = R() * Track.L, d = (R() < 0.5 ? -1 : 1) * (9.5 + Math.pow(R(), 1.6) * 55); const w = Track.world(s, d); if (W.occAt(w.x, w.z) & 2) continue;
      const h = Track.height(w.x, w.z), elev = h + Track.BASE; if (elev > 1240) continue; const sx = Track.height(w.x + 5, w.z) - Track.height(w.x - 5, w.z); if (Math.abs(sx) > 4) continue;
      (R() < 0.1 ? bl : gl).push([w.x, h, w.z, 0.7 + R() * 0.7, R() * 6.28]);
    }
    const mk = (list, tex, wd, ht) => { const m = new THREE.InstancedMesh(cardsGeo(wd, ht, 0, [0, Math.PI / 2]), foliageMat(tex, { sph: 0, wrap: 0.4, trans: 0.15, fill: 0.0, ao: [0, ht, wd, 0.5] }), list.length); list.forEach((t, i) => { dummy.position.set(t[0], t[1] - 0.05, t[2]); dummy.rotation.set(0, t[4], 0); dummy.scale.setScalar(t[3]); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); const v = 0.8 + (i * 13 % 100) / 100 * 0.35; col.setRGB(v, v, v * 0.9); m.setColorAt(i, col); }); m.frustumCulled = false; return m; };
    W.scene.add(mk(gl, gTex, 0.8, 0.55)); W.scene.add(mk(bl, bTex, 1.4, 0.95)); counts.grass = gl.length + bl.length;
    // Felsbrocken (Granit-Blöcke) an Straßenrändern und Hängen
    const rg = new THREE.IcosahedronGeometry(1, 1), p = rg.attributes.position; for (let i = 0; i < p.count; i++) { const f = 0.78 + Track.fbm(p.getX(i) * 2.1 + 3, p.getZ(i) * 2.1 + p.getY(i), 3) * 0.55; p.setXYZ(i, p.getX(i) * f * 1.2, p.getY(i) * f * 0.8, p.getZ(i) * f); } rg.computeVertexNormals();
    for (let k = 0; k < 60000 && rl.length < 900; k++) { const s = R() * Track.L, d = (R() < 0.5 ? -1 : 1) * (10 + Math.pow(R(), 2) * 90), w = Track.world(s, d); if (W.occAt(w.x, w.z) & 2) continue; rl.push([w.x, Track.height(w.x, w.z), w.z, 0.5 + Math.pow(R(), 3) * 2.8, R() * 6.28]); }
    const rt = new THREE.TextureLoader().load('textures/rock_diff.jpg'); rt.wrapS = rt.wrapT = THREE.RepeatWrapping; rt.encoding = THREE.sRGBEncoding;
    const rm = new THREE.InstancedMesh(rg, new THREE.MeshStandardMaterial({ map: rt, color: C(0xb8b2a8), roughness: 0.95 }), rl.length);
    rl.forEach((t, i) => { dummy.position.set(t[0], t[1] + t[3] * 0.25, t[2]); dummy.rotation.set(0, t[4], 0); dummy.scale.set(t[3], t[3] * 0.9, t[3] * 0.9); dummy.updateMatrix(); rm.setMatrixAt(i, dummy.matrix); }); rm.castShadow = true; rm.frustumCulled = false; W.scene.add(rm); counts.rocks = rl.length;
  }

  // ---------- Wasserfälle ----------
  const falls = [];
  function descent(x0, z0) {
    // höchsten Punkt in der Nähe suchen, dann dem steilsten Gefälle folgen
    let bx = x0, bz = z0, bh = -1e9; for (let dx = -260; dx <= 260; dx += 20) for (let dz = -260; dz <= 260; dz += 20) { const h = Track.height(x0 + dx, z0 + dz); if (h > bh) { bh = h; bx = x0 + dx; bz = z0 + dz; } }
    let x = bx, z = bz; const pts = [[x, Track.height(x, z), z]];
    for (let i = 0; i < 160; i++) { const hx = Track.height(x + 6, z) - Track.height(x - 6, z), hz = Track.height(x, z + 6) - Track.height(x, z - 6), m = Math.hypot(hx, hz) || 1; if (i > 8 && m / 12 < 0.35) break; x -= hx / m * 6; z -= hz / m * 6; pts.push([x, Track.height(x, z), z]); }
    return pts;
  }
  function streakTex() { const c = canvas(64, 256), g = c.getContext('2d'), R = rngMk(5); g.clearRect(0, 0, 64, 256); for (let k = 0; k < 70; k++) { const x = R() * 64, l = 40 + R() * 150, y = R() * 256, a = 0.25 + R() * 0.55; const gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, `rgba(235,245,255,0)`); gr.addColorStop(0.3, `rgba(235,245,255,${a})`); gr.addColorStop(1, `rgba(235,245,255,0)`); g.fillStyle = gr; g.fillRect(x, y, 1 + R() * 2.5, l); } const t = toTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  function mistTex() { const c = canvas(64, 64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(240,248,255,.75)'); gr.addColorStop(1, 'rgba(240,248,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return toTex(c); }
  function buildWaterfalls() {
    const lm = Track.geo.landmarks, targets = [['Yosemite Falls (oben)', 16], ['Bridalveil Fall', 11]], st = streakTex(), mt = mistTex();
    targets.forEach(([name, width]) => {
      const p = lm[name]; if (!p) return; const pts = descent(p[0], p[1]); if (pts.length < 6) return;
      const pos = [], uv = [], idx = [], n = pts.length;
      for (let i = 0; i < n; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[2] - a[2], m = Math.hypot(dx, dz) || 1, nx = -dz / m, nz = dx / m;
        // Normale des Hangs (nach außen) für den Abstand zur Wand
        const hx = Track.height(pts[i][0] + 6, pts[i][2]) - Track.height(pts[i][0] - 6, pts[i][2]), hz = Track.height(pts[i][0], pts[i][2] + 6) - Track.height(pts[i][0], pts[i][2] - 6), hm = Math.hypot(hx, hz) || 1, ox = -hx / hm * 3.0, oz = -hz / hm * 3.0;
        const w = width * (0.7 + 0.5 * i / n) / 2; pos.push(pts[i][0] + ox - nx * w, pts[i][1] + 1, pts[i][2] + oz - nz * w, pts[i][0] + ox + nx * w, pts[i][1] + 1, pts[i][2] + oz + nz * w); uv.push(0, i / n * 4, 1, i / n * 4); if (i < n - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      const tex = st.clone(); tex.needsUpdate = true; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -2 });
      const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; W.scene.add(mesh);
      const base = pts[n - 1], sprites = []; for (let i = 0; i < 9; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: mt, transparent: true, depthWrite: false, opacity: 0.4 })); s.position.set(base[0] + (Math.random() - 0.5) * 26, base[1] + 4 + Math.random() * 6, base[2] + (Math.random() - 0.5) * 26); s.scale.setScalar(26 + Math.random() * 20); W.scene.add(s); sprites.push(s); }
      falls.push({ name, tex, sprites, drop: pts[0][1] - base[1] }); counts.waterfalls++;
    });
  }
  W.updateVeg = function (dt) { W.timeU.value += dt; falls.forEach(f => { f.tex.offset.y -= dt * 0.55; f.sprites.forEach((s, i) => { s.material.opacity = 0.28 + 0.14 * Math.sin(W.timeU.value * 0.8 + i); }); }); };
  W.vegInfo = () => ({ ...counts, falls: falls.map(f => ({ n: f.name, drop: Math.round(f.drop) })) });
  W.buildVegetation = function () { buildTrees(); buildGround(); buildWaterfalls(); };
})();
