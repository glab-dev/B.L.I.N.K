// ==================== CABLE LAYOUT DIAGRAM ====================
// Front-view diagram showing cable routing from LED wall to processor/distro.
// Renders into #cableDiagramCanvas inside the gear tab cabling section.

// Set to true by pdf.js/pdf-preview.js before capture: white bg + dark text + vivid cable colors
var cableDiagramPdfMode = false;

// Y offset from the wall top of a point `frac` of a full panel below the top of row r, on a
// cb5RowGeometry grid. Half rows above the full rows measure in their own height; from the
// first full row down, offsets stay in full-panel heights, as the half row below always has.
function cableRowFracOff(rowGeo, r, frac) {
  if (r < rowGeo.top) return (r + frac) * rowGeo.halfH;
  if (r < rowGeo.top + rowGeo.fullRows) return rowGeo.top * rowGeo.halfH + (r - rowGeo.top + frac) * rowGeo.fullH;
  return rowGeo.y(r) + frac * rowGeo.fullH;
}

function renderCableDiagram(screenId) {
  const canvas = document.getElementById('cableDiagramCanvas');
  const container = document.getElementById('cableDiagramContainer');
  if (!canvas || !container) return;

  // A drawn screen is drawn on its cell grid (freeCellData), its panels over the cells
  const screen = screens[screenId] && freeCanvasItem(screens[screenId]);
  if (!screen || !screen.calculatedData) {
    canvas.width = 0;
    canvas.height = 0;
    return;
  }

  // A one-screen project whose screen needs more than one processor draws the Combined
  // diagram here instead: it gives each processor its own box, Source feed and runs.
  // The processor count follows calculate(), so the Source rows are refreshed with it.
  updateCableTabSourceFeeds(screenId);
  if (cableTabShowsAllFeeds(screenId)) {
    // A drawn screen in main-panel units, as the Combined view lays it out (nav/free-combined.js)
    const d = isFreeScreen(screens[screenId].data) ? freeCombinedData(screens[screenId].data, getAllPanels()) : screen.data;
    const panelSize = 40;
    const panelType = d.panelType || 'CB5_MKII';
    const height = cb5RowGeometry(d.panelsHigh, getCB5HalfRows(d, panelType), panelSize * (d.freeCellPanel ? 1 : getPanelHeightRatio(panelType)), panelSize * (d.freeCellPanel ? 1 : halfRowHeightRatio(panelType))).height;
    const dims = [{ screenId, screen, data: d, pw: d.panelsWide, ph: d.panelsHigh, width: combinedColGeometry(d, panelSize).width, height, x: 0 }];
    const savedWhiteBg = pdfWhiteBgMode;
    pdfWhiteBgMode = savedWhiteBg || cableDiagramPdfMode;
    try {
      renderCombinedCableDiagram([screenId], dims, { canvasId: 'cableDiagramCanvas', containerId: 'cableDiagramContainer' });
    } finally {
      pdfWhiteBgMode = savedWhiteBg;
    }
    return;
  }

  const cabling = calculateCabling(screenId);
  if (!cabling) {
    canvas.width = 0;
    canvas.height = 0;
    return;
  }

  // Extract values
  const wallHeightFt = cabling.wallHeightFt;
  const wallWidthFt = cabling.wallWidthFt;
  const wallToFloor = cabling.inputs.wallToFloor;
  const distroToWall = cabling.inputs.distroToWall;
  const processorToWall = cabling.inputs.processorToWall;
  const cablePick = cabling.inputs.cablePick;
  const serverToProcessor = cabling.serverCable ? cabling.serverCable.lengthFt : 0;
  const sourceName = (cabling.serverCable && cabling.serverCable.name) || 'Source';
  const xdPlace = cabling.inputs.xdPlacement || 'proc';
  const distBoxOnWall = xdPlace === 'wall';
  const xdToProcessor = cabling.inputs.xdToProcessor ?? 25;
  const xdToWall = cabling.inputs.xdToWall ?? 40;
  const hasRemoteXd = xdPlace === 'remote' && (cabling.distBoxCables || []).length > 0;
  const dropPos = screen.data.cableDropPosition || 'behind';
  const powerInPos = screen.data.powerInPosition || 'top';
  const rearView = screen.data.cableRearView || false;

  // SOCA power cable data
  const calc = screen.calculatedData;
  // None of its own when every circuit comes in from another screen's SOCA
  const socaCount = calc.socaCount || (calc.socaFedFrom ? 0 : 1);
  const columnsPerCircuit = calc.columnsPerCircuit || 1;
  const circuitsNeeded = calc.circuitsNeeded || 1;

  // Data cable entry/exit points and redundancy
  const dataLineCount = cabling.dataLines || 0;
  const dataFlip = screen.data.dataFlip || false;
  const entryPoints = dataFlip ? (cabling.exitPoints || {}) : (cabling.entryPoints || {});
  const exitPoints = dataFlip ? (cabling.entryPoints || {}) : (cabling.exitPoints || {});
  const dataStartDir = cabling.dataStartDir || 'top';
  const dataRedundancy = screen.data.redundancy || false;
  // Lines are labelled with the port they land on, exactly as the data layout labels
  // them — D<n> for the main run, B<n> for its backup. Resolved once per render.
  const lineDisplay = (typeof dataPortLineDisplayMap === 'function')
    ? dataPortLineDisplayMap(screenId) : new Map();
  const shownLine = (line) => lineDisplay.has(line) ? lineDisplay.get(line) : line;

  // Canvas sizing — fill the container, growing past it only when the wall plus the
  // equipment lane need more room (the wrapper scrolls horizontally, as the layout
  // containers do)
  const containerWidth = container.clientWidth || 300;

  // Layout constants — tighter on small screens; larger in PDF mode for readability
  const isSmall = containerWidth < 500;
  const isPdf = cableDiagramPdfMode;
  // A SOCA that reaches the wall's top row brackets ABOVE the wall, and the wall-width
  // dimension line is then pushed above the highest of those brackets (see wallWidthDimY).
  // Neither the app's nor the PDF's stock top margin has room for that stack, which is what
  // used to leave the dimension line painting straight through the SOCA labels. The exact
  // height the stack needs is measured in resolveSocaPlacements() below, once the panel
  // cell size is known, and added to MARGIN.top there.
  const SOCA_LABEL_H = isPdf ? 18 : 12;
  const SOCA_BRACKET_GAP = 18;
  const SOCA_STACK_STEP = SOCA_LABEL_H + 6;
  const DIM_CLEARANCE = isPdf ? 16 : 12;
  const DIM_LABEL_HALF_H = (isPdf ? 24 : 10) / 2 + 3;
  const MARGIN = { top: isPdf ? (isSmall ? 60 : 90) : (isSmall ? 35 : 50), bottom: isSmall ? 40 : 55, left: isSmall ? 10 : 20, right: isSmall ? 42 : 50 };
  const BOX_W = isPdf ? (isSmall ? 52 : 90) : (isSmall ? 40 : 48);
  const BOX_H = isPdf ? (isSmall ? 28 : 34) : (isSmall ? 20 : 24);
  const PICK_GAP = isSmall ? 20 : 30;
  const PICK_RADIUS = isSmall ? 6 : 8;
  const dpr = window.devicePixelRatio || 1;

  // === Panel cell sizing — IDENTICAL to generateLayout() in core/calculate.js ===
  // The standard, power, data and structure views all size their panels this way, so the
  // wall is drawn at exactly the same dimensions here as it is in those tabs.
  const panelType = screen.data.panelType || '';
  // Half columns (V4ST-V) are extra, narrower columns beside the full ones, counted in pw
  // as the layouts count them; a wall without any is drawn exactly as before
  const halfCols = screen.data.freeCellPanel ? {left: 0, right: 0} : getHalfCols(screen.data, panelType);
  const hasHalfCols = halfCols.left + halfCols.right > 0;
  const pw = (screen.data.panelsWide || 1) + halfCols.left + halfCols.right;
  const ph = screen.data.panelsHigh || 1;
  const halfRows = getCB5HalfRows(screen.data, panelType);
  const heightRatio = screen.data.freeCellPanel ? 1 : ((typeof getPanelHeightRatio === 'function') ? getPanelHeightRatio(panelType) : 1);
  const LAYOUT_MIN_SIZE = 30;
  const LAYOUT_MAX_SIZE = 80;
  const layoutMaxW = Math.min(containerWidth - 32, isPdf ? 4000 : 800);
  const effectiveMaxSize = (!isPdf && heightRatio > 1)
    ? Math.floor(LAYOUT_MAX_SIZE / heightRatio)
    : LAYOUT_MAX_SIZE;
  // In the app, a wall too wide to fit beside the floor equipment lane shrinks its panels
  // (down to 15px) so the whole diagram fits the box instead of scrolling sideways
  const floorBoxCount = hasRemoteXd ? 3 : 2;
  const fitWallW = containerWidth - MARGIN.left - MARGIN.right - BOX_W - (BOX_W + 10) * (floorBoxCount + 1);
  const fitCell = Math.floor(fitWallW / pw);
  // A drawn screen sizes its main panel as a grid wall of that panel would, then draws its
  // snap cells at their share of it (freeUnitScale of a panel width)
  const freeMain = screen.data.freeCellPanel ? getAllPanels()[screens[screenId].data.panelType] : null;
  const freeUnit = freeMain ? screen.data.freeCell_mm / (freeMain.width_m * 1000) : 1;
  const freeRatio = freeMain ? getPanelHeightRatio(screens[screenId].data.panelType) : 1;
  const freeMaxSize = (!isPdf && freeRatio > 1) ? Math.floor(LAYOUT_MAX_SIZE / freeRatio) : LAYOUT_MAX_SIZE;
  const cellSize = freeMain
    ? Math.max(LAYOUT_MIN_SIZE, Math.min(freeMaxSize, Math.floor(layoutMaxW / (pw * freeUnit)))) * freeUnit
    : (!isPdf && fitCell < LAYOUT_MIN_SIZE)
      ? Math.max(15, fitCell)
      : Math.max(LAYOUT_MIN_SIZE, Math.min(effectiveMaxSize, Math.floor(layoutMaxW / pw), isPdf ? Infinity : fitCell));
  const panelPixelW = cellSize;
  const colGeoPx = hasHalfCols ? gridColGeometry(pw - halfCols.left - halfCols.right, halfCols, panelPixelW, panelPixelW * halfColWidthRatio(panelType)) : null;
  const colOffX = c => colGeoPx ? colGeoPx.x(c) : c * panelPixelW;
  const colMidX = c => colGeoPx ? colGeoPx.x(c) + colGeoPx.w(c) / 2 : (c + 0.5) * panelPixelW;
  const colWpx = c => colGeoPx ? colGeoPx.w(c) : panelPixelW;
  const colAtPx = x => colGeoPx ? colGeoPx.colAt(Math.min(Math.max(x, 0), colGeoPx.width - 0.001)) : Math.floor(x / panelPixelW);
  const fullPanelPixelH = cellSize * heightRatio;
  const halfPanelPixelH = fullPanelPixelH / 2;
  const rowGeo = cb5RowGeometry(ph, halfRows, fullPanelPixelH, halfPanelPixelH);
  const totalRows = rowGeo.rows;
  const wallWpx = colGeoPx ? colGeoPx.width : pw * panelPixelW;
  const wallHpx = rowGeo.height;
  const rowFracOff = (r, frac) => cableRowFracOff(rowGeo, r, frac);
  // Feet-to-pixels implied by the panel cell — used for the floor distances below
  const scale = colGeoPx ? panelPixelW / (getAllPanels()[panelType].width_m * 3.28084) : panelPixelW / (wallWidthFt / pw);

  // === SOCA runs and bracket placement ===
  // Resolved BEFORE the canvas is sized, because the top margin has to reserve however much
  // room the above-wall bracket stack actually needs. Every quantity here is relative — X to
  // the wall's left edge, Y to the wall's top edge — and neither depends on MARGIN.top, so
  // the placement is exact rather than estimated and the draw pass below just adds the
  // wall's origin back on.
  //
  // Column spans, row spans and labels come from the as-assigned per-panel grouping
  // (calculatedData.socaSpans), so a manual Assign SOCA # lands here exactly as it does on
  // the power canvas — including a SOCA that starts part way down the wall instead of on the
  // top row. The geometric fallback (soca s covers circuits s*6..s*6+5) covers calculatedData
  // saved before socaSpans existed; those spans carry no rows and fall back to the wall edge.
  const socaDeleted = screen.data.deletedPanels || new Set();
  const rowTopOff = r => rowGeo.y(r);
  const rowBotOff = r => rowTopOff(r) + rowGeo.h(r);
  const rowMidOff = r => (rowTopOff(r) + rowBotOff(r)) / 2;

  const socaPlacements = (function resolveSocaPlacements() {
    const runs = (Array.isArray(calc.socaSpans) && calc.socaSpans.length)
      ? calc.socaSpans.map(sp => ({
          firstCol: Math.max(0, Math.min(sp.firstCol, pw - 1)),
          lastCol: Math.max(0, Math.min(sp.lastCol, pw - 1)),
          firstRow: (typeof sp.firstRow === 'number') ? Math.max(0, Math.min(sp.firstRow, totalRows - 1)) : null,
          lastRow: (typeof sp.lastRow === 'number') ? Math.max(0, Math.min(sp.lastRow, totalRows - 1)) : null,
          colRows: Array.isArray(sp.colRows) ? sp.colRows : null,
          labelIdx: (typeof sp.labelIdx === 'number') ? sp.labelIdx : sp.socaIdx
        }))
      : Array.from({ length: socaCount }, (_unused, si) => {
          const firstCircuit = si * 6;
          const lastCircuit = Math.min(firstCircuit + 5, circuitsNeeded - 1);
          return {
            firstCol: firstCircuit * columnsPerCircuit,
            lastCol: Math.min((lastCircuit + 1) * columnsPerCircuit - 1, pw - 1),
            firstRow: null, lastRow: null, colRows: null,
            labelIdx: si
          };
        });

    const fromBottom = powerInPos === 'bottom';
    const wallEdgeRow = fromBottom ? totalRows - 1 : 0;
    const labelFont = (isPdf ? 'bold 16px' : 'bold 10px') + ' Arial';
    // Scratch context purely for text measurement — the real one isn't sized yet
    const mctx = document.createElement('canvas').getContext('2d');
    mctx.font = labelFont;

    const placed = []; // rects already committed, in wall-relative coords
    let minTopOff = Infinity;

    const out = runs.map(run => {
      const firstCol = run.firstCol, lastCol = run.lastCol;

      // This SOCA's own boundary row in a given column — the row its feed actually sits on.
      // Falls back to the SOCA's overall boundary row, then to the wall edge.
      const socaRowInCol = col => {
        if (run.colRows) {
          const cr = run.colRows.find(e => e.col === col);
          if (cr) return Math.max(0, Math.min(fromBottom ? cr.lastRow : cr.firstRow, totalRows - 1));
        }
        const overall = fromBottom ? run.lastRow : run.firstRow;
        return (typeof overall === 'number') ? overall : wallEdgeRow;
      };

      // Landing X = centre of the columns this SOCA covers
      let landingOffX = colGeoPx ? (colOffX(firstCol) + colOffX(lastCol + 1)) / 2 : ((firstCol + lastCol + 1) / 2) * panelPixelW;
      let colUnder = Math.min(lastCol, Math.floor((firstCol + lastCol + 1) / 2));
      if (colUnder < firstCol) colUnder = firstCol;
      let landingCol = colUnder;
      let feedRow = socaRowInCol(colUnder);

      // Snap the feed point off any deleted panel it lands on, staying within
      // this SOCA's own column span (mirrors the data-cable edge-row search)
      if (socaDeleted.size > 0 && socaDeleted.has(colUnder + ',' + feedRow)) {
        let foundInSpan = false;
        for (let dist = 1; dist <= lastCol - firstCol; dist++) {
          if (colUnder - dist >= firstCol && !socaDeleted.has((colUnder - dist) + ',' + socaRowInCol(colUnder - dist))) {
            landingCol = colUnder - dist; foundInSpan = true; break;
          }
          if (colUnder + dist <= lastCol && !socaDeleted.has((colUnder + dist) + ',' + socaRowInCol(colUnder + dist))) {
            landingCol = colUnder + dist; foundInSpan = true; break;
          }
        }
        if (foundInSpan) {
          feedRow = socaRowInCol(landingCol);
          landingOffX = colMidX(landingCol);
        } else if (typeof findNearestNonDeleted === 'function') {
          const nn = findNearestNonDeleted(colUnder, feedRow, pw, totalRows, socaDeleted);
          landingCol = nn.col; feedRow = nn.row;
          landingOffX = colMidX(landingCol);
        }
      }

      // A SOCA that reaches the wall's own top/bottom row leaves straight off that edge,
      // exactly as before. One that starts inboard breaks out at its own row, so pin the
      // landing to that column's centre — the feed has to sit on a real panel.
      const inboard = feedRow !== wallEdgeRow;
      if (inboard) landingOffX = colMidX(landingCol);

      // The bracket hugs THIS SOCA's own boundary row rather than the wall edge, so a SOCA
      // that breaks off half way down the wall is bracketed where it actually is. A SOCA on
      // the wall's own edge row lands on the line it always has.
      const bracketRow = fromBottom
        ? (typeof run.lastRow === 'number' ? run.lastRow : wallEdgeRow)
        : (typeof run.firstRow === 'number' ? run.firstRow : wallEdgeRow);
      const bandOff = fromBottom ? rowBotOff(bracketRow) : rowTopOff(bracketRow);

      const labelText = 'SOCA ' + formatSocaLabel(run.labelIdx);
      const labelW = mctx.measureText(labelText).width + 6;
      const bracketStartOffX = colOffX(firstCol);
      const bracketEndOffX = colOffX(lastCol + 1);
      const boxL = Math.min(bracketStartOffX, landingOffX - labelW / 2);
      const boxR = Math.max(bracketEndOffX, landingOffX + labelW / 2);

      // Step the bracket clear of any already-placed one it would sit on top of. Brackets
      // only ever move further away from the wall edge, so a stepped one never covers the
      // panels — or the label — of the SOCA it stepped around.
      let bracketOff = fromBottom ? bandOff + SOCA_BRACKET_GAP : bandOff - SOCA_BRACKET_GAP;
      for (let guard = 0; guard < 24; guard++) {
        const t = fromBottom ? bracketOff - 6 : bracketOff - SOCA_LABEL_H - 2;
        const b = fromBottom ? bracketOff + SOCA_LABEL_H + 2 : bracketOff + 6;
        if (!placed.some(r => boxL < r.x2 && boxR > r.x1 && t < r.y2 && b > r.y1)) break;
        bracketOff += fromBottom ? SOCA_STACK_STEP : -SOCA_STACK_STEP;
      }
      const rectTop = fromBottom ? bracketOff - 6 : bracketOff - SOCA_LABEL_H - 2;
      const rectBottom = fromBottom ? bracketOff + SOCA_LABEL_H + 2 : bracketOff + 6;
      placed.push({ x1: boxL, x2: boxR, y1: rectTop, y2: rectBottom });
      if (rectTop < minTopOff) minTopOff = rectTop;

      return {
        firstCol, lastCol, landingCol, feedRow, inboard, fromBottom,
        landingOffX, bracketOffY: bracketOff, bracketStartOffX, bracketEndOffX,
        // A drawn screen's feed panel spans several cells: the middle of the panel, where its
        // live route starts (freeCablePath)
        feedMidOff: screen.data.freeCellPanel
          ? (() => { const at = freeCablePanelAt(screens[screenId].data, landingCol, feedRow); return rowFracOff(freeCablePanelCentre(at.boxes[at.i]).row, 0.5); })()
          : rowMidOff(feedRow), labelText, labelW, labelFont,
        // An inboard bracket sits over the panel grid and the cable runs, so its label gets
        // an opaque plate. Edge-row brackets sit on empty background and stay plain text.
        plateLabel: inboard || bracketRow !== wallEdgeRow
      };
    });

    out.minTopOff = minTopOff;
    return out;
  })();

  // Reserve exactly the room the above-wall bracket stack plus the dimension line need.
  // minTopOff is only negative when an overlay actually sits above the wall.
  if (socaPlacements.minTopOff < 0) {
    const needAbove = -socaPlacements.minTopOff + DIM_CLEARANCE + DIM_LABEL_HALF_H + 6;
    MARGIN.top = Math.max(MARGIN.top, Math.ceil(needAbove));
  }

  // Floor equipment sits in a FIXED lane left of the wall, always in the same order
  // (server, distro, processor, then the remote XD closest to the wall). The distances
  // are schematic: changing one only updates its dimension label, it never moves a box.
  // Slot width adapts to the room the wall leaves so the diagram usually fits without
  // scrolling — but it never depends on any distance, so the boxes stay put.
  const idealSlot = isPdf ? (isSmall ? 90 : 150) : (isSmall ? 62 : 105);
  const spareW = containerWidth - MARGIN.left - MARGIN.right - BOX_W - wallWpx;
  const EQUIP_SLOT = Math.max(BOX_W + 10, Math.min(idealSlot, spareW / (floorBoxCount + 1)));
  const equipLanePx = EQUIP_SLOT * (floorBoxCount + 1);
  const canvasW = Math.max(containerWidth, MARGIN.left + BOX_W + equipLanePx + wallWpx + MARGIN.right);

  // Behind pick needs extra vertical space above the wall
  const pickBehind = dropPos === 'behind';
  const pickVertSpace = (cablePick > 0 && pickBehind) ? PICK_GAP + PICK_RADIUS * 2 + 10 : 0;
  // A remote XD adds a third dimension line below the floor — give it room
  const canvasH = MARGIN.top + pickVertSpace + wallHpx + (wallToFloor + 2) * scale
    + MARGIN.bottom + (hasRemoteXd ? 15 : 0);

  // Set canvas size with HiDPI
  canvas.width = canvasW * dpr;
  canvas.height = canvasH * dpr;
  canvas.style.width = canvasW + 'px';
  canvas.style.height = Math.round(canvasH) + 'px';

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(dpr, dpr);

  // Colors — adapt to eco-friendly / greyscale print modes (or PDF capture mode)
  const isPrintMode = ecoPrintMode || greyscalePrintMode || cableDiagramPdfMode;
  function applyPrintColor(hex) {
    if (greyscalePrintMode && typeof toGreyscale === 'function') return toGreyscale(hex);
    if (ecoPrintMode && typeof toPastelColor === 'function') return toPastelColor(hex);
    return hex;
  }
  const bgColor = cableDiagramPdfMode ? '#f0f0f0' : (isPrintMode ? '#ffffff' : '#1a1a1a');
  const fgColor = isPrintMode ? '#000000' : '#ffffff';
  const dimColor = isPrintMode ? '#888888' : '#999999';
  const gridColor = isPrintMode ? '#000000' : '#555555';
  const gridDeletedColor = isPrintMode ? '#dddddd' : '#333333';
  const POWER_COLOR = applyPrintColor('#FF6B35');
  const DATA_COLOR = applyPrintColor('#10b981');
  const PROC_COLOR = applyPrintColor('#4ECDC4');
  const DISTBOX_COLOR = applyPrintColor('#FFD700');
  const TRUNK_COLOR = isPrintMode ? '#333333' : '#FFFFFF';
  const PICK_COLOR = applyPrintColor('#7CFC00');
  const BACKUP_COLOR = applyPrintColor('#d27fc7');
  const SERVER_COLOR = applyPrintColor('#AB47BC');

  // Background
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // === Position calculations ===
  // Wall sits on the right side of the diagram, at the layout-matched pixel size
  const wallRightX = canvasW - MARGIN.right;
  const wallLeftX = wallRightX - wallWpx;
  const wallCenterX = (wallLeftX + wallRightX) / 2;
  const wallTopY = MARGIN.top + pickVertSpace;
  const wallBottomY = wallTopY + wallHpx;
  const floorY = wallBottomY + wallToFloor * scale;
  const wallW = wallWpx;
  const wallH = wallHpx;
  const adjWallLeftX = wallLeftX;

  // Cable drop point based on position toggle
  // Front view: SR = viewer's left edge, SL = viewer's right edge
  let dropX;
  if (dropPos === 'sr') {
    dropX = adjWallLeftX; // left edge = stage right from front
  } else if (dropPos === 'sl') {
    dropX = wallRightX; // right edge = stage left from front
  } else {
    dropX = wallCenterX; // behind = center
  }

  // Equipment positions on the floor — FIXED lane, left to right: distro, proc, XD.
  // The XD (when remote) sits closest to the wall; without it the processor does.
  const equipRightX = adjWallLeftX - EQUIP_SLOT;
  const xdX = equipRightX;
  const procX = hasRemoteXd ? equipRightX - EQUIP_SLOT : equipRightX;
  const distroX = procX - EQUIP_SLOT;
  const equipY = floorY - BOX_H; // boxes sit on top of floor line
  const xdBoxY = equipY; // fixed lane guarantees clearance, so the XD never needs stacking
  // Data bundles terminate at the remote XD instead of running all the way to the processor
  const dataEndX = hasRemoteXd ? xdX : procX;
  const dataEndY = equipY + BOX_H;

  // Server box — fixed on the left, vertically centered between wall top and floor
  const serverBoxX = MARGIN.left;
  const serverBoxCenterY = (wallTopY + floorY) / 2;
  const serverBoxY = serverBoxCenterY - BOX_H / 2;

  // === Draw floor line ===
  ctx.strokeStyle = dimColor;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([8, 4]);
  ctx.beginPath();
  ctx.moveTo(MARGIN.left - 10, floorY);
  ctx.lineTo(canvasW - MARGIN.right + 30, floorY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Floor label
  ctx.fillStyle = dimColor;
  ctx.font = (isPdf ? 15 : 9) + 'px Arial';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('FLOOR', MARGIN.left - 10, floorY - 8);

  // === Rear view: mirror the spatial diagram horizontally (visual only) ===
  // Everything below is drawn in front-view coords; the flip mirrors all geometry.
  // Text is counter-flipped at each draw site (via drawCableText / whole-unit flips)
  // so labels stay readable. The flip is closed before the legend (kept upright).
  if (rearView) { ctx.save(); ctx.translate(canvasW, 0); ctx.scale(-1, 1); }

  // === Draw LED wall as panel grid ===
  // pw / ph / panelType / halfRows and the cell sizes (panelPixelW, fullPanelPixelH,
  // halfPanelPixelH, totalRows) are all computed up top from the shared layout sizing.
  const screenDeletedPanels = screen.data.deletedPanels || new Set();
  // A drawn screen routes its cables panel to panel (freeCablePath), a grid one cell to cell
  const freeRoute = screen.data.freeCellPanel ? screens[screenId].data : null;
  const cablePath = (c0, r0, c1, r1) => freeRoute ? freeCablePath(freeRoute, c0, r0, c1, r1)
    : findCableGridPath(c0, r0, c1, r1, pw, totalRows, screenDeletedPanels);
  const actualWallW = wallW;
  const actualWallH = wallH;
  const panelFontSize = Math.max(6, Math.min(10, Math.floor(Math.min(panelPixelW, fullPanelPixelH) * 0.35)));

  ctx.font = panelFontSize + 'px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let c = 0; c < pw; c++) {
    for (let r = 0; r < totalRows; r++) {
      const panelKey = c + ',' + r;
      const currentH = rowGeo.h(r);
      const px = adjWallLeftX + colOffX(c);
      const py = wallTopY + rowGeo.y(r);

      if (!freeRoute && screenDeletedPanels.has && screenDeletedPanels.has(panelKey)) {
        // Deleted panel — dashed outline, no fill
        ctx.strokeStyle = gridDeletedColor;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(px, py, colWpx(c), currentH);
        ctx.setLineDash([]);
      } else if (!screen.data.freeCellPanel) {
        // Normal panel — transparent with light outline (a drawn screen's are drawn whole below)
        ctx.strokeStyle = gridColor;
        ctx.lineWidth = 1;
        ctx.strokeRect(px, py, colWpx(c), currentH);
      }
    }
  }
  // A drawn screen's gaps (whole panels where they fit) and its panels, each drawn whole
  if (screen.data.freeCellPanel) {
    freeHoleRects(freeRoute, getAllPanels()).forEach(h => {
      ctx.strokeStyle = gridDeletedColor;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(adjWallLeftX + h.gx * panelPixelW, wallTopY + rowGeo.y(h.gy), h.cw * panelPixelW, h.ch * panelPixelW);
      ctx.setLineDash([]);
    });
    freePlacedPanels(screen.data, getAllPanels()).panels.forEach(pp => {
      const [gx, gy] = pp.key.split(',').map(Number);
      const cells = freeCells(getAllPanels()[pp.type], screen.data.freeCell_mm);
      const px = adjWallLeftX + gx * panelPixelW, py = wallTopY + rowGeo.y(gy);
      ctx.strokeStyle = gridColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(px, py, cells.cw * panelPixelW, cells.ch * panelPixelW);
    });
  }

  // === Cable pick circle ===
  // Pick is at the top of the wall. Route: wall top → pick → down through wall → floor → equip.
  // Behind: above wall top center. SR: to the left at wall-top height. SL: to the right.
  let pickCenterX = dropX;
  let pickCenterY = wallTopY;

  if (cablePick > 0) {
    if (pickBehind) {
      // Above the wall top, centered on drop point
      pickCenterX = dropX;
      pickCenterY = wallTopY - PICK_GAP - PICK_RADIUS;
    } else if (dropPos === 'sr') {
      // To the left of the wall at wall-top height (SR = viewer's left)
      pickCenterX = adjWallLeftX - PICK_GAP - PICK_RADIUS;
      pickCenterY = wallTopY + PICK_RADIUS;
    } else {
      // To the right of the wall at wall-top height (SL = viewer's right)
      pickCenterX = wallRightX + PICK_GAP + PICK_RADIUS;
      pickCenterY = wallTopY + PICK_RADIUS;
    }

    // Draw the cable pick circle
    ctx.fillStyle = PICK_COLOR;
    ctx.beginPath();
    ctx.arc(pickCenterX, pickCenterY, PICK_RADIUS, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Label inside the circle
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 8px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawCableText(ctx, 'PICK', pickCenterX, pickCenterY, rearView);
  }

  // === Draw cable routes ===
  // With pick:    wall (drop point) → pick → floor → equipment
  // Without pick: wall (drop point) → floor → equipment

  // Offsets to prevent cable overlap on shared horizontal runs
  const POWER_WALL_TOP_Y = wallTopY - 4;  // power runs above wall top edge
  const POWER_WALL_BOTTOM_Y = wallBottomY - 4; // power bottom-entry runs above wall bottom edge
  const DATA_WALL_TOP_Y = wallTopY + 4;   // data runs below wall top edge
  const DATA_WALL_BOTTOM_Y = wallBottomY + 4; // data bottom-entry runs below wall bottom edge
  const POWER_FLOOR_Y = floorY - 5;       // power runs above floor line
  const DATA_FLOOR_Y = floorY + 5;        // data primary runs below floor line
  const BACKUP_FLOOR_Y = floorY + 12;     // data backup runs further below floor line

  function drawCablePath(ctx, offsetX, cableWallTopY, cableFloorY, targetFloorX, targetBoxTopY) {
    ctx.beginPath();
    // Start at wall drop point (top of wall)
    ctx.moveTo(dropX + offsetX, cableWallTopY);

    if (cablePick > 0) {
      // Wall → pick circle
      ctx.lineTo(pickCenterX + offsetX, pickCenterY);
      // Pick → straight down to floor
      ctx.lineTo(pickCenterX + offsetX, cableFloorY);
    } else {
      // No pick — straight down from wall to floor
      ctx.lineTo(dropX + offsetX, cableFloorY);
    }

    // Along floor to equipment
    ctx.lineTo(targetFloorX, cableFloorY);
    // Up into equipment box
    ctx.lineTo(targetFloorX, targetBoxTopY);
    ctx.stroke();
  }

  // Deferred overlays — markers, brackets, labels drawn AFTER all cable lines
  const deferredOverlays = [];

  // 'Behind' drop with dead panels: cables run behind LIVE panels only, so each one
  // routes from its target through the live-panel grid to a "muster" cell where the
  // bundle leaves the wall for the floor — never floating across a dead region.
  // When nothing is deleted this is inactive and the original straight routing runs.
  const dropCol = Math.max(0, Math.min(pw - 1, colAtPx(dropX - adjWallLeftX)));
  let muster = null;
  if (dropPos === 'behind' && screenDeletedPanels.size > 0 && !distBoxOnWall) {
    const bottomRow = totalRows - 1;
    if (!screenDeletedPanels.has(dropCol + ',' + bottomRow)) {
      muster = { col: dropCol, row: bottomRow };
    } else {
      for (let dist = 1; dist < pw && !muster; dist++) {
        if (dropCol - dist >= 0 && !screenDeletedPanels.has((dropCol - dist) + ',' + bottomRow)) muster = { col: dropCol - dist, row: bottomRow };
        else if (dropCol + dist < pw && !screenDeletedPanels.has((dropCol + dist) + ',' + bottomRow)) muster = { col: dropCol + dist, row: bottomRow };
      }
      if (!muster && typeof findNearestNonDeleted === 'function') muster = findNearestNonDeleted(dropCol, bottomRow, pw, totalRows, screenDeletedPanels);
    }
  }
  // On a drawn screen the bundle leaves from the middle of the muster cell's panel
  if (muster && freeRoute) {
    const m = freeCablePanelAt(freeRoute, muster.col, muster.row);
    muster = freeCablePanelCentre(m.boxes[m.i]);
  }
  const liveRouteActive = !!muster;
  // Route one cable from (startCol,startRow) through live panels to the muster cell,
  // then down to the floor equipment. Draws clean right angles (the router is
  // 4-directional). Returns false without side effects when routing can't apply so
  // the caller falls back to the original drawing.
  // Diagonal per-cable offset (dx AND dy) so the three cable colours run side-by-side
  // and stay separated on BOTH vertical and horizontal segments (not just verticals).
  function drawLivePanelRoute(startCol, startRow, offX, offY, color, width, floorY, targetX, boxTopY) {
    if (!liveRouteActive || typeof findCableGridPath !== 'function') return false;
    const path = cablePath(startCol, startRow, muster.col, muster.row);
    if (!path || path.length === 0) return false;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(adjWallLeftX + colMidX(path[0].col) + offX, wallTopY + rowFracOff(path[0].row, 0.5) + offY);
    for (let i = 1; i < path.length; i++) {
      ctx.lineTo(adjWallLeftX + colMidX(path[i].col) + offX, wallTopY + rowFracOff(path[i].row, 0.5) + offY);
    }
    const mx = adjWallLeftX + colMidX(muster.col) + offX;
    ctx.lineTo(mx, floorY);
    ctx.lineTo(targetX, floorY);
    ctx.lineTo(targetX, boxTopY);
    ctx.stroke();
    return true;
  }

  // Power cables — one per SOCA, drawn from the placements resolved above. Everything
  // positional was decided there in wall-relative coords; here it just gets the wall's
  // origin added back on.
  let socaOverlayMinY = Infinity;

  for (const place of socaPlacements) {
    const fromBottom = place.fromBottom;
    const inboard = place.inboard;
    const landingX = adjWallLeftX + place.landingOffX;
    const feedCenterY = wallTopY + place.feedMidOff;
    const edgeRow = place.feedRow;
    const landingCol = place.landingCol;

    // Draw cable based on power in position. With dead panels ('behind'), route the
    // feed through live panels to the muster cell instead of floating to the drop.
    ctx.strokeStyle = POWER_COLOR;
    ctx.lineWidth = 2.5;
    if (!(liveRouteActive && drawLivePanelRoute(landingCol, edgeRow, -8, -8, POWER_COLOR, 2.5, POWER_FLOOR_Y, distroX, equipY + BOX_H))) {
      ctx.beginPath();
      if (fromBottom) {
        // Bottom routing: landing at bottom → along bottom → drop → floor → distro
        if (inboard) ctx.moveTo(landingX - 3, feedCenterY);
        else ctx.moveTo(landingX - 3, POWER_WALL_BOTTOM_Y);
        ctx.lineTo(landingX - 3, POWER_WALL_BOTTOM_Y);
        ctx.lineTo(dropX - 3, POWER_WALL_BOTTOM_Y);
        ctx.lineTo(dropX - 3, POWER_FLOOR_Y);
        ctx.lineTo(distroX, POWER_FLOOR_Y);
        ctx.lineTo(distroX, equipY + BOX_H);
      } else {
        // Top routing (default): landing → along top → drop → pick → floor → distro
        if (inboard) ctx.moveTo(landingX - 3, feedCenterY);
        else ctx.moveTo(landingX - 3, POWER_WALL_TOP_Y);
        ctx.lineTo(landingX - 3, POWER_WALL_TOP_Y);
        ctx.lineTo(dropX - 3, POWER_WALL_TOP_Y);
        if (cablePick > 0) {
          ctx.lineTo(pickCenterX - 3, pickCenterY);
          ctx.lineTo(pickCenterX - 3, POWER_FLOOR_Y);
        } else {
          ctx.lineTo(dropX - 3, POWER_FLOOR_Y);
        }
        ctx.lineTo(distroX, POWER_FLOOR_Y);
        ctx.lineTo(distroX, equipY + BOX_H);
      }
      ctx.stroke();
    }

    // Defer SOCA marker, bracket, and label to draw on top of all cables.
    // When live-routed, the dot sits at the panel centre where the cable starts
    // (matching the power cable's diagonal offset) so it connects to the line.
    const _landingX = landingX;
    const _socaDotX = liveRouteActive ? (landingX - 8) : landingX;
    const _socaDotY = liveRouteActive
      ? (feedCenterY - 8)
      : (inboard ? feedCenterY : (fromBottom ? wallBottomY : wallTopY));
    const _bracketStartX = adjWallLeftX + place.bracketStartOffX;
    const _bracketEndX = adjWallLeftX + place.bracketEndOffX;
    const _bracketY = wallTopY + place.bracketOffY;
    const _labelFont = place.labelFont, _labelText = place.labelText, _labelW = place.labelW;
    const _labelH = SOCA_LABEL_H;
    const _plateLabel = place.plateLabel;

    const _rectTop = fromBottom ? _bracketY - 6 : _bracketY - _labelH - 2;
    if (_rectTop < socaOverlayMinY) socaOverlayMinY = _rectTop;

    deferredOverlays.push(function() {
      // SOCA landing marker on wall
      ctx.fillStyle = POWER_COLOR;
      ctx.beginPath();
      ctx.arc(_socaDotX, _socaDotY, 5, 0, Math.PI * 2);
      ctx.fill();

      // SOCA bracket and label
      ctx.strokeStyle = POWER_COLOR;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (fromBottom) {
        ctx.moveTo(_bracketStartX, _bracketY - 6);
        ctx.lineTo(_bracketStartX, _bracketY);
        ctx.lineTo(_bracketEndX, _bracketY);
        ctx.lineTo(_bracketEndX, _bracketY - 6);
      } else {
        ctx.moveTo(_bracketStartX, _bracketY + 6);
        ctx.lineTo(_bracketStartX, _bracketY);
        ctx.lineTo(_bracketEndX, _bracketY);
        ctx.lineTo(_bracketEndX, _bracketY + 6);
      }
      ctx.stroke();

      const textY = fromBottom ? _bracketY + 2 : _bracketY - 2;
      if (_plateLabel) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(_landingX - _labelW / 2, fromBottom ? textY : textY - _labelH, _labelW, _labelH);
      }
      ctx.fillStyle = isPrintMode ? fgColor : POWER_COLOR;
      ctx.font = _labelFont;
      ctx.textAlign = 'center';
      ctx.textBaseline = fromBottom ? 'top' : 'bottom';
      drawCableText(ctx, _labelText, _landingX, textY, rearView);
    });
  }

  // === Data cables — one per data line, all cyan; backup in pink if redundancy ===
  const DATA_OFFSET = 6; // horizontal offset from power cables (power uses -3, data uses +6)
  const BACKUP_OFFSET = 16; // backup cables offset further out (10px gap from primary)
  const dataFanWidth = dataLineCount <= 4 ? 2.5 : (dataLineCount <= 8 ? 2.0 : 1.5);

  // Helper: draw a label to the right of a dot with dark background
  function drawCableLabel(labelText, x, y, color) {
    ctx.font = (cableDiagramPdfMode ? 'bold 16px' : 'bold 10px') + ' Arial';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lw = ctx.measureText(labelText).width + 4;
    // Rear view: counter-flip the whole label about its anchor so the bg + text
    // render normally (readable, to the right of the mirrored dot).
    if (rearView) { ctx.save(); ctx.translate(x, y); ctx.scale(-1, 1); ctx.translate(-x, -y); }
    ctx.fillStyle = bgColor;
    ctx.fillRect(x + 6, y - 7, lw, 14);
    ctx.fillStyle = isPrintMode ? fgColor : color;
    ctx.fillText(labelText, x + 7, y);
    if (rearView) { ctx.restore(); }
  }

  // Helper: draw a dot marker
  function drawMarker(x, y, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Helper: compute target Y inside the wall for an entry/exit panel. A drawn screen's
  // panel spans pt.ch cells (its row is its centre less half a cell), so the third is of it.
  function getPanelTargetY(pt, fromBottom) {
    const frac = fromBottom ? 2 / 3 : 1 / 3;
    if (pt.ch) return wallTopY + rowFracOff(pt.row + 0.5 - pt.ch / 2, frac * pt.ch);
    return wallTopY + rowFracOff(pt.row, frac);
  }

  if (distBoxOnWall) {
    // Compute dist box positions from settings (independent H and V for main/backup)
    const distBoxMainHorizPos = screen.data.distBoxMainHorizPosition || screen.data.distBoxHorizPosition || 'center';
    const distBoxBackupHorizPos = screen.data.distBoxBackupHorizPosition || screen.data.distBoxHorizPosition || 'center';
    const distBoxMainVert = screen.data.distBoxMainVertPosition || 'top';
    const distBoxBackupVert = screen.data.distBoxBackupVertPosition || 'top';
    const twoDistBoxes = dataRedundancy && (distBoxMainHorizPos !== distBoxBackupHorizPos || distBoxMainVert !== distBoxBackupVert);

    // Helper: compute dist box center X from horiz position
    function getDistBoxCenterX(horizPos) {
      let cx;
      if (horizPos === 'sr') {
        cx = adjWallLeftX + 2 * panelPixelW;
      } else if (horizPos === 'sl') {
        cx = wallRightX - 2 * panelPixelW;
      } else {
        cx = wallCenterX;
      }
      return Math.min(Math.max(cx, adjWallLeftX + BOX_W / 2), wallRightX - BOX_W / 2);
    }

    const mainDistBoxCenterX = getDistBoxCenterX(distBoxMainHorizPos);
    const mainDistBoxLeftX = mainDistBoxCenterX - BOX_W / 2;
    const mainDistBoxRightX = mainDistBoxCenterX + BOX_W / 2;
    const backupDistBoxCenterX = twoDistBoxes ? getDistBoxCenterX(distBoxBackupHorizPos) : mainDistBoxCenterX;
    const backupDistBoxLeftX = backupDistBoxCenterX - BOX_W / 2;
    const backupDistBoxRightX = backupDistBoxCenterX + BOX_W / 2;

    // Vertical positions for main and backup
    const mainDistBoxTopY = distBoxMainVert === 'bottom' ? wallBottomY - BOX_H - 10 : wallTopY + 35;
    const mainDistBoxBottomY = mainDistBoxTopY + BOX_H;
    const backupDistBoxTopY = twoDistBoxes
      ? (distBoxBackupVert === 'bottom' ? wallBottomY - BOX_H - 10 : wallTopY + 35)
      : mainDistBoxTopY;
    const backupDistBoxBottomY = backupDistBoxTopY + BOX_H;

    // Primary trunk cable: main dist box → wall edge → drop → floor → processor
    ctx.strokeStyle = DISTBOX_COLOR;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (distBoxMainVert === 'bottom') {
      ctx.moveTo(mainDistBoxCenterX + DATA_OFFSET, mainDistBoxBottomY);
      ctx.lineTo(mainDistBoxCenterX + DATA_OFFSET, DATA_WALL_BOTTOM_Y);
      ctx.lineTo(dropX + DATA_OFFSET, DATA_WALL_BOTTOM_Y);
      ctx.lineTo(dropX + DATA_OFFSET, DATA_FLOOR_Y);
      ctx.lineTo(procX, DATA_FLOOR_Y);
      ctx.lineTo(procX, equipY + BOX_H);
    } else {
      ctx.moveTo(mainDistBoxCenterX + DATA_OFFSET, mainDistBoxTopY);
      ctx.lineTo(mainDistBoxCenterX + DATA_OFFSET, DATA_WALL_TOP_Y);
      ctx.lineTo(dropX + DATA_OFFSET, DATA_WALL_TOP_Y);
      if (cablePick > 0) {
        ctx.lineTo(pickCenterX + DATA_OFFSET, pickCenterY);
        ctx.lineTo(pickCenterX + DATA_OFFSET, DATA_FLOOR_Y);
      } else {
        ctx.lineTo(dropX + DATA_OFFSET, DATA_FLOOR_Y);
      }
      ctx.lineTo(procX, DATA_FLOOR_Y);
      ctx.lineTo(procX, equipY + BOX_H);
    }
    ctx.stroke();

    // Backup trunk cable (if redundancy) — white, from backup dist box position
    if (dataRedundancy) {
      ctx.strokeStyle = TRUNK_COLOR;
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (distBoxBackupVert === 'bottom') {
        ctx.moveTo(backupDistBoxCenterX + BACKUP_OFFSET, backupDistBoxBottomY);
        ctx.lineTo(backupDistBoxCenterX + BACKUP_OFFSET, DATA_WALL_BOTTOM_Y);
        ctx.lineTo(dropX + BACKUP_OFFSET, DATA_WALL_BOTTOM_Y);
        ctx.lineTo(dropX + BACKUP_OFFSET, BACKUP_FLOOR_Y);
        ctx.lineTo(procX + 8, BACKUP_FLOOR_Y);
        ctx.lineTo(procX + 8, equipY + BOX_H);
      } else {
        ctx.moveTo(backupDistBoxCenterX + BACKUP_OFFSET, backupDistBoxTopY);
        ctx.lineTo(backupDistBoxCenterX + BACKUP_OFFSET, DATA_WALL_TOP_Y);
        ctx.lineTo(dropX + BACKUP_OFFSET, DATA_WALL_TOP_Y);
        if (cablePick > 0) {
          ctx.lineTo(pickCenterX + BACKUP_OFFSET, pickCenterY);
          ctx.lineTo(pickCenterX + BACKUP_OFFSET, BACKUP_FLOOR_Y);
        } else {
          ctx.lineTo(dropX + BACKUP_OFFSET, BACKUP_FLOOR_Y);
        }
        ctx.lineTo(procX + 8, BACKUP_FLOOR_Y);
        ctx.lineTo(procX + 8, equipY + BOX_H);
      }
      ctx.stroke();
    }

    // Fan-out: L-shaped lines from dist box to each entry + backup exit
    const fanPrimaryY = twoDistBoxes
      ? mainDistBoxTopY + BOX_H / 2
      : mainDistBoxTopY + BOX_H / 2 - 3;
    const fanBackupY = twoDistBoxes
      ? backupDistBoxTopY + BOX_H / 2
      : mainDistBoxTopY + BOX_H / 2 + 3;

    for (const dl of dataLineIndexes(Object.assign({}, exitPoints, entryPoints))) {
      const entry = entryPoints[dl];
      if (entry) {
        const entryPxX = adjWallLeftX + colMidX(entry.col);
        const entryPxY = wallTopY + rowFracOff(entry.row, 0.5);

        // Primary fan-out — from main dist box to entry panel
        const primaryFanStartX = entryPxX < mainDistBoxCenterX ? mainDistBoxLeftX : mainDistBoxRightX;
        ctx.strokeStyle = DATA_COLOR;
        ctx.lineWidth = 1.0;
        ctx.globalAlpha = 0.6;
        ctx.beginPath();

        if (screenDeletedPanels.size > 0 && typeof findCableGridPath === 'function') {
          var dbCol = colAtPx(mainDistBoxCenterX - adjWallLeftX);
          var dbRow = rowGeo.rowAt(fanPrimaryY - wallTopY);
          if (dbRow < 0) dbRow = (fanPrimaryY < wallTopY) ? 0 : totalRows - 1;
          dbCol = Math.max(0, Math.min(dbCol, pw - 1));
          dbRow = Math.max(0, Math.min(dbRow, totalRows - 1));
          if (screenDeletedPanels.has(dbCol + ',' + dbRow)) {
            var nearest = findNearestNonDeleted(dbCol, dbRow, pw, totalRows, screenDeletedPanels);
            dbCol = nearest.col; dbRow = nearest.row;
          }
          var path = cablePath(dbCol, dbRow, entry.col, entry.row);
          if (path && path.length > 0) {
            ctx.moveTo(primaryFanStartX, fanPrimaryY);
            ctx.lineTo(adjWallLeftX + colMidX(path[0].col), wallTopY + rowFracOff(path[0].row, 0.5));
            for (var pi = 1; pi < path.length; pi++) {
              ctx.lineTo(adjWallLeftX + colMidX(path[pi].col), wallTopY + rowFracOff(path[pi].row, 0.5));
            }
          } else {
            ctx.moveTo(primaryFanStartX, fanPrimaryY);
            ctx.lineTo(entryPxX - 2, fanPrimaryY);
            ctx.lineTo(entryPxX - 2, entryPxY);
          }
        } else {
          ctx.moveTo(primaryFanStartX, fanPrimaryY);
          ctx.lineTo(entryPxX - 2, fanPrimaryY);
          ctx.lineTo(entryPxX - 2, entryPxY);
        }
        ctx.stroke();
        ctx.globalAlpha = 1.0;

        deferredOverlays.push(function() {
          drawMarker(entryPxX, entryPxY, 4, DATA_COLOR);
          drawCableLabel('D' + shownLine(dl + 1), entryPxX, entryPxY, DATA_COLOR);
        });
      }

      // Backup fan-out to exit panel — from backup dist box
      if (dataRedundancy) {
        const exit = exitPoints[dl];
        if (exit) {
          const exitPxX = adjWallLeftX + colMidX(exit.col);
          const exitPxY = wallTopY + rowFracOff(exit.row, 0.5);

          const backupFanStartX = exitPxX < backupDistBoxCenterX ? backupDistBoxLeftX : backupDistBoxRightX;
          ctx.strokeStyle = BACKUP_COLOR;
          ctx.lineWidth = 1.0;
          ctx.globalAlpha = 0.6;
          ctx.beginPath();

          if (screenDeletedPanels.size > 0 && typeof findCableGridPath === 'function') {
            var bCol = colAtPx(backupDistBoxCenterX - adjWallLeftX);
            var bRow = rowGeo.rowAt(fanBackupY - wallTopY);
            if (bRow < 0) bRow = (fanBackupY < wallTopY) ? 0 : totalRows - 1;
            bCol = Math.max(0, Math.min(bCol, pw - 1));
            bRow = Math.max(0, Math.min(bRow, totalRows - 1));
            if (screenDeletedPanels.has(bCol + ',' + bRow)) {
              var nearest = findNearestNonDeleted(bCol, bRow, pw, totalRows, screenDeletedPanels);
              bCol = nearest.col; bRow = nearest.row;
            }
            var path = cablePath(bCol, bRow, exit.col, exit.row);
            if (path && path.length > 0) {
              ctx.moveTo(backupFanStartX, fanBackupY);
              ctx.lineTo(adjWallLeftX + colMidX(path[0].col), wallTopY + rowFracOff(path[0].row, 0.5));
              for (var pi = 1; pi < path.length; pi++) {
                ctx.lineTo(adjWallLeftX + colMidX(path[pi].col), wallTopY + rowFracOff(path[pi].row, 0.5));
              }
            } else {
              ctx.moveTo(backupFanStartX, fanBackupY);
              ctx.lineTo(exitPxX + 2, fanBackupY);
              ctx.lineTo(exitPxX + 2, exitPxY);
            }
          } else {
            ctx.moveTo(backupFanStartX, fanBackupY);
            ctx.lineTo(exitPxX + 2, fanBackupY);
            ctx.lineTo(exitPxX + 2, exitPxY);
          }
          ctx.stroke();
          ctx.globalAlpha = 1.0;

          deferredOverlays.push(function() {
            drawMarker(exitPxX, exitPxY, 3, BACKUP_COLOR);
            drawCableLabel('B' + shownLine(dl + 1), exitPxX, exitPxY, BACKUP_COLOR);
          });
        }
      }
    }
  } else {
    // No dist box: fan segments → drop point, then bundle cable to processor

    // Check which edges have entries (primary + backup)
    let hasTopEntry = false, hasBottomEntry = false;
    let hasTopExit = false, hasBottomExit = false;
    for (const dl of dataLineIndexes(Object.assign({}, exitPoints, entryPoints))) {
      const entry = entryPoints[dl];
      if (entry) {
        if (entry.row >= totalRows / 2) hasBottomEntry = true;
        else hasTopEntry = true;
      }
      if (dataRedundancy) {
        const exit = exitPoints[dl];
        if (exit) {
          if (exit.row >= totalRows / 2) hasBottomExit = true;
          else hasTopExit = true;
        }
      }
    }

    // Primary bundle cable (cyan): drop → pick → floor → processor
    ctx.strokeStyle = DATA_COLOR;
    ctx.lineWidth = 3;
    if (!liveRouteActive && hasTopEntry) {
      ctx.beginPath();
      ctx.moveTo(dropX + DATA_OFFSET, DATA_WALL_TOP_Y);
      if (cablePick > 0) {
        ctx.lineTo(pickCenterX + DATA_OFFSET, pickCenterY);
        ctx.lineTo(pickCenterX + DATA_OFFSET, DATA_FLOOR_Y);
      } else {
        ctx.lineTo(dropX + DATA_OFFSET, DATA_FLOOR_Y);
      }
      ctx.lineTo(dataEndX, DATA_FLOOR_Y);
      ctx.lineTo(dataEndX, dataEndY);
      ctx.stroke();
    }
    if (!liveRouteActive && hasBottomEntry) {
      // Bottom bundle merges into the top bundle's vertical drop
      const dataDropX = cablePick > 0 ? pickCenterX + DATA_OFFSET : dropX + DATA_OFFSET;
      ctx.beginPath();
      ctx.moveTo(dropX + DATA_OFFSET, DATA_WALL_BOTTOM_Y);
      ctx.lineTo(dataDropX, DATA_WALL_BOTTOM_Y); // horizontal to meet vertical drop
      if (!hasTopEntry) {
        // No top bundle — draw own vertical drop to floor and processor
        ctx.lineTo(dataDropX, DATA_FLOOR_Y);
        ctx.lineTo(dataEndX, DATA_FLOOR_Y);
        ctx.lineTo(dataEndX, dataEndY);
      }
      ctx.stroke();
    }

    // Backup bundle cable (pink) if redundancy
    if (dataRedundancy) {
      ctx.strokeStyle = BACKUP_COLOR;
      ctx.lineWidth = 3;
      if (!liveRouteActive && hasTopExit) {
        ctx.beginPath();
        ctx.moveTo(dropX + BACKUP_OFFSET, DATA_WALL_TOP_Y);
        if (cablePick > 0) {
          ctx.lineTo(pickCenterX + BACKUP_OFFSET, pickCenterY);
          ctx.lineTo(pickCenterX + BACKUP_OFFSET, BACKUP_FLOOR_Y);
        } else {
          ctx.lineTo(dropX + BACKUP_OFFSET, BACKUP_FLOOR_Y);
        }
        ctx.lineTo(dataEndX + 8, BACKUP_FLOOR_Y);
        ctx.lineTo(dataEndX + 8, dataEndY);
        ctx.stroke();
      }
      if (!liveRouteActive && hasBottomExit) {
        // Bottom backup merges into the top backup's vertical drop
        const backupDropX = cablePick > 0 ? pickCenterX + BACKUP_OFFSET : dropX + BACKUP_OFFSET;
        ctx.beginPath();
        ctx.moveTo(dropX + BACKUP_OFFSET, DATA_WALL_BOTTOM_Y);
        ctx.lineTo(backupDropX, DATA_WALL_BOTTOM_Y); // horizontal to meet vertical drop
        if (!hasTopExit) {
          // No top bundle — draw own vertical drop to floor and processor
          ctx.lineTo(backupDropX, BACKUP_FLOOR_Y);
          ctx.lineTo(dataEndX + 8, BACKUP_FLOOR_Y);
          ctx.lineTo(dataEndX + 8, dataEndY);
        }
        ctx.stroke();
      }
    }

    // Primary fan segments: entry panel → wall edge → drop
    for (const dl of dataLineIndexes(entryPoints)) {
      const entry = entryPoints[dl];
      if (!entry) continue;

      const landingX = adjWallLeftX + colMidX(entry.col);
      const isBottomEntry = entry.row >= totalRows / 2;
      const panelTargetY = getPanelTargetY(entry, isBottomEntry);

      ctx.strokeStyle = DATA_COLOR;
      ctx.lineWidth = dataFanWidth;
      if (liveRouteActive && drawLivePanelRoute(entry.col, entry.row, 0, 0, DATA_COLOR, dataFanWidth, DATA_FLOOR_Y, dataEndX, dataEndY)) {
        // routed through live panels to the muster cell above
      } else {
      ctx.beginPath();

      if (screenDeletedPanels.size > 0 && typeof findCableGridPath === 'function') {
        var targetRow = isBottomEntry ? totalRows - 1 : 0;
        var targetCol = entry.col;
        // Find nearest non-deleted cell IN the edge row (search left/right)
        if (screenDeletedPanels.has(targetCol + ',' + targetRow)) {
          var foundInEdgeRow = false;
          for (var dist = 1; dist < pw; dist++) {
            if (targetCol - dist >= 0 && !screenDeletedPanels.has((targetCol - dist) + ',' + targetRow)) {
              targetCol = targetCol - dist; foundInEdgeRow = true; break;
            }
            if (targetCol + dist < pw && !screenDeletedPanels.has((targetCol + dist) + ',' + targetRow)) {
              targetCol = targetCol + dist; foundInEdgeRow = true; break;
            }
          }
          if (!foundInEdgeRow) {
            var nearest = findNearestNonDeleted(entry.col, targetRow, pw, totalRows, screenDeletedPanels);
            targetCol = nearest.col; targetRow = nearest.row;
          }
        }
        var path = cablePath(entry.col, entry.row, targetCol, targetRow);
        if (path && path.length > 0) {
          ctx.moveTo(adjWallLeftX + colMidX(path[0].col), wallTopY + rowFracOff(path[0].row, 0.5));
          for (var pi = 1; pi < path.length; pi++) {
            ctx.lineTo(adjWallLeftX + colMidX(path[pi].col), wallTopY + rowFracOff(path[pi].row, 0.5));
          }
          var lastCell = path[path.length - 1];
          var lastCX = adjWallLeftX + colMidX(lastCell.col);
          if (isBottomEntry) {
            ctx.lineTo(lastCX, DATA_WALL_BOTTOM_Y);
            ctx.lineTo(dropX + DATA_OFFSET, DATA_WALL_BOTTOM_Y);
          } else {
            ctx.lineTo(lastCX, DATA_WALL_TOP_Y);
            ctx.lineTo(dropX + DATA_OFFSET, DATA_WALL_TOP_Y);
          }
        } else {
          ctx.moveTo(landingX, panelTargetY);
          if (isBottomEntry) {
            ctx.lineTo(landingX, DATA_WALL_BOTTOM_Y);
            ctx.lineTo(dropX + DATA_OFFSET, DATA_WALL_BOTTOM_Y);
          } else {
            ctx.lineTo(landingX, DATA_WALL_TOP_Y);
            ctx.lineTo(dropX + DATA_OFFSET, DATA_WALL_TOP_Y);
          }
        }
      } else {
        ctx.moveTo(landingX, panelTargetY);
        if (isBottomEntry) {
          ctx.lineTo(landingX, DATA_WALL_BOTTOM_Y);
          ctx.lineTo(dropX + DATA_OFFSET, DATA_WALL_BOTTOM_Y);
        } else {
          ctx.lineTo(landingX, DATA_WALL_TOP_Y);
          ctx.lineTo(dropX + DATA_OFFSET, DATA_WALL_TOP_Y);
        }
      }
      ctx.stroke();
      }

      const _dDotY = liveRouteActive ? (wallTopY + rowFracOff(entry.row, 0.5)) : panelTargetY;
      deferredOverlays.push(function() {
        drawMarker(landingX, _dDotY, 4, DATA_COLOR);
        drawCableLabel('D' + shownLine(dl + 1), landingX, _dDotY, DATA_COLOR);
      });
    }

    // Backup fan segments (pink): exit panel → wall edge → drop
    if (dataRedundancy) {
      for (const dl of dataLineIndexes(exitPoints)) {
        const exit = exitPoints[dl];
        if (!exit) continue;

        const landingX = adjWallLeftX + colMidX(exit.col);
        const isBottomExit = exit.row >= totalRows / 2;
        const panelTargetY = getPanelTargetY(exit, isBottomExit);

        ctx.strokeStyle = BACKUP_COLOR;
        ctx.lineWidth = dataFanWidth;
        if (liveRouteActive && drawLivePanelRoute(exit.col, exit.row, 8, 8, BACKUP_COLOR, dataFanWidth, BACKUP_FLOOR_Y, dataEndX + 8, dataEndY)) {
          // routed through live panels to the muster cell above
        } else {
        ctx.beginPath();

        if (screenDeletedPanels.size > 0 && typeof findCableGridPath === 'function') {
          var targetRow = isBottomExit ? totalRows - 1 : 0;
          var targetCol = exit.col;
          // Find nearest non-deleted cell IN the edge row (search left/right)
          if (screenDeletedPanels.has(targetCol + ',' + targetRow)) {
            var foundInEdgeRow = false;
            for (var dist = 1; dist < pw; dist++) {
              if (targetCol - dist >= 0 && !screenDeletedPanels.has((targetCol - dist) + ',' + targetRow)) {
                targetCol = targetCol - dist; foundInEdgeRow = true; break;
              }
              if (targetCol + dist < pw && !screenDeletedPanels.has((targetCol + dist) + ',' + targetRow)) {
                targetCol = targetCol + dist; foundInEdgeRow = true; break;
              }
            }
            if (!foundInEdgeRow) {
              var nearest = findNearestNonDeleted(exit.col, targetRow, pw, totalRows, screenDeletedPanels);
              targetCol = nearest.col; targetRow = nearest.row;
            }
          }
          var path = cablePath(exit.col, exit.row, targetCol, targetRow);
          if (path && path.length > 0) {
            ctx.moveTo(adjWallLeftX + colMidX(path[0].col), wallTopY + rowFracOff(path[0].row, 0.5));
            for (var pi = 1; pi < path.length; pi++) {
              ctx.lineTo(adjWallLeftX + colMidX(path[pi].col), wallTopY + rowFracOff(path[pi].row, 0.5));
            }
            var lastCell = path[path.length - 1];
            var lastCX = adjWallLeftX + colMidX(lastCell.col);
            if (isBottomExit) {
              ctx.lineTo(lastCX, DATA_WALL_BOTTOM_Y);
              ctx.lineTo(dropX + BACKUP_OFFSET, DATA_WALL_BOTTOM_Y);
            } else {
              ctx.lineTo(lastCX, DATA_WALL_TOP_Y);
              ctx.lineTo(dropX + BACKUP_OFFSET, DATA_WALL_TOP_Y);
            }
          } else {
            ctx.moveTo(landingX, panelTargetY);
            if (isBottomExit) {
              ctx.lineTo(landingX, DATA_WALL_BOTTOM_Y);
              ctx.lineTo(dropX + BACKUP_OFFSET, DATA_WALL_BOTTOM_Y);
            } else {
              ctx.lineTo(landingX, DATA_WALL_TOP_Y);
              ctx.lineTo(dropX + BACKUP_OFFSET, DATA_WALL_TOP_Y);
            }
          }
        } else {
          ctx.moveTo(landingX, panelTargetY);
          if (isBottomExit) {
            ctx.lineTo(landingX, DATA_WALL_BOTTOM_Y);
            ctx.lineTo(dropX + BACKUP_OFFSET, DATA_WALL_BOTTOM_Y);
          } else {
            ctx.lineTo(landingX, DATA_WALL_TOP_Y);
            ctx.lineTo(dropX + BACKUP_OFFSET, DATA_WALL_TOP_Y);
          }
        }
        ctx.stroke();
        }

        const _bDotX = liveRouteActive ? (landingX + 8) : landingX;
        const _bDotY = liveRouteActive ? (wallTopY + rowFracOff(exit.row, 0.5) + 8) : panelTargetY;
        deferredOverlays.push(function() {
          drawMarker(_bDotX, _bDotY, 3, BACKUP_COLOR);
          drawCableLabel('B' + shownLine(dl + 1), _bDotX, _bDotY, BACKUP_COLOR);
        });
      }
    }
  }

  // === Draw server-to-processor cable ===
  if (serverToProcessor > 0) {
    ctx.strokeStyle = SERVER_COLOR;
    ctx.lineWidth = 2;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(serverBoxX + BOX_W, serverBoxCenterY);      // right edge of server box
    ctx.lineTo(serverBoxX + BOX_W, equipY + BOX_H / 2);   // vertical down to floor level
    ctx.lineTo(procX - BOX_W / 2, equipY + BOX_H / 2);    // horizontal right to proc box
    ctx.stroke();

    // Cable length label on the vertical segment (between server box and floor)
    const srvLabelText = cableLabel(serverToProcessor);
    const srvLabelX = serverBoxX + BOX_W + 4;
    const srvLabelY = (serverBoxCenterY + equipY + BOX_H / 2) / 2;
    const srvFontSize = cableDiagramPdfMode ? 24 : 10;
    ctx.font = 'bold ' + srvFontSize + 'px Arial';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const srvTw = ctx.measureText(srvLabelText).width + 6;
    const srvTh = srvFontSize + 6;
    // Rear view: counter-flip the whole label about its anchor so it stays readable.
    if (rearView) { ctx.save(); ctx.translate(srvLabelX, srvLabelY); ctx.scale(-1, 1); ctx.translate(-srvLabelX, -srvLabelY); }
    ctx.fillStyle = bgColor;
    ctx.fillRect(srvLabelX, srvLabelY - srvTh / 2, srvTw, srvTh);
    ctx.fillStyle = isPrintMode ? fgColor : SERVER_COLOR;
    ctx.fillText(srvLabelText, srvLabelX + 2, srvLabelY);
    if (rearView) { ctx.restore(); }
  }

  // === Draw deferred overlays (markers, brackets, labels) on top of all cable lines ===
  deferredOverlays.forEach(function(fn) { fn(); });

  // === Remote XD trunk: processor → XD along the floor ===
  // Length is a label, not a measured span — the run is drawn box-edge to box-edge no
  // matter which box sits further out. Redundancy adds a second run to the backup box,
  // which sits right beside the main one.
  if (hasRemoteXd) {
    const trunkMidY = equipY + BOX_H / 2;
    const xdTrunkY = xdBoxY + BOX_H / 2;
    const xdIsRightOfProc = xdX >= procX;
    const trunkFromX = procX + (xdIsRightOfProc ? BOX_W / 2 : -BOX_W / 2);
    const trunkToX = xdX + (xdIsRightOfProc ? -BOX_W / 2 : BOX_W / 2);
    const trunkElbowX = trunkToX + (xdIsRightOfProc ? -2 : 2);
    const drawTrunk = function(color, nudge) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(trunkFromX, trunkMidY + nudge);
      ctx.lineTo(trunkElbowX, trunkMidY + nudge);
      ctx.lineTo(trunkElbowX, xdTrunkY + nudge);
      ctx.lineTo(trunkToX, xdTrunkY + nudge);
      ctx.stroke();
    };
    ctx.setLineDash([]);
    ctx.lineWidth = 3;
    drawTrunk(DISTBOX_COLOR, dataRedundancy ? -3 : 0);
    if (dataRedundancy) drawTrunk(TRUNK_COLOR, 3);

    // Cable length label sitting on the run, matching the server cable's treatment
    const trunkLabelText = cableLabel(xdToProcessor);
    const trunkLabelX = (trunkFromX + trunkElbowX) / 2;
    const trunkLabelY = trunkMidY - BOX_H / 2 - 4;
    const trunkFontSize = isPdf ? 22 : 10;
    ctx.font = 'bold ' + trunkFontSize + 'px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const trunkTw = ctx.measureText(trunkLabelText).width + 6;
    const trunkTh = trunkFontSize + 6;
    if (rearView) { ctx.save(); ctx.translate(trunkLabelX, trunkLabelY); ctx.scale(-1, 1); ctx.translate(-trunkLabelX, -trunkLabelY); }
    ctx.fillStyle = bgColor;
    ctx.fillRect(trunkLabelX - trunkTw / 2, trunkLabelY - trunkTh / 2, trunkTw, trunkTh);
    ctx.fillStyle = isPrintMode ? fgColor : DISTBOX_COLOR;
    ctx.fillText(trunkLabelText, trunkLabelX, trunkLabelY);
    if (rearView) { ctx.restore(); }
  }

  // === Draw equipment boxes ===
  drawCableEquipmentBox(ctx, distroX - BOX_W / 2, equipY, BOX_W, BOX_H, 'DISTRO', POWER_COLOR, rearView);
  drawCableEquipmentBox(ctx, procX - BOX_W / 2, equipY, BOX_W, BOX_H, 'PROC', PROC_COLOR, rearView);
  if (hasRemoteXd) {
    const remoteXdLabel = (screen.calculatedData.distributionBoxName || 'XD').toUpperCase();
    drawCableEquipmentBox(ctx, xdX - BOX_W / 2, xdBoxY, BOX_W, BOX_H, remoteXdLabel, DISTBOX_COLOR, rearView);
  }
  if (serverToProcessor > 0) {
    drawCableEquipmentBox(ctx, serverBoxX, serverBoxY, BOX_W, BOX_H, sourceFeedBoxLabel(sourceName), SERVER_COLOR, rearView);
  }

  // Dist box on wall (when toggle ON)
  if (distBoxOnWall) {
    const dbMainHorizPos = screen.data.distBoxMainHorizPosition || screen.data.distBoxHorizPosition || 'center';
    const dbBackupHorizPos = screen.data.distBoxBackupHorizPosition || screen.data.distBoxHorizPosition || 'center';
    const dbMainVert = screen.data.distBoxMainVertPosition || 'top';
    const dbBackupVert = screen.data.distBoxBackupVertPosition || 'top';
    const dbTwoBoxes = dataRedundancy && (dbMainHorizPos !== dbBackupHorizPos || dbMainVert !== dbBackupVert);

    function getDbCenterX(horizPos) {
      let cx;
      if (horizPos === 'sr') cx = adjWallLeftX + 2 * panelPixelW;
      else if (horizPos === 'sl') cx = wallRightX - 2 * panelPixelW;
      else cx = wallCenterX;
      return Math.min(Math.max(cx, adjWallLeftX + BOX_W / 2), wallRightX - BOX_W / 2);
    }

    const mainDbCenterX = getDbCenterX(dbMainHorizPos);
    const mainDbX = mainDbCenterX - BOX_W / 2;
    const mainDbY = dbMainVert === 'bottom' ? wallBottomY - BOX_H - 10 : wallTopY + 35;

    // Draw main dist box — filled background to cover cables, gold border
    ctx.save();
    ctx.fillStyle = bgColor;
    ctx.fillRect(mainDbX, mainDbY, BOX_W, BOX_H);
    ctx.strokeStyle = DISTBOX_COLOR;
    ctx.lineWidth = 2;
    ctx.strokeRect(mainDbX, mainDbY, BOX_W, BOX_H);
    ctx.fillStyle = isPrintMode ? fgColor : DISTBOX_COLOR;
    ctx.font = (cableDiagramPdfMode ? 'bold 18px' : 'bold 10px') + ' Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawCableText(ctx, dbTwoBoxes ? 'MAIN' : 'DIST BOX', mainDbCenterX, mainDbY + BOX_H / 2, rearView);
    ctx.restore();

    // Draw backup dist box when positions differ
    if (dbTwoBoxes) {
      const backupDbCenterX = getDbCenterX(dbBackupHorizPos);
      const backupDbX = backupDbCenterX - BOX_W / 2;
      const backupDbY = dbBackupVert === 'bottom' ? wallBottomY - BOX_H - 10 : wallTopY + 35;
      ctx.save();
      ctx.fillStyle = bgColor;
      ctx.fillRect(backupDbX, backupDbY, BOX_W, BOX_H);
      ctx.strokeStyle = TRUNK_COLOR;
      ctx.lineWidth = 2;
      ctx.strokeRect(backupDbX, backupDbY, BOX_W, BOX_H);
      ctx.fillStyle = isPrintMode ? fgColor : TRUNK_COLOR;
      ctx.font = (cableDiagramPdfMode ? 'bold 18px' : 'bold 10px') + ' Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawCableText(ctx, 'BACKUP', backupDbCenterX, backupDbY + BOX_H / 2, rearView);
      ctx.restore();
    }
  }

  // === Draw dimension lines ===

  // Wall height — right side of wall
  const dimOffsetRight = 18;
  drawCableDimensionLine(ctx, wallRightX + dimOffsetRight, wallTopY, wallRightX + dimOffsetRight, wallBottomY,
    cableLabel(wallHeightFt), fgColor, bgColor, rearView);

  // Wall width — above wall. When power enters from top the SOCA brackets sit above the
  // wall too, so the dimension line is pushed above the highest one actually drawn rather
  // than a fixed guess: at the old fixed offset the dashed line and its own opaque label
  // plate ran straight through the SOCA labels. socaOverlayMinY is Infinity when no SOCA
  // overlay reaches above the wall, which leaves the original offset in place. Clamped so
  // the line's label can never be clipped off the top of the canvas.
  const wallWidthDimY = (powerInPos !== 'bottom')
    ? Math.max(DIM_LABEL_HALF_H + 2,
               Math.min(wallTopY - (isPdf ? 65 : 22), socaOverlayMinY - DIM_CLEARANCE))
    : wallTopY - 12;
  drawCableDimensionLine(ctx, adjWallLeftX, wallWidthDimY, wallRightX, wallWidthDimY,
    cableLabel(wallWidthFt), fgColor, bgColor, rearView);

  // Wall to floor — right side, between wall bottom and floor
  if (wallToFloor > 0) {
    drawCableDimensionLine(ctx, wallRightX + dimOffsetRight + 20, wallBottomY, wallRightX + dimOffsetRight + 20, floorY,
      cableLabel(wallToFloor), fgColor, bgColor, rearView);
  }

  // Cable pick — dimension from drop point to pick circle
  if (cablePick > 0) {
    if (pickBehind) {
      // Vertical: wall top up to pick circle
      const pickDimX = pickCenterX - 25;
      drawCableDimensionLine(ctx, pickDimX, pickCenterY - PICK_RADIUS, pickDimX, wallTopY,
        cableLabel(cablePick), fgColor, bgColor, rearView);
    } else if (dropPos === 'sr') {
      // Horizontal: left wall edge to pick circle
      const pickDimY = pickCenterY - PICK_RADIUS - 14;
      drawCableDimensionLine(ctx, pickCenterX - PICK_RADIUS, pickDimY, adjWallLeftX, pickDimY,
        cableLabel(cablePick), fgColor, bgColor, rearView);
    } else {
      // Horizontal: right wall edge to pick circle
      const pickDimY = pickCenterY - PICK_RADIUS - 14;
      drawCableDimensionLine(ctx, wallRightX, pickDimY, pickCenterX + PICK_RADIUS, pickDimY,
        cableLabel(cablePick), fgColor, bgColor, rearView);
    }
  }

  // Distances to the drop — below floor, nested so the box nearest the wall reads first.
  // The lane is fixed, so these lines only ever change their label, never their extent.
  // Proc-to-XD is labelled on the run itself rather than measured here.
  let dimRowY = floorY + 18;
  if (hasRemoteXd) {
    drawCableDimensionLine(ctx, xdX, dimRowY, dropX, dimRowY,
      cableLabel(xdToWall), fgColor, bgColor, rearView);
    dimRowY += 15;
  }
  drawCableDimensionLine(ctx, procX, dimRowY, dropX, dimRowY,
    cableLabel(processorToWall), fgColor, bgColor, rearView);
  dimRowY += 15;
  drawCableDimensionLine(ctx, distroX, dimRowY, dropX, dimRowY,
    cableLabel(distroToWall), fgColor, bgColor, rearView);

  // End rear-view mirror — legend below is drawn un-flipped (upright, normal order)
  if (rearView) { ctx.restore(); }

  // === Legend ===
  const legendSq = isPdf ? 20 : 10;
  const legendTx = isPdf ? 24 : 14;
  const legendY = isPdf ? canvasH - 18 : canvasH - 14;
  ctx.font = (isPdf ? 20 : 10) + 'px Arial';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = POWER_COLOR;
  ctx.fillRect(MARGIN.left, legendY - legendSq / 2, legendSq, legendSq);
  ctx.fillStyle = fgColor;
  ctx.fillText('Power', MARGIN.left + legendTx, legendY);

  const dataOffX = isPdf ? 90 : 58;
  ctx.fillStyle = DATA_COLOR;
  ctx.fillRect(MARGIN.left + dataOffX, legendY - legendSq / 2, legendSq, legendSq);
  ctx.fillStyle = fgColor;
  ctx.fillText('Data (' + dataLineCount + ')', MARGIN.left + dataOffX + legendTx, legendY);

  let legendOffset = isPdf ? 196 : 120;
  if (dataRedundancy) {
    ctx.fillStyle = BACKUP_COLOR;
    ctx.fillRect(MARGIN.left + legendOffset, legendY - legendSq / 2, legendSq, legendSq);
    ctx.fillStyle = fgColor;
    ctx.fillText('Backup (' + dataLineCount + ')', MARGIN.left + legendOffset + legendTx, legendY);
    legendOffset += isPdf ? 128 : 80;
  }
  if (cablePick > 0) {
    ctx.fillStyle = PICK_COLOR;
    ctx.fillRect(MARGIN.left + legendOffset, legendY - legendSq / 2, legendSq, legendSq);
    ctx.fillStyle = fgColor;
    ctx.fillText('Pick', MARGIN.left + legendOffset + legendTx, legendY);
    legendOffset += isPdf ? 74 : 48;
  }

  if (hasRemoteXd) {
    ctx.fillStyle = DISTBOX_COLOR;
    ctx.fillRect(MARGIN.left + legendOffset, legendY - legendSq / 2, legendSq, legendSq);
    ctx.fillStyle = fgColor;
    ctx.fillText(dataRedundancy ? 'Main Trunk' : 'Trunk', MARGIN.left + legendOffset + legendTx, legendY);
    legendOffset += dataRedundancy ? (isPdf ? 120 : 75) : (isPdf ? 88 : 55);

    if (dataRedundancy) {
      ctx.fillStyle = TRUNK_COLOR;
      ctx.fillRect(MARGIN.left + legendOffset, legendY - legendSq / 2, legendSq, legendSq);
      ctx.fillStyle = fgColor;
      ctx.fillText('Backup Trunk', MARGIN.left + legendOffset + legendTx, legendY);
      legendOffset += isPdf ? 134 : 85;
    }
  }

  if (distBoxOnWall) {
    const legendMainHoriz = screen.data.distBoxMainHorizPosition || screen.data.distBoxHorizPosition || 'center';
    const legendBackupHoriz = screen.data.distBoxBackupHorizPosition || screen.data.distBoxHorizPosition || 'center';
    const legendMainVert = screen.data.distBoxMainVertPosition || 'top';
    const legendBackupVert = screen.data.distBoxBackupVertPosition || 'top';
    const legendTwoBoxes = dataRedundancy && (legendMainHoriz !== legendBackupHoriz || legendMainVert !== legendBackupVert);

    ctx.fillStyle = DISTBOX_COLOR;
    ctx.fillRect(MARGIN.left + legendOffset, legendY - legendSq / 2, legendSq, legendSq);
    ctx.fillStyle = fgColor;
    ctx.fillText(legendTwoBoxes ? 'Main Trunk' : 'Trunk', MARGIN.left + legendOffset + legendTx, legendY);
    legendOffset += legendTwoBoxes ? (isPdf ? 120 : 75) : (isPdf ? 88 : 55);

    if (legendTwoBoxes) {
      ctx.fillStyle = TRUNK_COLOR;
      ctx.fillRect(MARGIN.left + legendOffset, legendY - legendSq / 2, legendSq, legendSq);
      ctx.fillStyle = fgColor;
      ctx.fillText('Backup Trunk', MARGIN.left + legendOffset + legendTx, legendY);
      legendOffset += isPdf ? 134 : 85;
    }

    ctx.strokeStyle = DISTBOX_COLOR;
    ctx.lineWidth = 2;
    ctx.strokeRect(MARGIN.left + legendOffset, legendY - legendSq / 2, legendSq, legendSq);
    ctx.fillStyle = fgColor;
    ctx.fillText('Dist Box', MARGIN.left + legendOffset + legendTx, legendY);
    legendOffset += isPdf ? 96 : 60;
  }

  if (serverToProcessor > 0) {
    ctx.fillStyle = SERVER_COLOR;
    ctx.fillRect(MARGIN.left + legendOffset, legendY - legendSq / 2, legendSq, legendSq);
    ctx.fillStyle = fgColor;
    ctx.fillText(sourceName, MARGIN.left + legendOffset + legendTx, legendY);
    legendOffset += isPdf ? 88 : 55;
  }

  ctx.restore();
}

// ---- Helpers ----

// Draw text un-mirrored when the diagram is in rear view (counter-flips the
// active horizontal mirror so glyphs stay readable at the mirrored anchor).
// Inherits the current font / fillStyle / textAlign / textBaseline.
function drawCableText(ctx, text, x, y, rearView) {
  if (rearView) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(-1, 1);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  } else {
    ctx.fillText(text, x, y);
  }
}

function drawCableDimensionLine(ctx, x1, y1, x2, y2, label, fgColor, bgColor, rearView) {
  const isVertical = Math.abs(x1 - x2) < 2;
  const tickLen = 5;

  ctx.save();
  ctx.strokeStyle = fgColor || '#888888';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 2]);

  // Main line
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);

  // End ticks (solid)
  ctx.beginPath();
  if (isVertical) {
    ctx.moveTo(x1 - tickLen, y1); ctx.lineTo(x1 + tickLen, y1);
    ctx.moveTo(x2 - tickLen, y2); ctx.lineTo(x2 + tickLen, y2);
  } else {
    ctx.moveTo(x1, y1 - tickLen); ctx.lineTo(x1, y1 + tickLen);
    ctx.moveTo(x2, y2 - tickLen); ctx.lineTo(x2, y2 + tickLen);
  }
  ctx.stroke();

  // Label with background
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  const fontSize = cableDiagramPdfMode ? 24 : 10;
  ctx.font = fontSize + 'px Arial';
  const textW = ctx.measureText(label).width;
  const pad = 3;

  ctx.fillStyle = bgColor;
  ctx.fillRect(midX - textW / 2 - pad, midY - fontSize / 2 - pad, textW + pad * 2, fontSize + pad * 2);
  ctx.fillStyle = fgColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawCableText(ctx, label, midX, midY, rearView);

  ctx.restore();
}

function drawCableEquipmentBox(ctx, x, y, w, h, label, color, rearView) {
  ctx.save();

  // Filled box
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);

  // Label (responsive font: smaller when box is narrow on mobile).
  // An array label stacks onto its own lines — the combined lane sends
  // [processor, box] so a name like "SX40 1 XD A" fits without overflowing the box
  // and being painted over by its neighbours.
  var lines = (Array.isArray(label) ? label : [label])
    .filter(function(t) { return t !== null && t !== undefined && t !== ''; })
    .map(String);
  if (!lines.length) { ctx.restore(); return; }
  var fontSize = cableDiagramPdfMode ? (w < 50 ? 18 : 22) : (w < 40 ? 8 : 10);
  if (lines.length > 1) fontSize = Math.round(fontSize * 0.85);
  ctx.fillStyle = '#000000';
  ctx.font = 'bold ' + fontSize + 'px Arial';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  var lineH = fontSize + 2;
  var firstY = y + h / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach(function(t, i) {
    drawCableText(ctx, t, x + w / 2, firstY + i * lineH, rearView);
  });

  ctx.restore();
}
