/* Welt: Himmel, Terrain, Straße (nass/trocken), Fluss, Bäume, Felswände (El Capitan / Half Dome), Regen, Autos */
const World = (() => {
  const W = {};
  // Gemeinsame Nebel-Uniforms (werden per Material.onBeforeCompile in jedes Programm eingehängt)
  const fogU = W.fogU = { uCamMat: { value: new THREE.Matrix4() }, uFogColor: { value: new THREE.Color(0.6, 0.7, 0.8) }, uFogSun: { value: new THREE.Vector3(0, 1, 0) }, uFogSunColor: { value: new THREE.Color(1, 0.8, 0.6) },
    uFogDens: { value: 0.0002 }, uMistDens: { value: 0.001 }, uFogH0: { value: 14 }, uFogHK: { value: 1 / 70 }, uFogBlue: { value: 0.6 } };
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth; varying vec3 vFogWorld; uniform mat4 uCamMat;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = -mvPosition.z; vFogWorld = (uCamMat * mvPosition).xyz;\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogDensity; varying float vFogDepth; varying vec3 vFogWorld;\n uniform vec3 uFogColor; uniform vec3 uFogSun; uniform vec3 uFogSunColor; uniform float uFogDens; uniform float uMistDens; uniform float uFogH0; uniform float uFogHK; uniform float uFogBlue;\n#endif';
  THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    float fd = vFogDepth; float fh0 = cameraPosition.y, fh1 = vFogWorld.y, fk = uFogHK;
    float e0 = exp(-fk * max(fh0 - uFogH0, 0.0)), e1 = exp(-fk * max(fh1 - uFogH0, 0.0));
    float favg = abs(fh1 - fh0) < 1.0 ? e0 : clamp((e0 - e1) / (fk * (fh1 - fh0)), 0.0, 1.0);
    float fod = fd * (uFogDens + uMistDens * favg);
    float ff = 1.0 - exp(-fod);
    vec3 fv = normalize(vFogWorld - cameraPosition);
    float fsun = pow(max(dot(fv, normalize(uFogSun)), 0.0), 5.0);
    vec3 fcol = mix(uFogColor, uFogColor * vec3(0.72, 0.88, 1.2), clamp(fd / 7000.0, 0.0, 1.0) * uFogBlue);
    fcol += uFogSunColor * fsun * (0.25 + 0.6 * favg) * min(1.0, fd / 1400.0);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fcol, clamp(ff, 0.0, 1.0));
  #endif`;
  const _addFog = sh => { for (const k in fogU) sh.uniforms[k] = fogU[k]; };
  W._addFog = _addFog;
  THREE.Material.prototype.onBeforeCompile = function (sh) { _addFog(sh); };
  const C = hex => new THREE.Color(hex).convertSRGBToLinear();
  W.C = C;
  const SUN_DIR = new THREE.Vector3(-0.55, 0.32, 0.72).normalize();
  const TOD = {   // el = Sonnenhöhe °, az = Azimut ° (0 = Nord, 90 = Ost); Farben sRGB
    morning: { el: 11, az: 100, sun: 0xffc48a, int: 2.5, hemi: 0.5, hemiSky: 0xcfd8ee, fog: 0xd9c3b0, sunScat: 0xffb878, hor: [0.95, 0.72, 0.58], zen: [0.22, 0.38, 0.72], exp: 1.0, mist: 0.0022, dens: 0.00022 },
    noon: { el: 52, az: 195, sun: 0xfff1de, int: 3.4, hemi: 0.6, hemiSky: 0xcfe3ff, fog: 0xb4cde4, sunScat: 0xfff0d0, hor: [0.72, 0.84, 0.95], zen: [0.12, 0.34, 0.76], exp: 0.95, mist: 0.0005, dens: 0.00016 },
    evening: { el: 8, az: 252, sun: 0xffb985, int: 2.7, hemi: 0.5, hemiSky: 0xd5cbd0, fog: 0xcdb7a6, sunScat: 0xffa862, hor: [0.96, 0.74, 0.55], zen: [0.2, 0.34, 0.68], exp: 1.0, mist: 0.0011, dens: 0.0002 },
  };
  W.tod = 'evening'; W.todP = TOD.evening; W.mistAmt = 0; W.sunBase = 3.0; W.hemiBase = 0.5; W.expBase = 0.95;
  W.sunDirOf = name => { const p = TOD[name], el = p.el * Math.PI / 180, az = p.az * Math.PI / 180; return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize(); };

  // ---------- Prozedurale Texturen ----------
  function canvasTex(size, draw, repeat, srgb = true) {
    const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (repeat) t.repeat.set(repeat[0], repeat[1]);
    t.anisotropy = 4; if (srgb) t.encoding = THREE.sRGBEncoding; return t;
  }
  function speckle(g, s, base, vari, n, size) {
    g.fillStyle = base; g.fillRect(0, 0, s, s);
    for (let i = 0; i < n; i++) { const v = (Math.random() - 0.5) * vari; const l = 128 + v; g.fillStyle = `rgba(${l},${l},${l},0.35)`; const z = 1 + Math.random() * size; g.fillRect(Math.random() * s, Math.random() * s, z, z); }
  }
  const texAsphalt = () => canvasTex(256, (g, s) => { speckle(g, s, '#4a4b4e', 90, 5000, 2.5); g.strokeStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(Math.random() * s, 0); g.lineTo(Math.random() * s, s); g.stroke(); } }, [3, 1]);
  const texGrass = () => canvasTex(256, (g, s) => { speckle(g, s, '#c4c4c4', 110, 6000, 3); }, [900, 700]);
  const texRock = () => canvasTex(512, (g, s) => {
    g.fillStyle = '#9d9a94'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 260; i++) { const x = Math.random() * s, w = 1 + Math.random() * 6, l = 80 + Math.random() * 120; g.fillStyle = `rgba(${l * .55|0},${l * .55|0},${l * .55|0},${0.15 + Math.random() * .3})`; g.fillRect(x, 0, w, s); }
    for (let i = 0; i < 18; i++) { const x = Math.random() * s, w = 6 + Math.random() * 22; const gr = g.createLinearGradient(0, 0, 0, s); gr.addColorStop(0, 'rgba(20,18,16,0)'); gr.addColorStop(0.3 + Math.random() * .3, 'rgba(25,22,20,.45)'); gr.addColorStop(1, 'rgba(20,18,16,0)'); g.fillStyle = gr; g.fillRect(x, 0, w, s); }
    for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(30,25,20,${Math.random() * .12})`; g.fillRect(Math.random() * s, Math.random() * s, 2, 6 + Math.random() * 30); }
  }, [3, 3]);
  // Roughness-Map: Pfützen = sehr glatt (dunkel), Rest rau
  const texPuddle = () => canvasTex(512, (g, s) => {
    const im = g.createImageData(s, s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const n = Track.fbm(x * 0.02, y * 0.02, 4) + (Math.random() - 0.5) * 0.08;
      const v = n > 0.52 ? 0.12 : (n > 0.46 ? 0.12 + (0.52 - n) / 0.06 * 0.6 : 0.78);
      const k = Math.round(v * 255), i = (y * s + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = k; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }, [3, 1], false);

  const texLoader = new THREE.TextureLoader();
  function loadTex(path, srgb = true) { const t = texLoader.load(path); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.encoding = THREE.sRGBEncoding; return t; }

  // ---------- Szene ----------
  W._skyMesh = (f) => skyMesh(f);
  W.init = function (canvas, opts) {
    const r = W.renderer = new THREE.WebGLRenderer({ canvas, antialias: !opts.mobile, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.mobile ? 1.5 : 2));
    r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.95;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = W.scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(C(0xbfd0dc), 0.00026);
    const cam = W.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.5, 20000);
    W.wet = 0; W.rainAmt = 0;

    buildSky(); buildLights(); buildTerrain(); buildRoad(); buildRiver(); buildRocks(); buildRain();
    W._todApplied = false; W.setTimeOfDay('evening'); W.resize();
  };
  // ---------- Nachbearbeitung (Bloom, Tone-Mapping, Vignette) ----------
  const FinalShader = {
    uniforms: { tDiffuse: { value: null }, exposure: { value: 1.0 }, vig: { value: 0.35 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float exposure; uniform float vig; varying vec2 vUv;
      void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb * exposure;
        c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); c = clamp(c, 0.0, 1.0); c = pow(c, vec3(1.0 / 2.2));
        float d = distance(vUv, vec2(0.5)); c *= 1.0 - smoothstep(0.38, 0.95, d) * vig; gl_FragColor = vec4(c, 1.0); }`
  };
  W.quality = 'low';
  W.setQuality = function (q) {
    const r = W.renderer; W.quality = q; { const ms = q === 'high' ? 4096 : 2048; if (W.sun.shadow.mapSize.x !== ms) { W.sun.shadow.mapSize.set(ms, ms); if (W.sun.shadow.map) { W.sun.shadow.map.dispose(); W.sun.shadow.map = null; } } } const post = q !== 'low' && !!THREE.EffectComposer;
    skyUniforms.uLin.value = post ? 1 : 0;
    if (!post) { W.composer = null; r.toneMapping = THREE.ACESFilmicToneMapping; }
    else {
      r.toneMapping = THREE.NoToneMapping;
      const size = r.getSize(new THREE.Vector2()), pr = r.getPixelRatio();
      const rt = q === 'high' && r.capabilities.isWebGL2 ? new THREE.WebGLMultisampleRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType, format: THREE.RGBAFormat }) : new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType, format: THREE.RGBAFormat });
      if (rt.samples !== undefined && q === 'high') rt.samples = 4;
      const comp = new THREE.EffectComposer(r, rt); comp.setPixelRatio(pr); comp.setSize(size.x, size.y);
      comp.addPass(new THREE.RenderPass(W.scene, W.camera));
      const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(size.x * (q === 'high' ? 0.5 : 0.25), size.y * (q === 'high' ? 0.5 : 0.25)), 0.55, 0.7, 2.4); W.bloom = bloom; comp.addPass(bloom);
      W.finalPass = new THREE.ShaderPass(FinalShader); comp.addPass(W.finalPass); W.composer = comp;
    }
    W.scene.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); } });
  };
  W.render = function () {
    W.camera.updateMatrixWorld(); fogU.uCamMat.value.copy(W.camera.matrixWorld);
    if (W.composer) { W.finalPass.uniforms.exposure.value = (W.expBase - W.rainAmt * 0.12) * 0.9; W.composer.render(); } else W.renderer.render(W.scene, W.camera);
  };
  W.resize = function () {
    const w = innerWidth, h = innerHeight; W.renderer.setSize(w, h, false); W.camera.aspect = w / h; W.camera.updateProjectionMatrix(); if (W.composer) { W.composer.setSize(w, h); if (W.bloom) W.bloom.resolution.set(w * (W.quality === 'high' ? 0.5 : 0.25), h * (W.quality === 'high' ? 0.5 : 0.25)); }
  };

  const skyUniforms = { uSun: { value: SUN_DIR.clone() }, uCloud: { value: 0 }, uLin: { value: 0 }, uHorC: { value: new THREE.Vector3(.72, .82, .92) }, uZenC: { value: new THREE.Vector3(.12, .32, .72) } };
  function skyMesh(forEnv) {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, defines: forEnv ? { ENVMAP: 1 } : {}, uniforms: forEnv ? { uSun: { value: SUN_DIR.clone() }, uCloud: { value: 0 }, uLin: { value: 0 }, uHorC: { value: new THREE.Vector3() }, uZenC: { value: new THREE.Vector3() } } : skyUniforms,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `varying vec3 vD; uniform vec3 uSun; uniform float uCloud; uniform float uLin; uniform vec3 uHorC; uniform vec3 uZenC;
        float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
        void main(){
          vec3 d = normalize(vD); float y = max(d.y, 0.0);
          vec3 zen = mix(uZenC, vec3(0.28,0.32,0.38), uCloud);
          vec3 hor = mix(uHorC, vec3(0.55,0.58,0.62), uCloud);
          vec3 col = mix(hor, zen, pow(y, 0.45));
          float c = n(d.xz/(y+0.35)*2.2) * 0.6 + n(d.xz/(y+0.35)*5.0) * 0.3;
          float cl = smoothstep(0.35 - uCloud*0.3, 0.95, c) * (0.25 + uCloud*0.75);
          float sd = max(dot(d, normalize(uSun)), 0.0);
          // Wolkenloch um die Sonne (Lichtdurchbruch)
          float hole = smoothstep(0.985, 0.998, sd);
          cl *= 1.0 - hole * 0.95;
          col = mix(col, mix(vec3(1.0), vec3(0.5,0.52,0.56), uCloud), cl);
          col += vec3(1.0,0.85,0.6) * pow(sd, 8.0) * 0.35 + vec3(1.0,0.9,0.7) * pow(sd, 90.0) * 0.8;
          #ifndef ENVMAP
          col += vec3(60.0,52.0,38.0) * smoothstep(0.9993, 0.9997, sd);   // Sonnenscheibe (HDR)
#endif
          if (uLin > 0.5) col = pow(max(col, vec3(0.0)), vec3(2.2));
          gl_FragColor = vec4(col, 1.0);
        }`
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), m); mesh.scale.setScalar(forEnv ? 200 : 15000); mesh.frustumCulled = false; mesh.renderOrder = -10;
    return mesh;
  }
  function buildSky() {
    W.sky = skyMesh(false); W.scene.add(W.sky);
    W.rebuildEnv();
  }
  W.rebuildEnv = function () {
    const es = new THREE.Scene(), P = W.todP, hor = P.hor, zen = P.zen;
    { // Umgebungshimmel für Reflexionen: Vertex-Farbverlauf (robust, ohne eigenen Shader)
      const g = new THREE.SphereGeometry(200, 48, 24), p = g.attributes.position, cols = new Float32Array(p.count * 3), v = new THREE.Vector3(), sc = new THREE.Color(P.sunScat).convertSRGBToLinear();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).normalize(); const y = Math.max(v.y, 0), sd = Math.max(v.dot(SUN_DIR), 0), t = Math.pow(y, 0.45), gl = Math.pow(sd, 8) * 0.35 + Math.pow(sd, 90) * 0.8;
        for (let k = 0; k < 3; k++) cols[i * 3 + k] = Math.pow(hor[k], 2.2) * (1 - t) + Math.pow(zen[k], 2.2) * t + gl * [sc.r, sc.g, sc.b][k];
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); es.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    }
    const sunB = new THREE.Mesh(new THREE.SphereGeometry(9, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(60, 52, 38) })); sunB.position.copy(SUN_DIR).multiplyScalar(180); es.add(sunB);
    const gnd = new THREE.Mesh(new THREE.CircleGeometry(190, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: C(0x405030) })); gnd.position.y = -2; es.add(gnd);
    const pm = new THREE.PMREMGenerator(W.renderer); const old = W.env; W.env = pm.fromScene(es, 0.02, 0.1, 1000).texture; W.scene.environment = W.env; pm.dispose(); if (old) old.dispose();
  };
  W.setTimeOfDay = function (name) {
    if (!TOD[name]) name = 'noon'; if (W.tod === name && W._todApplied) return; W.tod = name; W.todP = TOD[name]; W._todApplied = true;
    SUN_DIR.copy(W.sunDirOf(name)); W.sunDir = SUN_DIR; skyUniforms.uSun.value.copy(SUN_DIR); const P = TOD[name];
    skyUniforms.uHorC.value.set(...P.hor); skyUniforms.uZenC.value.set(...P.zen); W.sunBase = P.int; W.hemiBase = P.hemi; W.expBase = P.exp;
    W.sun.color.copy(C(P.sun)); W.hemi.color.copy(C(P.hemiSky)); fogU.uFogSun.value.copy(SUN_DIR); fogU.uFogSunColor.value.copy(C(P.sunScat)).multiplyScalar(0.8);
    W.rebuildEnv(); W.setWeather(W.rainAmt || 0, 0.016);
  };
  W.setMist = function (target, dt = 0.016) { W.mistAmt += (target - W.mistAmt) * Math.min(1, dt * 0.6); };
  W.fogInfo = function () { const f = h => fogU.uFogDens.value + fogU.uMistDens.value * Math.exp(-fogU.uFogHK.value * Math.max(h - fogU.uFogH0.value, 0)); return { densityFloor: f(15), density300: f(315), sunEl: Math.asin(SUN_DIR.y) * 180 / Math.PI, tod: W.tod, mist: W.mistAmt, color: fogU.uFogColor.value.getHex() }; };
  W.update = function (dt) { fogU.uCamMat.value.copy(W.camera.matrixWorld); if (W.updateVeg) W.updateVeg(dt); };
  function buildLights() {
    const s = W.scene;
    W.hemi = new THREE.HemisphereLight(C(0xcfe3ff), C(0x4a5a30), 0.5); s.add(W.hemi);
    const sun = W.sun = new THREE.DirectionalLight(C(0xfff0d8), 3.2);
    sun.castShadow = true; W.shadowExt = 42; const c = sun.shadow.camera; c.left = c.bottom = -W.shadowExt; c.right = c.top = W.shadowExt; c.near = 1; c.far = 420;
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.00025; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2.2;
    s.add(sun); s.add(sun.target);
  }
  function gridMesh(G, arr, dec, stride, skipInner, lower) {
    const w = G.w, h = G.h, gw = Math.floor((w - 1) / stride) + 1, gh = Math.floor((h - 1) / stride) + 1;
    const pos = new Float32Array(gw * gh * 3), col = new Float32Array(gw * gh * 3), rk = new Float32Array(gw * gh), uvs = new Float32Array(gw * gh * 2), idx = [];
    const hAt = (ix, iz) => dec(arr[Math.min(iz, h - 1) * w + Math.min(ix, w - 1)]);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const ix = i * stride, iz = j * stride, x = -G.hx + ix * G.step, z = -G.hz + iz * G.step, hh = hAt(ix, iz), o = (j * gw + i) * 3;
      const sx = (hAt(ix + stride, iz) - hAt(Math.max(ix - stride, 0), iz)) / (2 * stride * G.step), sz = (hAt(ix, iz + stride) - hAt(ix, Math.max(iz - stride, 0))) / (2 * stride * G.step);
      const slope = Math.hypot(sx, sz), elev = hh + Track.BASE;
      let y = hh; if (lower && Math.abs(x) < 3250 && Math.abs(z) < 2650) y -= 12;
      const crag = Track.sstep(0.5, 1.1, slope); if (crag > 0) y += (Track.fbm(x * 0.045 + 11, z * 0.045 + 3, 4) - 0.5) * 16 * crag + (Track.fbm(x * 0.12, z * 0.12 + h * 0.05, 3) - 0.5) * 5 * crag;       // Felskanten/Kerben auf steilen Hängen
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; uvs[(j * gw + i) * 2] = x * 0.05; uvs[(j * gw + i) * 2 + 1] = (slope > 0.5 ? y * 0.05 : z * 0.05);
      // Material nach Höhe/Neigung: Wiese, Nadelwald, Granit, alpines Gestein
      const n1 = Track.fbm(x * 0.01, z * 0.01, 3), n2 = Track.fbm(x * 0.0035 + 4, z * 0.0035 + 9, 3);
      const rock = Math.min(1, Track.sstep(0.42, 0.85, slope) + Track.sstep(1750, 2250, elev) * 0.7);
      rk[j * gw + i] = rock;
      let r, g, b2;
      if (elev < 1215 && slope < 0.12) { r = 0.30 + n1 * 0.12; g = 0.42 + n1 * 0.10; b2 = 0.16; }                  // Talwiese
      else { r = 0.13 + n1 * 0.06; g = 0.24 + n1 * 0.06; b2 = 0.11; }                                          // Wald
      const rr = 0.52 - n2 * 0.22, rg = 0.50 - n2 * 0.21, rb = 0.47 - n2 * 0.20;
      col[o] = Math.pow(r * (1 - rock) + rr * rock, 2.2); col[o + 1] = Math.pow(g * (1 - rock) + rg * rock, 2.2); col[o + 2] = Math.pow(b2 * (1 - rock) + rb * rock, 2.2);
    }
    for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
      if (skipInner) { const x = -G.hx + (i + 0.5) * stride * G.step, z = -G.hz + (j + 0.5) * stride * G.step; if (Math.abs(x) < skipInner[0] && Math.abs(z) < skipInner[1]) continue; }
      const a = j * gw + i, b = a + 1, c = a + gw, d = c + 1; idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aRock', new THREE.BufferAttribute(rk, 1)); g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function buildTerrain() {
    const rockT = loadTex('textures/rock_diff.jpg'), grassT = loadTex('textures/grass_diff.jpg');
    const info = Track.gridInfo(), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, bumpMap: rockT, bumpScale: 2.2 });
    mat.onBeforeCompile = sh => {
      _addFog(sh); sh.uniforms.rockMap = { value: rockT }; sh.uniforms.grassMap = { value: grassT };
      sh.vertexShader = 'attribute float aRock; varying float vRock; varying vec3 vWPos; varying vec3 vONormal;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vRock = aRock; vWPos = position; vONormal = normal;');
      sh.fragmentShader = 'uniform sampler2D rockMap; uniform sampler2D grassMap; varying float vRock; varying vec3 vWPos; varying vec3 vONormal;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
        vec3 nn = abs(normalize(vONormal)); nn = pow(nn, vec3(5.0)); nn /= (nn.x + nn.y + nn.z);
        vec3 rk = texture2D(rockMap, vWPos.zy * 0.045).rgb * nn.x + texture2D(rockMap, vWPos.xz * 0.045).rgb * nn.y + texture2D(rockMap, vWPos.xy * 0.045).rgb * nn.z;
        vec3 rk2 = texture2D(rockMap, vWPos.xz * 0.011 + 0.3).rgb;
        vec3 gr = texture2D(grassMap, vWPos.xz * 0.16).rgb * 0.7 + texture2D(grassMap, vWPos.xz * 0.9).rgb * 0.3;
        vec3 det = mix(gr, mix(rk, rk2 * rk * 2.0, 0.3), smoothstep(0.1, 0.7, vRock));
        float dl = dot(det, vec3(0.3333)); diffuseColor.rgb *= vec3(clamp(dl * mix(2.1, 1.25, smoothstep(0.1, 0.7, vRock)), 0.25, 1.9));`);
    };
    W.terrainMat = mat;
    const gi = gridMesh(info.inner, info.arrays.inner, info.dec, 2, null, false);
    const mi = new THREE.Mesh(gi, mat); mi.receiveShadow = true; W.scene.add(mi); W.terrainInner = mi;
    const go = gridMesh(info.outer, info.arrays.outer, info.dec, 2, [3150, 2550], true);
    const mo = new THREE.Mesh(go, mat); W.scene.add(mo);
    W.terrainTris = gi.index.count / 3 + go.index.count / 3;
  }
  function buildRoad() {
    const half = Track.ROAD_W / 2, L = Track.L, N = Math.round(L / 3), pos = [], uv = [], uv2 = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const s = (i / N) * L, a = Track.world(s, -half), b = Track.world(s, half);
      pos.push(a.x, a.y + 0.06, a.z, b.x, b.y + 0.06, b.z); uv.push(0, s / 5, 3, s / 5); uv2.push(0, s / 30, 1, s / 30);
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('uv2', new THREE.Float32BufferAttribute(uv2, 2)); g.setIndex(idx); g.computeVertexNormals();
    const asph = loadTex('textures/asphalt_diff.jpg'), anor = loadTex('textures/asphalt_nor.jpg', false);
    const pud = texPuddle(); pud.repeat.set(1, 1);
    const mat = new THREE.MeshStandardMaterial({ map: asph, normalMap: anor, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: pud, roughness: 1, metalness: 0, envMapIntensity: 1 });
    const uni = W.roadUni = { uWet: { value: 0 } };
    mat.onBeforeCompile = sh => {
      _addFog(sh); sh.uniforms.uWet = uni.uWet;
      sh.vertexShader = 'attribute vec2 uv2; varying vec2 vUvP;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vUvP = uv2;');
      sh.fragmentShader = 'uniform float uWet; varying vec2 vUvP;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= mix(1.0, 0.5, uWet) * 1.25;')
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;
          float pr = texture2D( roughnessMap, vUvP ).g;
          roughnessFactor = mix(0.93 + 0.0 * pr, mix(0.32, 0.02, smoothstep(0.1, 0.8, 1.0 - pr)) , uWet);`);
    };
    W.roadMat = mat; W.roadGeo = g;
    const road = new THREE.Mesh(g, mat); road.receiveShadow = true; W.scene.add(road);
    const white = new THREE.MeshStandardMaterial({ color: C(0xe8e8e0), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    W.lineMat = white;
    const P = [], I = []; let base = 0;
    function ribbon(d0, w, s0, s1, yo) {
      const n = Math.max(2, Math.ceil((s1 - s0) / 3));
      for (let i = 0; i <= n; i++) { const s = s0 + (s1 - s0) * i / n, a = Track.world(s, d0 - w / 2), b = Track.world(s, d0 + w / 2); P.push(a.x, a.y + yo, a.z, b.x, b.y + yo, b.z); if (i < n) { const k = base + i * 2; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      base += (n + 1) * 2;
    }
    ribbon(-half + 0.8, 0.22, 0, L, 0.075); ribbon(half - 0.8, 0.22, 0, L, 0.075);
    for (let s = 0; s < L - 12; s += 14) ribbon(0, 0.2, s, s + 6, 0.075);
    const cw = (Track.ROAD_W - 1.8) / 8;
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) ribbon(-half + 0.9 + i * cw + cw / 2, cw, j * 1.2, j * 1.2 + 1.2, 0.08);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); lg.setIndex(I); lg.computeVertexNormals();
    const lm = new THREE.Mesh(lg, white); lm.receiveShadow = true; W.scene.add(lm);
    const shoulder = new THREE.MeshStandardMaterial({ color: C(0x6a6458), roughness: 1 });
    [-1, 1].forEach(sd => { const pp = [], ii = [], M = Math.round(L / 3); for (let i = 0; i <= M; i++) { const s = i / M * L, a = Track.world(s, sd * half), b = Track.world(s, sd * (half + 1.3)); pp.push(a.x, a.y + 0.04, a.z, b.x, b.y + 0.0, b.z); if (i < M) { const k = i * 2; ii.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); sg.setIndex(ii); sg.computeVertexNormals(); W.scene.add(new THREE.Mesh(sg, shoulder)); });
    const post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.15, 0.9, 0.15), new THREE.MeshStandardMaterial({ color: C(0xffffff), roughness: 0.6 }), Math.floor(L / 25) * 2);
    let k = 0; const mm = new THREE.Matrix4();
    for (let s = 0; s < L - 25; s += 25) [-1, 1].forEach(sd => { if (k >= post.count) return; const w = Track.world(s, sd * (half + 2.6)); mm.makeTranslation(w.x, w.y + 0.5, w.z); post.setMatrixAt(k++, mm); });
    post.castShadow = true; W.scene.add(post);
  }
  function buildRiver() {
    const r = Track.geo.river, n = r.x.length, pp = [], ii = [], uv = [], hw = r.width / 2; let acc = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); let dx = r.x[b] - r.x[a], dz = r.z[b] - r.z[a]; const m = Math.hypot(dx, dz) || 1; dx /= m; dz /= m;
      if (i) acc += Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1]);
      const y = r.y[i] - Track.BASE - 0.35, w = hw * (0.8 + 0.3 * Math.sin(i * 0.2));
      pp.push(r.x[i] - dz * w, y, r.z[i] + dx * w, r.x[i] + dz * w, y, r.z[i] - dx * w); uv.push(0, acc / 20, 1, acc / 20);
      if (i < n - 1) { const k = i * 2; ii.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ii); g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: C(0x1f5560), roughness: 0.04, metalness: 0.1, envMapIntensity: 0.8, side: THREE.DoubleSide })); m.receiveShadow = true; W.scene.add(m);
  }
  function buildRocks() { /* Felswände kommen jetzt aus den realen Höhendaten (El Capitan, Half Dome, Cathedral Rocks …) */ }
  function conifer(rings, seg, h, r0, jag) {   // Nadelbaum als Rotationsprofil mit gezackten Astetagen (rund statt Kegel)
    const pos = [], col = [], idx = [], rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
    const tiers = rings; let vi = 0;
    for (let t = 0; t < tiers; t++) {
      const y0 = h * (0.12 + 0.82 * t / tiers), y1 = y0 + h * 0.32, rad = r0 * (1 - t / (tiers + 0.6));
      const base = vi;
      for (let k = 0; k < seg; k++) { const a = k / seg * Math.PI * 2, rr = rad * (1 + (rnd() - 0.5) * jag), x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        pos.push(x, y0, z); const sh = 0.55 + 0.45 * (t / tiers); col.push(0.10 * sh, 0.30 * sh, 0.13 * sh); vi++; }
      pos.push(0, y1, 0); const light = 0.55 + 0.5 * (t / tiers); col.push(0.18 * light, 0.42 * light, 0.2 * light); const tip = vi++;
      for (let k = 0; k < seg; k++) idx.push(base + k, tip, base + (k + 1) % seg);
    }
    pos.push(0, 0, 0); col.push(0.12, 0.08, 0.05); const trunkBase = vi++; pos.push(0, h * 0.2, 0.0); col.push(0.12, 0.08, 0.05); const trunkTop = vi++;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col.map(v => Math.pow(v, 2.2)), 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function buildTrees() {
    const cnt = 8000, pos = [], rnd = (() => { let s = 1234; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), r = Track.geo.river;
    let guard = 0;
    while (pos.length < cnt && guard++ < 250000) {
      const x = (rnd() - 0.5) * 6200, z = (rnd() - 0.5) * 5000, h = Track.height(x, z), elev = h + Track.BASE;
      if (elev > 2050) continue;
      const sx = Track.height(x + 6, z) - Track.height(x - 6, z), sz = Track.height(x, z + 6) - Track.height(x, z - 6), slope = Math.hypot(sx, sz) / 12;
      if (slope > 0.85) continue;
      const dr = Track.nearest(x, z); if (dr < 12) continue;
      let bad = false; for (let i = 0; i < r.x.length; i += 2) if (Math.abs(r.x[i] - x) < 22 && Math.abs(r.z[i] - z) < 22) { bad = true; break; } if (bad) continue;
      if (elev < 1215 && Track.fbm(x * 0.011, z * 0.011, 3) < 0.5) continue;       // Talboden: Wiesen mit Baumgruppen
      pos.push([x, h, z, 0.75 + rnd() * 0.9, dr]);
    }
    const near = pos.filter(t => t[4] < 260), far = pos.filter(t => t[4] >= 260);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide });
    const mk = (geo, list) => { const m = new THREE.InstancedMesh(geo, mat, list.length), d = new THREE.Object3D(); list.forEach((t, i) => { d.position.set(t[0], t[1] - 0.3, t[2]); const s = t[3] * 1.5; d.scale.set(s, s * (0.9 + 0.3 * ((i * 7919) % 100) / 100), s); d.rotation.y = i * 2.4; d.updateMatrix(); m.setMatrixAt(i, d.matrix); }); m.castShadow = true; return m; };
    W.scene.add(mk(conifer(7, 10, 15, 3.6, 0.55), near));
    W.scene.add(mk(conifer(4, 6, 15, 3.4, 0.25), far));
    W.treeCount = pos.length;
  }
  function buildRain() {
    const n = 5000, g = new THREE.BufferGeometry(), p = new Float32Array(n * 6);
    W.rainSeed = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { W.rainSeed[i * 3] = Math.random() * 70 - 35; W.rainSeed[i * 3 + 1] = Math.random() * 40; W.rainSeed[i * 3 + 2] = Math.random() * 70 - 35; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: C(0xcfd8e6), transparent: true, opacity: 0.0, fog: false, depthWrite: false }));
    m.frustumCulled = false; W.rain = m; W.scene.add(m); W._rt = 0;
  }
  W.updateRain = function (dt, camPos, fwd, speed) {
    const m = W.rain; m.visible = W.rainAmt > 0.02; if (!m.visible) return;
    m.material.opacity = 0.4 * W.rainAmt; const p = m.geometry.attributes.position.array, s = W.rainSeed, n = s.length / 3;
    W._rt += dt; const fall = 26, len = 0.7 + speed * 0.012;
    const lean = speed * 0.02;
    for (let i = 0; i < n; i++) {
      let y = (s[i * 3 + 1] - W._rt * fall) % 40; if (y < 0) y += 40;
      const x = camPos.x + ((s[i * 3] - camPos.x % 70 + 105) % 70) - 35, z = camPos.z + ((s[i * 3 + 2] - camPos.z % 70 + 105) % 70) - 35;
      const yy = camPos.y - 8 + y, k = i * 6;
      p[k] = x; p[k + 1] = yy; p[k + 2] = z; p[k + 3] = x - fwd.x * lean; p[k + 4] = yy + len; p[k + 5] = z - fwd.z * lean;
    }
    m.geometry.attributes.position.needsUpdate = true;
  };
  // Wetter-Blend: amt 0 = klar, 1 = Regen (Lichtdurchbruch der Sonne bleibt!)
  W.setWeather = function (amt, dt = 0.016) {
    W.rainAmt = amt; W.wet += (amt - W.wet) * Math.min(1, dt * 1.2); const w_ = W.wet, P = W.todP, m = W.mistAmt;
    skyUniforms.uCloud.value = Math.min(1, amt * 0.85 + m * 0.5); W.roadUni.uWet.value = w_;
    const fogC = C(P.fog).lerp(C(0x7f8a94), Math.min(1, amt + m * 0.7)); fogU.uFogColor.value.copy(fogC); W.scene.fog.color.copy(fogC);
    fogU.uFogDens.value = P.dens + amt * 0.0011 + m * 0.0013; fogU.uMistDens.value = P.mist + m * 0.006 + amt * 0.0004; fogU.uFogBlue.value = 0.7 - m * 0.4;
    W.sun.intensity = W.sunBase * (1 - amt * 0.45 - m * 0.55); W.hemi.intensity = W.hemiBase * (1 - amt * 0.3) + m * 0.15; W.renderer.toneMappingExposure = W.expBase - amt * 0.12;
    W.roadMat.envMapIntensity = 1 + w_ * 1.6; W.lineMat.roughness = 0.7 - w_ * 0.45;
  };
  const _r = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3();
  W.followSun = function (target) {   // Schatten-Frustum folgt dem Spieler, an Textel-Raster gerastet (kein Flimmern)
    const L = SUN_DIR; _r.crossVectors(new THREE.Vector3(0, 1, 0), L).normalize(); _u.crossVectors(L, _r).normalize();
    const texel = (2 * W.shadowExt) / W.sun.shadow.mapSize.x, px = target.dot(_r), py = target.dot(_u);
    _t.copy(target).addScaledVector(_r, Math.round(px / texel) * texel - px).addScaledVector(_u, Math.round(py / texel) * texel - py);
    W.sun.target.position.copy(_t); W.sun.position.copy(_t).addScaledVector(L, 220); W.sun.target.updateMatrixWorld();
  };
  W.setShadows = function (on) { W.renderer.shadowMap.enabled = on; W.sun.castShadow = on; W.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); };

  // ---------- Autos ----------
  let _shadowTex;
  W.makeShadow = function (len = 4.5, wid = 2.0) {   // enge Kontakt-Verdunkelung (AO) direkt unter der Karosserie – kein großer Fake-Schatten
    if (!_shadowTex) { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d');
      const gr = g.createRadialGradient(32, 64, 4, 32, 64, 60); gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.38)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.scale(1, 2); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); g.restore(); _shadowTex = new THREE.CanvasTexture(c); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wid * 1.12, len * 1.04).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: _shadowTex, transparent: true, depthWrite: false, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.position.y = 0.02; m.renderOrder = 2; return m;
  };
  W.makeFlame = function () { const f = new THREE.Mesh(new THREE.ConeGeometry(0.3, 2.2, 8).rotateX(-Math.PI / 2).translate(0, 0, -3.2), new THREE.MeshBasicMaterial({ color: 0x66ccff, transparent: true, opacity: 0.8 })); f.position.set(0, 0.6, 0); f.visible = false; return f; };
  W.makeCar = function (color) {
    const car = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: C(color), roughness: 0.28, metalness: 0.55, envMapIntensity: 1.2 });
    const dark = new THREE.MeshStandardMaterial({ color: C(0x15181c), roughness: 0.5, metalness: 0.2 });
    const glass = new THREE.MeshStandardMaterial({ color: C(0x0b1118), roughness: 0.05, metalness: 0.8, envMapIntensity: 1.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.5, 4.3), paint); body.position.y = 0.55; car.add(body);
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.3, 1.2), paint); nose.position.set(0, 0.45, 1.9); nose.rotation.x = 0.15; car.add(nose);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.9), glass); cab.position.set(0, 1.0, -0.2); car.add(cab);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 1.4), paint); roof.position.set(0, 1.27, -0.2); car.add(roof);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.5), dark); wing.position.set(0, 1.1, -2.1); car.add(wing);
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.3), dark); w1.position.set(0.6, 0.9, -2.05); const w2 = w1.clone(); w2.position.x = -0.6; car.add(w1, w2);
    const wg = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 18).rotateZ(Math.PI / 2); car.userData.wheels = [];
    [[-1, 1.35], [1, 1.35], [-1, -1.4], [1, -1.4]].forEach(([sx, z]) => { const piv = new THREE.Group(); piv.position.set(sx * 0.95, 0.38, z); const w = new THREE.Mesh(wg, dark); piv.add(w); car.add(piv); car.userData.wheels.push({ pivot: piv, mesh: w, front: z > 0, side: sx }); });
    const tl = new THREE.MeshBasicMaterial({ color: C(0xff2010) }); const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.05), tl); t1.position.set(0.6, 0.65, -2.17); const t2 = t1.clone(); t2.position.x = -0.6; car.add(t1, t2);
    const hl = new THREE.MeshBasicMaterial({ color: C(0xfff6d0) }); const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.05), hl); h1.position.set(0.65, 0.58, 2.3); const h2 = h1.clone(); h2.position.x = -0.65; car.add(h1, h2);
    car.traverse(o => { if (o.isMesh) o.castShadow = true; });
    car.userData.body = body;
    const flame = W.makeFlame(); car.add(flame); car.userData.flame = flame;
    const sh = W.makeShadow(); car.add(sh); car.userData.shadow = sh;
    car.userData.setBrake = on => { tl.color.setHex(on ? 0xff3010 : 0x6a1408); car.userData.brakeOn = on; };
    return car;
  };
  return W;
})();
