// ==================== DRAWING DATA LINES (COMBINED) ====================
// Draw Line on the Combined data layout: click or drag through panels in cable order, on any of
// the block's screens, to run one data line through them. Letting go doesn't end the line, so it
// can carry on at the next screen; New Line starts another. A panel joins the line in the order
// it is reached, leaving whatever line it was on, and clicking the line's last panel takes it off.
// The lines are kept in dataRuns (core/joined-runs.js).
// Depends on: combinedHitGeometry, redrawCombinedCanvas, recalculateCombinedScreens (nav/combined.js).

let combinedDataDrawOn = false;
let combinedDrawRunId = null;   // the line being drawn, or null for a new one
let combinedDrawStroke = null;  // { x, y, saved } while the pointer is down
let combinedDrawHover = null;   // { screenId, key } under the pointer
let combinedDrawFrame = 0;

function isDrawingCombinedData(canvasId) {
  return combinedDataDrawOn && canvasId === 'combinedDataCanvas';
}

function combinedDrawRun() {
  return dataRuns.find(run => run.id === combinedDrawRunId) || null;
}

function toggleCombinedDataDraw() {
  setCombinedDataDraw(!combinedDataDrawOn, null);
  vibrate(10);
}

function setCombinedDataDraw(on, runId) {
  combinedDataDrawOn = on;
  combinedDrawRunId = runId;
  combinedDrawStroke = null;
  combinedDrawHover = null;
  const btn = document.getElementById('combinedDataDrawBtn');
  btn.textContent = on ? 'On' : 'Off';
  btn.classList.toggle('active', on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  document.getElementById('combinedDataNewLineGroup').style.display = on ? '' : 'none';
  const canvas = document.getElementById('combinedDataCanvas');
  canvas.classList.toggle('combined-draw-active', on);
  if(on) clearCombinedSelectionFor('combinedDataCanvas');
  updateCombinedDrawInfo();
  redrawCombinedCanvas('combinedDataCanvas');
}

function newCombinedDataLine() {
  combinedDrawRunId = null;
  updateCombinedDrawInfo();
  redrawCombinedCanvas('combinedDataCanvas');
}

// The number a drawn line shows, and where it goes now
function dataRunInfo(run) {
  const path = liveDataRunPanels(run);
  if(!path.length) return null;
  const head = path[0].screenId;
  const entry = [...drawnLineNumbers(head)].find(([, piece]) => piece.run.id === run.id);
  if(!entry) return null;
  const dest = (cachedDataPortPlan().perScreen.get(head) || new Map()).get(entry[0]);
  return { label: dataLineDisplayNumber(head, entry[0]), panels: path.length, path,
           current: { proc: dest ? dest.proc : null, box: dest ? dest.box : null, port: dest ? dest.port : null } };
}

// "Line 3: 18 of 24 panels", in red once it is more than one port carries
function updateCombinedDrawInfo() {
  const el = document.getElementById('combinedDrawInfo');
  el.style.display = combinedDataDrawOn ? '' : 'none';
  if(!combinedDataDrawOn) return;
  const run = combinedDrawRun();
  const info = run && dataRunInfo(run);
  el.classList.remove('over');
  if(!info) {
    el.textContent = 'Click or drag through the panels in cable order, across any screens.';
    return;
  }
  // Each panel takes its share of what its own screen fits on a port
  const limits = new Map();
  info.path.forEach(p => {
    if(!limits.has(p.screenId)) limits.set(p.screenId, resolveScreenDataInputs(liveScreenData(p.screenId)).panelsPerDataLine);
  });
  const load = info.path.reduce((sum, p) => sum + 1 / limits.get(p.screenId), 0);
  const over = load > 1 + 1e-9;
  el.classList.toggle('over', over);
  el.textContent = `Line ${info.label}: ${info.panels} of ${Math.min(...limits.values())} panels` + (over ? '. That\'s more than one port carries.' : '');
}

// Drawn under the pointer, and around the end of the line being drawn. Canvas pixels, on screen only.
function drawCombinedDrawCursor(ctx) {
  if(!combinedDataDrawOn || pdfWhiteBgMode) return;
  const outline = (p, color) => {
    const e = (combinedHitGeometry.combinedDataCanvas || []).find(entry => entry.screenId === p.screenId);
    if(!e) return;
    const [c, r] = p.key.split(',').map(Number);
    const x = e.screenX + (e.data.dataRearView ? e.pw - 1 - c : c) * e.panelWidth, y = e.screenY + e.geo.rowY(r);
    [['#000000', 5], [color, 2.5]].forEach(([stroke, width]) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.strokeRect(x + 2, y + 2, e.panelWidth - 4, e.geo.rowH(r) - 4);
    });
  };
  ctx.save();
  const run = combinedDrawRun();
  const path = run ? liveDataRunPanels(run) : [];
  if(path.length) outline(path[path.length - 1], '#10b981');
  if(combinedDrawHover) outline(combinedDrawHover, '#ffffff');
  ctx.restore();
}

// The panel at a point on the data canvas, or null. inside: how far in from its edges the point
// has to be (0 to 0.5), so a drag past a corner doesn't catch the panel there.
function combinedDrawPanelAt(clientX, clientY, inside) {
  const canvas = document.getElementById('combinedDataCanvas');
  const rect = canvas.getBoundingClientRect();
  const x = (clientX - rect.left) * canvas.width / rect.width, y = (clientY - rect.top) * canvas.height / rect.height;
  for(const e of combinedHitGeometry.combinedDataCanvas || []) {
    const dx = x - e.screenX, dy = y - e.screenY;
    if(dx < 0 || dx >= e.pw * e.panelWidth || dy < 0 || dy >= e.geo.totalH) continue;
    const drawnCol = Math.floor(dx / e.panelWidth), r = e.geo.rowAt(dy);
    const c = e.data.dataRearView ? e.pw - 1 - drawnCol : drawnCol;
    if(r < 0 || isCombinedPanelDeleted(e.data, `${c},${r}`)) continue;
    const fx = dx / e.panelWidth - drawnCol, fy = (dy - e.geo.rowY(r)) / e.geo.rowH(r);
    if(Math.min(fx, 1 - fx, fy, 1 - fy) < inside) return null;
    return { screenId: e.screenId, key: `${c},${r}` };
  }
  return null;
}

function scheduleCombinedDrawRedraw() {
  if(combinedDrawFrame) return;
  combinedDrawFrame = requestAnimationFrame(() => {
    combinedDrawFrame = 0;
    if(!combinedDataDrawOn) return;
    redrawCombinedCanvas('combinedDataCanvas');
    updateCombinedDrawInfo();
  });
}

// Put a panel on the end of the line, or take the last one off when it is clicked
function reachCombinedDrawPanel(p, isClick) {
  const ref = joinedPanelRef(p.screenId, p.key);
  const run = combinedDrawRun();
  const isLast = run && run.panels[run.panels.length - 1] === ref;
  if(run && run.panels.includes(ref) && !(isClick && isLast)) return;

  const blocked = isLast ? null : joinDataBlocker((run ? run.panels : []).concat(ref));
  if(blocked) {
    endCombinedDrawStroke();
    showAlert(blocked);
    return;
  }
  if(!combinedDrawStroke.saved) {
    saveState();
    combinedDrawStroke.saved = true;
  }
  if(isLast) {
    leaveDataRuns([ref]);
  } else if(run) {
    clearPanelDataNumbers([ref]);
    leaveDataRuns([ref]);
    dataRuns = dataRuns.map(r => r.id === run.id ? Object.assign({}, r, { panels: r.panels.concat(ref) }) : r);
  } else {
    combinedDrawRunId = startDataRun([ref], null);
  }
  invalidateJoinedRuns();
  invalidateDataPortPlan();
  scheduleCombinedDrawRedraw();
  vibrate(5);
}

function startCombinedDrawStroke(clientX, clientY) {
  combinedDrawStroke = { x: clientX, y: clientY, saved: false };
  const p = combinedDrawPanelAt(clientX, clientY, 0);
  combinedDrawHover = p;
  if(p) reachCombinedDrawPanel(p, true);
}

// Follow the drag in steps shorter than a panel, so a fast one doesn't skip any
function moveCombinedDrawStroke(clientX, clientY) {
  const from = combinedDrawStroke;
  const geometry = combinedHitGeometry.combinedDataCanvas || [];
  const canvas = document.getElementById('combinedDataCanvas');
  const panelPx = geometry.length ? geometry[0].panelWidth * canvas.getBoundingClientRect().width / canvas.width : 20;
  const steps = Math.max(1, Math.ceil(Math.hypot(clientX - from.x, clientY - from.y) / (panelPx / 5)));
  const x0 = from.x, y0 = from.y;
  for(let i = 1; i <= steps && combinedDrawStroke; i++) {
    const p = combinedDrawPanelAt(x0 + (clientX - x0) * i / steps, y0 + (clientY - y0) * i / steps, 0.2);
    if(p) reachCombinedDrawPanel(p, false);
  }
  if(!combinedDrawStroke) return;
  combinedDrawStroke.x = clientX;
  combinedDrawStroke.y = clientY;
  combinedDrawHover = combinedDrawPanelAt(clientX, clientY, 0);
  scheduleCombinedDrawRedraw();
}

// Pointer up: work out the ports, cables and gear the line feeds
function endCombinedDrawStroke() {
  const stroke = combinedDrawStroke;
  combinedDrawStroke = null;
  if(stroke && stroke.saved) finishCombinedDataRunEdit();
}

function finishCombinedDataRunEdit() {
  recalculateCombinedScreens(Object.keys(screens)); // ports and boxes are shared by the whole show
  updateCombinedDrawInfo();
}

function editCombinedDataRun(runId) {
  setCombinedDataDraw(true, runId);
}

function removeCombinedDataRun(runId) {
  saveState();
  dataRuns = dataRuns.filter(run => run.id !== runId);
  if(combinedDrawRunId === runId) combinedDrawRunId = null;
  invalidateJoinedRuns();
  finishCombinedDataRunEdit();
}

// Attached once. They only act while Draw Line is on.
function setupCombinedDataDraw() {
  const canvas = document.getElementById('combinedDataCanvas');

  canvas.addEventListener('mousedown', e => {
    if(!combinedDataDrawOn || e.button !== 0) return;
    if(Date.now() - combinedLastTouch < 700) return; // the mousedown a touch device makes up after a tap
    e.preventDefault();
    startCombinedDrawStroke(e.clientX, e.clientY);
  });
  document.addEventListener('mousemove', e => {
    if(combinedDrawStroke) moveCombinedDrawStroke(e.clientX, e.clientY);
  });
  document.addEventListener('mouseup', () => { if(combinedDrawStroke) endCombinedDrawStroke(); });
  canvas.addEventListener('mousemove', e => {
    if(!combinedDataDrawOn || combinedDrawStroke) return;
    const p = combinedDrawPanelAt(e.clientX, e.clientY, 0);
    if((p && p.screenId + p.key) === (combinedDrawHover && combinedDrawHover.screenId + combinedDrawHover.key)) return;
    combinedDrawHover = p;
    scheduleCombinedDrawRedraw();
  });
  canvas.addEventListener('mouseleave', () => {
    if(!combinedDrawHover || combinedDrawStroke) return;
    combinedDrawHover = null;
    scheduleCombinedDrawRedraw();
  });

  canvas.addEventListener('touchstart', e => {
    if(!combinedDataDrawOn || e.touches.length !== 1) return;
    e.preventDefault();
    startCombinedDrawStroke(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: false });
  canvas.addEventListener('touchmove', e => {
    if(!combinedDrawStroke || e.touches.length !== 1) return;
    e.preventDefault();
    moveCombinedDrawStroke(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: false });
  ['touchend', 'touchcancel'].forEach(type => canvas.addEventListener(type, () => {
    if(!combinedDrawStroke) return;
    combinedDrawHover = null;
    endCombinedDrawStroke();
  }));
}

setupCombinedDataDraw();
