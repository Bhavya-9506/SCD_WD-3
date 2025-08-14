// Tic Tac Toe main script
// Features:
// - Human vs Human / Human vs Computer
// - Easy / Medium / Hard (level-up after human wins when playing vs CPU)
// - Board sizes 3x3,4x4,5x5
// - Auto-reset to next round after short delay
// - Undo, Reset Board, Full Reset (scores cleared)

(() => {
  // DOM
  const boardEl = document.getElementById('board');
  const statusEl = document.getElementById('status');
  const scoreXEl = document.getElementById('scoreX');
  const scoreOEl = document.getElementById('scoreO');
  const scoreDEl = document.getElementById('scoreD');

  const modeHumanBtn = document.getElementById('modeHuman');
  const modeCPUBtn = document.getElementById('modeCPU');
  const diffBtns = Array.from(document.querySelectorAll('.btn.diff'));
  const boardSizeSelect = document.getElementById('boardSize');
  const undoBtn = document.getElementById('undoBtn');
  const resetBoardBtn = document.getElementById('resetBoardBtn');
  const fullResetBtn = document.getElementById('fullResetBtn');

  // State
  let boardSize = parseInt(boardSizeSelect.value, 10) || 3;
  let cells = []; // length = boardSize*boardSize
  let xIsNext = true; // X always starts
  let mode = 'human'; // 'human' | 'cpu'
  let difficulty = 'hard'; // 'easy' | 'medium' | 'hard'
  let scores = { X: 0, O: 0, D: 0 };
  let history = []; // for undo: push {cells, xIsNext}
  let winningLines = []; // computed lines for current size
  let autoResetTimer = null;

  // Level-up tracking (for CPU mode): start at selected difficulty as base; after EACH human win increase
  // We'll store a numeric level internally: 1 easy, 2 medium, 3 hard
  const diffMap = { easy: 1, medium: 2, hard: 3 };
  let baseDifficultyLevel = diffMap[difficulty];
  let dynamicDifficultyLevel = baseDifficultyLevel; // will increase on human wins

  // UI init
  function init() {
    // wire buttons
    modeHumanBtn.addEventListener('click', () => setMode('human'));
    modeCPUBtn.addEventListener('click', () => setMode('cpu'));

    diffBtns.forEach(btn => btn.addEventListener('click', () => {
      diffBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      difficulty = btn.dataset.diff;
      baseDifficultyLevel = diffMap[difficulty];
      dynamicDifficultyLevel = baseDifficultyLevel; // reset dynamic level when user manually toggles difficulty
    }));

    boardSizeSelect.addEventListener('change', () => {
      boardSize = parseInt(boardSizeSelect.value, 10);
      startNewRound(true);
    });

    undoBtn.addEventListener('click', undo);
    resetBoardBtn.addEventListener('click', () => startNewRound(true));
    fullResetBtn.addEventListener('click', fullReset);

    setMode(mode); // apply default
    setDifficultyButtons(); // make buttons reflect default
    startNewRound(true);
  }

  function setMode(m) {
    mode = m;
    if (mode === 'human') {
      modeHumanBtn.classList.add('active');
      modeCPUBtn.classList.remove('active');
    } else {
      modeCPUBtn.classList.add('active');
      modeHumanBtn.classList.remove('active');
    }
    // reset dynamic difficulty to base
    dynamicDifficultyLevel = baseDifficultyLevel;
    startNewRound(true);
  }

  function setDifficultyButtons() {
    diffBtns.forEach(b => b.classList.remove('active'));
    for (const b of diffBtns) if (b.dataset.diff === difficulty) b.classList.add('active');
  }

  // build winning lines for NxN (rows, cols, two diagonals)
  function buildWinningLines(n) {
    const lines = [];
    // rows
    for (let r = 0; r < n; r++) {
      const row = [];
      for (let c = 0; c < n; c++) row.push(r * n + c);
      lines.push(row);
    }
    // cols
    for (let c = 0; c < n; c++) {
      const col = [];
      for (let r = 0; r < n; r++) col.push(r * n + c);
      lines.push(col);
    }
    // diag TL-BR
    const diag1 = [];
    for (let i = 0; i < n; i++) diag1.push(i * n + i);
    lines.push(diag1);
    // diag TR-BL
    const diag2 = [];
    for (let i = 0; i < n; i++) diag2.push(i * n + (n - 1 - i));
    lines.push(diag2);
    return lines;
  }

  // create board DOM and internal state
  function renderBoard() {
    // compute cell size to keep board visually similar width across sizes
    // target total width ≈ 550px on desktop (including gaps). We'll compute cell size with gap 12px (CSS)
    const maxBoardPixel = 560; // approx
    const gap = 12; // same as CSS .board gap
    const totalGaps = gap * (boardSize - 1);
    const cellSize = Math.floor((Math.min(maxBoardPixel, window.innerWidth - 120) - totalGaps) / boardSize);
    // apply grid template and cell size
    boardEl.style.gridTemplateColumns = `repeat(${boardSize}, ${cellSize}px)`;
    // clear
    boardEl.innerHTML = '';
    // create DOM cells
    for (let i = 0; i < cells.length; i++) {
      const div = document.createElement('div');
      div.className = 'cell' + (cells[i] ? ' taken' : '');
      div.style.width = `${cellSize}px`;
      div.style.height = `${cellSize}px`;
      div.dataset.index = i;
      div.textContent = cells[i] || '';
      div.addEventListener('click', () => onCellClick(i));
      boardEl.appendChild(div);
    }
  }

  // utilities
  function clone(arr) { return arr.slice(); }

  function pushHistory() {
    history.push({ cells: clone(cells), xIsNext });
    if (history.length > 50) history.shift(); // limit
  }

  function undo() {
    if (!history.length) return;
    const last = history.pop();
    cells = clone(last.cells);
    xIsNext = last.xIsNext;
    clearAutoReset();
    updateUI();
  }

  function clearAutoReset() {
    if (autoResetTimer) { clearTimeout(autoResetTimer); autoResetTimer = null; }
  }

  // main click handler
  function onCellClick(index) {
    if (cells[index] || checkWinner(cells) || isFull(cells)) return; // ignore if taken or game finished
    if (mode === 'cpu' && !xIsNext) return; // if CPU turn, block clicks

    pushHistory();
    cells[index] = xIsNext ? 'X' : 'O';
    xIsNext = !xIsNext;
    updateAfterMove();
  }

  function updateAfterMove() {
    updateUI();
    const result = checkWinner(cells);
    if (result) return handleRoundEnd(result.winner, result.line);
    if (isFull(cells)) return handleRoundEnd(null, null); // draw

    // If CPU mode and it's CPU's turn, schedule CPU move
    if (mode === 'cpu' && !xIsNext) {
      // small delay so UX feels natural
      setTimeout(() => {
        pushHistory();
        const moveIndex = chooseCPUMove();
        if (typeof moveIndex === 'number') {
          cells[moveIndex] = 'O';
          xIsNext = true;
          updateAfterMove();
        } else {
          // fallback random
          const avail = availableMoves(cells);
          if (avail.length) {
            cells[avail[Math.floor(Math.random() * avail.length)]] = 'O';
            xIsNext = true;
            updateAfterMove();
          }
        }
      }, 420);
    }
  }

  // round end handling: winner = 'X'|'O' or null (draw)
  function handleRoundEnd(winner, line) {
    // show winning highlight if winner exists
    if (line && line.length) highlightLine(line);
    // update scores
    if (winner === 'X') scores.X++;
    else if (winner === 'O') scores.O++;
    else scores.D++;

    updateScoresUI();

    // in cpu mode, if human (X) wins, level up the AI (increase dynamicDifficultyLevel)
    if (mode === 'cpu' && winner === 'X') {
      dynamicDifficultyLevel = Math.min(3, dynamicDifficultyLevel + 1); // cap at 3
    }

    // show status
    if (winner) statusEl.textContent = `Winner: ${winner}`;
    else statusEl.textContent = 'Draw';

    // auto-reset after a short delay (let highlight be visible)
    clearAutoReset();
    autoResetTimer = setTimeout(() => {
      startNewRound(false); // continue rounds (don't clear scores)
    }, 1400);
  }

  function highlightLine(line) {
    // apply .win class to DOM cells corresponding to line
    const nodes = boardEl.querySelectorAll('.cell');
    for (const idx of line) {
      const n = nodes[idx];
      if (n) n.classList.add('win');
    }
  }

  function updateUI() {
    renderBoard();
    const winner = checkWinner(cells);
    if (winner) {
      statusEl.textContent = `Winner: ${winner.winner}`;
    } else if (isFull(cells)) {
      statusEl.textContent = 'Draw';
    } else {
      statusEl.textContent = `Turn: ${xIsNext ? 'X' : 'O'}${mode==='cpu' && !xIsNext ? ' (computer)' : ''}`;
    }
  }

  function updateScoresUI() {
    scoreXEl.textContent = scores.X;
    scoreOEl.textContent = scores.O;
    scoreDEl.textContent = scores.D;
  }

  function startNewRound(clearScores = false) {
    clearAutoReset();
    if (clearScores) { scores = { X:0, O:0, D:0 }; updateScoresUI(); }
    // new board
    cells = Array(boardSize * boardSize).fill(null);
    xIsNext = true;
    history = [];
    winningLines = buildWinningLines(boardSize);
    // reset dynamic difficulty to base when full reset or when selecting new board or mode change
    dynamicDifficultyLevel = baseDifficultyLevel;
    updateUI();
  }

  function fullReset() {
    startNewRound(true);
  }

  // board helpers
  function isFull(arr) { return arr.every(c => c); }
  function availableMoves(arr) { return arr.map((v,i)=>v?null:i).filter(v=>v!==null); }

  // check winner for current board: returns {winner:'X'|'O', line:[indices]} or null
  function checkWinner(arr) {
    // check lines
    for (const line of winningLines) {
      const first = arr[line[0]];
      if (!first) continue;
      let ok = true;
      for (const idx of line) {
        if (arr[idx] !== first) { ok = false; break; }
      }
      if (ok) return { winner: first, line };
    }
    return null;
  }

  // CPU move chooser
  function chooseCPUMove() {
    const level = dynamicDifficultyLevel; // 1 easy, 2 medium, 3 hard
    const avail = availableMoves(cells);
    if (!avail.length) return null;

    // Easy: random
    if (level === 1) {
      return avail[Math.floor(Math.random() * avail.length)];
    }

    // Medium: try win, block, take center/corner, else random
    if (level === 2) {
      // try winning move
      for (const i of avail) {
        const copy = clone(cells);
        copy[i] = 'O';
        if (checkWinner(copy)?.winner === 'O') return i;
      }
      // block X
      for (const i of avail) {
        const copy = clone(cells);
        copy[i] = 'X';
        if (checkWinner(copy)?.winner === 'X') return i;
      }
      // take center if available
      const centerIndex = Math.floor(cells.length / 2);
      if (cells[centerIndex] === null) return centerIndex;
      // take any corner (for NxN, corners are indices: 0, n-1, n*(n-1), n*n-1)
      const corners = [0, boardSize-1, boardSize*(boardSize-1), boardSize*boardSize-1].filter(i=>avail.includes(i));
      if (corners.length) return corners[Math.floor(Math.random()*corners.length)];
      // else random
      return avail[Math.floor(Math.random() * avail.length)];
    }

    // Hard: minimax (only for small boards 3x3). For larger boards minimax is too slow; fallback to medium heuristics.
    if (level === 3) {
      if (boardSize <= 3) {
        const best = minimax(cells, 'O', 'X');
        return typeof best.index === 'number' ? best.index : (avail[Math.floor(Math.random() * avail.length)]);
      } else {
        // for 4x4/5x5: use stronger heuristics: try win/block, forks (basic), center, else random
        // try winning move
        for (const i of avail) {
          const copy = clone(cells); copy[i] = 'O';
          if (checkWinner(copy)?.winner === 'O') return i;
        }
        // block
        for (const i of avail) {
          const copy = clone(cells); copy[i] = 'X';
          if (checkWinner(copy)?.winner === 'X') return i;
        }
        // try to create two-in-a-row (fork) heuristic: pick move that creates most lines with 'O' marks
        let bestScore = -1, bestMove = null;
        for (const i of avail) {
          const copy = clone(cells); copy[i] = 'O';
          let score = 0;
          for (const ln of winningLines) {
            const hasO = ln.some(idx => copy[idx] === 'O');
            const hasX = ln.some(idx => copy[idx] === 'X');
            if (hasO && !hasX) score++;
          }
          if (score > bestScore) { bestScore = score; bestMove = i; }
        }
        if (bestMove !== null) return bestMove;
        // center/corners preference
        const centerIndex = Math.floor(cells.length/2);
        if (cells[centerIndex] === null) return centerIndex;
        const corners = [0, boardSize-1, boardSize*(boardSize-1), boardSize*boardSize-1].filter(i=>avail.includes(i));
        if (corners.length) return corners[Math.floor(Math.random()*corners.length)];
        return avail[Math.floor(Math.random()*avail.length)];
      }
    }
    // fallback
    return avail[Math.floor(Math.random()*avail.length)];
  }

  // Minimax for 3x3 only (standard)
  function minimax(sr, player, opponent) {
    // sr: array of cells (may contain null)
    const avail = availableMoves(sr);
    if (checkWinner(sr)?.winner === opponent) return { score: -10 };
    if (checkWinner(sr)?.winner === player) return { score: 10 };
    if (!avail.length) return { score: 0 };

    const moves = [];
    for (const idx of avail) {
      const move = { index: idx };
      sr[idx] = player;
      const result = minimax(sr, opponent, player);
      move.score = result.score;
      sr[idx] = null;
      moves.push(move);
    }

    let best;
    if (player === 'O') {
      let bestScore = -Infinity;
      for (const m of moves) if (m.score > bestScore) { bestScore = m.score; best = m; }
    } else {
      let bestScore = Infinity;
      for (const m of moves) if (m.score < bestScore) { bestScore = m.score; best = m; }
    }
    return best;
  }

  // start
  init();

  // expose startNewRound for immediate manual start when needed
  window.__tic = { startNewRound };
})();                       