// ==================== DRAWING DATA LINES (COMBINED) ====================
// Data: Automatic | Manual on the Combined data layout, for the block on show (its screens carry
// data.combinedDataManual). Automatic runs the app's lines; Manual runs only lines drawn by hand,
// as the Complex Data row does: pick a port (and its box, and processor once the first is full),
// then click or drag through panels in cable order, on any of the block's screens. Letting go
// doesn't end the line, so it can carry on at the next screen; picking another port starts the
// next. A panel joins the line in the order it is reached, leaving whatever line it was on, and
// clicking the line's last panel takes it off. The lines are kept in dataRuns (core/joined-runs.js),
// each on the port it was drawn on (run.dest); on Automatic they are kept but not used.
// Depends on: combinedHitGeometry, redrawCombinedCanvas, recalculateCombinedScreens (nav/combined.js),
// freeDataPortContext / freeDataNextPort / freeDataPortKey (interact/free-data-path.js).

let combinedDrawRunId = null;   // the line on the picked port, or null when it has none yet
let combinedDrawPort = null;    // the picked port: { proc, box, port }, box null without boxes
let combinedDrawStroke = null;  // { x, y, saved } while the pointer is down
let combinedDrawHover = null;   // { screenId, key } under the pointer
let combinedDrawFrame = 0;

// Manual on the block on show: every one of its screens is set to it
function combinedDataManualOn() {
  return combinedSelectedScreens.size > 0 && combinedDataToggleState('combinedDataManual') === 'on';
}

function isDrawingCombinedData(canvasId) {
  return canvasId === 'combinedDataCanvas' && combinedDataManualOn();
}

function combinedDrawRun() {
  return dataRuns.find(run => run.id === combinedDrawRunId) || null;
}

function setCombinedDataMode(mode) {
  const manual = mode === 'manual';
  if(combinedDataManualOn() === manual) return;
  saveState();
  combinedSelectedScreens.forEach(id => {
    if(!screens[id]) return;
    if(manual) screens[id].data.combinedDataManual = true;
    else delete screens[id].data.combinedDataManual;
  });
  combinedDrawRunId = null;
  combinedDrawStroke = null;
  combinedDrawHover = null;
  if(manual) clearCombinedSelectionFor('combinedDataCanvas');
  invalidateJoinedRuns();
  invalidateDataPortPlan();
  recalculateCombinedScreens(Object.keys(screens)); // ports and boxes are shared by the whole show
  updateCombinedDataPathRow();
  vibrate(10);
}

// The block's ports: those the show's other screens use (port key -> screen name) and the ones
// its drawn lines are on (port key -> run)
function combinedDataPortUse(ctx) {
  const block = new Set(combinedSelectedScreens);
  const taken = new Map();
  cachedDataPortPlan().perScreen.forEach((lineMap, sid) => {
    if(block.has(sid)) return;
    lineMap.forEach(dest => {
      if(dest.unassigned || dest.continued || !dest.port || dest.groupKey !== ctx.groupKey) return;
      taken.set(freeDataPortKey(dest), screens[sid].name);
    });
  });
  const drawn = new Map();
  activeDataRuns().forEach(run => {
    if(!block.has(splitJoinedPanelRef(run.panels[0]).screenId)) return;
    const info = dataRunInfo(run);
    const d = (run.dest && run.dest.port) ? run.dest : (info && info.current.port ? info.current : null);
    if(d) drawn.set(freeDataPortKey({ proc: d.proc, box: ctx.topology.usesDistBox ? d.box : null, port: d.port }), run);
  });
  return { taken, drawn };
}

// The block's Data row: Automatic | Manual, and in Manual the Processor (once the first is full),
// Box and Port buttons with each port's count, and Clear Line / Clear All
function updateCombinedDataPathRow() {
  const manual = combinedDataManualOn();
  [['combinedDataAutoBtn', !manual], ['combinedDataManualBtn', manual]].forEach(([id, on]) => {
    const btn = document.getElementById(id);
    if(!btn) return;
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const canvas = document.getElementById('combinedDataCanvas');
  if(canvas) canvas.classList.toggle('combined-draw-active', manual);
  document.getElementById('combinedDataLinePicker').style.display = manual ? '' : 'none';
  document.getElementById('combinedDataPathClearGroup').style.display = manual ? '' : 'none';
  const first = [...combinedSelectedScreens][0];
  if(!manual || !first) {
    combinedDrawRunId = null;
    updateCombinedDrawInfo();
    return;
  }

  const ctx = freeDataPortContext(first);
  const use = combinedDataPortUse(ctx);
  const sel = combinedDrawPort;
  const valid = sel && sel.proc >= 1 && !ctx.otherCanvas(sel.proc) && ctx.unit(sel.proc).boxes.includes(sel.box)
    && ctx.unit(sel.proc).ports.includes(sel.port) && !use.taken.has(freeDataPortKey(sel));
  if(!valid) combinedDrawPort = freeDataNextPort(ctx, use);
  const picked = combinedDrawPort;
  const pickedRun = picked ? use.drawn.get(freeDataPortKey(picked)) : null;
  combinedDrawRunId = pickedRun ? pickedRun.id : null;

  // What one line carries: the least of the block's screens
  const limit = Math.min(...[...combinedSelectedScreens].map(id => resolveScreenDataInputs(liveScreenData(id)).panelsPerDataLine));
  const portUsed = d => use.taken.has(freeDataPortKey(d)) || use.drawn.has(freeDataPortKey(d));
  const keys = [...use.taken.keys(), ...use.drawn.keys()];
  let procCount = Math.max(1, picked ? picked.proc : 1, ...keys.map(k => parseInt(k, 10) || 1));
  const procFull = proc => ctx.otherCanvas(proc)
    || ctx.unit(proc).boxes.every(box => ctx.unit(proc).ports.every(port => portUsed({ proc, box, port })));
  while(procCount < 99 && Array.from({ length: procCount }, (_, i) => i + 1).every(procFull)) procCount++;
  const pickedUnit = ctx.unit(picked ? picked.proc : 1);
  const pick = d => { combinedDrawPort = d; updateCombinedDataPathRow(); redrawCombinedCanvas('combinedDataCanvas'); };
  const pickUnit = (proc, box) => {
    const unitPorts = ctx.unit(proc).ports.map(port => ({ proc, box, port }));
    pick(unitPorts.find(d => !portUsed(d)) || unitPorts.find(d => use.drawn.has(freeDataPortKey(d))) || { proc, box, port: null });
  };

  const chips = (containerId, items) => {
    const el = document.getElementById(containerId);
    el.textContent = '';
    items.forEach(it => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'toggle-btn';
      b.textContent = it.text;
      b.title = it.title;
      b.disabled = !!it.disabled;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', it.picked ? 'true' : 'false');
      b.classList.toggle('active', !!it.picked);
      if(it.color && !it.picked) b.style.background = it.color;
      b.addEventListener('click', it.onClick);
      if(it.count === undefined) {
        el.appendChild(b);
        return;
      }
      // A port shows how full its line is under its button
      const wrap = document.createElement('div');
      wrap.className = 'free-data-port';
      const count = document.createElement('span');
      count.className = 'free-data-port-count';
      count.textContent = it.count;
      wrap.append(b, count);
      el.appendChild(wrap);
    });
  };

  document.getElementById('combinedDataProcRow').style.display = procCount > 1 ? '' : 'none';
  chips('combinedDataProcChips', Array.from({ length: procCount }, (_, i) => i + 1).map(proc => ({
    text: `${proc}`, picked: picked && picked.proc === proc,
    title: ctx.otherCanvas(proc) ? `Processor ${proc} takes another canvas` : `Processor ${proc}`,
    disabled: ctx.otherCanvas(proc),
    onClick: () => pickUnit(proc, ctx.unit(proc).boxes[0])
  })));
  document.getElementById('combinedDataBoxRow').style.display = ctx.topology.usesDistBox ? '' : 'none';
  chips('combinedDataBoxChips', ctx.topology.usesDistBox ? pickedUnit.boxes.map(box => ({
    text: formatUnitLabel(box, ctx.topology.boxLabelStyle),
    title: `${shortDistBoxCode(ctx.topology.distBoxName)} ${formatUnitLabel(box, ctx.topology.boxLabelStyle)}`,
    picked: picked && picked.box === box,
    onClick: () => pickUnit(picked ? picked.proc : 1, box)
  })) : []);
  document.getElementById('combinedDataPortLabel').textContent = ctx.topology.usesDistBox ? `${shortDistBoxCode(ctx.topology.distBoxName)} Port` : 'Processor Port';
  chips('combinedDataLineChips', picked ? pickedUnit.ports.map(port => {
    const d = { proc: picked.proc, box: picked.box, port };
    const k = freeDataPortKey(d);
    const run = use.drawn.get(k);
    const n = run ? liveDataRunPanels(run).length : 0;
    return {
      text: `${port}`,
      title: use.taken.has(k) ? `${freeDataPortName(ctx, d)} is used by ${use.taken.get(k)}`
        : run ? `${freeDataPortName(ctx, d)}: ${n} panel(s)` : freeDataPortName(ctx, d),
      disabled: use.taken.has(k),
      picked: picked.port === port,
      color: run ? colorForIndex(port - 1).solid : null,
      count: use.taken.has(k) ? '' : `${n}/${limit}`,
      onClick: () => pick(d)
    };
  }) : []);

  document.getElementById('combinedDataPathClearBtn').disabled = !pickedRun;
  document.getElementById('combinedDataPathClearAllBtn').disabled = use.drawn.size === 0;
  updateCombinedDrawInfo();
}

// Clear Line: the picked port's line comes off
function clearCombinedDataLine() {
  if(combinedDrawRunId) removeCombinedDataRun(combinedDrawRunId);
}

async function clearCombinedDataLines() {
  const block = new Set(combinedSelectedScreens);
  const inBlock = run => run.panels.length && block.has(splitJoinedPanelRef(run.panels[0]).screenId);
  if(!dataRuns.some(inBlock)) return;
  const ok = await showConfirm('Clear every data line drawn on this block?', 'Clear All');
  if(!ok) return;
  saveState();
  dataRuns = dataRuns.filter(run => !inBlock(run));
  combinedDrawRunId = null;
  invalidateJoinedRuns();
  finishCombinedDataRunEdit();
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
  const on = combinedDataManualOn();
  el.style.display = on ? '' : 'none';
  if(!on) return;
  const run = combinedDrawRun();
  const info = run && dataRunInfo(run);
  el.classList.remove('over');
  if(!info) {
    el.textContent = 'Click or drag through the panels in cable order, across any of the block\'s screens.';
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
  if(!combinedDataManualOn() || pdfWhiteBgMode) return;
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
    if(!combinedDataManualOn()) return;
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
    combinedDrawRunId = startDataRun([ref], (combinedDrawPort && combinedDrawPort.port) ? Object.assign({}, combinedDrawPort) : null);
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
  updateCombinedDataPathRow();
}

// Carry on drawing a line (from the right-click menu): pick its port
function editCombinedDataRun(runId) {
  const run = dataRuns.find(r => r.id === runId);
  const info = run && dataRunInfo(run);
  const d = run && run.dest && run.dest.port ? run.dest : (info ? info.current : null);
  if(d && d.port) combinedDrawPort = { proc: d.proc, box: d.box, port: d.port };
  combinedDrawRunId = runId;
  updateCombinedDataPathRow();
  redrawCombinedCanvas('combinedDataCanvas');
}

function removeCombinedDataRun(runId) {
  saveState();
  dataRuns = dataRuns.filter(run => run.id !== runId);
  if(combinedDrawRunId === runId) combinedDrawRunId = null;
  invalidateJoinedRuns();
  finishCombinedDataRunEdit();
}

// Attached once. They only act on Manual.
function setupCombinedDataDraw() {
  const canvas = document.getElementById('combinedDataCanvas');

  canvas.addEventListener('mousedown', e => {
    if(!combinedDataManualOn() || e.button !== 0) return;
    if(Date.now() - combinedLastTouch < 700) return; // the mousedown a touch device makes up after a tap
    e.preventDefault();
    startCombinedDrawStroke(e.clientX, e.clientY);
  });
  document.addEventListener('mousemove', e => {
    if(combinedDrawStroke) moveCombinedDrawStroke(e.clientX, e.clientY);
  });
  document.addEventListener('mouseup', () => { if(combinedDrawStroke) endCombinedDrawStroke(); });
  canvas.addEventListener('mousemove', e => {
    if(!combinedDataManualOn() || combinedDrawStroke) return;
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
    if(!combinedDataManualOn() || e.touches.length !== 1) return;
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
