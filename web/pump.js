/* Parametric, schematic assembly. Coordinates are arbitrary, not CAD dimensions. */
function assemble(host) {
  const T = THREE;
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-6, 6, 3, -3, 0.1, 100);
  host.prepend(renderer.domElement);
  const g = new T.Group();
  scene.add(g);
  const metal = (color, metalness = 0.27, roughness = 0.38) =>
    new T.MeshStandardMaterial({ color, metalness, roughness });
  const ocean = metal(0x087d82),
    mint = metal(0x15afa7),
    teal = metal(0x119494);
  const steel = metal(0x97b1bf, 0.52),
    bright = metal(0xdce9ec, 0.4),
    navy = metal(0x254058);
  const dark = metal(0x122632),
    coal = metal(0x0d1b25),
    copper = metal(0xff9a42, 0.3),
    blue = metal(0x487082);
  const pi = Math.PI;
  function part(geometry, material, x, y, z) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  }
  function box(x, y, z, w, h, d, m) {
    return part(new T.BoxGeometry(w, h, d), m, x, y, z);
  }
  function shaft(x, y, z, r, len, m, vert = false, n = 64, r2 = r) {
    const p = part(new T.CylinderGeometry(r, r2, len, n), m, x, y, z);
    if (!vert) p.rotation.z = -pi / 2;
    return p;
  }
  function ring(x, y, z, r, t, m, vert = false) {
    const p = part(new T.TorusGeometry(r, t, 10, 72), m, x, y, z);
    if (vert) p.rotation.x = pi / 2;
    else p.rotation.y = pi / 2;
    return p;
  }
  function bolts(x, y, z, r, num, vert = false, size = 0.062) {
    for (let i = 0; i < num; i++) {
      const t = (2 * pi * (i + 0.5)) / num,
        a = r * Math.cos(t),
        b = r * Math.sin(t);
      const pos = vert ? [x + a, y, z + b] : [x, y + a, z + b];
      shaft(...pos, size * 1.35, 0.032, navy, vert, 16);
      shaft(...pos, size, 0.112, bright, vert, 6);
    }
  }
  for (const z of [-0.87, 0.87]) {
    box(-0.32, -1.46, z, 7.4, 0.2, 0.32, navy);
    box(-0.32, -1.36, z, 7.44, 0.05, 0.38, steel);
    box(-0.32, -1.59, z, 7.44, 0.08, 0.38, dark);
    for (const x of [-3.76, -0.28, 3.1]) {
      shaft(x, -1.3, z, 0.106, 0.08, steel, true, 6);
      shaft(x, -1.68, z, 0.19, 0.11, coal, true);
    }
  }
  for (const x of [-2.9, -1.12, 1.9]) {
    box(x, -1.24, 0, 0.62, 0.18, 2.25, blue);
    box(x, -1.112, 0, 0.48, 0.12, 2.16, ocean);
    for (const s of [-1, 1]) {
      box(x, -0.883, s * 0.55, 0.39, 0.62, 0.27, teal).rotation.x = 0.38 * s;
      shaft(x, -1.03, s * 0.925, 0.083, 0.15, bright, true, 6);
    }
  }
  // Motor, cooling fins, tie rods and rear fan shroud
  shaft(-2, 0, 0, 0.941, 2.56, ocean);
  for (let i = 0; i < 36; i++) {
    const t = (i * pi) / 18;
    const fin = box(-1.99, 1.014 * Math.cos(t), 1.014 * Math.sin(t), 2.27, 0.166, 0.046, teal);
    fin.rotation.x = t;
  }
  for (const x of [-3.24, -0.74]) {
    shaft(x, 0, 0, 1.072, 0.19, teal);
    ring(x + 0.09, 0, 0, 1.032, 0.04, mint);
    ring(x - 0.08, 0, 0, 1.04, 0.032, mint);
  }
  for (let i = 0; i < 4; i++) {
    const t = pi / 4 + (pi / 2) * i,
      y = Math.sin(t) * 0.97,
      z = Math.cos(t) * 0.97;
    shaft(-1.98, y, z, 0.035, 2.86, steel);
    shaft(-0.597, y, z, 0.078, 0.11, bright, false, 6);
  }
  shaft(-3.57, 0, 0, 1.061, 0.47, blue, false, 64, 0.978);
  shaft(-3.83, 0, 0, 0.963, 0.095, dark);
  ring(-3.816, 0, 0, 0.937, 0.04, steel);
  for (let i = 0; i < 50; i++) {
    const a = (pi * i) / 25;
    box(-3.585, 1.013 * Math.cos(a), 1.013 * Math.sin(a), 0.28, 0.031, 0.056, navy).rotation.x = a;
  }
  for (const r of [0.22, 0.36, 0.5, 0.64, 0.78, 0.9]) ring(-3.89, 0, 0, r, 0.024, blue);
  // Electrical enclosure and cable gland
  box(-2.01, 1.045, 0, 1.12, 0.28, 0.96, ocean);
  box(-2.01, 1.31, 0, 1.25, 0.36, 1.03, teal);
  box(-2.01, 1.51, 0, 1.268, 0.065, 1.06, navy);
  box(-2.01, 1.57, 0, 1.3, 0.086, 1.09, mint);
  for (const x of [-2.535, -1.485])
    for (const z of [-0.4, 0.4]) shaft(x, 1.632, z, 0.047, 0.045, bright, true, 6);
  for (const x of [-2.25, -1.78]) {
    const p = shaft(x, 1.307, 0.574, 0.12, 0.19, steel, false, 6);
    p.rotation.set(pi / 2, 0, 0);
    const q = shaft(x, 1.307, 0.706, 0.08, 0.135, dark);
    q.rotation.set(pi / 2, 0, 0);
  }
  box(-2.02, 0.08, 1.112, 0.87, 0.398, 0.026, steel);
  for (const y of [0.205, 0.145, 0.085, 0.025, -0.035]) box(-2.022, y, 1.129, 0.743, 0.019, 0.01, navy);
  // Exposed coupling between housings
  shaft(-0.46, 0, 0, 0.67, 0.4, ocean, false, 64, 0.986);
  shaft(-0.268, 0, 0, 0.68, 0.095, mint);
  bolts(-0.206, 0, 0, 0.544, 8, false, 0.046);
  shaft(0.332, 0, 0, 0.265, 1.33, steel);
  for (const x of [0.083, 0.464]) {
    shaft(x, 0, 0, 0.435, 0.229, copper);
    ring(x, 0, 0, 0.444, 0.018, bright);
  }
  shaft(0.271, 0, 0, 0.414, 0.16, dark);
  for (let i = 0; i < 12; i++) {
    const t = (i * pi) / 6;
    box(0.273, 0.419 * Math.cos(t), 0.419 * Math.sin(t), 0.135, 0.045, 0.086, blue).rotation.x = t;
  }
  shaft(0.876, 0, 0, 0.616, 0.53, blue, false, 64, 0.456);
  shaft(0.697, 0, 0, 0.505, 0.11, steel);
  // Volute, inspection cover and flanged inlet
  shaft(1.405, 0, 0, 0.99, 0.64, ocean, false, 64, 0.59);
  shaft(1.614, 0, 0, 1.17, 0.138, blue);
  shaft(1.943, 0, 0, 1.198, 0.61, teal);
  ring(1.99, 0, 0, 0.945, 0.3, teal);
  ring(1.695, 0, 0, 1.158, 0.048, mint);
  shaft(2.284, 0, 0, 1.145, 0.136, mint);
  shaft(2.364, 0, 0, 1.07, 0.084, ocean);
  bolts(2.43, 0, 0, 0.971, 12);
  ring(2.421, 0, 0, 0.843, 0.045, teal);
  shaft(2.555, 0, 0, 0.602, 0.34, teal, false, 64, 0.869);
  shaft(2.998, 0, 0, 0.54, 0.746, teal);
  for (let i = 0; i < 8; i++) {
    const t = (i * pi) / 4;
    box(2.697, 0.61 * Math.cos(t), 0.61 * Math.sin(t), 0.56, 0.156, 0.06, ocean).rotation.x = t;
  }
  shaft(3.263, 0, 0, 0.817, 0.185, steel);
  shaft(3.366, 0, 0, 0.663, 0.06, blue);
  shaft(3.405, 0, 0, 0.505, 0.048, dark);
  shaft(3.44, 0, 0, 0.422, 0.034, coal);
  ring(3.457, 0, 0, 0.475, 0.049, bright);
  bolts(3.38, 0, 0, 0.704, 8);
  // Vertical outlet
  shaft(1.957, 1.16, -0.442, 0.402, 1.36, teal, true);
  shaft(1.957, 1.51, -0.442, 0.457, 0.12, ocean, true);
  shaft(1.957, 1.853, -0.442, 0.635, 0.172, steel, true);
  shaft(1.957, 1.954, -0.442, 0.458, 0.062, blue, true);
  shaft(1.957, 1.992, -0.442, 0.334, 0.036, coal, true);
  ring(1.957, 2.01, -0.442, 0.386, 0.033, bright, true);
  bolts(1.957, 1.967, -0.442, 0.525, 8, true, 0.047);
  const light = (x, y, z, c, intensity) => {
    const l = new T.DirectionalLight(c, intensity);
    l.position.set(x, y, z);
    scene.add(l);
    return l;
  };
  scene.add(new T.HemisphereLight(0xe4f8ff, 0x597692, 1.56));
  const key = light(5, 9, 5, 0xfffcf4, 2.28);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.1, far: 25 });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.018;
  key.shadow.bias = -0.00015;
  light(-3, 4, -5, 0x84f4ff, 3.3);
  light(-4, 1, 4, 0xc0e2ff, 1.1);
  const plane = new T.Mesh(new T.PlaneGeometry(25, 25), new T.ShadowMaterial({ opacity: 0.34 }));
  plane.rotation.x = -pi / 2;
  plane.position.y = -1.751;
  plane.receiveShadow = true;
  scene.add(plane);
  const home = 0.61;
  let azimuth = home,
    elevation = 0.423,
    drag = null;
  const anchors = [
    [-2.8, 0.7, 0.82],
    [2.2, 0.35, 0.98],
    [-2, 1.55, 0],
    [1.97, 1.94, -0.44],
    [-1.28, 0.44, 0.966],
    [2.137, 1.29, -0.45],
    [-1.46, 1.41, 0.45],
    [3.38, 0, 0.38],
  ];
  function render() {
    let w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    const span = Math.max(9.7, (6.51 * w) / h);
    Object.assign(camera, {
      left: -span / 2,
      right: span / 2,
      top: (span * h) / w / 2,
      bottom: (-span * h) / w / 2,
    });
    camera.updateProjectionMatrix();
    camera.position.set(13 * Math.sin(azimuth), 13 * Math.tan(elevation), 13 * Math.cos(azimuth));
    camera.lookAt(-0.15, -0.13, 0);
    renderer.setSize(w, h, false);
    renderer.render(scene, camera);
    const points = anchors.map((coords) => {
      const a = new T.Vector3(...coords).project(camera);
      return [((a.x + 1) * w) / 2, ((1 - a.y) * h) / 2];
    });
    host.dispatchEvent(new CustomEvent('coords', { detail: points }));
  }
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => {
    drag = [e.clientX, e.clientY, azimuth, elevation];
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    azimuth = drag[2] - (e.clientX - drag[0]) * 0.009;
    elevation = Math.max(0.08, Math.min(1.19, drag[3] + (e.clientY - drag[1]) * 0.007));
    render();
  });
  canvas.onlostpointercapture = () => (drag = null);
  host.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      azimuth += e.key === 'ArrowLeft' ? 0.15 : -0.15;
      render();
      e.preventDefault();
    }
  });
  new ResizeObserver(render).observe(host);
  render();
  return () => {
    azimuth = home;
    elevation = 0.423;
    render();
  };
}
