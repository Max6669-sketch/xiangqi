(function (global) {
  "use strict";

  const FILES = "abcdefghi";
  const RED = "w";
  const BLACK = "b";
  const INITIAL_FEN = "rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1";
  const PIECE_TYPES = "kabnrcp";
  const ORTHOGONAL = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const DIAGONAL = [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  const HORSE_MOVES = [
    [-2, -1],
    [-2, 1],
    [2, -1],
    [2, 1],
    [-1, -2],
    [1, -2],
    [-1, 2],
    [1, 2],
  ];

  function inside(row, col) {
    return row >= 0 && row < 10 && col >= 0 && col < 9;
  }

  function pieceAt(board, row, col) {
    return inside(row, col) ? board[row][col] : null;
  }

  function sideOf(piece) {
    if (!piece) return null;
    return piece === piece.toUpperCase() ? RED : BLACK;
  }

  function typeOf(piece) {
    return piece ? piece.toLowerCase() : null;
  }

  function opposite(side) {
    return side === RED ? BLACK : RED;
  }

  function cloneBoard(board) {
    return board.map((rank) => rank.slice());
  }

  function emptyBoard() {
    return Array.from({ length: 10 }, () => Array(9).fill(null));
  }

  function parseFen(fen) {
    if (typeof fen !== "string") throw new Error("FEN must be a string");
    const fields = fen.trim().split(/\s+/);
    if (fields.length < 2) throw new Error("FEN is incomplete");
    const ranks = fields[0].split("/");
    if (ranks.length !== 10) throw new Error("Xiangqi FEN must contain 10 ranks");
    const board = emptyBoard();
    ranks.forEach((rank, fenRow) => {
      let col = 0;
      for (const char of rank) {
        if (/\d/.test(char)) {
          col += Number(char);
          continue;
        }
        if (!/^[kabnrcpKABNRCP]$/.test(char) || col > 8) {
          throw new Error(`Invalid FEN rank: ${rank}`);
        }
        board[9 - fenRow][col] = char;
        col += 1;
      }
      if (col !== 9) throw new Error(`Invalid FEN rank width: ${rank}`);
    });
    if (![RED, BLACK].includes(fields[1])) {
      throw new Error("FEN side-to-move must be w or b");
    }
    return {
      board,
      turn: fields[1],
      halfmove: Number.parseInt(fields[4] || "0", 10) || 0,
      fullmove: Number.parseInt(fields[5] || "1", 10) || 1,
    };
  }

  function serializeFen(board, turn, halfmove = 0, fullmove = 1) {
    const ranks = [];
    for (let row = 9; row >= 0; row -= 1) {
      let rank = "";
      let empty = 0;
      for (let col = 0; col < 9; col += 1) {
        const piece = board[row][col];
        if (!piece) {
          empty += 1;
          continue;
        }
        if (empty) {
          rank += String(empty);
          empty = 0;
        }
        rank += piece;
      }
      if (empty) rank += String(empty);
      ranks.push(rank);
    }
    return `${ranks.join("/")} ${turn} - - ${halfmove} ${fullmove}`;
  }

  function coordToSquare(coord) {
    if (typeof coord !== "string" || !/^[a-i][0-9]$/.test(coord)) return null;
    return { col: FILES.indexOf(coord[0]), row: Number(coord[1]) };
  }

  function squareToCoord(row, col) {
    if (!inside(row, col)) return null;
    return `${FILES[col]}${row}`;
  }

  function uciToMove(uci) {
    if (typeof uci !== "string" || !/^[a-i][0-9][a-i][0-9]$/.test(uci.slice(0, 4))) {
      return null;
    }
    const from = coordToSquare(uci.slice(0, 2));
    const to = coordToSquare(uci.slice(2, 4));
    if (!from || !to) return null;
    return { from, to };
  }

  function moveToUci(move) {
    return `${squareToCoord(move.from.row, move.from.col)}${squareToCoord(move.to.row, move.to.col)}`;
  }

  function inPalace(side, row, col) {
    if (col < 3 || col > 5) return false;
    return side === RED ? row >= 0 && row <= 2 : row >= 7 && row <= 9;
  }

  function findKing(board, side) {
    const target = side === RED ? "K" : "k";
    for (let row = 0; row < 10; row += 1) {
      for (let col = 0; col < 9; col += 1) {
        if (board[row][col] === target) return { row, col };
      }
    }
    return null;
  }

  function isSquareAttacked(board, targetRow, targetCol, bySide) {
    for (const [dr, dc] of ORTHOGONAL) {
      let row = targetRow + dr;
      let col = targetCol + dc;
      let distance = 1;
      let first = null;
      while (inside(row, col)) {
        const piece = board[row][col];
        if (piece) {
          first = piece;
          break;
        }
        row += dr;
        col += dc;
        distance += 1;
      }
      if (first && sideOf(first) === bySide) {
        const type = typeOf(first);
        if (type === "r") return true;
        if (type === "k" && (distance === 1 || dc === 0)) return true;
      }
      if (first) {
        let screenRow = row + dr;
        let screenCol = col + dc;
        while (inside(screenRow, screenCol)) {
          const piece = board[screenRow][screenCol];
          if (piece) {
            if (sideOf(piece) === bySide && typeOf(piece) === "c") return true;
            break;
          }
          screenRow += dr;
          screenCol += dc;
        }
      }
    }

    for (const [dr, dc] of HORSE_MOVES) {
      const horseRow = targetRow + dr;
      const horseCol = targetCol + dc;
      if (!inside(horseRow, horseCol)) continue;
      const piece = board[horseRow][horseCol];
      if (!piece || sideOf(piece) !== bySide || typeOf(piece) !== "n") continue;
      const legRow = Math.abs(dr) === 2 ? targetRow + dr / 2 : horseRow;
      const legCol = Math.abs(dc) === 2 ? targetCol + dc / 2 : horseCol;
      if (!board[legRow][legCol]) return true;
    }

    const pawn = bySide === RED ? "P" : "p";
    if (bySide === RED) {
      if (pieceAt(board, targetRow - 1, targetCol) === pawn) return true;
      if (targetRow >= 5) {
        if (pieceAt(board, targetRow, targetCol - 1) === pawn) return true;
        if (pieceAt(board, targetRow, targetCol + 1) === pawn) return true;
      }
    } else {
      if (pieceAt(board, targetRow + 1, targetCol) === pawn) return true;
      if (targetRow <= 4) {
        if (pieceAt(board, targetRow, targetCol - 1) === pawn) return true;
        if (pieceAt(board, targetRow, targetCol + 1) === pawn) return true;
      }
    }

    for (const [dr, dc] of DIAGONAL) {
      const piece = pieceAt(board, targetRow + dr, targetCol + dc);
      if (piece && sideOf(piece) === bySide && typeOf(piece) === "a") return true;
    }

    for (const [dr, dc] of DIAGONAL) {
      const piece = pieceAt(board, targetRow + dr * 2, targetCol + dc * 2);
      if (!piece || sideOf(piece) !== bySide || typeOf(piece) !== "b") continue;
      if (!pieceAt(board, targetRow + dr, targetCol + dc)) return true;
    }
    return false;
  }

  function isKingInCheck(board, side) {
    const king = findKing(board, side);
    if (!king) return true;
    return isSquareAttacked(board, king.row, king.col, opposite(side));
  }

  function pseudoMoves(board, row, col) {
    const piece = board[row][col];
    if (!piece) return [];
    const side = sideOf(piece);
    const type = typeOf(piece);
    const moves = [];

    function addMove(toRow, toCol) {
      if (!inside(toRow, toCol)) return false;
      const target = board[toRow][toCol];
      if (target && sideOf(target) === side) return false;
      moves.push({
        from: { row, col },
        to: { row: toRow, col: toCol },
        captured: target || null,
      });
      return !target;
    }

    if (type === "k") {
      for (const [dr, dc] of ORTHOGONAL) {
        const toRow = row + dr;
        const toCol = col + dc;
        if (inPalace(side, toRow, toCol)) addMove(toRow, toCol);
      }
      return moves;
    }

    if (type === "a") {
      for (const [dr, dc] of DIAGONAL) {
        const toRow = row + dr;
        const toCol = col + dc;
        if (inPalace(side, toRow, toCol)) addMove(toRow, toCol);
      }
      return moves;
    }

    if (type === "b") {
      for (const [dr, dc] of DIAGONAL) {
        const toRow = row + dr * 2;
        const toCol = col + dc * 2;
        if (!inside(toRow, toCol)) continue;
        if (side === RED && toRow > 4) continue;
        if (side === BLACK && toRow < 5) continue;
        if (!board[row + dr][col + dc]) addMove(toRow, toCol);
      }
      return moves;
    }

    if (type === "n") {
      for (const [dr, dc] of HORSE_MOVES) {
        const toRow = row + dr;
        const toCol = col + dc;
        if (!inside(toRow, toCol)) continue;
        const legRow = Math.abs(dr) === 2 ? row + dr / 2 : row;
        const legCol = Math.abs(dc) === 2 ? col + dc / 2 : col;
        if (board[legRow][legCol]) continue;
        addMove(toRow, toCol);
      }
      return moves;
    }

    if (type === "r") {
      for (const [dr, dc] of ORTHOGONAL) {
        let toRow = row + dr;
        let toCol = col + dc;
        while (inside(toRow, toCol)) {
          const target = board[toRow][toCol];
          if (!target) {
            addMove(toRow, toCol);
          } else {
            if (sideOf(target) !== side) addMove(toRow, toCol);
            break;
          }
          toRow += dr;
          toCol += dc;
        }
      }
      return moves;
    }

    if (type === "c") {
      for (const [dr, dc] of ORTHOGONAL) {
        let toRow = row + dr;
        let toCol = col + dc;
        let screened = false;
        while (inside(toRow, toCol)) {
          const target = board[toRow][toCol];
          if (!screened) {
            if (!target) {
              addMove(toRow, toCol);
            } else {
              screened = true;
            }
          } else if (target) {
            if (sideOf(target) !== side) addMove(toRow, toCol);
            break;
          }
          toRow += dr;
          toCol += dc;
        }
      }
      return moves;
    }

    if (type === "p") {
      const forward = side === RED ? 1 : -1;
      addMove(row + forward, col);
      const crossedRiver = side === RED ? row >= 5 : row <= 4;
      if (crossedRiver) {
        addMove(row, col - 1);
        addMove(row, col + 1);
      }
    }
    return moves;
  }

  function applyMove(board, move) {
    const next = cloneBoard(board);
    const piece = next[move.from.row][move.from.col];
    const captured = next[move.to.row][move.to.col];
    next[move.to.row][move.to.col] = piece;
    next[move.from.row][move.from.col] = null;
    return { board: next, captured };
  }

  function legalMovesFrom(board, row, col) {
    const piece = board[row] && board[row][col];
    if (!piece) return [];
    const side = sideOf(piece);
    return pseudoMoves(board, row, col).filter((move) => {
      const result = applyMove(board, move);
      return !isKingInCheck(result.board, side);
    });
  }

  function hasAnyLegalMove(board, side) {
    for (let row = 0; row < 10; row += 1) {
      for (let col = 0; col < 9; col += 1) {
        const piece = board[row][col];
        if (!piece || sideOf(piece) !== side) continue;
        if (legalMovesFrom(board, row, col).length) return true;
      }
    }
    return false;
  }

  function getGameStatus(board, turn) {
    if (!findKing(board, turn)) {
      return { over: true, winner: opposite(turn), reason: "captured", inCheck: true };
    }
    const inCheck = isKingInCheck(board, turn);
    if (hasAnyLegalMove(board, turn)) {
      return { over: false, winner: null, reason: null, inCheck };
    }
    return {
      over: true,
      winner: opposite(turn),
      reason: inCheck ? "checkmate" : "stalemate",
      inCheck,
    };
  }

  const api = {
    FILES,
    RED,
    BLACK,
    INITIAL_FEN,
    PIECE_TYPES,
    inside,
    pieceAt,
    sideOf,
    typeOf,
    opposite,
    cloneBoard,
    emptyBoard,
    parseFen,
    serializeFen,
    coordToSquare,
    squareToCoord,
    uciToMove,
    moveToUci,
    inPalace,
    findKing,
    isSquareAttacked,
    isKingInCheck,
    pseudoMoves,
    applyMove,
    legalMovesFrom,
    hasAnyLegalMove,
    getGameStatus,
  };

  global.XiangqiRules = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
