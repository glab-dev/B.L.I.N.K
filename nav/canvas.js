// ==================== CANVAS VIEW ====================
// Canvas tabs management, canvas rendering, interactivity (mouse/touch),
// zoom/pan, undo/redo, and screen visibility toggles.
// Called by switchMobileView() in the navigation dispatcher.

function activateCanvasView() {
  // Show canvas view with unified toolbar (no screen tabs on canvas page)
  const canvasTabsEl = document.getElementById('canvasTabsContainer');
  const canvasContainer = document.getElementById('canvasContainer');
  if(canvasTabsEl) canvasTabsEl.style.display = 'flex';
  if(canvasContainer) canvasContainer.style.display = 'block';
  if(canvasContainer) canvasContainer.classList.remove('raster-mode');  // Hides Save/Load buttons
  // Show the full screen table (same as raster mode) and populate it
  const rasterTable = document.getElementById('rasterScreenTableContainer');
  if(rasterTable) rasterTable.style.display = 'block';
  if(typeof renderRasterScreenTable === 'function') renderRasterScreenTable();
  // Sync toolbar values from canvas options (hidden section-box)
  if(typeof syncToolbarFromCanvasOptions === 'function') syncToolbarFromCanvasOptions();
  // Init toolbar listeners once (shared with raster mode)
  if(typeof initRasterToolbarListeners === 'function' && typeof rasterToolbarInitialized !== 'undefined' && !rasterToolbarInitialized) {
    initRasterToolbarListeners();
    rasterToolbarInitialized = true;
  }
  const canvasInfo = document.getElementById('canvasInfo');
  if(canvasInfo) canvasInfo.style.display = '';
  // Populate the inline Header/Footer controls for the active canvas tab
  if(typeof renderHeaderFooterControls === 'function') renderHeaderFooterControls();
  // Explicitly call showCanvasView to draw the canvas
  if(typeof showCanvasView === 'function') {
    showCanvasView();
  }
}

// ==================== CANVAS TABS MANAGEMENT ====================
// Data structure for multiple canvases
let canvases = {};
let canvasIdCounter = 0;
let canvasOrder = []; // User's drag-reordered canvas order; empty = fall back to numeric canvas_N order
let currentCanvasId = null;

// Initialize default canvas
function initializeCanvases() {
  if(Object.keys(canvases).length === 0) {
    canvasIdCounter = 1;
    const defaultCanvasId = 'canvas_1';
    const defaultData = getDefaultCanvasData();
    // Initialize with current screen visibility
    Object.keys(screens).forEach(screenId => {
      defaultData.screenVisibility[screenId] = screens[screenId].visible !== false;
    });
    canvases[defaultCanvasId] = {
      id: defaultCanvasId,
      name: 'Canvas 1',
      data: defaultData
    };
    currentCanvasId = defaultCanvasId;
  }
  renderCanvasTabs();
}

function getDefaultCanvasData() {
  return {
    canvasSize: 'auto',
    customCanvasWidth: 3840,
    customCanvasHeight: 2160,
    screenVisibility: {}, // Per-canvas screen visibility: {screenId: true/false}
    zoom: 1.0,
    panX: 0,
    panY: 0,
    exportFilename: '',
    exportFormat: 'png',
    snapMode: true,
    arrowKeyIncrement: 10,
    showDataLines: false,
    showDataLabels: false,
    titleBlock: (typeof tbDefaultState === 'function') ? tbDefaultState() : null
  };
}

// Per-canvas data overlay toggles (independent per canvas tab). State lives in
// the current canvas's data; the button reflects it and re-renders the canvas.
function toggleCanvasDataLines() {
  if(!currentCanvasId || !canvases[currentCanvasId]) return;
  const d = canvases[currentCanvasId].data;
  d.showDataLines = !d.showDataLines;
  const btn = document.getElementById('canvasDataLinesBtn');
  if(btn) btn.classList.toggle('active', d.showDataLines);
  if(typeof showCanvasView === 'function') showCanvasView();
}

function toggleCanvasDataLabels() {
  if(!currentCanvasId || !canvases[currentCanvasId]) return;
  const d = canvases[currentCanvasId].data;
  d.showDataLabels = !d.showDataLabels;
  const btn = document.getElementById('canvasDataLabelsBtn');
  if(btn) btn.classList.toggle('active', d.showDataLabels);
  if(typeof showCanvasView === 'function') showCanvasView();
}

// Lightens a hex colour toward white by amt (0..1) — used for muted backup labels.
function lightenHexCanvas(hex, amt) {
  const n = parseInt(hex.replace('#', ''), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  r = Math.round(r + (255 - r) * amt);
  g = Math.round(g + (255 - g) * amt);
  b = Math.round(b + (255 - b) * amt);
  return '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('');
}

// Draws the data-line arrows and start labels for one screen onto the canvas,
// reusing the exact data-line ordering used by the data layout / cabling.
function drawScreenDataOverlay(ctx, screen, offsetX, offsetY, panelResX, panelResY, ph, halfRows, opts) {
  if(typeof getDataLinePanelOrdering !== 'function') return;
  const data = screen.data || {};
  if(!(data.panelsWide > 0) || ph === 0) return;
  // Half columns (V4ST-V) are extra, narrower columns beside the full ones
  const colGeo = isFreeScreen(data) ? null : screenPixelColGeo(data, {res_x: panelResX});
  const pw = colGeo ? colGeo.cols : data.panelsWide;

  const effectivePh = ph + halfRows.top + halfRows.bottom;
  const panelsPerDataLine = (screen.calculatedData && screen.calculatedData.panelsPerDataLine) || 16;
  const startDir = data.dataStartDir || 'top';

  let deletedSet = data.deletedPanels;
  if(deletedSet && !(deletedSet instanceof Set)) deletedSet = new Set(deletedSet);
  if(!deletedSet) deletedSet = new Set();

  // A drawn screen (see freeCellData) walks its own panels, each placed at its centre
  const isFree = !!data.freeCellPanel;
  const drawn = (!isFree && screen.id && screens[screen.id] && !screens[screen.id].data.split) ? drawnDataLines(screen.id) : [];
  const ordering = isFree ? freeDataLinePanelOrdering(data, getAllPanels())
    : getDataLinePanelOrdering(pw, effectivePh, panelsPerDataLine, startDir, deletedSet, data.customDataLineAssignments, undefined, gridDrawnDataPaths(data), drawn);
  // Lines drawn through several screens come last
  const pieceOf = new Map(drawn.map((piece, i) => [dataLineIndexes(ordering).slice(-drawn.length)[i], piece]));
  const sortedLines = Object.keys(ordering).map(Number).sort((a, b) => a - b);
  if(sortedLines.length === 0) return;

  const allP = getAllPanels();
  const halfPanel = allP[halfPanelTypeOf(data.panelType)];
  const halfResY = halfPanel ? halfPanel.res_y : panelResY;
  const rowGeo = cb5RowGeometry(ph, halfRows, panelResY, halfResY);
  const cX = colGeo ? (c) => offsetX + colGeo.x(c) + colGeo.w(c) / 2 : (c) => offsetX + c * panelResX + panelResX / 2;
  const cY = isFree ? (r) => offsetY + r * panelResY + panelResY / 2 : (r) => offsetY + rowGeo.y(r) + rowGeo.h(r) / 2;
  // The panel key the data port lookups know a point by
  const keyOf = (p) => {
    if(!isFree) return (p.col + (data.splitColOffset || 0)) + ',' + (p.row + (data.splitRowOffset || 0));
    const [gx, gy] = p.key.split(',').map(Number);
    return (gx + (data.splitColOffset || 0)) + ',' + (gy + (data.splitRowOffset || 0));
  };

  const flip = !!data.dataFlip;

  // Canvas-only colour scheme: each data line uses its resistor-code colour
  // (line 1 brown, 2 red, ...). The data layout keeps its own black/green/magenta.
  const palette = (typeof resistorColors !== 'undefined' && resistorColors.length) ? resistorColors : ['#000000'];
  const lineColorFor = (ln) => palette[ln % palette.length];
  // A line's label everywhere else in the app: its place along the whole screen's data
  // path. A split part looks its first panel up on the whole screen.
  const shownLineFor = (ln) => {
    const first = ordering[ln] && ordering[ln][0];
    const shown = (first && typeof dataLineLabelAtPanel === 'function' && screen.id)
      ? dataLineLabelAtPanel(screen.id, keyOf(first))
      : null;
    return shown || (ln + 1);
  };
  // A line left with no port is drawn grey, as in the data layouts
  const NO_PORT_COLOR = '#777777';
  const noPortFor = (ln) => {
    const first = ordering[ln] && ordering[ln][0];
    return !!(first && typeof dataLineHasNoPortAtPanel === 'function' && screen.id &&
      dataLineHasNoPortAtPanel(screen.id, keyOf(first)));
  };
  // Colour follows the port the line plugs into, as in the data layouts
  const colorNumFor = (ln) => {
    const first = ordering[ln] && ordering[ln][0];
    const port = (first && typeof dataLinePortAtPanel === 'function' && screen.id)
      ? dataLinePortAtPanel(screen.id, keyOf(first))
      : null;
    return port || shownLineFor(ln);
  };

  // ---- Data lines (serpentine arrows; matches data layout segmentation) ----
  if(opts.showLines) {
    ctx.save();
    ctx.lineWidth = Math.max(3, panelResX * 0.05);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const headLen = Math.max(8, panelResX * 0.2);
    // Top-most / bottom-most live row of each column (turns move when edge panels are deleted).
    // Horizontal directions are judged on the wall turned on its side (rows become columns).
    const tp = isHorizontalDataDir(startDir) ? dataDirTranspose(startDir, pw, effectivePh) : null;
    const W = tp ? tp.pw : pw, H = tp ? tp.ph : effectivePh;
    const at = (p) => { const q = tp ? tp.to(p.col, p.row) : {c: p.col, r: p.row}; return {col: q.c, row: q.r}; };
    const colTop = [], colBottom = [];
    for(let c = 0; c < W; c++) {
      for(let r = 0; r < H; r++) {
        const wp = tp ? tp.from(c, r) : {c, r};
        if(deletedSet.has(`${wp.c},${wp.r}`)) continue;
        if(colTop[c] === undefined) colTop[c] = r;
        colBottom[c] = r;
      }
    }
    // A drawn screen joins its arrows by the data layout's rule (layouts/free-data.js)
    const freeJoins = isFree ? freeArrowJoiner(data, getAllPanels()) : null;
    sortedLines.forEach(ln => {
      const grp = ordering[ln];
      if(!grp || grp.length < 2) return;
      ctx.strokeStyle = noPortFor(ln) ? NO_PORT_COLOR : lineColorFor(colorNumFor(ln) - 1);
      const segments = [];
      const piece = pieceOf.get(ln);
      if(piece) {
        let from = 0;
        piece.segments.forEach(s => { if(s.length >= 2) segments.push(grp.slice(from, from + s.length)); from += s.length; });
      }
      let seg = [grp[0]];
      for(let i = 1; !piece && i < grp.length; i++) {
        const prev = at(grp[i - 1]), curr = at(grp[i]);
        const colDiff = Math.abs(curr.col - prev.col), rowDiff = Math.abs(curr.row - prev.row);
        const isAdjacent = isFree ? freeJoins(grp[i - 1], grp[i]) : (colDiff === 0) ||
          (colDiff === 1 && (rowDiff === 0 || prev.row === 0 || prev.row === H - 1 || curr.row === 0 || curr.row === H - 1 ||
            (prev.row === colTop[prev.col] && curr.row === colTop[curr.col]) ||
            (prev.row === colBottom[prev.col] && curr.row === colBottom[curr.col])));
        if(isAdjacent) seg.push(grp[i]);
        else { if(seg.length >= 2) segments.push(seg); seg = [grp[i]]; }
      }
      if(seg.length >= 2) segments.push(seg);
      segments.forEach(s => {
        const pts = (piece ? isDataRunFlipped(piece.run) : flip) ? s.slice().reverse() : s;
        ctx.beginPath();
        ctx.moveTo(cX(pts[0].col), cY(pts[0].row));
        for(let i = 1; i < pts.length; i++) ctx.lineTo(cX(pts[i].col), cY(pts[i].row));
        ctx.stroke();
        // Arrowhead at the end — hidden when labels are on (it overlaps the
        // start/B badges and clutters the look; the line still shows the flow).
        if(!opts.showLabels){
          const end = pts[pts.length - 1], pen = pts[pts.length - 2];
          const ex = cX(end.col), ey = cY(end.row);
          const ang = Math.atan2(ey - cY(pen.row), ex - cX(pen.col));
          ctx.beginPath();
          ctx.moveTo(ex - headLen * Math.cos(ang - Math.PI / 6), ey - headLen * Math.sin(ang - Math.PI / 6));
          ctx.lineTo(ex, ey);
          ctx.lineTo(ex - headLen * Math.cos(ang + Math.PI / 6), ey - headLen * Math.sin(ang + Math.PI / 6));
          ctx.stroke();
        }
      });
    });
    ctx.restore();
  }

  // ---- Data labels (start badges) ----
  // Drawn ON TOP of the data lines so they stay readable (the end arrowheads are
  // hidden while labels are on — see the lines block above).
  if(opts.showLabels) {
    const redundancy = !!data.redundancy;
    const badges = [];
    sortedLines.forEach(ln => {
      const grp = ordering[ln];
      if(!grp || grp.length === 0) return;
      const first = grp[0], last = grp[grp.length - 1];
      // A drawn line has each label only on the screen that end is on
      const piece = pieceOf.get(ln);
      const ends = piece ? drawnPieceEnds(piece, grp) : { main: flip ? last : first, backup: flip ? first : last };
      const mainP = ends.main, backupP = ends.backup;
      const ports = dataPortLabelsAtPanel(screen.id, (first.col + (data.splitColOffset || 0)) + ',' + (first.row + (data.splitRowOffset || 0)));
      const mainColor = noPortFor(ln) ? NO_PORT_COLOR : lineColorFor(colorNumFor(ln) - 1); // resistor colour, by port
      const backupColor = lightenHexCanvas(mainColor, 0.5); // muted/lighter shade
      const mKey = mainP ? mainP.col + ',' + mainP.row : null;
      const bKey = (redundancy && backupP) ? (backupP.col + ',' + backupP.row) : null;
      if(bKey && bKey === mKey) {
        badges.push({ c: mainP.col, r: mainP.row, text: ports.main + '/' + ports.backup, color: mainColor });
      } else {
        if(mKey) badges.push({ c: mainP.col, r: mainP.row, text: ports.main, color: mainColor });
        if(bKey) badges.push({ c: backupP.col, r: backupP.row, text: ports.backup, color: backupColor });
      }
    });
    if(badges.length) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      // One uniform font size for every badge: base on the smallest badge panel (so
      // none overflow vertically), then shrink to fit the widest label, and apply that
      // single size to all badges.
      const minBadgeH = badges.some(b => rowGeo.isHalf(b.r)) ? halfResY : panelResY;
      let fs = Math.floor(Math.min(panelResX, minBadgeH) * 0.5);
      ctx.font = `bold ${fs}px Arial`;
      let widest = badges[0].text;
      badges.forEach(b => { if(ctx.measureText(b.text).width > ctx.measureText(widest).width) widest = b.text; });
      while(fs > 10 && ctx.measureText(widest).width > panelResX * 0.85) { fs--; ctx.font = `bold ${fs}px Arial`; }
      ctx.lineWidth = Math.max(3, fs * 0.18);
      badges.forEach(b => {
        const x = cX(b.c), y = cY(b.r);
        ctx.strokeStyle = '#000000';
        ctx.strokeText(b.text, x, y);
        ctx.fillStyle = b.color;
        ctx.fillText(b.text, x, y);
      });
      ctx.restore();
    }
  }

}

// Canvas tab order, same contract as getScreenIdsInOrder() in screens/multi-screen.js.
function getCanvasIdsInOrder() {
  if(typeof canvases === 'undefined') return [];
  const numeric = Object.keys(canvases).sort((a, b) =>
    (parseInt(a.split('_')[1]) || 0) - (parseInt(b.split('_')[1]) || 0));
  if(typeof canvasOrder === 'undefined' || !Array.isArray(canvasOrder) || !canvasOrder.length) return numeric;

  const seen = new Set();
  const ordered = [];
  canvasOrder.forEach(id => {
    if(canvases[id] && !seen.has(id)) { seen.add(id); ordered.push(id); }
  });
  numeric.forEach(id => {
    if(!seen.has(id)) { seen.add(id); ordered.push(id); }
  });
  return ordered;
}

function renderCanvasTabs() {
  const container = document.getElementById('canvasTabsContainer');
  if(!container) return;

  const canvasIds = getCanvasIdsInOrder();

  let html = '<div class="screen-tabs">';
  canvasIds.forEach(canvasId => {
    const canvas = canvases[canvasId];
    const isActive = canvasId === currentCanvasId;
    html += `
      <div class="screen-tab ${isActive ? 'active' : ''}" data-canvas-id="${escapeHtml(canvasId)}" onclick="switchToCanvas('${canvasId}')">
        <span class="screen-tab-name">${escapeHtml(canvas.name)}</span>
        <button class="screen-tab-edit" onclick="event.stopPropagation(); openCanvasRenameModal('${canvasId}')" title="Edit canvas">✎</button>
        <button class="screen-tab-close" onclick="event.stopPropagation(); deleteCanvas('${canvasId}')" title="Delete canvas" style="${canvasIds.length <= 1 ? 'visibility: hidden;' : ''}">×</button>
      </div>`;
  });
  html += '</div>';
  html += `<div class="screen-tab-add" onclick="addNewCanvas()" title="Add new canvas" style="flex-shrink: 0; margin-left: auto;">+</div>`;

  container.innerHTML = html;
}

function addNewCanvas() {
  saveCurrentCanvasData();
  canvasIdCounter++;
  const newCanvasId = `canvas_${canvasIdCounter}`;
  const canvasNumber = Object.keys(canvases).length + 1;

  // Create new canvas with all screens hidden (since they may be on other canvases)
  const newCanvasData = getDefaultCanvasData();
  // Initialize all screens as not visible in the new canvas
  Object.keys(screens).forEach(screenId => {
    newCanvasData.screenVisibility[screenId] = false;
  });

  canvases[newCanvasId] = {
    id: newCanvasId,
    name: `Canvas ${canvasNumber}`,
    data: newCanvasData
  };

  currentCanvasId = newCanvasId;
  renderCanvasTabs();
  loadCanvasData(newCanvasId);
  showCanvasView();
}

function switchToCanvas(canvasId) {
  if(canvasId === currentCanvasId) return;
  saveCurrentCanvasData();
  currentCanvasId = canvasId;
  loadCanvasData(canvasId);
  renderCanvasTabs();
  showCanvasView();
}

function deleteCanvas(canvasId) {
  const canvasIds = Object.keys(canvases);
  if(canvasIds.length <= 1) return;

  delete canvases[canvasId];

  if(currentCanvasId === canvasId) {
    const remainingIds = Object.keys(canvases);
    currentCanvasId = remainingIds[0];
    loadCanvasData(currentCanvasId);
  }

  // Each canvas feeds its own processor, so the processors are worked out again
  invalidateDataPortPlan();
  calculate();
  renderCanvasTabs();
  showCanvasView();
}

async function openCanvasRenameModal(canvasId) {
  const canvas = canvases[canvasId];
  if(!canvas) return;
  const newName = await showPrompt('Rename canvas:', canvas.name);
  if(newName && newName.trim()) {
    canvas.name = newName.trim().substring(0, 50);
    renderCanvasTabs();
  }
}

function saveCurrentCanvasData() {
  if(!currentCanvasId || !canvases[currentCanvasId]) return;
  const canvas = canvases[currentCanvasId];

  canvas.data.canvasSize = document.getElementById('canvasSize')?.value || '4K_UHD';
  canvas.data.customCanvasWidth = parseInt(document.getElementById('customCanvasWidth')?.value) || 3840;
  canvas.data.customCanvasHeight = parseInt(document.getElementById('customCanvasHeight')?.value) || 2160;

  // Save current screen visibility for this canvas
  canvas.data.screenVisibility = {};
  Object.keys(screens).forEach(screenId => {
    canvas.data.screenVisibility[screenId] = screens[screenId].visible !== false;
  });

  // Save per-canvas zoom + pan state
  canvas.data.zoom = (typeof canvasZoomLevel === 'number') ? canvasZoomLevel : 1.0;
  canvas.data.panX = (typeof canvasPanX === 'number') ? canvasPanX : 0;
  canvas.data.panY = (typeof canvasPanY === 'number') ? canvasPanY : 0;

  // Save per-canvas export + UI options
  const filenameEl = document.getElementById('canvasExportFilename');
  const formatEl = document.getElementById('canvasExportFormat');
  const fineEl = document.getElementById('arrowKeyIncrement');
  if(filenameEl) canvas.data.exportFilename = filenameEl.value || '';
  if(formatEl) canvas.data.exportFormat = formatEl.value || 'png';
  if(fineEl) canvas.data.arrowKeyIncrement = parseInt(fineEl.value) || 10;
  if(typeof snapModeEnabled === 'boolean') canvas.data.snapMode = snapModeEnabled;
}

function loadCanvasData(canvasId) {
  const canvas = canvases[canvasId];
  if(!canvas) return;

  const canvasSizeSelect = document.getElementById('canvasSize');
  if(canvasSizeSelect) {
    canvasSizeSelect.value = canvas.data.canvasSize || '4K_UHD';
    // Show/hide custom inputs directly — do NOT dispatch change event because
    // its handler calls saveCurrentScreenData() which overwrites screen data
    // from stale DOM form values, corrupting dimensions on canvas switches.
    const customInputs = document.getElementById('customCanvasInputs');
    if(customInputs) customInputs.style.display = canvasSizeSelect.value === 'custom' ? 'flex' : 'none';
    syncSizePresetButtons('canvasSize');
  }

  const customWidthInput = document.getElementById('customCanvasWidth');
  const customHeightInput = document.getElementById('customCanvasHeight');
  if(customWidthInput) customWidthInput.value = canvas.data.customCanvasWidth || 3840;
  if(customHeightInput) customHeightInput.value = canvas.data.customCanvasHeight || 2160;
  if(customWidthInput) customWidthInput.classList.remove('canvas-size-prefilled');
  if(customHeightInput) customHeightInput.classList.remove('canvas-size-prefilled');

  // Restore screen visibility for this canvas
  // Default all screens to hidden, then restore saved visibility
  Object.keys(screens).forEach(screenId => {
    if(canvas.data.screenVisibility && canvas.data.screenVisibility.hasOwnProperty(screenId)) {
      screens[screenId].visible = canvas.data.screenVisibility[screenId];
    } else {
      // If no saved state, default to hidden
      screens[screenId].visible = false;
    }
  });
  // Also update raster screen table if available (for raster mode)
  if(typeof renderRasterScreenTable === 'function') renderRasterScreenTable();
  // Sync raster toolbar values (canvas size may differ per canvas)
  if(typeof syncToolbarFromCanvasOptions === 'function') syncToolbarFromCanvasOptions();

  // Restore per-canvas zoom + pan state, then apply transform via existing viewport updater
  canvasZoomLevel = (typeof canvas.data.zoom === 'number') ? canvas.data.zoom : 1.0;
  canvasPanX = (typeof canvas.data.panX === 'number') ? canvas.data.panX : 0;
  canvasPanY = (typeof canvas.data.panY === 'number') ? canvas.data.panY : 0;
  if(typeof updateCanvasViewport === 'function') updateCanvasViewport();

  // Restore per-canvas export + UI options
  const filenameEl = document.getElementById('canvasExportFilename');
  const formatEl = document.getElementById('canvasExportFormat');
  const fineEl = document.getElementById('arrowKeyIncrement');
  if(filenameEl) filenameEl.value = canvas.data.exportFilename || '';
  if(formatEl) formatEl.value = canvas.data.exportFormat || 'png';
  if(fineEl) fineEl.value = (typeof canvas.data.arrowKeyIncrement === 'number') ? canvas.data.arrowKeyIncrement : 10;
  // Snap mode: restore global flag and button visual states
  if(typeof snapModeEnabled !== 'undefined') {
    snapModeEnabled = canvas.data.snapMode !== false;
    const snapBtn = document.getElementById('snapModeBtn');
    if(snapBtn) snapBtn.classList.toggle('active', snapModeEnabled);
    const rasterSnap = document.getElementById('rasterToolbarSnap');
    if(rasterSnap) rasterSnap.classList.toggle('active', snapModeEnabled);
  }
  // Sync per-canvas data overlay toggle buttons (independent per canvas tab)
  const dlBtn = document.getElementById('canvasDataLinesBtn');
  if(dlBtn) dlBtn.classList.toggle('active', !!canvas.data.showDataLines);
  const dlabBtn = document.getElementById('canvasDataLabelsBtn');
  if(dlabBtn) dlabBtn.classList.toggle('active', !!canvas.data.showDataLabels);
  // Re-sync the raster toolbar so its mirrored values reflect the loaded canvas
  if(typeof syncToolbarFromCanvasOptions === 'function') syncToolbarFromCanvasOptions();
  // Rebuild the inline Header/Footer controls for this canvas tab (independent per tab)
  if(typeof renderHeaderFooterControls === 'function') renderHeaderFooterControls();
}

// Groups rectangles that form one visible piece into a single bounding box.
// buildScreenSliceRects splits a screen into the rectangles Resolume needs, so a
// notched or cross-shaped screen arrives as several horizontal bands. Those bands
// touch each other — to the eye it is one piece, and it should carry one set of
// numbers rather than one per band. Blocks separated by knocked-out panels stay
// separate islands and keep their own numbers.
// Returns one entry per island, ordered top-to-bottom then left-to-right:
//   x, y, w, h                — the island's bounding box, the numbers to print
//   topX, topY, topW          — top-left of its topmost rectangle, where the X/Y box goes
//   botX, botBottom, botW     — left edge and bottom of its bottommost rectangle,
//                               where the size label goes
// The anchors are real live rectangles rather than the bounding box corners, because
// a ring-shaped island's bounding box corner is dead space and can land exactly on a
// different island. Rectangles never overlap, so anchors are always distinct.
function groupRectsIntoIslands(rects) {
  const parent = rects.map(function(_, i) { return i; });
  function find(i) {
    while(parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  }

  for(let i = 0; i < rects.length; i++) {
    for(let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      const xo = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const yo = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      // Overlap or a shared edge of positive length joins them. Corner-only contact
      // (xo and yo both 0) does not — two blocks meeting at a single point read as
      // two separate pieces.
      if((xo > 0 && yo >= 0) || (yo > 0 && xo >= 0)) {
        const ra = find(i), rb = find(j);
        if(ra !== rb) parent[rb] = ra;
      }
    }
  }

  const groups = {};
  rects.forEach(function(rect, i) {
    const root = find(i);
    const g = groups[root];
    if(!g) {
      groups[root] = { members: [rect], x0: rect.x, y0: rect.y, x1: rect.x + rect.w, y1: rect.y + rect.h };
    } else {
      g.members.push(rect);
      g.x0 = Math.min(g.x0, rect.x);
      g.y0 = Math.min(g.y0, rect.y);
      g.x1 = Math.max(g.x1, rect.x + rect.w);
      g.y1 = Math.max(g.y1, rect.y + rect.h);
    }
  });

  return Object.keys(groups)
    .map(function(k) {
      const g = groups[k];
      const top = g.members.reduce(function(best, r) {
        return (r.y < best.y || (r.y === best.y && r.x < best.x)) ? r : best;
      });
      const bot = g.members.reduce(function(best, r) {
        return (r.y + r.h > best.y + best.h ||
                (r.y + r.h === best.y + best.h && r.x < best.x)) ? r : best;
      });
      return {
        x: g.x0, y: g.y0, w: g.x1 - g.x0, h: g.y1 - g.y0,
        topX: top.x, topY: top.y, topW: top.w,
        botX: bot.x, botBottom: bot.y + bot.h, botW: bot.w
      };
    })
    .sort(function(a, b) { return a.y - b.y || a.x - b.x; });
}

// Draw a single screen onto a 2D context at the given offset. Extracted from
// showCanvasView so the same renderer can produce per-screen native-resolution
// exports. cullW/cullH bound the off-screen culling check; dataOverlay carries
// the canvas tab's data-line/label toggle state ({ active, showLines, showLabels }).
function drawScreenToContext(ctx, screen, allPanels, offsetX, offsetY, cullW, cullH, dataOverlay) {
    const screenData = screen.data;
    const panelType = screenData.panelType || 'CB5_MKII';
    const p = screenData.freeCellPanel || allPanels[panelType];
    // The panel the corner labels and name are sized to: a drawn screen's main panel
    const lp = screenData.freeCellPanel && allPanels[panelType] ? allPanels[panelType] : p;

    if(!p || !p.res_x || !p.res_y) return;

    // Get panel dimensions for this screen
    const pw = screenData.panelsWide || 0;
    const ph = screenData.panelsHigh || 0;

    if(pw === 0 || ph === 0) return;

    // Check if CB5 half panel rows (above/below the full rows) are enabled for this screen
    const halfRows = getCB5HalfRows(screenData, panelType);
    const hasCB5HalfRow = halfRows.top + halfRows.bottom > 0;
    const halfPanel = allPanels[halfPanelTypeOf(panelType)];
    const rowGeo = cb5RowGeometry(ph, halfRows, p.res_y, hasCB5HalfRow ? halfPanel.res_y : p.res_y);
    // Half columns (V4ST-V) are extra, narrower columns beside the full ones
    const colGeo = screenData.freeCellPanel ? gridColGeometry(pw, {left: 0, right: 0}, p.res_x, p.res_x) : screenPixelColGeo(screenData, p);
    const totalCols = colGeo.cols;

    // Calculate wall resolution accounting for CB5 half panels and half columns
    const wallResX = colGeo.width;
    const wallResY = rowGeo.height;

    const totalRows = rowGeo.rows;
    // Ensure deletedPanels is a Set (might be array from JSON load)
    let deletedPanelsForScreen = screenData.deletedPanels;
    if(deletedPanelsForScreen && !(deletedPanelsForScreen instanceof Set)) {
      deletedPanelsForScreen = new Set(deletedPanelsForScreen);
    }
    if(!deletedPanelsForScreen) {
      deletedPanelsForScreen = new Set();
    }

    // Pre-calculate colors outside loop
    const primaryColor = screen.color || '#808080';
    const secondaryColor = screen.color2 || darkenColor(primaryColor, 30);

    // Pixel-perfect boundary: clip the panel fills and outlines to the union of
    // this screen's live panels. Canvas strokes are centred on the path, so the
    // 2px panel outline would otherwise bleed 1px outside the wall and 1px into
    // knocked-out panels — making the exported PNG cover more pixels than the
    // Resolume slice it has to match. The clip region is the same live-panel
    // union the Resolume slices are built from, so the two stay in lockstep.
    // Annotations (labels, crosshair, logo) are clipped separately below so they
    // stay readable across knocked-out panels.
    ctx.save();
    ctx.beginPath();
    for(let c = 0; c < totalCols; c++) {
      for(let r = 0; r < totalRows; r++) {
        if(deletedPanelsForScreen.has(`${c},${r}`)) continue;
        ctx.rect(
          offsetX + colGeo.x(c),
          offsetY + rowGeo.y(r),
          colGeo.w(c),
          rowGeo.h(r)
        );
      }
    }
    ctx.clip();

    // A drawn screen's panels have their own sizes, so they are drawn one by one
    if(screenData.freeCellPanel) drawFreePanelsToContext(ctx, screenData, allPanels, offsetX, offsetY, [primaryColor, secondaryColor], dataOverlay);

    // Draw panels for this screen - optimized loop
    for(let c = 0; c < (screenData.freeCellPanel ? 0 : totalCols); c++){
      const xBase = offsetX + colGeo.x(c);

      for(let r = 0; r < totalRows; r++){
        const panelKey = `${c},${r}`;

        // Skip deleted panels
        if(deletedPanelsForScreen.has(panelKey)) continue;

        // Determine if this is a half panel row
        const isHalfPanelRow = rowGeo.isHalf(r);

        // Calculate panel pixel dimensions (a half column is narrower)
        const panelResX = colGeo.w(c);
        const panelResY = rowGeo.h(r);

        // Calculate Y position
        const y = offsetY + rowGeo.y(r);

        // Skip if out of view
        if(xBase >= cullW || y >= cullH || xBase + panelResX <= 0 || y + panelResY <= 0) continue;

        // Use alternating colors for checkerboard pattern
        const fillColor = ((c + r) % 2 === 0) ? primaryColor : secondaryColor;
        ctx.fillStyle = fillColor;
        ctx.fillRect(xBase, y, panelResX, panelResY);

        // Off-white outline for visibility
        ctx.strokeStyle = '#e0e0e0';
        ctx.lineWidth = 2;
        ctx.strokeRect(xBase, y, panelResX, panelResY);

        // Draw panel label - white text. When data overlays are active, move the
        // coordinate to the top-right corner (smaller) so the data line/label can
        // occupy the panel center.
        ctx.fillStyle = '#FFFFFF';
        // A split part labels its panels by their place on the whole wall
        const panelLabel = `${c + 1 + (screenData.splitColOffset || 0)}.${r + 1 + (screenData.splitRowOffset || 0)}`;
        if(dataOverlay && dataOverlay.active) {
          const cornerFont = Math.max(10, Math.min(panelResX, panelResY) / 6);
          ctx.font = `${cornerFont}px Arial`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'top';
          const pad = Math.max(3, panelResX * 0.05);
          ctx.fillText(panelLabel, xBase + panelResX - pad, y + pad);
        } else {
          const fontSize = Math.max(12, Math.min(panelResX, panelResY) / 4);
          ctx.font = `${fontSize}px Arial`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(panelLabel, xBase + panelResX/2, y + panelResY/2);
        }
      }
    }

    ctx.restore(); // release the live-panel clip — panels are done

    // Annotations from here on. Clipped to the screen's bounding rect so nothing
    // escapes the screen, but NOT to the live-panel union: a screen name or
    // crosshair must read straight across knocked-out panels, not be chopped
    // into fragments by them.
    ctx.save();
    ctx.beginPath();
    ctx.rect(offsetX, offsetY, wallResX, wallResY);
    ctx.clip();

    // Label rects: one per visible island of this screen. Built from the Resolume
    // slice decomposition, then grouped so a screen that is one connected shape gets
    // one set of numbers no matter how many rectangles it takes to describe it. A
    // screen with no knocked-out panels yields a single rect covering the whole
    // grid, so it renders exactly as it always has.
    let labelRects = null;
    const labelOriginX = screenData.canvasX || 0;
    const labelOriginY = screenData.canvasY || 0;
    if(screen.showCoordinates !== false || screen.showPixelDimensions !== false) {
      // buildScreenSliceRects honours addCB5HalfRow for any panel type, but this
      // renderer only draws that row for CB5 MKII. Feed it the flag the renderer
      // actually used, so a stale flag left on a non-CB5 screen can't produce a
      // label for a block that was never drawn.
      const sliceRects = (typeof buildScreenSliceRects === 'function')
        ? buildScreenSliceRects(Object.assign({}, screenData, { addCB5HalfRow: hasCB5HalfRow }), p)
        : null;
      if(!sliceRects || !sliceRects.length) {
        labelRects = [{
          x: labelOriginX, y: labelOriginY, w: wallResX, h: wallResY,
          topX: labelOriginX, topY: labelOriginY, topW: wallResX,
          botX: labelOriginX, botBottom: labelOriginY + wallResY, botW: wallResX
        }];
      } else {
        // buildScreenSliceRects always emits the CB5 half row as its own rect. Fold
        // vertically-contiguous rects of identical width back together so a half-row
        // screen gets one label per block, not two stacked ones.
        labelRects = [];
        sliceRects.forEach(function(rect) {
          const prev = labelRects[labelRects.length - 1];
          if(prev && prev.x === rect.x && prev.w === rect.w && prev.y + prev.h === rect.y) {
            prev.h += rect.h;
          } else {
            labelRects.push({ x: rect.x, y: rect.y, w: rect.w, h: rect.h });
          }
        });

        // Collapse the bands of each connected shape into one bounding box, so a
        // notched or cross-shaped screen carries one set of numbers instead of one
        // per band. Screens split by dead panels keep a set per separate piece.
        labelRects = groupRectsIntoIslands(labelRects);
      }
    }

    // Draw X crosshair if enabled for this screen (default: on)
    if(screen.showCrosshair !== false) {
      ctx.strokeStyle = '#e0e0e0';
      ctx.lineWidth = 3;
      ctx.setLineDash([]);

      // Line from top-left to bottom-right
      ctx.beginPath();
      ctx.moveTo(offsetX, offsetY);
      ctx.lineTo(offsetX + wallResX, offsetY + wallResY);
      ctx.stroke();

      // Line from top-right to bottom-left
      ctx.beginPath();
      ctx.moveTo(offsetX + wallResX, offsetY);
      ctx.lineTo(offsetX, offsetY + wallResY);
      ctx.stroke();

      ctx.setLineDash([]); // Reset to solid line
    }

    // Corner squares: a 1px outline square sitting exactly on each corner of the screen,
    // so the wall's true corner pixels are easy to find, in the same off-white as the panel
    // lines. A knocked-out corner panel gets none. Drawn before the corner labels, so the
    // text sits on top.
    {
      ctx.fillStyle = '#e0e0e0';
      const side = Math.max(8, Math.round(Math.min(p.res_x, p.res_y) / 4));
      [[0, 0], [totalCols - 1, 0], [0, totalRows - 1], [totalCols - 1, totalRows - 1]].forEach(function(cr, i) {
        if(deletedPanelsForScreen.has(`${cr[0]},${cr[1]}`)) return;
        const sx = offsetX + (i % 2 ? wallResX - side : 0);
        const sy = offsetY + (i < 2 ? 0 : wallResY - side);
        ctx.fillRect(sx, sy, side, 1);
        ctx.fillRect(sx, sy + side - 1, side, 1);
        ctx.fillRect(sx, sy, 1, side);
        ctx.fillRect(sx + side - 1, sy, 1, side);
      });
    }

    // Add X/Y coordinates in the top-left corner of every visible block (if enabled
    // for this screen). Label text is the canvas-space coordinate; the draw position
    // is relative to offsetX/offsetY, which is 0,0 in the native-resolution PNG
    // export but the canvas position in the canvas view.
    // Every label box already placed on this screen. Islands are bounding boxes, so
    // a ring-shaped island's box can enclose a smaller island sitting in its hole —
    // their corner labels would otherwise land on top of each other.
    const labelBoxes = [];

    // Steps a label box by `step` px (negative = upward) until it clears everything
    // already placed, stopping at `bound` so it never leaves its block. Records the
    // settled box and returns it.
    function settleLabel(box, step, bound) {
      let guard = 0;
      while(guard++ < 12 &&
            (step < 0 ? box.y0 + step >= bound : box.y1 + step <= bound) &&
            labelBoxes.some(function(d) {
              return box.x0 < d.x1 && d.x0 < box.x1 && box.y0 < d.y1 && d.y0 < box.y1;
            })) {
        box.y0 += step;
        box.y1 += step;
      }
      labelBoxes.push(box);
      return box;
    }

    if(screen.showCoordinates !== false) {
      const baseCoordFontSize = Math.max(11, Math.min(Math.min(wallResX, wallResY) * 0.03, Math.min(lp.res_x, lp.res_y) / 6));
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      const coordPadding = 6;

      labelRects.forEach(function(rect) {
        const xText = `X: ${rect.x}`;
        const yText = `Y: ${rect.y}`;

        // Measure text width for dynamic background sizing, shrinking to fit so the
        // box never spills out of the strip it sits on. Never wider than one panel,
        // so a label reads as belonging to that strip's first panel instead of
        // sprawling across the ones next to it.
        const coordWidthLimit = Math.min(rect.topW, lp.res_x) - coordPadding;
        let coordFontSize = baseCoordFontSize;
        ctx.font = `bold ${coordFontSize}px Arial`;
        let maxTextWidth = Math.max(ctx.measureText(xText).width, ctx.measureText(yText).width);
        while(coordFontSize > 10 && maxTextWidth + 8 > coordWidthLimit) {
          coordFontSize--;
          ctx.font = `bold ${coordFontSize}px Arial`;
          maxTextWidth = Math.max(ctx.measureText(xText).width, ctx.measureText(yText).width);
        }

        const lineHeight = coordFontSize + 2;
        const textX = offsetX + (rect.topX - labelOriginX) + coordPadding;
        const textY = offsetY + (rect.topY - labelOriginY) + coordPadding;

        // Nudge downward past any label already claiming this corner
        const box = settleLabel({
          x0: textX - 4, x1: textX - 4 + maxTextWidth + 8,
          y0: textY - 4, y1: textY - 4 + lineHeight * 2 + 6
        }, lineHeight, offsetY + (rect.y - labelOriginY) + rect.h);
        const coordDrawY = box.y0 + 4;

        // Semi-transparent dark background
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);

        // Draw coordinates
        ctx.fillStyle = '#f0f0f0';
        ctx.fillText(xText, textX, coordDrawY);
        ctx.fillText(yText, textX, coordDrawY + lineHeight);
      });
    }

    // Add block resolution at bottom-left of every visible block (if enabled for this
    // screen) - simplified shadow
    if(screen.showPixelDimensions !== false) {
      const baseResFontSize = Math.max(10, Math.min(wallResX, wallResY) * 0.041);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';

      labelRects.forEach(function(rect) {
        const resText = `${rect.w} × ${rect.h}`;

        // Shrink to fit, and never past one panel, so the label stays inside the
        // strip it sits on and reads as belonging to that strip's first panel
        const resWidthLimit = Math.min(rect.botW, lp.res_x) - 20;
        let resFontSize = baseResFontSize;
        ctx.font = `bold ${resFontSize}px Arial`;
        while(resFontSize > 10 && ctx.measureText(resText).width > resWidthLimit) {
          resFontSize--;
          ctx.font = `bold ${resFontSize}px Arial`;
        }

        const resTextX = offsetX + (rect.botX - labelOriginX) + 10;
        const resTextY = offsetY + (rect.botBottom - labelOriginY) - 10;

        // +2 covers the shadow pass drawn below. Nudge upward past anything already
        // claiming this corner.
        const box = settleLabel({
          x0: resTextX, x1: resTextX + ctx.measureText(resText).width + 2,
          y0: resTextY - resFontSize, y1: resTextY + 2
        }, -(resFontSize + 4), offsetY + (rect.y - labelOriginY));
        const resDrawY = box.y1 - 2;

        // Simple shadow
        ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.fillText(resText, resTextX + 2, resDrawY + 2);

        // Yellow text
        ctx.fillStyle = '#FFFF00';
        ctx.fillText(resText, resTextX, resDrawY);
      });
    }

    // Add B.L.I.N.K. logo in bottom right corner
    const logoText = 'B.L.I.N.K.';
    let logoFontSize = Math.max(8, Math.min(wallResX, wallResY) * 0.034);
    ctx.font = `bold ${logoFontSize}px Arial`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';

    // Same one-panel cap the labels use
    while(logoFontSize > 8 && ctx.measureText(logoText).width > lp.res_x - 20) {
      logoFontSize--;
      ctx.font = `bold ${logoFontSize}px Arial`;
    }

    const logoTextX = offsetX + wallResX - 10;
    let logoTextY = offsetY + wallResY - 10;

    // The bottom-right block's labels land in this same corner, and on a narrow
    // block there is no font size at which both fit side by side. The labels carry
    // the data, so the logo is the one that moves: lift it a line at a time until it
    // clears them, keeping every dimension label aligned along the bottom.
    const logoWidth = ctx.measureText(logoText).width;
    const logoBox = settleLabel({
      x0: logoTextX - logoWidth, x1: logoTextX + 2,
      y0: logoTextY - logoFontSize, y1: logoTextY + 2
    }, -(logoFontSize + 4), offsetY);
    logoTextY = logoBox.y1 - 2;

    // Simple shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillText(logoText, logoTextX + 2, logoTextY + 2);

    // White text for logo
    ctx.fillStyle = '#ffffff';
    ctx.fillText(logoText, logoTextX, logoTextY);

    // Data line/label overlay — drawn last so labels sit over the X/Y coordinate
    // and other annotations (front view; canvas only).
    if(dataOverlay && dataOverlay.active) {
      drawScreenDataOverlay(ctx, screen, offsetX, offsetY, p.res_x, p.res_y, ph, halfRows, { showLines: dataOverlay.showLines, showLabels: dataOverlay.showLabels });
    }

    // Screen name overlay — drawn last so it sits on top of everything (incl.
    // data lines/labels). Positioned over live panels (centroid of non-deleted
    // panels) so it doesn't land on knocked-out panels; snaps to the nearest
    // live panel center if the centroid itself falls on a deleted panel.
    const screenName = screen.name;
    if(screen.showName !== false && screenName) {
      let sumX = 0, sumY = 0, liveCount = 0;
      for(let c = 0; c < totalCols; c++) {
        for(let r = 0; r < totalRows; r++) {
          if(deletedPanelsForScreen.has(`${c},${r}`)) continue;
          sumX += offsetX + colGeo.x(c) + colGeo.w(c) / 2;
          sumY += offsetY + rowGeo.y(r) + rowGeo.h(r) / 2;
          liveCount++;
        }
      }

      if(liveCount > 0) {
        let labelX = sumX / liveCount;
        let labelY = sumY / liveCount;

        // Donut/ring layouts: if the centroid lands on a deleted panel, snap to
        // the nearest live panel center.
        const centroidCol = colGeo.colAt(labelX - offsetX);
        const centroidRow = rowGeo.rowAt(labelY - offsetY);
        if(deletedPanelsForScreen.has(`${centroidCol},${centroidRow}`)) {
          const cx = labelX, cy = labelY;
          let bestDist = Infinity;
          for(let c = 0; c < totalCols; c++) {
            for(let r = 0; r < totalRows; r++) {
              if(deletedPanelsForScreen.has(`${c},${r}`)) continue;
              const pcx = offsetX + colGeo.x(c) + colGeo.w(c) / 2;
              const pcy = offsetY + rowGeo.y(r) + rowGeo.h(r) / 2;
              const d = (pcx - cx) * (pcx - cx) + (pcy - cy) * (pcy - cy);
              if(d < bestDist) { bestDist = d; labelX = pcx; labelY = pcy; }
            }
          }
        }

        // A drawn screen places it over its own panels
        if(screenData.freeCellPanel) {
          const pt = freeNamePoint(screenData, allPanels);
          labelX = offsetX + pt.x * p.res_x;
          labelY = offsetY + pt.y * p.res_y;
        }

        // Sized off the panel height (not the wall) so every screen gets the
        // same label size regardless of aspect ratio — a wide 1-high strip
        // reads the same as a tall wall. Shrink to fit the wall width so long
        // names don't overflow narrow screens.
        let baseFontSize = lp.res_y * 0.5;
        ctx.font = `bold ${baseFontSize}px Arial`;
        while(baseFontSize > 10 && ctx.measureText(screenName).width > wallResX * 0.9) {
          baseFontSize--;
          ctx.font = `bold ${baseFontSize}px Arial`;
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Simple shadow (reduced from 13 to 4 draws)
        ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
        ctx.fillText(screenName, labelX + 3, labelY + 3);
        ctx.fillText(screenName, labelX - 2, labelY + 2);

        // Yellow text on top
        ctx.fillStyle = '#FFFF00';
        ctx.fillText(screenName, labelX, labelY);
      }
    }

    ctx.restore(); // release the annotation clip
}

function showCanvasView(){
  // Get all panels (built-in + custom) for use throughout this function
  const allPanels = getAllPanels();

  refreshSuggestedCustomSize();

  // Split any screen that no longer fits one processor input / canvas (and undo splits
  // that are no longer needed) before drawing
  syncScreenSplits();

  // Clear any cached canvas image to ensure fresh render
  cachedCanvasImageData = null;
  cachedCanvasImageDataForExport = null;

  // Only show canvas container when on canvas page
  const container = document.getElementById('canvasContainer');
  const isCanvasPage = typeof currentMobileView !== 'undefined' && currentMobileView === 'canvas';
  if(isCanvasPage) {
    container.style.display = 'block';
  }

  // Check if ANY screen has valid dimensions (not just current screen)
  let anyScreenHasDimensions = false;
  Object.values(screens).forEach(screen => {
    const data = screen.data;
    if((data.panelsWide && data.panelsWide > 0) || (data.panelsHigh && data.panelsHigh > 0) ||
       (isFreeScreen(data) && data.freePanels.length > 0)) {
      anyScreenHasDimensions = true;
    }
  });

  // Reset viewport pan to show origin (0,0)
  if(canvasZoomLevel === 1.0) {
    canvasPanX = 0;
    canvasPanY = 0;
  }

  // Force browser reflow to ensure container is laid out
  void container.offsetHeight;

  const canvasSize = document.getElementById('canvasSize').value;

  // Get canvas resolution
  const canvasRes = canvasPixelSize(currentCanvasId);
  const canvasResX = canvasRes.width, canvasResY = canvasRes.height;

  // Match wrapper aspect ratio to the canvas resolution for custom sizes only.
  // Built-in sizes keep the CSS 16:9 wrapper (4K UHD/HD already match it).
  const wrapperForRatio = document.getElementById('canvasViewWrapper');
  if(wrapperForRatio) {
    if(canvasSize === 'custom' || canvasSize === 'auto') {
      wrapperForRatio.style.aspectRatio = `${canvasResX} / ${canvasResY}`;
      wrapperForRatio.style.paddingBottom = '0';
      wrapperForRatio.style.height = 'auto';
    } else {
      wrapperForRatio.style.aspectRatio = '';
      wrapperForRatio.style.paddingBottom = '';
      wrapperForRatio.style.height = '';
    }
  }

  const canvas = document.getElementById('canvasView');
  const ctx = canvas.getContext('2d');

  // Set canvas internal resolution (always full resolution for quality)
  canvas.width = canvasResX;
  canvas.height = canvasResY;

  // Explicitly position canvas at origin (needed for both empty and populated states)
  canvas.style.position = 'relative';
  canvas.style.left = '0px';
  canvas.style.top = '0px';
  canvas.style.margin = '0';
  canvas.style.padding = '0';

  // If no screens have dimensions, render empty canvas with border and return
  if(!anyScreenHasDimensions) {
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    updateCanvasViewport();
    void canvas.offsetHeight;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvasResX, canvasResY);
    // Cache clean state for export BEFORE drawing border
    cachedCanvasImageDataForExport = ctx.getImageData(0, 0, canvasResX, canvasResY);
    // Draw canvas boundary border (display only, not included in export)
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 6;
    ctx.setLineDash([]);
    ctx.strokeRect(3, 3, canvasResX - 6, canvasResY - 6);
    // Update info display
    updateCanvasInfoDisplay();
    setupCanvasViewInteractivity();
    if(typeof renderCanvasBand === 'function') renderCanvasBand();
    return;
  }

  // Calculate the base display size to fit in wrapper (use actual wrapper size for mobile compatibility)
  const wrapperEl = document.getElementById('canvasViewWrapper');
  const wrapperRect = wrapperEl.getBoundingClientRect();
  const wrapperWidth = wrapperRect.width || 800;
  const wrapperHeight = wrapperRect.height || 450;
  const scaleX = wrapperWidth / canvasResX;
  const scaleY = wrapperHeight / canvasResY;
  const baseScale = Math.min(scaleX, scaleY);

  // Set canvas display size to fill wrapper (CSS handles responsive sizing)
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  
  console.log(`Canvas setup: internal=${canvasResX}x${canvasResY}, wrapper=${wrapperWidth}x${wrapperHeight}, baseScale=${baseScale}`);
  console.log(`Viewport: zoom=${canvasZoomLevel}, panX=${canvasPanX}, panY=${canvasPanY}`);
  
  // Log actual DOM positions for debugging
  const canvasRect = canvas.getBoundingClientRect();
  const viewportEl = document.getElementById('canvasViewport');
  const viewportRect = viewportEl ? viewportEl.getBoundingClientRect() : null;

  console.log('Canvas rect:', {x: canvasRect.x, y: canvasRect.y, width: canvasRect.width, height: canvasRect.height});
  if(viewportRect) console.log('Viewport rect:', {x: viewportRect.x, y: viewportRect.y, width: viewportRect.width, height: viewportRect.height});
  console.log('Wrapper rect:', {x: wrapperRect.x, y: wrapperRect.y, width: wrapperRect.width, height: wrapperRect.height});
  if(viewportEl) console.log('Viewport transform:', viewportEl.style.transform);
  
  // Apply zoom and pan transform
  updateCanvasViewport();
  
  // Force multiple browser reflows to ensure proper rendering
  void canvas.offsetHeight;
  void canvas.offsetWidth;
  void canvas.getBoundingClientRect();
  
  // Force a style recalculation
  canvas.style.transform = canvas.style.transform;
  
  // Clear canvas with black background
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvasResX, canvasResY);
  
  // Per-canvas data overlay toggles (independent per canvas tab)
  const _canvasData = (currentCanvasId && canvases[currentCanvasId] && canvases[currentCanvasId].data) || {};
  const _showDataLines = !!_canvasData.showDataLines;
  const _showDataLabels = !!_canvasData.showDataLabels;
  const _dataOverlaysActive = _showDataLines || _showDataLabels;

  // Draw each visible screen (or, for a split screen, its parts on this canvas)
  canvasItemsOnCurrentCanvas().forEach(screen => {
    const screenData = screen.data;

    // Ensure canvas position is a valid number, default to 0
    const offsetX = (typeof screenData.canvasX === 'number' && !isNaN(screenData.canvasX)) ? screenData.canvasX : 0;
    const offsetY = (typeof screenData.canvasY === 'number' && !isNaN(screenData.canvasY)) ? screenData.canvasY : 0;

    console.log(`showCanvasView rendering ${canvasItemId(screen)}: offsetX=${offsetX}, offsetY=${offsetY}, screenData.canvasX=${screenData.canvasX}, screenData.canvasY=${screenData.canvasY}`);

    drawScreenToContext(ctx, screen, allPanels, offsetX, offsetY, canvasResX, canvasResY, { active: _dataOverlaysActive, showLines: _showDataLines, showLabels: _showDataLabels });
  });

  // Cache the canvas state BEFORE drawing the border (for clean export)
  cachedCanvasImageDataForExport = ctx.getImageData(0, 0, canvas.width, canvas.height);

  // Draw canvas boundary border (so users can see canvas edges when zoomed)
  // This is only for display, not included in export
  ctx.strokeStyle = '#10b981';
  ctx.lineWidth = 6;
  ctx.setLineDash([]);
  ctx.strokeRect(3, 3, canvasResX - 6, canvasResY - 6);

  // Update canvas info display (includes selected screen coordinates if any)
  updateCanvasInfoDisplay();

  // Cache the canvas state WITH border for quick selection highlighting
  cachedCanvasImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

  // Setup canvas view interactivity
  setupCanvasViewInteractivity();

  // Render the live header/footer band (separate sibling canvas; canvasView stays
  // clean so the normal export and its cache are band-free)
  if(typeof renderCanvasBand === 'function') renderCanvasBand();
  
  // Save focus state before repaint hacks (they can cause browsers to lose focus)
  var _savedActiveEl = document.activeElement;
  var _savedSelStart = null, _savedSelEnd = null;
  if(_savedActiveEl && (_savedActiveEl.tagName === 'INPUT' || _savedActiveEl.tagName === 'TEXTAREA')) {
    try { _savedSelStart = _savedActiveEl.selectionStart; _savedSelEnd = _savedActiveEl.selectionEnd; } catch(e) {}
  }

  // Force browser repaint using multiple techniques
  const viewport = document.getElementById('canvasViewport');
  if(viewport) {
    // Method 1: willChange hint
    viewport.style.willChange = 'transform';
    void viewport.offsetHeight;
    viewport.style.willChange = 'auto';

    // Method 2: Force repaint by toggling visibility
    const originalDisplay = viewport.style.display;
    viewport.style.display = 'none';
    void viewport.offsetHeight; // Force reflow
    viewport.style.display = originalDisplay || '';
  }

  // Method 3: Force repaint on canvas with opacity trick
  canvas.style.opacity = '0.9999';
  void canvas.offsetHeight;
  canvas.style.opacity = '1';

  // Method 4: Force a transform update on viewport
  if(viewport) {
    const currentTransform = viewport.style.transform;
    viewport.style.transform = 'none';
    void viewport.offsetHeight;
    viewport.style.transform = currentTransform;
  }

  // Restore focus if repaint hacks stole it
  if(_savedActiveEl && document.contains(_savedActiveEl) && document.activeElement !== _savedActiveEl) {
    _savedActiveEl.focus();
    if(_savedSelStart !== null) {
      try { _savedActiveEl.selectionStart = _savedSelStart; _savedActiveEl.selectionEnd = _savedSelEnd; } catch(e) {}
    }
  }

  // WORKAROUND: Second render after delay
  if(!isSecondRenderPass) {
    isSecondRenderPass = true;
    setTimeout(() => {
      showCanvasView();
      isSecondRenderPass = false;
    }, 50);
  }
}

// Cached canvas image for fast selection highlighting (includes border)
let cachedCanvasImageData = null;
// Cached canvas image for export (without border)
let cachedCanvasImageDataForExport = null;
let canvasViewDragging = false;
let canvasViewDragStartX = 0;
let canvasViewDragStartY = 0;
let canvasViewStartOffsetX = 0;
let canvasViewStartOffsetY = 0;
let canvasViewOriginalImageData = null;
let canvasViewFocused = false;
let canvasViewKeyPressed = new Set();
let canvasViewKeyInterval = null;
let canvasViewRedrawTimeout = null;
let isSecondRenderPass = false; // Flag to prevent infinite recursion
let draggedScreenId = null; // Track which screen is being dragged
let selectedCanvasScreenId = null; // Track which screen is selected (highlighted)

// Update canvas info display with selected screen coordinates
function updateCanvasInfoDisplay() {
  const infoEl = document.getElementById('canvasInfo');
  if(!infoEl) return;

  const canvas = document.getElementById('canvasView');
  const canvasResX = canvas ? canvas.width : 0;
  const canvasResY = canvas ? canvas.height : 0;

  // Count visible screens and panels. Counts the panels that are actually in the rig —
  // the raw grid minus the deleted ones, plus the live CB5 half-row panels — so this matches the
  // Panel count in the specs and the Total Panels in the Combined view. Read straight from
  // screen.data rather than calculatedData, which only ever holds the current screen's
  // freshly computed numbers.
  let totalWalls = 0;
  let totalPanels = 0;
  Object.keys(screens).forEach(screenId => {
    const screen = screens[screenId];
    const data = screen.data;
    if(screen.visible && isFreeScreen(data)) {
      // A drawn screen counts the panels drawn on it
      if(data.freePanels.length > 0) totalWalls++;
      totalPanels += data.freePanels.length;
    } else if(screen.visible && data.panelsWide > 0 && data.panelsHigh > 0) {
      totalWalls++;
      const pw = data.panelsWide, ph = data.panelsHigh;
      // deletedPanels is a Set live, an array after a JSON round-trip. Keys left over from
      // a larger grid don't count — calculate() prunes them the same way.
      const deleted = data.deletedPanels instanceof Set ? [...data.deletedPanels]
        : (Array.isArray(data.deletedPanels) ? data.deletedPanels : []);
      // Live full panels plus live panels in any CB5 half rows.
      const live = countCB5LivePanels(pw, ph, getCB5HalfRows(data, data.panelType || 'CB5_MKII'), deleted);
      totalPanels += live.full + live.half;
    }
  });

  let html = `Canvas Resolution: ${canvasResX} × ${canvasResY} px<br>` +
             `Visible Screens: ${totalWalls}<br>` +
             `Total Panels: ${totalPanels}`;

  // Add selected screen info if one is selected
  const selectedItem = canvasItem(selectedCanvasScreenId);
  if(selectedItem) {
    const screen = selectedItem;
    const x = screen.data.canvasX || 0;
    const y = screen.data.canvasY || 0;
    html += `<br><span style="color: var(--primary);">Selected: ${escapeHtml(screen.name)} (X: ${x}, Y: ${y})</span>`;
  }

  // Screens on this canvas too big for one processor input / canvas
  Object.keys(screens).forEach(screenId => {
    if(!screens[screenId].visible) return;
    const text = canvasFitWarningText(screenId);
    if(text) html += `<br><span style="color: #ff6b6b;">${escapeHtml(text)}</span>`;
  });

  infoEl.innerHTML = html;
}

// Pixel size of a canvas. The open canvas reads the live size controls; any other canvas
// reads what was saved for it.
function canvasPixelSize(canvasId) {
  const isOpen = canvasId === currentCanvasId;
  const d = (canvases[canvasId] && canvases[canvasId].data) || {};
  const size = isOpen ? (document.getElementById('canvasSize')?.value || d.canvasSize) : d.canvasSize;
  if(size === '4K_DCI') return { width: 4096, height: 2160, name: '4K DCI' };
  if(size === '8K_UHD') return { width: 7680, height: 4320, name: '8K UHD' };
  if(size === '8K_DCI') return { width: 8192, height: 4320, name: '8K DCI' };
  if(size === 'HD') return { width: 1920, height: 1080, name: 'HD' };
  if(size === 'custom') {
    const w = isOpen ? parseInt(document.getElementById('customCanvasWidth')?.value) : d.customCanvasWidth;
    const h = isOpen ? parseInt(document.getElementById('customCanvasHeight')?.value) : d.customCanvasHeight;
    return { width: w || 1920, height: h || 1080, name: 'custom' };
  }
  if(size === 'auto') {
    // Fits the screens on the canvas; an empty canvas shows at 4K UHD
    const fit = canvasScreensSize(canvasId);
    return fit ? { width: fit.width, height: fit.height, name: 'Auto' } : { width: 3840, height: 2160, name: 'Auto' };
  }
  return { width: 3840, height: 2160, name: '4K UHD' };
}

// While Custom is picked, a W / H field that is empty or still the greyed suggestion follows
// the size of the screens on the open canvas, so nothing on it is cut off. A size the user
// typed (or one being typed) is left alone.
function refreshSuggestedCustomSize() {
  if(document.getElementById('canvasSize')?.value !== 'custom') return;
  const fit = canvasScreensSize(currentCanvasId);
  if(!fit) return;
  [['customCanvasWidth', 'rasterToolbarCustomW', fit.width], ['customCanvasHeight', 'rasterToolbarCustomH', fit.height]].forEach(([coId, tbId, size]) => {
    const co = document.getElementById(coId);
    const tb = document.getElementById(tbId);
    if(!co || document.activeElement === co || document.activeElement === tb) return;
    if(co.value !== '' && !co.classList.contains('canvas-size-prefilled')) return;
    [co, tb].forEach(el => { if(el) { el.value = size; el.classList.add('canvas-size-prefilled'); } });
  });
}

// The smallest canvas that holds every screen on it, from 0,0 — or null when it has none
function canvasScreensSize(canvasId) {
  const allPanels = getAllPanels();
  let width = 0, height = 0;
  canvasItemsOn(canvasId).forEach(item => {
    const data = item.splitItemId ? item.data : ((typeof liveScreenData === 'function' ? liveScreenData(item.id) : null) || item.data);
    const p = allPanels[data.panelType];
    if(!p || !(data.panelsWide > 0) || !(data.panelsHigh > 0)) return;
    const halfP = allPanels[halfPanelTypeOf(data.panelType)];
    const h = cb5RowGeometry(data.panelsHigh, getCB5HalfRows(data, data.panelType), p.res_y, halfP ? halfP.res_y : p.res_y).height;
    width = Math.max(width, (data.canvasX || 0) + data.panelsWide * p.res_x);
    height = Math.max(height, (data.canvasY || 0) + h);
  });
  return (width > 0 && height > 0) ? { width, height } : null;
}

// How a screen fits one processor input on the canvas it sits on. The limit is the
// processor's max input, tightened by the canvas size when that is smaller (a 4K UHD
// canvas caps an SX40 at 3840 wide). Parts split on panel boundaries, so the count comes
// from whole columns / rows per part. Null when the screen has no usable grid.
function screenCanvasFit(screenId) {
  const screen = screens[screenId];
  const liveData = (typeof liveScreenData === 'function' ? liveScreenData(screenId) : null) || (screen && screen.data);
  if(!liveData) return null;
  const allPanels = getAllPanels();
  // A drawn screen is measured on its cell grid (see freeCellData)
  const data = isFreeScreen(liveData) ? freeCellData(liveData, allPanels) : liveData;
  const p = data.freeCellPanel || allPanels[data.panelType];
  const pw = data.panelsWide || 0, ph = data.panelsHigh || 0;
  if(!p || !p.res_x || !p.res_y || !pw || !ph) return null;

  const halfRows = getCB5HalfRows(data, data.panelType);
  const halfP = allPanels[halfPanelTypeOf(data.panelType)];
  const rowGeo = cb5RowGeometry(ph, halfRows, p.res_y, halfP ? halfP.res_y : p.res_y);
  const colGeo = screenPixelColGeo(data, p);
  const width = colGeo.width;
  const height = rowGeo.height;

  const topology = resolveProcessorTopology(data.processor || 'Brompton_SX40', data.mx40ConnectionMode || 'direct');
  // A split screen measures against its first part's canvas; otherwise the canvas it is on
  const canvasId = (screen && screen.data.split && canvases[screen.data.split.parts[0].canvasId])
    ? screen.data.split.parts[0].canvasId
    : Object.keys(canvases).find(id =>
        canvases[id].data && canvases[id].data.screenVisibility && canvases[id].data.screenVisibility[screenId]);
  const canvas = canvasId ? canvasPixelSize(canvasId) : null;

  // Only a preset canvas size forces the split; the processor input only warns. A custom or
  // Auto canvas resolution is excluded from the automatic split: the screen stays whole
  const isCustom = !canvas || canvas.name === 'custom' || canvas.name === 'Auto';
  const limitW = isCustom ? Infinity : canvas.width;
  const limitH = isCustom ? Infinity : canvas.height;

  // A drawn screen splits on its cell grid, only where no panel straddles the cut: each part
  // takes as many cells as fit, backed off to the last clean cut (or, when a panel is wider
  // than one input, the first clean cut after it)
  const freeCuts = (total, perPart, straddles) => {
    const sizes = [];
    for(let start = 0; start < total;) {
      let end = Math.min(total, start + perPart);
      if(end < total) {
        let cut = end;
        while(cut > start && straddles(cut)) cut--;
        if(cut === start) { cut = end; while(cut < total && straddles(cut)) cut++; }
        end = cut;
      }
      sizes.push(end - start);
      start = end;
    }
    return sizes;
  };
  const freeCellsOf = isFreeScreen(liveData)
    ? liveData.freePanels.map(fp => Object.assign({gx: fp.gx, gy: fp.gy}, freeCells(allPanels[fp.type], liveData.freeCell_mm)))
    : null;

  // Panel columns per part across: as many as fit, the last part takes the rest
  const colSizes = [];
  if(width > limitW && freeCellsOf) {
    colSizes.push(...freeCuts(pw, Math.max(1, Math.floor(limitW / p.res_x)), x => freeCellsOf.some(c => c.gx < x && x < c.gx + c.cw)));
  } else if(width > limitW && colGeo.cols > pw) {
    // Half columns (V4ST-V) are narrower: fill each part greedily, as the rows below are
    let count = 0, used = 0;
    for(let c = 0; c < colGeo.cols; c++) {
      if(count > 0 && used + colGeo.w(c) > limitW) { colSizes.push(count); count = 0; used = 0; }
      count++;
      used += colGeo.w(c);
    }
    colSizes.push(count);
  } else if(width > limitW) {
    const colsPerPart = Math.max(1, Math.floor(limitW / p.res_x));
    for(let left = pw; left > 0; left -= colsPerPart) colSizes.push(Math.min(colsPerPart, left));
  } else {
    colSizes.push(colGeo.cols);
  }
  // Grid rows per part down (CB5 half rows included, at their own height), filled greedily
  const rowSizes = [];
  if(height > limitH && freeCellsOf) {
    rowSizes.push(...freeCuts(ph, Math.max(1, Math.floor(limitH / p.res_y)), y => freeCellsOf.some(c => c.gy < y && y < c.gy + c.ch)));
  } else if(height > limitH) {
    let count = 0, used = 0;
    for(let r = 0; r < rowGeo.rows; r++) {
      if(count > 0 && used + rowGeo.h(r) > limitH) { rowSizes.push(count); count = 0; used = 0; }
      count++;
      used += rowGeo.h(r);
    }
    rowSizes.push(count);
  } else {
    rowSizes.push(rowGeo.rows);
  }
  const partsX = colSizes.length;
  const partsY = rowSizes.length;

  return {
    width, height, limitW, limitH, partsX, partsY, parts: partsX * partsY, colSizes, rowSizes,
    processorName: topology.name,
    processorW: topology.maxInputWidth, processorH: topology.maxInputHeight,
    canvas: canvas,
    // A preset canvas bigger than one processor input
    canvasTooLargeForProcessor: !isCustom &&
      ((topology.maxInputWidth > 0 && canvas.width > topology.maxInputWidth) ||
       (topology.maxInputHeight > 0 && canvas.height > topology.maxInputHeight))
  };
}

// Plain-text warning for a screen that needs more than one canvas, or whose preset canvas is
// bigger than its processor's input, or ''.
function canvasFitWarningText(screenId) {
  const fit = screenCanvasFit(screenId);
  if(!fit) return '';
  // Raster mode has no processors to fit, so only Simple / Complex say the canvas is too large
  const tooLarge = (fit.canvasTooLargeForProcessor && !(typeof currentAppMode !== 'undefined' && currentAppMode === 'raster'))
    ? fit.canvas.name + ' canvas (' + fit.canvas.width + ' × ' + fit.canvas.height + ') is too large for the ' +
      fit.processorName + ' (max input ' + fit.processorW + ' × ' + fit.processorH + ').'
    : '';
  if(fit.parts < 2) return tooLarge ? '⚠️ ' + tooLarge : '';
  let text = '⚠️ ' + screens[screenId].name + ' is ' + fit.width + ' × ' + fit.height + ' px — larger than one ' +
    fit.canvas.name + ' canvas (' + fit.canvas.width + ' × ' + fit.canvas.height + '). It needs ' + fit.parts + ' processors / canvases.';
  // The smallest canvas preset that holds the screen — within the processor's input, except in
  // Raster mode, where processors don't apply
  const anySize = typeof currentAppMode !== 'undefined' && currentAppMode === 'raster';
  const presets = [['4K UHD', 3840, 2160], ['4K DCI', 4096, 2160], ['8K UHD', 7680, 4320], ['8K DCI', 8192, 4320]];
  const fits = presets.find(([, w, h]) => w >= fit.width && h >= fit.height &&
    (anySize || ((!fit.processorW || w <= fit.processorW) && (!fit.processorH || h <= fit.processorH))));
  if(fits) text += anySize
    ? ' It fits' + (fits[0][0] === '8' ? ' an ' : ' a ') + fits[0] + ' canvas.'
    : ' It fits one ' + fit.processorName + (fits[0][0] === '8' ? ' on an ' : ' on a ') + fits[0] + ' canvas.';
  if(tooLarge) text += ' ' + tooLarge;

  // Once split: where the parts went, and any part resized past one input
  const split = screens[screenId].data.split;
  if(split) {
    const allPanels = getAllPanels();
    const halfP = allPanels[halfPanelTypeOf(screens[screenId].data.panelType)];
    const names = split.parts.map(p => (canvases[p.canvasId] && canvases[p.canvasId].name) || '?');
    text += ' Split across ' + names.join(', ') + '.';
    const oversized = split.parts.map((p, k) => {
      // A drawn screen's part measures on its cell grid (see freeCellData)
      const view = freeCanvasItem(splitPartView(screenId, k));
      const panel = view.data.freeCellPanel || allPanels[view.data.panelType];
      const w = screenPixelColGeo(view.data, panel).width;
      const h = cb5RowGeometry(view.data.panelsHigh, getCB5HalfRows(view.data, view.data.panelType),
        panel.res_y, halfP ? halfP.res_y : panel.res_y).height;
      return (w > fit.limitW || h > fit.limitH) ? (k + 1) + '/' + split.parts.length : null;
    }).filter(Boolean);
    if(oversized.length) text += ' Part ' + oversized.join(', ') + ' is still too big for one input.';
  }
  return text;
}

// Warning under the results for the screen being edited
function updateCanvasFitWarning() {
  const el = document.getElementById('canvasFitWarning');
  if(el) el.textContent = canvasFitWarningText(currentScreenId);
}

// Picking a processor sets the canvas the screen sits on to suit it: an 8K-input processor
// (SQ200) gets an 8K UHD canvas, and moving a canvas bigger than the processor's input back
// returns it to 4K UHD, the usual default (HD for a 1080p-input processor). Custom and Auto
// canvas sizes are left alone. Runs before
// the recalculation, so the screen is never split against the old canvas size.
function matchCanvasToProcessor(screenId) {
  const screen = screens[screenId];
  if(!screen) return;
  const data = (typeof liveScreenData === 'function' ? liveScreenData(screenId) : null) || screen.data;
  const topology = resolveProcessorTopology(data.processor || 'Brompton_SX40', data.mx40ConnectionMode || 'direct');
  const canvasId = (screen.data.split && canvases[screen.data.split.parts[0].canvasId])
    ? screen.data.split.parts[0].canvasId
    : Object.keys(canvases).find(id =>
        canvases[id].data && canvases[id].data.screenVisibility && canvases[id].data.screenVisibility[screenId]);
  if(!canvasId) return;

  const isOpen = canvasId === currentCanvasId;
  const sizeKey = isOpen ? document.getElementById('canvasSize')?.value : canvases[canvasId].data.canvasSize;
  if(sizeKey === 'custom' || sizeKey === 'auto') return;
  const size = canvasPixelSize(canvasId);
  const takes8K = topology.maxInputWidth >= 7680 && topology.maxInputHeight >= 4320;
  let target = null;
  if(takes8K && size.width < 7680) target = '8K_UHD';
  else if(!takes8K && topology.maxInputWidth && (size.width > topology.maxInputWidth || size.height > topology.maxInputHeight))
    target = (topology.maxInputWidth >= 3840 && topology.maxInputHeight >= 2160) ? '4K_UHD' : 'HD';
  if(!target) return;

  if(isOpen && typeof setCanvasSizePreset === 'function') setCanvasSizePreset('canvasSize', target);
  else canvases[canvasId].data.canvasSize = target;
}

// ==================== SPLIT SCREENS ====================
// A screen too big for one processor input / canvas is split on panel boundaries into
// parts, each on its own canvas (and so its own processor input). Stored on the screen:
//   data.split = { cols: [panel columns per part across],
//                  rows: [grid rows per part down — CB5 half rows included],
//                  parts: [{ canvasId, x, y }] }   (row-major: across, then down)
// Screens that fit carry no split and behave exactly as before.

// Column / grid-row range of part k
function splitPartRange(split, k) {
  const sum = arr => arr.reduce((a, b) => a + b, 0);
  const ci = k % split.cols.length, ri = Math.floor(k / split.cols.length);
  const c0 = sum(split.cols.slice(0, ci)), r0 = sum(split.rows.slice(0, ri));
  return { ci, ri, c0, c1: c0 + split.cols[ci], r0, r1: r0 + split.rows[ri] };
}

// A stand-in screen for part k: the real screen seen through that part's columns and rows
// with its own position, so the canvas drawing, hit-testing and dragging code treats it
// like any other screen. Its data lines are worked out on the part alone, so they start
// at 1 — each part is its own processor input. Writing canvasX / canvasY moves the part.
function splitPartView(screenId, k) {
  const screen = screens[screenId];
  const base = (typeof liveScreenData === 'function' ? liveScreenData(screenId) : null) || screen.data;
  const split = screen.data.split;
  const part = split.parts[k];
  const { c0, c1, r0, r1 } = splitPartRange(split, k);

  // A drawn screen's split is on its cell grid, which has no half rows
  const isDrawn = isFreeScreen(base);
  const half = isDrawn ? {top: 0, bottom: 0} : getCB5HalfRows(base, base.panelType);
  const bottomStart = half.top + (base.panelsHigh || 0);
  const top = Math.max(0, Math.min(r1, half.top) - r0);
  const bottom = Math.max(0, r1 - Math.max(r0, bottomStart));
  // ...and the half columns (V4ST-V) this part holds, on its left and right
  const halfCols = isDrawn ? {left: 0, right: 0} : getHalfCols(base, base.panelType);
  const rightStart = halfCols.left + (base.panelsWide || 0);
  const leftCols = Math.max(0, Math.min(c1, halfCols.left) - c0);
  const rightCols = Math.max(0, c1 - Math.max(c0, rightStart));

  // Panel keys are "col,row" in grid rows; keep this part's and shift them to its origin
  const rekey = key => {
    const [c, r] = String(key).split(',').map(Number);
    return (c >= c0 && c < c1 && r >= r0 && r < r1) ? `${c - c0},${r - r0}` : null;
  };
  const data = Object.create(base);
  CB5_ROW_KEYED_FIELDS.forEach(field => {
    const coll = base[field];
    if(!coll) return;
    // Maps arrive as Maps live, as [key, value] pairs after a file round-trip
    const asMap = coll instanceof Map ? coll
      : (Array.isArray(coll) && Array.isArray(coll[0])) ? new Map(coll)
      : (!Array.isArray(coll) && !(coll instanceof Set) && typeof coll === 'object') ? new Map(Object.entries(coll))
      : null;
    if(asMap) {
      const out = new Map();
      asMap.forEach((v, key) => { const nk = rekey(key); if(nk) out.set(nk, v); });
      data[field] = out;
    } else {
      const out = new Set();
      coll.forEach(key => { const nk = rekey(key); if(nk) out.add(nk); });
      data[field] = out;
    }
  });
  data.panelsWide = (c1 - c0) - leftCols - rightCols;
  data.panelsHigh = (r1 - r0) - top - bottom;
  data.addHalfCols = leftCols + rightCols > 0;
  data.halfColPosition = (leftCols && rightCols) ? 'both' : (leftCols ? 'left' : 'right');
  data.halfColsLeft = leftCols || 1;
  data.halfColsRight = rightCols || 1;
  data.addCB5HalfRow = top + bottom > 0;
  data.cb5HalfRowPosition = (top && bottom) ? 'both' : (top ? 'above' : 'below');
  data.cb5HalfRowsAbove = top || 1;
  data.cb5HalfRowsBelow = bottom || 1;
  // A drawn screen's part keeps the panels inside it, moved to the part's own origin
  if(isDrawn) {
    data.freePanels = base.freePanels.filter(fp => fp.gx >= c0 && fp.gx < c1 && fp.gy >= r0 && fp.gy < r1)
      .map(fp => ({type: fp.type, gx: fp.gx - c0, gy: fp.gy - r0}));
    data.freeDataPaths = (base.freeDataPaths || [])
      .map(p => ({line: p.line, panels: p.panels.map(rekey).filter(Boolean)}))
      .filter(p => p.panels.length);
  }
  data.split = null;
  data.splitColOffset = c0;
  data.splitRowOffset = r0;
  Object.defineProperty(data, 'canvasX', { get: () => part.x, set: v => { part.x = v; }, enumerable: true });
  Object.defineProperty(data, 'canvasY', { get: () => part.y, set: v => { part.y = v; }, enumerable: true });

  const view = Object.create(screen);
  view.name = `${screen.name} · ${k + 1}/${split.parts.length}`;
  view.data = data;
  view.visible = true;
  view.splitItemId = `${screenId}#${k}`;
  return view;
}

// What the open canvas shows: every visible whole screen, plus the parts of split screens
// that sit on this canvas.
function canvasItemsOnCurrentCanvas() {
  return canvasItemsOn(currentCanvasId);
}

// The same for any canvas. The open canvas's visibility is the live per-screen flag; any
// other canvas uses what it saved.
function canvasItemsOn(canvasId) {
  const items = [];
  const saved = (canvases[canvasId] && canvases[canvasId].data && canvases[canvasId].data.screenVisibility) || {};
  getScreenIdsInOrder().forEach(id => {
    const screen = screens[id];
    if(!screen) return;
    const visible = canvasId === currentCanvasId ? screen.visible : !!saved[id];
    if(!visible) return;
    const split = screen.data.split;
    if(split) {
      split.parts.forEach((part, k) => { if(part.canvasId === canvasId) items.push(freeCanvasItem(splitPartView(id, k))); });
    } else {
      items.push(freeCanvasItem(screen));
    }
  });
  return items;
}

// A screen as it sits on the open canvas: the screen itself, or — when it is split —
// its part on this canvas (each part has its own canvas), or null when it has none here.
// For exports that draw screens one by one rather than copying the canvas.
function canvasItemForScreen(screenId) {
  const screen = screens[screenId];
  if(!screen) return null;
  const split = screen.data.split;
  if(!split) return freeCanvasItem(screen);
  const k = split.parts.findIndex(p => p.canvasId === currentCanvasId);
  return k >= 0 ? freeCanvasItem(splitPartView(screenId, k)) : null;
}

// The canvas a screen is on: the first in tab order that shows it (a split screen's first
// part's), or null when no canvas shows it. Each canvas feeds its own processor.
function screenCanvasId(screenId) {
  const screen = screens[screenId];
  if(!screen) return null;
  const split = screen.data.split;
  if(split) return split.parts.length ? split.parts[0].canvasId : null;
  return getCanvasIdsInOrder().find(cid => cid === currentCanvasId
    ? !!screen.visible
    : !!((canvases[cid].data && canvases[cid].data.screenVisibility) || {})[screenId]) || null;
}

// Put a screen on this canvas only. Its data moves to that canvas's processor, so the
// ports pinned on its panels are let go and fill again there — all but keepPanels, the
// panels an assignment has just placed.
function moveScreenToCanvas(screenId, canvasId, keepPanels) {
  if(!screens[screenId] || !canvases[canvasId]) return;
  Object.keys(canvases).forEach(cid => {
    if(!canvases[cid].data.screenVisibility) canvases[cid].data.screenVisibility = {};
    canvases[cid].data.screenVisibility[screenId] = cid === canvasId;
  });
  screens[screenId].visible = canvasId === currentCanvasId;
  const keep = new Set(keepPanels || []);
  const destMap = dataDestMapFor(screenId);
  [...destMap.keys()].forEach(k => { if(!keep.has(k)) destMap.delete(k); });
}

// Id a canvas item is selected / dragged by: the screen id, or "screenId#part"
function canvasItemId(item) {
  return item.splitItemId || item.id;
}

// The screen or part view behind a canvas item id
function canvasItem(itemId) {
  if(!itemId) return null;
  const [screenId, k] = String(itemId).split('#');
  const screen = screens[screenId];
  if(!screen) return null;
  if(k === undefined) return freeCanvasItem(screen);
  const split = screen.data.split;
  return (split && split.parts[Number(k)]) ? freeCanvasItem(splitPartView(screenId, Number(k))) : null;
}

// A new canvas for a part, matching the size of the canvas the split starts on
function createSplitCanvas(sizeFromCanvasId) {
  canvasIdCounter++;
  const canvasId = `canvas_${canvasIdCounter}`;
  const data = getDefaultCanvasData();
  data.splitMade = true;
  Object.keys(screens).forEach(sid => { data.screenVisibility[sid] = false; });
  const from = canvases[sizeFromCanvasId];
  if(from) {
    const isOpen = sizeFromCanvasId === currentCanvasId;
    data.canvasSize = isOpen ? (document.getElementById('canvasSize')?.value || from.data.canvasSize) : from.data.canvasSize;
    data.customCanvasWidth = from.data.customCanvasWidth;
    data.customCanvasHeight = from.data.customCanvasHeight;
  }
  canvases[canvasId] = { id: canvasId, name: `Canvas ${Object.keys(canvases).length + 1}`, data };
  return canvasId;
}

// Place the parts so the screen reads as one seamless image across the canvases: along a
// split axis the first part sits flush against the far edge of the input (the canvas, or
// the processor's input when that is smaller) and later parts start at 0, so leaving
// canvas 1 on the right is entering canvas 2 on the left. Along an axis that isn't split,
// parts keep the screen's own position.
function layoutSplitParts(screenId) {
  const screen = screens[screenId];
  const split = screen.data.split;
  const allPanels = getAllPanels();
  const p = allPanels[screen.data.panelType];
  if(!p) return;
  const fit = screenCanvasFit(screenId);
  split.parts.forEach((part, k) => {
    const { ci, ri } = splitPartRange(split, k);
    // A drawn screen's part measures on its cell grid (see freeCellData)
    const view = freeCanvasItem(splitPartView(screenId, k));
    const pp = view.data.freeCellPanel || p;
    const halfP = allPanels[halfPanelTypeOf(screen.data.panelType)];
    const partW = screenPixelColGeo(view.data, pp).width;
    const partH = cb5RowGeometry(view.data.panelsHigh, getCB5HalfRows(view.data, view.data.panelType),
      pp.res_y, halfP ? halfP.res_y : pp.res_y).height;
    const size = canvasPixelSize(part.canvasId);
    const edgeX = (fit && isFinite(fit.limitW)) ? Math.min(fit.limitW, size.width) : size.width;
    const edgeY = (fit && isFinite(fit.limitH)) ? Math.min(fit.limitH, size.height) : size.height;
    part.x = split.cols.length > 1 ? (ci === 0 ? Math.max(0, edgeX - partW) : 0) : (screen.data.canvasX || 0);
    part.y = split.rows.length > 1 ? (ri === 0 ? Math.max(0, edgeY - partH) : 0) : (screen.data.canvasY || 0);
  });
}

// A split screen is switched on in each of its parts' canvases (and nowhere else); it
// counts as visible here when a part sits on the open canvas.
function applySplitVisibility(screenId) {
  const screen = screens[screenId];
  const partCanvases = new Set(screen.data.split.parts.map(p => p.canvasId));
  Object.keys(canvases).forEach(cid => {
    const d = canvases[cid].data;
    if(!d.screenVisibility) d.screenVisibility = {};
    d.screenVisibility[screenId] = partCanvases.has(cid);
  });
  screen.visible = partCanvases.has(currentCanvasId);
}

// Bring one screen's split in line with what it needs: split it when it no longer fits,
// re-split when its size or part count changed (user-edited part sizes survive otherwise),
// and remove the split once it fits again. A screen switched off on every canvas is left
// alone. Returns true when anything changed.
function syncScreenSplit(screenId) {
  const screen = screens[screenId];
  if(!screen || !screen.data) return false;
  const split = screen.data.split;
  const fit = screenCanvasFit(screenId);

  if(!fit || fit.parts < 2) {
    if(!split) return false;
    const home = split.parts[0].canvasId;
    delete screen.data.split;
    Object.keys(canvases).forEach(cid => {
      const d = canvases[cid].data;
      if(d.screenVisibility) d.screenVisibility[screenId] = cid === home;
    });
    screen.visible = home === currentCanvasId;
    return true;
  }

  const sum = arr => arr.reduce((a, b) => a + b, 0);
  // A new canvas size re-splits (and re-places) the parts; a split saved before the size was
  // recorded keeps its parts and records it now
  const sameCanvasSize = split && (split.limitW === undefined ||
    (split.limitW === fit.limitW && split.limitH === fit.limitH));
  if(split && sameCanvasSize && split.cols.length === fit.colSizes.length && split.rows.length === fit.rowSizes.length &&
     sum(split.cols) === sum(fit.colSizes) && sum(split.rows) === sum(fit.rowSizes) &&
     split.parts.every(p => canvases[p.canvasId])) {
    split.limitW = fit.limitW;
    split.limitH = fit.limitH;
    return false;
  }

  // Start from the first part's canvas (or the screen's own canvas) — or, if that canvas
  // was deleted, the first canvas any part is still on
  const home = (split ? split.parts.map(p => p.canvasId) : Object.keys(canvases).filter(cid =>
    canvases[cid].data.screenVisibility && canvases[cid].data.screenVisibility[screenId])).find(cid => canvases[cid]);
  if(!home) return false;

  // Each part keeps the canvas it had; otherwise it takes a canvas nothing is on (such as
  // one an earlier split left behind) before a new canvas is made
  const previous = split ? split.parts : [];
  const used = new Set([home]);
  const isEmpty = cid => !Object.values(canvases[cid].data.screenVisibility || {}).some(Boolean);
  const parts = [];
  for(let k = 0; k < fit.parts; k++) {
    let canvasId = home;
    if(k > 0) {
      canvasId = (previous[k] && canvases[previous[k].canvasId] && !used.has(previous[k].canvasId))
        ? previous[k].canvasId
        : (getCanvasIdsInOrder().find(cid => !used.has(cid) && isEmpty(cid)) || createSplitCanvas(home));
    }
    used.add(canvasId);
    parts.push({ canvasId, x: 0, y: 0 });
  }
  screen.data.split = { cols: fit.colSizes.slice(), rows: fit.rowSizes.slice(), parts, limitW: fit.limitW, limitH: fit.limitH };
  layoutSplitParts(screenId);
  applySplitVisibility(screenId);
  return true;
}

// Every screen's split, then the tabs and table if any canvas or part changed
function syncScreenSplits() {
  let changed = false;
  Object.keys(screens).forEach(id => { if(syncScreenSplit(id)) changed = true; });
  // Canvases a split made are removed once nothing is on them
  Object.keys(canvases).forEach(cid => {
    if(!canvases[cid].data.splitMade || Object.keys(canvases).length <= 1 || canvasItemsOn(cid).length) return;
    delete canvases[cid];
    if(currentCanvasId === cid) {
      currentCanvasId = getCanvasIdsInOrder()[0];
      loadCanvasData(currentCanvasId);
    }
    changed = true;
  });
  if(changed) {
    // Data lines and processors are worked out per part, so the cached plan is stale
    if(typeof invalidateDataPortPlan === 'function') invalidateDataPortPlan();
    if(typeof renderCanvasTabs === 'function') renderCanvasTabs();
    if(typeof renderRasterScreenTable === 'function') renderRasterScreenTable();
  }
  return changed;
}

// Draw selection highlight on canvas without full redraw
function drawSelectionHighlight() {
  const selectedScreen = canvasItem(selectedCanvasScreenId);
  if(!selectedScreen) return;

  const allPanels = getAllPanels();
  const canvas = document.getElementById('canvasView');
  if(!canvas) return;
  const ctx = canvas.getContext('2d');

  if(!selectedScreen.visible) return;

  const screenData = selectedScreen.data;
  const panelType = screenData.panelType || 'CB5_MKII';
  const p = screenData.freeCellPanel || allPanels[panelType];

  if(!p || !p.res_x || !p.res_y || !screenData.panelsWide || !screenData.panelsHigh) return;

  const offsetX = screenData.canvasX || 0;
  const offsetY = screenData.canvasY || 0;

  // Check if CB5 half panel row is enabled for this screen
  const _halfRows = getCB5HalfRows(screenData, panelType);
  const hasCB5HalfRow = _halfRows.top + _halfRows.bottom > 0;

  // Calculate wall resolution accounting for CB5 half panels
  let wallResX, wallResY;
  if(hasCB5HalfRow) {
    const halfPanel = allPanels[halfPanelTypeOf(panelType)];
    wallResX = screenPixelColGeo(screenData, p).width;
    wallResY = screenData.panelsHigh * p.res_y + (_halfRows.top + _halfRows.bottom) * halfPanel.res_y;
  } else {
    wallResX = screenPixelColGeo(screenData, p).width;
    wallResY = screenData.panelsHigh * p.res_y;
  }
  
  // Draw thick cyan highlight border
  ctx.strokeStyle = '#00FFFF';
  ctx.lineWidth = 6;
  ctx.setLineDash([]);
  ctx.strokeRect(offsetX - 3, offsetY - 3, wallResX + 6, wallResY + 6);
  
  // Draw inner white border for contrast
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2;
  ctx.strokeRect(offsetX - 6, offsetY - 6, wallResX + 12, wallResY + 12);
}

// Helper function to detect which screen is clicked
function getScreenAtPosition(mouseX, mouseY) {
  const allPanels = getAllPanels();

  // Check screens (and split parts) in reverse order (top screen first)
  const items = canvasItemsOnCurrentCanvas().reverse();

  for(const screen of items) {

    const screenData = screen.data;
    const panelType = screenData.panelType || 'CB5_MKII';
    const p = screenData.freeCellPanel || allPanels[panelType];

    if(!p || !p.res_x || !p.res_y) continue;

    const pw = screenData.panelsWide || 0;
    const ph = screenData.panelsHigh || 0;

    if(pw === 0 || ph === 0) continue;

    // Check if CB5 half panel row is enabled for this screen
    const _halfRows = getCB5HalfRows(screenData, panelType);
    const hasCB5HalfRow = _halfRows.top + _halfRows.bottom > 0;

    // Calculate wall resolution accounting for CB5 half panels
    let wallResX, wallResY;
    if(hasCB5HalfRow) {
      const halfPanel = allPanels[halfPanelTypeOf(panelType)];
      wallResX = screenPixelColGeo(screenData, p).width;
      wallResY = ph * p.res_y + (_halfRows.top + _halfRows.bottom) * halfPanel.res_y;
    } else {
      wallResX = screenPixelColGeo(screenData, p).width;
      wallResY = ph * p.res_y;
    }
    
    const offsetX = screenData.canvasX || 0;
    const offsetY = screenData.canvasY || 0;
    
    // Check if click is within this screen's bounds
    if(mouseX >= offsetX && mouseX <= offsetX + wallResX &&
       mouseY >= offsetY && mouseY <= offsetY + wallResY) {
      return canvasItemId(screen);
    }
  }
  
  return null;
}


// Flag to prevent duplicate event listener setup
let canvasInteractivityInitialized = false;

function setupCanvasViewInteractivity() {
  const canvas = document.getElementById('canvasView');
  if(!canvas) return;

  // Prevent duplicate event listeners - only setup once
  if(canvasInteractivityInitialized) return;
  canvasInteractivityInitialized = true;

  canvas.style.cursor = 'grab';
  canvas.tabIndex = 0; // Make canvas focusable
  
  // Add click to focus for keyboard controls
  canvas.addEventListener('click', function(e) {
    canvas.focus();
    canvasViewFocused = true;
  });
  
  canvas.addEventListener('focus', function(e) {
    canvasViewFocused = true;
    // Save original state when focusing
    const ctx = canvas.getContext('2d');
    canvasViewOriginalImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  });
  
  canvas.addEventListener('blur', function(e) {
    canvasViewFocused = false;
    canvasViewOriginalImageData = null;
    canvasViewKeyPressed.clear();
    if(canvasViewKeyInterval) {
      clearInterval(canvasViewKeyInterval);
      canvasViewKeyInterval = null;
    }
  });
  
  // Keyboard arrow controls
  canvas.addEventListener('keydown', function(e) {
    if(!canvasViewFocused) return;
    
    if(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      
      // Only move if this key wasn't already pressed (prevents repeat events)
      if(!canvasViewKeyPressed.has(e.key)) {
        canvasViewKeyPressed.add(e.key);
        moveCanvasWithKeys(); // Move once per key press
      }
    }
  });
  
  canvas.addEventListener('keyup', function(e) {
    if(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault();
      canvasViewKeyPressed.delete(e.key);
      
      // If no more arrow keys pressed, do final redraw with selection highlight
      if(canvasViewKeyPressed.size === 0) {
        // Debounce the redraw - only redraw after 300ms of no key presses
        if(canvasViewRedrawTimeout) {
          clearTimeout(canvasViewRedrawTimeout);
        }
        canvasViewRedrawTimeout = setTimeout(function() {
          showCanvasView();
          // Re-draw selection highlight if there's a selected screen
          if(selectedCanvasScreenId) {
            drawSelectionHighlight();
          }
          // Sync the screen table in raster mode and on the canvas view
          if((currentAppMode === 'raster' || currentMobileView === 'canvas') && typeof renderRasterScreenTable === 'function') {
            renderRasterScreenTable();
          }
          // Sync toolbar position in all canvas modes
          if(typeof syncRasterToolbarPosition === 'function') syncRasterToolbarPosition();
        }, 300);
      }
    }
  });
  
  function moveCanvasWithKeys() {
    if(canvasViewKeyPressed.size === 0) return;
    
    // Determine which screen to move: selected screen or current screen
    const screenToMove = selectedCanvasScreenId || currentScreenId;
    const moveItem = canvasItem(screenToMove);
    if(!moveItem) return;
    
    // Get increment value directly - this is the exact pixel amount to move
    const increment = parseInt(document.getElementById('arrowKeyIncrement').value) || 10;
    
    // Get current position from the screen data
    let currentX = moveItem.data.canvasX || 0;
    let currentY = moveItem.data.canvasY || 0;
    
    // Apply movement for each pressed key
    if(canvasViewKeyPressed.has('ArrowLeft')) {
      currentX -= increment;
    }
    if(canvasViewKeyPressed.has('ArrowRight')) {
      currentX += increment;
    }
    if(canvasViewKeyPressed.has('ArrowUp')) {
      currentY -= increment;
    }
    if(canvasViewKeyPressed.has('ArrowDown')) {
      currentY += increment;
    }
    
    // Update the screen's position
    moveItem.data.canvasX = currentX;
    moveItem.data.canvasY = currentY;
    
    // Update the input values
    document.getElementById('canvasX').value = currentX;
    document.getElementById('canvasY').value = currentY;
    
    // If moving current screen, also update global variables
    if(screenToMove === currentScreenId) {
      canvasOffsetX = currentX;
      canvasOffsetY = currentY;
    }
    
    // Save state after moving
    saveState();
    
    // Redraw the canvas to show updated position
    showCanvasView();
    
    // Re-draw selection highlight if there's a selected screen
    if(selectedCanvasScreenId) {
      drawSelectionHighlight();
    }
  }
  
  function drawCanvasPreviewWithGuides(newOffsetX, newOffsetY, snapMode) {
    const screen = canvasItem(draggedScreenId);
    if(!screen) return;

    const allPanels = getAllPanels();
    const screenData = screen.data;
    const panelType = screenData.panelType || 'CB5_MKII';
    const p = screenData.freeCellPanel || allPanels[panelType];
    if(!p || !p.res_x || !p.res_y) return;

    const pw = screenData.panelsWide || 0;
    const ph = screenData.panelsHigh || 0;

    // Check if CB5 half panel row is enabled for this screen
    const _halfRows = getCB5HalfRows(screenData, panelType);
    const hasCB5HalfRow = _halfRows.top + _halfRows.bottom > 0;

    // Calculate wall resolution accounting for CB5 half panels
    let wallResX, wallResY;
    if(hasCB5HalfRow) {
      const halfPanel = allPanels[halfPanelTypeOf(panelType)];
      wallResX = screenPixelColGeo(screenData, p).width;
      wallResY = ph * p.res_y + (_halfRows.top + _halfRows.bottom) * halfPanel.res_y;
    } else {
      wallResX = screenPixelColGeo(screenData, p).width;
      wallResY = ph * p.res_y;
    }
    
    const pixelWidth = p.res_x;
    const pixelHeight = p.res_y;
    const ctx = canvas.getContext('2d');
    const canvasWidth = canvas.width;
    const canvasHeight = canvas.height;
    
    // Restore original image
    if(canvasViewOriginalImageData) {
      ctx.putImageData(canvasViewOriginalImageData, 0, 0);
    }
    
    // Draw snap guide lines if in markers mode - YELLOW and THICKER
    if(snapMode === 'markers') {
      ctx.strokeStyle = '#FFFF00';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 4]);
      
      // Vertical guide lines - edges (0, 1) and center (1/2)
      const xPositions = [0, 1/2, 1];
      xPositions.forEach(ratio => {
        const x = canvasWidth * ratio;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, canvasHeight);
        ctx.stroke();
      });
      
      // Horizontal guide lines - edges (0, 1) and center (1/2)
      const yPositions = [0, 1/2, 1];
      yPositions.forEach(ratio => {
        const y = canvasHeight * ratio;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvasWidth, y);
        ctx.stroke();
      });
      
      ctx.setLineDash([]);
    }
    
    // Draw wall preview outline (solid green, THICKER)
    ctx.strokeStyle = '#00FF00';
    ctx.lineWidth = 5;
    ctx.setLineDash([]);
    ctx.strokeRect(newOffsetX, newOffsetY, wallResX, wallResY);
    
    // Draw X pattern across the wall
    ctx.strokeStyle = '#00FF00';
    ctx.lineWidth = 3;
    ctx.beginPath();
    // Top-left to bottom-right
    ctx.moveTo(newOffsetX, newOffsetY);
    ctx.lineTo(newOffsetX + wallResX, newOffsetY + wallResY);
    // Top-right to bottom-left
    ctx.moveTo(newOffsetX + wallResX, newOffsetY);
    ctx.lineTo(newOffsetX, newOffsetY + wallResY);
    ctx.stroke();
    
    // Draw corner panels (one panel at each corner)
    ctx.strokeStyle = '#00FF00';
    ctx.lineWidth = 3;
    
    // Top-left panel
    if(newOffsetX + pixelWidth > 0 && newOffsetY + pixelHeight > 0) {
      ctx.strokeRect(newOffsetX, newOffsetY, pixelWidth, pixelHeight);
    }
    
    // Top-right panel
    if(newOffsetX + wallResX - pixelWidth < canvasWidth && newOffsetY + pixelHeight > 0) {
      ctx.strokeRect(newOffsetX + wallResX - pixelWidth, newOffsetY, pixelWidth, pixelHeight);
    }
    
    // Bottom-left panel
    if(newOffsetX + pixelWidth > 0 && newOffsetY + wallResY - pixelHeight < canvasHeight) {
      ctx.strokeRect(newOffsetX, newOffsetY + wallResY - pixelHeight, pixelWidth, pixelHeight);
    }
    
    // Bottom-right panel
    if(newOffsetX + wallResX - pixelWidth < canvasWidth && newOffsetY + wallResY - pixelHeight < canvasHeight) {
      ctx.strokeRect(newOffsetX + wallResX - pixelWidth, newOffsetY + wallResY - pixelHeight, pixelWidth, pixelHeight);
    }
    
    // Draw center lines through the wall (yellow)
    const centerX = newOffsetX + wallResX / 2;
    const centerY = newOffsetY + wallResY / 2;
    
    ctx.strokeStyle = '#FFFF00';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 3]);
    
    // Vertical center line
    ctx.beginPath();
    ctx.moveTo(centerX, newOffsetY);
    ctx.lineTo(centerX, newOffsetY + wallResY);
    ctx.stroke();
    
    // Horizontal center line
    ctx.beginPath();
    ctx.moveTo(newOffsetX, centerY);
    ctx.lineTo(newOffsetX + wallResX, centerY);
    ctx.stroke();
    
    ctx.setLineDash([]);
    
    // Draw center crosshair for markers mode
    if(snapMode === 'markers') {
      if(centerX >= 0 && centerX <= canvasWidth && centerY >= 0 && centerY <= canvasHeight) {
        ctx.strokeStyle = '#FFFF00';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(centerX, centerY, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  
  canvas.addEventListener('mousedown', function(e) {
    // Only handle left mouse button (button === 0) for screen selection/dragging
    // Middle mouse button (button === 1) is handled by initCanvasPanning for panning
    if(e.button !== 0) return;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mouseX = (e.clientX - rect.left) * scaleX;
    const mouseY = (e.clientY - rect.top) * scaleY;

    // Detect which screen was clicked
    const clickedScreenId = getScreenAtPosition(mouseX, mouseY);
    
    if(clickedScreenId) {
      const screen = canvasItem(clickedScreenId);
      const offsetX = screen.data.canvasX || 0;
      const offsetY = screen.data.canvasY || 0;
      
      // Set as selected screen IMMEDIATELY
      selectedCanvasScreenId = clickedScreenId;
      
      // Update X/Y input boxes to show selected screen's position
      document.getElementById('canvasX').value = offsetX;
      document.getElementById('canvasY').value = offsetY;
      
      draggedScreenId = clickedScreenId;
      canvasViewDragging = true;
      canvasViewDragStartX = mouseX;
      canvasViewDragStartY = mouseY;
      canvasViewStartOffsetX = offsetX;
      canvasViewStartOffsetY = offsetY;
      
      // Focus the canvas
      canvas.focus();
      
      // Use cached canvas image for instant highlight (no full redraw)
      const ctx = canvas.getContext('2d');
      if(cachedCanvasImageData) {
        ctx.putImageData(cachedCanvasImageData, 0, 0);
      }
      drawSelectionHighlight();
      updateCanvasInfoDisplay();

      // Save this state (with highlight) for drag preview
      canvasViewOriginalImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

      canvas.style.cursor = 'grabbing';
      e.preventDefault();
    } else {
      // Clicked on empty area - deselect
      if(selectedCanvasScreenId) {
        selectedCanvasScreenId = null;
        updateCanvasInfoDisplay();
        // Restore cached image without highlight
        const ctx = canvas.getContext('2d');
        if(cachedCanvasImageData) {
          ctx.putImageData(cachedCanvasImageData, 0, 0);
        }
      }
    }
  });
  
  canvas.addEventListener('mousemove', function(e) {
    if(!canvasViewDragging || !draggedScreenId) return;

    const allPanels = getAllPanels();
    const screen = canvasItem(draggedScreenId);
    if(!screen) return;

    const screenData = screen.data;
    const panelType = screenData.panelType || 'CB5_MKII';
    const p = screenData.freeCellPanel || allPanels[panelType];
    if(!p || !p.res_x || !p.res_y) return;

    const pw = screenData.panelsWide || 0;
    const ph = screenData.panelsHigh || 0;

    // Check if CB5 half panel row is enabled for this screen
    const _halfRows = getCB5HalfRows(screenData, panelType);
    const hasCB5HalfRow = _halfRows.top + _halfRows.bottom > 0;

    // Calculate wall resolution accounting for CB5 half panels
    let wallResX, wallResY;
    if(hasCB5HalfRow) {
      const halfPanel = allPanels[halfPanelTypeOf(panelType)];
      wallResX = screenPixelColGeo(screenData, p).width;
      wallResY = ph * p.res_y + (_halfRows.top + _halfRows.bottom) * halfPanel.res_y;
    } else {
      wallResX = screenPixelColGeo(screenData, p).width;
      wallResY = ph * p.res_y;
    }
    
    const pixelWidth = p.res_x;
    const pixelHeight = p.res_y;
    
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mouseX = (e.clientX - rect.left) * scaleX;
    const mouseY = (e.clientY - rect.top) * scaleY;
    
    const deltaX = mouseX - canvasViewDragStartX;
    const deltaY = mouseY - canvasViewDragStartY;
    
    let newOffsetX = canvasViewStartOffsetX + deltaX;
    let newOffsetY = canvasViewStartOffsetY + deltaY;
    
    // Get snap mode (checkbox)
    const snapEnabled = snapModeEnabled;
    const snapMode = snapEnabled ? 'markers' : 'none';
    // Snap threshold in canvas pixels - larger on mobile for better feel
    // On a 4K canvas (3840px), 80px is about 2% of width - feels firm
    const isMobile = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const snapThreshold = isMobile ? 80 : 30;
    
    if(snapMode === 'markers') {
      // Snap to canvas position markers - now snaps edges and center only
      const canvasWidth = canvas.width;
      const canvasHeight = canvas.height;
      
      // Calculate all wall positions
      const wallLeft = newOffsetX;
      const wallRight = newOffsetX + wallResX;
      const wallTop = newOffsetY;
      const wallBottom = newOffsetY + wallResY;
      const wallCenterX = newOffsetX + wallResX / 2;
      const wallCenterY = newOffsetY + wallResY / 2;
      
      // X-axis markers - center only
      const xMarkers = [
        canvasWidth / 2            // Center
      ];
      
      // X-axis edge markers (prioritized)
      const xEdgeMarkers = [
        0,                          // Left edge
        canvasWidth                 // Right edge
      ];
      
      // Y-axis markers - center only
      const yMarkers = [
        canvasHeight / 2           // Center
      ];
      
      // Y-axis edge markers (prioritized)
      const yEdgeMarkers = [
        0,                          // Top edge
        canvasHeight                // Bottom edge
      ];
      
      // Find best X snap (check left edge, right edge, and center)
      let bestXSnap = null;
      let minXDist = Infinity;
      
      // First check center marker
      xMarkers.forEach(marker => {
        // Check left edge
        const leftDist = Math.abs(wallLeft - marker);
        if(leftDist < minXDist && leftDist < snapThreshold) {
          minXDist = leftDist;
          bestXSnap = {marker: marker, edge: 'left'};
        }
        
        // Check right edge
        const rightDist = Math.abs(wallRight - marker);
        if(rightDist < minXDist && rightDist < snapThreshold) {
          minXDist = rightDist;
          bestXSnap = {marker: marker, edge: 'right'};
        }
        
        // Check center
        const centerDist = Math.abs(wallCenterX - marker);
        if(centerDist < minXDist && centerDist < snapThreshold) {
          minXDist = centerDist;
          bestXSnap = {marker: marker, edge: 'center'};
        }
      });
      
      // Then check edge markers with priority (they override fractional if within threshold)
      xEdgeMarkers.forEach(marker => {
        // Check left edge - prioritized
        const leftDist = Math.abs(wallLeft - marker);
        if(leftDist < snapThreshold) {
          if(!bestXSnap || leftDist <= minXDist) {
            minXDist = leftDist;
            bestXSnap = {marker: marker, edge: 'left', priority: true};
          }
        }
        
        // Check right edge - prioritized
        const rightDist = Math.abs(wallRight - marker);
        if(rightDist < snapThreshold) {
          if(!bestXSnap || rightDist <= minXDist) {
            minXDist = rightDist;
            bestXSnap = {marker: marker, edge: 'right', priority: true};
          }
        }
        
        // Check center
        const centerDist = Math.abs(wallCenterX - marker);
        if(centerDist < snapThreshold) {
          if(!bestXSnap || centerDist <= minXDist) {
            minXDist = centerDist;
            bestXSnap = {marker: marker, edge: 'center', priority: true};
          }
        }
      });
      
      // Apply X snap
      if(bestXSnap) {
        if(bestXSnap.edge === 'left') {
          newOffsetX = bestXSnap.marker;
        } else if(bestXSnap.edge === 'right') {
          newOffsetX = bestXSnap.marker - wallResX;
        } else if(bestXSnap.edge === 'center') {
          newOffsetX = bestXSnap.marker - wallResX / 2;
        }
      }
      
      // Find best Y snap (check top edge, bottom edge, and center)
      let bestYSnap = null;
      let minYDist = Infinity;
      
      // First check center marker
      yMarkers.forEach(marker => {
        // Check top edge
        const topDist = Math.abs(wallTop - marker);
        if(topDist < minYDist && topDist < snapThreshold) {
          minYDist = topDist;
          bestYSnap = {marker: marker, edge: 'top'};
        }
        
        // Check bottom edge
        const bottomDist = Math.abs(wallBottom - marker);
        if(bottomDist < minYDist && bottomDist < snapThreshold) {
          minYDist = bottomDist;
          bestYSnap = {marker: marker, edge: 'bottom'};
        }
        
        // Check center
        const centerDist = Math.abs(wallCenterY - marker);
        if(centerDist < minYDist && centerDist < snapThreshold) {
          minYDist = centerDist;
          bestYSnap = {marker: marker, edge: 'center'};
        }
      });
      
      // Then check edge markers with priority (they override fractional if within threshold)
      yEdgeMarkers.forEach(marker => {
        // Check top edge - prioritized
        const topDist = Math.abs(wallTop - marker);
        if(topDist < snapThreshold) {
          if(!bestYSnap || topDist <= minYDist) {
            minYDist = topDist;
            bestYSnap = {marker: marker, edge: 'top', priority: true};
          }
        }
        
        // Check bottom edge - prioritized
        const bottomDist = Math.abs(wallBottom - marker);
        if(bottomDist < snapThreshold) {
          if(!bestYSnap || bottomDist <= minYDist) {
            minYDist = bottomDist;
            bestYSnap = {marker: marker, edge: 'bottom', priority: true};
          }
        }
        
        // Check center
        const centerDist = Math.abs(wallCenterY - marker);
        if(centerDist < snapThreshold) {
          if(!bestYSnap || centerDist <= minYDist) {
            minYDist = centerDist;
            bestYSnap = {marker: marker, edge: 'center', priority: true};
          }
        }
      });
      
      // Apply Y snap
      if(bestYSnap) {
        if(bestYSnap.edge === 'top') {
          newOffsetY = bestYSnap.marker;
        } else if(bestYSnap.edge === 'bottom') {
          newOffsetY = bestYSnap.marker - wallResY;
        } else if(bestYSnap.edge === 'center') {
          newOffsetY = bestYSnap.marker - wallResY / 2;
        }
      }
    }
    
    // Screen-to-screen snapping - snap to other visible screens' edges
    if(snapEnabled) {
      const screenSnapThreshold = isMobile ? 100 : 40; // Larger on mobile for better feel
      
      // Calculate current wall bounds
      const wallLeft = newOffsetX;
      const wallRight = newOffsetX + wallResX;
      const wallTop = newOffsetY;
      const wallBottom = newOffsetY + wallResY;
      
      let bestScreenXSnap = null;
      let minScreenXDist = Infinity;
      let bestScreenYSnap = null;
      let minScreenYDist = Infinity;
      
      // Check against all other visible screens
      canvasItemsOnCurrentCanvas().forEach(otherScreen => {
        if(canvasItemId(otherScreen) === draggedScreenId) return; // Skip self
        
        const otherData = otherScreen.data;
        const otherPanelType = otherData.panelType || 'CB5_MKII';
        const allPanelsSnap = getAllPanels();
        const otherPanel = otherData.freeCellPanel || allPanelsSnap[otherPanelType];
        
        if(!otherPanel || !otherPanel.res_x || !otherPanel.res_y) return;
        
        const otherPw = otherData.panelsWide || 0;
        const otherPh = otherData.panelsHigh || 0;
        
        if(otherPw === 0 || otherPh === 0) return;
        
        // Check if other screen has CB5 half panel row
        const otherHalfRows = getCB5HalfRows(otherData, otherPanelType);
        const otherHasCB5HalfRow = otherHalfRows.top + otherHalfRows.bottom > 0;
        
        let otherWallResX, otherWallResY;
        if(otherHasCB5HalfRow) {
          const halfPanel = getAllPanels()[halfPanelTypeOf(otherPanelType)];
          otherWallResX = screenPixelColGeo(otherData, otherPanel).width;
          otherWallResY = otherPh * otherPanel.res_y + (otherHalfRows.top + otherHalfRows.bottom) * halfPanel.res_y;
        } else {
          otherWallResX = screenPixelColGeo(otherData, otherPanel).width;
          otherWallResY = otherPh * otherPanel.res_y;
        }
        
        const otherLeft = otherData.canvasX || 0;
        const otherRight = otherLeft + otherWallResX;
        const otherTop = otherData.canvasY || 0;
        const otherBottom = otherTop + otherWallResY;
        
        // X-axis snapping: check if walls are vertically overlapping (or close)
        const verticalOverlap = !(wallBottom < otherTop - 50 || wallTop > otherBottom + 50);
        
        if(verticalOverlap) {
          // Snap dragged wall's right edge to other wall's left edge
          const rightToLeftDist = Math.abs(wallRight - otherLeft);
          if(rightToLeftDist < minScreenXDist && rightToLeftDist < screenSnapThreshold) {
            minScreenXDist = rightToLeftDist;
            bestScreenXSnap = { target: otherLeft, edge: 'right' };
          }
          
          // Snap dragged wall's left edge to other wall's right edge
          const leftToRightDist = Math.abs(wallLeft - otherRight);
          if(leftToRightDist < minScreenXDist && leftToRightDist < screenSnapThreshold) {
            minScreenXDist = leftToRightDist;
            bestScreenXSnap = { target: otherRight, edge: 'left' };
          }
          
          // Snap left edges together
          const leftToLeftDist = Math.abs(wallLeft - otherLeft);
          if(leftToLeftDist < minScreenXDist && leftToLeftDist < screenSnapThreshold) {
            minScreenXDist = leftToLeftDist;
            bestScreenXSnap = { target: otherLeft, edge: 'left' };
          }
          
          // Snap right edges together
          const rightToRightDist = Math.abs(wallRight - otherRight);
          if(rightToRightDist < minScreenXDist && rightToRightDist < screenSnapThreshold) {
            minScreenXDist = rightToRightDist;
            bestScreenXSnap = { target: otherRight, edge: 'right' };
          }
        }
        
        // Y-axis snapping: check if walls are horizontally overlapping (or close)
        const horizontalOverlap = !(wallRight < otherLeft - 50 || wallLeft > otherRight + 50);
        
        if(horizontalOverlap) {
          // Snap dragged wall's bottom edge to other wall's top edge
          const bottomToTopDist = Math.abs(wallBottom - otherTop);
          if(bottomToTopDist < minScreenYDist && bottomToTopDist < screenSnapThreshold) {
            minScreenYDist = bottomToTopDist;
            bestScreenYSnap = { target: otherTop, edge: 'bottom' };
          }
          
          // Snap dragged wall's top edge to other wall's bottom edge
          const topToBottomDist = Math.abs(wallTop - otherBottom);
          if(topToBottomDist < minScreenYDist && topToBottomDist < screenSnapThreshold) {
            minScreenYDist = topToBottomDist;
            bestScreenYSnap = { target: otherBottom, edge: 'top' };
          }
          
          // Snap top edges together
          const topToTopDist = Math.abs(wallTop - otherTop);
          if(topToTopDist < minScreenYDist && topToTopDist < screenSnapThreshold) {
            minScreenYDist = topToTopDist;
            bestScreenYSnap = { target: otherTop, edge: 'top' };
          }
          
          // Snap bottom edges together
          const bottomToBottomDist = Math.abs(wallBottom - otherBottom);
          if(bottomToBottomDist < minScreenYDist && bottomToBottomDist < screenSnapThreshold) {
            minScreenYDist = bottomToBottomDist;
            bestScreenYSnap = { target: otherBottom, edge: 'bottom' };
          }
        }
      });
      
      // Apply screen X snap (prioritize screen snapping over canvas markers)
      if(bestScreenXSnap) {
        if(bestScreenXSnap.edge === 'left') {
          newOffsetX = bestScreenXSnap.target;
        } else if(bestScreenXSnap.edge === 'right') {
          newOffsetX = bestScreenXSnap.target - wallResX;
        }
      }
      
      // Apply screen Y snap
      if(bestScreenYSnap) {
        if(bestScreenYSnap.edge === 'top') {
          newOffsetY = bestScreenYSnap.target;
        } else if(bestScreenYSnap.edge === 'bottom') {
          newOffsetY = bestScreenYSnap.target - wallResY;
        }
      }
    }
    
    // Update the dragged screen's canvas position
    const draggedItem = canvasItem(draggedScreenId);
    if(draggedItem) {
      draggedItem.data.canvasX = Math.round(newOffsetX);
      draggedItem.data.canvasY = Math.round(newOffsetY);

      // If this is the current screen, also update global variables
      if(draggedScreenId === currentScreenId) {
        canvasOffsetX = Math.round(newOffsetX);
        canvasOffsetY = Math.round(newOffsetY);
      }

      // Always update the X/Y input fields for the selected/dragged screen
      document.getElementById('canvasX').value = Math.round(newOffsetX);
      document.getElementById('canvasY').value = Math.round(newOffsetY);

      // Update coordinate display during drag
      updateCanvasInfoDisplay();
    }

    // Draw preview with snap guides
    drawCanvasPreviewWithGuides(newOffsetX, newOffsetY, snapMode);
  });
  
  canvas.addEventListener('mouseup', function(e) {
    if(canvasViewDragging) {
      const wasDraggingCurrentScreen = (draggedScreenId === currentScreenId);
      
      canvasViewDragging = false;
      draggedScreenId = null;
      canvas.style.cursor = 'grab';
      canvasViewOriginalImageData = null;
      
      // Only save current screen data if we weren't dragging the current screen
      // (to avoid overwriting the position we just set during drag)
      if(!wasDraggingCurrentScreen) {
        saveCurrentScreenData();
      }
      
      // Full redraw with actual content
      showCanvasView();

      // Re-draw selection highlight if there's a selected screen
      if(selectedCanvasScreenId) {
        drawSelectionHighlight();
        updateCanvasInfoDisplay();
      }

      // Save state after drag completes
      saveState();

      // Sync the screen table in raster mode and on the canvas view
      if((currentAppMode === 'raster' || currentMobileView === 'canvas') && typeof renderRasterScreenTable === 'function') {
        renderRasterScreenTable();
      }
      // Sync toolbar position in all canvas modes
      if(typeof syncRasterToolbarPosition === 'function') syncRasterToolbarPosition();
    }
  });

  canvas.addEventListener('mouseleave', function(e) {
    if(canvasViewDragging) {
      const wasDraggingCurrentScreen = (draggedScreenId === currentScreenId);

      canvasViewDragging = false;
      draggedScreenId = null;
      canvas.style.cursor = 'grab';
      canvasViewOriginalImageData = null;

      // Only save current screen data if we weren't dragging the current screen
      if(!wasDraggingCurrentScreen) {
        saveCurrentScreenData();
      }

      // Full redraw with actual content
      showCanvasView();

      // Re-draw selection highlight if there's a selected screen
      if(selectedCanvasScreenId) {
        drawSelectionHighlight();
      }

      // Sync the screen table in raster mode and on the canvas view
      if((currentAppMode === 'raster' || currentMobileView === 'canvas') && typeof renderRasterScreenTable === 'function') {
        renderRasterScreenTable();
      }
      // Sync toolbar position in all canvas modes
      if(typeof syncRasterToolbarPosition === 'function') syncRasterToolbarPosition();
      
      // Save state after drag completes
      saveState();
    }
  });

  // ===== TOUCH EVENT HANDLERS FOR MOBILE =====
  // Single finger = select/drag screens
  // Two-finger = pan and zoom (handled by initCanvasTouchPanZoom)
  let touchDragPending = false;
  let touchLastX = 0;
  let touchLastY = 0;

  canvas.addEventListener('touchstart', function(e) {
    // Only handle single-finger touch for screen selection/dragging
    // Two-finger gestures are handled by initCanvasTouchPanZoom for panning/zooming
    if(e.touches.length !== 1) return;

    const touch = e.touches[0];

    // Single finger always handles screen selection/dragging (at any zoom level)
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const touchX = (touch.clientX - rect.left) * scaleX;
    const touchY = (touch.clientY - rect.top) * scaleY;

    const clickedScreenId = getScreenAtPosition(touchX, touchY);

    if(clickedScreenId) {
      const screen = canvasItem(clickedScreenId);
      const offsetX = screen.data.canvasX || 0;
      const offsetY = screen.data.canvasY || 0;

      selectedCanvasScreenId = clickedScreenId;
      draggedScreenId = clickedScreenId;
      canvasViewDragging = true;
      canvasViewDragStartX = touchX;
      canvasViewDragStartY = touchY;
      canvasViewStartOffsetX = offsetX;
      canvasViewStartOffsetY = offsetY;

      // Update X/Y input boxes to show selected screen's position
      document.getElementById('canvasX').value = offsetX;
      document.getElementById('canvasY').value = offsetY;

      // Simple highlight without heavy operations
      const ctx = canvas.getContext('2d');
      if(cachedCanvasImageData) {
        ctx.putImageData(cachedCanvasImageData, 0, 0);
      }
      drawSelectionHighlight();
      updateCanvasInfoDisplay();

      e.preventDefault();
    } else if(selectedCanvasScreenId) {
      // Tapped empty area - deselect
      selectedCanvasScreenId = null;
      updateCanvasInfoDisplay();
      const ctx = canvas.getContext('2d');
      if(cachedCanvasImageData) {
        ctx.putImageData(cachedCanvasImageData, 0, 0);
      }
    }
  }, {passive: false});

  canvas.addEventListener('touchmove', function(e) {
    // Only handle single-finger for screen dragging
    // Two-finger panning is handled by initCanvasTouchPanZoom
    if(e.touches.length !== 1) return;

    // Handle screen dragging
    if(!canvasViewDragging || !draggedScreenId) return;

    const touch = e.touches[0];

    e.preventDefault();

    touchLastX = touch.clientX;
    touchLastY = touch.clientY;

    // Throttle updates using requestAnimationFrame
    if(!touchDragPending) {
      touchDragPending = true;
      requestAnimationFrame(function() {
        touchDragPending = false;
        if(!canvasViewDragging || !draggedScreenId) return;

        const screen = canvasItem(draggedScreenId);
        if(!screen) return;

        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const touchX = (touchLastX - rect.left) * scaleX;
        const touchY = (touchLastY - rect.top) * scaleY;

        const deltaX = touchX - canvasViewDragStartX;
        const deltaY = touchY - canvasViewDragStartY;

        let newOffsetX = Math.round(canvasViewStartOffsetX + deltaX);
        let newOffsetY = Math.round(canvasViewStartOffsetY + deltaY);

        // Apply snapping if enabled
        if(snapModeEnabled) {
          const allPanels = getAllPanels();
          const screenData = screen.data;
          const panelType = screenData.panelType || 'CB5_MKII';
          const p = screenData.freeCellPanel || allPanels[panelType];
          if(p && p.res_x && p.res_y) {
            const pw = screenData.panelsWide || 0;
            const ph = screenData.panelsHigh || 0;
            const wallResX = screenPixelColGeo(screenData, p).width;
            const wallResY = ph * p.res_y;
            // Touch is always mobile, use larger threshold for firm snapping
            const snapThreshold = 80;

            // Canvas edge and center snapping
            const canvasW = canvas.width;
            const canvasH = canvas.height;
            const wallCenterX = newOffsetX + wallResX / 2;
            const wallCenterY = newOffsetY + wallResY / 2;

            // X-axis snap to edges and center
            if(Math.abs(newOffsetX) < snapThreshold) newOffsetX = 0;
            else if(Math.abs(newOffsetX + wallResX - canvasW) < snapThreshold) newOffsetX = canvasW - wallResX;
            else if(Math.abs(wallCenterX - canvasW/2) < snapThreshold) newOffsetX = canvasW/2 - wallResX/2;

            // Y-axis snap to edges and center
            if(Math.abs(newOffsetY) < snapThreshold) newOffsetY = 0;
            else if(Math.abs(newOffsetY + wallResY - canvasH) < snapThreshold) newOffsetY = canvasH - wallResY;
            else if(Math.abs(wallCenterY - canvasH/2) < snapThreshold) newOffsetY = canvasH/2 - wallResY/2;

            // Screen-to-screen snapping
            canvasItemsOnCurrentCanvas().forEach(otherScreen => {
              if(canvasItemId(otherScreen) === draggedScreenId) return;

              const od = otherScreen.data;
              const opt = od.panelType || 'CB5_MKII';
              const allPanelsTouch = getAllPanels();
              const op = od.freeCellPanel || allPanelsTouch[opt];
              if(!op) return;

              const oResX = screenPixelColGeo(od, op).width;
              const oResY = (od.panelsHigh || 0) * op.res_y;
              const oX = od.canvasX || 0;
              const oY = od.canvasY || 0;

              // X snapping to other screen
              if(Math.abs(newOffsetX - (oX + oResX)) < snapThreshold) newOffsetX = oX + oResX;
              else if(Math.abs(newOffsetX + wallResX - oX) < snapThreshold) newOffsetX = oX - wallResX;
              else if(Math.abs(newOffsetX - oX) < snapThreshold) newOffsetX = oX;
              else if(Math.abs(newOffsetX + wallResX - (oX + oResX)) < snapThreshold) newOffsetX = oX + oResX - wallResX;

              // Y snapping to other screen
              if(Math.abs(newOffsetY - (oY + oResY)) < snapThreshold) newOffsetY = oY + oResY;
              else if(Math.abs(newOffsetY + wallResY - oY) < snapThreshold) newOffsetY = oY - wallResY;
              else if(Math.abs(newOffsetY - oY) < snapThreshold) newOffsetY = oY;
              else if(Math.abs(newOffsetY + wallResY - (oY + oResY)) < snapThreshold) newOffsetY = oY + oResY - wallResY;
            });
          }
        }

        // Update position
        screen.data.canvasX = newOffsetX;
        screen.data.canvasY = newOffsetY;

        // If this is the current screen, also update global variables
        if(draggedScreenId === currentScreenId) {
          canvasOffsetX = newOffsetX;
          canvasOffsetY = newOffsetY;
        }

        // Update coordinate display during drag
        updateCanvasInfoDisplay();

        // Simple redraw
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Draw all screens at their positions
        canvasItemsOnCurrentCanvas().forEach(s => {

          const d = s.data;
          const pt = d.panelType || 'CB5_MKII';
          const allPanelsDraw = getAllPanels();
          const panel = d.freeCellPanel || allPanelsDraw[pt];
          if(!panel) return;

          const pw = d.panelsWide || 0;
          const ph = d.panelsHigh || 0;
          if(pw <= 0 || ph <= 0) return;

          const resX = screenPixelColGeo(d, panel).width;
          const resY = ph * panel.res_y;
          const x = d.canvasX || 0;
          const y = d.canvasY || 0;

          // Draw screen rectangle
          ctx.fillStyle = s.color || '#10b981';
          ctx.globalAlpha = 0.3;
          ctx.fillRect(x, y, resX, resY);
          ctx.globalAlpha = 1.0;
          ctx.strokeStyle = s.color || '#10b981';
          ctx.lineWidth = 2;
          ctx.strokeRect(x, y, resX, resY);

          // Draw screen name
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 14px Arial';
          ctx.textAlign = 'center';
          ctx.fillText(s.name, x + resX/2, y + resY/2);
        });

        // Highlight selected screen
        const sel = canvasItem(selectedCanvasScreenId);
        if(sel) {
          const sd = sel.data;
          const spt = sd.panelType || 'CB5_MKII';
          const allPanelsSel = getAllPanels();
          const sp = sd.freeCellPanel || allPanelsSel[spt];
          if(sp) {
            const sx = sd.canvasX || 0;
            const sy = sd.canvasY || 0;
            const sw = screenPixelColGeo(sd, sp).width;
            const sh = (sd.panelsHigh || 0) * sp.res_y;
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 3;
            ctx.setLineDash([5, 5]);
            ctx.strokeRect(sx - 2, sy - 2, sw + 4, sh + 4);
            ctx.setLineDash([]);
          }
        }

        // Draw canvas boundary border
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 6;
        ctx.setLineDash([]);
        ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);

        // Draw yellow snap guide lines when snapping is enabled
        if(snapModeEnabled) {
          const canvasWidth = canvas.width;
          const canvasHeight = canvas.height;

          ctx.strokeStyle = '#FFFF00';
          ctx.lineWidth = 3;
          ctx.setLineDash([8, 4]);

          // Vertical guide lines - edges (0, 1) and center (1/2)
          [0, 0.5, 1].forEach(ratio => {
            const x = canvasWidth * ratio;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvasHeight);
            ctx.stroke();
          });

          // Horizontal guide lines - edges (0, 1) and center (1/2)
          [0, 0.5, 1].forEach(ratio => {
            const y = canvasHeight * ratio;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvasWidth, y);
            ctx.stroke();
          });

          ctx.setLineDash([]);
        }
      });
    }
  }, {passive: false});

  canvas.addEventListener('touchend', function(e) {
    if(canvasViewDragging) {
      canvasViewDragging = false;
      draggedScreenId = null;
      touchDragPending = false;

      // Full redraw on end
      showCanvasView();
      if(selectedCanvasScreenId) {
        drawSelectionHighlight();
        updateCanvasInfoDisplay();
      }
      saveState();

      // Sync the screen table in raster mode and on the canvas view
      if((currentAppMode === 'raster' || currentMobileView === 'canvas') && typeof renderRasterScreenTable === 'function') {
        renderRasterScreenTable();
      }
      // Sync toolbar position in all canvas modes
      if(typeof syncRasterToolbarPosition === 'function') syncRasterToolbarPosition();
    }
  });

  canvas.addEventListener('touchcancel', function(e) {
    if(canvasViewDragging) {
      canvasViewDragging = false;
      draggedScreenId = null;
      touchDragPending = false;

      showCanvasView();
      if(selectedCanvasScreenId) {
        drawSelectionHighlight();
        updateCanvasInfoDisplay();
      }
      saveState();

      // Sync the screen table in raster mode and on the canvas view
      if((currentAppMode === 'raster' || currentMobileView === 'canvas') && typeof renderRasterScreenTable === 'function') {
        renderRasterScreenTable();
      }
      // Sync toolbar position in all canvas modes
      if(typeof syncRasterToolbarPosition === 'function') syncRasterToolbarPosition();
    }
  });
}

// Canvas Zoom Functions
function zoomCanvas(delta) {
  const oldZoom = canvasZoomLevel;
  canvasZoomLevel = Math.max(0.5, Math.min(5.0, canvasZoomLevel + delta));
  
  if(canvasZoomLevel !== oldZoom) {
    // Constrain pan when zooming out
    constrainCanvasPan();
    updateCanvasViewport();
    
    // Re-draw selection highlight if there's a selected screen
    if(selectedCanvasScreenId) {
      drawSelectionHighlight();
    }
  }
}

function setCanvasZoom(percent) {
  const value = parseFloat(percent);
  if(isNaN(value)) return;
  
  canvasZoomLevel = Math.max(0.5, Math.min(5.0, value / 100));
  constrainCanvasPan();
  updateCanvasViewport();
  
  // Re-draw selection highlight if there's a selected screen
  if(selectedCanvasScreenId) {
    drawSelectionHighlight();
  }
}

function resetCanvasZoom() {
  canvasZoomLevel = 1.0;
  canvasPanX = 0;
  canvasPanY = 0;
  updateCanvasViewport();
  
  // Re-draw selection highlight if there's a selected screen
  if(selectedCanvasScreenId) {
    drawSelectionHighlight();
  }
}

function updateCanvasViewport() {
  const viewport = document.getElementById('canvasViewport');
  const zoomInput = document.getElementById('canvasZoomInput');
  
  if(viewport) {
    // First reset to identity transform to clear any stale state
    viewport.style.transform = 'none';
    void viewport.offsetHeight; // Force reflow
    
    // Now apply the actual transform
    viewport.style.transform = `translate(${canvasPanX}px, ${canvasPanY}px) scale(${canvasZoomLevel})`;
    void viewport.offsetHeight; // Force reflow again
  }
  
  if(zoomInput) {
    zoomInput.value = Math.round(canvasZoomLevel * 100);
  }
}

function constrainCanvasPan() {
  const canvas = document.getElementById('canvasView');
  const wrapper = document.getElementById('canvasViewWrapper');
  if(!canvas || !wrapper) return;

  // Get actual wrapper dimensions from DOM
  const wrapperRect = wrapper.getBoundingClientRect();
  const wrapperWidth = wrapperRect.width || 800;
  const wrapperHeight = wrapperRect.height || 450;

  // Get actual canvas display size from DOM
  const canvasRect = canvas.getBoundingClientRect();
  // At zoom 1.0, the canvas display size equals the wrapper size (due to object-fit)
  // We need the base display size before zoom is applied
  const baseDisplayWidth = wrapperWidth;
  const baseDisplayHeight = wrapperHeight;

  // Calculate scaled size (how big the canvas appears with zoom)
  const scaledWidth = baseDisplayWidth * canvasZoomLevel;
  const scaledHeight = baseDisplayHeight * canvasZoomLevel;

  // Calculate pan limits
  // When zoomed in, we can pan to see the entire scaled canvas
  const minPanX = Math.min(0, wrapperWidth - scaledWidth);
  const minPanY = Math.min(0, wrapperHeight - scaledHeight);
  const maxPanX = 0;
  const maxPanY = 0;

  // Constrain pan
  canvasPanX = Math.max(minPanX, Math.min(maxPanX, canvasPanX));
  canvasPanY = Math.max(minPanY, Math.min(maxPanY, canvasPanY));
}

// Add mouse wheel zoom support
function initCanvasWheelZoom() {
  const wrapper = document.getElementById('canvasViewWrapper');
  if(!wrapper) return;
  
  wrapper.addEventListener('wheel', function(e) {
    // Only zoom if Ctrl key is held, otherwise allow normal scroll
    if(e.ctrlKey) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.25 : 0.25;
      zoomCanvas(delta);
    }
  }, { passive: false });
}

// Initialize canvas panning (middle mouse button only)
function initCanvasPanning() {
  const wrapper = document.getElementById('canvasViewWrapper');
  const viewport = document.getElementById('canvasViewport');
  if(!wrapper || !viewport) return;

  // Prevent default middle-click behavior (auto-scroll) on the wrapper
  wrapper.addEventListener('mousedown', function(e) {
    if(e.button === 1) {
      e.preventDefault();
    }
  });

  // Middle mouse button (button === 1) for panning
  wrapper.addEventListener('mousedown', function(e) {
    if(e.button === 1) {
      isPanningCanvas = true;
      panStartX = e.clientX - canvasPanX;
      panStartY = e.clientY - canvasPanY;
      viewport.style.cursor = 'grabbing';
      e.preventDefault();
    }
  });

  document.addEventListener('mousemove', function(e) {
    if(isPanningCanvas) {
      canvasPanX = e.clientX - panStartX;
      canvasPanY = e.clientY - panStartY;
      constrainCanvasPan();
      updateCanvasViewport();
    }
  });

  document.addEventListener('mouseup', function(e) {
    if(isPanningCanvas) {
      isPanningCanvas = false;
      viewport.style.cursor = 'grab';
    }
  });
}

// Touch panning and pinch-to-zoom for mobile
// Two-finger drag = pan (like middle mouse on desktop)
// Pinch = zoom
// Single finger = select/drag screens (handled by canvas touch events)
function initCanvasTouchPanZoom() {
  const wrapper = document.getElementById('canvasViewWrapper');
  const viewport = document.getElementById('canvasViewport');
  if(!wrapper || !viewport) return;

  let touchPanStartX = 0;
  let touchPanStartY = 0;
  let touchPanStartPanX = 0;
  let touchPanStartPanY = 0;
  let isTwoFingerPanning = false;
  let initialPinchDistance = 0;
  let initialPinchZoom = 1;

  // Get distance between two touch points
  function getTouchDistance(touches) {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  wrapper.addEventListener('touchstart', function(e) {
    // Two-finger touch: prepare for pinch-zoom and pan
    if(e.touches.length === 2) {
      e.preventDefault();
      initialPinchDistance = getTouchDistance(e.touches);
      initialPinchZoom = canvasZoomLevel;

      // Prepare for two-finger pan (works at any zoom level)
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      touchPanStartX = midX;
      touchPanStartY = midY;
      touchPanStartPanX = canvasPanX;
      touchPanStartPanY = canvasPanY;
      isTwoFingerPanning = true;
    }
    // Single finger: let canvas handle screen selection/dragging (don't prevent default)
  }, { passive: false });

  wrapper.addEventListener('touchmove', function(e) {
    // Two-finger: pinch-zoom and pan
    if(e.touches.length === 2 && isTwoFingerPanning) {
      e.preventDefault();

      // Pinch zoom
      const currentDistance = getTouchDistance(e.touches);
      const scale = currentDistance / initialPinchDistance;
      const newZoom = Math.max(0.5, Math.min(5.0, initialPinchZoom * scale));

      if(newZoom !== canvasZoomLevel) {
        canvasZoomLevel = newZoom;
        constrainCanvasPan();
        updateCanvasViewport();
      }

      // Two-finger pan (works at any zoom level)
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      canvasPanX = touchPanStartPanX + (midX - touchPanStartX);
      canvasPanY = touchPanStartPanY + (midY - touchPanStartY);
      constrainCanvasPan();
      updateCanvasViewport();
    }
    // Single finger: let canvas handle screen dragging
  }, { passive: false });

  wrapper.addEventListener('touchend', function(e) {
    if(e.touches.length < 2) {
      isTwoFingerPanning = false;
      initialPinchDistance = 0;
    }
  });

  wrapper.addEventListener('touchcancel', function(e) {
    isTwoFingerPanning = false;
    initialPinchDistance = 0;
  });
}

