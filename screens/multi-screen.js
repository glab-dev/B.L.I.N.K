// ==================== MULTI-SCREEN SYSTEM ====================
// Screen colors, color transforms, screen CRUD, data persistence.
// Depends on globals: screens, currentScreenId, screenIdCounter, isLoadingScreenData (defined inline).

// Screen colors (50% brightness)
// Screen 1 = gray, Screen 2 = red/gray, Screen 3 = green/gray, Screen 4 = blue/gray, Screen 5 = yellow/gray
// Screen 6 = cyan/gray, Screen 7 = magenta/gray, Screen 8 = orange/gray, Screen 9 = aqua/gray, Screen 10 = purple/gray
// Screen colors (primary color for each screen)
// Screen 1 uses standard layout colors (magenta/cyan), screens 2-10 alternate with gray
const screenColors = [
  '#800080', // Screen 1 - Magenta (50% brightness)
  '#804040', // Screen 2 - Red/Gray
  '#408040', // Screen 3 - Green/Gray
  '#404080', // Screen 4 - Blue/Gray
  '#808040', // Screen 5 - Yellow/Gray
  '#408080', // Screen 6 - Cyan/Gray
  '#804080', // Screen 7 - Magenta/Gray
  '#C06030', // Screen 8 - Orange/Gray (slightly brighter for visibility)
  '#40A0A0', // Screen 9 - Aqua/Gray (brighter cyan variant)
  '#604080'  // Screen 10 - Purple/Gray
];

// Secondary colors for alternating pattern (paired with screenColors)
const screenColors2 = [
  '#008080', // Screen 1 - Cyan (50% brightness)
  '#808080', // Screen 2 - Gray
  '#808080', // Screen 3 - Gray
  '#808080', // Screen 4 - Gray
  '#808080', // Screen 5 - Gray
  '#808080', // Screen 6 - Gray
  '#808080', // Screen 7 - Gray
  '#808080', // Screen 8 - Gray
  '#808080', // Screen 9 - Gray
  '#808080'  // Screen 10 - Gray
];

function getDefaultScreenData() {
  return {
    // Dimensions
    panelsWide: 0,
    panelsHigh: 0,
    wallWidth: '',
    wallHeight: '',
    units: 'ft',
    dimensionMode: 'panels',
    
    // Panel Type
    panelType: 'BP2_V2',
    addCB5HalfRow: false,
    cb5HalfRowPosition: 'below', // 'below' | 'above' | 'both'
    addHalfCols: false,
    halfColPosition: 'right', // 'left' | 'right' | 'both'
    halfColsLeft: 1,
    halfColsRight: 1,
    quarterCorners: false,
    cb5HalfRowsAbove: 1,
    cb5HalfRowsBelow: 1,
    connectionMethod: 'airframe', // 'airframe' or 'plates'
    
    // Optional display name (separate from tab name)
    screenDisplayName: '',
    
    // Power
    voltage: 208,
    breaker: 20,
    phase: '3',
    derate: false,
    powerType: 'max',
    maxPanelsPerCircuit: '',
    sharedDistro: false, // this screen shares one 3-phase distro with other sharedDistro screens
    phaseBalance: false, // this screen's circuits are re-balanced onto the lighter legs
    
    // Data
    processor: 'Brompton_SX40',
    frameRate: 60,
    bitDepth: 8,
    maxPanelsPerData: '',
    dataStartDir: 'top',
    showArrows: true,
    dataFlip: false,
    dataRearView: false,
    dataLineLabels: false,
    redundancy: true,
    processorRedundancy: false,
    
    // Structure
    structureType: 'hanging',
    useBumpers: true,
    use4WayBumpers: false,
    
    // Cabling
    wallToFloor: 5,
    distroToWall: 10,
    processorToWall: 15,
    serverToProcessor: 50,
    cablePick: 0,
    cableDropPosition: 'behind',
    xdPlacement: 'proc',
    xdToProcessor: 25,
    xdToWall: 40,
    cableRearView: false,

    // Canvas
    canvasX: 0,
    canvasY: 0,
    canvasSize: 'auto',
    customCanvasWidth: '',
    customCanvasHeight: '',
    snapMode: false,
    
    // Per-screen state (previously global)
    bumpers: [],
    nextBumperId: 1,
    bumpersWidth: 0,
    deletedPanels: new Set(),
    selectedPanels: new Set(),
    customCircuitAssignments: new Map(),
    customSocaAssignments: new Map(),
    customDataLineAssignments: new Map(),
    customDataDestinations: new Map()
  };
}

function initializeScreenSystem() {
  screens['screen_1'] = {
    id: 'screen_1',
    name: 'Screen 1',
    color: screenColors[0],
    color2: screenColors2[0],
    visible: true,
    data: getDefaultScreenData()
  };

  renderScreenTabs();
  initializeCanvases();
}

// The one screen order the whole app walks: tab strip, raster table, gear list and
// every export. screenOrder holds the user's drag-reordered ids; anything it doesn't
// cover (new screens, projects saved before reordering existed) falls back to the
// numeric screen_N order, so an empty screenOrder behaves exactly like the old sort.
function getScreenIdsInOrder() {
  if(typeof screens === 'undefined') return [];
  const numeric = Object.keys(screens).sort((a, b) =>
    (parseInt(a.split('_')[1]) || 0) - (parseInt(b.split('_')[1]) || 0));
  if(typeof screenOrder === 'undefined' || !Array.isArray(screenOrder) || !screenOrder.length) return numeric;

  const seen = new Set();
  const ordered = [];
  screenOrder.forEach(id => {
    if(screens[id] && !seen.has(id)) { seen.add(id); ordered.push(id); }
  });
  numeric.forEach(id => {
    if(!seen.has(id)) { seen.add(id); ordered.push(id); }
  });
  return ordered;
}

// With several Combined blocks the screen tabs are grouped under them, so a big project's
// tabs can be folded away. Screens in no block have no group and always show.
function screenTabGroups() {
  const ids = getScreenIdsInOrder();
  return combinedBlocks
    .map(b => ({ id: b.id, name: b.name, screenIds: ids.filter(id => b.selected.has(id)) }))
    .filter(g => g.screenIds.length > 0);
}

// Groups opened by hand, in Complex or on the Cable tab. The open screen's group also shows, until
// it is closed by hand (foldedScreenTabGroup: that group and screen).
const openScreenTabGroups = new Set();
let foldedScreenTabGroup = null;

// activeId: the screen open in that view (the Cable tab has its own)
function isScreenTabGroupOpen(group, activeId) {
  return openScreenTabGroups.has(group.id) ||
    (group.screenIds.includes(activeId) && foldedScreenTabGroup !== `${group.id}:${activeId}`);
}

function toggleScreenTabGroup(groupId) {
  const group = screenTabGroups().find(g => g.id === groupId);
  if(!group) return;
  const activeId = currentAppMode === 'gear' ? gearActiveScreenId : currentScreenId;
  if(isScreenTabGroupOpen(group, activeId)) {
    openScreenTabGroups.delete(groupId);
    if(group.screenIds.includes(activeId)) foldedScreenTabGroup = `${groupId}:${activeId}`;
  } else {
    openScreenTabGroups.add(groupId);
  }
  renderScreenTabs();
  renderKeySpecsStrip();
  if(currentAppMode === 'gear') renderGearScreenTabs();
}

// The key specs strip above the layout tabs (wide desktop Complex). It shows the open screen
// (keySpecsScreenHtml, set by calculate()), or the whole project once that screen's block is
// closed, with the Combined Specs totals for every screen.
let keySpecsScreenHtml = '';

function keySpecHtml(label, value, note) {
  return `<div class="key-spec"><div class="key-spec-label">${label}</div><div class="key-spec-value">${value}</div>` +
    (note ? `<div class="key-spec-note">${note}</div>` : '') + `</div>`;
}

function renderKeySpecsStrip() {
  const strip = document.getElementById('keySpecsStrip');
  if(!strip) return;
  const group = combinedBlocks.length >= 2 ? screenTabGroups().find(g => g.screenIds.includes(currentScreenId)) : null;
  if(!group || isScreenTabGroupOpen(group, currentScreenId)) {
    strip.innerHTML = keySpecsScreenHtml;
    return;
  }
  const ids = getScreenIdsInOrder();
  const t = combinedSpecsTotals(ids);
  const weight = displayWeightUnit === 'lbs' ? Math.ceil(t.totalWeight * 2.20462) + ' lbs' : Math.ceil(t.totalWeight) + ' kg';
  strip.innerHTML =
    keySpecHtml('Total Panels', t.totalPanels, `all ${ids.length} screens`) +
    keySpecHtml('Total Pixels', t.totalPixels.toLocaleString()) +
    keySpecHtml('Total Amps', `${t.displayAmps.toFixed(1)} A`) +
    keySpecHtml('Data Lines', t.totalDataLines) +
    keySpecHtml('Total Weight', weight);
}

// The screen tabs, under their blocks when there are several. tabHtml(screenId) gives one tab.
function screenTabsHtml(activeId, tabHtml) {
  const screenIds = getScreenIdsInOrder();
  if(combinedBlocks.length < 2) return screenIds.map(tabHtml).join('');
  // All the groups on top, then the open ones' tabs underneath
  const groups = screenTabGroups();
  let html = '';
  groups.forEach(group => {
    const open = isScreenTabGroupOpen(group, activeId);
    html += `<button type="button" class="screen-tab-group" aria-expanded="${open}" onclick="toggleScreenTabGroup('${group.id}')" title="${open ? 'Hide' : 'Show'} these screens">${escapeHtml(group.name)}${open ? '' : ` (${group.screenIds.length})`}</button>`;
  });
  if(groups.length > 0) html = `<div class="screen-tab-groups">${html}</div>`;
  groups.filter(group => isScreenTabGroupOpen(group, activeId)).forEach(group => { html += group.screenIds.map(tabHtml).join(''); });
  return html + screenIds.filter(id => !combinedBlockOf(id)).map(tabHtml).join('');
}

// The full screen order after the tabs on show were dragged into a new one. Folded-away
// screens keep their places.
function screenOrderAfterDrag(shownIds) {
  const shown = new Set(shownIds);
  let next = 0;
  return getScreenIdsInOrder().map(id => shown.has(id) ? shownIds[next++] : id);
}

function renderScreenTabs() {
  const container = document.getElementById('screenTabsContainer');
  if(!container) return;
  
  // Sort screen IDs numerically (screen_1, screen_2, ..., screen_10, screen_11).
  // Draw mode lists only drawn screens, every other mode only normal ones.
  const screenIds = getScreenIdsInOrder().filter(screenFitsMode);

  const html = screenTabsHtml(currentScreenId, screenId => {
    const screen = screens[screenId];
    const isActive = screenId === currentScreenId;
    return `
      <div class="screen-tab ${isActive ? 'active' : ''}"
           data-screen-id="${escapeHtml(screenId)}"
           onclick="switchToScreen('${escapeJsString(screenId)}')">
        <span class="screen-tab-name">${escapeHtml(screen.name)}</span>
        <button class="screen-tab-edit" onclick="event.stopPropagation(); openScreenRenameModal('${escapeJsString(screenId)}')" title="Edit screen">✎</button>
        ${screenIds.length > 1 ? `<button class="screen-tab-close" onclick="event.stopPropagation(); deleteScreen('${escapeJsString(screenId)}')" title="Delete screen">×</button>` : ''}
      </div>
    `;
  });

  // Render tabs into the screen-tabs wrapper, keep the static + button outside
  let tabsWrapper = container.querySelector('.screen-tabs');
  if(!tabsWrapper) {
    tabsWrapper = document.createElement('div');
    tabsWrapper.className = 'screen-tabs';
    container.insertBefore(tabsWrapper, container.firstChild);
  }
  tabsWrapper.innerHTML = html;
}

// Complex shows every screen; Simple only grid screens (a drawn wall has no Simple view).
function screenFitsMode(screenId) {
  return freeDrawMode || !isFreeScreen(screens[screenId].data);
}

// Keeps the current screen in step with the mode. Simple lands on the first grid screen;
// with none, an untouched drawn screen goes back to a blank grid, otherwise a blank screen
// is added. After a file load (followProject) a project of only drawn screens opens in
// Complex instead of growing an extra blank screen.
function ensureScreenForMode(followProject) {
  if(screens[currentScreenId] && screenFitsMode(currentScreenId)) {
    renderScreenTabs();
    return;
  }
  const match = getScreenIdsInOrder().find(screenFitsMode);
  if(match) {
    switchToScreen(match);
    return;
  }
  if(followProject) {
    configureBottomNavForMode('complex');
    switchAppMode('complex');
    return;
  }
  saveCurrentScreenData();
  const data = screens[currentScreenId].data;
  if(data.freePanels.length) {
    addNewScreen();
    return;
  }
  delete data.layoutMode;
  delete data.freeCell_mm;
  delete data.freePanels;
  renderScreenTabs();
}

function switchToScreen(screenId) {
  console.log('=== SWITCHING TO SCREEN ===');
  console.log('Target screen ID:', screenId);
  console.log('Current screen ID before switch:', currentScreenId);
  
  if(!screens[screenId]) {
    console.error('Screen not found:', screenId);
    return;
  }
  
  // Save current screen data
  console.log('Saving current screen data...');
  saveCurrentScreenData();
  
  // Switch to new screen
  currentScreenId = screenId;
  console.log('Current screen ID after switch:', currentScreenId);
  
  // Reset canvas viewport pan and zoom for fresh view of new screen
  canvasZoomLevel = 1.0;
  canvasPanX = 0;
  canvasPanY = 0;
  updateCanvasViewport();
  
  // Load new screen data
  console.log('Loading new screen data...');
  loadScreenData(screenId);
  
  // Update UI
  console.log('Rendering screen tabs...');
  renderScreenTabs();
  
  // Recalculate for new screen
  console.log('Calling calculate()...');
  calculate();
  console.log('=== SCREEN SWITCH COMPLETE ===');
}

function saveCurrentScreenData() {
  const screen = screens[currentScreenId];
  if(!screen) return;
  
  const data = screen.data;
  
  // Dimensions
  data.panelsWide = parseInt(document.getElementById('panelsWide').value) || 0;
  data.panelsHigh = parseInt(document.getElementById('panelsHigh').value) || 0;
  data.wallWidth = document.getElementById('wallWidth').value;
  data.wallHeight = document.getElementById('wallHeight').value;
  data.lengthUnit = displayLengthUnit;
  data.weightUnit = displayWeightUnit;
  data.dimensionMode = 'panels'; // no longer a mode - kept so files round-trip through older builds
  
  // Panel Type
  data.panelType = document.getElementById('panelType').value;
  
  // Power
  data.voltage = parseInt(document.getElementById('voltage').value) || 208;
  data.breaker = parseInt(document.getElementById('breaker').value) || 20;
  data.phase = document.getElementById('phase').value;
  data.derate = document.getElementById('derate').value === 'on';
  data.powerType = document.getElementById('powerType').value;
  data.maxPanelsPerCircuit = document.getElementById('maxPanelsPerCircuit').value;
  
  // Data
  data.processor = document.getElementById('processor').value;
  data.frameRate = parseInt(document.getElementById('frameRate').value) || 60;
  data.bitDepth = parseInt(document.getElementById('bitDepth').value) || 8;
  data.maxPanelsPerData = document.getElementById('maxPanelsPerData').value;
  data.dataStartDir = document.getElementById('dataStartDir').value;
  data.showArrows = showArrowsEnabled;
  data.dataFlip = dataFlipEnabled;
  data.dataRearView = dataRearViewEnabled;
  data.dataLineLabels = dataLineLabelsEnabled;
  data.redundancy = redundancyEnabled;
  data.processorRedundancy = processorRedundancyEnabled;
  data.mx40ConnectionMode = mx40ConnectionMode;

  // Structure
  data.structureType = document.getElementById('structureType').value;
  data.useBumpers = useBumpers; // Save bumper toggle state
  data.use4WayBumpers = use4WayBumpersEnabled; // Save 4-way bumpers state
  
  // CB5-specific options - use the global toggle state
  data.addCB5HalfRow = cb5HalfRowEnabled;
  data.cb5HalfRowPosition = cb5HalfRowPosition;
  data.addHalfCols = halfColEnabled;
  data.halfColPosition = halfColPosition;
  data.halfColsLeft = halfColsLeft;
  data.halfColsRight = halfColsRight;
  data.quarterCorners = quarterCornersEnabled;
  data.cb5HalfRowsAbove = cb5HalfRowsAbove;
  data.cb5HalfRowsBelow = cb5HalfRowsBelow;

  // Share Distro toggle (per-screen) - mirror the global into this screen's data
  if(typeof shareDistroEnabled !== 'undefined') data.sharedDistro = shareDistroEnabled;

  // Phase Balance toggle (per-screen) - mirror the global into this screen's data
  if(typeof phaseBalanceMode !== 'undefined') data.phaseBalance = (phaseBalanceMode === 'balanced');

  // Connection method (Air Frame / Plates) is a global toggle - mirror it into this screen's data
  data.connectionMethod = connectionMethod;
  
  // Cabling - use value if present, otherwise fall back to placeholder default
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
  data.cableDropPosition = cableDropPosition;
  data.powerInPosition = powerInPosition;
  data.xdPlacement = xdPlacement;
  data.distBoxMainHorizPosition = distBoxMainHorizPosition;
  data.distBoxBackupHorizPosition = distBoxBackupHorizPosition;
  data.distBoxMainVertPosition = distBoxMainVertPosition;
  data.distBoxBackupVertPosition = distBoxBackupVertPosition;
  data.cableRearView = cableRearViewEnabled;

  // Canvas
  console.log(`Saving screen data for ${currentScreenId}: canvasOffsetX=${canvasOffsetX}, canvasOffsetY=${canvasOffsetY}`);
  data.canvasX = canvasOffsetX;
  data.canvasY = canvasOffsetY;
  console.log(`After save: data.canvasX=${data.canvasX}, data.canvasY=${data.canvasY}`);
  data.canvasSize = document.getElementById('canvasSize').value;
  data.customCanvasWidth = document.getElementById('customCanvasWidth').value;
  data.customCanvasHeight = document.getElementById('customCanvasHeight').value;
  const snapMode = document.getElementById('snapMode');
  if(snapMode) data.snapMode = snapMode.checked;
  
  // Per-screen state - save current global state to screen data
  data.bumpers = JSON.parse(JSON.stringify(bumpers)); // Deep copy array
  data.nextBumperId = nextBumperId;
  data.bumpersWidth = bumpersWidth;
  data.bumpersInitialized = true; // Mark that bumpers have been saved (even if empty from deletions)
  data.deletedPanels = new Set(deletedPanels); // Copy Set
  data.selectedPanels = new Set(selectedPanels); // Copy Set
  data.customCircuitAssignments = new Map(customCircuitAssignments); // Copy Map
  data.customSocaAssignments = new Map(customSocaAssignments); // Copy Map
  data.customDataLineAssignments = new Map(customDataLineAssignments); // Copy Map
  data.customDataDestinations = new Map(customDataDestinations); // Copy Map

}

function loadScreenData(screenId) {
  const screen = screens[screenId];
  if(!screen) return;
  
  // Set flag to prevent resetCalculator from running during load
  isLoadingScreenData = true;
  
  const data = screen.data;
  
  console.log(`Loading screen data for ${screenId}, canvasX: ${data.canvasX}, canvasY: ${data.canvasY}`);
  
  // Dimensions
  document.getElementById('panelsWide').value = data.panelsWide || '';
  document.getElementById('panelsHigh').value = data.panelsHigh || '';
  document.getElementById('wallWidth').value = data.wallWidth || '';
  document.getElementById('wallHeight').value = data.wallHeight || '';
  
  // Restore unit settings if saved with screen
  if(data.lengthUnit) {
    displayLengthUnit = data.lengthUnit;
  }
  if(data.weightUnit) {
    displayWeightUnit = data.weightUnit;
  }
  // Update unit buttons
  const isImperialScreen = displayLengthUnit === 'ft';
  document.getElementById('unitImperial')?.classList.toggle('active', isImperialScreen);
  document.getElementById('unitMetric')?.classList.toggle('active', !isImperialScreen);
  
  updateWallSizeUnitLabels();

  // Panel Type
  document.getElementById('panelType').value = data.panelType || 'BP2_V2';

  // Re-derive the wall size and pixel fields from this screen's own panel counts, panel type
  // and unit. The stored strings were written under whatever unit and panel were active when
  // the screen was last saved, and a stale one used to reshape the grid on open.
  syncFromPanels();
  
  // Power
  document.getElementById('voltage').value = data.voltage || 208;
  document.getElementById('breaker').value = data.breaker || 20;
  document.getElementById('phase').value = data.phase || '3';
  const derateOn = data.derate === true || data.derate === 'on';
  document.getElementById('derate').value = derateOn ? 'on' : 'off';
  document.getElementById('derateBtn')?.classList.toggle('active', derateOn);
  document.getElementById('powerType').value = data.powerType || 'max';
  document.getElementById('maxPanelsPerCircuit').value = data.maxPanelsPerCircuit || '';
  
  // Data
  document.getElementById('processor').value = data.processor || 'Brompton_SX40';
  document.getElementById('frameRate').value = data.frameRate || 60;
  document.getElementById('bitDepth').value = data.bitDepth || 8;
  document.getElementById('maxPanelsPerData').value = data.maxPanelsPerData || '';
  document.getElementById('dataStartDir').value = data.dataStartDir || 'top';
  showArrowsEnabled = data.showArrows !== false;
  dataFlipEnabled = data.dataFlip || false;
  dataRearViewEnabled = data.dataRearView || false;
  dataLineLabelsEnabled = data.dataLineLabels || false;
  redundancyEnabled = data.redundancy !== false; // Default to true if undefined
  processorRedundancyEnabled = data.processorRedundancy || false;
  
  // Update redundancy button visual state
  const redundancyBtn = document.getElementById('redundancyBtn');
  if(redundancyBtn) {
    redundancyBtn.classList.toggle('active', redundancyEnabled);
  }
  
  // Update processor redundancy button visual state
  const processorRedundancyBtn = document.getElementById('processorRedundancyBtn');
  if(processorRedundancyBtn) {
    processorRedundancyBtn.classList.toggle('active', processorRedundancyEnabled);
  }

  // Restore MX40 connection mode toggle state
  mx40ConnectionMode = data.mx40ConnectionMode || 'direct';
  const mx40DirectBtn = document.getElementById('mx40DirectBtn');
  const mx40IndirectBtn = document.getElementById('mx40IndirectBtn');
  if(mx40DirectBtn && mx40IndirectBtn) {
    mx40DirectBtn.classList.toggle('active', mx40ConnectionMode === 'direct');
    mx40IndirectBtn.classList.toggle('active', mx40ConnectionMode === 'indirect');
  }

  // Update show arrows button visual state
  const showArrowsBtn = document.getElementById('showArrowsBtn');
  if(showArrowsBtn) {
    showArrowsBtn.classList.toggle('active', showArrowsEnabled);
  }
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

  // Structure
  document.getElementById('structureType').value = data.structureType || 'hanging';
  
  // Restore bumpers toggle state
  // Check if useBumpers is explicitly set in data, otherwise check panel default
  if(data.useBumpers !== undefined) {
    useBumpers = data.useBumpers;
  } else {
    // Check if panel type has bumpers disabled by default
    const allPanels = getAllPanels();
    const panel = allPanels[data.panelType];
    useBumpers = !(panel && panel.uses_bumpers === false);
  }
  document.getElementById('useBumpersBtn').classList.toggle('active', useBumpers);
  
  // Show/hide bumper controls based on state
  const bumperControls = document.getElementById('bumperControls');
  const fourWayOption = document.getElementById('fourWayBumperOption');
  if(bumperControls) bumperControls.style.display = useBumpers ? '' : 'none';
  // 4-way bumpers are offered on hung CB5 walls only
  const isCB5Screen = data.panelType === 'CB5_MKII' || data.panelType === 'CB5_MKII_HALF';
  if(fourWayOption) fourWayOption.style.display = (useBumpers && isCB5Screen && (data.structureType || 'hanging') === 'hanging') ? 'block' : 'none';
  
  // Restore 4-way bumpers state
  use4WayBumpersEnabled = data.use4WayBumpers || false;
  const use4WayBtn = document.getElementById('use4WayBumpersBtn');
  if(use4WayBtn) use4WayBtn.classList.toggle('active', use4WayBumpersEnabled);
  
  // Cabling
  const wallToFloorEl = document.getElementById('wallToFloor');
  const distroToWallEl = document.getElementById('distroToWall');
  const processorToWallEl = document.getElementById('processorToWall');
  const cablePickEl = document.getElementById('cablePick');
  const xdToProcessorEl = document.getElementById('xdToProcessor');
  const xdToWallEl = document.getElementById('xdToWall');

  // Set value only if non-default, otherwise leave empty to show placeholder
  if(wallToFloorEl) wallToFloorEl.value = cableInputValue(data.wallToFloor, CABLE_INPUT_DEFAULTS.wallToFloor);
  if(distroToWallEl) distroToWallEl.value = cableInputValue(data.distroToWall, CABLE_INPUT_DEFAULTS.distroToWall);
  if(processorToWallEl) processorToWallEl.value = cableInputValue(data.processorToWall, CABLE_INPUT_DEFAULTS.processorToWall);
  if(cablePickEl) cablePickEl.value = cableInputValue(data.cablePick, CABLE_INPUT_DEFAULTS.cablePick);
  if(xdToProcessorEl) xdToProcessorEl.value = cableInputValue(data.xdToProcessor, CABLE_INPUT_DEFAULTS.xdToProcessor);
  if(xdToWallEl) xdToWallEl.value = cableInputValue(data.xdToWall, CABLE_INPUT_DEFAULTS.xdToWall);

  // Restore cable drop toggle buttons
  cableDropPosition = data.cableDropPosition || 'behind';
  document.getElementById('cableDropBehindBtn')?.classList.toggle('active', cableDropPosition === 'behind');
  document.getElementById('cableDropSRBtn')?.classList.toggle('active', cableDropPosition === 'sr');
  document.getElementById('cableDropSLBtn')?.classList.toggle('active', cableDropPosition === 'sl');

  powerInPosition = data.powerInPosition || 'top';
  document.getElementById('powerInTopBtn')?.classList.toggle('active', powerInPosition === 'top');
  document.getElementById('powerInBottomBtn')?.classList.toggle('active', powerInPosition === 'bottom');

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

  // Canvas - FORCE to proper values
  const loadedX = (typeof data.canvasX === 'number') ? data.canvasX : 0;
  const loadedY = (typeof data.canvasY === 'number') ? data.canvasY : 0;
  
  // Set global variables
  canvasOffsetX = loadedX;
  canvasOffsetY = loadedY;
  
  // Update input fields
  document.getElementById('canvasX').value = loadedX;
  document.getElementById('canvasY').value = loadedY;
  
  // ALSO update the screen data to ensure it's correct
  data.canvasX = loadedX;
  data.canvasY = loadedY;
  
  console.log(`After loading: global canvasOffsetX=${canvasOffsetX}, canvasOffsetY=${canvasOffsetY}`);
  console.log(`After loading: data.canvasX=${data.canvasX}, data.canvasY=${data.canvasY}`);
  
  document.getElementById('canvasSize').value = data.canvasSize || '4K_UHD';
  document.getElementById('customCanvasWidth').value = data.customCanvasWidth || '';
  document.getElementById('customCanvasHeight').value = data.customCanvasHeight || '';
  syncSizePresetButtons('canvasSize');
  const snapMode = document.getElementById('snapMode');
  if(snapMode) snapMode.checked = data.snapMode || false;
  
  // Trigger panel type change to update 4-way bumper visibility
  const panelType = data.panelType || 'CB5_MKII';
  const isCB5 = panelType === 'CB5_MKII' || panelType === 'CB5_MKII_HALF';
  if(fourWayOption) {
    fourWayOption.style.display = isCB5 && useBumpers ? 'block' : 'none';
  }
  
  // Update placeholders to show dynamic defaults
  // Data limit uses port capacity calculation (varies with frame rate + bit depth)
  updateSuggestedDataLimit();
  // Update circuit limit after a short delay to ensure power settings are loaded
  setTimeout(() => {
    updateSuggestedCircuitLimit();
  }, 0);
  
  // Structure editing globals are app-wide, not per-screen - clear them so a stale manual
  // mode or undo stack can't write another screen's bumpers onto this one
  resetStructureEditingState();

  // Per-screen state - restore from screen data to global variables
  bumpers = data.bumpers ? JSON.parse(JSON.stringify(data.bumpers)) : [];
  nextBumperId = data.nextBumperId || 1;
  bumpersWidth = data.bumpersWidth || 0;
  deletedPanels = data.deletedPanels ? new Set(data.deletedPanels) : new Set();
  selectedPanels = data.selectedPanels ? new Set(data.selectedPanels) : new Set();
  customCircuitAssignments = data.customCircuitAssignments ? new Map(data.customCircuitAssignments) : new Map();
  customSocaAssignments = data.customSocaAssignments ? new Map(data.customSocaAssignments) : new Map();
  customDataLineAssignments = data.customDataLineAssignments ? new Map(data.customDataLineAssignments) : new Map();
  customDataDestinations = data.customDataDestinations ? new Map(data.customDataDestinations) : new Map();

  // Clear all canvases when switching screens. Skipped when this screen's state is only
  // being borrowed (isBorrowingScreenData) - nothing calls calculate() to repaint after
  // that, so clearing would leave the open screen's layouts and specs blank.
  if(!isBorrowingScreenData) {
    const canvases = ['standardCanvas', 'structureCanvas', 'powerCanvas', 'dataCanvas', 'canvasViewCanvas'];
    canvases.forEach(canvasId => {
      const canvas = document.getElementById(canvasId);
      if(canvas) {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    });

    // Clear results display
    const resultsEl = document.getElementById('results');
    if(resultsEl) resultsEl.innerText = '';
  }
  
  // Update CB5 half panel toggle visibility (panelType and isCB5 already declared above)
  const cb5HalfPanelToggle = document.getElementById('cb5HalfPanelToggle');
  if(cb5HalfPanelToggle) {
    cb5HalfPanelToggle.style.display = halfPanelTypeOf(panelType) ? 'block' : 'none';
  }
  
  // Update connecting plates visibility
  updateConnectingPlatesVisibility(panelType);
  
  // Restore per-screen CB5 half row toggle, position and counts, and the half columns
  loadCB5HalfRowState(data, panelType);
  loadHalfColState(data, panelType);

  // Restore per-screen Share Distro toggle
  if(typeof shareDistroEnabled !== 'undefined') {
    shareDistroEnabled = !!data.sharedDistro;
    const shareDistroBtn = document.getElementById('shareDistroBtn');
    if(shareDistroBtn) { shareDistroBtn.classList.toggle('active', shareDistroEnabled); shareDistroBtn.textContent = shareDistroEnabled ? 'On' : 'Off'; }
  }

  // Restore per-screen Phase Balance toggle
  if(typeof phaseBalanceMode !== 'undefined') {
    phaseBalanceMode = data.phaseBalance ? 'balanced' : 'aswired';
    const phaseBalanceBtn = document.getElementById('phaseBalanceBtn');
    if(phaseBalanceBtn) { phaseBalanceBtn.classList.toggle('active', data.phaseBalance); phaseBalanceBtn.textContent = data.phaseBalance ? 'On' : 'Off'; }
  }

  // Restore connection method (global + button highlight). Set directly rather than calling
  // setConnectionMethod() - that fires calculate() mid-load; loadScreenData ends with its own.
  connectionMethod = data.connectionMethod || 'airframe';
  document.getElementById('connectionAirframeBtn')?.classList.toggle('active', connectionMethod === 'airframe');
  document.getElementById('connectionPlatesBtn')?.classList.toggle('active', connectionMethod === 'plates');
  
  // Reset bumper globals based on structure type - this ensures structure view shows correct bumpers.
  // Gated on useBumpers: a screen saved with bumpers off would otherwise reload with a band
  // reserved on the structure canvas and nothing in it, which reads as "bumpers missing".
  const structureType = data.structureType || 'hanging';
  if(!useBumpers) {
    showTopBumper = false;
    showBottomBumper = false;
  } else if(structureType === 'hanging') {
    showTopBumper = true;
    showBottomBumper = false;
  } else { // ground
    showTopBumper = false;
    showBottomBumper = true;
  }
  
  // Only initialize bumpers if they haven't been customized/saved yet for this screen
  // If bumpersInitialized is true, the bumpers array (even if empty) reflects user's choices -
  // unless it is empty, which no longer reflects anything. saveCurrentScreenData() stamps
  // bumpersInitialized unconditionally, so a transient empty array that coincided with a save
  // used to bake a permanently bumperless screen into the file with no way back.
  const bumpersLostNotCleared = data.bumpersInitialized && bumpers.length === 0;
  if((!data.bumpersInitialized || bumpersLostNotCleared) && (showTopBumper || showBottomBumper) && data.panelsWide > 0) {
    initializeBumpers();
  }
  
  // The Source feed comes from the data port plan, which reads this screen's restored
  // assignments, so it can only be shown once they are all loaded
  loadSourceFeedIntoCableTab(screenId);

  // Clear flag after all data is loaded
  isLoadingScreenData = false;
}

// Generate a distinct color for screens beyond the predefined 10
function generateCustomScreenColor(screenNumber) {
  // Use HSL color space for better color distribution
  // Start after the 10 predefined colors, cycle through hues
  const baseHue = ((screenNumber - 11) * 137) % 360; // Golden angle for good distribution
  const saturation = 40; // 40% saturation for muted colors
  const lightness = 50;  // 50% lightness
  
  return `hsl(${baseHue}, ${saturation}%, ${lightness}%)`;
}

function addNewScreen() {
  console.log('=== ADDING NEW SCREEN ===');
  
  // Save current screen data first (including any name changes)
  console.log('Saving current screen before adding new screen...');
  saveCurrentScreenData();
  
  screenIdCounter++;
  const newScreenId = `screen_${screenIdCounter}`;
  const screenNumber = Object.keys(screens).length + 1;
  
  // Use predefined colors for first 10 screens, generate custom colors for the rest
  let color, color2;
  if(screenNumber <= screenColors.length) {
    color = screenColors[screenNumber - 1];
    color2 = screenColors2[screenNumber - 1];
  } else {
    color = generateCustomScreenColor(screenNumber);
    color2 = darkenColor(color, 30);
  }
  
  console.log('New screen ID:', newScreenId);
  console.log('Screen number:', screenNumber);
  console.log('Screen color:', color);
  
  screens[newScreenId] = {
    id: newScreenId,
    name: `Screen ${screenNumber}`,
    color: color,
    color2: color2,
    visible: true,
    data: getDefaultScreenData()
  };

  // Canvas size is a system-wide setting (see dom-setup.js) — inherit the
  // current value instead of resetting the new screen to the 4K_UHD default
  const sizeEl = document.getElementById('canvasSize');
  if(sizeEl) {
    screens[newScreenId].data.canvasSize = sizeEl.value;
    screens[newScreenId].data.customCanvasWidth = document.getElementById('customCanvasWidth').value;
    screens[newScreenId].data.customCanvasHeight = document.getElementById('customCanvasHeight').value;
  }

  console.log('New screen created:', screens[newScreenId]);
  console.log('All screens:', Object.keys(screens));

  // Add new screen to all canvases' visibility tracking
  // Visible only in current canvas, hidden in others
  Object.keys(canvases).forEach(canvasId => {
    if(!canvases[canvasId].data.screenVisibility) {
      canvases[canvasId].data.screenVisibility = {};
    }
    canvases[canvasId].data.screenVisibility[newScreenId] = (canvasId === currentCanvasId);
  });

  renderScreenTabs();

  // Switch to the new screen
  console.log('Switching to new screen...');
  switchToScreen(newScreenId);

  // If we're on the canvas or raster page, make sure canvas stays visible
  if(currentMobileView === 'canvas' || currentMobileView === 'raster') {
    const canvasContainer = document.getElementById('canvasContainer');
    const canvasTabsEl = document.getElementById('canvasTabsContainer');
    if(canvasTabsEl) canvasTabsEl.style.display = 'flex';
    if(canvasContainer) canvasContainer.style.display = 'block';
    if(typeof showCanvasView === 'function') {
      showCanvasView();
    }
    // Also keep raster table visible
    if(currentMobileView === 'raster') {
      const rasterTable = document.getElementById('rasterScreenTableContainer');
      if(rasterTable) rasterTable.style.display = 'block';
    }
  }
}

function deleteScreen(screenId) {
  if(Object.keys(screens).filter(screenFitsMode).length === 1) {
    showAlert('Cannot delete the last screen');
    return;
  }

  delete screens[screenId];
  removeScreenFromCombinedBlocks(screenId);
  removeScreenFromJoinedRuns(screenId);

  // Remove screen from all canvases' visibility tracking
  Object.keys(canvases).forEach(canvasId => {
    if(canvases[canvasId].data.screenVisibility) {
      delete canvases[canvasId].data.screenVisibility[screenId];
    }
  });

  // Clear canvas selection if the deleted screen was selected
  if(selectedCanvasScreenId === screenId) {
    selectedCanvasScreenId = null;
  }

  if(currentScreenId === screenId) {
    currentScreenId = getScreenIdsInOrder().find(screenFitsMode);
    loadScreenData(currentScreenId);
  }

  renderScreenTabs();
  calculate();

  // Explicitly redraw canvas to remove deleted screen
  showCanvasView();
}

let screenToRename = null;

function openScreenRenameModal(screenId) {
  screenToRename = screenId;
  const screen = screens[screenId];
  document.getElementById('screenRenameInput').value = screen.name;
  
  // Set primary color picker value
  const colorInput = document.getElementById('screenColorInput');
  const colorPreview = document.getElementById('screenColorPreview');
  colorInput.value = screen.color;
  colorPreview.textContent = screen.color;
  colorPreview.style.background = screen.color;
  
  // Set secondary color picker value
  const color2Input = document.getElementById('screenColor2Input');
  const color2Preview = document.getElementById('screenColor2Preview');
  const color2Value = screen.color2 || darkenColor(screen.color, 30);
  color2Input.value = color2Value;
  color2Preview.textContent = color2Value;
  color2Preview.style.background = color2Value;
  
  // Update preview when primary color changes
  colorInput.oninput = function() {
    colorPreview.textContent = this.value;
    colorPreview.style.background = this.value;
  };
  
  // Update preview when secondary color changes
  color2Input.oninput = function() {
    color2Preview.textContent = this.value;
    color2Preview.style.background = this.value;
  };
  
  document.getElementById('screenRenameModal').classList.add('active');
}

function closeScreenRenameModal() {
  document.getElementById('screenRenameModal').classList.remove('active');
  screenToRename = null;
}

function resetSelectedScreen() {
  const targetId = screenToRename;
  if(!targetId || !screens[targetId]) {
    showAlert('No screen selected to reset');
    return;
  }
  showConfirm('Reset "' + screens[targetId].name + '" to a blank configuration? This cannot be undone.', 'Reset Screen')
    .then(function(confirmed) {
      if(!confirmed) return;
      // Make the edited screen active so inputs + canvases reflect it, then reset it.
      if(targetId !== currentScreenId) switchToScreen(targetId);
      // Clears data + inputs + canvases; keeps panelType, canvas position, and the screen's colors.
      resetCalculator();
      // Reset the screen name back to the default "Screen N" (N = its position).
      screens[targetId].name = 'Screen ' + (Object.keys(screens).indexOf(targetId) + 1);
      renderScreenTabs();
      if((currentAppMode === 'raster' || currentMobileView === 'canvas') && typeof renderRasterScreenTable === 'function') {
        renderRasterScreenTable();
      }
      closeScreenRenameModal();
    });
}

function saveScreenRename() {
  const newName = document.getElementById('screenRenameInput').value.trim().substring(0, 50);
  if(!newName) {
    showAlert('Please enter a screen name');
    return;
  }

  if(screenToRename && screens[screenToRename]) {
    screens[screenToRename].name = newName;
    screens[screenToRename].color = document.getElementById('screenColorInput').value;
    screens[screenToRename].color2 = document.getElementById('screenColor2Input').value;
    renderScreenTabs();
    // Update all views to show the new name/color
    generateLayout('standard');
    generateStructureLayout();
    generateLayout('power');
    generateLayout('data');
    showCanvasView();
  }
  
  closeScreenRenameModal();
}

function duplicateScreen() {
  if(!screenToRename || !screens[screenToRename]) {
    showAlert('No screen selected to duplicate');
    return;
  }

  // Capture the current screen's live state into its data first, so duplicating
  // the active screen reflects unsaved edits.
  saveCurrentScreenData();

  const sourceScreen = screens[screenToRename];

  // Generate new screen ID
  screenIdCounter++;
  const newScreenId = `screen_${screenIdCounter}`;
  const screenNumber = Object.keys(screens).length + 1;

  // Deep clone the screen data, preserving Sets/Maps. JSON.parse(JSON.stringify())
  // would turn deletedPanels/selectedPanels (Sets) and the custom*Assignments
  // (Maps) into {}, and loadScreenData would then throw on new Set({}) / new Map({}).
  const srcData = sourceScreen.data;
  const clonedData = {};
  Object.keys(srcData).forEach(key => {
    const val = srcData[key];
    if(val instanceof Set) {
      clonedData[key] = new Set(val);
    } else if(val instanceof Map) {
      clonedData[key] = new Map(val);
    } else if(val && typeof val === 'object') {
      clonedData[key] = JSON.parse(JSON.stringify(val));
    } else {
      clonedData[key] = val;
    }
  });
  // A split belongs to its screen's own canvases; the copy gets its own when it is drawn
  delete clonedData.split;

  const _baseName = sourceScreen.name.replace(/ \(\d+\)$/, '');
  const _existingNames = Object.values(screens).map(s => s.name);
  let _dupNum = 2;
  while (_existingNames.includes(_baseName + ' (' + _dupNum + ')')) _dupNum++;
  const newScreen = {
    id: newScreenId,
    name: _baseName + ' (' + _dupNum + ')',
    color: sourceScreen.color,
    color2: sourceScreen.color2,
    visible: true,
    data: clonedData
  };

  screens[newScreenId] = newScreen;

  // Add new screen to all canvases' visibility tracking
  Object.keys(canvases).forEach(canvasId => {
    if(!canvases[canvasId].data.screenVisibility) {
      canvases[canvasId].data.screenVisibility = {};
    }
    canvases[canvasId].data.screenVisibility[newScreenId] = (canvasId === currentCanvasId);
  });

  renderScreenTabs();

  closeScreenRenameModal();

  // Switch to the new screen
  switchToScreen(newScreenId);
}


function resetCurrentScreenOnPanelChange() {
  const screen = screens[currentScreenId];
  if(!screen) return;

  // Only reset dimensions, keep canvas position and other settings
  screen.data.panelsWide = 0;
  screen.data.panelsHigh = 0;
  screen.data.wallWidth = '';
  screen.data.wallHeight = '';

  document.getElementById('panelsWide').value = '';
  document.getElementById('panelsHigh').value = '';
  document.getElementById('wallWidth').value = '';
  document.getElementById('wallHeight').value = '';
}

