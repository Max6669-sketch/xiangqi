import * as THREE from "./three.module.min.js";

const CELL_X = 1.0;
const CELL_Z = 1.04;
const PIECE_RADIUS = 0.435;
const PIECE_HEIGHT = 0.31;
const BOARD_THICKNESS = 0.46;

const GLYPHS = {
  w: { k: "帅", a: "仕", b: "相", n: "马", r: "车", c: "炮", p: "兵" },
  b: { k: "将", a: "士", b: "象", n: "马", r: "车", c: "炮", p: "卒" },
};

const VIEW_MODES = {
  "3d": { polar: 0.72, distScale: 1.0 },
  top: { polar: 0.035, distScale: 1.0 },
};

function boardToWorld(row, col) {
  return {
    x: (col - 4) * CELL_X,
    z: (4.5 - row) * CELL_Z,
  };
}

function worldToBoard(x, z) {
  const colF = x / CELL_X + 4;
  const rowF = 4.5 - z / CELL_Z;
  const col = Math.round(colF);
  const row = Math.round(rowF);
  if (row < 0 || row > 9 || col < 0 || col > 8) return null;
  if (Math.abs(colF - col) > 0.56 || Math.abs(rowF - row) > 0.56) return null;
  return { row, col };
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function normalizeAngleDiff(target, current) {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function drawWoodNoise(ctx, width, height, baseColors, grainCount, vertical) {
  const grad = ctx.createLinearGradient(0, 0, vertical ? width : 0, vertical ? 0 : height);
  grad.addColorStop(0, baseColors[0]);
  grad.addColorStop(0.5, baseColors[1]);
  grad.addColorStop(1, baseColors[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  for (let i = 0; i < grainCount; i += 1) {
    const pos = Math.random() * (vertical ? width : height);
    const alpha = 0.028 + Math.random() * 0.055;
    const isDark = Math.random() > 0.32;
    ctx.strokeStyle = isDark
      ? `rgba(58, 24, 6, ${alpha})`
      : `rgba(255, 224, 168, ${alpha * 0.78})`;
    ctx.lineWidth = 0.8 + Math.random() * 2.8;
    ctx.beginPath();
    const span = vertical ? height : width;
    const waveAmp = 4 + Math.random() * 15;
    const waveFreq = 0.002 + Math.random() * 0.004;
    const phase = Math.random() * Math.PI * 2;
    const steps = 16;
    for (let s = 0; s <= steps; s += 1) {
      const t = (s / steps) * span;
      const offset = Math.sin(t * waveFreq + phase) * waveAmp;
      const px = vertical ? pos + offset : t;
      const py = vertical ? t : pos + offset;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(48, 18, 4, 0.075)";
  for (let i = 0; i < grainCount * 1.6; i += 1) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const len = 6 + Math.random() * 24;
    if (vertical) ctx.fillRect(x, y, 1.3, len);
    else ctx.fillRect(x, y, len, 1.3);
  }
}

function createWalnutTexture(maxAnisotropy) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  drawWoodNoise(ctx, 512, 512, ["#3d2314", "#2f1a0e", "#392012"], 200, false);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.MirroredRepeatWrapping;
  tex.wrapT = THREE.MirroredRepeatWrapping;
  tex.repeat.set(0.28, 0.28);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createTableTexture(maxAnisotropy) {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  // Deep warm charcoal matte slate / dark walnut studio tabletop
  const baseGrad = ctx.createRadialGradient(size / 2, size / 2, 40, size / 2, size / 2, size * 0.72);
  baseGrad.addColorStop(0, "#312c27");
  baseGrad.addColorStop(0.55, "#26221e");
  baseGrad.addColorStop(1, "#1e1b18");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle matte mineral slate & wood grain texture
  for (let i = 0; i < 6500; i += 1) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const light = Math.random() > 0.5;
    ctx.fillStyle = light ? "rgba(255, 240, 220, 0.025)" : "rgba(10, 8, 7, 0.09)";
    ctx.fillRect(x, y, 1.5 + Math.random() * 5, 1 + Math.random() * 2.5);
  }

  for (let i = 0; i < 42; i += 1) {
    ctx.strokeStyle = `rgba(255, 232, 200, ${0.012 + Math.random() * 0.018})`;
    ctx.lineWidth = 1 + Math.random() * 2.5;
    ctx.beginPath();
    let x = Math.random() * size;
    let y = Math.random() * size;
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s += 1) {
      x += (Math.random() - 0.3) * 140;
      y += (Math.random() - 0.5) * 90;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createBoardTexture(flipped, maxAnisotropy) {
  const slabW = 9.4;
  const slabD = 10.76;
  const W = 2048;
  const H = Math.round(W * (slabD / slabW));
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  // Warm amber rosewood / huanghuali pearwood base
  drawWoodNoise(ctx, W, H, ["#d3934a", "#df9f56", "#c6833c"], 380, true);

  // Subtle radial warmth with very light edge softening (keeps corners bright)
  const edgeGrad = ctx.createRadialGradient(W / 2, H / 2, W * 0.32, W / 2, H / 2, W * 0.78);
  edgeGrad.addColorStop(0, "rgba(255, 240, 208, 0.10)");
  edgeGrad.addColorStop(1, "rgba(68, 34, 12, 0.06)");
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, W, H);

  const pxPerUnitX = W / slabW;
  const pxPerUnitY = H / slabD;
  const marginX = ((slabW - 8 * CELL_X) / 2) * pxPerUnitX;
  const marginY = ((slabD - 9 * CELL_Z) / 2) * pxPerUnitY;
  const gridW = W - marginX * 2;
  const gridH = H - marginY * 2;
  const stepX = gridW / 8;
  const stepY = gridH / 9;

  ctx.save();
  ctx.strokeStyle = "#291407";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Double outer decorative frame
  const padOut = 18;
  ctx.lineWidth = 7.5;
  ctx.strokeRect(marginX - padOut, marginY - padOut, gridW + padOut * 2, gridH + padOut * 2);

  // Horizontal rank lines (0..9)
  ctx.lineWidth = 3.0;
  for (let r = 0; r < 10; r += 1) {
    const y = marginY + r * stepY;
    ctx.beginPath();
    ctx.moveTo(marginX, y);
    ctx.lineTo(marginX + gridW, y);
    ctx.stroke();
  }

  // Vertical file lines (0..8), split at river
  for (let c = 0; c < 9; c += 1) {
    const x = marginX + c * stepX;
    ctx.lineWidth = c === 0 || c === 8 ? 3.8 : 2.9;
    if (c === 0 || c === 8) {
      ctx.beginPath();
      ctx.moveTo(x, marginY);
      ctx.lineTo(x, marginY + gridH);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(x, marginY);
      ctx.lineTo(x, marginY + stepY * 4);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(x, marginY + stepY * 5);
      ctx.lineTo(x, marginY + gridH);
      ctx.stroke();
    }
  }

  // Nine-palace diagonal lines
  ctx.lineWidth = 2.8;
  const palaces = [
    [3, 0, 5, 2],
    [5, 0, 3, 2],
    [3, 7, 5, 9],
    [5, 7, 3, 9],
  ];
  for (const [c1, r1, c2, r2] of palaces) {
    ctx.beginPath();
    ctx.moveTo(marginX + c1 * stepX, marginY + r1 * stepY);
    ctx.lineTo(marginX + c2 * stepX, marginY + r2 * stepY);
    ctx.stroke();
  }

  // Soldier & Cannon star marks
  const marks = [];
  for (const row of [2, 7]) {
    for (const col of [1, 7]) marks.push([col, row]);
  }
  for (const row of [3, 6]) {
    for (const col of [0, 2, 4, 6, 8]) marks.push([col, row]);
  }
  const gap = 14;
  const arm = 32;
  ctx.lineWidth = 2.7;
  for (const [col, row] of marks) {
    const cx = marginX + col * stepX;
    const cy = marginY + row * stepY;
    for (const sx of [-1, 1]) {
      if (col === 0 && sx === -1) continue;
      if (col === 8 && sx === 1) continue;
      for (const sy of [-1, 1]) {
        const x0 = cx + sx * gap;
        const y0 = cy + sy * gap;
        ctx.beginPath();
        ctx.moveTo(x0, y0 + sy * arm);
        ctx.lineTo(x0, y0);
        ctx.lineTo(x0 + sx * arm, y0);
        ctx.stroke();
      }
    }
  }

  // Chu-Han River calligraphy
  ctx.save();
  ctx.translate(W / 2, H / 2);
  if (flipped) ctx.rotate(Math.PI);
  ctx.font = '700 96px "STKaiti", "KaiTi", "Noto Serif SC", "Songti SC", serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255, 234, 190, 0.28)";
  ctx.fillText("楚  河", -stepX * 1.9, 3);
  ctx.fillText("汉  界", stepX * 1.9, 3);
  ctx.fillStyle = "rgba(41, 20, 7, 0.88)";
  ctx.fillText("楚  河", -stepX * 1.9, 0);
  ctx.fillText("汉  界", stepX * 1.9, 0);
  ctx.restore();

  // Subtle inlaid coordinates on the margins
  ctx.font = '600 26px "Inter", "PingFang SC", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(44, 22, 8, 0.56)";
  const files = "abcdefghi";
  for (let c = 0; c < 9; c += 1) {
    const x = marginX + c * stepX;
    const label = files[c];
    const yPos = flipped ? marginY - 58 : marginY + gridH + 58;
    ctx.save();
    ctx.translate(x, yPos);
    if (flipped) ctx.rotate(Math.PI);
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }
  for (let r = 0; r < 10; r += 1) {
    const y = marginY + r * stepY;
    const rankLabel = String(9 - r);
    const xPos = flipped ? marginX - 56 : marginX + gridW + 56;
    ctx.save();
    ctx.translate(xPos, y);
    if (flipped) ctx.rotate(Math.PI);
    ctx.fillText(rankLabel, 0, 0);
    ctx.restore();
  }

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createPieceTopTexture(piece, maxAnisotropy) {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const isRed = piece === piece.toUpperCase();
  const sideKey = isRed ? "w" : "b";
  const typeKey = piece.toLowerCase();
  const glyph = GLYPHS[sideKey][typeKey];
  const center = size / 2;

  if (isRed) {
    // Warm Ivory White Jade base
    const baseGrad = ctx.createRadialGradient(center * 0.85, center * 0.82, 20, center, center, center);
    baseGrad.addColorStop(0, "#fffbf2");
    baseGrad.addColorStop(0.7, "#f7eedc");
    baseGrad.addColorStop(1, "#eadbc2");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 420; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * center;
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(180,148,104,0.038)" : "rgba(255,255,255,0.09)";
      ctx.fillRect(center + Math.cos(angle) * radius, center + Math.sin(angle) * radius, 2, 2);
    }

    // High-saturation cinnabar red double carved rings
    ctx.save();
    ctx.beginPath();
    ctx.arc(center + 1.5, center + 1.5, size * 0.43, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 250, 240, 0.85)";
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center, center, size * 0.43, 0, Math.PI * 2);
    ctx.strokeStyle = "#c91f16";
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center + 1.5, center + 1.5, size * 0.376, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 250, 240, 0.85)";
    ctx.lineWidth = 9;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center, center, size * 0.376, 0, Math.PI * 2);
    ctx.strokeStyle = "#c91f16";
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.restore();

    // Bold, saturated cinnabar red engraved KaiTi glyph
    ctx.save();
    ctx.font = '900 248px "STKaiti", "KaiTi", "DFKai-SB", "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "rgba(255, 252, 245, 0.8)";
    ctx.fillText(glyph, center + 2, center + 12);

    ctx.lineJoin = "round";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#b51810";
    ctx.strokeText(glyph, center, center + 8);

    ctx.fillStyle = "#cf2016";
    ctx.fillText(glyph, center, center + 8);
    ctx.restore();
  } else {
    // Deep Obsidian / Ink-Jade base
    const baseGrad = ctx.createRadialGradient(center * 0.84, center * 0.80, 18, center, center, center);
    baseGrad.addColorStop(0, "#292c34");
    baseGrad.addColorStop(0.68, "#1b1d23");
    baseGrad.addColorStop(1, "#121418");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 420; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const radius = Math.sqrt(Math.random()) * center;
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.16)";
      ctx.fillRect(center + Math.cos(angle) * radius, center + Math.sin(angle) * radius, 2, 2);
    }

    // Gilded Ivory-Gold double carved rings
    ctx.save();
    ctx.beginPath();
    ctx.arc(center - 1.2, center - 1.2, size * 0.43, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center, center, size * 0.43, 0, Math.PI * 2);
    ctx.strokeStyle = "#e6be6a";
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center - 1.2, center - 1.2, size * 0.376, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
    ctx.lineWidth = 9;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(center, center, size * 0.376, 0, Math.PI * 2);
    ctx.strokeStyle = "#efd086";
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.restore();

    // Bold gilded ivory-gold engraved KaiTi glyph
    ctx.save();
    ctx.font = '900 248px "STKaiti", "KaiTi", "DFKai-SB", "Noto Serif SC", "Songti SC", serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
    ctx.fillText(glyph, center - 2, center + 5);

    const goldGrad = ctx.createLinearGradient(0, center - 120, 0, center + 120);
    goldGrad.addColorStop(0, "#fae2a0");
    goldGrad.addColorStop(0.55, "#ecc673");
    goldGrad.addColorStop(1, "#cfa049");

    ctx.lineJoin = "round";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#d9ae57";
    ctx.strokeText(glyph, center, center + 8);

    ctx.fillStyle = goldGrad;
    ctx.fillText(glyph, center, center + 8);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createPillarTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.90)");
  grad.addColorStop(0.35, "rgba(255, 255, 255, 0.38)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPieceBodyGeometry() {
  const R = PIECE_RADIUS;
  const H = PIECE_HEIGHT;
  // Thick sculptural silhouette with rounded top chamfer & weighted base
  const points = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(R * 0.88, 0.0),
    new THREE.Vector2(R * 0.965, H * 0.08),
    new THREE.Vector2(R * 1.0, H * 0.22),
    new THREE.Vector2(R * 1.005, H * 0.56),
    new THREE.Vector2(R * 0.975, H * 0.77),
    new THREE.Vector2(R * 0.915, H * 0.91),
    new THREE.Vector2(R * 0.84, H * 0.985),
    new THREE.Vector2(R * 0.81, H),
    new THREE.Vector2(0.0, H * 0.994),
  ];
  const geom = new THREE.LatheGeometry(points, 64);
  geom.computeVertexNormals();
  return geom;
}

function createStudioBackdropTexture() {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(size * 0.44, size * 0.46, 40, size * 0.5, size * 0.5, size * 0.78);
  grad.addColorStop(0, "#322d28");
  grad.addColorStop(0.65, "#25211d");
  grad.addColorStop(1, "#1a1714");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStudioEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x201c19);

  // Overhead warm softbox ceiling
  const topPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 20),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff1dc).multiplyScalar(2.4), side: THREE.DoubleSide })
  );
  topPanel.position.set(2, 12, 3);
  topPanel.rotation.x = Math.PI / 2;
  envScene.add(topPanel);

  // Warm key softbox on front-right
  const warmSide = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 10),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffdcb0).multiplyScalar(1.9), side: THREE.DoubleSide })
  );
  warmSide.position.set(12, 6, 8);
  warmSide.lookAt(0, 0, 0);
  envScene.add(warmSide);

  // Cool rim fill strip on back-left for crisp jade/obsidian edge speculars
  const coolRim = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0xb8d4ff).multiplyScalar(1.75), side: THREE.DoubleSide })
  );
  coolRim.position.set(-12, 7, -10);
  coolRim.lookAt(0, 0, 0);
  envScene.add(coolRim);

  // Subtle warm floor bounce
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x2b241e), side: THREE.DoubleSide })
  );
  floor.position.set(0, -8, 0);
  floor.rotation.x = -Math.PI / 2;
  envScene.add(floor);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();

  envScene.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) obj.material.dispose();
  });

  return envRT;
}

export class XiangqiScene3D {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onSquareClick = callbacks.onSquareClick || (() => {});
    this.onInteract = callbacks.onInteract || (() => {});

    this.viewMode = "3d";
    this.cameraLocked = callbacks.cameraLocked !== undefined ? Boolean(callbacks.cameraLocked) : true;
    this.playerSide = "w";
    this.baseAzimuth = 0;
    this.azimuthOffset = 0;
    this.targetAzimuthOffset = 0;
    this.currentAzimuth = 0;
    this.currentPolar = VIEW_MODES["3d"].polar;
    this.targetPolar = VIEW_MODES["3d"].polar;
    this.userDistScale = 1.0;
    this.targetDistScale = 1.0;
    this.cameraLayout = null;

    this.pieceMap = new Map();
    this.flyingMoves = [];
    this.dyingPieces = [];
    this.pieceTopTextures = new Map();
    this.pieceTopMaterials = new Map();

    this.selectedSquare = null;
    this.legalMoves = [];
    this.lastMove = null;
    this.checkedKingSquare = null;
    this.masterHint = null;

    this.pointerState = {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      dragging: false,
    };

    this.disposed = false;
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    this._initRenderer();
    this._initScene();
    this._initBoard();
    this._initMarkers();
    this._bindEvents();
    this._updateSize();
    this._animate();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.style.touchAction = "none";
    this.renderer.domElement.style.cursor = this.cameraLocked ? "default" : "grab";
    this.container.appendChild(this.renderer.domElement);
    this.maxAnisotropy = Math.min(16, this.renderer.capabilities.getMaxAnisotropy() || 4);
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.backdropTex = createStudioBackdropTexture();
    this.scene.background = this.backdropTex;
    this.scene.fog = null;

    this.envRT = createStudioEnvironment(this.renderer);
    this.scene.environment = this.envRT.texture;
    if ("environmentIntensity" in this.scene) {
      this.scene.environmentIntensity = 0.88;
    }

    // FOV 35 reduces perspective distortion and gives a crisp tabletop lens look
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.5, 160);
    this.cameraTarget = new THREE.Vector3(0, 0.05, 0);

    // Balanced studio lighting — even illumination across all four corners (no dark shadow pockets)
    const ambient = new THREE.AmbientLight(0xfff5e8, 0.62);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0xfff4e2, 0x453b31, 0.96);
    this.scene.add(hemi);

    // High-angle overhead-front DirectionalLight with wide orthographic shadow camera
    const keyDir = new THREE.DirectionalLight(0xfff1dc, 1.55);
    keyDir.position.set(1.4, 18.5, 4.4);
    keyDir.target.position.set(0, 0, 0);
    keyDir.castShadow = true;
    keyDir.shadow.mapSize.width = 2048;
    keyDir.shadow.mapSize.height = 2048;
    keyDir.shadow.camera.left = -7.8;
    keyDir.shadow.camera.right = 7.8;
    keyDir.shadow.camera.top = 8.8;
    keyDir.shadow.camera.bottom = -8.8;
    keyDir.shadow.camera.near = 2;
    keyDir.shadow.camera.far = 36;
    keyDir.shadow.radius = 3.2;
    keyDir.shadow.bias = -0.0003;
    keyDir.shadow.normalBias = 0.018;
    this.scene.add(keyDir);
    this.scene.add(keyDir.target);

    // Front-left fill light keeps bottom-left corner & red/black pieces crisp and evenly lit
    const frontLeftFill = new THREE.DirectionalLight(0xfff0dd, 0.68);
    frontLeftFill.position.set(-7.5, 9.0, 7.5);
    this.scene.add(frontLeftFill);

    // Subtle cool back-right rim light to sculpt bevels without darkening corners
    const rimLight = new THREE.DirectionalLight(0xc8deff, 0.54);
    rimLight.position.set(6.5, 8.2, -8.5);
    this.scene.add(rimLight);

    // Matte dark walnut / slate tabletop
    const tableTex = createTableTexture(this.maxAnisotropy);
    const tableGeo = new THREE.CircleGeometry(75, 72);
    const tableMat = new THREE.MeshStandardMaterial({
      map: tableTex,
      color: 0x3b352f,
      roughness: 0.86,
      metalness: 0.05,
      envMapIntensity: 0.35,
    });
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.62;
    table.receiveShadow = true;
    this.scene.add(table);
  }

  _initBoard() {
    this.boardGroup = new THREE.Group();
    this.scene.add(this.boardGroup);

    const slabW = 9.4;
    const slabD = 10.76;

    // Inner amber pearwood slab (top surface at y = 0)
    this.boardTopTex = createBoardTexture(false, this.maxAnisotropy);
    this.boardSideMat = new THREE.MeshPhysicalMaterial({
      color: 0x8f5626,
      roughness: 0.42,
      metalness: 0.02,
      clearcoat: 0.36,
      clearcoatRoughness: 0.24,
    });
    this.boardTopMat = new THREE.MeshPhysicalMaterial({
      map: this.boardTopTex,
      roughness: 0.36,
      metalness: 0.02,
      clearcoat: 0.4,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.85,
    });
    const slabGeo = new THREE.BoxGeometry(slabW, BOARD_THICKNESS, slabD);
    const slabMats = [
      this.boardSideMat,
      this.boardSideMat,
      this.boardTopMat,
      this.boardSideMat,
      this.boardSideMat,
      this.boardSideMat,
    ];
    this.boardSlab = new THREE.Mesh(slabGeo, slabMats);
    this.boardSlab.position.y = -BOARD_THICKNESS / 2;
    this.boardSlab.receiveShadow = true;
    this.boardSlab.castShadow = true;
    this.boardGroup.add(this.boardSlab);

    // Outer beveled dark walnut / rosewood frame
    const outerHalfW = slabW / 2 + 0.58;
    const outerHalfD = slabD / 2 + 0.58;
    const innerHalfW = slabW / 2 - 0.02;
    const innerHalfD = slabD / 2 - 0.02;
    const cornerR = 0.28;

    const frameShape = new THREE.Shape();
    frameShape.moveTo(-outerHalfW + cornerR, -outerHalfD);
    frameShape.lineTo(outerHalfW - cornerR, -outerHalfD);
    frameShape.quadraticCurveTo(outerHalfW, -outerHalfD, outerHalfW, -outerHalfD + cornerR);
    frameShape.lineTo(outerHalfW, outerHalfD - cornerR);
    frameShape.quadraticCurveTo(outerHalfW, outerHalfD, outerHalfW - cornerR, outerHalfD);
    frameShape.lineTo(-outerHalfW + cornerR, outerHalfD);
    frameShape.quadraticCurveTo(-outerHalfW, outerHalfD, -outerHalfW, outerHalfD - cornerR);
    frameShape.lineTo(-outerHalfW, -outerHalfD + cornerR);
    frameShape.quadraticCurveTo(-outerHalfW, -outerHalfD, -outerHalfW + cornerR, -outerHalfD);

    const hole = new THREE.Path();
    hole.moveTo(-innerHalfW, -innerHalfD);
    hole.lineTo(-innerHalfW, innerHalfD);
    hole.lineTo(innerHalfW, innerHalfD);
    hole.lineTo(innerHalfW, -innerHalfD);
    hole.closePath();
    frameShape.holes.push(hole);

    const frameDepth = BOARD_THICKNESS + 0.08;
    const frameGeo = new THREE.ExtrudeGeometry(frameShape, {
      depth: frameDepth,
      bevelEnabled: true,
      bevelThickness: 0.095,
      bevelSize: 0.095,
      bevelSegments: 5,
      curveSegments: 14,
    });
    frameGeo.rotateX(Math.PI / 2);

    const walnutTex = createWalnutTexture(this.maxAnisotropy);
    const frameMat = new THREE.MeshPhysicalMaterial({
      map: walnutTex,
      color: 0x6b4026,
      roughness: 0.36,
      metalness: 0.03,
      clearcoat: 0.42,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.95,
    });
    const frameMesh = new THREE.Mesh(frameGeo, frameMat);
    frameMesh.position.y = 0.05;
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    this.boardGroup.add(frameMesh);

    // Recessed base plinth casting soft contact shadow on the tabletop
    const plinthGeo = new THREE.BoxGeometry(slabW + 0.48, 0.16, slabD + 0.48);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x1e120b,
      roughness: 0.72,
      metalness: 0.05,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -BOARD_THICKNESS - 0.08;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.boardGroup.add(plinth);

    // Invisible raycast plane at y = 0 for accurate click-to-square picking
    const hitGeo = new THREE.PlaneGeometry(slabW + 0.9, slabD + 0.9);
    hitGeo.rotateX(-Math.PI / 2);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.boardHitPlane = new THREE.Mesh(hitGeo, hitMat);
    this.boardHitPlane.position.y = 0.002;
    this.boardGroup.add(this.boardHitPlane);

    // Shared piece geometries & high-contrast PBR luxury materials
    this.pieceBodyGeo = createPieceBodyGeometry();
    this.pieceTopGeo = new THREE.CircleGeometry(PIECE_RADIUS * 0.815, 64);
    this.pieceTopGeo.rotateX(-Math.PI / 2);

    // Red: Warm Ivory White Jade with high clearcoat
    this.redBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4ead7,
      roughness: 0.22,
      metalness: 0.02,
      clearcoat: 0.8,
      clearcoatRoughness: 0.14,
      reflectivity: 0.72,
      envMapIntensity: 1.05,
    });

    // Black: Deep Obsidian / Ink-Jade with high clearcoat
    this.blackBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0x191c22,
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.85,
      clearcoatRoughness: 0.11,
      reflectivity: 0.88,
      envMapIntensity: 1.3,
    });

    this.piecesGroup = new THREE.Group();
    this.scene.add(this.piecesGroup);
  }

  _initMarkers() {
    this.markersGroup = new THREE.Group();
    this.scene.add(this.markersGroup);

    this.pillarTex = createPillarTexture();

    // Selected piece golden halo ring
    const selRingGeo = new THREE.RingGeometry(PIECE_RADIUS * 0.98, PIECE_RADIUS * 1.18, 48);
    selRingGeo.rotateX(-Math.PI / 2);
    this.selectRingMat = new THREE.MeshBasicMaterial({
      color: 0xf5c451,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.selectRing = new THREE.Mesh(selRingGeo, this.selectRingMat);
    this.selectRing.position.y = 0.012;
    this.selectRing.visible = false;
    this.markersGroup.add(this.selectRing);

    // Last move rings
    const lastFromGeo = new THREE.RingGeometry(PIECE_RADIUS * 0.72, PIECE_RADIUS * 0.86, 36);
    lastFromGeo.rotateX(-Math.PI / 2);
    const lastFromMat = new THREE.MeshBasicMaterial({
      color: 0xf0c975,
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.lastFromMesh = new THREE.Mesh(lastFromGeo, lastFromMat);
    this.lastFromMesh.position.y = 0.008;
    this.lastFromMesh.visible = false;
    this.markersGroup.add(this.lastFromMesh);

    const lastToGeo = new THREE.RingGeometry(PIECE_RADIUS * 1.0, PIECE_RADIUS * 1.14, 40);
    lastToGeo.rotateX(-Math.PI / 2);
    const lastToMat = new THREE.MeshBasicMaterial({
      color: 0xf7c95c,
      transparent: true,
      opacity: 0.84,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.lastToMesh = new THREE.Mesh(lastToGeo, lastToMat);
    this.lastToMesh.position.y = 0.009;
    this.lastToMesh.visible = false;
    this.markersGroup.add(this.lastToMesh);

    // In-check crimson pulse ring
    const checkGeo = new THREE.RingGeometry(PIECE_RADIUS * 1.02, PIECE_RADIUS * 1.28, 48);
    checkGeo.rotateX(-Math.PI / 2);
    this.checkRingMat = new THREE.MeshBasicMaterial({
      color: 0xef3e30,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.checkRing = new THREE.Mesh(checkGeo, this.checkRingMat);
    this.checkRing.position.y = 0.014;
    this.checkRing.visible = false;
    this.markersGroup.add(this.checkRing);

    // Legal move hints group
    this.legalHintsGroup = new THREE.Group();
    this.markersGroup.add(this.legalHintsGroup);

    this.legalDiscGeo = new THREE.CircleGeometry(0.14, 24);
    this.legalDiscGeo.rotateX(-Math.PI / 2);
    this.legalPillarGeo = new THREE.CylinderGeometry(0.09, 0.14, 0.65, 24, 1, true);

    this.captureRingGeo = new THREE.RingGeometry(PIECE_RADIUS * 1.02, PIECE_RADIUS * 1.22, 40);
    this.captureRingGeo.rotateX(-Math.PI / 2);
    this.capturePillarGeo = new THREE.CylinderGeometry(PIECE_RADIUS * 0.94, PIECE_RADIUS * 1.08, 0.76, 32, 1, true);

    // Master hint 3D arrow group
    this.hintArrowGroup = new THREE.Group();
    this.markersGroup.add(this.hintArrowGroup);
  }

  _getTopMaterial(piece) {
    if (this.pieceTopMaterials.has(piece)) {
      return this.pieceTopMaterials.get(piece);
    }
    const isRed = piece === piece.toUpperCase();
    const tex = createPieceTopTexture(piece, this.maxAnisotropy);
    this.pieceTopTextures.set(piece, tex);
    const mat = new THREE.MeshPhysicalMaterial({
      map: tex,
      roughness: isRed ? 0.24 : 0.20,
      metalness: isRed ? 0.02 : 0.08,
      clearcoat: isRed ? 0.8 : 0.85,
      clearcoatRoughness: isRed ? 0.14 : 0.11,
      reflectivity: isRed ? 0.72 : 0.88,
      envMapIntensity: isRed ? 1.05 : 1.25,
    });
    this.pieceTopMaterials.set(piece, mat);
    return mat;
  }

  _createPieceMesh(piece, row, col) {
    const isRed = piece === piece.toUpperCase();
    const group = new THREE.Group();
    const bodyMat = isRed ? this.redBodyMat : this.blackBodyMat;
    const body = new THREE.Mesh(this.pieceBodyGeo, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;

    const topMat = this._getTopMaterial(piece);
    const top = new THREE.Mesh(this.pieceTopGeo, topMat);
    top.position.y = PIECE_HEIGHT + 0.001;
    top.receiveShadow = true;

    group.add(body);
    group.add(top);

    const pos = boardToWorld(row, col);
    group.position.set(pos.x, 0, pos.z);
    group.rotation.y = this.playerSide === "b" ? Math.PI : 0;
    group.userData = {
      piece,
      isRed,
      row,
      col,
      hoverY: 0,
      scaleFactor: 1,
    };
    body.userData.ownerGroup = group;
    top.userData.ownerGroup = group;
    return group;
  }

  setPlayerSide(side) {
    if (side !== "w" && side !== "b") return;
    if (this.playerSide === side) return;
    this.playerSide = side;
    this.baseAzimuth = side === "b" ? Math.PI : 0;
    this.targetAzimuthOffset = 0;

    const nextTex = createBoardTexture(side === "b", this.maxAnisotropy);
    const oldTex = this.boardTopTex;
    this.boardTopTex = nextTex;
    this.boardTopMat.map = nextTex;
    this.boardTopMat.needsUpdate = true;
    if (oldTex) oldTex.dispose();
  }

  setViewMode(mode) {
    if (!VIEW_MODES[mode]) return;
    this.viewMode = mode;
    this.targetPolar = VIEW_MODES[mode].polar;
    this.targetAzimuthOffset = 0;
    this.targetDistScale = VIEW_MODES[mode].distScale;
    this.fitBoardToViewport();
  }

  getViewMode() {
    return this.viewMode;
  }

  setCameraLocked(locked) {
    this.cameraLocked = Boolean(locked);
    this.pointerState.active = false;
    this.pointerState.dragging = false;
    if (this.renderer && this.renderer.domElement) {
      this.renderer.domElement.style.cursor = this.cameraLocked ? "default" : "grab";
    }
  }

  isCameraLocked() {
    return this.cameraLocked;
  }

  syncBoard(board, options = {}) {
    const move = options.move || null;
    const instant = Boolean(options.instant);

    if (move && !instant) {
      const fromKey = `${move.from.row},${move.from.col}`;
      const toKey = `${move.to.row},${move.to.col}`;
      const movingMesh = this.pieceMap.get(fromKey);
      const capturedMesh = this.pieceMap.get(toKey);

      if (capturedMesh) {
        this.pieceMap.delete(toKey);
        this._spawnDyingPiece(capturedMesh);
      }

      if (movingMesh) {
        this.pieceMap.delete(fromKey);
        movingMesh.userData.row = move.to.row;
        movingMesh.userData.col = move.to.col;
        this.pieceMap.set(toKey, movingMesh);

        const startPos = movingMesh.position.clone();
        const endWorld = boardToWorld(move.to.row, move.to.col);
        this.flyingMoves.push({
          mesh: movingMesh,
          startPos,
          endPos: new THREE.Vector3(endWorld.x, 0, endWorld.z),
          elapsed: 0,
          duration: 0.28,
          arcHeight: 1.08,
        });
      }
    }

    const desiredKeys = new Set();
    for (let r = 0; r < 10; r += 1) {
      for (let c = 0; c < 9; c += 1) {
        const piece = board[r][c];
        if (!piece) continue;
        const key = `${r},${c}`;
        desiredKeys.add(key);
        const existing = this.pieceMap.get(key);
        if (existing && existing.userData.piece === piece) continue;
        if (existing) {
          this.piecesGroup.remove(existing);
          this.pieceMap.delete(key);
        }
        const mesh = this._createPieceMesh(piece, r, c);
        this.piecesGroup.add(mesh);
        this.pieceMap.set(key, mesh);
      }
    }

    for (const [key, mesh] of Array.from(this.pieceMap.entries())) {
      if (!desiredKeys.has(key)) {
        this.piecesGroup.remove(mesh);
        this.pieceMap.delete(key);
      }
    }

    if (instant) {
      this.flyingMoves = [];
      for (const mesh of this.pieceMap.values()) {
        const world = boardToWorld(mesh.userData.row, mesh.userData.col);
        mesh.position.set(world.x, 0, world.z);
        mesh.userData.hoverY = 0;
        mesh.userData.scaleFactor = 1;
        mesh.scale.setScalar(1);
      }
    }
  }

  _spawnDyingPiece(mesh) {
    const clonedGroup = new THREE.Group();
    clonedGroup.position.copy(mesh.position);
    clonedGroup.rotation.copy(mesh.rotation);

    const baseBodyMat = mesh.userData.isRed ? this.redBodyMat : this.blackBodyMat;
    const bodyMat = baseBodyMat.clone();
    bodyMat.transparent = true;
    bodyMat.opacity = 1;
    const body = new THREE.Mesh(this.pieceBodyGeo, bodyMat);

    const topMat = this._getTopMaterial(mesh.userData.piece).clone();
    topMat.transparent = true;
    topMat.opacity = 1;
    const top = new THREE.Mesh(this.pieceTopGeo, topMat);
    top.position.y = PIECE_HEIGHT + 0.001;

    clonedGroup.add(body);
    clonedGroup.add(top);

    this.piecesGroup.remove(mesh);
    this.piecesGroup.add(clonedGroup);

    this.dyingPieces.push({
      mesh: clonedGroup,
      materials: [bodyMat, topMat],
      elapsed: 0,
      duration: 0.28,
    });
  }

  setMarkers({ selected, legal, lastMove, inCheckKing, board }) {
    this.selectedSquare = selected ? { ...selected } : null;
    this.legalMoves = Array.isArray(legal) ? legal : [];
    this.lastMove = lastMove || null;
    this.checkedKingSquare = inCheckKing || null;

    if (this.selectedSquare) {
      const pos = boardToWorld(this.selectedSquare.row, this.selectedSquare.col);
      this.selectRing.position.set(pos.x, 0.014, pos.z);
      this.selectRing.visible = true;
    } else {
      this.selectRing.visible = false;
    }

    if (this.lastMove) {
      const fromPos = boardToWorld(this.lastMove.from.row, this.lastMove.from.col);
      const toPos = boardToWorld(this.lastMove.to.row, this.lastMove.to.col);
      this.lastFromMesh.position.set(fromPos.x, 0.008, fromPos.z);
      this.lastToMesh.position.set(toPos.x, 0.01, toPos.z);
      this.lastFromMesh.visible = true;
      this.lastToMesh.visible = true;
    } else {
      this.lastFromMesh.visible = false;
      this.lastToMesh.visible = false;
    }

    if (this.checkedKingSquare) {
      const kPos = boardToWorld(this.checkedKingSquare.row, this.checkedKingSquare.col);
      this.checkRing.position.set(kPos.x, 0.016, kPos.z);
      this.checkRing.visible = true;
    } else {
      this.checkRing.visible = false;
    }

    this._clearGroup(this.legalHintsGroup);
    for (const move of this.legalMoves) {
      const isCapture = Boolean(board && board[move.to.row] && board[move.to.row][move.to.col]);
      const pos = boardToWorld(move.to.row, move.to.col);
      const hintNode = new THREE.Group();
      hintNode.position.set(pos.x, 0, pos.z);

      if (isCapture) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xf26449,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(this.captureRingGeo, ringMat);
        ring.position.y = 0.015;
        hintNode.add(ring);

        const pilMat = new THREE.MeshBasicMaterial({
          map: this.pillarTex,
          color: 0xff7755,
          transparent: true,
          opacity: 0.38,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const pil = new THREE.Mesh(this.capturePillarGeo, pilMat);
        pil.position.y = 0.38;
        hintNode.add(pil);
      } else {
        const discMat = new THREE.MeshBasicMaterial({
          color: 0xf5cb62,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const disc = new THREE.Mesh(this.legalDiscGeo, discMat);
        disc.position.y = 0.014;
        hintNode.add(disc);

        const pilMat = new THREE.MeshBasicMaterial({
          map: this.pillarTex,
          color: 0xf5cb62,
          transparent: true,
          opacity: 0.44,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const pil = new THREE.Mesh(this.legalPillarGeo, pilMat);
        pil.position.y = 0.32;
        hintNode.add(pil);
      }

      this.legalHintsGroup.add(hintNode);
    }
  }

  showMasterHint(from, to) {
    this.clearMasterHint();
    const startW = boardToWorld(from.row, from.col);
    const endW = boardToWorld(to.row, to.col);

    const startVec = new THREE.Vector3(startW.x, 0.42, startW.z);
    const endVec = new THREE.Vector3(endW.x, 0.62, endW.z);
    const dist = startVec.distanceTo(endVec);
    const mid = new THREE.Vector3().addVectors(startVec, endVec).multiplyScalar(0.5);
    mid.y = Math.max(1.35, 1.05 + dist * 0.28);

    const curve = new THREE.QuadraticBezierCurve3(startVec, mid, endVec);

    const tubeGeo = new THREE.TubeGeometry(curve, 44, 0.068, 16, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0xffdc73,
      emissive: 0xffa812,
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.15,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    this.hintArrowGroup.add(tubeMesh);

    const auraGeo = new THREE.TubeGeometry(curve, 44, 0.135, 14, false);
    const auraMat = new THREE.MeshBasicMaterial({
      color: 0xffcb47,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const auraMesh = new THREE.Mesh(auraGeo, auraMat);
    this.hintArrowGroup.add(auraMesh);

    const tangent = curve.getTangent(1).normalize();
    const coneGeo = new THREE.ConeGeometry(0.18, 0.44, 24);
    const coneMat = new THREE.MeshStandardMaterial({
      color: 0xffe48f,
      emissive: 0xffaa00,
      emissiveIntensity: 1.05,
      roughness: 0.18,
      metalness: 0.2,
      transparent: true,
      opacity: 0.94,
    });
    const coneMesh = new THREE.Mesh(coneGeo, coneMat);
    coneMesh.position.copy(endVec).addScaledVector(tangent, 0.08);
    coneMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent);
    this.hintArrowGroup.add(coneMesh);

    const ringGeo = new THREE.RingGeometry(PIECE_RADIUS * 0.98, PIECE_RADIUS * 1.24, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const startRingMat = new THREE.MeshBasicMaterial({
      color: 0xffd25a,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const startRing = new THREE.Mesh(ringGeo, startRingMat);
    startRing.position.set(startW.x, 0.018, startW.z);
    this.hintArrowGroup.add(startRing);

    const endRing = new THREE.Mesh(ringGeo, startRingMat.clone());
    endRing.position.set(endW.x, 0.018, endW.z);
    this.hintArrowGroup.add(endRing);

    this.masterHint = {
      from: { ...from },
      to: { ...to },
      tubeMat,
      auraMat,
      coneMat,
      elapsed: 0,
    };
  }

  clearMasterHint() {
    this._clearGroup(this.hintArrowGroup);
    this.masterHint = null;
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[group.children.length - 1];
      group.remove(child);
      child.traverse((obj) => {
        if (
          obj.geometry &&
          obj.geometry !== this.legalDiscGeo &&
          obj.geometry !== this.legalPillarGeo &&
          obj.geometry !== this.captureRingGeo &&
          obj.geometry !== this.capturePillarGeo
        ) {
          obj.geometry.dispose();
        }
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
  }

  _bindEvents() {
    const domEl = this.renderer.domElement;

    this._onPointerDown = (event) => {
      this.onInteract();
      if (this.pointerState.active) return;
      if (event.button !== undefined && event.button !== 0) return;
      this.pointerState = {
        active: true,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        dragging: false,
      };
      if (!this.cameraLocked) {
        domEl.style.cursor = "grabbing";
      }
      try {
        domEl.setPointerCapture(event.pointerId);
      } catch (_) {}
    };

    this._onPointerMove = (event) => {
      if (!this.pointerState.active || event.pointerId !== this.pointerState.pointerId) return;
      if (this.cameraLocked) {
        return;
      }
      const dxTotal = event.clientX - this.pointerState.startX;
      const dyTotal = event.clientY - this.pointerState.startY;
      if (!this.pointerState.dragging && Math.hypot(dxTotal, dyTotal) > 6) {
        this.pointerState.dragging = true;
      }
      if (this.pointerState.dragging) {
        const dx = event.clientX - this.pointerState.lastX;
        const dy = event.clientY - this.pointerState.lastY;
        this.targetAzimuthOffset = Math.max(-0.75, Math.min(0.75, this.targetAzimuthOffset - dx * 0.0048));
        this.targetPolar = Math.max(0.035, Math.min(1.06, this.targetPolar - dy * 0.0042));
      }
      this.pointerState.lastX = event.clientX;
      this.pointerState.lastY = event.clientY;
    };

    this._onPointerUp = (event) => {
      if (!this.pointerState.active || event.pointerId !== this.pointerState.pointerId) return;
      const wasDragging = !this.cameraLocked && this.pointerState.dragging;
      this.pointerState.active = false;
      if (!this.cameraLocked) {
        domEl.style.cursor = "grab";
      }
      try {
        if (domEl.hasPointerCapture(event.pointerId)) {
          domEl.releasePointerCapture(event.pointerId);
        }
      } catch (_) {}

      if (!wasDragging) {
        const sq = this._pickSquare(event.clientX, event.clientY);
        if (sq) this.onSquareClick(sq.row, sq.col);
      }
    };

    this._onPointerCancel = (event) => {
      if (event.pointerId === this.pointerState.pointerId) {
        this.pointerState.active = false;
        if (!this.cameraLocked) {
          domEl.style.cursor = "grab";
        }
      }
    };

    this._onWheel = (event) => {
      if (this.cameraLocked) return;
      event.preventDefault();
      this.targetDistScale = Math.max(0.76, Math.min(1.32, this.targetDistScale + event.deltaY * 0.00055));
    };

    domEl.addEventListener("pointerdown", this._onPointerDown);
    domEl.addEventListener("pointermove", this._onPointerMove);
    domEl.addEventListener("pointerup", this._onPointerUp);
    domEl.addEventListener("pointercancel", this._onPointerCancel);
    domEl.addEventListener("wheel", this._onWheel, { passive: false });

    this._onResize = () => this._updateSize();
    window.addEventListener("resize", this._onResize);
    if (typeof ResizeObserver === "function") {
      this._resizeObserver = new ResizeObserver(() => this._updateSize());
      this._resizeObserver.observe(this.container);
    }
  }

  _pickSquare(clientX, clientY) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.ndc, this.camera);

    const activeMeshes = Array.from(this.pieceMap.values());
    const pieceHits = this.raycaster.intersectObjects(activeMeshes, true);
    if (pieceHits.length > 0) {
      let obj = pieceHits[0].object;
      while (obj && !obj.userData?.ownerGroup && obj.parent) {
        obj = obj.parent;
      }
      const owner = obj?.userData?.ownerGroup || obj;
      if (owner && owner.userData && Number.isInteger(owner.userData.row) && Number.isInteger(owner.userData.col)) {
        return { row: owner.userData.row, col: owner.userData.col };
      }
    }

    const boardHits = this.raycaster.intersectObject(this.boardHitPlane, false);
    if (boardHits.length > 0) {
      const pt = boardHits[0].point;
      return worldToBoard(pt.x, pt.z);
    }

    return null;
  }

  _updateSize() {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.fitBoardToViewport();
  }

  fitBoardToViewport() {
    this.cameraLayout = this._computeCameraLayout();
    return this.cameraLayout;
  }

  _computeCameraLayout() {
    const w = this.viewportWidth || 1280;
    const h = this.viewportHeight || 800;
    const aspect = w / h;
    const isDesktopWide = w > 960;
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const tanH = tanV * Math.max(aspect, 0.35);

    // Desktop: reserve right panel (~25-28% width) so board fills left 72-75% area generously
    const dockWidth = isDesktopWide ? Math.min(368, Math.max(296, w * 0.255)) : 0;
    const panelReservePx = isDesktopWide ? dockWidth + 28 : 0;

    // Available canvas region for the board
    const availW = isDesktopWide ? Math.max(320, w - panelReservePx - 24) : Math.max(240, w - 12);
    const availH = isDesktopWide ? Math.max(320, h - 20) : Math.max(260, h - 148);

    const effTanH = tanH * (availW / w);
    const effTanV = tanV * (availH / h);

    // Fill 87%-94% of available canvas without clipping any outer frame corner
    const fillH = isDesktopWide ? 0.89 : 0.94;
    const fillV = isDesktopWide ? 0.90 : 0.91;

    const polar = Math.max(0.035, Math.min(1.06, this.targetPolar));
    const sinP = Math.sin(polar);
    const cosP = Math.cos(polar);

    // Board + outer frame + piece height bounding corners relative to (0, 0.05, 0)
    const halfW = 5.36;
    const halfD = 6.02;
    const yVals = [-0.15, 0.36];

    let requiredDist = 12.0;
    for (const px of [-halfW, halfW]) {
      for (const pz of [-halfD, halfD]) {
        for (const py of yVals) {
          const dy = py - 0.05;
          // Camera local coords at azimuth = 0 (flipped board is symmetric in X/Z)
          const cx = px;
          const cy = dy * sinP - pz * cosP;
          const cz = dy * cosP + pz * sinP;
          const dH = cz + Math.abs(cx) / (fillH * effTanH);
          const dV = cz + Math.abs(cy) / (fillV * effTanV);
          if (dH > requiredDist) requiredDist = dH;
          if (dV > requiredDist) requiredDist = dV;
        }
      }
    }

    const dist = Math.min(44, Math.max(requiredDist, 13.5));

    let rightShift = 0;
    if (isDesktopWide) {
      const visibleWidth = 2 * dist * tanH;
      const desiredScreenOffsetRatio = panelReservePx / (2 * w);
      rightShift = Math.min(3.4, visibleWidth * desiredScreenOffsetRatio * 0.96);
    }

    const forwardShift = isDesktopWide ? 0 : 0.14;
    return { dist, rightShift, forwardShift };
  }

  _animate() {
    if (this.disposed) return;
    this._rafId = window.requestAnimationFrame(() => this._animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    const now = this.clock.elapsedTime;
    const lerpSpeed = Math.min(1, dt * 8.5);

    const desiredAzimuth = this.baseAzimuth + this.targetAzimuthOffset;
    this.currentAzimuth += normalizeAngleDiff(desiredAzimuth, this.currentAzimuth) * lerpSpeed;
    this.currentPolar += (this.targetPolar - this.currentPolar) * lerpSpeed;
    this.userDistScale += (this.targetDistScale - this.userDistScale) * lerpSpeed;

    const layout = this.cameraLayout || this.fitBoardToViewport();
    const dist = layout.dist * this.userDistScale;

    const desiredTargetX =
      Math.cos(this.currentAzimuth) * layout.rightShift + Math.sin(this.currentAzimuth) * layout.forwardShift;
    const desiredTargetZ =
      -Math.sin(this.currentAzimuth) * layout.rightShift + Math.cos(this.currentAzimuth) * layout.forwardShift;

    this.cameraTarget.x += (desiredTargetX - this.cameraTarget.x) * lerpSpeed;
    this.cameraTarget.y += (0.05 - this.cameraTarget.y) * lerpSpeed;
    this.cameraTarget.z += (desiredTargetZ - this.cameraTarget.z) * lerpSpeed;

    const sinP = Math.sin(this.currentPolar);
    const cosP = Math.cos(this.currentPolar);
    this.camera.position.set(
      this.cameraTarget.x + dist * sinP * Math.sin(this.currentAzimuth),
      this.cameraTarget.y + dist * cosP,
      this.cameraTarget.z + dist * sinP * Math.cos(this.currentAzimuth)
    );
    this.camera.lookAt(this.cameraTarget);

    const desiredPieceRot = this.playerSide === "b" ? Math.PI : 0;
    const flyingSet = new Set();

    for (let i = this.flyingMoves.length - 1; i >= 0; i -= 1) {
      const anim = this.flyingMoves[i];
      flyingSet.add(anim.mesh);
      anim.elapsed += dt;
      const rawT = Math.min(1, anim.elapsed / anim.duration);
      const t = easeInOutCubic(rawT);
      anim.mesh.position.x = THREE.MathUtils.lerp(anim.startPos.x, anim.endPos.x, t);
      anim.mesh.position.z = THREE.MathUtils.lerp(anim.startPos.z, anim.endPos.z, t);
      const baseY = THREE.MathUtils.lerp(anim.startPos.y, anim.endPos.y, t);
      const arcY = 4 * anim.arcHeight * rawT * (1 - rawT);
      anim.mesh.position.y = baseY + arcY;
      anim.mesh.userData.hoverY = 0;

      if (rawT >= 1) {
        anim.mesh.position.copy(anim.endPos);
        this.flyingMoves.splice(i, 1);
      }
    }

    for (const mesh of this.pieceMap.values()) {
      const rotDiff = normalizeAngleDiff(desiredPieceRot, mesh.rotation.y);
      mesh.rotation.y += rotDiff * Math.min(1, dt * 10);

      if (flyingSet.has(mesh)) continue;
      const isSelected =
        this.selectedSquare &&
        mesh.userData.row === this.selectedSquare.row &&
        mesh.userData.col === this.selectedSquare.col;

      const targetHover = isSelected ? 0.38 + Math.sin(now * 4.2) * 0.025 : 0;
      const targetScale = isSelected ? 1.06 : 1.0;

      mesh.userData.hoverY += (targetHover - mesh.userData.hoverY) * Math.min(1, dt * 14);
      mesh.userData.scaleFactor += (targetScale - mesh.userData.scaleFactor) * Math.min(1, dt * 14);
      mesh.position.y = mesh.userData.hoverY;
      mesh.scale.setScalar(mesh.userData.scaleFactor);
    }

    for (let i = this.dyingPieces.length - 1; i >= 0; i -= 1) {
      const dying = this.dyingPieces[i];
      dying.elapsed += dt;
      const rawT = Math.min(1, dying.elapsed / dying.duration);
      const scale = Math.max(0.01, 1 - rawT * 0.78);
      dying.mesh.scale.setScalar(scale);
      dying.mesh.position.y = rawT * 0.25;
      const opacity = Math.max(0, 1 - rawT);
      for (const mat of dying.materials) {
        mat.opacity = opacity;
      }
      if (rawT >= 1) {
        this.piecesGroup.remove(dying.mesh);
        for (const mat of dying.materials) mat.dispose();
        this.dyingPieces.splice(i, 1);
      }
    }

    if (this.selectRing.visible) {
      const s = 1 + Math.sin(now * 5) * 0.035;
      this.selectRing.scale.set(s, 1, s);
      this.selectRingMat.opacity = 0.72 + Math.sin(now * 5) * 0.2;
    }

    if (this.checkRing.visible) {
      const s = 1 + Math.sin(now * 6.5) * 0.06;
      this.checkRing.scale.set(s, 1, s);
      this.checkRingMat.opacity = 0.65 + Math.sin(now * 6.5) * 0.3;
    }

    for (let i = 0; i < this.legalHintsGroup.children.length; i += 1) {
      const hint = this.legalHintsGroup.children[i];
      const bob = 1 + Math.sin(now * 3.8 + i * 0.5) * 0.06;
      if (hint.children[1]) {
        hint.children[1].scale.set(bob, 1, bob);
      }
    }

    if (this.masterHint) {
      this.masterHint.elapsed += dt;
      const pulse = 0.5 + 0.5 * Math.sin(now * 4.5);
      this.masterHint.tubeMat.emissiveIntensity = 0.75 + pulse * 0.45;
      this.masterHint.auraMat.opacity = 0.16 + pulse * 0.18;
      this.masterHint.coneMat.emissiveIntensity = 0.85 + pulse * 0.45;
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    if (this._rafId) window.cancelAnimationFrame(this._rafId);
    const domEl = this.renderer.domElement;
    domEl.removeEventListener("pointerdown", this._onPointerDown);
    domEl.removeEventListener("pointermove", this._onPointerMove);
    domEl.removeEventListener("pointerup", this._onPointerUp);
    domEl.removeEventListener("pointercancel", this._onPointerCancel);
    domEl.removeEventListener("wheel", this._onWheel);
    window.removeEventListener("resize", this._onResize);
    if (this._resizeObserver) this._resizeObserver.disconnect();
    if (this.backdropTex) this.backdropTex.dispose();
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
  }
}
