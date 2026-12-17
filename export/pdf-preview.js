// ==================== PDF PRINT PREVIEW ====================
// Preview modal renders the actual pdfmake PDF via PDF.js into our own scroll
// container — same-origin DOM means we can preserve scroll position across rebuilds.

// ==================== STATE ====================

let pdfPageFormat = 'a4';
let pdfPageOrientation = 'p';

// Page dimensions in mm (kept for updatePageDimensions — pdfmake uses these via pdfPageFormat/pdfPageOrientation)
let ppPageWidth = 210;
let ppPageHeight = 297;

// Canvas cache reuse — avoid re-capturing canvases when only doc-level options change
let _ppCanvasCache = null;
let _ppLastEco = false;
let _ppLastGreyscale = false;
let _ppLastByBlock = false;

// The report's pages: by block (export/pdf-blocks.js) or by screen
let pdfReportBy = 'screen';

// Tracks the currently rendered PDF.js document so we can destroy() it before discarding
let _ppCurrentPdf = null;
// Monotonic token so an in-flight render can detect that a newer rebuild superseded it
let _ppRenderToken = 0;

// ==================== MODAL OPEN / CLOSE ====================

function openPrintPreview() {
  const modal = document.getElementById('printPreviewModal');
  if (!modal) return;

  const isSimple = (typeof currentAppMode !== 'undefined' && currentAppMode === 'simple');

  // Reset options to defaults
  document.getElementById('ppSpecs').checked = true;
  document.getElementById('ppGearList').checked = true;
  document.getElementById('ppStandard').checked = true;
  document.getElementById('ppPower').checked = true;
  document.getElementById('ppData').checked = true;
  document.getElementById('ppStructure').checked = true;
  document.getElementById('ppCabling').checked = true;
  document.getElementById('ppEcoFriendly').checked = false;
  document.getElementById('ppGreyscale').checked = false;

  // Sync SOCA toggles with current global state
  const ppOutlines = document.getElementById('ppSocaOutlines');
  const ppLabel = document.getElementById('ppSocaDiagonalLabel');
  if (ppOutlines) ppOutlines.checked = (typeof socaOutlinesEnabled !== 'undefined') ? socaOutlinesEnabled : true;
  if (ppLabel) ppLabel.checked = (typeof socaDiagonalLabelEnabled !== 'undefined') ? socaDiagonalLabelEnabled : true;

  // Reset page format/orientation
  setPdfPageSize('a4');
  document.getElementById('ppTables').checked = true;
  // A show in blocks starts by block
  const inBlocks = !isSimple && pdfStartsByBlock();
  document.getElementById('ppReportBySection').style.display = inBlocks ? '' : 'none';

  // Show/hide combined section based on screen count
  const combinedSection = document.getElementById('ppCombinedSection');
  const multiScreenCount = Object.keys(screens).length;
  if (combinedSection) {
    combinedSection.style.display = (!isSimple && multiScreenCount > 1) ? 'block' : 'none';
  }
  const combinedCb = document.getElementById('ppCombined');
  if (combinedCb) combinedCb.checked = false;
  setPdfReportBy(inBlocks ? 'block' : 'screen');

  // Sync logo UI with current projectLogo state
  const logoData = (typeof projectLogo !== 'undefined') ? projectLogo : null;
  const ppLogoPreview = document.getElementById('ppLogoPreview');
  const ppLogoThumb   = document.getElementById('ppLogoThumb');
  const ppLogoUploadBtn = document.getElementById('ppLogoUploadBtn');
  if (logoData && logoData.data) {
    if (ppLogoThumb)   ppLogoThumb.src = logoData.data;
    if (ppLogoPreview) ppLogoPreview.style.display = 'flex';
    if (ppLogoUploadBtn) ppLogoUploadBtn.style.display = 'none';
  } else {
    if (ppLogoPreview) ppLogoPreview.style.display = 'none';
    if (ppLogoUploadBtn) ppLogoUploadBtn.style.display = '';
  }

  // Invalidate canvas cache so first open always re-captures
  _ppCanvasCache = null;
  _ppLastEco = false;
  _ppLastGreyscale = false;

  // Clear any leftover pages from a previous open
  const pages = document.getElementById('pdfPreviewPages');
  if (pages) pages.innerHTML = '';
  const scroll = document.getElementById('pdfPreviewScroll');
  if (scroll) scroll.scrollTop = 0;
  if (_ppCurrentPdf) {
    try { _ppCurrentPdf.destroy(); } catch(e) {}
    _ppCurrentPdf = null;
  }

  // Show/hide complex-only option groups based on mode
  applyPreviewModeVisibility(isSimple);

  // Show modal then render
  modal.classList.add('active');
  requestAnimationFrame(() => rebuildPreview());
}

// Simple mode renders the fixed simple PDF (header + summary + standard grid), so
// the complex section toggles, SOCA toggles, and combined section don't apply and
// are hidden — leaving page size, orientation, eco/greyscale, and logo.
function applyPreviewModeVisibility(isSimple) {
  ['ppSectionsHint', 'ppSectionsList', 'ppSectionsDivider', 'ppSocaOutlinesRow', 'ppSocaLabelRow'].forEach(function(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = isSimple ? 'none' : '';
  });
}

function closePrintPreview() {
  const modal = document.getElementById('printPreviewModal');
  if (modal) modal.classList.remove('active');

  // Reset print modes
  ecoPrintMode = false;
  greyscalePrintMode = false;

  // Invalidate any in-flight render and tear down the current PDF document
  _ppRenderToken++;
  if (_ppCurrentPdf) {
    try { _ppCurrentPdf.destroy(); } catch(e) {}
    _ppCurrentPdf = null;
  }
  const pages = document.getElementById('pdfPreviewPages');
  if (pages) pages.innerHTML = '';

  reopenMenuIfNeeded();
}

// ==================== PAGE SIZE / ORIENTATION ====================

function setPdfPageSize(format) {
  pdfPageFormat = format;
  const a4Btn = document.getElementById('ppSizeA4');
  const letterBtn = document.getElementById('ppSizeLetter');
  if (a4Btn) a4Btn.classList.toggle('active', format === 'a4');
  if (letterBtn) letterBtn.classList.toggle('active', format === 'letter');
  updatePageDimensions();
}

// Does this project's report start by block? It does once any block has screens in it
function pdfStartsByBlock() {
  return combinedBlocks.some(b => b.selected.size);
}

// Pages by block are drawings of several screens, so they start landscape
function setPdfReportBy(by) {
  pdfReportBy = by;
  const byBlock = by === 'block';
  document.getElementById('ppByBlock').classList.toggle('active', byBlock);
  document.getElementById('ppByScreen').classList.toggle('active', !byBlock);
  document.getElementById('ppTablesRow').style.display = byBlock ? '' : 'none';
  document.getElementById('ppCombinedSection').style.display =
    (!byBlock && Object.keys(screens).length > 1 && currentAppMode !== 'simple') ? 'block' : 'none';
  setPdfOrientation(byBlock ? 'l' : 'p');
}

function setPdfOrientation(orient) {
  pdfPageOrientation = orient;
  const pBtn = document.getElementById('ppOrientPortrait');
  const lBtn = document.getElementById('ppOrientLandscape');
  if (pBtn) pBtn.classList.toggle('active', orient === 'p');
  if (lBtn) lBtn.classList.toggle('active', orient === 'l');
  updatePageDimensions();
}

function updatePageDimensions() {
  const dims = {
    'a4': { w: 210, h: 297 },
    'letter': { w: 215.9, h: 279.4 }
  };
  const d = dims[pdfPageFormat] || dims['a4'];
  if (pdfPageOrientation === 'l') {
    ppPageWidth = d.h;
    ppPageHeight = d.w;
  } else {
    ppPageWidth = d.w;
    ppPageHeight = d.h;
  }
}

// ==================== CANVAS CAPTURE (kept for exportFromPreview compatibility) ====================

function captureAllCanvasImages(callback) {
  ppCanvasCache = {};

  // Save current screen data
  if (typeof saveCurrentScreenData === 'function') saveCurrentScreenData();

  const originalScreenId = currentScreenId;
  const screenIds = getScreenIdsInOrder();

  // Apply print modes for capture
  const opts = getPrintPreviewOptions();
  ecoPrintMode = opts.ecoFriendly;
  greyscalePrintMode = opts.greyscale;
  ppCurrentEco = opts.ecoFriendly;
  ppCurrentGreyscale = opts.greyscale;

  // Force show layout containers
  const mainContainer = document.querySelector('.main-container');
  const mainWasHidden = mainContainer && mainContainer.style.display === 'none';
  if (mainContainer) mainContainer.style.display = 'block';

  // gearListContainer is the parent of cableDiagramContainer — must be visible so clientWidth > 0
  const containers = ['standardContainer', 'powerContainer', 'dataContainer', 'structureContainer', 'gearListContainer', 'cableDiagramContainer'];
  const savedDisplay = {};
  containers.forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      savedDisplay[id] = el.style.display;
      el.style.display = 'block';
    }
  });

  // Force reflow to ensure containers are visible before capture
  if (mainContainer) void mainContainer.offsetWidth;

  // All layout generation, canvas drawing, and toDataURL() are synchronous.
  // No setTimeout delays needed — one rAF ensured reflow, now capture everything in one pass.

  // ---- Per-screen capture (synchronous) ----
  screenIds.forEach(screenId => {
    switchToScreen(screenId);

    // Regenerate layouts for this screen (with current print modes)
    generateLayout('standard');
    generateLayout('power');
    generateLayout('data');
    generateStructureLayout();
    const cableContainer = document.getElementById('cableDiagramContainer');
    const savedCableWidth = cableContainer ? cableContainer.style.width : null;
    if (cableContainer) {
      cableContainer.style.width = '1400px';
      void cableContainer.offsetWidth;
    }
    cableDiagramPdfMode = true;
    if (typeof renderCableDiagram === 'function') {
      renderCableDiagram(screenId);
    }
    cableDiagramPdfMode = false;
    if (cableContainer && savedCableWidth !== null) cableContainer.style.width = savedCableWidth;
    else if (cableContainer) cableContainer.style.width = '';

    // Capture each canvas — skip for empty/default walls (≤1 panel total)
    const _capData = screens[screenId] && screens[screenId].data || {};
    const _capPw = parseInt(_capData.panelsWide) || 0;
    const _capPh = parseInt(_capData.panelsHigh) || 0;
    const captures = (_capPw * _capPh > 1) ? [
      { id: 'standardCanvas', key: screenId + '_standard' },
      { id: 'powerCanvas', key: screenId + '_power' },
      { id: 'dataCanvas', key: screenId + '_data' },
      { id: 'structureCanvas', key: screenId + '_structure' },
      { id: 'cableDiagramCanvas', key: screenId + '_cabling' }
    ] : [];

    const stdCanvas = document.getElementById('standardCanvas');
    const stdAspectRatio = (stdCanvas && stdCanvas.width > 0) ? stdCanvas.height / stdCanvas.width : null;

    captures.forEach(cap => {
      const canvas = document.getElementById(cap.id);
      if (canvas && canvas.width > 0 && canvas.height > 0) {
        const useAspectRatio = (cap.id === 'powerCanvas' && stdAspectRatio !== null)
          ? stdAspectRatio
          : canvas.height / canvas.width;
        const isCableDiagram = cap.id === 'cableDiagramCanvas';
        ppCanvasCache[cap.key] = {
          dataUrl: isCableDiagram ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.85),
          aspectRatio: useAspectRatio
        };
      }
    });
  });

  // ---- Combined view capture (synchronous) ----
  if (screenIds.length > 1) {
    const combinedContainer = document.getElementById('combinedContainer');
    const combinedWasHidden = combinedContainer ? combinedContainer.style.display : 'none';
    if (combinedContainer) combinedContainer.style.display = 'block';

    if (typeof combinedSelectedScreens !== 'undefined') {
      combinedSelectedScreens.clear();
      screenIds.forEach(id => combinedSelectedScreens.add(id));
    }

    // Force white background for combined canvases in PDF
    pdfWhiteBgMode = true;
    if (typeof renderCombinedView === 'function') {
      renderCombinedView();
    }
    pdfWhiteBgMode = false;

    const combinedCaptures = [
      { id: 'combinedStandardCanvas', key: 'combined_standard' },
      { id: 'combinedPowerCanvas', key: 'combined_power' },
      { id: 'combinedDataCanvas', key: 'combined_data' },
      { id: 'combinedStructureCanvas', key: 'combined_structure' },
      { id: 'combinedCableDiagramCanvas', key: 'combined_cabling' }
    ];

    combinedCaptures.forEach(cap => {
      const canvas = document.getElementById(cap.id);
      if (canvas && canvas.width > 0 && canvas.height > 0) {
        ppCanvasCache[cap.key] = {
          dataUrl: canvas.toDataURL('image/jpeg', 0.85),
          aspectRatio: canvas.height / canvas.width
        };
      }
    });

    if (combinedContainer) combinedContainer.style.display = combinedWasHidden;
  }

  // ---- Restore app state ----
  switchToScreen(originalScreenId);

  containers.forEach(id => {
    const el = document.getElementById(id);
    if (el && savedDisplay[id] !== undefined) el.style.display = savedDisplay[id];
  });

  if (mainWasHidden && mainContainer) mainContainer.style.display = 'none';

  // Reset print modes
  ecoPrintMode = false;
  greyscalePrintMode = false;

  // Regenerate layouts with normal colors
  generateLayout('standard');
  generateLayout('power');
  generateLayout('data');
  generateStructureLayout();

  if (typeof switchMobileView === 'function' && typeof currentAppMode !== 'undefined') {
    switchMobileView(currentAppMode);
  }

  if (callback) callback();
}

// ==================== OPTIONS ====================

function getPrintPreviewOptions() {
  return {
    specs: document.getElementById('ppSpecs').checked,
    gearList: document.getElementById('ppGearList').checked,
    standard: document.getElementById('ppStandard').checked,
    power: document.getElementById('ppPower').checked,
    data: document.getElementById('ppData').checked,
    structure: document.getElementById('ppStructure').checked,
    cabling: document.getElementById('ppCabling').checked,
    combined: document.getElementById('ppCombined') ? document.getElementById('ppCombined').checked : false,
    byBlock: pdfReportBy === 'block',
    tables: document.getElementById('ppTables').checked,
    ecoFriendly: document.getElementById('ppEcoFriendly').checked,
    greyscale: document.getElementById('ppGreyscale').checked
  };
}

// Called by every checkbox/toggle change — always rebuilds the iframe
function onPreviewOptionChange() {
  rebuildPreview();
}

// SOCA preview toggles — keep in sync with the in-app power-layout toggles.
// Partial-refresh only the power canvases in the cache so we can take the fast path
// (no overlay flash) — same UX as a checkbox toggle that doesn't require recapture.
function ppToggleSocaOutlines(checked) {
  if (typeof socaOutlinesEnabled !== 'undefined' && socaOutlinesEnabled !== checked && typeof toggleSocaOutlines === 'function') {
    toggleSocaOutlines();
  }
  _ppRefreshPowerCache();
  rebuildPreview();
}
function ppToggleSocaDiagonalLabel(checked) {
  if (typeof socaDiagonalLabelEnabled !== 'undefined' && socaDiagonalLabelEnabled !== checked && typeof toggleSocaDiagonalLabel === 'function') {
    toggleSocaDiagonalLabel();
  }
  _ppRefreshPowerCache();
  rebuildPreview();
}

// Partial cache refresh: re-capture only the power canvas for each screen at the same
// resolution/mode that pdfCaptureCanvases used. Mirrors the relevant subset of that
// function so we avoid the loading-overlay flash on SOCA toggles.
function _ppRefreshPowerCache() {
  if (!_ppCanvasCache) return;
  if (_ppLastByBlock) { _ppCanvasCache = null; return; } // the blocks are quick to draw again
  const originalScreenId = currentScreenId;
  const screenIds = getScreenIdsInOrder();

  const mainContainer = document.querySelector('.main-container');
  const mainWasHidden = mainContainer && mainContainer.style.display === 'none';
  if (mainContainer) mainContainer.style.display = 'block';

  const powerContainer = document.getElementById('powerContainer');
  const savedPowerWidth   = powerContainer ? powerContainer.style.width   : '';
  const savedPowerDisplay = powerContainer ? powerContainer.style.display : '';
  if (powerContainer) {
    powerContainer.style.display = 'block';
    powerContainer.style.width = '4000px';
    void powerContainer.offsetWidth;
  }

  pdfMultiScreenCapture = screenIds.length > 1;
  pdfLayoutCaptureMode = true;

  try {
    const _fmt = pdfPageFormat || 'a4';
    const _orient = pdfPageOrientation || 'p';
    const _dims = pdfGetPageDimensions(_fmt, _orient);
    const _m = PDF_TOKENS.layout;
    const _layoutOverhead = _m.headerBarH + _m.afterHeaderGap + 2 * _m.sectionLabelH + 2 * _m.afterLabelGap + 2 * 4 + 20;
    window._pdfLayoutMaxHeightPt = Math.floor((_dims.usableHeight - _layoutOverhead) / 3);
  } catch(e) {
    window._pdfLayoutMaxHeightPt = 230;
  }

  // Match the eco/greyscale modes that the cached canvases were captured with.
  ecoPrintMode = _ppLastEco;
  greyscalePrintMode = _ppLastGreyscale;

  screenIds.forEach(function(screenId) {
    switchToScreen(screenId);
    generateLayout('power');
    const canvas = document.getElementById('powerCanvas');
    if (canvas && canvas.width > 0 && canvas.height > 0) {
      const scale = 2;
      const hiRes = document.createElement('canvas');
      hiRes.width  = canvas.width  * scale;
      hiRes.height = canvas.height * scale;
      hiRes.getContext('2d').drawImage(canvas, 0, 0, hiRes.width, hiRes.height);
      const key = screenId + '_power';
      if (_ppCanvasCache[key]) {
        _ppCanvasCache[key].dataUrl = hiRes.toDataURL('image/jpeg', 0.92);
        _ppCanvasCache[key].aspectRatio = canvas.height / canvas.width;
        if (typeof _pdfPowerSocaFraction !== 'undefined') {
          _ppCanvasCache[key].socaBarFraction = _pdfPowerSocaFraction;
        }
      }
    }
  });

  ecoPrintMode = false;
  greyscalePrintMode = false;
  pdfLayoutCaptureMode = false;
  pdfMultiScreenCapture = false;
  try { delete window._pdfLayoutMaxHeightPt; } catch(e) {}

  if (powerContainer) {
    powerContainer.style.width   = savedPowerWidth;
    powerContainer.style.display = savedPowerDisplay;
  }

  switchToScreen(originalScreenId);
  generateLayout('power');
  if (mainWasHidden && mainContainer) mainContainer.style.display = 'none';
}

// ==================== LOGO UPLOAD ====================

function ppHandleLogoUpload(input) {
  const file = input.files && input.files[0];
  if (!file) return;

  const MAX_SIZE = 200 * 1024; // 200 KB
  if (file.size > MAX_SIZE) {
    showAlert('Logo file too large. Maximum size is 200 KB.');
    input.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = function(e) {
    projectLogo = { data: e.target.result, fileName: file.name };

    // Show thumbnail
    const thumb = document.getElementById('ppLogoThumb');
    const preview = document.getElementById('ppLogoPreview');
    if (thumb) thumb.src = projectLogo.data;
    if (preview) preview.style.display = 'flex';

    const uploadBtn = document.getElementById('ppLogoUploadBtn');
    if (uploadBtn) uploadBtn.style.display = 'none';

    rebuildPreview();
  };
  reader.readAsDataURL(file);
}

function ppRemoveLogo() {
  projectLogo = null;

  const preview = document.getElementById('ppLogoPreview');
  const thumb   = document.getElementById('ppLogoThumb');
  const input   = document.getElementById('ppLogoInput');
  const uploadBtn = document.getElementById('ppLogoUploadBtn');

  if (preview) preview.style.display = 'none';
  if (thumb)   thumb.src = '';
  if (input)   input.value = '';
  if (uploadBtn) uploadBtn.style.display = '';

  rebuildPreview();
}

// ==================== REBUILD PREVIEW ====================

function rebuildPreview() {
  const scroll = document.getElementById('pdfPreviewScroll');
  const pages  = document.getElementById('pdfPreviewPages');
  if (!scroll || !pages) return;

  const opts = getPrintPreviewOptions();
  const isSimple = (typeof currentAppMode !== 'undefined' && currentAppMode === 'simple');
  const needsCapture = !_ppCanvasCache ||
    opts.ecoFriendly !== _ppLastEco ||
    opts.greyscale !== _ppLastGreyscale ||
    opts.byBlock !== _ppLastByBlock;

  // Capture pre-rebuild scroll position so we can restore it after the swap.
  // Same-origin DOM, so this works reliably.
  const savedScrollY = scroll.scrollTop;

  if (needsCapture) {
    // Slow path: canvas recapture needed — show overlay
    const loader = document.getElementById('pdfPreviewLoading');
    if (loader) loader.style.display = 'flex';

    setTimeout(function() {
      ecoPrintMode = opts.ecoFriendly;
      greyscalePrintMode = opts.greyscale;
      _ppCanvasCache = pdfReportCapture(opts);
      _ppLastByBlock = opts.byBlock;
      _ppLastEco = opts.ecoFriendly;
      _ppLastGreyscale = opts.greyscale;
      ecoPrintMode = false;
      greyscalePrintMode = false;

      // Restore live on-screen canvases so the app doesn't stay in eco/greyscale.
      generateLayout('standard');
      generateLayout('power');
      generateLayout('data');
      generateStructureLayout();

      ecoPrintMode = opts.ecoFriendly;
      greyscalePrintMode = opts.greyscale;
      const docDef = isSimple ? buildSimplePdf(_ppCanvasCache) : pdfReportDocument(opts, _ppCanvasCache);
      ecoPrintMode = false;
      greyscalePrintMode = false;

      pdfMake.createPdf(docDef).getBlob(function(blob) {
        _ppRenderPdfToContainer(blob, savedScrollY, function() {
          if (loader) loader.style.display = 'none';
        });
      });
    }, 0);
  } else {
    // Fast path: cache valid — build PDF and swap in silently, no overlay, no flash
    ecoPrintMode = opts.ecoFriendly;
    greyscalePrintMode = opts.greyscale;
    const docDef = isSimple ? buildSimplePdf(_ppCanvasCache) : pdfReportDocument(opts, _ppCanvasCache);
    ecoPrintMode = false;
    greyscalePrintMode = false;

    pdfMake.createPdf(docDef).getBlob(function(blob) {
      _ppRenderPdfToContainer(blob, savedScrollY);
    });
  }
}

// Renders the given PDF blob with PDF.js into an off-DOM wrapper, then atomically
// swaps the wrapper's children into #pdfPreviewPages and restores savedScrollY.
// This mirrors the old iframe double-buffer UX: old pages stay visible until the
// new render is complete, so toggles don't flash.
function _ppRenderPdfToContainer(blob, savedScrollY, onDone) {
  const scroll = document.getElementById('pdfPreviewScroll');
  const pages  = document.getElementById('pdfPreviewPages');
  if (!scroll || !pages) { if (onDone) onDone(); return; }
  if (typeof pdfjsLib === 'undefined' || !_ensurePdfJsWorker()) {
    console.error('[pdf-preview] PDF.js not available');
    if (onDone) onDone();
    return;
  }

  const myToken = ++_ppRenderToken;
  const cssWidth = Math.min(Math.max(scroll.clientWidth - 24 - 4, 200), 1000); // 4: the pages' border
  const devicePx = Math.min(window.devicePixelRatio || 1, 2);

  blob.arrayBuffer().then(function(buf) {
    return pdfjsLib.getDocument({ data: buf }).promise;
  }).then(function(pdf) {
    // Aborted by a newer rebuild
    if (myToken !== _ppRenderToken) { try { pdf.destroy(); } catch(e) {} return; }

    const wrapper = document.createElement('div');
    wrapper.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:12px;';

    const numPages = pdf.numPages;
    const pageNums = [];
    for (let i = 1; i <= numPages; i++) pageNums.push(i);

    return pageNums.reduce(function(prev, pageNum) {
      return prev.then(function() {
        if (myToken !== _ppRenderToken) return null;
        return pdf.getPage(pageNum).then(function(page) {
          const unscaled = page.getViewport({ scale: 1 });
          const cssScale = cssWidth / unscaled.width;
          const renderScale = cssScale * devicePx;
          const viewport = page.getViewport({ scale: renderScale });
          const canvas = document.createElement('canvas');
          canvas.width  = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          // Shown at exactly the size it is drawn, border outside, or the text goes blurry
          canvas.style.boxSizing = 'content-box';
          canvas.style.width  = canvas.width / devicePx + 'px';
          canvas.style.height = canvas.height / devicePx + 'px';
          canvas.style.boxShadow = '0 2px 8px rgba(0,0,0,0.4)';
          canvas.style.background = '#fff';
          const ctx = canvas.getContext('2d');
          return page.render({ canvasContext: ctx, viewport: viewport }).promise.then(function() {
            wrapper.appendChild(canvas);
          });
        });
      });
    }, Promise.resolve()).then(function() {
      if (myToken !== _ppRenderToken) { try { pdf.destroy(); } catch(e) {} return; }

      // Atomic swap: replace pages container's children, then restore scroll.
      pages.replaceChildren.apply(pages, Array.from(wrapper.children));

      // Destroy the previous PDF document to free worker memory
      if (_ppCurrentPdf && _ppCurrentPdf !== pdf) {
        try { _ppCurrentPdf.destroy(); } catch(e) {}
      }
      _ppCurrentPdf = pdf;

      scroll.scrollTop = savedScrollY || 0;

      const pageCountEl = document.getElementById('ppPageCount');
      if (pageCountEl) pageCountEl.textContent = numPages + (numPages === 1 ? ' page' : ' pages');

      if (onDone) onDone();
    });
  }).catch(function(e) {
    console.error('[pdf-preview] render error:', e);
    if (onDone) onDone();
  });
}

function buildStructureInfoLines(screenId) {
  const screen = screens[screenId];
  if (!screen || !screen.data) return [];

  const data = screen.data;
  const calc = screen.calculatedData || {};
  const allPanels = getAllPanels();
  const panelType = data.panelType || 'CB5_MKII';
  const p = allPanels[panelType];
  const pw = parseInt(data.panelsWide) || 0;
  const ph = parseInt(data.panelsHigh) || 0;

  const lines = [];
  const wtUnit = (typeof displayWeightUnit !== 'undefined' && displayWeightUnit === 'kg') ? 'kg' : 'lbs';
  const toDisplay = function(kg) {
    return wtUnit === 'lbs' ? Math.ceil(kg * 2.20462) : Math.ceil(kg);
  };

  // A drawn screen's bumpers are worked out from its panels (layouts/free-structure.js)
  if (typeof isFreeScreen === 'function' && isFreeScreen(data)) {
    const st = freeStructurePlan(data, allPanels, freeBumperPosition(data.structureType || 'hanging', data.useBumpers !== false), data.use4WayBumpers);
    const pickups = st.bumpers.filter(function(b) { return !b.under4w; });
    if (pickups.length) {
      lines.push({ text: 'Pickup Weights', bold: true, header: true });
      pickups.forEach(function(b) { lines.push({ text: '  ' + b.label + ': ' + toDisplay(b.loadKg) + ' ' + wtUnit }); });
      lines.push({ text: '  Total: ' + toDisplay(pickups.reduce(function(sum, b) { return sum + b.loadKg; }, 0)) + ' ' + wtUnit, bold: true });
    }
    if (st.plates && (st.plates.total2way > 0 || st.plates.total4way > 0)) {
      if (lines.length) lines.push({ text: '' });
      lines.push({ text: 'Connecting Plates', bold: true, header: true });
      if (st.plates.total2way > 0) lines.push({ text: '  2-Way: ' + st.plates.total2way });
      if (st.plates.total4way > 0) lines.push({ text: '  4-Way: ' + st.plates.total4way });
      lines.push({ text: '  Total Weight: ' + toDisplay(st.plates.totalPlateWeight) + ' ' + wtUnit, bold: true });
    }
    const gs = st.groundSupport;
    if (gs) {
      lines.push({ text: '' });
      lines.push({ text: 'Ground Support Hardware', bold: true, header: true });
      if (gs.totalRearTruss > 0) lines.push({ text: '  Rear Truss: ' + gs.totalRearTruss });
      if (gs.totalBaseTruss > 0) lines.push({ text: '  Base Truss: ' + gs.totalBaseTruss });
      if (gs.totalBridgeClamps > 0) lines.push({ text: '  Bridge Clamps: ' + gs.totalBridgeClamps });
      if (gs.totalRearBridgeClampAdapters > 0) lines.push({ text: '  Rear Bridge Adapter: ' + gs.totalRearBridgeClampAdapters });
      if (gs.totalPipes > 0) lines.push({ text: '  Pipe (' + [...new Set(gs.pipeInfo.map(function(pi) { return pi.pipeLengthFt; }))].map(function(l) { return l + 'ft'; }).join(', ') + '): ' + gs.totalPipes });
      if (gs.totalSwivelCheeseboroughs > 0) lines.push({ text: '  Swivel Cheeseborough: ' + gs.totalSwivelCheeseboroughs });
      if (gs.totalSandbags > 0) lines.push({ text: '  Sandbags (25lb): ' + gs.totalSandbags });
      lines.push({ text: '  Total Weight: ' + toDisplay(gs.totalWeightKg) + ' ' + wtUnit, bold: true });
    }
    // Floor frames and the total structure weight, as grid screens list theirs
    const freeType = data.structureType || 'hanging';
    const ff = freeFloorFrames(data, allPanels, freeType);
    if (ff) {
      if (lines.length) lines.push({ text: '' });
      lines.push({ text: 'Floor Frames', bold: true, header: true });
      [['frame_3x2', '3x2'], ['frame_2x2', '2x2'], ['frame_2x1', '2x1'], ['frame_1x1', '1x1']].forEach(function(t) {
        if (ff.counts[t[0]] > 0) lines.push({ text: '  ' + t[1] + ' Frame: ' + ff.counts[t[0]] });
      });
      lines.push({ text: '  Total Weight: ' + toDisplay(ff.totalWeightKg) + ' ' + wtUnit, bold: true });
      lines.push({ text: '' });
    }
    const freeBumperKg = freeType === 'floor' ? 0 : st.bumperWeightKg;
    const freePlatesKg = st.plates ? st.plates.totalPlateWeight : 0;
    const freeGsKg = gs ? gs.totalWeightKg : 0;
    const freeFfKg = ff ? ff.totalWeightKg : 0;
    const freeStructKg = freeBumperKg + freePlatesKg + freeGsKg + freeFfKg;
    if (freeStructKg > 0 || freeType === 'floor') {
      if (lines.length && lines[lines.length - 1].text !== '') lines.push({ text: '' });
      lines.push({ text: 'Total Structure Weight', bold: true, header: true });
      if (freeBumperKg > 0) lines.push({ text: '  Bumpers: ' + toDisplay(freeBumperKg) + ' ' + wtUnit });
      if (freePlatesKg > 0) lines.push({ text: '  Plates: ' + toDisplay(freePlatesKg) + ' ' + wtUnit });
      if (freeGsKg > 0) lines.push({ text: '  Ground Support: ' + toDisplay(freeGsKg) + ' ' + wtUnit });
      if (freeFfKg > 0) lines.push({ text: '  Floor Frames: ' + toDisplay(freeFfKg) + ' ' + wtUnit });
      lines.push({ text: '  Total: ' + toDisplay(freeStructKg) + ' ' + wtUnit, bold: true });
    }
    return lines;
  }
  if (!p || pw === 0 || ph === 0) return [];

  // Pickup Weights
  if (typeof bumpers !== 'undefined' && bumpers.length > 0) {
    lines.push({ text: 'Pickup Weights', bold: true, header: true });

    function is2wUnder4w(bumper2w, position) {
      var fourWayBumpers = bumpers.filter(function(b) { return b.type === '4w' && b.position === position; });
      for (var i = 0; i < fourWayBumpers.length; i++) {
        var b4w = fourWayBumpers[i];
        var col4wStart = b4w.startCol - 1;
        var col4wEnd = b4w.endCol;
        if (bumper2w.startCol >= col4wStart && bumper2w.endCol <= col4wEnd) return true;
      }
      return false;
    }

    var totalPickupKg = 0;
    var topBumpers = bumpers.filter(function(b) { return b.position === 'top'; });
    var bottomBumpers = bumpers.filter(function(b) { return b.position === 'bottom'; });

    if (topBumpers.length > 0) {
      var sorted = topBumpers.slice().sort(function(a, b) {
        var order = { '4w': 0, '2w': 1, '1w': 2 };
        return order[a.type] - order[b.type];
      });
      var counts = { '4w': 0, '2w': 0, '1w': 0 };
      sorted.forEach(function(bumper) {
        if (bumper.type === '2w' && is2wUnder4w(bumper, 'top')) return;
        counts[bumper.type]++;
        if (typeof calculateBumperPickupWeight === 'function') {
          var weight = calculateBumperPickupWeight(bumper);
          totalPickupKg += weight.kg;
          var label = bumper.type === '4w' ? '4W' : bumper.type === '2w' ? '2W' : '1W';
          lines.push({ text: '  ' + label + ' #' + counts[bumper.type] + ': ' + toDisplay(weight.kg) + ' ' + wtUnit });
        }
      });
    }

    if (bottomBumpers.length > 0) {
      var sortedB = bottomBumpers.slice().sort(function(a, b) {
        var order = { '4w': 0, '2w': 1, '1w': 2 };
        return order[a.type] - order[b.type];
      });
      var countsB = { '4w': 0, '2w': 0, '1w': 0 };
      sortedB.forEach(function(bumper) {
        if (bumper.type === '2w' && is2wUnder4w(bumper, 'bottom')) return;
        countsB[bumper.type]++;
        if (typeof calculateBumperPickupWeight === 'function') {
          var weight = calculateBumperPickupWeight(bumper);
          totalPickupKg += weight.kg;
          var label = bumper.type === '4w' ? '4W' : bumper.type === '2w' ? '2W' : '1W';
          lines.push({ text: '  ' + label + ' #' + countsB[bumper.type] + ': ' + toDisplay(weight.kg) + ' ' + wtUnit });
        }
      });
    }

    lines.push({ text: '  Total: ' + toDisplay(totalPickupKg) + ' ' + wtUnit, bold: true });
    lines.push({ text: '' });
  }

  // Connecting Plates
  var structureType = data.structureType || 'hanging';
  var useConnectingPlates = (typeof shouldUseConnectingPlates === 'function') && shouldUseConnectingPlates(panelType);
  var platesWeightKg = 0;
  if (useConnectingPlates && typeof calculateConnectingPlates === 'function') {
    var plates = calculateConnectingPlates(pw, ph,
      (typeof PLATE_WEIGHTS !== 'undefined') ? PLATE_WEIGHTS.plate2wayKg : 0,
      (typeof PLATE_WEIGHTS !== 'undefined') ? PLATE_WEIGHTS.plate4wayKg : 0);
    platesWeightKg = plates.totalPlateWeight || 0;
    if (plates.total2way > 0 || plates.total4way > 0) {
      lines.push({ text: 'Connecting Plates', bold: true, header: true });
      if (plates.total2way > 0) lines.push({ text: '  2-Way: ' + plates.total2way });
      if (plates.total4way > 0) lines.push({ text: '  4-Way: ' + plates.total4way });
      lines.push({ text: '  Total Weight: ' + toDisplay(platesWeightKg) + ' ' + wtUnit, bold: true });
      lines.push({ text: '' });
    }
  }

  // Ground Support
  var groundSupportWeightKg = 0;
  if (structureType === 'ground' && typeof showBottomBumper !== 'undefined' && showBottomBumper) {
    if (typeof calculateGroundSupportHardware === 'function') {
      var hardware = calculateGroundSupportHardware(pw, ph);
      if (hardware.totalRearTruss > 0 || hardware.totalBridgeClamps > 0 || hardware.totalBaseTruss > 0) {
        lines.push({ text: 'Ground Support Hardware', bold: true, header: true });
        if (hardware.totalRearTruss > 0) lines.push({ text: '  Rear Truss: ' + hardware.totalRearTruss });
        if (hardware.totalBaseTruss > 0) lines.push({ text: '  Base Truss: ' + hardware.totalBaseTruss });
        if (hardware.totalBridgeClamps > 0) lines.push({ text: '  Bridge Clamps: ' + hardware.totalBridgeClamps });
        if (hardware.totalRearBridgeClampAdapters > 0) lines.push({ text: '  Rear Bridge Adapter: ' + hardware.totalRearBridgeClampAdapters });
        if (hardware.totalPipes > 0) {
          var uniqueLengths = [];
          if (hardware.pipeInfo) {
            hardware.pipeInfo.forEach(function(pi) {
              if (uniqueLengths.indexOf(pi.pipeLengthFt) === -1) uniqueLengths.push(pi.pipeLengthFt);
            });
          }
          var pipeLenStr = uniqueLengths.map(function(l) { return l + 'ft'; }).join(', ');
          lines.push({ text: '  Pipe (' + pipeLenStr + '): ' + hardware.totalPipes });
        }
        if (hardware.totalSwivelCheeseboroughs > 0) lines.push({ text: '  Swivel Cheeseborough: ' + hardware.totalSwivelCheeseboroughs });
        if (hardware.totalSandbags > 0) lines.push({ text: '  Sandbags (25lb): ' + hardware.totalSandbags });
        groundSupportWeightKg = hardware.totalWeightKg || 0;
        lines.push({ text: '  Total Weight: ' + toDisplay(groundSupportWeightKg) + ' ' + wtUnit, bold: true });
        lines.push({ text: '' });
      }
    }
  }

  // Floor Frames
  var floorFramesWeightKg = 0;
  if (structureType === 'floor' && p.is_floor_panel && p.floor_frames) {
    if (typeof calculateFloorFrames === 'function' && typeof getFloorFrameCounts === 'function') {
      var frames = calculateFloorFrames(pw, ph, deletedPanels);
      var fc = getFloorFrameCounts(frames);
      if (fc.frame_1x1 > 0 || fc.frame_2x1 > 0 || fc.frame_2x2 > 0 || fc.frame_3x2 > 0) {
        lines.push({ text: 'Floor Frames', bold: true, header: true });
        if (fc.frame_3x2 > 0) {
          lines.push({ text: '  3x2 Frame: ' + fc.frame_3x2 });
          if (p.floor_frames.frame_3x2) floorFramesWeightKg += fc.frame_3x2 * p.floor_frames.frame_3x2.weight_lbs / 2.20462;
        }
        if (fc.frame_2x2 > 0) {
          lines.push({ text: '  2x2 Frame: ' + fc.frame_2x2 });
          if (p.floor_frames.frame_2x2) floorFramesWeightKg += fc.frame_2x2 * p.floor_frames.frame_2x2.weight_lbs / 2.20462;
        }
        if (fc.frame_2x1 > 0) {
          lines.push({ text: '  2x1 Frame: ' + fc.frame_2x1 });
          if (p.floor_frames.frame_2x1) floorFramesWeightKg += fc.frame_2x1 * p.floor_frames.frame_2x1.weight_lbs / 2.20462;
        }
        if (fc.frame_1x1 > 0) {
          lines.push({ text: '  1x1 Frame: ' + fc.frame_1x1 });
          if (p.floor_frames.frame_1x1) floorFramesWeightKg += fc.frame_1x1 * p.floor_frames.frame_1x1.weight_lbs / 2.20462;
        }
        lines.push({ text: '  Total Weight: ' + toDisplay(floorFramesWeightKg) + ' ' + wtUnit, bold: true });
        lines.push({ text: '' });
      }
    }
  }

  // Total Structure Weight
  // Half columns (V4ST-V) are columns of panels, each under a bumper like any other
  var _halfCols = getHalfCols(data, data.panelType);
  var bumperHwKg = (typeof calculateTotalBumperWeight === 'function') ? calculateTotalBumperWeight(pw + _halfCols.left + _halfCols.right, ph) : 0;
  var totalStructKg = bumperHwKg + platesWeightKg + groundSupportWeightKg + floorFramesWeightKg;
  if (totalStructKg > 0 || structureType === 'floor') {
    lines.push({ text: 'Total Structure Weight', bold: true, header: true });
    if (bumperHwKg > 0 && structureType !== 'floor') lines.push({ text: '  Bumpers: ' + toDisplay(bumperHwKg) + ' ' + wtUnit });
    if (platesWeightKg > 0) lines.push({ text: '  Plates: ' + toDisplay(platesWeightKg) + ' ' + wtUnit });
    if (groundSupportWeightKg > 0) lines.push({ text: '  Ground Support: ' + toDisplay(groundSupportWeightKg) + ' ' + wtUnit });
    if (floorFramesWeightKg > 0) lines.push({ text: '  Floor Frames: ' + toDisplay(floorFramesWeightKg) + ' ' + wtUnit });
    lines.push({ text: '  Total: ' + toDisplay(totalStructKg) + ' ' + wtUnit, bold: true });
  }

  return lines;
}

// ==================== EXPORT FROM PREVIEW ====================

async function exportFromPreview() {
  if (!window.pdfMake) {
    showAlert('PDF library not loaded. Please check your connection and refresh.');
    return;
  }

  const opts = getPrintPreviewOptions();
  const isSimple = (typeof currentAppMode !== 'undefined' && currentAppMode === 'simple');

  const configName = document.getElementById('configName')?.value?.trim() || 'LED Wall';
  const dateStr    = new Date().toISOString().slice(0, 10);
  const filename   = configName.replace(/[^a-z0-9]/gi, '_') + '_LED_Report_' + dateStr + '.pdf';

  // Ask where to save before capturing layouts and building the document: that
  // work far outlasts the click's transient user activation, and
  // showSaveFilePicker throws once it expires. Cancelling here costs nothing.
  const target = await pickSaveTarget(filename, {
    mimeType: 'application/pdf',
    description: 'PDF Document',
    accept: { 'application/pdf': ['.pdf'] }
  });
  if (!target) return;

  // Loading overlay
  const overlay = document.createElement('div');
  overlay.id = 'ppExportOverlay';
  overlay.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(26,26,26,0.95);z-index:10000;display:flex;flex-direction:column;justify-content:center;align-items:center;color:#fff;font-family:-apple-system,Arial,sans-serif;';
  overlay.innerHTML = '<div style="font-size:20px;margin-bottom:12px;">Exporting PDF...</div><div id="ppExportStatus" style="font-size:13px;color:#888;">Capturing layouts\u2026</div>';
  document.body.appendChild(overlay);

  function removeOverlay() {
    const el = document.getElementById('ppExportOverlay');
    if (el) el.remove();
  }

  function setStatus(msg) {
    const el = document.getElementById('ppExportStatus');
    if (el) el.textContent = msg;
  }

  // Apply eco/greyscale modes so canvas captures use correct colors
  ecoPrintMode = opts.ecoFriendly;
  greyscalePrintMode = opts.greyscale;

  // Capture high-res canvas images (same path as simple mode export)
  const canvasCache = pdfReportCapture(opts);

  // Restore normal colors after capture
  ecoPrintMode = false;
  greyscalePrintMode = false;
  generateLayout('standard');
  generateLayout('power');
  generateLayout('data');
  generateStructureLayout();
  if (typeof switchMobileView === 'function' && typeof currentAppMode !== 'undefined') {
    switchMobileView(currentAppMode);
  }

  setStatus('Building PDF\u2026');

  // Re-apply for doc generation
  ecoPrintMode = opts.ecoFriendly;
  greyscalePrintMode = opts.greyscale;

  const docDef = isSimple ? buildSimplePdf(canvasCache) : pdfReportDocument(opts, canvasCache);

  ecoPrintMode = false;
  greyscalePrintMode = false;

  setStatus('Saving\u2026');

  pdfMake.createPdf(docDef).getBlob(function(blob) {
    writeSaveTarget(target, blob, filename, 'application/pdf').then(function() {
      removeOverlay();
      closePrintPreview();
    });
  });
}
