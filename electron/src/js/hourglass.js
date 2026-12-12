// 3D hourglass for the logged-out screen. Needs three.min.js loaded first.
(() => {
  const box = document.getElementById('hourglass-3d');
  const WIDTH = 420, HEIGHT = 420;
  const DRAIN = 12, FLIP = 1.6, GRAINS = 160;   // seconds, seconds, count

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(WIDTH, HEIGHT);
  box.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, WIDTH / HEIGHT, 0.1, 50);
  camera.position.set(0, 1.2, 8);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x223322, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 0.8);
  sun.position.set(3, 4, 5);
  scene.add(sun);

  const spin = new THREE.Group();    // turns left and right
  const glass = new THREE.Group();   // flips over
  spin.add(glass);
  scene.add(spin);

  // radius of the glass at height y
  const radius = y => 0.07 + 0.85 * Math.sin((Math.abs(y) / 1.5) * Math.PI * 0.6);
  const lathe = points => new THREE.LatheGeometry(points, 48);

  // glass shell
  const outline = [];
  for (let i = 0; i <= 60; i++) {
    const y = -1.5 + i * 0.05;
    outline.push(new THREE.Vector2(radius(y), y));
  }
  glass.add(new THREE.Mesh(lathe(outline), new THREE.MeshPhongMaterial({
    color: 0xcfe8e0, transparent: true, opacity: 0.25,
    shininess: 120, side: THREE.DoubleSide, depthWrite: false
  })));

  // wooden frame
  const wood = new THREE.MeshStandardMaterial({ color: 0xa3b18a, roughness: 0.5 });
  const addPart = (geometry, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, wood);
    mesh.position.set(x, y, z);
    glass.add(mesh);
  };
  [-1.6, 1.6].forEach(y => addPart(new THREE.CylinderGeometry(1.15, 1.15, 0.18, 48), 0, y, 0));
  [-0.72, 0.72].forEach(x => [-0.72, 0.72].forEach(z =>
    addPart(new THREE.CylinderGeometry(0.06, 0.06, 3.1, 12), x, 0, z)));

  // sand
  const sandColor = new THREE.MeshStandardMaterial({ color: 0xe3c58f, roughness: 1 });
  const topSand = new THREE.Mesh(new THREE.BufferGeometry(), sandColor);
  const bottomSand = new THREE.Mesh(new THREE.BufferGeometry(), sandColor);
  glass.add(topSand, bottomSand);

  // fill the glass between two heights, with an optional mound on top
  function shape(mesh, from, to, mound = 0) {
    mesh.visible = to - from > 0.02;
    if (!mesh.visible) return;
    const points = [new THREE.Vector2(0, from)];
    for (let i = 0; i <= 16; i++) {
      const y = from + (to - from) * (i / 16);
      points.push(new THREE.Vector2(radius(y) * 0.94, y));
    }
    points.push(new THREE.Vector2(0, to + mound));
    mesh.geometry.dispose();
    mesh.geometry = lathe(points);
  }

  // falling grains
  const positions = new Float32Array(GRAINS * 3);
  const drops = Array.from({ length: GRAINS }, () => Math.random());
  const grainGeometry = new THREE.BufferGeometry();
  grainGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const grains = new THREE.Points(grainGeometry,
    new THREE.PointsMaterial({ color: 0xf2d9a6, size: 0.04 }));
  grains.frustumCulled = false;
  glass.add(grains);

  function fall(delta, floor) {
    drops.forEach((d, i) => {
      drops[i] = (d + delta * 1.4) % 1;
      const scatter = 0.02 + drops[i] * 0.05;
      positions.set([
        (Math.random() - 0.5) * scatter,
        floor * drops[i] * drops[i],          // speeds up as it falls
        (Math.random() - 0.5) * scatter
      ], i * 3);
    });
    grainGeometry.attributes.position.needsUpdate = true;
  }

  // drag to spin
  let turn = 0, lastX = null;
  renderer.domElement.style.cursor = 'grab';
  renderer.domElement.addEventListener('pointerdown', e => {
    lastX = e.clientX;
    renderer.domElement.setPointerCapture(e.pointerId);
  });
  renderer.domElement.addEventListener('pointermove', e => {
    if (lastX === null) return;
    turn += (e.clientX - lastX) * 0.012;
    lastX = e.clientX;
  });
  renderer.domElement.addEventListener('pointerup', () => { lastX = null; });

  const clock = new THREE.Clock();
  let time = 0;

  renderer.setAnimationLoop(() => {
    const delta = Math.min(clock.getDelta(), 0.05);
    if (box.offsetParent === null) return;    // hidden after login

    time = (time + delta) % (DRAIN + FLIP);
    if (lastX === null) turn += delta * 0.4;
    spin.rotation.y = turn;

    if (time < DRAIN) {
      const done = time / DRAIN;
      const floor = -1.5 + 1.1 * done;
      glass.rotation.z = 0;
      shape(topSand, 0, 1.1 * (1 - done));
      shape(bottomSand, -1.5, floor, 0.25 * Math.min(1, done * 5));
      grains.visible = true;
      fall(delta, floor + 0.2);
    } else {
      const t = (time - DRAIN) / FLIP;
      const ease = t * t * (3 - 2 * t);
      glass.rotation.z = Math.PI * ease;
      grains.visible = false;
      topSand.visible = false;
      // sand slides toward the neck so the next round starts smoothly
      shape(bottomSand, -1.5 + 0.4 * ease, -0.4 + 0.4 * ease, 0.25 * (1 - ease));
    }

    renderer.render(scene, camera);
  });
})();