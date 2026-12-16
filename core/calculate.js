// ==================== CALCULATION ENGINE ====================
// syncFromPanels, syncFromSize, calculate(), resetCalculator,
// generateLayout dispatcher, and related helpers.

// Panel counts are the single source of truth for the grid. Wall size and pixel dimensions are
// entry-and-display representations derived from them - they can never reshape the wall. Editing
// a size or pixel value snaps to the nearest whole panel and writes the panel count; the typed
// value stays in the field and the snapped reality is shown beneath it.

// Half of the 2dp precision the wall size fields display - anything smaller is a rounding artifact
// of the round trip, not a real difference the user should see flagged.
const DIM_EPSILON = 0.005;

// Panels -> wall size. Leaves the pixel fields alone (a pixel edit may be in progress).
function syncWallSizeFromPanels(){
  const allPanels = getAllPanels();
  const p=allPanels[document.getElementById('panelType').value];
  if(!p) return;
  const units = displayLengthUnit; // Use global unit setting
  const pw = parseInt(document.getElementById('panelsWide').value) || 0;
  const ph = parseInt(document.getElementById('panelsHigh').value) || 0;
  const wallWidthEl = document.getElementById('wallWidth');
  const wallHeightEl = document.getElementById('wallHeight');
  if(wallWidthEl)  wallWidthEl.value  = (pw > 0 && p.width_m)  ? fromMeters(pw * p.width_m, units).toFixed(2) : '';
  if(wallHeightEl) wallHeightEl.value = (ph > 0 && p.height_m) ? fromMeters(ph * p.height_m, units).toFixed(2) : '';
}

// Panels -> pixels. Leaves the wall size alone (a size edit may be in progress).
function syncPixelsFromPanels(){
  const allPanels = getAllPanels();
  const p=allPanels[document.getElementById('panelType').value];
  if(!p || !p.res_x || !p.res_y) return;
  const pw = parseInt(document.getElementById('panelsWide').value) || 0;
  const ph = parseInt(document.getElementById('panelsHigh').value) || 0;
  const pixelsWideEl = document.getElementById('pixelsWide');
  const pixelsHighEl = document.getElementById('pixelsHigh');
  if(pixelsWideEl) pixelsWideEl.value = pw > 0 ? pw * p.res_x : '';
  if(pixelsHighEl) pixelsHighEl.value = ph > 0 ? ph * p.res_y : '';
}

// The one "re-derive everything from the source of truth" call: rewrites both the wall size and
// the pixel fields to the exact values for the current panel counts, which clears both hints.
function syncFromPanels(){
  syncWallSizeFromPanels();
  syncPixelsFromPanels();
  updateDimensionHints();
}

// With the lock on, fill the field the user is NOT typing in - in that row's own terms, so the
// value being typed is never rewritten underneath them. applyAspectRatioLock() does the same job
// for the Panels row, but it works in panel counts and re-derives everything from them, which
// would clobber the wall size or pixel value mid-keystroke.
function applyAspectToRow(row, driver){
  const aspect = getAspectRatioValue(); // width/height, or null when the lock is off
  if(!aspect) return;
  const ids = row === 'size' ? ['wallWidth', 'wallHeight'] : ['pixelsWide', 'pixelsHigh'];
  const di = driver === 'height' ? 1 : 0;
  const drivenEl = document.getElementById(ids[di]);
  const otherEl = document.getElementById(ids[1 - di]);
  if(!drivenEl || !otherEl) return;

  // Under the lock the pair is a single entry, so emptying one empties the other - the same way
  // clearing Panels Wide clears Panels High.
  if(drivenEl.value === ''){ otherEl.value = ''; return; }

  const v = parseFloat(drivenEl.value) || 0;
  if(v <= 0) return;
  const other = driver === 'width' ? v / aspect : v * aspect;
  otherEl.value = row === 'size' ? other.toFixed(2) : Math.max(1, Math.round(other));
}

// Wall size -> panels, snapped to the nearest whole panel. The typed size deliberately stays in
// the field - it is the size the user is designing to - and updateDimensionHints() shows what
// will actually be built. Clearing a size field clears the panel count it drives, so emptying
// the row empties the wall.
function syncFromSize(){
  const allPanels = getAllPanels();
  const p=allPanels[document.getElementById('panelType').value];
  if(!p || !p.width_m || !p.height_m) return;
  const units = displayLengthUnit; // Use global unit setting
  const wRaw = document.getElementById('wallWidth').value;
  const hRaw = document.getElementById('wallHeight').value;
  const panelsWideEl = document.getElementById('panelsWide');
  const panelsHighEl = document.getElementById('panelsHigh');

  const w = parseFloat(wRaw) || 0;
  const h = parseFloat(hRaw) || 0;
  if(panelsWideEl && (wRaw === '' || w > 0)) {
    panelsWideEl.value = wRaw === '' ? '' : Math.max(1, Math.round(toMeters(w, units) / p.width_m));
  }
  if(panelsHighEl && (hRaw === '' || h > 0)) {
    panelsHighEl.value = hRaw === '' ? '' : Math.max(1, Math.round(toMeters(h, units) / p.height_m));
  }

  syncPixelsFromPanels();
  updateDimensionHints();
}

// Convert pixel inputs -> nearest whole panels. driver ('width'|'height') is the field the user
// is typing in; the aspect lock fills the other one. Clearing a pixel field clears the panel
// count it drives, so emptying the row empties the wall.
function applyPixelInput(driver){
  const allPanels = getAllPanels();
  const p=allPanels[document.getElementById('panelType').value];
  if(!p || !p.res_x || !p.res_y) return;
  const pixelsWideEl = document.getElementById('pixelsWide');
  const pixelsHighEl = document.getElementById('pixelsHigh');
  const panelsWideEl = document.getElementById('panelsWide');
  const panelsHighEl = document.getElementById('panelsHigh');

  applyAspectToRow('pixels', driver);

  const pxWRaw = pixelsWideEl.value;
  const pxHRaw = pixelsHighEl.value;
  const pxW = parseFloat(pxWRaw)||0;
  const pxH = parseFloat(pxHRaw)||0;
  if(panelsWideEl && (pxWRaw === '' || pxW > 0)) {
    panelsWideEl.value = pxWRaw === '' ? '' : Math.max(1, Math.round(pxW / p.res_x));
  }
  if(panelsHighEl && (pxHRaw === '' || pxH > 0)) {
    panelsHighEl.value = pxHRaw === '' ? '' : Math.max(1, Math.round(pxH / p.res_y));
  }

  syncWallSizeFromPanels();
  updateDimensionHints();
  initializeBumpers();
  updateWeightDisplay();
  saveCurrentScreenData();
  calculate();
}

// "= 19.69 x 13.12 ft actual" under a row whose typed value does not land on a whole panel.
// Always measured against the current panel counts, so it stays right however they were reached.
function updateDimensionHints(){
  const allPanels = getAllPanels();
  const p=allPanels[document.getElementById('panelType').value];
  const units = displayLengthUnit;
  const pw = parseInt(document.getElementById('panelsWide').value) || 0;
  const ph = parseInt(document.getElementById('panelsHigh').value) || 0;

  const sizeHint = document.getElementById('wallSizeActual');
  if(sizeHint){
    let text = '';
    if(p && p.width_m && p.height_m && pw > 0 && ph > 0){
      const actualW = fromMeters(pw * p.width_m, units);
      const actualH = fromMeters(ph * p.height_m, units);
      const typedW = parseFloat(document.getElementById('wallWidth').value) || 0;
      const typedH = parseFloat(document.getElementById('wallHeight').value) || 0;
      if(Math.abs(typedW - actualW) > DIM_EPSILON || Math.abs(typedH - actualH) > DIM_EPSILON){
        text = '= ' + actualW.toFixed(2) + ' × ' + actualH.toFixed(2) + ' ' + units + ' actual';
      }
    }
    sizeHint.textContent = text;
    sizeHint.style.display = text ? 'block' : 'none';
  }

  const pixelHint = document.getElementById('pixelsActual');
  if(pixelHint){
    let text = '';
    if(p && p.res_x && p.res_y && pw > 0 && ph > 0){
      const actualX = pw * p.res_x, actualY = ph * p.res_y;
      const typedX = parseInt(document.getElementById('pixelsWide').value) || 0;
      const typedY = parseInt(document.getElementById('pixelsHigh').value) || 0;
      if(typedX !== actualX || typedY !== actualY){
        text = '= ' + actualX + ' × ' + actualY + ' px actual';
      }
    }
    pixelHint.textContent = text;
    pixelHint.style.display = text ? 'block' : 'none';
  }
}

// The grid every layout, structure, weight, bumper, canvas and PDF path draws from. Panel counts
// are the only source of truth here. Letting the wall size win - as this used to - reshaped the
// wall behind the inputs whenever the two could disagree (a unit toggle, a panel type change, a
// project saved in the other unit), and reconcileBumpersToWidth() then deleted every bumper that
// no longer fit the phantom width.
function getEffectivePanelCounts(){
  const allPanels = getAllPanels();
  const p=allPanels[document.getElementById('panelType').value];
  if(!p) return {pw:0, ph:0, entered:null, snapped:{wM:0,hM:0}};
  const pw=Math.max(1,parseInt(document.getElementById('panelsWide').value)||1);
  const ph=Math.max(1,parseInt(document.getElementById('panelsHigh').value)||1);
  return {pw, ph, entered:null, snapped:{wM:p.width_m?pw*p.width_m:0, hM:p.height_m?ph*p.height_m:0}};
}

// Resolves how many panels fit on one data line for a screen: the processor's
// pixel capacity at the chosen frame rate / bit depth, unless the user typed an
// override. Shared so the Complex canvas and the Combined canvas cannot disagree
// (the Combined view used to hard-code 48).
// fullPanels/halfPanels (live counts) are only read for the CB5 half-row average and may
// be 0 otherwise.
function resolvePanelsPerDataLine(o) {
  const {panel, halfPanel, processor, frameRate, bitDepth, fullPanels, halfPanels, userMax} = o;
  // Half-column and quarter panels (gridExtraParts), averaged in the same way
  const extraParts = (o.extraParts || []).filter(x => x.panel && x.count > 0);

  const pixelsPerPanel = (panel && panel.res_x && panel.res_y) ? panel.res_x * panel.res_y : (176*176);
  const adjustedCapacity = calculateAdjustedPixelCapacity(processor, frameRate, bitDepth);

  let capacityBasedPanelsPerData;
  if(halfPanels > 0 || extraParts.length) {
    // With half panels, calculate based on average pixels per panel
    const halfPanelPixels = halfPanels > 0 ? halfPanel.res_x * halfPanel.res_y : 0;
    const mainPanelCount = fullPanels; // All live full panels
    const halfPanelCount = halfPanels; // Live half panels
    let totalMixedPanels = mainPanelCount + halfPanelCount;
    let totalPixels = (mainPanelCount * pixelsPerPanel) + (halfPanelCount * halfPanelPixels);
    extraParts.forEach(x => { totalMixedPanels += x.count; totalPixels += x.count * (x.panel.res_x * x.panel.res_y); });
    const avgPixelsPerPanel = totalPixels / totalMixedPanels;
    capacityBasedPanelsPerData = Math.max(1, Math.floor(adjustedCapacity / avgPixelsPerPanel));
  } else {
    capacityBasedPanelsPerData = Math.max(1, Math.floor(adjustedCapacity / pixelsPerPanel));
  }

  // Cap at 500 panels per port (Brompton Tessera hardware limit)
  const MAX_PANELS_PER_PORT = 500;
  capacityBasedPanelsPerData = Math.min(capacityBasedPanelsPerData, MAX_PANELS_PER_PORT);

  // Max panels per data = port capacity based (varies with frame rate + bit depth)
  return userMax > 0 ? userMax : capacityBasedPanelsPerData;
}

function calculateActualDataLines(pw, ph, panelsPerDataLine, startDir, deletedPanelsParam, customAssignmentsParam, split, dataPaths, drawn) {
  // Use per-screen params if provided, otherwise fall back to globals
  const dp = deletedPanelsParam || deletedPanels;
  const cdla = customAssignmentsParam || customDataLineAssignments;

  // One source of truth for which panel lands on which line: getDataLinePanelOrdering,
  // the same walk the data layout, gear list and cable diagram are built from. Counting
  // the lines it produced — rather than taking the highest line number — is what keeps
  // this in step with the layout: a custom assignment can skip ahead (line 9 on a
  // 3-line wall) without adding six lines to the rig.
  // Main lines only; callers reporting a needed count apply the redundancy doubling.
  const ordering = getDataLinePanelOrdering(pw, ph, panelsPerDataLine, startDir, dp, cdla, split, dataPaths, drawn);
  // A line drawn through several screens counts on the one it starts on
  return Object.keys(ordering).length - (drawn || []).filter(piece => !piece.head).length;
}

// True while a run of screens is being recalculated one after another. calculate() then
// leaves out the Canvas tab, gear list and Combined view, which cover the whole project:
// the calculate() that ends the run draws them once.
let isBulkRecalculating = false;

// ---- Share Distro helpers (cross-screen SOCA grouping + continuous numbering) ----
// Screen IDs whose data.sharedDistro is on, in tab order (numeric screen_N suffix, as
// renderScreenTabs sorts them) so the auto-numbering below runs in the order shown.
function sharedDistroGroupIds() {
  if (typeof screens === 'undefined') return [];
  return getScreenIdsInOrder()
    .filter(id => screens[id] && screens[id].data && screens[id].data.sharedDistro);
}

// A screen's SOCAs from its saved data: { distinct: sorted indices, explicit: Set of the
// indices that came from a manual Assign SOCA # rather than the circuit's natural group }.
function sharedDistroScreenSocas(data) {
  const empty = { distinct: [], explicit: new Set() };
  if (typeof resolveScreenPowerInputs !== 'function' || typeof assignCircuits !== 'function' || typeof assignSocas !== 'function') return empty;
  const inp = resolveScreenPowerInputs(data);
  if (!inp) return empty;
  const { panelToCircuit } = assignCircuits(inp.pw, inp.ph, inp.panelsPerCircuit, inp.deletedPanels, inp.customCircuit);
  const panelToSoca = assignSocas(panelToCircuit, inp.customSoca);
  const set = new Set();
  panelToSoca.forEach(idx => set.add(idx));
  return {
    distinct: [...set].sort((a, b) => a - b),
    explicit: (typeof explicitSocaIndices === 'function') ? explicitSocaIndices(panelToCircuit, inp.customSoca) : new Set()
  };
}

// SOCA labelling for the whole shared-distro group: Map<screenId, Map<localSocaIdx,
// labelIdx>>. A manually assigned SOCA keeps the number the user typed (label = its own
// index) — it never moves with tab order or with what other screens do. Only auto-numbered
// SOCAs are handed out sequentially, skipping every number claimed by an explicit
// assignment anywhere in the group, walking group screens in tab order.
// liveOverride = { screenId, distinct, explicit } lets the current screen supply its live
// grouping, since its saved data can lag the DOM.
function sharedDistroLabelPlan(liveOverride) {
  const groupIds = sharedDistroGroupIds();
  const perScreen = new Map();
  const claimed = new Set();

  groupIds.forEach(id => {
    const socas = (liveOverride && liveOverride.screenId === id)
      ? { distinct: liveOverride.distinct || [], explicit: liveOverride.explicit || new Set() }
      : sharedDistroScreenSocas(screens[id].data);
    perScreen.set(id, socas);
    socas.explicit.forEach(idx => claimed.add(idx));
  });

  const plan = new Map();
  const handedOut = new Set();
  let next = 0;
  groupIds.forEach(id => {
    const { distinct, explicit } = perScreen.get(id);
    const m = new Map();
    distinct.forEach(idx => {
      if (explicit.has(idx)) { m.set(idx, idx); return; }
      while (claimed.has(next) || handedOut.has(next)) next++;
      handedOut.add(next);
      m.set(idx, next);
    });
    plan.set(id, m);
  });
  return plan;
}

// Label map for one screen in the shared-distro group, or null when it isn't in the group.
// The current screen's live map (calculatedData.socaLabelMap, built in calculate()) wins —
// renderCombinedView can run from calculate() before saveCurrentScreenData().
function sharedDistroSocaLabelMap(screenId) {
  if (typeof currentScreenId !== 'undefined' && screenId === currentScreenId) {
    const cd = screens[screenId] && screens[screenId].calculatedData;
    if (cd && Array.isArray(cd.socaLabelMap)) return new Map(cd.socaLabelMap);
  }
  const plan = sharedDistroLabelPlan();
  return plan.has(screenId) ? plan.get(screenId) : null;
}

function resetCalculator() {
  // Clear the current screen's stored data so it doesn't get restored
  if(typeof screens !== 'undefined' && typeof currentScreenId !== 'undefined' && screens[currentScreenId]) {
    // Preserve canvas offsets — position is independent of panel configuration
    const savedCanvasX = screens[currentScreenId].data.canvasX || 0;
    const savedCanvasY = screens[currentScreenId].data.canvasY || 0;
    // A split screen is switched on in each of its parts' canvases; the reset screen is
    // whole again, so it stays only on the first part's canvas
    const resetSplit = screens[currentScreenId].data.split;
    if(resetSplit && typeof canvases !== 'undefined') {
      resetSplit.parts.slice(1).forEach(part => {
        const d = canvases[part.canvasId] && canvases[part.canvasId].data;
        if(d && d.screenVisibility) d.screenVisibility[currentScreenId] = false;
      });
      screens[currentScreenId].visible = resetSplit.parts[0].canvasId === currentCanvasId;
    }
    // Reset the screen data to defaults
    screens[currentScreenId].data = {
      panelsWide: '',
      panelsHigh: '',
      wallWidth: '',
      wallHeight: '',
      units: 'ft',
      dimensionMode: 'panels',
      panelType: document.getElementById('panelType').value, // Keep the newly selected panel type
      voltage: 208,
      breaker: 20,
      phase: '3',
      derate: false,
      powerType: 'max',
      maxPanelsPerCircuit: '',
      processor: 'Brompton_SX40',
      frameRate: 60,
      bitDepth: 8,
      maxPanelsPerData: '',
      dataStartDir: 'top',
      showArrows: true,
      dataFlip: false,
      redundancy: true,
      processorRedundancy: false,
      structureType: 'hanging',
      useBumpers: true,
      use4WayBumpers: false,
      deletedPanels: new Set(),
      bumpers: [],
      canvasX: savedCanvasX,
      canvasY: savedCanvasY,
      addCB5HalfRow: false,
      cb5HalfRowPosition: 'below',
      cb5HalfRowsAbove: 1,
      cb5HalfRowsBelow: 1,
      addHalfCols: false,
      halfColPosition: 'right',
      halfColsLeft: 1,
      halfColsRight: 1,
      quarterCorners: false,
      wallToFloor: 5,
      distroToWall: 10,
      processorToWall: 15,
      serverToProcessor: 50,
      cablePick: 0,
      cableDropPosition: 'behind',
      powerInPosition: 'top',
      xdPlacement: 'proc',
      xdToProcessor: 25,
      xdToWall: 40,
      cableRearView: false,
      distBoxMainHorizPosition: 'center',
      distBoxBackupHorizPosition: 'center',
      distBoxMainVertPosition: 'top',
      distBoxBackupVertPosition: 'top'
    };
  }

  // Reset input fields to default values
  document.getElementById('panelsWide').value = '';
  document.getElementById('panelsHigh').value = '';
  document.getElementById('wallWidth').value = '';
  document.getElementById('wallHeight').value = '';
  document.getElementById('pixelsWide').value = '';
  document.getElementById('pixelsHigh').value = '';
  updateDimensionHints();
  
  // Reset units to defaults (Imperial)
  displayLengthUnit = 'ft';
  displayWeightUnit = 'lbs';
  document.getElementById('unitImperial')?.classList.add('active');
  document.getElementById('unitMetric')?.classList.remove('active');
  
  // Reset toggle states
  loadCB5HalfRowState({}, '');
  loadHalfColState({}, '');
  
  use4WayBumpersEnabled = false;
  document.getElementById('use4WayBumpersBtn')?.classList.remove('active');
  
  redundancyEnabled = true;
  document.getElementById('redundancyBtn')?.classList.add('active');
  
  showArrowsEnabled = true;
  document.getElementById('showArrowsBtn')?.classList.add('active');

  dataFlipEnabled = false;
  const dataFlipBtnReset = document.getElementById('dataFlipBtn');
  if(dataFlipBtnReset) { dataFlipBtnReset.classList.remove('active'); dataFlipBtnReset.style.display = ''; }

  dataRearViewEnabled = false;
  document.getElementById('dataFrontViewBtn')?.classList.add('active');
  document.getElementById('dataRearViewBtn')?.classList.remove('active');

  dataLineLabelsEnabled = false;
  (function(){ const b = document.getElementById('dataLineLabelsBtn'); if(b){ b.classList.remove('active'); b.textContent = 'Off'; } })();

  snapModeEnabled = true;
  document.getElementById('snapModeBtn')?.classList.add('active');
  
  // Reset connection method to air frames (default)
  connectionMethod = 'airframe';
  document.getElementById('connectionAirframeBtn')?.classList.add('active');
  document.getElementById('connectionPlatesBtn')?.classList.remove('active');
  
  // Reset bumper distribution to auto
  const bumperDist = document.getElementById('bumperDistribution');
  if(bumperDist) bumperDist.value = 'auto';
  
  // Reset structure type to hanging
  const structureType = document.getElementById('structureType');
  if(structureType) structureType.value = 'hanging';
  
  // Reset max panels per data line
  document.getElementById('maxPanelsPerData').value = '';
  
  // Reset max panels per circuit
  document.getElementById('maxPanelsPerCircuit').value = '';
  
  // Reset cabling fields
  xdPlacement = 'proc';
  if (typeof updateXdPlacementUI === 'function') updateXdPlacementUI('proc');
  const xdToProcessorReset = document.getElementById('xdToProcessor');
  if (xdToProcessorReset) xdToProcessorReset.value = '';
  const xdToWallReset = document.getElementById('xdToWall');
  if (xdToWallReset) xdToWallReset.value = '';
  cableRearViewEnabled = false;
  document.getElementById('cableFrontViewBtn')?.classList.add('active');
  document.getElementById('cableRearViewBtn')?.classList.remove('active');
  cableDropPosition = 'behind';
  document.getElementById('cableDropBehindBtn')?.classList.add('active');
  document.getElementById('cableDropSRBtn')?.classList.remove('active');
  document.getElementById('cableDropSLBtn')?.classList.remove('active');
  const wallToFloorEl = document.getElementById('wallToFloor');
  if(wallToFloorEl) wallToFloorEl.value = '';
  const distroToWallEl = document.getElementById('distroToWall');
  if(distroToWallEl) distroToWallEl.value = '';
  const processorToWallEl = document.getElementById('processorToWall');
  if(processorToWallEl) processorToWallEl.value = '';
  const serverToProcessorEl = document.getElementById('serverToProcessor');
  if(serverToProcessorEl) serverToProcessorEl.value = '';
  const sourceFeedNameEl = document.getElementById('sourceFeedName');
  if(sourceFeedNameEl) sourceFeedNameEl.value = '';
  // The cleared Source inputs belong to this screen's feed, so reset that feed with them
  if(typeof saveSourceFeedFromCableTab === 'function') saveSourceFeedFromCableTab();
  const cablePickEl = document.getElementById('cablePick');
  if(cablePickEl) cablePickEl.value = '';

  // Clear deleted panels
  deletedPanels.clear();
  
  // Clear selected panels (standard layout view)
  selectedPanels.clear();
  
  // Clear custom circuit assignments
  customCircuitAssignments.clear();
  
  // Clear custom data line assignments
  customDataLineAssignments.clear();
  customDataDestinations.clear();
  removeScreenFromJoinedRuns(currentScreenId);
  
  // Reset bumpers
  bumpers = [];
  nextBumperId = 1;
  selectedBumper = null;
  hoveredBumper = null;
  
  // Reset global bumper visibility flags
  showTopBumper = true;
  showBottomBumper = false;
  
  // Reset manual bumper mode
  manualBumperMode = false;
  selectedBumpers.clear();
  structureIsDragging = false;
  structureDraggingBumper = null;
  
  // Update manual mode UI
  const toggleBtn = document.getElementById('manualBumperToggle');
  const hintSpan = document.getElementById('structureModeHint');
  const selectionInfo = document.getElementById('structureSelectionInfo');
  if(toggleBtn) {
    toggleBtn.classList.remove('active');
    toggleBtn.textContent = 'Manually Distribute Bumpers';
  }
  if(hintSpan) hintSpan.textContent = 'Auto-distribution active';
  if(selectionInfo) selectionInfo.classList.remove('visible');
  
  // Reset canvas event listener flag so it can be re-attached
  const structCanvas = document.getElementById('structureCanvas');
  if(structCanvas) structCanvas._structureListenersAttached = false;
  
  // Reset legacy bumper variables
  topBumper1wColumn = -1;
  bottomBumper1wColumn = -1;
  manualTopBumpers = [];
  manualBottomBumpers = [];
  
  // Reset canvas view state (preserve offsets — they're independent of panel config)
  canvasZoomLevel = 1.0;
  canvasPanX = 0;
  canvasPanY = 0;
  
  // Reset context menu state
  contextMenuVisible = false;
  hideContextMenu();
  
  // Reset results display
  document.getElementById('results').innerText = '';
  
  // Hide all layout containers (except canvasContainer if we're on canvas page)
  const layoutContainers = ['standardContainer', 'structureContainer', 'powerContainer', 'dataContainer', 'gearListContainer'];
  if(typeof currentMobileView === 'undefined' || (currentMobileView !== 'canvas' && currentMobileView !== 'raster')) {
    layoutContainers.push('canvasContainer');
  }
  layoutContainers.forEach(containerId => {
    const container = document.getElementById(containerId);
    if(container) {
      container.style.display = 'none';
    }
  });

  // Clear all canvas drawings
  const canvases = ['standardCanvas', 'structureCanvas', 'powerCanvas', 'dataCanvas', 'canvasViewCanvas'];
  canvases.forEach(canvasId => {
    const canvas = document.getElementById(canvasId);
    if(canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Also reset canvas dimensions
      canvas.width = 0;
      canvas.height = 0;
    }
  });
  
  // Hide pickup weight summary
  const pickupSummary = document.getElementById('pickupWeightSummary');
  if(pickupSummary) pickupSummary.style.display = 'none';

  // Update 4-way bumper visibility
  const fourWayOption = document.getElementById('fourWayBumperOption');
  const panelType = document.getElementById('panelType').value;
  const isCB5 = panelType === 'CB5_MKII' || panelType === 'CB5_MKII_HALF';
  if(fourWayOption) {
    fourWayOption.style.display = isCB5 ? 'block' : 'none';
  }
  
  // Update connecting plates visibility
  updateConnectingPlatesVisibility(panelType);
  
  // Force immediate DOM update by reading a layout property
  document.body.offsetHeight;
  
  // Hide all layout containers AND clear their visibility with repaint (except canvasContainer if we're on canvas page)
  const layoutContainersToHide = ['standardContainer', 'structureContainer', 'powerContainer', 'dataContainer', 'gearListContainer'];
  if(typeof currentMobileView === 'undefined' || (currentMobileView !== 'canvas' && currentMobileView !== 'raster')) {
    layoutContainersToHide.push('canvasContainer');
  }
  layoutContainersToHide.forEach(containerId => {
    const container = document.getElementById(containerId);
    if(container) {
      container.style.display = 'none';
      // Force repaint by toggling a class
      container.classList.add('reset-hidden');
      void container.offsetWidth; // Force reflow
    }
  });
  
  // Clear all canvases
  const canvasesToClear = ['standardCanvas', 'structureCanvas', 'powerCanvas', 'dataCanvas', 'canvasViewCanvas'];
  canvasesToClear.forEach(canvasId => {
    const canvas = document.getElementById(canvasId);
    if(canvas) {
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0;
      canvas.height = 0;
    }
  });
  
  document.getElementById('standardContainer').classList.add('wall-empty');
  updateFreeDrawRow();

  // Show ready message - use setTimeout to ensure it runs after all other event handlers
  setTimeout(() => {
    showEmptyWall();
  }, 50);
}

// A blank screen's Ready to Configure box, with the button that starts a hand-built wall in Complex.
// The wall-empty class beside it keeps the Wall switch on the wide-desktop Standard tab (styles.css)
function showEmptyWall() {
  document.getElementById('results').innerHTML = '<div style="padding: 40px; text-align: center; color: #888;">' +
    '<h3 style="color: #10b981; margin-bottom: 10px;">Ready to Configure</h3>' +
    (freeDrawMode
      ? '<p>Enter a size in Dimensions, or build the wall by hand.</p>' +
        '<button type="button" class="draw-wall-btn" id="drawWallBtn" onclick="startManualWall()">Draw Wall Manually</button>'
      : '<p>Enter panel dimensions above to begin calculating your LED wall.</p>') +
    '</div>';
}

function calculate(){
  console.log('=== calculate() called ===');
  // The port plan spans every screen; rebuild it once per calculate cycle.
  if(typeof invalidateDataPortPlan === 'function') invalidateDataPortPlan();
  invalidateJoinedRuns();
  // Split screens too big for one processor before anything counts data lines, so this
  // calculation already sees each part as its own processor input
  if(typeof syncScreenSplits === 'function') syncScreenSplits();
  console.log('Current screen:', currentScreenId);
  
  showSpecWarningIfNeeded();
  
  // Free-draw screens are a list of hand-placed panels, not a panelsWide/panelsHigh grid
  syncFreeSelection();
  updateFreeDrawRow();
  if(isFreeCurrentScreen()) {
    document.getElementById('standardContainer').classList.remove('wall-empty');
    calculateFreeScreen();
    return;
  }

  // Check if this is an empty/new screen (no dimensions entered)
  const panelsWideInput = document.getElementById('panelsWide');
  const panelsHighInput = document.getElementById('panelsHigh');
  const wallWidthInput = document.getElementById('wallWidth');
  const wallHeightInput = document.getElementById('wallHeight');
  
  const panelsWideVal = panelsWideInput ? panelsWideInput.value.trim() : '';
  const panelsHighVal = panelsHighInput ? panelsHighInput.value.trim() : '';
  const wallWidthVal = wallWidthInput ? wallWidthInput.value.trim() : '';
  const wallHeightVal = wallHeightInput ? wallHeightInput.value.trim() : '';
  
  // If all dimension fields are empty, show a helpful message
  if(!panelsWideVal && !panelsHighVal && !wallWidthVal && !wallHeightVal) {
    showEmptyWall();
    document.getElementById('standardContainer').classList.add('wall-empty');
    
    // Hide all layout containers (except canvasContainer if we're on canvas page, and gearListContainer if we're on gear tab)
    const layoutContainers = ['standardContainer', 'structureContainer', 'powerContainer', 'dataContainer'];
    if(typeof currentMobileView === 'undefined' || currentMobileView !== 'gear') {
      layoutContainers.push('gearListContainer');
    }
    if(typeof currentMobileView === 'undefined' || (currentMobileView !== 'canvas' && currentMobileView !== 'raster')) {
      layoutContainers.push('canvasContainer');
    }
    layoutContainers.forEach(containerId => {
      const container = document.getElementById(containerId);
      if(container) {
        container.style.display = 'none';
      }
    });

    // Clear all canvases for empty screen
    const canvases = ['standardCanvas', 'structureCanvas', 'powerCanvas', 'dataCanvas', 'canvasViewCanvas'];
    canvases.forEach(canvasId => {
      const canvas = document.getElementById(canvasId);
      if(canvas) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    });

    // On the canvas/raster view, still refresh the canvas so size/resolution
    // changes are reflected even when no screen has been configured yet.
    if(typeof currentMobileView !== 'undefined' && (currentMobileView === 'canvas' || currentMobileView === 'raster')) {
      showCanvasView();
    }
    return;
  }
  
  const allPanels = getAllPanels();
  const allProcessors = getAllProcessors();
  const panelType = document.getElementById('panelType').value;
  const p=allPanels[panelType];
  const pr=allProcessors[document.getElementById('processor').value];
  if(!p || !pr || !p.width_m || !p.height_m || !p.res_x || !p.res_y || !p.power_max_w){
    document.getElementById('results').innerText = "Please confirm specs for this model (dimensions, resolution, power, etc.) before running calculations.";
    // Pixel-only panels (made on the Raster page) still need canvas size changes drawn
    if(typeof currentMobileView !== 'undefined' && (currentMobileView === 'canvas' || currentMobileView === 'raster')) {
      showCanvasView();
    }
    return;
  }
  document.getElementById('standardContainer').classList.remove('wall-empty');
  
  // Check if CB5 half panel rows are enabled (above and/or below the full rows).
  // A panel-type change can add or remove the top half rows, so re-key first.
  syncCB5RowKeys();
  syncHalfColKeys();
  syncQuarterCorners();
  const halfRows = getCurrentCB5HalfRows();
  const halfRowCount = halfRows.top + halfRows.bottom;
  const hasCB5HalfRow = halfRowCount > 0;
  // Half columns (V4ST-V) beside the full columns, with quarter panels where they cross a half row
  const halfCols = getCurrentHalfCols();
  const halfColCount = halfCols.left + halfCols.right;
  const hasHalfCols = halfColCount > 0;
  
  const powerType = document.getElementById('powerType').value;
  const voltage = parseFloat(document.getElementById('voltage').value)||220;
  const breaker = parseFloat(document.getElementById('breaker').value)||20;
  const phase = parseInt(document.getElementById('phase').value)||3;
  // NEC 80% continuous-load derate (toggle in power options); off = full rating.
  const derate = (document.getElementById('derate') && document.getElementById('derate').value === 'on') ? 0.8 : 1.0;
  const {pw, ph, entered, snapped} = getEffectivePanelCounts();
  const units = displayLengthUnit; // Use global unit setting

  const wallWM = snapped.wM, wallHM = snapped.hM;
  const wallWF = wallWM? (wallWM/0.3048) : 0;
  const wallHF = wallHM? (wallHM/0.3048) : 0;

  // Prune out-of-bounds deletedPanels (stale entries from previous grid sizes).
  // The grid includes the CB5 half rows, whose panels can be deleted too.
  const prunedDeleted = new Set();
  deletedPanels.forEach(key => {
    const parts = key.split(',');
    const c = parseInt(parts[0]), r = parseInt(parts[1]);
    if(c >= 0 && c < pw + halfColCount && r >= 0 && r < ph + halfRowCount) prunedDeleted.add(key);
  });
  if(prunedDeleted.size !== deletedPanels.size) {
    deletedPanels = prunedDeleted;
    if(screens[currentScreenId]) {
      screens[currentScreenId].data.deletedPanels = new Set(deletedPanels);
    }
  }
  const livePanels = countCB5LivePanels(pw, ph, halfRows, deletedPanels, null, halfCols);
  const activePanelsCount = livePanels.full;
  const liveParts = gridLiveParts(panelType, livePanels);
  
  // Calculate mixed panel counts if CB5 half row is enabled
  let totalPanels, totalPixels, totalWeight, totalPowerW, resX, resY, adjustedWallHM, adjustedWallHF;
  let adjustedWallWM = wallWM, adjustedWallWF = wallWF;
  
  if(hasCB5HalfRow || hasHalfCols) {
    // Get half panel specs
    const halfPanel = allPanels[halfPanelTypeOf(panelType)];
    const halfColPanel = allPanels[halfColPanelTypeOf(panelType)];

    // Calculate totals combining every panel type on the wall
    totalPanels = liveParts.reduce((sum, [t, n]) => sum + n, 0);
    totalPixels = liveParts.reduce((sum, [t, n]) => sum + n * (allPanels[t].res_x * allPanels[t].res_y), 0);
    
    // Calculate panel weight and add bumper weight
    // Get correct panel weights based on connection method
    const useConnectingPlates = shouldUseConnectingPlates(panelType);
    
    const panelWeight = liveParts.reduce((sum, [t, n]) => sum + n * getPanelWeight(t, useConnectingPlates), 0);
    const bumperWeight = calculateTotalBumperWeight(pw + halfColCount, ph);
    
    // Calculate connecting plates weight if applicable
    let plateWeight = 0;
    
    if (useConnectingPlates) {
      const plates = calculateConnectingPlates(pw, ph, PLATE_WEIGHTS.plate2wayKg, PLATE_WEIGHTS.plate4wayKg);
      plateWeight = plates.totalPlateWeight;
      updatePlatesDisplay(true, pw, ph, PLATE_WEIGHTS.plate2wayKg, PLATE_WEIGHTS.plate4wayKg);
    } else {
      updatePlatesDisplay(false, 0, 0, 0, 0);
    }

    totalWeight = panelWeight + bumperWeight + plateWeight;

    const wattsOf = t => powerType==='max' ? allPanels[t].power_max_w : (allPanels[t].power_avg_w||allPanels[t].power_max_w*0.5);
    totalPowerW = liveParts.reduce((sum, [t, n]) => sum + n * wattsOf(t), 0);
    
    // Resolution includes the half rows and half columns
    resX = (pw * p.res_x) + (hasHalfCols ? halfColCount * halfColPanel.res_x : 0);
    resY = (ph * p.res_y) + (hasCB5HalfRow ? halfRowCount * halfPanel.res_y : 0); // All full rows + half rows

    // Adjust wall height to include half panel rows, and width the half columns
    adjustedWallHM = wallHM + (hasCB5HalfRow ? halfRowCount * halfPanel.height_m : 0);
    adjustedWallHF = adjustedWallHM / 0.3048;
    adjustedWallWM = wallWM + (hasHalfCols ? halfColCount * halfColPanel.width_m : 0);
    adjustedWallWF = adjustedWallWM / 0.3048;
  } else {
    // Standard calculation (no half panels)
    totalPanels = activePanelsCount;
    resX = pw*p.res_x;
    resY = ph*p.res_y;
    totalPixels = activePanelsCount * (p.res_x*p.res_y);
    
    // Calculate panel weight and add bumper weight
    const useConnectingPlates = shouldUseConnectingPlates(panelType);
    const panelWeightKg = getPanelWeight(panelType, useConnectingPlates);
    
    const panelWeight = totalPanels * panelWeightKg;
    const bumperWeight = calculateTotalBumperWeight(pw + halfColCount, ph);
    
    // Calculate connecting plates weight if applicable
    let plateWeight = 0;
    
    if (useConnectingPlates) {
      const plates = calculateConnectingPlates(pw, ph, PLATE_WEIGHTS.plate2wayKg, PLATE_WEIGHTS.plate4wayKg);
      plateWeight = plates.totalPlateWeight;
      updatePlatesDisplay(true, pw, ph, PLATE_WEIGHTS.plate2wayKg, PLATE_WEIGHTS.plate4wayKg);
    } else {
      updatePlatesDisplay(false, 0, 0, 0, 0);
    }

    totalWeight = panelWeight + bumperWeight + plateWeight;

    const perPanelW = powerType==='max' ? p.power_max_w : (p.power_avg_w||p.power_max_w*0.5);
    totalPowerW = totalPanels * perPanelW;
    adjustedWallHM = wallHM;
    adjustedWallHF = wallHF;
  }
  
  const totalWeightLbs = totalWeight * 2.20462;

  const circuitCapacityW = voltage*breaker*derate;
  const perPanelW = powerType==='max' ? p.power_max_w : (p.power_avg_w||p.power_max_w*0.5);
  
  // Always calculate based on power settings
  const calculatedPanelsPerCircuit = Math.max(1, Math.floor(circuitCapacityW / perPanelW));
  
  // Get user override or use calculated value
  const userMaxPanelsPerCircuit = parseInt(document.getElementById('maxPanelsPerCircuit').value);
  const panelsPerCircuit = userMaxPanelsPerCircuit > 0 ? userMaxPanelsPerCircuit : calculatedPanelsPerCircuit;
  
  // Update placeholder to show calculated value
  const maxPanelsPerCircuitInput = document.getElementById('maxPanelsPerCircuit');
  if(maxPanelsPerCircuitInput) {
    maxPanelsPerCircuitInput.placeholder = calculatedPanelsPerCircuit.toString();
  }
  
  const columnsPerCircuit = Math.max(1, Math.floor(panelsPerCircuit / ph));
  const circuitsByColumns = Math.ceil(pw / columnsPerCircuit);

  const ampsSingle = totalPowerW / voltage;
  // For 3-phase the per-leg line current = Total Watts / (√3 × Voltage); 1-phase = Total Watts / Voltage.
  const totalAmps = totalPowerW / voltage;
  const ampsPerPhase = phase===3 ? (totalAmps / Math.sqrt(3)) : ampsSingle;

  // 3-phase load balancing — actual per-leg (X/Y/Z) amps from the real circuit
  // loads. The distro wiring (single-leg 120 V vs two-leg 208 V) is resolved
  // from the Voltage setting via config/distro-wiring.js. Only 3-phase.
  let phaseBalance = null;
  let socaBreakdown = null;
  let socaLabelMap = null; // [localSocaIdx, globalLabelIdx] entries when Share Distro renumbers this screen
  let socaSpans = null; // per-SOCA column span + circuits — the cable/gear paths' source of truth
  let sharedDistroTotal = null; // combined load of the whole shared-distro group (own phaseBalance stays intact)
  // With circuits joined across screens, this screen's numbers come from the show's plan
  const joinedMaps = joinedPowerMaps(currentScreenId);
  const circuitNumbers = joinedMaps ? joinedMaps.circuit : customCircuitAssignments;
  const socaNumbers = joinedMaps ? joinedMaps.soca : customSocaAssignments;
  if(typeof assignCircuits === 'function') {
    const { panelToCircuit, circuitCounts } = assignCircuits(pw, ph, panelsPerCircuit, deletedPanels, circuitNumbers);
    const panelToSoca = (typeof assignSocas === 'function') ? assignSocas(panelToCircuit, socaNumbers) : null;
    if(panelToSoca && typeof computeSocaSpans === 'function') {
      socaSpans = computeSocaSpans(panelToCircuit, panelToSoca);
    }
    // Circuits the per-SOCA amps table is built from. Phase Balance re-numbers the circuits
    // inside a SOCA (soca*6 + slot), so the breakdown has to follow whichever layout is
    // actually in use — resolved in the 3-phase block below — or every consumer of
    // calculatedData.socaBreakdown (power tab, combined view, PDF) keeps printing as-wired
    // amps while the canvas draws the balanced ones. socaSpans stays as-wired on purpose:
    // it is the cable/gear paths' source of truth and balancing preserves SOCA membership.
    let breakdownPanelToCircuit = panelToCircuit;
    let breakdownCircuitCounts = circuitCounts;
    if(phase === 3 && typeof computePhaseBalance === 'function') {
      const pbMode = (typeof phaseBalanceMode !== 'undefined') ? phaseBalanceMode : 'aswired';
      const wiring = (typeof resolveDistroWiring === 'function') ? resolveDistroWiring(voltage) : null;
      // On a shared distro the whole group is balanced together, so this screen's circuits
      // come from that group plan — same source the power canvas uses, so the legend and
      // the canvas can't disagree.
      const _sharedHere = !!joinedMaps || !!(screens[currentScreenId] && screens[currentScreenId].data && screens[currentScreenId].data.sharedDistro);
      const _groupPlan = (_sharedHere && typeof sharedDistroBalancedPlan === 'function') ? sharedDistroBalancedPlan() : null;
      const _groupEntry = (_groupPlan && _groupPlan.useBalanced) ? _groupPlan.byScreen.get(currentScreenId) : null;

      if(_groupEntry) {
        phaseBalance = computePhaseBalance(_groupEntry.circuitCounts, perPanelW, voltage, 'aswired', wiring);
        phaseBalance.balanceMode = true;
        phaseBalance.balanceApplied = true;
        phaseBalance.aswiredImbalancePct = _groupPlan.aswiredImbalancePct;
        phaseBalance.groupBalanced = true;
        breakdownPanelToCircuit = _groupEntry.panelToCircuit;
        breakdownCircuitCounts = _groupEntry.circuitCounts;
      } else if(joinedMaps) {
        // Joined circuits are only ever balanced as a group, above
        phaseBalance = computePhaseBalance(circuitCounts, perPanelW, voltage, 'aswired', wiring);
        if(pbMode === 'balanced') { phaseBalance.balanceMode = true; phaseBalance.balanceApplied = false; }
      } else if(pbMode === 'balanced' && typeof resolveBalancedCircuits === 'function') {
        // "Balanced" re-circuits panels onto the lighter legs, but only when that
        // actually lowers the imbalance — resolveBalancedCircuits falls back to as-wired
        // otherwise, so the toggle can never raise it. Power-tab view only.
        const _bal = resolveBalancedCircuits(pw, ph, panelsPerCircuit, deletedPanels, wiring, customCircuitAssignments, customSocaAssignments, perPanelW, voltage);
        phaseBalance = _bal.phaseBalance;
        phaseBalance.balanceMode = true;
        phaseBalance.balanceApplied = _bal.useBalanced;
        phaseBalance.aswiredImbalancePct = _bal.aswiredImbalancePct;
        if(_bal.useBalanced) {
          breakdownPanelToCircuit = _bal.panelToCircuit;
          breakdownCircuitCounts = _bal.circuitCounts;
        }
      } else {
        phaseBalance = computePhaseBalance(circuitCounts, perPanelW, voltage, pbMode, wiring);
      }

      // Share Distro: when this screen shares one physical 3-phase distro with other screens
      // (every screen with sharedDistro on), compute the COMBINED load of the whole group into
      // a SEPARATE sharedDistroTotal object. phaseBalance stays this screen's OWN load — the
      // specs show own (main) + a "Shared Distro Total" section.
      // Phase Balance re-circuits members of the group onto different legs, which moves the
      // load on the PHYSICAL distro — so when the group plan is in use every member's
      // contribution has to come from that plan, not from its as-wired circuits, or the
      // total would report the same legs whether the toggle is on or off.
      const _thisShared = !!(typeof screens !== 'undefined' && screens[currentScreenId] && screens[currentScreenId].data && screens[currentScreenId].data.sharedDistro);
      if(phaseBalance && _thisShared && typeof screenCircuitContributions === 'function'
         && typeof resolveScreenPowerInputs === 'function' && typeof legAmpsFromPairWatts === 'function') {
        const pairW = { XY: 0, YZ: 0, ZX: 0 };
        const singleW = { X: 0, Y: 0, Z: 0 };
        let comboWatts = 0, comboScreens = 0;
        const addCircuit = c => { if(pairW[c.pair] !== undefined) pairW[c.pair] += c.amps; else if(singleW[c.pair] !== undefined) singleW[c.pair] += c.amps; };
        // Balanced circuits are numbered soca*6 + slot, so reading them back 'aswired' still
        // lands each circuit on the leg it was moved to — the same trick groupLegImbalance()
        // and the combined legend use.
        const _planned = (sid, _perPanelW, _voltage, _wiring) => {
          const e = (_groupPlan && _groupPlan.useBalanced) ? _groupPlan.byScreen.get(sid) : null;
          // Drawn screens carry circuitWatts (mixed panel watts), read at 1 W per unit
          return e ? computePhaseBalance(e.circuitWatts || e.circuitCounts, e.circuitWatts ? 1 : _perPanelW, _voltage, 'aswired', _wiring).perCircuit : null;
        };
        Object.keys(screens).forEach(sid => {
          const sd = screens[sid] && screens[sid].data;
          if(!sd || !sd.sharedDistro) return; // only shared-distro group members
          if(sid === currentScreenId) {
            // current screen: live values (its saved data can lag the DOM)
            const _pc = _planned(sid, perPanelW, voltage, wiring)
              || screenCircuitContributions(pw, ph, panelsPerCircuit, shiftGridColKeys(shiftCB5RowKeys(deletedPanels, -halfRows.top), -halfCols.left),
                   shiftGridColKeys(shiftCB5RowKeys(circuitNumbers, -halfRows.top), -halfCols.left), shiftGridColKeys(shiftCB5RowKeys(socaNumbers, -halfRows.top), -halfCols.left), perPanelW, voltage, wiring).perCircuit;
            _pc.forEach(addCircuit);
            comboWatts += totalPowerW; comboScreens++;
          } else {
            const inp = resolveScreenPowerInputs(sd);
            if(!inp || inp.phase !== 3) return;
            // Circuits over the full rows and columns only, keyed from the first full row
            // and column (below any half rows on top, right of any half columns on the left)
            const _half = inp.isFree ? { top: 0, bottom: 0 } : getCB5HalfRows(sd, sd.panelType || 'CB5_MKII');
            const _halfCols = inp.isFree ? { left: 0, right: 0 } : getHalfCols(sd, sd.panelType || 'CB5_MKII');
            const _toFull = coll => shiftGridColKeys(shiftCB5RowKeys(coll, -_half.top), -_halfCols.left);
            const _pc = _planned(sid, inp.perPanelW, inp.voltage, inp.wiring)
              || screenCircuitContributions(inp.pw, inp.ph, inp.panelsPerCircuit, _toFull(inp.deletedPanels),
                   _toFull(inp.customCircuit), _toFull(inp.customSoca), inp.perPanelW, inp.voltage, inp.wiring, inp.wattsByKey).perCircuit;
            _pc.forEach(addCircuit);
            // The current screen's totalPowerW above already counts its CB5 half-panel row,
            // so the other screens have to count theirs too or the distro total under-reports
            // every half-row wall that isn't the open one.
            const _live = countCB5LivePanels(inp.pw, inp.ph, _half, inp.deletedPanels, null, _halfCols);
            // A drawn screen's own panel watts are summed in its inputs
            let _screenW = inp.isFree ? inp.totalW : _live.full * inp.perPanelW;
            // ...plus its half-row, half-column and quarter panels at their own watts
            gridLiveParts(sd.panelType || 'CB5_MKII', _live).filter(([t]) => t !== (sd.panelType || 'CB5_MKII')).forEach(([t, n]) => {
              const _pp = getAllPanels()[t];
              _screenW += n * ((sd.powerType || 'max') === 'max'
                ? (_pp.power_max_w || 0)
                : (_pp.power_avg_w || _pp.power_max_w * 0.5 || 0));
            });
            comboWatts += _screenW; comboScreens++;
          }
        });
        const phasor = legAmpsFromPairWatts(pairW, 1);
        const la = { X: phasor.X + singleW.X, Y: phasor.Y + singleW.Y, Z: phasor.Z + singleW.Z };
        const arr = [la.X, la.Y, la.Z];
        const peak = Math.max(...arr), min = Math.min(...arr);
        // Combined distro totals live in their OWN object; phaseBalance stays this screen's own.
        sharedDistroTotal = {
          screenCount: comboScreens,
          power: comboWatts,
          legAmps: la,
          peakLeg: peak,
          imbalancePct: peak > 0 ? ((peak - min) / peak) * 100 : 0,
          sharedDistro: true
        };

        // Group SOCA numbering (display-only): manually assigned SOCAs keep the number the
        // user typed, auto ones fill the numbers no explicit assignment in the group claimed.
        // This screen's grouping is passed in LIVE — its saved data can lag the DOM.
        if(panelToSoca && typeof sharedDistroLabelPlan === 'function') {
          const liveDistinct = [...new Set([...panelToSoca.values()])].sort((a, b) => a - b);
          const liveExplicit = (typeof explicitSocaIndices === 'function')
            ? explicitSocaIndices(panelToCircuit, socaNumbers) : new Set();
          const plan = sharedDistroLabelPlan({ screenId: currentScreenId, distinct: liveDistinct, explicit: liveExplicit });
          const m = plan.get(currentScreenId);
          if(m) socaLabelMap = [...m.entries()];
        }
      }
    }

    // Built last, from whichever circuit layout won above, so the per-SOCA amps follow the
    // Phase Balance toggle. Re-derives the SOCA grouping from those circuits the way the
    // power canvas does; balancing keeps SOCA membership, only the slot inside it moves.
    if(panelToSoca && typeof computeSocaBreakdown === 'function') {
      const breakdownPanelToSoca = (breakdownPanelToCircuit === panelToCircuit)
        ? panelToSoca
        : ((typeof assignSocas === 'function') ? assignSocas(breakdownPanelToCircuit, socaNumbers) : panelToSoca);
      socaBreakdown = computeSocaBreakdown(breakdownCircuitCounts, breakdownPanelToCircuit, breakdownPanelToSoca, perPanelW, voltage);
    }
  }

  const joinedPower = joinedScreenPower(currentScreenId);
  if(joinedPower) ({ socaSpans, socaBreakdown } = joinedPower);
  const circuitsNeeded = joinedPower ? joinedPower.circuitsNeeded : circuitsByColumns;
  const socaCount = joinedPower ? joinedPower.socaCount
    : ((socaSpans && socaSpans.length) ? socaSpans.length : Math.ceil(circuitsByColumns / 6));

  // Resolve each SOCA's display label once, so every downstream consumer (cable diagram,
  // gear list, PDF) labels it the same way the power canvas does.
  if(socaSpans) {
    const _lm = socaLabelMap ? new Map(socaLabelMap) : null;
    socaSpans.forEach(s => { s.labelIdx = (_lm && _lm.has(s.socaIdx)) ? _lm.get(s.socaIdx) : s.socaIdx; });
  }

  const pixelsPerPanel = p.res_x*p.res_y;
  const frameRate = parseInt(document.getElementById('frameRate').value) || 60;
  const bitDepth = parseInt(document.getElementById('bitDepth').value) || 8;
  // Using redundancyEnabled toggle state
  const redundancy = redundancyEnabled;
  const adjustedCapacity = calculateAdjustedPixelCapacity(pr, frameRate, bitDepth);
  
  // Calculate suggested panels per data line accounting for mixed panel types
  let capacityBasedPanelsPerData;
  if(hasCB5HalfRow || hasHalfCols) {
    // With half panels, we need to calculate based on average pixels per panel
    const totalMixedPanels = liveParts.reduce((sum, [t, n]) => sum + n, 0);
    const totalMixedPixels = liveParts.reduce((sum, [t, n]) => sum + n * (allPanels[t].res_x * allPanels[t].res_y), 0);
    const avgPixelsPerPanel = totalMixedPixels / totalMixedPanels;
    capacityBasedPanelsPerData = Math.max(1, Math.floor(adjustedCapacity / avgPixelsPerPanel));
  } else {
    capacityBasedPanelsPerData = Math.max(1, Math.floor(adjustedCapacity / pixelsPerPanel));
  }

  // Cap at 500 panels per port (Brompton Tessera hardware limit)
  const MAX_PANELS_PER_PORT = 500;
  capacityBasedPanelsPerData = Math.min(capacityBasedPanelsPerData, MAX_PANELS_PER_PORT);

  // Max panels per data = port capacity based (varies with frame rate + bit depth)
  const suggestedPanelsPerData = capacityBasedPanelsPerData;
  
  const userMax = parseInt(document.getElementById('maxPanelsPerData').value);
  const panelsPerDataLine = userMax>0 ? userMax : suggestedPanelsPerData;
  
  // Get data start direction
  const startDirEl = document.getElementById('dataStartDir');
  const startDir = startDirEl ? startDirEl.value : 'top';
  
  // Calculate actual data lines used (including custom assignments)
  // Use adjusted ph if CB5 half rows are enabled
  const adjustedPh = ph + halfRowCount;
  const actualDataLines = calculateActualDataLines(pw + halfColCount, adjustedPh, panelsPerDataLine, startDir, undefined, undefined, screens[currentScreenId] && screens[currentScreenId].data.split, gridDrawnDataPaths(screens[currentScreenId] && screens[currentScreenId].data), drawnDataLines(currentScreenId));
  const dataLines = actualDataLines;
  const portsNeeded = dataLines; // Each data line needs one port
  
  const redundancyMultiplier = redundancy ? 2 : 1;
  const portsNeededFinal = portsNeeded * redundancyMultiplier;
  const dataLinesFinal = dataLines * redundancyMultiplier;
  // Drawn lines from other screens that run on through this one are counted on those screens
  const dataFedFrom = dataLinesFedFrom(currentScreenId);
  const dataFedNote = dataFedFrom.length
    ? `${dataLinesFinal ? 'also ' : ''}fed from ${dataFedFrom.map(id => escapeHtml(screens[id].name)).join(', ')}` : '';

  const ar = (wallWM&&wallHM) ? approxAspectRatio(wallWM, wallHM) : {label:"N/A", value:0};

  // Calculate weight breakdown
  const bumperWeight = calculateTotalBumperWeight(pw + halfColCount, ph);

  // Calculate actual panel weight (not derived from totalWeight which includes plates)
  const useConnectingPlatesForWeight = shouldUseConnectingPlates(panelType);
  let panelWeightOnly = 0;
  if(hasCB5HalfRow || hasHalfCols) {
    panelWeightOnly = liveParts.reduce((sum, [t, n]) => sum + n * getPanelWeight(t, useConnectingPlatesForWeight), 0);
  } else {
    const panelWeightKg = getPanelWeight(panelType, useConnectingPlatesForWeight);
    panelWeightOnly = totalPanels * panelWeightKg;
  }
  
  // AUTOMATIC DISTRIBUTION CALCULATION
  const processorId = document.getElementById('processor').value;
  let distributionBoxName = '';
  let distributionCount = 0;
  let mx40ProcessorCount = 0;

  // Box name, ports-per-box and the redundancy rule all come from the processor
  // spec via specs/processor-topology.js.
  const topology = resolveProcessorTopology(processorId, mx40ConnectionMode);
  const boxCounts = computeProcessorAndBoxCounts({
    topology: topology,
    mainPorts: portsNeeded,
    totalPixels: totalPixels,
    hasRedundancy: redundancy,
    screenCount: 1
  });
  distributionBoxName = boxCounts.distBoxName;
  distributionCount = boxCounts.distBoxCount;

  // mx40ProcessorCount only applies to processors that can also run direct
  // (MX40 Pro and custom dual-mode); everything else leaves it at 0.
  if(portsNeeded > 0 && topology.supportsDirect && topology.canUseDistBox) {
    const processorsByPixels = Math.ceil(totalPixels / (topology.pixelsPerProcessor || 9000000));
    if(mx40ConnectionMode === 'direct') {
      mx40ProcessorCount = Math.max(Math.ceil(portsNeededFinal / topology.portsPerProcessor), processorsByPixels);
    } else if(processorId === 'NovaStar_MX40_Pro') {
      mx40ProcessorCount = Math.max(processorsByPixels, Math.ceil(distributionCount / topology.boxesPerProcessor));
    }
  }

  // Build HTML output matching the example format
  let html = '';

  // Add Specs header at the top of results (positioned to sit on the top border)
  html += `<div style="position: absolute; top: -16px; left: 16px; background: #1a1a1a; border: 1px solid var(--primary); padding: 4px 10px; font-family: 'Bangers', cursive; font-size: 16px; letter-spacing: 1.5px; text-transform: uppercase; color: var(--primary); transform: rotate(-2deg);">Specs</div>`;
  html += `<button type="button" class="view-export-btn" onclick="exportViewPdf('specs')" title="Export this view as PDF" aria-label="Export this view as PDF"><span class="material-symbols-outlined">ios_share</span></button>`;

  // Get unit labels for display
  const lenUnit = getLengthUnitLabel();
  const wtUnit = getWeightUnitLabel();

  // Convert values based on selected units
  const panelWidthDisplay = displayLengthUnit === 'ft' ? (p.width_m * M_TO_FT).toFixed(3) : p.width_m.toFixed(3);
  const panelHeightDisplay = displayLengthUnit === 'ft' ? (p.height_m * M_TO_FT).toFixed(3) : p.height_m.toFixed(3);
  const wallWidthDisplay = displayLengthUnit === 'ft' ? adjustedWallWF.toFixed(2) : adjustedWallWM.toFixed(2);
  const wallHeightDisplay = displayLengthUnit === 'ft' ? adjustedWallHF.toFixed(2) : adjustedWallHM.toFixed(2);
  const perPanelWeightKg = getPanelWeight(panelType, useConnectingPlatesForWeight);
  const panelWeightDisplay = displayWeightUnit === 'lbs' ? Math.ceil(perPanelWeightKg * KG_TO_LBS) : Math.ceil(perPanelWeightKg);
  const totalWeightDisplay = displayWeightUnit === 'lbs' ? Math.ceil(totalWeightLbs) : Math.ceil(totalWeight);
  const panelOnlyWeightDisplay = displayWeightUnit === 'lbs' ? Math.ceil(panelWeightOnly * KG_TO_LBS) : Math.ceil(panelWeightOnly);
  const bumperWeightDisplay = displayWeightUnit === 'lbs' ? Math.ceil(bumperWeight * KG_TO_LBS) : Math.ceil(bumperWeight);

  // Check if we're in simple mode
  const isSimpleMode = typeof currentAppMode !== 'undefined' && currentAppMode === 'simple';

  if(isSimpleMode) {
    // SIMPLE MODE - Condensed specs
    // Panel specs
    html += `<div class="specs-columns"><div class="specs-row specs-row-top"><div class="spec-group">`;
    html += `<div class="result-section-title">PANEL</div>`;
    html += `<div class="result-row"><strong>Panel:</strong> ${escapeHtml(p.brand)} ${escapeHtml(p.name)}</div>`;
    html += `<div class="result-row"><strong>Pixel pitch:</strong> ${p.pixel_pitch_mm} mm</div>`;
    html += `<div class="result-row"><strong>Panel size:</strong> ${panelWidthDisplay} ${lenUnit} × ${panelHeightDisplay} ${lenUnit}</div>`;
    html += `<div class="result-row"><strong>Panel res:</strong> ${p.res_x} × ${p.res_y}</div>`;
    if(p.weight_kg) html += `<div class="result-row"><strong>Weight per panel:</strong> ${panelWeightDisplay} ${wtUnit}</div>`;

    // Wall specs
    html += `</div><div class="spec-group">`;
    html += `<br>`;
    html += `<div class="result-section-title">WALL</div>`;
    html += `<div class="result-row"><strong>Dimensions:</strong> ${wallWidthDisplay} ${lenUnit} × ${wallHeightDisplay} ${lenUnit} (${pw} × ${ph} panels${cb5HalfRowLabel(halfRows)}${halfColLabel(halfCols)})</div>`;
    html += `<div class="result-row"><strong>Panel count:</strong> ${totalPanels}</div>`;
    html += `<div class="result-row"><strong>Aspect ratio:</strong> ${ar.label}</div>`;
    html += `<div class="result-row"><strong>Wall weight:</strong> ${panelOnlyWeightDisplay} ${wtUnit}</div>`;
    html += `<div class="result-row"><strong>Pixel count:</strong> ${totalPixels.toLocaleString()} px</div>`;
    html += `<div class="result-row"><strong>Resolution:</strong> ${resX} × ${resY}</div>`;

    // Power specs
    html += `</div></div><div class="specs-row specs-row-bottom"><div class="spec-group">`;
    html += `<br>`;
    html += `<div class="result-section-title">POWER (${powerType.toUpperCase()})</div>`;
    html += `<div class="result-row"><strong>Total watts:</strong> ${totalPowerW.toLocaleString()} W</div>`;
    html += `<div class="result-row"><strong>Total amps:</strong> ${ampsPerPhase.toFixed(2)} A @ ${voltage} V</div>`;
    const svcSimple = serviceNeededLabel(ampsPerPhase, derate);
    if(svcSimple) html += `<div class="result-row"><strong>Service needed:</strong> ${svcSimple}</div>`;
    if(phase === 3) {
      if(phaseBalance) {
        const la = phaseBalance.legAmps;
        html += `<div class="result-row"><strong>Amps per leg (@ ${voltage} V):</strong></div>`;
        html += `<div class="result-row" style="margin-left:14px;"><strong>X:</strong> ${la.X.toFixed(1)} A</div>`;
        html += `<div class="result-row" style="margin-left:14px;"><strong>Y:</strong> ${la.Y.toFixed(1)} A</div>`;
        html += `<div class="result-row" style="margin-left:14px;"><strong>Z:</strong> ${la.Z.toFixed(1)} A</div>`;
        html += `<div class="result-row"><strong>Phase imbalance:</strong> ${phaseBalance.imbalancePct.toFixed(0)}%</div>`;
      } else {
        html += `<div class="result-row"><strong>Amps per phase:</strong> ${ampsPerPhase.toFixed(2)} A</div>`;
      }
    }
    html += `<div class="result-row"><strong>Max panels per circuit:</strong> ${calculatedPanelsPerCircuit}</div>`;
    if(sharedDistroTotal) {
      const _sdt = sharedDistroTotal;
      html += `</div><div class="spec-group">`;
      html += `<br>`;
      html += `<div class="result-section-title">SHARED DISTRO TOTAL (${_sdt.screenCount} screens)</div>`;
      html += `<div class="result-row"><strong>Total power:</strong> ${Math.round(_sdt.power).toLocaleString()} W</div>`;
      html += `<div class="result-row"><strong>Total amps:</strong> ${_sdt.peakLeg.toFixed(2)} A @ ${voltage} V</div>`;
      html += `<div class="result-row"><strong>Amps per leg (@ ${voltage} V):</strong></div>`;
      html += `<div class="result-row" style="margin-left:14px;"><strong>X:</strong> ${_sdt.legAmps.X.toFixed(1)} A</div>`;
      html += `<div class="result-row" style="margin-left:14px;"><strong>Y:</strong> ${_sdt.legAmps.Y.toFixed(1)} A</div>`;
      html += `<div class="result-row" style="margin-left:14px;"><strong>Z:</strong> ${_sdt.legAmps.Z.toFixed(1)} A</div>`;
      html += `<div class="result-row"><strong>Phase imbalance:</strong> ${_sdt.imbalancePct.toFixed(0)}%</div>`;
      const _sdtSvc = serviceNeededLabel(_sdt.peakLeg, derate);
      if(_sdtSvc) html += `<div class="result-row"><strong>Service needed:</strong> ${_sdtSvc}</div>`;
    }

    // Data specs
    html += `</div><div class="spec-group">`;
    html += `<br>`;
    html += `<div class="result-section-title">DATA</div>`;
    html += `<div class="result-row"><strong>Port capacity:</strong> ${adjustedCapacity.toLocaleString()} px</div>`;
    html += `<div class="result-row"><strong>Max panels per data line:</strong> ${suggestedPanelsPerData}</div>`;
  } else {
    // COMPLEX MODE - Full specs (original)
    // PANEL Section
    html += `<div class="specs-columns"><div class="specs-row specs-row-top"><div class="spec-group">`;
    html += `<div class="result-section-title">PANEL</div>`;
    html += `<div class="result-row"><strong>Panel:</strong> ${escapeHtml(p.brand)} ${escapeHtml(p.name)}</div>`;
    html += `<div class="result-row"><strong>Pixel pitch:</strong> ${p.pixel_pitch_mm} mm</div>`;
    html += `<div class="result-row"><strong>Panel size:</strong> ${panelWidthDisplay} ${lenUnit} × ${panelHeightDisplay} ${lenUnit}</div>`;
    html += `<div class="result-row"><strong>Panel res:</strong> ${p.res_x} × ${p.res_y}</div>`;
    if(p.brightness_nits) html += `<div class="result-row"><strong>Brightness:</strong> ${p.brightness_nits} nits</div>`;
    if(p.weight_kg) html += `<div class="result-row"><strong>Weight per panel:</strong> ${panelWeightDisplay} ${wtUnit}</div>`;
    html += `<div class="result-row"><strong>Panel power (Max/Avg):</strong> ${p.power_max_w} W / ${p.power_avg_w} W</div>`;
    if(p.max_hanging !== null && p.max_hanging !== undefined) html += `<div class="result-row"><strong>Max hanging:</strong> ${p.max_hanging} Panels</div>`;
    if(p.max_stacking !== null && p.max_stacking !== undefined) html += `<div class="result-row"><strong>Max Stacking:</strong> ${p.max_stacking} Panels</div>`;
    if(p.bumper_1w_lbs !== null && p.bumper_1w_lbs !== undefined) {
      const b1w = displayWeightUnit === 'lbs' ? Math.ceil(p.bumper_1w_lbs) : Math.ceil(p.bumper_1w_lbs * LBS_TO_KG);
      const b2w = displayWeightUnit === 'lbs' ? Math.ceil(p.bumper_2w_lbs) : Math.ceil(p.bumper_2w_lbs * LBS_TO_KG);
      html += `<div class="result-row"><strong>Bumper Weights:</strong> 1W= ${b1w} ${wtUnit}, 2W= ${b2w} ${wtUnit}</div>`;
    }

    // WALL Section
    html += `</div><div class="spec-group">`;
    html += `<br><br>`;
    html += `<div class="result-section-title">WALL</div>`;
    html += `<div class="result-row"><strong>Dimensions:</strong> ${wallWidthDisplay} ${lenUnit} × ${wallHeightDisplay} ${lenUnit} (${pw} × ${ph} panels${cb5HalfRowLabel(halfRows)}${halfColLabel(halfCols)})</div>`;
    html += `<div class="result-row"><strong>Total panel count:</strong> ${totalPanels}</div>`;
    html += `<div class="result-row"><strong>Resolution:</strong> ${resX} × ${resY}</div>`;
    html += `<div class="result-row"><strong>Total pixel count:</strong> (${totalPixels.toLocaleString()} px)</div>`;
    html += `<div class="result-row"><strong>Aspect ratio:</strong> ${ar.label}</div>`;
    // Weight display with breakdown - Structure includes all structural components
    const currentStructureType = document.getElementById('structureType')?.value || 'hanging';

    // Calculate all structure weight components
    let structureWeightKg = 0;

    if(currentStructureType === 'floor' && p.is_floor_panel && p.floor_frames) {
      // Floor mode: Structure = Floor Frames
      const floorFramesArray = calculateFloorFrames(pw, ph, deletedPanels);
      const frameCounts = getFloorFrameCounts(floorFramesArray);
      if(frameCounts.frame_1x1 > 0) structureWeightKg += frameCounts.frame_1x1 * p.floor_frames.frame_1x1.weight_lbs / KG_TO_LBS;
      if(frameCounts.frame_2x1 > 0) structureWeightKg += frameCounts.frame_2x1 * p.floor_frames.frame_2x1.weight_lbs / KG_TO_LBS;
      if(frameCounts.frame_2x2 > 0) structureWeightKg += frameCounts.frame_2x2 * p.floor_frames.frame_2x2.weight_lbs / KG_TO_LBS;
      if(frameCounts.frame_3x2 > 0) structureWeightKg += frameCounts.frame_3x2 * p.floor_frames.frame_3x2.weight_lbs / KG_TO_LBS;
    } else {
      // Hanging or Ground Stack mode: Structure = Bumpers + Connecting Plates + Ground Support Hardware

      // Add bumper weight
      structureWeightKg += bumperWeight;

      // Add connecting plates weight if applicable
      const useConnectingPlatesForDisplay = shouldUseConnectingPlates(panelType);
      if(useConnectingPlatesForDisplay) {
        // Account for half panel rows if CB5 with half rows enabled
        const effectivePhForPlates = ph + halfRowCount;
        const plates = calculateConnectingPlates(pw, effectivePhForPlates, PLATE_WEIGHTS.plate2wayKg, PLATE_WEIGHTS.plate4wayKg);
        structureWeightKg += plates.totalPlateWeight;
      }

      // Add ground support hardware weight for ground stack mode
      if(currentStructureType === 'ground') {
        const groundHardware = calculateGroundSupportHardware(pw, ph);
        if(groundHardware && groundHardware.totalWeightKg) {
          structureWeightKg += groundHardware.totalWeightKg;
        }
      }
    }

    const adjustedTotalWeightKg = panelWeightOnly + structureWeightKg;
    const adjustedTotalWeightDisplay = displayWeightUnit === 'lbs' ? Math.ceil(adjustedTotalWeightKg * KG_TO_LBS) : Math.ceil(adjustedTotalWeightKg);
    const structureWeightDisplay = displayWeightUnit === 'lbs' ? Math.ceil(structureWeightKg * KG_TO_LBS) : Math.ceil(structureWeightKg);

    html += `<div class="result-row"><strong>Total weight:</strong> ${adjustedTotalWeightDisplay} ${wtUnit}</div>`;
    // Show weight breakdown if there's any structure weight
    const isFloorPanel = p.is_floor_panel === true;
    if(structureWeightKg > 0 || (currentStructureType === 'floor' && isFloorPanel)) {
      html += `<div class="result-row result-indent"><strong>Panels:</strong> ${panelOnlyWeightDisplay} ${wtUnit}</div>`;
      html += `<div class="result-row result-indent"><strong>Structure:</strong> ${structureWeightDisplay} ${wtUnit}</div>`;
    }

    // POWER Section
    html += `</div></div><div class="specs-row specs-row-bottom"><div class="spec-group">`;
    html += `<br>`;
    html += `<div class="result-section-title">POWER (${powerType.toUpperCase()})</div>`;
    html += `<div class="result-row"><strong>Total wall power:</strong> ${totalPowerW.toLocaleString()} W</div>`;
    html += `<div class="result-row"><strong>Total amps:</strong> ${ampsPerPhase.toFixed(2)} A @ ${voltage} V</div>`;
    const svcComplex = serviceNeededLabel(ampsPerPhase, derate);
    if(svcComplex) html += `<div class="result-row"><strong>Service needed:</strong> ${svcComplex}</div>`;
    if(phase === 3) {
      if(phaseBalance) {
        const la = phaseBalance.legAmps;
        html += `<div class="result-row"><strong>Amps per leg (@ ${voltage} V):</strong></div>`;
        html += `<div class="result-row" style="margin-left:14px;"><strong>X:</strong> ${la.X.toFixed(1)} A</div>`;
        html += `<div class="result-row" style="margin-left:14px;"><strong>Y:</strong> ${la.Y.toFixed(1)} A</div>`;
        html += `<div class="result-row" style="margin-left:14px;"><strong>Z:</strong> ${la.Z.toFixed(1)} A</div>`;
        html += `<div class="result-row"><strong>Phase imbalance:</strong> ${phaseBalance.imbalancePct.toFixed(0)}%</div>`;
      } else {
        html += `<div class="result-row"><strong>Total amps per phase:</strong> ${ampsPerPhase.toFixed(2)} A @ ${voltage} V</div>`;
      }
    }
    html += `<div class="result-row"><strong>Max panels per circuit:</strong> ${calculatedPanelsPerCircuit}</div>`;
    html += `<div class="result-row"><strong>Estimated circuits:</strong> ${circuitsNeeded}</div>`;
    // A SOCA carries 6 circuits. Manual Assign SOCA # wins when it has been used, so this
    // matches calculatedData.socaCount and therefore the gear list and cable diagram.
    const fedFrom = (joinedPower && joinedPower.socaFedFrom.length)
      ? ` (${socaCount ? 'also ' : ''}fed from ${joinedPower.socaFedFrom.map(id => escapeHtml(screens[id].name)).join(', ')})` : '';
    html += `<div class="result-row"><strong>SOCAs needed:</strong> ${socaCount}${fedFrom}</div>`;
    if(sharedDistroTotal) {
      const _sdt = sharedDistroTotal;
      html += `</div><div class="spec-group">`;
      html += `<br>`;
      html += `<div class="result-section-title">SHARED DISTRO TOTAL (${_sdt.screenCount} screens)</div>`;
      html += `<div class="result-row"><strong>Total power:</strong> ${Math.round(_sdt.power).toLocaleString()} W</div>`;
      html += `<div class="result-row"><strong>Total amps:</strong> ${_sdt.peakLeg.toFixed(2)} A @ ${voltage} V</div>`;
      html += `<div class="result-row"><strong>Amps per leg (@ ${voltage} V):</strong></div>`;
      html += `<div class="result-row" style="margin-left:14px;"><strong>X:</strong> ${_sdt.legAmps.X.toFixed(1)} A</div>`;
      html += `<div class="result-row" style="margin-left:14px;"><strong>Y:</strong> ${_sdt.legAmps.Y.toFixed(1)} A</div>`;
      html += `<div class="result-row" style="margin-left:14px;"><strong>Z:</strong> ${_sdt.legAmps.Z.toFixed(1)} A</div>`;
      html += `<div class="result-row"><strong>Phase imbalance:</strong> ${_sdt.imbalancePct.toFixed(0)}%</div>`;
      const _sdtSvc = serviceNeededLabel(_sdt.peakLeg, derate);
      if(_sdtSvc) html += `<div class="result-row"><strong>Service needed:</strong> ${_sdtSvc}</div>`;
    }

    // DATA Section
    html += `</div><div class="spec-group">`;
    html += `<br>`;
    html += `<div class="result-section-title">DATA</div>`;
    let processorDisplayName = escapeHtml(pr.name);
    if(pr.in_development) {
      processorDisplayName = processorDisplayName.replace('(in development)', '<span style="color: #d47a7a;">(in development)</span>');
    }
    html += `<div class="result-row"><strong>Processor:</strong> ${processorDisplayName}<span id="resultsProcessorCount"></span></div>`;
    if(distributionBoxName) {
      html += `<div class="result-row"><strong>Distribution box:</strong> ${escapeHtml(distributionBoxName)}<span id="resultsDistBoxCount">${distributionCount > 0 ? ` (${distributionCount})` : ''}</span></div>`;
    }
    html += `<div class="result-row"><strong>Port Capacity:</strong> ${adjustedCapacity.toLocaleString()} px</div>`;
    html += `<div class="result-row"><strong>Max panels per data line:</strong> ${suggestedPanelsPerData}</div>`;
    html += `<div class="result-row"><strong>Estimated 1G ports needed:</strong> ${portsNeededFinal}</div>`;
    html += `<div class="result-row"><strong>Estimated data lines:</strong> ${dataLinesFinal}${dataFedNote ? ` (${dataFedNote})` : ''}</div>`;
    html += `<div class="result-row"><strong>Frame Rate:</strong> ${frameRate} Hz</div>`;
    html += `<div class="result-row"><strong>Bit Depth:</strong> ${bitDepth}-bit</div>`;
    html += `<div class="result-row"><strong>Redundancy:</strong> ${redundancy ? 'Yes' : 'No'}</div>`;

    // Key specs strip above the layout tabs (wide desktop): the same values as the Specs above
    keySpecsScreenHtml =
      keySpecHtml('Panels', totalPanels) +
      keySpecHtml('Resolution', `${resX} × ${resY}`) +
      keySpecHtml('Total Amps', `${ampsPerPhase.toFixed(2)} A @ ${voltage} V`) +
      keySpecHtml('Data Lines', dataLinesFinal, dataFedNote) +
      keySpecHtml('Total Weight', `${adjustedTotalWeightDisplay} ${wtUnit}`);
  }

  html += `</div></div></div>`;

  document.getElementById('results').innerHTML = html;
  
  // Automatic bumpers follow knocked-out panels before the gear list counts them
  reconcileBumpersToKnockouts();

  // Store calculated values for gear list to use
  if(screens[currentScreenId]) {
    screens[currentScreenId].calculatedData = {
      // Equipment
      processorName: pr.name,
      processorCount: 1,
      distributionBoxCount: distributionCount,
      distributionBoxName: distributionBoxName,
      mx40ProcessorCount: mx40ProcessorCount, // MX40-specific processor count (accounts for ports + pixels)
      panelCount: totalPanels,
      activePanels: totalPanels, // Same as totalPanels (deletedPanels already accounted for)

      // Weight (panel-only and bumper weight)
      panelWeightOnlyKg: panelWeightOnly,
      bumperWeightKg: bumperWeight,
      // Note: platesWeightKg is updated by updatePlatesDisplay()
      // Note: groundSupportWeightKg is updated by generateStructureLayout()

      // Rigging
      bumper1wCount: bumpers.filter(b => b.type === '1w').length,
      bumper2wCount: bumpers.filter(b => b.type === '2w').length,
      bumper4wCount: bumpers.filter(b => b.type === '4w').length,

      // Data
      dataLines: dataLines,
      dataLinesFinal: dataLinesFinal,
      portsNeeded: portsNeeded,
      portsNeededFinal: portsNeededFinal,
      panelsPerDataLine: panelsPerDataLine,
      totalPixels: totalPixels,
      // Wall size and resolution with the half rows and columns included, as the Specs show them
      resX: resX,
      resY: resY,
      wallWidthM: adjustedWallWM,
      wallHeightM: adjustedWallHM,

      // Power
      circuitsNeeded: circuitsNeeded,
      socaCount: socaCount,
      columnsPerCircuit: columnsPerCircuit,
      phaseBalance: phaseBalance,
      sharedDistroTotal: sharedDistroTotal,
      socaBreakdown: socaBreakdown,
      socaLabelMap: socaLabelMap,
      socaSpans: socaSpans,
      socaFedFrom: joinedPower ? joinedPower.socaFedFrom : undefined,
      drawnDataLines: drawnDataLines(currentScreenId).length || undefined,
      dataFedFrom: dataFedFrom.length ? dataFedFrom : undefined
    };

    if(!isBulkRecalculating) {
      refreshJoinedPowerOnOtherScreens();
      refreshJoinedDataOnOtherScreens();
    }

    // Processor and box counts as the gear list has them. It reads the data plan, which
    // the port/pixel estimate above misses — a screen split across processors, say.
    const gearGroup = Object.values(buildGearListData([currentScreenId]).processorGroups)[0];
    if(gearGroup) {
      screens[currentScreenId].calculatedData.processorCount = gearGroup.processorCount;
      screens[currentScreenId].calculatedData.distributionBoxCount = gearGroup.distBoxCount;
      const procCountEl = document.getElementById('resultsProcessorCount');
      if(procCountEl) procCountEl.textContent = gearGroup.processorCount > 1 ? ` (${gearGroup.processorCount})` : '';
      const boxCountEl = document.getElementById('resultsDistBoxCount');
      if(boxCountEl) boxCountEl.textContent = gearGroup.distBoxCount > 0 ? ` (${gearGroup.distBoxCount})` : '';
    }
  }
  
  generateLayout('standard');
  generateStructureLayout();
  generateLayout('power');
  if(typeof renderPhaseBalanceLegend === 'function') renderPhaseBalanceLegend();
  if(typeof renderSocaCircuitTable === 'function') renderSocaCircuitTable();
  generateLayout('data');
  renderKeySpecsStrip();
  // The last joined circuit is gone: the other screens go back to their own numbers first
  const leftJoined = isBulkRecalculating ? [] : screensLeftWithJoinedPower();
  if(leftJoined.length) { recalculateCombinedScreens(leftJoined); return; }
  if(!isBulkRecalculating) {
    showCanvasView();
    generateGearList();
  }
  updateColumnHeightWarning();
  if(typeof updateCanvasFitWarning === 'function') updateCanvasFitWarning();

  // If combined view is active, update it too
  if(!isBulkRecalculating && currentAppMode === 'combined' && combinedSelectedScreens.size > 0) {
    renderCombinedView();
  }

  // Deferred so a dialog this calculation's caller opens (e.g. a project load notice)
  // gets the shared modal first
  if(typeof checkSourceFeedOverflow === 'function') setTimeout(checkSourceFeedOverflow, 0);
}


// Make colors more vibrant for PDF export by increasing saturation and darkening slightly
function getVibrantColorForPDF(hexColor) {
  // Special case for white - use dark gray instead
  if(hexColor === '#FFFFFF') {
    return '#4A4A4A'; // Dark gray for white
  }
  
  // Special case for yellow - make it more saturated/darker
  if(hexColor === '#FFFF00') {
    return '#DAA520'; // Goldenrod instead of pure yellow
  }
  
  // For other colors, desaturate and lighten for ink-saving
  const r = parseInt(hexColor.slice(1,3), 16);
  const g = parseInt(hexColor.slice(3,5), 16);
  const b = parseInt(hexColor.slice(5,7), 16);
  
  // Convert to HSL for easier saturation adjustment
  const rNorm = r / 255;
  const gNorm = g / 255;
  const bNorm = b / 255;
  
  const max = Math.max(rNorm, gNorm, bNorm);
  const min = Math.min(rNorm, gNorm, bNorm);
  const l = (max + min) / 2;
  
  let h, s;
  if(max === min) {
    h = s = 0; // achromatic
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    
    switch(max) {
      case rNorm: h = ((gNorm - bNorm) / d + (gNorm < bNorm ? 6 : 0)) / 6; break;
      case gNorm: h = ((bNorm - rNorm) / d + 2) / 6; break;
      case bNorm: h = ((rNorm - gNorm) / d + 4) / 6; break;
    }
  }
  
  // Desaturate by 50% and lighten slightly for ink-saving when printing
  s = s * 0.5;
  const newL = Math.min(0.85, l * 1.15); // Lighten slightly, max lightness of 0.85
  
  // Convert back to RGB
  function hue2rgb(p, q, t) {
    if(t < 0) t += 1;
    if(t > 1) t -= 1;
    if(t < 1/6) return p + (q - p) * 6 * t;
    if(t < 1/2) return q;
    if(t < 2/3) return p + (q - p) * (2/3 - t) * 6;
    return p;
  }
  
  let rNew, gNew, bNew;
  if(s === 0) {
    rNew = gNew = bNew = newL;
  } else {
    const q = newL < 0.5 ? newL * (1 + s) : newL + s - newL * s;
    const p = 2 * newL - q;
    rNew = hue2rgb(p, q, h + 1/3);
    gNew = hue2rgb(p, q, h);
    bNew = hue2rgb(p, q, h - 1/3);
  }
  
  const rFinal = Math.round(rNew * 255);
  const gFinal = Math.round(gNew * 255);
  const bFinal = Math.round(bNew * 255);
  
  return `#${rFinal.toString(16).padStart(2,'0')}${gFinal.toString(16).padStart(2,'0')}${bFinal.toString(16).padStart(2,'0')}`;
}

// Get canvas as data URL for PDF
function getCanvasDataURLForPDF(canvas) {
  return canvas.toDataURL('image/jpeg', 0.85);
}

function getCanvasDescription() {
  const allPanels = getAllPanels();
  const p = allPanels[document.getElementById('panelType').value];
  const {pw, ph} = getEffectivePanelCounts();
  
  // Check if CB5 half panel row is enabled
  // Using cb5HalfRowEnabled toggle state
  const hasCB5HalfRow = cb5HalfRowEnabled && !!halfPanelTypeOf(document.getElementById('panelType').value);
  
  // Calculate wall resolution accounting for CB5 half panels
  let wallResX, wallResY;
  if(hasCB5HalfRow) {
    const halfPanel = allPanels[halfPanelTypeOf(document.getElementById('panelType').value)];
    wallResX = pw * p.res_x;
    wallResY = (ph * p.res_y) + halfPanel.res_y; // All full rows + half row
  } else {
    wallResX = pw * p.res_x;
    wallResY = ph * p.res_y;
  }
  
  const canvasRes = canvasPixelSize(currentCanvasId);
  const canvasResX = canvasRes.width, canvasResY = canvasRes.height;
  
  const canvasX = parseInt(document.getElementById('canvasX').value) || 0;
  const canvasY = parseInt(document.getElementById('canvasY').value) || 0;
  
  // Calculate coverage percentage
  const canvasArea = canvasResX * canvasResY;
  const wallArea = wallResX * wallResY;
  const coverage = ((canvasArea / wallArea) * 100).toFixed(1);
  
  // Get screen name from the current screen object
  const screen = screens[currentScreenId];
  const screenName = screen ? screen.name : '';
  const namePrefix = screenName ? `${screenName} - ` : '';
  
  const panelDescription = hasCB5HalfRow ? `${pw} × ${ph} + half row panels` : `${pw} × ${ph} panels`;
  
  return `${namePrefix}Wall Resolution: ${wallResX} × ${wallResY} px (${panelDescription})\nCanvas Resolution: ${canvasResX} × ${canvasResY} px\nPosition: X=${canvasX}px, Y=${canvasY}px\nCoverage: ${coverage}%`;
}

// Create outline-only version of standard layout for PDF
function createOutlineOnlyStandardCanvas() {
  const sourceCanvas = document.getElementById('standardCanvas');
  if(!sourceCanvas || sourceCanvas.width === 0) return null;
  
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = sourceCanvas.width;
  tempCanvas.height = sourceCanvas.height;
  const ctx = tempCanvas.getContext('2d');
  
  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
  
  const {pw, ph} = getEffectivePanelCounts();
  const size = panelSize;
  
  ctx.font = '10px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  for(let c=0; c<pw; c++){
    for(let r=0; r<ph; r++){
      const panelKey = `${c},${r}`;
      const x = c * size;
      const y = r * size;
      
      if(deletedPanels.has(panelKey)) {
        ctx.fillStyle = (ecoPrintMode || greyscalePrintMode) ? '#ffffff' : '#1a1a1a';
        ctx.fillRect(x, y, size, size);
        ctx.strokeStyle = (ecoPrintMode || greyscalePrintMode) ? '#cccccc' : '#333333';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(x, y, size, size);
        ctx.setLineDash([]);
        continue;
      }

      // White fill
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y, size, size);
      
      // Color outline - make more vibrant for PDF
      const baseColor = getStandardColorForPanel(c, r);
      const outlineColor = getVibrantColorForPDF(baseColor);
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, size, size);
      
      // Panel number
      ctx.fillStyle = '#000000';
      ctx.fillText(`${c+1}.${r+1}`, x+size/2, y+size/2);
    }
  }
  
  return tempCanvas;
}

// Create outline-only version of power layout for PDF
function createOutlineOnlyPowerCanvas() {
  const sourceCanvas = document.getElementById('powerCanvas');
  if(!sourceCanvas || sourceCanvas.width === 0) return null;
  
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = sourceCanvas.width;
  tempCanvas.height = sourceCanvas.height;
  const ctx = tempCanvas.getContext('2d');
  
  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

  const {pw, ph} = getEffectivePanelCountsForLayout();
  const size = panelSize; // Use global panelSize for consistent sizing
  const socaLabelHeight = Math.max(60, size * 1.2);
  
  // Calculate panelsPerCircuit the same way as in calculate() function
  const allPanels = getAllPanels();
  const p = allPanels[document.getElementById('panelType').value];
  if(!p) return;
  const powerType = document.getElementById('powerType').value;
  const voltage = parseInt(document.getElementById('voltage').value) || 208;
  const breaker = parseInt(document.getElementById('breaker').value) || 20;
  // NEC 80% continuous-load derate (toggle in power options); off = full rating.
  const derate = (document.getElementById('derate') && document.getElementById('derate').value === 'on') ? 0.8 : 1.0;
  const activePanelsCount = (pw * ph) - deletedPanels.size;
  const perPanelW = powerType === 'max' ? p.power_max_w : (p.power_avg_w || p.power_max_w * 0.5);
  const circuitCapacityW = voltage * breaker * derate;
  const calculatedPanelsPerCircuit = Math.max(1, Math.floor(circuitCapacityW / perPanelW));
  const userMaxPanelsPerCircuit = parseInt(document.getElementById('maxPanelsPerCircuit').value);
  const panelsPerCircuit = userMaxPanelsPerCircuit > 0 ? userMaxPanelsPerCircuit : calculatedPanelsPerCircuit;
  
  // Copy SOCA labels from original canvas
  const sourceCtx = sourceCanvas.getContext('2d');
  const labelData = sourceCtx.getImageData(0, 0, sourceCanvas.width, socaLabelHeight);
  ctx.putImageData(labelData, 0, 0);
  
  // STEP 1: Build list of all panels in order (column by column, top to bottom) - SAME AS ORIGINAL
  const orderedPanels = [];
  for(let c=0; c<pw; c++){
    for(let r=0; r<ph; r++){
      const panelKey = `${c},${r}`;
      if(!deletedPanels.has(panelKey)) {
        orderedPanels.push({
          key: panelKey,
          col: c,
          row: r,
          isCustom: customCircuitAssignments.has(panelKey),
          customCircuit: customCircuitAssignments.has(panelKey) ? customCircuitAssignments.get(panelKey) - 1 : null
        });
      }
    }
  }
  
  // STEP 2: Collect all custom circuit numbers that are in use - SAME AS ORIGINAL
  const usedCustomCircuits = new Set();
  orderedPanels.forEach(p => {
    if(p.isCustom) {
      usedCustomCircuits.add(p.customCircuit);
    }
  });
  
  // STEP 3: Assign circuit numbers - SAME AS ORIGINAL
  const panelToCircuit = new Map();
  let autoCircuitCounter = 0;
  let panelsInCurrentAutoCircuit = 0;
  
  orderedPanels.forEach(panel => {
    if(panel.isCustom) {
      // Keep custom assignment
      panelToCircuit.set(panel.key, panel.customCircuit);
    } else {
      // Find next available circuit number (skip over custom assignments)
      while(usedCustomCircuits.has(autoCircuitCounter)) {
        autoCircuitCounter++;
      }

      // Auto-assign to current circuit
      panelToCircuit.set(panel.key, autoCircuitCounter);
      panelsInCurrentAutoCircuit++;

      // Move to next circuit when we reach the limit
      if(panelsInCurrentAutoCircuit >= panelsPerCircuit) {
        autoCircuitCounter++;
        panelsInCurrentAutoCircuit = 0;

        // Skip over any custom circuits
        while(usedCustomCircuits.has(autoCircuitCounter)) {
          autoCircuitCounter++;
        }
      }
    }
  });

  // SOCA group per panel — explicit assignment (1-based) wins over derived
  const panelToSoca = new Map();
  panelToCircuit.forEach((circuitNum, panelKey) => {
    const explicit = customSocaAssignments.get(panelKey);
    const socaIdx = (typeof explicit === 'number' && explicit >= 1) ? (explicit - 1) : Math.floor(circuitNum / 6);
    panelToSoca.set(panelKey, socaIdx);
  });

  ctx.font = '11px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  // Draw all panels
  for(let c=0; c<pw; c++){
    for(let r=0; r<ph; r++){
      const panelKey = `${c},${r}`;
      const x = c * size;
      const y = r * size + socaLabelHeight;
      
      if(deletedPanels.has(panelKey)) {
        ctx.fillStyle = (ecoPrintMode || greyscalePrintMode) ? '#ffffff' : '#1a1a1a';
        ctx.fillRect(x, y, size, size);
        ctx.strokeStyle = (ecoPrintMode || greyscalePrintMode) ? '#cccccc' : '#333333';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(x, y, size, size);
        ctx.setLineDash([]);
        continue;
      }

      const circuitNum = panelToCircuit.get(panelKey);
      if(circuitNum === undefined) continue;

      const socaGroup = panelToSoca.has(panelKey) ? panelToSoca.get(panelKey) : Math.floor(circuitNum / 6);
      const colorIndex = circuitNum % 6;
      const colors = colorForIndex(colorIndex);
      const baseColor = applySocaShade(colors.solid, socaGroup);
      
      // Make color more vibrant for PDF
      const outlineColor = getVibrantColorForPDF(baseColor);
      
      // White fill
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y, size, size);
      
      // Color outline - use thicker line for better visibility
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, size, size);
      
      // Panel number
      ctx.fillStyle = '#000000';
      ctx.fillText(`${c+1}.${r+1}`, x+size/2, y+size/2);
    }
  }
  
  return tempCanvas;
}

// Create outline-only version of data layout for PDF
function createOutlineOnlyDataCanvas() {
  const sourceCanvas = document.getElementById('dataCanvas');
  if(!sourceCanvas || sourceCanvas.width === 0) return null;
  
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = sourceCanvas.width;
  tempCanvas.height = sourceCanvas.height;
  const ctx = tempCanvas.getContext('2d');
  
  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

  const {pw, ph} = getEffectivePanelCounts();
  const size = panelSize; // Use global panelSize for consistent sizing
  
  // Calculate panelsPerDataLine the same way as in calculate() function
  const allPanels = getAllPanels();
  const allProcessors = getAllProcessors();
  const p = allPanels[document.getElementById('panelType').value];
  const pr = allProcessors[document.getElementById('processor').value];
  if(!p || !pr) return;
  const pixelsPerPanel = p.res_x * p.res_y;
  const frameRate = parseInt(document.getElementById('frameRate').value) || 60;
  const bitDepth = parseInt(document.getElementById('bitDepth').value) || 8;
  const adjustedCapacity = calculateAdjustedPixelCapacity(pr, frameRate, bitDepth);
  let suggestedPanelsPerData = Math.max(1, Math.floor(adjustedCapacity / pixelsPerPanel));
  const MAX_PANELS_PER_PORT = 500;
  suggestedPanelsPerData = Math.min(suggestedPanelsPerData, MAX_PANELS_PER_PORT);
  const userMax = parseInt(document.getElementById('maxPanelsPerData').value);
  const panelsPerDataLine = userMax > 0 ? userMax : suggestedPanelsPerData;
  
  const startDir = document.getElementById('dataStartDir').value;
  
  // Build data path based on start direction (SAME AS ORIGINAL)
  const serp = [];
  
  if(startDir === 'all_top') {
    // All columns start at top (going down)
    for(let c=0; c<pw; c++){
      for(let r=0; r<ph; r++) {
        const panelKey = `${c},${r}`;
        if(!deletedPanels.has(panelKey)) {
          serp.push({c, r});
        }
      }
    }
  } else if(startDir === 'all_bottom') {
    // All columns start at bottom (going up)
    for(let c=0; c<pw; c++){
      for(let r=ph-1; r>=0; r--) {
        const panelKey = `${c},${r}`;
        if(!deletedPanels.has(panelKey)) {
          serp.push({c, r});
        }
      }
    }
  } else {
    // Serpentine pattern (for 'top' and 'bottom')
    const startFromTop = (startDir==='top' || startDir==='top_left');
    for(let c=0; c<pw; c++){
      const dirDown = (c%2===0) ? startFromTop : !startFromTop;
      if(dirDown){ 
        for(let r=0; r<ph; r++) {
          const panelKey = `${c},${r}`;
          if(!deletedPanels.has(panelKey)) {
            serp.push({c, r});
          }
        }
      } else { 
        for(let r=ph-1; r>=0; r--) {
          const panelKey = `${c},${r}`;
          if(!deletedPanels.has(panelKey)) {
            serp.push({c, r});
          }
        }
      }
    }
  }
  
  // Group into data lines with support for custom assignments (SAME AS ORIGINAL)
  const orderedDataPanels = [];
  serp.forEach(panel => {
    const panelKey = `${panel.c},${panel.r}`;
    orderedDataPanels.push({
      c: panel.c,
      r: panel.r,
      key: panelKey,
      isCustom: customDataLineAssignments.has(panelKey),
      customDataLine: customDataLineAssignments.has(panelKey) ? customDataLineAssignments.get(panelKey) - 1 : null
    });
  });
  
  // Collect all custom data line numbers in use
  const usedCustomDataLines = new Set();
  orderedDataPanels.forEach(p => {
    if(p.isCustom) {
      usedCustomDataLines.add(p.customDataLine);
    }
  });
  
  // Assign data line numbers
  const panelToDataLine = new Map();
  let autoDataLineCounter = 0;
  let panelsInCurrentAutoDataLine = 0;
  
  orderedDataPanels.forEach(panel => {
    if(panel.isCustom) {
      // Keep custom assignment
      panelToDataLine.set(panel.key, panel.customDataLine);
    } else {
      // Find next available data line number (skip over custom assignments)
      while(usedCustomDataLines.has(autoDataLineCounter)) {
        autoDataLineCounter++;
      }
      
      // Auto-assign to current data line
      panelToDataLine.set(panel.key, autoDataLineCounter);
      panelsInCurrentAutoDataLine++;
      
      // Move to next data line when we reach the limit
      if(panelsInCurrentAutoDataLine >= panelsPerDataLine) {
        autoDataLineCounter++;
        panelsInCurrentAutoDataLine = 0;
        
        // Skip over any custom data lines
        while(usedCustomDataLines.has(autoDataLineCounter)) {
          autoDataLineCounter++;
        }
      }
    }
  });
  
  // Build groups based on data line assignments
  const dataLineGroups = new Map();
  orderedDataPanels.forEach(panel => {
    const dataLine = panelToDataLine.get(panel.key);
    if(!dataLineGroups.has(dataLine)) {
      dataLineGroups.set(dataLine, []);
    }
    dataLineGroups.get(dataLine).push({c: panel.c, r: panel.r});
  });
  
  // Convert to array sorted by data line number
  const groups = [];
  const sortedDataLines = Array.from(dataLineGroups.keys()).sort((a, b) => a - b);
  sortedDataLines.forEach(dataLine => {
    groups.push(dataLineGroups.get(dataLine));
  });
  
  ctx.font = '10px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  // Draw deleted panels first
  for(let c=0; c<pw; c++){
    for(let r=0; r<ph; r++){
      const panelKey = `${c},${r}`;
      const x = c * size;
      const y = r * size;
      
      if(deletedPanels.has(panelKey)) {
        ctx.fillStyle = (ecoPrintMode || greyscalePrintMode) ? '#ffffff' : '#1a1a1a';
        ctx.fillRect(x, y, size, size);
        ctx.strokeStyle = (ecoPrintMode || greyscalePrintMode) ? '#cccccc' : '#333333';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(x, y, size, size);
        ctx.setLineDash([]);
      }
    }
  }


  // Draw active panels with data grouping
  for(let gi=0; gi<groups.length; gi++){
    const colors = colorForIndex(gi);
    const vibrantColor = getVibrantColorForPDF(colors.solid);
    
    for(let idx=0; idx<groups[gi].length; idx++){
      const pnt = groups[gi][idx];
      const x = pnt.c * size;
      const y = pnt.r * size;
      
      // White fill
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x, y, size, size);
      
      // Color outline - use thicker line for better visibility
      ctx.strokeStyle = vibrantColor;
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, size, size);
      
      // Panel number
      ctx.fillStyle = '#000000';
      ctx.fillText(`${pnt.c+1}.${pnt.r+1}`, x+size/2, y+size/2);
    }
  }
  
  return tempCanvas;
}

function getStandardColorForPanel(c, r){
  // Get the current screen's colors (same as canvas view)
  const currentScreen = screens[currentScreenId];
  let primaryColor = currentScreen ? currentScreen.color : '#808080';
  let secondaryColor = currentScreen ? (currentScreen.color2 || darkenColor(primaryColor, 30)) : '#606060';

  // Convert to pastel colors for eco-friendly printing
  if (ecoPrintMode) {
    primaryColor = toPastelColor(primaryColor);
    secondaryColor = toPastelColor(secondaryColor);
  }

  // Convert to greyscale for greyscale printing
  if (greyscalePrintMode) {
    primaryColor = toGreyscale(primaryColor);
    secondaryColor = toGreyscale(secondaryColor);
  }

  // Alternate colors in a checkerboard pattern (same logic as canvas view)
  const isEvenPanel = (c + r) % 2 === 0;
  return isEvenPanel ? primaryColor : secondaryColor;
}

function getEffectivePanelCountsForLayout(){ 
  const {pw, ph} = getEffectivePanelCounts(); 
  
  // Add the CB5 half panel rows (above and below) when enabled, and the half columns
  const half = getCurrentCB5HalfRows();
  const adjustedPh = ph + half.top + half.bottom;
  const halfCols = getCurrentHalfCols();
  
  return {pw: pw + halfCols.left + halfCols.right, ph: adjustedPh}; 
}

function generateLayout(mode){
  lastLayoutMode = mode;
  // Free-draw screens: Standard, Power and Data layouts (structure comes later)
  if(isFreeCurrentScreen()) {
    if(mode === 'standard') renderFreeStandardLayout();
    else if(mode === 'power') renderFreePowerLayout();
    else if(mode === 'data') {
      renderFreeDataLayout();
      renderDataLineMap();
    }
    return;
  }
  // A grid built in Draw: its Standard layout is the draw editor
  if(mode === 'standard' && freePainterActive()) {
    renderFreeStandardLayout();
    return;
  }
  const allPanels = getAllPanels();
  const allProcessors = getAllProcessors();
  const p=allPanels[document.getElementById('panelType').value];
  if(!p || !p.width_m || !p.height_m){ return; }
  const proc=allProcessors[document.getElementById('processor').value];
  const voltage=parseFloat(document.getElementById('voltage').value)||220;
  const breaker=parseFloat(document.getElementById('breaker').value)||20;
  const powerType=document.getElementById('powerType').value;
  const perPanelW = powerType==='max' ? (p.power_max_w||0) : (p.power_avg_w||0);
  // NEC 80% continuous-load derate (toggle in power options); off = full rating.
  const derate = (document.getElementById('derate') && document.getElementById('derate').value === 'on') ? 0.8 : 1.0;
  const circuitW=voltage*breaker*derate;
  const calculatedPanelsPerCircuit=Math.max(1, Math.floor(circuitW/Math.max(1,perPanelW)||1));
  
  // Get user override or use calculated value
  const userMaxPanelsPerCircuit = parseInt(document.getElementById('maxPanelsPerCircuit').value);
  const panelsPerCircuit = userMaxPanelsPerCircuit > 0 ? userMaxPanelsPerCircuit : calculatedPanelsPerCircuit;
  
  const halfRows = getCurrentCB5HalfRows();
  const halfRowCount = halfRows.top + halfRows.bottom;

  const _halfCols = getCurrentHalfCols();
  const _live = (halfRowCount > 0 || _halfCols.left + _halfCols.right > 0)
    ? countCB5LivePanels(getEffectivePanelCounts().pw, getEffectivePanelCounts().ph, halfRows, deletedPanels, null, _halfCols)
    : {full: 0, half: 0};
  const panelsPerDataLine = (mode==='data') ? resolvePanelsPerDataLine({
    panel: p,
    halfPanel: allPanels[halfPanelTypeOf(document.getElementById('panelType').value)],
    processor: proc,
    frameRate: parseInt(document.getElementById('frameRate').value) || 60,
    bitDepth: parseInt(document.getElementById('bitDepth').value) || 8,
    fullPanels: _live.full,
    halfPanels: _live.half,
    extraParts: gridExtraParts(document.getElementById('panelType').value, _live),
    userMax: parseInt(document.getElementById('maxPanelsPerData').value)
  }) : null;
  const startDirEl = document.getElementById('dataStartDir');
  const startDir = startDirEl ? startDirEl.value : 'top';
  // Using showArrowsEnabled toggle state
  const showArrows = showArrowsEnabled;

  const {pw, ph} = getEffectivePanelCountsForLayout();

  let canvasId, containerId;
  if(mode === 'standard'){
    canvasId = 'standardCanvas';
    containerId = 'standardContainer';
    
    // Setup interactivity after first render
    setTimeout(() => setupStandardCanvasInteractivity(), 10);
  } else if(mode === 'power'){
    canvasId = 'powerCanvas';
    containerId = 'powerContainer';
  } else {
    canvasId = 'dataCanvas';
    containerId = 'dataContainer';
  }

  const canvas = document.getElementById(canvasId);
  const ctx = canvas.getContext('2d');

  // Calculate dynamic panel size based on container width
  const container = document.getElementById(containerId);
  // Only show layout containers in complex mode (not simple mode)
  const isSimpleMode = typeof currentAppMode !== 'undefined' && currentAppMode === 'simple';
  if(!isSimpleMode) {
    container.style.display = 'block';
  }
  const containerWidth = container.clientWidth - 32; // Account for padding
  const maxCanvasWidth = (typeof pdfLayoutCaptureMode !== 'undefined' && pdfLayoutCaptureMode)
    ? Math.min(containerWidth, 4000)
    : Math.min(containerWidth, 800); // Cap at 800px max in normal mode
  const minSize = 30; // Minimum panel size
  const maxSize = 80; // Maximum panel size
  // Get panel type and calculate height ratio for CB5_MKII full panels
  const panelType = document.getElementById('panelType').value;
  const heightRatio = getPanelHeightRatio(panelType);
  // Half columns (V4ST-V) are narrower, so the wall is that many fewer full widths across
  const halfCols = getCurrentHalfCols();
  const halfColCount = halfCols.left + halfCols.right;
  const colWidthRatio = halfColWidthRatio(panelType);
  const calculatedSize = Math.floor(maxCanvasWidth / (pw - halfColCount + halfColCount * colWidthRatio));

  // Cap cell width for tall panels so cell height (width*ratio) never exceeds maxSize,
  // preventing huge/scroll-off previews on narrow walls. Skip during PDF capture.
  const isPdfCapture = typeof pdfLayoutCaptureMode !== 'undefined' && pdfLayoutCaptureMode;
  const effectiveMaxSize = (!isPdfCapture && heightRatio > 1)
    ? Math.floor(maxSize / heightRatio)
    : maxSize;
  const size = Math.max(minSize, Math.min(effectiveMaxSize, calculatedSize));

  const panelWidth = size;
  const panelHeight = size * heightRatio;

  // Calculate dimensions accounting for the half panel rows
  const originalPh = ph - halfRowCount; // ph includes the half rows, originalPh is just full panels
  const halfPanelHeight = size * halfRowHeightRatio(panelType); // CB5 MKII Half: square
  const rowGeo = cb5RowGeometry(originalPh, halfRows, panelHeight, halfPanelHeight);
  // pw includes the half columns, as ph includes the half rows
  const colGeo = gridColGeometry(pw - halfColCount, halfCols, panelWidth, size * colWidthRatio);

  // Canvas height: full panel rows + half panel rows if enabled
  canvas.width = colGeo.width;
  canvas.height = rowGeo.height;

  // Update global panelSize for all modes
  panelSize = size;
  currentPanelWidth = panelWidth;
  currentPanelHeight = panelHeight;
  currentRowGeo = rowGeo;
  currentColGeo = colGeo;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const _pdfFont = typeof pdfLayoutCaptureMode !== 'undefined' && pdfLayoutCaptureMode;
  const fontSize = Math.max(10, Math.floor(size * (_pdfFont ? 0.25 : 0.22)));
  ctx.font = `${fontSize}px Arial`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if(mode==='standard'){
    renderStandardLayout({pw, ph, panelWidth, rowGeo, colGeo, canvas, ctx, fontSize});
    return;
  }

  if(mode==='power'){
    renderPowerLayout({pw, ph, panelWidth, rowGeo, colGeo, canvas, ctx, panelsPerCircuit});
    return;
  }

  if(mode==='data'){
    renderDataLayout({pw, ph, panelWidth, rowGeo, colGeo, canvas, ctx, panelsPerDataLine, startDir, showArrows, fontSize});
    if(typeof renderDataLineMap === 'function') renderDataLineMap();
    return;
  }
}

