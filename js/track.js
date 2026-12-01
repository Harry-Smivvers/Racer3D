/* Yosemite-Valley: echte Höhendaten (AWS Terrain Tiles / USGS 3DEP) + OSM-Straßenverlauf.
   Koordinaten: x = Ost, z = Süd, y = Höhe über BASE (m ü. NN). Daten werden von data/ geladen (Track.load()). */
const Track = (() => {
  const T = { BASE: 1190, ROAD_W: 15, ready: false };
  let geo, inner, outer;
  let N, L, step, px, py, pz, tx, tz, kap, slp;

  T.load = async function () {
    // DEM liegt als RGB-PNG vor (R = Hochbyte, G = Tiefbyte) -> verlustfrei per Canvas dekodieren
    const png = url => new Promise((res, rej) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, im.width, im.height).data, a = new Uint16Array(im.width * im.height); for (let i = 0; i < a.length; i++) a[i] = (d[i * 4] << 8) | d[i * 4 + 1]; res(a); }; im.onerror = () => rej(new Error('DEM nicht ladbar: ' + url)); im.src = url; });
    const [g, bi, bo] = await Promise.all([fetch('data/yosemite_geo.json').then(r => r.json()), png('data/dem_inner.png'), png('data/dem_outer.png')]);
    geo = g; inner = bi; outer = bo; T.geo = g;
    // Strecke: geschlossene Spline durch die (bereits geglätteten) Punkte
    const pts = g.track.x.map((x, i) => new THREE.Vector3(x, g.track.y[i] - T.BASE, g.track.z[i]));
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal'); curve.arcLengthDivisions = 6000;
    L = curve.getLength(); N = Math.round(L / 2); step = L / N;
    px = new Float32Array(N); py = new Float32Array(N); pz = new Float32Array(N); tx = new Float32Array(N); tz = new Float32Array(N); kap = new Float32Array(N); slp = new Float32Array(N);
    for (let i = 0; i < N; i++) { const p = curve.getPointAt(i / N); px[i] = p.x; py[i] = p.y; pz[i] = p.z; }
    for (let i = 0; i < N; i++) {
      const a = (i + N - 1) % N, b = (i + 1) % N, dx = px[b] - px[a], dz = pz[b] - pz[a], m = Math.hypot(dx, dz);
      tx[i] = dx / m; tz[i] = dz / m; slp[i] = (py[b] - py[a]) / m;
    }
    const raw = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let d = Math.atan2(tx[(i + 1) % N], tz[(i + 1) % N]) - Math.atan2(tx[(i + N - 1) % N], tz[(i + N - 1) % N]);
      while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; raw[i] = d / (2 * step);
    }
    for (let i = 0; i < N; i++) { let s = 0; for (let j = -12; j <= 12; j++) s += raw[(i + j + N) % N]; kap[i] = s / 25; }
    let xmin = 1e9, xmax = -1e9, zmin = 1e9, zmax = -1e9;
    for (let i = 0; i < N; i++) { xmin = Math.min(xmin, px[i]); xmax = Math.max(xmax, px[i]); zmin = Math.min(zmin, pz[i]); zmax = Math.max(zmax, pz[i]); }
    Object.assign(T, { L, N, step, px, py, pz, tx, tz, kap, bounds: { xmin, xmax, zmin, zmax }, ready: true });
  };

  const wrap = s => { s %= L; return s < 0 ? s + L : s; };
  T.wrap = wrap;
  T.at = function (s, o) {      // o: optionales Zielobjekt (kein Müll pro Frame)
    const f = wrap(s) / step, i = Math.floor(f) % N, j = (i + 1) % N, u = f - Math.floor(f); o = o || {};
    const ttx = tx[i] + (tx[j] - tx[i]) * u, ttz = tz[i] + (tz[j] - tz[i]) * u, m = Math.hypot(ttx, ttz) || 1;
    o.x = px[i] + (px[j] - px[i]) * u; o.y = py[i] + (py[j] - py[i]) * u; o.z = pz[i] + (pz[j] - pz[i]) * u; o.tx = ttx / m; o.tz = ttz / m; o.k = kap[i] + (kap[j] - kap[i]) * u; o.slope = slp[i] + (slp[j] - slp[i]) * u; return o;
  };
  // d > 0 = rechts der Fahrtrichtung; y = Fahrbahnoberfläche
  T.world = function (s, d, o) {
    o = o || {}; T.at(s, o); const x = o.x, z = o.z, tx_ = o.tx, tz_ = o.tz;
    o.x = x - tz_ * d; o.z = z + tx_ * d; o.yaw = Math.atan2(tx_, tz_); o.pitch = Math.atan(o.slope); return o;
  };
  T.nearest = function (x, z) {
    let best = 1e18; for (let i = 0; i < N; i += 3) { const d = (px[i] - x) ** 2 + (pz[i] - z) ** 2; if (d < best) best = d; } return Math.sqrt(best);
  };

  function bil(arr, w, h, fx, fz) {
    fx = Math.min(Math.max(fx, 0), w - 1.001); fz = Math.min(Math.max(fz, 0), h - 1.001);
    const ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz, o = iz * w + ix;
    return (arr[o] * (1 - ax) * (1 - az) + arr[o + 1] * ax * (1 - az) + arr[o + w] * (1 - ax) * az + arr[o + w + 1] * ax * az);
  }
  const dec = v => v / geo.scale + geo.offset - T.BASE;
  // Geländehöhe (m über BASE), nahtlos zwischen Innen- (8 m) und Außenraster (40 m)
  T.height = function (x, z) {
    const I = geo.inner, O = geo.outer;
    const ho = dec(bil(outer, O.w, O.h, (x + O.hx) / O.step, (z + O.hz) / O.step));
    const ex = I.hx - Math.abs(x), ez = I.hz - Math.abs(z), e = Math.min(ex, ez);
    if (e <= 0) return ho;
    const hi = dec(bil(inner, I.w, I.h, (x + I.hx) / I.step, (z + I.hz) / I.step));
    if (e > 500) return hi;
    const t = e / 500; return ho + (hi - ho) * (t * t * (3 - 2 * t));
  };
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const vnoise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return (hash(xi, yi) * (1 - u) + hash(xi + 1, yi) * u) * (1 - v) + (hash(xi, yi + 1) * (1 - u) + hash(xi + 1, yi + 1) * u) * v; };
  T.fbm = (x, y, o = 4) => { let a = 0.5, s = 0, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; };
  T.sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  T.gridInfo = () => ({ inner: geo.inner, outer: geo.outer, dec, arrays: { inner, outer } });
  return T;
})();
