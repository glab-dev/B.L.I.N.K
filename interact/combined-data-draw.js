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

// The block's ports: those every other line uses, the block's own screens' lines included, so a
// line drawn here never moves them (port key -> screen name), and the ones its drawn lines are on
// (port key -> run)
function combinedDataPortUse(ctx) {
  const block = new Set(combinedSelectedScreens);
  const taken = new Map();
  cachedDataPortPlan().perScreen.forEach((lineMap, sid) => {
    const drawnHere = drawnLineNumbers(sid);
    lineMap.forEach((dest, line) => {
      if(dest.unassigned || dest.continued || !dest.port || dest.groupKey !== ctx.groupKey) return;
      const piece = drawnHere.get(line);
      if(piece && block.has(splitJoinedPanelRef(piece.run.panels[0]).screenId)) return;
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

// ---- Drawing, as on the Complex Data layout (interact/free-data-path.js) ----
// A drag walks the line panel to panel towards the pointer, so a fast one skips nothing; turning
// off a column into the next fills that column the other way, like a snake, jumping holes; it
// stops when the port is full. Moving onto another of the block's screens carries the line on
// there. Panels on another drawn line are left alone.

// Each of the block's screens as cells, for freeDataPathNeighbours / freeDataPathCentre, with what
// one line carries on it
function combinedDrawGeometry() {
  const out = new Map();
  (combinedHitGeometry.combinedDataCanvas || []).forEach(e => {
    if(!combinedSelectedScreens.has(e.screenId)) return;
    const cols = e.geo.effectivePw, rows = e.geo.effectivePh;
    const rects = new Map(), occ = new Map();
    for(let c = 0; c < cols; c++) for(let r = 0; r < rows; r++) {
      const key = `${c},${r}`;
      if(isCombinedPanelDeleted(e.data, key)) continue;
      rects.set(key, { x: c, y: r, w: 1, h: 1 });
      occ.set(key, key);
    }
    out.set(e.screenId, { rects, occ, minX: 0, maxX: cols, minY: 0, maxY: rows,
                          perLine: resolveScreenDataInputs(liveScreenData(e.screenId)).panelsPerDataLine });
  });
  return out;
}

// The end of the line on the picked port, { screenId, key }, or null
function combinedDrawEnd() {
  const run = combinedDrawRun();
  return run && run.panels.length ? splitJoinedPanelRef(run.panels[run.panels.length - 1]) : null;
}

// How full a line is: each panel takes its share of what its own screen fits on a port
function combinedDrawLoad(run, geo) {
  return run ? run.panels.reduce((sum, ref) => {
    const g = geo.get(splitJoinedPanelRef(ref).screenId);
    return sum + (g ? 1 / g.perLine : 0);
  }, 0) : 0;
}

// A panel can join the line: it's live on one of the block's screens, on no drawn line, and the
// port has room for it
function combinedDrawCanAdd(p) {
  const s = combinedDrawStroke, g = s.geo.get(p.screenId);
  return !!g && g.rects.has(p.key) && !s.onRuns.has(joinedPanelRef(p.screenId, p.key)) && s.load + 1 / g.perLine <= 1 + 1e-9;
}

// Puts a panel on the end of the line, starting the line on the picked port when it has none
function combinedDrawAdd(p) {
  const s = combinedDrawStroke, ref = joinedPanelRef(p.screenId, p.key);
  const run = combinedDrawRun();
  if(run && !run.panels.some(r => splitJoinedPanelRef(r).screenId === p.screenId)) {
    const blocked = joinDataBlocker(run.panels.concat(ref));
    if(blocked) {
      s.blocked = blocked;
      return false;
    }
  }
  if(!s.saved) {
    saveState();
    s.saved = true;
  }
  if(run) {
    clearPanelDataNumbers([ref]);
    dataRuns = dataRuns.map(r => r.id === run.id ? Object.assign({}, r, { panels: r.panels.concat(ref) }) : r);
  } else {
    combinedDrawRunId = startDataRun([ref], (combinedDrawPort && combinedDrawPort.port) ? Object.assign({}, combinedDrawPort) : null);
  }
  s.onRuns.add(ref);
  s.touched.add(p.screenId);
  s.load += 1 / s.geo.get(p.screenId).perLine;
  s.added++;
  return true;
}

// From a panel on along its column (dy ±1): each next panel joins the line, jumping holes, until
// the screen's edge, a panel it can't take, or the port is full
function combinedDrawFill(from, dy) {
  const g = combinedDrawStroke.geo.get(from.screenId);
  let cur = from;
  for(;;) {
    const r = g.rects.get(cur.key);
    let next = null;
    for(let y = dy > 0 ? r.y + 1 : r.y - 1; y >= g.minY && y < g.maxY && !next; y += dy) next = g.occ.get(`${r.x},${y}`) || null;
    if(!next) return;
    const p = { screenId: from.screenId, key: next };
    if(!combinedDrawCanAdd(p) || !combinedDrawAdd(p)) return;
    cur = p;
  }
}

// The line steps onto a panel beside its end. Turning off a run down a column into the next
// column fills that column the other way (and the same for rows).
function combinedDrawStepOnto(p) {
  if(!combinedDrawCanAdd(p)) return false;
  const run = combinedDrawRun();
  const tail = run ? run.panels.slice(-2).map(splitJoinedPanelRef) : [];
  if(!combinedDrawAdd(p)) return false;
  if(tail.length === 2 && tail.every(t => t.screenId === p.screenId)) {
    const g = combinedDrawStroke.geo.get(p.screenId);
    const a = freeDataPathCentre(g, tail[0].key), b = freeDataPathCentre(g, tail[1].key), c = freeDataPathCentre(g, p.key);
    const ranDown = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
    const turnedAcross = Math.abs(c.x - b.x) > Math.abs(c.y - b.y);
    if(ranDown && turnedAcross) combinedDrawFill(p, b.y > a.y ? -1 : 1);
  }
  return true;
}

// The pointer reached a panel while drawing: the line walks to it panel by panel, through the
// panels beside its end nearest the pointer. On another screen the line carries on there.
function combinedDrawReach(hit) {
  const s = combinedDrawStroke;
  if(s.onRuns.has(joinedPanelRef(hit.screenId, hit.key))) return;
  for(let guard = 0; guard < 1000 && !s.blocked; guard++) {
    const end = combinedDrawEnd();
    if(!end || end.screenId !== hit.screenId) {
      if(combinedDrawCanAdd(hit)) combinedDrawAdd(hit);
      return;
    }
    const g = s.geo.get(end.screenId);
    if(!g || !g.rects.has(end.key)) return;
    const around = freeDataPathNeighbours(g, end.key);
    if(around.has(hit.key)) {
      combinedDrawStepOnto(hit);
      return;
    }
    const to = freeDataPathCentre(g, hit.key);
    const dist = k => { const c = freeDataPathCentre(g, k); return Math.hypot(c.x - to.x, c.y - to.y); };
    let best = null, bestD = dist(end.key) - 1e-9;
    around.forEach(k => {
      if(!combinedDrawCanAdd({ screenId: end.screenId, key: k })) return;
      const d = dist(k);
      if(d < bestD) { best = k; bestD = d; }
    });
    if(!best || !combinedDrawStepOnto({ screenId: end.screenId, key: best })) return;
    if(s.onRuns.has(joinedPanelRef(hit.screenId, hit.key))) return;
  }
}

// A press on a panel starts a stroke. On a drawn line it picks that line's port, and on the line's
// last panel carries the line on (a click there takes the panel off instead). Elsewhere the picked
// port's line carries on when the panel is beside its end or on another screen, and it has room;
// otherwise the next free port starts a new line.
function startCombinedDrawStroke(clientX, clientY) {
  const p = combinedDrawPanelAt(clientX, clientY, 0);
  combinedDrawHover = p;
  if(!p) return;
  const ref = joinedPanelRef(p.screenId, p.key);
  const geo = combinedDrawGeometry();
  if(!geo.has(p.screenId)) return;
  const runs = activeDataRuns();
  const onRun = runs.find(run => run.panels.includes(ref));
  if(onRun) {
    editCombinedDataRun(onRun.id);
    if(onRun.panels[onRun.panels.length - 1] !== ref) return;
  } else {
    const end = combinedDrawEnd();
    if(end) {
      const g = geo.get(end.screenId);
      const beside = end.screenId !== p.screenId || (g && g.rects.has(end.key) && freeDataPathNeighbours(g, end.key).has(p.key));
      const room = combinedDrawLoad(combinedDrawRun(), geo) + 1 / geo.get(p.screenId).perLine <= 1 + 1e-9;
      if(!beside || !room) {
        const ctx = freeDataPortContext([...combinedSelectedScreens][0]);
        const port = freeDataNextPort(ctx, combinedDataPortUse(ctx));
        if(!port) return;
        combinedDrawPort = port;
        combinedDrawRunId = null;
      }
    }
  }
  combinedDrawStroke = { x: clientX, y: clientY, saved: false, clickPop: !!onRun, start: ref, geo,
                         onRuns: new Set(runs.flatMap(run => run.panels)), load: combinedDrawLoad(combinedDrawRun(), geo), blocked: null, added: 0, touched: new Set() };
  if(!onRun) combinedDrawReach(p);
  combinedDrawChanged(0);
}

// After panels joined the line (`before`: how many had when this step began): the plan and the
// drawing follow, and a refused screen is said once
function combinedDrawChanged(before) {
  const s = combinedDrawStroke;
  if(s.blocked) {
    const blocked = s.blocked;
    endCombinedDrawStroke();
    showAlert(blocked);
    return;
  }
  if(s.added !== before) {
    invalidateJoinedRuns();
    invalidateDataPortPlan();
    vibrate(5);
  }
  scheduleCombinedDrawRedraw();
}

// Follow the drag in steps shorter than a panel, so a fast one doesn't skip a screen
function moveCombinedDrawStroke(clientX, clientY) {
  const from = combinedDrawStroke;
  const geometry = combinedHitGeometry.combinedDataCanvas || [];
  const canvas = document.getElementById('combinedDataCanvas');
  const panelPx = geometry.length ? geometry[0].panelWidth * canvas.getBoundingClientRect().width / canvas.width : 20;
  const steps = Math.max(1, Math.ceil(Math.hypot(clientX - from.x, clientY - from.y) / (panelPx / 5)));
  const x0 = from.x, y0 = from.y;
  const before = from.added;
  for(let i = 1; i <= steps && !from.blocked; i++) {
    const p = combinedDrawPanelAt(x0 + (clientX - x0) * i / steps, y0 + (clientY - y0) * i / steps, 0.2);
    if(!p) continue;
    // Leaving the pressed panel makes it a drag, not a click
    if(joinedPanelRef(p.screenId, p.key) !== from.start) from.clickPop = false;
    combinedDrawReach(p);
  }
  from.x = clientX;
  from.y = clientY;
  combinedDrawHover = combinedDrawPanelAt(clientX, clientY, 0);
  combinedDrawChanged(before);
}

// Pointer up: a click on a line's last panel takes it off; then the ports, cables and gear the
// lines feed are worked out again
function endCombinedDrawStroke() {
  const s = combinedDrawStroke;
  combinedDrawStroke = null;
  if(!s) return;
  if(s.clickPop && !s.added) {
    saveState();
    leaveDataRuns([s.start]);
    s.touched.add(splitJoinedPanelRef(s.start).screenId);
    s.added++;
  }
  // Only the screens the line was drawn on change what they count, as drawing on the Complex Data
  // layout recalculates only its screen
  if(s.added) finishCombinedDataRunEdit([...s.touched]);
  else updateCombinedDataPathRow();
}

function finishCombinedDataRunEdit(screenIds) {
  recalculateCombinedScreens(screenIds || Object.keys(screens)); // ports and boxes are shared by the whole show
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
