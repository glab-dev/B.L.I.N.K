// ==================== GEAR VIEW ====================
// Cabling calculation system, gear list, and gear view activation.
// Called by switchMobileView() in the navigation dispatcher.

function activateGearView() {
  // Show gear list tab
  const gearListContainer = document.getElementById('gearListContainer');
  if(gearListContainer) gearListContainer.style.display = 'block';
  document.getElementById('gearScreenToggles').style.display = 'flex';
  // Save current screen data first
  if(typeof saveCurrentScreenData === 'function') {
    saveCurrentScreenData();
  }
  // Start on the screen the user was editing
  gearActiveScreenId = currentScreenId;
  // Load cabling inputs for this screen and initialize view
  loadGearCablingInputs(gearActiveScreenId);
  if(typeof initGearView === 'function') {
    initGearView();
  }
}

// ==================== CABLING CALCULATION SYSTEM ====================

// Lengths that real cable runs are rounded up to. The spare rows offered in the
// combined gear list come from CABLE_KIT_LENGTHS below instead — changing this list
// would move calculated cable counts.
const STANDARD_CABLE_LENGTHS = [25, 50, 75, 100, 150, 200, 250, 300];

// The same in metres — rental stock lengths (researched 2026-10-17), one list for every
// cable type just as the feet list is
const METRIC_CABLE_LENGTHS = [10, 15, 25, 30, 50, 75, 100];

// A run's length (in feet) rounded up to the next stocked cable, in the project's cable
// unit: feet from the feet list, or metres from the metric list
function roundUpToStandard(lengthFt) {
  if(typeof cableUnit !== 'undefined' && cableUnit === 'm') {
    const m = lengthFt / FT_PER_M;
    for(const s of METRIC_CABLE_LENGTHS) {
      if(m <= s) return s;
    }
    return Math.ceil(m / 25) * 25;
  }
  for(const s of STANDARD_CABLE_LENGTHS) {
    if(lengthFt <= s) return s;
  }
  return Math.ceil(lengthFt / 50) * 50;
}

// ==================== CABLE UNITS ====================
// Cable distances are stored in feet whatever the project's cable unit (cableUnit, 'ft' or
// 'm', set by the Cable Units toggle). These convert what is shown and typed when it is
// metres. Defaults for empty fields are whole metres (5' → 2 m), so the numbers read
// cleanly; anything typed converts exactly.
const FT_PER_M = 3.28084;

// Fixed kit lines, by cable unit — the metric column uses stocked metric lengths, not
// converted feet (25' would be an unstocked 7.62 m)
const CABLE_KIT_LENGTHS = {
  ft: {
    sdiHD: [100, 50, 25, 10, 3], sdi4K: [100, 50, 25], hdmi: [25, 10, 6],
    ug: { ug10: 10, ug25: 25, ug50: 50 },
    true1: { true1_50: 50, true1_25: 25, true1_10: 10, true1_5: 5 },
    linkCat6: [3, 6, 10, 25, 50], // offered for drawn data lines going from screen to screen
    spareCat6: [10, 25, 50, 75, 100, 200, 300], spareSoca: [25, 50, 75, 100],
    fiberMin: 500, fiberStep: 100
  },
  m: {
    sdiHD: [30, 15, 10, 3, 1], sdi4K: [30, 15, 10], hdmi: [7.5, 3, 2],
    ug: { ug10: 3, ug25: 10, ug50: 15 },
    true1: { true1_50: 15, true1_25: 10, true1_10: 3, true1_5: 1.5 },
    linkCat6: [1, 2, 3, 10, 15],
    spareCat6: [3, 10, 15, 20, 30, 50, 100], spareSoca: [10, 15, 25, 30],
    fiberMin: 150, fiberStep: 50
  }
};

// The kit lengths for the project's cable unit
function cableKit() {
  return CABLE_KIT_LENGTHS[(typeof cableUnit !== 'undefined' && cableUnit === 'm') ? 'm' : 'ft'];
}

// A stocked cable length already in the project's unit, as a label: 50' or 15 m
function cableLenLabel(n) {
  return (typeof cableUnit !== 'undefined' && cableUnit === 'm') ? n + ' m' : n + "'";
}

// A panel's jumper length from its spec (text like "1'") in the project's unit
function cableJumperLabel(text) {
  if(!text || typeof cableUnit === 'undefined' || cableUnit !== 'm') return text;
  const ft = parseFloat(text);
  return isNaN(ft) ? text : cableLabel(ft);
}

// Default for each cable distance field, in feet
const CABLE_INPUT_DEFAULTS = {
  wallToFloor: 5, cablePick: 0, distroToWall: 10, processorToWall: 15, xdToProcessor: 25, xdToWall: 40
};

// A distance in feet as shown in the active unit (one decimal at most)
function cableToDisplay(ft) {
  const v = cableUnit === 'm' ? ft / FT_PER_M : ft;
  return Math.round(v * 10) / 10;
}

// A value typed in the active unit, in feet
function cableFromDisplay(v) {
  return cableUnit === 'm' ? v * FT_PER_M : v;
}

// A distance in feet as a label: 15' or 4.6 m
function cableLabel(ft) {
  return cableUnit === 'm' ? cableToDisplay(ft) + ' m' : cableToDisplay(ft) + "'";
}

// The default an empty field stands for, in feet: the feet default, or in metres the
// nearest whole metre
function cableDefaultFt(ftDefault) {
  return cableUnit === 'm' ? Math.round(ftDefault / FT_PER_M) * FT_PER_M : ftDefault;
}

// The same default as shown in the field's placeholder
function cableDefaultDisplay(ftDefault) {
  return cableUnit === 'm' ? Math.round(ftDefault / FT_PER_M) : ftDefault;
}

// A cable distance input read into feet: what was typed, or the field's default. When the
// field still shows exactly what the stored value displays as, the stored value is kept —
// re-reading a rounded 6.1 m would otherwise nudge 20' to 20.01' on every save.
function readCableInput(el, ftDefault, currentFt) {
  if(el.value === '') return cableDefaultFt(ftDefault);
  const typed = parseFloat(el.value);
  if(typeof currentFt === 'number' && typed === cableToDisplay(currentFt)) return currentFt;
  return cableFromDisplay(typed);
}

// What a cable distance input shows for a value in feet: blank (the placeholder) when it
// is the default or unset, otherwise the value in the active unit
function cableInputValue(ft, ftDefault) {
  if(!ft || Math.abs(ft - cableDefaultFt(ftDefault)) < 0.001) return '';
  return cableToDisplay(ft);
}

// Placeholders follow the unit, so an empty field shows the default it stands for
function applyCablePlaceholders() {
  Object.keys(CABLE_INPUT_DEFAULTS).forEach(id => {
    const el = document.getElementById(id);
    if(el) el.placeholder = cableDefaultDisplay(CABLE_INPUT_DEFAULTS[id]);
  });
  const sourceEl = document.getElementById('serverToProcessor');
  if(sourceEl) sourceEl.placeholder = cableDefaultDisplay(sourceFeeds.defaultDistance);
}

// The toggles in the Cable tab and in Combined. A multi-screen project sets the unit in
// the Combined view, so the Cable tab's copy is locked there, like the Source fields.
function updateCableUnitControls() {
  const locked = Object.keys(screens).length > 1;
  [['cableUnitFtBtn', 'ft'], ['cableUnitMBtn', 'm'], ['combinedCableUnitFtBtn', 'ft'], ['combinedCableUnitMBtn', 'm']].forEach(([id, unit]) => {
    const btn = document.getElementById(id);
    if(!btn) return;
    btn.classList.toggle('active', cableUnit === unit);
    if(id.indexOf('combined') !== 0) btn.disabled = locked;
  });
  const hint = document.getElementById('cableUnitLockHint');
  if(hint) hint.style.display = locked ? '' : 'none';
}

// Switch the project's cable unit. The open Cable tab's inputs are saved in the old unit
// first; fields still on their default move to the new unit's default (5' → 2 m), so a
// default never turns into an odd number like 1.5 m.
function setCableUnit(unit) {
  if(unit !== 'ft' && unit !== 'm') return;
  if(unit === cableUnit) return;
  const targetScreenId = (typeof currentAppMode !== 'undefined' && currentAppMode === 'gear' && gearActiveScreenId && screens[gearActiveScreenId])
    ? gearActiveScreenId : currentScreenId;
  if(targetScreenId === gearActiveScreenId) saveGearCablingInputs(targetScreenId);
  else saveCurrentScreenData();

  const oldDefaults = {};
  Object.keys(CABLE_INPUT_DEFAULTS).forEach(f => { oldDefaults[f] = cableDefaultFt(CABLE_INPUT_DEFAULTS[f]); });
  cableUnit = unit;
  Object.keys(screens).forEach(sid => {
    const d = screens[sid].data;
    if(!d) return;
    Object.keys(CABLE_INPUT_DEFAULTS).forEach(f => {
      if(typeof d[f] === 'number' && Math.abs(d[f] - oldDefaults[f]) < 0.001) d[f] = cableDefaultFt(CABLE_INPUT_DEFAULTS[f]);
    });
  });
  refreshCableUnitDisplay();
}

// Re-show everything that depends on the cable unit
function refreshCableUnitDisplay() {
  applyCablePlaceholders();
  updateCableUnitControls();
  // The Cable tab shows the gear tab's active screen, otherwise the current one
  const shownScreenId = (typeof currentAppMode !== 'undefined' && currentAppMode === 'gear' && gearActiveScreenId && screens[gearActiveScreenId])
    ? gearActiveScreenId : currentScreenId;
  if(screens[shownScreenId]) loadGearCablingInputs(shownScreenId);
  const feedList = document.getElementById('combinedSourceFeeds');
  if(feedList) delete feedList.dataset.sig;
  // Only cable lengths and labels change. Redraw just what shows them — a full
  // calculate() would rebuild every combined canvas and throw the page's scroll position.
  generateGearList();
  if(typeof combinedSelectedScreens !== 'undefined' && combinedSelectedScreens.size > 0 &&
     typeof renderCombinedCableDiagram === 'function') {
    const selectedScreenIds = combinedSelectedScreenIdsInOrder();
    renderCombinedCableDiagram(selectedScreenIds, combinedScreenDimensions);
    renderCombinedGearList(selectedScreenIds);
  } else if(typeof renderSourceFeedRows === 'function') {
    renderSourceFeedRows([]);
  }
}

// Returns array mapping data line index to its entry panel {col, row}
function getDataLineEntryPoints(pw, ph, panelsPerDataLine, startDir, deletedPanelsSet, customDataLineAssignmentsMap, split, dataPaths, drawn) {
  // Entry point = first panel in each line's canonical flow order, derived from
  // getDataLinePanelOrdering so the two never diverge. Auto lines are unchanged
  // (ordering preserves walk order); custom lines use the re-ordered serpentine.
  const ordering = getDataLinePanelOrdering(pw, ph, panelsPerDataLine, startDir, deletedPanelsSet, customDataLineAssignmentsMap, split, dataPaths, drawn);
  const entryPoints = {};
  Object.keys(ordering).forEach(dl => {
    const first = ordering[dl] && ordering[dl][0];
    if(first) entryPoints[Number(dl)] = {col: first.col, row: first.row};
  });
  return entryPoints;
}

// Data line numbers present in an entry/exit point map, ascending. Line numbers are
// sparse whenever a custom assignment skips ahead, so every consumer must walk the
// keys rather than count 0..dataLines-1 — otherwise the skipped-to lines get no cable.
function dataLineIndexes(points) {
  return Object.keys(points || {}).map(Number).sort((a, b) => a - b);
}

// Get ALL panels per data line in serpentine order (for inter-panel cable calculations).
// A split screen (split = data.split) orders each part on its own and numbers its lines on
// from the part before, so no line crosses the split (see splitDataParts in layouts/data.js).
// Hand-drawn lines on a drawn grid (dataPaths, from gridDrawnDataPaths) run in the order they
// were drawn. Lines drawn through several screens (drawn = drawnDataLines()) come last, in
// drawn order.
function getDataLinePanelOrdering(pw, ph, panelsPerDataLine, startDir, deletedPanelsSet, customDataLineAssignmentsMap, split, dataPaths, drawn) {
  if(dataPaths) {
    const inp = drawnDataPathInputs(pw, ph, deletedPanelsSet, dataPaths);
    const out = getDataLinePanelOrdering(pw, ph, panelsPerDataLine, startDir, inp.deletedPanels, inp.customDataLineAssignments, split, null, drawn);
    dataPaths.forEach(path => {
      const order = new Map(path.panels.map((key, i) => [key, i]));
      const at = pt => order.has(`${pt.col},${pt.row}`) ? order.get(`${pt.col},${pt.row}`) : Infinity;
      const ln = Object.keys(out).find(l => out[l].some(pt => at(pt) !== Infinity));
      if(ln !== undefined) out[ln] = out[ln].slice().sort((a, b) => at(a) - at(b));
    });
    return out;
  }
  if(drawn && drawn.length) {
    const off = new Set(deletedPanelsSet);
    drawn.forEach(piece => piece.panels.forEach(key => off.add(key)));
    const merged = getDataLinePanelOrdering(pw, ph, panelsPerDataLine, startDir, off, customDataLineAssignmentsMap, split);
    const next = dataLineIndexes(merged).reduce((max, line) => Math.max(max, line + 1), 0);
    drawn.forEach((piece, i) => {
      merged[next + i] = piece.panels.map(key => { const [col, row] = key.split(',').map(Number); return {col, row}; });
    });
    return merged;
  }
  if(split) {
    const merged = {};
    let offset = 0;
    splitDataParts(split).forEach(part => {
      const sub = getDataLinePanelOrdering(part.pw, part.ph, panelsPerDataLine, startDir,
        narrowToSplitPart(deletedPanelsSet, part), narrowToSplitPart(customDataLineAssignmentsMap, part));
      const lines = Object.keys(sub).map(Number);
      lines.forEach(ln => {
        merged[ln + offset] = sub[ln].map(pt => ({col: pt.col + part.c0, row: pt.row + part.r0}));
      });
      if(lines.length) offset += Math.max(...lines) + 1;
    });
    return merged;
  }
  if(isHorizontalDataDir(startDir)) {
    const t = dataDirTranspose(startDir, pw, ph);
    const turned = getDataLinePanelOrdering(t.pw, t.ph, panelsPerDataLine, 'top',
      transposeDataKeys(deletedPanelsSet, t), transposeDataKeys(customDataLineAssignmentsMap, t));
    Object.keys(turned).forEach(ln => {
      turned[ln] = turned[ln].map(pt => { const p = t.from(pt.col, pt.row); return {col: p.c, row: p.r}; });
    });
    return turned;
  }
  const dataLinePanels = {}; // { dataLineIndex: [{col, row}, ...] in order }
  const usedCustomDataLines = new Set();

  for(let c = 0; c < pw; c++) {
    for(let r = 0; r < ph; r++) {
      const panelKey = `${c},${r}`;
      if(!deletedPanelsSet.has(panelKey) && customDataLineAssignmentsMap && customDataLineAssignmentsMap.has(panelKey)) {
        usedCustomDataLines.add(customDataLineAssignmentsMap.get(panelKey) - 1);
      }
    }
  }

  // One column = one data line. A column that is fully deleted, or whose every panel
  // carries a custom assignment, takes no auto line — so the counter only advances
  // when the column actually used it. The data layout numbers columns the same way;
  // advancing unconditionally here would offset every line number after such a column.
  if(startDir === 'all_top') {
    let autoDataLineCounter = 0;
    for(let c = 0; c < pw; c++) {
      while(usedCustomDataLines.has(autoDataLineCounter)) autoDataLineCounter++;
      let columnTookAutoLine = false;
      for(let r = 0; r < ph; r++) {
        const panelKey = `${c},${r}`;
        if(deletedPanelsSet.has(panelKey)) continue;
        const isCustom = customDataLineAssignmentsMap && customDataLineAssignmentsMap.has(panelKey);
        const dl = isCustom ? customDataLineAssignmentsMap.get(panelKey) - 1 : autoDataLineCounter;
        if(!isCustom) columnTookAutoLine = true;
        if(!dataLinePanels[dl]) dataLinePanels[dl] = [];
        dataLinePanels[dl].push({col: c, row: r});
      }
      if(columnTookAutoLine) autoDataLineCounter++;
    }
  } else if(startDir === 'all_bottom') {
    let autoDataLineCounter = 0;
    for(let c = 0; c < pw; c++) {
      while(usedCustomDataLines.has(autoDataLineCounter)) autoDataLineCounter++;
      let columnTookAutoLine = false;
      for(let r = ph - 1; r >= 0; r--) {
        const panelKey = `${c},${r}`;
        if(deletedPanelsSet.has(panelKey)) continue;
        const isCustom = customDataLineAssignmentsMap && customDataLineAssignmentsMap.has(panelKey);
        const dl = isCustom ? customDataLineAssignmentsMap.get(panelKey) - 1 : autoDataLineCounter;
        if(!isCustom) columnTookAutoLine = true;
        if(!dataLinePanels[dl]) dataLinePanels[dl] = [];
        dataLinePanels[dl].push({col: c, row: r});
      }
      if(columnTookAutoLine) autoDataLineCounter++;
    }
  } else {
    // Serpentine: top or bottom
    const startFromTop = (startDir === 'top');
    let autoDataLineCounter = 0;
    let panelsInCurrentAutoDataLine = 0;

    while(usedCustomDataLines.has(autoDataLineCounter)) autoDataLineCounter++;

    let currentColumn = 0;
    let serpentineGoingDown = startFromTop;

    while(currentColumn < pw) {
      // A fully-deleted column has no panels to traverse. Advance past it WITHOUT
      // toggling serpentine direction — toggling on a gap flips the next column's
      // arrows the wrong way (the down/up snake skips a beat across the deletion).
      let columnHasPanels = false;
      for(let r=0; r<ph; r++) {
        if(!deletedPanelsSet.has(`${currentColumn},${r}`)) { columnHasPanels = true; break; }
      }
      if(!columnHasPanels) { currentColumn++; continue; }

      const rows = serpentineGoingDown
        ? Array.from({length: ph}, (_, i) => i)
        : Array.from({length: ph}, (_, i) => ph - 1 - i);

      for(const r of rows) {
        const panelKey = `${currentColumn},${r}`;
        if(deletedPanelsSet.has(panelKey)) continue;

        let dataLine;
        if(customDataLineAssignmentsMap && customDataLineAssignmentsMap.has(panelKey)) {
          dataLine = customDataLineAssignmentsMap.get(panelKey) - 1;
        } else {
          while(usedCustomDataLines.has(autoDataLineCounter)) autoDataLineCounter++;
          dataLine = autoDataLineCounter;
          panelsInCurrentAutoDataLine++;
          if(panelsInCurrentAutoDataLine >= panelsPerDataLine) {
            autoDataLineCounter++;
            panelsInCurrentAutoDataLine = 0;
            while(usedCustomDataLines.has(autoDataLineCounter)) autoDataLineCounter++;
          }
        }

        if(!dataLinePanels[dataLine]) dataLinePanels[dataLine] = [];
        dataLinePanels[dataLine].push({col: currentColumn, row: r});
      }

      currentColumn++;
      // Reset direction at data line boundaries (single-column lines);
      // continue serpentine only within multi-column data lines
      if (panelsInCurrentAutoDataLine === 0) {
        serpentineGoingDown = startFromTop;
      } else {
        serpentineGoingDown = !serpentineGoingDown;
      }
    }
  }

  // Re-order CUSTOM lines into a clean serpentine obeying the start direction, so
  // cable lengths / entry points match the data layout for irregular custom shapes.
  // Auto lines keep their walk-order untouched.
  Object.keys(dataLinePanels).forEach(dl => {
    if(usedCustomDataLines.has(Number(dl))) {
      dataLinePanels[dl] = orderDataLineFlow(dataLinePanels[dl], startDir);
    }
  });

  return dataLinePanels;
}

// Calculate Manhattan detour around knockout areas
function calculateKnockoutDetour(startCol, startRow, endCol, endRow, deletedPanelsSet, pw, ph) {
  // If no knockouts between start and end, Manhattan distance is fine
  // Check if direct Manhattan path (horizontal then vertical) crosses any deleted panel
  const minCol = Math.min(startCol, endCol);
  const maxCol = Math.max(startCol, endCol);
  const minRow = Math.min(startRow, endRow);
  const maxRow = Math.max(startRow, endRow);

  let pathBlocked = false;
  // Check horizontal segment (at startRow)
  for(let c = minCol; c <= maxCol; c++) {
    if(deletedPanelsSet.has(`${c},${startRow}`)) { pathBlocked = true; break; }
  }
  if(!pathBlocked) {
    // Check vertical segment (at endCol)
    for(let r = minRow; r <= maxRow; r++) {
      if(deletedPanelsSet.has(`${endCol},${r}`)) { pathBlocked = true; break; }
    }
  }

  if(!pathBlocked) {
    // Direct Manhattan is clear
    return Math.abs(endCol - startCol) + Math.abs(endRow - startRow);
  }

  // BFS to find shortest Manhattan path avoiding knockouts
  const visited = new Set();
  const queue = [{col: startCol, row: startRow, dist: 0}];
  visited.add(`${startCol},${startRow}`);

  const directions = [[0, 1], [0, -1], [1, 0], [-1, 0]]; // up, down, right, left

  while(queue.length > 0) {
    const {col, row, dist} = queue.shift();

    if(col === endCol && row === endRow) {
      return dist;
    }

    for(const [dc, dr] of directions) {
      const nc = col + dc;
      const nr = row + dr;
      const key = `${nc},${nr}`;

      if(nc < 0 || nc >= pw || nr < 0 || nr >= ph) continue;
      if(visited.has(key)) continue;
      if(deletedPanelsSet.has(key) && !(nc === endCol && nr === endRow)) continue;

      visited.add(key);
      queue.push({col: nc, row: nr, dist: dist + 1});
    }
  }

  // If no path found (completely blocked), fall back to Manhattan distance
  return Math.abs(endCol - startCol) + Math.abs(endRow - startRow);
}

// Main cabling calculation for a screen
function calculateCabling(screenId) {
  const screen = screens[screenId];
  if(!screen || !screen.calculatedData) return null;

  const data = screen.data;
  const calc = screen.calculatedData;
  const allPanels = {...panels, ...customPanels};
  const panelType = data.panelType;
  const p = allPanels[panelType];
  if(!p) return null;

  // Drawn screens are measured on their snap-cell grid: their socaSpans count columns
  // and rows in cells, and every cell is the same size whatever panel covers it
  const isFree = isFreeScreen(data);
  const freeB = isFree ? freeBounds(data.freePanels, allPanels, data.freeCell_mm) : null;
  // A grid's half columns (V4ST-V) are extra columns, counted in pw as the layouts count them
  const halfCols = isFree ? {left: 0, right: 0} : getHalfCols(data, panelType);
  const halfColCount = halfCols.left + halfCols.right;
  const pw = isFree ? (freeB ? freeB.maxX : 0) : (data.panelsWide ? data.panelsWide + halfColCount : 0);
  const ph = isFree ? (freeB ? freeB.maxY : 0) : data.panelsHigh;
  if(pw === 0 || ph === 0) return null;

  const M_TO_FT = 3.28084;

  // Panel dimensions in feet
  const panelWidthFt = isFree ? (data.freeCell_mm / 1000) * M_TO_FT : p.width_m * M_TO_FT;
  const panelHeightFt = isFree ? (data.freeCell_mm / 1000) * M_TO_FT : p.height_m * M_TO_FT;

  // Wall dimensions in feet
  let wallHeightFt = ph * panelHeightFt;
  let wallWidthFt = pw * panelWidthFt;

  // Account for CB5 half panel rows
  const halfRows = isFree ? {top: 0, bottom: 0} : getCB5HalfRows(data, panelType);
  const halfRowCount = halfRows.top + halfRows.bottom;
  if(halfRowCount > 0) {
    const halfP = allPanels[halfPanelTypeOf(panelType)];
    if(halfP) {
      wallHeightFt += halfRowCount * halfP.height_m * M_TO_FT;
    }
  }
  // ...and the half columns, at their own width. Positions along the wall treat them as
  // full columns, as the half rows are treated as full rows.
  if(halfColCount > 0) {
    const halfColP = allPanels[halfColPanelTypeOf(panelType)];
    if(halfColP) {
      wallWidthFt = (pw - halfColCount) * panelWidthFt + halfColCount * halfColP.width_m * M_TO_FT;
    }
  }

  // Cabling inputs - use nullish coalescing so 0 values are respected
  const wallToFloor = data.wallToFloor ?? 5;
  const distroToWall = data.distroToWall ?? 10;
  const processorToWall = data.processorToWall ?? 15;
  const sourceFeed = screenSourceFeed(screenId);
  const cablePick = data.cablePick ?? 0;
  const dropPos = data.cableDropPosition ?? 'behind';
  const powerInPos = data.powerInPosition ?? 'top';
  const placement = resolveXdPlacement(data);
  const xdToProcessor = data.xdToProcessor ?? 25;
  const xdToWall = data.xdToWall ?? 40;
  const distBoxMainHorizPos = data.distBoxMainHorizPosition ?? data.distBoxHorizPosition ?? 'center';
  const distBoxBackupHorizPos = data.distBoxBackupHorizPosition ?? data.distBoxHorizPosition ?? 'center';
  const distBoxMainVert = data.distBoxMainVertPosition ?? 'top';
  const distBoxBackupVert = data.distBoxBackupVertPosition ?? 'top';

  // Deleted panels (a drawn screen has none: its empty cells are just not drawn)
  const deletedPanelsSet = isFree ? new Set() : (data.deletedPanels || new Set());

  // Drop point position in feet from wall left edge
  let dropPointFt;
  if(dropPos === 'behind') dropPointFt = wallWidthFt / 2; // center
  else if(dropPos === 'sr') dropPointFt = 0;              // left edge (SR from front)
  else dropPointFt = wallWidthFt;                          // right edge (SL from front)

  // Vertical distance from drop point (wall top) through pick to floor
  // cablePick is extra cable added once (not doubled for up+down)
  const dropToFloorFt = wallHeightFt + wallToFloor + cablePick;

  // Floor run: distroToWall and processorToWall are measured from equipment to drop point
  // so they directly represent the floor cable run distance

  // ---- A. SOCA (Power) Cable Calculation ----
  const socaCables = [];
  const circuitsNeeded = calc.circuitsNeeded || 0;
  const socaCount = calc.socaCount || 0;
  const columnsPerCircuit = calc.columnsPerCircuit || 1;

  // Column spans and labels come from the as-assigned per-panel grouping
  // (calculatedData.socaSpans), so a manual Assign SOCA # gives the right cable length and
  // the right SOCA number here. The geometric fallback (soca s covers circuits s*6..s*6+5)
  // covers calculatedData saved before socaSpans existed.
  const socaRuns = (Array.isArray(calc.socaSpans) && calc.socaSpans.length)
    ? calc.socaSpans.map(sp => ({
        firstCol: Math.max(0, Math.min(sp.firstCol, pw - 1)),
        lastCol: Math.max(0, Math.min(sp.lastCol, pw - 1)),
        labelIdx: (typeof sp.labelIdx === 'number') ? sp.labelIdx : sp.socaIdx
      }))
    : Array.from({ length: socaCount }, (_unused, s) => {
        // Each SOCA covers up to 6 circuits
        const firstCircuit = s * 6;
        const lastCircuit = Math.min(firstCircuit + 5, circuitsNeeded - 1);
        return {
          firstCol: firstCircuit * columnsPerCircuit,
          lastCol: Math.min((lastCircuit + 1) * columnsPerCircuit - 1, pw - 1),
          labelIdx: s
        };
      });

  for(const socaRun of socaRuns) {
    const firstCol = socaRun.firstCol;
    const lastCol = socaRun.lastCol;

    // Landing = center of covered columns (feet from wall left edge)
    const landingCenterFt = ((firstCol + lastCol + 1) / 2) * panelWidthFt;

    // Horizontal run along wall: landing → drop point
    const wallHorizFt = Math.abs(landingCenterFt - dropPointFt);

    // Bottom routing: cable goes down the wall first, then horizontal along bottom, then to floor
    // No cable pick needed since the cable doesn't go over the top
    const totalFt = (powerInPos === 'bottom')
      ? wallHeightFt + wallHorizFt + wallToFloor + distroToWall
      : wallHorizFt + dropToFloorFt + distroToWall;
    socaCables.push({
      index: socaRun.labelIdx + 1,
      lengthFt: Math.round(totalFt * 10) / 10,
      roundedFt: roundUpToStandard(totalFt)
    });
  }

  // ---- B. Data Cable Calculation ----
  const dataCables = [];
  const distBoxCables = [];
  const dataLines = calc.dataLines || 0;
  const panelsPerDataLine = calc.panelsPerDataLine || 16;
  const redundancy = data.redundancy;
  const distributionBoxCount = calc.distributionBoxCount || 0;
  const distributionBoxName = calc.distributionBoxName || '';
  const hasDistBox = distributionBoxCount > 0;

  // Effective ph for layout (includes CB5 half rows)
  const effectivePh = ph + halfRowCount;

  // Lines drawn through several screens (core/joined-runs.js)
  const drawn = drawnDataLines(screenId);
  // A drawn screen's lines come from its own walk, each panel placed at its centre
  const dataLinePanelOrdering = isFree
    ? freeDataLinePanelOrdering(data, allPanels)
    : getDataLinePanelOrdering(
        pw, effectivePh, panelsPerDataLine,
        data.dataStartDir || 'top',
        deletedPanelsSet,
        data.customDataLineAssignments,
        data.split,
        gridDrawnDataPaths(data), drawn
      );

  // Get entry points for each data line
  const entryPoints = isFree
    ? Object.fromEntries(Object.entries(dataLinePanelOrdering).map(([dl, pts]) => [dl, pts[0]]))
    : getDataLineEntryPoints(
    pw, effectivePh, panelsPerDataLine,
    data.dataStartDir || 'top',
    deletedPanelsSet,
    data.customDataLineAssignments,
    data.split,
    gridDrawnDataPaths(data), drawn
  );

  // Exit points (last panel per data line — for backup/redundancy cables)
  const exitPoints = {};
  for (const [dlIndex, panelList] of Object.entries(dataLinePanelOrdering)) {
    if (panelList.length > 0) exitPoints[dlIndex] = panelList[panelList.length - 1];
  }

  setDrawnLineEnds(entryPoints, exitPoints, dataLinePanelOrdering, drawn, data.dataFlip);

  // A main cable lands on its line's first panel and the backup on the last one. Data
  // Flip reverses the run, so the two ends swap — the same swap the cable diagram draws.
  const mainPoints = data.dataFlip ? exitPoints : entryPoints;
  const backupPoints = data.dataFlip ? entryPoints : exitPoints;

  const isRemoteXd = placement === 'remote' && hasDistBox;
  // Processor → box trunks. Boxes that pair off for backup (SX40 XDs) are already counted
  // main + backup, so each takes one trunk: the mains first, then the backups beside them.
  // Any other box carries both its mains and their backups, so with redundancy it takes a
  // main trunk and a backup trunk.
  const pairedBoxes = resolveProcessorTopology(data.processor || 'Brompton_SX40', data.mx40ConnectionMode).backupMode === 'paired_boxes';

  // How many of the boxes get a backup trunk: not the ones on processors without redundancy
  const backedUpBoxes = redundancy
    ? distributionBoxCount - dataPortGroupTotals(cachedDataPortPlan(), data.processor || 'Brompton_SX40').singleBoxes : 0;

  if(placement === 'wall' && hasDistBox) {
    // Main distribution box horizontal position
    let mainDistBoxPositionFt;
    if(distBoxMainHorizPos === 'sr') {
      mainDistBoxPositionFt = 2 * panelWidthFt;
    } else if(distBoxMainHorizPos === 'sl') {
      mainDistBoxPositionFt = wallWidthFt - 2 * panelWidthFt;
    } else {
      mainDistBoxPositionFt = wallWidthFt / 2;
    }
    const mainDistBoxCol = Math.round(mainDistBoxPositionFt / panelWidthFt);

    // Main dist box row based on vertical position
    const mainDistBoxRow = (distBoxMainVert === 'bottom') ? effectivePh - 1 : 0;
    const mainDistBoxCenterVertFt = (mainDistBoxRow + 0.5) * panelHeightFt;

    // Primary data cables from main dist box to each data line entry
    for(const dl of dataLineIndexes(mainPoints)) {
      const entry = mainPoints[dl];
      if(!entry) continue;

      const panelCenterFt = (entry.col + 0.5) * panelWidthFt;
      const panelCenterVertFt = (entry.row + 0.5) * panelHeightFt;

      const detourPanels = calculateKnockoutDetour(mainDistBoxCol, mainDistBoxRow, entry.col, entry.row, deletedPanelsSet, pw, effectivePh);
      const hDist = Math.abs(panelCenterFt - mainDistBoxPositionFt);
      const vDist = Math.abs(panelCenterVertFt - mainDistBoxCenterVertFt);
      const directManhattan = Math.abs(entry.col - mainDistBoxCol) + Math.abs(entry.row - mainDistBoxRow);
      const extraDetour = (detourPanels - directManhattan);
      const extraDetourFt = extraDetour > 0 ? extraDetour * ((panelWidthFt + panelHeightFt) / 2) : 0;

      const totalFt = hDist + vDist + extraDetourFt;
      dataCables.push({
        lineIndex: dl + 1,
        lengthFt: Math.round(totalFt * 10) / 10,
        roundedFt: roundUpToStandard(totalFt),
        type: 'cat6a'
      });
    }

    // Backup distribution box horizontal position (independent)
    let backupDistBoxPositionFt;
    if(distBoxBackupHorizPos === 'sr') {
      backupDistBoxPositionFt = 2 * panelWidthFt;
    } else if(distBoxBackupHorizPos === 'sl') {
      backupDistBoxPositionFt = wallWidthFt - 2 * panelWidthFt;
    } else {
      backupDistBoxPositionFt = wallWidthFt / 2;
    }
    const backupDistBoxCol = Math.round(backupDistBoxPositionFt / panelWidthFt);

    // Backup data cables — from backup dist box position (may differ both H and V)
    if(redundancy) {
      const backupDistBoxRow = (distBoxBackupVert === 'bottom') ? effectivePh - 1 : 0;
      const backupDistBoxCenterVertFt = (backupDistBoxRow + 0.5) * panelHeightFt;

      for(const dl of dataLineIndexes(backupPoints)) {
        const entry = backupPoints[dl];
        if(!entry) continue;

        const panelCenterFt = (entry.col + 0.5) * panelWidthFt;
        const panelCenterVertFt = (entry.row + 0.5) * panelHeightFt;

        const detourPanels = calculateKnockoutDetour(backupDistBoxCol, backupDistBoxRow, entry.col, entry.row, deletedPanelsSet, pw, effectivePh);
        const hDist = Math.abs(panelCenterFt - backupDistBoxPositionFt);
        const vDist = Math.abs(panelCenterVertFt - backupDistBoxCenterVertFt);
        const directManhattan = Math.abs(entry.col - backupDistBoxCol) + Math.abs(entry.row - backupDistBoxRow);
        const extraDetour = (detourPanels - directManhattan);
        const extraDetourFt = extraDetour > 0 ? extraDetour * ((panelWidthFt + panelHeightFt) / 2) : 0;

        const totalFt = hDist + vDist + extraDetourFt;
        dataCables.push({
          lineIndex: dl + 1,
          lengthFt: Math.round(totalFt * 10) / 10,
          roundedFt: roundUpToStandard(totalFt),
          type: 'cat6a',
          backup: true
        });
      }
    }

    // Trunk cables — main and backup can have different lengths based on both H and V position
    const mainDistBoxHorizFt = Math.abs(mainDistBoxPositionFt - dropPointFt);
    const backupDistBoxHorizFt = Math.abs(backupDistBoxPositionFt - dropPointFt);

    // Main trunk: top route uses dropToFloorFt (includes pick), bottom route skips pick
    const mainTrunkFt = (distBoxMainVert === 'bottom')
      ? mainDistBoxHorizFt + wallToFloor + processorToWall
      : mainDistBoxHorizFt + dropToFloorFt + processorToWall;

    // Backup trunk
    const backupTrunkFt = (distBoxBackupVert === 'bottom')
      ? backupDistBoxHorizFt + wallToFloor + processorToWall
      : backupDistBoxHorizFt + dropToFloorFt + processorToWall;

    for(let b = 0; b < distributionBoxCount; b++) {
      const isBackupBox = pairedBoxes && redundancy && b >= distributionBoxCount / 2;
      const trunkFt = isBackupBox ? backupTrunkFt : mainTrunkFt;
      const mainType = trunkFt > 200 ? 'fiber' : 'cat6a';
      distBoxCables.push({
        boxIndex: b + 1,
        lengthFt: Math.round(trunkFt * 10) / 10,
        roundedFt: roundUpToStandard(trunkFt),
        type: mainType,
        label: isBackupBox ? 'backup' : 'main'
      });
      if(pairedBoxes || b >= backedUpBoxes) continue;
      const backupType = backupTrunkFt > 200 ? 'fiber' : 'cat6a';
      distBoxCables.push({
        boxIndex: b + 1,
        lengthFt: Math.round(backupTrunkFt * 10) / 10,
        roundedFt: roundUpToStandard(backupTrunkFt),
        type: backupType,
        label: 'backup'
      });
    }
  } else {
    // Dist box is not on the wall: data cables run from entry panel → wall edge → drop → floor →
    // equipment. The equipment is the processor ('proc'), or the remote XD sitting closer to the
    // wall on the floor ('remote') — same route, different end point.
    const floorRunFt = isRemoteXd ? xdToWall : processorToWall;

    // Main cables run to each line's first panel; with redundancy the backups run the
    // same route to each line's last panel.
    const floorRoutePasses = redundancy ? [[mainPoints, false], [backupPoints, true]] : [[mainPoints, false]];
    for(const [points, isBackup] of floorRoutePasses) for(const dl of dataLineIndexes(points)) {
      const entry = points[dl];
      if(!entry) continue;

      // Entry panel center position in feet
      const entryHFt = (entry.col + 0.5) * panelWidthFt;
      const entryVFt = (entry.row + 0.5) * panelHeightFt;
      const isBottomEntry = entry.row >= effectivePh / 2;

      // Horizontal run along wall edge: entry column → drop point
      const wallHorizFt = Math.abs(entryHFt - dropPointFt);

      let totalFt;
      if(isBottomEntry) {
        // Route: panel → wall bottom → along bottom → floor → processor
        const panelToBottomFt = wallHeightFt - entryVFt;
        totalFt = panelToBottomFt + wallHorizFt + wallToFloor + floorRunFt;
      } else {
        // Route: panel → wall top → along top → drop → pick → floor → processor
        const panelToTopFt = entryVFt;
        totalFt = panelToTopFt + wallHorizFt + dropToFloorFt + floorRunFt;
      }

      // Add knockout detour if applicable
      const dropCol = dropPos === 'sr' ? pw - 1 : (dropPos === 'sl' ? 0 : Math.floor(pw / 2));
      const entryRow = isBottomEntry ? effectivePh - 1 : 0;
      const directManhattan = Math.abs(entry.col - dropCol) + Math.abs(entry.row - entryRow);
      const detourPanels = calculateKnockoutDetour(dropCol, entryRow, entry.col, entry.row, deletedPanelsSet, pw, effectivePh);
      const extraDetour = detourPanels - directManhattan;
      const extraDetourFt = extraDetour > 0 ? extraDetour * ((panelWidthFt + panelHeightFt) / 2) : 0;
      totalFt += extraDetourFt;

      const cable = {
        lineIndex: dl + 1,
        lengthFt: Math.round(totalFt * 10) / 10,
        roundedFt: roundUpToStandard(totalFt),
        type: 'cat6a'
      };
      if(isBackup) cable.backup = true;
      dataCables.push(cable);
    }

    // Remote box: trunks from the processor out to the box, as above. Backup boxes sit
    // right beside the main ones, so every trunk is the same length.
    if(isRemoteXd) {
      const trunkType = xdToProcessor > 200 ? 'fiber' : 'cat6a';
      const pushTrunk = (b, label) => distBoxCables.push({
        boxIndex: b + 1,
        lengthFt: Math.round(xdToProcessor * 10) / 10,
        roundedFt: roundUpToStandard(xdToProcessor),
        type: trunkType,
        label: label
      });
      for(let b = 0; b < distributionBoxCount; b++) {
        if(pairedBoxes) {
          pushTrunk(b, (redundancy && b >= distributionBoxCount / 2) ? 'backup' : 'main');
        } else {
          pushTrunk(b, 'main');
          if(b < backedUpBoxes) pushTrunk(b, 'backup');
        }
      }
    }
  }

  // ---- C. Knockout Bridge Cables ----
  // When knockouts create gaps between consecutive panels in a data line,
  // a longer cable is needed to bridge the gap (data cross jumper)
  const knockoutBridgeCables = [];

  // A drawn line is only bridged while it stays on this screen
  const drawnFrom = dataLineIndexes(dataLinePanelOrdering).length - drawn.length;
  const chains = dataLineIndexes(dataLinePanelOrdering).flatMap((line, i) => {
    const panels = dataLinePanelOrdering[line];
    if(i < drawnFrom) return [[line, panels]];
    let from = 0;
    return drawn[i - drawnFrom].segments.map(segment => { from += segment.length; return [line, panels.slice(from - segment.length, from)]; });
  });

  for(const [dlIndex, panels] of chains) {
    if(panels.length < 2) continue;

    for(let i = 1; i < panels.length; i++) {
      const prev = panels[i - 1];
      const curr = panels[i];

      // Check if panels are physically adjacent (same column vertically adjacent, or column transition at boundary)
      const colDiff = Math.abs(curr.col - prev.col);
      const rowDiff = Math.abs(curr.row - prev.row);
      const isAdjacent = isFree ? freePanelsTouch(prev, curr)
                       : ((colDiff === 0 && rowDiff === 1) ||
                         (colDiff === 1 && rowDiff === 0));

      if(!isAdjacent) {
        // Non-adjacent panels — need a bridge cable
        // Calculate physical distance between panel centers
        const hDist = Math.abs((curr.col + 0.5) * panelWidthFt - (prev.col + 0.5) * panelWidthFt);
        const vDist = Math.abs((curr.row + 0.5) * panelHeightFt - (prev.row + 0.5) * panelHeightFt);
        const bridgeFt = hDist + vDist + cablePick;

        knockoutBridgeCables.push({
          dataLine: parseInt(dlIndex) + 1,
          fromPanel: prev.label || `${prev.col + 1},${prev.row + 1}`,
          toPanel: curr.label || `${curr.col + 1},${curr.row + 1}`,
          lengthFt: Math.round(bridgeFt * 10) / 10,
          roundedFt: roundUpToStandard(bridgeFt)
        });
      }
    }
  }

  // ---- D. Totals ----
  const fiberCount = distBoxCables.filter(c => c.type === 'fiber').length;
  const cat6aDistBoxCount = distBoxCables.filter(c => c.type === 'cat6a').length;

  const result = {
    socaCables,
    dataCables,
    distBoxCables,
    knockoutBridgeCables,
    serverCable: {lengthFt: sourceFeed.distance, name: sourceFeed.name},
    wallHeightFt: Math.round(wallHeightFt * 10) / 10,
    wallWidthFt: Math.round(wallWidthFt * 10) / 10,
    inputs: {wallToFloor, distroToWall, processorToWall, cablePick, xdPlacement: placement, xdToProcessor, xdToWall},
    entryPoints,
    exitPoints,
    dataStartDir: data.dataStartDir || 'top',
    dataLines,
    totals: {
      socaCount: socaCables.length,
      dataCount: dataCables.length,
      knockoutBridgeCount: knockoutBridgeCables.length,
      distBoxCableCount: distBoxCables.length,
      fiberCount,
      cat6aCount: dataCables.length + cat6aDistBoxCount
    }
  };

  // Store in calculatedData
  screen.calculatedData.cabling = result;
  return result;
}

// ==================== GEAR VIEW FUNCTIONS ====================
let gearActiveScreenId = null;

function saveGearCablingInputs(screenId) {
  if(!screens[screenId] || !screens[screenId].data) return;
  const data = screens[screenId].data;
  const wallToFloorEl = document.getElementById('wallToFloor');
  const distroToWallEl = document.getElementById('distroToWall');
  const processorToWallEl = document.getElementById('processorToWall');
  const cablePickEl = document.getElementById('cablePick');
  const xdToProcessorEl = document.getElementById('xdToProcessor');
  const xdToWallEl = document.getElementById('xdToWall');

  if(wallToFloorEl) data.wallToFloor = readCableInput(wallToFloorEl, CABLE_INPUT_DEFAULTS.wallToFloor, data.wallToFloor);
  if(distroToWallEl) data.distroToWall = readCableInput(distroToWallEl, CABLE_INPUT_DEFAULTS.distroToWall, data.distroToWall);
  if(processorToWallEl) data.processorToWall = readCableInput(processorToWallEl, CABLE_INPUT_DEFAULTS.processorToWall, data.processorToWall);
  if(cablePickEl) data.cablePick = readCableInput(cablePickEl, CABLE_INPUT_DEFAULTS.cablePick, data.cablePick);
  if(xdToProcessorEl) data.xdToProcessor = readCableInput(xdToProcessorEl, CABLE_INPUT_DEFAULTS.xdToProcessor, data.xdToProcessor);
  if(xdToWallEl) data.xdToWall = readCableInput(xdToWallEl, CABLE_INPUT_DEFAULTS.xdToWall, data.xdToWall);
}

function loadGearCablingInputs(screenId) {
  if(!screens[screenId] || !screens[screenId].data) return;
  const data = screens[screenId].data;
  const wallToFloorEl = document.getElementById('wallToFloor');
  const distroToWallEl = document.getElementById('distroToWall');
  const processorToWallEl = document.getElementById('processorToWall');
  const cablePickEl = document.getElementById('cablePick');
  const xdToProcessorEl = document.getElementById('xdToProcessor');
  const xdToWallEl = document.getElementById('xdToWall');

  if(wallToFloorEl) wallToFloorEl.value = cableInputValue(data.wallToFloor, CABLE_INPUT_DEFAULTS.wallToFloor);
  if(distroToWallEl) distroToWallEl.value = cableInputValue(data.distroToWall, CABLE_INPUT_DEFAULTS.distroToWall);
  if(processorToWallEl) processorToWallEl.value = cableInputValue(data.processorToWall, CABLE_INPUT_DEFAULTS.processorToWall);
  loadSourceFeedIntoCableTab(screenId);
  if(cablePickEl) cablePickEl.value = cableInputValue(data.cablePick, CABLE_INPUT_DEFAULTS.cablePick);
  if(xdToProcessorEl) xdToProcessorEl.value = cableInputValue(data.xdToProcessor, CABLE_INPUT_DEFAULTS.xdToProcessor);
  if(xdToWallEl) xdToWallEl.value = cableInputValue(data.xdToWall, CABLE_INPUT_DEFAULTS.xdToWall);

  // Update toggle button states
  const dropPos = data.cableDropPosition || 'behind';
  cableDropPosition = dropPos;
  document.getElementById('cableDropBehindBtn').classList.toggle('active', dropPos === 'behind');
  document.getElementById('cableDropSRBtn').classList.toggle('active', dropPos === 'sr');
  document.getElementById('cableDropSLBtn').classList.toggle('active', dropPos === 'sl');

  const powerPos = data.powerInPosition || 'top';
  powerInPosition = powerPos;
  document.getElementById('powerInTopBtn').classList.toggle('active', powerPos === 'top');
  document.getElementById('powerInBottomBtn').classList.toggle('active', powerPos === 'bottom');

  xdPlacement = resolveXdPlacement(data);
  if (typeof updateXdPlacementUI === 'function') updateXdPlacementUI(xdPlacement);
  if (typeof updateXdPlacementAvailability === 'function') updateXdPlacementAvailability();

  distBoxMainHorizPosition = data.distBoxMainHorizPosition || data.distBoxHorizPosition || 'center';
  document.getElementById('distBoxMainHorizSRBtn')?.classList.toggle('active', distBoxMainHorizPosition === 'sr');
  document.getElementById('distBoxMainHorizCBtn')?.classList.toggle('active', distBoxMainHorizPosition === 'center');
  document.getElementById('distBoxMainHorizSLBtn')?.classList.toggle('active', distBoxMainHorizPosition === 'sl');

  distBoxBackupHorizPosition = data.distBoxBackupHorizPosition || data.distBoxHorizPosition || 'center';
  document.getElementById('distBoxBackupHorizSRBtn')?.classList.toggle('active', distBoxBackupHorizPosition === 'sr');
  document.getElementById('distBoxBackupHorizCBtn')?.classList.toggle('active', distBoxBackupHorizPosition === 'center');
  document.getElementById('distBoxBackupHorizSLBtn')?.classList.toggle('active', distBoxBackupHorizPosition === 'sl');

  distBoxMainVertPosition = data.distBoxMainVertPosition || 'top';
  document.getElementById('distBoxMainTopBtn')?.classList.toggle('active', distBoxMainVertPosition === 'top');
  document.getElementById('distBoxMainBottomBtn')?.classList.toggle('active', distBoxMainVertPosition === 'bottom');

  distBoxBackupVertPosition = data.distBoxBackupVertPosition || 'top';
  document.getElementById('distBoxBackupTopBtn')?.classList.toggle('active', distBoxBackupVertPosition === 'top');
  document.getElementById('distBoxBackupBottomBtn')?.classList.toggle('active', distBoxBackupVertPosition === 'bottom');

  cableRearViewEnabled = data.cableRearView || false;
  document.getElementById('cableFrontViewBtn')?.classList.toggle('active', !cableRearViewEnabled);
  document.getElementById('cableRearViewBtn')?.classList.toggle('active', cableRearViewEnabled);
}

function initGearView() {
  // Default to currentScreenId if not set or invalid
  if(!gearActiveScreenId || !screens[gearActiveScreenId]) {
    gearActiveScreenId = currentScreenId;
  }

  renderGearScreenTabs();
  generateGearList();
}

// Screen tabs matching the Complex page's, grouped by block the same way
function renderGearScreenTabs() {
  const togglesContainer = document.getElementById('gearScreenToggles');
  const html = screenTabsHtml(gearActiveScreenId, screenId => {
    const screen = screens[screenId];
    const isActive = screenId === gearActiveScreenId;
    return `<div class="screen-tab ${isActive ? 'active' : ''}" onclick="switchGearScreen('${screenId}')">` +
      `<span class="screen-tab-name">${escapeHtml(screen.name)}</span>` +
      `</div>`;
  });

  // Use a screen-tabs wrapper like the main screen tabs
  let tabsWrapper = togglesContainer.querySelector('.screen-tabs');
  if(!tabsWrapper) {
    tabsWrapper = document.createElement('div');
    tabsWrapper.className = 'screen-tabs';
    togglesContainer.appendChild(tabsWrapper);
  }
  tabsWrapper.innerHTML = html;
}

function switchGearScreen(screenId) {
  if(screenId === gearActiveScreenId) return;
  // Save cabling inputs from DOM to the old screen's data
  saveGearCablingInputs(gearActiveScreenId);
  // Switch to new screen
  gearActiveScreenId = screenId;
  // Load new screen's cabling inputs into DOM
  loadGearCablingInputs(screenId);
  // Re-render tabs and gear list
  initGearView();
}

function generateGearList() {
  const gearListContainer = document.getElementById('gearListContainer');
  const gearListContent = document.getElementById('gearListContent');

  if(!gearListContainer || !gearListContent) return;

  // Use active gear screen if on gear tab, otherwise show all
  const allScreenIds = getScreenIdsInOrder();
  const screenIds = (typeof currentAppMode !== 'undefined' && currentAppMode === 'gear' && gearActiveScreenId && screens[gearActiveScreenId])
    ? [gearActiveScreenId]
    : allScreenIds;

  // Build gear data from shared module
  const gearData = buildGearListData(screenIds);

  // Helpers
  const subTypeSpacer = '<div style="margin-top: 10px;"></div>';
  const gearLine = (label, value) => {
    if(value === 0 || value === '' || value === null || value === undefined || value === '0') return '';
    // If value is a number, format as "countx label" — otherwise keep as "label value" for pre-formatted strings
    if(typeof value === 'number') {
      const cleanLabel = label.replace(/:$/, '').trim(); // Remove trailing colon
      return `<div style="margin-left: 12px; color: #fff;">${value} x ${cleanLabel}</div>`;
    }
    return `<div style="margin-left: 12px;"><span style="color: #fff;">${label}</span> ${value}</div>`;
  };

  let html = '<div style="font-size: 13px;">';

  gearData.screens.forEach(sd => {
    const eq = sd.equipment;
    const dc = sd.dataCables;
    const pc = sd.powerCables;
    const p2d = sd.processorToDistBox;
    // --- BEGIN PER-SCREEN CONTAINER ---
    const gearScreenColor = safeColor(sd.screenColor);
    html += `<div style="background: var(--comic-panel); border: 1px solid ${gearScreenColor}; border-radius: 2px; padding: 16px; padding-top: 28px; margin-bottom: 16px; margin-top: 12px; overflow: visible; position: relative; box-shadow: 4px 4px 0px 0px rgba(0,0,0,1);">`;
    html += `<div style="position: absolute; top: -16px; left: 16px; background: #1a1a1a; border: 1px solid ${gearScreenColor}; padding: 4px 10px; font-family: 'Bangers', cursive; font-size: 16px; letter-spacing: 1.5px; text-transform: uppercase; color: ${gearScreenColor}; transform: rotate(-2deg); text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000;">${escapeHtml(sd.screenName)}</div>`;
    // Export button lives inside the screen's own box, so it exports that screen —
    // the gear tab's active screen is not necessarily currentScreenId.
    html += `<button type="button" class="view-export-btn" onclick="exportViewPdf('gearList', '${escapeHtml(sd.screenId)}')" title="Export this screen's gear list as PDF" aria-label="Export this screen's gear list as PDF"><span class="material-symbols-outlined">ios_share</span></button>`;

    const rig = sd.rigging;
    const gs = sd.groundSupport;
    const fh = sd.floorHardware;

    // === EQUIPMENT ===
    let colEquipment = gearHeaderHtml('Equipment');
    if(eq.isFirstScreenInGroup && eq.processorCount > 0) {
      colEquipment += `<div style="margin-left: 12px; color: #fff;">Processor:</div>`;
      colEquipment += `<div style="margin-left: 24px; color: #fff;">${eq.processorCount} x ${escapeHtml(eq.processorName)}</div>`;
      if(eq.distBoxCount > 0) {
        colEquipment += `<div style="margin-left: 24px; color: #fff;">${eq.distBoxCount} x ${escapeHtml(eq.distBoxName)}</div>`;
      }
    } else if(eq.referencesScreenName) {
      colEquipment += `<div style="margin-left: 12px; color: #fff;">Processor:</div>`;
      colEquipment += `<div style="margin-left: 24px; color: #fff;">See ${escapeHtml(eq.referencesScreenName)}</div>`;
    }
    colEquipment += `<div style="margin-left: 12px; color: #fff;">Panels:</div>`;
    if(eq.panelLines) {
      eq.panelLines.forEach(line => {
        colEquipment += `<div style="margin-left: 24px; color: #fff;">${line.count} x ${escapeHtml(line.brand)} ${escapeHtml(line.name)}</div>`;
      });
    } else {
      colEquipment += `<div style="margin-left: 24px; color: #fff;">${eq.activeFullPanels} x ${escapeHtml(eq.panelBrand)} ${escapeHtml(eq.panelName)}</div>`;
    }
    if(eq.activeHalfPanels > 0) {
      colEquipment += `<div style="margin-left: 12px; color: #fff;">Half Panels:</div>`;
      colEquipment += `<div style="margin-left: 24px; color: #fff;">${eq.activeHalfPanels} x ${escapeHtml(eq.panelBrand)} ${escapeHtml(eq.halfPanelName)}</div>`;
    }
    (eq.extraPanelLines || []).forEach(line => {
      colEquipment += `<div style="margin-left: 24px; color: #fff;">${line.count} x ${escapeHtml(eq.panelBrand)} ${escapeHtml(line.name)}</div>`;
    });

    // === RIGGING HARDWARE ===
    let colRigging = '';
    if(rig.hasRigging || rig.shackles > 0 || rig.cheeseye > 0) {
      colRigging += gearHeaderHtml('Rigging Hardware');
      colRigging += gearLine('1W Bumpers:', rig.bumper1w);
      colRigging += gearLine('2W Bumpers:', rig.bumper2w);
      colRigging += gearLine('4W Bumpers:', rig.bumper4w);
      colRigging += gearLine('4W Connecting Plates:', rig.plates4way);
      colRigging += gearLine('2W Connecting Plates:', rig.plates2way);
      colRigging += gearLine('5/8" Shackles:', rig.shackles);
      colRigging += gearLine('Cheeseye:', rig.cheeseye);
    }

    // === GROUND SUPPORT ===
    let colGround = '';
    if(gs.hasGS) {
      colGround += gearHeaderHtml('Ground Support');
      colGround += gearLine('Rear Truss:', gs.rearTruss);
      colGround += gearLine('Base Truss:', gs.baseTruss);
      colGround += gearLine('Bridge Clamps:', gs.bridgeClamps);
      colGround += gearLine('Rear Bridge Adapter:', gs.rearBridgeAdapters);
      colGround += gearLine('Sandbags:', gs.sandbags);
      colGround += gearLine('Swivel Cheeseborough:', gs.swivelCheeseboroughs);
      colGround += gearLine(`Pipes${gs.pipeLengthStr || ''}:`, gs.pipes);
    }

    // === FLOOR HARDWARE ===
    let colFloor = '';
    if(fh.hasFloorFrames) {
      colFloor += gearHeaderHtml('Floor Hardware');
      colFloor += gearLine('3×2 Frame:', fh.frame3x2);
      colFloor += gearLine('2×2 Frame:', fh.frame2x2);
      colFloor += gearLine('2×1 Frame:', fh.frame2x1);
      colFloor += gearLine('1×1 Frame:', fh.frame1x1);
    }

    // === DATA CABLES ===
    let colData = gearHeaderHtml('Data Cables');
    if(dc.jumperCount > 0) {
      colData += gearLine(`Jumpers ${cableJumperLabel(dc.dataJumperLen)}:`, dc.jumperCount);
    }
    if(dc.crossJumperLen && dc.crossJumperCount > 0) {
      colData += gearLine(`Cross Jumpers ${cableJumperLabel(dc.crossJumperLen)}:`, dc.crossJumperCount);
    }
    if(dc.jumpersBuiltin && dc.cat5CouplerCount > 0) {
      colData += gearLine('Cat5 Couplers:', dc.cat5CouplerCount);
    }
    // Dynamic Cat6 cable lengths
    const cat6Lengths = Object.entries(dc.cat6ByLength).sort((a,b) => a[0] - b[0]);
    if(cat6Lengths.length > 0 && (dc.jumperCount > 0 || (dc.crossJumperLen && dc.crossJumperCount > 0))) {
      colData += subTypeSpacer;
    }
    if(cat6Lengths.length > 0) {
      for(const [len, count] of cat6Lengths) {
        colData += `<div style="margin-left: 12px; color: #fff;">${count} x ${cableLenLabel(len)} Cat6</div>`;
      }
      // Detail dropdown
      if(dc.cableDetail.length > 0 || dc.knockoutDetail.length > 0) {
        colData += `<details style="margin-left: 12px; margin-top: 4px;"><summary style="cursor: pointer; color: #fff; font-size: 12px;">Detail</summary>`;
        dc.cableDetail.forEach(c => {
          const _lineNo = (typeof dataLineDisplayNumber === 'function')
            ? dataLineDisplayNumber(sd.screenId, c.lineIndex) : c.lineIndex;
          colData += `<div style="margin-left: 12px; font-size: 12px; color: #fff;">Line ${_lineNo}${c.backup ? ' Backup' : ''}: ${cableLabel(c.lengthFt)} → ${cableLenLabel(c.roundedFt)}</div>`;
        });
        dc.knockoutDetail.forEach(c => {
          colData += `<div style="margin-left: 12px; font-size: 12px; color: #fff;">Knockout ${c.index + 1} (P${c.fromPanel} → P${c.toPanel}): ${cableLabel(c.lengthFt)} → ${cableLenLabel(c.roundedFt)}</div>`;
        });
        colData += `</details>`;
      }
    }
    // Processor → dist box trunks sit with the data cables, as in the combined gear list
    if(p2d.count > 0) {
      colData += subTypeSpacer;
      colData += `<div style="margin-left: 12px; color: #fff;">Processor → Dist Box:</div>`;
      colData += `<div style="margin-left: 24px; color: #fff;">${p2d.count} x ${p2d.cableType} ${cableLenLabel(p2d.cableLength)}</div>`;
      if(p2d.cableType === 'Fiber') {
        colData += `<div style="margin-left: 24px; color: #e040fb; font-size: 12px;">(Fiber required: distance > ${cableLabel(200)})</div>`;
      }
    }

    // === POWER CABLES ===
    let colPower = gearHeaderHtml('Power Cables');
    if(pc.jumperCount > 0) {
      colPower += gearLine(`Jumpers ${cableJumperLabel(pc.powerJumperLen)}:`, pc.jumperCount);
    }
    if(pc.jumperCount > 0) colPower += subTypeSpacer;
    colPower += gearLine('Soca Splays:', pc.socaSplays);
    // Dynamic SOCA cable lengths
    const socaLengths = Object.entries(pc.socaByLength).sort((a,b) => a[0] - b[0]);
    for(const [len, count] of socaLengths) {
      colPower += `<div style="margin-left: 12px; color: #fff;">${count} x ${cableLenLabel(len)} Soca</div>`;
    }
    // True1 cables
    if(socaLengths.length > 0 || pc.socaSplays > 0) colPower += subTypeSpacer;
    colPower += gearLine(`${cableLenLabel(cableKit().true1.true1_25)} True1:`, pc.true1_25);
    colPower += gearLine(`${cableLenLabel(cableKit().true1.true1_10)} True1:`, pc.true1_10);
    colPower += gearLine(`${cableLenLabel(cableKit().true1.true1_5)} True1:`, pc.true1_5);
    colPower += gearLine('True1 Twofer:', pc.true1Twofer);
    // SOCA detail dropdown
    if(pc.socaDetail.length > 0) {
      colPower += `<details style="margin-left: 12px; margin-top: 4px;"><summary style="cursor: pointer; color: #fff; font-size: 12px;">Detail</summary>`;
      pc.socaDetail.forEach(s => {
        colPower += `<div style="margin-left: 12px; font-size: 12px; color: #fff;">SOCA ${s.index}: ${cableLabel(s.lengthFt)} → ${cableLenLabel(s.roundedFt)}</div>`;
      });
      colPower += `</details>`;
    }

    html += gearSectionsHtml(colEquipment, colRigging, colGround, colFloor, colData, colPower);

    // System and Spares cover the whole project, so they show here only when the
    // project is a single screen; with more, they live in the combined view.
    if(allScreenIds.length === 1) html += gearSystemSparesHtml(allScreenIds);

    html += `</div>`; // close per-screen container
  });

  html += '</div>';

  gearListContent.innerHTML = html;
  // Only show container if we're on the gear tab
  if(typeof currentMobileView !== 'undefined' && currentMobileView === 'gear') {
    gearListContainer.style.display = 'block';
  }

  // Grey out the Dist Box row when this screen's processor has no box
  if(typeof updateXdPlacementAvailability === 'function') updateXdPlacementAvailability();

  // Render cable layout diagram for the active gear screen
  if(typeof renderCableDiagram === 'function') {
    const diagramScreenId = (typeof currentAppMode !== 'undefined' && currentAppMode === 'gear' && gearActiveScreenId && screens[gearActiveScreenId])
      ? gearActiveScreenId : currentScreenId;
    renderCableDiagram(diagramScreenId);
  }
}
