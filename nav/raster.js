// ==================== RASTER MAPPING VIEW ====================
// Single-page raster mapping mode with canvas view + screen table.
// Shares the global `screens` object with Simple/Complex modes.
// Canvas rendering and interactivity is reused from nav/canvas.js.

// ==================== RASTER VIEW ACTIVATION ====================

function activateRasterView() {
  // Show canvas tabs, canvas container, and raster screen table
  const canvasTabsEl = document.getElementById('canvasTabsContainer');
  const canvasContainer = document.getElementById('canvasContainer');
  const rasterTable = document.getElementById('rasterScreenTableContainer');

  if(canvasTabsEl) canvasTabsEl.style.display = 'flex';
  if(canvasContainer) canvasContainer.style.display = 'block';
  if(canvasContainer) canvasContainer.classList.add('raster-mode');
  if(rasterTable) rasterTable.style.display = 'block';

  // Render the screen table and refresh canvas
  renderRasterScreenTable();

  // Use existing canvas rendering
  if(typeof showCanvasView === 'function') {
    showCanvasView();
  }

  // Keep the canvas info readout (resolution / visible screens / total panels)
  // under the canvas
  const canvasInfo = document.getElementById('canvasInfo');
  if(canvasInfo) canvasInfo.style.display = '';

  // Sync toolbar values from canvas options and init listeners once
  syncToolbarFromCanvasOptions();
  if(!rasterToolbarInitialized) {
    initRasterToolbarListeners();
    rasterToolbarInitialized = true;
  }

  // Populate the inline Header/Footer controls for the active canvas tab
  if(typeof renderHeaderFooterControls === 'function') renderHeaderFooterControls();
}

// ==================== SCREEN TABLE RENDERING ====================

function renderRasterScreenTable() {
  const container = document.getElementById('rasterScreenTable');
  if(!container) return;

  const allPanels = getAllPanels();

  // Sort screen IDs numerically
  const screenIds = getScreenIdsInOrder();

  var html = '<table class="raster-table"><thead><tr>';
  html += '<th>Name</th><th>Color 1</th><th>Color 2</th><th>Panel</th><th>Tile X</th><th>Tile Y</th>';
  html += '<th>Cols</th><th>Rows</th>';
  html += '<th>Offset X</th><th>Offset Y</th>';
  html += '<th>Overlays</th><th>Active</th><th></th>';
  html += '</tr></thead><tbody>';

  screenIds.forEach(function(screenId) {
    var screen = screens[screenId];
    var data = screen.data;
    var panelType = data.panelType || 'BP2_V2';
    var p = allPanels[panelType];
    var tileX = p ? (p.res_x || 0) : 0;
    var tileY = p ? (p.res_y || 0) : 0;
    var cols = data.panelsWide || 0;
    var rows = data.panelsHigh || 0;

    var safeId = escapeJsString(screenId);
    var showName = screen.showName !== false;
    var showCoords = screen.showCoordinates !== false;
    var showPixels = screen.showPixelDimensions !== false;
    var showCross = screen.showCrosshair !== false;
    var textOutline = 'text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000;';
    var screenColor = safeColor(screen.color);

    html += '<tr data-screen-id="' + escapeHtml(screenId) + '">';

    // Screen name
    html += '<td data-label="Name"><input type="text" class="raster-input raster-name" value="' + escapeHtml(screen.name) + '" ' +
            'oninput="updateRasterScreenName(\'' + safeId + '\', this.value)"></td>';

    // Color pickers
    var color1 = safeColor(screen.color);
    var color2 = safeColor(screen.color2 || (typeof darkenColor === 'function' ? darkenColor(screen.color, 30) : screen.color));
    html += '<td data-label="Color 1"><input type="color" class="raster-color-input" value="' + color1 + '" ' +
            'oninput="updateRasterScreenColor(\'' + safeId + '\', \'color\', this.value)"></td>';
    html += '<td data-label="Color 2"><input type="color" class="raster-color-input" value="' + color2 + '" ' +
            'oninput="updateRasterScreenColor(\'' + safeId + '\', \'color2\', this.value)"></td>';

    // Panel dropdown (+ CB5 half-panel-row chip for CB5 MKII rows)
    if(halfPanelTypeOf(panelType)) {
      var halfActive = !!data.addCB5HalfRow;
      // Rows and position are set in the Panel Type section; the tooltip shows them
      var halfRows = getCB5HalfRows(data, panelType);
      var halfTitle = halfActive
        ? 'Half-panel rows: ' + [halfRows.top ? halfRows.top + ' above' : '', halfRows.bottom ? halfRows.bottom + ' below' : '']
            .filter(Boolean).join(' · ')
        : 'Add half-panel row (CB5)';
      html += '<td data-label="Panel"><div class="raster-panel-cell">' +
              '<select class="raster-select" onchange="updateRasterScreenPanel(\'' + safeId + '\', this.value)">' +
              buildRasterPanelOptions(panelType) +
              '</select>' +
              '<button type="button" class="raster-toggle-btn raster-half-btn ' + (halfActive ? 'active' : '') + '" ' +
              'style="' + (halfActive ? textOutline : '') + '" ' +
              'title="' + halfTitle + '" ' +
              'onclick="toggleRasterHalfRow(\'' + safeId + '\')">+½</button>' +
              '</div></td>';
    } else {
      html += '<td data-label="Panel"><select class="raster-select" onchange="updateRasterScreenPanel(\'' + safeId + '\', this.value)">' +
              buildRasterPanelOptions(panelType) +
              '</select></td>';
    }

    // Tile X / Tile Y (read-only input fields)
    html += '<td data-label="Tile X"><input type="number" class="raster-input raster-num" value="' + tileX + '" readonly></td>';
    html += '<td data-label="Tile Y"><input type="number" class="raster-input raster-num" value="' + tileY + '" readonly></td>';

    // Cols
    html += '<td data-label="Cols"><input type="number" class="raster-input raster-num" ' + (cols ? 'value="' + cols + '"' : '') + ' placeholder="0" min="0" ' +
            'onchange="updateRasterScreenDim(\'' + safeId + '\', \'panelsWide\', this.value)"></td>';

    // Rows
    html += '<td data-label="Rows"><input type="number" class="raster-input raster-num" ' + (rows ? 'value="' + rows + '"' : '') + ' placeholder="0" min="0" ' +
            'onchange="updateRasterScreenDim(\'' + safeId + '\', \'panelsHigh\', this.value)"></td>';

    // Offset X / Y — a split screen has one per part, in its part rows below
    if(data.split) {
      html += '<td data-label="Offset X"><input type="text" class="raster-input raster-num" placeholder="—" readonly></td>';
      html += '<td data-label="Offset Y"><input type="text" class="raster-input raster-num" placeholder="—" readonly></td>';
    } else {
      var ox = data.canvasX || 0;
      html += '<td data-label="Offset X"><input type="number" class="raster-input raster-num" ' + (ox ? 'value="' + ox + '"' : '') + ' placeholder="0" ' +
              'oninput="updateRasterScreenPos(\'' + safeId + '\', \'canvasX\', this.value)"></td>';

      var oy = data.canvasY || 0;
      html += '<td data-label="Offset Y"><input type="number" class="raster-input raster-num" ' + (oy ? 'value="' + oy + '"' : '') + ' placeholder="0" ' +
              'oninput="updateRasterScreenPos(\'' + safeId + '\', \'canvasY\', this.value)"></td>';
    }

    // Overlay toggles (Name, X/Y, Pixels, Crosshair)
    html += '<td data-label="Overlays"><div class="raster-overlays">' +
            '<button type="button" class="raster-toggle-btn ' + (showName ? 'active' : '') + '" ' +
            'style="' + (showName ? textOutline : '') + '" ' +
            'onclick="toggleRasterOverlay(\'' + safeId + '\', \'showName\')">Nm</button>' +
            '<button type="button" class="raster-toggle-btn ' + (showCoords ? 'active' : '') + '" ' +
            'style="' + (showCoords ? textOutline : '') + '" ' +
            'onclick="toggleRasterOverlay(\'' + safeId + '\', \'showCoordinates\')">X/Y</button>' +
            '<button type="button" class="raster-toggle-btn ' + (showPixels ? 'active' : '') + '" ' +
            'style="' + (showPixels ? textOutline : '') + '" ' +
            'onclick="toggleRasterOverlay(\'' + safeId + '\', \'showPixelDimensions\')">Px</button>' +
            '<button type="button" class="raster-toggle-btn ' + (showCross ? 'active' : '') + '" ' +
            'style="' + (showCross ? textOutline : '') + '" ' +
            'onclick="toggleRasterOverlay(\'' + safeId + '\', \'showCrosshair\')">X</button>' +
            '</div></td>';

    // Active/visible toggle
    html += '<td data-label="Active"><button type="button" class="raster-toggle-btn ' + (screen.visible ? 'active' : '') + '" ' +
            'style="' + (screen.visible ? textOutline : '') + '" ' +
            'onclick="toggleRasterScreenVisible(\'' + safeId + '\')">' +
            '<span style="display:inline-block;width:8px;height:8px;background:' + screenColor + ';border:1px solid #666;"></span>' +
            '</button></td>';

    // Actions (duplicate + delete)
    html += '<td data-label="Actions"><div class="raster-overlays">' +
            '<button type="button" class="raster-action-btn raster-duplicate-btn" title="Duplicate" ' +
            'onclick="duplicateRasterScreen(\'' + safeId + '\')">' +
            '<span class="material-symbols-outlined">content_copy</span></button>' +
            '<button type="button" class="raster-action-btn raster-delete-btn" title="Delete" ' +
            'onclick="deleteRasterScreen(\'' + safeId + '\')">' +
            '<span class="material-symbols-outlined">delete</span></button>' +
            '</div></td>';

    html += '</tr>';

    // Split screen: one row per part — its canvas, its share of the columns / rows
    // (editable when that axis is split) and its own position on that canvas
    if(data.split) {
      var split = data.split;
      split.parts.forEach(function(part, k) {
        var range = splitPartRange(split, k);
        var canvasName = (canvases[part.canvasId] && canvases[part.canvasId].name) || '';
        var sizeCell = function(label, axis, index) {
          var value = split[axis][index];
          if(split[axis].length < 2) {
            return '<td data-label="' + label + '"><input type="number" class="raster-input raster-num" value="' + value + '" readonly></td>';
          }
          return '<td data-label="' + label + '"><input type="number" class="raster-input raster-num" value="' + value + '" min="1" ' +
                 'oninput="updateRasterSplitSize(\'' + safeId + '\', \'' + axis + '\', ' + index + ', this.value)"></td>';
        };
        html += '<tr class="raster-split-row" data-screen-id="' + escapeHtml(screenId + '#' + k) + '">';
        html += '<td data-label="Part" class="raster-split-name">↳ ' + (k + 1) + '/' + split.parts.length + ' · ' + escapeHtml(canvasName) + '</td>';
        html += '<td class="raster-split-filler" colspan="5"></td>';
        html += sizeCell('Cols', 'cols', range.ci);
        html += sizeCell('Rows', 'rows', range.ri);
        html += '<td data-label="Offset X"><input type="number" class="raster-input raster-num" value="' + (part.x || 0) + '" ' +
                'oninput="updateRasterSplitPos(\'' + safeId + '\', ' + k + ', \'x\', this.value)"></td>';
        html += '<td data-label="Offset Y"><input type="number" class="raster-input raster-num" value="' + (part.y || 0) + '" ' +
                'oninput="updateRasterSplitPos(\'' + safeId + '\', ' + k + ', \'y\', this.value)"></td>';
        html += '<td class="raster-split-filler" colspan="3"></td>';
        html += '</tr>';
      });
    }
  });

  html += '</tbody></table>';

  // Save focus state before DOM replacement
  var focusInfo = null;
  var activeEl = document.activeElement;
  if (activeEl && container.contains(activeEl)) {
    var td = activeEl.closest('td');
    var tr = activeEl.closest('tr');
    if (td && tr) {
      focusInfo = {
        screenId: tr.dataset.screenId,
        cellIndex: td.cellIndex,
        selectionStart: activeEl.selectionStart,
        selectionEnd: activeEl.selectionEnd,
        tagName: activeEl.tagName.toLowerCase()
      };
    }
  }

  container.innerHTML = html;

  // Restore focus to equivalent element after DOM replacement
  if (focusInfo && focusInfo.tagName !== 'select') {
    var newRow = container.querySelector('tr[data-screen-id="' + focusInfo.screenId + '"]');
    if (newRow) {
      var newTd = newRow.cells[focusInfo.cellIndex];
      if (newTd) {
        var target = newTd.querySelector(focusInfo.tagName) || newTd.querySelector('input, select');
        if (target) {
          target.focus();
          if (typeof target.selectionStart !== 'undefined' && focusInfo.selectionStart !== null) {
            try {
              target.selectionStart = focusInfo.selectionStart;
              target.selectionEnd = focusInfo.selectionEnd;
            } catch(e) { /* number inputs don't support selection */ }
          }
        }
      }
    }
  }
}

// ==================== PANEL DROPDOWN BUILDER ====================

function buildRasterPanelOptions(selectedValue) {
  var html = '';

  // Group built-in panels by brand
  var builtInByBrand = {};
  Object.keys(panels).forEach(function(key) {
    var brand = panels[key].brand || 'Other';
    if(!builtInByBrand[brand]) builtInByBrand[brand] = [];
    builtInByBrand[brand].push({ key: key, panel: panels[key] });
  });

  Object.keys(builtInByBrand).sort().forEach(function(brand) {
    html += '<optgroup label="' + escapeHtml(brand) + '">';
    var series = null;
    builtInByBrand[brand].slice().sort(function(x, y) { return (x.panel.series || '').localeCompare(y.panel.series || ''); }).forEach(function(item) {
      if(item.panel.series && item.panel.series !== series) {
        series = item.panel.series;
        html += '<option disabled class="panel-series-heading">' + escapeHtml(series) + '</option>';
      }
      html += '<option value="' + item.key + '"' + (item.key === selectedValue ? ' selected' : '') + '>' +
              escapeHtml(item.panel.name) + '</option>';
    });
    html += '</optgroup>';
  });

  // Custom panels
  if(Object.keys(customPanels).length > 0) {
    var customByBrand = {};
    Object.keys(customPanels).forEach(function(key) {
      var brand = customPanels[key].brand || 'Custom';
      if(!customByBrand[brand]) customByBrand[brand] = [];
      customByBrand[brand].push({ key: key, panel: customPanels[key] });
    });

    Object.keys(customByBrand).sort().forEach(function(brand) {
      html += '<optgroup label="' + escapeHtml(brand) + ' (Custom)">';
      customByBrand[brand].forEach(function(item) {
        var star = item.panel.is_community ? '\u2605 ' : '';
        html += '<option value="' + item.key + '"' + (item.key === selectedValue ? ' selected' : '') + '>' +
                star + escapeHtml(item.panel.name) + '</option>';
      });
      html += '</optgroup>';
    });
  }

  // Add Custom Panel option
  html += '<option value="__ADD_CUSTOM__" style="color: #4a9eff; font-weight: bold;">Add Custom Panel...</option>';

  return html;
}

// ==================== SCREEN TABLE UPDATE HANDLERS ====================

var _rasterNameTimer = null;
function updateRasterScreenName(screenId, value) {
  if(!screens[screenId]) return;
  screens[screenId].name = (value || '').trim().substring(0, 50) || screens[screenId].name;

  // Debounce ALL rendering to avoid focus loss (name only affects canvas label)
  clearTimeout(_rasterNameTimer);
  _rasterNameTimer = setTimeout(function() {
    showCanvasView();
    if(typeof renderScreenTabs === 'function') renderScreenTabs();
    renderRasterScreenTable();
  }, 500);
}

// The Raster table edits Cols/Rows, so the panel counts are this screen's anchor. The wall
// size stored beside them is what getEffectivePanelCounts() prefers once the screen is opened
// in the main view, so re-derive it from the counts and the screen's CURRENT panel - otherwise
// a wall size still describing the old panel silently reshapes the grid (a 6x6 CB5 came out
// 4x7 on AMT). Mirrors syncFromPanels(), but on screen data so it works off the current screen.
function syncRasterScreenWallSize(screenId) {
  var screen = screens[screenId];
  if(!screen || !screen.data) return;
  var data = screen.data;
  var p = getAllPanels()[data.panelType];
  if(!p) return;

  var pw = parseInt(data.panelsWide) || 0;
  var ph = parseInt(data.panelsHigh) || 0;
  var units = data.lengthUnit || displayLengthUnit;
  // Raster-created panels carry pixel dimensions only - there is no wall size to state
  var hasPhysicalSize = !!(p.width_m && p.height_m);
  data.wallWidth = (hasPhysicalSize && pw > 0) ? fromMeters(pw * p.width_m, units).toFixed(2) : '';
  data.wallHeight = (hasPhysicalSize && ph > 0) ? fromMeters(ph * p.height_m, units).toFixed(2) : '';

  // The current screen's inputs are what saveCurrentScreenData() writes back, so the stale
  // wall size has to leave the DOM too or it lands right back on the screen data.
  if(screenId === currentScreenId) {
    var wallWidthEl = document.getElementById('wallWidth');
    var wallHeightEl = document.getElementById('wallHeight');
    if(wallWidthEl) wallWidthEl.value = data.wallWidth;
    if(wallHeightEl) wallHeightEl.value = data.wallHeight;
  }
}

// Drop the panel-level edits a screen carries when its panel changes. They were made against
// the old panel's grid and its circuit/data limits, so none of them survive the swap.
function resetRasterScreenLayouts(screenId) {
  var screen = screens[screenId];
  if(!screen || !screen.data) return;
  var data = screen.data;

  data.deletedPanels = new Set();
  data.selectedPanels = new Set();
  data.customCircuitAssignments = new Map();
  data.customSocaAssignments = new Map();
  data.customDataLineAssignments = new Map();
  data.customDataDestinations = new Map();
  removeScreenFromJoinedRuns(screenId);

  // Typed limits belong to the old panel - fall back to the new panel's suggestions
  data.maxPanelsPerCircuit = '';
  data.maxPanelsPerData = '';

  // Structure: clearing the flag makes loadScreenData() re-auto-distribute for the new panel
  data.bumpers = [];
  data.bumpersInitialized = false;

  if(screenId !== currentScreenId) return;

  // The current screen renders from the globals and inputs, not from screen data
  deletedPanels.clear();
  selectedPanels.clear();
  customCircuitAssignments.clear();
  customSocaAssignments.clear();
  customDataLineAssignments.clear();
  customDataDestinations.clear();

  var maxCircuitEl = document.getElementById('maxPanelsPerCircuit');
  var maxDataEl = document.getElementById('maxPanelsPerData');
  if(maxCircuitEl) maxCircuitEl.value = '';
  if(maxDataEl) maxDataEl.value = '';
  if(typeof updateSuggestedCircuitLimit === 'function') updateSuggestedCircuitLimit();
  if(typeof updateSuggestedDataLimit === 'function') updateSuggestedDataLimit();

  if(typeof resetStructureEditingState === 'function') resetStructureEditingState();
  if(typeof initializeBumpers === 'function') initializeBumpers();
  if(typeof updateWeightDisplay === 'function') updateWeightDisplay();
}

function updateRasterScreenPanel(screenId, panelType) {
  if(panelType === '__ADD_CUSTOM__') {
    openRasterCustomPanelModal(screenId);
    // Reset dropdown to current value (don't keep __ADD_CUSTOM__ selected)
    renderRasterScreenTable();
    return;
  }
  if(!screens[screenId]) return;

  screens[screenId].data.panelType = panelType;

  // Sync to main panelType dropdown if this is the current screen
  if(screenId === currentScreenId) {
    var panelTypeEl = document.getElementById('panelType');
    if(panelTypeEl) panelTypeEl.value = panelType;
    // A programmatic .value set does NOT fire the change listener that drives the
    // Dimensions UI, so mirror the dependent state loadScreenData() keeps in sync:
    // CB5 half-panel toggle visibility + button state, and connecting-plates visibility.
    var cb5Toggle = document.getElementById('cb5HalfPanelToggle');
    if(cb5Toggle) cb5Toggle.style.display = halfPanelTypeOf(panelType) ? 'block' : 'none';
    if(typeof updateConnectingPlatesVisibility === 'function') updateConnectingPlatesVisibility(panelType);
    if(typeof loadCB5HalfRowState === 'function') loadCB5HalfRowState(screens[screenId].data, panelType);
  }

  // Keep the panel counts and drop everything that was tied to the old panel. Runs after the
  // block above: the suggested limits and the bumpers are rebuilt off the main panelType
  // dropdown, so it has to already read the new panel.
  syncRasterScreenWallSize(screenId);
  resetRasterScreenLayouts(screenId);

  renderRasterScreenTable();
  showCanvasView();
}

var _rasterDimTimer = null;
function updateRasterScreenDim(screenId, field, value) {
  if(!screens[screenId]) return;
  var dimData = screens[screenId].data;
  var dimPanelType = dimData.panelType || 'CB5_MKII';
  var fromLayout = cb5RowLayout(getCB5HalfRows(dimData, dimPanelType), Math.max(1, parseInt(dimData.panelsHigh) || 1));
  dimData[field] = parseInt(value) || 0;
  // A taller or shorter wall moves the CB5 half rows below it, and their row-keyed data
  // with them. The current screen's keys live in the globals: re-keyed once its input is set.
  if(screenId !== currentScreenId) {
    const toLayout = cb5RowLayout(getCB5HalfRows(dimData, dimPanelType), Math.max(1, parseInt(dimData.panelsHigh) || 1));
    rebaseCB5StateKeys(dimData, fromLayout, toLayout);
    rebaseJoinedRuns(screenId, fromLayout, toLayout);
  }

  // Cols/Rows are panel counts - re-derive the wall size so it can't outvote them later
  syncRasterScreenWallSize(screenId);

  // Sync to main dimension inputs if this is the current screen
  if(screenId === currentScreenId) {
    var el = document.getElementById(field);
    if(el) el.value = screens[screenId].data[field];
    syncCB5RowKeys();
  }

  // Cols / Rows apply once committed (Enter / Done / leaving the box), so the canvas never
  // redraws at a half-typed size
  showCanvasView();
  renderRasterTableWhenIdle();
}

// Re-render the screen table once focus has left it. Number boxes commit as the user taps
// the next box, and a re-render then would take focus (and the keyboard) away from it.
function renderRasterTableWhenIdle() {
  clearTimeout(_rasterDimTimer);
  _rasterDimTimer = setTimeout(function renderWhenIdle() {
    var table = document.getElementById('rasterScreenTable');
    if(table && table.contains(document.activeElement)) { _rasterDimTimer = setTimeout(renderWhenIdle, 500); return; }
    renderRasterScreenTable();
  }, 500);
}

function updateRasterScreenPos(screenId, field, value) {
  if(!screens[screenId]) return;
  screens[screenId].data[field] = parseInt(value) || 0;

  // Sync to canvas X/Y inputs and global offset variables if this is the current screen
  if(screenId === currentScreenId) {
    var el = document.getElementById(field);
    if(el) el.value = screens[screenId].data[field];
    // Keep globals in sync so saveCurrentScreenData() captures correct values
    if(field === 'canvasX') canvasOffsetX = screens[screenId].data[field];
    if(field === 'canvasY') canvasOffsetY = screens[screenId].data[field];
  }

  showCanvasView();
}

// Resize one part of a split screen. The neighbouring part along the same axis gives or
// takes the difference so the screen's total stays the same; every part keeps at least
// one column / row. The parts then re-join seamlessly across their canvases.
function updateRasterSplitSize(screenId, axis, index, value) {
  var split = screens[screenId] && screens[screenId].data.split;
  if(!split) return;
  var sizes = split[axis];
  var n = parseInt(value, 10);
  if(isNaN(n) || sizes.length < 2) return;
  var other = index < sizes.length - 1 ? index + 1 : index - 1;
  var pair = sizes[index] + sizes[other];
  sizes[index] = Math.max(1, Math.min(pair - 1, n));
  sizes[other] = pair - sizes[index];
  layoutSplitParts(screenId);
  // The parts' data lines and processors move with the split
  if(typeof invalidateDataPortPlan === 'function') invalidateDataPortPlan();
  calculate();
  renderRasterTableWhenIdle();
}

// Move one part of a split screen on its own canvas
function updateRasterSplitPos(screenId, k, field, value) {
  var split = screens[screenId] && screens[screenId].data.split;
  if(!split || !split.parts[k]) return;
  split.parts[k][field] = parseInt(value, 10) || 0;
  showCanvasView();
}

function toggleRasterOverlay(screenId, property) {
  if(!screens[screenId]) return;
  screens[screenId][property] = screens[screenId][property] === false ? true : false;
  renderRasterScreenTable();
  showCanvasView();
}

// Toggle the CB5 half-panel rows for a single screen (mirrors toggleCB5HalfRow,
// but per-screen), using that screen's saved position and row counts. Only
// meaningful for CB5_MKII panels.
function toggleRasterHalfRow(screenId) {
  var screen = screens[screenId];
  if(!screen || !screen.data) return;

  // The active screen goes through the main toggle, which keeps the Panel Type
  // controls, the global flag, the panel keys and the dependent calcs in sync
  if(screenId === currentScreenId) {
    toggleCB5HalfRow();
  } else {
    // Half rows on top move every full panel down, so its row-keyed data moves too
    var panelType = screen.data.panelType || 'CB5_MKII';
    var fullRows = Math.max(1, parseInt(screen.data.panelsHigh) || 1);
    var from = cb5RowLayout(getCB5HalfRows(screen.data, panelType), fullRows);
    screen.data.addCB5HalfRow = !screen.data.addCB5HalfRow;
    const to = cb5RowLayout(getCB5HalfRows(screen.data, panelType), fullRows);
    rebaseCB5StateKeys(screen.data, from, to);
    rebaseJoinedRuns(screenId, from, to);
  }

  showCanvasView();
  renderRasterScreenTable();
}

function toggleRasterScreenVisible(screenId) {
  if(!screens[screenId]) return;

  // A split screen lives on all of its parts' canvases: switch them on or off together
  var split = screens[screenId].data.split;
  if(split) {
    var turnOn = !split.parts.some(function(part) {
      var d = canvases[part.canvasId] && canvases[part.canvasId].data;
      return d && d.screenVisibility && d.screenVisibility[screenId];
    });
    split.parts.forEach(function(part) {
      var d = canvases[part.canvasId] && canvases[part.canvasId].data;
      if(!d) return;
      if(!d.screenVisibility) d.screenVisibility = {};
      d.screenVisibility[screenId] = turnOn;
    });
    screens[screenId].visible = turnOn && split.parts.some(function(part) { return part.canvasId === currentCanvasId; });
    // Each canvas feeds its own processor, so the screen's data lines move with it
    invalidateDataPortPlan();
    calculate();
    renderRasterScreenTable();
    showCanvasView();
    return;
  }

  // Update current canvas's visibility tracking
  if(typeof currentCanvasId !== 'undefined' && currentCanvasId && typeof canvases !== 'undefined' && canvases[currentCanvasId]) {
    if(!screens[screenId].visible) {
      // Turning ON puts it on this canvas only (exclusive assignment), and on this canvas's processor
      moveScreenToCanvas(screenId, currentCanvasId);
    } else {
      screens[screenId].visible = false;
      if(!canvases[currentCanvasId].data.screenVisibility) {
        canvases[currentCanvasId].data.screenVisibility = {};
      }
      canvases[currentCanvasId].data.screenVisibility[screenId] = false;
    }
  } else {
    screens[screenId].visible = !screens[screenId].visible;
  }

  // Each canvas feeds its own processor, so the screen's data lines move with it
  invalidateDataPortPlan();
  calculate();
  renderRasterScreenTable();
  showCanvasView();
}

// ==================== ADD SCREEN ====================

function addRasterScreen() {
  // Reuse existing addNewScreen if available, otherwise create manually
  if(typeof addNewScreen === 'function') {
    addNewScreen();
    renderRasterScreenTable();
    showCanvasView();
    return;
  }

  // Fallback: create screen manually (matching multi-screen.js pattern)
  screenIdCounter++;
  var newScreenId = 'screen_' + screenIdCounter;
  var screenNumber = Object.keys(screens).length + 1;

  var color, color2;
  if(typeof screenColors !== 'undefined' && screenNumber <= screenColors.length) {
    color = screenColors[screenNumber - 1];
    color2 = screenColors2[screenNumber - 1];
  } else if(typeof generateCustomScreenColor === 'function') {
    color = generateCustomScreenColor(screenNumber);
    color2 = typeof darkenColor === 'function' ? darkenColor(color, 30) : color;
  } else {
    color = '#808080';
    color2 = '#606060';
  }

  screens[newScreenId] = {
    id: newScreenId,
    name: 'Screen ' + screenNumber,
    color: color,
    color2: color2,
    visible: true,
    data: typeof getDefaultScreenData === 'function' ? getDefaultScreenData() : {}
  };

  if(typeof renderScreenTabs === 'function') renderScreenTabs();
  renderRasterScreenTable();
  showCanvasView();
}

// ==================== DUPLICATE / DELETE FROM RASTER TABLE ====================

function duplicateRasterScreen(screenId) {
  if(!screens[screenId]) return;

  // Save current screen data before cloning
  if(typeof saveCurrentScreenData === 'function') saveCurrentScreenData();

  var sourceScreen = screens[screenId];

  screenIdCounter++;
  var newScreenId = 'screen_' + screenIdCounter;

  var _baseName = sourceScreen.name.replace(/ \(\d+\)$/, '');
  var _existingNames = Object.values(screens).map(function(s) { return s.name; });
  var _dupNum = 2;
  while (_existingNames.includes(_baseName + ' (' + _dupNum + ')')) _dupNum++;
  var newScreen = {
    id: newScreenId,
    name: _baseName + ' (' + _dupNum + ')',
    color: sourceScreen.color,
    color2: sourceScreen.color2,
    visible: true,
    data: JSON.parse(JSON.stringify(sourceScreen.data))
  };

  // A split belongs to its screen's own canvases; the copy gets its own when it is drawn
  delete newScreen.data.split;

  screens[newScreenId] = newScreen;

  // Add new screen to all canvases' visibility tracking
  if(typeof canvases !== 'undefined') {
    Object.keys(canvases).forEach(function(canvasId) {
      if(!canvases[canvasId].data.screenVisibility) {
        canvases[canvasId].data.screenVisibility = {};
      }
      canvases[canvasId].data.screenVisibility[newScreenId] = (canvasId === currentCanvasId);
    });
  }

  if(typeof renderScreenTabs === 'function') renderScreenTabs();
  renderRasterScreenTable();

  // Switch to the new screen
  if(typeof switchToScreen === 'function') switchToScreen(newScreenId);
}

function deleteRasterScreen(screenId) {
  if(Object.keys(screens).length === 1) {
    showAlert('Cannot delete the last screen');
    return;
  }

  if(typeof deleteScreen === 'function') {
    deleteScreen(screenId);
  }

  renderRasterScreenTable();
}

var _rasterColorTimer = null;
var _rasterColorRaf = null;
function updateRasterScreenColor(screenId, field, value) {
  if(!screens[screenId]) return;
  screens[screenId][field] = value;

  // Throttle canvas redraw to animation frame rate
  if(!_rasterColorRaf) {
    _rasterColorRaf = requestAnimationFrame(function() {
      _rasterColorRaf = null;
      if(typeof showCanvasView === 'function') showCanvasView();
    });
  }

  // Debounce heavier re-renders until user stops dragging
  clearTimeout(_rasterColorTimer);
  _rasterColorTimer = setTimeout(function() {
    if(typeof renderScreenTabs === 'function') renderScreenTabs();
    if(typeof generateLayout === 'function') {
      generateLayout('standard');
      generateLayout('power');
      generateLayout('data');
    }
    if(typeof generateStructureLayout === 'function') generateStructureLayout();
  }, 300);
}

// ==================== SIMPLIFIED CUSTOM PANEL MODAL ====================

function openRasterCustomPanelModal(returnScreenId) {
  var modal = document.getElementById('rasterCustomPanelModal');
  if(!modal) return;

  // Store which screen triggered this
  modal.dataset.returnScreenId = returnScreenId || '';

  // Clear fields
  document.getElementById('rasterCpBrand').value = '';
  document.getElementById('rasterCpModel').value = '';
  document.getElementById('rasterCpResX').value = '';
  document.getElementById('rasterCpResY').value = '';
  document.getElementById('rasterCpHasHalf').checked = false;
  document.getElementById('rasterCpHalfResX').value = '';
  document.getElementById('rasterCpHalfResY').value = '';
  setRasterCustomPanelHalf(false);

  modal.classList.add('active');
  document.body.style.overflow = 'hidden';
}

// Half panel pixels start at half the full panel's; anything already typed is kept.
function setRasterCustomPanelHalf(hasHalf) {
  document.getElementById('rasterCpHalfField').style.display = hasHalf ? '' : 'none';
  if(!hasHalf) return;
  var halfXEl = document.getElementById('rasterCpHalfResX');
  var resX = parseInt(document.getElementById('rasterCpResX').value);
  if(halfXEl.value === '' && resX) halfXEl.value = resX;
  var halfEl = document.getElementById('rasterCpHalfResY');
  var resY = parseInt(document.getElementById('rasterCpResY').value);
  if(halfEl.value === '' && resY) halfEl.value = Math.round(resY / 2);
}

function closeRasterCustomPanelModal() {
  var modal = document.getElementById('rasterCustomPanelModal');
  if(modal) {
    modal.classList.remove('active');
    document.body.style.overflow = '';
  }
}

async function saveRasterCustomPanel() {
  var brand = (document.getElementById('rasterCpBrand').value || '').trim();
  var name = (document.getElementById('rasterCpModel').value || '').trim();
  var resX = parseInt(document.getElementById('rasterCpResX').value);
  var resY = parseInt(document.getElementById('rasterCpResY').value);

  if(!brand || !name) {
    await showAlert('Please enter brand and model name.');
    return;
  }
  if(!resX || !resY || resX <= 0 || resY <= 0) {
    await showAlert('Please enter valid pixel dimensions.');
    return;
  }
  var hasHalf = document.getElementById('rasterCpHasHalf').checked;
  var halfResX = parseInt(document.getElementById('rasterCpHalfResX').value);
  var halfResY = parseInt(document.getElementById('rasterCpHalfResY').value);
  if(hasHalf && (!halfResX || halfResX <= 0 || !halfResY || halfResY <= 0)) {
    await showAlert('Please enter the half panel pixels wide and high.');
    return;
  }
  if(hasHalf && halfResX !== resX &&
     !(await showConfirm('The half panel is ' + halfResX + ' px wide but the full panel is ' + resX + ' px. A half panel is normally the same width as the full panel. Save anyway?', 'Check Half Panel Width'))) {
    return;
  }

  var key = 'CUSTOM_' + brand.replace(/\s+/g, '_') + '_' + name.replace(/\s+/g, '_');

  // Check for duplicate
  if(customPanels[key]) {
    await showAlert('A custom panel with this brand and name already exists.');
    return;
  }

  // Create minimal panel spec with raster_created flag
  customPanels[key] = {
    brand: brand,
    name: name,
    res_x: resX,
    res_y: resY,
    pixel_pitch_mm: null,
    width_m: null,
    height_m: null,
    depth_mm: null,
    weight_kg: null,
    power_max_w: null,
    power_avg_w: null,
    brightness_nits: null,
    max_hanging: null,
    max_stacking: null,
    max_panels_per_circuit: null,
    max_panels_per_data: null,
    bumper_1w_lbs: null,
    bumper_2w_lbs: null,
    jumpers_builtin: false,
    data_jumper_ft: null,
    power_jumper_ft: null,
    data_cross_jumper_ft: null,
    uses_bumpers: true,
    is_floor_panel: false,
    raster_created: true,
    custom: true,
    // Raster panels carry pixels only; sizes, power and weight are added later in Complex
    half_spec: hasHalf ? { height_m: null, res_x: halfResX, res_y: halfResY, weight_kg: null, power_max_w: null, power_avg_w: null } : null
  };

  // Save to localStorage
  if(typeof saveCustomPanels === 'function') {
    saveCustomPanels();
  } else {
    localStorage.setItem('ledcalc_custom_panels', JSON.stringify(customPanels));
  }

  // Update main panel dropdown
  if(typeof updatePanelDropdowns === 'function') {
    updatePanelDropdowns();
  }

  // Assign to the screen that triggered the modal
  var modal = document.getElementById('rasterCustomPanelModal');
  var returnScreenId = modal ? modal.dataset.returnScreenId : '';
  if(returnScreenId && screens[returnScreenId]) {
    // Route through the normal panel-change path so the wall size is re-derived for the
    // new panel and the old panel's layout edits are dropped
    updateRasterScreenPanel(returnScreenId, key);
  }

  closeRasterCustomPanelModal();
  renderRasterScreenTable();
  showCanvasView();
}

// ==================== RASTER TOOLBAR SYNC ====================
// The raster inline toolbar has its own elements that mirror the
// original canvas options section-box. Values sync bidirectionally
// so all existing canvas JS functions work unchanged.

function syncToolbarFromCanvasOptions() {
  var tb = {
    filename: document.getElementById('rasterToolbarFilename'),
    canvasSize: document.getElementById('rasterToolbarCanvasSize'),
    x: document.getElementById('rasterToolbarX'),
    y: document.getElementById('rasterToolbarY'),
    fine: document.getElementById('rasterToolbarFine'),
    snap: document.getElementById('rasterToolbarSnap'),
    format: document.getElementById('rasterToolbarFormat')
  };
  var co = {
    filename: document.getElementById('canvasExportFilename'),
    canvasSize: document.getElementById('canvasSize'),
    x: document.getElementById('canvasX'),
    y: document.getElementById('canvasY'),
    fine: document.getElementById('arrowKeyIncrement'),
    snap: document.getElementById('snapModeBtn'),
    format: document.getElementById('canvasExportFormat')
  };
  if(tb.filename && co.filename) {
    tb.filename.value = co.filename.value;
    tb.filename.placeholder = co.filename.placeholder || 'LED_Wall_Canvas_4K_UHD_3840x2160';
  }
  if(tb.canvasSize && co.canvasSize) {
    tb.canvasSize.value = co.canvasSize.value;
    // Show/hide custom W/H and sync values
    var isCustom = co.canvasSize.value === 'custom';
    toggleRasterCustomCanvasInputs(isCustom);
    if(isCustom) {
      var coW = document.getElementById('customCanvasWidth');
      var coH = document.getElementById('customCanvasHeight');
      var tbW = document.getElementById('rasterToolbarCustomW');
      var tbH = document.getElementById('rasterToolbarCustomH');
      if(tbW && coW) tbW.value = coW.value;
      if(tbH && coH) tbH.value = coH.value;
      if(tbW && coW) tbW.classList.toggle('canvas-size-prefilled', coW.classList.contains('canvas-size-prefilled'));
      if(tbH && coH) tbH.classList.toggle('canvas-size-prefilled', coH.classList.contains('canvas-size-prefilled'));
    }
    syncSizePresetButtons('rasterToolbarCanvasSize');
  }
  if(tb.x && co.x) tb.x.value = co.x.value;
  if(tb.y && co.y) tb.y.value = co.y.value;
  if(tb.fine && co.fine) tb.fine.value = co.fine.value;
  if(tb.format && co.format) tb.format.value = co.format.value;
  // Sync snap button active state
  if(tb.snap) {
    if(typeof snapModeEnabled !== 'undefined' && snapModeEnabled) {
      tb.snap.classList.add('active');
    } else {
      tb.snap.classList.remove('active');
    }
  }
}

function syncCanvasOptionsFromToolbar() {
  var tb = {
    filename: document.getElementById('rasterToolbarFilename'),
    canvasSize: document.getElementById('rasterToolbarCanvasSize'),
    x: document.getElementById('rasterToolbarX'),
    y: document.getElementById('rasterToolbarY'),
    fine: document.getElementById('rasterToolbarFine'),
    format: document.getElementById('rasterToolbarFormat')
  };
  var co = {
    filename: document.getElementById('canvasExportFilename'),
    canvasSize: document.getElementById('canvasSize'),
    x: document.getElementById('canvasX'),
    y: document.getElementById('canvasY'),
    fine: document.getElementById('arrowKeyIncrement'),
    format: document.getElementById('canvasExportFormat')
  };
  if(co.filename && tb.filename) co.filename.value = tb.filename.value;
  if(co.canvasSize && tb.canvasSize) {
    co.canvasSize.value = tb.canvasSize.value;
    if(tb.canvasSize.value === 'custom') {
      var tbW = document.getElementById('rasterToolbarCustomW');
      var tbH = document.getElementById('rasterToolbarCustomH');
      var coW = document.getElementById('customCanvasWidth');
      var coH = document.getElementById('customCanvasHeight');
      if(coW && tbW) coW.value = tbW.value;
      if(coH && tbH) coH.value = tbH.value;
    }
    syncSizePresetButtons('canvasSize');
  }
  if(co.x && tb.x) co.x.value = tb.x.value;
  if(co.y && tb.y) co.y.value = tb.y.value;
  if(co.fine && tb.fine) co.fine.value = tb.fine.value;
  if(co.format && tb.format) co.format.value = tb.format.value;
}

function initRasterToolbarListeners() {
  var tbFilename = document.getElementById('rasterToolbarFilename');
  var tbCanvasSize = document.getElementById('rasterToolbarCanvasSize');
  var tbX = document.getElementById('rasterToolbarX');
  var tbY = document.getElementById('rasterToolbarY');
  var tbFine = document.getElementById('rasterToolbarFine');
  var tbFormat = document.getElementById('rasterToolbarFormat');

  if(tbFilename) {
    tbFilename.addEventListener('input', function() {
      var co = document.getElementById('canvasExportFilename');
      if(co) co.value = this.value;
    });
  }
  if(tbCanvasSize) {
    tbCanvasSize.addEventListener('change', function() {
      var co = document.getElementById('canvasSize');
      if(co) {
        co.value = this.value;
        co.dispatchEvent(new Event('change'));
      }
      toggleRasterCustomCanvasInputs(this.value === 'custom');
      syncSizePresetButtons('rasterToolbarCanvasSize');
    });
  }
  // Custom canvas W/H inputs
  var tbCustomW = document.getElementById('rasterToolbarCustomW');
  var tbCustomH = document.getElementById('rasterToolbarCustomH');
  if(tbCustomW) {
    tbCustomW.addEventListener('change', function() {
      var co = document.getElementById('customCanvasWidth');
      if(co) {
        co.value = this.value;
        co.dispatchEvent(new Event('change'));
      }
    });
  }
  if(tbCustomH) {
    tbCustomH.addEventListener('change', function() {
      var co = document.getElementById('customCanvasHeight');
      if(co) {
        co.value = this.value;
        co.dispatchEvent(new Event('change'));
      }
    });
  }
  if(tbX) {
    tbX.addEventListener('input', function() {
      var co = document.getElementById('canvasX');
      if(co) {
        co.value = this.value;
        co.dispatchEvent(new Event('input'));
      }
    });
  }
  if(tbY) {
    tbY.addEventListener('input', function() {
      var co = document.getElementById('canvasY');
      if(co) {
        co.value = this.value;
        co.dispatchEvent(new Event('input'));
      }
    });
  }
  if(tbFine) {
    tbFine.addEventListener('input', function() {
      var co = document.getElementById('arrowKeyIncrement');
      if(co) co.value = this.value;
    });
  }
  if(tbFormat) {
    tbFormat.addEventListener('change', function() {
      var co = document.getElementById('canvasExportFormat');
      if(co) co.value = this.value;
    });
  }
}

function toggleRasterCustomCanvasInputs(show) {
  var wGroup = document.getElementById('rasterCustomW');
  var hGroup = document.getElementById('rasterCustomH');
  if(wGroup) wGroup.style.display = show ? '' : 'none';
  if(hGroup) hGroup.style.display = show ? '' : 'none';
  var toolbar = document.querySelector('.canvas-toolbar');
  if(toolbar) toolbar.classList.toggle('toolbar-custom-active', !!show);
}

// Also sync toolbar X/Y when canvas drags update the original inputs
function syncRasterToolbarPosition() {
  var coX = document.getElementById('canvasX');
  var coY = document.getElementById('canvasY');
  var tbX = document.getElementById('rasterToolbarX');
  var tbY = document.getElementById('rasterToolbarY');
  if(tbX && coX) tbX.value = coX.value;
  if(tbY && coY) tbY.value = coY.value;
}

let rasterToolbarInitialized = false;

// ==================== RASTER SAVE/LOAD ====================
// Save and load .blinkrast files (independent of .blinkled config files).
// Format: JSON with type:"raster", containing only raster-relevant data.

async function saveRasterFile() {
  var filenameInput = document.getElementById('rasterToolbarFilename');
  var baseName = (filenameInput ? filenameInput.value.trim() : '') || 'LED_Raster';
  // Clean invalid filename characters
  baseName = baseName.replace(/[<>:"/\\|?*]/g, '_');

  // Save current canvas data so canvases{} is up to date
  if(typeof saveCurrentCanvasData === 'function') saveCurrentCanvasData();

  // Collect canvas settings from current state
  var canvasSizeEl = document.getElementById('canvasSize');
  var canvasSettings = {
    canvasSize: canvasSizeEl ? canvasSizeEl.value : '4K_UHD',
    customCanvasWidth: parseInt(document.getElementById('customCanvasWidth')?.value) || null,
    customCanvasHeight: parseInt(document.getElementById('customCanvasHeight')?.value) || null,
    snapMode: typeof snapModeEnabled !== 'undefined' ? snapModeEnabled : true,
    arrowKeyIncrement: parseInt(document.getElementById('arrowKeyIncrement')?.value) || 10
  };

  // Build screens data (raster-relevant fields only)
  var screensData = {};
  var referencedCustomPanels = {};
  Object.keys(screens).forEach(function(screenId) {
    var screen = screens[screenId];
    var data = screen.data || {};

    // Track custom panel references for embedding
    var panelType = data.panelType || 'BP2_V2';
    if(typeof customPanels !== 'undefined' && customPanels[panelType]) {
      referencedCustomPanels[panelType] = customPanels[panelType];
    }

    // Convert deletedPanels Set to Array
    var deletedArr = [];
    if(data.deletedPanels instanceof Set) {
      deletedArr = Array.from(data.deletedPanels);
    } else if(Array.isArray(data.deletedPanels)) {
      deletedArr = data.deletedPanels;
    }

    screensData[screenId] = {
      name: screen.name || 'Screen',
      color: screen.color || '#808080',
      color2: screen.color2 || '#606060',
      visible: screen.visible !== false,
      showName: screen.showName !== false,
      showCoordinates: screen.showCoordinates !== false,
      showPixelDimensions: screen.showPixelDimensions !== false,
      showCrosshair: screen.showCrosshair !== false,
      data: {
        panelType: panelType,
        panelsWide: data.panelsWide || 0,
        panelsHigh: data.panelsHigh || 0,
        canvasX: data.canvasX || 0,
        canvasY: data.canvasY || 0,
        addCB5HalfRow: data.addCB5HalfRow || false,
        cb5HalfRowPosition: data.cb5HalfRowPosition || 'below',
        cb5HalfRowsAbove: data.cb5HalfRowsAbove || 1,
        cb5HalfRowsBelow: data.cb5HalfRowsBelow || 1,
        deletedPanels: deletedArr
      }
    };
  });

  // Build canvases data
  var canvasesData = {};
  if(typeof canvases !== 'undefined') {
    Object.keys(canvases).forEach(function(canvasId) {
      var c = canvases[canvasId];
      canvasesData[canvasId] = {
        id: c.id,
        name: c.name,
        data: {
          canvasSize: c.data.canvasSize || '4K_UHD',
          customCanvasWidth: c.data.customCanvasWidth || 3840,
          customCanvasHeight: c.data.customCanvasHeight || 2160,
          splitMade: c.data.splitMade === true,
          screenVisibility: c.data.screenVisibility || {},
          titleBlock: (typeof tbCloneState === 'function') ? tbCloneState(c.data.titleBlock) : undefined
        }
      };
    });
  }

  var config = {
    type: 'raster',
    version: '1.0',
    timestamp: new Date().toISOString(),
    name: baseName,
    canvasSettings: canvasSettings,
    screens: screensData,
    screenIdCounter: typeof screenIdCounter !== 'undefined' ? screenIdCounter : Object.keys(screens).length,
    canvases: canvasesData,
    currentCanvasId: typeof currentCanvasId !== 'undefined' ? currentCanvasId : null,
    canvasIdCounter: typeof canvasIdCounter !== 'undefined' ? canvasIdCounter : 1,
    customPanels: referencedCustomPanels
  };

  var json = JSON.stringify(config, null, 2);
  var fileName = baseName + '.blinkrast';
  var blob = new Blob([json], { type: 'application/json' });

  var saved = await saveBlobToDevice(blob, fileName, {
    mimeType: 'application/json',
    description: 'Raster Layout Files',
    accept: { 'application/json': ['.blinkrast', '.raster'] }
  });
  if(saved === true) await showAlert('Raster layout "' + baseName + '" saved successfully!');
}

function loadRasterFile(event) {
  var file = event.target.files[0];
  if(!file) return;

  if(file.size > 10 * 1024 * 1024) {
    showAlert('Raster file is too large (max 10MB).');
    event.target.value = '';
    return;
  }

  var reader = new FileReader();
  reader.onload = function(e) {
    try {
      var config = JSON.parse(e.target.result);
      applyRasterFile(config);
    } catch(err) {
      showAlert('Error loading raster file: ' + err.message);
      console.error('Raster load error:', err);
    }
    event.target.value = '';
  };
  reader.readAsText(file);
}

function applyRasterFile(config) {
  // Validate file type
  if(!config || config.type !== 'raster' || !config.version) {
    throw new Error('Not a valid .blinkrast file');
  }
  if(typeof config.screens !== 'object' || config.screens === null || Array.isArray(config.screens)) {
    throw new Error('Invalid screens data in raster file');
  }

  // --- Restore custom panels first (so panel types exist when screens reference them) ---
  if(config.customPanels && typeof config.customPanels === 'object' && !Array.isArray(config.customPanels)) {
    Object.keys(config.customPanels).forEach(function(key) {
      if(!isSafeKey(key)) return;
      // Only add if not already present
      if(typeof customPanels !== 'undefined' && !customPanels[key]) {
        customPanels[key] = config.customPanels[key];
      }
    });
    // Persist to localStorage
    if(typeof saveCustomPanels === 'function') {
      saveCustomPanels();
    } else if(typeof customPanels !== 'undefined') {
      localStorage.setItem('ledcalc_custom_panels', JSON.stringify(customPanels));
    }
    // Update panel dropdowns
    if(typeof updatePanelDropdowns === 'function') updatePanelDropdowns();
  }

  // --- Restore screens ---
  var safeScreenIds = Object.keys(config.screens).filter(function(id) {
    return /^screen_\d+$/.test(id);
  });

  if(safeScreenIds.length === 0) {
    throw new Error('No valid screens found in raster file');
  }

  screens = {};
  safeScreenIds.forEach(function(screenId) {
    var saved = config.screens[screenId];
    if(!saved || typeof saved !== 'object') return;

    var screenName = (typeof saved.name === 'string') ? saved.name.substring(0, 50) : 'Screen';
    var screenColor = isValidHexColor(saved.color) ? saved.color : '#808080';
    var screenColor2 = isValidHexColor(saved.color2) ? saved.color2 : '#606060';

    // Restore deletedPanels as Set
    var deletedPanelsSet = new Set();
    if(saved.data && Array.isArray(saved.data.deletedPanels)) {
      deletedPanelsSet = new Set(saved.data.deletedPanels);
    }

    var data = (saved.data && typeof saved.data === 'object') ? saved.data : {};

    screens[screenId] = {
      id: screenId,
      name: screenName,
      color: screenColor,
      color2: screenColor2,
      visible: saved.visible !== false,
      showName: saved.showName !== false,
      showCoordinates: saved.showCoordinates !== false,
      showPixelDimensions: saved.showPixelDimensions !== false,
      showCrosshair: saved.showCrosshair !== false,
      data: {
        panelType: data.panelType || 'BP2_V2',
        panelsWide: parseInt(data.panelsWide) || 0,
        panelsHigh: parseInt(data.panelsHigh) || 0,
        canvasX: parseInt(data.canvasX) || 0,
        canvasY: parseInt(data.canvasY) || 0,
        addCB5HalfRow: data.addCB5HalfRow || false,
        cb5HalfRowPosition: (data.cb5HalfRowPosition === 'above' || data.cb5HalfRowPosition === 'both') ? data.cb5HalfRowPosition : 'below',
        cb5HalfRowsAbove: Math.max(1, parseInt(data.cb5HalfRowsAbove) || 1),
        cb5HalfRowsBelow: Math.max(1, parseInt(data.cb5HalfRowsBelow) || 1),
        deletedPanels: deletedPanelsSet
      },
      calculatedData: {}
    };
  });

  // Restore counters
  screenIdCounter = (typeof config.screenIdCounter === 'number' && config.screenIdCounter > 0)
    ? config.screenIdCounter : Object.keys(screens).length;
  currentScreenId = safeScreenIds[0];
  // .blinkrast carries no tab order, and screen ids are reused across projects, so a
  // leftover screenOrder would silently reorder the screens just loaded.
  screenOrder = [];

  // --- Restore canvas settings ---
  if(config.canvasSettings && typeof config.canvasSettings === 'object') {
    var cs = config.canvasSettings;
    var canvasSizeEl = document.getElementById('canvasSize');
    if(canvasSizeEl && cs.canvasSize) canvasSizeEl.value = cs.canvasSize;
    var cwEl = document.getElementById('customCanvasWidth');
    var chEl = document.getElementById('customCanvasHeight');
    if(cwEl && cs.customCanvasWidth) cwEl.value = cs.customCanvasWidth;
    if(chEl && cs.customCanvasHeight) chEl.value = cs.customCanvasHeight;
    if(typeof snapModeEnabled !== 'undefined') {
      snapModeEnabled = cs.snapMode !== false;
    }
    var fineEl = document.getElementById('arrowKeyIncrement');
    if(fineEl && cs.arrowKeyIncrement) fineEl.value = cs.arrowKeyIncrement;
  }

  // --- Restore canvases (tabs) ---
  if(config.canvases && typeof config.canvases === 'object' && !Array.isArray(config.canvases)) {
    var safeCanvasIds = Object.keys(config.canvases).filter(function(id) {
      return /^canvas_\d+$/.test(id);
    });
    if(safeCanvasIds.length > 0) {
      canvases = {};
      safeCanvasIds.forEach(function(cid) {
        var saved = config.canvases[cid];
        if(!saved || typeof saved !== 'object') return;
        canvases[cid] = {
          id: cid,
          name: (typeof saved.name === 'string') ? saved.name.substring(0, 50) : 'Canvas',
          data: {
            canvasSize: (saved.data && saved.data.canvasSize) || '4K_UHD',
            customCanvasWidth: (saved.data && parseInt(saved.data.customCanvasWidth)) || 3840,
            customCanvasHeight: (saved.data && parseInt(saved.data.customCanvasHeight)) || 2160,
            splitMade: !!(saved.data && saved.data.splitMade === true),
            screenVisibility: (saved.data && typeof saved.data.screenVisibility === 'object') ? saved.data.screenVisibility : {},
            titleBlock: (typeof tbSanitizeState === 'function') ? tbSanitizeState(saved.data && saved.data.titleBlock) : undefined
          }
        };
      });
      currentCanvasId = (typeof config.currentCanvasId === 'string' && canvases[config.currentCanvasId])
        ? config.currentCanvasId : safeCanvasIds[0];
      canvasIdCounter = (typeof config.canvasIdCounter === 'number' && config.canvasIdCounter > 0)
        ? config.canvasIdCounter : safeCanvasIds.length;
      canvasOrder = [];
    }
  }

  // --- Restore filename ---
  if(typeof config.name === 'string') {
    var tbFilename = document.getElementById('rasterToolbarFilename');
    var coFilename = document.getElementById('canvasExportFilename');
    if(tbFilename) tbFilename.value = config.name;
    if(coFilename) coFilename.value = config.name;
  }

  // --- Refresh UI ---
  if(typeof renderScreenTabs === 'function') renderScreenTabs();
  if(typeof renderCanvasTabs === 'function') renderCanvasTabs();
  if(typeof loadCanvasData === 'function' && currentCanvasId) loadCanvasData(currentCanvasId);

  // Re-apply screen data from config as a safety net — cascading side effects
  // from loadCanvasData() (e.g. event handlers) can overwrite screen dimensions
  // with stale DOM form values. Per-canvas visibility from loadCanvasData() is
  // correct and should NOT be overridden here.
  safeScreenIds.forEach(function(screenId) {
    var saved = config.screens[screenId];
    if(!saved || !screens[screenId]) return;
    var sdata = (saved.data && typeof saved.data === 'object') ? saved.data : {};
    screens[screenId].data.panelType = sdata.panelType || 'BP2_V2';
    screens[screenId].data.panelsWide = parseInt(sdata.panelsWide) || 0;
    screens[screenId].data.panelsHigh = parseInt(sdata.panelsHigh) || 0;
    screens[screenId].data.canvasX = parseInt(sdata.canvasX) || 0;
    screens[screenId].data.canvasY = parseInt(sdata.canvasY) || 0;
  });

  renderRasterScreenTable();
  syncToolbarFromCanvasOptions();
  if(typeof showCanvasView === 'function') showCanvasView();

  showAlert('Raster layout "' + (config.name || 'Untitled') + '" loaded successfully! (' + Object.keys(screens).length + ' screens)');
}
