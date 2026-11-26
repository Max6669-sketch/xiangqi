"use strict";

var NNUE_PARTS = [
  "pikafish.nnue.part0",
  "pikafish.nnue.part1",
  "pikafish.nnue.part2",
];
var NNUE_CACHE_NAME = "pikafish-nnue-cache-v1";
var NNUE_CACHE_KEY = "pikafish-master-50308806.nnue";

var wasmModule = null;
var initPromise = null;
var searchQueue = [];
var isSearching = false;
var currentSearch = null;

function postProgress(loadedBytes, totalBytes) {
  var percent = totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : 0;
  self.postMessage({
    type: "PROGRESS",
    loadedBytes: loadedBytes,
    totalBytes: totalBytes,
    percent: percent,
  });
}

async function fetchPartWithProgress(url, onChunk) {
  var response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch " + url + " (HTTP " + response.status + ")");
  }
  var contentLength = parseInt(response.headers.get("Content-Length") || "0", 10) || 0;
  if (!response.body || typeof response.body.getReader !== "function") {
    var buf = new Uint8Array(await response.arrayBuffer());
    onChunk(buf.byteLength, contentLength || buf.byteLength);
    return buf;
  }
  var reader = response.body.getReader();
  var chunks = [];
  var received = 0;
  while (true) {
    var step = await reader.read();
    if (step.done) break;
    chunks.push(step.value);
    received += step.value.byteLength;
    onChunk(step.value.byteLength, contentLength);
  }
  var merged = new Uint8Array(received);
  var offset = 0;
  for (var i = 0; i < chunks.length; i += 1) {
    merged.set(chunks[i], offset);
    offset += chunks[i].byteLength;
  }
  return merged;
}

async function loadNnueBytes() {
  if (typeof caches !== "undefined") {
    try {
      var cache = await caches.open(NNUE_CACHE_NAME);
      var cached = await cache.match(NNUE_CACHE_KEY);
      if (cached) {
        var cachedBuf = new Uint8Array(await cached.arrayBuffer());
        if (cachedBuf.byteLength > 1000000) {
          postProgress(cachedBuf.byteLength, cachedBuf.byteLength);
          return cachedBuf;
        }
      }
    } catch (_) {
      // Ignore Cache Storage failures (e.g. private browsing / quota).
    }
  }

  var knownTotal = 50308806;
  var loadedTotal = 0;
  var partBuffers = new Array(NNUE_PARTS.length);

  for (var i = 0; i < NNUE_PARTS.length; i += 1) {
    partBuffers[i] = await fetchPartWithProgress(NNUE_PARTS[i], function (delta) {
      loadedTotal += delta;
      postProgress(loadedTotal, knownTotal);
    });
  }

  var totalLength = 0;
  for (var j = 0; j < partBuffers.length; j += 1) {
    totalLength += partBuffers[j].byteLength;
  }
  var merged = new Uint8Array(totalLength);
  var offset = 0;
  for (var k = 0; k < partBuffers.length; k += 1) {
    merged.set(partBuffers[k], offset);
    offset += partBuffers[k].byteLength;
  }

  if (typeof caches !== "undefined") {
    try {
      var cacheWrite = await caches.open(NNUE_CACHE_NAME);
      await cacheWrite.put(
        NNUE_CACHE_KEY,
        new Response(merged, {
          headers: { "Content-Type": "application/octet-stream" },
        })
      );
    } catch (_) {
      // Ignore Cache Storage write errors.
    }
  }

  return merged;
}

function parseUciInfo(line) {
  var tokens = line.trim().split(/\s+/);
  var info = {};
  for (var i = 1; i < tokens.length; i += 1) {
    var key = tokens[i];
    if (key === "depth" && i + 1 < tokens.length) {
      info.depth = parseInt(tokens[i + 1], 10);
      i += 1;
    } else if (key === "nodes" && i + 1 < tokens.length) {
      info.nodes = parseInt(tokens[i + 1], 10);
      i += 1;
    } else if (key === "nps" && i + 1 < tokens.length) {
      info.nps = parseInt(tokens[i + 1], 10);
      i += 1;
    } else if (key === "time" && i + 1 < tokens.length) {
      info.time = parseInt(tokens[i + 1], 10);
      i += 1;
    } else if (key === "score" && i + 2 < tokens.length) {
      var kind = tokens[i + 1];
      var val = parseInt(tokens[i + 2], 10);
      if (kind === "cp" && Number.isFinite(val)) {
        info.scoreCp = val;
        info.mate = null;
      } else if (kind === "mate" && Number.isFinite(val)) {
        info.mate = val;
        info.scoreCp = null;
      }
      i += 2;
    }
  }
  return info;
}

function handleStdoutLine(line) {
  if (!currentSearch) return;
  var trimmed = String(line || "").trim();
  if (!trimmed) return;

  if (trimmed.indexOf("info ") === 0) {
    if (trimmed.indexOf("info string ") === 0) return;
    var info = parseUciInfo(trimmed);
    if (Number.isFinite(info.depth)) {
      currentSearch.depth = Math.max(currentSearch.depth || 0, info.depth);
    }
    if (info.scoreCp !== undefined) {
      currentSearch.scoreCp = info.scoreCp;
      currentSearch.mate = null;
    } else if (info.mate !== undefined) {
      currentSearch.mate = info.mate;
      currentSearch.scoreCp = null;
    }
    if (Number.isFinite(info.nodes)) currentSearch.nodes = info.nodes;
    if (Number.isFinite(info.nps)) currentSearch.nps = info.nps;
    if (Number.isFinite(info.time)) currentSearch.time = info.time;
    return;
  }

  if (trimmed.indexOf("bestmove ") === 0) {
    var parts = trimmed.split(/\s+/);
    currentSearch.bestmove = parts[1] || "";
    if (parts[2] === "ponder" && parts[3]) {
      currentSearch.ponder = parts[3];
    }
  }
}

function sendUci(mod, cmd) {
  mod.ccall("pikafish_command", null, ["string"], [cmd]);
}

function ensureEngine() {
  if (initPromise) return initPromise;
  initPromise = (async function () {
    importScripts("pikafish.js");
    if (typeof Pikafish !== "function") {
      throw new Error("Pikafish WASM loader is not available");
    }

    var nnuePromise = loadNnueBytes();
    var modPromise = Pikafish({
      locateFile: function (path) {
        return path;
      },
      print: function (text) {
        if (text) handleStdoutLine(text);
      },
      printErr: function (text) {
        if (text) console.warn("[Pikafish WASM]", text);
      },
    });

    var results = await Promise.all([nnuePromise, modPromise]);
    var nnueBytes = results[0];
    var mod = results[1];

    mod.FS.writeFile("/pikafish.nnue", nnueBytes);
    mod.ccall("pikafish_initialize", null, [], []);
    sendUci(mod, "uci");
    sendUci(mod, "setoption name EvalFile value /pikafish.nnue");
    sendUci(mod, "setoption name Hash value 32");
    sendUci(mod, "isready");

    wasmModule = mod;
    self.postMessage({ type: "READY", engineId: "Pikafish NNUE" });
    return mod;
  })();

  initPromise.catch(function () {
    initPromise = null;
  });
  return initPromise;
}

function runNextSearch() {
  if (isSearching || searchQueue.length === 0) return;
  var job = searchQueue.shift();
  isSearching = true;

  ensureEngine()
    .then(function (mod) {
      var sideToMove = (job.fen.trim().split(/\s+/)[1] || "w").toLowerCase();
      var goCmd = Number.isFinite(job.depth)
        ? "go depth " + Math.max(1, Math.min(20, job.depth))
        : "go movetime " + Math.max(50, Math.min(10000, job.movetime || 600));
      var started = Date.now();

      currentSearch = {
        depth: 0,
        scoreCp: null,
        mate: null,
        nodes: 0,
        nps: 0,
        time: 0,
        bestmove: "",
        ponder: null,
      };

      sendUci(mod, "position fen " + job.fen);
      sendUci(mod, goCmd);

      var elapsedMs = Date.now() - started;
      var result = currentSearch;
      currentSearch = null;

      if (!result.bestmove || result.bestmove === "(none)" || result.bestmove === "nobestmove") {
        throw new Error("Engine returned no legal move");
      }

      var rawCp = Number.isFinite(result.scoreCp) ? result.scoreCp : null;
      var rawMate = Number.isFinite(result.mate) ? result.mate : null;
      var scoreCp = rawCp === null ? null : (sideToMove === "b" ? -rawCp : rawCp);
      var mate = rawMate === null ? null : (sideToMove === "b" ? -rawMate : rawMate);

      self.postMessage({
        type: "RESULT",
        requestId: job.requestId,
        data: {
          bestmove: result.bestmove,
          ponder: result.ponder,
          score_cp: scoreCp,
          mate: mate,
          depth: result.depth,
          nodes: result.nodes,
          nps: result.nps,
          elapsed_ms: elapsedMs,
          side_to_move: sideToMove,
          source: "pikafish-wasm",
        },
      });
    })
    .catch(function (err) {
      currentSearch = null;
      self.postMessage({
        type: "ERROR",
        requestId: job.requestId,
        error: err && err.message ? err.message : String(err),
      });
    })
    .finally(function () {
      isSearching = false;
      runNextSearch();
    });
}

self.onmessage = function (event) {
  var msg = event.data || {};
  if (msg.type === "INIT") {
    ensureEngine().catch(function (err) {
      self.postMessage({
        type: "ERROR",
        error: err && err.message ? err.message : String(err),
      });
    });
    return;
  }
  if (msg.type === "SEARCH") {
    searchQueue.push({
      requestId: msg.requestId,
      fen: msg.fen,
      movetime: msg.movetime,
      depth: msg.depth,
    });
    runNextSearch();
  }
};
