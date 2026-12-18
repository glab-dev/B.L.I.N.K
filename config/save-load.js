// ==================== CONFIGURATION SAVE/LOAD ====================
// Save and load .blinkled files, MX40 mode toggle visibility.

// Build the full project config object from current app state.
// Shared by saveConfiguration() (file export) and quickSaveToApp() (save to app/cloud).
function buildCurrentConfig() {
  const configName = document.getElementById('configName').value.trim() || 'LED_Wall_Config';

  // Save current screen data first
  saveCurrentScreenData();
  if(typeof saveCurrentCanvasData === 'function') saveCurrentCanvasData();

  // Prepare screens data for saving (convert Sets to Arrays)
  const screensData = {};
  Object.keys(screens).forEach(screenId => {
    const screen = screens[screenId];
    const data = screen.data;
    
    // Safely convert deletedPanels
    let deletedPanelsArray = [];
    if(data.deletedPanels instanceof Set) {
      deletedPanelsArray = Array.from(data.deletedPanels);
    } else if(Array.isArray(data.deletedPanels)) {
      deletedPanelsArray = data.deletedPanels;
    }
    
    // Safely convert customCircuitAssignments
    let circuitAssignmentsArray = [];
    if(data.customCircuitAssignments instanceof Map) {
      circuitAssignmentsArray = Array.from(data.customCircuitAssignments.entries());
    } else if(Array.isArray(data.customCircuitAssignments)) {
      circuitAssignmentsArray = data.customCircuitAssignments;
    }

    // Safely convert customSocaAssignments
    let socaAssignmentsArray = [];
    if(data.customSocaAssignments instanceof Map) {
      socaAssignmentsArray = Array.from(data.customSocaAssignments.entries());
    } else if(Array.isArray(data.customSocaAssignments)) {
      socaAssignmentsArray = data.customSocaAssignments;
    }

    // Safely convert customDataLineAssignments
    let dataLineAssignmentsArray = [];
    if(data.customDataLineAssignments instanceof Map) {
      dataLineAssignmentsArray = Array.from(data.customDataLineAssignments.entries());
    } else if(Array.isArray(data.customDataLineAssignments)) {
      dataLineAssignmentsArray = data.customDataLineAssignments;
    }

    // Safely convert customDataDestinations (values are { proc, box } objects)
    let dataDestinationsArray = [];
    if(data.customDataDestinations instanceof Map) {
      dataDestinationsArray = Array.from(data.customDataDestinations.entries());
    } else if(Array.isArray(data.customDataDestinations)) {
      dataDestinationsArray = data.customDataDestinations;
    }
    
    // Build data object explicitly without spread to avoid Set/Map issues
    screensData[screenId] = {
      name: screen.name,
      color: screen.color,
      color2: screen.color2,
      visible: screen.visible,
      showName: screen.showName !== false,
      showCoordinates: screen.showCoordinates !== false,
      showPixelDimensions: screen.showPixelDimensions !== false,
      showCrosshair: screen.showCrosshair !== false,
      data: {
        panelsWide: data.panelsWide,
        panelsHigh: data.panelsHigh,
        wallWidth: data.wallWidth,
        wallHeight: data.wallHeight,
        lengthUnit: data.lengthUnit,
        weightUnit: data.weightUnit,
        dimensionMode: data.dimensionMode,
        panelType: data.panelType,
        voltage: data.voltage,
        breaker: data.breaker,
        phase: data.phase,
        derate: data.derate,
        powerType: data.powerType,
        maxPanelsPerCircuit: data.maxPanelsPerCircuit,
        sharedDistro: data.sharedDistro || false,
        phaseBalance: data.phaseBalance || false,
        processor: data.processor,
        frameRate: data.frameRate,
        bitDepth: data.bitDepth,
        maxPanelsPerData: data.maxPanelsPerData,
        dataStartDir: data.dataStartDir,
        showArrows: data.showArrows,
        dataFlip: data.dataFlip,
        dataRearView: data.dataRearView,
        dataLineLabels: data.dataLineLabels,
        redundancy: data.redundancy,
        processorRedundancy: data.processorRedundancy,
        structureType: data.structureType,
        useBumpers: data.useBumpers,
        use4WayBumpers: data.use4WayBumpers,
        addCB5HalfRow: data.addCB5HalfRow,
        cb5HalfRowPosition: data.cb5HalfRowPosition,
        cb5HalfRowsAbove: data.cb5HalfRowsAbove,
        cb5HalfRowsBelow: data.cb5HalfRowsBelow,
        addHalfCols: data.addHalfCols,
        halfColPosition: data.halfColPosition,
        halfColsLeft: data.halfColsLeft,
        halfColsRight: data.halfColsRight,
        quarterCorners: data.quarterCorners,
        wallBuild: data.wallBuild,
        layoutMode: data.layoutMode,
        freeCell_mm: data.freeCell_mm,
        freePanels: data.freePanels,
        freeDataPaths: data.freeDataPaths,
        freeDataMode: data.freeDataMode,
        combinedDataManual: data.combinedDataManual,
        freeBumpers: data.freeBumpers,
        freeBumpersPosition: data.freeBumpersPosition,
        connectionMethod: data.connectionMethod,
        wallToFloor: data.wallToFloor,
        distroToWall: data.distroToWall,
        processorToWall: data.processorToWall,
        serverToProcessor: data.serverToProcessor,
        cablePick: data.cablePick,
        cableDropPosition: data.cableDropPosition,
        powerInPosition: data.powerInPosition,
        xdPlacement: data.xdPlacement,
        xdToProcessor: data.xdToProcessor,
        xdToWall: data.xdToWall,
        distBoxOnWall: data.distBoxOnWall,
        // These feed the cable-length math, so losing them on save/load changed the
        // gear list silently. Files saved before this carry none of them and still
        // fall back to the defaults on load, which is the best that can be done.
        distBoxMainHorizPosition: data.distBoxMainHorizPosition,
        distBoxMainVertPosition: data.distBoxMainVertPosition,
        distBoxBackupHorizPosition: data.distBoxBackupHorizPosition,
        distBoxBackupVertPosition: data.distBoxBackupVertPosition,
        cableRearView: data.cableRearView,
        canvasX: data.canvasX,
        canvasY: data.canvasY,
        split: data.split || undefined,
        canvasSize: data.canvasSize,
        customCanvasWidth: data.customCanvasWidth,
        customCanvasHeight: data.customCanvasHeight,
        snapMode: data.snapMode,
        arrowKeyIncrement: data.arrowKeyIncrement,
        canvasExportFormat: data.canvasExportFormat,
        showTopBumper: data.showTopBumper,
        showBottomBumper: data.showBottomBumper,
        topBumper1wColumn: data.topBumper1wColumn,
        bottomBumper1wColumn: data.bottomBumper1wColumn,
        bumpers: Array.isArray(data.bumpers) ? data.bumpers : [],
        bumpersInitialized: data.bumpersInitialized || false,
        nextBumperId: data.nextBumperId || 1,
        bumpersWidth: data.bumpersWidth || 0,
        bumperAutoSig: typeof data.bumperAutoSig === 'string' ? data.bumperAutoSig : undefined,
        deletedPanels: deletedPanelsArray,
        customCircuitAssignments: circuitAssignmentsArray,
        customSocaAssignments: socaAssignmentsArray,
        customDataLineAssignments: dataLineAssignmentsArray,
        customDataDestinations: dataDestinationsArray,
        mx40ConnectionMode: data.mx40ConnectionMode || 'direct',
        processorUnit: data.processorUnit
      },
      calculatedData: screen.calculatedData || {}
    };
  });

  // Prepare canvases data (multi-canvas tabs)
  const canvasesData = {};
  if(typeof canvases !== 'undefined') {
    Object.keys(canvases).forEach(canvasId => {
      const c = canvases[canvasId];
      if(!c || typeof c !== 'object') return;
      const cd = (c.data && typeof c.data === 'object') ? c.data : {};
      canvasesData[canvasId] = {
        id: c.id,
        name: c.name,
        data: {
          canvasSize: cd.canvasSize || '4K_UHD',
          customCanvasWidth: cd.customCanvasWidth || 3840,
          customCanvasHeight: cd.customCanvasHeight || 2160,
          splitMade: cd.splitMade === true,
          screenVisibility: cd.screenVisibility || {},
          zoom: (typeof cd.zoom === 'number') ? cd.zoom : 1.0,
          panX: (typeof cd.panX === 'number') ? cd.panX : 0,
          panY: (typeof cd.panY === 'number') ? cd.panY : 0,
          exportFilename: cd.exportFilename || '',
          exportFormat: cd.exportFormat || 'png',
          snapMode: cd.snapMode !== false,
          arrowKeyIncrement: (typeof cd.arrowKeyIncrement === 'number') ? cd.arrowKeyIncrement : 10,
          titleBlock: (typeof tbCloneState === 'function') ? tbCloneState(cd.titleBlock) : undefined
        }
      };
    });
  }

  // Embed any custom panel specs the project uses so the file is self-contained.
  // Custom panels otherwise live only in localStorage and won't resolve when the
  // file is opened on another device/browser, crashing the load.
  const usedCustomPanels = {};
  if(typeof customPanels !== 'undefined') {
    Object.keys(screens).forEach(screenId => {
      const pt = (screens[screenId] && screens[screenId].data) ? screens[screenId].data.panelType : null;
      if(pt && customPanels[pt]) {
        usedCustomPanels[pt] = customPanels[pt];
      }
    });
  }

  // Same for custom processors — they also live only in localStorage.
  const usedCustomProcessors = {};
  if(typeof customProcessors !== 'undefined') {
    Object.keys(screens).forEach(screenId => {
      const pr = (screens[screenId] && screens[screenId].data) ? screens[screenId].data.processor : null;
      if(pr && customProcessors[pr]) {
        usedCustomProcessors[pr] = customProcessors[pr];
      }
    });
  }

  // Gather all configuration
  const config = {
    version: '2.0',
    timestamp: new Date().toISOString(),
    name: configName,
    currentScreenId: currentScreenId,
    screenIdCounter: screenIdCounter,
    // Drag-reordered tab order. Absent in files saved before reordering existed, which
    // is why getScreenIdsInOrder()/getCanvasIdsInOrder() fall back to numeric id order.
    screenOrder: (typeof getScreenIdsInOrder === 'function') ? getScreenIdsInOrder() : [],
    canvasOrder: (typeof getCanvasIdsInOrder === 'function') ? getCanvasIdsInOrder() : [],
    screens: screensData,
    // Multi-canvas tabs
    canvases: canvasesData,
    currentCanvasId: (typeof currentCanvasId !== 'undefined') ? currentCanvasId : null,
    canvasIdCounter: (typeof canvasIdCounter !== 'undefined') ? canvasIdCounter : 1,
    // Global settings
    displayLengthUnit: displayLengthUnit,
    displayWeightUnit: displayWeightUnit,
    // Custom panel/processor specs used by this project (so it loads on any device)
    customPanels: usedCustomPanels,
    customProcessors: usedCustomProcessors,
    // Per-project gear code overrides (if any)
    gearCodeOverrides: (typeof getGearCodeOverridesForSave === 'function') ? getGearCodeOverridesForSave() : undefined,
    // Per-project spare quantity overrides from the combined gear list (if any)
    spareOverrides: (typeof getSpareOverridesForSave === 'function') ? getSpareOverridesForSave() : undefined,
    // Combined view arrangement (selection order + manual drag offsets) so the layout,
    // and the PDF combined diagram built from it, survives save/reload
    combinedView: (typeof getCombinedViewSaveState === 'function') ? getCombinedViewSaveState() : undefined,
    // Project-wide Source feeds, one per processor (name, distance, shared signal)
    sourceFeeds: (typeof getSourceFeedsForSave === 'function') ? getSourceFeedsForSave() : undefined,
    // Cable unit for cable distances and lengths ('ft' or 'm')
    cableUnit: (typeof cableUnit !== 'undefined') ? cableUnit : 'ft',
    // Project logo (base64 data URL) — null if no logo uploaded
    logo: (typeof projectLogo !== 'undefined') ? projectLogo : null
  };

  return config;
}

// Save/Load configuration functions
async function saveConfiguration() {
  const config = buildCurrentConfig();
  const configName = config.name;

  // Add to recent projects
  addToRecentProjects(config);

  // Convert to JSON and save via file picker
  const json = JSON.stringify(config, null, 2);
  const fileName = `${configName.replace(/\s+/g, '_')}.blinkled`;

  const blob = new Blob([json], { type: 'application/json' });

  const saved = await saveBlobToDevice(blob, fileName, {
    mimeType: 'application/json',
    description: 'LED Config Files',
    accept: { 'application/json': ['.blinkled', '.led', '.ledconfig'] }
  });
  if(saved === true) showAlert(`Configuration "${configName}" saved successfully!`);
}

// Quick Save: save the project into the app (localStorage + cloud when signed in)
// and make it recallable from Recent — without exporting a file to the device.
async function quickSaveToApp() {
  // Ensure the project has a name so it's identifiable in Recent
  const nameInput = document.getElementById('configName');
  let name = nameInput.value.trim();
  if(!name) {
    const entered = await showPrompt('Name this project to save it:', '', 'Quick Save');
    name = (entered || '').trim();
    if(!name) return; // cancelled or left blank
    nameInput.value = name;
  }

  // Build the config and save to recents (handles localStorage + Supabase upsert when signed in)
  const config = buildCurrentConfig();
  addToRecentProjects(config);

  // Confirmation, branched on auth state
  const signedIn = (typeof isAuthenticated === 'function' && isAuthenticated());
  if(signedIn) {
    showAlert(`"${name}" saved to your account — available on all your devices. Open it from Recent.`, 'Saved');
  } else {
    showAlert(`"${name}" saved on this device. Open it from Recent.`, 'Saved');
  }
}

// Open a project. Where the File System Access API exists (Chrome/Edge desktop)
// this uses the native picker so we keep a handle to the chosen file, which lets
// every later export open its Save As dialog in that project's own folder.
// Everywhere else it falls back to the hidden file input below, unchanged.
async function openConfiguration() {
  if(!window.showOpenFilePicker) {
    document.getElementById('loadConfigInput').click();
    return;
  }
  let handle;
  try {
    const picked = await window.showOpenFilePicker({
      id: BLINK_SAVE_PICKER_ID,
      multiple: false,
      types: [{
        description: 'LED Config Files',
        accept: { 'application/json': ['.blinkled', '.led', '.ledconfig'] }
      }]
    });
    handle = picked[0];
  } catch(e) {
    if(e.name !== 'AbortError') document.getElementById('loadConfigInput').click();
    return;
  }

  const file = await handle.getFile();
  if(file.size > 10 * 1024 * 1024) {
    showAlert('Configuration file is too large (max 10MB).');
    return;
  }
  const fileBaseName = file.name.replace(/\.(blinkled|led|ledconfig)$/i, '');
  try {
    applyConfiguration(JSON.parse(await file.text()), fileBaseName);
    // Exports now default to the folder this project came from.
    rememberSaveLocation(handle);
    // The hidden input's onchange does this on the fallback path.
    if(typeof closeMobileMenu === 'function') closeMobileMenu();
  } catch(err) {
    showAlert('Error loading configuration: ' + err.message);
    console.error('Load error:', err);
  }
}

function loadConfiguration(event) {
  const file = event.target.files[0];
  if(!file) return;

  // File size check (max 10MB)
  if(file.size > 10 * 1024 * 1024) {
    showAlert('Configuration file is too large (max 10MB).');
    return;
  }

  // Use the loaded file's name (extension stripped) as the project name
  const fileBaseName = file.name.replace(/\.(blinkled|led|ledconfig)$/i, '');

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const config = JSON.parse(e.target.result);
      applyConfiguration(config, fileBaseName);
    } catch(err) {
      showAlert('Error loading configuration: ' + err.message);
      console.error('Load error:', err);
    }
    // Reset file input
    event.target.value = '';
  };
  reader.readAsText(file);
}

// Start a fresh project without reloading the app. Clears the current project back to a
// single blank Screen 1; the hamburger menu's refresh button is an app-update mechanism
// and is deliberately not reused here.
function newProject() {
  showConfirm('Start a new project? Any unsaved changes will be lost.', 'New Project', 'Start New')
    .then(function(confirmed) {
      if(!confirmed) return;
      closeMobileMenu();

      // Empty the project containers, then rebuild the single default screen.
      // initializeScreenSystem() calls initializeCanvases(), which only builds a
      // default canvas when canvases is empty — so clear it first.
      screens = {};
      screenIdCounter = 1;
      screenOrder = [];
      currentScreenId = 'screen_1';
      canvases = {};
      canvasIdCounter = 0;
      canvasOrder = [];
      currentCanvasId = null;
      initializeScreenSystem();

      // Sync the form and every per-screen global from the fresh defaults. This is the
      // only step that resets customSocaAssignments — resetCalculator() misses it.
      loadScreenData('screen_1');

      // Blanket-reset the form plus the structure/bumper/undo globals that
      // loadScreenData doesn't own.
      resetCalculator();

      // Project-level state
      document.getElementById('configName').value = '';
      if(typeof projectLogo !== 'undefined') projectLogo = null;
      if(typeof loadProjectGearCodeOverrides === 'function') loadProjectGearCodeOverrides({});
      if(typeof loadProjectSpareOverrides === 'function') loadProjectSpareOverrides({});
      if(typeof loadProjectSourceFeeds === 'function') loadProjectSourceFeeds(null);
      if(typeof cableUnit !== 'undefined') cableUnit = 'ft';
      if(typeof applyCablePlaceholders === 'function') applyCablePlaceholders();
      if(typeof updateCableUnitControls === 'function') updateCableUnitControls();
      displayLengthUnit = 'ft';
      displayWeightUnit = 'lbs';
      document.getElementById('unitImperial')?.classList.toggle('active', true);
      document.getElementById('unitMetric')?.classList.toggle('active', false);

      // A new project starts its own history
      resetHistory();

      // Clear the Combined arrangement
      combinedZoomByBlock = {};
      resetCombinedBlocks();
      applyJoinedRunsSaveState(null);
      if(typeof resetCombinedPositions === 'function') resetCombinedPositions();
      if(typeof initCombinedView === 'function') initCombinedView();
      if(typeof initGearView === 'function') initGearView();

      // Land on a blank calculator in an input-capable mode
      switchAppMode(currentAppMode === 'simple' ? 'simple' : 'complex');
      if(typeof renderRasterScreenTable === 'function') renderRasterScreenTable();
    });
}

// opts.quiet: putting back an Undo / Redo step (core/undo.js) — no message, no Recents entry,
// and the history stays as it is
function applyConfiguration(config, fileNameOverride, opts) {
  const quiet = !!(opts && opts.quiet);
  // Verify version
  if(!config.version) {
    throw new Error('Invalid configuration file');
  }

  // Restore config name into input field. When opening a file, the file's
  // name wins; otherwise (e.g. Recent projects) use the stored config name.
  const displayName = (typeof fileNameOverride === 'string' && fileNameOverride.trim())
    ? fileNameOverride.substring(0, 100)
    : (typeof config.name === 'string' ? config.name.substring(0, 100) : config.name);
  if(typeof displayName === 'string') {
    document.getElementById('configName').value = displayName;
  }

  // Check if this is a v2.0 multi-screen config
  if(config.version === '2.0' && config.screens) {
    // Validate config.screens is a plain object
    if(typeof config.screens !== 'object' || config.screens === null || Array.isArray(config.screens)) {
      throw new Error('Invalid screens data in configuration file');
    }

    // Load multi-screen configuration
    // (renderScreenTabs() at line ~420 rebuilds the .screen-tabs wrapper —
    // do NOT wipe the container or the static #screenAddBtn will be lost.)

    // Reset screens object
    screens = {};

    // Filter screen IDs to prevent prototype pollution
    const safeScreenIds = Object.keys(config.screens).filter(id =>
      /^screen_\d+$/.test(id)
    );

    // Restore screens data
    safeScreenIds.forEach(screenId => {
      const savedScreen = config.screens[screenId];
      if(!savedScreen || typeof savedScreen !== 'object') return;

      // Validate screen name
      const screenName = (typeof savedScreen.name === 'string')
        ? savedScreen.name.substring(0, 50)
        : 'Screen';

      // Safely restore deletedPanels
      let deletedPanelsSet = new Set();
      if(savedScreen.data && Array.isArray(savedScreen.data.deletedPanels)) {
        deletedPanelsSet = new Set(savedScreen.data.deletedPanels);
      }

      // Safely restore customCircuitAssignments (validate [key, value] pairs)
      let circuitAssignmentsMap = new Map();
      if(savedScreen.data && Array.isArray(savedScreen.data.customCircuitAssignments)) {
        const validEntries = savedScreen.data.customCircuitAssignments.filter(e => Array.isArray(e) && e.length === 2);
        circuitAssignmentsMap = new Map(validEntries);
      }

      // Safely restore customSocaAssignments (validate [key, value] pairs)
      let socaAssignmentsMap = new Map();
      if(savedScreen.data && Array.isArray(savedScreen.data.customSocaAssignments)) {
        const validEntries = savedScreen.data.customSocaAssignments.filter(e => Array.isArray(e) && e.length === 2);
        socaAssignmentsMap = new Map(validEntries);
      }

      // Safely restore customDataLineAssignments (validate [key, value] pairs)
      let dataLineAssignmentsMap = new Map();
      if(savedScreen.data && Array.isArray(savedScreen.data.customDataLineAssignments)) {
        const validEntries = savedScreen.data.customDataLineAssignments.filter(e => Array.isArray(e) && e.length === 2);
        dataLineAssignmentsMap = new Map(validEntries);
      }

      // Safely restore customDataDestinations (validate [key, {proc, box, port}] pairs;
      // port is a pinned port, 0 for a line left with no port, absent on older files)
      let dataDestinationsMap = new Map();
      if(savedScreen.data && Array.isArray(savedScreen.data.customDataDestinations)) {
        savedScreen.data.customDataDestinations.forEach(e => {
          if(!Array.isArray(e) || e.length !== 2) return;
          const v = e[1];
          if(!v || typeof v !== 'object' || Array.isArray(v)) return;
          const proc = (typeof v.proc === 'number' && v.proc >= 1) ? v.proc : null;
          const box = (typeof v.box === 'number' && v.box >= 1) ? v.box : null;
          const port = (Number.isInteger(v.port) && v.port >= 0 && v.port <= 999) ? v.port : null;
          if(proc === null && box === null && port === null) return;
          dataDestinationsMap.set(e[0], port === null ? { proc: proc, box: box } : { proc: proc, box: box, port: port });
        });
      }

      // Get screen index for default colors
      const screenIndex = Object.keys(screens).length;
      const defaultColor = screenColors[screenIndex] || '#808080';
      const defaultColor2 = screenColors2[screenIndex] || '#606060';

      // Validate colors
      const screenColor = isValidHexColor(savedScreen.color) ? savedScreen.color : defaultColor;
      const screenColor2 = isValidHexColor(savedScreen.color2) ? savedScreen.color2 : defaultColor2;

      // Safely spread data, filtering dangerous keys
      const safeData = {};
      if(savedScreen.data && typeof savedScreen.data === 'object' && !Array.isArray(savedScreen.data)) {
        Object.keys(savedScreen.data).forEach(key => {
          if(isSafeKey(key)) {
            safeData[key] = savedScreen.data[key];
          }
        });
      }

      // Free-draw layout: known panels of one family on whole cells, no overlaps.
      // Anything else drops the screen back to a grid.
      if(safeData.layoutMode === 'free') {
        if(isValidFreeLayout(safeData.freeCell_mm, safeData.freePanels, getAllPanels())) {
          safeData.freePanels = safeData.freePanels.map(fp => ({ type: fp.type, gx: fp.gx, gy: fp.gy }));
          safeData.freeDataPaths = sanitizeFreeDataPaths(safeData.freeDataPaths);
          if(safeData.freeDataMode !== 'auto' && safeData.freeDataMode !== 'manual') delete safeData.freeDataMode;
          safeData.freeBumpers = sanitizeFreeBumpers(safeData.freeBumpers, getAllPanels());
          if(!safeData.freeBumpers || (safeData.freeBumpersPosition !== 'top' && safeData.freeBumpersPosition !== 'bottom')) {
            delete safeData.freeBumpers;
            delete safeData.freeBumpersPosition;
          }
        } else {
          delete safeData.layoutMode;
          delete safeData.freeCell_mm;
          delete safeData.freePanels;
          delete safeData.freeDataPaths;
        }
      }
      // Manual on the Combined data layout is a flag, set or not
      if(safeData.combinedDataManual !== true) delete safeData.combinedDataManual;
      // Any grid keeps its hand-drawn data lines (Automatic or Manual wall), checked as a drawn screen's are
      if(safeData.layoutMode !== 'free') {
        if(safeData.freeDataPaths !== undefined) safeData.freeDataPaths = sanitizeFreeDataPaths(safeData.freeDataPaths);
        if(safeData.freeDataMode !== 'auto' && safeData.freeDataMode !== 'manual') delete safeData.freeDataMode;
      }

      screens[screenId] = {
        id: screenId,
        name: screenName,
        color: screenColor,
        color2: screenColor2,
        visible: savedScreen.visible !== false,
        showName: savedScreen.showName !== false,
        showCoordinates: savedScreen.showCoordinates !== false,
        showPixelDimensions: savedScreen.showPixelDimensions !== false,
        showCrosshair: savedScreen.showCrosshair !== false,
        data: {
          ...safeData,
          deletedPanels: deletedPanelsSet,
          customCircuitAssignments: circuitAssignmentsMap,
          customSocaAssignments: socaAssignmentsMap,
          customDataLineAssignments: dataLineAssignmentsMap,
          customDataDestinations: dataDestinationsMap
        },
        calculatedData: {} // Regenerated by calculate()
      };
    });

    // Restore counters with validation
    screenIdCounter = (typeof config.screenIdCounter === 'number' && config.screenIdCounter > 0)
      ? config.screenIdCounter
      : Object.keys(screens).length;
    currentScreenId = (typeof config.currentScreenId === 'string' && /^screen_\d+$/.test(config.currentScreenId))
      ? config.currentScreenId
      : 'screen_1';

    // Restore the drag-reordered tab order. Ids that failed validation or no longer
    // exist are dropped; anything missing falls back to numeric order in the helper.
    screenOrder = Array.isArray(config.screenOrder)
      ? config.screenOrder.filter(id => typeof id === 'string' && /^screen_\d+$/.test(id) && screens[id])
      : [];

    // Restore canvases (multi-canvas tabs)
    let canvasesRestored = false;
    if(config.canvases && typeof config.canvases === 'object' && !Array.isArray(config.canvases)) {
      const safeCanvasIds = Object.keys(config.canvases).filter(id => /^canvas_\d+$/.test(id));
      if(safeCanvasIds.length > 0) {
        canvases = {};
        safeCanvasIds.forEach(cid => {
          const saved = config.canvases[cid];
          if(!saved || typeof saved !== 'object') return;
          const sd = (saved.data && typeof saved.data === 'object') ? saved.data : {};
          canvases[cid] = {
            id: cid,
            name: (typeof saved.name === 'string') ? saved.name.substring(0, 50) : 'Canvas',
            data: {
              canvasSize: sd.canvasSize || '4K_UHD',
              customCanvasWidth: parseInt(sd.customCanvasWidth) || 3840,
              customCanvasHeight: parseInt(sd.customCanvasHeight) || 2160,
              splitMade: sd.splitMade === true,
              screenVisibility: (typeof sd.screenVisibility === 'object' && sd.screenVisibility) ? sd.screenVisibility : {},
              zoom: (typeof sd.zoom === 'number') ? sd.zoom : 1.0,
              panX: (typeof sd.panX === 'number') ? sd.panX : 0,
              panY: (typeof sd.panY === 'number') ? sd.panY : 0,
              exportFilename: sd.exportFilename || '',
              exportFormat: sd.exportFormat || 'png',
              snapMode: sd.snapMode !== false,
              arrowKeyIncrement: (typeof sd.arrowKeyIncrement === 'number') ? sd.arrowKeyIncrement : 10,
              titleBlock: (typeof tbSanitizeState === 'function') ? tbSanitizeState(sd.titleBlock) : undefined
            }
          };
        });
        currentCanvasId = (typeof config.currentCanvasId === 'string' && canvases[config.currentCanvasId])
          ? config.currentCanvasId : safeCanvasIds[0];
        canvasIdCounter = (typeof config.canvasIdCounter === 'number' && config.canvasIdCounter > 0)
          ? config.canvasIdCounter : safeCanvasIds.length;
        canvasOrder = Array.isArray(config.canvasOrder)
          ? config.canvasOrder.filter(id => typeof id === 'string' && /^canvas_\d+$/.test(id) && canvases[id])
          : [];
        canvasesRestored = true;
      }
    }

    // Backwards-compat: legacy v2.0 file with no canvases — reset and reinit a single default
    if(!canvasesRestored) {
      canvases = {};
      canvasIdCounter = 0;
      canvasOrder = [];
      currentCanvasId = null;
      if(typeof initializeCanvases === 'function') initializeCanvases();
    }

    // Validate each screen's split (untrusted file input). Anything malformed, or pointing
    // at a canvas that didn't come back, is dropped — the canvas view re-splits the screen
    // if it still doesn't fit.
    Object.keys(screens).forEach(sid => {
      const split = screens[sid].data.split;
      if(split === undefined) return;
      const sizesOk = arr => Array.isArray(arr) && arr.length > 0 && arr.length <= 32 &&
        arr.every(n => Number.isInteger(n) && n > 0);
      const valid = split && typeof split === 'object' && sizesOk(split.cols) && sizesOk(split.rows) &&
        Array.isArray(split.parts) && split.parts.length === split.cols.length * split.rows.length &&
        split.parts.every(p => p && typeof p === 'object' && typeof p.canvasId === 'string' && canvases[p.canvasId] &&
          typeof p.x === 'number' && isFinite(p.x) && typeof p.y === 'number' && isFinite(p.y));
      if(valid) {
        screens[sid].data.split = {
          cols: split.cols.slice(), rows: split.rows.slice(),
          parts: split.parts.map(p => ({ canvasId: p.canvasId, x: p.x, y: p.y })),
          limitW: (typeof split.limitW === 'number' && split.limitW > 0) ? split.limitW : undefined,
          limitH: (typeof split.limitH === 'number' && split.limitH > 0) ? split.limitH : undefined
        };
      } else {
        delete screens[sid].data.split;
      }
    });

    // Restore global settings with validation
    displayLengthUnit = (config.displayLengthUnit === 'ft' || config.displayLengthUnit === 'm') ? config.displayLengthUnit : 'ft';
    displayWeightUnit = (config.displayWeightUnit === 'lbs' || config.displayWeightUnit === 'kg') ? config.displayWeightUnit : 'lbs';

    // Restore per-project gear code overrides
    if(typeof loadProjectGearCodeOverrides === 'function') {
      loadProjectGearCodeOverrides(config.gearCodeOverrides || {});
    }

    // Restore per-project spare quantity overrides
    if(typeof loadProjectSpareOverrides === 'function') {
      loadProjectSpareOverrides(config.spareOverrides || {});
    }

    // Restore Source feeds; older files fall back to their screens' server distances
    if(typeof loadProjectSourceFeeds === 'function') {
      loadProjectSourceFeeds(config.sourceFeeds);
    }

    // Restore the cable unit; files from before it existed are in feet
    if(typeof cableUnit !== 'undefined') cableUnit = config.cableUnit === 'm' ? 'm' : 'ft';
    if(typeof applyCablePlaceholders === 'function') applyCablePlaceholders();

    // Restore project logo
    if (typeof projectLogo !== 'undefined') {
      projectLogo = config.logo || null;
    }

    // Restore custom panel specs embedded in the file so projects that use a
    // custom panel survive a save/load on a device that doesn't have it locally.
    // Only fill in panels not already present — never clobber the user's local edits.
    if(config.customPanels && typeof customPanels !== 'undefined') {
      const importedPanels = (typeof validateCustomData === 'function')
        ? validateCustomData(config.customPanels)
        : config.customPanels;
      let addedPanel = false;
      Object.keys(importedPanels).forEach(key => {
        if(!customPanels[key]) {
          customPanels[key] = importedPanels[key];
          addedPanel = true;
        }
      });
      if(addedPanel) {
        if(typeof saveCustomPanels === 'function') saveCustomPanels();
        if(typeof updatePanelDropdowns === 'function') updatePanelDropdowns();
      }
    }

    // Same for custom processors embedded in the file.
    if(config.customProcessors && typeof customProcessors !== 'undefined') {
      const importedProcessors = (typeof validateCustomData === 'function')
        ? validateCustomData(config.customProcessors)
        : config.customProcessors;
      let addedProcessor = false;
      Object.keys(importedProcessors).forEach(key => {
        if(!customProcessors[key]) {
          customProcessors[key] = importedProcessors[key];
          addedProcessor = true;
        }
      });
      if(addedProcessor) {
        if(typeof saveCustomProcessors === 'function') saveCustomProcessors();
        if(typeof updateProcessorDropdowns === 'function') updateProcessorDropdowns();
      }
    }

    // Detect screens whose panel/processor key can't be resolved after restoring
    // embedded specs (e.g. a file saved before specs were embedded, opened where the
    // custom item isn't available). Compute this BEFORE loadScreenData/calculate run —
    // the browser silently coerces an unknown <select> value to a valid default, and
    // saveCurrentScreenData would then overwrite the original key, so detecting later
    // would miss it and the user would get wrong results for the wrong panel with no warning.
    const missingPanelKeys = new Set();
    const missingProcessorKeys = new Set();
    // Original unresolved keys per screen, captured here (pre-coercion) so they can be
    // restored after the calc loop — loadScreenData/saveCurrentScreenData coerce an
    // unknown <select> value to a default, which would otherwise overwrite the saved
    // custom key and permanently lose it on the next save.
    const unresolvedKeysByScreen = {};
    if(typeof getAllPanels === 'function' && typeof getAllProcessors === 'function') {
      const resolvedPanels = getAllPanels();
      const resolvedProcessors = getAllProcessors();
      Object.keys(screens).forEach(sid => {
        const d = screens[sid] && screens[sid].data;
        if(!d) return;
        if(d.panelType && !resolvedPanels[d.panelType]) {
          missingPanelKeys.add(d.panelType);
          if(!unresolvedKeysByScreen[sid]) unresolvedKeysByScreen[sid] = {};
          unresolvedKeysByScreen[sid].panelType = d.panelType;
        }
        if(d.processor && !resolvedProcessors[d.processor]) {
          missingProcessorKeys.add(d.processor);
          if(!unresolvedKeysByScreen[sid]) unresolvedKeysByScreen[sid] = {};
          unresolvedKeysByScreen[sid].processor = d.processor;
        }
      });
    }

    // Update unit buttons
    const isImperial = displayLengthUnit === 'ft';
    document.getElementById('unitImperial')?.classList.toggle('active', isImperial);
    document.getElementById('unitMetric')?.classList.toggle('active', !isImperial);

    // Restore the Combined view's blocks and arrangement; a file with none opens with an
    // empty Block 1. Before the tabs, which are grouped by block, and before any screen is
    // calculated, since the data ports are numbered block by block.
    if(!quiet) combinedZoomByBlock = {};
    applyCombinedViewSaveState(config.combinedView);

    // Rebuild screen tabs using the proper render function
    renderScreenTabs();

    // Rebuild canvas tabs and apply the active canvas's saved state
    if(typeof renderCanvasTabs === 'function') renderCanvasTabs();
    if(typeof loadCanvasData === 'function' && currentCanvasId) loadCanvasData(currentCanvasId);

    // Load current screen data into form
    loadScreenData(currentScreenId);

    // A loaded project starts its own history
    if(!quiet) resetHistory();
    selectedPanels.clear();

    const originalScreenId = currentScreenId;
    isBulkRecalculating = true;
    try {
      // Recalculate current screen
      calculate();

      // Calculate ALL other screens so their calculatedData is populated
      // (fixes gear list showing empty data for non-active screens)
      const allScreenIds = Object.keys(screens);
      for (const screenId of allScreenIds) {
        if (screenId === originalScreenId) continue;
        saveCurrentScreenData();
        currentScreenId = screenId;
        loadScreenData(screenId);
        calculate();
      }
    } finally {
      isBulkRecalculating = false;
    }
    // Restore original screen
    saveCurrentScreenData();
    currentScreenId = originalScreenId;
    loadScreenData(originalScreenId);
    calculate();

    // Simple shows grid screens only: land on one that fits
    if(currentAppMode === 'complex' || currentAppMode === 'simple') {
      ensureScreenForMode(true);
    }

    // Restore the original (unresolved) custom panel/processor keys that the calc
    // loop coerced to defaults, so re-saving the project preserves the reference.
    Object.keys(unresolvedKeysByScreen).forEach(sid => {
      if(!screens[sid] || !screens[sid].data) return;
      const orig = unresolvedKeysByScreen[sid];
      if(orig.panelType !== undefined) screens[sid].data.panelType = orig.panelType;
      if(orig.processor !== undefined) screens[sid].data.processor = orig.processor;
    });

    // Ensure visible screens toggles are updated after all screens are loaded
    setTimeout(function() {
      // Refresh Combined view if it's currently visible
      if(typeof initCombinedView === 'function') initCombinedView();
      // Reset gear tab selection for new project
      if(typeof gearSelectedScreens !== 'undefined') {
        gearSelectedScreens.clear();
      }
      if(typeof initGearView === 'function') {
        initGearView();
      }
      // Refresh the screen table in raster mode and on the canvas view
      if ((currentAppMode === 'raster' || currentMobileView === 'canvas') && typeof renderRasterScreenTable === 'function') {
        renderRasterScreenTable();
      }
    }, 100);

    const loadSummary = `Configuration "${displayName}" loaded successfully! (${Object.keys(screens).length} screens, ${Object.keys(canvases).length} canvases)`;
    if(!quiet && (missingPanelKeys.size > 0 || missingProcessorKeys.size > 0)) {
      let warn = loadSummary + '\n\nWarning: some specs in this project could not be loaded and were replaced with defaults:';
      if(missingPanelKeys.size > 0) warn += '\n• Custom panel(s): ' + Array.from(missingPanelKeys).join(', ');
      if(missingProcessorKeys.size > 0) warn += '\n• Custom processor(s): ' + Array.from(missingProcessorKeys).join(', ');
      warn += '\n\nThese specs were not saved in the file and are not on this device. Re-add the custom item(s) before relying on the results.';
      showAlert(warn, 'Loaded — Missing Specs');
    } else if(!quiet) {
      showAlert(loadSummary);
    }
  } else {
    // Legacy v1.0 single-screen config - load into current screen
    document.getElementById('panelType').value = config.panelType || 'BP2_V2';
    document.getElementById('processor').value = config.processor || 'Brompton_SX40';
    document.getElementById('powerType').value = config.powerType || 'max';
    document.getElementById('panelsWide').value = config.panelsWide || '';
    document.getElementById('panelsHigh').value = config.panelsHigh || '';
    document.getElementById('wallWidth').value = config.wallWidth || '';
    document.getElementById('wallHeight').value = config.wallHeight || '';

    // Restore unit settings
    displayLengthUnit = config.lengthUnit || config.units || 'ft';
    displayWeightUnit = config.weightUnit || 'lbs';
    const isImperialLegacy = displayLengthUnit === 'ft';
    document.getElementById('unitImperial')?.classList.toggle('active', isImperialLegacy);
    document.getElementById('unitMetric')?.classList.toggle('active', !isImperialLegacy);

    document.getElementById('voltage').value = config.voltage || '208';
    document.getElementById('breaker').value = config.breaker || '20';
    document.getElementById('phase').value = config.phase || '3';
    const cfgDerateOn = config.derate === true || config.derate === 'on';
    document.getElementById('derate').value = cfgDerateOn ? 'on' : 'off';
    document.getElementById('derateBtn')?.classList.toggle('active', cfgDerateOn);
    document.getElementById('maxPanelsPerCircuit').value = config.maxPanelsPerCircuit || '';
    document.getElementById('maxPanelsPerData').value = config.maxPanelsPerData || '';
    document.getElementById('dataStartDir').value = config.dataStartDir || 'top';
    showArrowsEnabled = config.showArrows !== undefined ? config.showArrows : true;
    dataFlipEnabled = config.dataFlip || false;
    dataRearViewEnabled = config.dataRearView || false;
    document.getElementById('dataFrontViewBtn')?.classList.toggle('active', !dataRearViewEnabled);
    document.getElementById('dataRearViewBtn')?.classList.toggle('active', dataRearViewEnabled);
    dataLineLabelsEnabled = config.dataLineLabels || false;
    (function(){ const b = document.getElementById('dataLineLabelsBtn'); if(b){ b.classList.toggle('active', dataLineLabelsEnabled); b.textContent = dataLineLabelsEnabled ? 'On' : 'Off'; } })();
    document.getElementById('frameRate').value = config.frameRate || '60';
    document.getElementById('bitDepth').value = config.bitDepth || '8';
    redundancyEnabled = config.redundancy !== false;
    loadCB5HalfRowState(config, config.panelType);
    loadHalfColState(config, config.panelType);
    document.getElementById('canvasSize').value = config.canvasSize || '4K_UHD';
    document.getElementById('customCanvasWidth').value = config.customCanvasWidth || '';
    document.getElementById('customCanvasHeight').value = config.customCanvasHeight || '';
    document.getElementById('canvasX').value = config.canvasX || '0';
    document.getElementById('canvasY').value = config.canvasY || '0';
    snapModeEnabled = config.snapMode !== undefined ? config.snapMode : true;
    document.getElementById('arrowKeyIncrement').value = config.arrowKeyIncrement || '10';
    document.getElementById('canvasExportFormat').value = config.canvasExportFormat || 'png';

    // Restore deleted panels and custom assignments
    deletedPanels = new Set(config.deletedPanels || []);
    customCircuitAssignments = new Map(config.customCircuitAssignments || []);
    customSocaAssignments = new Map(config.customSocaAssignments || []);
    customDataLineAssignments = new Map(config.customDataLineAssignments || []);
    customDataDestinations = new Map(config.customDataDestinations || []);

    // Restore bumper state
    showTopBumper = config.showTopBumper || false;
    showBottomBumper = config.showBottomBumper || false;
    topBumper1wColumn = config.topBumper1wColumn !== undefined ? config.topBumper1wColumn : -1;
    bottomBumper1wColumn = config.bottomBumper1wColumn !== undefined ? config.bottomBumper1wColumn : -1;

    // Update bumper button states
    const topBtn = document.getElementById('topBumperBtn');
    const bottomBtn = document.getElementById('bottomBumperBtn');
    if(topBtn) topBtn.textContent = showTopBumper ? 'Top Bumper: ON' : 'Top Bumper: OFF';
    if(bottomBtn) bottomBtn.textContent = showBottomBumper ? 'Bottom Bumper: ON' : 'Bottom Bumper: OFF';

    // Trigger visibility updates
    const panelTypeSelect = document.getElementById('panelType');
    if(panelTypeSelect) {
      panelTypeSelect.dispatchEvent(new Event('change'));
    }

    const canvasSizeSelect = document.getElementById('canvasSize');
    if(canvasSizeSelect) {
      canvasSizeSelect.dispatchEvent(new Event('change'));
    }

    // A loaded project starts its own history
    resetHistory();
    selectedPanels.clear();

    // Recalculate everything
    syncFromPanels();
    updateSuggestedDataLimit();
    calculate();

    showAlert(`Configuration "${displayName}" loaded successfully! (Legacy format)`);
  }

  // Add to recent projects
  if(!quiet) addToRecentProjects(config);
}

// Show/hide connection mode toggle based on processor selection
function updateMX40ModeToggleVisibility() {
  const processorSelect = document.getElementById('processor');
  const mx40ModeToggleRow = document.getElementById('mx40ModeToggleRow');
  if(processorSelect && mx40ModeToggleRow) {
    const isMX40Pro = processorSelect.value === 'NovaStar_MX40_Pro';
    // Also show for custom processors that support both direct and indirect modes
    let isCustomDualMode = false;
    if(!isMX40Pro) {
      const allProcs = getAllProcessors();
      const proc = allProcs[processorSelect.value];
      if(proc && proc.supports_direct && proc.uses_distribution_box) {
        isCustomDualMode = true;
      }
    }
    mx40ModeToggleRow.style.display = (isMX40Pro || isCustomDualMode) ? 'block' : 'none';
  }
}

// ==================== RECENT PROJECTS ====================

const STORAGE_KEY_RECENT_PROJECTS = 'ledcalc_recent_projects';
const MAX_RECENT_PROJECTS = 8;

function generateLocalId() {
  return 'proj_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
}

function addToRecentProjects(config) {
  try {
    let recents = getRecentProjectsFromLocal();

    const entry = {
      name: config.name || 'Untitled',
      timestamp: new Date().toISOString(),
      screenCount: config.screens ? Object.keys(config.screens).length : 1,
      localId: generateLocalId(),
      configData: config
    };

    // Remove any existing entry with the same name (dedup)
    recents = recents.filter(r => r.name !== entry.name);

    // Prepend new entry
    recents.unshift(entry);

    // Trim to max
    if(recents.length > MAX_RECENT_PROJECTS) {
      recents = recents.slice(0, MAX_RECENT_PROJECTS);
    }

    localStorage.setItem(STORAGE_KEY_RECENT_PROJECTS, JSON.stringify(recents));

    // Also upsert to Supabase if signed in
    if(typeof isAuthenticated === 'function' && isAuthenticated() && typeof supabaseClient !== 'undefined' && supabaseClient) {
      upsertProjectToCloud(entry).then(success => {
        if(!success) {
          console.warn('Project saved locally but cloud sync failed — will retry on next app load');
        }
      }).catch(err => {
        console.error('Failed to save recent project to cloud:', err);
      });
    }
  } catch(e) {
    console.error('Failed to save recent project:', e);
  }
}

function getRecentProjectsFromLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_RECENT_PROJECTS);
    if(!raw) return [];
    const parsed = JSON.parse(raw);
    if(!Array.isArray(parsed)) return [];
    return parsed.filter(r => r && typeof r === 'object' && r.name && r.configData);
  } catch(e) {
    console.error('Failed to read recent projects:', e);
    return [];
  }
}

async function getRecentProjects() {
  // If signed in, fetch from Supabase
  if(typeof isAuthenticated === 'function' && isAuthenticated() && typeof supabaseClient !== 'undefined' && supabaseClient && typeof currentUser !== 'undefined' && currentUser) {
    try {
      const { data, error } = await supabaseClient
        .from('user_projects')
        .select('*')
        .eq('user_id', currentUser.id)
        .eq('is_deleted', false)
        .order('updated_at', { ascending: false })
        .limit(MAX_RECENT_PROJECTS);

      if(error) {
        console.error('Fetch recent projects error:', error);
        return getRecentProjectsFromLocal();
      }

      if(data && data.length > 0) {
        return data.map(row => ({
          name: row.name,
          timestamp: row.updated_at,
          screenCount: row.config_data && row.config_data.screens ? Object.keys(row.config_data.screens).length : 1,
          localId: row.local_id,
          configData: row.config_data
        }));
      }
    } catch(e) {
      console.error('Failed to fetch recent projects from cloud:', e);
    }
  }

  // Fallback to localStorage
  return getRecentProjectsFromLocal();
}

async function upsertProjectToCloud(entry) {
  if(!supabaseClient || !currentUser) return false;

  // Use the project's own save time so cloud updated_at reflects when the content
  // was actually saved. This makes newest-wins comparisons meaningful across devices:
  // a device holding a stale copy has an older timestamp and won't clobber a fresher one.
  const entryTime = entry.timestamp
    || (entry.configData && entry.configData.timestamp)
    || new Date().toISOString();

  try {
    // Check if a record with this user+name already exists (and how fresh it is)
    const { data: existing, error: selectError } = await supabaseClient
      .from('user_projects')
      .select('id, updated_at')
      .eq('user_id', currentUser.id)
      .eq('name', entry.name)
      .maybeSingle();

    if(selectError) {
      console.error('Upsert project error (select):', selectError);
      return false;
    }

    let error;
    if(existing) {
      // Newest-wins: never overwrite a cloud copy that is newer than this one.
      // Without this, any device pushing its localStorage copy on app load
      // (syncRecentProjects) would clobber a fresher save made elsewhere.
      if(existing.updated_at && new Date(existing.updated_at) > new Date(entryTime)) {
        return true; // cloud already has a newer version — nothing to do
      }
      // Update existing record
      ({ error } = await supabaseClient
        .from('user_projects')
        .update({
          config_data: entry.configData,
          version: entry.configData.version || '2.0',
          updated_at: entryTime,
          is_deleted: false,
          local_id: entry.localId
        })
        .eq('user_id', currentUser.id)
        .eq('name', entry.name));
    } else {
      // Insert new record
      ({ error } = await supabaseClient
        .from('user_projects')
        .insert({
          user_id: currentUser.id,
          name: entry.name,
          config_data: entry.configData,
          version: entry.configData.version || '2.0',
          updated_at: entryTime,
          is_deleted: false,
          local_id: entry.localId
        }));
    }

    if(error) {
      console.error('Upsert project error:', error);
      return false;
    }
    return true;
  } catch(e) {
    console.error('Upsert project error:', e);
    return false;
  }
}

// Cache the list shown in the modal so clicks resolve against the same snapshot
let _cachedRecents = null;

async function showRecentProjects() {
  closeMobileMenu();

  const listEl = document.getElementById('recentProjectsList');
  if(!listEl) return;

  // Show loading state
  listEl.innerHTML = '<p style="color: #888; text-align: center; padding: 20px;">Loading...</p>';
  document.getElementById('recentProjectsModal').classList.add('active');

  const recents = await getRecentProjects();

  if(recents.length === 0) {
    listEl.innerHTML = '<p style="color: #888; text-align: center; padding: 20px;">No recent projects found.</p>';
    return;
  }

  // Sort newest first so the most recently saved project is always at the top
  recents.sort(function(a, b) { return new Date(b.timestamp) - new Date(a.timestamp); });

  // Cache this snapshot — click handlers use it directly instead of re-fetching
  _cachedRecents = recents;

  let html = '';
  recents.forEach(function(project) {
    const date = new Date(project.timestamp);
    const dateStr = date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'});
    const screenLabel = project.screenCount === 1 ? '1 screen' : project.screenCount + ' screens';

    html += '<button class="recent-project-item" data-project-name="' + escapeHtml(project.name) + '" onclick="loadFromRecentByName(this.dataset.projectName)">'
      + '<div class="recent-project-name">' + escapeHtml(project.name) + '</div>'
      + '<div class="recent-project-meta">' + escapeHtml(dateStr) + ' &middot; ' + escapeHtml(screenLabel) + '</div>'
      + '</button>';
  });
  listEl.innerHTML = html;
}

function closeRecentProjectsModal() {
  document.getElementById('recentProjectsModal').classList.remove('active');
  _cachedRecents = null;
  reopenMenuIfNeeded();
}

function loadFromRecentByName(name) {
  const recents = _cachedRecents;
  if(!recents) return;

  const project = recents.find(function(r) { return r.name === name; });
  if(!project || !project.configData) {
    showAlert('Recent project not found.');
    return;
  }

  closeRecentProjectsModal();

  try {
    applyConfiguration(project.configData);
  } catch(err) {
    showAlert('Error loading recent project: ' + err.message);
    console.error('Load recent error:', err);
  }
}

async function syncRecentProjects() {
  if(typeof isAuthenticated !== 'function' || !isAuthenticated() || !supabaseClient || !currentUser) return;

  // Push localStorage recents to Supabase that aren't already there
  const localRecents = getRecentProjectsFromLocal();
  if(localRecents.length === 0) return;

  for(const entry of localRecents) {
    try {
      await upsertProjectToCloud(entry);
    } catch(e) {
      console.error('Failed to sync recent project:', e);
    }
  }

  console.log('Synced ' + localRecents.length + ' recent projects to cloud');
}
