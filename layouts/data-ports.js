// ==================== DATA PORT PLAN ====================
// Works out which processor and distribution box every data line lands on.
//
// A data line IS a port — the number the user assigns via "Assign Data Port" is
// stored in customDataLineAssignments exactly as before. What this module adds is
// the processor and box that port belongs to, held in customDataDestinations
// ("col,row" -> { proc, box }).
//
// Numbering is GLOBAL per processor type, not per screen: two screens pinned to
// processor 1 / box 1 share one physical unit and must not be counted twice. The
// allocation mirrors sharedDistroLabelPlan() in core/calculate.js — explicit
// assignments claim their slots first, then auto lines fill the gaps, walking
// screens in tab order with a cursor that runs continuously across the group.
//
// Depends on: buildDataLineGroups (layouts/data.js), resolvePanelsPerDataLine and
// calculateAdjustedPixelCapacity (core/calculate.js), resolveProcessorTopology
// (specs/processor-topology.js), getAllPanels/getAllProcessors.

// The open screen's saved data lags the DOM — calculate() does not call
// saveCurrentScreenData() — so read the live inputs and globals for that one
// screen. Every other screen uses its saved data, which is correct because it is
// not being edited. Same problem sharedDistroLabelPlan() solves with liveOverride.
function liveScreenData(screenId) {
  const screen = screens[screenId];
  if(!screen || !screen.data) return null;
  if(typeof currentScreenId === 'undefined' || screenId !== currentScreenId) return screen.data;
  if(typeof document === 'undefined') return screen.data;

  const num = (id, fallback) => {
    const el = document.getElementById(id);
    if(!el) return fallback;
    const v = parseInt(el.value, 10);
    return isNaN(v) ? fallback : v;
  };
  const str = (id, fallback) => {
    const el = document.getElementById(id);
    return (el && el.value) ? el.value : fallback;
  };

  const live = Object.create(screen.data);
  live.panelsWide = num('panelsWide', screen.data.panelsWide);
  live.panelsHigh = num('panelsHigh', screen.data.panelsHigh);
  live.processor = str('processor', screen.data.processor);
  live.panelType = str('panelType', screen.data.panelType);
  live.frameRate = num('frameRate', screen.data.frameRate);
  live.bitDepth = num('bitDepth', screen.data.bitDepth);
  live.maxPanelsPerData = num('maxPanelsPerData', screen.data.maxPanelsPerData);
  live.dataStartDir = str('dataStartDir', screen.data.dataStartDir);
  if(typeof mx40ConnectionMode !== 'undefined') live.mx40ConnectionMode = mx40ConnectionMode;
  if(typeof deletedPanels !== 'undefined') live.deletedPanels = deletedPanels;
  if(typeof customDataLineAssignments !== 'undefined') live.customDataLineAssignments = customDataLineAssignments;
  if(typeof customDataDestinations !== 'undefined') live.customDataDestinations = customDataDestinations;
  return live;
}

// Per-screen data inputs, coerced out of saved data (Sets/Maps may arrive as
// arrays from JSON). Returns null when the screen has no usable grid.
function resolveScreenDataInputs(data) {
  if(!data) return null;
  if(typeof isFreeScreen === 'function' && isFreeScreen(data)) return freeScreenDataInputs(data);
  const pw = data.panelsWide || 0, ph = data.panelsHigh || 0;
  if(pw <= 0 || ph <= 0) return null;

  const allPanels = (typeof getAllPanels === 'function') ? getAllPanels() : {};
  const allProcs = (typeof getAllProcessors === 'function') ? getAllProcessors() : {};
  const panelType = data.panelType || 'CB5_MKII';
  const panel = allPanels[panelType];
  if(!panel) return null;

  const toSet = v => v instanceof Set ? v : new Set(Array.isArray(v) ? v : (v && v[Symbol.iterator] ? [...v] : []));
  const toMap = v => v instanceof Map ? v : new Map(Array.isArray(v) ? v : (v && v.entries ? [...v.entries()] : []));

  const processorId = data.processor || 'Brompton_SX40';
  const halfRows = getCB5HalfRows(data, panelType);
  const halfRowCount = halfRows.top + halfRows.bottom;
  const halfCols = getHalfCols(data, panelType);
  const deletedPanels = toSet(data.deletedPanels);
  const _live = countCB5LivePanels(pw, ph, halfRows, deletedPanels, null, halfCols);

  const panelsPerDataLine = (typeof resolvePanelsPerDataLine === 'function')
    ? resolvePanelsPerDataLine({
        panel: panel,
        halfPanel: allPanels[halfPanelTypeOf(panelType)],
        processor: allProcs[processorId],
        frameRate: data.frameRate || 60,
        bitDepth: data.bitDepth || 8,
        fullPanels: _live.full,
        halfPanels: _live.half,
        extraParts: gridExtraParts(panelType, _live),
        userMax: parseInt(data.maxPanelsPerData) || 0
      })
    : 48;

  return {
    pw: pw + halfCols.left + halfCols.right,
    ph: ph + halfRowCount,
    panelsPerDataLine: panelsPerDataLine,
    startDir: data.dataStartDir || 'top',
    deletedPanels: deletedPanels,
    customDataLines: toMap(data.customDataLineAssignments),
    customDestinations: toMap(data.customDataDestinations),
    processorId: processorId,
    connectionMode: data.mx40ConnectionMode || 'direct',
    dataPaths: gridDrawnDataPaths(data),
    drawn: drawnDataLinesForData(data)
  };
}

// One screen's MAIN data lines: the 1-based line numbers actually in use, plus the
// explicit { proc, box } each line carries (taken from any assigned panel on it).
// Backup lines are not modelled here — redundancy is handled downstream, unchanged.
function screenDataLineDestinations(data) {
  const inp = resolveScreenDataInputs(data);
  if(!inp || typeof buildDataLineGroups !== 'function') return { lines: [], explicit: new Map(), portFixed: new Map(), unassigned: new Set(), drawn: new Map(), endpoints: [] };

  const built = buildDataLineGroups({
    pw: inp.pw,
    ph: inp.ph,
    panelsPerDataLine: inp.panelsPerDataLine,
    startDir: inp.startDir,
    deletedPanels: inp.deletedPanels,
    customDataLineAssignments: inp.customDataLines,
    split: data.split, drawn: inp.drawn,
    dataPaths: inp.dataPaths
  });

  const lines = (built.sortedDataLines || []).map(ln => ln + 1);
  const explicit = new Map();
  // Lines whose port the user typed into Assign Data Port: line -> that port. It has to
  // survive allocation even when Processor #/Box # were left on Auto. The typed value is
  // kept as given — on a split screen a part's internal line numbers are offset, so the
  // line number itself can't stand in for the port.
  const portFixed = new Map();
  // A pinned port is stored on the panel's destination ({ proc, box, port }) and wins
  // over the custom-line number, which older projects used as the port. port 0 means
  // the line gave its port up to another line and has none.
  const pinnedPort = new Map();
  const unassigned = new Set();
  const drawnLines = built.drawnLines || new Map();

  // A line's destination comes from any panel on it that carries one. Later panels
  // win, matching how a line only ever terminates in one place.
  (built.sortedDataLines || []).forEach((ln, gi) => {
    const group = built.groups[gi] || [];
    // A line drawn through several screens carries its destination itself
    const piece = drawnLines.get(ln);
    if(piece) {
      const dest = piece.run.dest;
      if(!dest) return;
      if(dest.port === 0) unassigned.add(ln + 1);
      else if(dest.port) pinnedPort.set(ln + 1, dest.port);
      if(dest.proc !== null || dest.box !== null) explicit.set(ln + 1, { proc: dest.proc, box: dest.box });
      return;
    }
    group.forEach(pt => {
      if(inp.customDataLines.has(pt.c + ',' + pt.r)) portFixed.set(ln + 1, inp.customDataLines.get(pt.c + ',' + pt.r));
      const dest = inp.customDestinations.get(pt.c + ',' + pt.r);
      if(!dest) return;
      if(dest.port === 0) unassigned.add(ln + 1);
      else if(typeof dest.port === 'number' && dest.port >= 1) pinnedPort.set(ln + 1, dest.port);
      const proc = (typeof dest.proc === 'number' && dest.proc >= 1) ? dest.proc : null;
      const box = (typeof dest.box === 'number' && dest.box >= 1) ? dest.box : null;
      if(proc === null && box === null) return;
      const prev = explicit.get(ln + 1) || { proc: null, box: null };
      explicit.set(ln + 1, {
        proc: proc !== null ? proc : prev.proc,
        box: box !== null ? box : prev.box
      });
    });
  });

  pinnedPort.forEach((port, line) => portFixed.set(line, port));
  unassigned.forEach(line => portFixed.delete(line));

  // A split screen's lines each belong to one part (its own processor input), found from
  // the part holding the line's first panel
  let partOf = null;
  if(data.split && typeof splitDataParts === 'function') {
    partOf = new Map();
    const parts = splitDataParts(data.split);
    (built.sortedDataLines || []).forEach((ln, gi) => {
      const first = (built.groups[gi] || [])[0];
      if(!first) return;
      const part = parts.find(pt => first.c >= pt.c0 && first.c < pt.c0 + pt.pw && first.r >= pt.r0 && first.r < pt.r0 + pt.ph);
      if(part) partOf.set(ln + 1, part.k);
    });
  }

  // Line -> its piece here, for lines drawn through several screens
  const drawn = new Map([...drawnLines].map(([ln, piece]) => [ln + 1, piece]));
  return { lines: lines, explicit: explicit, portFixed: portFixed, partOf: partOf, unassigned: unassigned, drawn: drawn,
           endpoints: computeDataLineEndpoints(built.groups, built.sortedDataLines, !!data.dataFlip, drawnLines),
           processorId: inp.processorId, connectionMode: inp.connectionMode, procUnit: screenProcessorUnit(data) };
}

// The processor # a whole screen is set to in the Combined Per Screen list, or null for Auto.
// Its auto lines start on that processor and carry on to the next once it is full. A split
// screen's parts each have their own processor, so it has none.
function screenProcessorUnit(data) {
  if(!data || data.split) return null;
  const unit = data.processorUnit;
  return (Number.isInteger(unit) && unit >= 1 && unit <= 99) ? unit : null;
}

// Screen ids in tab order (getScreenIdsInOrder(), so it follows a drag-reorder), the
// same order renderScreenTabs shows and sharedDistroGroupIds() walks.
function dataPortScreenIds() {
  if(typeof screens === 'undefined') return [];
  const byTab = getScreenIdsInOrder().filter(id => screens[id] && screens[id].data);

  // Selection order in the combined view wins: the first screen you select gets
  // port 1, and each block carries on from the one before. Which block is open makes
  // no difference. With nothing selected, fall back to tab order.
  const selected = combinedBlockScreenIds().filter(id => screens[id].data);
  if(!selected.length) return byTab;
  const seen = new Set(selected);
  return selected.concat(byTab.filter(id => !seen.has(id)));
}

// Which of these screens are on processors set up for redundancy: Map(screenId -> true / false).
// A processor is redundant or it isn't, so one screen with it on takes in every screen it could
// share one with: its own block's when there are several blocks, the whole show's otherwise.
// Blocks with different settings don't share processors.
function dataRedundancyByScreen(screenIds) {
  const groupOf = id => {
    const block = combinedBlocks.length > 1 ? combinedBlockOf(id) : null;
    return (screens[id].data.processor || 'Brompton_SX40') + '|' + (block ? block.id : '-');
  };
  const on = new Set(screenIds.filter(id => (liveScreenData(id) || screens[id].data).redundancy).map(groupOf));
  return new Map(screenIds.map(id => [id, on.has(groupOf(id))]));
}

// The whole rig's data port plan.
// liveOverride = { screenId, lines, explicit } lets the open screen supply its live
// grouping, since its saved data can lag the DOM (same trick sharedDistroLabelPlan
// uses).
//
// Returns:
//   perScreen: Map<screenId, Map<lineNumber, { procType, proc, box, port }>>
//   groups:    Map<procType, { procCount, boxCount, boxTotal, singleBoxes, procRedundant, distBoxName, usesDistBox }>
//              boxCount is the boxes with mains, boxTotal adds the ones paired off for backup,
//              singleBoxes is how many are on processors without redundancy, and procRedundant
//              says which processors have it: Map(proc -> true / false); procCanvas is the
//              canvas each processor takes its signal from: Map(proc -> canvasId)
//   conflicts: [{ procType, proc, box, port, a:{screenId,line}, b:{screenId,line} }]
//   overflows: [{ procType, proc, box, capacity, assigned }]
function buildDataPortPlan(liveOverride) {
  const perScreen = new Map();
  const groups = new Map();
  const conflicts = [];
  const overflows = [];

  // Bucket screens by processor type, exactly as core/gear-data.js does.
  const buckets = new Map();
  // Screens a drawn line carries on to, which share the port it has where it starts
  const continued = [];
  const headLines = []; // and the lines that start one
  dataPortScreenIds().forEach(id => {
    const data = liveScreenData(id) || screens[id].data;
    const info = (liveOverride && liveOverride.screenId === id)
      ? { lines: liveOverride.lines || [], explicit: liveOverride.explicit || new Map(),
          portFixed: liveOverride.portFixed || new Map(),
          processorId: data.processor || 'Brompton_SX40', connectionMode: data.mx40ConnectionMode || 'direct',
          procUnit: screenProcessorUnit(data) }
      : screenDataLineDestinations(data);
    const carriesOn = line => !!(info.drawn && info.drawn.has(line) && !info.drawn.get(line).head);
    (info.drawn || new Map()).forEach((piece, line) => { if(piece.head) headLines.push({ screenId: id, line: line, runId: piece.run.id }); });
    info.lines.filter(carriesOn).forEach(line => continued.push({ screenId: id, line: line, piece: info.drawn.get(line) }));
    info.lines = info.lines.filter(line => !carriesOn(line));
    if(!info.lines.length) return;
    const procType = info.processorId;
    // Bucket by processor type AND connection mode: a screen running direct plugs
    // into the processor's own ports while an indirect one goes through boxes, so
    // they occupy different slot spaces. Grouping them together would let one
    // indirect screen drag every other screen onto distribution boxes.
    const indirect = info.connectionMode === 'indirect';
    const bucketKey = procType + '|' + (indirect ? 'indirect' : 'direct');
    if(!buckets.has(bucketKey)) buckets.set(bucketKey, { procType: procType, indirect: indirect, entries: [] });
    buckets.get(bucketKey).entries.push({ screenId: id, info: info });
  });

  buckets.forEach((bucket, bucketKey) => {
    const procType = bucket.procType;
    const topology = resolveProcessorTopology(procType, bucket.indirect ? 'indirect' : 'direct');
    const usesDistBox = topology.usesDistBox;
    const redundancy = dataRedundancyByScreen(bucket.entries.map(entry => entry.screenId));
    // Set for the screen being placed, by startScreen()
    let redundant, pairedBoxes, pairedPorts, capacity;
    function startScreen(screenId) {
      redundant = redundancy.get(screenId);
      pairedBoxes = redundant && topology.backupMode === 'paired_boxes';
      pairedPorts = redundant && topology.backupMode === 'paired_ports';
      // Usable MAIN capacity. With paired ports half of them are loop-backs, so only
      // every other port can take a main; with paired boxes the whole box pairs off
      // instead and its port count is untouched.
      capacity = Math.max(1, mainPortsPerUnit(topology, redundant));
    }
    // The processors in use, and whether each is redundant. Redundancy wins when both kinds
    // of screen were put on one by hand.
    const procRedundant = new Map();
    const holdProc = proc => procRedundant.set(proc, redundant || !!procRedundant.get(proc));
    const isOtherKindOfProc = proc => procRedundant.has(proc) && procRedundant.get(proc) !== redundant;
    const boxesPerProc = Math.max(1, usesDistBox ? topology.boxesPerProcessor : 1);

    // Each canvas feeds its own processors. With more than one canvas, screens are placed
    // one canvas at a time in canvas tab order, a processor holds one canvas's lines only,
    // and screens on no canvas fill any free room.
    const canvasOrderIds = getCanvasIdsInOrder();
    const canvasRule = canvasOrderIds.length > 1;
    const canvasOfScreen = new Map(bucket.entries.map(entry => [entry.screenId, screenCanvasId(entry.screenId)]));
    // The canvas a line comes from: its split part's, or its screen's
    function lineCanvas(entry, line) {
      const partOf = entry.info.partOf;
      const split = partOf && partOf.has(line) ? screens[entry.screenId].data.split : null;
      if(split && split.parts[partOf.get(line)]) return split.parts[partOf.get(line)].canvasId;
      return canvasOfScreen.get(entry.screenId);
    }
    // proc -> the canvas it takes its signal from; the first line placed on it decides
    const procCanvas = new Map();
    function claimProc(proc, canvasId) {
      if(canvasId && !procCanvas.has(proc)) procCanvas.set(proc, canvasId);
    }
    const isOtherCanvasProc = (proc, canvasId) => canvasRule && !!canvasId && procCanvas.has(proc) && procCanvas.get(proc) !== canvasId;
    // Where a canvas's lines start looking: the first processor it already holds, or 1
    function canvasStartProc(canvasId) {
      if(!canvasRule || !canvasId) return 1;
      let first = 0;
      procCanvas.forEach((cid, proc) => { if(cid === canvasId && (!first || proc < first)) first = proc; });
      return first || 1;
    }
    if(canvasRule) {
      const rank = id => {
        const i = canvasOrderIds.indexOf(canvasOfScreen.get(id));
        return i < 0 ? canvasOrderIds.length : i;
      };
      bucket.entries.sort((a, b) => rank(a.screenId) - rank(b.screenId));
    }
    const canvasGroups = [];
    let lastGroupKey = null;
    bucket.entries.forEach(entry => {
      const k = canvasRule ? (canvasOfScreen.get(entry.screenId) || '-') : '';
      if(!canvasGroups.length || k !== lastGroupKey) { canvasGroups.push([]); lastGroupKey = k; }
      canvasGroups[canvasGroups.length - 1].push(entry);
    });

    // Physical port for the Nth main on a unit: 1,3,5... when ports pair off.
    const physicalPort = (ordinal) => pairedPorts ? (ordinal * 2 - 1) : ordinal;
    // slotKey -> Set of PHYSICAL ports already taken on that unit.
    // An explicitly assigned line keeps its own number as the port: if you patch
    // line 6 to XD A, it lands on XD A port 6. Auto lines fill whatever is left,
    // in packing order — three screens that each call their first line "1" cannot
    // all be port 1, so they take the next free ports instead.
    const occupancy = new Map();
    // With several blocks, each has its own boxes: slotKey -> Set of blocks with a line on it.
    // Screens in no block go on whichever box has room.
    const boxBlocks = new Map();
    const blocksApart = usesDistBox && combinedBlocks.length > 1;
    function markBlock(screenId, proc, box) {
      const block = blocksApart ? combinedBlockOf(screenId) : null;
      if(!block) return;
      const k = slotKey(proc, box);
      if(!boxBlocks.has(k)) boxBlocks.set(k, new Set());
      boxBlocks.get(k).add(block.id);
    }
    function isOtherBlocksBox(screenId, proc, box) {
      const block = blocksApart ? combinedBlockOf(screenId) : null;
      const held = block && boxBlocks.get(slotKey(proc, box));
      return !!held && !held.has(block.id);
    }
    const slotKey = (proc, box) => proc + '|' + (box === null ? '-' : box);

    function portsOn(proc, box) {
      const k = slotKey(proc, box);
      if(!occupancy.has(k)) occupancy.set(k, new Set());
      return occupancy.get(k);
    }

    // Lowest free physical port on a unit, honouring odd-only when ports pair off.
    function nextFreePortOn(proc, box) {
      const used = portsOn(proc, box);
      for(let ordinal = 1; ordinal <= capacity; ordinal++) {
        const physical = physicalPort(ordinal);
        if(!used.has(physical)) return physical;
      }
      return physicalPort(capacity);
    }

    // --- Pass 1: explicit assignments claim their unit AND their port number ---
    // Only fully-specified destinations claim here; partial ones resolve in pass 2.
    const claimedPorts = new Map(); // "screenId|line" -> { proc, box, port }
    bucket.entries.forEach(entry => {
      startScreen(entry.screenId);
      const portFixed = entry.info.portFixed || new Map();
      entry.info.lines.forEach(line => {
        if(entry.info.unassigned && entry.info.unassigned.has(line)) return;
        const dest = entry.info.explicit.get(line);
        if(!dest || dest.proc === null) return;
        if(usesDistBox && dest.box === null) return;
        const box = usesDistBox ? dest.box : null;
        // The typed port when there is one, otherwise the line's own number
        const port = portFixed.has(line) ? portFixed.get(line) : line;
        portsOn(dest.proc, box).add(port);
        holdProc(dest.proc);
        claimProc(dest.proc, lineCanvas(entry, line));
        markBlock(entry.screenId, dest.proc, box);
        claimedPorts.set(entry.screenId + '|' + line, { proc: dest.proc, box: box, port: port });
      });
    });

    // --- Pass 1b: a line whose PORT the user typed keeps that number even when
    // Processor #/Box # were left on Auto ---
    // The Assign Data Port dialog defaults both unit fields to Auto, so without this
    // the commonest assignment falls through to pass 2 and is silently renumbered —
    // the wall shows port 4 where the user asked for 9. Only the port is pinned here;
    // the unit still comes from the same proc/box walk pass 2 uses. Runs before pass 2
    // so auto lines route around the reserved port instead of stealing it.

    // First unit that still has room and has not already taken `port`, honouring a
    // half-specified destination (Processor # given, box left on Auto, or vice versa).
    // startProc is the screen's own processor #, where an Auto processor starts looking.
    function unitForFixedPort(port, pinProc, pinBox, canvasId, startProc) {
      const boxes = [];
      if(!usesDistBox) boxes.push(null);
      else if(pinBox !== null) boxes.push(pinBox);
      // Step by 2 when boxes pair off, so mains never land on B or D.
      else for(let b = 1; b <= boxesPerProc; b += (pairedBoxes ? 2 : 1)) boxes.push(b);

      const firstProc = pinProc !== null ? pinProc : (startProc || canvasStartProc(canvasId));
      const lastProc = pinProc !== null ? pinProc : 1000;
      for(let proc = firstProc; proc <= lastProc; proc++) {
        if(pinProc === null && (isOtherKindOfProc(proc) || isOtherCanvasProc(proc, canvasId))) continue;
        for(let i = 0; i < boxes.length; i++) {
          const used = portsOn(proc, boxes[i]);
          if(used.size < capacity && !used.has(port)) return { proc: proc, box: boxes[i] };
        }
      }
      // Everything the user pinned is full: the explicit assignment still wins and
      // overflows, the same rule pass 1 follows for a fully-specified destination.
      return { proc: firstProc, box: boxes[0] };
    }

    function fixTypedPorts(entry) {
      startScreen(entry.screenId);
      const portFixed = entry.info.portFixed || new Map();
      const partOf = entry.info.partOf || null;
      entry.info.lines.forEach(line => {
        if(!portFixed.has(line)) return;
        // A typed port in a later part of a split screen belongs on that part's own
        // processor, which pass 2 picks — it claims its port there
        if(partOf && (partOf.get(line) || 0) > 0) return;
        const key = entry.screenId + '|' + line;
        if(claimedPorts.has(key)) return;
        const port = portFixed.get(line);
        // An even port is a loop-back once ports pair off, and an even box is a
        // loop-back box — leave those to the cursor rather than patching a main onto
        // a backup slot. dataPortLoopbackBlocker() refuses them at assignment time.
        if(pairedPorts && port % 2 === 0) return;
        const dest = entry.info.explicit.get(line);
        const pinProc = (dest && dest.proc !== null) ? dest.proc : null;
        const pinBox = (usesDistBox && dest && dest.box !== null) ? dest.box : null;
        if(pairedBoxes && pinBox !== null && pinBox % 2 === 0) return;
        const canvasId = lineCanvas(entry, line);
        const slot = unitForFixedPort(port, pinProc, pinBox, canvasId, entry.info.procUnit);
        portsOn(slot.proc, slot.box).add(port);
        holdProc(slot.proc);
        claimProc(slot.proc, canvasId);
        claimedPorts.set(key, { proc: slot.proc, box: slot.box, port: port });
      });
    }

    // --- Pass 2: auto lines fill the remaining capacity, cursor running
    // continuously across the whole bucket, with one cursor for the screens with
    // redundancy and one for those without, per canvas when there are several ---
    let curProc = 1, curBox = usesDistBox ? 1 : null;
    const cursors = new Map();
    const cursorKey = canvasId => (canvasRule ? (canvasId || '-') : '') + '|' + redundant;
    function cursorAt(key, canvasId) {
      return cursors.get(key) || { proc: canvasStartProc(canvasId), box: usesDistBox ? 1 : null };
    }
    function advance() {
      if(usesDistBox) {
        // Step by 2 when boxes pair off, so mains never land on B or D.
        curBox += pairedBoxes ? 2 : 1;
        if(curBox > boxesPerProc) { curBox = 1; curProc++; }
      } else {
        curProc++;
      }
    }
    function nextUnitWithRoom(screenId, canvasId) {
      for(let guard = 0; guard < 100000; guard++) {
        if(isOtherKindOfProc(curProc) || isOtherCanvasProc(curProc, canvasId)) {
          curProc++;
          if(usesDistBox) curBox = 1;
          continue;
        }
        if(isOtherBlocksBox(screenId, curProc, curBox)) { advance(); continue; }
        if(portsOn(curProc, curBox).size < capacity) {
          return { proc: curProc, box: curBox };
        }
        advance();
      }
      return { proc: curProc, box: curBox };
    }

    function placeScreen(entry) {
      startScreen(entry.screenId);
      // A screen set to a processor # starts on it with a cursor of its own, leaving the
      // shared cursor where it was for the Auto screens
      const pinUnit = entry.info.procUnit || null;
      let activeKey = null;
      const lineMap = new Map();
      const partOf = entry.info.partOf || null;
      let lastPart = null;
      entry.info.lines.forEach(line => {
        // Every canvas has its own cursor, so a split screen's later part carries on
        // from wherever its canvas has got to
        const canvasId = lineCanvas(entry, line);
        const key = cursorKey(canvasId);
        if(key !== activeKey) {
          if(activeKey !== null && !pinUnit) cursors.set(activeKey, { proc: curProc, box: curBox });
          ({ proc: curProc, box: curBox } = pinUnit ? { proc: pinUnit, box: usesDistBox ? 1 : null } : cursorAt(key, canvasId));
          activeKey = key;
        }
        if(partOf && partOf.has(line)) {
          const part = partOf.get(line);
          if(lastPart !== null && part !== lastPart) {
            // This part's typed ports go on its canvas's processor, reserved before its auto
            // lines fill the unit so none of them takes a typed number first
            const unit = nextUnitWithRoom(entry.screenId, canvasId);
            entry.info.lines.forEach(partLine => {
              if(partOf.get(partLine) !== part || !entry.info.portFixed || !entry.info.portFixed.has(partLine)) return;
              const partKey = entry.screenId + '|' + partLine;
              if(claimedPorts.has(partKey)) return;
              const pin = entry.info.explicit.get(partLine);
              const pinProc = (pin && pin.proc !== null) ? pin.proc : unit.proc;
              const pinBox = usesDistBox ? ((pin && pin.box !== null) ? pin.box : unit.box) : null;
              const typedPort = entry.info.portFixed.get(partLine);
              portsOn(pinProc, pinBox).add(typedPort);
              holdProc(pinProc);
              claimProc(pinProc, canvasId);
              claimedPorts.set(partKey, { proc: pinProc, box: pinBox, port: typedPort });
            });
          }
          lastPart = part;
        }
        // A line that gave its port up to another line has none until it's given one
        if(entry.info.unassigned && entry.info.unassigned.has(line)) {
          lineMap.set(line, { procType: procType, groupKey: bucketKey, proc: null, box: null,
                              port: null, explicit: true, unassigned: true, backup: null });
          return;
        }
        const claimed = claimedPorts.get(entry.screenId + '|' + line);
        if(claimed) {
          lineMap.set(line, { procType: procType, groupKey: bucketKey, proc: claimed.proc, box: claimed.box,
                              port: claimed.port, explicit: true,
                              backup: backupDestinationFor(topology, redundant, claimed.box, claimed.port) });
          return;
        }
        const dest = entry.info.explicit.get(line);
        const slot = nextUnitWithRoom(entry.screenId, canvasId);
        const proc = (dest && dest.proc !== null) ? dest.proc : slot.proc;
        const box = usesDistBox ? ((dest && dest.box !== null) ? dest.box : slot.box) : null;
        const port = nextFreePortOn(proc, box);
        portsOn(proc, box).add(port);
        holdProc(proc);
        claimProc(proc, canvasId);
        markBlock(entry.screenId, proc, box);
        lineMap.set(line, { procType: procType, groupKey: bucketKey, proc: proc, box: box,
                            port: port, explicit: false,
                            backup: backupDestinationFor(topology, redundant, box, port) });
      });
      if(activeKey !== null && !pinUnit) cursors.set(activeKey, { proc: curProc, box: curBox });
      perScreen.set(entry.screenId, lineMap);
    }

    // Typed ports first, then auto lines, one canvas at a time. Screens set to a processor #
    // go before the Auto ones, so Auto lines fill around them rather than taking their room.
    canvasGroups.forEach(group => {
      const ordered = group.filter(entry => entry.info.procUnit).concat(group.filter(entry => !entry.info.procUnit));
      ordered.forEach(fixTypedPorts);
      ordered.forEach(placeScreen);
    });

    // --- Counts: highest unit index actually referenced ---
    // Using the max index rather than a sum is what makes two screens pinned to the
    // same processor/box share one physical unit instead of doubling it.
    // Highest index wins on both axes: a line pinned to "XD box 5" means five boxes
    // exist on that processor, not one. Box indices restart per processor, so the
    // rig total is the per-processor maximum summed over the processors in use.
    let procCount = 0;
    const maxBoxPerProc = new Map();
    const boxesPairOff = proc => procRedundant.get(proc) && topology.backupMode === 'paired_boxes';
    occupancy.forEach((usedSet, k) => {
      const used = usedSet.size;
      if(!used) return;
      const parts = k.split('|');
      const proc = parseInt(parts[0]) || 0;
      const box = parts[1] === '-' ? null : (parseInt(parts[1]) || 0);
      if(proc > procCount) procCount = proc;
      if(usesDistBox && box !== null) {
        // With paired boxes, mains sit on the odd indices (A,C = 1,3), so index 3 is the
        // SECOND main box. Counts must report that, not raw indices, or the explicit floor
        // downstream inflates.
        const ord = boxesPairOff(proc) ? Math.ceil(box / 2) : box;
        if(ord > (maxBoxPerProc.get(proc) || 0)) maxBoxPerProc.set(proc, ord);
      }
      const unitCapacity = Math.max(1, mainPortsPerUnit(topology, procRedundant.get(proc)));
      if(used > unitCapacity) {
        overflows.push({ procType: procType, proc: proc, box: box,
                         capacity: unitCapacity, assigned: used });
      }
    });
    let boxCount = 0, boxTotal = 0, singleBoxes = 0;
    maxBoxPerProc.forEach((maxBox, proc) => {
      boxCount += maxBox;
      boxTotal += maxBox * (boxesPairOff(proc) ? 2 : 1);
      if(!procRedundant.get(proc)) singleBoxes += maxBox;
    });

    groups.set(bucketKey, {
      procType: procType,
      procCount: procCount,
      boxCount: boxCount,
      boxTotal: boxTotal,
      singleBoxes: singleBoxes,
      procRedundant: procRedundant,
      procCanvas: procCanvas,
      distBoxName: usesDistBox ? topology.distBoxName : '',
      usesDistBox: usesDistBox,
      boxLabelStyle: topology.boxLabelStyle
    });
  });

  const runDest = new Map();
  headLines.forEach(entry => runDest.set(entry.runId, perScreen.get(entry.screenId).get(entry.line)));
  continued.forEach(entry => {
    const dest = runDest.get(entry.piece.run.id);
    if(!dest) return;
    if(!perScreen.has(entry.screenId)) perScreen.set(entry.screenId, new Map());
    perScreen.get(entry.screenId).set(entry.line, Object.assign({}, dest, { continued: true }));
  });

  return { perScreen: perScreen, groups: groups, conflicts: conflicts, overflows: overflows };
}

// A screen's drawn lines by line number: Map(line -> its piece here)
function drawnLineNumbers(screenId) {
  if(!drawnDataLines(screenId).length) return new Map();
  return screenDataLineDestinations(liveScreenData(screenId)).drawn;
}

// Which physical ports on one unit are free, and who holds the rest.
// Used before writing an assignment so the user is told "ports 1-6 are already
// used by Screen A, 7-10 are free" instead of silently overflowing the unit.
// excludeScreenId/excludeLines let a re-assignment ignore its own current lines.
function dataPortUnitAvailability(procType, proc, box, excludeScreenId, excludeLines) {
  const plan = buildDataPortPlan();
  const topology = resolveProcessorTopology(procType, dataPortBucketIsIndirect(procType) ? 'indirect' : 'direct');
  const usesDistBox = topology.usesDistBox;
  const redundant = isDataProcessorRedundant(plan, excludeScreenId, proc);
  const targetGroupKey = procType + '|' + (dataPortBucketIsIndirect(procType) ? 'indirect' : 'direct');
  // Free MAIN ports only — offering a loop-back port as available would let the
  // user patch a main onto a backup.
  const capacity = Math.max(1, mainPortsPerUnit(topology, redundant));
  const pairedPorts = redundant && topology.backupMode === 'paired_ports';

  const skip = new Set((excludeLines || []).map(l => String(l)));
  const holders = new Map(); // port -> screenId
  let used = 0;

  plan.perScreen.forEach((lineMap, screenId) => {
    lineMap.forEach((dest, line) => {
      if(dest.procType !== procType || dest.continued) return;
      // Only count lines in the same connection mode — a direct screen's ports are
      // on the processor, not on this box.
      if(dest.groupKey !== targetGroupKey) return;
      if(dest.proc !== proc) return;
      if(usesDistBox && dest.box !== box) return;
      if(screenId === excludeScreenId && skip.has(String(line))) return;
      used++;
      holders.set(dest.port, screenId);
    });
  });

  const freePorts = [];
  for(let i = 1; i <= capacity; i++) {
    const physical = pairedPorts ? (i * 2 - 1) : i;
    if(!holders.has(physical)) freePorts.push(physical);
  }

  return {
    capacity: capacity,
    used: used,
    freePorts: freePorts,
    holders: holders,
    unitLabel: usesDistBox
      ? ((topology.distBoxName || 'Box') + ' ' + formatUnitLabel(box, topology.boxLabelStyle))
      : ('Processor ' + proc)
  };
}

// Is a processor one of this screen's type set up for redundancy? One not in use yet would
// get the screen's own setting.
function isDataProcessorRedundant(plan, screenId, proc) {
  const data = liveScreenData(screenId) || screens[screenId].data;
  const group = plan.groups.get((data.processor || 'Brompton_SX40') + '|' + (data.mx40ConnectionMode === 'indirect' ? 'indirect' : 'direct'));
  return (group && group.procRedundant.has(proc)) ? group.procRedundant.get(proc)
    : dataRedundancyByScreen(dataPortScreenIds()).get(screenId);
}

// True when any screen using this processor type is in indirect mode — the same
// rule core/gear-data.js applies when grouping.
function dataPortBucketIsIndirect(procType) {
  return dataPortScreenIds().some(id => {
    const d = screens[id].data;
    return (d.processor || 'Brompton_SX40') === procType && d.mx40ConnectionMode === 'indirect';
  });
}

// Group a screen's panels by the unit (distribution box, or the processor when
// there is no box) their data line terminates on. Feeds the diagonal labels on
// the combined data canvas via drawSocaOverlay's labelFor hook.
// Returns { panelToUnit: Map(panelKey -> unitIdx), labels: Map(unitIdx -> string[]) },
// each label being the lines to stack: the processor model, then the box/index.
function buildDataUnitGroups(screenId, groups, sortedDataLines) {
  const panelToUnit = new Map();
  const labels = new Map();
  const indexByText = new Map();
  if(!groups || !sortedDataLines) return { panelToUnit, labels };

  sortedDataLines.forEach((ln, gi) => {
    const parts = dataLineDestinationParts(screenId, ln + 1);
    if(!parts || !parts.unit) return;
    let idx = indexByText.get(parts.unit);
    if(idx === undefined) {
      idx = indexByText.size;
      indexByText.set(parts.unit, idx);
      const code = parts.unitCode || parts.unit;
      labels.set(idx, parts.unitDetail ? [code, parts.unitDetail] : [code]);
    }
    (groups[gi] || []).forEach(pt => panelToUnit.set(pt.c + ',' + pt.r, idx));
  });

  return { panelToUnit, labels };
}

// Compact "1-6, 9" style summary of a port list.
function formatPortRanges(ports) {
  if(!ports || !ports.length) return 'none';
  const sorted = ports.slice().sort((a, b) => a - b);
  const out = [];
  let start = sorted[0], prev = sorted[0];
  for(let i = 1; i <= sorted.length; i++) {
    if(i < sorted.length && sorted[i] === prev + 1) { prev = sorted[i]; continue; }
    out.push(start === prev ? String(start) : (start + '-' + prev));
    if(i < sorted.length) { start = sorted[i]; prev = sorted[i]; }
  }
  return out.join(', ');
}

// Availability line shown under the Port # field, e.g.
// "XD 1: ports 1-6 used by Screen A. Free: 7-10."
function dataPortHintFor(screenId, topology, current, panelKeys) {
  if(!current || current.proc === null) return '';
  if(topology.usesDistBox && current.box === null) return '';
  try {
    const data = liveScreenData(screenId);
    const procType = (data && data.processor) || 'Brompton_SX40';
    // The selection's own lines are being re-assigned, so they do not count as
    // occupying the unit.
    const own = data ? [...dataLinesForPanels(data, panelKeys)] : [];
    const avail = dataPortUnitAvailability(procType, current.proc, current.box, screenId, own);
    const names = new Set();
    avail.holders.forEach(sid => { if(screens[sid]) names.add(screens[sid].name); });
    const who = names.size ? (' used by ' + [...names].join(', ')) : '';
    return avail.unitLabel + ': ' + avail.used + '/' + avail.capacity + ' ports' + who
         + '. Free: ' + formatPortRanges(avail.freePorts) + '.';
  } catch(err) {
    return '';
  }
}

// Turn the dialog's raw Processor/Box strings into numbers, accepting either a
// letter or a number exactly as the SOCA input does. Blank means "auto", so the
// blank check must come BEFORE parseSocaInput() — it returns null for both blank
// and invalid.
// Returns { proc, box } or { error } .
function resolveDataPortInput(result, topology) {
  let proc = null, box = null;
  if(result.procRaw !== '') {
    proc = parseSocaInput(result.procRaw);
    if(proc === null) return { error: 'Please enter a valid processor (1-99 or A-Z)' };
  }
  if(topology.usesDistBox && result.boxRaw !== '') {
    box = parseSocaInput(result.boxRaw);
    if(box === null) {
      return { error: 'Please enter a valid ' + (topology.distBoxName || 'box') + ' (1-99 or A-Z)' };
    }
  }
  return { proc: proc, box: box };
}

// Reject an assignment that would put a MAIN on a loop-back unit or port.
// Returns a message, or null when the target is a legitimate main slot.
function dataPortLoopbackBlocker(procType, topology, redundant, box, port) {
  if(!redundant) return null;
  const boxName = topology.distBoxName || 'Box';
  const style = topology.boxLabelStyle;

  if(topology.backupMode === 'paired_boxes' && box !== null && box % 2 === 0) {
    return boxName + ' ' + formatUnitLabel(box, style) + ' is the loop-back for '
      + boxName + ' ' + formatUnitLabel(box - 1, style)
      + '.\n\nWith redundancy on, mains go on ' + boxName + ' '
      + formatUnitLabel(1, style) + ' and ' + formatUnitLabel(3, style)
      + ' — their backups land on ' + formatUnitLabel(2, style) + ' and '
      + formatUnitLabel(4, style) + ' automatically.';
  }

  if(topology.backupMode === 'paired_ports' && port !== null && port % 2 === 0) {
    return 'Port ' + port + ' is the loop-back for port ' + (port - 1)
      + '.\n\nWith redundancy on, ports pair up (1-2, 3-4, 5-6...), so mains go on '
      + 'the odd port and the backup follows on the next one.';
  }

  return null;
}

// The data lines the given panels belong to, on one screen.
function dataLinesForPanels(data, panelKeys) {
  const out = new Set();
  const inp = resolveScreenDataInputs(data);
  if(!inp || typeof buildDataLineGroups !== 'function') return out;
  const built = buildDataLineGroups({
    pw: inp.pw, ph: inp.ph,
    panelsPerDataLine: inp.panelsPerDataLine,
    startDir: inp.startDir,
    deletedPanels: inp.deletedPanels,
    customDataLineAssignments: inp.customDataLines,
    split: data.split, drawn: inp.drawn,
    dataPaths: inp.dataPaths
  });
  const wanted = new Set(panelKeys || []);
  (built.sortedDataLines || []).forEach((ln, gi) => {
    const group = built.groups[gi] || [];
    if(group.some(pt => wanted.has(pt.c + ',' + pt.r))) out.add(ln + 1);
  });
  return out;
}

// Blocks only what the hardware genuinely forbids: a main on a loop-back box or
// port. Running out of ports on a unit is NOT blocked — an explicit assignment is
// authoritative and takes over, the same rule a manually assigned SOCA follows on
// the power side. Over-capacity is reported by buildDataPortPlan() as overflows[].
function dataPortAssignmentBlocker(screenId, panelKeys, topology, result) {
  if(result.proc === null) return null;
  if(topology.usesDistBox && result.box === null) return null;

  const data = liveScreenData(screenId);
  if(!data) return null;
  const procType = data.processor || 'Brompton_SX40';

  const redundant = isDataProcessorRedundant(cachedDataPortPlan(), screenId, result.proc);
  return dataPortLoopbackBlocker(procType, topology, redundant, result.box, result.port);
}

// ==================== ASSIGNING A PORT ====================
// What a line is assigned lives on its panels' destinations as { proc, box, port }.
// Changing one line never moves another: before anything is written, every line on the
// same processors — on every screen sharing them — is pinned where it is now. A port
// another line already holds is taken from it, and that line is left with no port
// (port 0): drawn grey and listed in red as "No port" until it is given one.

// The panel destination map a change writes to: the open screen's live global, any
// other screen's saved data
function dataDestMapFor(screenId) {
  if(screenId === currentScreenId) return customDataDestinations;
  const d = screens[screenId].data;
  if(!(d.customDataDestinations instanceof Map)) {
    d.customDataDestinations = new Map(Array.isArray(d.customDataDestinations) ? d.customDataDestinations : []);
  }
  return d.customDataDestinations;
}

// The custom-line map (which panels form a hand-made line) a change writes to
function dataLineMapFor(screenId) {
  if(screenId === currentScreenId) return customDataLineAssignments;
  const d = screens[screenId].data;
  if(!(d.customDataLineAssignments instanceof Map)) {
    d.customDataLineAssignments = new Map(Array.isArray(d.customDataLineAssignments) ? d.customDataLineAssignments : []);
  }
  return d.customDataLineAssignments;
}

// Where the assignment puts the lines: each dialog field left blank keeps what the
// first selected line has now. panelsByScreen = { screenId: [panelKey, ...] }.
// Returns { proc, box, port, groupKey, own } — own = Set of "screenId|line" being changed.
function resolveDataPortTarget(panelsByScreen, result) {
  const plan = cachedDataPortPlan();
  const own = new Set();
  Object.keys(panelsByScreen).forEach(sid => {
    const info = screenLineLabels(sid);
    panelsByScreen[sid].forEach(k => { const line = info.panelLine.get(k); if(line !== undefined) own.add(sid + '|' + line); });
  });
  // A line drawn through several screens holds its port on the one it starts on
  const runs = new Set(Object.keys(panelsByScreen).flatMap(sid => panelsByScreen[sid].map(k => dataRunAt(sid, k))).filter(Boolean).map(run => run.id));
  if(runs.size) getScreenIdsInOrder().forEach(sid => drawnLineNumbers(sid).forEach((piece, line) => {
    if(piece.head && runs.has(piece.run.id)) own.add(sid + '|' + line);
  }));
  const firstSid = Object.keys(panelsByScreen)[0];
  const firstLine = screenLineLabels(firstSid).panelLine.get(panelsByScreen[firstSid][0]);
  const base = ((plan.perScreen.get(firstSid) || new Map()).get(firstLine)) || {};
  const box = result.box !== null ? result.box : (base.box !== undefined ? base.box : null);
  let port = result.port !== null ? result.port : (base.port !== undefined ? base.port : null);
  // Moving to another processor with the port left blank takes that unit's first free port
  if(result.port === null && result.proc !== null && result.proc !== base.proc && base.procType) {
    const ownLines = [...own].filter(k => k.startsWith(firstSid + '|')).map(k => k.slice(firstSid.length + 1));
    const free = dataPortUnitAvailability(base.procType, result.proc, box, firstSid, ownLines).freePorts;
    if(free.length) port = free[0];
  }
  return {
    proc: result.proc !== null ? result.proc : (base.proc !== undefined ? base.proc : null),
    box: box,
    port: port,
    groupKey: base.groupKey || null,
    own: own
  };
}

// Lines other than the ones being changed that sit on the target's exact port
function dataPortHolders(target) {
  const holders = [];
  if(target.port === null || target.proc === null) return holders;
  cachedDataPortPlan().perScreen.forEach((lineMap, sid) => {
    lineMap.forEach((dest, line) => {
      if(dest.unassigned || dest.continued || dest.groupKey !== target.groupKey) return;
      if(target.own.has(sid + '|' + line)) return;
      if(dest.proc === target.proc && dest.box === target.box && dest.port === target.port) {
        holders.push({ screenId: sid, line: line });
      }
    });
  });
  return holders;
}

// Message to confirm when the assignment takes a port another line holds, or null
function dataPortTakeoverWarning(panelsByScreen, result) {
  if(result.portCleared) return null;
  try {
    const target = resolveDataPortTarget(panelsByScreen, result);
    const holders = dataPortHolders(target);
    if(!holders.length) return null;
    const who = holders.map(h => (screens[h.screenId] ? screens[h.screenId].name : h.screenId)
      + ' line ' + dataLineDisplayNumber(h.screenId, h.line)).join(', ');
    return 'Port ' + target.port + ' is already used by ' + who + '.\n\n'
      + 'Assign it here anyway? ' + (holders.length > 1 ? 'Those lines' : 'That line')
      + ' will be left with no port until you give ' + (holders.length > 1 ? 'them' : 'it') + ' another one.';
  } catch(err) {
    return null;
  }
}

// Write an Assign Data Port result. Pins every line on the same processors first so
// nothing else moves, takes the port from any line holding it, then puts the selected
// panels on the target. A selection that is exactly one existing line keeps that line;
// any other selection becomes a line of its own. Clearing the port returns the panels
// to automatic.
function applyDataPortAssignment(panelsByScreen, result) {
  const plan = cachedDataPortPlan();
  const screenIds = Object.keys(panelsByScreen);

  const refs = screenIds.flatMap(sid => panelsByScreen[sid].map(k => joinedPanelRef(sid, k)));
  const run = runOfExactly(dataRuns, refs);

  if(result.portCleared) {
    if(run) { setDataRunDestination(run.id, null); return; }
    leaveDataRuns(refs);
    screenIds.forEach(sid => {
      const destMap = dataDestMapFor(sid), lineMap = dataLineMapFor(sid);
      panelsByScreen[sid].forEach(k => { destMap.delete(k); lineMap.delete(k); });
    });
    return;
  }

  const target = resolveDataPortTarget(panelsByScreen, result);
  const holders = dataPortHolders(target);

  // Pin everything on the processors this touches where it is right now
  plan.perScreen.forEach((lineMap, sid) => {
    const panels = screenLineLabels(sid).linePanels;
    const destMap = dataDestMapFor(sid);
    const drawn = drawnLineNumbers(sid);
    lineMap.forEach((dest, line) => {
      if(dest.unassigned || dest.continued || !dest.port || dest.groupKey !== target.groupKey) return;
      if(drawn.has(line)) {
        const held = drawn.get(line).run;
        if(!held.dest || !held.dest.port) setDataRunDestination(held.id, { proc: dest.proc, box: dest.box, port: dest.port });
        return;
      }
      (panels.get(line) || []).forEach(k => {
        const cur = destMap.get(k);
        if(cur && typeof cur.port === 'number') return;
        destMap.set(k, { proc: dest.proc, box: dest.box, port: dest.port });
      });
    });
  });

  // The lines losing their port keep their unit, with no port
  holders.forEach(h => {
    const destMap = dataDestMapFor(h.screenId);
    const dest = plan.perScreen.get(h.screenId).get(h.line);
    const piece = drawnLineNumbers(h.screenId).get(h.line);
    if(piece) { setDataRunDestination(piece.run.id, { proc: dest.proc, box: dest.box, port: 0 }); return; }
    (screenLineLabels(h.screenId).linePanels.get(h.line) || []).forEach(k => {
      destMap.set(k, { proc: dest.proc, box: dest.box, port: 0 });
    });
  });

  // Panels on several screens, or a line already drawn, are one line with one port
  const runTarget = (target.proc === null || target.port === null)
    ? { proc: result.proc, box: result.box, port: null } : { proc: target.proc, box: target.box, port: target.port };
  if(run) { setDataRunDestination(run.id, runTarget); return; }
  if(screenIds.length > 1) {
    const path = getScreenIdsInOrder().filter(sid => panelsByScreen[sid]).flatMap(sid => {
      const cells = panelsByScreen[sid].map(k => { const [c, r] = k.split(',').map(Number); return { c, r }; });
      return orderDataLineFlow(cells, liveScreenData(sid).dataStartDir || 'top').map(p => joinedPanelRef(sid, p.c + ',' + p.r));
    });
    startDataRun(path, runTarget);
    return;
  }
  leaveDataRuns(refs);

  screenIds.forEach(sid => {
    const info = screenLineLabels(sid);
    const keys = panelsByScreen[sid];
    const destMap = dataDestMapFor(sid);
    const customLines = dataLineMapFor(sid);

    // A selection that isn't exactly one existing line becomes a line of its own, under
    // an id no other line on the screen uses
    const lines = new Set(keys.map(k => info.panelLine.get(k)));
    const onlyLine = lines.size === 1 ? [...lines][0] : undefined;
    const wholeLine = onlyLine !== undefined && (info.linePanels.get(onlyLine) || []).length === keys.length;
    if(!wholeLine) {
      let id = info.labels.size;
      customLines.forEach(v => { if(typeof v === 'number' && v > id) id = v; });
      keys.forEach(k => customLines.set(k, id + 1));
    }

    keys.forEach(k => {
      // Always a fresh object — undo keeps only a shallow Map copy
      if(target.proc === null || target.port === null) destMap.set(k, { proc: result.proc, box: result.box });
      else destMap.set(k, { proc: target.proc, box: target.box, port: target.port });
    });
  });

  // Each canvas feeds its own processor: a screen given a processor another canvas feeds
  // moves to that canvas, and one no canvas feeds yet gets a new canvas
  const sid = screenIds[0];
  if(result.proc === null || screens[sid].data.split || drawnLineNumbers(sid).size) return;
  const group = plan.groups.get(target.groupKey);
  if(!group) return;
  const fromCanvas = screenCanvasId(sid);
  let toCanvas = group.procCanvas.get(result.proc);
  if(toCanvas === fromCanvas) return;
  if(!toCanvas) {
    toCanvas = createSplitCanvas(fromCanvas || currentCanvasId);
    delete canvases[toCanvas].data.splitMade;
    renderCanvasTabs();
  }
  moveScreenToCanvas(sid, toCanvas, panelsByScreen[sid]);
}

// A processor is one canvas: each screen whose lines all land on one processor goes on that
// processor's canvas. A processor keeps a canvas its screens are on that no lower processor has
// (one only its own screens are on first); otherwise it gets a new canvas. Screens split over
// canvases, with lines drawn through them, or on no canvas stay where they are.
// Returns whether a screen moved.
function moveScreensToProcessorCanvases() {
  invalidateDataPortPlan();
  const plan = cachedDataPortPlan();
  const byGroup = new Map(); // groupKey -> Map(proc -> [screenIds])
  plan.perScreen.forEach((lineMap, sid) => {
    if(!screens[sid] || screens[sid].data.split || drawnLineNumbers(sid).size || !screenCanvasId(sid)) return;
    const dests = [...lineMap.values()].filter(dest => dest.proc);
    const procs = new Set(dests.map(dest => dest.proc));
    if(procs.size !== 1) return;
    if(!byGroup.has(dests[0].groupKey)) byGroup.set(dests[0].groupKey, new Map());
    const byProc = byGroup.get(dests[0].groupKey);
    const proc = [...procs][0];
    if(!byProc.has(proc)) byProc.set(proc, []);
    byProc.get(proc).push(sid);
  });
  let moved = false;
  byGroup.forEach(byProc => {
    const procsOn = new Map(); // canvasId -> Set of procs with screens on it
    byProc.forEach((ids, proc) => ids.forEach(sid => {
      const cid = screenCanvasId(sid);
      if(!procsOn.has(cid)) procsOn.set(cid, new Set());
      procsOn.get(cid).add(proc);
    }));
    const owned = new Set();
    [...byProc.keys()].sort((a, b) => a - b).forEach(proc => {
      const ids = byProc.get(proc);
      const free = getCanvasIdsInOrder().filter(cid => !owned.has(cid) && ids.some(sid => screenCanvasId(sid) === cid));
      let toCanvas = free.find(cid => procsOn.get(cid).size === 1) || free[0];
      if(!toCanvas) {
        toCanvas = createSplitCanvas(screenCanvasId(ids[0]));
        delete canvases[toCanvas].data.splitMade;
      }
      owned.add(toCanvas);
      ids.forEach(sid => {
        if(screenCanvasId(sid) === toCanvas) return;
        moveScreenToCanvas(sid, toCanvas, [...dataDestMapFor(sid).keys()]);
        moved = true;
      });
    });
  });
  if(moved) {
    renderCanvasTabs();
    invalidateDataPortPlan();
  }
  return moved;
}

// The canvas tabs were dragged into a new order. Processors are numbered by canvas, so the
// processor numbers pinned on panels and drawn lines are renumbered to stay with their
// canvas. before = the plan worked out with the old order.
function renumberProcessorsByCanvas(before) {
  const order = getCanvasIdsInOrder();
  const maps = new Map(); // groupKey -> Map(old proc -> new proc)
  before.groups.forEach((group, groupKey) => {
    const map = new Map();
    let next = 1;
    order.forEach(cid => {
      [...group.procCanvas.keys()].filter(proc => group.procCanvas.get(proc) === cid)
        .sort((a, b) => a - b).forEach(proc => map.set(proc, next++));
    });
    for(let proc = 1; proc <= group.procCount; proc++) if(!map.has(proc)) map.set(proc, next++);
    maps.set(groupKey, map);
  });
  // Always a fresh object — undo keeps only a shallow Map copy
  const renumber = (dest, map) => (map && dest && map.has(dest.proc))
    ? Object.assign({}, dest, { proc: map.get(dest.proc) }) : dest;
  before.perScreen.forEach((lineMap, sid) => {
    const first = [...lineMap.values()][0];
    if(!first || !screens[sid]) return;
    const destMap = dataDestMapFor(sid);
    destMap.forEach((dest, k) => destMap.set(k, renumber(dest, maps.get(first.groupKey))));
    drawnLineNumbers(sid).forEach((piece, line) => {
      if(piece.head && piece.run.dest && lineMap.has(line)) {
        setDataRunDestination(piece.run.id, renumber(piece.run.dest, maps.get(lineMap.get(line).groupKey)));
      }
    });
  });
}

// Explicit floors per processor TYPE, summed across its connection modes. Direct
// and indirect screens are separate signal paths, so their units add rather than
// overlap.
function dataPortGroupTotals(plan, procType) {
  let procCount = 0, boxCount = 0, boxTotal = 0, singleBoxes = 0, distBoxName = '';
  plan.groups.forEach(g => {
    if(g.procType !== procType) return;
    procCount += g.procCount;
    boxCount += g.boxCount;
    boxTotal += g.boxTotal;
    singleBoxes += g.singleBoxes;
    if(!distBoxName && g.distBoxName) distBoxName = g.distBoxName;
  });
  return { procCount, boxCount, boxTotal, singleBoxes, distBoxName };
}

// Map of a screen's true data line numbers to the number each line is labelled with:
// its place along the data path, 1..n per screen — never the port, which restarts on
// every box and processor (the PORT column and unit labels show that). Lines are
// numbered in the order the walk reaches them, so a custom line takes the number of
// where it sits on the wall, and a split screen counts on across its parts. Cached with
// the plan, since the gear list asks per cable.
function dataPortLineDisplayMap(screenId) {
  return screenLineLabels(screenId).labels;
}

// Line numbers for a block with lines drawn through its screens: they count 1..n across the
// whole block, a drawn line having one number on every screen it is on.
// Map<screenId, Map(line -> number)>, or null when the block has no drawn lines.
function blockLineLabels(block) {
  const plan = cachedDataPortPlan();
  if(!plan.blockLabels) plan.blockLabels = new Map();
  if(plan.blockLabels.has(block.id)) return plan.blockLabels.get(block.id);
  const ids = dataPortScreenIds().filter(id => block.selected.has(id));
  let out = null;
  if(ids.some(id => drawnDataLines(id).length)) {
    out = new Map(ids.map(id => [id, new Map()]));
    const runNumber = new Map();
    let number = 0;
    const each = fn => ids.forEach(id => { const drawn = drawnLineNumbers(id); screenLineBase(id).lineOrder.forEach(line => fn(id, line, drawn.get(line))); });
    each((id, line, piece) => {
      if(piece && !piece.head) return;
      out.get(id).set(line, ++number);
      if(piece) runNumber.set(piece.run.id, number);
    });
    // A line that starts in another block keeps going without a number of its own here
    each((id, line, piece) => { if(piece && !piece.head) out.get(id).set(line, runNumber.get(piece.run.id) || line); });
  }
  plan.blockLabels.set(block.id, out);
  return out;
}

// A screen's line labels (line -> number shown), which line each panel is on
// ("c,r" -> line) and each line's panels in flow order (line -> ["c,r", ...]), worked
// out once per plan
function screenLineLabels(screenId) {
  const base = screenLineBase(screenId);
  const block = activeDataRuns().length ? combinedBlockOf(screenId) : null;
  const labels = block ? blockLineLabels(block) : null;
  return (labels && labels.has(screenId)) ? Object.assign({}, base, { labels: labels.get(screenId) }) : base;
}

function screenLineBase(screenId) {
  const empty = { labels: new Map(), panelLine: new Map(), linePanels: new Map(), lineOrder: [] };
  try {
    const plan = cachedDataPortPlan();
    if(!plan.lineLabels) plan.lineLabels = new Map();
    if(plan.lineLabels.has(screenId)) return plan.lineLabels.get(screenId);
    const out = { labels: new Map(), panelLine: new Map(), linePanels: new Map(), lineOrder: [] };
    const screen = screens[screenId];
    const data = (screen && (liveScreenData(screenId) || screen.data)) || null;
    const inp = data ? resolveScreenDataInputs(data) : null;
    if(inp && typeof buildDataLineGroups === 'function') {
      const built = buildDataLineGroups({
        pw: inp.pw, ph: inp.ph,
        panelsPerDataLine: inp.panelsPerDataLine,
        startDir: inp.startDir,
        deletedPanels: inp.deletedPanels,
        customDataLineAssignments: inp.customDataLines,
        split: data.split, drawn: inp.drawn,
        dataPaths: inp.dataPaths
      });
      // A drawn screen's hand-drawn lines run in the order they were drawn and, in Manual,
      // are named by the number picked for them (layouts/free-data.js)
      const manual = (isFreeScreen(data) && data.freeDataMode === 'manual') || !!inp.dataPaths;
      if(isFreeScreen(data)) applyFreeDataPaths(built, freeActivePaths(data));
      (built.lineOrder || []).forEach((ln, i) => { out.labels.set(ln + 1, manual ? ln + 1 : i + 1); out.lineOrder.push(ln + 1); });
      (built.panelToDataLine || new Map()).forEach((ln, key) => out.panelLine.set(key, ln + 1));
      (built.sortedDataLines || []).forEach((ln, gi) => {
        out.linePanels.set(ln + 1, (built.groups[gi] || []).map(pt => pt.c + ',' + pt.r));
      });
    }
    plan.lineLabels.set(screenId, out);
    return out;
  } catch(err) {
    return empty; // fall back to the raw line numbers
  }
}

// The data line a panel starts — its first panel in flow order, or its last when the
// screen's data is flipped — with everything needed to re-assign the whole line:
// { line, label, panels, current: { proc, box, port } }. Null for any other panel.
function dataLineStartingAt(screenId, key) {
  if(dataRunAt(screenId, key)) return null; // drawn through several screens: changed in Combined
  const info = screenLineLabels(screenId);
  const line = info.panelLine.get(key);
  if(line === undefined) return null;
  const panels = info.linePanels.get(line) || [];
  if(!panels.length) return null;
  // The open screen's flip lives in the live toggle; other screens use their saved one
  const data = screens[screenId] && screens[screenId].data;
  const flipped = (screenId === currentScreenId && typeof dataFlipEnabled !== 'undefined')
    ? dataFlipEnabled : !!(data && data.dataFlip);
  const startKey = flipped ? panels[panels.length - 1] : panels[0];
  if(startKey !== key) return null;
  const lineMap = cachedDataPortPlan().perScreen.get(screenId);
  const dest = lineMap && lineMap.get(line);
  return {
    line: line,
    label: info.labels.has(line) ? info.labels.get(line) : line,
    panels: panels,
    current: { proc: dest ? dest.proc : null, box: dest ? dest.box : null, port: dest ? dest.port : null }
  };
}

// A screen's lines mapped to the port each lands on. Data lines are coloured by port, so
// a port reads the same colour on every screen and unit, whatever the line is numbered.
function dataPortLinePortMap(screenId) {
  const out = new Map();
  try {
    const lineMap = cachedDataPortPlan().perScreen.get(screenId);
    if(lineMap) lineMap.forEach((dest, line) => { if(dest && dest.port) out.set(line, dest.port); });
  } catch(err) { /* no plan: callers fall back to the line number */ }
  return out;
}

// A screen's lines left with no port (another line took it)
function dataPortUnassignedLines(screenId) {
  const out = new Set();
  try {
    const lineMap = cachedDataPortPlan().perScreen.get(screenId);
    if(lineMap) lineMap.forEach((dest, line) => { if(dest && dest.unassigned) out.add(line); });
  } catch(err) { /* no plan: nothing is unassigned */ }
  return out;
}

// True when the line a panel ("c,r" on the whole screen) is on has no port
function dataLineHasNoPortAtPanel(screenId, key) {
  const line = screenLineLabels(screenId).panelLine.get(key);
  return line !== undefined && dataPortUnassignedLines(screenId).has(line);
}

// The port of the line a panel ("c,r" on the whole screen) is on, or null
function dataLinePortAtPanel(screenId, key) {
  const line = screenLineLabels(screenId).panelLine.get(key);
  if(line === undefined) return null;
  const port = dataPortLinePortMap(screenId).get(line);
  return port !== undefined ? port : null;
}

// The label of the line a panel ("c,r" on the whole screen) is on, or null
function dataLineLabelAtPanel(screenId, key) {
  const info = screenLineLabels(screenId);
  const line = info.panelLine.get(key);
  return line !== undefined && info.labels.has(line) ? info.labels.get(line) : null;
}

// The number a line is labelled with anywhere in the app: its place along the screen's
// data path (see dataPortLineDisplayMap), falling back to its raw line number. The data
// layout, cable diagram and gear list all name a line through this, so a line is called
// the same thing in all three.
function dataLineDisplayNumber(screenId, line) {
  const map = dataPortLineDisplayMap(screenId);
  return map.has(line) ? map.get(line) : line;
}

// Cached plan, rebuilt whenever a calculate() cycle invalidates it. buildDataPortPlan()
// walks every screen's serpentine, so the per-line lookups below must not each
// trigger a fresh build.
let _dataPortPlanCache = null;
function invalidateDataPortPlan() { _dataPortPlanCache = null; }
function cachedDataPortPlan() {
  if(!_dataPortPlanCache) _dataPortPlanCache = buildDataPortPlan();
  return _dataPortPlanCache;
}

// Destination split into its parts for tabular display:
// { unit: 'XD1' | 'P2', port: 3 }, or null when unresolved.
// unitCode/unitDetail carry the same text pre-split for the two-line canvas label:
// the processor (model and number, kept together) on top, the box underneath.
function dataLineDestinationParts(screenId, line) {
  try {
    const plan = cachedDataPortPlan();
    const lineMap = plan.perScreen.get(screenId);
    if(!lineMap) return null;
    const dest = lineMap.get(line);
    if(!dest) return null;
    // Lost its port to another line: the tables show it in red as "No port"
    if(dest.unassigned) return { unassigned: true, unit: '', port: null, backupUnit: '', backupPort: null };
    const group = plan.groups.get(dest.groupKey);
    // The processor's model code identifies the unit on the drawing; the index is
    // only meaningful — and only shown — when more than one of that model is in the
    // rig. Totals come from dataPortGroupTotals() so a processor split across direct
    // and indirect screens still counts as one type.
    const code = shortProcessorCode(dest.procType);
    const totalProcs = dataPortGroupTotals(plan, dest.procType).procCount;
    const procIdx = totalProcs > 1 ? String(dest.proc) : '';
    const procTag = procIdx ? (code + ' ' + procIdx) : code;

    if(group && group.usesDistBox && dest.box !== null) {
      const boxCode = shortDistBoxCode(group.distBoxName);
      const boxTag = boxCode + ' ' + formatUnitLabel(dest.box, group.boxLabelStyle);
      // boxLabel / backupBoxLabel: the box alone ("A", or "2" on numbered boxes), for the port labels
      const main = { unit: procTag + ' ' + boxTag, port: dest.port,
                     unitCode: procTag, unitDetail: boxTag, boxLabel: formatUnitLabel(dest.box, group.boxLabelStyle) };
      if(dest.backup) {
        const backupBoxTag = boxCode + ' ' + formatUnitLabel(dest.backup.box, group.boxLabelStyle);
        main.backupUnit = procTag + ' ' + backupBoxTag;
        main.backupDetail = backupBoxTag;
        main.backupPort = dest.backup.port;
        main.backupBoxLabel = formatUnitLabel(dest.backup.box, group.boxLabelStyle);
      }
      return main;
    }
    const res = { unit: procTag, port: dest.port, unitCode: procTag, unitDetail: '' };
    if(dest.backup) { res.backupUnit = procTag; res.backupDetail = ''; res.backupPort = dest.backup.port; }
    return res;
  } catch(err) {
    return null;
  }
}

// What a line's two ends are labelled with on the data layouts and the canvas: the port each plugs
// into. Through a distribution box it is the box and port, the backup's too ("A-1" and "B-1" on an
// SX40, "2-3" and "2-4" on numbered boxes); straight from the processor it is the port, the
// backup's with a B ("1" and "2B"). A line with no port shows a dash.
function dataPortLabels(screenId, line) {
  const dest = dataLineDestinationParts(screenId, line);
  if(dest && dest.port && dest.boxLabel) {
    const main = dest.boxLabel + '-' + dest.port;
    return { main: main, backup: dest.backupPort ? dest.backupBoxLabel + '-' + dest.backupPort : main + 'B' };
  }
  const main = (dest && dest.port) || '–';
  return { main: String(main), backup: ((dest && dest.backupPort) || main) + 'B' };
}

// The same, for the line a panel ("c,r" on the whole screen) is on
function dataPortLabelsAtPanel(screenId, key) {
  return dataPortLabels(screenId, screenLineLabels(screenId).panelLine.get(key));
}

// Where a screen's data lines land, for its row in the Combined Per Screen list: each
// processor with the distribution boxes its lines (backups too) reach on it, e.g.
// "SX40 1 · XD A, B" or "SX40 1 · XD C, D / SX40 2 · XD A". Empty when nothing lands.
function dataPortScreenUnitsText(screenId) {
  const plan = cachedDataPortPlan();
  const lineMap = plan.perScreen.get(screenId);
  if(!lineMap) return '';
  const units = new Map();
  lineMap.forEach(dest => {
    if(!dest || dest.unassigned || dest.proc === null) return;
    const k = dest.procType + '|' + dest.proc;
    if(!units.has(k)) units.set(k, { procType: dest.procType, proc: dest.proc, group: plan.groups.get(dest.groupKey), boxes: [] });
    const unit = units.get(k);
    [dest.box, dest.backup ? dest.backup.box : null].forEach(box => {
      if(box !== null && box !== undefined && !unit.boxes.includes(box)) unit.boxes.push(box);
    });
  });
  return [...units.values()].sort((a, b) => a.proc - b.proc).map(unit => {
    const tag = shortProcessorCode(unit.procType) + ' ' + unit.proc;
    if(!unit.boxes.length || !unit.group || !unit.group.usesDistBox) return tag;
    const boxes = unit.boxes.sort((a, b) => a - b).map(box => formatUnitLabel(box, unit.group.boxLabelStyle)).join(', ');
    return tag + ' · ' + shortDistBoxCode(unit.group.distBoxName) + ' ' + boxes;
  }).join(' / ');
}

// Short model code for a processor type: the brand and any trailing words dropped,
// so "Brompton SX40" reads as SX40 and "NovaStar MX40 Pro" as MX40. The processor-side
// counterpart of shortDistBoxCode().
function shortProcessorCode(procType) {
  const all = (typeof getAllProcessors === 'function') ? getAllProcessors() : {};
  const pr = all[procType] || {};
  let name = pr.name || String(procType).replace(/_/g, ' ');
  const brand = pr.brand || String(procType).split('_')[0];
  if(brand && name.startsWith(brand + ' ')) name = name.substring(brand.length + 1);
  return name.split(/\s+/)[0] || String(procType);
}

// Column-friendly code for a box name: the leading letters only, so
// "CVT-10 Pro" reads as CVT and "XD" stays XD.
function shortDistBoxCode(name) {
  if(!name) return 'B';
  const letters = String(name).match(/^[A-Za-z]+/);
  return letters ? letters[0].toUpperCase() : 'B';
}

// Every physical unit the project's data lines actually land on, plus which screens
// reach each one. Pure derivation over the cached port plan — nothing is persisted.
//
// Numbering is already global per processor bucket (see buildDataPortPlan), so two
// screens pinned to processor 1 / box 1 resolve to ONE unit here, not two.
//
//   unitId = groupKey + '|' + proc + '|' + (box ?? '-')
//
// Box indices restart per processor, so a box's identity needs its processor too;
// procUnitId links a box back to the processor that feeds it.
function projectDataUnits() {
  const result = { procs: [], boxes: [], byScreen: new Map() };
  let plan;
  try { plan = cachedDataPortPlan(); } catch(err) { return result; }
  if(!plan || !plan.perScreen) return result;

  const procSeen = new Map();
  const boxSeen = new Map();

  plan.perScreen.forEach((lineMap, screenId) => {
    let reach = result.byScreen.get(screenId);
    if(!reach) {
      reach = { procUnitIds: new Set(), boxUnitIds: new Set() };
      result.byScreen.set(screenId, reach);
    }

    const drawn = drawnLineNumbers(screenId);
    lineMap.forEach((dest, line) => {
      if(dest.unassigned) return; // no port, so no unit
      const piece = drawn.get(line);
      const ends = piece ? drawnPieceEnds(piece, piece.panels) : { main: true, backup: true };
      if(!ends.main && !(ends.backup && dest.backup)) return; // no cable to a unit from this screen
      const group = plan.groups.get(dest.groupKey);
      if(!group) return;

      // Same tag dataLineDestinationParts() prints, so the cable diagram names a unit
      // exactly as the data layout and the Mains/Backups tables do: the model, with an
      // index only once more than one of that model is in the rig.
      const code = shortProcessorCode(dest.procType);
      const totalProcs = dataPortGroupTotals(plan, dest.procType).procCount;
      const procTag = totalProcs > 1 ? (code + ' ' + dest.proc) : code;

      const procUnitId = dest.groupKey + '|' + dest.proc + '|-';
      if(!procSeen.has(procUnitId)) {
        const entry = { unitId: procUnitId, groupKey: dest.groupKey, procType: dest.procType,
                        proc: dest.proc, label: procTag };
        procSeen.set(procUnitId, entry);
        result.procs.push(entry);
      }
      reach.procUnitIds.add(procUnitId);

      // Backups land on their own box on a paired_boxes processor, so count them too
      const boxes = [];
      if(group.usesDistBox && dest.box !== null && dest.box !== undefined && ends.main) boxes.push(dest.box);
      if(group.usesDistBox && dest.backup && dest.backup.box !== null && dest.backup.box !== undefined) {
        boxes.push(dest.backup.box);
      }
      boxes.forEach(box => {
        const boxUnitId = dest.groupKey + '|' + dest.proc + '|' + box;
        if(!boxSeen.has(boxUnitId)) {
          const entry = { unitId: boxUnitId, groupKey: dest.groupKey, procType: dest.procType,
                          proc: dest.proc, box: box, procUnitId: procUnitId,
                          label: shortDistBoxCode(group.distBoxName) + ' ' + formatUnitLabel(box, group.boxLabelStyle),
                          // Box indices restart on every processor, so "XD A" alone is
                          // ambiguous once a rig has more than one processor.
                          qualifiedLabel: procTag + ' ' + shortDistBoxCode(group.distBoxName) + ' ' + formatUnitLabel(box, group.boxLabelStyle),
                          // Same thing split for a two-line box label, so the combined
                          // lane can show both without overflowing a narrow box.
                          labelLines: [procTag, shortDistBoxCode(group.distBoxName) + ' ' + formatUnitLabel(box, group.boxLabelStyle)] };
          boxSeen.set(boxUnitId, entry);
          result.boxes.push(entry);
        }
        reach.boxUnitIds.add(boxUnitId);
      });
    });
  });

  // Stable draw order: by processor number, then box ordinal
  result.procs.sort((a, b) => a.proc - b.proc);
  result.boxes.sort((a, b) => (a.proc - b.proc) || (a.box - b.box));
  return result;
}