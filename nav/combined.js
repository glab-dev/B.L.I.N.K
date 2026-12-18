// ==================== COMBINED VIEW ====================
// Combined multi-screen view with layout renderers, specs, gear list,
// canvas handlers, zoom, mirroring, and position management.
// Called by switchMobileView() in the navigation dispatcher.

function activateCombinedView() {
  // Show combined view with screen toggle buttons
  const combinedContainer = document.getElementById('combinedContainer');
  if(combinedContainer) combinedContainer.style.display = 'block';
  const combinedTabsEl = document.getElementById('combinedTabsContainer');
  if(combinedTabsEl) combinedTabsEl.style.display = 'flex';
  // Save current screen data first to ensure deletedPanels is synced
  if(typeof saveCurrentScreenData === 'function') {
    saveCurrentScreenData();
  }
  // Seed the power toggles from the blocks' per-screen flags, so opening the view
  // after a project load reflects the groups already in the file.
  combinedShareDistroOn = combinedScreensAllHaveFlag('sharedDistro');
  combinedPhaseBalanceOn = combinedScreensAllHaveFlag('phaseBalance');
  // Initialize combined view
  if(typeof initCombinedView === 'function') {
    initCombinedView();
  }
}

// ==================== COMBINED VIEW FUNCTIONS ====================

// The screens in the open block (nav/combined-blocks.js): its own Set, not a copy
let combinedSelectedScreens = new Set();

// The selected screens in screen-tab order. Which screens appear in the Combined view is the
// selection's business; the order they appear in is the tabs' — so dragging a screen tab
// moves that screen in the Combined view too, instead of the view staying stuck in the order
// the screens happened to be clicked in.
function combinedSelectedScreenIdsInOrder() {
  const ids = (typeof getScreenIdsInOrder === 'function') ? getScreenIdsInOrder() : Object.keys(screens);
  return ids.filter(id => combinedSelectedScreens.has(id));
}

// Combined specs power/phase toggle state
let combinedPowerType = 'max';
let combinedPhase = 3;

// Combined power-layout toggles. Both drive the SAME per-screen flags the Complex tab uses
// (data.sharedDistro / data.phaseBalance) — the screens in the blocks define the group exactly:
// on = true for every screen in any block and false for every screen in none.
let combinedShareDistroOn = false;
let combinedPhaseBalanceOn = false;

// True when every screen in a block already has the per-screen flag on (and there is at
// least one). Used to seed the two toggles when the Combined view is opened.
function combinedScreensAllHaveFlag(flag) {
  const ids = combinedBlockScreenIds();
  return ids.length > 0 && ids.every(id => screens[id].data && !!screens[id].data[flag]);
}

// "The blocks define the group exactly": set the flag on the screens in them and clear it
// everywhere else, so a screen that isn't in the Combined view is never in the distro group
// and is never phase balanced — its Complex-tab toggle reads Off to match.
function applyCombinedScreenFlag(flag, on) {
  Object.keys(screens).forEach(id => {
    if(!screens[id] || !screens[id].data) return;
    screens[id].data[flag] = !!(on && combinedBlockOf(id));
  });
}

function updateCombinedPowerToggleButtons() {
  const sd = document.getElementById('combinedShareDistroBtn');
  if(sd) { sd.classList.toggle('active', combinedShareDistroOn); sd.textContent = combinedShareDistroOn ? 'On' : 'Off'; }
  const pb = document.getElementById('combinedPhaseBalanceBtn');
  if(pb) { pb.classList.toggle('active', combinedPhaseBalanceOn); pb.textContent = combinedPhaseBalanceOn ? 'On' : 'Off'; }
}

// After changing a per-screen flag from the Combined view, pull the current screen's value
// back into the Complex tab's global + button so the two views can't disagree.
function syncComplexPowerToggles() {
  const data = (screens[currentScreenId] && screens[currentScreenId].data) || null;
  if(!data) return;

  if(typeof shareDistroEnabled !== 'undefined') {
    shareDistroEnabled = !!data.sharedDistro;
    const btn = document.getElementById('shareDistroBtn');
    if(btn) { btn.classList.toggle('active', shareDistroEnabled); btn.textContent = shareDistroEnabled ? 'On' : 'Off'; }
  }
  if(typeof phaseBalanceMode !== 'undefined') {
    phaseBalanceMode = data.phaseBalance ? 'balanced' : 'aswired';
    const btn = document.getElementById('phaseBalanceBtn');
    if(btn) { btn.classList.toggle('active', !!data.phaseBalance); btn.textContent = data.phaseBalance ? 'On' : 'Off'; }
  }
}

// Screens whose calculatedData can move when one of the two power-group flags changes:
// everything on the shared distro or being phase balanced (the distro is solved as a whole,
// so one member's toggle re-circuits the others), plus every screen in a block, which just
// had the flag written, plus the open screen. calculate() only ever rebuilds the current
// screen's cache, and the combined SOCA table, the per-screen tabs, the gear list and the
// PDF all read that cache — so anything in this set has to be recalculated by hand.
function combinedPowerFlagScreenIds() {
  const ids = new Set();
  Object.keys(screens).forEach(id => {
    const d = screens[id] && screens[id].data;
    if(d && (d.sharedDistro || d.phaseBalance)) ids.add(id);
  });
  combinedBlockScreenIds().forEach(id => ids.add(id));
  if(screens[currentScreenId]) ids.add(currentScreenId);
  return ids;
}

// Apply a power-group flag and rebuild every screen it could have moved. Snapshots the
// affected set BEFORE and AFTER the change so a screen that just lost the flag — and whose
// cached shared-distro totals are now wrong — is rebuilt as well.
function applyCombinedPowerFlag(flag, on) {
  const affected = combinedPowerFlagScreenIds();
  applyCombinedScreenFlag(flag, on);
  combinedPowerFlagScreenIds().forEach(id => affected.add(id));
  syncComplexPowerToggles();
  updateCombinedPowerToggleButtons();
  recalculateCombinedScreens([...affected]);
  renderCombinedView();
}

// Re-apply the active power toggles after screens join or leave the blocks: a screen taken out
// leaves the distro group / stops being balanced, and one put in joins. Either way the whole
// group's load moves, so every member's cached numbers have to be rebuilt — see
// combinedPowerFlagScreenIds().
function reapplyCombinedPowerFlags() {
  if(!combinedShareDistroOn && !combinedPhaseBalanceOn) return;
  const affected = combinedPowerFlagScreenIds();
  if(combinedShareDistroOn) applyCombinedScreenFlag('sharedDistro', true);
  if(combinedPhaseBalanceOn) applyCombinedScreenFlag('phaseBalance', true);
  combinedPowerFlagScreenIds().forEach(id => affected.add(id));
  syncComplexPowerToggles();
  recalculateCombinedScreens([...affected]);
}

function toggleCombinedShareDistro() {
  combinedShareDistroOn = !combinedShareDistroOn;
  applyCombinedPowerFlag('sharedDistro', combinedShareDistroOn);
}

function toggleCombinedPhaseBalance() {
  combinedPhaseBalanceOn = !combinedPhaseBalanceOn;
  applyCombinedPowerFlag('phaseBalance', combinedPhaseBalanceOn);
}

function setCombinedPowerType(type) {
  combinedPowerType = type;
  document.getElementById('combinedPowerMaxBtn').classList.toggle('active', type === 'max');
  document.getElementById('combinedPowerAvgBtn').classList.toggle('active', type === 'avg');
  renderCombinedSpecs(combinedSelectedScreenIdsInOrder());
  renderCombinedPhaseBalance(combinedSelectedScreenIdsInOrder());
  renderCombinedSocaCircuitTable(combinedSelectedScreenIdsInOrder());
}

function setCombinedPhase(phase) {
  combinedPhase = phase;
  document.getElementById('combinedPhase3Btn').classList.toggle('active', phase === 3);
  document.getElementById('combinedPhase1Btn').classList.toggle('active', phase === 1);
  renderCombinedSpecs(combinedSelectedScreenIdsInOrder());
}

// Store screen dimensions for click handling in Combined view
let combinedScreenDimensions = [];
let combinedPanelSize = 40;
let combinedTopPadding = 60;
let combinedLeftPadding = 20;

// Zoom percentages: each block has its own, one per layout. combinedLayoutZoom is the open
// block's (useCombinedBlock points it there). Kept by block id, so Undo leaves them alone.
// While a block is drawn for the PDF (export/pdf-blocks.js): how many times the normal detail. 0 otherwise.
let combinedPrintScale = 0;
let combinedZoomByBlock = {};
let combinedLayoutZoom = null;

function combinedZoomForBlock(blockId) {
  if(!combinedZoomByBlock[blockId]) {
    combinedZoomByBlock[blockId] = {
      combinedStandardCanvas: 100,
      combinedPowerCanvas: 100,
      combinedDataCanvas: 100,
      combinedStructureCanvas: 100
    };
  }
  return combinedZoomByBlock[blockId];
}

// Combined view panel selection state.
// These two always mirror the canvas last interacted with — the assign/delete helpers read
// them, so pointing them at one canvas's selection is what makes those helpers act on it.
let combinedSelectedPanel = null; // { screenId, col, row, key } - for single selection (mobile)
let combinedSelectedPanels = new Set(); // Set of "screenId:col,row" strings for multi-selection (desktop)

// Selection is PER CANVAS: selecting panels in the standard view must not select the same
// panels in the power and data views — each layout is edited independently.
const combinedSelectionByCanvas = {
  combinedStandardCanvas: { panels: new Set(), panel: null },
  combinedPowerCanvas:    { panels: new Set(), panel: null },
  combinedDataCanvas:     { panels: new Set(), panel: null }
};
let combinedActiveSelectionCanvasId = 'combinedStandardCanvas';

// Point the globals at one canvas's selection. Called at the start of every canvas
// interaction. combinedSelectedPanels is assigned the stored Set itself (not a copy), so
// every mutation the existing helpers make lands on that canvas's selection.
function useCombinedSelection(canvasId) {
  const sel = combinedSelectionByCanvas[canvasId];
  if(!sel) return;
  combinedActiveSelectionCanvasId = canvasId;
  combinedSelectedPanels = sel.panels;
  combinedSelectedPanel = sel.panel;
}

// combinedSelectedPanel is a value, not a reference like the Set, so it has to be written
// back to the active canvas whenever it changes.
function syncCombinedSelectedPanel() {
  const sel = combinedSelectionByCanvas[combinedActiveSelectionCanvasId];
  if(sel) sel.panel = combinedSelectedPanel;
}

// Drop one canvas's selection (leaving that layout's Select Mode).
function clearCombinedSelectionFor(canvasId) {
  const sel = combinedSelectionByCanvas[canvasId];
  if(!sel) return;
  sel.panels.clear();
  sel.panel = null;
  if(combinedActiveSelectionCanvasId === canvasId) combinedSelectedPanel = null;
}

// Drop every canvas's selection (leaving Select Mode, clearing the view).
function clearAllCombinedSelections() {
  Object.keys(combinedSelectionByCanvas).forEach(id => {
    combinedSelectionByCanvas[id].panels.clear();
    combinedSelectionByCanvas[id].panel = null;
  });
  combinedSelectedPanel = null;
}

// Geometry each combined renderer ACTUALLY drew, keyed by canvas id, so hit detection and the
// selection overlay can never disagree with the pixels on screen. Each canvas has its own
// zoom — re-deriving that in the hit-test would be right at 100% and silently wrong
// everywhere else.
// canvasId -> [{ screenId, screen, data, pw, screenX, screenY, panelWidth, geo }]
let combinedHitGeometry = {};

function recordCombinedHitGeometry(canvasId, entries) {
  combinedHitGeometry[canvasId] = entries;
}

// Green outline over every selected panel, drawn from the geometry the renderer just
// published so it lands on the right cells on any of the three canvases. Deleted panels
// aren't drawn at all, so an outline there would float on empty background — they stay
// selectable (that's how they get restored), they just don't get an outline.
function drawCombinedSelectionOverlay(ctx, canvasId) {
  const entries = combinedHitGeometry[canvasId];
  if(!entries || entries.length === 0) return;

  // This canvas's OWN selection — not the active one, so each layout outlines only what
  // was selected in it.
  const sel = combinedSelectionByCanvas[canvasId];
  if(!sel) return;
  if(sel.panels.size === 0 && !sel.panel) return;

  const byScreen = new Map();
  entries.forEach(e => byScreen.set(e.screenId, e));

  // Thin outline that still scales a little with the drawn panel size (2px at the usual
  // 40px panel) — it marks the panel without hiding its colour or label.
  const ref = entries[0].panelWidth || 20;
  const lineWidth = Math.max(1, Math.round(ref / 24));
  const inset = lineWidth / 2; // stroke is centred, so this keeps it inside the cell

  const outline = (screenId, panelKey) => {
    const e = byScreen.get(screenId);
    if(e && e.data.freeCellPanel) {
      const r = freeCombinedPanelRects(e).find(pr => pr.key === panelKey);
      if(r) ctx.strokeRect(r.x + inset, r.y + inset, r.w - inset * 2, r.h - inset * 2);
      return;
    }
    if(!e || isCombinedPanelDeleted(e.data, panelKey)) return;
    const [col, row] = panelKey.split(',').map(Number);
    if(!(col >= 0 && col < e.geo.effectivePw && row >= 0 && row < e.geo.effectivePh)) return;
    const px = e.screenX + e.geo.colX(col);
    const py = e.screenY + e.geo.rowY(row);
    ctx.strokeRect(px + inset, py + inset, e.geo.colW(col) - inset * 2, e.geo.rowH(row) - inset * 2);
  };

  ctx.save();
  ctx.strokeStyle = '#00FF00';
  ctx.lineWidth = lineWidth;
  if(sel.panels.size > 0) {
    sel.panels.forEach(key => {
      const sep = key.indexOf(':');
      outline(key.slice(0, sep), key.slice(sep + 1));
    });
  } else if(sel.panel) {
    outline(sel.panel.screenId, sel.panel.key);
  }
  ctx.restore();
}

// Select Mode is PER CANVAS, like the selection above: turning it on in the standard layout
// must not change how taps and drags behave in the power and data layouts.
const combinedSelectModeByCanvas = {
  combinedStandardCanvas: false,
  combinedPowerCanvas:    false,
  combinedDataCanvas:     false
};

// Drag-select (marquee) state — client coords, live only while a drag is in progress
let combinedMarqueeActive = false;
let combinedMarqueeMoved = false;
let combinedMarqueeX1 = 0, combinedMarqueeY1 = 0, combinedMarqueeX2 = 0, combinedMarqueeY2 = 0;
let combinedMarqueeBase = null;
let combinedMarqueeRafId = 0;
let combinedLastTouch = 0; // touch devices fire compatibility mouse events after a tap
// Which canvas the current drag started on — selection works on standard/power/data.
let combinedMarqueeCanvasId = 'combinedStandardCanvas';

// Mouse selection state. Module-level rather than per-canvas closures because the
// mousemove/mouseup handlers live on `document` and are registered once for all canvases.
let combinedMouseSelectStart = { x: 0, y: 0 };
let combinedIsMouseSelecting = false;
let combinedDocHandlersBound = false;

// The canvases that support panel selection, the options each one offers, and the Select Mode
// toggle that belongs to it.
const COMBINED_SELECTABLE_CANVASES = [
  { id: 'combinedStandardCanvas', layoutKind: 'standard',
    rowId: 'combinedSelectModeRow',      btnId: 'combinedSelectModeBtn' },
  { id: 'combinedPowerCanvas',    layoutKind: 'power',
    rowId: 'combinedPowerSelectModeRow', btnId: 'combinedPowerSelectModeBtn' },
  { id: 'combinedDataCanvas',     layoutKind: 'data',
    rowId: 'combinedDataSelectModeRow',  btnId: 'combinedDataSelectModeBtn' }
];

// Draw the drag-selection box on top of the freshly rendered combined layout.
function drawCombinedMarqueeRect() {
  if(!combinedMarqueeActive || !combinedMarqueeMoved) return;

  const canvas = document.getElementById(combinedMarqueeCanvasId);
  if(!canvas) return;

  const ctx = canvas.getContext('2d');
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  const x = (Math.min(combinedMarqueeX1, combinedMarqueeX2) - rect.left) * scaleX;
  const y = (Math.min(combinedMarqueeY1, combinedMarqueeY2) - rect.top) * scaleY;
  const w = Math.abs(combinedMarqueeX2 - combinedMarqueeX1) * scaleX;
  const h = Math.abs(combinedMarqueeY2 - combinedMarqueeY1) * scaleY;

  ctx.save();
  ctx.fillStyle = 'rgba(0, 255, 0, 0.12)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#00FF00';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(x, y, w, h);
  ctx.setLineDash([]);
  ctx.restore();
}

// Replace (or extend, when a modifier is held) the selection with everything
// the drag box covers, then redraw the combined view with the box on top.
function applyCombinedMarqueeSelection(isAdditive) {
  const canvas = document.getElementById(combinedMarqueeCanvasId);
  if(!canvas) return;

  const next = (isAdditive && combinedMarqueeBase) ? new Set(combinedMarqueeBase) : new Set();
  getCombinedPanelsInRect(canvas, combinedMarqueeX1, combinedMarqueeY1, combinedMarqueeX2, combinedMarqueeY2)
    .forEach(p => next.add(`${p.screenId}:${p.key}`));

  combinedSelectedPanels.clear();
  next.forEach(key => combinedSelectedPanels.add(key));
  combinedSelectedPanel = null;
  syncCombinedSelectedPanel();

  // At most one redraw per frame
  if(combinedMarqueeRafId) return;
  combinedMarqueeRafId = requestAnimationFrame(function() {
    combinedMarqueeRafId = 0;
    redrawCombinedCanvas(combinedMarqueeCanvasId);
    drawCombinedMarqueeRect();
  });
}

function endCombinedMarquee() {
  combinedMarqueeActive = false;
  combinedMarqueeMoved = false;
  combinedMarqueeBase = null;
  if(combinedMarqueeRafId) {
    cancelAnimationFrame(combinedMarqueeRafId);
    combinedMarqueeRafId = 0;
  }
}

// The standard layout's mobile hint describes what a tap actually does, so it has to
// track Select Mode — with it off, taps belong to the canvas and select nothing.
function updateCombinedStandardHint() {
  const el = document.getElementById('combinedHintsMobilePanels');
  if(!el) return;
  el.textContent = combinedSelectModeByCanvas.combinedStandardCanvas
    ? 'Drag a box to select, tap to add, tap a selected panel for options'
    : 'Turn on Select Mode to select panels';
}

// Toggle mobile Select Mode for ONE combined layout: blocks native scroll on that canvas
// so dragging paints a selection box instead of scrolling. Each layout has its own toggle,
// so selecting in the standard layout leaves power and data untouched.
function toggleCombinedSelectMode(canvasId) {
  const entry = COMBINED_SELECTABLE_CANVASES.find(c => c.id === canvasId);
  if(!entry) return;

  const on = !combinedSelectModeByCanvas[canvasId];
  combinedSelectModeByCanvas[canvasId] = on;

  const canvas = document.getElementById(canvasId);
  if(canvas) canvas.classList.toggle('select-mode-active', on);

  const btn = document.getElementById(entry.btnId);
  if(btn) {
    btn.textContent = on ? 'On' : 'Off';
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  // Only the standard layout carries an interaction hint
  if(canvasId === 'combinedStandardCanvas') updateCombinedStandardHint();

  // Leaving Select Mode clears the working selection on THIS layout only
  if(!on) {
    clearCombinedSelectionFor(canvasId);
    redrawCombinedCanvas(canvasId);
  }

  vibrate(10);
}

// Where each arranged screen sits in the Combined view, in panel units (1 = one panel width)
// from the arrangement's top-left corner: { screenId: { x, y } }. Panel units don't depend on
// the panel size, the zoom, the window or which other screens are shown, so a placed screen
// only moves when it is dragged. A screen with no entry is laid out by combinedPlacements().
let combinedScreenPositions = {};

// Manual adjust mode for Combined view (controls whether dragging is enabled)
let combinedManualAdjust = false;

// A screen's size in panel units, with the half rows included
function combinedBoxUnits(screenId) {
  const raw = (screens[screenId] && screens[screenId].data) || {};
  // A drawn screen takes part as its cell grid (nav/free-combined.js)
  const data = isFreeScreen(raw) ? freeCombinedData(raw, getAllPanels()) : raw;
  // parseFloat: a drawn screen's size in panel widths can be fractional
  const pw = parseFloat(data.panelsWide) || 0;
  const ph = parseFloat(data.panelsHigh) || 0;
  const panelType = data.panelType || 'CB5_MKII';
  const heightRatio = data.freeCellPanel ? 1 : getPanelHeightRatio(panelType);
  const half = getCB5HalfRows(data, panelType);
  return { pw, ph, heightRatio, half, w: pw, h: ph * heightRatio + half.top + half.bottom };
}

// Where each of these screens goes, in panel units: Map<screenId, { x, y, box }>. Arranged
// screens sit where they were dropped and the rest line up to their right. With none
// arranged that is the plain side-by-side row. Screens with no panels are left out.
function combinedPlacements(screenIds, gapUnits) {
  const placements = new Map();
  const unplaced = [];
  let nextX = 0, topY = Infinity;
  screenIds.forEach(screenId => {
    const box = combinedBoxUnits(screenId);
    if(box.pw <= 0 || box.ph <= 0) return;
    const pos = combinedScreenPositions[screenId];
    placements.set(screenId, { x: pos ? pos.x : 0, y: pos ? pos.y : 0, box });
    if(!pos) { unplaced.push(screenId); return; }
    nextX = Math.max(nextX, pos.x + box.w + gapUnits);
    topY = Math.min(topY, pos.y);
  });
  unplaced.forEach(screenId => {
    const place = placements.get(screenId);
    place.x = nextX;
    place.y = topY === Infinity ? 0 : topY;
    nextX += place.box.w + gapUnits;
  });
  return placements;
}

// Fix every screen on show where it is drawn now, so moving or adding one leaves the rest alone
function pinCombinedScreens() {
  combinedScreenDimensions.forEach(dim => {
    if(combinedScreenPositions[dim.screenId]) return;
    const panelSize = dim.width / dim.pw;
    combinedScreenPositions[dim.screenId] = { x: dim.x / panelSize, y: dim.y / panelSize };
  });
}

// Bring an arrangement with a screen past the top or left edge back onto the canvas
function keepCombinedArrangementOnCanvas() {
  const placed = combinedSelectedScreenIdsInOrder().map(id => combinedScreenPositions[id]).filter(Boolean);
  const dx = Math.max(0, ...placed.map(pos => -pos.x));
  const dy = Math.max(0, ...placed.map(pos => -pos.y));
  placed.forEach(pos => { pos.x += dx; pos.y += dy; });
}

// ==================== COMBINED ARRANGEMENT SNAPSHOT ====================
// Read-only description of how the Combined view currently arranges screens, so the PDF
// combined diagram can render the same thing. Nothing here renders or mutates the view.

// Base (unzoomed) panel size the current arrangement is laid out with. renderCombinedView()
// stores width in unzoomed px, so width/pw recovers it.
function getCombinedArrangementPanelSize() {
  // Off-screen, renderCombinedView() measures a hidden wrapper as 0 wide and clamps to its
  // 15px floor, so the size it drew at then means nothing.
  const container = document.getElementById('combinedStandardCanvasWrapper');
  const containerVisible = !!(container && container.clientWidth > 0);
  if(containerVisible) {
    for(let i = 0; i < combinedScreenDimensions.length; i++) {
      const dim = combinedScreenDimensions[i];
      if(dim && dim.pw > 0 && dim.width > 0) return dim.width / dim.pw;
    }
  }
  return 40;
}

// Returns { items, panelSize, gapUnits } with geometry in panel units (1 unit = one panel
// width), which makes it independent of zoom and of the container width. The blocks come first,
// side by side in tab order, each with its screens in screen-tab order carrying the places
// they were dragged to. Screens in no block are appended in tab order to the right of that
// arrangement. Returns null when there is nothing to draw.
function getCombinedArrangement() {
  if(typeof screens === 'undefined' || Object.keys(screens).length === 0) return null;

  const panelSize = getCombinedArrangementPanelSize();
  const gapUnits = Math.max(10, Math.min(20, panelSize / 2)) / panelSize;

  const items = [];
  const used = {};

  function addItem(screenId, box, x, y, arranged) {
    items.push({
      screenId: screenId,
      pw: box.pw,
      ph: box.ph,
      heightRatio: box.heightRatio,
      half: box.half,
      x: x,
      y: y,
      w: box.w,
      h: box.h,
      arranged: arranged
    });
  }

  // Each block's screens, where renderCombinedView() puts them. Later blocks start to the
  // right of the one before, level with the top.
  const blockGapUnits = 2;
  const idsInOrder = getScreenIdsInOrder();
  combinedBlocks.forEach(block => {
    const places = combinedPlacements(idsInOrder.filter(id => block.selected.has(id)), gapUnits);
    if(places.size === 0) return;
    let dx = 0, dy = 0;
    if(items.length > 0) {
      const all = [...places.values()];
      dx = Math.max(...items.map(it => it.x + it.w)) + blockGapUnits - Math.min(...all.map(p => p.x));
      dy = Math.min(...items.map(it => it.y)) - Math.min(...all.map(p => p.y));
    }
    places.forEach((place, screenId) => {
      addItem(screenId, place.box, place.x + dx, place.y + dy, true);
      used[screenId] = true;
    });
  });

  // Screens not in the Combined view still belong in the diagram — appended to the right
  // of the arrangement in tab order, on the default baseline.
  let tailX = 0;
  items.forEach(it => { tailX = Math.max(tailX, it.x + it.w + gapUnits); });

  getScreenIdsInOrder()
    .forEach(screenId => {
      if(used[screenId]) return;
      const box = combinedBoxUnits(screenId);
      if(box.pw <= 0 || box.ph <= 0) return;
      addItem(screenId, box, tailX, 0, false);
      tailX += box.w + gapUnits;
    });

  if(items.length === 0) return null;
  return { items: items, panelSize: panelSize, gapUnits: gapUnits };
}

// Snapshot of the Combined view arrangement for the project file, so the layout — and with
// it the PDF combined diagram — survives save/reload and moves between devices.
function getCombinedViewSaveState() {
  const placements = {};
  Object.keys(combinedScreenPositions).forEach(screenId => {
    const pos = combinedScreenPositions[screenId];
    if(combinedBlockOf(screenId)) placements[screenId] = { x: pos.x, y: pos.y };
  });
  return {
    blocks: getCombinedBlocksSaveState(),
    currentBlockId: currentCombinedBlockId,
    placements: placements,
    runs: getJoinedRunsSaveState(),
    manualAdjust: combinedManualAdjust,
    snap: combinedSnapOn
  };
}

// Valid { screenId: { x, y } } entries from a project file (untrusted input)
function readCombinedPositions(saved) {
  const safe = {};
  if(!saved || typeof saved !== 'object' || Array.isArray(saved)) return safe;
  Object.keys(saved).forEach(key => {
    if(!/^screen_\d+$/.test(key) || !screens[key]) return;
    const val = saved[key];
    if(val && typeof val === 'object' && Number.isFinite(val.x) && Number.isFinite(val.y)) {
      safe[key] = { x: val.x, y: val.y };
    }
  });
  return safe;
}

// Restore a Combined view arrangement from a project file.
function applyCombinedViewSaveState(state) {
  if(!state || typeof state !== 'object' || Array.isArray(state)) {
    resetCombinedBlocks();
    applyJoinedRunsSaveState(null);
    return;
  }
  applyCombinedBlocksSaveState(state);
  applyJoinedRunsSaveState(state.runs);

  if(state.placements) {
    combinedScreenPositions = readCombinedPositions(state.placements);
  } else {
    convertCombinedPixelOffsets(readCombinedPositions(state.positions), state.panelSize);
  }

  combinedManualAdjust = state.manualAdjust === true;
  combinedSnapOn = state.snap !== false;
  updateCombinedSnapButton();
  updateManualAdjustButton();
}

// Files saved up to v2.11.274 hold each screen's drag as a pixel offset from its place in the
// side-by-side row, at the panel size of the time. Work out where that put every screen.
function convertCombinedPixelOffsets(offsets, savedPanelSize) {
  const ids = combinedSelectedScreenIdsInOrder();
  if(!ids.some(id => offsets[id] && (offsets[id].x !== 0 || offsets[id].y !== 0))) return;
  const panelSize = (typeof savedPanelSize === 'number' && savedPanelSize > 0) ? savedPanelSize : 40;
  const gapUnits = Math.max(10, Math.min(20, panelSize / 2)) / panelSize;
  const row = combinedPlacements(ids, gapUnits);
  row.forEach((place, screenId) => {
    const offset = offsets[screenId] || { x: 0, y: 0 };
    combinedScreenPositions[screenId] = { x: place.x + offset.x / panelSize, y: place.y + offset.y / panelSize };
  });
  keepCombinedArrangementOnCanvas();
}

// Get screen at position for dragging (checks screen label area)
function getCombinedScreenAtPosition(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  const canvasX = (clientX - rect.left) * scaleX;
  const canvasY = (clientY - rect.top) * scaleY;

  // Check each screen top-most first (screens are painted in array order,
  // so the last one is drawn on top) - include label area above panels for
  // easier dragging.
  const labelHeight = 25; // Height above panels for label
  for(let i = combinedScreenDimensions.length - 1; i >= 0; i--) {
    const dim = combinedScreenDimensions[i];

    const zoomFactor = combinedLayoutZoom.combinedStandardCanvas / 100;
    const screenX = combinedLeftPadding + dim.x * zoomFactor;
    const screenY = combinedTopPadding + dim.y * zoomFactor;
    const drawPanelSize = combinedPanelSize;

    const geo = combinedRowGeometry(dim.data, drawPanelSize);
    const screenWidth = geo.totalW;
    const screenHeight = geo.totalH;

    const withinX = canvasX >= screenX && canvasX < screenX + screenWidth;

    // Label strip above panels is always a valid grab handle
    if(withinX && canvasY >= screenY - labelHeight && canvasY < screenY) {
      return dim;
    }

    // Inside the panel grid: only grab if over a LIVE (non-deleted) panel,
    // so clicks over blank/dead cells fall through to the screen behind.
    if(withinX && canvasY >= screenY && canvasY < screenY + screenHeight) {
      const col = geo.colAt(canvasX - screenX);
      const row = geo.rowAt(canvasY - screenY);
      if(row < 0) continue;

      // Normalize deletedPanels (may be array from JSON or Set) to a Set
      const deleted = new Set();
      const rawDeleted = dim.data.deletedPanels;
      if(rawDeleted instanceof Set || Array.isArray(rawDeleted)) {
        rawDeleted.forEach(key => deleted.add(key));
      } else if(rawDeleted && typeof rawDeleted[Symbol.iterator] === 'function') {
        for(const key of rawDeleted) { deleted.add(key); }
      }

      if(!deleted.has(`${col},${row}`)) {
        return dim;
      }
    }
  }
  return null;
}

// Drag state for Combined view screens
let combinedDragState = {
  isDragging: false,
  screenDim: null,
  startX: 0,
  startY: 0,
  startPosX: 0,
  startPosY: 0
};

// Move the dragged screen to the pointer. Only the standard layout follows the drag, at most
// once per frame; everything else is redrawn when the screen is dropped.
let combinedDragRafId = 0;
function moveCombinedDrag(canvas, clientX, clientY) {
  combinedDragState.lastX = clientX;
  combinedDragState.lastY = clientY;
  combinedDragState.moved = true;
  if(combinedDragRafId) return;
  combinedDragRafId = requestAnimationFrame(function() {
    combinedDragRafId = 0;
    if(combinedDragState.isDragging) applyCombinedDrag(canvas);
  });
}

function applyCombinedDrag(canvas) {
  const dim = combinedScreenDimensions.find(d => d.screenId === combinedDragState.screenDim.screenId);
  if(!dim) return;
  pinCombinedScreens();
  const rect = canvas.getBoundingClientRect();
  // Pointer movement is in page pixels; dim.x / dim.y are unzoomed canvas pixels
  const zoomFactor = combinedLayoutZoom.combinedStandardCanvas / 100;
  dim.x = combinedDragState.startPosX + (combinedDragState.lastX - combinedDragState.startX) * (canvas.width / rect.width) / zoomFactor;
  dim.y = combinedDragState.startPosY + (combinedDragState.lastY - combinedDragState.startY) * (canvas.height / rect.height) / zoomFactor;
  const panelSize = dim.width / dim.pw;
  let at = { x: dim.x / panelSize, y: dim.y / panelSize };
  combinedSnapGuides = [];
  if(combinedSnapOn) {
    // Near is about 10 pixels on screen (more for a finger), and never as much as half a panel
    const panelPx = panelSize * zoomFactor * rect.width / canvas.width;
    const snapped = snapCombinedScreen(dim.screenId, at, Math.min(0.4, (_blinkIsMobileDevice() ? 16 : 10) / panelPx));
    at = snapped.at;
    combinedSnapGuides = snapped.guides;
    dim.x = at.x * panelSize;
    dim.y = at.y * panelSize;
  }
  combinedScreenPositions[dim.screenId] = at;
  redrawCombinedCanvas('combinedStandardCanvas');
}

// ---- Snap ----
// Lines a dragged screen up with the ones near it: edges and middles, touching, and panel columns
// and rows, so joined circuits and data lines run straight from screen to screen.
let combinedSnapOn = true;
let combinedSnapGuides = []; // what it is lined up on, in panel units: { x, from, to } upright, { y, from, to } across

function toggleCombinedSnap() {
  combinedSnapOn = !combinedSnapOn;
  updateCombinedSnapButton();
}

function updateCombinedSnapButton() {
  const btn = document.getElementById('combinedSnapBtn');
  btn.classList.toggle('active', combinedSnapOn);
  btn.setAttribute('aria-pressed', combinedSnapOn ? 'true' : 'false');
}

// Where a screen goes when dropped near pos ({ x, y } in panel units), and the guides that show why.
// reach is how close counts as near.
function snapCombinedScreen(screenId, pos, reach) {
  const own = combinedBoxUnits(screenId);
  const others = combinedScreenDimensions.filter(dim => dim.screenId !== screenId).map(dim =>
    Object.assign({}, combinedBoxUnits(dim.screenId), { x: combinedScreenPositions[dim.screenId].x, y: combinedScreenPositions[dim.screenId].y }));
  const gapOf = (a, aSize, b, bSize) => Math.max(0, b - (a + aSize), a - (b + bSize));
  const best = { x: null, y: null };
  const offer = (axis, value, guide, o) => {
    const off = Math.abs(value - pos[axis]);
    if(off > reach) return;
    // The nearest screen wins between lines about as close
    const score = off + 0.02 * (gapOf(pos.x, own.w, o.x, o.w) + gapOf(pos.y, own.h, o.y, o.h));
    if(!best[axis] || score < best[axis].score) best[axis] = { value, guide, score, o };
  };
  others.forEach(o => {
    offer('x', o.x, o.x, o);
    offer('x', o.x + o.w - own.w, o.x + o.w, o);
    offer('x', o.x + (o.w - own.w) / 2, o.x + o.w / 2, o);
    offer('y', o.y, o.y, o);
    offer('y', o.y + o.h - own.h, o.y + o.h, o);
    offer('y', o.y + (o.h - own.h) / 2, o.y + o.h / 2, o);
    const stacked = gapOf(pos.x, own.w, o.x, o.w) === 0, beside = gapOf(pos.y, own.h, o.y, o.h) === 0;
    if(beside) {
      offer('x', o.x + o.w, o.x + o.w, o);
      offer('x', o.x - own.w, o.x, o);
      if(o.heightRatio === own.heightRatio) {
        const y = o.y + Math.round((pos.y - o.y) / own.heightRatio) * own.heightRatio;
        offer('y', y, y, o);
      }
    }
    if(stacked) {
      offer('y', o.y + o.h, o.y + o.h, o);
      offer('y', o.y - own.h, o.y, o);
      const x = o.x + Math.round(pos.x - o.x);
      offer('x', x, x, o);
    }
  });
  const at = { x: best.x ? best.x.value : pos.x, y: best.y ? best.y.value : pos.y };
  const guides = [];
  if(best.x) guides.push({ x: best.x.guide, from: Math.min(at.y, best.x.o.y), to: Math.max(at.y + own.h, best.x.o.y + best.x.o.h) });
  if(best.y) guides.push({ y: best.y.guide, from: Math.min(at.x, best.y.o.x), to: Math.max(at.x + own.w, best.y.o.x + best.y.o.w) });
  return { at, guides };
}

// The yellow guide lines, as on the Canvas tab. unit = one panel width as drawn.
function drawCombinedSnapGuides(ctx, left, top, unit) {
  if(!combinedSnapGuides.length) return;
  ctx.save();
  ctx.strokeStyle = '#FFD700';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  combinedSnapGuides.forEach(g => {
    const upright = g.x !== undefined, from = g.from - 0.5, to = g.to + 0.5;
    ctx.beginPath();
    ctx.moveTo(left + (upright ? g.x : from) * unit, top + (upright ? from : g.y) * unit);
    ctx.lineTo(left + (upright ? g.x : to) * unit, top + (upright ? to : g.y) * unit);
    ctx.stroke();
  });
  ctx.restore();
}

// Drop the dragged screen where the pointer left it and bring the other layouts in line
function endCombinedDrag() {
  if(!combinedDragState.isDragging) return;
  const canvas = document.getElementById('combinedStandardCanvas');
  if(combinedDragRafId) {
    cancelAnimationFrame(combinedDragRafId);
    combinedDragRafId = 0;
  }
  if(combinedDragState.moved) applyCombinedDrag(canvas);
  combinedDragState.isDragging = false;
  combinedDragState.screenDim = null;
  combinedSnapGuides = [];
  canvas.style.cursor = '';
  if(!combinedDragState.moved) return;
  combinedDragState.moved = false;
  keepCombinedArrangementOnCanvas();
  // Where the screens are decides where joined circuits start and how long the cables between
  // screens are
  if(circuitRuns.length || dataRuns.length) calculate();
  else renderCombinedView();
}

// Setup drag handlers for Combined view screens (now handled by setupCombinedCanvasHandlers)
function setupCombinedDragHandlers() {
  // Drag handling is now integrated into setupCombinedCanvasHandlers
  // This function is kept for backward compatibility
}

// Reset the open block's screens to a side-by-side row
function resetCombinedPositions() {
  combinedSelectedScreens.forEach(id => { delete combinedScreenPositions[id]; });
  combinedManualAdjust = false;
  combinedLayoutZoom.combinedStandardCanvas = 100; // Reset zoom to 100%
  updateCombinedZoomDisplay();
  updateManualAdjustButton();
  renderCombinedView();
}

// Toggle manual adjust mode for Combined view
function toggleManualAdjust() {
  combinedManualAdjust = !combinedManualAdjust;
  updateManualAdjustButton();
}

// Update manual adjust button visual state
function updateManualAdjustButton() {
  const btn = document.getElementById('manualAdjustBtn');
  if(btn) {
    if(combinedManualAdjust) {
      btn.classList.add('active');
      btn.style.backgroundColor = '#10b981';
      btn.style.color = '#fff';
    } else {
      btn.classList.remove('active');
      btn.style.backgroundColor = '';
      btn.style.color = '';
    }
  }
}

// Adjust zoom level for combined standard layout
function adjustCombinedZoom(delta) {
  setCombinedZoom(combinedLayoutZoom.combinedStandardCanvas + delta);
}

// Set zoom level directly
function setCombinedZoom(level) {
  combinedLayoutZoom.combinedStandardCanvas = Math.max(50, Math.min(200, level || 100));
  updateCombinedZoomDisplay();
  renderCombinedView();
}

// The power, data and structure layouts each have their own zoom. They are drawn at the normal
// size on a scaled canvas, so everything in them grows together and text stays sharp.
function adjustCombinedLayoutZoom(canvasId, delta) {
  setCombinedLayoutZoom(canvasId, combinedLayoutZoom[canvasId] + delta);
}

function setCombinedLayoutZoom(canvasId, level) {
  combinedLayoutZoom[canvasId] = Math.max(50, Math.min(200, level || 100));
  updateCombinedZoomDisplay();
  redrawCombinedCanvas(canvasId);
}

// Fit: the largest zoom that shows every screen of the layout across its box and within the
// window between the header and the bottom bar, then the layout scrolled back into the middle
function fitCombinedLayoutZoom(canvasId) {
  const canvas = document.getElementById(canvasId);
  if(!canvas || !canvas.width) return;
  const zoom = combinedLayoutZoom[canvasId] / 100;
  const viewTop = document.querySelector('.mobile-header').getBoundingClientRect().bottom;
  const viewBottom = document.querySelector('.bottom-nav').getBoundingClientRect().top;
  const border = canvas.offsetWidth - canvas.clientWidth;
  const fit = Math.min((canvas.parentNode.clientWidth - border) / (canvas.width / zoom), (viewBottom - viewTop - border) / (canvas.height / zoom));
  const level = Math.floor(fit * 100);
  if(canvasId === 'combinedStandardCanvas') setCombinedZoom(level);
  else setCombinedLayoutZoom(canvasId, level);
  canvas.scrollIntoView({ block: 'center', inline: 'center' });
}

// PDFs always get the layout at its normal size
function combinedLayoutZoomFactor(canvasId) {
  return pdfWhiteBgMode ? (combinedPrintScale || 1) : combinedLayoutZoom[canvasId] / 100;
}

// Show the open block's zooms in the four zoom boxes
function updateCombinedZoomDisplay() {
  Object.keys(combinedLayoutZoom).forEach(canvasId => {
    const inputId = canvasId === 'combinedStandardCanvas' ? 'combinedZoomInput' : canvasId.replace('Canvas', 'ZoomInput');
    const input = document.getElementById(inputId);
    if(input) input.value = combinedLayoutZoom[canvasId];
  });
}

function getCombinedPanelAtPosition(canvas, clientX, clientY) {
  const entries = combinedHitGeometry[canvas.id];
  if(!entries) return null;

  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  const canvasX = (clientX - rect.left) * scaleX;
  const canvasY = (clientY - rect.top) * scaleY;

  // Walk the geometry this canvas's renderer published, so hit detection uses the exact
  // origin and panel size that were drawn (they differ per canvas — see recordCombinedHitGeometry).
  for(const e of entries) {
    // A drawn screen is hit panel by panel (its panels span several cells)
    if(e.data.freeCellPanel) {
      const hit = freeCombinedPanelRects(e).find(r => canvasX >= r.x && canvasX < r.x + r.w && canvasY >= r.y && canvasY < r.y + r.h);
      if(hit) {
        const [col, row] = hit.key.split(',').map(Number);
        return { screenId: e.screenId, screen: e.screen, data: e.data, col, row, key: hit.key };
      }
      continue;
    }
    const screenWidth = e.geo.totalW;
    const screenHeight = e.geo.totalH;

    if(canvasX >= e.screenX && canvasX < e.screenX + screenWidth &&
       canvasY >= e.screenY && canvasY < e.screenY + screenHeight) {
      const col = e.geo.colAt(canvasX - e.screenX);
      const row = e.geo.rowAt(canvasY - e.screenY);

      if(col >= 0 && col < e.geo.effectivePw && row >= 0 && row < e.geo.effectivePh) {
        return {
          screenId: e.screenId,
          screen: e.screen,
          data: e.data,
          col,
          row,
          key: `${col},${row}`
        };
      }
    }
  }
  return null;
}

// Column geometry for one combined-view screen at a given drawn panel size, the twin of
// combinedRowGeometry: half columns (V4ST-V) are extra, narrower columns beside the full
// ones. `hasHalf` says whether there are any, since without them the renderers keep their
// own uniform-column arithmetic.
function combinedColGeometry(data, panelSize) {
  const panelType = (data && data.panelType) || 'CB5_MKII';
  const half = (data && !data.freeCellPanel) ? getHalfCols(data, panelType) : {left: 0, right: 0};
  const g = gridColGeometry((data && data.panelsWide) || 0, half, panelSize, panelSize * halfColWidthRatio(panelType));
  g.hasHalf = half.left + half.right > 0;
  return g;
}

// Row geometry for one combined-view screen at a given drawn panel size, honouring
// the CB5 half rows: they are EXTRA rows above and/or below the full ones
// (data.panelsHigh excludes them) and are half their height. Mirrors what the renderers
// draw, so hit detection and the canvas can never disagree about where a row is.
function combinedRowGeometry(data, panelSize) {
  const panelType = (data && data.panelType) || 'CB5_MKII';
  // A drawn screen's rows are its square snap cells
  const fullH = panelSize * ((data && data.freeCellPanel) ? 1 : getPanelHeightRatio(panelType));
  // Half rows: CB5 MKII Half is square, V4ST-H half the height
  const halfH = panelSize * ((data && data.freeCellPanel) ? 1 : halfRowHeightRatio(panelType));
  const ph = (data && data.panelsHigh) || 0;
  const g = cb5RowGeometry(ph, getCB5HalfRows(data, panelType), fullH, halfH);
  // ...and the columns, for screens with half columns
  const cg = combinedColGeometry(data, panelSize);
  return {
    effectivePw: cg.cols,
    totalW: cg.width,
    colX: cg.x,
    colW: cg.w,
    colAt: cg.colAt,
    hasHalf: g.top + g.bottom > 0,
    effectivePh: g.rows,
    totalH: g.height,
    rowY: g.y,
    rowH: g.h,
    // Row index at a y offset from the top of the grid, or -1 when outside it.
    rowAt: g.rowAt,
    geo: g
  };
}

// Is a panel deleted on its screen? deletedPanels may be a Set, an array (from
// loaded JSON), or another iterable, so handle all three the way the renderer does.
function isCombinedPanelDeleted(data, panelKey) {
  const deleted = data && data.deletedPanels;
  if(!deleted) return false;
  if(deleted instanceof Set) return deleted.has(panelKey);
  if(Array.isArray(deleted)) return deleted.includes(panelKey);
  if(typeof deleted[Symbol.iterator] === 'function') {
    for(const key of deleted) {
      if(key === panelKey) return true;
    }
  }
  return false;
}

// Get all panels within a rectangle (for drag selection)
function getCombinedPanelsInRect(canvas, x1, y1, x2, y2) {
  const entries = combinedHitGeometry[canvas.id];
  if(!entries) return [];

  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;

  const canvasX1 = (Math.min(x1, x2) - rect.left) * scaleX;
  const canvasY1 = (Math.min(y1, y2) - rect.top) * scaleY;
  const canvasX2 = (Math.max(x1, x2) - rect.left) * scaleX;
  const canvasY2 = (Math.max(y1, y2) - rect.top) * scaleY;

  const panels = [];

  // Same published geometry the point hit-test uses, so a drag box and a click can
  // never disagree about where a panel is.
  for(const dim of entries) {
    if(dim.data.freeCellPanel) {
      freeCombinedPanelRects(dim).forEach(r => {
        if(r.x < canvasX2 && r.x + r.w > canvasX1 && r.y < canvasY2 && r.y + r.h > canvasY1) {
          const [col, row] = r.key.split(',').map(Number);
          panels.push({ screenId: dim.screenId, screen: dim.screen, data: dim.data, col, row, key: r.key });
        }
      });
      continue;
    }
    const drawPanelSize = dim.panelWidth;
    const screenX = dim.screenX;
    const screenY = dim.screenY;

    const geo = dim.geo;
    for(let c = 0; c < dim.pw; c++) {
      for(let r = 0; r < geo.effectivePh; r++) {
        const px = screenX + c * drawPanelSize;
        const py = screenY + geo.rowY(r);
        const px2 = px + drawPanelSize;
        const py2 = py + geo.rowH(r);

        // Check if panel overlaps with selection rect
        if(px < canvasX2 && px2 > canvasX1 && py < canvasY2 && py2 > canvasY1) {
          panels.push({
            screenId: dim.screenId,
            screen: dim.screen,
            data: dim.data,
            col: c,
            row: r,
            key: `${c},${r}`
          });
        }
      }
    }
  }
  return panels;
}

// Toggle panel deletion in Combined view (syncs to Complex tab)
// Toggles one panel's deleted state and nothing else — no recalc, no render. Split out so a
// multi-panel delete can mutate the whole selection first and pay for one refresh, instead of
// a full calculate() + renderCombinedView() per panel.
function applyCombinedPanelDelete(screenId, panelKey) {
  const screen = screens[screenId];
  if(!screen || !screen.data) return false;

  // Ensure deletedPanels is a Set
  if(!(screen.data.deletedPanels instanceof Set)) {
    if(Array.isArray(screen.data.deletedPanels)) {
      screen.data.deletedPanels = new Set(screen.data.deletedPanels);
    } else {
      screen.data.deletedPanels = new Set();
    }
  }

  // Toggle the panel
  if(screen.data.deletedPanels.has(panelKey)) {
    screen.data.deletedPanels.delete(panelKey);
  } else {
    screen.data.deletedPanels.add(panelKey);
  }

  // If this is the current screen, sync to global deletedPanels
  if(screenId === currentScreenId) {
    deletedPanels = new Set(screen.data.deletedPanels);
  }
  return true;
}

function toggleCombinedPanelDelete(screenId, panelKey) {
  if(!applyCombinedPanelDelete(screenId, panelKey)) return;
  recalculateCombinedScreens([screenId]);
  renderCombinedView();
}

// Batch delete/restore for a whole selection. Recalculates each screen the selection touched
// exactly once, however many of its panels were involved. Deleting a panel on a screen that
// isn't the open one used to leave its calculatedData behind, so the combined specs bar kept
// reporting the pre-delete panel count.
function toggleCombinedPanelsDelete(entries) {
  const touched = new Set();
  entries.forEach(function(e) {
    if(applyCombinedPanelDelete(e[0], e[1])) touched.add(e[0]);
  });
  if(touched.size === 0) return;
  recalculateCombinedScreens(Array.from(touched));
  renderCombinedView();
}

// Show context menu for Combined view panel.
// layoutKind decides which options belong here: the power canvas offers only power
// options, the data canvas only data options, and neither offers panel deletion —
// those stay on the standard canvas where the whole panel grid is the subject.
function showCombinedPanelContextMenu(x, y, panelInfo, layoutKind) {
  // Remove existing menu if any
  const existingMenu = document.getElementById('combinedPanelContextMenu');
  if(existingMenu) existingMenu.remove();

  const kind = layoutKind || 'standard';
  const showPower = (kind === 'standard' || kind === 'power');
  const showData = (kind === 'standard' || kind === 'data');
  const { screenId, screen, data, col, row, key } = panelInfo;
  // A drawn screen's panels are added and removed in Draw, not knocked out here
  const showDelete = (kind === 'standard') && !data.freeCellPanel;

  // Get selected panel count (use multi-selection if available, otherwise single)
  const selectedCount = combinedSelectedPanels.size > 0 ? combinedSelectedPanels.size : 1;
  const panelLabel = selectedCount === 1 ? 'panel' : 'panels';

  // Check if panel is deleted (for single panel)
  let isDeleted = false;
  if(data.deletedPanels instanceof Set) {
    isDeleted = data.deletedPanels.has(key);
  } else if(Array.isArray(data.deletedPanels)) {
    isDeleted = data.deletedPanels.includes(key);
  }

  // Create context menu
  const menu = document.createElement('div');
  menu.id = 'combinedPanelContextMenu';
  menu.style.position = 'fixed';
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  menu.style.background = '#242424';
  menu.style.border = '2px solid ' + (screen.color || '#10b981');
  menu.style.borderRadius = '6px';
  menu.style.padding = '4px 0';
  menu.style.zIndex = '10000';
  menu.style.minWidth = '220px';
  menu.style.boxShadow = '0 4px 12px rgba(0,0,0,0.6)';

  // Header showing selection count
  const header = document.createElement('div');
  if(selectedCount === 1) {
    // A drawn screen names its panels by their own columns and rows (freePanelNames)
    const panelName = data.freeCellPanel
      ? freePanelNames(data.freePanels, getAllPanels(), data.freeCell_mm).get(key)
      : `${col+1}.${row+1}`;
    header.textContent = `${screen.name} - Panel ${panelName}`;
  } else {
    header.textContent = `${selectedCount} panels selected`;
  }
  header.style.padding = '8px 12px';
  header.style.color = screen.color || '#10b981';
  header.style.fontWeight = 'bold';
  header.style.fontSize = '13px';
  header.style.borderBottom = '1px solid #383838';
  menu.appendChild(header);

  // Helper to create menu option
  function createMenuOption(text, hoverColor, onClick) {
    const option = document.createElement('div');
    option.textContent = text;
    option.style.padding = '10px 12px';
    option.style.cursor = 'pointer';
    option.style.color = '#e0e0e0';
    option.style.fontSize = '13px';
    option.addEventListener('mouseover', function() {
      option.style.background = hoverColor;
    });
    option.addEventListener('mouseout', function() {
      option.style.background = 'transparent';
    });
    option.addEventListener('click', onClick);
    return option;
  }

  // Assign Custom Circuit # option (power)
  if(showPower) {
    const circuitOption = createMenuOption(
      `Assign Circuit # to ${selectedCount} ${panelLabel}`,
      '#2a4a6a',
      function() {
        menu.remove();
        promptAssignCombinedCircuit();
      }
    );
    menu.appendChild(circuitOption);

    // Put the whole selection on one circuit, numbered by the app
    if(selectedCount > 1) {
      menu.appendChild(createMenuOption('Join as One Circuit', '#2a4a6a', function() {
        menu.remove();
        joinCombinedSelection();
      }));
    }

    // Assign SOCA # option — only when the selection sits inside ONE screen and spans 2+
    // columns and 2+ rows, matching the Complex-view gate in interact/standard-canvas.js.
    const socaSel = combinedSelectionForSoca(screenId, key);
    if(socaSel) {
      const socaOption = createMenuOption(
        `Assign SOCA # to ${socaSel.keys.length} ${socaSel.keys.length === 1 ? 'panel' : 'panels'}`,
        '#2a4a6a',
        function() {
          menu.remove();
          promptAssignCombinedSoca(socaSel.screenId, socaSel.keys);
        }
      );
      menu.appendChild(socaOption);
    }
  }

  // Assign Custom Data Line # option (data)
  if(showData) {
    const dataOption = createMenuOption(
      `Assign Data Port to ${selectedCount} ${panelLabel}`,
      '#4a2a6a',
      function() {
        menu.remove();
        promptAssignCombinedDataLine();
      }
    );
    menu.appendChild(dataOption);

    // A line drawn through the screens: carry on drawing it, change where it goes, or remove it
    const run = selectedCount === 1 ? dataRunAt(screenId, key) : null;
    const runInfo = run ? dataRunInfo(run) : null;
    if(runInfo) {
      menu.appendChild(createMenuOption(`Change data line ${runInfo.label} (whole line)…`, '#4a2a6a', function() {
        menu.remove();
        combinedSelectedPanels.clear();
        run.panels.forEach(ref => combinedSelectedPanels.add(ref));
        promptAssignCombinedDataLine(runInfo.current);
      }));
      menu.appendChild(createMenuOption(`Carry on drawing line ${runInfo.label}`, '#4a2a6a', function() {
        menu.remove();
        editCombinedDataRun(run.id);
      }));
      menu.appendChild(createMenuOption(`Remove line ${runInfo.label}`, '#6a2a2a', function() {
        menu.remove();
        removeCombinedDataRun(run.id);
      }));
    }

    // Change a whole data line — offered when the one panel right-clicked is where a
    // line starts. Selects every panel on the line and opens Assign Data Port showing
    // where the line goes now.
    const startedLine = (selectedCount === 1 && typeof dataLineStartingAt === 'function')
      ? dataLineStartingAt(screenId, key) : null;
    if(startedLine) {
      menu.appendChild(createMenuOption(
        `Change data line ${startedLine.label} (whole line)…`,
        '#4a2a6a',
        function() {
          menu.remove();
          combinedSelectedPanels.clear();
          startedLine.panels.forEach(k => combinedSelectedPanels.add(`${screenId}:${k}`));
          promptAssignCombinedDataLine(startedLine.current);
        }
      ));
    }
  }

  // Reset — scoped to the layout it was opened from: the data canvas resets only
  // data, the power canvas only power, and the standard canvas everything.
  const resetSel = combinedSelectionPanels(screenId, key);
  if(combinedSelectionHasOverrides(resetSel, kind)) {
    menu.appendChild(createMenuOption(
      'Reset selected panels',
      '#6a4a2a',
      function() {
        menu.remove();
        resetCombinedSelectedPanels(resetSel, kind);
      }
    ));
  }

  // Delete/Restore option
  if(showDelete) {
    const toggleOption = createMenuOption(
      selectedCount > 1 ? `Delete ${selectedCount} ${panelLabel}` : (isDeleted ? 'Restore Panel' : 'Delete Panel'),
      isDeleted ? '#2a6a2a' : '#6a2a2a',
      function() {
        if(combinedSelectedPanels.size > 0) {
          toggleCombinedPanelsDelete(
            Array.from(combinedSelectedPanels).map(pkey => pkey.split(':'))
          );
          combinedSelectedPanels.clear();
        } else {
          toggleCombinedPanelDelete(screenId, key);
        }
        menu.remove();
      }
    );
    toggleOption.style.borderTop = '1px solid #383838';
    menu.appendChild(toggleOption);
  }

  // Go to screen option (only for single selection)
  if(selectedCount === 1) {
    const goToOption = createMenuOption(
      `Edit in ${screen.name} tab`,
      '#0a66c2',
      function() {
        menu.remove();
        switchToScreen(screenId);
        switchMobileView('complex');
      }
    );
    goToOption.style.borderTop = '1px solid #383838';
    menu.appendChild(goToOption);
  }

  document.body.appendChild(menu);

  // Adjust position if menu goes off screen
  const menuRect = menu.getBoundingClientRect();
  if(menuRect.right > window.innerWidth) {
    menu.style.left = (window.innerWidth - menuRect.width - 10) + 'px';
  }
  if(menuRect.bottom > window.innerHeight) {
    menu.style.top = (window.innerHeight - menuRect.height - 10) + 'px';
  }

  // Close menu on click outside
  function closeMenu(e) {
    if(!menu.contains(e.target)) {
      menu.remove();
      document.removeEventListener('click', closeMenu);
      document.removeEventListener('touchstart', closeMenu);
    }
  }
  setTimeout(() => {
    document.addEventListener('click', closeMenu);
    document.addEventListener('touchstart', closeMenu);
  }, 100);
}

// Prompt for a custom SOCA # and/or circuit # and assign them to the selected panels.
// Mirrors showCircuitNumberPrompt() in interact/standard-canvas.js — the same dual-field
// modal, the same validation, and the same rule that a blank field CLEARS that assignment —
// but writes into each screen's data, since a combined selection can span screens.
async function promptAssignCombinedCircuit() {
  // Get panels to assign (use multi-selection or single selected panel)
  const panelsToAssign = [];
  if(combinedSelectedPanels.size > 0) {
    combinedSelectedPanels.forEach(pkey => {
      const [screenId, panelKey] = pkey.split(':');
      panelsToAssign.push({ screenId, panelKey });
    });
  } else if(combinedSelectedPanel) {
    panelsToAssign.push({
      screenId: combinedSelectedPanel.screenId,
      panelKey: combinedSelectedPanel.key
    });
  }

  if(panelsToAssign.length === 0) return;

  const result = await showSocaCircuitPrompt(panelsToAssign.length);
  if(result === null) return; // Cancelled

  const socaRaw = (result.soca || '').trim();
  const circRaw = (result.circuit || '').trim();

  let socaNum = null;
  if(socaRaw !== '') {
    socaNum = parseSocaInput(socaRaw);
    if(socaNum === null) {
      showAlert('Please enter a valid SOCA (1-99 or A-Z)');
      return;
    }
  }

  let circNum = null;
  if(circRaw !== '') {
    circNum = parseInt(circRaw);
    if(isNaN(circNum) || circNum < 1 || circNum > 999) {
      showAlert('Please enter a valid circuit number between 1 and 999');
      return;
    }
  }

  // Group panels by screen for efficient updates
  const panelsByScreen = {};
  panelsToAssign.forEach(p => {
    if(!panelsByScreen[p.screenId]) panelsByScreen[p.screenId] = [];
    panelsByScreen[p.screenId].push(p.panelKey);
  });

  // Across several screens, or on a circuit already joined, a circuit number means one circuit
  const refs = panelsToAssign.map(p => joinedPanelRef(p.screenId, p.panelKey));
  const run = circuitRuns.find(r => r.panels.length === refs.length && refs.every(ref => r.panels.includes(ref)));
  if(circNum !== null && (run || Object.keys(panelsByScreen).length > 1)) {
    joinCombinedPanels(refs, socaNum, circNum);
    return;
  }

  // One circuit can only hold so many panels. The limit is per screen (each has its own
  // voltage/breaker/panel type), so check every screen the selection touches before
  // writing anything — a partial assignment would be worse than none.
  if(circNum !== null) {
    for(const screenId of Object.keys(panelsByScreen)) {
      const screen = screens[screenId];
      if(!screen || !screen.data) continue;
      const inp = (typeof resolveScreenPowerInputs === 'function') ? resolveScreenPowerInputs(screen.data) : null;
      if(!inp) continue;
      const liveCount = panelsByScreen[screenId].filter(k => !inp.deletedPanels.has(k)).length;
      if(liveCount > inp.panelsPerCircuit) {
        showAlert(
          `${screen.name} has ${liveCount} panels selected but its max per circuit is ${inp.panelsPerCircuit}. ` +
          `Reduce the selection or raise panels-per-circuit.`
        );
        return;
      }
    }
  }

  // Apply to each screen's data
  leaveCircuitRuns(refs);
  Object.keys(panelsByScreen).forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;

    const socaMap = toCombinedSocaMap(screen.data.customSocaAssignments);
    const circuitMap = toCombinedSocaMap(screen.data.customCircuitAssignments);

    // Update each panel — a blank field clears that override
    panelsByScreen[screenId].forEach(panelKey => {
      if(socaNum === null) socaMap.delete(panelKey);
      else socaMap.set(panelKey, socaNum);

      if(circNum === null) circuitMap.delete(panelKey);
      else circuitMap.set(panelKey, circNum);
    });

    screen.data.customSocaAssignments = socaMap;
    screen.data.customCircuitAssignments = circuitMap;

    // If this is the current screen, sync to the globals
    if(screenId === currentScreenId) {
      customSocaAssignments = new Map(socaMap);
      customCircuitAssignments = new Map(circuitMap);
    }
  });

  // Always recalculate — the current screen caches the shared-distro label map in its
  // calculatedData, and changing any group member's SOCAs invalidates it. Every screen the
  // selection touched needs its own calculatedData rebuilt too, or the combined SOCA table
  // keeps drawing that screen's old SOCAs; see recalculateCombinedScreens().
  recalculateCombinedScreens(Object.keys(panelsByScreen));

  // Clear selection and re-render
  combinedSelectedPanels.clear();
  combinedSelectedPanel = null;
  syncCombinedSelectedPanel();
  renderCombinedView();
}

// Run one circuit through the selected panels, on however many screens
function joinCombinedSelection() {
  joinCombinedPanels([...combinedSelectedPanels], null, null);
}

function joinCombinedPanels(selected, socaNum, circNum) {
  const refs = selected.filter(ref => {
    const p = splitJoinedPanelRef(ref);
    return !isCombinedPanelDeleted(screens[p.screenId].data, p.key);
  });
  if(!refs.length) return;
  const blocked = joinCircuitBlocker(refs);
  if(blocked) { showAlert(blocked); return; }

  saveState();
  saveCurrentScreenData();
  // The run replaces any numbers typed on these panels
  const screenIds = [...new Set(refs.map(ref => splitJoinedPanelRef(ref).screenId))];
  screenIds.forEach(id => COMBINED_POWER_MAPS.forEach(m => { screens[id].data[m] = toCombinedSocaMap(screens[id].data[m]); }));
  refs.map(splitJoinedPanelRef).forEach(p => COMBINED_POWER_MAPS.forEach(m => screens[p.screenId].data[m].delete(p.key)));
  screenIds.forEach(syncCombinedOverridesToGlobals);
  joinCircuit(refs, socaNum, circNum);

  combinedSelectedPanels.clear();
  combinedSelectedPanel = null;
  syncCombinedSelectedPanel();

  // Circuits that run through several screens mean one distro for the show
  if(!combinedScreensAllHaveFlag('sharedDistro')) {
    combinedShareDistroOn = true;
    applyCombinedPowerFlag('sharedDistro', true);
    return;
  }
  calculate(); // brings every screen's power numbers in line and redraws the Combined view
}

// Prompt user for custom data line number and assign to selected panels
// seed: optional { proc, box, port } to open the dialog with instead of the first
// panel's own assignment (used when changing a whole line).
async function promptAssignCombinedDataLine(seed) {
  // Get panels to assign (use multi-selection or single selected panel)
  const panelsToAssign = [];
  if(combinedSelectedPanels.size > 0) {
    combinedSelectedPanels.forEach(pkey => {
      const [screenId, panelKey] = pkey.split(':');
      panelsToAssign.push({ screenId, panelKey });
    });
  } else if(combinedSelectedPanel) {
    panelsToAssign.push({
      screenId: combinedSelectedPanel.screenId,
      panelKey: combinedSelectedPanel.key
    });
  }

  if(panelsToAssign.length === 0) return;

  // Group panels by screen up front — the dialog and the capacity check both
  // need to know which screens are involved.
  const panelsByScreen = {};
  panelsToAssign.forEach(p => {
    if(!panelsByScreen[p.screenId]) panelsByScreen[p.screenId] = [];
    panelsByScreen[p.screenId].push(p.panelKey);
  });
  const screenIds = Object.keys(panelsByScreen);

  // Panels on several screens become one line
  if(screenIds.length > 1) {
    const cantJoin = joinDataBlocker(panelsToAssign.map(p => joinedPanelRef(p.screenId, p.panelKey)));
    if(cantJoin) { showAlert(cantJoin); return; }
  }

  const seedScreen = screens[panelsToAssign[0].screenId];
  const seedData = seedScreen ? seedScreen.data : null;
  const topology = resolveProcessorTopology(
    (seedData && seedData.processor) || 'Brompton_SX40',
    (seedData && seedData.mx40ConnectionMode) || 'direct'
  );

  const seedDest = toCombinedDestMap(seedData && seedData.customDataDestinations).get(panelsToAssign[0].panelKey) || {};
  const seedLines = toCombinedSocaMap(seedData && seedData.customDataLineAssignments);
  const current = seed || {
    proc: seedDest.proc !== undefined ? seedDest.proc : null,
    box: seedDest.box !== undefined ? seedDest.box : null,
    port: seedLines.has(panelsToAssign[0].panelKey) ? seedLines.get(panelsToAssign[0].panelKey) : null
  };

  const result = await showDataPortPrompt(panelsToAssign.length, topology, current,
                                          dataPortHintFor(panelsToAssign[0].screenId, topology, current, panelsByScreen[panelsToAssign[0].screenId]));
  if(result === null) return; // Cancelled

  // Processor and box accept a letter or a number, like the SOCA input.
  const parsed = resolveDataPortInput(result, topology);
  if(parsed.error) { showAlert(parsed.error); return; }
  result.proc = parsed.proc;
  result.box = parsed.box;

  if(result.port !== null && (result.port < 1 || result.port > 999)) {
    showAlert('Please enter a valid port number between 1 and 999');
    return;
  }

  for(const screenId of screenIds) {
    const blocked = dataPortAssignmentBlocker(screenId, panelsByScreen[screenId], topology, result);
    if(blocked) { showAlert(blocked, 'Loop-back Port'); return; }
  }

  // Taking a port another line holds leaves that line with no port — confirm first
  const takeover = dataPortTakeoverWarning(panelsByScreen, result);
  if(takeover && !(await showConfirm(takeover, 'Port Already Assigned'))) return;

  if(typeof saveState === 'function') saveState();

  // Only these lines change: everything else on the processors is pinned where it is.
  // The open screen is written through its live globals, so saveCurrentScreenData()
  // carries it into the screen's data.
  applyDataPortAssignment(panelsByScreen, result);

  // Always recalculate: the port plan spans every screen, so a change on one wall
  // can move another wall's ports. The same trap promptAssignCombinedSoca() hits
  // with its cached label map — and each edited screen needs its own calculatedData
  // rebuilt, not just the open one.
  recalculateCombinedScreens(screenIds);

  // Clear selection and re-render
  combinedSelectedPanels.clear();
  combinedSelectedPanel = null;
  syncCombinedSelectedPanel();
  renderCombinedView();
}

// ==================== COMBINED "ASSIGN SOCA #" (PER PANEL) ====================

// The current combined selection, but only when it can take a SOCA assignment: every panel
// must belong to ONE screen and the block must span 2+ columns and 2+ rows — the same gate
// showContextMenu() applies in interact/standard-canvas.js. Returns { screenId, keys } or null.
function combinedSelectionForSoca(fallbackScreenId, fallbackKey) {
  let screenId = null;
  const keys = [];

  if(combinedSelectedPanels.size > 0) {
    for(const pkey of combinedSelectedPanels) {
      const [sid, pk] = pkey.split(':');
      if(screenId === null) screenId = sid;
      else if(sid !== screenId) return null; // spans more than one screen
      keys.push(pk);
    }
  } else if(fallbackScreenId && fallbackKey) {
    screenId = fallbackScreenId;
    keys.push(fallbackKey);
  }

  if(!screenId || keys.length === 0) return null;

  const cols = new Set(), rows = new Set();
  keys.forEach(k => {
    const [c, r] = k.split(',').map(Number);
    cols.add(c); rows.add(r);
  });
  if(cols.size < 2 || rows.size < 2) return null;

  return { screenId, keys };
}

// customSocaAssignments / customCircuitAssignments may be a Map or an array of entries
// (from loaded JSON) — normalise to a Map we can write into.
// The current combined selection as [{ screenId, panelKey }], falling back to the
// panel that was right-clicked.
function combinedSelectionPanels(fallbackScreenId, fallbackKey) {
  const out = [];
  if(combinedSelectedPanels.size > 0) {
    combinedSelectedPanels.forEach(pkey => {
      const [sid, pk] = pkey.split(':');
      out.push({ screenId: sid, panelKey: pk });
    });
  } else if(fallbackScreenId && fallbackKey) {
    out.push({ screenId: fallbackScreenId, panelKey: fallbackKey });
  }
  return out;
}

// Which per-panel overrides a reset clears, by the layout it was opened from.
// Only the standard layout owns panel deletion, so only it restores deleted panels.
const COMBINED_POWER_MAPS = ['customCircuitAssignments', 'customSocaAssignments'];
const COMBINED_DATA_MAPS = ['customDataLineAssignments', 'customDataDestinations'];

function combinedResetMaps(kind) {
  if(kind === 'power') return COMBINED_POWER_MAPS;
  if(kind === 'data') return COMBINED_DATA_MAPS;
  return COMBINED_POWER_MAPS.concat(COMBINED_DATA_MAPS);
}

function combinedSelectionHasOverrides(sel, kind) {
  const maps = combinedResetMaps(kind);
  const clearsDeleted = (kind === 'standard');
  return sel.some(p => {
    const screen = screens[p.screenId];
    if(!screen || !screen.data) return false;
    if(clearsDeleted && toCombinedDeletedSet(screen.data.deletedPanels).has(p.panelKey)) return true;
    if(maps.includes('customCircuitAssignments') && circuitRunAt(p.screenId, p.panelKey)) return true;
    if(maps.includes('customDataLineAssignments') && dataRunAt(p.screenId, p.panelKey)) return true;
    return maps.some(m => toCombinedDestMap(screen.data[m]).has(p.panelKey));
  });
}

function toCombinedDeletedSet(value) {
  if(value instanceof Set) return value;
  if(Array.isArray(value)) return new Set(value);
  if(value && typeof value[Symbol.iterator] === 'function') return new Set([...value]);
  return new Set();
}

// Drop the selected panels' overrides for this layout.
function resetCombinedSelectedPanels(sel, kind) {
  if(!sel.length) return;
  if(typeof saveState === 'function') saveState();

  const maps = combinedResetMaps(kind);
  const clearsDeleted = (kind === 'standard');

  const byScreen = {};
  sel.forEach(p => { (byScreen[p.screenId] = byScreen[p.screenId] || []).push(p.panelKey); });
  const refs = sel.map(p => joinedPanelRef(p.screenId, p.panelKey));
  if(maps.includes('customCircuitAssignments')) leaveCircuitRuns(refs);
  if(maps.includes('customDataLineAssignments')) leaveDataRuns(refs);

  Object.keys(byScreen).forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;
    if(clearsDeleted) screen.data.deletedPanels = toCombinedDeletedSet(screen.data.deletedPanels);
    maps.forEach(m => { screen.data[m] = toCombinedDestMap(screen.data[m]); });

    byScreen[screenId].forEach(panelKey => {
      if(clearsDeleted) screen.data.deletedPanels.delete(panelKey);
      maps.forEach(m => screen.data[m].delete(panelKey));
    });

    syncCombinedOverridesToGlobals(screenId);
  });

  finishCombinedReset(Object.keys(byScreen));
}

function syncCombinedOverridesToGlobals(screenId) {
  if(screenId !== currentScreenId) return;
  const d = screens[screenId].data;
  deletedPanels = new Set(d.deletedPanels);
  customCircuitAssignments = new Map(d.customCircuitAssignments);
  customSocaAssignments = new Map(d.customSocaAssignments);
  customDataLineAssignments = new Map(d.customDataLineAssignments);
  customDataDestinations = new Map(d.customDataDestinations);
}

function finishCombinedReset(screenIds) {
  combinedSelectedPanels.clear();
  combinedSelectedPanel = null;
  syncCombinedSelectedPanel();
  // Always recalculate: circuits, SOCAs and the port plan all span screens, and every
  // reset screen needs its own calculatedData rebuilt, not just the open one.
  recalculateCombinedScreens(screenIds);
  renderCombinedView();
}

function toCombinedDestMap(value) {
  if(value instanceof Map) return value;
  if(Array.isArray(value)) return new Map(value);
  return new Map();
}

function toCombinedSocaMap(value) {
  if(value instanceof Map) return new Map(value);
  if(Array.isArray(value)) return new Map(value.filter(e => Array.isArray(e) && e.length === 2));
  return new Map();
}

// Assign a SOCA # to a block of panels in one screen. Mirrors showAssignSocaPrompt() in
// interact/standard-canvas.js — same row-banded column bundling into circuits and the same guard —
// but writes into screens[screenId].data instead of the current screen's globals.
// calculate() only ever rebuilds screens[currentScreenId].calculatedData, but the combined
// SOCA table reads calculatedData.socaBreakdown for EVERY selected screen. Editing a screen
// that isn't the open one leaves its cached breakdown behind, so the table keeps drawing the
// old SOCAs -- and their old resistor colours -- until that screen next becomes current. The
// power canvas never shows this because it recomputes from screen.data on every render.
// Borrow the edited screen the way structureInfoLinesForScreen() does so its cache is rebuilt,
// then calculate() once more to put the open screen back. Must not be called from inside a
// render: calculate() calls renderCombinedView(), which would recurse.
function recalculateCombinedScreens(screenIds) {
  if(typeof calculate !== 'function') return;
  const ids = (Array.isArray(screenIds) ? screenIds : [screenIds]).filter(id => screens[id]);
  const others = ids.filter(id => id !== currentScreenId);
  if(others.length === 0) { calculate(); return; }

  // Same save / point currentScreenId / load / calculate cycle the project loader runs in
  // config/save-load.js to populate every screen's calculatedData. currentScreenId has to
  // move: loadScreenData() only fills the globals, so calculate() would otherwise write the
  // borrowed screen's numbers into the open screen's calculatedData. One restore covers the
  // whole list -- an edit can span several screens, and each round trip is a full recalc.
  const prev = currentScreenId;
  isBulkRecalculating = true;
  try {
    others.forEach(id => {
      saveCurrentScreenData();
      currentScreenId = id;
      loadScreenData(id);
      calculate();
    });
  } catch(e) {
    console.error('recalculateCombinedScreens failed for ' + others.join(', ') + ':', e);
  } finally {
    isBulkRecalculating = false;
    try {
      saveCurrentScreenData();
      currentScreenId = prev;
      loadScreenData(prev);
      calculate();
    } catch(e) {
      console.error('recalculateCombinedScreens restore failed:', e);
    }
  }
}

async function promptAssignCombinedSoca(screenId, keys) {
  const screen = screens[screenId];
  if(!screen || !screen.data || !keys || keys.length === 0) return;

  const inp = (typeof resolveScreenPowerInputs === 'function') ? resolveScreenPowerInputs(screen.data) : null;
  if(!inp) return;

  const result = await showSocaOnlyPrompt(keys.length);
  if(result === null || result === undefined) return;

  const socaNum = parseSocaInput(result);
  if(socaNum === null) {
    showAlert('Please enter a valid SOCA (1-99 or A-Z)');
    return;
  }

  const ppc = inp.panelsPerCircuit;

  // Group the selected panels by column
  const byCol = new Map();
  keys.forEach(k => {
    if(inp.deletedPanels.has(k)) return;
    const c = parseInt(k.split(',')[0]);
    if(!byCol.has(c)) byCol.set(c, []);
    byCol.get(c).push(k);
  });
  const sortedCols = [...byCol.keys()].sort((a, b) => a - b);
  if(sortedCols.length === 0) return;

  const plan = planSocaCircuits(byCol, sortedCols, ppc);
  if(plan.error) {
    showAlert(plan.error);
    return;
  }

  leaveCircuitRuns(joinedPanelRefs(screenId, keys));
  const socaMap = toCombinedSocaMap(screen.data.customSocaAssignments);
  const circuitMap = toCombinedSocaMap(screen.data.customCircuitAssignments);
  const baseCircuit = (socaNum - 1) * 6 + 1;

  plan.circuits.forEach((keys, idx) => {
    keys.forEach(key => {
      socaMap.set(key, socaNum);
      circuitMap.set(key, baseCircuit + idx);
    });
  });

  screen.data.customSocaAssignments = socaMap;
  screen.data.customCircuitAssignments = circuitMap;

  if(screenId === currentScreenId) {
    customSocaAssignments = new Map(socaMap);
    customCircuitAssignments = new Map(circuitMap);
  }

  // Always recalculate, even when another screen was edited: the CURRENT screen caches the
  // shared-distro label map in its calculatedData, and sharedDistroSocaLabelMap() prefers that
  // cache over the live plan. Changing any group member's SOCAs invalidates it, so skipping
  // this leaves the current screen labelled from a stale plan while every other screen uses
  // the fresh one — which shows up as two screens sharing a SOCA label. The edited screen
  // needs the same treatment for its own socaBreakdown; see recalculateCombinedScreen().
  recalculateCombinedScreens([screenId]);

  combinedSelectedPanels.clear();
  combinedSelectedPanel = null;
  syncCombinedSelectedPanel();
  renderCombinedView();
}

// Setup Combined canvas touch/click handlers.
// The standard canvas additionally supports screen dragging (Manual Adjust) and
// double-click delete; the power and data canvases are selection-only, and their context
// menus offer just the options that belong to that layout.
function setupCombinedCanvasHandlers() {
  bindCombinedDocumentSelectionHandlers();
  COMBINED_SELECTABLE_CANVASES.forEach(({ id, layoutKind }) => {
    setupCombinedCanvasHandlersFor(id, layoutKind);
  });
}

// mousemove/mouseup live on `document` so a drag that leaves the canvas keeps working.
// They are shared by all three canvases, so they must be registered exactly once —
// combinedMarqueeCanvasId says which canvas the active drag belongs to.
function bindCombinedDocumentSelectionHandlers() {
  if(combinedDocHandlersBound) return;
  combinedDocHandlersBound = true;

  document.addEventListener('mousemove', function(e) {
    if(!combinedIsMouseSelecting) return;

    combinedMarqueeX2 = e.clientX;
    combinedMarqueeY2 = e.clientY;

    const dx = Math.abs(e.clientX - combinedMouseSelectStart.x);
    const dy = Math.abs(e.clientY - combinedMouseSelectStart.y);

    // Only start the box once dragged past the click threshold
    if(!combinedMarqueeMoved && dx <= 4 && dy <= 4) return;

    combinedMarqueeMoved = true;
    applyCombinedMarqueeSelection(e.ctrlKey || e.metaKey || e.shiftKey);
  });

  document.addEventListener('mouseup', function(e) {
    endCombinedDrag();

    if(combinedIsMouseSelecting && !combinedMarqueeMoved) {
      // No drag - treat as a plain click on the panel under the cursor
      useCombinedSelection(combinedMarqueeCanvasId);
      const canvas = document.getElementById(combinedMarqueeCanvasId);
      const panel = canvas ? getCombinedPanelAtPosition(canvas, e.clientX, e.clientY) : null;
      if(panel) {
        const panelKey = `${panel.screenId}:${panel.key}`;
        const isMultiSelect = e.ctrlKey || e.metaKey || e.shiftKey;
        const wasSelected = combinedSelectedPanels.has(panelKey);

        if(!isMultiSelect) {
          combinedSelectedPanels.clear();
        }
        if(wasSelected) {
          combinedSelectedPanels.delete(panelKey);
        } else {
          combinedSelectedPanels.add(panelKey);
        }
      } else if(!(e.ctrlKey || e.metaKey || e.shiftKey)) {
        // Clicking empty canvas space clears the selection
        combinedSelectedPanels.clear();
      }
      combinedSelectedPanel = null;
      syncCombinedSelectedPanel();
    }

    const wasSelecting = combinedIsMouseSelecting;
    combinedIsMouseSelecting = false;
    endCombinedMarquee();
    if(wasSelecting) redrawCombinedCanvas(combinedMarqueeCanvasId); // final render without the box
  });
}

function setupCombinedCanvasHandlersFor(canvasId, layoutKind) {
  const canvas = document.getElementById(canvasId);
  if(!canvas) return;

  // Prevent duplicate handlers (the flag lives on the element, so it is already per-canvas)
  if(canvas.dataset.combinedHandlersSet) return;
  canvas.dataset.combinedHandlersSet = 'true';

  // Screen dragging and delete are standard-canvas only: the power/data canvases follow
  // the standard arrangement and offer no delete options. Manual Adjust belongs to the
  // standard canvas, so it never blocks panel selection on the power/data canvases.
  const allowScreenDrag = (layoutKind === 'standard');
  const allowDelete = (layoutKind === 'standard');

  // Touch state (per canvas)
  let touchStartPos = { x: 0, y: 0 };
  let touchLastPos = { x: 0, y: 0 };
  let touchStartPanel = null;

  // ===== MOUSE HANDLERS (Desktop) =====

  // Mouse down - start drag (if Manual Adjust) or start panel selection
  canvas.addEventListener('mousedown', function(e) {
    if(e.button !== 0 || isDrawingCombinedData(canvasId)) return; // Only left click

    if(allowScreenDrag && combinedManualAdjust) {
      // Manual Adjust mode: drag screens
      const screenDim = getCombinedScreenAtPosition(canvas, e.clientX, e.clientY);
      if(screenDim) {
        combinedDragState.isDragging = true;
        combinedDragState.screenDim = screenDim;
        combinedDragState.startX = e.clientX;
        combinedDragState.startY = e.clientY;
        combinedDragState.startPosX = screenDim.x;
        combinedDragState.startPosY = screenDim.y;
        canvas.style.cursor = 'grabbing';
        e.preventDefault();
      }
    } else if(!(allowScreenDrag && combinedManualAdjust)) {
      // Panel selection mode: anchor the drag box. The selection is not touched
      // until the mouse moves (marquee) or is released without moving (click).
      // Ignore the mousedown a touch device synthesizes after a tap
      if(Date.now() - combinedLastTouch < 700) return;

      e.preventDefault(); // suppress native drag/text selection while dragging the box

      useCombinedSelection(canvasId);
      combinedMarqueeCanvasId = canvasId;
      combinedMouseSelectStart.x = e.clientX;
      combinedMouseSelectStart.y = e.clientY;
      combinedIsMouseSelecting = true;

      combinedMarqueeActive = true;
      combinedMarqueeMoved = false;
      combinedMarqueeX1 = combinedMarqueeX2 = e.clientX;
      combinedMarqueeY1 = combinedMarqueeY2 = e.clientY;
      combinedMarqueeBase = new Set(combinedSelectedPanels);
    }
  });

  // Mouse move - drag screen (standard canvas only; the box is handled on document)
  if(allowScreenDrag) {
    canvas.addEventListener('mousemove', function(e) {
      if(combinedDragState.isDragging) moveCombinedDrag(canvas, e.clientX, e.clientY);
    });
  }

  // Right-click - context menu for panel (desktop)
  canvas.addEventListener('contextmenu', function(e) {
    e.preventDefault();
    if(allowScreenDrag && combinedManualAdjust) return; // No panel menu in adjust mode

    useCombinedSelection(canvasId);
    const panelInfo = getCombinedPanelAtPosition(canvas, e.clientX, e.clientY);
    if(panelInfo) {
      // If clicked panel is not in selection, clear and select only it
      const panelKey = `${panelInfo.screenId}:${panelInfo.key}`;
      if(!combinedSelectedPanels.has(panelKey)) {
        combinedSelectedPanels.clear();
        combinedSelectedPanels.add(panelKey);
      }
      combinedSelectedPanel = panelInfo;
      syncCombinedSelectedPanel();
      redrawCombinedCanvas(canvasId); // Show highlight
      showCombinedPanelContextMenu(e.clientX, e.clientY, panelInfo, layoutKind);
    }
  });

  // Double-click to quick toggle delete (desktop, standard canvas only)
  if(allowDelete) {
    canvas.addEventListener('dblclick', function(e) {
      if(combinedManualAdjust) return; // No panel actions in adjust mode

      useCombinedSelection(canvasId);
      // A drawn screen's panels are removed in Draw, not knocked out here
      const dblPanel = getCombinedPanelAtPosition(canvas, e.clientX, e.clientY);
      if(dblPanel && dblPanel.data.freeCellPanel) return;
      // Delete all selected panels
      if(combinedSelectedPanels.size > 0) {
        toggleCombinedPanelsDelete(
          Array.from(combinedSelectedPanels).map(key => key.split(':'))
        );
        combinedSelectedPanels.clear();
      } else {
        const panelInfo = getCombinedPanelAtPosition(canvas, e.clientX, e.clientY);
        if(panelInfo) {
          toggleCombinedPanelDelete(panelInfo.screenId, panelInfo.key);
        }
      }
    });
  }

  // ===== TOUCH HANDLERS (Mobile) =====

  canvas.addEventListener('touchstart', function(e) {
    combinedLastTouch = Date.now();
    if(e.touches.length !== 1 || isDrawingCombinedData(canvasId)) return;

    const touch = e.touches[0];
    touchStartPos.x = touch.clientX;
    touchStartPos.y = touch.clientY;
    touchLastPos.x = touch.clientX;
    touchLastPos.y = touch.clientY;

    if(allowScreenDrag && combinedManualAdjust) {
      // Manual Adjust mode: immediate drag like Canvas view
      const screenDim = getCombinedScreenAtPosition(canvas, touch.clientX, touch.clientY);
      if(screenDim) {
        combinedDragState.isDragging = true;
        combinedDragState.screenDim = screenDim;
        combinedDragState.startX = touch.clientX;
        combinedDragState.startY = touch.clientY;
        combinedDragState.startPosX = screenDim.x;
        combinedDragState.startPosY = screenDim.y;
        e.preventDefault();
      }
    } else if(!(allowScreenDrag && combinedManualAdjust)) {
      // Panel selection mode: track start panel for tap-to-select
      useCombinedSelection(canvasId);
      touchStartPanel = getCombinedPanelAtPosition(canvas, touch.clientX, touch.clientY);
    }
  }, { passive: false });

  canvas.addEventListener('touchmove', function(e) {
    if(e.touches.length !== 1 || isDrawingCombinedData(canvasId)) return;

    const touch = e.touches[0];
    touchLastPos.x = touch.clientX;
    touchLastPos.y = touch.clientY;

    if(allowScreenDrag && combinedManualAdjust && combinedDragState.isDragging) {
      moveCombinedDrag(canvas, touch.clientX, touch.clientY);
      e.preventDefault();
    } else if(combinedSelectModeByCanvas[canvasId] && !(allowScreenDrag && combinedManualAdjust)) {
      // Select Mode: drag a box to select panels instead of scrolling the canvas
      const dx = Math.abs(touch.clientX - touchStartPos.x);
      const dy = Math.abs(touch.clientY - touchStartPos.y);

      if(dx > 10 || dy > 10) {
        if(!combinedMarqueeActive) {
          useCombinedSelection(canvasId);
          combinedMarqueeCanvasId = canvasId;
          combinedMarqueeActive = true;
          combinedMarqueeMoved = true;
          combinedMarqueeX1 = touchStartPos.x;
          combinedMarqueeY1 = touchStartPos.y;
          combinedMarqueeBase = new Set(combinedSelectedPanels);
          vibrate(10); // Light haptic feedback
        }

        e.preventDefault();

        combinedMarqueeX2 = touch.clientX;
        combinedMarqueeY2 = touch.clientY;
        applyCombinedMarqueeSelection(false); // no modifier keys on touch — a drag always replaces
      }
    }
  }, { passive: false });

  canvas.addEventListener('touchend', function(e) {
    combinedLastTouch = Date.now();
    if(isDrawingCombinedData(canvasId)) return;

    // A drag box just finished - keep the selection, don't treat it as a tap
    if(combinedMarqueeActive) {
      endCombinedMarquee();
      touchStartPanel = null;
      redrawCombinedCanvas(canvasId); // final render without the box
      return;
    }

    if(allowScreenDrag && combinedManualAdjust) {
      endCombinedDrag();
    } else if(combinedSelectModeByCanvas[canvasId] && !(allowScreenDrag && combinedManualAdjust)) {
      // Panel selection mode: tap to select, tap again for menu. Gated on Select
      // Mode exactly like the drag path above — with it off the tap belongs to the
      // canvas so the layout can be panned.
      useCombinedSelection(canvasId);
      const dx = Math.abs(touchLastPos.x - touchStartPos.x);
      const dy = Math.abs(touchLastPos.y - touchStartPos.y);

      // Only process as tap if didn't move much
      if(dx < 15 && dy < 15 && touchStartPanel) {
        // The Set is the source of truth for "is this panel selected". A drag box fills it
        // and nulls combinedSelectedPanel, so testing the single panel alone made the first
        // tap on a box-selected panel do nothing visible instead of opening the menu.
        const panelKey = `${touchStartPanel.screenId}:${touchStartPanel.key}`;
        const alreadySelected = combinedSelectedPanels.has(panelKey) ||
          (combinedSelectedPanel &&
           combinedSelectedPanel.screenId === touchStartPanel.screenId &&
           combinedSelectedPanel.key === touchStartPanel.key);

        if(alreadySelected) {
          // Panel is part of the current selection - show the options menu
          vibrate(30);
          showCombinedPanelContextMenu(touchLastPos.x, touchLastPos.y, touchStartPanel, layoutKind);
        } else {
          // Tapping outside the current selection drops it and selects just this panel
          combinedSelectedPanels.clear();
          combinedSelectedPanel = touchStartPanel;
          syncCombinedSelectedPanel();
          vibrate(10);
          redrawCombinedCanvas(canvasId); // Will highlight selected panel
        }
      }
    }

    touchStartPanel = null;
  });

  canvas.addEventListener('touchcancel', function(e) {
    const wasMarquee = combinedMarqueeActive;
    endCombinedDrag();
    touchStartPanel = null;
    endCombinedMarquee();
    if(wasMarquee) redrawCombinedCanvas(canvasId); // final render without the box
  });
}

// Initialize combined view - create toggle buttons for each screen
function initCombinedView() {
  const togglesContainer = document.getElementById('combinedScreenToggles');
  if(!togglesContainer) return;

  // Show appropriate hints based on device type
  const isMobile = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const desktopHints = document.getElementById('combinedHintsDesktop');
  const mobileHints = document.getElementById('combinedHintsMobile');
  if(desktopHints) desktopHints.style.display = isMobile ? 'none' : 'inline';
  if(mobileHints) mobileHints.style.display = isMobile ? 'inline' : 'none';
  updateCombinedStandardHint();

  // Select Mode toggles are touch-only — desktop drag-select already works with the mouse.
  // Clearing the inline display (rather than forcing one) lets each row fall back to its own
  // stylesheet value: flex for the standard .layout-toggle-row, block for the .flex-noshrink
  // groups sitting inside the power and data toggle rows.
  COMBINED_SELECTABLE_CANVASES.forEach(({ rowId }) => {
    const row = document.getElementById(rowId);
    if(row) row.style.display = isMobile ? '' : 'none';
  });

  renderCombinedTabs();

  // Clear existing toggles
  togglesContainer.innerHTML = '';

  // Create a toggle button for each screen (compact for mobile), in screen-tab order
  getScreenIdsInOrder().forEach(screenId => {
    const screen = screens[screenId];
    const btn = document.createElement('button');
    btn.className = 'slider-toggle-btn';
    btn.dataset.screenId = screenId;
    btn.style.cssText = 'padding: 6px 12px; min-height: 32px; font-size: 12px; border: 2px solid #000; border-radius: 0; box-shadow: 1px 1px 0px 0px rgba(0,0,0,1); white-space: nowrap; width: fit-content; flex-grow: 0; flex-shrink: 0;';

    // Set button color based on screen color
    if(combinedSelectedScreens.has(screenId)) {
      btn.classList.add('active');
      btn.style.background = screen.color || '#10b981';
      btn.style.color = '#fff';
      btn.style.textShadow = '-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000';
    } else {
      btn.style.background = '#2a2a2a';
      btn.style.color = '#9ca3af';
      btn.style.textShadow = 'none';
    }

    btn.textContent = screen.name;
    // A screen in another block is dimmed and says which; clicking it moves it to this one
    const block = combinedBlockOf(screenId);
    if(block && block.id !== currentCombinedBlockId) {
      btn.classList.add('combined-toggle-elsewhere');
      const blockLabel = document.createElement('span');
      blockLabel.className = 'combined-toggle-block';
      blockLabel.textContent = block.name;
      btn.appendChild(blockLabel);
      btn.title = `In ${block.name}. Click to move it here.`;
    }
    btn.onclick = function() {
      toggleCombinedScreen(screenId);
    };

    togglesContainer.appendChild(btn);
  });

  // Power-layout toggle buttons
  updateCombinedPowerToggleButtons();

  // Render combined view if screens are selected
  if(combinedSelectedScreens.size > 0) {
    renderCombinedView();
  } else {
    showCombinedPlaceholder();
  }
}

// Clear the combined specs/gear/canvases and show the "No screens selected" placeholder.
// Called by initCombinedView when nothing is selected, and by renderCombinedView when the
// selected screens have no panels yet - renderCombinedView must never call initCombinedView
// back, or the two recurse until the stack overflows.
function showCombinedPlaceholder() {
  // Nothing is drawn any more — drop the published geometry so a stale map can't
  // keep answering hit tests for screens that are no longer on the canvas, and drop
  // the selections that pointed at those screens.
  combinedHitGeometry = {};
  combinedRenderArgs = null;
  clearAllCombinedSelections();

  const specsContent = document.getElementById('combinedSpecsContent');
  const gearContent = document.getElementById('combinedGearListContent');
  const specsToggles = document.getElementById('combinedSpecsToggles');
  if(specsToggles) specsToggles.style.display = 'none';
  if(specsContent) specsContent.innerHTML = '';
  if(gearContent) gearContent.innerHTML = '';
  placeLinkCableStart(true);

  // The tables under the canvases each live in their own host and are only ever written by
  // their render function, which never runs with nothing selected — so they have to be
  // cleared here too, or the last screen deselected leaves its cards on screen.
  const phaseLegend = document.getElementById('combinedPhaseBalanceLegend');
  const socaTable = document.getElementById('combinedSocaCircuitTable');
  const structureInfo = document.getElementById('combinedStructureInfo');
  const dataLineMap = document.getElementById('combinedDataLineMap');
  const processorList = document.getElementById('combinedDataProcessorList');
  if(phaseLegend) { phaseLegend.innerHTML = ''; phaseLegend.style.display = 'none'; }
  if(socaTable) { socaTable.innerHTML = ''; socaTable.style.display = 'none'; }
  if(structureInfo) { structureInfo.innerHTML = ''; structureInfo.style.display = 'none'; }
  if(dataLineMap) dataLineMap.innerHTML = '';
  if(processorList) processorList.innerHTML = '';
  const processorGroup = document.getElementById('combinedDataProcessorGroup');
  if(processorGroup) processorGroup.style.display = 'none';

  // The cabling canvas is stretched to its diagram size by an inline width/height and the
  // wrapper's has-diagram class, so resetting the bitmap alone leaves a giant empty box —
  // its own renderer already owns the full empty-state reset.
  if(typeof renderCombinedCableDiagram === 'function') renderCombinedCableDiagram([], []);

  // Clear canvases
  ['combinedStandardCanvas', 'combinedPowerCanvas', 'combinedDataCanvas', 'combinedStructureCanvas'].forEach(canvasId => {
    const canvas = document.getElementById(canvasId);
    if(canvas) {
      canvas.width = 100;
      canvas.height = 100;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode) ? '#ffffff' : '#1a1a1a';
      ctx.fillRect(0, 0, 100, 100);
      ctx.fillStyle = '#888';
      ctx.font = '10px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('No screens', 50, 45);
      ctx.fillText('selected', 50, 58);
    }
  });
}

// Toggle a screen in the open block. Turning on a screen that is in another block moves it here.
function toggleCombinedScreen(screenId) {
  if(combinedSelectedScreens.has(screenId)) {
    combinedSelectedScreens.delete(screenId);
    if(combinedScreenPositions[screenId]) combinedScreenPositions[screenId].blockId = currentCombinedBlockId;
  } else {
    // A screen goes back to its old place only in the block it was placed in
    const pos = combinedScreenPositions[screenId];
    if(combinedBlockOf(screenId) || (pos && pos.blockId !== currentCombinedBlockId)) removeScreenFromCombinedBlocks(screenId);
    combinedSelectedScreens.add(screenId);
  }

  reapplyCombinedPowerFlags();
  if(combinedBlocks.length > 1) renderScreenTabs(); // grouped by block
  // A screen landing on another processor goes on that processor's canvas
  if(moveScreensToProcessorCanvases()) calculate();

  // Re-initialize to update button states and render
  initCombinedView();

  // A screen added to an arranged view stays where it was just put
  if([...combinedSelectedScreens].some(id => combinedScreenPositions[id])) pinCombinedScreens();
}

// Render the combined view with all selected screens side by side
function renderCombinedView() {
  if(combinedSelectedScreens.size === 0) return;

  // IMPORTANT: Save current screen data first so the combined view has up-to-date info
  // This ensures the current screen's customCircuitAssignments, deletedPanels, etc. are saved
  if(typeof saveCurrentScreenData === 'function') {
    saveCurrentScreenData();
  }

  const allPanels = getAllPanels();
  const selectedScreenIds = combinedSelectedScreenIdsInOrder();

  // Get available width from the container
  const container = document.getElementById('combinedStandardCanvasWrapper');
  const availableWidth = container ? container.clientWidth - 40 : window.innerWidth - 60; // Account for padding

  // First pass: calculate total panels wide to determine optimal panel size
  let totalPanelsWide = 0;
  let maxPanelsHigh = 0;
  const gapCount = Math.max(0, selectedScreenIds.length - 1);
  const minGap = 10; // Minimum gap between screens

  // A drawn screen takes part as its cell grid (nav/free-combined.js)
  const combinedData = screen => isFreeScreen(screen.data) ? freeCombinedData(screen.data, allPanels) : screen.data;

  selectedScreenIds.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;
    const sizing = combinedData(screen);
    const pw = sizing.panelsWide || 0;
    const ph = sizing.panelsHigh || 0;
    if(pw > 0 && ph > 0) {
      totalPanelsWide += pw;
      maxPanelsHigh = Math.max(maxPanelsHigh, ph);
    }
  });

  if(totalPanelsWide === 0) {
    showCombinedPlaceholder();
    return;
  }

  // Calculate panel size to fit all screens (with minimum size of 15px, max of 40px). The
  // width is the arrangement's: screens moved under or over others don't add to it, and only
  // the ones lined up in a row to the right have gaps between them.
  const arranged = combinedPlacements(selectedScreenIds, 0);
  let unitsWide = 0, rowCount = 0;
  arranged.forEach((place, screenId) => {
    unitsWide = Math.max(unitsWide, place.x + place.box.w);
    if(!combinedScreenPositions[screenId]) rowCount++;
  });
  const totalGapWidth = (rowCount === arranged.size ? gapCount : rowCount) * minGap;
  const maxPanelSize = Math.floor((availableWidth - totalGapWidth) / unitsWide);
  const panelSize = combinedPrintScale ? 40 : Math.max(15, Math.min(40, maxPanelSize));
  const gap = Math.max(minGap, Math.min(20, panelSize / 2)); // Scale gap with panel size

  // Calculate combined dimensions with dynamic panel size
  let maxHeight = 0;
  const screenDimensions = [];
  const placements = combinedPlacements(selectedScreenIds, gap / panelSize);

  selectedScreenIds.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;

    const data = combinedData(screen);
    const pw = data.panelsWide || 0;
    const ph = data.panelsHigh || 0;

    if(pw > 0 && ph > 0) {
      // Half columns (V4ST-V) make the screen wider, at their own width
      const width = combinedColGeometry(data, panelSize).width;

      // Calculate actual height accounting for CB5 panel type (2:1 ratio) and half panel rows
      const screenPanelType = data.panelType || 'CB5_MKII';
      const heightRatio = data.freeCellPanel ? 1 : getPanelHeightRatio(screenPanelType);
      // The half rows are EXTRA rows above/below the full ones — data.panelsHigh excludes them.
      const fullPanelHeight = panelSize * heightRatio;
      const halfPanelHeight = panelSize * (data.freeCellPanel ? 1 : halfRowHeightRatio(screenPanelType)); // CB5 MKII Half: square
      const height = cb5RowGeometry(ph, getCB5HalfRows(data, screenPanelType), fullPanelHeight, halfPanelHeight).height;

      screenDimensions.push({
        screenId,
        screen,
        data,
        pw,
        ph,
        width,
        height,
        // Rounded so panel units × panel size doesn't land a hair under a whole pixel
        x: Math.round(placements.get(screenId).x * panelSize * 1000) / 1000,
        y: Math.round(placements.get(screenId).y * panelSize * 1000) / 1000
      });

      maxHeight = Math.max(maxHeight, height);
    }
  });

  if(screenDimensions.length === 0) {
    showCombinedPlaceholder();
    return;
  }

  // Add padding for bumpers/structure (scale with panel size)
  const topPadding = Math.max(40, panelSize * 1.5);
  const bottomPadding = Math.max(40, panelSize * 1.5);
  const canvasHeight = maxHeight + topPadding + bottomPadding;
  const canvasWidth = Math.max(...screenDimensions.map(dim => dim.x + dim.width)) + 40; // Add side padding

  // Store dimensions globally for click handlers
  combinedScreenDimensions = screenDimensions;
  combinedPanelSize = panelSize * (combinedLayoutZoom.combinedStandardCanvas / 100); // Store zoomed size for hit detection
  combinedTopPadding = topPadding; // Don't scale padding - positions are not zoomed

  // Render each layout type
  combinedRenderArgs = [screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding];
  renderCombinedStandardLayout(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding);
  renderCombinedPowerLayout(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding);
  renderCombinedDataLayout(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding);
  updateCombinedDataToggleButtons();
  renderCombinedProcessorPickers();
  renderCombinedStructureLayout(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding);

  // Combined cable diagram (uses screenDimensions for matching standard layout positions)
  if (typeof renderCombinedCableDiagram === 'function') {
    renderCombinedCableDiagram(selectedScreenIds, screenDimensions);
  }
  // Render combined specs and gear list
  renderCombinedSpecs(selectedScreenIds);
  renderCombinedGearList(selectedScreenIds);
  renderCombinedPhaseBalance(selectedScreenIds);
  renderCombinedSocaCircuitTable(selectedScreenIds);
  renderCombinedStructureInfo(selectedScreenIds);
}

// Redraw one layout as renderCombinedView() last drew it. Dragging a screen or selecting
// panels only changes the canvas being worked on, and the full render also rebuilds every
// other layout, the specs, the gear list and the tables.
let combinedRenderArgs = null;
function redrawCombinedCanvas(canvasId) {
  if(!combinedRenderArgs) return;
  if(canvasId === 'combinedStandardCanvas') renderCombinedStandardLayout(...combinedRenderArgs);
  else if(canvasId === 'combinedPowerCanvas') renderCombinedPowerLayout(...combinedRenderArgs);
  else if(canvasId === 'combinedDataCanvas') renderCombinedDataLayout(...combinedRenderArgs);
  else if(canvasId === 'combinedStructureCanvas') renderCombinedStructureLayout(...combinedRenderArgs);
}

// Render combined standard layout
function renderCombinedStandardLayout(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding) {
  const canvas = document.getElementById('combinedStandardCanvas');
  if(!canvas) return;

  const zoomedPanelSize = panelSize * (combinedLayoutZoom.combinedStandardCanvas / 100);

  // Calculate canvas size with positions
  // Start with no assumptions - calculate actual bounds from screen positions
  let minX = Infinity, maxX = 0, minY = Infinity, maxY = 0;
  const zoomFactor = combinedLayoutZoom.combinedStandardCanvas / 100;
  const leftPad = 20; // Use different name to avoid conflict with leftPadding below

  screenDimensions.forEach(dim => {
    const scaledX = dim.x * zoomFactor;
    const scaledY = dim.y * zoomFactor;
    const screenWidth = dim.width * zoomFactor;
    const screenHeight = dim.height * zoomFactor;

    // Calculate actual screen bounds on canvas
    const screenLeft = leftPad + scaledX;
    const screenRight = screenLeft + screenWidth;
    const screenTop = topPadding + scaledY - 30; // Include label area
    const screenBottom = topPadding + scaledY + screenHeight;

    minX = Math.min(minX, screenLeft);
    maxX = Math.max(maxX, screenRight);
    minY = Math.min(minY, screenTop);
    maxY = Math.max(maxY, screenBottom);
  });

  // Add padding around all content
  const paddingX = 40;

  // Canvas must be large enough to show all screens with padding
  // Handle case where screens might have negative positions
  const contentWidth = maxX - Math.min(0, minX) + paddingX;
  const contentHeight = maxY - Math.min(0, minY) + topPadding;

  const adjustedWidth = Math.max(canvasWidth * zoomFactor, contentWidth);
  const adjustedHeight = Math.max(canvasHeight * zoomFactor, contentHeight);

  const printScale = combinedPrintScale || 1;
  canvas.width = adjustedWidth * printScale;
  canvas.height = adjustedHeight * printScale;
  const ctx = canvas.getContext('2d');
  ctx.scale(printScale, printScale);

  // Background — white in eco/greyscale print mode, black in normal mode
  ctx.fillStyle = (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode) ? '#ffffff' : '#000';
  ctx.fillRect(0, 0, adjustedWidth, adjustedHeight);

  const leftPadding = 20;

  const hitEntries = [];

  screenDimensions.forEach(dim => {
    const { screen, data, pw, ph, x, screenId } = dim;

    const screenX = leftPadding + x * zoomFactor;
    const screenY = topPadding + dim.y * zoomFactor;

    // Publish what this screen was drawn at, for hit detection + the selection overlay
    hitEntries.push({
      screenId, screen, data, pw,
      screenX, screenY,
      panelWidth: zoomedPanelSize,
      geo: combinedRowGeometry(data, zoomedPanelSize)
    });

    // Get screen colors for checkerboard pattern (same as original)
    let primaryColor = screen.color || '#808080';
    let secondaryColor = screen.color2 || darkenColor(primaryColor, 30);
    // Convert to pastel for eco-friendly printing
    if (ecoPrintMode) {
      primaryColor = toPastelColor(primaryColor);
      secondaryColor = toPastelColor(secondaryColor);
    }
    // Convert to greyscale for greyscale printing
    if (greyscalePrintMode) {
      primaryColor = toGreyscale(primaryColor);
      secondaryColor = toGreyscale(secondaryColor);
    }

    if(data.freeCellPanel) {
      drawFreeCombinedStandard(ctx, screen, data, screenX, screenY, zoomedPanelSize, [primaryColor, secondaryColor]);
      return;
    }

    // Properly convert deletedPanels to Set (may be array from JSON or Set with Array iterator)
    let screenDeletedPanels = new Set();
    if(data.deletedPanels instanceof Set) {
      data.deletedPanels.forEach(key => screenDeletedPanels.add(key));
    } else if(Array.isArray(data.deletedPanels)) {
      data.deletedPanels.forEach(key => screenDeletedPanels.add(key));
    } else if(data.deletedPanels && typeof data.deletedPanels[Symbol.iterator] === 'function') {
      for(const key of data.deletedPanels) {
        screenDeletedPanels.add(key);
      }
    }

    // Draw panels with checkerboard pattern (same as original)
    const drawPanelSize = zoomedPanelSize;

    // Calculate panel height for CB5_MKII (rectangular) vs other panels (square)
    const screenPanelType = data.panelType || 'CB5_MKII';
    const screenHeightRatio = getPanelHeightRatio(screenPanelType);
    const drawPanelWidth = drawPanelSize;
    const drawPanelHeight = drawPanelSize * screenHeightRatio;

    // Half panel rows are EXTRA rows above/below the full ones, so the grid is taller
    // than data.panelsHigh.
    const halfPanelDrawHeight = drawPanelSize * halfRowHeightRatio(screenPanelType); // CB5 MKII Half: square
    const screenRowGeo = cb5RowGeometry(ph, getCB5HalfRows(data, screenPanelType), drawPanelHeight, halfPanelDrawHeight);
    const screenEffectivePh = screenRowGeo.rows;  // incl. the half rows
    // Half columns (V4ST-V): extra, narrower columns beside the full ones
    const screenColGeo = combinedColGeometry(data, drawPanelWidth);

    for(let c = 0; c < screenColGeo.cols; c++) {
      for(let r = 0; r < screenEffectivePh; r++) {
        const panelKey = `${c},${r}`;

        const currentDrawHeight = screenRowGeo.h(r);
        const px = screenX + screenColGeo.x(c);
        const drawPanelWidth = screenColGeo.w(c);
        const py = screenY + screenRowGeo.y(r);

        const hasDeleted = screenDeletedPanels.has(panelKey);
        if(hasDeleted) {
          continue;
        }

        // Checkerboard pattern (same as original)
        const isEvenPanel = (c + r) % 2 === 0;
        ctx.fillStyle = isEvenPanel ? primaryColor : secondaryColor;
        ctx.fillRect(px, py, drawPanelWidth, currentDrawHeight);

        // Black border
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 1;
        ctx.strokeRect(px, py, drawPanelWidth, currentDrawHeight);

        // Black panel number (scale font with panel size)
        ctx.fillStyle = '#000000';
        const panelFontSize = Math.max(6, Math.min(11, drawPanelSize * 0.28));
        ctx.font = `${panelFontSize}px Arial`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        // Only show panel numbers if panels are large enough
        if(drawPanelSize >= 15) {
          ctx.fillText(`${c+1}.${r+1}`, px + drawPanelWidth/2, py + currentDrawHeight/2);
        }
      }
    }

    // Calculate total screen height for label positioning
    const screenTotalHeight = screenRowGeo.height;

    // Draw screen label centered over the screen's live panels (overlay style,
    // like the Canvas view) so it stays with the screen when screens overlap.
    if(screen.name) {
      let sumX = 0, sumY = 0, liveCount = 0;
      for(let c = 0; c < screenColGeo.cols; c++) {
        for(let r = 0; r < screenEffectivePh; r++) {
          if(screenDeletedPanels.has(`${c},${r}`)) continue;
          const cellH = screenRowGeo.h(r);
          const cellY = screenY + screenRowGeo.y(r);
          sumX += screenX + screenColGeo.x(c) + screenColGeo.w(c) / 2;
          sumY += cellY + cellH / 2;
          liveCount++;
        }
      }
      if(liveCount > 0) {
        let labelX = sumX / liveCount;
        let labelY = sumY / liveCount;

        // If the centroid lands on a deleted (blank) cell, snap to the nearest
        // live panel center so the label never floats in an empty gap.
        const cCol = screenColGeo.hasHalf ? screenColGeo.colAt(labelX - screenX) : Math.floor((labelX - screenX) / drawPanelWidth);
        const cRow = screenRowGeo.rowAt(labelY - screenY);
        if(screenDeletedPanels.has(`${cCol},${cRow}`)) {
          const cx = labelX, cy = labelY;
          let bestDist = Infinity;
          for(let c = 0; c < screenColGeo.cols; c++) {
            for(let r = 0; r < screenEffectivePh; r++) {
              if(screenDeletedPanels.has(`${c},${r}`)) continue;
              const cellH = screenRowGeo.h(r);
              const cellY = screenY + screenRowGeo.y(r);
              const pcx = screenX + screenColGeo.x(c) + screenColGeo.w(c) / 2;
              const pcy = cellY + cellH / 2;
              const d = (pcx - cx) * (pcx - cx) + (pcy - cy) * (pcy - cy);
              if(d < bestDist) { bestDist = d; labelX = pcx; labelY = pcy; }
            }
          }
        }

        const labelFontSize = Math.max(8, Math.min(14, drawPanelSize * 0.35));
        ctx.font = `bold ${labelFontSize}px Arial`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const printMode = ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode;
        if(printMode) {
          // An even outline, as offset copies look blurry on paper
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 4;
          ctx.lineJoin = 'round';
          ctx.strokeText(screen.name, labelX, labelY);
        } else {
          // Shadow for legibility over the panels
          ctx.fillStyle = 'rgba(0,0,0,0.8)';
          ctx.fillText(screen.name, labelX + 2, labelY + 2);
          ctx.fillText(screen.name, labelX - 1, labelY + 1);
        }
        // Label text on top
        ctx.fillStyle = printMode ? '#000' : '#FFFF00';
        ctx.fillText(screen.name, labelX, labelY);
      }
    }
  });

  recordCombinedHitGeometry('combinedStandardCanvas', hitEntries);

  // Selection outlines, drawn from the geometry recorded just above so this canvas
  // and the power/data canvases all highlight the same cells.
  drawCombinedSnapGuides(ctx, leftPadding, topPadding, zoomedPanelSize);
  drawCombinedSelectionOverlay(ctx, 'combinedStandardCanvas');
}

// Where a screen sits on the power/data/structure canvases, before their zoom. Same placement as
// renderCombinedStandardLayout(), so every combined layout arranges the screens like the
// standard one. They only differ in stacked screens, moved down to fit what is drawn between them.
function combinedScreenOrigin(dim, panelSize, topPadding) {
  return { x: 20 + dim.x, y: topPadding + dim.y };
}

// Screens are placed on the standard layout, where nothing is drawn around them. Other layouts
// need room between a screen and one directly above it, so the lower one is pushed down until
// there's `room` between them; screens beside it stay put. boxes: { left, right, y, bottom,
// above, below, shift }, above/below being what is drawn against the screen's edges. Sets shift.
function pushDownStackedScreens(boxes, panelSize, room) {
  boxes.sort((a, b) => a.y - b.y);
  boxes.forEach((box, i) => {
    for(let j = 0; j < i; j++) {
      const upper = boxes[j];
      // Only a screen starting lower down sits under this one. Screens are placed by hand, so
      // one overlapping the screen above, or nested inside its cut-out, is pushed clear of it
      // too: its name would otherwise land on the screen around it.
      if(box.y - upper.y < panelSize / 2) continue;
      if(Math.min(upper.right, box.right) - Math.max(upper.left, box.left) < panelSize / 4) continue;
      box.shift = Math.max(box.shift, upper.bottom + upper.shift + upper.below + room + box.above - box.y);
    }
  });
}

// The screens as the power and data layouts place them: where the standard layout has them,
// with a screen moved down when its name would sit on the screen above it
const COMBINED_NAME_ROOM = 24;
const COMBINED_JOIN_ROOM = 14; // more, so a join shows above and below the name it passes behind
function combinedDimensionsWithNameRoom(screenDimensions, panelSize, joined) {
  const boxes = screenDimensions.map(dim => ({
    dim, left: dim.x, right: dim.x + dim.width, y: dim.y, bottom: dim.y + dim.height,
    above: joined.has(dim.screenId) ? COMBINED_JOIN_ROOM : 0, below: 0, shift: 0
  }));
  pushDownStackedScreens(boxes.slice(), panelSize, COMBINED_NAME_ROOM);
  return boxes.map(box => box.shift ? Object.assign({}, box.dim, { y: box.dim.y + box.shift }) : box.dim);
}

// Canvas size that fits every screen at its combinedScreenOrigin(), never smaller than the
// default side-by-side size.
function combinedArrangedCanvasSize(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding) {
  let width = canvasWidth;
  let height = canvasHeight;
  screenDimensions.forEach(dim => {
    const origin = combinedScreenOrigin(dim, panelSize, topPadding);
    width = Math.max(width, origin.x + combinedColGeometry(dim.data, panelSize).width + 20);
    height = Math.max(height, origin.y + combinedRowGeometry(dim.data, panelSize).totalH + topPadding);
  });
  return { width, height };
}

// For one screen on the power/data canvas: is its cell "c,r" covered by another screen's
// live panel? Manually overlapped screens fill each other's knockouts, so a SOCA /
// processor label may only span a hole that nothing else is drawn in.
function combinedCellCoveredByOtherScreen(screenDimensions, dim, panelSize, topPadding) {
  // A screen's own cell grid: its panels, or a drawn screen's snap cells (nav/free-combined.js)
  const cellGrid = d => d.data.freeCellPanel
    ? { step: panelSize * d.data.freeUnitScale, cols: d.data.freeCols,
        geo: cb5RowGeometry(d.data.freeRows, {top: 0, bottom: 0}, panelSize * d.data.freeUnitScale, panelSize * d.data.freeUnitScale) }
    : { step: panelSize, cols: d.pw, geo: combinedRowGeometry(d.data, panelSize).geo };
  const others = screenDimensions.filter(d => d !== dim).map(d => {
    const origin = combinedScreenOrigin(d, panelSize, topPadding);
    return Object.assign({ dim: d, x: origin.x, y: origin.y }, cellGrid(d));
  });
  const own = combinedScreenOrigin(dim, panelSize, topPadding);
  const ownGrid = cellGrid(dim);
  const ownGeo = ownGrid.geo;
  return (panelKey) => {
    const [c, r] = panelKey.split(',').map(Number);
    // Shrink by half a pixel so screens that only touch edges don't count as overlapping
    const x0 = own.x + c * ownGrid.step + 0.5, x1 = own.x + (c + 1) * ownGrid.step - 0.5;
    const y0 = own.y + ownGeo.y(r) + 0.5, y1 = own.y + ownGeo.y(r) + ownGeo.h(r) - 0.5;
    return others.some(o => {
      const cFrom = Math.max(0, Math.floor((x0 - o.x) / o.step));
      const cTo = Math.min(o.cols - 1, Math.floor((x1 - o.x) / o.step));
      for(let oc = cFrom; oc <= cTo; oc++) {
        for(let orow = 0; orow < o.geo.rows; orow++) {
          const oy0 = o.y + o.geo.y(orow);
          if(oy0 >= y1 || oy0 + o.geo.h(orow) <= y0) continue;
          if(!isCombinedPanelDeleted(o.dim.data, `${oc},${orow}`)) return true;
        }
      }
      return false;
    });
  };
}

// Where a panel is drawn on the power and data layouts: { left, right, top, bottom, cx, cy }, or
// null when its screen isn't shown. Rear View mirrors each screen on the data layout.
function combinedPanelBox(screenDimensions, panelSize, topPadding, p, mirrored) {
  const dim = screenDimensions.find(d => d.screenId === p.screenId);
  if(!dim) return null;
  const origin = combinedScreenOrigin(dim, panelSize, topPadding);
  const geo = combinedRowGeometry(dim.data, panelSize);
  const [c, r] = p.key.split(',').map(Number);
  const left = origin.x + ((mirrored && dim.data.dataRearView) ? dim.pw - 1 - c : c) * panelSize, top = origin.y + geo.rowY(r);
  return { cx: left + panelSize / 2, cy: top + geo.rowH(r) / 2, left, right: left + panelSize, top, bottom: top + geo.rowH(r) };
}

// ---- Joins: a circuit or data line going on to the next screen ----
// A plain line and arrow from the edge of one panel to the edge of the next, as thick as the data
// lines. They go on before the screens, so one with a screen in its way passes behind it.

// A join's line: { start, end, points, vertical, dir, arrow }, or null for one that can't be drawn
// cleanly (screens still in a row, with others between them). from / to are panels, start / end where
// it meets them, shift moves it off its panel's middle, and mirrored is set on the data layout,
// which Rear View mirrors.
function combinedJoinPath(screenDimensions, panelSize, topPadding, from, to, mirrored, shift) {
  const a = combinedPanelBox(screenDimensions, panelSize, topPadding, from, mirrored);
  const b = combinedPanelBox(screenDimensions, panelSize, topPadding, to, mirrored);
  if(!a || !b) return null;
  const wallOf = id => {
    const dim = screenDimensions.find(d => d.screenId === id);
    const { x, y } = combinedScreenOrigin(dim, panelSize, topPadding);
    return { left: x, right: x + dim.width, top: y, bottom: y + dim.height };
  };
  const wa = wallOf(from.screenId), wb = wallOf(to.screenId);
  const slack = panelSize / 2; // screens are placed by hand and can overlap a little
  const down = wb.top >= wa.bottom - slack, up = wa.top >= wb.bottom - slack;
  if(down || up) {
    // Along its own column to the edge of the screen, then across the gap
    let x1 = a.cx + (shift || 0), x2 = b.cx;
    // Screens placed a little out of line still get an upright line where nothing inside the panels
    // has to meet it: on the power layout, and where the line is already off its panel's middle
    if(Math.abs(x1 - x2) < panelSize * 0.45) {
      if(shift) x2 = x1;
      else if(!mirrored) x1 = x2 = (x1 + x2) / 2;
    }
    const start = { x: x1, y: down ? a.bottom : a.top }, end = { x: x2, y: down ? b.top : b.bottom };
    return { vertical: true, start, end, dir: down ? 1 : -1, arrow: true,
      points: [start, { x: x1, y: down ? wa.bottom : wa.top }, { x: x2, y: down ? wb.top : wb.bottom }, end] };
  }
  const blocked = screenDimensions.some(dim => {
    if(dim.screenId === from.screenId || dim.screenId === to.screenId) return false;
    const w = wallOf(dim.screenId);
    return w.right > Math.min(wa.right, wb.right) && w.left < Math.max(wa.left, wb.left) && w.bottom > Math.min(a.cy, b.cy) && w.top < Math.max(a.cy, b.cy);
  });
  if(blocked) return null;
  const right = wb.left >= wa.right - slack;
  const start = { x: right ? a.right : a.left, y: a.cy }, end = { x: right ? b.left : b.right, y: b.cy };
  const edge1 = right ? wa.right : wa.left, edge2 = right ? wb.left : wb.right, mid = (edge1 + edge2) / 2;
  // Square across the gap; the arrow only goes on where there's room for it
  return { vertical: false, start, end, dir: right ? 1 : -1, arrow: Math.abs(edge2 - edge1) > combinedJoinHead(panelSize) * 1.5,
    points: [start, { x: edge1, y: a.cy }, { x: mid, y: a.cy }, { x: mid, y: b.cy }, { x: edge2, y: b.cy }, end] };
}

// The same join with its arrow at the other end
function reversedJoinPath(path) {
  return Object.assign({}, path, { dir: -path.dir, points: path.points.slice().reverse() });
}

function combinedJoinHead(panelSize) { return Math.max(5, panelSize * 0.3); }

function drawCombinedJoin(ctx, path, panelSize) {
  const color = (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode) ? '#000000' : '#ffffff';
  const width = combinedDataLineWidth(panelSize);
  const pts = path.points;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.stroke();
  if(path.arrow) {
    // The tip is just short of the screen it runs into
    const tip = pts[pts.length - 2], before = pts[pts.length - 3];
    const angle = path.vertical ? Math.atan2(tip.y - before.y, tip.x - before.x) : (path.dir > 0 ? 0 : Math.PI);
    drawVArrowhead(ctx, tip.x - Math.cos(angle) * width, tip.y - Math.sin(angle) * width, angle, color, combinedJoinHead(panelSize), width);
  }
  ctx.restore();
}

// A screen's rows and columns as shares of its height and width, and whether its cell is live
function combinedScreenCells(data) {
  const free = !!data.freeCellPanel;
  const type = data.panelType || 'CB5_MKII';
  const rows = free ? cb5RowGeometry(data.freeRows, {top: 0, bottom: 0}, 1, 1)
    : cb5RowGeometry(data.panelsHigh || 0, getCB5HalfRows(data, type), getPanelHeightRatio(type), halfRowHeightRatio(type));
  const cols = free ? null : combinedColGeometry(data, 1);
  return {
    rows,
    colAt: share => free ? Math.floor(share * data.freeCols) : cols.colAt(share * cols.width),
    rowAt: share => rows.rowAt(share * rows.height),
    live: (c, r) => c >= 0 && r >= 0 && !isCombinedPanelDeleted(data, `${c},${r}`)
  };
}

// How far down a screen its panels start under its name (in its middle column), as a share of
// its height: 0 for most, more when that column's top panels are dead, as on a U turned over
function combinedNameDropShare(data) {
  const cells = combinedScreenCells(data);
  const c = cells.colAt(0.5);
  if(c < 0 || !cells.rows.height) return 0;
  for(let r = 0; r < cells.rows.rows; r++) {
    if(cells.live(c, r)) return cells.rows.y(r) / cells.rows.height;
  }
  return 0;
}

// Where a screen's name goes (its baseline): `lift` above the screen, or when the top of its
// middle is dead, in the middle of that dead stretch, near its panels and clear of the tags
// drawn on their edge
function combinedNameY(data, top, height, lift) {
  const drop = combinedNameDropShare(data) * height;
  return drop > 0 ? top + drop / 2 + 5 : top - lift;
}

// Whether a point (shares of a screen's width and height, from its top left) is on one of its
// live panels
function combinedLiveAtShare(data, fx, fy) {
  if(fx < 0 || fx >= 1 || fy < 0 || fy >= 1) return false;
  const cells = combinedScreenCells(data);
  return cells.live(cells.colAt(fx), cells.rowAt(fy));
}

// How far above its screen a name sits: in the middle of the gap when a join comes in at the top,
// clear of the arrows. joined: Map<screenId, that distance>, from the joins that were drawn.
function combinedNameLift(joined, screenId) {
  return joined.get(screenId) || 10;
}

function noteCombinedJoin(joined, path, fromId, toId) {
  const lower = path.vertical ? (path.dir > 0 ? toId : fromId) : null;
  [fromId, toId].forEach(id => joined.set(id, id === lower ? (COMBINED_NAME_ROOM + COMBINED_JOIN_ROOM) / 2 : combinedNameLift(joined, id)));
}

// Draw the names again with an outline, over the lines that run behind them
function redrawCombinedNames(ctx, screenDimensions, panelSize, topPadding, joined) {
  if(!joined.size) return;
  const print = ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode;
  ctx.save();
  ctx.font = 'bold 14px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = print ? '#fff' : '#000';
  ctx.fillStyle = print ? '#000' : '#fff';
  screenDimensions.forEach(dim => {
    const origin = combinedScreenOrigin(dim, panelSize, topPadding);
    const y = combinedNameY(dim.data, origin.y, combinedRowGeometry(dim.data, panelSize).totalH, combinedNameLift(joined, dim.screenId));
    ctx.strokeText(dim.screen.name, origin.x + dim.width / 2, y);
    ctx.fillText(dim.screen.name, origin.x + dim.width / 2, y);
  });
  ctx.restore();
}

// The joins on the power layout. Returns the screens they reach, for their names (combinedNameLift).
function drawCombinedCircuitJoins(ctx, screenDimensions, panelSize, topPadding) {
  const reached = new Map();
  joinedCircuitJumps().forEach(jump => {
    const path = combinedJoinPath(screenDimensions, panelSize, topPadding, jump.from, jump.to);
    if(!path) return;
    drawCombinedJoin(ctx, path, panelSize);
    noteCombinedJoin(reached, path, jump.from.screenId, jump.to.screenId);
  });
  return reached;
}

// The drawn data lines as the data layout shows them: [{ path, boxes, joins, flipped }], joins being
// the places the line goes on to another screen. Laid out as drawn; Flip only turns the arrows round.
function combinedDataRunPaths(screenDimensions, panelSize, topPadding) {
  return activeDataRuns().map(run => {
    const path = liveDataRunPanels(run);
    const boxes = path.map(p => combinedPanelBox(screenDimensions, panelSize, topPadding, p, true));
    const shown = path.filter((p, i) => boxes[i]).map(p => screens[p.screenId].data);
    if(!shown.length || shown.every(data => data.showArrows === false)) return null;
    const joins = [];
    path.forEach((to, i) => {
      const from = path[i - 1];
      if(!from || from.screenId === to.screenId) return;
      // Leaving back along the column it came up: run beside that line, not on top of it
      const before = path[i - 2];
      const a = boxes[i - 1], b = boxes[i], c = before && before.screenId === from.screenId ? boxes[i - 2] : null;
      const doublesBack = !!(a && b && c && c.cx === a.cx && Math.sign(c.cy - a.cy) === Math.sign(b.cy - a.cy));
      const shift = doublesBack ? panelSize * 0.3 : 0;
      joins.push({ at: i, shift, path: combinedJoinPath(screenDimensions, panelSize, topPadding, from, to, true, shift) });
    });
    return { path, boxes, joins, flipped: isDataRunFlipped(run), labels: shown.some(data => data.dataLineLabels) };
  }).filter(Boolean);
}

// One size for the port labels on all the screens shown, or 0 when none has them on
function combinedDataLabelSize(ctx, screenDimensions, panelSize) {
  const labels = screenDimensions.filter(dim => dim.data.dataLineLabels).flatMap(({ screenId, data }) => {
    const geo = combinedRowGeometry(data, panelSize);
    return [...dataStartLabels(screenId, screenDataLineDestinations(data).endpoints, !!data.redundancy)]
      .map(([key, label]) => ({ text: label.text, h: geo.rowH(Number(key.split(',')[1])) }));
  });
  return labels.length ? dataStartLabelSize(ctx, labels, panelSize, 0.7) : 0; // these panels are small, so fill more of them
}

function combinedDataLineWidth(panelSize) { return Math.max(1.5, panelSize * 0.075); }

// The joins on the data layout
function drawCombinedDataJoins(ctx, runPaths, panelSize) {
  const reached = new Map();
  runPaths.forEach(({ path, joins, flipped }) => {
    joins.filter(join => join.path).forEach(join => {
      drawCombinedJoin(ctx, flipped ? reversedJoinPath(join.path) : join.path, panelSize);
      noteCombinedJoin(reached, join.path, path[join.at - 1].screenId, path[join.at].screenId);
    });
  });
  return reached;
}

// The drawn data lines through one screen's panels, under its labels: each runs on to the edge of its
// panel where a join takes over, and in from the edge on the other side
function drawCombinedDataRuns(ctx, runPaths, panelSize, screenId) {
  const arrow = { lineWidth: combinedDataLineWidth(panelSize), headSize: Math.max(5, panelSize * 0.3) };
  runPaths.forEach(({ path, boxes, joins, labels, flipped }) => {
    let segment = [], isStart = true;
    const close = (isEnd, last) => {
      if(segment.length >= 2 && last.screenId === screenId) {
        drawArrowPath(ctx, flipped ? segment.reverse() : segment, '#000000', Object.assign({ hideArrowhead: labels || !(flipped ? isStart : isEnd) }, arrow));
      }
      segment = [];
      isStart = false;
    };
    path.forEach((p, i) => {
      const join = joins.find(j => j.at === i);
      if(join) {
        const from = boxes[i - 1];
        if(join.path && from) {
          if(join.shift) {
            // Step aside, then along the screen's own panels to its edge
            segment.push({ x: join.path.start.x, y: from.cy });
            const last = boxes.filter((b, k) => b && path[k].screenId === path[i - 1].screenId && b.cx === from.cx)
              .reduce((edge, b) => join.path.dir > 0 ? Math.max(edge, b.bottom) : Math.min(edge, b.top), join.path.start.y);
            segment.push({ x: join.path.start.x, y: last });
          } else segment.push(join.path.start);
        }
        close(false, path[i - 1]);
        if(join.path && boxes[i]) {
          segment.push(join.path.end);
          if(join.shift) segment.push({ x: join.path.end.x, y: boxes[i].cy });
        }
      }
      if(boxes[i]) segment.push({ x: boxes[i].cx, y: boxes[i].cy });
    });
    close(true, path[path.length - 1]);
  });
}

// Render combined power layout
function renderCombinedPowerLayout(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding) {
  const canvas = document.getElementById('combinedPowerCanvas');
  if(!canvas) return;

  screenDimensions = combinedDimensionsWithNameRoom(screenDimensions, panelSize, new Set(joinedCircuitJumps().flatMap(j => [j.from.screenId, j.to.screenId])));
  ({ width: canvasWidth, height: canvasHeight } = combinedArrangedCanvasSize(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding));
  const zoom = combinedLayoutZoomFactor(canvas.id);
  canvas.width = canvasWidth * zoom;
  canvas.height = canvasHeight * zoom;
  const ctx = canvas.getContext('2d');
  ctx.scale(zoom, zoom);

  // Background — white in eco/greyscale print mode, black in normal mode
  ctx.fillStyle = (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode) ? '#ffffff' : '#000';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);


  const joinedScreens = drawCombinedCircuitJoins(ctx, screenDimensions, panelSize, topPadding);

  // Shared-distro group balancing is solved once for the whole distro, not per screen.
  const _groupPlan = (typeof sharedDistroBalancedPlan === 'function') ? sharedDistroBalancedPlan() : null;

  const hitEntries = [];

  screenDimensions.forEach(dim => {
    const { screen, data, pw, ph, x, screenId } = dim;
    // Same arrangement as the standard layout
    const { x: screenX, y: screenY } = combinedScreenOrigin(dim, panelSize, topPadding);

    // Publish what this screen was drawn at, for hit detection + the selection overlay.
    // In canvas pixels, so with this layout's zoom applied.
    hitEntries.push({
      screenId, screen, data, pw,
      screenX: screenX * zoom, screenY: screenY * zoom,
      panelWidth: panelSize * zoom,
      geo: combinedRowGeometry(data, panelSize * zoom)
    });

    if(data.freeCellPanel) {
      drawFreeCombinedPower(ctx, screen, screenId, data, screenX, screenY, panelSize, _groupPlan,
        combinedCellCoveredByOtherScreen(screenDimensions, dim, panelSize, topPadding));
      return;
    }

    // Properly convert deletedPanels to Set (may be array from JSON or Set with Array iterator)
    let screenDeletedPanels = new Set();
    if(data.deletedPanels instanceof Set) {
      // It's already a Set, copy it
      data.deletedPanels.forEach(key => screenDeletedPanels.add(key));
    } else if(Array.isArray(data.deletedPanels)) {
      // It's an array (from JSON)
      data.deletedPanels.forEach(key => screenDeletedPanels.add(key));
    } else if(data.deletedPanels && typeof data.deletedPanels[Symbol.iterator] === 'function') {
      // It's some other iterable
      for(const key of data.deletedPanels) {
        screenDeletedPanels.add(key);
      }
    }

    // Properly convert customCircuitAssignments to Map (may be array from JSON)
    let screenCustomCircuits = new Map();
    if(data.customCircuitAssignments instanceof Map) {
      data.customCircuitAssignments.forEach((val, key) => screenCustomCircuits.set(key, val));
    } else if(Array.isArray(data.customCircuitAssignments)) {
      data.customCircuitAssignments.forEach(([key, val]) => screenCustomCircuits.set(key, val));
    } else if(data.customCircuitAssignments && typeof data.customCircuitAssignments.entries === 'function') {
      for(const [key, val] of data.customCircuitAssignments.entries()) {
        screenCustomCircuits.set(key, val);
      }
    }

    // Same conversion for customSocaAssignments
    let screenCustomSocas = new Map();
    if(data.customSocaAssignments instanceof Map) {
      data.customSocaAssignments.forEach((val, key) => screenCustomSocas.set(key, val));
    } else if(Array.isArray(data.customSocaAssignments)) {
      data.customSocaAssignments.forEach(([key, val]) => screenCustomSocas.set(key, val));
    } else if(data.customSocaAssignments && typeof data.customSocaAssignments.entries === 'function') {
      for(const [key, val] of data.customSocaAssignments.entries()) {
        screenCustomSocas.set(key, val);
      }
    }

    // Get panels per circuit - need to calculate like original if not set
    const allPanelsData = getAllPanels();
    const panelType = data.panelType || 'CB5_MKII';
    const panelInfo = allPanelsData[panelType];
    const voltage = parseInt(data.voltage) || 208;
    const breaker = parseInt(data.breaker) || 20;
    const powerType = data.powerType || 'max';
    const perPanelW = powerType === 'max' ? (panelInfo?.power_max_w || 500) : (panelInfo?.power_avg_w || 250);
    // NEC 80% continuous-load derate (per-screen, mirrors generateLayout() in core/calculate.js).
    const derate = data.derate ? 0.8 : 1.0;
    const circuitCapacityW = voltage * breaker * derate;
    const calculatedPanelsPerCircuit = Math.max(1, Math.floor(circuitCapacityW / perPanelW));
    const userMaxPanelsPerCircuit = parseInt(data.maxPanelsPerCircuit);
    const panelsPerCircuit = userMaxPanelsPerCircuit > 0 ? userMaxPanelsPerCircuit : calculatedPanelsPerCircuit;

    // The CB5 half rows are EXTRA rows above/below the full ones, so the grid is taller
    // than data.panelsHigh. Mirrors getEffectivePanelCountsForLayout() in
    // core/calculate.js, which adds them for the Complex canvas.
    const screenHalfRows = getCB5HalfRows(data, panelType);
    const screenEffectivePh = ph + screenHalfRows.top + screenHalfRows.bottom;  // incl. the half rows
    const screenHalfCols = getHalfCols(data, panelType);
    const screenEffectivePw = pw + screenHalfCols.left + screenHalfCols.right;  // incl. the half columns

    // Circuit + SOCA assignment via the shared helpers in core/phase-balance.js — the
    // same ones renderPowerLayout() uses — so the grouping matches the Complex canvas.
    // Phase Balance: on a shared distro the whole group is solved together (each screen
    // balances against the legs the earlier SOCAs already loaded); otherwise the screen is
    // balanced on its own. Both fall back to as-wired when balancing wouldn't help.
    const _wiring = (typeof resolveDistroWiring === 'function') ? resolveDistroWiring(voltage) : null;
    const joinedMaps = joinedPowerMaps(screenId);
    const _groupEntry = (_groupPlan && _groupPlan.useBalanced && (data.sharedDistro || joinedMaps))
      ? _groupPlan.byScreen.get(screenId) : null;
    const _bal = (!_groupEntry && !joinedMaps && data.phaseBalance && typeof resolveBalancedCircuits === 'function')
      ? resolveBalancedCircuits(screenEffectivePw, screenEffectivePh, panelsPerCircuit, screenDeletedPanels, _wiring, screenCustomCircuits, screenCustomSocas, perPanelW, voltage)
      : null;
    const panelToCircuit = _groupEntry ? _groupEntry.panelToCircuit
      : (_bal ? _bal.panelToCircuit
              : assignCircuits(screenEffectivePw, screenEffectivePh, panelsPerCircuit, screenDeletedPanels, joinedMaps ? joinedMaps.circuit : screenCustomCircuits).panelToCircuit);
    // Balancing PRESERVES SOCA membership — balanceCircuitsByLeg() re-numbers circuits as
    // soca*6 + slot using the same assignSocas() grouping, so only the slot within a SOCA
    // moves. Custom SOCAs and the shared-distro numbering therefore stay valid and MUST be
    // re-applied: dropping them would restart a balanced screen at SOCA A/B/C even when
    // those numbers are already taken by another screen on the same distro.
    const panelToSoca = assignSocas(panelToCircuit, joinedMaps ? joinedMaps.soca : screenCustomSocas);

    // Share Distro: continuous SOCA numbering across the shared-distro group (if this screen is in it).
    const _socaLabelMap = (typeof sharedDistroSocaLabelMap === 'function') ? sharedDistroSocaLabelMap(screenId) : null;
    const _socaLabelIdx = idx => (_socaLabelMap && _socaLabelMap.has(idx)) ? _socaLabelMap.get(idx) : idx;

    // Calculate panel dimensions for CB5_MKII (rectangular) vs other panels (square)
    const screenHeightRatio = getPanelHeightRatio(panelType);
    const drawPanelWidth = panelSize;
    const drawPanelHeight = panelSize * screenHeightRatio;
    const halfPanelDrawHeight = panelSize * halfRowHeightRatio(panelType); // CB5 MKII Half: square
    const screenRowGeo = cb5RowGeometry(ph, screenHalfRows, drawPanelHeight, halfPanelDrawHeight);
    // Half columns (V4ST-V): extra, narrower columns beside the full ones
    const screenColGeo = combinedColGeometry(data, drawPanelWidth);

    // Draw all panels using resistor colors (same as original)
    for(let c=0; c<screenColGeo.cols; c++){
      for(let r=0; r<screenEffectivePh; r++){
        const panelKey = `${c},${r}`;

        const currentDrawHeight = screenRowGeo.h(r);
        const px = screenX + screenColGeo.x(c);
        const drawPanelWidth = screenColGeo.w(c);
        const py = screenY + screenRowGeo.y(r);

        const hasDeleted = screenDeletedPanels.has ? screenDeletedPanels.has(panelKey) : false;
        if(hasDeleted) {
          continue;
        }

        const circuitNum = panelToCircuit.get(panelKey);
        if(circuitNum === undefined) continue;

        // SOCA group: explicit assignment wins over derived
        const socaGroup = panelToSoca.has(panelKey) ? panelToSoca.get(panelKey) : Math.floor(circuitNum / 6);
        const colorIndex = circuitNum % 6;
        const colors = colorForIndex(colorIndex);

        const fillColor = applySocaShade(colors.solid, socaGroup);

        ctx.fillStyle = fillColor;
        ctx.fillRect(px, py, drawPanelWidth, currentDrawHeight);
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2;
        ctx.strokeRect(px, py, drawPanelWidth, currentDrawHeight);

        // Panel label: SOCA-local circuit (1-6 per SOCA, matching the panel colour and
        // the COMPLEX view). Same-circuit panels share a label.
        const labelFont = Math.max(7, Math.round(panelSize * 0.32));
        ctx.fillStyle = '#000000';
        ctx.font = `${labelFont}px Arial`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${formatSocaLabel(_socaLabelIdx(socaGroup))}.${(circuitNum % 6) + 1}`, px + drawPanelWidth/2, py + currentDrawHeight/2);
      }
    }

    // SOCA outlines + diagonal labels, drawn by the same shared renderer the Complex
    // power canvas uses (layouts/power.js) so the two views match, including when
    // manual circuit/SOCA assignments make the groups non-contiguous.
    drawSocaOverlay(ctx, {
      panelToCircuit, panelToSoca,
      deletedPanels: screenDeletedPanels,
      panelWidth: drawPanelWidth,
      colGeo: screenColGeo.hasHalf ? screenColGeo : null,
      rowGeo: screenRowGeo,
      offsetX: screenX, offsetY: screenY,
      outlineLineWidth: 1.5,
      socaLabelIdx: _socaLabelIdx,
      holeBlocked: combinedCellCoveredByOtherScreen(screenDimensions, dim, panelSize, topPadding),
      drawOutlines: (typeof socaOutlinesEnabled !== 'undefined') ? socaOutlinesEnabled : true,
      drawLabels:   (typeof socaDiagonalLabelEnabled !== 'undefined') ? socaDiagonalLabelEnabled : true
    });

    // Draw screen label
    ctx.fillStyle = (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode) ? '#000' : '#fff';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(screen.name, screenX + screenColGeo.width / 2, combinedNameY(data, screenY, screenRowGeo.height, combinedNameLift(joinedScreens, screenId)));
  });

  redrawCombinedNames(ctx, screenDimensions, panelSize, topPadding, joinedScreens);

  ctx.setTransform(1, 0, 0, 1, 0, 0); // the selection outlines use the canvas pixels recorded here
  recordCombinedHitGeometry('combinedPowerCanvas', hitEntries);
  drawCombinedSelectionOverlay(ctx, 'combinedPowerCanvas');
}

// ==================== COMBINED DATA VIEW TOGGLES ====================
// The data view toggles are per-screen (screens[id].data.dataFlip etc.), so the
// combined row is a BULK control: clicking writes the chosen value to every selected
// screen. A button reads back as active only when all selected screens agree — a
// mixed selection shows off rather than implying agreement.

// 'on' | 'off' | 'mixed' across the selected screens.
// showArrows and redundancy default to true when unset; the others default to false.
function combinedDataToggleState(key) {
  let seen = 0, onCount = 0;
  const defaultsTrue = (key === 'showArrows' || key === 'redundancy');
  combinedSelectedScreens.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;
    seen++;
    const on = defaultsTrue ? (screen.data[key] !== false) : !!screen.data[key];
    if(on) onCount++;
  });
  if(seen === 0 || onCount === 0) return 'off';
  return onCount === seen ? 'on' : 'mixed';
}

function applyCombinedDataToggle(mutate) {
  if(combinedSelectedScreens.size === 0) return;

  let currentScreenTouched = false;
  combinedSelectedScreens.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;
    mutate(screen.data);
    if(screenId === currentScreenId) currentScreenTouched = true;
  });

  if(currentScreenTouched) {
    // Keep the open screen's globals and its Complex-tab buttons in step. Without
    // this, saveCurrentScreenData() — run at the top of renderCombinedView() — writes
    // the stale globals straight back over what we just set.
    const d = screens[currentScreenId].data;
    showArrowsEnabled = d.showArrows !== false;
    dataFlipEnabled = !!d.dataFlip;
    dataRearViewEnabled = !!d.dataRearView;
    dataLineLabelsEnabled = !!d.dataLineLabels;
    redundancyEnabled = d.redundancy !== false;

    const showArrowsBtn = document.getElementById('showArrowsBtn');
    if(showArrowsBtn) showArrowsBtn.classList.toggle('active', showArrowsEnabled);
    const dataFlipBtn = document.getElementById('dataFlipBtn');
    if(dataFlipBtn) {
      dataFlipBtn.classList.toggle('active', dataFlipEnabled);
      dataFlipBtn.style.display = showArrowsEnabled ? '' : 'none';
    }
    const dataFrontViewBtn = document.getElementById('dataFrontViewBtn');
    const dataRearViewBtn = document.getElementById('dataRearViewBtn');
    if(dataFrontViewBtn) dataFrontViewBtn.classList.toggle('active', !dataRearViewEnabled);
    if(dataRearViewBtn) dataRearViewBtn.classList.toggle('active', dataRearViewEnabled);
    const dataLineLabelsBtn = document.getElementById('dataLineLabelsBtn');
    if(dataLineLabelsBtn) { dataLineLabelsBtn.classList.toggle('active', dataLineLabelsEnabled); dataLineLabelsBtn.textContent = dataLineLabelsEnabled ? 'On' : 'Off'; }
    const redundancyBtn = document.getElementById('redundancyBtn');
    if(redundancyBtn) redundancyBtn.classList.toggle('active', redundancyEnabled);

    calculate(); // redraws the Complex canvases, and the combined ones via its own hook
  } else {
    renderCombinedView();
  }
}

function setCombinedDataView(view) {
  const rear = (view === 'rear');
  applyCombinedDataToggle(d => { d.dataRearView = rear; });
}

function toggleCombinedShowArrows() {
  const on = combinedDataToggleState('showArrows') !== 'on';
  // Mirrors toggleShowArrows(): turning arrows off clears Flip too.
  applyCombinedDataToggle(d => {
    d.showArrows = on;
    if(!on) d.dataFlip = false;
  });
}

function toggleCombinedDataFlip() {
  const on = combinedDataToggleState('dataFlip') !== 'on';
  applyCombinedDataToggle(d => { d.dataFlip = on; });
}

function toggleCombinedDataLineLabels() {
  const on = combinedDataToggleState('dataLineLabels') !== 'on';
  applyCombinedDataToggle(d => { d.dataLineLabels = on; });
}

function toggleCombinedDataRedundancy() {
  const on = combinedDataToggleState('redundancy') !== 'on';
  if(combinedSelectedScreens.size === 0) return;
  combinedSelectedScreens.forEach(id => { if(screens[id] && screens[id].data) screens[id].data.redundancy = on; });
  if(combinedSelectedScreens.has(currentScreenId)) redundancyEnabled = on; // or the open screen is saved with the old one
  recalculateCombinedScreens(Object.keys(screens)); // ports, processors and boxes are shared by the whole show
}

function updateCombinedDataToggleButtons() {
  const arrows = combinedDataToggleState('showArrows');
  const flip = combinedDataToggleState('dataFlip');
  const rear = combinedDataToggleState('dataRearView');
  const labels = combinedDataToggleState('dataLineLabels');
  const redundancy = combinedDataToggleState('redundancy');

  const frontBtn = document.getElementById('combinedDataFrontViewBtn');
  const rearBtn = document.getElementById('combinedDataRearViewBtn');
  if(frontBtn) frontBtn.classList.toggle('active', rear === 'off');
  if(rearBtn) rearBtn.classList.toggle('active', rear === 'on');

  const arrowsBtn = document.getElementById('combinedShowArrowsBtn');
  if(arrowsBtn) arrowsBtn.classList.toggle('active', arrows === 'on');

  const flipBtn = document.getElementById('combinedDataFlipBtn');
  if(flipBtn) {
    flipBtn.classList.toggle('active', flip === 'on');
    // Flip only applies while arrows are drawn — same as the Complex tab.
    flipBtn.style.display = (arrows === 'off') ? 'none' : '';
  }

  const labelsBtn = document.getElementById('combinedDataLineLabelsBtn');
  if(labelsBtn) {
    labelsBtn.classList.toggle('active', labels === 'on');
    labelsBtn.textContent = labels === 'on' ? 'On' : 'Off';
  }

  const redundancyBtn = document.getElementById('combinedDataRedundancyBtn');
  if(redundancyBtn) {
    redundancyBtn.classList.toggle('active', redundancy === 'on');
    redundancyBtn.textContent = redundancy === 'on' ? 'On' : 'Off';
  }

  // The block's Automatic | Manual and its port buttons (interact/combined-data-draw.js)
  updateCombinedDataPathRow();
}

// ==================== COMBINED PER-SCREEN PROCESSOR PICKERS ====================
// Each selected screen gets its own processor select, because a rig often runs
// different processors on different walls. That list stays closed until Per Screen is
// clicked; the dropdown in the options row writes one choice across the whole
// selection. Choosing here updates screens[id].data.processor, which is
// exactly what the Complex tab's #processor select reads.

// Write a processor (and optionally a connection mode) to the given screens, then
// keep the open screen's DOM + globals in step before recalculating. Without that
// sync, saveCurrentScreenData() - which runs at the top of renderCombinedView() -
// writes the stale globals straight back over the change.
function writeCombinedProcessor(screenIds, procId, mode) {
  let currentTouched = false;
  screenIds.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;
    if(procId) screen.data.processor = procId;
    if(mode) screen.data.mx40ConnectionMode = mode;
    if(screenId === currentScreenId) currentTouched = true;
  });

  if(currentTouched) {
    const d = screens[currentScreenId].data;
    const procSelect = document.getElementById('processor');
    if(procSelect && d.processor) procSelect.value = d.processor;
    if(typeof mx40ConnectionMode !== 'undefined') mx40ConnectionMode = d.mx40ConnectionMode || 'direct';
    if(typeof updateMX40ModeToggleVisibility === 'function') updateMX40ModeToggleVisibility();
    const directBtn = document.getElementById('mx40DirectBtn');
    const indirectBtn = document.getElementById('mx40IndirectBtn');
    if(directBtn) directBtn.classList.toggle('active', (d.mx40ConnectionMode || 'direct') === 'direct');
    if(indirectBtn) indirectBtn.classList.toggle('active', d.mx40ConnectionMode === 'indirect');
  }

  // Processor choice changes panels-per-data-line and the port plan, both of which
  // span every screen, so always recalculate. calculate() re-renders the combined
  // view through its own hook whenever that view is the active one.
  calculate();
}

function setCombinedScreenProcessor(screenId, procId) {
  writeCombinedProcessor([screenId], procId, null);
}

function setCombinedScreenMode(screenId, mode) {
  writeCombinedProcessor([screenId], null, mode);
}

// Set the processor # a screen's data lines start on, or Auto (0). Lines given a processor
// with Assign Data Port keep it.
function setCombinedScreenUnit(screenId, unit) {
  const screen = screens[screenId];
  if(!screen || !screen.data) return;
  // The processors' canvases as they are before the change (layouts/data-ports.js)
  const group = cachedDataPortPlan().groups.get((screen.data.processor || 'Brompton_SX40') + '|'
    + (screen.data.mx40ConnectionMode === 'indirect' ? 'indirect' : 'direct'));
  if(unit >= 1) screen.data.processorUnit = unit;
  else delete screen.data.processorUnit;
  // Ports assigned by hand on the screen's panels move with it: their box and port stay, their
  // processor becomes this one (none on Auto, so they follow the screen's own start)
  const pins = toCombinedDestMap(screen.data.customDataDestinations);
  pins.forEach((dest, key) => pins.set(key, Object.assign({}, dest, { proc: unit >= 1 ? unit : null })));
  screen.data.customDataDestinations = pins;
  syncCombinedOverridesToGlobals(screenId);
  // Each canvas feeds its own processor, as Assign Data Port has it (applyDataPortAssignment): a
  // screen set to a processor another canvas feeds moves to that canvas, and one no canvas feeds
  // yet gets a new canvas. Its ports go with it.
  if(unit >= 1 && !screen.data.split && !drawnLineNumbers(screenId).size) {
    const fromCanvas = screenCanvasId(screenId);
    let toCanvas = group ? group.procCanvas.get(unit) : undefined;
    if(toCanvas !== fromCanvas) {
      if(!toCanvas) {
        toCanvas = createSplitCanvas(fromCanvas || currentCanvasId);
        delete canvases[toCanvas].data.splitMade;
        renderCanvasTabs();
      }
      moveScreenToCanvas(screenId, toCanvas, [...pins.keys()]);
    }
  }
  moveScreensToProcessorCanvases();
  calculate();
}

async function applyCombinedProcessorToAll(procId) {
  if(!procId) return;
  // A processor that can run either way needs an explicit choice — otherwise each
  // screen would keep whatever mode it happened to have.
  const probe = resolveProcessorTopology(procId, 'direct');
  let mode = null;
  if(probe.supportsDirect && probe.canUseDistBox) {
    const boxProbe = resolveProcessorTopology(procId, 'indirect');
    mode = await showModeChoice(probe.name || procId, boxProbe.distBoxName);
    if(!mode) return; // cancelled
  }
  writeCombinedProcessor([...combinedSelectedScreens], procId, mode);
}

function setCombinedModeForAll(mode) {
  writeCombinedProcessor([...combinedSelectedScreens], null, mode);
}

// Whether the per-screen list is open. Not saved in the project.
let combinedProcessorsOpen = false;

function toggleCombinedProcessorList() {
  combinedProcessorsOpen = !combinedProcessorsOpen;
  renderCombinedProcessorPickers();
}

function renderCombinedProcessorPickers() {
  const host = document.getElementById('combinedDataProcessorList');
  const group = document.getElementById('combinedDataProcessorGroup');
  if(!host || !group) return;
  host.innerHTML = '';
  group.style.display = combinedSelectedScreens.size === 0 ? 'none' : '';
  if(combinedSelectedScreens.size === 0) return;

  // The processor every selected screen shares, or "Mixed"
  const selectedData = [...combinedSelectedScreens].filter(id => screens[id] && screens[id].data).map(id => screens[id].data);
  const procIds = new Set(selectedData.map(d => d.processor || 'Brompton_SX40'));
  const sharedProc = procIds.size === 1 ? [...procIds][0] : '';
  const allSelect = document.getElementById('combinedDataProcessorAll');
  populateProcessorSelect(allSelect, false);
  if(!sharedProc) {
    const mixed = document.createElement('option');
    mixed.value = '';
    mixed.textContent = 'Mixed';
    mixed.disabled = true;
    allSelect.insertBefore(mixed, allSelect.firstChild);
  }
  allSelect.value = sharedProc;
  allSelect.style.display = combinedProcessorsOpen ? 'none' : ''; // the list below replaces it
  allSelect.onchange = function() {
    const v = allSelect.value;
    allSelect.value = sharedProc; // stays right if the Direct/Indirect question is cancelled
    applyCombinedProcessorToAll(v);
  };

  // Direct/Indirect for all of them, only when the shared processor offers both
  const sharedTopology = sharedProc ? resolveProcessorTopology(sharedProc, 'direct') : null;
  const offersBoth = !!sharedTopology && sharedTopology.supportsDirect && sharedTopology.canUseDistBox;
  const modes = new Set(selectedData.map(d => d.mx40ConnectionMode || 'direct'));
  document.getElementById('combinedDataModeAll').style.display = offersBoth && !combinedProcessorsOpen ? '' : 'none';
  document.getElementById('combinedDataModeDirectBtn').classList.toggle('active', modes.size === 1 && modes.has('direct'));
  document.getElementById('combinedDataModeIndirectBtn').classList.toggle('active', modes.size === 1 && modes.has('indirect'));

  const perScreenBtn = document.getElementById('combinedDataPerScreenBtn');
  perScreenBtn.classList.toggle('active', combinedProcessorsOpen);
  perScreenBtn.setAttribute('aria-expanded', String(combinedProcessorsOpen));
  if(!combinedProcessorsOpen) return;

  // One compact cell per selected screen, in tab order, flowing into columns
  const grid = document.createElement('div');
  grid.className = 'cdp-grid';

  const ordered = getScreenIdsInOrder().filter(id => combinedSelectedScreens.has(id));

  ordered.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;

    const row = document.createElement('div');
    row.className = 'cdp-row';

    const name = document.createElement('span');
    name.className = 'cdp-name';
    name.title = screen.name || screenId;
    const swatch = document.createElement('span');
    swatch.className = 'cdp-swatch';
    swatch.style.background = screen.color || '#888';
    name.appendChild(swatch);
    name.appendChild(document.createTextNode(screen.name || screenId));
    row.appendChild(name);

    const select = document.createElement('select');
    populateProcessorSelect(select, false);
    select.value = screen.data.processor || 'Brompton_SX40';
    select.addEventListener('change', function() {
      setCombinedScreenProcessor(screenId, select.value);
    });
    row.appendChild(select);

    // Processor # — Auto, or one of this type's processors in use plus one more. A split
    // screen's parts each pick their own, so it stays on Auto.
    if(!screen.data.split) {
      const procType = screen.data.processor || 'Brompton_SX40';
      const pin = screenProcessorUnit(screen.data);
      const inUse = dataPortGroupTotals(cachedDataPortPlan(), procType).procCount;
      const unitSelect = document.createElement('select');
      unitSelect.className = 'cdp-unit';
      unitSelect.title = 'Processor # this screen starts on';
      unitSelect.setAttribute('aria-label', (screen.name || screenId) + ' processor number');
      const auto = document.createElement('option');
      auto.value = '0';
      auto.textContent = 'Auto';
      unitSelect.appendChild(auto);
      for(let n = 1; n <= Math.max(inUse + 1, pin || 0); n++) {
        const opt = document.createElement('option');
        opt.value = String(n);
        opt.textContent = '#' + n;
        unitSelect.appendChild(opt);
      }
      // With none picked it shows the processor the screen's lines landed on (the lowest when
      // they span several); Auto stays in the list to let a picked one go again
      const lineMap = cachedDataPortPlan().perScreen.get(screenId);
      const landed = lineMap ? Math.min(...[...lineMap.values()].filter(d => d && !d.unassigned && d.proc !== null).map(d => d.proc)) : Infinity;
      unitSelect.value = String(pin || (Number.isFinite(landed) ? landed : 0));
      unitSelect.addEventListener('change', function() {
        setCombinedScreenUnit(screenId, parseInt(unitSelect.value, 10) || 0);
      });
      row.appendChild(unitSelect);
    }

    // Direct/Indirect only for processors that offer both
    const topology = resolveProcessorTopology(screen.data.processor || 'Brompton_SX40',
                                              screen.data.mx40ConnectionMode || 'direct');
    if(topology.supportsDirect && topology.canUseDistBox) {
      const mode = screen.data.mx40ConnectionMode || 'direct';
      const wrap = document.createElement('div');
      wrap.className = 'slider-toggle cdp-mode';
      [['direct', 'Dir'], ['indirect', 'Ind']].forEach(pair => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'slider-toggle-btn' + (mode === pair[0] ? ' active' : '');
        btn.textContent = pair[1];
        btn.title = pair[0] === 'indirect'
          ? ('Indirect routes this screen through ' + (topology.distBoxName || 'a distribution box'))
          : 'Direct connection, no distribution box';
        btn.addEventListener('click', function() { setCombinedScreenMode(screenId, pair[0]); });
        wrap.appendChild(btn);
      });
      row.appendChild(wrap);
    }

    // Where the screen's lines land, on a line of its own under the pickers
    const cell = document.createElement('div');
    cell.className = 'cdp-cell';
    cell.appendChild(row);
    const destText = dataPortScreenUnitsText(screenId);
    if(destText) {
      const dest = document.createElement('span');
      dest.className = 'cdp-dest';
      dest.textContent = '→ ' + destText;
      dest.title = destText;
      cell.appendChild(dest);
    }

    grid.appendChild(cell);
  });

  host.appendChild(grid);
}

// Render combined data layout
function renderCombinedDataLayout(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding) {
  const canvas = document.getElementById('combinedDataCanvas');
  if(!canvas) return;

  screenDimensions = combinedDimensionsWithNameRoom(screenDimensions, panelSize, new Set(joinedDataJumps().flatMap(j => [j.from.screenId, j.to.screenId])));
  ({ width: canvasWidth, height: canvasHeight } = combinedArrangedCanvasSize(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding));
  const zoom = combinedLayoutZoomFactor(canvas.id);
  canvas.width = canvasWidth * zoom;
  canvas.height = canvasHeight * zoom;
  const ctx = canvas.getContext('2d');
  ctx.scale(zoom, zoom);

  // Background — white in eco/greyscale print mode, black in normal mode
  ctx.fillStyle = (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode) ? '#ffffff' : '#000';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  const runPaths = combinedDataRunPaths(screenDimensions, panelSize, topPadding);
  const joinedScreens = drawCombinedDataJoins(ctx, runPaths, panelSize);

  const labelSize = combinedDataLabelSize(ctx, screenDimensions, panelSize);
  const mapSections = []; // per-screen Mains/Backups, built from the endpoints actually drawn
  const hitEntries = [];

  screenDimensions.forEach(dim => {
    const { screen, data, pw, ph, x, screenId } = dim;
    // Same arrangement as the standard layout
    const { x: screenX, y: screenY } = combinedScreenOrigin(dim, panelSize, topPadding);

    // Publish what this screen was drawn at, for hit detection + the selection overlay.
    // In canvas pixels, so with this layout's zoom applied.
    hitEntries.push({
      screenId, screen, data, pw,
      screenX: screenX * zoom, screenY: screenY * zoom,
      panelWidth: panelSize * zoom,
      geo: combinedRowGeometry(data, panelSize * zoom),
      freeMirror: !!(data.freeCellPanel && data.dataRearView)
    });

    if(data.freeCellPanel) {
      const freeEndpoints = drawFreeCombinedData(ctx, screen, screenId, data, screenX, screenY, panelSize,
        combinedCellCoveredByOtherScreen(screenDimensions, dim, panelSize, topPadding));
      mapSections.push({ screenId, name: screen.name, endpoints: freeEndpoints, redundancy: !!data.redundancy });
      return;
    }

    // Properly convert deletedPanels to Set (may be array from JSON or Set with Array iterator)
    let screenDeletedPanels = new Set();
    if(data.deletedPanels instanceof Set) {
      data.deletedPanels.forEach(key => screenDeletedPanels.add(key));
    } else if(Array.isArray(data.deletedPanels)) {
      data.deletedPanels.forEach(key => screenDeletedPanels.add(key));
    } else if(data.deletedPanels && typeof data.deletedPanels[Symbol.iterator] === 'function') {
      for(const key of data.deletedPanels) {
        screenDeletedPanels.add(key);
      }
    }

    // Properly convert customDataLineAssignments to Map (may be array from JSON)
    let screenCustomDataLines = new Map();
    if(data.customDataLineAssignments instanceof Map) {
      data.customDataLineAssignments.forEach((val, key) => screenCustomDataLines.set(key, val));
    } else if(Array.isArray(data.customDataLineAssignments)) {
      data.customDataLineAssignments.forEach(([key, val]) => screenCustomDataLines.set(key, val));
    } else if(data.customDataLineAssignments && typeof data.customDataLineAssignments.entries === 'function') {
      for(const [key, val] of data.customDataLineAssignments.entries()) {
        screenCustomDataLines.set(key, val);
      }
    }

    const startDir = data.dataStartDir || 'top';

    // Calculate panel dimensions for CB5_MKII (rectangular) vs other panels (square)
    const screenPanelType = data.panelType || 'CB5_MKII';
    const screenHeightRatio = getPanelHeightRatio(screenPanelType);
    const drawPanelWidth = panelSize;
    const drawPanelHeight = panelSize * screenHeightRatio;

    // This screen's half panel rows (above/below the full rows)
    const screenHalfRows = getCB5HalfRows(data, screenPanelType);
    const halfPanelDrawHeight = panelSize * halfRowHeightRatio(screenPanelType); // CB5 MKII Half: square
    const screenRowGeo = cb5RowGeometry(ph, screenHalfRows, drawPanelHeight, halfPanelDrawHeight);
    // Half columns (V4ST-V): extra, narrower columns beside the full ones
    const screenColGeo = combinedColGeometry(data, drawPanelWidth);
    const screenHalfCols = getHalfCols(data, screenPanelType);
    const screenEffectivePh = screenRowGeo.rows;  // incl. the half rows
    const screenEffectivePw = screenColGeo.cols;  // incl. the half columns
    const _live = countCB5LivePanels(pw, ph, screenHalfRows, screenDeletedPanels, null, screenHalfCols);

    // Panels per data line from THIS screen's own processor capacity, via the shared
    // helper generateLayout() uses (core/calculate.js) — the combined view used to
    // hard-code 48, which silently disagreed with the Complex canvas on Auto.
    const allPanelsData = getAllPanels();
    const allProcessorsData = getAllProcessors();
    const panelsPerDataLine = resolvePanelsPerDataLine({
      panel: allPanelsData[screenPanelType],
      halfPanel: allPanelsData[halfPanelTypeOf(screenPanelType)],
      processor: allProcessorsData[data.processor],
      frameRate: parseInt(data.frameRate) || 60,
      bitDepth: parseInt(data.bitDepth) || 8,
      fullPanels: _live.full,
      halfPanels: _live.half,
      extraParts: gridExtraParts(screenPanelType, _live),
      userMax: parseInt(data.maxPanelsPerData)
    });

    // Data line grouping via the shared walk in layouts/data.js — the same one
    // renderDataLayout() uses — so the grouping and colours match the Complex canvas
    // for deleted columns, custom assignments and all_top/all_bottom start directions.
    const {groups, sortedDataLines, drawnLines} = buildDataLineGroups({
      pw: screenEffectivePw, ph: screenEffectivePh, panelsPerDataLine, startDir,
      deletedPanels: screenDeletedPanels,
      customDataLineAssignments: screenCustomDataLines,
      split: data.split, drawn: drawnDataLines(screenId),
      dataPaths: gridDrawnDataPaths(data)
    });

    // Per-screen view toggles: each wall draws with its OWN saved settings so it
    // matches its own Data tab, not whichever screen happens to be open.
    const screenFlip = !!data.dataFlip;
    const endpoints = computeDataLineEndpoints(groups, sortedDataLines, screenFlip, drawnLines);
    mapSections.push({ screenId, name: screen.name, endpoints, redundancy: !!data.redundancy });

    // Panel numbers scale down for the combined view's smaller cells; shrink further
    // if the widest label (e.g. "16.12") would overflow the panel.
    let numberFontSize = Math.max(7, Math.round(panelSize * 0.32));
    ctx.save();
    ctx.font = `${numberFontSize}px Arial`;
    while(numberFontSize > 5 && ctx.measureText(`${pw}.${screenEffectivePh}`).width > drawPanelWidth * 0.85) {
      numberFontSize -= 1;
      ctx.font = `${numberFontSize}px Arial`;
    }
    ctx.restore();

    const portLabelBoxes = drawDataOverlay(ctx, {
      screenId,
      groups, sortedDataLines, drawnLines, endpoints,
      drawDrawnPaths: () => drawCombinedDataRuns(ctx, runPaths, panelSize, screenId),
      deletedPanels: screenDeletedPanels,
      startDir,
      pw: screenEffectivePw, ph: screenEffectivePh,
      panelWidth: drawPanelWidth,
      rowGeo: screenRowGeo,
      colGeo: screenColGeo.hasHalf ? screenColGeo : null,
      offsetX: screenX, offsetY: screenY,
      rearView: !!data.dataRearView,
      flip: screenFlip,
      showArrows: data.showArrows !== false,
      showLabels: !!data.dataLineLabels,
      labelSize,
      redundancy: !!data.redundancy,
      lineDisplay: (typeof dataPortLineDisplayMap === 'function') ? dataPortLineDisplayMap(screenId) : null,
      linePorts: (typeof dataPortLinePortMap === 'function') ? dataPortLinePortMap(screenId) : null,
      unassignedLines: (typeof dataPortUnassignedLines === 'function') ? dataPortUnassignedLines(screenId) : null,
      panelFontSize: numberFontSize,
      arrowLineWidth: Math.max(1.5, panelSize * 0.075),
      arrowHeadSize: Math.max(5, panelSize * 0.3),
      lightDeletedPanels: (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode),
      skipDeletedPanels: true,
      undrawnPanels: gridDrawnDataPaths(data) ? drawnDataPathUndrawn(screenEffectivePw, screenEffectivePh, screenDeletedPanels, gridDrawnDataPaths(data)) : null,
      joinAll: !!gridDrawnDataPaths(data)
    });

    // Distribution box / processor label across each screen, drawn by the same
    // renderer the power canvas uses for SOCA labels (layouts/power.js) so the two
    // match. Labels only — no outlines around the groups.
    if(typeof dataUnitLabelsEnabled === 'undefined' || dataUnitLabelsEnabled) {
      const unitGroups = buildDataUnitGroups(screenId, groups, sortedDataLines);
      if(unitGroups.panelToUnit.size) {
        drawSocaOverlay(ctx, {
          panelToCircuit: unitGroups.panelToUnit,
          panelToSoca: unitGroups.panelToUnit,
          deletedPanels: screenDeletedPanels,
          panelWidth: drawPanelWidth,
          rowGeo: screenRowGeo,
          colGeo: screenColGeo.hasHalf ? screenColGeo : null,
          offsetX: screenX, offsetY: screenY,
          outlineLineWidth: 1.5,
          socaLabelIdx: (i) => i,
          drawOutlines: false,
          drawLabels: true,
          labelFor: (idx) => unitGroups.labels.get(idx) || '',
          labelColor: '#10b981',
          keepClear: portLabelBoxes,
          holeBlocked: combinedCellCoveredByOtherScreen(screenDimensions, dim, panelSize, topPadding)
        });
      }
    }

    // A split screen: where it splits, and which canvas / processor each part goes to
    if(typeof drawSplitPartMarkers === 'function') {
      drawSplitPartMarkers(ctx, screenId, { offsetX: screenX, offsetY: screenY,
        panelWidth: drawPanelWidth, rowGeo: screenRowGeo, colGeo: screenColGeo.hasHalf ? screenColGeo : null, fontSize: numberFontSize });
    }

    // Draw screen label
    ctx.fillStyle = (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode) ? '#000' : '#fff';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(screen.name, screenX + screenColGeo.width / 2, combinedNameY(data, screenY, screenRowGeo.height, combinedNameLift(joinedScreens, screenId)));
  });

  redrawCombinedNames(ctx, screenDimensions, panelSize, topPadding, joinedScreens);

  ctx.setTransform(1, 0, 0, 1, 0, 0); // the selection outlines use the canvas pixels recorded here
  recordCombinedHitGeometry('combinedDataCanvas', hitEntries);
  drawCombinedDrawCursor(ctx);
  drawCombinedSelectionOverlay(ctx, 'combinedDataCanvas');

  renderCombinedDataLineMap(mapSections);
}

// Mains/Backups start-panel cards below the combined data canvas — the multi-screen
// counterpart of renderDataLineMap(). Built from the endpoints the canvas just drew,
// so the table and the layout can't disagree. Each screen gets a block (heading + its
// own .data-line-map grid) and the blocks flow across the width of the data layout,
// up to three per row. The card titles stay "Mains"/"Backups" because
// .structure-info-title is an absolutely-positioned tab that only fits one line.
function renderCombinedDataLineMap(sections) {
  const host = document.getElementById('combinedDataLineMap');
  if(!host) return;
  host.textContent = '';

  sections.forEach(section => {
    if(listedDataLines(section.endpoints).length === 0) return;

    const block = document.createElement('div');
    block.className = 'combined-data-map-block';

    const heading = document.createElement('div');
    heading.className = 'combined-data-map-screen';
    heading.textContent = section.name;
    block.appendChild(heading);

    const grid = document.createElement('div');
    grid.className = 'data-line-map';

    const partsFor = function(line) {
      return (typeof dataLineDestinationParts === 'function')
        ? dataLineDestinationParts(section.screenId, line) : null;
    };

    const shownLine = function(line) {
      if(typeof dataPortLineDisplayMap !== 'function') return line;
      const m = dataPortLineDisplayMap(section.screenId);
      return m.has(line) ? m.get(line) : line;
    };

    grid.appendChild(buildDataLineMapBox('mains', 'Mains', listedDataLines(section.endpoints).map(function(ep){
      const d = partsFor(ep.line);
      return { line: `${shownLine(ep.line)}`, panel: formatDataLineMain(ep),
               unit: d ? d.unit : '', port: d ? d.port : null, unassigned: !!(d && d.unassigned) };
    })));

    if(section.redundancy) {
      grid.appendChild(buildDataLineMapBox('backups', 'Backups', listedDataLines(section.endpoints).map(function(ep){
        const d = partsFor(ep.line);
        return { line: `${shownLine(ep.line)}B`, panel: formatDataLineBackup(ep),
                 unit: d ? d.backupUnit : '', port: d ? d.backupPort : null, unassigned: !!(d && d.unassigned) };
      })));
    }

    block.appendChild(grid);
    host.appendChild(block);
  });
}

// Left to right, matching the canvas: sort by the arrangement's x — where each
// screen actually sits once any manual drag is applied — rather than the order
// they happen to sit in combinedSelectedScreens. Mirrors pdfScreenOrder(), which
// orders the same blocks in the PDF.
function _combinedOrderedScreenIds(ids) {
  const list = (ids || []).slice();
  if(combinedBlocks.length > 1) return screensByBlockAndName(list);
  const arrangement = (typeof getCombinedArrangement === 'function') ? getCombinedArrangement() : null;
  if(!arrangement || !arrangement.items.length) return list;
  const geom = {};
  arrangement.items.forEach(function(it, i) { geom[it.screenId] = { x: it.x, y: it.y, i: i }; });
  return list.sort(function(a, b) {
    const ga = geom[a], gb = geom[b];
    if(!ga && !gb) return 0;
    if(!ga) return 1;
    if(!gb) return -1;
    if(ga.x !== gb.x) return ga.x - gb.x;
    if(ga.y !== gb.y) return ga.y - gb.y;
    return ga.i - gb.i;
  });
}

// One titled block per screen inside a combined info section. Mirrors the block
// structure renderCombinedDataLineMap() builds, so the three sections below the
// combined canvases all read the same way.
function _combinedInfoBlock(host, screenName) {
  const block = document.createElement('div');
  block.className = 'combined-info-block';

  const heading = document.createElement('div');
  heading.className = 'combined-info-screen';
  heading.textContent = screenName;
  block.appendChild(heading);

  host.appendChild(block);
  return block;
}

// Per-screen SOCA circuit cards below the combined power canvas — the combined
// counterpart of renderSocaCircuitTable(). Labels come from
// sharedDistroSocaLabelMap(), the same source the combined canvas draws with, so
// the table and the layout can't disagree under Share Distro.
function renderCombinedSocaCircuitTable(selectedScreenIds) {
  const host = document.getElementById('combinedSocaCircuitTable');
  if(!host) return;
  host.textContent = '';

  const ids = _combinedOrderedScreenIds(selectedScreenIds);
  let any = false;

  // With circuits joined across screens a SOCA belongs to the block, not to one screen
  const plan = joinedPowerPlan();
  const lists = plan
    ? [{ name: combinedBlocks.find(b => b.id === currentCombinedBlockId).name, labelMap: null,
         sb: joinedSocaBreakdown(plan, plan.circuits.filter(c => c.screenIds.some(id => ids.includes(id)))) }]
    : ids.map(screenId => {
        const cd = screens[screenId] && screens[screenId].calculatedData;
        return { name: screens[screenId] && screens[screenId].name, sb: (cd && Array.isArray(cd.socaBreakdown)) ? cd.socaBreakdown : null,
                 labelMap: (typeof sharedDistroSocaLabelMap === 'function') ? sharedDistroSocaLabelMap(screenId) : null };
      });

  lists.forEach(({ name, sb, labelMap }) => {
    if(!sb || !sb.length) return;
    const labelIdx = idx => (labelMap && labelMap.has(idx)) ? labelMap.get(idx) : idx;

    const block = _combinedInfoBlock(host, name);
    const grid = document.createElement('div');
    grid.className = 'soca-circuit-table';

    sb.forEach(soca => {
      const label = (typeof formatSocaLabel === 'function')
        ? formatSocaLabel(labelIdx(soca.socaIdx)) : (labelIdx(soca.socaIdx) + 1);
      const bands = socaCardBands(labelIdx(soca.socaIdx));
      const socaColor = bands[0];
      const box = document.createElement('div');
      box.className = 'structure-info-box soca-load';
      box.style.setProperty('--soca-color', socaColor);
      box.style.setProperty('--soca-color-2', bands[bands.length - 1]);
      box.style.setProperty('--soca-color-dim', hexToRgba(socaColor, 0.45));
      const rows = soca.circuits.map(c =>
        `<div class="weight-row"><span class="weight-label">${label}.${(c.circuit % 6) + 1}</span><span class="weight-value">${c.amps.toFixed(1)} A</span></div>`
      ).join('');
      box.innerHTML =
        `<div class="structure-info-title soca-load">SOCA ${label}<span class="soca-bands">` +
        bands.map(c => `<span class="soca-band" style="background:${c}"></span>`).join('') +
        `</span></div>` + rows +
        `<div class="weight-row soca-total"><span class="weight-label">Total</span><span class="weight-value">${soca.totalAmps.toFixed(1)} A</span></div>`;
      grid.appendChild(box);
    });

    block.appendChild(grid);
    any = true;
  });

  host.style.display = any ? '' : 'none';
}

// Structure info for a screen that isn't the open one. buildStructureInfoLines()
// takes a screenId, but its helpers read the live panelType / bumperDistribution
// inputs and the global bumpers array — all of which only ever describe the open
// screen. loadScreenData() is the app's own state loader and renders nothing, so
// it can stand the globals up for one screen and put them straight back.
// isBorrowingScreenData tells loadScreenData this is a borrow rather than a screen
// switch, so it leaves the layout canvases and the specs readout alone — nothing
// repaints them here, and wiping them blanked the open screen after a project load.
// Takes the whole list so the open screen is put back once, not after every screen.
// Returns Map<screenId, lines>.
function structureInfoLinesForScreens(screenIds) {
  const linesByScreen = new Map();
  if(typeof buildStructureInfoLines !== 'function') return linesByScreen;
  if(screenIds.includes(currentScreenId)) linesByScreen.set(currentScreenId, buildStructureInfoLines(currentScreenId));
  const others = screenIds.filter(id => id !== currentScreenId);
  if(others.length === 0) return linesByScreen;

  const prev = currentScreenId;
  isBorrowingScreenData = true;
  try {
    others.forEach(screenId => {
      try {
        loadScreenData(screenId);
        linesByScreen.set(screenId, buildStructureInfoLines(screenId));
      } catch(e) {
        console.error('structureInfoLinesForScreens failed for ' + screenId + ':', e);
      }
    });
  } finally {
    try { loadScreenData(prev); } catch(e) { console.error('structureInfoLinesForScreens restore failed:', e); }
    isBorrowingScreenData = false;
  }
  return linesByScreen;
}

function structureInfoLinesForScreen(screenId) {
  return structureInfoLinesForScreens([screenId]).get(screenId) || [];
}

// Per-screen structure info cards below the combined structure canvas. The flat
// line list buildStructureInfoLines() returns is split into a card at each header,
// which is the same shape buildStructureInfoPdf() renders for the PDF.
function renderCombinedStructureInfo(selectedScreenIds) {
  const host = document.getElementById('combinedStructureInfo');
  if(!host) return;
  host.textContent = '';

  const ids = _combinedOrderedScreenIds(selectedScreenIds);
  let any = false;

  // Card accent classes, matched to the single-screen structure panel by title.
  const toneFor = function(title) {
    const t = title.toLowerCase();
    if(t.indexOf('pickup') === 0) return 'weights';
    if(t.indexOf('connecting') === 0) return 'plates';
    if(t.indexOf('ground') === 0) return 'ground-support';
    if(t.indexOf('floor') === 0) return 'floor-frames';
    return 'total-weight';
  };

  const linesByScreen = structureInfoLinesForScreens(ids.filter(id => screens[id]));
  ids.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen) return;
    const lines = linesByScreen.get(screenId);
    if(!lines || !lines.length) return;

    // Split the flat list into {title, items} at each header line.
    const tables = [];
    let current = null;
    lines.forEach(l => {
      if(l.header) { if(current) tables.push(current); current = { title: l.text, items: [] }; }
      else if(current && l.text) current.items.push(l);
    });
    if(current) tables.push(current);
    if(!tables.length) return;

    const block = _combinedInfoBlock(host, screen.name);
    const grid = document.createElement('div');
    grid.className = 'combined-structure-info-grid';

    tables.forEach(table => {
      const tone = toneFor(table.title);
      const box = document.createElement('div');
      box.className = 'structure-info-box ' + tone;
      const rows = table.items.map(item => {
        // Lines arrive as "  Label: value" (or a bare count); split on the last colon.
        const text = item.text.trim();
        const i = text.lastIndexOf(':');
        const label = i === -1 ? text : text.slice(0, i);
        const value = i === -1 ? '' : text.slice(i + 1).trim();
        const cls = item.bold ? 'weight-row combined-info-total' : 'weight-row';
        return `<div class="${cls}"><span class="weight-label"></span><span class="weight-value"></span></div>`
          .replace('<span class="weight-label"></span>', '<span class="weight-label">' + _combinedEsc(label) + '</span>')
          .replace('<span class="weight-value"></span>', '<span class="weight-value">' + _combinedEsc(value) + '</span>');
      }).join('');
      box.innerHTML = '<div class="structure-info-title ' + tone + '">' + _combinedEsc(table.title) + '</div>' + rows;
      grid.appendChild(box);
    });

    block.appendChild(grid);
    any = true;
  });

  host.style.display = any ? '' : 'none';
}

function _combinedEsc(str) {
  const d = document.createElement('span');
  d.textContent = str == null ? '' : String(str);
  return d.innerHTML;
}

// Render combined structure layout
function renderCombinedStructureLayout(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding) {
  const canvas = document.getElementById('combinedStructureCanvas');
  if(!canvas) return;

  // Bumper bar height for a screen: CB5 MKII's proportion to its panels on every wall, as
  // the Structure layout draws them (layouts/structure.js structureBumperHeights)
  const bumperHeightOf = data => Math.max(25, panelSize * 0.7 * getPanelHeightRatio(data.panelType || 'CB5_MKII') / 2);
  // Add extra height for bumpers at top and bottom
  const bumperHeight = screenDimensions.length ? Math.max(...screenDimensions.map(dim => bumperHeightOf(dim.data))) : Math.max(25, panelSize * 0.7);
  // 4W bumpers get their own band beyond the 2Ws they join, as in the Structure layout
  const fourWayHeightOf = data => Math.max(12, Math.round(bumperHeightOf(data) * 0.5));
  const fourWayGap = 5;
  ({ width: canvasWidth, height: canvasHeight } = combinedArrangedCanvasSize(screenDimensions, canvasWidth, canvasHeight, panelSize, topPadding));

  // Panels sit where the standard layout has them, with the name label and top bumpers above
  // and bottom bumpers below. A screen directly under another needs room for those, so it is
  // pushed down until there's a clear gap; screens beside it stay put. The whole arrangement
  // then moves down together if a label would fall off the top edge.
  const labelSpace = 30;
  const stackGap = 15;
  const structBoxes = screenDimensions.map(dim => {
    const origin = combinedScreenOrigin(dim, panelSize, topPadding);
    const bumpers = dim.data.bumpers || [];
    const bumperSpace = bumperHeightOf(dim.data) + 5;
    return {
      screenId: dim.screenId,
      left: origin.x,
      right: origin.x + dim.width,
      y: origin.y,
      bottom: origin.y + dim.height,
      above: (bumpers.some(b => b.position === 'top') ? bumperSpace : 0) +
             (bumpers.some(b => b.type === '4w' && b.position === 'top') ? fourWayHeightOf(dim.data) + fourWayGap : 0),
      below: (bumpers.some(b => b.position === 'bottom') ? bumperSpace : 0) +
             (bumpers.some(b => b.type === '4w' && b.position === 'bottom') ? fourWayHeightOf(dim.data) + fourWayGap : 0),
      shift: 0
    };
  });
  pushDownStackedScreens(structBoxes, panelSize, stackGap + labelSpace);
  const minStructTop = Math.min(...structBoxes.map(box => box.y + box.shift - box.above - labelSpace));
  const structLift = Math.max(0, 10 - minStructTop);
  const structTops = {}; // top of each screen's bumpers, or of its panels when it has none on top
  let structBottom = 0;
  structBoxes.forEach(box => {
    const drop = box.shift + structLift;
    structTops[box.screenId] = box.y - box.above + drop;
    structBottom = Math.max(structBottom, box.bottom + box.below + drop);
  });

  const zoom = combinedLayoutZoomFactor(canvas.id);
  canvasHeight = Math.max(canvasHeight + bumperHeight * 2 + 20, structBottom + 20); // Extra space for bumpers
  canvas.width = canvasWidth * zoom;
  canvas.height = canvasHeight * zoom;
  const ctx = canvas.getContext('2d');
  ctx.scale(zoom, zoom);

  // Dark background (same as original structure layout)
  ctx.fillStyle = (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode) ? '#ffffff' : '#1a1a1a';
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);


  screenDimensions.forEach(dim => {
    const { screen, data, pw, ph, x, screenId } = dim;
    // Same arrangement as the standard layout
    const { x: screenX } = combinedScreenOrigin(dim, panelSize, topPadding);
    const screenTop = structTops[screenId];
    const structureType = data.structureType || 'hanging';

    if(data.freeCellPanel) {
      drawFreeCombinedStructure(ctx, screen, data, screenX, screenTop, panelSize, bumperHeightOf(data), fourWayHeightOf(data), fourWayGap);
      return;
    }

    // Properly convert deletedPanels to Set (may be array from JSON or Set with Array iterator)
    let screenDeletedPanels = new Set();
    if(data.deletedPanels instanceof Set) {
      data.deletedPanels.forEach(key => screenDeletedPanels.add(key));
    } else if(Array.isArray(data.deletedPanels)) {
      data.deletedPanels.forEach(key => screenDeletedPanels.add(key));
    } else if(data.deletedPanels && typeof data.deletedPanels[Symbol.iterator] === 'function') {
      for(const key of data.deletedPanels) {
        screenDeletedPanels.add(key);
      }
    }

    const screenBumpers = data.bumpers || [];

    // Calculate panel dimensions for CB5_MKII (rectangular) vs other panels (square)
    const screenPanelType = data.panelType || 'CB5_MKII';
    const screenHeightRatio = getPanelHeightRatio(screenPanelType);
    const screenBumperHeight = bumperHeightOf(data);
    const screenFourWayHeight = fourWayHeightOf(data);
    const drawPanelWidth = panelSize;
    const drawPanelHeight = panelSize * screenHeightRatio;

    // Half panel rows are EXTRA rows above/below the full ones, so the grid is taller
    // than data.panelsHigh.
    const halfPanelDrawHeight = panelSize * halfRowHeightRatio(screenPanelType); // CB5 MKII Half: square
    const screenRowGeo = cb5RowGeometry(ph, getCB5HalfRows(data, screenPanelType), drawPanelHeight, halfPanelDrawHeight);
    // Half columns (V4ST-V): extra, narrower columns beside the full ones
    const screenColGeo = combinedColGeometry(data, drawPanelWidth);
    const screenEffectivePh = screenRowGeo.rows;  // incl. the half rows

    // Calculate total screen height (accounting for half panel rows if present)
    const screenTotalHeight = screenRowGeo.height;

    // Determine if we have top or bottom bumpers based on structure type
    const isHanging = structureType === 'hanging' || structureType === 'hybrid';
    const isGround = structureType === 'ground' || structureType === 'floor';

    // Check if there are any top or bottom bumpers
    const hasTopBumpers = screenBumpers.some(b => b.position === 'top');
    const hasBottomBumpers = screenBumpers.some(b => b.position === 'bottom');
    const hasTop4w = screenBumpers.some(b => b.type === '4w' && b.position === 'top');

    // Calculate panel Y position based on bumper placement
    let panelYOffset = screenTop;
    if(hasTopBumpers) {
      panelYOffset += screenBumperHeight + 5;
    }
    if(hasTop4w) {
      panelYOffset += screenFourWayHeight + fourWayGap;
    }

    // Draw panels first (white background with black outline, same as original)
    for(let c=0; c<screenColGeo.cols; c++){
      for(let r=0; r<screenEffectivePh; r++){
        const panelKey = `${c},${r}`;

        const currentDrawHeight = screenRowGeo.h(r);
        const px = screenX + screenColGeo.x(c);
        const drawPanelWidth = screenColGeo.w(c);
        const py = panelYOffset + screenRowGeo.y(r);

        const hasDeleted = screenDeletedPanels.has(panelKey);
        if(hasDeleted) {
          continue;
        }

        // White background for panels (same as original)
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(px, py, drawPanelWidth, currentDrawHeight);

        // Black outline
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2;
        ctx.strokeRect(px, py, drawPanelWidth, currentDrawHeight);
      }
    }

    // Connecting plates, where the screen is built with them
    if(shouldUseConnectingPlates(screenPanelType, data.connectionMethod)) {
      const { marks } = enumerateConnectingPlates(pw, screenEffectivePh, { deletedPanels: screenDeletedPanels, bumpers: screenBumpers });
      drawConnectingPlates(ctx, marks, {
        panelWidth: drawPanelWidth, rowGeo: screenRowGeo, offsetX: screenX, offsetY: panelYOffset,
        scale: Math.max(0.6, Math.min(1, panelSize / 40))
      });
    }

    // Draw bumpers from screen data using proper bumper structure
    if(screenBumpers.length > 0) {
      screenBumpers.forEach(bumper => {
        // Calculate bumper width based on type
        let bumperWidthCols = 1;
        if(bumper.type === '2w') {
          bumperWidthCols = 2;
        } else if(bumper.type === '4w') {
          // 4W bumpers span from startCol to endCol
          bumperWidthCols = (bumper.endCol - bumper.startCol) || 2;
        }

        const bumperX = screenX + screenColGeo.x(bumper.startCol);
        const bumperWidthPx = screenColGeo.hasHalf ? screenColGeo.x(bumper.startCol + bumperWidthCols) - screenColGeo.x(bumper.startCol) : bumperWidthCols * drawPanelWidth;
        let bumperY;

        if(bumper.position === 'top') {
          // Top bumpers, under the 4W band when there is one
          bumperY = (bumper.type === '4w' || !hasTop4w) ? screenTop : screenTop + screenFourWayHeight + fourWayGap;
        } else {
          // Bottom bumpers - use total screen height which accounts for half panel row
          bumperY = panelYOffset + screenTotalHeight + 5 + (bumper.type === '4w' ? screenBumperHeight + fourWayGap : 0);
        }
        const bumperH = bumper.type === '4w' ? screenFourWayHeight : screenBumperHeight;

        // Use colors matching original: green for top 2W, orange for bottom, blue for 1W, orange for 4W
        let fillColor = '#4CAF50'; // Default green
        if(bumper.type === '1w') {
          fillColor = '#2196F3'; // Blue for 1W
        } else if(bumper.type === '4w') {
          fillColor = '#FF6B35'; // Orange for 4W
        } else if(bumper.position === 'bottom') {
          fillColor = '#FF9800'; // Orange for bottom bumpers
        }

        // Apply eco/greyscale color conversion
        if(greyscalePrintMode && typeof toGreyscale === 'function') {
          fillColor = toGreyscale(fillColor);
        } else if(ecoPrintMode && typeof toPastelColor === 'function') {
          fillColor = toPastelColor(fillColor);
        }

        // Draw bumper
        ctx.fillStyle = fillColor;
        ctx.fillRect(bumperX, bumperY, bumperWidthPx, bumperH);

        // Black outline
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = 2;
        ctx.strokeRect(bumperX, bumperY, bumperWidthPx, bumperH);

        // Bumper label (black for eco print, white otherwise)
        ctx.fillStyle = (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode) ? '#000000' : '#FFFFFF';
        ctx.font = 'bold 11px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const label = bumper.type ? bumper.type.toUpperCase() : '2W';
        ctx.fillText(label, bumperX + bumperWidthPx/2, bumperY + bumperH/2);
      });
    }

    // Draw screen label
    ctx.fillStyle = (ecoPrintMode || greyscalePrintMode || pdfWhiteBgMode) ? '#000' : '#fff';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'center';
    let labelY;
    if(hasTopBumpers) {
      labelY = screenTop - 15;
    } else {
      labelY = panelYOffset - 15;
    }
    ctx.fillText(screen.name, screenX + screenColGeo.width / 2, labelY);
  });
}

// Whole-show 3-phase load: phasor-aggregate every selected 3-phase screen's per-leg-pair
// currents into one combined Leg X/Y/Z + imbalance, shown below the combined power canvas.
// Computed fresh from each screen's data (the combined view doesn't refresh per-screen
// calculatedData), reusing the shared phase-balance helpers so the math matches the
// per-screen legend. As-wired (actual draw), like the combined power canvas itself.
// Combined 3-phase per-leg amps across the selected screens, using the phasor circuit
// model (same as each screen's power view): assign each screen's circuits to their
// leg-pairs, sum the branch currents, then phasor-combine. Returns { any3phase, legAmps,
// peakLeg, imbalancePct }. Shared by the combined legend and the combined specs so the
// two can't drift.
function computeCombinedLegAmps(selectedScreenIds) {
  if(typeof assignCircuits !== 'function' || typeof computePhaseBalance !== 'function') {
    return { any3phase: false, legAmps: { X: 0, Y: 0, Z: 0 }, peakLeg: 0, imbalancePct: 0, anyBalanceMode: false, anyBalanced: false, allShared: false };
  }

  const allPanelsData = getAllPanels();
  const totalPair = { XY: 0, YZ: 0, ZX: 0 };   // line-to-line branch currents
  const totalSingle = { X: 0, Y: 0, Z: 0 };    // line-to-neutral leg currents
  let any3phase = false;
  let anyBalanceMode = false;  // at least one screen has Phase Balance on
  let anyBalanced = false;     // ...and on at least one of those it actually re-circuited
  let allShared = true;        // every counted screen is in the shared-distro group

  // Shared-distro group balancing — solved once for the whole distro, exactly as the
  // combined power canvas does, so the legend can't disagree with what's drawn.
  const groupPlan = (typeof sharedDistroBalancedPlan === 'function') ? sharedDistroBalancedPlan() : null;

  (selectedScreenIds || []).forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;
    const data = screen.data;
    const pw = data.panelsWide || 0;
    const ph = data.panelsHigh || 0;
    if(!isFreeScreen(data) && (pw <= 0 || ph <= 0)) return;
    if((parseInt(data.phase) || 1) !== 3) return; // 3-phase screens only

    // Circuit inputs (panelsPerCircuit incl. the NEC derate, normalised Set/Map overrides,
    // voltage, wiring) come from the shared helper so the grouping matches the combined
    // power canvas exactly — required for balanced re-circuiting to agree with what's drawn.
    const inp = (typeof resolveScreenPowerInputs === 'function') ? resolveScreenPowerInputs(data) : null;
    if(!inp) return;

    // perPanelW for the AMPS still honours the combined Max/Avg toggle, so that control keeps
    // working; the circuit grouping below uses the screen's own perPanelW, like the canvas.
    const panelInfo = allPanelsData[data.panelType || 'CB5_MKII'];
    const perPanelW = combinedPowerType === 'max' ? (panelInfo?.power_max_w || 500) : (panelInfo?.power_avg_w || 250);
    const voltage = inp.voltage;
    const wiring = inp.wiring;

    // Phase Balance — same branch the combined canvas takes: group-wide on a shared distro,
    // per-screen otherwise.
    const joined = !!joinedPowerMaps(screenId);
    const groupEntry = (groupPlan && groupPlan.useBalanced && (data.sharedDistro || joined))
      ? groupPlan.byScreen.get(screenId) : null;
    const bal = (!groupEntry && !joined && data.phaseBalance && typeof resolveBalancedCircuits === 'function')
      ? resolveBalancedCircuits(inp.pw, inp.ph, inp.panelsPerCircuit, inp.deletedPanels, wiring, inp.customCircuit, inp.customSoca, inp.perPanelW, voltage)
      : null;
    const circuitCounts = groupEntry ? groupEntry.circuitCounts
      : (bal ? bal.circuitCounts
             : assignCircuits(inp.pw, inp.ph, inp.panelsPerCircuit, inp.deletedPanels, inp.customCircuit).circuitCounts);
    if(data.phaseBalance) anyBalanceMode = true;
    if(groupEntry || (bal && bal.useBalanced)) anyBalanced = true;

    // Balanced circuits are numbered soca*6 + slot, so 'aswired' pair assignment over them
    // still lands each circuit on its real leg.
    // A drawn screen mixes panel sizes, so its circuits are loaded by each panel's own watts
    const pb = inp.isFree
      ? computePhaseBalance(circuitWattsOf(freeScreenCircuits(screenId, data, groupPlan).panelToCircuit,
          freeCellGrid(data, allPanelsData, combinedPowerType).watts), 1, voltage, 'aswired', wiring)
      : computePhaseBalance(circuitCounts, perPanelW, voltage, 'aswired', wiring);

    any3phase = true;
    if(!data.sharedDistro) allShared = false;
    (pb.perCircuit || []).forEach(c => {
      if(totalPair[c.pair] !== undefined) totalPair[c.pair] += c.amps;
      else if(totalSingle[c.pair] !== undefined) totalSingle[c.pair] += c.amps;
    });
  });

  // Leg amps: phasor-combine the summed per-pair branch currents (Vll=1 so the helper treats
  // the inputs as currents), then add any single-leg currents directly onto their leg.
  const phasorLegs = (typeof legAmpsFromPairWatts === 'function') ? legAmpsFromPairWatts(totalPair, 1) : { X: 0, Y: 0, Z: 0 };
  const la = {
    X: phasorLegs.X + totalSingle.X,
    Y: phasorLegs.Y + totalSingle.Y,
    Z: phasorLegs.Z + totalSingle.Z
  };
  const arr = [la.X, la.Y, la.Z];
  const peak = Math.max(...arr), min = Math.min(...arr);
  const imb = peak > 0 ? ((peak - min) / peak) * 100 : 0;
  return { any3phase, legAmps: la, peakLeg: peak, imbalancePct: imb, anyBalanceMode, anyBalanced, allShared: any3phase && allShared };
}

function renderCombinedPhaseBalance(selectedScreenIds) {
  const el = document.getElementById('combinedPhaseBalanceLegend');
  if(!el) return;

  const cb = computeCombinedLegAmps(selectedScreenIds);
  if(!cb.any3phase) { el.style.display = 'none'; el.innerHTML = ''; return; }

  const la = cb.legAmps;
  const imb = cb.imbalancePct;
  const imbClass = imb < 10 ? 'pbl-ok' : (imb < 20 ? 'pbl-warn' : 'pbl-bad');

  // Phase Balance status: when the toggle is on, say whether re-circuiting actually lowered
  // the imbalance or the screens were already optimal — otherwise the toggle looks dead on
  // walls it can't improve. Mirrors renderPhaseBalanceLegend() in layouts/power.js.
  let statusRow = '';
  if(cb.anyBalanceMode) {
    statusRow = cb.anyBalanced
      ? `<div class="weight-row phase-balance-status"><span class="weight-label">Phase Balance</span><span class="weight-value pbl-ok">Re-circuited ✓</span></div>`
      : `<div class="weight-row phase-balance-status"><span class="weight-label">Phase Balance</span><span class="weight-value">Already optimal</span></div>`;
  }

  const title = cb.allShared ? '3-Phase Load (Shared Distro)' : '3-Phase Load (Combined)';
  el.innerHTML =
    `<div class="structure-info-box phase-load">` +
      `<div class="structure-info-title phase-load">${title}</div>` +
      `<div class="weight-row"><span class="weight-label">Leg X</span><span class="weight-value">${la.X.toFixed(1)} A</span></div>` +
      `<div class="weight-row"><span class="weight-label">Leg Y</span><span class="weight-value">${la.Y.toFixed(1)} A</span></div>` +
      `<div class="weight-row"><span class="weight-label">Leg Z</span><span class="weight-value">${la.Z.toFixed(1)} A</span></div>` +
      `<div class="weight-row"><span class="weight-label">Imbalance</span><span class="weight-value ${imbClass}">${imb.toFixed(0)}%</span></div>` +
      statusRow +
    `</div>`;
  el.style.display = 'block';
}

// The Combined Specs totals for these screens (also the key specs strip's project totals)
function combinedSpecsTotals(selectedScreenIds) {
  let totalPixels = 0;
  let totalPowerW = 0;
  let totalWeight = 0;
  let totalWidth = 0;
  let maxHeight = 0;
  let totalDataLines = 0;
  let totalAmpsPerPhase = 0;
  // SOCAs per screen, so the combined view shows both the rig total and the split
  const socaByScreen = [];
  let totalSocas = 0;
  const dataLinesByScreen = [];

  // Track panels by type
  const panelsByType = {};

  const allPanels = getAllPanels();

  selectedScreenIds.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;

    const data = screen.data;
    const calcData = screen.calculatedData || {};
    const pw = data.panelsWide || 0;
    const ph = data.panelsHigh || 0;
    const panelType = data.panelType || 'CB5_MKII';
    const panel = allPanels[panelType];

    // A drawn screen counts its drawn panels, each at its own pixels, watts and size
    if(isFreeScreen(data)) {
      if(!data.freePanels.length) return;
      const counts = freePanelCounts(data.freePanels);
      Object.keys(counts).filter(t => allPanels[t]).forEach(t => {
        const name = `${allPanels[t].brand} ${allPanels[t].name}`;
        panelsByType[name] = (panelsByType[name] || 0) + counts[t];
      });
      totalPixels += calcData.totalPixels || 0;
      const freeW = data.freePanels.reduce((sum, fp) => sum + freePanelWatts(allPanels[fp.type], combinedPowerType), 0);
      totalPowerW += freeW;
      const freeVoltage = parseInt(data.voltage) || 208;
      const freeAmps = freeVoltage > 0 ? freeW / freeVoltage : 0;
      totalAmpsPerPhase += combinedPhase === 3 ? freeAmps / Math.sqrt(3) : freeAmps;
      socaByScreen.push({ name: screen.name || screenId, count: calcData.socaCount || 0 });
      totalSocas += calcData.socaCount || 0;
      // Panels + bumpers + plates + ground support + floor frames, as a grid screen's breakdown
      totalWeight += (calcData.panelWeightOnlyKg || 0) + (calcData.bumperWeightKg || 0) + (calcData.platesWeightKg || 0) +
        (calcData.groundSupportWeightKg || 0) + ((calcData.floorFrames && calcData.floorFrames.totalWeightKg) || 0);
      const freeLines = calcData.dataLinesFinal || ((calcData.dataLines || 0) * (data.redundancy !== false ? 2 : 1));
      dataLinesByScreen.push({ name: screen.name || screenId, count: freeLines });
      totalDataLines += freeLines;
      const wall = freePlacedPanels(data, allPanels);
      totalWidth += wall.widthM;
      maxHeight = Math.max(maxHeight, wall.heightM);
      return;
    }

    if(!panel || pw === 0 || ph === 0) return;

    // Use calcData.activePanels directly (same as PDF export) — already accounts for deletions
    const activePanels = calcData.activePanels || calcData.panelCount || 0;

    // CB5 half panel rows
    const _half = getCB5HalfRows(data, panelType);
    const halfRowCount = _half.top + _half.bottom;
    const hasCB5HalfRow = halfRowCount > 0;
    const _halfCols = getHalfCols(data, panelType);
    const _liveKinds = countCB5LivePanels(pw, ph, _half, data.deletedPanels, null, _halfCols);
    const halfPanelCount = _liveKinds.half;
    // Half-column (V4ST-V) and quarter (V4ST-Q) panels
    const extraParts = gridExtraParts(panelType, _liveKinds);
    const fullPanelCount = activePanels - halfPanelCount - extraParts.reduce((n, x) => n + x.count, 0);

    // Track panels by type
    const panelDisplayName = `${panel.brand} ${panel.name}`;
    if(!panelsByType[panelDisplayName]) {
      panelsByType[panelDisplayName] = 0;
    }
    panelsByType[panelDisplayName] += fullPanelCount;

    // Add half panel row to panel count
    if(hasCB5HalfRow) {
      const halfPanel = allPanels[halfPanelTypeOf(panelType)];
      if(halfPanel) {
        const halfDisplayName = `${halfPanel.brand} ${halfPanel.name}`;
        if(!panelsByType[halfDisplayName]) panelsByType[halfDisplayName] = 0;
        panelsByType[halfDisplayName] += halfPanelCount;
      }
    }
    extraParts.forEach(x => {
      const name = `${x.panel.brand} ${x.panel.name}`;
      panelsByType[name] = (panelsByType[name] || 0) + x.count;
    });

    // Pixels - use stored value or calculate. activePanels already counts the half-panel row,
    // so the fallback splits it back out rather than charging half panels a full panel's
    // pixels and then adding the row a second time.
    totalPixels += calcData.totalPixels
      || (fullPanelCount * panel.res_x * panel.res_y)
         + (halfPanelCount ? halfPanelCount * ((allPanels[halfPanelTypeOf(panelType)] || {}).res_x || 0) * ((allPanels[halfPanelTypeOf(panelType)] || {}).res_y || 0) : 0)
         + extraParts.reduce((n, x) => n + x.count * x.panel.res_x * x.panel.res_y, 0);

    // Power - use combined toggle state. Same split: the half-panel row is inside
    // activePanels, so it is billed at the half panel's watts once, not at the full
    // panel's watts and then again at the half panel's.
    const powerPerPanel = combinedPowerType === 'max' ? (panel.power_max_w || 0) : (panel.power_avg_w || 0);
    let screenPowerW = fullPanelCount * powerPerPanel;
    if(hasCB5HalfRow) {
      const halfPanel = allPanels[halfPanelTypeOf(panelType)];
      if(halfPanel) {
        screenPowerW += halfPanelCount * (combinedPowerType === 'max' ? (halfPanel.power_max_w || 0) : (halfPanel.power_avg_w || 0));
      }
    }
    extraParts.forEach(x => { screenPowerW += x.count * (combinedPowerType === 'max' ? (x.panel.power_max_w || 0) : (x.panel.power_avg_w || 0)); });
    totalPowerW += screenPowerW;

    // Amps - use per-screen voltage with combined phase toggle
    const voltage = parseInt(data.voltage) || 208;
    const screenAmps = voltage > 0 ? screenPowerW / voltage : 0;
    totalAmpsPerPhase += combinedPhase === 3 ? screenAmps / Math.sqrt(3) : screenAmps;

    // SOCA count already respects any manual Assign SOCA # (see calculatedData.socaCount)
    const screenSocas = calcData.socaCount || 0;
    socaByScreen.push({ id: screenId, name: screen.name || screenId, count: screenSocas });
    totalSocas += screenSocas;

    // Weight - use stored calculated data (panels + structure)
    if('panelWeightOnlyKg' in calcData) {
      // Use stored breakdown: panels + bumpers + plates + ground support + floor frames
      const panelWeightKg = calcData.panelWeightOnlyKg || 0;
      const bumperWeightKg = calcData.bumperWeightKg || 0;
      const platesWeightKg = calcData.platesWeightKg || 0;
      const groundSupportWeightKg = calcData.groundSupportWeightKg || 0;
      const floorFramesWeightKg = (calcData.floorFrames && calcData.floorFrames.totalWeightKg) || 0;
      totalWeight += panelWeightKg + bumperWeightKg + platesWeightKg + groundSupportWeightKg + floorFramesWeightKg;
    } else {
      // Fallback: panel weight only. activePanels includes the half-panel row, so weigh the
      // full panels and the half row separately instead of weighing the row twice.
      const screenUseConnectingPlates = (panelType === 'CB5_MKII' || panelType === 'CB5_MKII_HALF') && data.connectionMethod === 'plates';
      totalWeight += fullPanelCount * getPanelWeight(panelType, screenUseConnectingPlates);
      if(hasCB5HalfRow) {
        totalWeight += halfPanelCount * getPanelWeight(halfPanelTypeOf(panelType), screenUseConnectingPlates);
      }
      extraParts.forEach(x => {
        totalWeight += x.count * getPanelWeight(Object.keys(allPanels).find(k => allPanels[k] === x.panel), screenUseConnectingPlates);
      });
    }

    // Data lines - use stored calculated value. dataLinesFinal is the needed count
    // (main + backup when redundancy is on), matching the per-screen specs panel.
    const screenMainDataLines = calcData.dataLines || 0;
    const screenDataLines = calcData.dataLinesFinal
      || (screenMainDataLines * (data.redundancy !== false ? 2 : 1));
    dataLinesByScreen.push({ id: screenId, name: screen.name || screenId, count: screenDataLines });
    totalDataLines += screenDataLines;

    // Dimensions
    totalWidth += pw * (panel.width_m || 0.5);
    if(_halfCols.left + _halfCols.right > 0) {
      totalWidth += (_halfCols.left + _halfCols.right) * ((allPanels[halfColPanelTypeOf(panelType)] || {}).width_m || 0);
    }
    let screenHeight = ph * (panel.height_m || 0.5);
    if(hasCB5HalfRow) {
      const halfPanel = allPanels[halfPanelTypeOf(panelType)];
      if(halfPanel) screenHeight += halfRowCount * (halfPanel.height_m || 0);
    }
    maxHeight = Math.max(maxHeight, screenHeight);
  });

  // Calculate total panels
  const totalPanels = Object.values(panelsByType).reduce((sum, count) => sum + count, 0);

  // 3-phase Total Amps = combined phasor PEAK leg (matches the combined legend + each
  // screen's shared-distro view); 1-phase = summed P/V. Service sizes off the same figure.
  const cbLegs = (combinedPhase === 3) ? computeCombinedLegAmps(selectedScreenIds) : null;
  const displayAmps = (cbLegs && cbLegs.any3phase) ? cbLegs.peakLeg : totalAmpsPerPhase;

  return { panelsByType, totalPanels, totalPixels, totalPowerW, totalWeight, totalWidth, maxHeight,
    totalDataLines, dataLinesByScreen, totalSocas, socaByScreen, displayAmps };
}

// Render combined specifications
function renderCombinedSpecs(selectedScreenIds) {
  const specsContent = document.getElementById('combinedSpecsContent');
  if(!specsContent) return;
  const specsToggles = document.getElementById('combinedSpecsToggles');
  if(specsToggles) specsToggles.style.display = 'flex';

  const { panelsByType, totalPanels, totalPixels, totalPowerW, totalWeight, totalWidth, maxHeight,
    totalDataLines, dataLinesByScreen, totalSocas, socaByScreen, displayAmps } = combinedSpecsTotals(selectedScreenIds);

  const isImperial = displayLengthUnit === 'ft';
  const weightUnit = displayWeightUnit;

  // Format values
  const widthDisplay = isImperial ? (totalWidth * 3.28084).toFixed(2) + ' ft' : totalWidth.toFixed(2) + ' m';
  const heightDisplay = isImperial ? (maxHeight * 3.28084).toFixed(2) + ' ft' : maxHeight.toFixed(2) + ' m';
  const weightDisplay = weightUnit === 'lbs' ? Math.ceil(totalWeight * 2.20462) + ' lbs' : Math.ceil(totalWeight) + ' kg';

  // Helper to shorten panel type names for display
  function shortenPanelName(fullName) {
    // Remove "ROE Visual" prefix, keep brand abbreviation
    let short = fullName.replace('ROE Visual ', 'ROE ');
    // Remove full names, keep model numbers (e.g., "Black Pearl BP2 V2" -> "BP2 V2")
    short = short.replace('Black Pearl ', '');
    short = short.replace('Black Onyx ', '');
    short = short.replace('Black Marble ', '');
    short = short.replace('Carbon ', '');
    short = short.replace(' Half Panel', ' Half');
    return short;
  }

  // Build panels display
  let panelsDisplay = `${totalPanels}`;
  const panelTypes = Object.keys(panelsByType);
  if(panelTypes.length === 1) {
    panelsDisplay += ` (${escapeHtml(shortenPanelName(panelTypes[0]))})`;
  } else if(panelTypes.length > 1) {
    panelsDisplay += '<br>';
    panelTypes.forEach(type => {
      panelsDisplay += `<span style="font-size: 0.85em; color: #ccc; padding-left: 8px;">• ${panelsByType[type]}x ${escapeHtml(shortenPanelName(type))}</span><br>`;
    });
  }

  // Two-column layout with green title above white value (vertically stacked)
  let html = '<div class="combined-specs-grid" style="display: grid; grid-template-columns: auto auto auto auto; justify-content: start; gap: 12px 24px;">';

  // Left column: Total Screens, Total Panels, Total Pixels, Total Weight
  html += '<div style="display: flex; flex-direction: column; gap: 12px;">';
  html += `<div><div style="color: #10b981; font-family: 'Roboto Condensed', sans-serif; font-weight: 700; font-size: 13px;">Total Screens</div><div style="color: #fff; font-size: 13px;">${selectedScreenIds.length}</div></div>`;
  html += `<div><div style="color: #10b981; font-family: 'Roboto Condensed', sans-serif; font-weight: 700; font-size: 13px;">Total Panels</div><div style="color: #fff; font-size: 13px;">${panelsDisplay}</div></div>`;
  html += `<div><div style="color: #10b981; font-family: 'Roboto Condensed', sans-serif; font-weight: 700; font-size: 13px;">Total Pixels</div><div style="color: #fff; font-size: 13px;">${totalPixels.toLocaleString()}</div></div>`;
  html += `<div><div style="color: #10b981; font-family: 'Roboto Condensed', sans-serif; font-weight: 700; font-size: 13px;">Total Weight</div><div style="color: #fff; font-size: 13px;">${weightDisplay}</div></div>`;
  html += '</div>';

  // Second column: Dimensions, Power, Total Amps, Service needed
  html += '<div style="display: flex; flex-direction: column; gap: 12px;">';
  html += `<div><div style="color: #10b981; font-family: 'Roboto Condensed', sans-serif; font-weight: 700; font-size: 13px;">Dimensions</div><div style="color: #fff; font-size: 13px;">${widthDisplay} × ${heightDisplay}</div></div>`;
  const powerLabel = combinedPowerType === 'max' ? 'Power (Max)' : 'Power (Avg)';
  const derateFactor = (document.getElementById('derate') && document.getElementById('derate').value === 'on') ? 0.8 : 1.0;
  const svcLabel = serviceNeededLabel(displayAmps, derateFactor) || '—';
  html += `<div><div style="color: #10b981; font-family: 'Roboto Condensed', sans-serif; font-weight: 700; font-size: 13px;">${powerLabel}</div><div style="color: #fff; font-size: 13px;">${totalPowerW.toLocaleString()} W</div></div>`;
  html += `<div><div style="color: #10b981; font-family: 'Roboto Condensed', sans-serif; font-weight: 700; font-size: 13px;">Total Amps</div><div style="color: #fff; font-size: 13px;">${displayAmps.toFixed(1)} A</div></div>`;
  html += `<div><div style="color: #10b981; font-family: 'Roboto Condensed', sans-serif; font-weight: 700; font-size: 13px;">Service needed</div><div style="color: #fff; font-size: 13px;">${svcLabel}</div></div>`;
  html += '</div>';

  // Third and fourth columns: a rig total with the per-screen split beneath it
  // Screens with none of their own are left out. A screen whose SOCAs or drawn lines run on
  // through others names them (fedKey: the calculatedData list of screens feeding a screen).
  const breakdownHtml = (rows, fedKey) => rows
    .filter(r => r.count > 0)
    .map(r => {
      const feeds = selectedScreenIds
        .filter(id => id !== r.id && ((screens[id] && screens[id].calculatedData || {})[fedKey] || []).includes(r.id))
        .map(id => screens[id].name || id);
      return `<div style="color: #9ca3af; font-size: 12px;">${escapeHtml(String(r.name))}: ${r.count}${feeds.length ? ' → ' + escapeHtml(feeds.join(', ')) : ''}</div>`;
    })
    .join('');
  const totalBlock = (label, total, rows, fedKey) =>
    `<div><div style="color: #10b981; font-family: 'Roboto Condensed', sans-serif; font-weight: 700; font-size: 13px;">${label}</div>` +
    `<div style="color: #fff; font-size: 13px;">${total}</div>${breakdownHtml(rows, fedKey)}</div>`;

  html += '<div style="display: flex; flex-direction: column; gap: 12px;">';
  html += totalBlock('SOCAs needed', totalSocas, socaByScreen, 'socaFedFrom');
  html += '</div>';

  html += '<div style="display: flex; flex-direction: column; gap: 12px;">';
  html += totalBlock('Data Lines', totalDataLines, dataLinesByScreen, 'dataFedFrom');
  html += '</div>';

  html += '</div>';

  specsContent.innerHTML = html;

  // Key specs strip above the Combined tabs (wide desktop): the same totals
  const strip = document.getElementById('combinedKeySpecsStrip');
  if(strip) {
    strip.innerHTML =
      keySpecHtml('Total Panels', totalPanels, `${selectedScreenIds.length} screens`) +
      keySpecHtml('Total Pixels', totalPixels.toLocaleString()) +
      keySpecHtml('Total Amps', `${displayAmps.toFixed(1)} A`) +
      keySpecHtml('Data Lines', totalDataLines) +
      keySpecHtml('Total Weight', weightDisplay);
  }
}

// Render combined gear list - matches PDF export format with categories
function renderCombinedGearList(selectedScreenIds) {
  const gearContent = document.getElementById('combinedGearListContent');
  if(!gearContent) return;

  const allPanels = getAllPanels();

  // Aggregate gear from all selected screens
  const panelsByType = {}; // { 'Brand Name': count }
  let totalCircuits = 0;
  let totalDataLines = 0;
  let totalProcessors = 0;
  let total1wBumpers = 0;
  let total2wBumpers = 0;
  let total4wBumpers = 0;
  // A bumper is a panel-type property — a CB5 bumper doesn't fit an AMT wall — so a project
  // mixing panel types can't order off one merged bumper total. Bucket the counts by the
  // panel they hang, the way the jumper lengths above are bucketed by length.
  const bumpersByPanel = {}; // panelLabel -> { b1w, b2w, b4w }
  const screenPanelLabels = new Set(); // distinct main panel types across the selection
  let totalPlates2way = 0;
  let totalPlates4way = 0;
  let totalShackles = 0;
  let totalCheeseye = 0;
  let totalSocaSplays = 0;
  let totalTrue1Twofers = 0;
  // Jumper lengths are a panel property, so a project mixing panel types has more than
  // one. Bucket by length rather than summing into a single total that could only carry
  // one screen's label.
  const dataJumpersByLen = {};
  const crossJumpersByLen = {};
  const powerJumpersByLen = {};
  let totalCat5Couplers = 0;

  // Ground support
  let totalRearTruss = 0;
  let totalBaseTruss = 0;
  let totalBridgeClamps = 0;
  let totalRearBridgeAdapters = 0;
  let totalSandbags = 0;
  let totalSwivelCheeseboroughs = 0;
  let totalPipes = 0;

  // Floor frames
  let totalFrame1x1 = 0;
  let totalFrame2x1 = 0;
  let totalFrame2x2 = 0;
  let totalFrame3x2 = 0;
  let totalFloorWeightLbs = 0;
  let totalFloorWeightKg = 0;

  // Track panel info for jumpers
  let needsShacklesAndCheeseye = false;
  let hasHangingScreen = false;
  let hasFloorScreen = false;

  selectedScreenIds.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen) return;

    const data = screen.data || {};
    const calculatedData = screen.calculatedData || {};

    // A drawn screen's gear comes straight from buildGearListData(), which reads its panels
    if(isFreeScreen(data)) {
      const g = buildGearListData([screenId]).screens[0];
      if(!g) return;
      g.equipment.panelLines.forEach(l => {
        const label = `${l.brand} ${l.name}`;
        panelsByType[label] = (panelsByType[label] || 0) + l.count;
      });
      if(calculatedData.dataLines) totalDataLines += calculatedData.dataLines;
      if(calculatedData.socaCount) totalSocaSplays += calculatedData.socaCount;
      const main = allPanels[data.freePanels[0].type];
      const mainLabel = `${main.brand} ${main.name}`;
      screenPanelLabels.add(mainLabel);
      const rig = g.rigging;
      total1wBumpers += rig.bumper1w;
      total2wBumpers += rig.bumper2w;
      total4wBumpers += rig.bumper4w;
      if(rig.hasRigging) {
        if(!bumpersByPanel[mainLabel]) bumpersByPanel[mainLabel] = { b1w: 0, b2w: 0, b4w: 0 };
        bumpersByPanel[mainLabel].b1w += rig.bumper1w;
        bumpersByPanel[mainLabel].b2w += rig.bumper2w;
        bumpersByPanel[mainLabel].b4w += rig.bumper4w;
      }
      totalPlates2way += rig.plates2way;
      totalPlates4way += rig.plates4way;
      totalShackles += rig.shackles;
      totalCheeseye += rig.cheeseye;
      if(rig.shackles > 0) needsShacklesAndCheeseye = true;
      // Ground support and floor frames from calculated data, as for grid screens
      if(calculatedData.groundSupport) {
        const gs = calculatedData.groundSupport;
        totalRearTruss += gs.totalRearTruss || 0;
        totalBaseTruss += gs.totalBaseTruss || 0;
        totalBridgeClamps += gs.totalBridgeClamps || 0;
        totalRearBridgeAdapters += gs.totalRearBridgeClampAdapters || 0;
        totalSandbags += gs.totalSandbags || 0;
        totalSwivelCheeseboroughs += gs.totalSwivelCheeseboroughs || 0;
        totalPipes += gs.totalPipes || 0;
      }
      if(calculatedData.floorFrames) {
        const ff = calculatedData.floorFrames;
        totalFrame1x1 += ff.frame_1x1 || 0;
        totalFrame2x1 += ff.frame_2x1 || 0;
        totalFrame2x2 += ff.frame_2x2 || 0;
        totalFrame3x2 += ff.frame_3x2 || 0;
        totalFloorWeightLbs += ff.totalWeightLbs || 0;
        totalFloorWeightKg += ff.totalWeightKg || 0;
      }
      if((data.structureType || 'hanging') === 'hanging') hasHangingScreen = true;
      if(data.structureType === 'floor') hasFloorScreen = true;
      const dc = g.dataCables, pc = g.powerCables;
      if(dc.jumperCount > 0) dataJumpersByLen[dc.dataJumperLen] = (dataJumpersByLen[dc.dataJumperLen] || 0) + dc.jumperCount;
      if(dc.crossJumperCount > 0) crossJumpersByLen[dc.crossJumperLen] = (crossJumpersByLen[dc.crossJumperLen] || 0) + dc.crossJumperCount;
      totalCat5Couplers += dc.cat5CouplerCount;
      if(pc.jumperCount > 0) powerJumpersByLen[pc.powerJumperLen] = (powerJumpersByLen[pc.powerJumperLen] || 0) + pc.jumperCount;
      totalTrue1Twofers += pc.true1Twofer;
      return;
    }

    const pw = data.panelsWide || 0;
    const ph = data.panelsHigh || 0;
    const panelType = data.panelType || 'CB5_MKII';
    const panel = allPanels[panelType];

    if(!panel || pw === 0 || ph === 0) return;

    // Use calcData.activePanels directly (same as PDF export) — already accounts for deletions
    const _half = getCB5HalfRows(data, panelType);
    const activePanels = calculatedData.activePanels || calculatedData.panelCount || 0;
    const _liveKinds = countCB5LivePanels(pw, ph, _half, data.deletedPanels, null, getHalfCols(data, panelType));
    const halfPanelCount = _liveKinds.half;
    // Half-column (V4ST-V) and quarter (V4ST-Q) panels
    const extraParts = gridExtraParts(panelType, _liveKinds);
    const fullPanelCount = activePanels - halfPanelCount - extraParts.reduce((n, x) => n + x.count, 0);

    const panelLabel = `${panel.brand} ${panel.name}`;
    panelsByType[panelLabel] = (panelsByType[panelLabel] || 0) + fullPanelCount;
    if(halfPanelCount > 0) {
      const halfPanel = allPanels[halfPanelTypeOf(panelType)];
      const halfLabel = halfPanel ? `${halfPanel.brand} ${halfPanel.name}` : `${panel.brand} CB5 MKII Half Panel`;
      panelsByType[halfLabel] = (panelsByType[halfLabel] || 0) + halfPanelCount;
    }
    extraParts.forEach(x => {
      const label = `${x.panel.brand} ${x.panel.name}`;
      panelsByType[label] = (panelsByType[label] || 0) + x.count;
    });

    // Use calculated data if available
    if(calculatedData.circuits) totalCircuits += calculatedData.circuits;
    if(calculatedData.dataLines) totalDataLines += calculatedData.dataLines;
    if(calculatedData.processors) totalProcessors += calculatedData.processors;
    if(calculatedData.socaCount) totalSocaSplays += calculatedData.socaCount;

    // Count bumpers from screen's bumper data
    const screenBumpers = data.bumpers || [];
    const useBumpers = data.useBumpers !== false;
    let screenBumper1w = 0;
    let screenBumper2w = 0;
    let screenBumper4w = 0;
    screenBumpers.forEach(b => {
      if(b.type === '1w') { total1wBumpers++; screenBumper1w++; }
      else if(b.type === '2w') { total2wBumpers++; screenBumper2w++; }
      else if(b.type === '4w') { total4wBumpers++; screenBumper4w++; }
    });
    screenPanelLabels.add(panelLabel);
    if(screenBumper1w > 0 || screenBumper2w > 0 || screenBumper4w > 0) {
      if(!bumpersByPanel[panelLabel]) bumpersByPanel[panelLabel] = { b1w: 0, b2w: 0, b4w: 0 };
      bumpersByPanel[panelLabel].b1w += screenBumper1w;
      bumpersByPanel[panelLabel].b2w += screenBumper2w;
      bumpersByPanel[panelLabel].b4w += screenBumper4w;
    }

    // Plates as the screen's Structure layout counts them (its own gear list reads the same)
    totalPlates2way += calculatedData.plates2way || 0;
    totalPlates4way += calculatedData.plates4way || 0;

    // Shackles and Cheeseye
    const needsShackles = ['CB5_MKII', 'CB5_MKII_HALF', 'MC7H', 'INFILED_AMT8_3', 'V4ST', 'V4ST_H', 'V4ST_V', 'V4ST_Q'].includes(panelType) || (panel.custom && panel.needs_shackles);
    const structureType = data.structureType || 'hanging';
    const isHanging = structureType === 'hanging';
    if(isHanging) hasHangingScreen = true;
    if(structureType === 'floor') hasFloorScreen = true;

    if(needsShackles && isHanging && useBumpers) {
      needsShacklesAndCheeseye = true;
      if(panelType === 'INFILED_AMT8_3' || (panel.custom && panel.double_shackles)) {
        totalShackles += screenBumper1w + (screenBumper2w * 2);
        totalCheeseye += screenBumper1w + (screenBumper2w * 2);
      } else {
        totalShackles += screenBumper1w + screenBumper2w;
        totalCheeseye += screenBumper1w + screenBumper2w;
      }
    }

    // Ground support from calculated data
    if(calculatedData.groundSupport) {
      const gs = calculatedData.groundSupport;
      totalRearTruss += gs.totalRearTruss || 0;
      totalBaseTruss += gs.totalBaseTruss || 0;
      totalBridgeClamps += gs.totalBridgeClamps || 0;
      totalRearBridgeAdapters += gs.totalRearBridgeClampAdapters || 0;
      totalSandbags += gs.totalSandbags || 0;
      totalSwivelCheeseboroughs += gs.totalSwivelCheeseboroughs || 0;
      totalPipes += gs.totalPipes || 0;
    }

    // Floor frames from calculated data
    if(calculatedData.floorFrames) {
      const ff = calculatedData.floorFrames;
      totalFrame1x1 += ff.frame_1x1 || 0;
      totalFrame2x1 += ff.frame_2x1 || 0;
      totalFrame2x2 += ff.frame_2x2 || 0;
      totalFrame3x2 += ff.frame_3x2 || 0;
      totalFloorWeightLbs += ff.totalWeightLbs || 0;
      totalFloorWeightKg += ff.totalWeightKg || 0;
    }

    // Data and power jumpers, keyed by this panel's own length
    if(!panel.jumpers_builtin && panel.data_jumper_ft) {
      dataJumpersByLen[panel.data_jumper_ft] = (dataJumpersByLen[panel.data_jumper_ft] || 0) + activePanels;
    }
    if(!panel.jumpers_builtin && panel.power_jumper_ft) {
      powerJumpersByLen[panel.power_jumper_ft] = (powerJumpersByLen[panel.power_jumper_ft] || 0) + activePanels;
    }
    const screenCrossJumpers = calcDataCrossJumpers(data, panel, pw, ph, calculatedData.dataLines || 0);
    if(screenCrossJumpers.crossJumperCount > 0) {
      // A custom panel may not declare a length; '' keeps its count rather than dropping it.
      const cjLen = panel.data_cross_jumper_ft || '';
      crossJumpersByLen[cjLen] = (crossJumpersByLen[cjLen] || 0) + screenCrossJumpers.crossJumperCount;
    }
    totalCat5Couplers += screenCrossJumpers.cat5CouplerCount;

    // True1 Twofers
    totalTrue1Twofers += calcTrue1Twofers(data);
  });

  // Build processor groups for signal cable calculation (same logic as gear tab)
  const processorGroups = {};
  const redundancyOf = dataRedundancyByScreen(selectedScreenIds.filter(id => screens[id] && screens[id].data));
  selectedScreenIds.forEach(sid => {
    const sc = screens[sid];
    if(!sc || !sc.data) return;
    const procType = sc.data.processor || 'Brompton_SX40';
    const cd = sc.calculatedData || {};
    const dl = cd.dataLines || 0;
    if(!processorGroups[procType]) {
      processorGroups[procType] = {
        screens: [], totalMainPorts: 0, totalPixels: 0,
        hasAnyProcessorRedundancy: false, hasAnyIndirectMode: false,
        sizes: new Map()
      };
    }
    processorGroups[procType].screens.push({ screenId: sid, mainPorts: dl, totalPixels: cd.totalPixels || 0 });
    processorGroups[procType].totalMainPorts += dl;
    processorGroups[procType].totalPixels += (cd.totalPixels || 0);
    // Screens with and without redundancy are on separate processors, so they're sized apart
    const sizes = processorGroups[procType].sizes;
    if(!sizes.has(redundancyOf.get(sid))) sizes.set(redundancyOf.get(sid), { screens: 0, pixels: 0, direct: 0, indirect: 0 });
    const size = sizes.get(redundancyOf.get(sid));
    size.screens++;
    size.pixels += (cd.totalPixels || 0);
    if(sc.data.processorRedundancy) processorGroups[procType].hasAnyProcessorRedundancy = true;
    // Track ports per connection mode: a screen running direct plugs into the
    // processor while an indirect one goes through boxes, so one indirect screen
    // must not route the whole group through distribution boxes.
    if(sc.data.mx40ConnectionMode === 'indirect') {
      processorGroups[procType].hasAnyIndirectMode = true;
      size.indirect += dl;
    } else {
      size.direct += dl;
    }
  });

  // Calculate processor counts per group (same source as the gear tab —
  // specs/processor-topology.js)
  // Manual processor/box assignments raise the floor on these counts (explicit wins).
  const portPlan = (typeof buildDataPortPlan === 'function') ? buildDataPortPlan() : null;

  Object.keys(processorGroups).forEach(procType => {
    const group = processorGroups[procType];
    const planned = portPlan && (typeof dataPortGroupTotals === 'function')
      ? dataPortGroupTotals(portPlan, procType) : null;

    // Each connection mode is sized on its own ports. Screens running direct plug
    // into the processor; indirect ones go through distribution boxes. Sizing the
    // whole group on whichever mode appeared first let a single indirect screen
    // route every other screen through boxes.
    const directTopo = resolveProcessorTopology(procType, 'direct');
    const indirectTopo = resolveProcessorTopology(procType, 'indirect');

    const directCounts = countsByRedundancy(directTopo, group.sizes, 'direct');
    const indirectCounts = countsByRedundancy(indirectTopo, group.sizes, 'indirect');

    const counts = {
      processorCount: Math.max(
        directCounts.processorCount + indirectCounts.processorCount,
        planned ? planned.procCount : 0
      ),
      distBoxCount: Math.max(
        directCounts.distBoxCount + indirectCounts.distBoxCount,
        planned ? planned.boxTotal : 0
      ),
      distBoxName: indirectCounts.distBoxName || directCounts.distBoxName
    };
    let processorCount = counts.processorCount;
    if(group.hasAnyProcessorRedundancy && processorCount > 0) processorCount *= 2;
    group.processorCount = processorCount;
    group.distBoxCount = counts.distBoxCount;
    group.distBoxName = counts.distBoxName;
  });

  // Helper to add a gear line only if value > 0
  function addGearLine(label, value) {
    if(value > 0) {
      // If value is a number, format as "count x label" — otherwise keep as "label value" for pre-formatted strings
      if(typeof value === 'number') {
        const cleanLabel = label.replace(/:$/, '').trim(); // Remove trailing colon
        return `<div style="margin-left: 12px; color: #fff;">${value} x ${cleanLabel}</div>`;
      }
      return `<div style="margin-left: 12px;"><span style="color: #fff;">${label}</span> ${value}</div>`;
    }
    return '';
  }

  // Helper to add a section header
  function addGearHeader(title) {
    return `<div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid #383838; margin-bottom: 4px;"><strong style="color: #10b981; font-size: 13px;">${title}</strong></div>`;
  }

  let html = '<div style="line-height: 1.8; font-size: 13px;">';

  let colEquipment = '';
  // Equipment Section
  colEquipment += addGearHeader('Equipment');
  colEquipment += `<div style="margin-left: 12px; color: #fff;">Processor:</div>`;
  Object.keys(processorGroups).forEach(procType => {
    const group = processorGroups[procType];
    if(group.processorCount > 0) {
      const allProcs = getAllProcessors();
      const proc = allProcs[procType];
      const procName = proc ? proc.name : procType;
      colEquipment += `<div style="margin-left: 24px; color: #fff;">${group.processorCount} x ${escapeHtml(procName)}</div>`;
      if(group.distBoxCount > 0 && group.distBoxName) {
        colEquipment += `<div style="margin-left: 24px; color: #fff;">${group.distBoxCount} x ${escapeHtml(group.distBoxName)}</div>`;
      }
    }
  });
  colEquipment += `<div style="margin-left: 12px; color: #fff;">Panels:</div>`;
  for(const [panelLabel, count] of Object.entries(panelsByType)) {
    if(count > 0) {
      colEquipment += `<div style="margin-left: 24px; color: #fff;">${count} x ${escapeHtml(panelLabel)}</div>`;
    }
  }

  let colRigging = '';
  // Rigging Hardware Section
  const hasRiggingHardware = total1wBumpers > 0 || total2wBumpers > 0 || total4wBumpers > 0 ||
                             totalPlates2way > 0 || totalPlates4way > 0 || totalShackles > 0 || totalCheeseye > 0;
  if(hasRiggingHardware) {
    colRigging += addGearHeader('Rigging Hardware');
    // One panel type in the rig -> the flat totals are unambiguous, so leave them alone.
    // More than one -> list each type's bumpers under its own heading, matching how the
    // Equipment column nests the panel counts.
    const _bumperPanels = Object.keys(bumpersByPanel);
    if(screenPanelLabels.size > 1 && _bumperPanels.length > 0) {
      _bumperPanels.forEach(label => {
        const bp = bumpersByPanel[label];
        colRigging += `<div style="margin-left: 12px; color: #fff;">${escapeHtml(label)}:</div>`;
        if(bp.b1w > 0) colRigging += `<div style="margin-left: 24px; color: #fff;">${bp.b1w} x 1W Bumpers</div>`;
        if(bp.b2w > 0) colRigging += `<div style="margin-left: 24px; color: #fff;">${bp.b2w} x 2W Bumpers</div>`;
        if(bp.b4w > 0) colRigging += `<div style="margin-left: 24px; color: #fff;">${bp.b4w} x 4W Bumpers</div>`;
      });
    } else {
      colRigging += addGearLine('1W Bumpers:', total1wBumpers);
      colRigging += addGearLine('2W Bumpers:', total2wBumpers);
      colRigging += addGearLine('4W Bumpers:', total4wBumpers);
    }
    colRigging += addGearLine('4W Connecting Plates:', totalPlates4way);
    colRigging += addGearLine('2W Connecting Plates:', totalPlates2way);
    colRigging += addGearLine('5/8" Shackles:', totalShackles);
    colRigging += addGearLine('Cheeseye:', totalCheeseye);
  }

  let colGround = '';
  // Ground Support Section
  const hasGroundSupport = totalRearTruss > 0 || totalBaseTruss > 0 || totalBridgeClamps > 0 ||
                           totalRearBridgeAdapters > 0 || totalSandbags > 0 || totalSwivelCheeseboroughs > 0 || totalPipes > 0;
  if(hasGroundSupport) {
    colGround += addGearHeader('Ground Support');
    colGround += addGearLine('Rear Truss:', totalRearTruss);
    colGround += addGearLine('Base Truss:', totalBaseTruss);
    colGround += addGearLine('Bridge Clamps:', totalBridgeClamps);
    colGround += addGearLine('Rear Bridge Adapter:', totalRearBridgeAdapters);
    colGround += addGearLine('Sandbags:', totalSandbags);
    colGround += addGearLine('Swivel Cheeseborough:', totalSwivelCheeseboroughs);
    colGround += addGearLine('Pipes:', totalPipes);
  }

  let colFloor = '';
  // Floor Hardware Section
  const hasFloorHardware = totalFrame1x1 > 0 || totalFrame2x1 > 0 || totalFrame2x2 > 0 || totalFrame3x2 > 0;
  if(hasFloorHardware) {
    colFloor += addGearHeader('Floor Hardware');
    colFloor += addGearLine('3×2 Frame:', totalFrame3x2);
    colFloor += addGearLine('2×2 Frame:', totalFrame2x2);
    colFloor += addGearLine('2×1 Frame:', totalFrame2x1);
    colFloor += addGearLine('1×1 Frame:', totalFrame1x1);
  }

  // Aggregate cable lengths across all screens before rendering cable sections
  const combinedSocaByLength = {};
  const combinedDataByLength = {};
  const combinedDistBoxByType = {};

  selectedScreenIds.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen) return;
    const cabling = calculateCabling(screenId);
    if(!cabling) return;

    // Aggregate SOCA cables by length
    (cabling.socaCables || []).forEach(s => {
      combinedSocaByLength[s.roundedFt] = (combinedSocaByLength[s.roundedFt] || 0) + 1;
    });

    // Aggregate ALL data cables by length (primary + backup + knockout)
    (cabling.dataCables || []).forEach(c => {
      combinedDataByLength[c.roundedFt] = (combinedDataByLength[c.roundedFt] || 0) + 1;
    });
    (cabling.knockoutBridgeCables || []).forEach(c => {
      combinedDataByLength[c.roundedFt] = (combinedDataByLength[c.roundedFt] || 0) + 1;
    });

    // Aggregate dist box cables
    (cabling.distBoxCables || []).forEach(c => {
      const key = `${c.type === 'fiber' ? 'Fiber' : 'Cat6A'} ${cableLenLabel(c.roundedFt)}`;
      combinedDistBoxByType[key] = (combinedDistBoxByType[key] || 0) + 1;
    });
  });

  // Dist box trunks come from each screen's own calculateCabling() now that every cabling
  // value is per-screen, so there is nothing left to reconstruct from a combined config.

  const hasCatCables = Object.keys(combinedDataByLength).length > 0;
  const hasDistBox = Object.keys(combinedDistBoxByType).length > 0;
  const hasSocaRuns = Object.keys(combinedSocaByLength).length > 0;

  let colData = '';
  // Data Cables Section
  // Shortest first, matching how the cable length lists elsewhere read.
  const byLenLines = (map, label) => Object.keys(map)
    .sort((a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0))
    .map(len => addGearLine(len ? `${label} ${cableJumperLabel(len)}:` : `${label}:`, map[len]))
    .join('');
  const sumByLen = (map) => Object.values(map).reduce((t, n) => t + n, 0);

  const hasDataCables = sumByLen(dataJumpersByLen) > 0 || sumByLen(crossJumpersByLen) > 0 || totalCat5Couplers > 0 || hasCatCables || hasDistBox;
  if(hasDataCables) {
    colData += addGearHeader('Data Cables');
    colData += byLenLines(dataJumpersByLen, 'Jumpers');
    colData += byLenLines(crossJumpersByLen, 'Cross Jumpers');
    colData += addGearLine('Cat5 Couplers:', totalCat5Couplers);
    if(hasCatCables) {
      for(const [len, count] of Object.entries(combinedDataByLength).sort((a,b) => a[0] - b[0])) {
        colData += `<div style="margin-left: 12px; color: #fff;">${count} x ${cableLenLabel(len)} Cat6</div>`;
      }
    }
    if(hasDistBox) {
      colData += `<div style="margin-top: 10px;"></div>`;
      colData += `<div style="margin-left: 12px; color: #fff;">Processor → Dist Box:</div>`;
      for(const [desc, count] of Object.entries(combinedDistBoxByType)) {
        colData += `<div style="margin-left: 24px; color: #fff;">${count} x ${desc}</div>`;
      }
    }
  }

  let colPower = '';
  // Power Cables Section
  const hasPowerCables = totalSocaSplays > 0 || sumByLen(powerJumpersByLen) > 0 || totalTrue1Twofers > 0 || hasSocaRuns;
  if(hasPowerCables) {
    colPower += addGearHeader('Power Cables');
    colPower += byLenLines(powerJumpersByLen, 'Jumpers');
    colPower += addGearLine('Soca Splays:', totalSocaSplays);
    if(hasSocaRuns) {
      for(const [len, count] of Object.entries(combinedSocaByLength).sort((a,b) => a[0] - b[0])) {
        colPower += `<div style="margin-left: 12px; color: #fff;">${count} x ${cableLenLabel(len)} Soca</div>`;
      }
    }
    colPower += `<div style="margin-top: 10px;"></div>`;
    colPower += addGearLine(`${cableLenLabel(cableKit().true1.true1_25)} True1:`, totalSocaSplays);
    colPower += addGearLine(`${cableLenLabel(cableKit().true1.true1_10)} True1:`, totalSocaSplays);
    colPower += addGearLine(`${cableLenLabel(cableKit().true1.true1_5)} True1:`, totalSocaSplays * 2);
    colPower += addGearLine('True1 Twofer:', totalTrue1Twofers);
  }

  html += gearSectionsHtml(colEquipment, colRigging, colGround, colFloor, colData, colPower);
  html += gearSystemSparesHtml(selectedScreenIds);

  html += '</div>';

  gearContent.innerHTML = html;
  placeLinkCableStart(true);
}

// Gear list section header, shared by the combined gear list and the Cable tab
function gearHeaderHtml(title) {
  return `<div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid #383838; margin-bottom: 4px;"><strong style="color: #10b981; font-size: 13px;">${title}</strong></div>`;
}

// A column is emitted only when its section has content, so a rig with no ground
// support or floor hardware keeps Data and Power on the first row instead of
// wrapping them to a second one.
function gearGridHtml(cols, cls) {
  const filled = cols.map(body => body ? `<div class="gear-col">${body}</div>` : '').join('');
  return filled ? `<div class="gear-grid ${cls}">${filled}</div>` : '';
}

// The gear list's section columns, laid out the same in the combined view and the
// Cable tab. With ground support or floor hardware in play there are four hardware
// sections, so they take the row on their own and the cables drop to a row beneath.
// A rig with neither is only four sections all told, so they share one row.
function gearSectionsHtml(colEquipment, colRigging, colGround, colFloor, colData, colPower) {
  if(colGround || colFloor) {
    return gearGridHtml([colEquipment, colRigging, colGround, colFloor], 'gear-grid-4')
      + gearGridHtml([colData, colPower], 'gear-grid-4');
  }
  return gearGridHtml([colEquipment, colRigging, colData, colPower], 'gear-grid-4');
}

// System (Signal + Utility) and Spares bands for the given screens. Shown in the
// combined view, and in the Cable tab when the project has only one screen.
function gearSystemSparesHtml(screenIds) {
  const allPanels = getAllPanels();
  const hasJumpersBuiltin = screenIds.some(id => {
    const panel = screens[id] && screens[id].data ? allPanels[screens[id].data.panelType || 'CB5_MKII'] : null;
    return !!(panel && panel.jumpers_builtin);
  });

  // === SYSTEM-WIDE SECTION ===

  // The system sections and the spares are all editable, and all come from
  // buildGearListData() so the app and every export share one source of truth. The
  // matching `*Auto` trees supply the placeholder each input falls back to.
  const gearOverrideData = buildGearListData(screenIds);
  const sp = gearOverrideData.spares;
  const spAuto = gearOverrideData.sparesAuto;
  const sig = gearOverrideData.signalCables;
  const sigAuto = gearOverrideData.signalCablesAuto;
  const util = gearOverrideData.utility;
  const utilAuto = gearOverrideData.utilityAuto;
  const spacer = '<div style="margin-top: 8px;"></div>';

  // Rows render even at 0 so a zeroed line can be restored.
  const editRow = (key, auto, label) => {
    const override = getSpareOverride(key);
    const shown = override === undefined ? '' : override;
    return `<div class="spare-row"><input type="number" class="spare-qty-input" min="0" step="1" `
      + `data-spare-key="${escapeHtml(key)}" placeholder="${auto || ''}" value="${shown}" `
      + `aria-label="${escapeHtml(label)} quantity" oninput="updateSpareOverride(this)">`
      + `<span class="spare-row-label">x ${escapeHtml(label)}</span></div>`;
  };
  // On wide desktops only the first of these hints shows
  let hintShown = false;
  const editHint = () => {
    const cls = hintShown ? 'spare-hint spare-hint-repeat' : 'spare-hint';
    hintShown = true;
    return `<div class="${cls}">Leave blank for the auto-calculated quantity</div>`;
  };
  // Each band and what is under it, so the band can fold on wide desktops
  const bandOpen = title => `<div class="gear-section${foldedGearBands.has(title) ? ' collapsed' : ''}">`
    + `<div class="gear-band" onclick="toggleGearBand(this)">${title}</div><div class="gear-section-body">`;
  const bandClose = '</div></div>';

  // Signal Cables + Utility — one row of two columns.
  let colSignal = '';
  if(sig && sigAuto) {
    colSignal += gearHeaderHtml('Signal Cables');
    for(const len of Object.keys(sigAuto.sdiByLength).map(Number).sort((a, b) => b - a)) {
      colSignal += editRow('signal:sdi:' + len, sigAuto.sdiByLength[len], `${cableLenLabel(len)} ${sig.sdiType}`);
    }
    if(sigAuto.serverFiberLine) {
      colSignal += editRow('signal:fiber', sigAuto.serverFiberLine.count, sigAuto.serverFiberLine.label);
    }
    for(const len of Object.keys(sigAuto.hdmi).map(Number).sort((a, b) => b - a)) {
      colSignal += editRow('signal:hdmi:' + len, sigAuto.hdmi[len], `${cableLenLabel(len)} HDMI`);
    }
  }

  let colUtility = '';
  if(util && utilAuto) {
    colUtility += gearHeaderHtml('Utility');
    colUtility += editRow('util:ug10', utilAuto.ug10, `UG ${cableLenLabel(cableKit().ug.ug10)}`);
    colUtility += editRow('util:ug25', utilAuto.ug25, `UG ${cableLenLabel(cableKit().ug.ug25)}`);
    colUtility += editRow('util:ug50', utilAuto.ug50, `UG ${cableLenLabel(cableKit().ug.ug50)}`);
    colUtility += editRow('util:ugTwofers', utilAuto.ugTwofers, 'UG Twofers');
    colUtility += editRow('util:powerBars', utilAuto.powerBars, 'Power Bars');
  }

  // Between Screens — the cables on the white lines that join screens on the power and data
  // layouts, editable per block, with each line's own cable under Detail. It shares a row with
  // System on wide desktops.
  let html = '<div class="gear-section-row">';
  (gearOverrideData.betweenScreens ? gearOverrideData.betweenScreens.blocks : []).forEach((block, i) => {
    if(i === 0) {
      const lengths = cableKit().true1;
      const startLabel = v => v === 'gap' ? 'The gap on the layout' : `At least ${cableLenLabel(lengths['true1_' + v])}`;
      html += bandOpen('Between Screens')
        + '<div class="link-start-row"><label for="linkCableStart">Cable length</label>'
        + '<select id="linkCableStart" onchange="setLinkCableStart(this.value)">'
        + LINK_CABLE_STARTS.map(v => `<option value="${v}"${v === linkCableStart ? ' selected' : ''}>${escapeHtml(startLabel(v))}</option>`).join('')
        + '</select></div>' + editHint();
    }
    const column = (kind, title) => {
      const rows = block.rows.filter(r => r.kind === kind);
      if(!rows.length) return '';
      return gearHeaderHtml(title) + rows.map(r => editRow(r.key, r.auto, r.label)).join('')
        + '<details style="margin-left: 12px; margin-top: 4px;"><summary style="cursor: pointer; color: #fff; font-size: 12px;">Detail</summary>'
        + block[kind].map(jump => `<div style="margin-left: 12px; font-size: 12px; color: #fff;">${escapeHtml(jump.name)}: ${escapeHtml(jump.from)} → ${escapeHtml(jump.to)}, ${cableLabel(jump.feet)} → ${escapeHtml(jump.label)}</div>`).join('')
        + '</details>';
    };
    html += gearGridHtml([column('power', 'Power Cables'), column('data', 'Data Cables')], 'gear-grid-2');
  });
  if(gearOverrideData.betweenScreens && gearOverrideData.betweenScreens.blocks.length) html += bandClose;

  html += bandOpen('System');
  html += editHint();
  html += gearGridHtml([colSignal, colUtility], 'gear-grid-2');
  html += bandClose + '</div>';

  // Spares (panels 10%, cables/rigging 40%) — one row of three columns. Cat6 and Soca
  // list every stocked length, not just the ones this rig runs, so an unused length
  // can still be spared.
  if(sp && spAuto) {
    html += bandOpen('Spares');
    html += editHint();

    let colSpareHardware = gearHeaderHtml('Panels & Hardware');
    for(const name of Object.keys(spAuto.panelsByType)) {
      colSpareHardware += editRow('panel:' + name, spAuto.panelsByType[name], name);
    }
    colSpareHardware += spacer;
    colSpareHardware += editRow('shackles', spAuto.shackles, 'Shackles');
    colSpareHardware += editRow('cheeseyes', spAuto.cheeseyes, 'Cheeseyes');

    let colSpareData = gearHeaderHtml('Data Cables');
    for(const len of Object.keys(spAuto.crossJumpersByLength)) {
      colSpareData += editRow('crossJumpers:' + len, spAuto.crossJumpersByLength[len], `Cross Jumpers ${cableJumperLabel(len)}`);
    }
    if(hasJumpersBuiltin) colSpareData += editRow('cat5Couplers', spAuto.cat5Couplers, 'Cat5 Couplers');
    for(const len of Object.keys(spAuto.cat6ByLength).map(Number).sort((a, b) => a - b)) {
      colSpareData += editRow('cat6:' + len, spAuto.cat6ByLength[len], `${cableLenLabel(len)} Cat6`);
    }

    let colSparePower = gearHeaderHtml('Power Cables');
    colSparePower += editRow('socaSplays', spAuto.socaSplays, 'Soca Splays');
    for(const len of Object.keys(spAuto.socaByLength).map(Number).sort((a, b) => a - b)) {
      colSparePower += editRow('soca:' + len, spAuto.socaByLength[len], `${cableLenLabel(len)} Soca`);
    }
    colSparePower += spacer;
    colSparePower += editRow('true1_50', spAuto.true1_50, `${cableLenLabel(cableKit().true1.true1_50)} True1`);
    colSparePower += editRow('true1_25', spAuto.true1_25, `${cableLenLabel(cableKit().true1.true1_25)} True1`);
    colSparePower += editRow('true1_10', spAuto.true1_10, `${cableLenLabel(cableKit().true1.true1_10)} True1`);
    colSparePower += editRow('true1_5', spAuto.true1_5, `${cableLenLabel(cableKit().true1.true1_5)} True1`);
    colSparePower += editRow('true1Twofer', spAuto.true1Twofer, 'True1 Twofer');

    html += gearGridHtml([colSpareHardware, colSpareData, colSparePower], 'gear-grid-3');
    html += bandClose;
  }

  return html;
}

// The gear list bands folded this session, by title, so a redraw keeps them folded
const foldedGearBands = new Set();

// Click a band's title to fold it — wide desktops only
function toggleGearBand(band) {
  if(!window.matchMedia('(min-width: 1100px)').matches) return;
  const section = band.parentNode;
  const title = band.textContent;
  if(section.classList.toggle('collapsed')) foldedGearBands.add(title);
  else foldedGearBands.delete(title);
}

// Spare quantity edit handler. Stores the override and stops there — the input already
// shows what was typed, so skipping a re-render keeps the caret where the user left it.
// Exports read the override live from buildGearListData(), and the next natural
// renderCombinedGearList() re-reads it too.
function updateSpareOverride(el) {
  if(!el) return;
  const key = el.getAttribute('data-spare-key');
  if(!key) return;
  setSpareOverride(key, el.value.trim());
}

