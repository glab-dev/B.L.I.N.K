// ==================== JOINED RUNS ====================
// Circuits and data lines that run through several screens, made by hand in the Combined view.
//
//   circuitRuns = [{ id, panels: ["screen_1:c,r", ...], soca, circuit }]
//   dataRuns    = [{ id, panels: ["screen_1:c,r", ...] in cable order, dest }]
//
// A panel is in one run of each kind at most. soca / circuit are 1-based and null unless
// typed. dest is the assigned { proc, box, port }, or null for automatic; port 0 means the
// line lost its port to another, as on a panel's own destination (layouts/data-ports.js).
// Saved with the Combined view (nav/combined.js), so Undo covers them.
//
// Once a project has a joined circuit, one plan numbers the power of the whole show
// (joinedPowerPlan): block by block, SOCAs filling up across the block's screens and each
// block starting on a fresh one, then the screens in no block. It reaches the rest of the
// app as each screen's circuit and SOCA numbers (joinedPowerMaps), in the same form as
// numbers typed with Assign Circuit #. With no joined circuits nothing here applies.
//
// A data run is drawn panel by panel. Each screen on it has its own piece of the line
// (drawnDataLines), which the data walks add to the screen's automatic lines. The line takes
// one port, belongs to the screen it starts on and is counted there.
// Depends on: resolveScreenPowerInputs, computeSocaSpans, resolveGroupBalancedCircuits
// (core/phase-balance.js), liveScreenData (layouts/data-ports.js), combinedPlacements.

let circuitRuns = [];
let dataRuns = [];

// The shortest cable used between screens. Cables go round the structure behind the screens, so the
// gap on the layout says little about the run. 'gap' sizes them from the gap alone.
const LINK_CABLE_STARTS = ['gap', '5', '10', '25', '50'];
let linkCableStart = '25';
let _joinedPowerPlanCache; // undefined = not worked out yet, null = no joined circuits

let _drawnDataLinesCache = null; // Map<screenId, pieces> for every screen a data run touches

function invalidateJoinedRuns() {
  _joinedPowerPlanCache = undefined;
  _drawnDataLinesCache = null;
}

// ---- Editing ----

function joinedPanelRef(screenId, key) { return screenId + ':' + key; }

function joinedPanelRefs(screenId, keys) { return [...keys].map(key => joinedPanelRef(screenId, key)); }

function splitJoinedPanelRef(ref) {
  const i = ref.indexOf(':');
  return { screenId: ref.slice(0, i), key: ref.slice(i + 1) };
}

function circuitRunAt(screenId, key) {
  const ref = joinedPanelRef(screenId, key);
  return circuitRuns.find(run => run.panels.includes(ref)) || null;
}

function dataRunAt(screenId, key) {
  const ref = joinedPanelRef(screenId, key);
  return activeDataRuns().find(run => run.panels.includes(ref)) || null;
}

// The drawn data lines in use: those drawn from a screen set to Manual on the Combined data layout
// (data.combinedDataManual). On Automatic they are kept, unused, for when it goes back to Manual.
function isCombinedDataManual(screenId) {
  return !!(screens[screenId] && screens[screenId].data.combinedDataManual);
}
function activeDataRuns() {
  return dataRuns.filter(run => run.panels.length && isCombinedDataManual(splitJoinedPanelRef(run.panels[0]).screenId));
}

function screenHasJoinedRuns(screenId) {
  return circuitRuns.concat(dataRuns).some(run => run.panels.some(ref => splitJoinedPanelRef(ref).screenId === screenId));
}

// The run made of exactly these panels, or undefined
function runOfExactly(runs, refs) {
  return runs.find(run => run.panels.length === refs.length && refs.every(ref => run.panels.includes(ref)));
}

function nextRunId(runs) {
  return 'run_' + (runs.reduce((max, run) => Math.max(max, parseInt(run.id.split('_')[1])), 0) + 1);
}

function runsWithout(runs, refs) {
  const gone = new Set(refs);
  return runs.map(run => Object.assign({}, run, { panels: run.panels.filter(ref => !gone.has(ref)) }))
    .filter(run => run.panels.length);
}

// Take panels out of their runs; a run left with no panels goes
function leaveCircuitRuns(refs) {
  circuitRuns = runsWithout(circuitRuns, refs);
  invalidateJoinedRuns();
}

function leaveDataRuns(refs) {
  dataRuns = runsWithout(dataRuns, refs);
  invalidateJoinedRuns();
}

// A screen that is deleted, reset or changes panel takes its panels out of every run
function removeScreenFromJoinedRuns(screenId) {
  const refs = circuitRuns.concat(dataRuns).flatMap(run => run.panels).filter(ref => splitJoinedPanelRef(ref).screenId === screenId);
  leaveCircuitRuns(refs);
  leaveDataRuns(refs);
}

// Follow panels whose rows moved because half rows came or went (see rebaseCB5RowKeys)
function rebaseJoinedRuns(screenId, from, to) {
  const rebase = runs => runs.map(run => Object.assign({}, run, {
    panels: run.panels.flatMap(ref => {
      const p = splitJoinedPanelRef(ref);
      if(p.screenId !== screenId) return [ref];
      return [...rebaseCB5RowKeys(new Set([p.key]), from, to)].map(key => joinedPanelRef(screenId, key));
    })
  })).filter(run => run.panels.length);
  circuitRuns = rebase(circuitRuns);
  dataRuns = rebase(dataRuns);
  invalidateJoinedRuns();
}

// Put panels on one circuit, taking them off whatever they were on. A selection that is
// already exactly one joined circuit keeps its place in the list.
function joinCircuit(refs, soca, circuit) {
  const same = runOfExactly(circuitRuns, refs);
  if(same) {
    circuitRuns = circuitRuns.map(run => run === same ? Object.assign({}, run, { soca, circuit }) : run);
  } else {
    leaveCircuitRuns(refs);
    circuitRuns = circuitRuns.concat({ id: nextRunId(circuitRuns), panels: refs.slice(), soca, circuit });
  }
  invalidateJoinedRuns();
}

// Why these panels can't share a circuit, or null. Each panel takes its share of what its own
// screen fits on a circuit, so screens with different panels or breakers add up properly.
function joinCircuitBlocker(refs) {
  const byScreen = new Map();
  refs.forEach(ref => {
    const p = splitJoinedPanelRef(ref);
    if(!byScreen.has(p.screenId)) byScreen.set(p.screenId, 0);
    byScreen.set(p.screenId, byScreen.get(p.screenId) + 1);
  });
  const inputs = [...byScreen.keys()].map(id => Object.assign({ screenId: id }, resolveScreenPowerInputs(livePowerData(id), true)));
  if(new Set(inputs.map(inp => inp.voltage)).size > 1) {
    return 'These screens run on different voltages, so they can\'t share a circuit.';
  }
  const load = inputs.reduce((sum, inp) => sum + byScreen.get(inp.screenId) / inp.panelsPerCircuit, 0);
  if(load <= 1 + 1e-9) return null;
  const max = Math.min(...inputs.map(inp => inp.panelsPerCircuit));
  return `${refs.length} panels are selected but the max per circuit is ${max}. ` +
    'Reduce the selection or raise panels-per-circuit.';
}

// Why these panels can't be on one data line, or null
function joinDataBlocker(refs) {
  const ids = [...new Set(refs.map(ref => splitJoinedPanelRef(ref).screenId))];
  const datas = ids.map(liveScreenData);
  if(datas.some(data => data.split)) return 'A screen that is split across processors can\'t share a data line.';
  const processorOf = data => (data.processor || 'Brompton_SX40') + '|' + (data.mx40ConnectionMode === 'indirect' ? 'indirect' : 'direct');
  if(new Set(datas.map(processorOf)).size > 1) return 'These screens are on different processors, so they can\'t share a data line.';
  return null;
}

// Put panels on one data line in this order, taking them off whatever they were on. Returns its id.
function startDataRun(refs, dest) {
  clearPanelDataNumbers(refs);
  leaveDataRuns(refs);
  const run = { id: nextRunId(dataRuns), panels: refs.slice(), dest: dest || null };
  dataRuns = dataRuns.concat(run);
  invalidateJoinedRuns();
  return run.id;
}

// A run replaces any line or port assigned to the panels themselves
function clearPanelDataNumbers(refs) {
  refs.map(splitJoinedPanelRef).forEach(p => {
    dataDestMapFor(p.screenId).delete(p.key);
    dataLineMapFor(p.screenId).delete(p.key);
  });
}

// Change where a data run goes, leaving its panels as they are
function setDataRunDestination(runId, dest) {
  dataRuns = dataRuns.map(run => run.id === runId ? Object.assign({}, run, { dest }) : run);
  invalidateJoinedRuns();
}

// ---- Project file ----

function getJoinedRunsSaveState() {
  return {
    circuits: circuitRuns.map(run => ({ id: run.id, panels: run.panels.slice(), soca: run.soca, circuit: run.circuit })),
    cableStart: linkCableStart,
    data: dataRuns.map(run => ({ id: run.id, panels: run.panels.slice(), dest: run.dest ? Object.assign({}, run.dest) : null }))
  };
}

// Restore runs from a project file (untrusted input)
function applyJoinedRunsSaveState(state) {
  linkCableStart = (state && LINK_CABLE_STARTS.includes(state.cableStart)) ? state.cableStart : '25';
  const number = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max) ? v : null;
  const read = (list, rest) => {
    const taken = new Set(), ids = new Set(), runs = [];
    (Array.isArray(list) ? list : []).forEach(saved => {
      if(!saved || typeof saved.id !== 'string' || !/^run_\d+$/.test(saved.id) || ids.has(saved.id) || !Array.isArray(saved.panels)) return;
      const panels = saved.panels.filter(ref => {
        if(typeof ref !== 'string' || !/^screen_\d+:\d+,\d+$/.test(ref) || taken.has(ref)) return false;
        if(!screens[splitJoinedPanelRef(ref).screenId]) return false;
        taken.add(ref);
        return true;
      });
      if(!panels.length) return;
      ids.add(saved.id);
      runs.push(Object.assign({ id: saved.id, panels: panels }, rest(saved)));
    });
    return runs;
  };
  circuitRuns = read(state && state.circuits, saved => ({ soca: number(saved.soca, 1, 99), circuit: number(saved.circuit, 1, 999) }));
  dataRuns = read(state && state.data, saved => ({
    dest: (saved.dest && typeof saved.dest === 'object')
      ? { proc: number(saved.dest.proc, 1, 99), box: number(saved.dest.box, 1, 99), port: number(saved.dest.port, 0, 999) } : null
  }));
  invalidateJoinedRuns();
}

function setLinkCableStart(value) {
  if(!LINK_CABLE_STARTS.includes(value)) return;
  saveState();
  linkCableStart = value;
  renderCombinedGearList(combinedSelectedScreenIdsInOrder());
}

// ---- Where panels are ----

// A panel's box in feet, from where the Combined view has its screen
function joinedPanelBox(screenId, key) {
  const block = combinedBlockOf(screenId);
  const ids = block ? getScreenIdsInOrder().filter(id => block.selected.has(id)) : [screenId];
  const place = combinedPlacements(ids, 0.5).get(screenId);
  const data = screens[screenId].data;
  const panel = getAllPanels()[data.panelType || 'CB5_MKII'];
  if(!place || !panel) return null;
  const [c, r] = key.split(',').map(Number);
  const geo = combinedRowGeometry(data, 1);
  const unit = panel.width_m * FT_PER_M;
  return {
    left: (place.x + c) * unit, right: (place.x + c + 1) * unit,
    top: (place.y + geo.rowY(r)) * unit, bottom: (place.y + geo.rowY(r) + geo.rowH(r)) * unit
  };
}

// Cable length between two panels' nearest edges, run square
function joinedPanelDistance(a, b) {
  return Math.max(0, b.left - a.right, a.left - b.right) + Math.max(0, b.top - a.bottom, a.top - b.bottom);
}

// ---- The power plan ----

// The open screen's saved data lags its form, so read the form (as liveScreenData does)
function livePowerData(screenId) {
  const live = liveScreenData(screenId);
  if(screenId !== currentScreenId) return live;
  const value = id => document.getElementById(id).value;
  live.voltage = parseInt(value('voltage')) || 208;
  live.breaker = parseInt(value('breaker')) || 20;
  live.phase = value('phase');
  live.derate = value('derate') === 'on';
  live.powerType = value('powerType');
  live.maxPanelsPerCircuit = value('maxPanelsPerCircuit');
  live.addCB5HalfRow = cb5HalfRowEnabled;
  live.cb5HalfRowPosition = cb5HalfRowPosition;
  live.cb5HalfRowsAbove = cb5HalfRowsAbove;
  live.cb5HalfRowsBelow = cb5HalfRowsBelow;
  live.customCircuitAssignments = customCircuitAssignments;
  live.customSocaAssignments = customSocaAssignments;
  return live;
}

// Every circuit in the show, or null when nothing is joined:
//   circuits:  [{ soca, slot, number, panels: [{screenId, key}], screenIds (feed order),
//                 startScreenId, amps, watts, inp }]   soca / slot / number are 0-based
//   perScreen: Map<screenId, { circuit: Map("c,r" -> number), soca: Map("c,r" -> number) }>,
//              1-based like the custom assignments they stand in for
//   socaHome:  Map<soca, screenId>: the one screen a SOCA lands on and is counted on
function joinedPowerPlan() {
  if(_joinedPowerPlanCache === undefined) _joinedPowerPlanCache = buildJoinedPowerPlan();
  return _joinedPowerPlanCache;
}

function buildJoinedPowerPlan() {
  if(!circuitRuns.length) return null;
  const runOf = new Map();
  circuitRuns.forEach(run => run.panels.forEach(ref => runOf.set(ref, run)));

  const order = getScreenIdsInOrder();
  const groups = combinedBlocks.map(block => order.filter(id => block.selected.has(id)));
  groups.push(order.filter(id => !combinedBlockOf(id)));

  // Pass 1: which panels share a circuit, in the order the screens and their columns reach them
  const circuits = [];
  const byKey = new Map();
  let joined = false;
  const open = (key, group, soca, slot) => {
    if(key && byKey.has(key)) return byKey.get(key);
    const circuit = { group, soca, slot, panels: [] };
    circuits.push(circuit);
    if(key) byKey.set(key, circuit);
    return circuit;
  };
  // The same typed SOCA and circuit is the same circuit, wherever it was typed
  const openTyped = (key, group, soca, circuit) => {
    const slot = circuit ? (circuit - 1) % 6 : null;
    return open((soca && circuit) ? `at:${soca - 1}:${slot}` : key, group, soca ? soca - 1 : null, slot);
  };
  const inputs = new Map();
  groups.forEach((ids, group) => ids.forEach(screenId => {
    const data = livePowerData(screenId);
    const inp = resolveScreenPowerInputs(data, true);
    if(!inp) return;
    const half = getCB5HalfRows(data, data.panelType || 'CB5_MKII');
    inp.rows = inp.ph + half.top + half.bottom;
    inputs.set(screenId, inp);
    const auto = new Map(); // typed SOCA (0 = none) -> the automatic circuit being filled
    for(let c = 0; c < inp.pw; c++) {
      for(let r = 0; r < inp.rows; r++) {
        const key = `${c},${r}`;
        if(inp.deletedPanels.has(key)) continue;
        const run = runOf.get(joinedPanelRef(screenId, key));
        const typedSoca = inp.customSoca.get(key) || 0;
        const typedCircuit = inp.customCircuit.get(key) || 0;
        let circuit;
        if(run) {
          joined = true;
          circuit = openTyped(run.id, group, run.soca, run.circuit);
        } else if(typedCircuit) {
          circuit = openTyped(`typed:${screenId}:${typedCircuit}`, group, typedSoca, typedCircuit);
        } else {
          circuit = auto.get(typedSoca);
          if(!circuit || circuit.panels.length >= inp.panelsPerCircuit) {
            circuit = open(null, group, typedSoca ? typedSoca - 1 : null, null);
            auto.set(typedSoca, circuit);
          }
        }
        circuit.panels.push({ screenId, key });
      }
    }
  }));
  if(!joined) return null;

  // Pass 2: typed numbers first, then the rest fill the block's SOCAs around them
  const used = new Map();  // soca -> Set of slots taken
  const typedIn = new Map(); // soca -> Set of groups that typed it
  const slotsOf = soca => { if(!used.has(soca)) used.set(soca, new Set()); return used.get(soca); };
  const freeSlot = soca => [0, 1, 2, 3, 4, 5].find(slot => !slotsOf(soca).has(slot));
  circuits.filter(c => c.soca !== null).forEach(c => {
    if(!typedIn.has(c.soca)) typedIn.set(c.soca, new Set());
    typedIn.get(c.soca).add(c.group);
    if(c.slot !== null) slotsOf(c.soca).add(c.slot);
  });
  circuits.filter(c => c.soca !== null && c.slot === null).forEach(c => {
    const slot = freeSlot(c.soca);
    if(slot === undefined) c.soca = null; // the typed SOCA is full
    else { c.slot = slot; slotsOf(c.soca).add(slot); }
  });
  let firstSoca = 0;
  groups.forEach((ids, group) => {
    let last = firstSoca - 1;
    circuits.filter(c => c.group === group && c.soca === null).forEach(c => {
      for(let soca = firstSoca; ; soca++) {
        if(typedIn.has(soca) && [...typedIn.get(soca)].some(g => g !== group)) continue;
        const slot = c.slot === null ? freeSlot(soca) : (slotsOf(soca).has(c.slot) ? undefined : c.slot);
        if(slot === undefined) continue;
        c.soca = soca;
        c.slot = slot;
        slotsOf(soca).add(slot);
        last = Math.max(last, soca);
        break;
      }
    });
    firstSoca = last + 1;
  });

  const perScreen = new Map();
  inputs.forEach((inp, screenId) => perScreen.set(screenId, { circuit: new Map(), soca: new Map() }));
  circuits.forEach(c => {
    c.number = c.soca * 6 + c.slot;
    c.watts = 0;
    c.amps = 0;
    c.panels.forEach(p => {
      const inp = inputs.get(p.screenId);
      c.watts += inp.perPanelW;
      c.amps += inp.perPanelW / inp.voltage;
      perScreen.get(p.screenId).circuit.set(p.key, c.number + 1);
      perScreen.get(p.screenId).soca.set(p.key, c.soca + 1);
    });
    c.inp = inputs.get(c.panels[0].screenId);
    // Power comes in at the top, so a circuit starts on its highest screen
    c.screenIds = [...new Set(c.panels.map(p => p.screenId))];
    if(c.screenIds.length > 1) {
      const top = new Map();
      c.panels.forEach(p => {
        const box = joinedPanelBox(p.screenId, p.key);
        if(box) top.set(p.screenId, Math.min(box.top, top.has(p.screenId) ? top.get(p.screenId) : Infinity));
      });
      c.screenIds.sort((a, b) => (top.get(a) || 0) - (top.get(b) || 0));
    }
    c.startScreenId = c.screenIds[0];
  });
  circuits.sort((a, b) => a.number - b.number);

  const socaHome = new Map();
  circuits.forEach(c => { if(!socaHome.has(c.soca)) socaHome.set(c.soca, c.startScreenId); });

  return { circuits, perScreen, socaHome, inputs };
}

// One screen's circuit and SOCA numbers from the plan, or null when nothing is joined
function joinedPowerMaps(screenId) {
  const plan = joinedPowerPlan();
  return (plan && plan.perScreen.get(screenId)) || null;
}

// The same, for code that only has the screen's saved data
function joinedPowerMapsForData(data) {
  if(!circuitRuns.length) return null;
  const screenId = Object.keys(screens).find(id => screens[id].data === data);
  return screenId ? joinedPowerMaps(screenId) : null;
}

// Phase Balance with joined circuits: the shared-distro balancing with each SOCA standing in
// for a screen, one column per circuit, so a circuit only ever moves whole. Same result shape
// as resolveGroupBalancedCircuits(); null when no screen has Phase Balance on.
function joinedBalancedPlan(plan) {
  if(plan.balanced !== undefined) return plan.balanced;
  plan.balanced = null;
  const balanceOn = c => c.screenIds.every(id => screens[id].data.phaseBalance);
  const circuits = plan.circuits.filter(c => c.inp.phase === 3);
  if(!circuits.some(balanceOn)) return null;

  // Panels as the weight when they all draw the same, otherwise steps of 10 W
  const watts = new Set([...plan.inputs.values()].map(inp => inp.perPanelW));
  const unitW = watts.size === 1 ? [...watts][0] : 10;
  const members = [...new Set(circuits.map(c => c.soca))].map(soca => {
    const own = circuits.filter(c => c.soca === soca);
    const heights = own.map(c => Math.max(1, Math.round(c.watts / (unitW || 1))));
    const rows = Math.max(...heights);
    const empty = new Set(), customCircuit = new Map(), customSoca = new Map();
    own.forEach((c, col) => {
      for(let r = 0; r < rows; r++) {
        if(r >= heights[col]) { empty.add(`${col},${r}`); continue; }
        customCircuit.set(`${col},${r}`, c.number + 1);
        customSoca.set(`${col},${r}`, soca + 1);
      }
    });
    return { screenId: soca, own, pw: own.length, ph: rows, panelsPerCircuit: rows, deletedPanels: empty,
             customCircuit, customSoca, perPanelW: unitW, voltage: own[0].inp.voltage, wiring: own[0].inp.wiring,
             balance: own.every(balanceOn) };
  });
  const solved = resolveGroupBalancedCircuits(members);

  const renumber = new Map();
  members.forEach(m => m.own.forEach((c, col) => {
    renumber.set(c.number, solved.byScreen.get(m.screenId).panelToCircuit.get(`${col},0`));
  }));
  const byScreen = new Map();
  plan.perScreen.forEach((maps, screenId) => {
    const panelToCircuit = new Map(), circuitCounts = new Map();
    maps.circuit.forEach((number, key) => {
      const now = renumber.has(number - 1) ? renumber.get(number - 1) : number - 1;
      panelToCircuit.set(key, now);
      circuitCounts.set(now, (circuitCounts.get(now) || 0) + 1);
    });
    byScreen.set(screenId, { panelToCircuit, circuitCounts });
  });
  plan.balanced = { useBalanced: solved.useBalanced, byScreen, renumber,
                    imbalancePct: solved.imbalancePct, aswiredImbalancePct: solved.aswiredImbalancePct };
  return plan.balanced;
}

// Amps per SOCA for a list of circuits, numbered as drawn. Same shape as computeSocaBreakdown().
function joinedSocaBreakdown(plan, circuits) {
  const balanced = joinedBalancedPlan(plan);
  const bySoca = new Map();
  circuits.forEach(c => {
    if(!bySoca.has(c.soca)) bySoca.set(c.soca, []);
    bySoca.get(c.soca).push({
      circuit: (balanced && balanced.useBalanced && balanced.renumber.has(c.number)) ? balanced.renumber.get(c.number) : c.number,
      amps: c.amps
    });
  });
  return [...bySoca.keys()].sort((a, b) => a - b).map(socaIdx => {
    const list = bySoca.get(socaIdx).sort((a, b) => a.circuit - b.circuit);
    return { socaIdx, circuits: list, totalAmps: list.reduce((sum, c) => sum + c.amps, 0) };
  });
}

// What a screen reports for power while circuits are joined, or null. A circuit belongs to the
// screen it starts on, with its whole load, and a SOCA to the screen it lands on, so adding
// screens up never counts either twice.
function joinedScreenPower(screenId) {
  const plan = joinedPowerPlan();
  const maps = plan && plan.perScreen.get(screenId);
  if(!maps) return null;
  const panelToCircuit = new Map(), panelToSoca = new Map();
  maps.circuit.forEach((number, key) => panelToCircuit.set(key, number - 1));
  maps.soca.forEach((number, key) => panelToSoca.set(key, number - 1));
  const spans = computeSocaSpans(panelToCircuit, panelToSoca);
  spans.forEach(span => { span.labelIdx = span.socaIdx; });
  const socaSpans = spans.filter(span => plan.socaHome.get(span.socaIdx) === screenId);
  const started = plan.circuits.filter(c => c.startScreenId === screenId);
  return {
    socaSpans,
    socaCount: socaSpans.length,
    circuitsNeeded: started.length,
    socaBreakdown: joinedSocaBreakdown(plan, started),
    // Screens whose SOCAs also feed this one
    socaFedFrom: [...new Set(spans.map(span => plan.socaHome.get(span.socaIdx)))].filter(id => id !== screenId)
  };
}

// The numbers on one screen depend on every other, so calculating one brings the rest in line
function refreshJoinedPowerOnOtherScreens() {
  const plan = joinedPowerPlan();
  if(!plan) return;
  Object.keys(screens).forEach(id => {
    const cd = screens[id].calculatedData;
    if(id === currentScreenId || !cd) return;
    const power = joinedScreenPower(id);
    if(!power) return;
    Object.assign(cd, power, { socaLabelMap: null });
    if(!cd.phaseBalance) return;
    const balanced = joinedBalancedPlan(plan);
    const inp = plan.inputs.get(id);
    const counts = (balanced && balanced.useBalanced) ? balanced.byScreen.get(id).circuitCounts
      : assignCircuits(inp.pw, inp.ph, inp.panelsPerCircuit, inp.deletedPanels, plan.perScreen.get(id).circuit).circuitCounts;
    cd.phaseBalance = Object.assign({}, cd.phaseBalance, computePhaseBalance(counts, inp.perPanelW, inp.voltage, 'aswired', inp.wiring));
  });
}

// Other screens still holding numbers from a plan that no longer applies to them
function screensLeftWithJoinedPower() {
  const plan = joinedPowerPlan();
  return Object.keys(screens).filter(id => id !== currentScreenId && screens[id].calculatedData
    && screens[id].calculatedData.socaFedFrom && !(plan && plan.perScreen.has(id)));
}

// ---- Cables between screens ----

// Each place a circuit goes from one screen to the next: [{ label, from: {screenId, key}, to: {...}, feet }],
// label being its SOCA and circuit ("A.1"), between the two screens' closest panels on that circuit
function joinedCircuitJumps() {
  const plan = joinedPowerPlan();
  if(!plan) return [];
  if(plan.jumps) return plan.jumps;
  plan.jumps = [];
  const balanced = joinedBalancedPlan(plan);
  plan.circuits.filter(c => c.screenIds.length > 1).forEach(c => {
    const number = (balanced && balanced.useBalanced && balanced.renumber.has(c.number)) ? balanced.renumber.get(c.number) : c.number;
    const label = formatSocaLabel(c.soca) + '.' + (number % 6 + 1);
    const boxes = c.panels.map(p => ({ p, box: joinedPanelBox(p.screenId, p.key) })).filter(e => e.box);
    for(let i = 1; i < c.screenIds.length; i++) {
      let best = null;
      boxes.filter(a => a.p.screenId === c.screenIds[i - 1]).forEach(a => {
        boxes.filter(b => b.p.screenId === c.screenIds[i]).forEach(b => {
          const feet = joinedPanelDistance(a.box, b.box);
          if(!best || feet < best.feet) best = { label, from: a.p, to: b.p, feet };
        });
      });
      if(best) plan.jumps.push(best);
    }
  });
  return plan.jumps;
}

// The cables that carry circuits and data lines from screen to screen, for the gear list's
// Between Screens section, or null when there are none. screenIds is what the gear list covers;
// a block counts only when all of it is there, since its quantities are edited as a whole.
//   blocks: [{ id, name, rows: [{ key, kind, label, gearKey, auto, qty }], power, data }]
//           qty is auto unless typed; power / data list each jump: { name, from, to, feet, label }
//   items:  [{ label, gearKey, kind, qty }], every block added up, without the zeros
function buildLinkCables(screenIds) {
  if(screenIds.length < 2 || (!circuitRuns.length && !dataRuns.length)) return null;
  const kit = cableKit();
  const inUnit = feet => cableUnit === 'm' ? feet / FT_PER_M : feet;
  const blocks = new Map();
  const blockFor = screenId => {
    const block = combinedBlockOf(screenId);
    const id = block ? block.id : 'none';
    if(!blocks.has(id)) blocks.set(id, { id, name: block ? block.name : 'Other screens', screenIds: new Set(), auto: new Map(), power: [], data: [] });
    return blocks.get(id);
  };
  const add = (jump, list, name, size, count, label) => {
    const block = blockFor(jump.from.screenId);
    block.screenIds.add(jump.from.screenId).add(jump.to.screenId);
    block.auto.set(size, (block.auto.get(size) || 0) + count);
    block[list].push({ name, from: screens[jump.from.screenId].name, to: screens[jump.to.screenId].name, feet: jump.feet,
                       label: (count > 1 ? count + ' x ' : '') + label });
  };

  // linkCableStart as a place in each list of sizes, shortest first
  const start = Math.max(0, LINK_CABLE_STARTS.indexOf(linkCableStart) - 1);
  const true1Sizes = ['true1_5', 'true1_10', 'true1_25', 'true1_50'];
  joinedCircuitJumps().forEach(jump => {
    const length = inUnit(jump.feet);
    const size = true1Sizes.slice(start).find(key => length <= kit.true1[key]) || 'true1_50';
    add(jump, 'power', jump.label, size, Math.max(1, Math.ceil(length / kit.true1[size])), cableLenLabel(kit.true1[size]) + ' True1');
  });
  joinedDataJumps().forEach(jump => {
    const length = inUnit(jump.feet);
    const cat6Sizes = kit.linkCat6.slice(1); // in step with true1Sizes; a 3' is only used when typed
    const size = cat6Sizes.slice(linkCableStart === 'gap' ? 1 : start).find(len => length <= len) || roundUpToStandard(jump.feet);
    add(jump, 'data', 'Line ' + dataRunInfo(jump.run).label, 'cat6:' + size, 1, cableLenLabel(size) + ' Cat6');
  });

  const order = combinedBlocks.map(block => block.id).concat('none');
  const out = order.filter(id => blocks.has(id)).map(id => blocks.get(id))
    .filter(block => [...block.screenIds].every(id => screenIds.includes(id)))
    .map(block => {
      const row = (size, kind, label, gearKey) => {
        const key = `link:${block.id}:${size}`, auto = block.auto.get(size) || 0;
        return { key, kind, label, gearKey, auto, qty: resolveSpareOverride(key, auto) };
      };
      const cat6 = new Set(kit.linkCat6.concat([...block.auto.keys()].filter(k => k.startsWith('cat6:')).map(k => Number(k.slice(5)))));
      return { id: block.id, name: block.name, power: block.power, data: block.data, rows:
        (block.power.length ? true1Sizes.map(size => row(size, 'power', cableLenLabel(kit.true1[size]) + ' True1', 'power.true1.' + size.slice(6))) : [])
        .concat(block.data.length ? [...cat6].sort((a, b) => a - b).map(len => row('cat6:' + len, 'data', cableLenLabel(len) + ' Cat6', 'data.cat6a.' + len)) : []) };
    });
  if(!out.length) return null;

  const items = new Map();
  out.forEach(block => block.rows.forEach(r => {
    if(!items.has(r.label)) items.set(r.label, { label: r.label, gearKey: r.gearKey, kind: r.kind, qty: 0 });
    items.get(r.label).qty += r.qty;
  }));
  return { blocks: out, items: [...items.values()].filter(item => item.qty > 0) };
}

// ---- Data runs ----

// Each screen's pieces of the drawn data lines, left to right: [{ run, panels, segments, head, tail }]
//   panels:   its live panels "c,r" in cable order
//   segments: the same panels, cut where the line leaves for another screen and comes back
//   head / tail: the line starts / ends on this screen
function drawnDataLines(screenId) {
  if(!_drawnDataLinesCache) _drawnDataLinesCache = buildDrawnDataLines();
  return _drawnDataLinesCache.get(screenId) || [];
}

// The same, for code that only has the screen's data (saved, or live from liveScreenData)
function drawnDataLinesForData(data) {
  if(!dataRuns.length) return [];
  const screenId = Object.keys(screens).find(id => screens[id].data === data || screens[id].data === Object.getPrototypeOf(data));
  return screenId ? drawnDataLines(screenId) : [];
}

// The screens whose drawn data lines run on through this one (each line is counted there)
function dataLinesFedFrom(screenId) {
  return [...new Set(drawnDataLines(screenId).filter(piece => !piece.head)
    .map(piece => liveDataRunPanels(piece.run)[0].screenId))];
}

// Is this panel there to carry data? Deleted and out-of-grid panels stay in their run, so
// bringing them back puts them back on the line.
function liveDataRunPanels(run) {
  const grids = new Map();
  const gridOf = id => {
    if(!grids.has(id)) {
      const data = screens[id] ? liveScreenData(id) : null;
      const inp = (data && !data.split) ? resolveScreenDataGrid(data) : null;
      grids.set(id, inp);
    }
    return grids.get(id);
  };
  return run.panels.map(splitJoinedPanelRef).filter(p => {
    const grid = gridOf(p.screenId);
    if(!grid) return false;
    const [c, r] = p.key.split(',').map(Number);
    return c < grid.pw && r < grid.ph && !grid.deletedPanels.has(p.key);
  });
}

// A screen's grid with its half rows
function resolveScreenDataGrid(data) {
  const panelType = data.panelType || 'CB5_MKII';
  const half = getCB5HalfRows(data, panelType);
  return { pw: data.panelsWide || 0, ph: (data.panelsHigh || 0) + half.top + half.bottom,
           deletedPanels: data.deletedPanels instanceof Set ? data.deletedPanels : new Set(data.deletedPanels || []) };
}

function buildDrawnDataLines() {
  const byScreen = new Map();
  activeDataRuns().forEach(run => {
    const path = liveDataRunPanels(run);
    path.forEach((p, i) => {
      if(!isCombinedDataManual(p.screenId)) return;
      if(!byScreen.has(p.screenId)) byScreen.set(p.screenId, []);
      const pieces = byScreen.get(p.screenId);
      let piece = pieces.find(e => e.run === run);
      if(!piece) {
        piece = { run, panels: [], segments: [], head: path[0].screenId === p.screenId, tail: path[path.length - 1].screenId === p.screenId };
        pieces.push(piece);
      }
      if(i === 0 || path[i - 1].screenId !== p.screenId) piece.segments.push([]);
      piece.panels.push(p.key);
      piece.segments[piece.segments.length - 1].push(p.key);
    });
  });
  const at = piece => piece.panels[0].split(',').map(Number);
  byScreen.forEach(pieces => pieces.sort((a, b) => at(a)[0] - at(b)[0] || at(a)[1] - at(b)[1]));
  return byScreen;
}

// Flip swaps a drawn line's ends and keeps its number and port. The line follows the screen it was
// drawn from; shareOnDataLines() keeps the others it runs through the same.
function isDataRunFlipped(run) {
  const screen = screens[splitJoinedPanelRef(run.panels[0]).screenId];
  return !!(screen && screen.data.dataFlip);
}

// Its live panels from the main cable to the backup
function dataRunSignalPath(run) {
  const path = liveDataRunPanels(run);
  return isDataRunFlipped(run) ? path.reverse() : path;
}

// A drawn line is flipped, or has a backup, as a whole: give every screen on this one's drawn
// lines, and on theirs, its setting (key: 'dataFlip' or 'redundancy')
function shareOnDataLines(screenId, key) {
  const ids = new Set([screenId]);
  for(const id of ids) { // also goes over the ones added on the way
    dataRuns.map(run => run.panels.map(ref => splitJoinedPanelRef(ref).screenId)).filter(on => on.includes(id))
      .forEach(on => on.forEach(other => ids.add(other)));
  }
  ids.forEach(id => { if(screens[id]) screens[id].data[key] = screens[screenId].data[key]; });
}

// The panels a piece's main and backup cables land on, null when that end is on another screen.
// panels: the piece's own, as drawn
function drawnPieceEnds(piece, panels) {
  const first = piece.head ? panels[0] : null, last = piece.tail ? panels[panels.length - 1] : null;
  return isDataRunFlipped(piece.run) ? { main: last, backup: first } : { main: first, backup: last };
}

// Where a screen's cables to the processor land on its drawn lines. flip is the screen's own, for
// callers that swap entry and exit points by it: the ends go in so they come out right.
// entryPoints / exitPoints are keyed by line, the drawn lines being the last ones.
function setDrawnLineEnds(entryPoints, exitPoints, ordering, drawn, flip) {
  if(!drawn.length) return;
  const lines = dataLineIndexes(ordering).slice(-drawn.length);
  const mains = flip ? exitPoints : entryPoints, backups = flip ? entryPoints : exitPoints;
  drawn.forEach((piece, i) => {
    const panels = ordering[lines[i]];
    delete entryPoints[lines[i]];
    delete exitPoints[lines[i]];
    const { main, backup } = drawnPieceEnds(piece, panels);
    if(main) mains[lines[i]] = { col: main.col, row: main.row };
    if(backup) backups[lines[i]] = { col: backup.col, row: backup.row };
  });
}

// Each place a drawn data line goes from a screen to the next: [{ run, from, to, feet }]
function joinedDataJumps() {
  return activeDataRuns().flatMap(run => {
    const path = dataRunSignalPath(run);
    return path.slice(1).map((to, i) => ({ run, from: path[i], to })).filter(jump => jump.from.screenId !== jump.to.screenId)
      .map(jump => {
        const a = joinedPanelBox(jump.from.screenId, jump.from.key), b = joinedPanelBox(jump.to.screenId, jump.to.key);
        return Object.assign(jump, { feet: (a && b) ? joinedPanelDistance(a, b) : 0 });
      });
  });
}

// Jumpers and couplers along a screen's drawn lines, by the rules in calcDataCrossJumpers():
// a column change at the top of the wall, one at the bottom, and a coupler wherever a cable
// from outside meets the chain at the top.
function drawnLineCrossings(drawn, redundancy) {
  let crossings = 0, topCrossings = 0, feedCouplers = 0;
  const alongSignal = piece => isDataRunFlipped(piece.run) ? piece.segments.map(s => s.slice().reverse()).reverse() : piece.segments;
  drawn.forEach(piece => alongSignal(piece).forEach((segment, i) => {
    const cells = segment.map(key => key.split(',').map(Number));
    let columnDown = null, lastDown = false, firstDown = null;
    const closeColumn = () => {
      // A column with one panel carries on the down / up pattern
      lastDown = columnDown === null ? !lastDown : columnDown;
      if(firstDown === null) firstDown = lastDown;
      columnDown = null;
    };
    for(let n = 1; n < cells.length; n++) {
      if(cells[n][0] === cells[n - 1][0]) { columnDown = cells[n][1] > cells[n - 1][1]; continue; }
      closeColumn();
      crossings++;
      if(!lastDown) topCrossings++;
    }
    closeColumn();
    if(firstDown) feedCouplers++;
    const isLineEnd = (isDataRunFlipped(piece.run) ? piece.head : piece.tail) && i === piece.segments.length - 1;
    if(!lastDown && (redundancy || !isLineEnd)) feedCouplers++;
  }));
  return { crossings, topCrossings, feedCouplers };
}

// Drawing a line moves what the screens on it count, so calculating one brings the rest in line
function refreshJoinedDataOnOtherScreens() {
  Object.keys(screens).forEach(id => {
    const cd = screens[id].calculatedData;
    const drawn = drawnDataLines(id);
    if(id === currentScreenId || !cd || (!drawn.length && !cd.drawnDataLines)) return;
    const data = screens[id].data;
    const lines = screenDataLineDestinations(data);
    const own = lines.lines.filter(line => !(lines.drawn.get(line) && !lines.drawn.get(line).head)).length;
    Object.assign(cd, {
      dataLines: own, portsNeeded: own,
      dataLinesFinal: own * (data.redundancy ? 2 : 1), portsNeededFinal: own * (data.redundancy ? 2 : 1),
      drawnDataLines: drawn.length || undefined,
      dataLineEndpoints: lines.endpoints
    });
  });
}
