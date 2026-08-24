/* 3D Bohr-model atom viewer. Nucleus particles are schematic for heavy atoms. */
(function (global) {
  const SHELL_NAMES = ["K", "L", "M", "N", "O", "P", "Q"];
  const MAX_NUCLEONS = 56;

  function fibonacciSphere(n, radius) {
    const pts = [];
    if (n <= 0) return pts;
    if (n === 1) return [{ x: 0, y: 0, z: 0 }];
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      pts.push({
        x: Math.cos(theta) * r * radius,
        y: y * radius,
        z: Math.sin(theta) * r * radius
      });
    }
    return pts;
  }

  function makeGlowSprite(color, size) {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grd.addColorStop(0, color);
    grd.addColorStop(0.35, color);
    grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    return new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    );
  }

  function makeLabel(text, color) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const g = c.getContext("2d");
    g.clearRect(0, 0, 256, 64);
    g.font = "700 28px Outfit, Noto Sans TC, sans-serif";
    g.fillStyle = color;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 128, 32);
    const tex = new THREE.CanvasTexture(c);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sprite.scale.set(2.4, 0.6, 1);
    return sprite;
  }

  class AtomViewer {
    constructor(canvas) {
      this.canvas = canvas;
      this.mode = "orbit";
      this.speed = 1;
      this.showLabels = true;
      this.element = null;
      this.time = 0;
      this.autoRotate = true;

      this.scene = new THREE.Scene();
      this.scene.fog = new THREE.FogExp2(0x050814, 0.018);

      this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 200);
      this.camera.position.set(0, 4.5, 14);

      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.setClearColor(0x000000, 0);

      this.root = new THREE.Group();
      this.scene.add(this.root);
      this.scene.add(new THREE.AmbientLight(0x9bb7d4, 0.7));
      const key = new THREE.PointLight(0x7dd3fc, 1.1, 80);
      key.position.set(8, 10, 12);
      this.scene.add(key);

      this.electrons = [];
      this.clouds = [];
      this.labels = [];
      this.nucleusSpin = 0;

      this._theta = 0.9;
      this._phi = 0.35;
      this._radius = 16;
      this._dragging = false;
      this._last = { x: 0, y: 0 };

      this._bindInput();
      this._onResize();
      window.addEventListener("resize", () => this._onResize());
      if (window.ResizeObserver) {
        new ResizeObserver(() => this._onResize()).observe(this.canvas.parentElement || this.canvas);
      }
      this._loop = this._loop.bind(this);
      this._raf = requestAnimationFrame(this._loop);
    }

    _bindInput() {
      const el = this.canvas;
      el.addEventListener("pointerdown", (e) => {
        this._dragging = true;
        this.autoRotate = false;
        this._last = { x: e.clientX, y: e.clientY };
        el.setPointerCapture(e.pointerId);
      });
      el.addEventListener("pointermove", (e) => {
        if (!this._dragging) return;
        const dx = e.clientX - this._last.x;
        const dy = e.clientY - this._last.y;
        this._last = { x: e.clientX, y: e.clientY };
        this._theta -= dx * 0.01;
        this._phi = Math.max(-1.2, Math.min(1.2, this._phi - dy * 0.01));
      });
      const end = () => { this._dragging = false; };
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", end);
      el.addEventListener("wheel", (e) => {
        e.preventDefault();
        this._radius = Math.max(6, Math.min(48, this._radius + e.deltaY * 0.012));
      }, { passive: false });
    }

    _onResize() {
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(1, rect.width);
      const h = Math.max(1, rect.height);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    }

    resetCamera() {
      const shells = (this.element && this.element.electrons.length) || 1;
      this._radius = 8 + shells * 2.4;
      this._theta = 0.7;
      this._phi = 0.32;
      this.autoRotate = true;
    }

    setMode(mode) {
      this.mode = mode;
      if (this.element) this.load(this.element);
    }

    clear() {
      const disposedGeo = new Set();
      const disposedMat = new Set();
      while (this.root.children.length) {
        const obj = this.root.children[0];
        this.root.remove(obj);
        obj.traverse((child) => {
          if (child.geometry && !disposedGeo.has(child.geometry)) {
            disposedGeo.add(child.geometry);
            child.geometry.dispose();
          }
          const mats = child.material ? [].concat(child.material) : [];
          mats.forEach((m) => {
            if (!m || disposedMat.has(m)) return;
            disposedMat.add(m);
            if (m.map) m.map.dispose();
            m.dispose();
          });
        });
      }
      this.electrons = [];
      this.clouds = [];
      this.labels = [];
    }

    load(element) {
      this.element = element;
      this.clear();

      const protons = element.z;
      const neutrons = Math.max(0, Math.round(element.mass) - element.z);
      const shells = element.electrons;
      const maxShell = shells.length;
      const nucleusR = Math.min(1.8, 0.35 + Math.cbrt(Math.min(protons + neutrons, MAX_NUCLEONS)) * 0.38);

      this._buildNucleus(protons, neutrons, nucleusR);
      if (this.mode === "orbit") this._buildOrbits(shells, nucleusR);
      else this._buildCloud(shells, nucleusR);

      this.resetCamera();
      this._onResize();
    }

    _buildNucleus(protons, neutrons, radius) {
      const totalReal = protons + neutrons;
      const shown = Math.min(totalReal || 1, MAX_NUCLEONS);
      const pShown = Math.max(1, Math.round(shown * (protons / Math.max(1, totalReal))));
      const nShown = shown - pShown;
      const pts = fibonacciSphere(shown, radius);

      const pGeo = new THREE.SphereGeometry(0.16, 16, 16);
      const nGeo = new THREE.SphereGeometry(0.16, 16, 16);
      const pMat = new THREE.MeshStandardMaterial({
        color: 0xfb7185, emissive: 0xbe123c, emissiveIntensity: 0.65, roughness: 0.35, metalness: 0.1
      });
      const nMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8, emissive: 0x334155, emissiveIntensity: 0.4, roughness: 0.45
      });

      this.nucleus = new THREE.Group();
      pts.forEach((p, i) => {
        const mesh = new THREE.Mesh(i < pShown ? pGeo : nGeo, i < pShown ? pMat : nMat);
        mesh.position.set(p.x, p.y, p.z);
        this.nucleus.add(mesh);
      });

      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(radius + 0.35, 32, 32),
        new THREE.MeshBasicMaterial({ color: 0xfb7185, transparent: true, opacity: 0.07 })
      );
      this.nucleus.add(halo);
      this.root.add(this.nucleus);
    }

    _buildOrbits(shells, nucleusR) {
      const eGeo = new THREE.SphereGeometry(0.11, 12, 12);
      const eMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      shells.forEach((count, s) => {
        const R = nucleusR + 1.35 + s * 1.85;
        const ringCount = Math.max(1, Math.min(3, Math.ceil(count / 8)));
        for (let r = 0; r < ringCount; r++) {
          const tiltX = (r - (ringCount - 1) / 2) * 0.55 + s * 0.12;
          const tiltZ = (s % 2 === 0 ? 1 : -1) * (0.2 + r * 0.18);
          const curve = new THREE.EllipseCurve(0, 0, R, R, 0, Math.PI * 2, false, 0);
          const pts = curve.getPoints(96).map((p) => new THREE.Vector3(p.x, 0, p.y));
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          const line = new THREE.Line(
            geo,
            new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.35 - r * 0.06 })
          );
          line.rotation.x = tiltX;
          line.rotation.z = tiltZ;
          this.root.add(line);
        }

        if (this.showLabels) {
          const label = makeLabel(SHELL_NAMES[s] + " 層", "rgba(125,211,252,0.95)");
          label.position.set(0, 0.15, R + 0.15);
          label.userData.keep = true;
          this.labels.push(label);
          this.root.add(label);
        }

        for (let i = 0; i < count; i++) {
          const mesh = new THREE.Mesh(eGeo, eMat);
          const glow = makeGlowSprite("rgba(253,224,71,0.95)", 1);
          glow.scale.set(0.7, 0.7, 1);
          const group = new THREE.Group();
          group.add(mesh);
          group.add(glow);
          const ring = i % Math.max(1, Math.min(3, Math.ceil(count / 8)));
          group.userData = {
            radius: R,
            angle: (i / count) * Math.PI * 2,
            speed: (0.35 + s * 0.08) * (s % 2 === 0 ? 1 : -1),
            tiltX: (ring - 1) * 0.55 + s * 0.12,
            tiltZ: (s % 2 === 0 ? 1 : -1) * (0.2 + ring * 0.18)
          };
          this.electrons.push(group);
          this.root.add(group);
        }
      });
    }

    _buildCloud(shells, nucleusR) {
      shells.forEach((count, s) => {
        const R = nucleusR + 1.2 + s * 1.7;
        const n = Math.min(220, 18 + count * 8);
        const positions = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const theta = Math.random() * Math.PI * 2;
          const phi = Math.acos(2 * Math.random() - 1);
          const rr = R + (Math.random() - 0.5) * (0.55 + s * 0.15);
          positions[i * 3] = rr * Math.sin(phi) * Math.cos(theta);
          positions[i * 3 + 1] = rr * Math.cos(phi);
          positions[i * 3 + 2] = rr * Math.sin(phi) * Math.sin(theta);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        const mat = new THREE.PointsMaterial({
          color: s % 2 ? 0x5eead4 : 0xfde047,
          size: 0.12,
          transparent: true,
          opacity: 0.55,
          depthWrite: false
        });
        const pts = new THREE.Points(geo, mat);
        pts.userData.radius = R;
        this.clouds.push(pts);
        this.root.add(pts);

        const shell = new THREE.Mesh(
          new THREE.SphereGeometry(R, 32, 24),
          new THREE.MeshBasicMaterial({
            color: 0x7dd3fc, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false
          })
        );
        this.root.add(shell);

        if (this.showLabels) {
          const label = makeLabel(SHELL_NAMES[s] + " 層", "rgba(94,234,212,0.95)");
          label.position.set(0, R * 0.15, R);
          this.labels.push(label);
          this.root.add(label);
        }
      });
    }

    setLabels(on) {
      this.showLabels = on;
      if (this.element) this.load(this.element);
    }

    _placeElectron(e, dt) {
      const d = e.userData;
      d.angle += d.speed * this.speed * dt * 1.2;
      const x = d.radius * Math.cos(d.angle);
      const z = d.radius * Math.sin(d.angle);
      const y = 0;
      const cx = Math.cos(d.tiltX), sx = Math.sin(d.tiltX);
      const cz = Math.cos(d.tiltZ), sz = Math.sin(d.tiltZ);
      let y1 = y * cx - z * sx;
      let z1 = y * sx + z * cx;
      let x2 = x * cz - y1 * sz;
      let y2 = x * sz + y1 * cz;
      e.position.set(x2, y2, z1);
    }

    _loop(t) {
      const now = t * 0.001;
      const dt = Math.min(0.05, now - (this._prev || now));
      this._prev = now;
      this.time += dt * this.speed;

      if (this.autoRotate && !this._dragging) this._theta += dt * 0.18;
      if (this.nucleus) this.nucleus.rotation.y += dt * 0.35 * this.speed;

      this.electrons.forEach((e) => this._placeElectron(e, dt));
      this.clouds.forEach((c, i) => {
        c.rotation.y += dt * (0.08 + i * 0.02) * this.speed;
        c.rotation.x += dt * 0.03 * this.speed;
      });

      const x = this._radius * Math.cos(this._phi) * Math.sin(this._theta);
      const y = this._radius * Math.sin(this._phi);
      const z = this._radius * Math.cos(this._phi) * Math.cos(this._theta);
      this.camera.position.set(x, y, z);
      this.camera.lookAt(0, 0, 0);
      this.renderer.render(this.scene, this.camera);
      this._raf = requestAnimationFrame(this._loop);
    }
  }

  global.AtomViewer = AtomViewer;
})(window);
