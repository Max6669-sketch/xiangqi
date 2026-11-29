import { XiangqiScene3D } from "./scene3d.js";

const R = window.XiangqiRules;
if (!R) throw new Error("XiangqiRules failed to load");

const { RED, BLACK, INITIAL_FEN } = R;

const DIFFICULTY = {
  novice: { label: "新手", depth: 3 },
  master: { label: "大师", movetime: 600 },
  unbeatable: { label: "无敌", movetime: 2000 },
};

const MAX_HINTS_PER_GAME = 3;
const HINT_MOVETIME_MS = 1000;
const MOVE_ANIM_LANDING_MS = 230;
const ENGINE_WORKER_PATH = "./engine/pikafish.worker.js";
const MUTE_STORAGE_KEY = "yijing_muted";

let engineWorker = null;
let engineReadyPromise = null;
let engineRequestSeq = 0;
const pendingEngineRequests = new Map();

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {});
  });
}

function readMutedPref() {
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch (_) {
    return false;
  }
}

function writeMutedPref(muted) {
  try {
    window.localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
  } catch (_) {}
}

function ensureEngineWorker() {
  if (engineReadyPromise) return engineReadyPromise;
  engineReadyPromise = new Promise((resolve, reject) => {
    if (typeof Worker !== "function") {
      reject(new Error("当前浏览器不支持对弈引擎"));
      return;
    }
    const worker = new Worker(ENGINE_WORKER_PATH);
    engineWorker = worker;
    let settled = false;

    worker.addEventListener("message", (event) => {
      const msg = event.data || {};
      if (msg.type === "PROGRESS") {
        state.engineLoadPercent = Number.isFinite(msg.percent) ? msg.percent : 0;
        if (state.engineLoading) updateStatus();
        return;
      }
      if (msg.type === "READY") {
        if (!settled) {
          settled = true;
          resolve(msg);
        }
        return;
      }
      if (msg.type === "RESULT" && msg.requestId) {
        const pending = pendingEngineRequests.get(msg.requestId);
        if (pending) {
          pendingEngineRequests.delete(msg.requestId);
          pending.resolve(msg.data);
        }
        return;
      }
      if (msg.type === "ERROR") {
        if (msg.requestId && pendingEngineRequests.has(msg.requestId)) {
          const pending = pendingEngineRequests.get(msg.requestId);
          pendingEngineRequests.delete(msg.requestId);
          pending.reject(new Error(msg.error || "推演失败"));
        } else if (!settled) {
          settled = true;
          reject(new Error(msg.error || "棋局加载失败"));
        }
      }
    });

    worker.addEventListener("error", (event) => {
      const err = new Error(event && event.message ? event.message : "棋局资源加载失败");
      if (!settled) {
        settled = true;
        reject(err);
      }
      for (const [id, pending] of pendingEngineRequests.entries()) {
        pendingEngineRequests.delete(id);
        pending.reject(err);
      }
    });

    worker.postMessage({ type: "INIT" });
  });
  return engineReadyPromise;
}

async function requestEngineSearch(fen, searchOptions, signal) {
  await ensureEngineWorker();
  if (signal && signal.aborted) {
    const abortErr = new Error("Aborted");
    abortErr.name = "AbortError";
    throw abortErr;
  }
  engineRequestSeq += 1;
  const requestId = `req-${engineRequestSeq}`;

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      if (signal && onAbort) signal.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      if (pendingEngineRequests.has(requestId)) {
        pendingEngineRequests.delete(requestId);
        cleanup();
        const abortErr = new Error("Aborted");
        abortErr.name = "AbortError";
        reject(abortErr);
      }
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });

    pendingEngineRequests.set(requestId, {
      resolve: (data) => {
        cleanup();
        resolve(data);
      },
      reject: (err) => {
        cleanup();
        reject(err);
      },
    });

    engineWorker.postMessage({
      type: "SEARCH",
      requestId,
      fen,
      movetime: searchOptions.movetime,
      depth: searchOptions.depth,
    });
  });
}

const dom = {
  stage3d: document.getElementById("stage3d"),
  roundCount: document.getElementById("roundCount"),
  muteButton: document.getElementById("muteButton"),
  drawerMuteButton: document.getElementById("drawerMuteButton"),
  drawerMuteText: document.getElementById("drawerMuteText"),
  statusCard: document.getElementById("statusCard"),
  statusMark: document.getElementById("statusMark"),
  statusTitle: document.getElementById("statusTitle"),
  statusSubtitle: document.getElementById("statusSubtitle"),
  evalLabel: document.getElementById("evalLabel"),
  evalPercent: document.getElementById("evalPercent"),
  evalFill: document.getElementById("evalFill"),
  difficultySwitch: document.getElementById("difficultySwitch"),
  sideSwitch: document.getElementById("sideSwitch"),
  settingsButton: document.getElementById("settingsButton"),
  settingsDrawer: document.getElementById("settingsDrawer"),
  settingsBackdrop: document.getElementById("settingsBackdrop"),
  closeSettingsButton: document.getElementById("closeSettingsButton"),
  hintButton: document.getElementById("hintButton"),
  hintLabel: document.getElementById("hintLabel"),
  viewButton: document.getElementById("viewButton"),
  viewLabel: document.getElementById("viewLabel"),
  lockViewButton: document.getElementById("lockViewButton"),
  lockViewLabel: document.getElementById("lockViewLabel"),
  undoButton: document.getElementById("undoButton"),
  restartButton: document.getElementById("restartButton"),
  toast: document.getElementById("toast"),
  resultOverlay: document.getElementById("resultOverlay"),
  resultSeal: document.getElementById("resultSeal"),
  resultKicker: document.getElementById("resultKicker"),
  resultTitle: document.getElementById("resultTitle"),
  resultSubtitle: document.getElementById("resultSubtitle"),
  resultDifficulty: document.getElementById("resultDifficulty"),
  resultRounds: document.getElementById("resultRounds"),
  resultRestart: document.getElementById("resultRestart"),
};

const state = {
  board: [],
  turn: RED,
  history: [],
  playerSide: RED,
  selected: null,
  legal: [],
  lastMove: null,
  difficulty: "master",
  thinking: false,
  hintThinking: false,
  hintsLeft: MAX_HINTS_PER_GAME,
  activeHint: null,
  viewMode: "3d",
  cameraLocked: true,
  muted: readMutedPref(),
  settingsOpen: false,
  gameOver: false,
  inCheck: false,
  result: null,
  evalCp: null,
  mate: null,
  engineError: false,
  engineLoading: true,
  engineLoadPercent: 0,
  epoch: 0,
};

let scene3d = null;
let audioContext = null;
let toastTimer = 0;
let aiAbortController = null;
let hintAbortController = null;

function init() {
  registerServiceWorker();
  scene3d = new XiangqiScene3D(dom.stage3d, {
    cameraLocked: state.cameraLocked,
    onSquareClick: handleSquare,
    onInteract: ensureAudio,
  });
  bindEvents();
  resetGame(false);
  loadEngineStatus();
}

function currentFen() {
  const fullmove = 1 + state.history.filter((entry) => entry.side === BLACK).length;
  return R.serializeFen(state.board, state.turn, 0, fullmove);
}

function canRequestHint() {
  return (
    !state.engineLoading &&
    !state.engineError &&
    !state.thinking &&
    !state.hintThinking &&
    !state.gameOver &&
    state.turn === state.playerSide &&
    state.hintsLeft > 0
  );
}

function clearActiveHint() {
  state.activeHint = null;
  if (scene3d) scene3d.clearMasterHint();
}

function syncScene(options = {}) {
  if (!scene3d) return;
  scene3d.setPlayerSide(state.playerSide);
  scene3d.syncBoard(state.board, options);
  const checkedKing = state.inCheck ? R.findKing(state.board, state.turn) : null;
  scene3d.setMarkers({
    selected: state.selected,
    legal: state.legal,
    lastMove: state.lastMove,
    inCheckKing: checkedKing,
    board: state.board,
  });
}

function setSettingsOpen(open) {
  state.settingsOpen = Boolean(open);
  dom.settingsDrawer.classList.toggle("open", state.settingsOpen);
  dom.settingsBackdrop.classList.toggle("open", state.settingsOpen);
  dom.settingsButton.setAttribute("aria-expanded", state.settingsOpen ? "true" : "false");
}

function updateMuteUi() {
  dom.muteButton.classList.toggle("muted", state.muted);
  dom.muteButton.setAttribute("aria-pressed", state.muted ? "true" : "false");
  dom.drawerMuteText.textContent = state.muted ? "已静音" : "已开启";
}

function toggleMute() {
  state.muted = !state.muted;
  writeMutedPref(state.muted);
  updateMuteUi();
  if (!state.muted) {
    ensureAudio();
    playSelect();
  }
  showToast(state.muted ? "已静音" : "已开启落子音效");
}

function updateEval() {
  const playerIsRed = state.playerSide === RED;
  let redProbability = 0.5;

  if (state.mate !== null) {
    redProbability = state.mate > 0 ? 1 : 0;
  } else if (state.evalCp !== null) {
    redProbability = 1 / (1 + Math.exp(-state.evalCp / 350));
    redProbability = Math.max(0.035, Math.min(0.965, redProbability));
  }

  const shownProbability = playerIsRed ? redProbability : 1 - redProbability;
  dom.evalLabel.textContent = "你的胜率";
  dom.evalFill.classList.toggle("player-black", !playerIsRed);
  dom.evalPercent.textContent = `${(shownProbability * 100).toFixed(1)}%`;
  dom.evalFill.style.width = `${(shownProbability * 100).toFixed(4)}%`;
}

function updateStatus() {
  let mode = "idle";
  let mark = "弈";
  let title = "轮到你落子";
  let subtitle = state.playerSide === RED ? "执红先行" : "执黑应战";

  if (state.engineError) {
    mode = "error";
    mark = "!";
    title = "棋局推演中断";
    subtitle = state.history.some((entry) => entry.side === state.playerSide)
      ? "可悔棋后继续"
      : "请点击重开";
  } else if (state.engineLoading) {
    mode = "thinking";
    mark = "载";
    title = state.engineLoadPercent > 0 ? `棋局准备中… ${state.engineLoadPercent}%` : "棋局准备中…";
    subtitle = "正在铺陈棋盘";
  } else if (state.gameOver && state.result) {
    mode = "over";
    mark = state.result.seal;
    title = state.result.title;
    subtitle = state.result.kicker;
  } else if (state.hintThinking) {
    mode = "thinking";
    mark = "谋";
    title = "大师推演中…";
    subtitle = "正在为您寻觅佳着";
  } else if (state.thinking) {
    mode = "thinking";
    mark = "算";
    title = "对手思考中…";
    subtitle = "静候落子";
  } else if (state.inCheck) {
    mode = "check";
    mark = "将";
    title = "将军！";
    subtitle = "请及时应将";
  }

  dom.statusCard.dataset.mode = mode;
  dom.statusMark.textContent = mark;
  dom.statusTitle.textContent = title;
  dom.statusSubtitle.textContent = subtitle;
}

function updatePanel() {
  const rounds = state.history.filter((entry) => entry.side === state.playerSide).length;
  const hasPlayerMove = state.history.some((entry) => entry.side === state.playerSide);
  const busy = state.thinking || state.hintThinking;

  dom.roundCount.textContent = String(rounds);
  dom.undoButton.disabled = busy || !hasPlayerMove;
  dom.hintButton.disabled = !canRequestHint();
  dom.hintLabel.textContent = `指点 (${state.hintsLeft}/${MAX_HINTS_PER_GAME})`;
  dom.viewLabel.textContent = state.viewMode === "top" ? "3D 视角" : "纯俯视";
  dom.lockViewButton.classList.toggle("locked", state.cameraLocked);
  dom.lockViewButton.setAttribute("aria-pressed", state.cameraLocked ? "true" : "false");
  dom.lockViewLabel.textContent = state.cameraLocked ? "已锁定" : "自由视角";

  for (const button of dom.sideSwitch.querySelectorAll("button")) {
    const active = button.dataset.side === state.playerSide;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
    button.disabled = busy;
  }
  for (const button of dom.difficultySwitch.querySelectorAll("button")) {
    const active = button.dataset.difficulty === state.difficulty;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
    button.disabled = busy;
  }

  updateMuteUi();
  updateEval();
  updateStatus();
}

function renderAll(sceneOptions = {}) {
  syncScene(sceneOptions);
  updatePanel();
}

function abortPendingRequests() {
  if (aiAbortController) {
    aiAbortController.abort();
    aiAbortController = null;
  }
  if (hintAbortController) {
    hintAbortController.abort();
    hintAbortController = null;
  }
}

function resetGame(showMessage = true) {
  abortPendingRequests();
  state.epoch += 1;
  const parsed = R.parseFen(INITIAL_FEN);
  state.board = parsed.board;
  state.turn = RED;
  state.history = [];
  state.selected = null;
  state.legal = [];
  state.lastMove = null;
  state.thinking = false;
  state.hintThinking = false;
  state.hintsLeft = MAX_HINTS_PER_GAME;
  state.gameOver = false;
  state.inCheck = false;
  state.result = null;
  state.evalCp = null;
  state.mate = null;
  state.engineError = false;
  clearActiveHint();
  setSettingsOpen(false);
  dom.resultOverlay.hidden = true;

  renderAll({ instant: true });

  if (state.playerSide === BLACK && !state.engineLoading) {
    state.thinking = true;
    updatePanel();
    requestAiMove();
  }
  if (showMessage) {
    showToast(state.playerSide === RED ? "新开一局，你执红先行。" : "新开一局，你执黑后行。");
  }
}

function setPlayerSide(side) {
  if (![RED, BLACK].includes(side) || side === state.playerSide) return;
  if (state.thinking || state.hintThinking) return;
  state.playerSide = side;
  resetGame(false);
  showToast(side === RED ? "已切换为执红先行。" : "已切换为执黑后行。");
}

function setDifficulty(value) {
  if (!DIFFICULTY[value] || state.thinking || state.hintThinking) return;
  state.difficulty = value;
  updatePanel();
  showToast(`已切换为「${DIFFICULTY[value].label}」难度。`);
}

function toggleViewMode() {
  state.viewMode = state.viewMode === "3d" ? "top" : "3d";
  if (scene3d) scene3d.setViewMode(state.viewMode);
  updatePanel();
  showToast(state.viewMode === "top" ? "已切换为纯俯视全局视角" : "已恢复斜 45° 3D 视角");
}

function toggleCameraLock() {
  state.cameraLocked = !state.cameraLocked;
  if (scene3d) scene3d.setCameraLocked(state.cameraLocked);
  updatePanel();
  showToast(
    state.cameraLocked
      ? "已锁定棋盘视角，选子落子更稳固"
      : "已切换为自由调节，可拖拽旋转或缩放视角"
  );
}

function ensureAudio() {
  if (state.muted) return null;
  try {
    if (!audioContext) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      audioContext = new AudioCtor();
    }
    if (audioContext.state === "suspended") audioContext.resume();
    return audioContext;
  } catch (_) {
    return null;
  }
}

function playWood(capture = false) {
  if (state.muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const master = ctx.createGain();
  master.gain.value = capture ? 0.44 : 0.30;
  master.connect(ctx.destination);

  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.055));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    const decay = Math.pow(1 - index / length, 3.2);
    samples[index] = (Math.random() * 2 - 1) * decay;
  }
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.setValueAtTime(capture ? 840 : 1280, now);
  band.Q.setValueAtTime(0.85, now);
  noise.connect(band);
  band.connect(master);
  noise.start(now);

  const thump = ctx.createOscillator();
  const envelope = ctx.createGain();
  thump.type = "sine";
  thump.frequency.setValueAtTime(capture ? 180 : 232, now);
  thump.frequency.exponentialRampToValueAtTime(capture ? 72 : 104, now + 0.085);
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(0.72, now + 0.005);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
  thump.connect(envelope);
  envelope.connect(master);
  thump.start(now);
  thump.stop(now + 0.12);
}

function playSelect() {
  if (state.muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const now = ctx.currentTime;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(590, now);
  oscillator.frequency.exponentialRampToValueAtTime(430, now + 0.035);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.08, now + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.055);
}

function playCheck() {
  if (state.muted) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const now = ctx.currentTime;

  const tones = [
    { delay: 0.04, freq: 784, dur: 0.22, peak: 0.14 },
    { delay: 0.15, freq: 1046.5, dur: 0.28, peak: 0.12 },
  ];

  for (const tone of tones) {
    const start = now + tone.delay;
    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "triangle";
    osc.frequency.setValueAtTime(tone.freq, start);
    overtone.type = "sine";
    overtone.frequency.setValueAtTime(tone.freq * 2, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(tone.peak, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.dur);

    const overGain = ctx.createGain();
    overGain.gain.value = 0.28;

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(ctx.destination);

    osc.start(start);
    overtone.start(start);
    osc.stop(start + tone.dur + 0.02);
    overtone.stop(start + tone.dur + 0.02);
  }
}

function scheduleLandingAudio(epoch, captured, inCheck) {
  window.setTimeout(() => {
    if (epoch !== state.epoch) return;
    playWood(captured);
    if (inCheck) playCheck();
  }, MOVE_ANIM_LANDING_MS);
}

function selectPiece(row, col) {
  state.selected = { row, col };
  state.legal = R.legalMovesFrom(state.board, row, col);
  playSelect();
  syncScene();
}

function handleSquare(row, col) {
  if (state.engineLoading) {
    showToast("棋局正在准备中，请稍候…");
    return;
  }
  if (state.thinking || state.hintThinking || state.gameOver || state.turn !== state.playerSide) return;

  const piece = state.board[row][col];
  if (state.selected) {
    const move = state.legal.find(
      (candidate) => candidate.to.row === row && candidate.to.col === col
    );
    if (move) {
      makePlayerMove(state.selected, { row, col });
      return;
    }
    if (piece && R.sideOf(piece) === state.playerSide) {
      selectPiece(row, col);
      return;
    }
    state.selected = null;
    state.legal = [];
    syncScene();
    return;
  }
  if (piece && R.sideOf(piece) === state.playerSide) {
    selectPiece(row, col);
  }
}

function makePlayerMove(from, to) {
  const piece = state.board[from.row][from.col];
  if (!piece || R.sideOf(piece) !== state.playerSide) return;
  const candidate = state.legal.find(
    (move) => move.to.row === to.row && move.to.col === to.col
  );
  if (!candidate) return;

  clearActiveHint();
  const captured = state.board[to.row][to.col];
  const fenBefore = currentFen();
  const evalBeforeCp = state.evalCp;
  const evalBeforeMate = state.mate;
  const applied = R.applyMove(state.board, candidate);
  state.board = applied.board;
  const aiSide = R.opposite(state.playerSide);
  state.turn = aiSide;

  const playerEntry = {
    from: { row: from.row, col: from.col },
    to: { row: to.row, col: to.col },
    piece,
    captured,
    side: state.playerSide,
    fenBefore,
    fenAfter: null,
    evalBeforeCp,
    evalBeforeMate,
    evalAfterCp: state.evalCp,
    evalAfterMate: state.mate,
  };
  state.history.push(playerEntry);
  playerEntry.fenAfter = currentFen();
  state.selected = null;
  state.legal = [];
  state.lastMove = { from: { row: from.row, col: from.col }, to: { row: to.row, col: to.col } };
  state.engineError = false;

  const epoch = state.epoch;
  const status = R.getGameStatus(state.board, aiSide);
  state.inCheck = status.inCheck;
  scheduleLandingAudio(epoch, Boolean(captured), status.inCheck);

  const moveAnimOpt = {
    move: { from: playerEntry.from, to: playerEntry.to, captured },
  };

  if (status.over) {
    renderAll(moveAnimOpt);
    finishGame(status.winner, status.reason);
    return;
  }

  state.thinking = true;
  renderAll(moveAnimOpt);
  window.setTimeout(() => {
    if (epoch !== state.epoch || state.gameOver || state.turn !== aiSide) return;
    requestAiMove();
  }, 300);
}

function applyEngineMove(aiSide, data) {
  const aiMove = R.uciToMove(data.bestmove);
  if (!aiMove) throw new Error(`无效着法：${data.bestmove}`);
  if (state.turn !== aiSide) throw new Error("着法已过期");

  const legal = R.legalMovesFrom(state.board, aiMove.from.row, aiMove.from.col);
  const chosen = legal.find(
    (move) => move.to.row === aiMove.to.row && move.to.col === aiMove.to.col
  );
  if (!chosen) throw new Error("着法未通过规则校验");

  const piece = state.board[aiMove.from.row][aiMove.from.col];
  if (!piece || R.sideOf(piece) !== aiSide) {
    throw new Error("起点棋子不匹配");
  }
  const captured = state.board[aiMove.to.row][aiMove.to.col];
  const fenBefore = currentFen();
  const applied = R.applyMove(state.board, chosen);
  state.board = applied.board;
  state.turn = R.opposite(aiSide);

  const nextEvalCp = Number.isFinite(data.score_cp) ? data.score_cp : null;
  const nextMate = Number.isFinite(data.mate) ? data.mate : null;
  const entry = {
    from: { row: aiMove.from.row, col: aiMove.from.col },
    to: { row: aiMove.to.row, col: aiMove.to.col },
    piece,
    captured,
    side: aiSide,
    fenBefore,
    fenAfter: null,
    evalBeforeCp: state.evalCp,
    evalBeforeMate: state.mate,
    evalAfterCp: nextEvalCp,
    evalAfterMate: nextMate,
  };
  state.history.push(entry);
  entry.fenAfter = currentFen();
  state.evalCp = nextEvalCp;
  state.mate = nextMate;
  state.thinking = false;
  state.selected = null;
  state.legal = [];
  state.lastMove = {
    from: { row: aiMove.from.row, col: aiMove.from.col },
    to: { row: aiMove.to.row, col: aiMove.to.col },
  };

  const status = R.getGameStatus(state.board, state.turn);
  state.inCheck = status.inCheck;
  scheduleLandingAudio(state.epoch, Boolean(captured), status.inCheck);
  renderAll({ move: { from: entry.from, to: entry.to, captured } });

  if (status.over) finishGame(status.winner, status.reason);
  return status;
}

async function requestAiMove() {
  const epoch = state.epoch;
  const aiSide = R.opposite(state.playerSide);
  const fen = currentFen();
  const tier = DIFFICULTY[state.difficulty] || DIFFICULTY.master;
  if (state.gameOver || state.turn !== aiSide) return;

  state.thinking = true;
  state.engineError = false;
  updatePanel();

  if (aiAbortController) aiAbortController.abort();
  aiAbortController = new AbortController();
  const controller = aiAbortController;
  const timer = window.setTimeout(() => controller.abort(), 25000);

  try {
    const data = await requestEngineSearch(
      fen,
      { movetime: tier.movetime, depth: tier.depth },
      controller.signal
    );
    if (epoch !== state.epoch || state.gameOver || state.turn !== aiSide) return;

    const status = applyEngineMove(aiSide, data);
    if (!status.over && status.inCheck) showToast("将军！请应将。");
  } catch (error) {
    if (epoch !== state.epoch || error.name === "AbortError") return;
    state.thinking = false;
    state.engineError = true;
    renderAll();
    showToast("推演超时或中断，请悔棋后重试。", true);
  } finally {
    window.clearTimeout(timer);
    if (aiAbortController === controller) aiAbortController = null;
  }
}

async function requestMasterHint() {
  if (!canRequestHint()) {
    if (!state.engineLoading && !state.thinking && !state.hintThinking && !state.gameOver && state.hintsLeft <= 0) {
      showToast("本局大师指点次数已用完。");
    }
    return;
  }

  const epoch = state.epoch;
  const fen = currentFen();
  state.hintsLeft -= 1;
  state.hintThinking = true;
  clearActiveHint();
  updatePanel();

  if (hintAbortController) hintAbortController.abort();
  hintAbortController = new AbortController();
  const controller = hintAbortController;
  const timer = window.setTimeout(() => controller.abort(), 15000);

  try {
    const data = await requestEngineSearch(fen, { movetime: HINT_MOVETIME_MS }, controller.signal);
    if (epoch !== state.epoch || state.gameOver || state.turn !== state.playerSide) return;

    const hintMove = R.uciToMove(data.bestmove);
    if (!hintMove) throw new Error("未找到推荐着法");
    const legal = R.legalMovesFrom(state.board, hintMove.from.row, hintMove.from.col);
    const chosen = legal.find(
      (candidate) => candidate.to.row === hintMove.to.row && candidate.to.col === hintMove.to.col
    );
    if (!chosen) throw new Error("推荐着法不合法");

    state.hintThinking = false;
    state.activeHint = { from: chosen.from, to: chosen.to };
    if (scene3d) scene3d.showMasterHint(chosen.from, chosen.to);
    updatePanel();
    showToast("大师已指点，请参考金色弧线落子。");
  } catch (error) {
    if (epoch !== state.epoch || error.name === "AbortError") return;
    state.hintThinking = false;
    updatePanel();
    showToast("大师推演受阻，请稍后再试。", true);
  } finally {
    window.clearTimeout(timer);
    if (hintAbortController === controller) hintAbortController = null;
  }
}

function finishGame(winner, reason) {
  state.gameOver = true;
  state.thinking = false;
  state.hintThinking = false;
  clearActiveHint();

  const rounds = state.history.filter((entry) => entry.side === state.playerSide).length;
  const difficulty = DIFFICULTY[state.difficulty].label;
  const playerWon = winner === state.playerSide;

  let title;
  let subtitle;
  let kicker;
  let seal;

  if (playerWon) {
    kicker = "你胜";
    seal = "胜";
    if (reason === "stalemate") {
      title = "困毙";
      subtitle = "对手无子可动，精彩收官。";
    } else {
      title = "绝杀";
      subtitle = "妙手绝杀，大获全胜。";
    }
  } else {
    kicker = "对手胜";
    seal = "负";
    if (reason === "stalemate") {
      title = "困毙";
      subtitle = "我方无子可动，再接再厉。";
    } else {
      title = "败局";
      subtitle = "棋差一着，复盘再战。";
    }
  }

  state.mate = winner === RED ? 1 : -1;
  state.evalCp = null;
  state.result = { winner, reason, title, subtitle, kicker, seal, rounds, difficulty };
  renderAll();
  presentResultCard();
}

function presentResultCard() {
  const epoch = state.epoch;
  window.setTimeout(() => {
    if (!state.gameOver || state.epoch !== epoch || !state.result) return;
    dom.resultSeal.textContent = state.result.seal;
    dom.resultKicker.textContent = state.result.kicker;
    dom.resultTitle.textContent = state.result.title;
    dom.resultSubtitle.textContent = state.result.subtitle;
    dom.resultDifficulty.textContent = state.result.difficulty;
    dom.resultRounds.textContent = `${state.result.rounds} 回合`;
    dom.resultOverlay.hidden = false;
    dom.resultRestart.focus();
  }, 360);
}

function undoMove() {
  if (state.thinking || state.hintThinking) {
    showToast("正在推演中，请稍候。");
    return;
  }
  const hasPlayerMove = state.history.some((entry) => entry.side === state.playerSide);
  if (!hasPlayerMove) {
    showToast(state.playerSide === BLACK ? "尚未轮到你落子。" : "已经是开局局面。");
    return;
  }

  state.epoch += 1;
  clearActiveHint();
  let removed = 0;
  const aiSide = R.opposite(state.playerSide);
  const last = state.history[state.history.length - 1];
  if (last.side === aiSide) {
    state.history.pop();
    removed += 1;
  }
  if (state.history.length && state.history[state.history.length - 1].side === state.playerSide) {
    state.history.pop();
    removed += 1;
  }

  const previous = state.history[state.history.length - 1] || null;
  const restored = R.parseFen(previous ? previous.fenAfter : INITIAL_FEN);
  state.board = restored.board;
  state.turn = restored.turn;
  state.selected = null;
  state.legal = [];
  state.lastMove = previous ? { from: previous.from, to: previous.to } : null;
  state.thinking = false;
  state.hintThinking = false;
  state.gameOver = false;
  state.result = null;
  state.engineError = false;
  state.inCheck = R.isKingInCheck(state.board, state.turn);
  state.evalCp = previous ? previous.evalAfterCp ?? null : null;
  state.mate = previous ? previous.evalAfterMate ?? null : null;
  dom.resultOverlay.hidden = true;

  renderAll({ instant: true });
  if (removed) showToast("已撤回上一回合。");
}

function showToast(message, isError = false) {
  window.clearTimeout(toastTimer);
  dom.toast.textContent = message;
  dom.toast.classList.toggle("error", isError);
  dom.toast.classList.add("show");
  toastTimer = window.setTimeout(() => {
    dom.toast.classList.remove("show");
  }, 2600);
}

async function loadEngineStatus() {
  state.engineLoading = true;
  state.engineLoadPercent = 0;
  updateStatus();
  try {
    await ensureEngineWorker();
    state.engineLoading = false;
    state.engineLoadPercent = 100;
    updatePanel();
    if (state.playerSide === BLACK && state.history.length === 0 && !state.gameOver && !state.thinking) {
      state.thinking = true;
      updatePanel();
      requestAiMove();
    }
  } catch (error) {
    state.engineLoading = false;
    state.engineError = true;
    updateStatus();
    showToast(`棋局资源加载失败：${error.message}`, true);
  }
}

function bindEvents() {
  dom.difficultySwitch.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-difficulty]");
    if (button) setDifficulty(button.dataset.difficulty);
  });
  dom.sideSwitch.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-side]");
    if (button) setPlayerSide(button.dataset.side === "w" ? RED : BLACK);
  });
  dom.muteButton.addEventListener("click", toggleMute);
  dom.drawerMuteButton.addEventListener("click", toggleMute);
  dom.settingsButton.addEventListener("click", () => setSettingsOpen(!state.settingsOpen));
  dom.closeSettingsButton.addEventListener("click", () => setSettingsOpen(false));
  dom.settingsBackdrop.addEventListener("click", () => setSettingsOpen(false));
  dom.hintButton.addEventListener("click", requestMasterHint);
  dom.viewButton.addEventListener("click", toggleViewMode);
  dom.lockViewButton.addEventListener("click", toggleCameraLock);
  dom.undoButton.addEventListener("click", undoMove);
  dom.restartButton.addEventListener("click", () => resetGame(true));
  dom.resultRestart.addEventListener("click", () => resetGame(true));

  document.addEventListener("keydown", (event) => {
    const tag = event.target && event.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "escape" && state.settingsOpen) {
      setSettingsOpen(false);
    } else if (key === "h") {
      event.preventDefault();
      requestMasterHint();
    } else if (key === "v") {
      event.preventDefault();
      toggleViewMode();
    } else if (key === "l") {
      event.preventDefault();
      toggleCameraLock();
    } else if (key === "m") {
      event.preventDefault();
      toggleMute();
    } else if (key === "z") {
      event.preventDefault();
      undoMove();
    } else if (key === "r") {
      event.preventDefault();
      resetGame(true);
    }
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
