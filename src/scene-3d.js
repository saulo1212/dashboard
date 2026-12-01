/* eslint-disable import/extensions */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

// Motor da dashboard 3D. Recebe "grupos" de dados e desenha cada valor como um
// objeto 3D clicável (colunas e fatias de rosca extrudadas). Não conhece React:
// o wrapper (dashboard-3d.js) injeta dados/tema e escuta hover/seleção.
//
// groups: [{ id, title, kind: 'bars' | 'donut', shape?, centerValue?, items: [
//   { id, label, value, display, color, percent, route } ] }]

const LAYOUT = {
  cost: { x: 0, z: -12, titleSide: 'back' },
  works: { x: 0, z: 0, titleSide: 'back' },
  requests: { x: -3.2, z: 8.5, titleSide: 'front' },
  total: { x: 3.2, z: 8.5, titleSide: 'front' },
  kpi: { x: 0, z: -12, titleSide: 'back' },
  comm: { x: -5.5, z: 0, titleSide: 'back' },
  theft: { x: 5, z: 0, titleSide: 'back' },
  chips: { x: -7.5, z: 8.5, titleSide: 'front' },
  clients: { x: -2.5, z: 8.5, titleSide: 'front' },
  vehicles: { x: 2.5, z: 8.5, titleSide: 'front' },
  os: { x: 7.5, z: 8.5, titleSide: 'front' },
};

const BAR_SPACING = 3;
const PANEL_DEPTH = 5.4;
const PANEL_H = 0.2;
const DONUT_OUT = 1.7;
const DONUT_IN = 0.85;
const DONUT_DEPTH = 0.9;

const THEMES = {
  light: { panel: 0xdde5ee, text: '#1C252E', shadow: 0.18, particle: 0x7a8ca0, ambient: 0.75 },
  dark: { panel: 0x1d2a37, text: '#E8EEF4', shadow: 0.45, particle: 0x8fb4d9, ambient: 0.5 },
};

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const easeOutBack = (p) => {
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2;
};

function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  draw(ctx, width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(' ');
  const lines = [];
  let current = '';
  words.forEach((word) => {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  });
  if (current) lines.push(current);
  return lines;
}

// Texto "impresso" no chão do painel (plano deitado).
function makeFloorLabel(text, worldWidth, color, weight = 700, aspect = 4) {
  const W = 1024;
  const H = Math.round(W / aspect);
  const texture = canvasTexture(W, H, (ctx) => {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Maior fonte que cabe: no máximo 2 linhas dentro da altura do plano.
    let px = Math.round(H * 0.4);
    let lines = [];
    for (; px >= 20; px -= 4) {
      ctx.font = `${weight} ${px}px "Public Sans", Arial, sans-serif`;
      lines = wrapLines(ctx, text, W - 48);
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
      if (lines.length <= 2 && widest <= W - 48 && lines.length * px * 1.2 <= H) break;
    }
    const lineH = px * 1.2;
    const startY = H / 2 - ((lines.length - 1) * lineH) / 2;
    lines.forEach((line, i) => ctx.fillText(line, W / 2, startY + i * lineH));
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldWidth, worldWidth / aspect),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

// Linha da legenda da rosca: ● nome ........ valor (pct%)
function makeLegendRow(item, worldWidth, textColor) {
  const W = 1024;
  const H = 128;
  const texture = canvasTexture(W, H, (ctx) => {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = item.color;
    ctx.beginPath();
    ctx.arc(52, H / 2, 24, 0, Math.PI * 2);
    ctx.fill();
    const right = `${item.display} (${item.percent ?? 0}%)`;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = textColor;
    ctx.textAlign = 'right';
    ctx.font = '800 64px "Public Sans", Arial, sans-serif';
    const rightW = ctx.measureText(right).width;
    ctx.fillText(right, W - 24, H / 2 + 3);
    ctx.textAlign = 'left';
    let px = 64;
    ctx.font = `600 ${px}px "Public Sans", Arial, sans-serif`;
    const maxLeft = W - 24 - rightW - 110;
    while (ctx.measureText(item.label).width > maxLeft && px > 28) {
      px -= 4;
      ctx.font = `600 ${px}px "Public Sans", Arial, sans-serif`;
    }
    ctx.fillText(item.label, 100, H / 2 + 3);
  });
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldWidth, (worldWidth * H) / W),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

// Pílula com o número flutuando acima de cada objeto.
function makeValueSprite(text, bg, scale = 2.2) {
  const W = 440;
  const H = 128;
  const texture = canvasTexture(W, H, (ctx) => {
    ctx.clearRect(0, 0, W, H);
    // maior fonte em que o texto cabe na pílula
    let px = 76;
    ctx.font = `800 ${px}px "Public Sans", Arial, sans-serif`;
    while (ctx.measureText(text).width > W - 100 && px > 30) {
      px -= 4;
      ctx.font = `800 ${px}px "Public Sans", Arial, sans-serif`;
    }
    const textW = Math.min(W - 16, ctx.measureText(text).width + 64);
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect((W - textW) / 2, 14, textW, H - 28, 36);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, H / 2 + 4);
  });
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(scale, (scale * H) / W, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function makeTrendSprite(text, up) {
  const W = 320;
  const H = 96;
  const texture = canvasTexture(W, H, (ctx) => {
    ctx.clearRect(0, 0, W, H);
    ctx.font = '800 52px "Public Sans", Arial, sans-serif';
    const textW = Math.min(W - 8, ctx.measureText(text).width + 48);
    ctx.fillStyle = up ? '#118D57' : '#B71D18';
    ctx.beginPath();
    ctx.roundRect((W - textW) / 2, 10, textW, H - 20, 30);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, H / 2 + 3);
  });
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(1.9, (1.9 * H) / W, 1);
  sprite.renderOrder = 10;
  return sprite;
}

function disposeObject(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m.map) m.map.dispose();
        m.dispose();
      });
    }
  });
}

function makeBarGeometry(shape) {
  let geo;
  if (shape === 'cylinder') geo = new THREE.CylinderGeometry(0.85, 0.85, 1, 40);
  else if (shape === 'hex') geo = new THREE.CylinderGeometry(0.95, 0.95, 1, 6);
  else geo = new THREE.BoxGeometry(1.8, 1, 1.8);
  geo.translate(0, 0.5, 0); // base no chão: scale.y vira a altura
  return geo;
}

function makeSegmentGeometry(a0, a1) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, DONUT_OUT, a0, a1, false);
  shape.absarc(0, 0, DONUT_IN, a1, a0, true);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.05,
    bevelSegments: 2,
    curveSegments: 40,
  });
  geo.rotateX(-Math.PI / 2); // extrusão passa a crescer em +Y
  return geo;
}

export function createDashboardScene({ container, onHover, onSelect }) {
  const reduceMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  // Pode lançar se o WebGL não estiver disponível — o wrapper trata.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);

  // Luzes
  const ambient = new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.75);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-9, 20, 12);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 16;
  sun.shadow.camera.bottom = -16;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x6ea8ff, 0.5);
  rim.position.set(10, 8, -12);
  scene.add(rim);

  // Chão que só recebe sombra (o fundo é o do card).
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.ShadowMaterial({ opacity: 0.25 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  scene.add(ground);

  const content = new THREE.Group();
  scene.add(content);

  // Partículas flutuantes
  const PARTICLES = 140;
  const pPos = new Float32Array(PARTICLES * 3);
  for (let i = 0; i < PARTICLES; i += 1) {
    pPos[i * 3] = (Math.random() - 0.5) * 36;
    pPos[i * 3 + 1] = Math.random() * 14;
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 30;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.09, transparent: true, opacity: 0.6 });
  const particles = new THREE.Points(pGeo, pMat);
  scene.add(particles);

  // Controles
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.zoomToCursor = true;
  controls.zoomSpeed = 1.4;
  controls.panSpeed = 1.2;
  controls.minDistance = 3;
  controls.maxDistance = 80;
  controls.minPolarAngle = 0.05;
  controls.maxPolarAngle = Math.PI / 2 - 0.03;
  controls.autoRotate = false; // sem giro automático: a câmera só mexe quando o usuário pede
  controls.autoRotateSpeed = 0.7;

  const home = { pos: new THREE.Vector3(0, 27, 28), target: new THREE.Vector3(0, 0.5, -0.5) };
  const tween = { active: false, pos: home.pos.clone(), target: home.target.clone() };
  let idleUntil = 0;

  controls.addEventListener('start', () => {
    tween.active = false;
    idleUntil = Infinity;
  });
  controls.addEventListener('end', () => {
    idleUntil = performance.now() + 6000;
  });

  const fit = () => {
    const w = container.clientWidth || 1;
    const h = container.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const k = Math.max(1, 1.75 / camera.aspect);
    home.pos.set(0, 27 * k, 28 * k);
  };
  fit();
  camera.position.copy(home.pos).multiplyScalar(1.7);
  tween.pos.copy(home.pos);
  tween.target.copy(home.target);
  tween.active = true;
  controls.target.copy(home.target);

  // Estado
  let theme = THEMES.light;
  let groupsData = [];
  let records = [];
  let pickables = [];
  let hovered = null;
  let selected = null;
  let selectedId = null;
  const clock = new THREE.Clock();
  let elapsed = 0;
  let buildStart = 0;

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  const pick = (event) => {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    return hit ? hit.object.userData.rec : null;
  };

  const setSelected = (rec) => {
    selected = rec;
    selectedId = rec ? rec.item.id : null;
    if (onSelect) onSelect(rec ? rec.item : null);
    if (rec) {
      const p = new THREE.Vector3();
      rec.mesh.getWorldPosition(p);
      const height = rec.kind === 'bar' ? rec.targetH / 2 : 0.5;
      tween.target.set(p.x, height, p.z);
      tween.pos.set(p.x * 0.6, 7.5, p.z + 10);
    } else {
      tween.target.copy(home.target);
      tween.pos.copy(home.pos);
    }
    tween.active = true;
    idleUntil = Infinity;
  };

  let down = null;
  const onPointerDown = (e) => {
    down = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    down = null;
    if (moved > 6) return;
    const rec = pick(e);
    if (rec) setSelected(rec === selected ? null : rec);
    else if (selected) setSelected(null);
  };
  const onPointerMove = (e) => {
    if (e.buttons) return;
    const rec = pick(e);
    if (rec !== hovered) {
      hovered = rec;
      renderer.domElement.style.cursor = rec ? 'pointer' : 'grab';
    }
    if (onHover) {
      const rect = container.getBoundingClientRect();
      onHover(rec ? rec.item : null, { x: e.clientX - rect.left, y: e.clientY - rect.top });
    }
  };
  const onPointerLeave = () => {
    hovered = null;
    if (onHover) onHover(null, null);
  };

  const el = renderer.domElement;
  el.addEventListener('pointerdown', onPointerDown);
  el.addEventListener('pointerup', onPointerUp);
  el.addEventListener('pointermove', onPointerMove);
  el.addEventListener('pointerleave', onPointerLeave);
  el.style.cursor = 'grab';

  const clearContent = () => {
    while (content.children.length) {
      const child = content.children[0];
      content.remove(child);
      disposeObject(child);
    }
    records = [];
    pickables = [];
  };

  const rebuild = () => {
    clearContent();
    buildStart = elapsed;
    hovered = null;
    selected = null;

    ambient.intensity = theme.ambient;
    ground.material.opacity = theme.shadow;
    pMat.color.setHex(theme.particle);

    let order = 0;

    groupsData.forEach((group) => {
      const layout = LAYOUT[group.id] || { x: 0, z: 0, titleSide: 'back' };
      const n = group.items.length;
      const isDonut = group.kind === 'donut';
      const panelW = isDonut ? 4.6 : n * BAR_SPACING + 1.2;
      // Rosca: painel mais fundo para caber a legenda (um status por linha).
      const panelDepth = isDonut ? 4.6 + 0.75 * n : PANEL_DEPTH;
      const panelZ = isDonut ? -3.7 + panelDepth / 2 : 0;

      const g = new THREE.Group();
      g.position.set(layout.x, 0, layout.z);
      content.add(g);

      // Painel (base do grupo)
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(panelW, PANEL_H, panelDepth),
        new THREE.MeshStandardMaterial({ color: theme.panel, roughness: 0.85, metalness: 0.05 }),
      );
      panel.position.set(0, -PANEL_H / 2 + 0.01, panelZ);
      panel.receiveShadow = true;
      g.add(panel);

      // Título impresso no chão
      const title = makeFloorLabel(group.title, Math.min(panelW - 0.4, 6.4), theme.text, 800, 6);
      title.position.set(0, 0.03, isDonut ? 0.55 : 2.15);
      g.add(title);

      if (!isDonut) {
        const max = Math.max(1, ...group.items.map((i) => i.value));
        group.items.forEach((item, i) => {
          const bx = (i - (n - 1) / 2) * BAR_SPACING;
          const color = new THREE.Color(item.color);
          const mat = new THREE.MeshStandardMaterial({
            color,
            roughness: 0.3,
            metalness: 0.25,
            emissive: color,
            emissiveIntensity: 0.12,
          });
          const mesh = new THREE.Mesh(makeBarGeometry(group.shape), mat);
          mesh.position.set(bx, 0, -0.4);
          mesh.scale.set(1, 0.001, 1);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          g.add(mesh);

          const targetH = item.value <= 0 ? 0.18 : 0.6 + 3 * (item.value / max) ** 0.65;
          const sprite = makeValueSprite(item.display, item.color, 2.7);
          sprite.position.set(bx, 1, -0.4);
          g.add(sprite);

          let trendSprite = null;
          if (item.trend) {
            trendSprite = makeTrendSprite(item.trend.text, item.trend.up);
            trendSprite.position.set(bx, 2, -0.4);
            g.add(trendSprite);
          }

          const label = makeFloorLabel(item.label, BAR_SPACING - 0.2, theme.text, 700, 3);
          label.position.set(bx, 0.03, 1.0);
          g.add(label);

          const rec = {
            kind: 'bar',
            item,
            mesh,
            mat,
            sprite,
            trendSprite,
            targetH,
            delay: 0.2 + order * 0.17,
            hover: 0,
            sel: 0,
            phase: order,
          };
          mesh.userData.rec = rec;
          records.push(rec);
          pickables.push(mesh);
          order += 1;
        });
      } else {
        const holder = new THREE.Group();
        holder.position.set(0, 0.02, -1.9);
        g.add(holder);

        const total = group.items.reduce((s, i) => s + i.value, 0);
        const gap = 0.035;
        let angle = Math.PI / 2;
        const live = group.items.filter((i) => i.value > 0);

        if (total <= 0) {
          const ring = new THREE.Mesh(
            makeSegmentGeometry(0, Math.PI * 2 - 0.001),
            new THREE.MeshStandardMaterial({
              color: 0x919eab,
              roughness: 0.5,
              transparent: true,
              opacity: 0.35,
            }),
          );
          ring.scale.y = DONUT_DEPTH * 0.4;
          holder.add(ring);
        }

        live.forEach((item) => {
          const len = (item.value / total) * Math.PI * 2;
          const a0 = angle + (live.length > 1 ? gap : 0);
          const a1 = angle + len - (live.length > 1 ? gap : 0);
          angle += len;
          const color = new THREE.Color(item.color);
          const mat = new THREE.MeshStandardMaterial({
            color,
            roughness: 0.3,
            metalness: 0.2,
            emissive: color,
            emissiveIntensity: 0.1,
          });
          const mesh = new THREE.Mesh(makeSegmentGeometry(a0, a1), mat);
          mesh.scale.y = 0.001;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          holder.add(mesh);

          const mid = (a0 + a1) / 2;
          const rec = {
            kind: 'seg',
            item,
            mesh,
            mat,
            dir: new THREE.Vector2(Math.cos(mid), -Math.sin(mid)),
            targetH: DONUT_DEPTH,
            delay: 0.2 + order * 0.17,
            hover: 0,
            sel: 0,
            phase: order,
          };
          mesh.userData.rec = rec;
          records.push(rec);
          pickables.push(mesh);
          order += 1;
        });

        // Legenda com TODOS os status (inclusive os zerados), clicável.
        group.items.forEach((item, idx) => {
          const row = makeLegendRow(item, 4.3, theme.text);
          row.position.set(0, 0.03, 1.35 + idx * 0.75);
          g.add(row);
          let rec = records.find((r) => r.item.id === item.id);
          if (!rec) {
            rec = {
              kind: 'stub',
              item,
              mesh: row,
              mat: { emissiveIntensity: 0 },
              hover: 0,
              sel: 0,
              targetH: 0,
              phase: 0,
            };
            records.push(rec);
          }
          row.userData.rec = rec;
          pickables.push(row);
        });

        const center = makeValueSprite(group.centerValue ?? String(total), '#212B36', 2.9);
        center.position.set(0, 1.9, 0);
        center.userData.baseY = 1.9;
        holder.add(center);
        holder.userData.center = center;
        holder.userData.isDonut = true;
      }
    });

    if (selectedId) {
      const again = records.find((r) => r.item.id === selectedId);
      if (again) selected = again;
    }
  };

  // Loop
  let raf = 0;
  const lerpK = (dt, speed) => 1 - Math.exp(-dt * speed);

  let visible = true;
  const visibilityObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) clock.getDelta(); // descarta o tempo parado
  });
  visibilityObserver.observe(container);

  const animate = () => {
    raf = requestAnimationFrame(animate);
    if (!visible || document.hidden) return;
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;
    const rel = elapsed - buildStart;

    records.forEach((rec) => {
      const p = clamp01((rel - rec.delay) / 4);
      const e = p >= 1 ? 1 : easeOutBack(p);
      const isHover = rec === hovered ? 1 : 0;
      const isSel = rec === selected ? 1 : 0;
      rec.hover += (isHover - rec.hover) * lerpK(dt, 12);
      rec.sel += (isSel - rec.sel) * lerpK(dt, 8);
      const pulse = reduceMotion ? 0 : Math.sin(elapsed * 4) * 0.5 + 0.5;
      rec.mat.emissiveIntensity = 0.1 + rec.hover * 0.55 + rec.sel * (0.3 + pulse * 0.3);

      if (rec.kind === 'stub') return;

      if (rec.kind === 'bar') {
        const h = Math.max(0.001, rec.targetH * e);
        const grow = 1 + rec.hover * 0.1 + rec.sel * 0.06;
        rec.mesh.scale.set(grow, h, grow);
        const bob = reduceMotion ? 0 : Math.sin(elapsed * 1.6 + rec.phase) * 0.07;
        rec.sprite.position.y = h + 0.85 + bob + rec.hover * 0.25 + rec.sel * 0.2;
        rec.sprite.material.opacity = clamp01(p * 1.5);
        if (rec.trendSprite) {
          rec.trendSprite.position.y = rec.sprite.position.y + 0.62;
          rec.trendSprite.material.opacity = clamp01(p * 1.5);
        }
      } else {
        rec.mesh.scale.y = Math.max(
          0.001,
          rec.targetH * e * (1 + rec.hover * 0.28 + rec.sel * 0.2),
        );
        const push = rec.hover * 0.18 + rec.sel * 0.3;
        rec.mesh.position.set(rec.dir.x * push, 0, rec.dir.y * push);
      }
    });

    // Rosca: leve balanço + número central flutuando
    content.children.forEach((g) => {
      g.children.forEach((child) => {
        if (child.userData.isDonut) {
                    const c = child.userData.center;
          if (c) {
            const bob = reduceMotion ? 0 : Math.sin(elapsed * 1.4 + g.position.x) * 0.1;
            c.position.y = c.userData.baseY + bob;
          }
        }
      });
    });

    // Partículas
    if (!reduceMotion) {
      const arr = pGeo.attributes.position.array;
      for (let i = 0; i < PARTICLES; i += 1) {
        arr[i * 3 + 1] += dt * (0.15 + (i % 5) * 0.04);
        if (arr[i * 3 + 1] > 14) arr[i * 3 + 1] = 0;
      }
      pGeo.attributes.position.needsUpdate = true;
    }

    // Câmera: voo suave até o alvo (entrada / foco / voltar)
    if (tween.active) {
      const k = lerpK(dt, 3.2);
      camera.position.lerp(tween.pos, k);
      controls.target.lerp(tween.target, k);
      if (
        camera.position.distanceTo(tween.pos) < 0.05 &&
        controls.target.distanceTo(tween.target) < 0.05
      ) {
        tween.active = false;
      }
    }

    controls.update();
    renderer.render(scene, camera);
  };
  animate();

  const resizeObserver = new ResizeObserver(() => fit());
  resizeObserver.observe(container);

  return {
    setData(groups, mode) {
      groupsData = groups;
      theme = THEMES[mode] || THEMES.light;
      rebuild();
    },
    replay() {
      // reinicia a animação de entrada (usado ao rolar até a cena)
      buildStart = elapsed;
    },
    clearSelection() {
      if (selected) setSelected(null);
    },
    zoom(factor) {
      // factor < 1 aproxima, > 1 afasta (em relação ao alvo atual da câmera)
      tween.active = false;
      idleUntil = Infinity;
      const dir = camera.position.clone().sub(controls.target);
      const dist = Math.min(
        controls.maxDistance,
        Math.max(controls.minDistance, dir.length() * factor),
      );
      camera.position.copy(controls.target).add(dir.setLength(dist));
    },
    resetView() {
      if (selected) setSelected(null);
      else {
        tween.target.copy(home.target);
        tween.pos.copy(home.pos);
        tween.active = true;
      }
    },
    dispose() {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      visibilityObserver.disconnect();
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerleave', onPointerLeave);
      controls.dispose();
      clearContent();
      disposeObject(ground);
      pGeo.dispose();
      pMat.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      if (el.parentNode) el.parentNode.removeChild(el);
    },
  };
}
