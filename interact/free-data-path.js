// ==================== FREE-DRAW DATA PATHS ====================
// How a drawn screen's data is distributed, picked on its Data layout: Automatic (the
// grid's automatic lines) or Manual (lines drawn by hand, Tessera-style). Until one is
// picked the layout shows just the wall's outline. In Manual, pick a port (and its box, and
// processor once the first one is full), then drag across the panels: the line steps only
// to a panel beside its end, fills in any panel a fast drag skips, and on turning into the
// next column (or row) fills that column the other way, over holes, to the wall's edge. It
// stops dead at what the port carries, and at a panel on another line. Dragging from the
// end of a line carries it on; starting anywhere else starts the next free port. Clicking a
// line's last panel takes it off again. Select Mode pauses drawing. The lines live on the
// screen (data.freeDataPaths, layouts/free-data.js); each line's port is pinned on its
// panels the way Assign Data Port pins it (customDataDestinations, layouts/data-ports.js).
// A grid screen, built by size or drawn, draws its lines the same way on its own Data layout,
// where they run through Complex's data walk (gridDrawnDataPaths, layouts/data.js); it starts
// on Automatic. In Manual the Data Direction setting has no say, so it greys out.

let freeDataPathPort = null;       // the port being drawn: {proc, box, port}, box null without boxes
let freeDataPathStroke = null;     // the drag being drawn, set by startFreeDataPathStroke
let freeDataPathHover = null;      // the panel under the pointer while drawing
let freeDataPathRaf = 0;
let freeDataPathDirty = false;
let freeDataPathListenersSetup = false;
let gridDataLayoutView = null;     // a grid's Data canvas as last drawn: {pw, ph, rowGeo, colGeo, rearView}

// The screen whose lines can be drawn: the current one, whichever way its wall is built
function freeDataPathScreenData() {
  return screens[currentScreenId] ? screens[currentScreenId].data : null;
}

// The panel key under a point on the Data canvas, or null
function freeDataPathPanelAt(clientX, clientY) {
  if(isFreeCurrentScreen()) return freeLayerPanelAt('dataCanvas', clientX, clientY);
  const v = gridDataLayoutView;
  if(!v) return null;
  const p = freeLayerCanvasPoint(document.getElementById('dataCanvas'), clientX, clientY);
  const c = v.colGeo.colAt(v.rearView ? v.colGeo.width - p.x : p.x);
  const r = v.rowGeo.rowAt(p.y);
  if(c < 0 || c >= v.pw || r < 0 || r >= v.ph || deletedPanels.has(`${c},${r}`)) return null;
  return `${c},${r}`;
}

// Draws the Data layout again on the next frame, at most once a frame however many panels a
// drag reaches. `recalc` when the lines changed: the drawn wall's lines and the port plan
// are worked out again first (the full calculate() waits for the drag to end).
function freeDataPathRedraw(recalc) {
  if(recalc) freeDataPathDirty = true;
  if(freeDataPathRaf) return;
  freeDataPathRaf = requestAnimationFrame(() => {
    freeDataPathRaf = 0;
    if(freeDataPathDirty) {
      freeDataPathDirty = false;
      invalidateDataPortPlan();
      if(isFreeCurrentScreen()) calculateFreeData(screens[currentScreenId].data, getAllPanels());
    }
    generateLayout('data');
  });
}

// Where a grid panel is drawn on its Data canvas, in canvas pixels
function gridDataPathRect(v, key) {
  const [c, r] = key.split(',').map(Number);
  const w = v.colGeo.w(c), h = v.rowGeo.h(r);
  const x = v.rearView ? v.colGeo.width - v.colGeo.x(c + 1) : v.colGeo.x(c);
  return {x, y: v.rowGeo.y(r), w, h};
}

// The outline on the grid panel under the pointer while drawing (layouts/data.js draws it)
function drawGridDataPathHover(ctx) {
  const v = gridDataLayoutView;
  if(!v || !freeDataPathHover || !freeDataPathDrawing()) return;
  const {x, y, w, h} = gridDataPathRect(v, freeDataPathHover);
  ctx.save();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4;
  ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
  ctx.restore();
}

// Clicks and drags on the Data canvas draw lines: Manual data on a drawn screen or grid in
// Draw mode, with Select Mode off
function freeDataPathDrawing() {
  const data = freeDataPathScreenData();
  return !!data && data.freeDataMode === 'manual' && freeDrawMode && !freeLayerSelectMode.dataCanvas;
}

// Drawing blocks native touch scroll on the Data canvas, as Select Mode does
function syncFreeDataPathCanvas() {
  const canvas = document.getElementById('dataCanvas');
  if(canvas) canvas.classList.toggle('select-mode-active', freeDataPathDrawing() || freeLayerSelectMode.dataCanvas);
}

function setFreeDataMode(mode) {
  const data = screens[currentScreenId].data;
  if(data.freeDataMode === mode) return;
  saveState();
  data.freeDataMode = mode;
  calculate();
  vibrate(10);
}

// ---- Ports ----

// The current screen's processor as the data port plan sees it: its plan group, each
// processor's boxes and ports that carry mains (unit(proc): with redundancy on there, the
// backup boxes or ports are left out), and whether a processor takes another canvas's signal
// screenId: the open screen unless given (the Combined data layout asks for one of its block's)
function freeDataPortContext(screenId = currentScreenId) {
  const live = liveScreenData(screenId) || {};
  const procType = live.processor || 'Brompton_SX40';
  // The screen's own connection mode, live, as the port plan groups it (MX40 Pro: Direct
  // uses the processor's ports, Indirect its CVT boxes)
  const indirect = live.mx40ConnectionMode === 'indirect';
  const topology = resolveProcessorTopology(procType, indirect ? 'indirect' : 'direct');
  const groupKey = procType + '|' + (indirect ? 'indirect' : 'direct');
  const plan = cachedDataPortPlan();
  const group = plan.groups.get(groupKey);
  // With several canvases, each processor takes one canvas's signal (layouts/data-ports.js)
  const canvasRule = getCanvasIdsInOrder().length > 1;
  const myCanvas = screenCanvasId(screenId);
  const otherCanvas = proc => canvasRule && !!myCanvas && !!group && group.procCanvas.has(proc) && group.procCanvas.get(proc) !== myCanvas;
  const units = new Map();
  const unit = proc => {
    if(units.has(proc)) return units.get(proc);
    const redundant = isDataProcessorRedundant(plan, screenId, proc);
    const pairedBoxes = redundant && topology.backupMode === 'paired_boxes';
    const pairedPorts = redundant && topology.backupMode === 'paired_ports';
    const u = {
      boxes: topology.usesDistBox
        ? Array.from({length: mainBoxesPerProcessor(topology, redundant)}, (_, i) => pairedBoxes ? i * 2 + 1 : i + 1)
        : [null],
      ports: Array.from({length: mainPortsPerUnit(topology, redundant)}, (_, i) => pairedPorts ? i * 2 + 1 : i + 1)
    };
    units.set(proc, u);
    return u;
  };
  return {topology, groupKey, unit, otherCanvas};
}

function freeDataPortKey(d) {
  return `${d.proc}|${d.box === null ? '-' : d.box}|${d.port}`;
}

// A port's name: "XD A port 3", or "Port 3" on a processor without boxes
function freeDataPortName(ctx, d) {
  const t = ctx.topology;
  const unit = t.usesDistBox ? `${shortDistBoxCode(t.distBoxName)} ${formatUnitLabel(d.box, t.boxLabelStyle)} port` : 'Port';
  return `${unit} ${d.port}`;
}

// The port a drawn line is on: the one pinned on its panels, or for a line drawn before
// ports were picked, wherever the port plan put it
function freeDataPathDest(path, ctx) {
  const pin = customDataDestinations.get(path.panels[0]);
  if(pin && pin.port >= 1) return {proc: pin.proc, box: ctx.topology.usesDistBox ? pin.box : null, port: pin.port};
  const line = screenLineLabels(currentScreenId).panelLine.get(path.panels[0]);
  const dest = line === undefined ? null : (cachedDataPortPlan().perScreen.get(currentScreenId) || new Map()).get(line);
  return dest && dest.port ? {proc: dest.proc, box: dest.box, port: dest.port} : null;
}

// The ports other screens on this processor use (port key -> screen name) and the ports
// this screen's drawn lines are on (port key -> line)
function freeDataPortUse(ctx, paths) {
  const taken = new Map();
  cachedDataPortPlan().perScreen.forEach((lineMap, sid) => {
    if(sid === currentScreenId) return;
    lineMap.forEach(dest => {
      if(dest.unassigned || dest.continued || !dest.port || dest.groupKey !== ctx.groupKey) return;
      taken.set(freeDataPortKey(dest), screens[sid].name);
    });
  });
  const drawn = new Map();
  paths.forEach(path => {
    const d = freeDataPathDest(path, ctx);
    if(d) drawn.set(freeDataPortKey(d), path);
  });
  return {taken, drawn};
}

// The first port nobody uses on a processor this screen's canvas can take, or null
function freeDataNextPort(ctx, use) {
  for(let proc = 1; proc <= 99; proc++) {
    if(ctx.otherCanvas(proc)) continue;
    const u = ctx.unit(proc);
    for(const box of u.boxes) {
      for(const port of u.ports) {
        const d = {proc, box, port};
        if(!use.taken.has(freeDataPortKey(d)) && !use.drawn.has(freeDataPortKey(d))) return d;
      }
    }
  }
  return null;
}

// ---- The Data row ----

// The Data row: Automatic | Manual, and in Manual the Processor (once the first is full),
// Box and Port buttons, Clear Line / Clear All and the warning for a full or overfull line.
// Shown with the Select Mode toggles: a drawn screen in Draw mode.
function updateFreeDataPathRow(on) {
  const row = document.getElementById('freeDataPathRow');
  const warn = document.getElementById('freeDataPathWarning');
  if(row) row.style.display = on ? '' : 'none';
  if(!on) {
    setDataDirectionLocked(false);
    freeDataPathHover = null;
    if(warn) warn.style.display = 'none';
    syncFreeDataPathCanvas();
    return;
  }
  const data = screens[currentScreenId].data;
  // A drawn grid runs Complex's automatic lines until Manual is picked
  const mode = data.freeDataMode || (isFreeScreen(data) ? undefined : 'auto');
  [['auto', 'freeDataAutoBtn'], ['manual', 'freeDataManualBtn']].forEach(([m, id]) => {
    const btn = document.getElementById(id);
    if(!btn) return;
    btn.classList.toggle('active', mode === m);
    btn.setAttribute('aria-checked', mode === m ? 'true' : 'false');
  });
  const manual = mode === 'manual';
  setDataDirectionLocked(manual);
  const picker = document.getElementById('freeDataLinePicker');
  if(picker) picker.style.display = manual ? '' : 'none';
  const clearGroup = document.getElementById('freeDataPathClearGroup');
  if(clearGroup) clearGroup.style.display = manual ? '' : 'none';
  setupFreeDataPathInteractivity();
  syncFreeDataPathCanvas();
  if(!manual) {
    if(warn) warn.style.display = 'none';
    return;
  }

  const paths = data.freeDataPaths || [];
  const ctx = freeDataPortContext();
  const use = freeDataPortUse(ctx, paths);
  const sel = freeDataPathPort;
  const valid = sel && sel.proc >= 1 && !ctx.otherCanvas(sel.proc) && ctx.unit(sel.proc).boxes.includes(sel.box)
    && ctx.unit(sel.proc).ports.includes(sel.port) && !use.taken.has(freeDataPortKey(sel));
  if(!valid) freeDataPathPort = freeDataNextPort(ctx, use) || (use.drawn.size ? freeDataPathDest([...use.drawn.values()][0], ctx) : null);
  const picked = freeDataPathPort;

  // Processors: the ones in use, and one more once every port this screen could use on them is
  // used (a processor taking another canvas's signal has none for it)
  const keys = [...use.taken.keys(), ...use.drawn.keys()];
  let procCount = Math.max(1, picked ? picked.proc : 1, ...keys.map(k => parseInt(k, 10) || 1));
  const portUsed = d => use.taken.has(freeDataPortKey(d)) || use.drawn.has(freeDataPortKey(d));
  const procFull = proc => ctx.otherCanvas(proc)
    || ctx.unit(proc).boxes.every(box => ctx.unit(proc).ports.every(port => portUsed({proc, box, port})));
  while(procCount < 99 && Array.from({length: procCount}, (_, i) => i + 1).every(procFull)) procCount++;
  const pickedUnit = ctx.unit(picked ? picked.proc : 1);

  const chips = (containerId, items) => {
    const el = document.getElementById(containerId);
    if(!el) return;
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
  // Picking a processor or box picks its first free port, else its first drawn one
  const pickUnit = (proc, box) => {
    const unitPorts = ctx.unit(proc).ports.map(port => ({proc, box, port}));
    freeDataPathPort = unitPorts.find(d => !portUsed(d))
      || unitPorts.find(d => use.drawn.has(freeDataPortKey(d)))
      || {proc, box, port: null};
    updateFreeDataPathRow(true);
  };

  const procRow = document.getElementById('freeDataProcRow');
  if(procRow) procRow.style.display = procCount > 1 ? '' : 'none';
  chips('freeDataProcChips', Array.from({length: procCount}, (_, i) => i + 1).map(proc => ({
    text: `${proc}`, picked: picked && picked.proc === proc,
    title: ctx.otherCanvas(proc) ? `Processor ${proc} takes another canvas` : `Processor ${proc}`,
    disabled: ctx.otherCanvas(proc),
    onClick: () => pickUnit(proc, ctx.unit(proc).boxes[0])
  })));

  const boxRow = document.getElementById('freeDataBoxRow');
  if(boxRow) boxRow.style.display = ctx.topology.usesDistBox ? '' : 'none';
  chips('freeDataBoxChips', ctx.topology.usesDistBox ? pickedUnit.boxes.map(box => ({
    text: formatUnitLabel(box, ctx.topology.boxLabelStyle),
    title: `${shortDistBoxCode(ctx.topology.distBoxName)} ${formatUnitLabel(box, ctx.topology.boxLabelStyle)}`,
    picked: picked && picked.box === box,
    onClick: () => pickUnit(picked ? picked.proc : 1, box)
  })) : []);

  // The ports are the box's ("XD Port"), or the processor's own when it has no boxes
  const portLabel = ctx.topology.usesDistBox ? `${shortDistBoxCode(ctx.topology.distBoxName)} Port` : 'Processor Port';
  const geo = freeDataPathGeometry();
  const pickedPath = picked && picked.port ? use.drawn.get(freeDataPortKey(picked)) : null;
  const portLabelEl = document.getElementById('freeDataPortLabel');
  if(portLabelEl) portLabelEl.textContent = portLabel;
  const portChips = document.getElementById('freeDataLineChips');
  if(portChips) portChips.setAttribute('aria-label', portLabel);

  chips('freeDataLineChips', picked ? pickedUnit.ports.map(port => {
    const d = {proc: picked.proc, box: picked.box, port};
    const k = freeDataPortKey(d);
    const path = use.drawn.get(k);
    return {
      text: `${port}`,
      title: use.taken.has(k) ? `${freeDataPortName(ctx, d)} is used by ${use.taken.get(k)}`
        : path ? `${freeDataPortName(ctx, d)}: ${path.panels.length} panel(s)` : freeDataPortName(ctx, d),
      disabled: use.taken.has(k),
      picked: picked.port === port,
      color: path ? colorForIndex(port - 1).solid : null,
      count: use.taken.has(k) ? '' : freeDataPortCountText(path ? path.panels.length : 0, geo),
      onClick: () => { freeDataPathPort = d; updateFreeDataPathRow(true); }
    };
  }) : []);

  const clearBtn = document.getElementById('freeDataPathClearBtn');
  if(clearBtn) clearBtn.disabled = !pickedPath;
  const clearAllBtn = document.getElementById('freeDataPathClearAllBtn');
  if(clearAllBtn) clearAllBtn.disabled = paths.length === 0;

  // The picked port's line is full, or a line drawn before lines stopped at the port's
  // limit carries more than a port does
  if(warn) {
    const msgs = [];
    if(geo && geo.limits) {
      paths.forEach(path => {
        const d = freeDataPathDest(path, ctx);
        const name = d ? freeDataPortName(ctx, d) : `Line ${path.line}`;
        const px = path.panels.reduce((sum, k) => sum + (geo.pixels.get(k) || 0), 0);
        if(geo.limits.capacity > 0 && px > geo.limits.capacity) {
          msgs.push(`${name} is ${px.toLocaleString()} px — over the ${geo.limits.capacity.toLocaleString()} px one port carries.`);
        } else if(path.panels.length > geo.limits.perLine) {
          msgs.push(`${name} has ${path.panels.length} panels — over the ${geo.limits.perLine} per data line.`);
        } else if(path === pickedPath && freeDataPathLineFull(geo, path.panels.length, px)) {
          msgs.push(`${name} is full (${path.panels.length} panels).`);
        }
      });
    }
    warn.textContent = msgs.length ? '⚠️ ' + msgs.join(' ') : '';
    warn.style.display = msgs.length ? 'block' : 'none';
  }
}

// How full a port's line is, shown under its button: panels on it / panels one line takes
function freeDataPortCountText(count, geo) {
  return geo && geo.limits ? `${count}/${geo.limits.perLine}` : '';
}

// Data Direction has no say over lines drawn by hand, so it greys out in Manual
function setDataDirectionLocked(locked) {
  const dir = document.getElementById('dataStartDir');
  if(!dir) return;
  dir.disabled = locked;
  dir.title = locked ? 'Manual data runs the way its lines are drawn' : '';
}

// A drawn grid's lines as they run now, with what a port carries and each panel's type,
// for the warning above
function gridDataPathState() {
  const live = liveScreenData(currentScreenId);
  const inp = resolveScreenDataInputs(live);
  if(!inp) return null;
  const built = buildDataLineGroups({
    pw: inp.pw, ph: inp.ph, panelsPerDataLine: inp.panelsPerDataLine, startDir: inp.startDir,
    deletedPanels: inp.deletedPanels, customDataLineAssignments: inp.customDataLines,
    split: live.split, dataPaths: inp.dataPaths
  });
  const proc = getAllProcessors()[inp.processorId];
  const halfRows = getCB5HalfRows(live, live.panelType), halfCols = getHalfCols(live, live.panelType);
  const fullRows = inp.ph - halfRows.top - halfRows.bottom, fullCols = inp.pw - halfCols.left - halfCols.right;
  return {
    groups: built.groups,
    capacity: proc ? calculateAdjustedPixelCapacity(proc, live.frameRate || 60, live.bitDepth || 8) : 0,
    panelsPerDataLine: inp.panelsPerDataLine,
    typeOf: {get: key => {
      const [c, r] = key.split(',').map(Number);
      return gridPanelTypeAt(live.panelType, c, r, halfRows, fullRows, halfCols, fullCols);
    }}
  };
}

// ---- Drawing ----

// The panels lines are drawn over, in cells: each one's rectangle, the panel covering each
// cell, each one's pixels, the wall's edges, and what one line carries. A drawn wall's
// panels, or a drawn grid's live cells. Null when there's nothing to draw on.
function freeDataPathGeometry() {
  const data = screens[currentScreenId].data;
  const allPanels = getAllPanels();
  const rects = new Map(), occ = new Map(), pixels = new Map();
  let limits = null;
  if(isFreeScreen(data)) {
    data.freePanels.forEach(fp => {
      const key = `${fp.gx},${fp.gy}`, p = allPanels[fp.type];
      if(!p) return;
      const {cw, ch} = freeCells(p, data.freeCell_mm);
      rects.set(key, {x: fp.gx, y: fp.gy, w: cw, h: ch});
      pixels.set(key, p.res_x * p.res_y);
      for(let x = 0; x < cw; x++) for(let y = 0; y < ch; y++) occ.set(`${fp.gx + x},${fp.gy + y}`, key);
    });
    if(freeDataState) limits = {capacity: freeDataState.capacity, perLine: freeDataState.panelsPerDataLine};
  } else {
    const v = gridDataLayoutView, st = gridDataPathState();
    if(!v || !st) return null;
    for(let c = 0; c < v.pw; c++) for(let r = 0; r < v.ph; r++) {
      const key = `${c},${r}`;
      if(deletedPanels.has(key)) continue;
      const p = allPanels[st.typeOf.get(key)];
      rects.set(key, {x: c, y: r, w: 1, h: 1});
      pixels.set(key, p ? p.res_x * p.res_y : 0);
      occ.set(key, key);
    }
    limits = {capacity: st.capacity, perLine: st.panelsPerDataLine};
  }
  if(!rects.size) return null;
  const all = [...rects.values()];
  return {
    rects, occ, pixels, limits,
    minPixels: Math.min(...pixels.values()),
    minX: Math.min(...all.map(r => r.x)), maxX: Math.max(...all.map(r => r.x + r.w)),
    minY: Math.min(...all.map(r => r.y)), maxY: Math.max(...all.map(r => r.y + r.h))
  };
}

// True when a line of `count` panels and `px` pixels can't take even the smallest panel
function freeDataPathLineFull(geo, count, px) {
  if(!geo.limits) return false;
  return count >= geo.limits.perLine || (geo.limits.capacity > 0 && px + geo.minPixels > geo.limits.capacity);
}

function freeDataPathCentre(geo, key) {
  const r = geo.rects.get(key);
  return {x: r.x + r.w / 2, y: r.y + r.h / 2};
}

// The panels touching a panel's sides, and a panel touching only its corner where a hole
// sits beside that corner (the line steps across the hole to it, as a cable would)
function freeDataPathNeighbours(geo, key) {
  const a = geo.rects.get(key);
  const out = new Set();
  for(let y = a.y; y < a.y + a.h; y++) {
    out.add(geo.occ.get(`${a.x - 1},${y}`));
    out.add(geo.occ.get(`${a.x + a.w},${y}`));
  }
  for(let x = a.x; x < a.x + a.w; x++) {
    out.add(geo.occ.get(`${x},${a.y - 1}`));
    out.add(geo.occ.get(`${x},${a.y + a.h}`));
  }
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([dx, dy]) => {
    const cx = dx < 0 ? a.x - 1 : a.x + a.w, cy = dy < 0 ? a.y - 1 : a.y + a.h;
    const corner = geo.occ.get(`${cx},${cy}`);
    if(corner && (!geo.occ.get(`${cx},${cy - dy}`) || !geo.occ.get(`${cx - dx},${cy}`))) out.add(corner);
  });
  out.delete(undefined);
  out.delete(key);
  return out;
}

// A panel can join the line being drawn: it's on no line yet and the port has room for it
function freeDataPathCanAdd(key) {
  const s = freeDataPathStroke;
  if(!s.geo.rects.has(key) || s.owner.has(key)) return false;
  if(!s.geo.limits) return true;
  return s.path.panels.length < s.geo.limits.perLine
    && !(s.geo.limits.capacity > 0 && s.px + s.geo.pixels.get(key) > s.geo.limits.capacity);
}

// Puts a panel on the end of the line, pinned to the line's port
function freeDataPathAdd(key) {
  const s = freeDataPathStroke;
  // The project before the drag is its own Undo step; the drawn line becomes the next one
  // when the drag ends (saveState() here would also record it half drawn)
  if(!s.saved) {
    captureHistory();
    s.saved = true;
  }
  if(!s.paths.includes(s.path)) s.paths.push(s.path);
  s.path.panels.push(key);
  s.owner.set(key, s.path);
  s.px += s.geo.pixels.get(key);
  // Always a fresh object — undo keeps only a shallow Map copy
  customDataDestinations.set(key, {proc: s.port.proc, box: s.port.box, port: s.port.port});
  s.changed = true;
}

// From panel `fromKey` on along its column (dy ±1) or row (dx ±1): each next panel joins the
// line, jumping holes, until the wall's edge, a panel it can't take, or the port is full
function freeDataPathFill(fromKey, dx, dy) {
  const geo = freeDataPathStroke.geo;
  let cur = fromKey;
  for(;;) {
    const r = geo.rects.get(cur);
    let next = null;
    if(dy) {
      for(let y = dy > 0 ? r.y + r.h : r.y - 1; y >= geo.minY && y < geo.maxY && !next; y += dy) next = geo.occ.get(`${r.x},${y}`) || null;
    } else {
      for(let x = dx > 0 ? r.x + r.w : r.x - 1; x >= geo.minX && x < geo.maxX && !next; x += dx) next = geo.occ.get(`${x},${r.y}`) || null;
    }
    if(!next || !freeDataPathCanAdd(next)) return;
    freeDataPathAdd(next);
    cur = next;
  }
}

// The line steps onto a panel beside its end. Turning off a run down a column into the next
// column fills that column the other way (and the same for rows), like a snake.
function freeDataPathStepOnto(key) {
  const s = freeDataPathStroke;
  if(!freeDataPathCanAdd(key)) return false;
  const panels = s.path.panels;
  const prev = panels[panels.length - 2], last = panels[panels.length - 1];
  freeDataPathAdd(key);
  if(prev && last) {
    const a = freeDataPathCentre(s.geo, prev), b = freeDataPathCentre(s.geo, last), c = freeDataPathCentre(s.geo, key);
    const ranDown = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
    const turnedAcross = Math.abs(c.x - b.x) > Math.abs(c.y - b.y);
    if(ranDown && turnedAcross) freeDataPathFill(key, 0, b.y > a.y ? -1 : 1);
    else if(!ranDown && !turnedAcross) freeDataPathFill(key, b.x > a.x ? -1 : 1, 0);
  }
  return true;
}

// The pointer reached a panel while drawing: the line walks to it panel by panel, through
// the panels beside its end nearest the pointer, so a fast drag skips nothing
function freeDataPathReach(hit) {
  const s = freeDataPathStroke;
  if(!hit || s.owner.has(hit)) return;
  for(let guard = 0; guard < 1000; guard++) {
    const panels = s.path.panels;
    const last = panels[panels.length - 1];
    if(last === hit) return;
    if(!last) {
      if(freeDataPathCanAdd(hit)) freeDataPathAdd(hit);
      return;
    }
    const around = freeDataPathNeighbours(s.geo, last);
    if(around.has(hit)) {
      freeDataPathStepOnto(hit);
      return;
    }
    const to = freeDataPathCentre(s.geo, hit);
    const dist = k => { const p = freeDataPathCentre(s.geo, k); return Math.hypot(p.x - to.x, p.y - to.y); };
    let best = null, bestD = dist(last) - 1e-9;
    around.forEach(k => {
      if(!freeDataPathCanAdd(k)) return;
      const d = dist(k);
      if(d < bestD) { best = k; bestD = d; }
    });
    if(!best || !freeDataPathStepOnto(best)) return;
    if(s.owner.get(hit) === s.path) return;
  }
}

// A press on a panel starts a stroke. On a line, it picks that line's port, and on the
// line's last panel carries the line on (a click there takes the panel off instead).
// Elsewhere the picked port's line carries on when the panel is beside its end and it has
// room; otherwise the next free port starts a new line.
function startFreeDataPathStroke(key) {
  if(!key) return;
  const data = screens[currentScreenId].data;
  const geo = freeDataPathGeometry();
  if(!geo || !geo.rects.has(key)) return;
  const ctx = freeDataPortContext();
  const paths = (data.freeDataPaths || []).map(p => ({line: p.line, panels: p.panels.slice()}));
  const owner = new Map();
  paths.forEach(p => p.panels.forEach(k => owner.set(k, p)));
  const use = freeDataPortUse(ctx, paths);
  const pxOf = p => p.panels.reduce((sum, k) => sum + (geo.pixels.get(k) || 0), 0);

  let path = owner.get(key) || null;
  let port = freeDataPathPort;
  let clickPop = false;
  if(path) {
    const d = freeDataPathDest(path, ctx);
    if(d) port = freeDataPathPort = d;
    if(!d || path.panels[path.panels.length - 1] !== key) {
      updateFreeDataPathRow(true);
      return;
    }
    clickPop = true;
  } else {
    if(!port || !port.port) return;
    path = use.drawn.get(freeDataPortKey(port)) || null;
    const carriesOn = path && freeDataPathNeighbours(geo, path.panels[path.panels.length - 1]).has(key)
      && !freeDataPathLineFull(geo, path.panels.length, pxOf(path));
    if(path && !carriesOn) {
      port = freeDataNextPort(ctx, use);
      if(!port) return;
      freeDataPathPort = port;
      path = null;
    }
    if(!path) {
      const ids = new Set(paths.map(p => p.line));
      let line = 1;
      while(ids.has(line)) line++;
      path = {line, panels: []};
    }
  }
  freeDataPathStroke = {saved: false, changed: false, clickPop, startKey: key, data, geo, paths, path, owner, port, px: pxOf(path)};
  data.freeDataPaths = paths;
  if(!clickPop) freeDataPathReach(key);
  // The picked port (it may have moved on to the next free one) and its count
  updateFreeDataPathRow(true);
  freeDataPathRedraw(freeDataPathStroke.changed);
}

// The press or drag is over: a click on a line's last panel takes it off; then everything
// the lines feed (ports, gear, cables) is worked out again
function endFreeDataPathStroke() {
  const s = freeDataPathStroke;
  freeDataPathStroke = null;
  if(!s) return;
  if(s.clickPop && !s.changed) {
    saveState();
    customDataDestinations.delete(s.path.panels.pop());
    s.changed = true;
  }
  s.data.freeDataPaths = s.paths.filter(p => p.panels.length);
  if(!s.changed) {
    freeDataPathRedraw();
    return;
  }
  calculate();
  if(s.saved) saveState();
}

// The pointer moved while drawing: follow it with the line
function moveFreeDataPathStroke(clientX, clientY) {
  const s = freeDataPathStroke;
  const hit = freeDataPathPanelAt(clientX, clientY);
  freeDataPathHover = hit;
  // Leaving the pressed panel makes it a drag, not a click
  if(hit && hit !== s.startKey) s.clickPop = false;
  const before = s.path.panels.length;
  if(hit) freeDataPathReach(hit);
  if(s.path.panels.length !== before) {
    vibrate(5);
    // The picked port's count follows the drag
    const count = document.querySelector('#freeDataLineChips .toggle-btn.active + .free-data-port-count');
    if(count) count.textContent = freeDataPortCountText(s.path.panels.length, s.geo);
  }
  freeDataPathRedraw(s.path.panels.length !== before);
}

// On the Data layout: "Pick Automatic or Manual" until a distribution is picked, then in
// Manual an outline on the panel under the pointer. Not drawn into PDFs.
function drawFreeDataPathCues(ctx, data, allPanels) {
  if(!data.freeDataMode) {
    // One line when it fits the wall, else two, shrunk until each fits
    const W = ctx.canvas.width - 12;
    const one = ['Pick Automatic or Manual data above'], two = ['Pick Automatic', 'or Manual data above'];
    ctx.save();
    let fs = 16;
    ctx.font = `bold ${fs}px Arial`;
    const lines = ctx.measureText(one[0]).width <= W ? one : two;
    while(fs > 8 && Math.max(...lines.map(l => ctx.measureText(l).width)) > W) { fs--; ctx.font = `bold ${fs}px Arial`; }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    lines.forEach((text, i) => {
      const y = ctx.canvas.height / 2 + (i - (lines.length - 1) / 2) * fs * 1.3;
      ctx.strokeStyle = '#000000';
      ctx.strokeText(text, ctx.canvas.width / 2, y);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(text, ctx.canvas.width / 2, y);
    });
    ctx.restore();
    return;
  }
  if(!freeDataPathDrawing()) return;
  const rectOf = key => {
    const fp = data.freePanels.find(p => `${p.gx},${p.gy}` === key);
    return fp ? freeLayerRect('dataCanvas', fp.gx, fp.gy, freeCells(allPanels[fp.type], data.freeCell_mm)) : null;
  };
  const r = freeDataPathHover ? rectOf(freeDataPathHover) : null;
  if(!r) return;
  ctx.save();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4;
  ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
  ctx.restore();
}

function setFreeDataPathHover(key) {
  if(key === freeDataPathHover) return;
  freeDataPathHover = key;
  freeDataPathRedraw();
}

// Clear Line: the picked port's line comes off, and its panels' port with it
function clearFreeDataPathLine() {
  const data = screens[currentScreenId].data;
  const paths = data.freeDataPaths || [];
  const ctx = freeDataPortContext();
  const path = freeDataPathPort && freeDataPathPort.port ? freeDataPortUse(ctx, paths).drawn.get(freeDataPortKey(freeDataPathPort)) : null;
  if(!path) return;
  saveState();
  path.panels.forEach(k => customDataDestinations.delete(k));
  data.freeDataPaths = paths.filter(p => p !== path);
  calculate();
}

async function clearFreeDataPaths() {
  const data = screens[currentScreenId].data;
  if(!(data.freeDataPaths || []).length) return;
  const ok = await showConfirm('Clear every drawn data line?', 'Clear All');
  if(!ok) return;
  saveState();
  data.freeDataPaths.forEach(p => p.panels.forEach(k => customDataDestinations.delete(k)));
  data.freeDataPaths = [];
  freeDataPathPort = null;
  calculate();
}

// Listeners on the Data canvas, attached once. They only act while drawing lines.
function setupFreeDataPathInteractivity() {
  if(freeDataPathListenersSetup) return;
  freeDataPathListenersSetup = true;
  const canvas = document.getElementById('dataCanvas');
  const active = () => freeDataPathDrawing() && !!(isFreeCurrentScreen() ? freeLayerView.dataCanvas : gridDataLayoutView);

  canvas.addEventListener('mousedown', function(e) {
    if(e.button !== 0 || !active()) return;
    // Ignore the mousedown a touch device synthesizes after a tap
    if(Date.now() - lastTouchInteraction < 700) return;
    e.preventDefault();
    startFreeDataPathStroke(freeDataPathPanelAt(e.clientX, e.clientY));
  });

  canvas.addEventListener('mousemove', function(e) {
    if(!active() || freeDataPathStroke) return;
    setFreeDataPathHover(freeDataPathPanelAt(e.clientX, e.clientY));
  });

  canvas.addEventListener('mouseleave', function() {
    if(!freeDataPathStroke) setFreeDataPathHover(null);
  });

  document.addEventListener('mousemove', function(e) {
    if(freeDataPathStroke) moveFreeDataPathStroke(e.clientX, e.clientY);
  });

  document.addEventListener('mouseup', function() {
    if(freeDataPathStroke) endFreeDataPathStroke();
  });

  canvas.addEventListener('touchstart', function(e) {
    if(!active() || e.touches.length !== 1) return;
    e.preventDefault();
    lastTouchInteraction = Date.now();
    const t = e.touches[0];
    const hit = freeDataPathPanelAt(t.clientX, t.clientY);
    freeDataPathHover = hit;
    startFreeDataPathStroke(hit);
  }, {passive: false});

  canvas.addEventListener('touchmove', function(e) {
    if(!freeDataPathStroke || e.touches.length !== 1) return;
    e.preventDefault();
    const t = e.touches[0];
    moveFreeDataPathStroke(t.clientX, t.clientY);
  }, {passive: false});

  canvas.addEventListener('touchend', function() {
    lastTouchInteraction = Date.now();
    freeDataPathHover = null;
    if(freeDataPathStroke) endFreeDataPathStroke();
    else freeDataPathRedraw();
  });

  canvas.addEventListener('touchcancel', function() {
    freeDataPathHover = null;
    if(freeDataPathStroke) endFreeDataPathStroke();
  });
}
