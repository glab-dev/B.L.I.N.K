// ==================== POWER LAYOUT RENDERER ====================
// Renders the power (circuit/SOCA grouping) layout view.
// Called by generateLayout() dispatcher in index.html.

// ==================== LABEL PLACEMENT ====================
// Places an upright label (lines, one above the other) in rect without covering any of the boxes in
// `clear`: { lines, size, x, y }, x / y being its middle. It stays in the middle at `size` if that is
// clear, and otherwise goes where it can be biggest, on one line if that helps. Boxes are
// { left, top, right, bottom }. null when there is no clear spot.
function placeLabelClearOf(ctx, lines, size, lineHeight, rect, clear) {
  const em = text => ctx.measureText(text).width / 100; // the font is at 100px
  const shapes = [lines].concat(lines.length > 1 ? [[lines.join(' ')]] : []).map(shape => ({ lines: shape, widths: shape.map(em) }));
  // Each line's box, with its black edge, at least `edge` inside rect
  const fits = (shape, fs, x, y, edge) => shape.widths.every((w, i) => {
    const half = (w / 2 + 0.1) * fs, mid = y + (i - (shape.lines.length - 1) / 2) * lineHeight * fs;
    const box = { left: x - half, right: x + half, top: mid - 0.48 * fs, bottom: mid + 0.48 * fs };
    return box.left >= rect.left + edge && box.right <= rect.right - edge && box.top >= rect.top + edge && box.bottom <= rect.bottom - edge &&
      !clear.some(b => b.left < box.right && b.right > box.left && b.top < box.bottom && b.bottom > box.top);
  });
  const cx = (rect.left + rect.right) / 2, cy = (rect.top + rect.bottom) / 2;
  if(fits(shapes[0], size, cx, cy, -1)) return { lines, size, x: cx, y: cy };

  const STEPS = 12; // places to try each way from the middle
  let best = null;
  shapes.forEach(shape => {
    for(let fs = size; fs >= 6; fs -= Math.max(0.5, fs * 0.04)) {
      if(best && fs <= best.score) break;
      for(let i = -STEPS; i <= STEPS; i++) {
        for(let j = -STEPS; j <= STEPS; j++) {
          // Staying near the middle is worth a smaller label
          const score = fs * (1 - 0.5 * Math.hypot(i, j) / STEPS);
          if(best && score <= best.score) continue;
          const x = cx + (i / STEPS) * (rect.right - rect.left) / 2, y = cy + (j / STEPS) * (rect.bottom - rect.top) / 2;
          if(fits(shape, fs, x, y, fs * 0.05)) best = { lines: shape.lines, size: fs, x, y, score };
        }
      }
    }
  });
  return best;
}

// ==================== SOCA OVERLAY (shared) ====================
// Draws each SOCA's neon perimeter outline and its rotated "SOCA n" label over an
// already-painted panel grid. Shared by the Complex power canvas (renderPowerLayout,
// below) and the Combined power canvas (renderCombinedPowerLayout in nav/combined.js)
// so the two can never drift apart. Cell coordinates are grid-relative; offsetX/offsetY
// place the grid on the target canvas.
function drawSocaOverlay(ctx, o) {
  const { panelToCircuit, panelToSoca, deletedPanels,
          panelWidth, rowGeo,
          offsetX, offsetY, outlineLineWidth, socaLabelIdx } = o;
  // labelFor/labelColor let another view reuse this grouping + diagonal-label
  // geometry with its own text — the combined data layout labels distribution
  // boxes with it. Omitted everywhere else, so SOCA behaviour is unchanged.
  const _labelFor = (typeof o.labelFor === 'function') ? o.labelFor : null;
  const _labelColor = o.labelColor || '#10b981';
  // SOCA groups are usually wide column spans, so a diagonal label reads well.
  // Tall narrow groups (a single screen on the data canvas) rotate almost
  // vertical, so callers can ask for a horizontal label instead.
  const _labelDiagonal = (o.labelDiagonal !== false);
  // Below this font size the outlined grey letters blur together, so the label is drawn
  // as coloured letters with a black edge instead. Off (0) unless a caller asks.
  const _plateBelow = o.labelPlateBelow || 0;
  // Optional largest label size, so a canvas of walls of different sizes draws its labels
  // alike: each still shrinks to fit a wall too small for it
  const _labelMax = o.labelMaxSize || 120;
  // Optional: an upright label well under the largest size for its group turns to read upward
  // when it fits bigger that way, e.g. a SOCA one column wide
  const _labelTurn = !!o.labelTurn && !_labelDiagonal;
  // Optional (panelKey) -> true when an empty/deleted hole is NOT free for the label —
  // on the combined canvas another screen placed over the hole is drawn there.
  const _holeBlocked = (typeof o.holeBlocked === 'function') ? o.holeBlocked : null;
  // Optional boxes an upright label must not cover: the port numbers on the data canvas
  const _keepClear = o.keepClear || null;
  const _drawOutlines = !!o.drawOutlines;
  const _labelsOn     = !!o.drawLabels;
  if (!panelToCircuit || (!_drawOutlines && !_labelsOn)) return;
  // Group active panels by SOCA index. Works for both custom and default (circuit-grouped) cases.
  const socaPanels = new Map(); // socaIdx -> Set("c,r")
  if (typeof panelToCircuit !== 'undefined') {
    panelToCircuit.forEach((circuitNum, panelKey) => {
      if (deletedPanels.has(panelKey)) return;
      const socaIdx = panelToSoca.has(panelKey) ? panelToSoca.get(panelKey) : Math.floor(circuitNum / 6);
      if (!socaPanels.has(socaIdx)) socaPanels.set(socaIdx, new Set());
      socaPanels.get(socaIdx).add(panelKey);
    });
  }

  // Map every occupied cell -> its SOCA, so a SOCA's diagonal label can span
  // across deleted/empty columns yet never paint over another SOCA's panels.
  const _cellOwner = new Map();
  socaPanels.forEach((cellSet, idx) => cellSet.forEach(k => _cellOwner.set(k, idx)));

  const _socaOutlinePalette = ['#ff10f0', '#39ff14', '#00aaff'].map(function(h){
    return greyscalePrintMode ? toGreyscale(h) : (ecoPrintMode ? toPastelColor(h) : h);
  });
  const socaColorIdx = new Map();
  if (_drawOutlines) {
    // Reverse lookup: panelKey -> socaIdx
    const cellToSoca = new Map();
    socaPanels.forEach((cellSet, idx) => cellSet.forEach(k => cellToSoca.set(k, idx)));

    // Build SOCA-to-SOCA adjacency (4-neighbor) for graph coloring.
    const socaAdj = new Map();
    socaPanels.forEach((_, idx) => socaAdj.set(idx, new Set()));
    cellToSoca.forEach((socaIdx, panelKey) => {
      const [c, r] = panelKey.split(',').map(Number);
      [[c,r-1],[c,r+1],[c-1,r],[c+1,r]].forEach(([nc, nr]) => {
        const nSoca = cellToSoca.get(`${nc},${nr}`);
        if (nSoca === undefined || nSoca === socaIdx) return;
        socaAdj.get(socaIdx).add(nSoca);
      });
    });

    // Greedy 3-color: order SOCAs by descending degree, assign lowest free color.
    const orderedSocas = [...socaPanels.keys()].sort((a, b) => {
      const da = socaAdj.get(b).size - socaAdj.get(a).size;
      return da !== 0 ? da : a - b;
    });
    orderedSocas.forEach(idx => {
      const used = new Set();
      socaAdj.get(idx).forEach(n => {
        if (socaColorIdx.has(n)) used.add(socaColorIdx.get(n));
      });
      let pick = 0;
      while (used.has(pick)) pick++;
      socaColorIdx.set(idx, pick % _socaOutlinePalette.length);
    });
  }

  socaPanels.forEach((cellSet, socaIdx) => {
    // Collect (c,r) and find bounding box for label placement.
    let minC = Infinity, maxC = -Infinity, minR = Infinity, maxR = -Infinity;
    cellSet.forEach(k => {
      const [cc, rr] = k.split(',').map(Number);
      if (cc < minC) minC = cc; if (cc > maxC) maxC = cc;
      if (rr < minR) minR = rr; if (rr > maxR) maxR = rr;
    });

    // ----- Outline: trace perimeter edges of the panel union (inset so adjacent SOCAs show side-by-side) -----
    if (_drawOutlines) {
      const inset = outlineLineWidth / 2;
      const segments = []; // [x1,y1,x2,y2]
      cellSet.forEach(k => {
        const [c, r] = k.split(',').map(Number);
        const ph_ = rowGeo.h(r);
        const x = c * panelWidth + offsetX;
        const y = rowGeo.y(r) + offsetY;
        const hasTop   = cellSet.has(`${c},${r-1}`);
        const hasBot   = cellSet.has(`${c},${r+1}`);
        const hasLeft  = cellSet.has(`${c-1},${r}`);
        const hasRight = cellSet.has(`${c+1},${r}`);
        if (!hasTop)   segments.push([x + (hasLeft?0:inset), y + inset,         x + panelWidth - (hasRight?0:inset), y + inset]);
        if (!hasBot)   segments.push([x + (hasLeft?0:inset), y + ph_ - inset,   x + panelWidth - (hasRight?0:inset), y + ph_ - inset]);
        if (!hasLeft)  segments.push([x + inset,             y + (hasTop?0:inset), x + inset,                          y + ph_ - (hasBot?0:inset)]);
        if (!hasRight) segments.push([x + panelWidth - inset, y + (hasTop?0:inset), x + panelWidth - inset,            y + ph_ - (hasBot?0:inset)]);
      });

      // Chain segments into continuous polylines so corner joins are mitered
      // by the canvas — drawing each segment as its own sub-path produces
      // visible micro-gaps at joints when scaled up for hi-res capture.
      const ptKey = (x, y) => x.toFixed(2) + ',' + y.toFixed(2);
      const endpointMap = new Map(); // key -> [segmentIndex, ...]
      segments.forEach((s, i) => {
        const k1 = ptKey(s[0], s[1]);
        const k2 = ptKey(s[2], s[3]);
        if (!endpointMap.has(k1)) endpointMap.set(k1, []);
        if (!endpointMap.has(k2)) endpointMap.set(k2, []);
        endpointMap.get(k1).push(i);
        endpointMap.get(k2).push(i);
      });
      const used = new Array(segments.length).fill(false);
      const polylines = [];
      for (let i = 0; i < segments.length; i++) {
        if (used[i]) continue;
        used[i] = true;
        const s = segments[i];
        const points = [[s[0], s[1]], [s[2], s[3]]];
        // Extend forward (from points[last]) then backward (from points[0])
        for (let dir = 0; dir < 2; dir++) {
          while (true) {
            const tip = (dir === 0) ? points[points.length - 1] : points[0];
            const cands = endpointMap.get(ptKey(tip[0], tip[1])) || [];
            let next = -1;
            for (const idx of cands) { if (!used[idx]) { next = idx; break; } }
            if (next < 0) break;
            used[next] = true;
            const ns = segments[next];
            const startMatches = (Math.abs(ns[0] - tip[0]) < 0.01) && (Math.abs(ns[1] - tip[1]) < 0.01);
            const newPt = startMatches ? [ns[2], ns[3]] : [ns[0], ns[1]];
            if (dir === 0) points.push(newPt);
            else points.unshift(newPt);
          }
        }
        polylines.push(points);
      }

      ctx.save();
      ctx.strokeStyle = _socaOutlinePalette[socaColorIdx.get(socaIdx) || 0];
      ctx.lineWidth = outlineLineWidth;
      ctx.setLineDash([]);
      ctx.lineCap = 'square';
      ctx.lineJoin = 'miter';
      ctx.miterLimit = 4;
      polylines.forEach(pts => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.stroke();
      });
      ctx.restore();
    }

    // ----- Diagonal label, fitted inside the SOCA's own footprint -----
    if (_labelsOn) {
      // Largest solid rectangle of THIS SOCA's cells, so the label never
      // paints over a hole or a neighbouring SOCA — and, because every panel
      // belongs to one SOCA, multiple SOCA labels can never overlap.
      const gW = maxC - minC + 1, gH = maxR - minR + 1;
      const heights = new Array(gW).fill(0);
      let best = { area: 0, r0: minR, c0: minC, r1: minR, c1: minC };
      for (let r = 0; r < gH; r++) {
        for (let c = 0; c < gW; c++) {
          const _hk = `${minC + c},${minR + r}`;
          // Usable = this SOCA's cell, or an empty/deleted hole (owned by no
          // SOCA) so the label spans across deleted columns; another SOCA blocks.
          const _avail = cellSet.has(_hk) || (!_cellOwner.has(_hk) && !(_holeBlocked && _holeBlocked(_hk)));
          heights[c] = _avail ? heights[c] + 1 : 0;
        }
        const stack = [];
        for (let c = 0; c <= gW; c++) {
          const h = c < gW ? heights[c] : 0;
          while (stack.length && heights[stack[stack.length - 1]] >= h) {
            const hh = heights[stack.pop()];
            const left = stack.length ? stack[stack.length - 1] + 1 : 0;
            const area = hh * (c - left);
            if (area > best.area) {
              best = { area, r0: minR + r - hh + 1, c0: minC + left, r1: minR + r, c1: minC + c - 1 };
            }
          }
          stack.push(c);
        }
      }

      // Pixel bounds of the chosen rectangle (honour the CB5 half rows).
      const rx = best.c0 * panelWidth + offsetX;
      const ry = rowGeo.y(best.r0) + offsetY;
      const rw = (best.c1 - best.c0 + 1) * panelWidth;
      const yBot = rowGeo.y(best.r1 + 1) + offsetY;
      const rh = yBot - ry;

      let cx = rx + rw / 2, cy = ry + rh / 2;
      const diag = Math.sqrt(rw * rw + rh * rh);
      const cos = rw / diag, sin = rh / diag;   // label follows this rectangle's diagonal
      const rawLabel = _labelFor ? _labelFor(socaIdx) : `SOCA ${formatSocaLabel(socaLabelIdx(socaIdx))}`;
      // A label is either one string or an array of lines to stack — the combined data
      // canvas sends [processor, box/index] so the model sits on its own row. A single
      // line reduces the maths below to exactly what it was before stacking existed.
      let lines = (Array.isArray(rawLabel) ? rawLabel : [rawLabel])
        .filter(t => t !== null && t !== undefined && t !== '').map(String);
      if (!lines.length) return;
      const LINE_H = 0.9;                          // leading between stacked lines, in em
      const emH = 1 + (lines.length - 1) * LINE_H; // block height in em
      ctx.save();
      ctx.font = `bold 100px Arial`;
      const w100 = Math.max(...lines.map(t => ctx.measureText(t).width)); // widest line at 100px font
      const margin = 0.9;
      // Rotated footprint must fit rw x rh on both axes (H ≈ em = 100 * emH at 100px).
      const fX = _labelDiagonal
        ? (margin * rw) * 100 / (w100 * cos + 100 * emH * sin)
        : (margin * rw) * 100 / w100;
      const fY = _labelDiagonal
        ? (margin * rh) * 100 / (w100 * sin + 100 * emH * cos)
        : (margin * rh) / emH;
      let fontSize = Math.max(14, Math.min(_labelMax, Math.floor(Math.min(fX, fY))));
      const fTurn = Math.min((margin * rh) * 100 / w100, (margin * rw) / emH);
      const turned = _labelTurn && Math.min(fX, fY) < 0.75 * _labelMax && fTurn > Math.min(fX, fY);
      if (turned) fontSize = Math.max(14, Math.min(_labelMax, Math.floor(fTurn)));
      if (_keepClear && !turned) {
        const spot = placeLabelClearOf(ctx, lines, fontSize, LINE_H, { left: rx, top: ry, right: rx + rw, bottom: yBot }, _keepClear);
        if (spot) { lines = spot.lines; fontSize = spot.size; cx = spot.x; cy = spot.y; }
      }
      ctx.font = `bold ${fontSize}px Arial`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.translate(cx, cy);
      if (_labelDiagonal) ctx.rotate(-Math.atan2(rh, rw));
      else if (turned) ctx.rotate(-Math.PI / 2);
      const step = fontSize * LINE_H;
      const y0 = -step * (lines.length - 1) / 2;
      // Solid dark grey fill, outlined in the label colour — one flat pair that stays
      // legible over every panel colour and over the black canvas behind them.
      if (fontSize < _plateBelow) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(_keepClear ? 2 : 3, fontSize * 0.2);
        ctx.strokeStyle = '#000000';
        lines.forEach((t, i) => ctx.strokeText(t, 0, y0 + i * step));
        ctx.fillStyle = _labelColor;
        lines.forEach((t, i) => ctx.fillText(t, 0, y0 + i * step));
        ctx.restore();
        return;
      }
      ctx.fillStyle = '#404040';
      lines.forEach((t, i) => ctx.fillText(t, 0, y0 + i * step));
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(1.5, fontSize * 0.015);
      ctx.strokeStyle = _labelColor;
      lines.forEach((t, i) => ctx.strokeText(t, 0, y0 + i * step));
      ctx.restore();
    }
  });
}

function renderPowerLayout(params) {
  const {pw, ph, panelWidth, rowGeo, canvas, ctx, panelsPerCircuit} = params;

  const _pdfMode = typeof pdfLayoutCaptureMode !== 'undefined' && pdfLayoutCaptureMode;
  const _isMultiScreen = typeof pdfMultiScreenCapture !== 'undefined' && pdfMultiScreenCapture;
  const pdfContentPt = 539;
  const canvasScale = _pdfMode ? canvas.width / pdfContentPt : 1;

  // Hide SOCA brackets when any custom assignment is present — they can render incorrectly
  // for non-contiguous SOCA spans, and panels themselves carry SOCA info via in-panel labels.
  // Top band = column-marker bar only. SOCAs are shown via diagonal label overlay (see below).
  // Left band = row-marker column. Panel labels show SOCA.Circuit (e.g. "A.1").
  let colMarkerH    = _pdfMode ? Math.round((_isMultiScreen ? 28 : 18) * canvasScale) : 22;
  let rowMarkerW    = _pdfMode ? Math.round((_isMultiScreen ? 32 : 22) * canvasScale) : 28;
  const bracketBarH = 0;

  // Anchor PDF font sizes to actual PDF points regardless of width-fit vs height-cap.
  const _expectedMaxHpt = (typeof window !== 'undefined' && window._pdfLayoutMaxHeightPt) || 230;
  const _markerScale = _pdfMode
    ? Math.max((canvas.width + rowMarkerW) / pdfContentPt, (canvas.height + bracketBarH + colMarkerH) / _expectedMaxHpt)
    : 1;
  const markerFont = _pdfMode ? Math.round(7 * _markerScale) : 11;
  // The bands above are sized off canvasScale (width only), but the marker font follows
  // _markerScale — and on a tall wall the image is height-capped, so _markerScale outruns
  // canvasScale and the digits overflow their band, clipped by the canvas edge. Grow each
  // band to the glyphs it has to hold; layouts whose bands already fit keep them as-is.
  if (_pdfMode) {
    ctx.font = `${markerFont}px Arial`;
    colMarkerH = Math.max(colMarkerH, Math.ceil(markerFont * 1.5));
    rowMarkerW = Math.max(rowMarkerW, Math.ceil(ctx.measureText(`${ph}`).width + markerFont * 0.8));
  }
  const topBandH = bracketBarH + colMarkerH;

  canvas.height += topBandH;
  canvas.width  += rowMarkerW;
  if (_pdfMode) {
    try {
      window._pdfPowerSocaFraction = topBandH / canvas.height;
      window._pdfPowerRowFraction  = rowMarkerW / canvas.width;
    } catch(e) {}
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Fill marker areas with white (JPEG doesn't support transparency)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, topBandH);
  ctx.fillRect(0, 0, rowMarkerW, canvas.height);

  // Border lines separating marker bands from the panel grid
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, topBandH);
  ctx.lineTo(canvas.width, topBandH);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(rowMarkerW, 0);
  ctx.lineTo(rowMarkerW, canvas.height);
  ctx.stroke();

  // Build column-by-column circuit assignments
  const columnCircuits = []; // Array of circuit segments per column
  let globalCircuitIndex = 0;

  for(let c=0; c<pw; c++){
    const columnPanels = [];

    // Collect active panels in this column from top to bottom
    for(let r=0; r<ph; r++){
      const panelKey = `${c},${r}`;
      if(!deletedPanels.has(panelKey)) {
        columnPanels.push({c, r, key: panelKey});
      }
    }

    // Split column into circuit segments based on panelsPerCircuit
    let circuitSegments = [];
    for(let i=0; i<columnPanels.length; i += panelsPerCircuit){
      const segment = columnPanels.slice(i, i + panelsPerCircuit);
      if(segment.length > 0) {
        circuitSegments.push({
          circuitNum: globalCircuitIndex++,
          panels: segment
        });
      }
    }

    columnCircuits.push(circuitSegments);
  }

  // Flatten all circuits for SOCA grouping
  const allCircuits = [];
  columnCircuits.forEach(col => {
    col.forEach(seg => {
      allCircuits.push(seg);
    });
  });

  // STEP 1-3: Assign circuit numbers (column-major, honouring custom overrides)
  // via the shared helper so the canvas and the 3-phase load calc in
  // core/phase-balance.js use identical circuit numbering. In "Balanced" mode the
  // panels are re-circuited onto the lighter legs (view only — panels keep their
  // grid position, only their circuit/colour changes).
  const _balancedView = (typeof phaseBalanceMode !== 'undefined') && phaseBalanceMode === 'balanced' && typeof resolveBalancedCircuits === 'function';
  // On a shared distro the whole group is balanced together (each screen against the legs
  // the earlier SOCAs already loaded), so this screen takes its layout from that group plan
  // — otherwise the Complex canvas would disagree with the Combined one for the same screen.
  const joinedMaps = joinedPowerMaps(currentScreenId);
  const circuitNumbers = joinedMaps ? joinedMaps.circuit : customCircuitAssignments;
  const socaNumbers = joinedMaps ? joinedMaps.soca : customSocaAssignments;
  const _sharedHere = !!joinedMaps || !!(typeof screens !== 'undefined' && screens[currentScreenId]
    && screens[currentScreenId].data && screens[currentScreenId].data.sharedDistro);
  const _groupPlan = (_sharedHere && typeof sharedDistroBalancedPlan === 'function') ? sharedDistroBalancedPlan() : null;
  const _groupEntry = (_groupPlan && _groupPlan.useBalanced) ? _groupPlan.byScreen.get(currentScreenId) : null;

  let panelToCircuit, circuitCounts;
  if (_groupEntry) {
    panelToCircuit = _groupEntry.panelToCircuit;
    circuitCounts = _groupEntry.circuitCounts;
  } else if (_balancedView && !joinedMaps) {
    const _vEl = document.getElementById('voltage');
    const _voltage = parseFloat(_vEl && _vEl.value) || 208;
    const _wiring = (typeof resolveDistroWiring === 'function') ? resolveDistroWiring(_voltage) : null;
    const _panel = (typeof getCurrentPanel === 'function') ? getCurrentPanel() : null;
    const _ptEl = document.getElementById('powerType');
    const _pt = _ptEl ? _ptEl.value : 'max';
    const _ppw = _panel ? (_pt === 'max' ? (_panel.power_max_w || 0) : (_panel.power_avg_w || 0)) : 0;
    const _res = resolveBalancedCircuits(pw, ph, panelsPerCircuit, deletedPanels, _wiring, customCircuitAssignments, customSocaAssignments, _ppw, _voltage);
    panelToCircuit = _res.panelToCircuit;
    circuitCounts = _res.circuitCounts;
  } else {
    ({ panelToCircuit, circuitCounts } = assignCircuits(pw, ph, panelsPerCircuit, deletedPanels, circuitNumbers));
  }

  // STEP 4: Compute SOCA group per panel via the shared helper (explicit
  // per-panel assignment wins, else the circuit's natural 6-per-SOCA group).
  // Balancing PRESERVES SOCA membership — it re-numbers circuits as soca*6 + slot from this
  // same grouping, so only the slot within a SOCA moves. Custom SOCAs stay valid and must be
  // re-applied, or a balanced screen would restart at SOCA 1 even when that number is
  // already taken by another screen on the same distro.
  const panelToSoca = assignSocas(panelToCircuit, socaNumbers);

  // Keep the per-SOCA amps table in sync with this canvas by recomputing the
  // breakdown from the same live assignments the canvas just used — so the table
  // can never show a stale per-screen breakdown. Skipped during off-screen PDF capture.
  if (!_pdfMode && typeof computeSocaBreakdown === 'function' && typeof renderSocaCircuitTable === 'function') {
    const _panel = (typeof getCurrentPanel === 'function') ? getCurrentPanel() : null;
    const _powerTypeEl = document.getElementById('powerType');
    const _powerType = _powerTypeEl ? _powerTypeEl.value : 'max';
    const _perPanelW = _panel ? (_powerType === 'max' ? (_panel.power_max_w || 0) : (_panel.power_avg_w || 0)) : 0;
    const _voltageEl = document.getElementById('voltage');
    const _voltage = parseFloat(_voltageEl && _voltageEl.value) || 208;
    const _joinedPower = joinedScreenPower(currentScreenId);
    renderSocaCircuitTable(_joinedPower ? _joinedPower.socaBreakdown
      : computeSocaBreakdown(circuitCounts, panelToCircuit, panelToSoca, _perPanelW, _voltage));
  }

  // 3-phase leg-pair colouring (optional "Color by Leg" view). Reads the
  // per-circuit leg-pair computed in core/calculate.js (calculatedData) so the
  // canvas colours match the load legend exactly.
  const _legColorOn = (typeof colorByLegEnabled !== 'undefined') && colorByLegEnabled;
  const _cd = (typeof screens !== 'undefined' && screens[currentScreenId]) ? screens[currentScreenId].calculatedData : null;
  const _pb = (_cd && _cd.phaseBalance) ? _cd.phaseBalance : null;
  const circuitToPair = new Map();
  if (_pb && _pb.perCircuit) _pb.perCircuit.forEach(e => circuitToPair.set(e.circuit, e.pair));
  const _legPairColor = (pair) => {
    const base = { XY: '#ff5277', YZ: '#36c5f0', ZX: '#ffd23f', X: '#ff5277', Y: '#36c5f0', Z: '#ffd23f' }[pair] || '#cccccc';
    return greyscalePrintMode ? toGreyscale(base) : (ecoPrintMode ? toPastelColor(base) : base);
  };

  // Continuous SOCA numbering across a shared distro (Share Distro): remap this screen's
  // local SOCA index to its global label index (computed live in core/calculate.js). Applies
  // in balanced mode too — balancing keeps each SOCA's identity, only its slots move.
  // Falls back to the local index when not shared.
  const _cdShare = (typeof screens !== 'undefined' && screens[currentScreenId]) ? screens[currentScreenId].calculatedData : null;
  const _socaLabelMap = (_cdShare && Array.isArray(_cdShare.socaLabelMap)) ? new Map(_cdShare.socaLabelMap) : null;
  const _socaLabelIdx = idx => (_socaLabelMap && _socaLabelMap.has(idx)) ? _socaLabelMap.get(idx) : idx;

  // Draw all panels
  for(let c=0; c<pw; c++){
    for(let r=0; r<ph; r++){
      const panelKey = `${c},${r}`;

      // Determine if this row is the half panel row
      const currentPanelHeight = rowGeo.h(r);
      const x = c * panelWidth + rowMarkerW;
      const y = rowGeo.y(r) + topBandH;

      // Check if panel is deleted
      if(deletedPanels.has(panelKey)) {
        ctx.fillStyle = (ecoPrintMode || greyscalePrintMode) ? '#ffffff' : '#1a1a1a';
        ctx.fillRect(x, y, panelWidth, currentPanelHeight);
        ctx.strokeStyle = (ecoPrintMode || greyscalePrintMode) ? '#cccccc' : '#333333';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(x, y, panelWidth, currentPanelHeight);
        ctx.setLineDash([]);
        continue;
      }

      // Get circuit number for this panel
      const circuitNum = panelToCircuit.get(panelKey);
      if(circuitNum === undefined) continue;

      // SOCA group: explicit assignment wins over derived
      const socaGroup = panelToSoca.has(panelKey) ? panelToSoca.get(panelKey) : Math.floor(circuitNum / 6);
      const colorIndex = circuitNum % 6;
      const colors = colorForIndex(colorIndex);

      const legPair = circuitToPair.get(circuitNum);
      // Colour by Leg (if on) wins in any mode; otherwise the SOCA-shaded resistor
      // colour — the shade alternates per SOCA in both as-wired and balanced.
      const fillColor = (_legColorOn && legPair) ? _legPairColor(legPair)
                      : applySocaShade(colors.solid, socaGroup);

      ctx.fillStyle = fillColor;
      ctx.fillRect(x, y, panelWidth, currentPanelHeight);
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, panelWidth, currentPanelHeight);

      // Always use black text (no black panels in power layout)
      ctx.fillStyle = '#000000';

      // SOCA-local circuit label (1-6 per SOCA, matching the panel colour which also
      // keys on circuitNum % 6); append the leg pair when Colour by Leg is on. Shrink
      // the font so the label stays centred and fits inside the panel.
      const _pdf = typeof pdfLayoutCaptureMode !== 'undefined' && pdfLayoutCaptureMode;
      const _circLabel = `${formatSocaLabel(_socaLabelIdx(socaGroup))}.${(circuitNum % 6) + 1}`;
      // Colour by Leg shows just the leg (XY/YZ/ZX); otherwise the SOCA.circuit label.
      const _displayLabel = (_legColorOn && legPair) ? legPair : _circLabel;
      let _fs = _pdf ? Math.max(10, Math.floor(panelWidth * 0.25)) : 11;
      ctx.font = `${_fs}px Arial`;
      while (_fs > 6 && ctx.measureText(_displayLabel).width > panelWidth - 4) { _fs--; ctx.font = `${_fs}px Arial`; }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(_displayLabel, x + panelWidth/2, y + currentPanelHeight/2);
    }
  }

  // SOCA outlines + diagonal labels, via the shared renderer so the Combined
  // power canvas (nav/combined.js) draws them identically.
  drawSocaOverlay(ctx, {
    panelToCircuit, panelToSoca, deletedPanels,
    panelWidth, rowGeo,
    offsetX: rowMarkerW, offsetY: topBandH,
    outlineLineWidth: _pdfMode ? Math.max(1.5, 1.5 * _markerScale) : 1.5,
    socaLabelIdx: _socaLabelIdx,
    drawOutlines: (typeof socaOutlinesEnabled !== 'undefined') ? socaOutlinesEnabled : true,
    drawLabels:   (typeof socaDiagonalLabelEnabled !== 'undefined') ? socaDiagonalLabelEnabled : true
  });


  // Column number markers (always shown, positioned just above panel grid).
  // markerFont/_markerScale are computed near the top so the marker bands can be sized
  // to fit them and the SOCA bracket fonts can use the same scale.
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `${markerFont}px Arial`;

  for(let c = 0; c < pw; c++) {
    const cx = c * panelWidth + rowMarkerW + panelWidth / 2;
    ctx.fillText(`${c+1}`, cx, bracketBarH + colMarkerH / 2);
  }

  for(let r = 0; r < ph; r++) {
    const rowH = rowGeo.h(r);
    const rowY = rowGeo.y(r) + topBandH;
    ctx.fillText(`${r+1}`, rowMarkerW / 2, rowY + rowH / 2);
  }
}

// Renders the 3-phase load-balancing legend below the power canvas. Reads the
// per-leg amps / imbalance / re-patch recommendation computed in
// core/calculate.js. Hidden when not 3-phase (phaseBalance is null).
function renderPhaseBalanceLegend() {
  const el = document.getElementById('phaseBalanceLegend');
  if (!el) return;
  const cd = (typeof screens !== 'undefined' && screens[currentScreenId]) ? screens[currentScreenId].calculatedData : null;
  // On a shared distro, show the combined load (matches the "Shared Distro Total" specs
  // section); otherwise show this screen's own phase balance.
  const pb = (cd && cd.sharedDistroTotal) ? cd.sharedDistroTotal : ((cd && cd.phaseBalance) ? cd.phaseBalance : null);
  if (!pb) { el.style.display = 'none'; el.innerHTML = ''; return; }

  const la = pb.legAmps;
  const imb = pb.imbalancePct;
  const imbClass = imb < 10 ? 'pbl-ok' : (imb < 20 ? 'pbl-warn' : 'pbl-bad');

  // Phase Balance status: when the toggle is On, tell the user whether re-circuiting
  // actually lowered the imbalance or the wall was already optimal — otherwise the
  // toggle looks dead on walls it can't improve. Only this screen's own balance carries
  // that status; the shared-distro legend reports the whole group's load, which is solved
  // for the distro rather than for any one wall.
  let statusRow = '';
  if (pb.balanceMode && !pb.sharedDistro) {
    if (pb.balanceApplied) {
      const was = (typeof pb.aswiredImbalancePct === 'number') ? ` · was ${pb.aswiredImbalancePct.toFixed(0)}%` : '';
      statusRow = `<div class="weight-row phase-balance-status"><span class="weight-label">Phase Balance</span><span class="weight-value pbl-ok">Re-circuited ✓${was}</span></div>`;
    } else {
      statusRow = `<div class="weight-row phase-balance-status"><span class="weight-label">Phase Balance</span><span class="weight-value">Already optimal</span></div>`;
    }
  }

  const _title = pb.sharedDistro ? '3-Phase Load (shared distro)' : '3-Phase Load';
  el.innerHTML =
    `<div class="structure-info-box phase-load">` +
      `<div class="structure-info-title phase-load">${_title}</div>` +
      `<div class="weight-row"><span class="weight-label">Leg X</span><span class="weight-value">${la.X.toFixed(1)} A</span></div>` +
      `<div class="weight-row"><span class="weight-label">Leg Y</span><span class="weight-value">${la.Y.toFixed(1)} A</span></div>` +
      `<div class="weight-row"><span class="weight-label">Leg Z</span><span class="weight-value">${la.Z.toFixed(1)} A</span></div>` +
      `<div class="weight-row"><span class="weight-label">Imbalance</span><span class="weight-value ${imbClass}">${imb.toFixed(0)}%</span></div>` +
      statusRow +
    `</div>`;
  el.style.display = 'block';
}

// Renders one card per SOCA below the power canvas, listing each circuit's amps
// and the SOCA total. Accepts a freshly-computed breakdown (passed by the power
// renderer so the table always matches the canvas); falls back to the breakdown
// stored in core/calculate.js, which is built from the same resolved circuits.
// Hidden when there is no data.
function renderSocaCircuitTable(breakdown) {
  const el = document.getElementById('socaCircuitTable');
  if (!el) return;
  let sb = Array.isArray(breakdown) ? breakdown : null;
  if (!sb) {
    const cd = (typeof screens !== 'undefined' && screens[currentScreenId]) ? screens[currentScreenId].calculatedData : null;
    sb = (cd && cd.socaBreakdown) ? cd.socaBreakdown : null;
  }
  if (!sb || !sb.length) { el.style.display = 'none'; el.innerHTML = ''; return; }

  // Share Distro: group SOCA numbering (calculatedData.socaLabelMap). Applied unconditionally
  // to match the canvas — balancing keeps each SOCA's identity, only its slots move.
  const _cd = (typeof screens !== 'undefined' && screens[currentScreenId]) ? screens[currentScreenId].calculatedData : null;
  const _labelMap = (_cd && Array.isArray(_cd.socaLabelMap)) ? new Map(_cd.socaLabelMap) : null;
  const _socaLabelIdx = idx => (_labelMap && _labelMap.has(idx)) ? _labelMap.get(idx) : idx;

  el.innerHTML = sb.map(soca => {
    const label = (typeof formatSocaLabel === 'function') ? formatSocaLabel(_socaLabelIdx(soca.socaIdx)) : (_socaLabelIdx(soca.socaIdx) + 1);
    const rows = soca.circuits.map(c =>
      `<div class="weight-row"><span class="weight-label">${label}.${(c.circuit % 6) + 1}</span><span class="weight-value">${c.amps.toFixed(1)} A</span></div>`
    ).join('');
    const bands = socaCardBands(_socaLabelIdx(soca.socaIdx));
    const socaColor = bands[0];
    const socaColor2 = bands[bands.length - 1];
    const swatches = bands.map(c => `<span class="soca-band" style="background:${c}"></span>`).join('');
    return `<div class="structure-info-box soca-load" style="--soca-color:${socaColor};--soca-color-2:${socaColor2};--soca-color-dim:${hexToRgba(socaColor, 0.45)}">` +
             `<div class="structure-info-title soca-load">SOCA ${label}<span class="soca-bands">${swatches}</span></div>` +
             rows +
             `<div class="weight-row soca-total"><span class="weight-label">Total</span><span class="weight-value">${soca.totalAmps.toFixed(1)} A</span></div>` +
           `</div>`;
  }).join('');
  el.style.display = 'flex';
}
