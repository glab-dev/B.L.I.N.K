// ==================== 3-PHASE LOAD BALANCING ====================
// Computes the actual per-leg (X / Y / Z) amperage for a line-to-line
// (two-leg) circuit distribution, plus a greedy auto-balance recommendation.
//
// Wiring model: each circuit is a 208 V line-to-line load that bridges TWO of
// the three legs. A 6-circuit SOCA rotates its circuits across the three
// leg-pairs (XY / YZ / ZX). Because each leg touches two pairs, per-leg current
// is the PHASOR sum of the branch currents on those pairs — not a plain sum.
//
// Shared by core/calculate.js (totals + PDF data) and layouts/power.js (canvas
// colouring + legend) so the two paths can never drift.

// --- Editable distro wiring constant --------------------------------------
// Maps a circuit's position within its 6-circuit SOCA (0-5) to the leg-pair it
// bridges. Default = standard 3-pair rotation, 2 circuits per pair per SOCA.
// CHANGE HERE if your distro/SOCA is wired with a different rotation.
const SOCA_LEG_PAIRS = ['XY', 'YZ', 'ZX', 'XY', 'YZ', 'ZX'];

// Branch-voltage angles (degrees) for a balanced 3-phase system, resistive PF.
// Branch current is taken in phase with its line-to-line voltage.
const PHASE_LEG_PAIR_ANGLES = { XY: 30, YZ: -90, ZX: 150 };

// Assigns every active panel to a circuit number (0-based), column by column,
// honouring custom per-panel circuit overrides. Extracted verbatim from the
// power-layout renderer (STEP 1-3) so the canvas and the load calc agree.
// Returns { panelToCircuit: Map<"c,r", circuitNum>, circuitCounts: Map<circuitNum, panelCount> }.
function assignCircuits(pw, ph, panelsPerCircuit, deletedPanels, customCircuitAssignments) {
  const orderedPanels = [];
  for (let c = 0; c < pw; c++) {
    for (let r = 0; r < ph; r++) {
      const panelKey = `${c},${r}`;
      if (!deletedPanels.has(panelKey)) {
        orderedPanels.push({
          key: panelKey,
          isCustom: customCircuitAssignments.has(panelKey),
          customCircuit: customCircuitAssignments.has(panelKey) ? customCircuitAssignments.get(panelKey) - 1 : null
        });
      }
    }
  }

  const usedCustomCircuits = new Set();
  orderedPanels.forEach(p => { if (p.isCustom) usedCustomCircuits.add(p.customCircuit); });

  const panelToCircuit = new Map();
  let autoCircuitCounter = 0;
  let panelsInCurrentAutoCircuit = 0;

  orderedPanels.forEach(panel => {
    if (panel.isCustom) {
      panelToCircuit.set(panel.key, panel.customCircuit);
    } else {
      while (usedCustomCircuits.has(autoCircuitCounter)) autoCircuitCounter++;
      panelToCircuit.set(panel.key, autoCircuitCounter);
      panelsInCurrentAutoCircuit++;
      if (panelsInCurrentAutoCircuit >= panelsPerCircuit) {
        autoCircuitCounter++;
        panelsInCurrentAutoCircuit = 0;
        while (usedCustomCircuits.has(autoCircuitCounter)) autoCircuitCounter++;
      }
    }
  });

  const circuitCounts = new Map();
  panelToCircuit.forEach(circuitNum => {
    circuitCounts.set(circuitNum, (circuitCounts.get(circuitNum) || 0) + 1);
  });

  return { panelToCircuit, circuitCounts };
}

// Maps each active panel to its SOCA group index (0-based). Extracted from the
// power-layout renderer (STEP 4): an explicit per-panel SOCA override wins,
// otherwise the circuit's natural group (6 circuits per SOCA).
function assignSocas(panelToCircuit, customSocaAssignments) {
  const panelToSoca = new Map();
  panelToCircuit.forEach((circuitNum, panelKey) => {
    const explicit = customSocaAssignments.get(panelKey);
    const socaIdx = (typeof explicit === 'number' && explicit >= 1) ? (explicit - 1) : Math.floor(circuitNum / 6);
    panelToSoca.set(panelKey, socaIdx);
  });
  return panelToSoca;
}

// Groups circuits by SOCA and computes per-circuit amps (circuit watts / volts).
// Returns a sorted array: [{ socaIdx, circuits: [{ circuit, amps }], totalAmps }].
// Counts panels per (SOCA, circuit) directly from the per-panel maps: circuit
// numbers can repeat across SOCAs (manual assignment numbers circuits within each
// SOCA), so keying on circuit alone would merge those SOCAs and inflate the counts.
// (circuitCounts is accepted for call-site symmetry but intentionally not used.)
// wattsByKey (optional, drawn screens with mixed panel sizes): each panel's own watts,
// used instead of panel count × perPanelW.
function computeSocaBreakdown(circuitCounts, panelToCircuit, panelToSoca, perPanelW, voltage, wattsByKey) {
  const Vll = voltage > 0 ? voltage : 208;

  const socaCircuits = new Map(); // socaIdx -> Map(circuit -> panelCount)
  panelToCircuit.forEach((circuitNum, panelKey) => {
    const s = panelToSoca.get(panelKey);
    const socaIdx = (typeof s === 'number') ? s : Math.floor(circuitNum / 6);
    if (!socaCircuits.has(socaIdx)) socaCircuits.set(socaIdx, new Map());
    const cm = socaCircuits.get(socaIdx);
    cm.set(circuitNum, (cm.get(circuitNum) || 0) + (wattsByKey ? wattsByKey.get(panelKey) : 1));
  });

  return [...socaCircuits.keys()].sort((a, b) => a - b).map(socaIdx => {
    const cm = socaCircuits.get(socaIdx);
    const circuits = [...cm.keys()].sort((a, b) => a - b).map(circuit => ({
      circuit,
      amps: (cm.get(circuit) * (wattsByKey ? 1 : perPanelW)) / Vll
    }));
    return { socaIdx, circuits, totalAmps: circuits.reduce((sum, c) => sum + c.amps, 0) };
  });
}

// The SOCA indices (0-based) a screen got from an explicit per-panel assignment, as
// opposed to the circuit's natural group. Keyed off panelToCircuit rather than the
// override map directly so deleted / out-of-grid panels are excluded — the result
// matches what assignSocas actually produced.
function explicitSocaIndices(panelToCircuit, customSocaAssignments) {
  const out = new Set();
  if (!customSocaAssignments) return out;
  panelToCircuit.forEach((circuitNum, panelKey) => {
    const explicit = customSocaAssignments.get(panelKey);
    if (typeof explicit === 'number' && explicit >= 1) out.add(explicit - 1);
  });
  return out;
}

// Column span, row span and circuit list of each SOCA, from the as-assigned per-panel maps.
// Returns a sorted array:
//   [{ socaIdx, firstCol, lastCol, firstRow, lastRow, colRows: [{col, firstRow, lastRow}], circuits }].
// The cable/gear paths used to re-derive this geometrically (soca s covers circuits
// s*6..s*6+5, hence columns s*6*columnsPerCircuit...), which ignores manual SOCA
// assignment entirely; deriving it from panelToSoca keeps them in step with the canvas.
// Rows are carried alongside the columns because a hand-assigned SOCA can start part way
// down a wall — the cable diagrams pin their feed point and bracket to the SOCA's own
// boundary row, and without these they fall back to the wall's top/bottom edge.
// colRows is per-column so a stepped SOCA feeds from the right row in the column it lands on.
function computeSocaSpans(panelToCircuit, panelToSoca) {
  const spans = new Map(); // socaIdx -> { firstCol, lastCol, firstRow, lastRow, byCol: Map, circuits: Set }
  panelToCircuit.forEach((circuitNum, panelKey) => {
    const s = panelToSoca ? panelToSoca.get(panelKey) : undefined;
    const socaIdx = (typeof s === 'number') ? s : Math.floor(circuitNum / 6);
    const parts = panelKey.split(',');
    const col = parseInt(parts[0], 10);
    const row = parseInt(parts[1], 10);
    if (!Number.isFinite(col) || !Number.isFinite(row)) return;
    let e = spans.get(socaIdx);
    if (!e) {
      e = { firstCol: col, lastCol: col, firstRow: row, lastRow: row, byCol: new Map(), circuits: new Set() };
      spans.set(socaIdx, e);
    }
    if (col < e.firstCol) e.firstCol = col;
    if (col > e.lastCol) e.lastCol = col;
    if (row < e.firstRow) e.firstRow = row;
    if (row > e.lastRow) e.lastRow = row;
    const cr = e.byCol.get(col);
    if (!cr) e.byCol.set(col, { firstRow: row, lastRow: row });
    else {
      if (row < cr.firstRow) cr.firstRow = row;
      if (row > cr.lastRow) cr.lastRow = row;
    }
    e.circuits.add(circuitNum);
  });

  return [...spans.keys()].sort((a, b) => a - b).map(socaIdx => {
    const e = spans.get(socaIdx);
    return {
      socaIdx,
      firstCol: e.firstCol,
      lastCol: e.lastCol,
      firstRow: e.firstRow,
      lastRow: e.lastRow,
      // Plain array (not a Map) so it survives the JSON round-trip into saved .led files
      colRows: [...e.byCol.keys()].sort((a, b) => a - b).map(col => ({
        col,
        firstRow: e.byCol.get(col).firstRow,
        lastRow: e.byCol.get(col).lastRow
      })),
      circuits: [...e.circuits].sort((a, b) => a - b)
    };
  });
}

// Per-circuit contributions for one screen, used for cross-screen SOCA sharing. Returns
// { wiringType, perCircuit: [{ customSoca, pair, amps }] } where customSoca is the explicit
// per-panel SOCA number (1-based) shared by the circuit's panels — or null when the circuit
// is auto-numbered (auto SOCAs never share) — pair is the as-wired leg / leg-pair token for
// the circuit's distro slot, and amps is the circuit's current. Reuses assignCircuits so the
// numbering matches the canvas and the per-screen load calc.
// wattsByKey (optional, drawn screens with mixed panel sizes): each panel's own watts.
function screenCircuitContributions(pw, ph, panelsPerCircuit, deletedPanels, customCircuit, customSoca, perPanelW, voltage, wiring, wattsByKey) {
  const Vll = voltage > 0 ? voltage : 208;
  const slots = (wiring && Array.isArray(wiring.slots) && wiring.slots.length) ? wiring.slots : SOCA_LEG_PAIRS;
  const wiringType = (wiring && wiring.type) ? wiring.type : 'pair';
  const cs = customSoca || new Map();

  const base = (typeof assignCircuits === 'function')
    ? assignCircuits(pw, ph, panelsPerCircuit, deletedPanels, customCircuit || new Map())
    : { panelToCircuit: new Map() };
  const panelToCircuit = base.panelToCircuit;

  const counts = new Map();      // circuit -> panel count (watts with wattsByKey)
  const circuitSoca = new Map(); // circuit -> explicit custom SOCA number (1-based)
  panelToCircuit.forEach((circuit, panelKey) => {
    counts.set(circuit, (counts.get(circuit) || 0) + (wattsByKey ? wattsByKey.get(panelKey) : 1));
    if (!circuitSoca.has(circuit)) {
      const explicit = cs.get(panelKey);
      if (typeof explicit === 'number' && explicit >= 1) circuitSoca.set(circuit, explicit);
    }
  });

  const perCircuit = [...counts.keys()].sort((a, b) => a - b).map(circuit => ({
    customSoca: circuitSoca.has(circuit) ? circuitSoca.get(circuit) : null,
    pair: slots[((circuit % slots.length) + slots.length) % slots.length],
    amps: (counts.get(circuit) * (wattsByKey ? 1 : perPanelW)) / Vll
  }));

  return { wiringType, perCircuit };
}

// Resolves one screen's power inputs from its saved `data`, centralizing the per-screen
// derivation (Set/Map coercion, panel-spec -> perPanelW, breaker -> panelsPerCircuit, wiring)
// so the cross-screen Share-Distro passes don't each re-derive it. perPanelW honours the
// screen's own powerType. Returns null when the screen has no usable grid/panel.
// customCircuit / customSoca are the numbers in force: with joined circuits (core/joined-runs.js)
// they come from that plan, unless `typedOnly` asks for just what was typed.
function resolveScreenPowerInputs(data, typedOnly) {
  if (!data) return null;
  // Drawn screens: cell-grid inputs with each panel's own watts (layouts/free-power.js)
  if (typeof isFreeScreen === 'function' && isFreeScreen(data)) return freeScreenPowerInputs(data);
  const pw = data.panelsWide || 0, ph = data.panelsHigh || 0;
  if (pw <= 0 || ph <= 0) return null;
  const panels = (typeof getAllPanels === 'function') ? getAllPanels() : {};
  const panel = panels[data.panelType || 'CB5_MKII'];
  if (!panel) return null;
  const perPanelW = (data.powerType || 'max') === 'max' ? (panel.power_max_w || 0) : (panel.power_avg_w || panel.power_max_w * 0.5 || 0);
  const voltage = parseInt(data.voltage) || 208;
  const breaker = parseInt(data.breaker) || 20;
  const userMax = parseInt(data.maxPanelsPerCircuit);
  const derate = data.derate ? 0.8 : 1.0;
  const panelsPerCircuit = userMax > 0 ? userMax : Math.max(1, Math.floor((voltage * breaker * derate) / (perPanelW || 1)));
  const toSet = v => v instanceof Set ? v : new Set(Array.isArray(v) ? v : (v && v[Symbol.iterator] ? [...v] : []));
  const toMap = v => v instanceof Map ? v : new Map(Array.isArray(v) ? v : (v && v.entries ? [...v.entries()] : []));
  const joined = typedOnly ? null : joinedPowerMapsForData(data);
  return {
    pw, ph, panelsPerCircuit,
    deletedPanels: toSet(data.deletedPanels),
    customCircuit: joined ? joined.circuit : toMap(data.customCircuitAssignments),
    customSoca: joined ? joined.soca : toMap(data.customSocaAssignments),
    perPanelW, voltage,
    wiring: (typeof resolveDistroWiring === 'function') ? resolveDistroWiring(voltage) : null,
    phase: parseInt(data.phase) || 1
  };
}

// "Balanced" re-circuiting (power-layout view only). Panels keep their grid position
// AND their circuit membership (no splitting, no recounting) — so a wall that was
// manually circuited into N SOCAs keeps those exact circuits. It starts from the
// AS-WIRED circuits + SOCAs (honouring manual customCircuit/customSoca), keeps full
// SOCAs (6 circuits = 2 per leg = already balanced) exactly as wired, and only
// re-assigns the circuits in a NON-full SOCA to the lightest legs — i.e. "cut a
// circuit on the heavy leg, use a circuit on the light leg instead", laid out
// ascending so the resistor colours go up. Circuits are numbered soca*6 + slot via
// the distro slot->leg map, so the renderer colours by slot and groups by soca.
// Returns a Map(panelKey -> circuitNumber). `slots` is resolveDistroWiring(voltage).slots.
// `initialLoad` ({ leg -> watts }) seeds the running leg load, so a screen sharing a distro
// with others balances against what the earlier SOCAs already put on the legs instead of
// starting from zero. `perPanelW` converts panel counts to watts so screens with different
// panel types are comparable; both are optional and omitting them reproduces the original
// single-screen behaviour exactly (load starts at 0, weights are panel counts).
// `wattsByKey` (optional, drawn screens with mixed panel sizes) weighs each circuit by its
// panels' own watts instead of panel count × perPanelW.
function balanceCircuitsByLeg(pw, ph, maxPerCircuit, deletedPanels, slots, customCircuit, customSoca, initialLoad, perPanelW, wattsByKey) {
  const max = maxPerCircuit > 0 ? maxPerCircuit : 6;
  const out = new Map();
  const wiring = (slots && slots.length === 6) ? slots : ['XY', 'YZ', 'ZX', 'XY', 'YZ', 'ZX'];
  const cc = customCircuit || new Map();
  const cs = customSoca || new Map();
  const wPer = wattsByKey ? 1 : ((typeof perPanelW === 'number' && perPanelW > 0) ? perPanelW : 1);

  // As-wired structure (respects manual circuit + SOCA assignments) — the same the
  // canvas shows in As-Wired mode.
  const base = (typeof assignCircuits === 'function')
    ? assignCircuits(pw, ph, max, deletedPanels, cc)
    : { panelToCircuit: new Map() };
  const panelToCircuit = base.panelToCircuit;
  const panelToSoca = (typeof assignSocas === 'function') ? assignSocas(panelToCircuit, cs) : new Map();

  // Group each panel into (soca, slot) where slot = circuit % 6, preserving the
  // existing circuit membership and column-major order.
  const socaSlots = new Map(); // soca -> Map(slot -> [panelKey])
  for (let c = 0; c < pw; c++) {
    for (let r = 0; r < ph; r++) {
      const k = `${c},${r}`;
      if (deletedPanels.has(k)) continue;
      const ci = panelToCircuit.get(k);
      if (ci === undefined) continue;
      const soca = panelToSoca.has(k) ? panelToSoca.get(k) : Math.floor(ci / 6);
      const slot = ((ci % 6) + 6) % 6;
      if (!socaSlots.has(soca)) socaSlots.set(soca, new Map());
      const sm = socaSlots.get(soca);
      if (!sm.has(slot)) sm.set(slot, []);
      sm.get(slot).push(k);
    }
  }

  // leg token -> its slot indices (e.g. grouped: XY->[0,1]); distinct tokens in order.
  const legSlots = {}; const tokens = [];
  wiring.forEach((t, i) => { if (!legSlots[t]) { legSlots[t] = []; tokens.push(t); } legSlots[t].push(i); });
  const load = {}; tokens.forEach(t => load[t] = (initialLoad && typeof initialLoad[t] === 'number') ? initialLoad[t] : 0);

  // Process SOCAs in order. Full SOCA (6 circuits) -> keep each circuit's slot. Partial
  // SOCA -> reassign its circuits to the lightest legs, then lay the chosen slots out
  // ascending so the colours still go up.
  [...socaSlots.keys()].sort((a, b) => a - b).forEach(soca => {
    const sm = socaSlots.get(soca);
    const circuits = [...sm.keys()].sort((a, b) => a - b)
      .map(slot => ({ panels: sm.get(slot), count: wattsByKey ? sm.get(slot).reduce((w, k) => w + wattsByKey.get(k), 0) : sm.get(slot).length }));
    if (circuits.length >= 6) {
      // Full SOCA: keep each circuit on its as-wired slot so the resistor colours stay
      // in column order (1-6). A full SOCA already uses all three leg-pairs (2 each), so
      // re-circuiting it would scramble the colours for little/no balance gain — only
      // partial SOCAs are re-circuited below.
      circuits.forEach((circ, slot) => {
        circ.panels.forEach(k => out.set(k, soca * 6 + slot));
        load[wiring[slot]] += circ.count * wPer;
      });
    } else {
      const usedPerLeg = {}; tokens.forEach(t => usedPerLeg[t] = 0);
      const tmpLoad = {}; tokens.forEach(t => tmpLoad[t] = load[t]);
      const chosenSlots = [];
      const slotOf = new Map(); // circuit -> the slot it was balanced onto
      [...circuits].sort((a, b) => b.count - a.count).forEach(circ => {
        let L = null;
        tokens.forEach(t => {
          if (usedPerLeg[t] < legSlots[t].length && (L === null || tmpLoad[t] < tmpLoad[L])) L = t;
        });
        if (L === null) L = tokens[0];
        const chosen = legSlots[L][usedPerLeg[L]++];
        chosenSlots.push(chosen);
        slotOf.set(circ, chosen);
        tmpLoad[L] += circ.count * wPer;
      });
      chosenSlots.sort((a, b) => a - b);
      circuits.forEach((circ, i) => {
        // Equal-weight circuits take the chosen slots in ascending order so the colours go
        // up. Drawn screens' circuits weigh different watts, so each keeps its own slot.
        const slot = wattsByKey ? slotOf.get(circ) : chosenSlots[i];
        circ.panels.forEach(k => out.set(k, soca * 6 + slot));
        load[wiring[slot]] += circ.count * wPer;
      });
    }
  });
  return out;
}

// Resolves which circuit layout the "Balanced" toggle should actually use. Computes
// both the as-wired layout and the greedy re-circuited (balanced) layout, and keeps
// the balanced one only if its imbalance is strictly LOWER — so toggling Phase Balance
// can never RAISE the imbalance (it falls back to as-wired otherwise). Both the load
// legend (core/calculate.js) and the power canvas (layouts/power.js) call this so they
// always agree on the choice. `wiring` is resolveDistroWiring(voltage) ({ type, slots }).
// Returns { useBalanced, panelToCircuit, circuitCounts, phaseBalance }.
// `wattsByKey` (optional, drawn screens): each panel's own watts; the phase balance is then
// computed from circuit watts (1 W per unit) instead of counts × perPanelW.
function resolveBalancedCircuits(pw, ph, panelsPerCircuit, deletedPanels, wiring, customCircuit, customSoca, perPanelW, voltage, wattsByKey) {
  const slots = (wiring && Array.isArray(wiring.slots)) ? wiring.slots : null;
  const loadPerUnit = wattsByKey ? 1 : perPanelW;

  // As-wired layout + its imbalance.
  const aswired = assignCircuits(pw, ph, panelsPerCircuit, deletedPanels, customCircuit);
  const aswiredPb = computePhaseBalance(wattsByKey ? circuitWattsOf(aswired.panelToCircuit, wattsByKey) : aswired.circuitCounts, loadPerUnit, voltage, 'aswired', wiring);

  // Balanced layout (greedy re-circuiting onto lighter legs); its circuit numbers
  // already encode the distro slot/leg, so feed the counts through the as-wired path.
  const balMap = balanceCircuitsByLeg(pw, ph, panelsPerCircuit, deletedPanels, slots, customCircuit, customSoca, undefined, undefined, wattsByKey);
  const balCounts = new Map();
  balMap.forEach(ci => balCounts.set(ci, (balCounts.get(ci) || 0) + 1));
  const balancedPb = computePhaseBalance(wattsByKey ? circuitWattsOf(balMap, wattsByKey) : balCounts, loadPerUnit, voltage, 'aswired', wiring);

  const useBalanced = balancedPb.imbalancePct < aswiredPb.imbalancePct;
  return useBalanced
    ? { useBalanced: true, panelToCircuit: balMap, circuitCounts: balCounts, phaseBalance: balancedPb, aswiredImbalancePct: aswiredPb.imbalancePct }
    : { useBalanced: false, panelToCircuit: aswired.panelToCircuit, circuitCounts: aswired.circuitCounts, phaseBalance: aswiredPb, aswiredImbalancePct: aswiredPb.imbalancePct };
}

// Circuit -> summed watts of its panels, for drawn screens whose panels draw different watts.
function circuitWattsOf(panelToCircuit, wattsByKey) {
  const out = new Map();
  panelToCircuit.forEach((ci, k) => out.set(ci, (out.get(ci) || 0) + wattsByKey.get(k)));
  return out;
}

// ---- Shared-distro (group) phase balancing ----
// One physical distro carries every screen with Share Distro on, so the legs that matter are
// the distro's, not each screen's. These helpers chain the balancing across the group in SOCA
// order — the screen on SOCA C balances against what SOCAs A and B already put on the legs —
// and judge the result on the GROUP's imbalance rather than any one screen's.

// Watts each leg-pair carries, given a screen's circuit counts and its distro wiring.
function legWattsFromCircuits(circuitCounts, slots, perPanelW) {
  const wiring = (slots && slots.length === 6) ? slots : SOCA_LEG_PAIRS;
  const out = {};
  wiring.forEach(t => { if (out[t] === undefined) out[t] = 0; });
  circuitCounts.forEach((count, circuit) => {
    const t = wiring[((circuit % 6) + 6) % 6];
    out[t] = (out[t] || 0) + count * perPanelW;
  });
  return out;
}

// Combined per-leg amps + imbalance for a set of screens sharing one distro.
// entries = [{ circuitCounts, perPanelW, voltage, wiring }].
function groupLegImbalance(entries) {
  const pairW = { XY: 0, YZ: 0, ZX: 0 };
  const singleW = { X: 0, Y: 0, Z: 0 };
  entries.forEach(e => {
    const pb = computePhaseBalance(e.circuitCounts, e.perPanelW, e.voltage, 'aswired', e.wiring);
    (pb.perCircuit || []).forEach(c => {
      if (pairW[c.pair] !== undefined) pairW[c.pair] += c.amps;
      else if (singleW[c.pair] !== undefined) singleW[c.pair] += c.amps;
    });
  });
  const phasor = legAmpsFromPairWatts(pairW, 1);
  const la = { X: phasor.X + singleW.X, Y: phasor.Y + singleW.Y, Z: phasor.Z + singleW.Z };
  const arr = [la.X, la.Y, la.Z];
  const peak = Math.max(...arr), min = Math.min(...arr);
  return { legAmps: la, peakLeg: peak, imbalancePct: peak > 0 ? ((peak - min) / peak) * 100 : 0 };
}

// Balance a whole shared-distro group at once.
// members = [{ screenId, pw, ph, panelsPerCircuit, deletedPanels, customCircuit, customSoca,
//              perPanelW, voltage, wiring, balance }] already sorted into SOCA order.
// `balance` false means the screen is on the distro (so it contributes load) but keeps its
// as-wired circuits. Returns { useBalanced, byScreen: Map<screenId, {panelToCircuit,
// circuitCounts}>, imbalancePct, aswiredImbalancePct }. The balanced layout is adopted only
// when the GROUP's imbalance drops, so the toggle can never make the distro worse.
function resolveGroupBalancedCircuits(members) {
  const list = members || [];
  const aswiredByScreen = new Map();
  const balancedByScreen = new Map();
  const load = {}; // running leg watts across the group, in SOCA order

  list.forEach(m => {
    const aswired = assignCircuits(m.pw, m.ph, m.panelsPerCircuit, m.deletedPanels, m.customCircuit);
    // Drawn screens (wattsByKey) also carry circuitWatts: their panels draw different watts
    const withWatts = e => (m.wattsByKey ? Object.assign(e, { circuitWatts: circuitWattsOf(e.panelToCircuit, m.wattsByKey) }) : e);
    aswiredByScreen.set(m.screenId, withWatts({ panelToCircuit: aswired.panelToCircuit, circuitCounts: aswired.circuitCounts }));

    let entry;
    if (m.balance) {
      const slots = (m.wiring && Array.isArray(m.wiring.slots)) ? m.wiring.slots : null;
      const balMap = balanceCircuitsByLeg(m.pw, m.ph, m.panelsPerCircuit, m.deletedPanels, slots, m.customCircuit, m.customSoca, load, m.perPanelW, m.wattsByKey);
      const balCounts = new Map();
      balMap.forEach(ci => balCounts.set(ci, (balCounts.get(ci) || 0) + 1));
      entry = withWatts({ panelToCircuit: balMap, circuitCounts: balCounts });
    } else {
      entry = withWatts({ panelToCircuit: aswired.panelToCircuit, circuitCounts: aswired.circuitCounts });
    }
    balancedByScreen.set(m.screenId, entry);

    // Carry this screen's contribution forward so the next SOCA sees it
    const contrib = legWattsFromCircuits(entry.circuitWatts || entry.circuitCounts, (m.wiring && m.wiring.slots) || null, entry.circuitWatts ? 1 : m.perPanelW);
    Object.keys(contrib).forEach(t => { load[t] = (load[t] || 0) + contrib[t]; });
  });

  const toEntries = byScreen => list.map(m => {
    const e = byScreen.get(m.screenId);
    return {
      circuitCounts: e.circuitWatts || e.circuitCounts,
      perPanelW: e.circuitWatts ? 1 : m.perPanelW, voltage: m.voltage, wiring: m.wiring
    };
  });
  const aswiredPb = groupLegImbalance(toEntries(aswiredByScreen));
  const balancedPb = groupLegImbalance(toEntries(balancedByScreen));

  const useBalanced = balancedPb.imbalancePct < aswiredPb.imbalancePct;
  return {
    useBalanced,
    byScreen: useBalanced ? balancedByScreen : aswiredByScreen,
    imbalancePct: useBalanced ? balancedPb.imbalancePct : aswiredPb.imbalancePct,
    aswiredImbalancePct: aswiredPb.imbalancePct
  };
}

// Build the group from live app state and solve it. Every Share Distro screen is on the
// distro so all of them contribute load, but only those with Phase Balance on get
// re-circuited. Screens are ordered by the SOCA they actually occupy (the shared-distro
// label plan), so "the screen on SOCA C" balances against SOCAs A and B before it.
// Returns null when there is no shared-distro group, or none of it is being balanced.
function sharedDistroBalancedPlan() {
  if (typeof screens === 'undefined' || typeof sharedDistroGroupIds !== 'function') return null;
  const joined = joinedPowerPlan();
  if (joined) return joinedBalancedPlan(joined);
  const ids = sharedDistroGroupIds();
  if (ids.length === 0) return null;

  // The current screen's saved data lags the DOM — calculate() renders before
  // saveCurrentScreenData() runs — so its panel overrides come from the live globals, the
  // same reason sharedDistroLabelPlan() takes a liveOverride. Without this a manual Assign
  // SOCA #/Circuit # on the current screen wouldn't reach the group plan until the screen
  // data was saved, and the power canvas would keep drawing the previous circuits.
  const liveCur = (typeof currentScreenId !== 'undefined' && screens[currentScreenId]) ? currentScreenId : null;
  const liveDeleted = (typeof deletedPanels !== 'undefined') ? deletedPanels : new Set();
  const liveCircuit = (typeof customCircuitAssignments !== 'undefined') ? customCircuitAssignments : new Map();
  const liveSoca = (typeof customSocaAssignments !== 'undefined') ? customSocaAssignments : new Map();

  // Same live grouping for the ordering below — the SOCA a screen occupies decides which
  // legs it balances against, so a freshly assigned SOCA has to be visible to it.
  let liveOverride = null;
  if (liveCur) {
    const li = resolveScreenPowerInputs(screens[liveCur].data);
    if (li) {
      const { panelToCircuit } = assignCircuits(li.pw, li.ph, li.panelsPerCircuit, li.isFree ? li.deletedPanels : liveDeleted, liveCircuit);
      const p2s = assignSocas(panelToCircuit, liveSoca);
      liveOverride = {
        screenId: liveCur,
        distinct: [...new Set([...p2s.values()])].sort((a, b) => a - b),
        explicit: explicitSocaIndices(panelToCircuit, liveSoca)
      };
    }
  }

  // Order by each screen's lowest global SOCA number. Uses the recomputed plan rather than
  // any screen's cached map so the ordering is consistent for every member.
  const plan = (typeof sharedDistroLabelPlan === 'function') ? sharedDistroLabelPlan(liveOverride) : null;
  const startLabel = id => {
    const m = plan && plan.get(id);
    if (!m || m.size === 0) return Number.MAX_SAFE_INTEGER;
    return Math.min(...m.values());
  };

  const members = [];
  ids.forEach(id => {
    const data = screens[id] && screens[id].data;
    if (!data) return;
    const inp = resolveScreenPowerInputs(data);
    if (!inp || inp.phase !== 3) return;
    // The CB5 half rows are extra grid rows — match the power canvases. Drawn screens have
    // none; their deleted cells come from the drawn panels, not the grid's live Set.
    const _half = inp.isFree ? { top: 0, bottom: 0 } : getCB5HalfRows(data, data.panelType || 'CB5_MKII');
    const effectivePh = inp.ph + _half.top + _half.bottom;
    const _halfCols = inp.isFree ? { left: 0, right: 0 } : getHalfCols(data, data.panelType || 'CB5_MKII');
    members.push({
      screenId: id,
      pw: inp.pw + _halfCols.left + _halfCols.right,
      ph: effectivePh,
      panelsPerCircuit: inp.panelsPerCircuit,
      deletedPanels: (id === liveCur && !inp.isFree) ? liveDeleted : inp.deletedPanels,
      customCircuit: (id === liveCur) ? liveCircuit : inp.customCircuit,
      customSoca: (id === liveCur) ? liveSoca : inp.customSoca,
      perPanelW: inp.perPanelW,
      wattsByKey: inp.wattsByKey,
      voltage: inp.voltage,
      wiring: inp.wiring,
      balance: !!data.phaseBalance,
      order: startLabel(id)
    });
  });

  if (members.length === 0 || !members.some(m => m.balance)) return null;
  members.sort((a, b) => a.order - b.order);
  return resolveGroupBalancedCircuits(members);
}

// Per-leg line-current magnitudes from the watts on each leg-pair (delta load).
// P = { XY, YZ, ZX } watts. Returns { X, Y, Z } amps.
function legAmpsFromPairWatts(P, Vll) {
  const toRad = d => d * Math.PI / 180;
  const branch = {};
  ['XY', 'YZ', 'ZX'].forEach(k => {
    const mag = (P[k] || 0) / Vll;            // branch current magnitude
    const a = toRad(PHASE_LEG_PAIR_ANGLES[k]);
    branch[k] = { re: mag * Math.cos(a), im: mag * Math.sin(a) };
  });
  const sub = (a, b) => ({ re: a.re - b.re, im: a.im - b.im });
  const mag = z => Math.sqrt(z.re * z.re + z.im * z.im);
  // Kirchhoff at each delta node.
  return {
    X: mag(sub(branch.XY, branch.ZX)),
    Y: mag(sub(branch.YZ, branch.XY)),
    Z: mag(sub(branch.ZX, branch.YZ))
  };
}

// Main entry. circuitCounts: Map<circuitNum, panelCount>; perPanelW: watts per
// panel; voltage: circuit volts; mode: 'aswired' | 'balanced'; wiring:
// { type:'single'|'pair', slots:[6 tokens] } (defaults to the two-leg SOCA
// rotation). 'single' = 120 V line-to-neutral (each circuit on one leg, per-leg
// amps are a plain sum); 'pair' = 208 V line-to-line (two legs, phasor sum).
// Returns per-leg amps, imbalance %, per-circuit token, and a re-patch
// recommendation (how to reach the greedy-balanced wiring from as-wired).
function computePhaseBalance(circuitCounts, perPanelW, voltage, mode, wiring) {
  const Vll = voltage > 0 ? voltage : 208;
  const w = (wiring && Array.isArray(wiring.slots) && wiring.slots.length)
    ? wiring : { type: 'pair', slots: SOCA_LEG_PAIRS };
  const isSingle = w.type === 'single';
  const groups = isSingle ? ['X', 'Y', 'Z'] : ['XY', 'YZ', 'ZX'];
  const slots = w.slots;

  const circuits = [...circuitCounts.keys()].sort((a, b) => a - b)
    .map(num => ({ num, watts: circuitCounts.get(num) * perPanelW }));

  // As-wired: token follows the distro rotation by circuit position.
  const aswired = new Map();
  circuits.forEach(c => { aswired.set(c.num, slots[c.num % slots.length]); });

  // Balanced: greedy — heaviest circuit first onto the lightest group.
  const balanced = new Map();
  const greedyWatts = {};
  groups.forEach(g => { greedyWatts[g] = 0; });
  [...circuits].sort((a, b) => b.watts - a.watts).forEach(c => {
    let lightest = groups[0];
    groups.forEach(g => { if (greedyWatts[g] < greedyWatts[lightest]) lightest = g; });
    balanced.set(c.num, lightest);
    greedyWatts[lightest] += c.watts;
  });

  const normMode = (mode === 'balanced') ? 'balanced' : 'aswired';
  const active = (normMode === 'balanced') ? balanced : aswired;

  const imbalanceOf = (assignment) => {
    let legs;
    if (isSingle) {
      // Line-to-neutral: each circuit's full load sits on its one leg.
      const lw = { X: 0, Y: 0, Z: 0 };
      circuits.forEach(c => { const g = assignment.get(c.num); if (lw[g] !== undefined) lw[g] += c.watts; });
      legs = { X: lw.X / Vll, Y: lw.Y / Vll, Z: lw.Z / Vll };
    } else {
      // Line-to-line: phasor sum of the branch currents on each leg.
      const pw = { XY: 0, YZ: 0, ZX: 0 };
      circuits.forEach(c => { const g = assignment.get(c.num); if (pw[g] !== undefined) pw[g] += c.watts; });
      legs = legAmpsFromPairWatts(pw, Vll);
    }
    const arr = [legs.X, legs.Y, legs.Z];
    const peak = Math.max(...arr), min = Math.min(...arr);
    return { legAmps: legs, peakLeg: peak, imbalancePct: peak > 0 ? ((peak - min) / peak) * 100 : 0 };
  };

  const activeStats = imbalanceOf(active);
  const balancedStats = imbalanceOf(balanced);

  // Recommendation: circuits whose leg-pair would change going as-wired -> balanced.
  const recommendation = [];
  if (normMode !== 'balanced') {
    circuits.forEach(c => {
      const from = aswired.get(c.num), to = balanced.get(c.num);
      if (from !== to) recommendation.push({ circuit: c.num, fromPair: from, toPair: to });
    });
  }

  const perCircuit = circuits.map(c => ({
    circuit: c.num,
    pair: active.get(c.num),
    amps: c.watts / Vll
  }));

  return {
    mode: normMode,
    voltage: Vll,
    wiringType: w.type,
    legAmps: activeStats.legAmps,
    peakLeg: activeStats.peakLeg,
    imbalancePct: activeStats.imbalancePct,
    balancedImbalancePct: balancedStats.imbalancePct,
    perCircuit,
    recommendation
  };
}
