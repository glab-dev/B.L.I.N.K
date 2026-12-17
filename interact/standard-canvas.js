// ==================== STANDARD CANVAS INTERACTIVITY ====================
// Panel selection, context menus, circuit/data prompts, suggested limits.
// Depends on globals: currentCanvas, currentPw, currentPh, currentPanelWidth,
// currentPanelHeight, currentRowGeo, deletedPanels, selectedPanels, isDragging, etc.

// Interactive panel selection functions
function getPanelAtPosition(canvas, x, y) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  
  const canvasX = (x - rect.left) * scaleX;
  const canvasY = (y - rect.top) * scaleY;
  
  const col = currentColGeo.colAt(canvasX); // half columns are narrower than full ones
  const row = currentRowGeo.rowAt(canvasY); // CB5 half rows are shorter than full rows
  
  if(col >= 0 && col < currentPw && row >= 0 && row < currentPh) {
    return {col, row, key: `${col},${row}`};
  }
  return null;
}

function getPanelsInRect(x1, y1, x2, y2) {
  const rect = currentCanvas.getBoundingClientRect();
  const scaleX = currentCanvas.width / rect.width;
  const scaleY = currentCanvas.height / rect.height;
  
  const canvasX1 = (Math.min(x1, x2) - rect.left) * scaleX;
  const canvasY1 = (Math.min(y1, y2) - rect.top) * scaleY;
  const canvasX2 = (Math.max(x1, x2) - rect.left) * scaleX;
  const canvasY2 = (Math.max(y1, y2) - rect.top) * scaleY;
  
  // Row under a y position; past the bottom counts as beyond the last row
  const rowIdx = y => {
    if(y < 0) return -1;
    const r = currentRowGeo.rowAt(y);
    return r === -1 ? currentRowGeo.rows : r;
  };
  // Column under an x position, the same way (half columns are narrower)
  const colIdx = x => {
    if(x < 0) return -1;
    const c = currentColGeo.colAt(x);
    return c === -1 ? currentColGeo.cols : c;
  };
  const col1 = Math.max(0, colIdx(canvasX1));
  const row1 = Math.max(0, rowIdx(canvasY1));
  const col2 = Math.min(currentPw - 1, colIdx(canvasX2));
  const row2 = Math.min(currentPh - 1, rowIdx(canvasY2));
  
  const panels = [];
  for(let c = col1; c <= col2; c++) {
    for(let r = row1; r <= row2; r++) {
      panels.push({col: c, row: r, key: `${c},${r}`});
    }
  }
  return panels;
}

// Draw the drag-selection box on top of the freshly rendered layout.
function drawMarqueeRect() {
  if(!marqueeActive || !marqueeMoved || !currentCanvas) return;

  const ctx = currentCanvas.getContext('2d');
  const rect = currentCanvas.getBoundingClientRect();
  const scaleX = currentCanvas.width / rect.width;
  const scaleY = currentCanvas.height / rect.height;

  const x = (Math.min(marqueeX1, marqueeX2) - rect.left) * scaleX;
  const y = (Math.min(marqueeY1, marqueeY2) - rect.top) * scaleY;
  const w = Math.abs(marqueeX2 - marqueeX1) * scaleX;
  const h = Math.abs(marqueeY2 - marqueeY1) * scaleY;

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
// the drag box covers, then redraw the layout with the box on top.
function applyMarqueeSelection(isAdditive) {
  const next = (isAdditive && marqueeBaseSelection) ? new Set(marqueeBaseSelection) : new Set();
  getPanelsInRect(marqueeX1, marqueeY1, marqueeX2, marqueeY2).forEach(p => next.add(p.key));

  selectedPanels.clear();
  next.forEach(key => selectedPanels.add(key));

  // Coalesce redraws — generateLayout() is a full recompute, too heavy per raw move event
  if(marqueeRafId) return;
  marqueeRafId = requestAnimationFrame(function() {
    marqueeRafId = 0;
    generateLayout('standard');
    drawMarqueeRect();
  });
}

function endMarquee() {
  marqueeActive = false;
  marqueeMoved = false;
  marqueeBaseSelection = null;
  if(marqueeRafId) {
    cancelAnimationFrame(marqueeRafId);
    marqueeRafId = 0;
  }
}

function deleteSelectedPanels() {
  if(selectedPanels.size === 0) return;
  
  saveState(); // Save state before making changes
  
  selectedPanels.forEach(key => {
    deletedPanels.add(key);
  });
  selectedPanels.clear();
  
  // Save to current screen data so canvas view can see it
  if(screens[currentScreenId]) {
    screens[currentScreenId].data.deletedPanels = new Set(deletedPanels);
  }
  
  // Regenerate all layouts and recalculate
  calculate();
  
  // Update canvas view to reflect deleted panels
  showCanvasView();
  
  // Re-draw selection highlight if there's a selected screen
  if(selectedCanvasScreenId) {
    drawSelectionHighlight();
  }
}

// `kind` is the layout a reset comes from: Power clears circuits and SOCAs, Data its data
// lines and ports, and Standard (no kind) both and brings deleted panels back
function resetSelectedPanels(kind) {
  if(selectedPanels.size === 0) return;
  const power = kind !== 'data', data = kind !== 'power';

  saveState(); // Save state before making changes

  // Drop the layout's overrides on the selected panels so they revert to auto values
  if(power) leaveCircuitRuns(joinedPanelRefs(currentScreenId, selectedPanels));
  if(data) leaveDataRuns(joinedPanelRefs(currentScreenId, selectedPanels));
  selectedPanels.forEach(key => {
    if(power && data) deletedPanels.delete(key);
    if(power) {
      customCircuitAssignments.delete(key);
      customSocaAssignments.delete(key);
    }
    if(data) {
      customDataLineAssignments.delete(key);
      customDataDestinations.delete(key);
    }
  });
  selectedPanels.clear();

  // Save to current screen data so canvas view can see restored panels
  if(screens[currentScreenId]) {
    screens[currentScreenId].data.deletedPanels = new Set(deletedPanels);
  }

  calculate();
  showCanvasView();
  if(selectedCanvasScreenId) {
    drawSelectionHighlight();
  }
}

// This screen's panels on circuits or data lines joined across screens
function screenJoinedRefs(runs) {
  return runs.flatMap(run => run.panels).filter(ref => splitJoinedPanelRef(ref).screenId === currentScreenId);
}

// Whether the screen has anything a reset from layout `kind` would clear
function screenHasPanelOverrides(kind) {
  const power = kind !== 'data', data = kind !== 'power';
  return (power && data && deletedPanels.size > 0)
    || (power && (customCircuitAssignments.size > 0 || customSocaAssignments.size > 0 || screenJoinedRefs(circuitRuns).length > 0))
    || (data && (customDataLineAssignments.size > 0 || customDataDestinations.size > 0 || screenJoinedRefs(dataRuns).length > 0));
}

async function resetAllModifiedPanels(kind) {
  if(!screenHasPanelOverrides(kind)) return;
  const power = kind !== 'data', data = kind !== 'power';

  const ok = await (kind === 'power'
    ? showConfirm('Reset the power on every panel of this screen? This clears all custom circuits and SOCAs.', 'Reset all power')
    : kind === 'data'
    ? showConfirm('Reset the data on every panel of this screen? This clears all custom data lines and port assignments.', 'Reset all data')
    : showConfirm(
      'Reset every modified panel on this screen back to its original state? ' +
      'This clears all custom circuits, SOCAs, data lines, port assignments, and restores deleted panels.',
      'Reset all panels'
    ));
  if(!ok) return;

  saveState(); // Save state before making changes

  if(power && data) deletedPanels.clear();
  if(power) {
    customCircuitAssignments.clear();
    customSocaAssignments.clear();
    leaveCircuitRuns(screenJoinedRefs(circuitRuns));
  }
  if(data) {
    customDataLineAssignments.clear();
    customDataDestinations.clear();
    leaveDataRuns(screenJoinedRefs(dataRuns));
  }
  selectedPanels.clear();

  // Save to current screen data so canvas view can see restored panels
  if(screens[currentScreenId]) {
    screens[currentScreenId].data.deletedPanels = new Set(deletedPanels);
  }

  calculate();
  showCanvasView();
  if(selectedCanvasScreenId) {
    drawSelectionHighlight();
  }
}

// Toggle mobile Select Mode: blocks page scroll on the canvas so dragging
// paints panel selection instead of scrolling. Tap toggles a single panel.
function toggleSelectMode() {
  selectMode = !selectMode;

  const canvas = document.getElementById('standardCanvas');
  const btn = document.getElementById('selectModeBtn');
  const hint = document.getElementById('standardLayoutHint');

  if(canvas) canvas.classList.toggle('select-mode-active', selectMode);
  if(btn) {
    btn.textContent = selectMode ? 'On' : 'Off';
    btn.classList.toggle('active', selectMode);
  }
  if(hint) hint.textContent = standardLayoutHintText();

  // Leaving Select Mode clears the working selection
  if(!selectMode) {
    selectedPanels.clear();
    generateLayout('standard');
  }

  vibrate(10);
}

let canvasListenersSetup = false;

// Drag-select (marquee) state — client coords, live only while a drag is in progress
let marqueeActive = false;
let marqueeMoved = false;
let marqueeX1 = 0, marqueeY1 = 0, marqueeX2 = 0, marqueeY2 = 0;
let marqueeBaseSelection = null;
let marqueeRafId = 0;
let suppressNextDocumentClick = false;
let lastTouchInteraction = 0; // touch devices fire compatibility mouse events after a tap

function setupStandardCanvasInteractivity() {
  const canvas = document.getElementById('standardCanvas');
  if(!canvas) return;
  
  // Only setup listeners once
  if(canvasListenersSetup) {
    currentCanvas = canvas;
    return;
  }
  
  canvasListenersSetup = true;
  currentCanvas = canvas;
  setupGridLayerInteractivity();

  // Show the Select Mode toggle on touch devices only — desktop drag-select already
  // works with the mouse via mousedown/mousemove rect selection.
  const isTouchDevice = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
  if(isTouchDevice) {
    const selectModeRow = document.getElementById('standardSelectModeRow');
    if(selectModeRow) selectModeRow.style.display = 'flex';
  }

  // Mouse down - start the drag box (selection is not touched until move or release)
  canvas.addEventListener('mousedown', function(e) {
    if(freePainterActive()) return; // The draw editor has the canvas (layouts/free.js)
    if(e.button !== 0) return; // Only left click
    // Ignore the mousedown a touch device synthesizes after a tap — the touch
    // handlers below already dealt with it
    if(Date.now() - lastTouchInteraction < 700) return;

    e.preventDefault(); // suppress native drag/text selection while dragging the box

    isDragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;

    marqueeActive = true;
    marqueeMoved = false;
    marqueeX1 = marqueeX2 = e.clientX;
    marqueeY1 = marqueeY2 = e.clientY;
    marqueeBaseSelection = new Set(selectedPanels);
  });

  // Mouse move - grow the drag box. On document so dragging past the canvas edge keeps working.
  document.addEventListener('mousemove', function(e) {
    if(!isDragging) return;

    marqueeX2 = e.clientX;
    marqueeY2 = e.clientY;

    const dx = Math.abs(e.clientX - dragStartX);
    const dy = Math.abs(e.clientY - dragStartY);

    // Only start the box once dragged past the click threshold
    if(!marqueeMoved && dx <= 4 && dy <= 4) return;

    marqueeMoved = true;
    applyMarqueeSelection(e.ctrlKey || e.metaKey || e.shiftKey);
  });

  // Mouse up - finish the box, or treat a no-drag press as a plain click
  document.addEventListener('mouseup', function(e) {
    if(!isDragging) return;
    isDragging = false;

    if(marqueeMoved) {
      // A drag that ends off-canvas still fires a click on document, which the
      // "clear selection when clicking outside" handler would act on. Swallow it.
      suppressNextDocumentClick = true;
    } else {
      const panel = getPanelAtPosition(canvas, e.clientX, e.clientY);
      if(panel) {
        // Check for modifier keys (Ctrl on Windows/Linux, Cmd on Mac)
        const isMultiSelect = e.ctrlKey || e.metaKey || e.shiftKey;
        const wasSelected = selectedPanels.has(panel.key);

        if(!isMultiSelect) {
          selectedPanels.clear();
        }

        // Toggle selection of clicked panel
        if(wasSelected) {
          selectedPanels.delete(panel.key);
        } else {
          selectedPanels.add(panel.key);
        }
      }
    }

    endMarquee();
    generateLayout('standard'); // final render without the box
  });

  // Capture phase runs before the document-level clear-selection listener in core/init.js
  document.addEventListener('click', function(e) {
    if(!suppressNextDocumentClick) return;
    suppressNextDocumentClick = false;
    e.stopPropagation();
  }, true);

  // Right click - context menu
  canvas.addEventListener('contextmenu', function(e) {
    e.preventDefault();

    const panel = getPanelAtPosition(canvas, e.clientX, e.clientY);
    if(!panel) return;

    // If clicked panel is not selected, select only it
    if(!selectedPanels.has(panel.key)) {
      selectedPanels.clear();
      selectedPanels.add(panel.key);
      generateLayout('standard');
    }

    // Show context menu
    showContextMenu(e.clientX, e.clientY);
  });

  // Touch support for panel selection
  // Behavior: 1 tap = select panel, 2nd tap on selected = menu, drag = multi-select
  let touchSelectStart = null;
  let isTouchSelecting = false;
  let touchStartPanel = null;
  let touchEndX = 0;
  let touchEndY = 0;

  canvas.addEventListener('touchstart', function(e) {
    lastTouchInteraction = Date.now();
    if(freePainterActive()) return; // The draw editor has the canvas (layouts/free.js)
    if(e.touches.length !== 1) return;

    const touch = e.touches[0];
    touchSelectStart = { x: touch.clientX, y: touch.clientY };
    touchEndX = touch.clientX;
    touchEndY = touch.clientY;
    isTouchSelecting = false;

    const panel = getPanelAtPosition(canvas, touch.clientX, touch.clientY);
    touchStartPanel = panel;
  }, {passive: true});

  canvas.addEventListener('touchmove', function(e) {
    if(!touchSelectStart) return;
    if(e.touches.length !== 1) return;

    const touch = e.touches[0];
    touchEndX = touch.clientX;
    touchEndY = touch.clientY;
    const dx = Math.abs(touch.clientX - touchSelectStart.x);
    const dy = Math.abs(touch.clientY - touchSelectStart.y);

    // Start the drag box after moving enough. Only drag-select in Select Mode —
    // otherwise let the move fall through so the page scrolls normally.
    if(selectMode && (dx > 10 || dy > 10)) {
      if(!isTouchSelecting) {
        // First move - start a fresh box from where the finger went down
        isTouchSelecting = true;
        marqueeActive = true;
        marqueeMoved = true;
        marqueeX1 = touchSelectStart.x;
        marqueeY1 = touchSelectStart.y;
        marqueeBaseSelection = new Set(selectedPanels);
        vibrate(10); // Light haptic feedback
      }

      e.preventDefault();

      marqueeX2 = touch.clientX;
      marqueeY2 = touch.clientY;
      applyMarqueeSelection(false); // no modifier keys on touch — a drag always replaces
    }
  }, {passive: false});

  canvas.addEventListener('touchend', function(e) {
    lastTouchInteraction = Date.now();

    // If dragging across panels, tapping on selected panel shows menu
    if(isTouchSelecting) {
      // Multi-select drag ended - don't show menu automatically
      touchSelectStart = null;
      isTouchSelecting = false;
      touchStartPanel = null;
      endMarquee();
      generateLayout('standard'); // final render without the box
      return;
    }

    // Single tap behavior. Only Select Mode touches the selection — with it off the
    // tap belongs to the canvas so the layout can be panned freely.
    if(touchStartPanel && selectMode) {
      // A long-press already handled this touch (opened the context menu) — don't toggle.
      if(longPressTriggered) {
        touchSelectStart = null;
        isTouchSelecting = false;
        touchStartPanel = null;
        return;
      }
      // Select Mode: tap an unselected panel to add it (keeping the rest of the
      // selection); tap an already-selected panel to reveal the options menu.
      if(selectedPanels.has(touchStartPanel.key)) {
        vibrate(30);
        showContextMenu(touchEndX, touchEndY);
      } else {
        selectedPanels.add(touchStartPanel.key);
        vibrate(10);
        generateLayout('standard');
      }
    }

    touchSelectStart = null;
    isTouchSelecting = false;
    touchStartPanel = null;
  });

  canvas.addEventListener('touchcancel', function(e) {
    const wasSelecting = isTouchSelecting;
    touchSelectStart = null;
    isTouchSelecting = false;
    touchStartPanel = null;
    endMarquee();
    if(wasSelecting) generateLayout('standard'); // final render without the box
  });
}

// ==================== POWER & DATA LAYOUT SELECTION ====================
// A grid screen's Power and Data layouts select panels the way its Standard layout does, into
// the same selection: click, drag a box (Shift/Ctrl/⌘ to add), right-click for that layout's
// options. On touch, with the layout's Select Mode on: tap to add, drag a box, tap a selected
// panel for the options. On Manual data the Data layout draws lines, so there it selects only
// with its Select Mode on. A drawn wall's layouts select on their own (interact/free-select.js).

const GRID_LAYER_KIND = {powerCanvas: 'power', dataCanvas: 'data'};
let gridPowerLayoutView = null;   // the Power canvas as last drawn: {pw, ph, rowGeo, colGeo, offsetX, offsetY}
let gridLayerBox = null;          // drag box in progress: {canvasId, x1, y1, x2, y2, moved, base}
let gridLayerRafId = 0;

function gridLayerView(canvasId) {
  return canvasId === 'powerCanvas' ? gridPowerLayoutView : gridDataLayoutView;
}

// Whether a Power or Data canvas selects panels now: a grid screen's, by mouse unless the Data
// layout is drawing lines, by touch with the layout's Select Mode on
function gridLayerSelecting(canvasId, touch) {
  if(isFreeCurrentScreen() || !gridLayerView(canvasId)) return false;
  if(touch) return freeLayerSelectMode[canvasId];
  return canvasId !== 'dataCanvas' || !freeDataPathDrawing();
}

// A client point on a Power or Data canvas, in the grid's own pixels (a rear view flips it)
function gridLayerPoint(canvasId, clientX, clientY) {
  const v = gridLayerView(canvasId);
  const p = freeLayerCanvasPoint(document.getElementById(canvasId), clientX, clientY);
  const x = p.x - v.offsetX;
  return {x: v.rearView ? v.colGeo.width - x : x, y: p.y - v.offsetY};
}

// Where a panel is drawn on a Power or Data canvas, in canvas pixels
function gridLayerRect(v, key) {
  const [c, r] = key.split(',').map(Number);
  const x = v.rearView ? v.colGeo.width - v.colGeo.x(c + 1) : v.colGeo.x(c);
  return {x: x + v.offsetX, y: v.rowGeo.y(r) + v.offsetY, w: v.colGeo.w(c), h: v.rowGeo.h(r)};
}

function gridLayerPanelAt(canvasId, clientX, clientY) {
  const v = gridLayerView(canvasId);
  const p = gridLayerPoint(canvasId, clientX, clientY);
  const c = v.colGeo.colAt(p.x), r = v.rowGeo.rowAt(p.y);
  if(c < 0 || r < 0 || c >= v.pw || r >= v.ph || deletedPanels.has(`${c},${r}`)) return null;
  return `${c},${r}`;
}

// The live panels the drag box covers
function gridLayerPanelsInBox(b) {
  const v = gridLayerView(b.canvasId);
  const p1 = gridLayerPoint(b.canvasId, b.x1, b.y1), p2 = gridLayerPoint(b.canvasId, b.x2, b.y2);
  // Past the far edge counts as beyond the last column or row
  const colIdx = x => { if(x < 0) return -1; const c = v.colGeo.colAt(x); return c === -1 ? v.pw : c; };
  const rowIdx = y => { if(y < 0) return -1; const r = v.rowGeo.rowAt(y); return r === -1 ? v.ph : r; };
  const c1 = Math.max(0, colIdx(Math.min(p1.x, p2.x))), c2 = Math.min(v.pw - 1, colIdx(Math.max(p1.x, p2.x)));
  const r1 = Math.max(0, rowIdx(Math.min(p1.y, p2.y))), r2 = Math.min(v.ph - 1, rowIdx(Math.max(p1.y, p2.y)));
  const keys = [];
  for(let c = c1; c <= c2; c++) for(let r = r1; r <= r2; r++) {
    if(!deletedPanels.has(`${c},${r}`)) keys.push(`${c},${r}`);
  }
  return keys;
}

// Draws the layout again on the next frame, at most once a frame while a box is dragged
function gridLayerRedraw(canvasId) {
  if(gridLayerRafId) return;
  gridLayerRafId = requestAnimationFrame(() => {
    gridLayerRafId = 0;
    generateLayout(GRID_LAYER_KIND[canvasId]);
  });
}

// Replace (or, with a modifier held, extend) the selection with every panel the box covers
function applyGridLayerBox(additive) {
  const b = gridLayerBox;
  selectedPanels.clear();
  if(additive) b.base.forEach(k => selectedPanels.add(k));
  gridLayerPanelsInBox(b).forEach(k => selectedPanels.add(k));
  gridLayerRedraw(b.canvasId);
}

// The selected panels' outline and the drag box, drawn by the Power and Data renderers
function drawGridLayerSelection(ctx, canvasId) {
  const v = gridLayerView(canvasId);
  if(!v) return;
  ctx.save();
  ctx.strokeStyle = '#00FF00';
  ctx.lineWidth = 4;
  selectedPanels.forEach(key => {
    const [c, r] = key.split(',').map(Number);
    if(c >= v.pw || r >= v.ph || deletedPanels.has(key)) return;
    const {x, y, w, h} = gridLayerRect(v, key);
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
  });
  const b = gridLayerBox;
  if(b && b.canvasId === canvasId && b.moved) {
    const p1 = freeLayerCanvasPoint(ctx.canvas, b.x1, b.y1), p2 = freeLayerCanvasPoint(ctx.canvas, b.x2, b.y2);
    const x = Math.min(p1.x, p2.x), y = Math.min(p1.y, p2.y);
    const w = Math.abs(p2.x - p1.x), h = Math.abs(p2.y - p1.y);
    ctx.fillStyle = 'rgba(0, 255, 0, 0.12)';
    ctx.fillRect(x, y, w, h);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(x, y, w, h);
  }
  ctx.restore();
}

// Listeners on the Power and Data canvases, attached once with the Standard layout's
function setupGridLayerInteractivity() {
  Object.keys(GRID_LAYER_KIND).forEach(canvasId => {
    const canvas = document.getElementById(canvasId);
    if(!canvas) return;
    const kind = GRID_LAYER_KIND[canvasId];
    let touchStart = null;

    canvas.addEventListener('mousedown', function(e) {
      if(e.button !== 0 || !gridLayerSelecting(canvasId, false)) return;
      // Ignore the mousedown a touch device synthesizes after a tap
      if(Date.now() - lastTouchInteraction < 700) return;
      e.preventDefault();
      gridLayerBox = {canvasId, x1: e.clientX, y1: e.clientY, x2: e.clientX, y2: e.clientY, moved: false, base: new Set(selectedPanels)};
    });

    // Right-click a panel: select it if it isn't already, then show this layout's options
    canvas.addEventListener('contextmenu', function(e) {
      if(!gridLayerSelecting(canvasId, false)) return;
      e.preventDefault();
      const key = gridLayerPanelAt(canvasId, e.clientX, e.clientY);
      if(!key) return;
      if(!selectedPanels.has(key)) {
        selectedPanels.clear();
        selectedPanels.add(key);
        generateLayout(kind);
      }
      showContextMenu(e.clientX, e.clientY, kind);
    });

    canvas.addEventListener('touchstart', function(e) {
      lastTouchInteraction = Date.now();
      if(!gridLayerSelecting(canvasId, true) || e.touches.length !== 1) { touchStart = null; return; }
      const t = e.touches[0];
      touchStart = {x: t.clientX, y: t.clientY, key: gridLayerPanelAt(canvasId, t.clientX, t.clientY), dragging: false};
    }, {passive: true});

    canvas.addEventListener('touchmove', function(e) {
      if(!touchStart || e.touches.length !== 1) return;
      const t = e.touches[0];
      if(!touchStart.dragging && Math.abs(t.clientX - touchStart.x) <= 10 && Math.abs(t.clientY - touchStart.y) <= 10) return;
      e.preventDefault();
      if(!touchStart.dragging) {
        touchStart.dragging = true;
        gridLayerBox = {canvasId, x1: touchStart.x, y1: touchStart.y, moved: true, base: new Set()};
        vibrate(10);
      }
      gridLayerBox.x2 = t.clientX;
      gridLayerBox.y2 = t.clientY;
      applyGridLayerBox(false); // no modifier keys on touch — a drag always replaces
    }, {passive: false});

    // A tap adds an unselected panel and opens the options on a selected one
    canvas.addEventListener('touchend', function(e) {
      lastTouchInteraction = Date.now();
      const start = touchStart;
      touchStart = null;
      if(!start) return;
      if(start.dragging) {
        gridLayerBox = null;
        generateLayout(kind);
        return;
      }
      if(!start.key) return;
      const t = e.changedTouches[0];
      if(selectedPanels.has(start.key)) {
        vibrate(30);
        showContextMenu(t.clientX, t.clientY, kind);
      } else {
        selectedPanels.add(start.key);
        vibrate(10);
        generateLayout(kind);
      }
    });

    canvas.addEventListener('touchcancel', function() {
      const start = touchStart;
      touchStart = null;
      if(start && start.dragging) {
        gridLayerBox = null;
        generateLayout(kind);
      }
    });
  });

  // On document so dragging past the canvas edge keeps working
  document.addEventListener('mousemove', function(e) {
    const b = gridLayerBox;
    if(!b) return;
    b.x2 = e.clientX;
    b.y2 = e.clientY;
    if(!b.moved && Math.abs(b.x2 - b.x1) <= 4 && Math.abs(b.y2 - b.y1) <= 4) return;
    b.moved = true;
    applyGridLayerBox(e.ctrlKey || e.metaKey || e.shiftKey);
  });

  // Finish the box, or treat a press without a drag as a click on a panel
  document.addEventListener('mouseup', function(e) {
    const b = gridLayerBox;
    if(!b) return;
    gridLayerBox = null;
    if(b.moved) {
      // A box that ends off the canvas still fires a click that would clear the selection
      suppressNextDocumentClick = true;
    } else {
      const key = gridLayerPanelAt(b.canvasId, e.clientX, e.clientY);
      if(key) {
        const wasSelected = selectedPanels.has(key);
        if(!(e.ctrlKey || e.metaKey || e.shiftKey)) selectedPanels.clear();
        if(wasSelected) selectedPanels.delete(key);
        else selectedPanels.add(key);
      }
    }
    generateLayout(GRID_LAYER_KIND[b.canvasId]);
  });
}

// The panel options menu. `kind` is the layout it opened from: the Power layout offers the
// power options, the Data layout the data ones, and the Standard layout (no kind) all of them
// plus Delete. Reset clears only what the layout shows.
function showContextMenu(x, y, kind) {
  const showPower = kind !== 'data';
  const showData = kind !== 'power';
  const showDelete = showPower && showData;
  // Remove existing menu if any
  const existingMenu = document.getElementById('panelContextMenu');
  if(existingMenu) existingMenu.remove();
  
  // Create context menu
  const menu = document.createElement('div');
  menu.id = 'panelContextMenu';
  menu.style.position = 'fixed';
  menu.style.left = x + 'px';
  menu.style.top = y + 'px';
  menu.style.background = '#242424';
  menu.style.border = '1px solid #555';
  menu.style.borderRadius = '4px';
  menu.style.padding = '4px 0';
  menu.style.zIndex = '10000';
  menu.style.minWidth = '200px';
  menu.style.boxShadow = '0 2px 8px rgba(0,0,0,0.5)';
  
  // Assign Circuit option
  const assignCircuitOption = document.createElement('div');
  assignCircuitOption.textContent = `Assign Circuit # to ${selectedPanels.size} panel(s)`;
  assignCircuitOption.style.padding = '8px 12px';
  assignCircuitOption.style.cursor = 'pointer';
  assignCircuitOption.style.color = '#e0e0e0';
  assignCircuitOption.style.fontSize = '13px';
  assignCircuitOption.style.borderBottom = '1px solid #383838';
  assignCircuitOption.addEventListener('mouseover', function() {
    assignCircuitOption.style.background = '#0a66c2';
  });
  assignCircuitOption.addEventListener('mouseout', function() {
    assignCircuitOption.style.background = 'transparent';
  });
  assignCircuitOption.addEventListener('click', function() {
    menu.remove();
    showCircuitNumberPrompt();
  });
  
  // Assign SOCA option — only when selection spans 2+ columns OR 2+ rows
  const _socaCols = new Set(), _socaRows = new Set();
  selectedPanels.forEach(key => {
    const [c, r] = key.split(',').map(Number);
    _socaCols.add(c); _socaRows.add(r);
  });
  const _showAssignSoca = (_socaCols.size > 1 && _socaRows.size > 1);
  let assignSocaOption = null;
  if (_showAssignSoca) {
    assignSocaOption = document.createElement('div');
    assignSocaOption.textContent = `Assign SOCA # to ${selectedPanels.size} panel(s)`;
    assignSocaOption.style.padding = '8px 12px';
    assignSocaOption.style.cursor = 'pointer';
    assignSocaOption.style.color = '#e0e0e0';
    assignSocaOption.style.fontSize = '13px';
    assignSocaOption.style.borderBottom = '1px solid #383838';
    assignSocaOption.addEventListener('mouseover', function() {
      assignSocaOption.style.background = '#0a66c2';
    });
    assignSocaOption.addEventListener('mouseout', function() {
      assignSocaOption.style.background = 'transparent';
    });
    assignSocaOption.addEventListener('click', function() {
      menu.remove();
      showAssignSocaPrompt();
    });
  }

  // Assign Data Line option
  const assignDataLineOption = document.createElement('div');
  assignDataLineOption.textContent = `Assign Data Port to ${selectedPanels.size} panel(s)`;
  assignDataLineOption.style.padding = '8px 12px';
  assignDataLineOption.style.cursor = 'pointer';
  assignDataLineOption.style.color = '#e0e0e0';
  assignDataLineOption.style.fontSize = '13px';
  assignDataLineOption.style.borderBottom = '1px solid #383838';
  assignDataLineOption.addEventListener('mouseover', function() {
    assignDataLineOption.style.background = '#0a66c2';
  });
  assignDataLineOption.addEventListener('mouseout', function() {
    assignDataLineOption.style.background = 'transparent';
  });
  assignDataLineOption.addEventListener('click', function() {
    menu.remove();
    showDataLineNumberPrompt();
  });

  // Change a whole data line — offered when the one panel right-clicked is where a line
  // starts. Selects every panel on the line and opens Assign Data Port showing where the
  // line goes now.
  const startedLine = (selectedPanels.size === 1 && typeof dataLineStartingAt === 'function')
    ? dataLineStartingAt(currentScreenId, [...selectedPanels][0]) : null;
  let changeLineOption = null;
  if (startedLine) {
    changeLineOption = document.createElement('div');
    changeLineOption.textContent = `Change data line ${startedLine.label} (whole line)…`;
    changeLineOption.style.padding = '8px 12px';
    changeLineOption.style.cursor = 'pointer';
    changeLineOption.style.color = '#e0e0e0';
    changeLineOption.style.fontSize = '13px';
    changeLineOption.style.borderBottom = '1px solid #383838';
    changeLineOption.addEventListener('mouseover', function() {
      changeLineOption.style.background = '#0a66c2';
    });
    changeLineOption.addEventListener('mouseout', function() {
      changeLineOption.style.background = 'transparent';
    });
    changeLineOption.addEventListener('click', function() {
      menu.remove();
      selectedPanels.clear();
      startedLine.panels.forEach(k => selectedPanels.add(k));
      showDataLineNumberPrompt(startedLine.current);
    });
  }

  // Reset selected option — only when at least one selected panel is modified
  const _anySelModified = [...selectedPanels].some(k =>
    (showDelete && deletedPanels.has(k))
    || (showPower && (customCircuitAssignments.has(k) || customSocaAssignments.has(k) || circuitRunAt(currentScreenId, k)))
    || (showData && (customDataLineAssignments.has(k) || customDataDestinations.has(k) || dataRunAt(currentScreenId, k))));
  let resetSelectedOption = null;
  if (_anySelModified) {
    resetSelectedOption = document.createElement('div');
    resetSelectedOption.textContent = `Reset ${selectedPanels.size} panel(s) to original`;
    resetSelectedOption.style.padding = '8px 12px';
    resetSelectedOption.style.cursor = 'pointer';
    resetSelectedOption.style.color = '#e0e0e0';
    resetSelectedOption.style.fontSize = '13px';
    resetSelectedOption.style.borderBottom = '1px solid #383838';
    resetSelectedOption.addEventListener('mouseover', function() {
      resetSelectedOption.style.background = '#0a66c2';
    });
    resetSelectedOption.addEventListener('mouseout', function() {
      resetSelectedOption.style.background = 'transparent';
    });
    resetSelectedOption.addEventListener('click', function() {
      menu.remove();
      resetSelectedPanels(kind);
    });
  }

  // Reset all option — only when any override exists on the screen
  const _anyScreenModified = screenHasPanelOverrides(kind);
  let resetAllOption = null;
  if (_anyScreenModified) {
    resetAllOption = document.createElement('div');
    resetAllOption.textContent = 'Reset all modified panels';
    resetAllOption.style.padding = '8px 12px';
    resetAllOption.style.cursor = 'pointer';
    resetAllOption.style.color = '#e0e0e0';
    resetAllOption.style.fontSize = '13px';
    resetAllOption.style.borderBottom = '1px solid #383838';
    resetAllOption.addEventListener('mouseover', function() {
      resetAllOption.style.background = '#0a66c2';
    });
    resetAllOption.addEventListener('mouseout', function() {
      resetAllOption.style.background = 'transparent';
    });
    resetAllOption.addEventListener('click', function() {
      menu.remove();
      resetAllModifiedPanels(kind);
    });
  }

  // Delete option
  const deleteOption = document.createElement('div');
  deleteOption.textContent = `Delete ${selectedPanels.size} panel(s)`;
  deleteOption.style.padding = '8px 12px';
  deleteOption.style.cursor = 'pointer';
  deleteOption.style.color = '#e0e0e0';
  deleteOption.style.fontSize = '13px';
  deleteOption.addEventListener('mouseover', function() {
    deleteOption.style.background = '#0a66c2';
  });
  deleteOption.addEventListener('mouseout', function() {
    deleteOption.style.background = 'transparent';
  });
  deleteOption.addEventListener('click', function() {
    if(freePainterActive()) deleteFreeSelected(); // Drawn by hand (layouts/free.js)
    else deleteSelectedPanels();
    menu.remove();
  });
  
  if (showPower) menu.appendChild(assignCircuitOption);
  if (showPower && assignSocaOption) menu.appendChild(assignSocaOption);
  if (showData) menu.appendChild(assignDataLineOption);
  if (showData && changeLineOption) menu.appendChild(changeLineOption);
  if (resetSelectedOption) menu.appendChild(resetSelectedOption);
  if (resetAllOption) menu.appendChild(resetAllOption);
  if (showDelete) menu.appendChild(deleteOption);
  document.body.appendChild(menu);

  // Keep the whole menu inside the window when the click is near its bottom or right edge
  const menuRect = menu.getBoundingClientRect();
  if(menuRect.bottom > window.innerHeight) menu.style.top = Math.max(0, window.innerHeight - menuRect.height) + 'px';
  if(menuRect.right > window.innerWidth) menu.style.left = Math.max(0, window.innerWidth - menuRect.width) + 'px';

  // Close menu when clicking elsewhere
  setTimeout(() => {
    document.addEventListener('click', function closeMenu(e) {
      if(!menu.contains(e.target)) {
        menu.remove();
        document.removeEventListener('click', closeMenu);
      }
    });
  }, 10);
}

async function showCircuitNumberPrompt() {
  // Capture selected panels before await — the document click handler clears
  // selectedPanels during the async gap when the prompt modal is open
  const panelsToAssign = new Set(selectedPanels);

  const result = await showSocaCircuitPrompt(panelsToAssign.size);
  if(result === null) return; // User cancelled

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

  if(circNum !== null) {
    const ppc = getEffectivePanelsPerCircuit();
    const liveCount = [...panelsToAssign].filter(k => !deletedPanels.has(k)).length;
    if(liveCount > ppc) {
      showAlert(
        `Selection has ${liveCount} panels but the max per circuit is ${ppc}. ` +
        `Reduce the selection or raise panels-per-circuit.`
      );
      return;
    }
  }

  saveState();

  leaveCircuitRuns(joinedPanelRefs(currentScreenId, panelsToAssign));
  panelsToAssign.forEach(key => {
    if(socaNum === null) customSocaAssignments.delete(key);
    else customSocaAssignments.set(key, socaNum);

    if(circNum === null) customCircuitAssignments.delete(key);
    else customCircuitAssignments.set(key, circNum);
  });

  selectedPanels.clear();
  calculate();
}

async function showAssignSocaPrompt() {
  const panelsToAssign = new Set(selectedPanels);
  if(panelsToAssign.size === 0) return;

  const result = await showSocaOnlyPrompt(panelsToAssign.size);
  if(result === null || result === undefined) return;

  const socaNum = parseSocaInput(result);
  if(socaNum === null) {
    showAlert('Please enter a valid SOCA (1-99 or A-Z)');
    return;
  }

  const ppc = getEffectivePanelsPerCircuit();

  // Group selected panels by column
  const byCol = new Map();
  panelsToAssign.forEach(k => {
    if(deletedPanels.has(k)) return;
    const [c, r] = k.split(',').map(Number);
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

  const baseCircuit = (socaNum - 1) * 6 + 1;

  saveState();
  leaveCircuitRuns(joinedPanelRefs(currentScreenId, panelsToAssign));
  plan.circuits.forEach((keys, idx) => {
    keys.forEach(key => {
      customSocaAssignments.set(key, socaNum);
      customCircuitAssignments.set(key, baseCircuit + idx);
    });
  });

  selectedPanels.clear();
  calculate();
}

// seed: optional { proc, box, port } to open the dialog with instead of the first
// selected panel's own assignment (used when changing a whole line).
async function showDataLineNumberPrompt(seed) {
  // Capture selected panels before await — the document click handler clears
  // selectedPanels during the async gap when the prompt modal is open
  const panelsToAssign = new Set(selectedPanels);
  if(panelsToAssign.size === 0) return;

  const data = screens[currentScreenId] && screens[currentScreenId].data;
  const topology = resolveProcessorTopology(
    (data && data.processor) || 'Brompton_SX40',
    (data && data.mx40ConnectionMode) || 'direct'
  );

  // Seed the dialog from whatever the first selected panel already carries.
  const firstKey = panelsToAssign.values().next().value;
  const curDest = customDataDestinations.get(firstKey) || {};
  const current = seed || {
    proc: curDest.proc !== undefined ? curDest.proc : null,
    box: curDest.box !== undefined ? curDest.box : null,
    port: customDataLineAssignments.has(firstKey) ? customDataLineAssignments.get(firstKey) : null
  };

  const result = await showDataPortPrompt(panelsToAssign.size, topology, current,
                                          dataPortHintFor(currentScreenId, topology, current, [...panelsToAssign]));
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

  // Refuse an assignment that would overfill the target unit, naming who holds it.
  const blocked = dataPortAssignmentBlocker(currentScreenId, panelsToAssign, topology, result);
  if(blocked) { showAlert(blocked, 'Loop-back Port'); return; }

  // Taking a port another line holds leaves that line with no port — confirm first
  const panelsByScreen = { [currentScreenId]: [...panelsToAssign] };
  const takeover = dataPortTakeoverWarning(panelsByScreen, result);
  if(takeover && !(await showConfirm(takeover, 'Port Already Assigned'))) return;

  saveState(); // Save state before making changes

  // Only this line changes: everything else on the processor is pinned where it is
  applyDataPortAssignment(panelsByScreen, result);

  selectedPanels.clear();
  calculate();
}

function drawVArrowhead(ctx, x, y, angle, colorHex, sizeOverride, lineWidthOverride){
  const size = sizeOverride || 12;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = lineWidthOverride || 3;
  ctx.beginPath();
  ctx.moveTo(-size, -size/2);
  ctx.lineTo(0, 0);
  ctx.lineTo(-size, size/2);
  ctx.stroke();
  ctx.restore();
}

// Calculate and update the suggested max panels per circuit based on power settings
function updateSuggestedCircuitLimit(){
  const allPanels = getAllPanels();
  const p = allPanels[document.getElementById('panelType').value];
  if(!p || !p.power_max_w) {
    document.getElementById('maxPanelsPerCircuit').placeholder = "Auto";
    return;
  }
  
  const voltage = parseFloat(document.getElementById('voltage').value) || 208;
  const breaker = parseFloat(document.getElementById('breaker').value) || 20;
  // NEC 80% continuous-load derate (toggle in power options); off = full rating.
  const derate = (document.getElementById('derate') && document.getElementById('derate').value === 'on') ? 0.8 : 1.0;
  const powerType = document.getElementById('powerType').value;
  
  const circuitCapacityW = voltage * breaker * derate;
  const perPanelW = powerType === 'max' ? p.power_max_w : (p.power_avg_w || p.power_max_w * 0.5);
  const powerBasedLimit = Math.max(1, Math.floor(circuitCapacityW / perPanelW));
  
  const input = document.getElementById('maxPanelsPerCircuit');
  if(input && !input.value) {
    input.placeholder = powerBasedLimit.toString();
  }
}

function updateSuggestedDataLimit(){
  const allPanels = getAllPanels();
  const allProcessors = getAllProcessors();
  const p=allPanels[document.getElementById('panelType').value];
  const pr=allProcessors[document.getElementById('processor').value];
  if(!p || !p.res_x || !p.res_y){ document.getElementById('maxPanelsPerData').placeholder = "Auto"; return; }

  // Check if CB5 half panel rows are enabled
  const halfRows = getCurrentCB5HalfRows();
  const halfRowCount = halfRows.top + halfRows.bottom;
  const hasCB5HalfRow = halfRowCount > 0;

  // Get panel dimensions
  const pw = parseInt(document.getElementById('panelsWide').value) || 1;
  const ph = parseInt(document.getElementById('panelsHigh').value) || 1;
  const activePanelsCount = countCB5LivePanels(pw, ph, halfRows, deletedPanels).full;

  const pixelsPerPanel = p.res_x*p.res_y;
  const frameRate = parseInt(document.getElementById('frameRate').value) || 60;
  const bitDepth = parseInt(document.getElementById('bitDepth').value) || 8;
  const adjustedCapacity = calculateAdjustedPixelCapacity(pr, frameRate, bitDepth);

  // Calculate suggested panels per data line accounting for mixed panel types
  // Uses the SAME logic as calculate() for consistency
  let capacityBasedLimit;
  if(hasCB5HalfRow) {
    // With half panels, calculate based on actual panel counts (same as calculate() function)
    const halfPanel = allPanels[halfPanelTypeOf(document.getElementById('panelType').value)];
    const halfPanelPixels = halfPanel.res_x * halfPanel.res_y;
    const mainPanelCount = activePanelsCount; // All full panels
    const halfPanelCount = countCB5LivePanels(pw, ph, halfRows, deletedPanels).half; // Live half panels
    const totalMixedPanels = mainPanelCount + halfPanelCount;
    const totalMixedPixels = (mainPanelCount * pixelsPerPanel) + (halfPanelCount * halfPanelPixels);
    const avgPixelsPerPanel = totalMixedPixels / totalMixedPanels;
    capacityBasedLimit = Math.max(1, Math.floor(adjustedCapacity / avgPixelsPerPanel));
  } else {
    capacityBasedLimit = Math.max(1, Math.floor(adjustedCapacity / pixelsPerPanel));
  }

  // Cap at 500 panels per port (Brompton Tessera hardware limit)
  const MAX_PANELS_PER_PORT = 500;
  capacityBasedLimit = Math.min(capacityBasedLimit, MAX_PANELS_PER_PORT);

  // Max panels per data = port capacity based (varies with frame rate + bit depth)
  const suggested = capacityBasedLimit;

  const input = document.getElementById('maxPanelsPerData');
  if(!input.value){ input.placeholder = suggested; }
}

