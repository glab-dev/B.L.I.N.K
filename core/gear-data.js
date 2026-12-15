// core/gear-data.js — Shared gear list data builder
// Single source of truth for gear list calculations.
// Consumed by: gear tab (nav/gear.js), PDF export, and email export (export/pdf.js)

// The cable lengths actually stocked for spares, the SDI/HDMI kit and the source fiber
// come from cableKit() (CABLE_KIT_LENGTHS in nav/gear.js), per cable unit. Deliberately NOT
// the run-sizing list (STANDARD_CABLE_LENGTHS / METRIC_CABLE_LENGTHS): that one sizes real
// cable runs, and changing it would move every calculated cable count in the app.

// ==================== SPARE QUANTITY OVERRIDES ====================
// Spares are auto-calculated (panels 10%, cables/rigging 40%) but every line is
// editable in the Combined view gear list. Overrides live with the project — they
// are written into the .blinkled by config/save-load.js and applied below inside
// buildGearListData(), so every consumer (gear .txt, email body, PDF) inherits them.
// Keys: 'panel:<Brand Name>', 'cat6:<len>', or the spares field name itself. The cables between
// screens use the same overrides, per block: 'link:<block id>:<size>' (core/joined-runs.js).

let projectSpareOverrides = {};

const SPARE_OVERRIDE_MAX = 9999;

function validateSpareOverrides(parsed) {
  if(!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const safe = {};
  Object.keys(parsed).forEach(key => {
    if(typeof key !== 'string' || key.length > 200 || !isSafeKey(key)) return;
    const num = Number(parsed[key]);
    if(!isFinite(num) || num < 0) return;
    safe[key] = Math.min(Math.floor(num), SPARE_OVERRIDE_MAX);
  });
  return safe;
}

// Store an override. An empty/invalid value clears it, restoring the calculated quantity.
function setSpareOverride(key, value) {
  if(typeof key !== 'string' || !isSafeKey(key)) return;
  const num = Number(value);
  if(value === '' || value === null || value === undefined || !isFinite(num) || num < 0) {
    delete projectSpareOverrides[key];
    return;
  }
  projectSpareOverrides[key] = Math.min(Math.floor(num), SPARE_OVERRIDE_MAX);
}

// Returns the stored override for this key, or undefined when none is set.
function getSpareOverride(key) {
  return Object.prototype.hasOwnProperty.call(projectSpareOverrides, key)
    ? projectSpareOverrides[key]
    : undefined;
}

function resolveSpareOverride(key, calculated) {
  const override = getSpareOverride(key);
  return override === undefined ? calculated : override;
}

function getSpareOverridesForSave() {
  if(Object.keys(projectSpareOverrides).length === 0) return undefined;
  return projectSpareOverrides;
}

function loadProjectSpareOverrides(overrides) {
  projectSpareOverrides = validateSpareOverrides(overrides || {});
}

// Serpentine column-crossing count for data cabling.
// Panels with cables attached to them (CB5) join columns with a Cat5 coupler where the
// crossing is at the top of the wall and a cross jumper where it is at the bottom;
// panels without attached cables need one cross jumper per crossing.
// Attached-cable panels also need a coupler wherever an external cable meets a cable
// tail at the top of the wall: a main line entering at the top, or a backup line
// feeding from a panel whose chain ends at the top. At the bottom it plugs straight in.
function calcDataCrossJumpers(data, p, W, H, dataLinesCount) {
  // Hand-drawn lines (layouts/data.js) cross wherever the drawing steps into another
  // column, by the drawn wall's rule
  const dataPaths = gridDrawnDataPaths(data);
  if(dataPaths) {
    const inp = resolveScreenDataInputs(data);
    const ordering = inp ? getDataLinePanelOrdering(inp.pw, inp.ph, inp.panelsPerDataLine, inp.startDir,
      inp.deletedPanels, inp.customDataLines, data.split, dataPaths) : {};
    Object.keys(ordering).forEach(ln => { ordering[ln] = ordering[ln].map(pt => ({col: pt.col, row: pt.row, cw: 1, ch: 1})); });
    // A drawn line goes where it was drawn, so "every column from the same end" has no say
    const dir = data.dataStartDir === 'all_bottom' ? 'bottom' : (data.dataStartDir === 'all_top' ? 'top' : data.dataStartDir);
    return freeDataCrossJumpers(Object.assign({}, data, {dataStartDir: dir}), p, ordering);
  }
  let crossings = 0;
  let topCrossings = 0;
  const redundancy = data.redundancy !== false;
  let feedCouplers = 0;
  const drawn = drawnDataLinesForData(data);
  if(W > 0 && H > 0) {
    const pr = processors[data.processor] || processors['Brompton_SX40'];
    const portCapacity = pr ? pr.base_pixels_1g : 525000;
    const frameRate = parseInt(data.frameRate) || 60;
    const bitDepth = parseInt(data.bitDepth) || 8;
    let adjustedCapacity = portCapacity;
    if(frameRate > 60) adjustedCapacity = Math.floor(portCapacity * (60 / frameRate));
    if(bitDepth > 8) adjustedCapacity = Math.floor(adjustedCapacity * (8 / bitDepth));
    const pixelsPerPanel = p.res_x * p.res_y;
    let capacityBasedPPD = Math.max(1, Math.floor(adjustedCapacity / pixelsPerPanel));
    capacityBasedPPD = Math.min(capacityBasedPPD, 500);
    const suggestedPPD = capacityBasedPPD;
    const userMaxPPD = parseInt(data.maxPanelsPerData) || 0;
    const panelsPerDataLine = userMaxPPD > 0 ? userMaxPPD : suggestedPPD;

    let startDir = data.dataStartDir || 'top';
    // Lines drawn through several screens are counted along the path they were drawn, below
    const deletedPanelsData = drawn.length
      ? new Set([...(data.deletedPanels || []), ...drawn.flatMap(piece => piece.panels)]) : data.deletedPanels;
    const customDataLines = data.customDataLineAssignments;
    // Panels stay cabled up the columns whichever way the data path is mapped, so a
    // horizontal direction is cabled like the vertical run from the same top/bottom edge
    if(isHorizontalDataDir(startDir)) {
      startDir = (startDir === 'lr_bottom' || startDir === 'rl_bottom') ? 'bottom' : 'top';
    }
    const hasCustomDataLines = customDataLines && customDataLines.size > 0;

    if(startDir !== 'all_top' && startDir !== 'all_bottom') {
      const dataLineLastColumn = new Map();
      const usedCustomDataLines = new Set();
      if(hasCustomDataLines) {
        for(let c = 0; c < W; c++) {
          for(let r = 0; r < H; r++) {
            const pk = `${c},${r}`;
            const isDeleted = deletedPanelsData && deletedPanelsData.has && deletedPanelsData.has(pk);
            if(!isDeleted && customDataLines.has(pk)) usedCustomDataLines.add(customDataLines.get(pk) - 1);
          }
        }
      }
      let autoCounter = 0, panelsInCurrent = 0;
      while(usedCustomDataLines.has(autoCounter)) autoCounter++;
      let goingDown = (startDir === 'top');
      for(let c = 0; c < W; c++) {
        const rows = goingDown ? Array.from({length: H}, (_, i) => i) : Array.from({length: H}, (_, i) => H - 1 - i);
        for(const r of rows) {
          const pk = `${c},${r}`;
          if(deletedPanelsData && deletedPanelsData.has && deletedPanelsData.has(pk)) continue;
          let dl;
          if(hasCustomDataLines && customDataLines.has(pk)) {
            dl = customDataLines.get(pk) - 1;
          } else {
            while(usedCustomDataLines.has(autoCounter)) autoCounter++;
            dl = autoCounter;
            panelsInCurrent++;
            if(panelsInCurrent >= panelsPerDataLine) { autoCounter++; panelsInCurrent = 0; while(usedCustomDataLines.has(autoCounter)) autoCounter++; }
          }
          const last = dataLineLastColumn.get(dl);
          if(last && last.col !== c) {
            crossings++;
            // A column that ran upward ends at the top, so its crossing is at the top
            if(!last.down) topCrossings++;
          }
          dataLineLastColumn.set(dl, { col: c, down: goingDown, firstDown: last ? last.firstDown : goingDown });
        }
        goingDown = !goingDown;
      }
      // A line running down enters at the top; one whose last column ran up ends at the top
      dataLineLastColumn.forEach(line => {
        if(line.firstDown) feedCouplers++;
        if(redundancy && !line.down) feedCouplers++;
      });
    } else {
      // Every column runs from the same end: all_top enters at the top and ends at the
      // bottom, all_bottom the other way round
      feedCouplers = (startDir === 'all_top' || redundancy) ? (dataLinesCount || 0) - drawn.filter(piece => piece.head).length : 0;
    }
    const along = drawnLineCrossings(drawn, redundancy);
    crossings += along.crossings;
    topCrossings += along.topCrossings;
    feedCouplers += along.feedCouplers;
  }
  return {
    crossings: crossings,
    crossJumperCount: p.jumpers_builtin ? (crossings - topCrossings) : crossings,
    cat5CouplerCount: p.jumpers_builtin ? (topCrossings + feedCouplers) : 0
  };
}

// True1 twofers: a circuit feeding more than one column splits with a twofer for each
// extra column, so a circuit spanning n columns needs n - 1. Read from the as-wired
// circuit layout so custom circuit assignments count the way they are drawn.
function calcTrue1Twofers(data) {
  const inp = (typeof resolveScreenPowerInputs === 'function') ? resolveScreenPowerInputs(data) : null;
  if(!inp || typeof assignCircuits !== 'function') return 0;
  const { panelToCircuit } = assignCircuits(inp.pw, inp.ph, inp.panelsPerCircuit, inp.deletedPanels, inp.customCircuit);
  const columnsByCircuit = new Map();
  panelToCircuit.forEach((circuit, key) => {
    if(!columnsByCircuit.has(circuit)) columnsByCircuit.set(circuit, new Set());
    columnsByCircuit.get(circuit).add(key.split(',')[0]);
  });
  let twofers = 0;
  columnsByCircuit.forEach(columns => { twofers += columns.size - 1; });
  return twofers;
}

function buildGearListData(screenIds) {
  if(!screenIds || screenIds.length === 0) return { configName: '', processorGroups: {}, screens: [] };

  const configName = (typeof document !== 'undefined' && document.getElementById('configName'))
    ? (document.getElementById('configName').value.trim() || 'LED Wall Config')
    : 'LED Wall Config';

  const allPanelsObj = getAllPanels();

  // === PROCESSOR GROUPS ===
  const processorGroups = {};
  const redundancyOf = dataRedundancyByScreen(screenIds.filter(id => screens[id] && screens[id].data));
  screenIds.forEach(sid => {
    const sc = screens[sid];
    if(!sc || !sc.data) return;
    const procType = sc.data.processor || 'Brompton_SX40';
    const cd = sc.calculatedData || {};
    const dl = cd.dataLines || 0;
    if(!processorGroups[procType]) {
      processorGroups[procType] = {
        screens: [], totalMainPorts: 0, totalPixels: 0,
        hasAnyProcessorRedundancy: false, hasAnyIndirectMode: false,
        sizes: new Map(),
        firstScreenId: sid, firstScreenName: sc.name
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

  // Calculate processor and dist box counts per group.
  // Port/box topology comes from specs/processor-topology.js so the gear list, the
  // combined gear list and calculate() all read the same source.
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

  // Source → Processor cables: one run (main + backup = 2 cables) per Source feed that
  // carries its own signal. A processor sharing another feed's signal adds no run.
  const feedUnits = sourceFeedUnits();
  const ownFeeds = new Set();
  screenIds.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;
    screenSourceFeedIndices(screenId, feedUnits).forEach(i => ownFeeds.add(resolveSourceFeedIndex(i, feedUnits.procs.length)));
  });
  const serverCableLengths = [...ownFeeds].map(i => sourceFeedEntry(i).distance).filter(len => len > 0);

  // === PER-SCREEN DATA ===
  const screenDataList = [];

  screenIds.forEach(screenId => {
    const screen = screens[screenId];
    if(!screen || !screen.data) return;
    const data = screen.data;
    const calcData = screen.calculatedData || {};

    // Free-draw screens list one panel line per type, read straight from the drawn
    // panels. Their rigging comes with structure.
    if(isFreeScreen(data)) {
      const freeCounts = freePanelCounts(data.freePanels);
      const panelLines = Object.keys(freeCounts).filter(t => allPanelsObj[t])
        .sort((a, b) => freeCounts[b] - freeCounts[a])
        .map(t => ({ panelType: t, brand: allPanelsObj[t].brand || '', name: allPanelsObj[t].name || '', count: freeCounts[t] }));
      // Power cables: one jumper per panel (one family, so one jumper length), SOCA runs
      // measured on the drawn wall, and twofers from the drawn circuits
      const freePanel = data.freePanels.length ? allPanelsObj[data.freePanels[0].type] : null;
      const freeJumperLen = freePanel ? (freePanel.power_jumper_ft || '') : '';
      const freeJumpersBuiltin = freePanel ? !!freePanel.jumpers_builtin : false;
      const freeSocaCount = calcData.socaCount || 0;
      const freeCabling = (typeof calculateCabling === 'function') ? calculateCabling(screenId) : null;
      const freeSocaByLength = {};
      const freeSocaDetail = [];
      ((freeCabling && freeCabling.socaCables) || []).forEach(s => {
        freeSocaByLength[s.roundedFt] = (freeSocaByLength[s.roundedFt] || 0) + 1;
        freeSocaDetail.push({ index: s.index, lengthFt: s.lengthFt, roundedFt: s.roundedFt });
      });
      // Data cables: one jumper per panel, cross jumpers and couplers from the drawn
      // lines, and the line feeds and gap bridges calculateCabling measured
      const freeActive = panelLines.reduce((n, l) => n + l.count, 0);
      const freeDataJumperLen = freePanel ? (freePanel.data_jumper_ft || '') : '';
      const freeCross = freePanel
        ? freeDataCrossJumpers(data, freePanel, freeDataLinePanelOrdering(data, allPanelsObj))
        : { crossJumperCount: 0, cat5CouplerCount: 0 };
      const freeCat6ByLength = {};
      const freeCableDetail = [];
      const freeKnockoutDetail = [];
      if(freeCabling) {
        const mains = (freeCabling.dataCables || []).filter(c => !c.backup);
        const backups = (freeCabling.dataCables || []).filter(c => c.backup);
        mains.concat(backups).forEach(c => {
          freeCat6ByLength[c.roundedFt] = (freeCat6ByLength[c.roundedFt] || 0) + 1;
          freeCableDetail.push({ lineIndex: c.lineIndex, lengthFt: c.lengthFt, roundedFt: c.roundedFt, backup: !!c.backup });
        });
        (freeCabling.knockoutBridgeCables || []).forEach((c, idx) => {
          freeCat6ByLength[c.roundedFt] = (freeCat6ByLength[c.roundedFt] || 0) + 1;
          freeKnockoutDetail.push({ index: idx, fromPanel: c.fromPanel, toPanel: c.toPanel, lengthFt: c.lengthFt, roundedFt: c.roundedFt });
        });
      }
      // Rigging: the bumpers worked out from the drawn wall, with a shackle and cheeseye per
      // pickup on a hung wall of panels that take them, as on grid screens
      const freeB1 = calcData.bumper1wCount || 0, freeB2 = calcData.bumper2wCount || 0, freeB4 = calcData.bumper4wCount || 0;
      const freeHung = (data.structureType || 'hanging') === 'hanging' && data.useBumpers !== false;
      const freeNeedsSC = freePanel && (['CB5_MKII', 'CB5_MKII_HALF', 'MC7H', 'INFILED_AMT8_3', 'V4ST', 'V4ST_H', 'V4ST_V', 'V4ST_Q'].includes(data.freePanels[0].type) || (freePanel.custom && freePanel.needs_shackles));
      const freeSC = (freeNeedsSC && freeHung) ? freeB1 + freeB2 : 0;
      const freeP2 = calcData.plates2way || 0, freeP4 = calcData.plates4way || 0;
      const freeRigging = { bumper1w: freeB1, bumper2w: freeB2, bumper4w: freeB4, plates2way: freeP2, plates4way: freeP4, shackles: freeSC, cheeseye: freeSC, hasRigging: freeB1 + freeB2 + freeB4 + freeP2 + freeP4 > 0 };
      // Ground support worked out from the drawn wall (layouts/free-structure.js), listed as
      // grid screens list theirs
      const freeGs = calcData.groundSupport;
      const freeGroundSupport = freeGs ? {
        rearTruss: freeGs.totalRearTruss,
        baseTruss: freeGs.totalBaseTruss,
        bridgeClamps: freeGs.totalBridgeClamps,
        rearBridgeAdapters: freeGs.totalRearBridgeClampAdapters,
        sandbags: freeGs.totalSandbags,
        swivelCheeseboroughs: freeGs.totalSwivelCheeseboroughs,
        pipes: freeGs.totalPipes,
        pipeLengthStr: freeGs.totalPipes > 0 ? ' (' + [...new Set(freeGs.pipeInfo.map(pi => pi.pipeLengthFt))].map(l => l + 'ft').join(', ') + ')' : '',
        hasGS: true
      } : { rearTruss: 0, baseTruss: 0, bridgeClamps: 0, rearBridgeAdapters: 0, sandbags: 0, swivelCheeseboroughs: 0, pipes: 0, pipeLengthStr: '', hasGS: false };
      // Floor frames worked out from the drawn wall, listed as grid screens list theirs
      const freeFf = calcData.floorFrames || { frame_1x1: 0, frame_2x1: 0, frame_2x2: 0, frame_3x2: 0 };
      const freeFloorHardware = {
        frame3x2: freeFf.frame_3x2 || 0, frame2x2: freeFf.frame_2x2 || 0, frame2x1: freeFf.frame_2x1 || 0, frame1x1: freeFf.frame_1x1 || 0,
        hasFloorFrames: freeFf.frame_1x1 > 0 || freeFf.frame_2x1 > 0 || freeFf.frame_2x2 > 0 || freeFf.frame_3x2 > 0
      };
      const freeProcessorType = data.processor || 'Brompton_SX40';
      const freeProcessorGroup = processorGroups[freeProcessorType] || null;
      const freeIsFirst = freeProcessorGroup && freeProcessorGroup.firstScreenId === screenId;
      screenDataList.push({
        screenId: screenId,
        screenName: screen.name,
        screenColor: screen.color,
        equipment: {
          processorType: freeProcessorType,
          processorCount: (freeIsFirst && freeProcessorGroup) ? freeProcessorGroup.processorCount : 0,
          processorName: calcData.processorName || '',
          distBoxCount: (freeIsFirst && freeProcessorGroup) ? freeProcessorGroup.distBoxCount : 0,
          distBoxName: (freeIsFirst && freeProcessorGroup) ? freeProcessorGroup.distBoxName : '',
          isFirstScreenInGroup: freeIsFirst,
          referencesScreenName: (!freeIsFirst && freeProcessorGroup && freeProcessorGroup.firstScreenName) ? freeProcessorGroup.firstScreenName : null,
          panelType: data.panelType || '',
          activePanels: panelLines.reduce((n, l) => n + l.count, 0),
          activeFullPanels: 0,
          activeHalfPanels: 0,
          panelBrand: '',
          panelName: '',
          halfPanelName: '',
          panelLines: panelLines
        },
        rigging: freeRigging,
        groundSupport: freeGroundSupport,
        floorHardware: freeFloorHardware,
        dataCables: {
          dataJumperLen: freeDataJumperLen,
          jumpersBuiltin: freeJumpersBuiltin,
          jumperCount: (!freeJumpersBuiltin && freeDataJumperLen) ? freeActive : 0,
          crossJumperLen: freePanel ? (freePanel.data_cross_jumper_ft || '') : '',
          crossJumperCount: freeCross.crossJumperCount,
          cat5CouplerCount: freeCross.cat5CouplerCount,
          cat6ByLength: freeCat6ByLength,
          cableDetail: freeCableDetail,
          knockoutDetail: freeKnockoutDetail
        },
        powerCables: {
          powerJumperLen: freeJumperLen,
          jumperCount: (!freeJumpersBuiltin && freeJumperLen) ? panelLines.reduce((n, l) => n + l.count, 0) : 0,
          socaSplays: freeSocaCount,
          socaByLength: freeSocaByLength,
          socaDetail: freeSocaDetail,
          true1_25: freeSocaCount,
          true1_10: freeSocaCount,
          true1_5: freeSocaCount * 2,
          true1Twofer: calcData.true1Twofers || 0
        },
        processorToDistBox: (freeCabling && freeCabling.distBoxCables && freeCabling.distBoxCables.length > 0) ? {
          count: freeCabling.distBoxCables.length,
          cableType: (freeCabling.distBoxCables.find(c => c.label === 'main') || {}).type === 'fiber' ? 'Fiber' : 'Cat6A',
          cableLength: (freeCabling.distBoxCables.find(c => c.label === 'main') || {}).roundedFt || 0
        } : { count: 0, cableType: '', cableLength: 0 }
      });
      return;
    }

    const W = parseInt(data.panelsWide) || 0;
    const H = parseInt(data.panelsHigh) || 0;
    if(W === 0 || H === 0) return;

    const panelType = data.panelType || 'CB5_MKII';
    const p = allPanelsObj[panelType];
    if(!p) return;

    const processorType = data.processor || 'Brompton_SX40';
    const processorGroup = processorGroups[processorType] || null;
    const isFirstScreenInGroup = processorGroup && processorGroup.firstScreenId === screenId;

    // --- EQUIPMENT ---
    const halfRows = getCB5HalfRows(data, panelType);
    const activePanels = calcData.activePanels || calcData.panelCount || 0;
    const liveByKind = countCB5LivePanels(W, H, halfRows, data.deletedPanels, null, getHalfCols(data, panelType));
    const activeHalfPanels = liveByKind.half;
    // Half-column (V4ST-V) and quarter (V4ST-Q) panels, each on its own gear line
    const extraPanelLines = gridExtraParts(panelType, liveByKind).map(x => ({name: x.panel.name, count: x.count,
      panelType: Object.keys(allPanelsObj).find(k => allPanelsObj[k] === x.panel)}));
    const activeFullPanels = activePanels - activeHalfPanels - extraPanelLines.reduce((n, l) => n + l.count, 0);
    const halfPanelObj = allPanelsObj[halfPanelTypeOf(panelType)];

    const equipment = {
      processorType: processorType,
      processorCount: (isFirstScreenInGroup && processorGroup) ? processorGroup.processorCount : 0,
      processorName: calcData.processorName || '',
      distBoxCount: (isFirstScreenInGroup && processorGroup) ? processorGroup.distBoxCount : 0,
      distBoxName: (isFirstScreenInGroup && processorGroup) ? processorGroup.distBoxName : '',
      isFirstScreenInGroup: isFirstScreenInGroup,
      referencesScreenName: (!isFirstScreenInGroup && processorGroup && processorGroup.firstScreenName) ? processorGroup.firstScreenName : null,
      panelType: panelType,
      activePanels: activePanels,
      activeFullPanels: activeFullPanels,
      activeHalfPanels: activeHalfPanels,
      panelBrand: p.brand || '',
      panelName: p.name || '',
      halfPanelName: halfPanelObj ? halfPanelObj.name : 'CB5 MKII Half',
      extraPanelLines: extraPanelLines
    };

    // --- RIGGING ---
    const bumper1wCount = calcData.bumper1wCount || 0;
    const bumper2wCount = calcData.bumper2wCount || 0;
    const bumper4wCount = calcData.bumper4wCount || 0;
    const plates2way = calcData.plates2way || 0;
    const plates4way = calcData.plates4way || 0;
    const useBumpers = data.useBumpers !== false;
    const isHanging = (data.structureType || 'hanging') === 'hanging';

    let shackleCount = 0;
    let cheeseyeCount = 0;
    const needsSC = ['CB5_MKII', 'CB5_MKII_HALF', 'MC7H', 'INFILED_AMT8_3', 'V4ST', 'V4ST_H', 'V4ST_V', 'V4ST_Q'].includes(panelType) || (p.custom && p.needs_shackles);
    if(needsSC && isHanging && useBumpers) {
      if(panelType === 'INFILED_AMT8_3' || (p.custom && p.double_shackles)) {
        shackleCount = bumper1wCount + (bumper2wCount * 2);
        cheeseyeCount = bumper1wCount + (bumper2wCount * 2);
      } else {
        shackleCount = bumper1wCount + bumper2wCount;
        cheeseyeCount = bumper1wCount + bumper2wCount;
      }
    }

    const hasRigging = bumper1wCount > 0 || bumper2wCount > 0 || bumper4wCount > 0 || plates4way > 0 || plates2way > 0;
    const rigging = {
      bumper1w: bumper1wCount,
      bumper2w: bumper2wCount,
      bumper4w: bumper4wCount,
      plates2way: plates2way,
      plates4way: plates4way,
      shackles: shackleCount,
      cheeseye: cheeseyeCount,
      hasRigging: hasRigging
    };

    // --- GROUND SUPPORT ---
    const gs = calcData.groundSupport || { totalRearTruss: 0, totalBaseTruss: 0, totalBridgeClamps: 0, totalRearBridgeClampAdapters: 0, totalSandbags: 0, totalSwivelCheeseboroughs: 0, totalPipes: 0, pipeInfo: [] };
    let pipeLengthStr = '';
    if(gs.totalPipes > 0 && gs.pipeInfo && gs.pipeInfo.length > 0) {
      const uniqueLengths = [...new Set(gs.pipeInfo.map(pi => pi.pipeLengthFt))];
      pipeLengthStr = ' (' + uniqueLengths.map(l => l + 'ft').join(', ') + ')';
    }
    const hasGS = gs.totalRearTruss > 0 || gs.totalBaseTruss > 0 || gs.totalBridgeClamps > 0 || gs.totalSandbags > 0 || gs.totalPipes > 0 || gs.totalSwivelCheeseboroughs > 0 || gs.totalRearBridgeClampAdapters > 0;
    const groundSupport = {
      rearTruss: gs.totalRearTruss,
      baseTruss: gs.totalBaseTruss,
      bridgeClamps: gs.totalBridgeClamps,
      rearBridgeAdapters: gs.totalRearBridgeClampAdapters,
      sandbags: gs.totalSandbags,
      swivelCheeseboroughs: gs.totalSwivelCheeseboroughs,
      pipes: gs.totalPipes,
      pipeLengthStr: pipeLengthStr,
      hasGS: hasGS
    };

    // --- FLOOR HARDWARE ---
    const ff = calcData.floorFrames || { frame_1x1: 0, frame_2x1: 0, frame_2x2: 0, frame_3x2: 0 };
    const hasFloorFrames = ff.frame_1x1 > 0 || ff.frame_2x1 > 0 || ff.frame_2x2 > 0 || ff.frame_3x2 > 0;
    const floorHardware = {
      frame3x2: ff.frame_3x2 || 0,
      frame2x2: ff.frame_2x2 || 0,
      frame2x1: ff.frame_2x1 || 0,
      frame1x1: ff.frame_1x1 || 0,
      hasFloorFrames: hasFloorFrames
    };

    // --- DATA CROSS JUMPER COUNT (serpentine replay) ---
    const dataJumperLen = p.data_jumper_ft || '';
    const dataCrossJumperLen = p.data_cross_jumper_ft || '';
    const powerJumperLen = p.power_jumper_ft || '';
    const jumpersBuiltin = p.jumpers_builtin || false;
    const dataLinesCount = calcData.dataLines || 0;

    const crossJumpers = calcDataCrossJumpers(data, p, W, H, dataLinesCount);

    // --- CABLING (from calculateCabling) ---
    const cabling = (typeof calculateCabling === 'function') ? calculateCabling(screenId) : null;

    // Data cables grouped by length
    const cat6ByLength = {};
    const cableDetail = [];
    const knockoutDetail = [];
    if(cabling) {
      const allDataCables = cabling.dataCables || [];
      const knockoutCables = cabling.knockoutBridgeCables || [];
      allDataCables.forEach(c => { cat6ByLength[c.roundedFt] = (cat6ByLength[c.roundedFt] || 0) + 1; });
      knockoutCables.forEach(c => { cat6ByLength[c.roundedFt] = (cat6ByLength[c.roundedFt] || 0) + 1; });
      // Detail for expandable sections — every main line, then every backup line
      const primaryCables = allDataCables.filter(c => !c.backup);
      const backupCables = allDataCables.filter(c => c.backup);
      primaryCables.concat(backupCables).forEach(c => { cableDetail.push({ lineIndex: c.lineIndex, lengthFt: c.lengthFt, roundedFt: c.roundedFt, backup: !!c.backup }); });
      knockoutCables.forEach((c, idx) => { knockoutDetail.push({ index: idx, fromPanel: c.fromPanel, toPanel: c.toPanel, lengthFt: c.lengthFt, roundedFt: c.roundedFt }); });
    }

    // Coupler rules live in calcDataCrossJumpers(). The backup runs back down the same
    // chain, so crossings do not double.
    const cat5CouplerCount = crossJumpers.cat5CouplerCount;

    const dataCables = {
      dataJumperLen: dataJumperLen,
      jumpersBuiltin: jumpersBuiltin,
      jumperCount: (!jumpersBuiltin && dataJumperLen) ? activePanels : 0,
      crossJumperLen: dataCrossJumperLen,
      crossJumperCount: crossJumpers.crossJumperCount,
      cat5CouplerCount: cat5CouplerCount,
      cat6ByLength: cat6ByLength,
      cableDetail: cableDetail,
      knockoutDetail: knockoutDetail
    };

    // --- POWER CABLES ---
    const socaCount = calcData.socaCount || 0;

    const socaByLength = {};
    const socaDetail = [];
    if(cabling && cabling.socaCables && cabling.socaCables.length > 0) {
      cabling.socaCables.forEach(s => {
        socaByLength[s.roundedFt] = (socaByLength[s.roundedFt] || 0) + 1;
        socaDetail.push({ index: s.index, lengthFt: s.lengthFt, roundedFt: s.roundedFt });
      });
    }

    const powerCables = {
      powerJumperLen: powerJumperLen,
      jumperCount: (!jumpersBuiltin && powerJumperLen) ? activePanels : 0,
      socaSplays: socaCount,
      socaByLength: socaByLength,
      socaDetail: socaDetail,
      true1_25: socaCount,
      true1_10: socaCount,
      true1_5: socaCount * 2,
      true1Twofer: calcTrue1Twofers(data)
    };

    // --- PROCESSOR → DIST BOX ---
    let processorToDistBox = { count: 0, cableType: '', cableLength: 0 };
    if(cabling && cabling.distBoxCables && cabling.distBoxCables.length > 0) {
      const mainBoxCables = cabling.distBoxCables.filter(c => c.label === 'main');
      processorToDistBox = {
        count: cabling.distBoxCables.length,
        cableType: mainBoxCables[0]?.type === 'fiber' ? 'Fiber' : 'Cat6A',
        cableLength: mainBoxCables[0]?.roundedFt || 0
      };
    }

    // (Signal cables and utility are now computed at the system level — see below)

    screenDataList.push({
      screenId: screenId,
      screenName: screen.name,
      screenColor: screen.color,
      equipment: equipment,
      rigging: rigging,
      groundSupport: groundSupport,
      floorHardware: floorHardware,
      dataCables: dataCables,
      powerCables: powerCables,
      processorToDistBox: processorToDistBox
    });
  });

  // === SYSTEM-WIDE: SIGNAL CABLES ===
  let signalCables = null;
  let signalCablesAuto = null;
  if(screenDataList.length > 0) {
    // Determine SDI type: use 4K/12G if ANY screen has 4K+ canvas
    let isHDCanvas = true;
    screenIds.forEach(sid => {
      const sc = screens[sid];
      if(!sc || !sc.data) return;
      const canvasSize = sc.data.canvasSize || '4K_UHD';
      const isHD = canvasSize === 'HD' || (canvasSize === 'custom' &&
        (parseInt(sc.data.customCanvasWidth) || 1920) <= 1920 &&
        (parseInt(sc.data.customCanvasHeight) || 1080) <= 1080) ||
        (canvasSize === 'auto' && Object.keys(canvases)
          .filter(cid => canvasItemsOn(cid).some(item => item.id === sid))
          .every(cid => { const size = canvasPixelSize(cid); return size.width <= 1920 && size.height <= 1080; }));
      if(!isHD) isHDCanvas = false;
    });
    const sdiType = isHDCanvas ? '3G SDI' : '12G SDI';

    // Sum ALL processor counts across all groups
    let totalProcessors = 0;
    Object.keys(processorGroups).forEach(procType => {
      totalProcessors += processorGroups[procType].processorCount || 0;
    });
    const sdiPerProcessor = totalProcessors * 2;

    const sdiByLength = {};
    // The kit, in the project's cable unit: the three long lengths per processor pair,
    // plus six each of the two short patch lengths on an HD canvas
    const kit = cableKit();
    (isHDCanvas ? kit.sdiHD : kit.sdi4K).forEach((len, i) => {
      sdiByLength[len] = i < 3 ? sdiPerProcessor : 6;
    });

    // Source → Processor cables: each feed is a run + backup (2 cables). Runs over 300'
    // go fiber, and share one line sized to the longest of them.
    let serverFiberLine = null;
    let fiberRuns = 0;
    let longestFiberRun = 0;
    serverCableLengths.forEach(len => {
      if(len > 300) {
        fiberRuns++;
        longestFiberRun = Math.max(longestFiberRun, len);
      } else {
        const sdiLen = roundUpToStandard(len);
        sdiByLength[sdiLen] = (sdiByLength[sdiLen] || 0) + 2;
      }
    });
    if(fiberRuns > 0) {
      // Fiber is sized in the project's unit: at least 500', in 100' steps — or 150 m in 50 m
      const longest = (typeof cableUnit !== 'undefined' && cableUnit === 'm') ? longestFiberRun / FT_PER_M : longestFiberRun;
      const fiberLen = Math.max(kit.fiberMin, Math.ceil(longest / kit.fiberStep) * kit.fiberStep);
      serverFiberLine = { label: cableLenLabel(fiberLen) + ' Fiber', count: fiberRuns * 2 };
    }

    signalCablesAuto = {
      isHDCanvas: isHDCanvas,
      sdiType: sdiType,
      sdiByLength: sdiByLength,
      serverFiberLine: serverFiberLine,
      hdmi: kit.hdmi.reduce((acc, len) => { acc[len] = 6; return acc; }, {})
    };

    // SDI counts are derived but the HDMI counts are flat constants, so both are
    // user-overridable in the combined gear list. Same override map as the spares.
    const overriddenSdi = {};
    Object.entries(sdiByLength).forEach(([len, count]) => {
      overriddenSdi[len] = resolveSpareOverride('signal:sdi:' + len, count);
    });
    const overriddenHdmi = {};
    Object.entries(signalCablesAuto.hdmi).forEach(([len, count]) => {
      overriddenHdmi[len] = resolveSpareOverride('signal:hdmi:' + len, count);
    });

    signalCables = {
      isHDCanvas: isHDCanvas,
      sdiType: sdiType,
      sdiByLength: overriddenSdi,
      serverFiberLine: serverFiberLine
        ? { label: serverFiberLine.label, count: resolveSpareOverride('signal:fiber', serverFiberLine.count) }
        : null,
      hdmi: overriddenHdmi
    };
  }

  // === SYSTEM-WIDE: UTILITY ===
  // Flat constants rather than a calculation, so every line is user-overridable.
  const utilityAuto = screenDataList.length > 0 ? {
    ug10: 8, ug25: 6, ug50: 6,
    ugTwofers: 8, powerBars: 8
  } : null;
  const utility = utilityAuto ? {
    ug10:      resolveSpareOverride('util:ug10',      utilityAuto.ug10),
    ug25:      resolveSpareOverride('util:ug25',      utilityAuto.ug25),
    ug50:      resolveSpareOverride('util:ug50',      utilityAuto.ug50),
    ugTwofers: resolveSpareOverride('util:ugTwofers', utilityAuto.ugTwofers),
    powerBars: resolveSpareOverride('util:powerBars', utilityAuto.powerBars)
  } : null;

  // === BETWEEN SCREENS ===
  // Cables for circuits and data lines that run from one screen to the next
  const betweenScreens = buildLinkCables(screenIds);

  // === COMBINED SPARES (panels 10%, cables/rigging 40%) ===
  let combinedSpares = null;
  let combinedSparesAuto = null;
  if(screenDataList.length > 0) {
    const sparePanel = (count) => count > 0 ? Math.ceil(count * 0.1) : 0;
    const spareCable = (count) => count > 0 ? Math.ceil(count * 0.4) : 0;

    const panelsByType = {}; // { 'Brand Name': totalCount }
    let totShackles = 0, totCheeseyes = 0;
    const totCrossJumpersByLen = {};
    let totCat5Couplers = 0;
    let totSocaSplays = 0, totTrue1_50 = 0, totTrue1_25 = 0, totTrue1_10 = 0, totTrue1_5 = 0, totTrue1Twofer = 0;
    const totCat6 = {};
    const totSoca = {};

    screenDataList.forEach(sd => {
      const eq = sd.equipment;
      const fullName = (eq.panelBrand + ' ' + eq.panelName).trim();
      if(eq.activeFullPanels > 0 && fullName) {
        panelsByType[fullName] = (panelsByType[fullName] || 0) + eq.activeFullPanels;
      }
      if(eq.activeHalfPanels > 0) {
        const halfName = (eq.panelBrand + ' ' + eq.halfPanelName).trim();
        panelsByType[halfName] = (panelsByType[halfName] || 0) + eq.activeHalfPanels;
      }
      (eq.extraPanelLines || []).forEach(line => {
        const lineName = (eq.panelBrand + ' ' + line.name).trim();
        panelsByType[lineName] = (panelsByType[lineName] || 0) + line.count;
      });
      (eq.panelLines || []).forEach(line => {
        const lineName = (line.brand + ' ' + line.name).trim();
        panelsByType[lineName] = (panelsByType[lineName] || 0) + line.count;
      });
      totShackles += sd.rigging.shackles || 0;
      totCheeseyes += sd.rigging.cheeseye || 0;
      // Cross jumper length comes from the panel (data_cross_jumper_ft), so a project
      // running two panel types needs a spare row for each length, not one merged total.
      const cjLen = sd.dataCables.crossJumperLen;
      if(cjLen) totCrossJumpersByLen[cjLen] = (totCrossJumpersByLen[cjLen] || 0) + (sd.dataCables.crossJumperCount || 0);
      totCat5Couplers += sd.dataCables.cat5CouplerCount || 0;
      Object.entries(sd.dataCables.cat6ByLength || {}).forEach(([len, count]) => {
        totCat6[len] = (totCat6[len] || 0) + count;
      });
      Object.entries(sd.powerCables.socaByLength || {}).forEach(([len, count]) => {
        totSoca[len] = (totSoca[len] || 0) + count;
      });
      totSocaSplays += sd.powerCables.socaSplays || 0;
      totTrue1_25 += sd.powerCables.true1_25 || 0;
      totTrue1_10 += sd.powerCables.true1_10 || 0;
      totTrue1_5 += sd.powerCables.true1_5 || 0;
      totTrue1Twofer += sd.powerCables.true1Twofer || 0;
    });

    (betweenScreens ? betweenScreens.items : []).forEach(item => {
      const size = item.gearKey.split('.').pop();
      if(item.kind === 'data') totCat6[size] = (totCat6[size] || 0) + item.qty;
      else if(size === '25') totTrue1_25 += item.qty;
      else if(size === '10') totTrue1_10 += item.qty;
      else if(size === '5') totTrue1_5 += item.qty;
      else totTrue1_50 += item.qty;
    });

    // Auto-calculated quantities, before any user override. Returned alongside the
    // resolved spares so the Combined view can show them as input placeholders.
    const autoPanelsByType = {};
    Object.entries(panelsByType).forEach(([name, count]) => {
      const spare = sparePanel(count);
      if(spare > 0) autoPanelsByType[name] = spare;
    });

    // Seed every stocked length at zero, then fold in what the rig actually uses, so
    // the combined gear list can offer a spare row for a length this rig doesn't run.
    // Zero rows carry no override and stay filtered out of the exports. A length the
    // rig does run still shows up even if it isn't stocked here, so nothing on the
    // actual cable list can go unspared.
    const byLengthSpares = (stocked, totals) => {
      const out = {};
      stocked.forEach(len => { out[len] = 0; });
      Object.entries(totals).forEach(([len, count]) => { out[len] = spareCable(count); });
      return out;
    };
    const autoCrossJumpers = {};
    Object.entries(totCrossJumpersByLen).forEach(([len, count]) => { autoCrossJumpers[len] = spareCable(count); });
    const autoCat6 = byLengthSpares(cableKit().spareCat6, totCat6);
    const autoSoca = byLengthSpares(cableKit().spareSoca, totSoca);

    combinedSparesAuto = {
      panelsByType: autoPanelsByType,
      shackles: spareCable(totShackles),
      cheeseyes: spareCable(totCheeseyes),
      crossJumpersByLength: autoCrossJumpers,
      cat5Couplers: spareCable(totCat5Couplers),
      cat6ByLength: autoCat6,
      socaByLength: autoSoca,
      socaSplays: spareCable(totSocaSplays),
      true1_50: spareCable(totTrue1_50),
      true1_25: spareCable(totTrue1_25),
      true1_10: spareCable(totTrue1_10),
      true1_5: spareCable(totTrue1_5),
      true1Twofer: spareCable(totTrue1Twofer)
    };

    // Apply per-item overrides. A resolved 0 drops the line from every export,
    // matching the `> 0` filters the export renderers already apply.
    const sparePanelsByType = {};
    Object.entries(autoPanelsByType).forEach(([name, spare]) => {
      const resolved = resolveSpareOverride('panel:' + name, spare);
      if(resolved > 0) sparePanelsByType[name] = resolved;
    });

    const resolveByLength = (prefix, autos) => {
      const out = {};
      Object.entries(autos).forEach(([len, spare]) => {
        out[len] = resolveSpareOverride(prefix + len, spare);
      });
      return out;
    };
    const spareCat6 = resolveByLength('cat6:', autoCat6);
    const spareSoca = resolveByLength('soca:', autoSoca);

    combinedSpares = {
      panelsByType: sparePanelsByType,
      shackles: resolveSpareOverride('shackles', combinedSparesAuto.shackles),
      cheeseyes: resolveSpareOverride('cheeseyes', combinedSparesAuto.cheeseyes),
      crossJumpersByLength: resolveByLength('crossJumpers:', autoCrossJumpers),
      cat5Couplers: resolveSpareOverride('cat5Couplers', combinedSparesAuto.cat5Couplers),
      cat6ByLength: spareCat6,
      socaByLength: spareSoca,
      socaSplays: resolveSpareOverride('socaSplays', combinedSparesAuto.socaSplays),
      true1_50: resolveSpareOverride('true1_50', combinedSparesAuto.true1_50),
      true1_25: resolveSpareOverride('true1_25', combinedSparesAuto.true1_25),
      true1_10: resolveSpareOverride('true1_10', combinedSparesAuto.true1_10),
      true1_5: resolveSpareOverride('true1_5', combinedSparesAuto.true1_5),
      true1Twofer: resolveSpareOverride('true1Twofer', combinedSparesAuto.true1Twofer)
    };
  }

  return {
    configName: configName,
    processorGroups: processorGroups,
    screens: screenDataList,
    signalCables: signalCables,
    signalCablesAuto: signalCablesAuto,
    betweenScreens: betweenScreens,
    utility: utility,
    utilityAuto: utilityAuto,
    spares: combinedSpares,
    sparesAuto: combinedSparesAuto
  };
}
