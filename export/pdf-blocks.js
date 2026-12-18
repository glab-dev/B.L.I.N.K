// ==================== PDF REPORT BY BLOCK ====================
// The report for a show built in blocks (Combined view tabs, nav/combined-blocks.js): a project
// summary, then for each block an overview (its numbers, its screens and its gear), its layouts
// as arranged in the Combined standard layout one drawing to a page, then its tables together. What the
// show shares (processors, distribution boxes, distro, signal, utility, spares) is on a page of
// its own at the end. The report by screen is buildComplexPdf() in export/pdf.js.
// Depends on: the gear and table builders in export/pdf.js, PDF_TOKENS (export/pdfLayoutEngine.js).

const PDF_BLOCK_LAYOUTS = [
  { key: 'standard',  title: 'Standard',  color: '#4b5563', canvasId: 'combinedStandardCanvas' },
  { key: 'power',     title: 'Power',     color: '#c2410c', canvasId: 'combinedPowerCanvas' },
  { key: 'data',      title: 'Data',      color: '#1d4ed8', canvasId: 'combinedDataCanvas' },
  { key: 'structure', title: 'Structure', color: '#15803d', canvasId: 'combinedStructureCanvas' },
  { key: 'cabling',   title: 'Cabling',   color: '#7c3aed', canvasId: 'combinedCableDiagramCanvas' }
];

// The blocks with screens in them, in tab order, then any screens in no block:
// [{ id, name, screenIds }]
function pdfReportBlocks() {
  const order = screensByBlockAndName(getScreenIdsInOrder()).filter(id => isFreeScreen(screens[id].data)
    ? screens[id].data.freePanels.length > 0
    : (screens[id].data.panelsWide || 0) > 0 && (screens[id].data.panelsHigh || 0) > 0);
  return combinedBlocks.map(b => ({ id: b.id, name: b.name, screenIds: order.filter(id => b.selected.has(id)) }))
    .concat({ id: 'none', name: 'Other Screens', screenIds: order.filter(id => !combinedBlockOf(id)) })
    .filter(b => b.screenIds.length);
}

// ---- Capture ----

// A canvas without the empty paper round its drawing: { x, y, w, h }, or null when it is blank
function pdfDrawingBounds(canvas) {
  const { width, height } = canvas;
  const px = new Uint32Array(canvas.getContext('2d').getImageData(0, 0, width, height).data.buffer);
  const blank = px[0];
  const rowHas = y => { for(let x = 0, i = y * width; x < width; x++, i++) if(px[i] !== blank) return true; return false; };
  const colHas = x => { for(let y = 0, i = x; y < height; y++, i += width) if(px[i] !== blank) return true; return false; };
  let top = 0, bottom = height - 1, left = 0, right = width - 1;
  while(top < height && !rowHas(top)) top++;
  if(top === height) return null;
  while(!rowHas(bottom)) bottom--;
  while(!colHas(left)) left++;
  while(!colHas(right)) right--;
  return { x: left, y: top, w: right - left + 1, h: bottom - top + 1 };
}

// Draw each block's Combined layouts for print and keep them as images:
//   { [blockId]: { standard: { dataUrl, width, height }, power, ... }, screen_1_structureInfo, ... }
// blockIds / layouts narrow it to what an export needs. The Combined view is put back after.
function pdfCaptureBlocks(blockIds, layouts) {
  const cache = {};
  const blocks = pdfReportBlocks().filter(b => !blockIds || blockIds.includes(b.id));
  const isMobile = (('ontouchstart' in window) || (navigator.maxTouchPoints > 0)) && window.innerWidth <= 1024;
  const container = document.getElementById('combinedContainer');
  const cableContainer = document.getElementById('combinedCableDiagramContainer');
  const saved = { selected: combinedSelectedScreens, zoom: combinedLayoutZoom, display: container.style.display,
                  cableWidth: cableContainer ? cableContainer.style.width : '', white: pdfWhiteBgMode };
  try {
    container.style.display = 'block';
    if(cableContainer) cableContainer.style.width = '1400px';
    pdfWhiteBgMode = true;
    // Phones draw at half the detail, to keep the images small enough for their memory
    combinedPrintScale = isMobile ? 1 : 2;
    combinedLayoutZoom = { combinedStandardCanvas: 100, combinedPowerCanvas: 100, combinedDataCanvas: 100, combinedStructureCanvas: 100 };
    blocks.forEach(block => {
      combinedSelectedScreens = new Set(block.screenIds);
      renderCombinedView();
      const images = cache[block.id] = {};
      PDF_BLOCK_LAYOUTS.filter(l => !layouts || layouts.includes(l.key)).forEach(layout => {
        const canvas = document.getElementById(layout.canvasId);
        const box = (canvas && canvas.width && canvas.height) ? pdfDrawingBounds(canvas) : null;
        if(!box) return;
        const cut = document.createElement('canvas');
        cut.width = box.w;
        cut.height = box.h;
        cut.getContext('2d').drawImage(canvas, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
        images[layout.key] = { dataUrl: cut.toDataURL('image/jpeg', 0.92), width: box.w, height: box.h };
        cut.width = cut.height = 0;
      });
    });
    if(!layouts || layouts.includes('structure')) {
      const lines = structureInfoLinesForScreens(blocks.flatMap(b => b.screenIds));
      lines.forEach((info, id) => { cache[id + '_structureInfo'] = info; });
    }
  } finally {
    combinedPrintScale = 0;
    pdfWhiteBgMode = saved.white;
    combinedSelectedScreens = saved.selected;
    combinedLayoutZoom = saved.zoom;
    container.style.display = saved.display;
    if(cableContainer) cableContainer.style.width = saved.cableWidth;
    renderCombinedView();
  }
  return cache;
}

// ---- Report by block or by screen ----
// opts.byBlock picks which. Every export of the full report goes through these two.

function pdfReportCapture(opts) {
  return opts.byBlock ? pdfCaptureBlocks(opts.blockIds) : pdfCaptureCanvases();
}

function pdfReportDocument(opts, cache) {
  return opts.byBlock ? buildBlocksPdf(opts, cache) : buildComplexPdf(opts, cache);
}

// ---- Gear ----

// The order hardware and cables are listed in, as on a single screen (gearScreenItems)
const GEAR_KIND_ORDER = ['1W Bumpers', '2W Bumpers', '4W Bumpers', '4W Connecting Plates', '2W Connecting Plates', '5/8" Shackles', 'Cheeseye',
  'Data Jumpers', 'Cross Jumpers', 'Cat5 Couplers', 'Cat6', 'Power Jumpers', 'Soca Splays', 'Soca', 'True1', 'True1 Twofer'];

// Several lists of gear rows as one, adding up the rows with the same name
function mergeGearItems(lists) {
  const out = new Map();
  lists.flat().forEach(i => {
    if(!out.has(i.item)) out.set(i.item, { qty: 0, item: i.item });
    out.get(i.item).qty += Number(i.qty) || 0;
  });
  // Screens list different lengths, so put each kind of cable together, shortest first
  const kindOf = item => item.replace(/[\d.]+(?:'| m\b)/, '').replace(/ \(.*\)$/, '').trim();
  const lengthOf = item => parseFloat((item.match(/([\d.]+)(?:'| m\b)/) || [0, 0])[1]);
  const rank = item => { const i = GEAR_KIND_ORDER.indexOf(kindOf(item)); return i === -1 ? -1 : i; };
  return [...out.values()].sort((a, b) => (rank(a.item) - rank(b.item)) || (rank(a.item) === -1 ? 0 : lengthOf(a.item) - lengthOf(b.item)));
}

// A block's gear, all its screens together: [{ title, items }]
function blockGearSections(screenIds) {
  const gearData = buildGearListData(screenIds);
  // Bumpers only fit the panels they are made for, so a block with several kinds lists them apart
  const bumperPanels = new Set(gearData.screens.filter(sd => sd.rigging.hasRigging).map(sd => sd.equipment.panelName));
  const perScreen = gearData.screens.map(sd => {
    // The trunks from the processors go with the boxes, on the page for the whole show
    const items = gearScreenItems(Object.assign({}, sd, { processorToDistBox: null }));
    if(bumperPanels.size > 1) {
      items.rigItems.forEach(i => { if(/Bumpers$/.test(i.item)) i.item += ' (' + sd.equipment.panelName + ')'; });
    }
    return items;
  });
  const section = (title, key) => ({ title, items: mergeGearItems(perScreen.map(i => i[key])) });
  return [
    section('Panels', 'eqItems'), section('Rigging Hardware', 'rigItems'),
    section('Ground Support', 'gsItems'), section('Floor Hardware', 'fhItems'),
    section('Data Cables', 'dcItems'), section('Power Cables', 'pcItems'),
    { title: 'Between Screens', items: gearSharedItems(gearData).linkItems }
  ].filter(s => s.items.length);
}

// What the whole show shares: [{ title, items, columns }]
function showGearSections(screenIds) {
  const gearData = buildGearListData(screenIds);
  const shared = gearSharedItems(gearData);
  const processors = [];
  Object.keys(gearData.processorGroups).forEach(type => {
    const group = gearData.processorGroups[type];
    processors.push({ qty: group.processorCount, item: (getAllProcessors()[type] || {}).name || type });
    processors.push({ qty: group.distBoxCount, item: group.distBoxName });
  });
  // Every screen reports the trunks for all the show's boxes, so take the longest set once
  const trunks = gearData.screens.map(sd => sd.processorToDistBox).filter(t => t && t.count > 0)
    .sort((a, b) => (b.count - a.count) || (b.cableLength - a.cableLength))[0];
  if(trunks) {
    processors.push({ qty: trunks.count, item: (trunks.cableType === 'Fiber' ? 'Fiber OpticalCON ' : 'CAT6A EtherCON ')
      + cableLenLabel(trunks.cableLength || '') + ' to ' + (processors.length > 1 ? processors[1].item : 'boxes') });
  }
  const distro = showDistroTotals(screenIds);
  return [
    { title: 'Processors', items: mergeGearItems([processors.filter(i => i.qty > 0 && i.item)]) },
    { title: 'Distro', items: [
      { qty: 1, item: (distro.threePhase ? '3-Phase Distro' : 'Distro') + (distro.service ? ', ' + distro.service + ' service' : '') },
      { qty: distro.socas, item: 'SOCA outputs' }
    ] },
    { title: 'Signal Cables', items: shared.scItems },
    { title: 'Utility', items: shared.utilItems },
    { title: 'Spares', items: shared.spareItems, columns: 2 }
  ].filter(s => s.items.length);
}

function showDistroTotals(screenIds) {
  const legs = computeCombinedLegAmps(screenIds);
  const datas = screenIds.map(id => screens[id].data);
  const factor = datas.some(d => d.derate) ? 0.8 : 1;
  const watts = screenIds.reduce((sum, id) => {
    const inp = resolveScreenPowerInputs(screens[id].data);
    return sum + (inp ? (screens[id].calculatedData.activePanels || 0) * inp.perPanelW : 0);
  }, 0);
  const amps = legs.any3phase ? legs.peakLeg : watts / (parseInt(datas[0].voltage) || 208);
  return { threePhase: legs.any3phase, legs: legs.legAmps, amps, watts, imbalance: legs.imbalancePct,
           service: serviceNeededLabel(amps, factor), socas: countedOn(screenIds, 'socaCount') };
}

// A count each screen keeps for itself (calculatedData), added up
function countedOn(screenIds, field) {
  return screenIds.reduce((sum, id) => sum + ((screens[id].calculatedData || {})[field] || 0), 0);
}

// ---- Document ----

// opts: the layouts (standard / power / data / structure / cabling), tables, gearList and specs to
// include; blockIds to leave out the other blocks; showGear: false to leave out the shared page.
function buildBlocksPdf(opts, cache) {
  const format = pdfPageFormat || 'a4', orientation = pdfPageOrientation || 'p';
  const { contentWidth: cw, usableHeight: uh } = pdfGetPageDimensions(format, orientation);
  const m = PDF_TOKENS.layout, tc = PDF_TOKENS.colors;
  const configName = document.getElementById('configName')?.value?.trim() || 'LED Wall';
  const dateStr = new Date().toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
  const logoData = (typeof projectLogo !== 'undefined') ? projectLogo : null;
  const blocks = pdfReportBlocks().filter(b => !opts.blockIds || opts.blockIds.includes(b.id));
  const allIds = blocks.flatMap(b => b.screenIds);
  const muted = greyscalePrintMode || ecoPrintMode;

  // Page break, report header, then the page's own title: the block's name, what the page shows and
  // a line on the right with its numbers
  const TITLE_H = 34;
  const pageRoom = uh - m.headerBarH - m.afterHeaderGap - TITLE_H - 8;
  const newPage = (pages, name, label, color, note) => {
    pages.push([
      buildPdfHeader(configName, dateStr, logoData),
      {
        columns: [
          { text: name, fontSize: 17, bold: true, width: 'auto' },
          label ? { width: 'auto', margin: [10, 2, 0, 0], table: { body: [[{ text: label.toUpperCase(), fontSize: 9, bold: true, color: '#ffffff',
              fillColor: muted ? '#555555' : color, margin: [7, 2, 7, 2], border: [false, false, false, false] }]] }, layout: 'noBorders' } : { text: '', width: 'auto' },
          { text: note || '', fontSize: 10, bold: true, alignment: 'right', width: '*', margin: [0, 5, 0, 0] }
        ],
        margin: [0, 0, 0, 3]
      },
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: cw, y2: 0, lineWidth: 1.2 }], margin: [0, 0, 0, 6] }
    ]);
    return pages[pages.length - 1];
  };
  const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

  // Rows of cards ({ node, h }) over as many pages as they need. Returns the last page and the
  // room left on it.
  const pushRows = (pages, rows, name, label, color, note) => {
    let page = null, left = 0;
    rows.forEach(row => {
      if(!page || row.h > left) {
        page = newPage(pages, name, label, color, page ? 'Continued' : note);
        left = pageRoom;
      }
      page.push(row.node);
      left -= row.h;
    });
    return { page, left };
  };

  // Gear sections flowed into columns, each going to the shortest one so far. start ({ page, left })
  // puts them under what is already on that page, when they all fit there.
  const pushGear = (pages, sections, name, label, note, start) => {
    const perPage = orientation === 'l' ? 4 : 3;
    const colW = Math.floor((cw - 12 * (perPage - 1)) / perPage);
    // A section longer than a page goes over several
    const perSection = Math.floor((pageRoom - 24) / 15);
    const pieces = sections.flatMap(section => {
      const out = [];
      for(let i = 0; i < section.items.length; i += perSection) {
        const items = section.items.slice(i, i + perSection);
        out.push({ title: section.title + (i ? ' (continued)' : ''), items,
                   h: 24 + items.reduce((sum, it) => sum + (it.item.length * 4.3 > colW - 40 ? 25 : 15), 0) });
      }
      return out;
    });
    // Under the overview the gear is headed "Gear List" (22pt, as the Tables page's headings)
    const room = start ? start.left - 10 - 22 : 0;
    const fitsUnder = () => {
      const heights = new Array(perPage).fill(0);
      return pieces.every(piece => {
        const col = heights.indexOf(Math.min(...heights));
        heights[col] += piece.h;
        return heights[col] <= room;
      });
    };
    let page = null, heights = [], stacks = [], left = pageRoom;
    const open = under => {
      page = under ? start.page : newPage(pages, name, label, '#1a3a2a', page ? 'Continued' : note);
      left = under ? room : pageRoom;
      heights = new Array(perPage).fill(0);
      stacks = heights.map(() => []);
      if(under) page.push(tableHeading('Gear List', '#1a3a2a'));
      page.push({ columns: stacks.map(stack => ({ width: colW, stack })), columnGap: 12 });
    };
    if(start && fitsUnder()) open(true);
    pieces.forEach(piece => {
      let col = heights.indexOf(Math.min(...(heights.length ? heights : [0])));
      if(!page || heights[col] + piece.h > left) { open(false); col = 0; }
      stacks[col].push(buildGearSection(piece.title, piece.items));
      heights[col] += piece.h;
    });
  };

  // opts.right: the columns that hold numbers, set flush right; opts.total: the last row adds up
  // the others, set bold on a shaded band under a heavier rule. A row marked .sep starts a new
  // screen, under a heavier rule. opts.superHead: [[text, columns, alignment], ...], a
  // heading row over the column names (centred unless given). The header is shaded and every other row striped, except
  // in eco print. opts.divider: the column with a rule down its left side; opts.nameGap: the room
  // after the first column.
  const fills = !ecoPrintMode;
  const HEAD_BG = '#e9ece9', STRIPE_BG = '#f6f7f5', TOTAL_BG = '#e9ece9';
  const simpleTable = (head, rows, widths, opts) => {
    const right = (opts && opts.right) || [], total = opts && opts.total, superHead = opts && opts.superHead, divider = opts && opts.divider, nameGap = opts && opts.nameGap;
    const size = (opts && opts.fontSize) || 8.5, headSize = Math.round(size * 0.82 * 10) / 10;
    const last = rows.length;
    const headCell = (text, i) => ({ text, fontSize: headSize, bold: true, color: tc.textMuted, fillColor: fills ? HEAD_BG : undefined,
      alignment: right.includes(i) ? 'right' : 'left', noWrap: right.includes(i) });
    const top = superHead ? [superHead.flatMap(([text, span, align]) => [Object.assign(headCell(text, -1), { colSpan: span, alignment: align || 'center', color: tc.textSecondary })]
      .concat(Array.from({ length: span - 1 }, () => ({}))))] : [];
    const body = rows.map((row, r) => {
      const isTotal = total && r === last - 1;
      const fill = !fills ? undefined : isTotal ? TOTAL_BG : (r % 2 ? STRIPE_BG : undefined);
      return row.map((cell, i) => ({ text: String(cell), fontSize: size, bold: i === 0 || isTotal, fillColor: fill,
        alignment: right.includes(i) ? 'right' : 'left', noWrap: right.includes(i) }));
    });
    const headerRows = top.length + 1;
    // The rules above the rows that start a new screen
    const sepAt = new Set(rows.map((row, r) => row.sep ? headerRows + r : -1));
    return {
      table: { headerRows, widths, body: top.concat([head.map(headCell)], body) },
      layout: { hLineWidth: (i, node) => (i === 0 || i === node.table.body.length || i < headerRows) ? 0 : (total && i === node.table.body.length - 1) ? 1.2 : sepAt.has(i) ? 0.9 : 0.4,
                vLineWidth: i => i === divider ? 0.8 : 0, vLineColor: () => tc.textMuted,
                hLineColor: (i, node) => (total && i === node.table.body.length - 1) ? tc.textPrimary : sepAt.has(i) ? tc.textMuted : tc.sectionBorder,
                paddingLeft: i => (i === 0 && fills) || i === divider ? (i === divider ? 10 : 4) : 0, paddingRight: (i, node) => i === node.table.widths.length - 1 ? (fills ? 4 : 0) : (i === 0 && nameGap ? nameGap : 10),
                paddingTop: () => 2.5, paddingBottom: () => 2.5 }
    };
  };
  const TABLE_ROW_H = 16;

  // A table cut into pieces ({ node, h }) that each fit on a page, the header on every piece and a
  // total row on the last. rowH gives a row's height when some rows wrap.
  const tableRows = (head, rows, widths, opts, rowH) => {
    const out = [];
    const heightOf = rowH || (() => TABLE_ROW_H);
    const headH = TABLE_ROW_H * (opts && opts.superHead ? 2 : 1);
    let piece = [], h = headH;
    rows.forEach((row, i) => {
      const rh = heightOf(row, i);
      if(piece.length && h + rh > pageRoom - 30) {
        out.push({ h, node: simpleTable(head, piece, widths, Object.assign({}, opts, { total: false })) });
        piece = [];
        h = headH;
      }
      piece.push(row);
      h += rh;
    });
    if(piece.length) out.push({ h, node: simpleTable(head, piece, widths, opts) });
    return out;
  };

  // ---- Numbers for a block ----
  const plan = joinedPowerPlan();
  const powerOf = ids => {
    const circuits = plan ? plan.circuits.filter(c => ids.includes(c.startScreenId)) : null;
    return { circuits: circuits ? circuits.length : ids.reduce((sum, id) => sum
               + ((screens[id].calculatedData || {}).socaBreakdown || []).reduce((n, s) => n + s.circuits.length, 0), 0),
             socas: countedOn(ids, 'socaCount'), breakdown: circuits ? joinedSocaBreakdown(plan, circuits) : null };
  };
  // Every data line that starts in the block, with where both ends land, in line order
  const dataLinesOf = ids => getScreenIdsInOrder().filter(id => ids.includes(id)).flatMap(id => {
    const data = screens[id].data;
    const info = screenDataLineDestinations(data);
    return listedDataLines(info.endpoints).map(ep => {
      const dest = dataLineDestinationParts(id, ep.line) || {};
      const piece = info.drawn.get(ep.line);
      const name = screens[id].name;
      return {
        number: dataLineDisplayNumber(id, ep.line), screenName: name,
        // Where the main and backup land: the screen (another one when the line was drawn on
        // from there) and its panel, in their own columns
        startScreen: ep.mainAt ? screens[ep.mainAt.screenId].name : name, startPanel: formatDataLinePanel(ep.mainAt || ep.main),
        unit: dest.unassigned ? 'No port' : (dest.unit || '—'), port: dest.port || '—',
        endScreen: ep.backupAt ? screens[ep.backupAt.screenId].name : name, endPanel: formatDataLinePanel(ep.backupAt || ep.backup),
        backupUnit: data.redundancy ? (dest.backupUnit || '—') : '—', backupPort: data.redundancy ? (dest.backupPort || '—') : '—', backup: !!data.redundancy,
        // The processor and the boxes on it, for the summary's Data Units
        unitCode: dest.unitCode || '', boxes: [dest.unitDetail].concat(data.redundancy ? [dest.backupDetail] : []).filter(Boolean),
        panels: piece ? liveDataRunPanels(piece.run).length : ((screenLineLabels(id).linePanels.get(ep.line) || []).length)
      };
    });
  });
  // The data lines a set of lines needs: each one, and its backup where its screen runs redundancy,
  // as the app's Data Lines count them
  const linesNeeded = lines => lines.length + lines.filter(l => l.backup).length;
  // What a screen weighs, part by part (kg). Only the parts a block uses get a column in its table.
  const WEIGHT_PARTS = [
    { title: 'PANELS',         kg: cd => cd.panelWeightOnlyKg || 0 },
    { title: 'BUMPERS',        kg: cd => cd.bumperWeightKg || 0 },
    { title: 'PLATES',         kg: cd => cd.platesWeightKg || 0 },
    { title: 'GROUND SUPPORT', kg: cd => cd.groundSupportWeightKg || 0 },
    { title: 'FLOOR FRAMES',   kg: cd => (cd.floorFrames && cd.floorFrames.totalWeightKg) || 0 }
  ];
  const partOf = (ids, part) => ids.reduce((sum, id) => sum + part.kg(screens[id].calculatedData || {}), 0);
  const weightOf = ids => WEIGHT_PARTS.reduce((sum, part) => sum + partOf(ids, part), 0);
  const weightLabel = kg => displayWeightUnit === 'lbs' ? `${Math.ceil(kg * 2.20462).toLocaleString()} lbs` : `${Math.ceil(kg).toLocaleString()} kg`;
  // A screen's size, dimensions, pixels and panels, as both screen tables list them
  const screenCells = id => {
    const d = screens[id].data, cd = screens[id].calculatedData || {};
    const feet = v => displayLengthUnit === 'ft' ? `${(v * 3.28084).toFixed(1)}'` : `${v.toFixed(2)} m`;
    if(isFreeScreen(d)) {
      // A drawn wall's size in its main panel, as Dimensions shows it (it can be 7.5 wide)
      const w = freeWallTotals(d, getAllPanels(), d.powerType || 'max'), p = getAllPanels()[d.panelType] || {};
      const inPanels = (m, size) => size ? Math.round(m / size * 100) / 100 : 0;
      return [`${inPanels(w.widthM, p.width_m)}×${inPanels(w.heightM, p.height_m)}`, `${feet(w.widthM)} × ${feet(w.heightM)}`, `${w.resX}×${w.resY}`, cd.activePanels || 0];
    }
    return [`${d.panelsWide}×${d.panelsHigh}`, `${feet(cd.wallWidthM || 0)} × ${feet(cd.wallHeightM || 0)}`, `${cd.resX || 0}×${cd.resY || 0}`, cd.activePanels || 0];
  };

  // A row of boxed numbers, each with its label under it
  const TILES_H = 54;
  // (`slots`: the row is padded to that many cards, so every row's cards are the same width;
  // `color`: a bar down each card's left edge, in its section's colour)
  const tiles = (list, slots, color) => ({
    columnGap: 8, margin: [0, 2, 0, 10],
    columns: list.map(([value, label]) => ({ width: '*', table: { widths: ['*'], body: [[{ margin: [6, 3, 6, 3], stack: [
      { text: String(value), fontSize: 16, bold: true },
      { text: label.toUpperCase(), fontSize: 7, color: tc.textMuted }
    ] }]] }, layout: { hLineWidth: () => 0.6, vLineWidth: i => color && i === 0 ? 3 : 0.6, hLineColor: () => '#cccccc',
                       vLineColor: i => color && i === 0 ? (muted ? '#555555' : color) : '#cccccc' } }))
      .concat(Array.from({ length: Math.max(0, (slots || 0) - list.length) }, () => ({ width: '*', text: '' })))
  });

  // A small heading over a table on the block's Tables page
  const tableHeading = (title, color) => ({ text: title.toUpperCase(), fontSize: 9, bold: true, color: muted ? '#555555' : color, margin: [0, 8, 0, 4] });

  // ---- The Tables page: sections that fill the room left on a page ----
  // A section is a table ({ kind: 'table', title, color, head, rows, widths, opts, rowH }), rows of
  // cards ({ kind: 'cards', title, color, rows: [{ h, node }] }) or two columns side by side
  // ({ kind: 'pair', left: [sections], right: [sections] }). What doesn't fit on a page carries on
  // at the top of the next one, a table with its header and its heading marked "continued".
  const HEADING_H = 22;
  const rowHeightOf = t => t.rowH || (() => TABLE_ROW_H);
  // What of a section fits in `room`: { nodes, used, rest } (rest: what is left of it, or null), or
  // null when nothing does. force: take at least its first row, for a page it can't fit on at all.
  const takeSection = (sec, room, force) => {
    const title = sec.title + (sec.cont ? ' (continued)' : '');
    if(sec.kind === 'pair') {
      const column = items => {
        const out = { nodes: [], used: 0, rest: [] };
        items.forEach((item, i) => {
          if(out.rest.length) { out.rest.push(item); return; }
          const r = takeSection(item, room - out.used, force && i === 0);
          if(!r) { out.rest.push(item); return; }
          out.nodes.push(...r.nodes);
          out.used += r.used;
          if(r.rest) out.rest.push(r.rest);
        });
        return out;
      };
      const l = column(sec.left), r = column(sec.right);
      if(!l.nodes.length && !r.nodes.length) return null;
      // One column carried on alone takes the page's width
      return { used: Math.max(l.used, r.used),
               nodes: !l.nodes.length ? r.nodes : !r.nodes.length ? l.nodes
                 : [{ columnGap: 20, columns: [{ width: 'auto', stack: l.nodes }, { width: '*', stack: r.nodes }] }],
               rest: (l.rest.length || r.rest.length) ? Object.assign({}, sec, { left: l.rest, right: r.rest }) : null };
    }
    if(sec.kind === 'cards') {
      let used = HEADING_H, n = 0;
      while(n < sec.rows.length && used + sec.rows[n].h <= room) used += sec.rows[n++].h;
      if(!n && force) used += sec.rows[n++].h;
      if(!n) return null;
      return { used, nodes: [{ stack: [tableHeading(title, sec.color)].concat(sec.rows.slice(0, n).map(row => row.node)) }],
               rest: n < sec.rows.length ? Object.assign({}, sec, { rows: sec.rows.slice(n), cont: true }) : null };
    }
    const heightOf = rowHeightOf(sec);
    let used = HEADING_H + TABLE_ROW_H * (sec.opts.superHead ? 2 : 1), n = 0;
    while(n < sec.rows.length && used + heightOf(sec.rows[n]) <= room) used += heightOf(sec.rows[n++]);
    // A table doesn't start with a row or two at the foot of a page, or leave only a row or two to
    // the next one: it starts on the next page, or takes fewer rows here
    const FEW = 3;
    if(n < sec.rows.length) {
      if(n < FEW) n = 0;
      else if(sec.rows.length - n < FEW) while(n > FEW && sec.rows.length - n < FEW) used -= heightOf(sec.rows[--n]);
      if(!n) used = HEADING_H + TABLE_ROW_H * (sec.opts.superHead ? 2 : 1);
    }
    if(!n && force) used += heightOf(sec.rows[n++]);
    if(!n) return null;
    const piece = sec.rows.slice(0, n), rest = sec.rows.slice(n);
    // A screen cut in two is named again on the next page
    if(rest.length && rest[0].screen && !rest[0][0]) rest[0] = Object.assign(rest[0].slice(), { screen: rest[0].screen }, { 0: rest[0].screen });
    return { used, nodes: [{ stack: [tableHeading(title, sec.color), simpleTable(sec.head, piece, sec.widths, Object.assign({}, sec.opts, { total: !rest.length && sec.opts.total }))] }],
             rest: rest.length ? Object.assign({}, sec, { rows: rest, cont: true }) : null };
  };
  const pushSections = (pages, sections, name, label, color, note) => {
    let page = null, left = 0;
    // A little short of the page: the heights are estimates, and a few points short on each card add up
    const room = pageRoom - 16;
    const open = () => { page = newPage(pages, name, label, color, page ? 'Continued' : note); left = room; };
    const queue = sections.slice();
    while(queue.length) {
      if(!page) open();
      const sec = queue.shift();
      const r = takeSection(sec, left, left === room);
      if(!r) { open(); queue.unshift(sec); continue; }
      page.push(...r.nodes);
      left -= r.used;
      if(r.rest) { open(); queue.unshift(r.rest); }
    }
  };

  // ---- Each block ----
  const blockPages = [];
  const firstPageOf = new Map();
  blocks.forEach(block => {
    const ids = block.screenIds;
    const images = cache[block.id] || {};
    const power = powerOf(ids), lines = dataLinesOf(ids);
    firstPageOf.set(block.id, blockPages.length);
    const notes = {
      standard: `${plural(ids.length, 'screen')} · ${plural(countedOn(ids, 'activePanels'), 'panel')}`,
      power: `${plural(power.circuits, 'circuit')} · ${plural(power.socas, 'SOCA')}`,
      data: plural(linesNeeded(lines), 'data line'),
      structure: weightLabel(weightOf(ids)),
      cabling: `${plural(power.socas, 'SOCA')} · ${plural(linesNeeded(lines), 'data line')}`
    };

    // Overview: the block's numbers and its screens, with its gear under them
    let overview = null;
    if(opts.specs) {
      const rows = ids.map(id => [screens[id].name].concat(screenCells(id), weightLabel(weightOf([id]))));
      rows.push(['Total', '', '', '', countedOn(ids, 'activePanels'), weightLabel(weightOf(ids))]);
      overview = pushRows(blockPages, [{ h: TILES_H, node: tiles([
        [ids.length, 'Screens'], [countedOn(ids, 'activePanels').toLocaleString(), 'Panels'], [Math.ceil(displayWeightUnit === 'lbs' ? weightOf(ids) * 2.20462 : weightOf(ids)).toLocaleString(), `Weight (${displayWeightUnit === 'lbs' ? 'lbs' : 'kg'})`],
        [power.circuits, 'Circuits'], [power.socas, 'SOCAs'], [linesNeeded(lines), 'Data lines']
      ]) }].concat(tableRows(['SCREEN', 'SIZE', 'DIMENSIONS', 'PIXELS', 'PANELS', 'WEIGHT'], rows,
        // Only as wide as its contents, the numbers beside the names
        ['auto', 'auto', 'auto', 'auto', 'auto', 'auto'], { right: [1, 2, 3, 4, 5], total: true, nameGap: 24 })), block.name, 'Overview', '#1a3a2a', notes.standard);
    }
    if(opts.gearList) {
      pushGear(blockPages, blockGearSections(ids), block.name, 'Gear List', notes.standard, overview);
    }

    PDF_BLOCK_LAYOUTS.filter(layout => opts[layout.key]).forEach(layout => {
      const img = images[layout.key];
      if(!img) return;
      const page = newPage(blockPages, block.name, layout.title, layout.color, notes[layout.key]);
      const scale = Math.min(cw / img.width, pageRoom / img.height);
      page.push({ image: img.dataUrl, width: Math.floor(img.width * scale), height: Math.floor(img.height * scale), alignment: 'center' });
    });

    // Tables: the block's SOCA loads, data ports and weights. On a landscape page the data ports sit
    // on the left with the SOCA and pickup cards beside them, three to a row.
    if(!opts.tables) return;
    const fullRow = pdfCurrentCardsPerRow();
    const powerColor = PDF_BLOCK_LAYOUTS.find(l => l.key === 'power').color;
    const structureColor = PDF_BLOCK_LAYOUTS.find(l => l.key === 'structure').color;
    const socaCards = perRow => {
      if(!opts.power) return null;
      if(!power.breakdown) return { kind: 'cards', title: 'SOCA Loads', color: powerColor, rows: pdfCombinedInfoRows('power', ids, cache, perRow) };
      const rows = [];
      for(let i = 0; i < power.breakdown.length; i += perRow) {
        const list = power.breakdown.slice(i, i + perRow);
        rows.push({ node: buildSocaCards(list, null, perRow), h: estCardHeight(Math.max(...list.map(s => s.circuits.length)) + 1) + 2 + EST_ROW_CHROME });
      }
      return { kind: 'cards', title: 'SOCA Loads', color: powerColor, rows };
    };

    let dataPorts = null;
    if(opts.data && lines.length) {
      // Lines count across the block when one is drawn through its screens, per screen otherwise.
      // Each screen's lines under its name, in line order. A line drawn on from another screen
      // starts at that screen's panel, named with it.
      const at = (screenName, panel, l) => screenName === l.screenName ? panel : `${screenName} ${panel}`;
      const order = new Map(ids.map((id, i) => [screens[id].name, i]));
      const sorted = lines.slice().sort((a, b) => (order.get(a.screenName) - order.get(b.screenName))
        || (parseFloat(a.number) - parseFloat(b.number)) || String(a.number).localeCompare(String(b.number), undefined, { numeric: true }));
      const backups = lines.some(l => l.backup);
      // The screen named on its first line, a heavier rule between screens. Each port sits beside its
      // unit, a short gap between the main, the backup and the panels; the table only as wide as that.
      const rows = sorted.map((l, i) => {
        const first = !i || l.screenName !== sorted[i - 1].screenName;
        return Object.assign([first ? l.screenName : '', l.number, at(l.startScreen, l.startPanel, l), l.unit, l.port, '']
          .concat(backups ? [at(l.endScreen, l.endPanel, l), l.backupUnit, l.backupPort, ''] : [], l.panels), { screen: l.screenName, sep: first && i > 0 });
      });
      dataPorts = Object.assign({ kind: 'table', title: 'Data Ports', color: PDF_BLOCK_LAYOUTS.find(l => l.key === 'data').color, rows }, backups
        ? { head: ['SCREEN', 'LINE', 'PANEL', 'UNIT', 'PORT', '', 'PANEL', 'UNIT', 'PORT', '', 'PANELS'], widths: ['auto', 'auto', 'auto', 'auto', 'auto', 24, 'auto', 'auto', 'auto', 24, 'auto'],
            opts: { right: [4, 8, 10], superHead: [['', 2], ['MAIN', 3], ['', 1], ['BACKUP', 3], ['', 1], ['', 1]] } }
        : { head: ['SCREEN', 'LINE', 'STARTS AT', 'UNIT', 'PORT', '', 'PANELS'], widths: ['auto', 'auto', 'auto', 'auto', 'auto', 24, 'auto'], opts: { right: [4, 6] } });
    }

    let weights = null, pickupCards = null;
    if(opts.structure) {
      // Each screen's hardware and what it weighs, part by part
      const parts = WEIGHT_PARTS.filter((part, i) => i === 0 || partOf(ids, part) > 0);
      const gear = new Map(buildGearListData(ids).screens.map(sd => [sd.screenId, gearScreenItems(sd)]));
      const hardware = id => {
        const items = gear.get(id);
        return items ? items.rigItems.concat(items.gsItems, items.fhItems).map(i => `${i.qty} × ${i.item}`).join(', ') : '';
      };
      const weightCell = kg => kg > 0 ? weightLabel(kg) : '—';
      // The weights beside the screen's name, its hardware after them
      const rows = ids.map(id => [screens[id].name].concat(parts.map(part => weightCell(partOf([id], part))), weightLabel(weightOf([id])), hardware(id) || '—'));
      rows.push(['Total'].concat(parts.map(part => weightCell(partOf(ids, part))), weightLabel(weightOf(ids)), ''));
      const hardwareW = cw - 70 - 62 * (parts.length + 1);
      // Headed WEIGHT over the weights and HARDWARE over the hardware, as the data ports are MAIN and BACKUP
      weights = { kind: 'table', title: 'Weights', color: structureColor, rows, head: ['SCREEN'].concat(parts.map(part => part.title), 'TOTAL', ''),
        widths: ['auto'].concat(parts.map(() => 'auto'), 'auto', '*'), opts: { right: parts.map((part, i) => i + 1).concat(parts.length + 1), total: true, divider: parts.length + 2,
          superHead: [['', 1], ['WEIGHT', parts.length + 1], ['HARDWARE', 1, 'left']] },
        rowH: row => TABLE_ROW_H + 10.5 * (Math.ceil(row[row.length - 1].length * 4.4 / hardwareW) - 1) };

      // Each bumper's load, for the riggers: a card per screen, as the SOCA loads are
      const pickups = ids.map(id => {
        const info = _structureInfoLinesFor(id, cache) || [];
        const start = info.findIndex(l => l.header && l.text === 'Pickup Weights');
        const loads = [];
        for(let i = start + 1; start !== -1 && i < info.length && !info[i].header; i++) {
          const match = info[i].text.trim().match(/^(\d+W #\d+): (.+)$/);
          if(match) loads.push([match[1], match[2]]);
        }
        return { name: screens[id].name, loads };
      }).filter(p => p.loads.length);
      if(pickups.length) {
        const card = p => ({ margin: [6, 6, 6, 6], stack: [
          { text: p.name, fontSize: 9, bold: true, decoration: 'underline', margin: [0, 0, 0, 4] }]
          .concat(p.loads.map(([bumper, load]) => ({ text: [{ text: bumper, bold: true }, { text: '   ' + load, color: tc.textSecondary }], fontSize: 8, lineHeight: 1.3 }))) });
        pickupCards = perRow => {
          const cardRows = [];
          for(let i = 0; i < pickups.length; i += perRow) {
            const list = pickups.slice(i, i + perRow);
            cardRows.push({ h: estCardHeight(Math.max(...list.map(p => p.loads.length))) + EST_ROW_CHROME, node: {
              columnGap: 12, margin: [0, 6, 0, 4],
              columns: Array.from({ length: perRow }, (_, k) => list[k] ? { width: '*', table: { widths: ['*'], body: [[{ stack: [card(list[k])], fillColor: tc.summaryBg }]] },
                layout: { hLineWidth: () => 0.5, vLineWidth: () => 0.5, hLineColor: () => tc.sectionBorder, vLineColor: () => tc.sectionBorder,
                          paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0 } } : { width: '*', text: '' }) } });
          }
          return { kind: 'cards', title: 'Pickup Weights', color: structureColor, rows: cardRows };
        };
      }
    }

    const beside = orientation === 'l' && dataPorts && (opts.power || pickupCards);
    const sections = beside
      ? [{ kind: 'pair', left: [dataPorts], right: [socaCards(3), pickupCards && pickupCards(3)].filter(Boolean) }, weights]
      : [socaCards(fullRow), dataPorts, weights, pickupCards && pickupCards(fullRow)];
    const list = sections.filter(sec => sec && (sec.kind === 'pair' || sec.rows.length));
    if(list.length) pushSections(blockPages, list, block.name, 'Tables', '#1a3a2a', notes.standard);
  });

  // ---- The whole show ----
  const showPages = [];
  if(opts.gearList && opts.showGear !== false) pushGear(showPages, showGearSections(allIds), configName, 'Show Gear', 'Shared by every block');

  // ---- Summary, once the blocks' pages are known ----
  const summaryPages = [];
  if(opts.specs) {
    const distro = showDistroTotals(allIds);
    const panels = new Map();
    buildGearListData(allIds).screens.forEach(sd => gearScreenItems(sd).eqItems.forEach(i => panels.set(i.item, (panels.get(i.item) || 0) + i.qty)));
    const screenRows = blocks.flatMap(b => b.screenIds.map(id => [screens[id].name, b.name].concat(screenCells(id))));
    const wide = orientation === 'l' ? 2 : 1;
    const perColumn = Math.floor(pageRoom / TABLE_ROW_H) - 1;
    // A single block's overview already lists its screens, so the list of every screen is for several
    const screenPageCount = blocks.length > 1 ? Math.ceil(screenRows.length / (perColumn * wide)) : 0;
    const offset = 1 + screenPageCount;

    const blockRows = blocks.map(b => {
      const power = powerOf(b.screenIds), lines = dataLinesOf(b.screenIds);
      // Each processor once, with the boxes its lines reach on it: "SX40 1 · XD A, B, C, D"
      const units = new Map();
      lines.filter(l => l.unitCode).forEach(l => {
        if(!units.has(l.unitCode)) units.set(l.unitCode, new Set());
        l.boxes.forEach(box => units.get(l.unitCode).add(box));
      });
      const unitText = [...units].map(([code, boxes]) => {
        if(!boxes.size) return code;
        const list = [...boxes].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const kind = list[0].slice(0, list[0].lastIndexOf(' '));
        return `${code} · ${kind} ${list.map(box => box.slice(box.lastIndexOf(' ') + 1)).join(', ')}`;
      }).join(' / ');
      return [b.name, b.screenIds.length, countedOn(b.screenIds, 'activePanels'), weightLabel(weightOf(b.screenIds)), power.circuits, power.socas,
              linesNeeded(lines), unitText || '—', offset + firstPageOf.get(b.id) + 1];
    });
    const sum = col => blockRows.reduce((n, row) => n + row[col], 0);
    const totalRow = ['Total', sum(1), sum(2), weightLabel(weightOf(allIds)), sum(4), sum(5), sum(6), '', ''];
    blockRows.push(totalRow);
    const page = newPage(summaryPages, configName, 'Summary', '#1a3a2a', `${plural(blocks.length, 'block')} · ${plural(allIds.length, 'screen')}`);
    // The show's numbers as cards in three rows, each under its heading and in its colour: the
    // panels (a card per panel type) with the weight, the power (service, legs, SOCAs), then the
    // processors with the data lines. A row longer than a page is wide carries on under it.
    const weightKg = weightOf(allIds);
    const legs = distro.threePhase
      ? ['X', 'Y', 'Z'].map(l => [`${distro.legs[l].toFixed(0)} A`, `Leg ${l}`]).concat([[`${distro.imbalance.toFixed(0)}%`, 'Imbalance']])
      : [[`${distro.amps.toFixed(0)} A`, 'Amps']];
    const color = key => PDF_BLOCK_LAYOUTS.find(l => l.key === key).color;
    const cardRows = [
      { title: 'Panels', color: color('standard'), list: [[allIds.length, 'Screens']].concat([...panels].map(([name, n]) => [n.toLocaleString(), name]),
        [[Math.ceil(displayWeightUnit === 'lbs' ? weightKg * 2.20462 : weightKg).toLocaleString(), `Weight (${displayWeightUnit === 'lbs' ? 'lbs' : 'kg'})`]]) },
      { title: 'Power', color: color('power'), list: [[Math.round(distro.watts).toLocaleString(), 'Power (W)'], [distro.service || '—', 'Service']]
        .concat(legs, [[totalRow[5], 'SOCAs']]) },
      { title: 'Data', color: color('data'), list: showGearSections(allIds).find(s => s.title === 'Processors').items.map(i => [i.qty, i.item]).concat([[totalRow[6], 'Data lines']]) }
    ];
    const slots = orientation === 'l' ? 7 : 4;
    cardRows.forEach(row => {
      page.push(tableHeading(row.title, row.color));
      for(let i = 0; i < row.list.length; i += slots) page.push(tiles(row.list.slice(i, i + slots), slots, row.color));
    });
    page.push(Object.assign(simpleTable(['BLOCK', 'SCREENS', 'PANELS', 'WEIGHT', 'CIRCUITS', 'SOCAS', 'DATA LINES', 'DATA UNITS', 'PAGE'], blockRows,
      // Spread evenly over the page: the number columns one width, the processors wider
      ['12%', '9%', '9%', '11%', '9%', '9%', '9%', '25%', '7%'], { right: [1, 2, 3, 4, 5, 6, 8], total: true, fontSize: orientation === 'l' ? 11 : 9.5 }), { margin: [0, 6, 0, 0] }));

    for(let i = 0; i < screenPageCount; i++) {
      const list = newPage(summaryPages, configName, 'Screens', '#1a3a2a', plural(allIds.length, 'screen'));
      list.push({ columnGap: 24, columns: Array.from({ length: wide }, (_, c) => {
        const rows = screenRows.slice((i * wide + c) * perColumn, (i * wide + c + 1) * perColumn);
        return rows.length ? Object.assign({ width: '*' }, simpleTable(['SCREEN', 'BLOCK', 'SIZE', 'DIMENSIONS', 'PIXELS', 'PANELS'], rows, ['*', 'auto', 'auto', 'auto', 'auto', 'auto'], { right: [2, 3, 4, 5] })) : { width: '*', text: '' };
      }) });
    }
  }

  const pages = summaryPages.concat(blockPages, showPages);
  return {
    pageSize: format === 'letter' ? 'LETTER' : 'A4',
    pageOrientation: orientation === 'l' ? 'landscape' : 'portrait',
    pageMargins: [m.pageMarginLeft, m.pageMarginTop, m.pageMarginRight, m.pageMarginBottom],
    content: pages.map((page, i) => ({ stack: page, pageBreak: i ? 'before' : undefined })),
    footer: (currentPage, pageCount) => ({ text: 'Page ' + currentPage + ' of ' + pageCount, fontSize: 8, color: tc.textFaint, alignment: 'center', margin: [0, 4, 0, 4] }),
    defaultStyle: { font: 'Roboto', fontSize: 9, color: tc.textPrimary }
  };
}
