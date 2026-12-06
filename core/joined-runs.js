// ==================== JOINED RUNS ====================
// Circuits that run through several screens, made by hand on the Combined power layout.
//
//   circuitRuns = [{ id, panels: ["screen_1:c,r", ...], soca, circuit }]
//
// A panel is in one run at most. soca / circuit are 1-based and null unless typed.
// Saved with the Combined view (nav/combined.js), so Undo covers them.
//
// Once a project has a joined circuit, one plan numbers the power of the whole show
// (joinedPowerPlan): block by block, SOCAs filling up across the block's screens and each
// block starting on a fresh one, then the screens in no block. It reaches the rest of the
// app as each screen's circuit and SOCA numbers (joinedPowerMaps), in the same form as
// numbers typed with Assign Circuit #. With no joined circuits nothing here applies.
// Depends on: resolveScreenPowerInputs, computeSocaSpans, resolveGroupBalancedCircuits
// (core/phase-balance.js), liveScreenData (layouts/data-ports.js), combinedPlacements.

let circuitRuns = [];
let _joinedPowerPlanCache; // undefined = not worked out yet, null = no joined circuits

function invalidateJoinedRuns() { _joinedPowerPlanCache = undefined; }

// ---- Editing ----

function joinedPanelRef(screenId, key) { return screenId + ':' + key; }

function splitJoinedPanelRef(ref) {
  const i = ref.indexOf(':');
  return { screenId: ref.slice(0, i), key: ref.slice(i + 1) };
}

function circuitRunAt(screenId, key) {
  const ref = joinedPanelRef(screenId, key);
  return circuitRuns.find(run => run.panels.includes(ref)) || null;
}

function screenHasJoinedRuns(screenId) {
  return circuitRuns.some(run => run.panels.some(ref => splitJoinedPanelRef(ref).screenId === screenId));
}

// Take panels out of their joined circuits; a run left with no panels goes
function leaveCircuitRuns(refs) {
  if(!circuitRuns.length) return;
  const gone = new Set(refs);
  circuitRuns = circuitRuns
    .map(run => Object.assign({}, run, { panels: run.panels.filter(ref => !gone.has(ref)) }))
    .filter(run => run.panels.length);
  invalidateJoinedRuns();
}

function leaveJoinedRunsOnScreen(screenId, keys) {
  leaveCircuitRuns([...keys].map(key => joinedPanelRef(screenId, key)));
}

// A screen that is deleted, reset or changes panel takes its panels out of every run
function removeScreenFromJoinedRuns(screenId) {
  const refs = circuitRuns.flatMap(run => run.panels).filter(ref => splitJoinedPanelRef(ref).screenId === screenId);
  if(refs.length) leaveCircuitRuns(refs);
}

// Follow panels whose rows moved because half rows came or went (see rebaseCB5RowKeys)
function rebaseJoinedRuns(screenId, from, to) {
  circuitRuns = circuitRuns.map(run => Object.assign({}, run, {
    panels: run.panels.flatMap(ref => {
      const p = splitJoinedPanelRef(ref);
      if(p.screenId !== screenId) return [ref];
      return [...rebaseCB5RowKeys(new Set([p.key]), from, to)].map(key => joinedPanelRef(screenId, key));
    })
  })).filter(run => run.panels.length);
  invalidateJoinedRuns();
}

// Put panels on one circuit, taking them off whatever they were on. A selection that is
// already exactly one joined circuit keeps its place in the list.
function joinCircuit(refs, soca, circuit) {
  const same = circuitRuns.find(run => run.panels.length === refs.length && refs.every(ref => run.panels.includes(ref)));
  if(same) {
    circuitRuns = circuitRuns.map(run => run === same ? Object.assign({}, run, { soca, circuit }) : run);
  } else {
    leaveCircuitRuns(refs);
    const number = circuitRuns.reduce((max, run) => Math.max(max, parseInt(run.id.split('_')[1])), 0) + 1;
    circuitRuns = circuitRuns.concat({ id: `run_${number}`, panels: refs.slice(), soca, circuit });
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

// ---- Project file ----

function getJoinedRunsSaveState() {
  return {
    circuits: circuitRuns.map(run => ({ id: run.id, panels: run.panels.slice(), soca: run.soca, circuit: run.circuit }))
  };
}

// Restore runs from a project file (untrusted input)
function applyJoinedRunsSaveState(state) {
  const number = (v, max) => (Number.isInteger(v) && v >= 1 && v <= max) ? v : null;
  const taken = new Set();
  const ids = new Set();
  circuitRuns = [];
  ((state && Array.isArray(state.circuits)) ? state.circuits : []).forEach(saved => {
    if(!saved || typeof saved.id !== 'string' || !/^run_\d+$/.test(saved.id) || ids.has(saved.id) || !Array.isArray(saved.panels)) return;
    const panels = saved.panels.filter(ref => {
      if(typeof ref !== 'string' || !/^screen_\d+:\d+,\d+$/.test(ref) || taken.has(ref)) return false;
      if(!screens[splitJoinedPanelRef(ref).screenId]) return false;
      taken.add(ref);
      return true;
    });
    if(!panels.length) return;
    ids.add(saved.id);
    circuitRuns.push({ id: saved.id, panels: panels, soca: number(saved.soca, 99), circuit: number(saved.circuit, 999) });
  });
  invalidateJoinedRuns();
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

// Each place a circuit goes from one screen to the next: [{ from: {screenId, key}, to: {...}, feet }],
// between the two screens' closest panels on that circuit
function joinedCircuitJumps() {
  const plan = joinedPowerPlan();
  if(!plan) return [];
  if(plan.jumps) return plan.jumps;
  plan.jumps = [];
  plan.circuits.filter(c => c.screenIds.length > 1).forEach(c => {
    const boxes = c.panels.map(p => ({ p, box: joinedPanelBox(p.screenId, p.key) })).filter(e => e.box);
    for(let i = 1; i < c.screenIds.length; i++) {
      let best = null;
      boxes.filter(a => a.p.screenId === c.screenIds[i - 1]).forEach(a => {
        boxes.filter(b => b.p.screenId === c.screenIds[i]).forEach(b => {
          const feet = joinedPanelDistance(a.box, b.box);
          if(!best || feet < best.feet) best = { from: a.p, to: b.p, feet };
        });
      });
      if(best) plan.jumps.push(best);
    }
  });
  return plan.jumps;
}

// True1 cables for a screen's jumps to the next screen: { true1_25, true1_10, true1_5 }.
// A jump longer than the longest one takes several.
function joinedTrue1Cables(screenId) {
  const out = { true1_25: 0, true1_10: 0, true1_5: 0 };
  const kit = cableKit().true1;
  joinedCircuitJumps().filter(jump => jump.from.screenId === screenId).forEach(jump => {
    const length = cableUnit === 'm' ? jump.feet / FT_PER_M : jump.feet;
    const fits = ['true1_5', 'true1_10', 'true1_25'].find(size => length <= kit[size]);
    if(fits) out[fits]++;
    else out.true1_25 += Math.ceil(length / kit.true1_25);
  });
  return out;
}
