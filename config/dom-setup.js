// ==================== DOM SETUP & EVENT LISTENERS ====================
// Wires up all input event listeners, panel type change handlers,
// cabling inputs, PDF/export buttons, and initialization calls.
// Depends on globals and functions from all other modules.

// ==================== NUMBER FIELDS APPLY ON COMMIT ====================
// Typing in a number field doesn't apply each keystroke: a half-typed value ("3" on the way
// to "30", or an empty box) would redraw the canvas and layouts at that size and make the
// app jump. Typed input waits for the commit (Enter / Done / leaving the field), which then
// replays one input event so every existing handler runs once with the finished value.
// Input events the app dispatches itself (the up/down arrow buttons) pass straight through.
function isTypedNumberEvent(e) {
  return e.isTrusted && e.target instanceof HTMLInputElement && e.target.type === 'number';
}
document.addEventListener('input', function(e) {
  if(isTypedNumberEvent(e)) e.stopPropagation();
}, true);
document.addEventListener('change', function(e) {
  if(isTypedNumberEvent(e)) e.target.dispatchEvent(new Event('input', { bubbles: true }));
}, true);

// ==================== CANVAS SIZE PRESET BUTTONS ====================
// The canvas-size dropdowns (#canvasSize, #rasterToolbarCanvasSize,
// #tpProcessorCanvasSize) are hidden and driven by UHD/DCI/HD/Custom
// buttons. The <select> remains the source of truth so all existing
// value-reading logic and the raster<->canvas sync work unchanged.
function setCanvasSizePreset(targetId, value) {
  var sel = document.getElementById(targetId);
  if(!sel) return;
  if(sel.value !== value) {
    // Custom starts at the size of the screens on the canvas, so nothing on it is cut off —
    // greyed out until typed over, so it reads as a suggestion to replace. With no screens
    // the fields start empty and follow the first screen added (see refreshSuggestedCustomSize)
    if(value === 'custom' && (targetId === 'canvasSize' || targetId === 'rasterToolbarCanvasSize')) {
      var fit = canvasScreensSize(currentCanvasId);
      ['customCanvasWidth', 'rasterToolbarCustomW'].forEach(function(id) { var el = document.getElementById(id); if(el) { el.value = fit ? fit.width : ''; el.classList.toggle('canvas-size-prefilled', !!fit); } });
      ['customCanvasHeight', 'rasterToolbarCustomH'].forEach(function(id) { var el = document.getElementById(id); if(el) { el.value = fit ? fit.height : ''; el.classList.toggle('canvas-size-prefilled', !!fit); } });
    }
    sel.value = value;
    sel.dispatchEvent(new Event('change'));
  }
  syncSizePresetButtons(targetId);
}

function syncSizePresetButtons(targetId) {
  var group = document.querySelector('.size-preset-group[data-target="' + targetId + '"]');
  var sel = document.getElementById(targetId);
  if(!group || !sel) return;
  // Outside Raster mode, presets bigger than the selected processor's input are hidden
  // (the active one stays shown so the current size is never invisible)
  var presetDims = { 'HD': [1920, 1080], '4K_UHD': [3840, 2160], '4K_DCI': [4096, 2160], '8K_UHD': [7680, 4320], '8K_DCI': [8192, 4320] };
  var topology = null;
  if((targetId === 'canvasSize' || targetId === 'rasterToolbarCanvasSize') && currentAppMode !== 'raster' && screens[currentScreenId]) {
    var data = liveScreenData(currentScreenId);
    topology = resolveProcessorTopology(data.processor || 'Brompton_SX40', data.mx40ConnectionMode || 'direct');
  }
  group.querySelectorAll('[data-size]').forEach(function(b) {
    b.classList.toggle('active', b.dataset.size === sel.value);
    var dims = presetDims[b.dataset.size];
    var tooLarge = !!(topology && dims && b.dataset.size !== sel.value &&
      ((topology.maxInputWidth > 0 && dims[0] > topology.maxInputWidth) ||
       (topology.maxInputHeight > 0 && dims[1] > topology.maxInputHeight)));
    b.style.display = tooLarge ? 'none' : '';
  });
}

document.addEventListener('DOMContentLoaded', function() {
  console.log('DOMContentLoaded fired - v55.7 Multi-Screen');

  // Global click handler to dismiss context menus
  document.addEventListener('click', function(e) {
    if(contextMenuVisible && !e.target.closest('#bumperContextMenu')) {
      hideContextMenu();
    }
  });

  try {
    const btnPDF = document.getElementById('btnExportPDF');
    const btnExp = document.getElementById('btnExportCanvas');

    // Auto-calculate on any input change
    const autoCalculateInputs = [
      'addCB5HalfRow',
      'panelsWide', 'panelsHigh', 'wallWidth', 'wallHeight',
      'processor', 'frameRate', 'bitDepth', 'maxPanelsPerData', 'dataStartDir',
      'voltage', 'breaker', 'phase', 'powerType', 'maxPanelsPerCircuit',
      'installationType', 'use4WayBumpers', 'bumperDistribution',
      'plate2wayWeight', 'plate4wayWeight'
    ];

    // Add change listeners to all inputs
    autoCalculateInputs.forEach(id => {
      const element = document.getElementById(id);
      if(element) {
        element.addEventListener('change', () => {
          // A new processor may need a different canvas size (SQ200 = 8K); set it before
          // calculating so the screen isn't measured against the old canvas
          if(id === 'processor' && typeof matchCanvasToProcessor === 'function') matchCanvasToProcessor(currentScreenId);
          calculate();
        });
        // Also listen for input events on number fields for real-time updates
        if(element.type === 'number') {
          element.addEventListener('input', () => {
            calculate();
          });
        }
      }
    });

    // Listen for connection method radio changes
    const connectionRadios = document.querySelectorAll('input[name="connectionMethod"]');
    connectionRadios.forEach(radio => {
      radio.addEventListener('change', () => {
        calculate();
      });
    });

    // Listen for power-related field changes to update circuit limit placeholder
    const powerRelatedFields = ['voltage', 'breaker', 'powerType'];
    powerRelatedFields.forEach(id => {
      const element = document.getElementById(id);
      if(element) {
        element.addEventListener('change', () => {
          updateSuggestedCircuitLimit();
        });
        // Also listen for input events on number fields for real-time updates
        if(element.type === 'number') {
          element.addEventListener('input', () => {
            updateSuggestedCircuitLimit();
          });
        }
      }
    });

    // Listen for data-related field changes to update data limit placeholder
    const dataRelatedFields = ['frameRate', 'bitDepth', 'processor'];
    dataRelatedFields.forEach(id => {
      const element = document.getElementById(id);
      if(element) {
        element.addEventListener('change', () => {
          updateSuggestedDataLimit();
        });
        // Also listen for input events on number fields for real-time updates
        if(element.type === 'number') {
          element.addEventListener('input', () => {
            updateSuggestedDataLimit();
          });
        }
      }
    });

    if(btnPDF) btnPDF.addEventListener('click', function(e) {
      e.preventDefault();
      const isMobileDevice = (('ontouchstart' in window) || (navigator.maxTouchPoints > 0)) &&
        (window.innerWidth <= 1024 || /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent));

      // Always open the print preview (it adapts to simple vs complex mode).
      // Mobile has no preview UI, so it exports directly: the simple PDF in
      // simple mode, the complex PDF otherwise.
      const isSimpleMode = (typeof currentAppMode !== 'undefined' && currentAppMode === 'simple');
      if(isMobileDevice) {
        if(isSimpleMode) {
          exportPDF();
        } else {
          exportComplexMobileDirect();
        }
      } else {
        openPrintPreview();
      }
    });

    if(btnExp) btnExp.addEventListener('click', function(e) {
      e.preventDefault();
      exportCanvas();
    });

    setupLive();

    const canvasSizeSelect = document.getElementById('canvasSize');
    if(canvasSizeSelect) {
      canvasSizeSelect.addEventListener('change', function() {
        const customInputs = document.getElementById('customCanvasInputs');
        if(this.value === 'custom') {
          customInputs.style.display = 'flex';
        } else {
          customInputs.style.display = 'none';
        }
        // Save and propagate canvas size to all screens (system-wide setting)
        saveCurrentScreenData();
        const allScreenIds = Object.keys(screens);
        const canvasVal = this.value;
        const customW = document.getElementById('customCanvasWidth').value;
        const customH = document.getElementById('customCanvasHeight').value;
        allScreenIds.forEach(sid => {
          if(screens[sid] && screens[sid].data) {
            screens[sid].data.canvasSize = canvasVal;
            screens[sid].data.customCanvasWidth = customW;
            screens[sid].data.customCanvasHeight = customH;
          }
        });
        generateGearList();
        // Update export filename placeholder
        updateExportFilenamePlaceholder();
        syncSizePresetButtons('canvasSize');
      });
    }

    // Function to update export filename placeholder
    function updateExportFilenamePlaceholder() {
      const filenameInput = document.getElementById('canvasExportFilename');
      const canvasSizeSelect = document.getElementById('canvasSize');
      if(filenameInput && canvasSizeSelect) {
        let sizeLabel = canvasSizeSelect.options[canvasSizeSelect.selectedIndex].text;
        if(canvasSizeSelect.value === 'custom') {
          const customW = document.getElementById('customCanvasWidth').value || '0';
          const customH = document.getElementById('customCanvasHeight').value || '0';
          sizeLabel = `${customW}x${customH}`;
        }
        filenameInput.placeholder = `LED_Wall_Canvas_${sizeLabel.replace(/\s+/g, '_').replace(/[()]/g, '')}`;
      }
    }

    // Also update placeholder when custom dimensions change
    const customWidthInput = document.getElementById('customCanvasWidth');
    const customHeightInput = document.getElementById('customCanvasHeight');
    if(customWidthInput) {
      customWidthInput.addEventListener('change', updateExportFilenamePlaceholder);
    }
    if(customHeightInput) {
      customHeightInput.addEventListener('change', updateExportFilenamePlaceholder);
    }

    // Typing over a suggested custom size un-greys that field (and its toolbar twin) from the
    // first keystroke — beforeinput, since typed input events wait for the commit
    [['customCanvasWidth', 'rasterToolbarCustomW'], ['customCanvasHeight', 'rasterToolbarCustomH']].forEach(function(pair) {
      pair.forEach(function(id) {
        var el = document.getElementById(id);
        if(el) el.addEventListener('beforeinput', function() {
          pair.forEach(function(pid) { var p = document.getElementById(pid); if(p) p.classList.remove('canvas-size-prefilled'); });
        });
      });
    });

    // Initial placeholder update
    updateExportFilenamePlaceholder();
    syncSizePresetButtons('canvasSize');

    // Show/hide CB5 half panel toggle based on panel type
    const panelTypeSelect = document.getElementById('panelType');
    const cb5HalfPanelToggle = document.getElementById('cb5HalfPanelToggle');

    function updateCB5HalfPanelVisibility() {
      if(panelTypeSelect && cb5HalfPanelToggle) {
        if(halfPanelTypeOf(panelTypeSelect.value)) {
          cb5HalfPanelToggle.style.display = 'block';
          updateGridAddButtons();
        } else {
          cb5HalfPanelToggle.style.display = 'none';
          // Reset checkbox when hidden
          const checkbox = document.getElementById('addCB5HalfRow');
          if(checkbox) checkbox.checked = false;
        }
      }
    }

    if(panelTypeSelect) {
      // IMPORTANT: Check for __ADD_CUSTOM__ FIRST before other handlers
      panelTypeSelect.addEventListener('change', function() {
        if(this.value === '__ADD_CUSTOM__') {
          openCustomPanelModal();
          // Reset to previous value or first option
          const options = this.querySelectorAll('option:not([value="__ADD_CUSTOM__"])');
          if(options.length > 0) {
            this.value = options[0].value;
          }
          return; // Stop propagation
        }
      });

      // Raster-created panel bridge: prompt user to add full specs when used outside raster mode
      panelTypeSelect.addEventListener('change', function() {
        if(this.value === '__ADD_CUSTOM__') return;
        var panelType = this.value;
        var allPanelsMap = getAllPanels();
        var selectedPanel = allPanelsMap[panelType];
        if(selectedPanel && selectedPanel.raster_created && currentAppMode !== 'raster') {
          showConfirm(
            'This panel was created in Raster mode with pixel dimensions only. ' +
            'Would you like to add full specifications (physical size, power, weight)?'
          ).then(function(confirmed) {
            if(confirmed && typeof openCustomPanelModal === 'function') {
              openCustomPanelModal(panelType);
            }
          });
        }
      });

      panelTypeSelect.addEventListener('change', updateCB5HalfPanelVisibility);
      updateCB5HalfPanelVisibility(); // Initial check

      // Update max panels per circuit/data placeholders when panel type changes
      panelTypeSelect.addEventListener('change', function() {
        if(this.value === '__ADD_CUSTOM__') return;
        console.log('Updating circuit/data limits...');
        // Update circuit limit placeholder (calculated from power settings)
        updateSuggestedCircuitLimit();
        // Update data limit placeholder (uses panel-specific limit)
        updateSuggestedDataLimit();
        console.log('Circuit/data limits updated');
      });

      // Also update 4-way bumper visibility
      panelTypeSelect.addEventListener('change', function() {
        if(this.value === '__ADD_CUSTOM__') return;
        const fourWayOption = document.getElementById('fourWayBumperOption');
        const isCB5 = this.value === 'CB5_MKII' || this.value === 'CB5_MKII_HALF';
        if(fourWayOption) {
          fourWayOption.style.display = isCB5 && useBumpers && document.getElementById('structureType').value === 'hanging' ? 'block' : 'none';
          if(!isCB5) {
            // Reset 4-way bumpers state when switching away from CB5
            use4WayBumpersEnabled = false;
            const btn = document.getElementById('use4WayBumpersBtn');
            if(btn) btn.classList.remove('active');
          }
        }
      });

      // Update connecting plates section visibility
      panelTypeSelect.addEventListener('change', function() {
        if(this.value === '__ADD_CUSTOM__') return;
        updateConnectingPlatesVisibility(this.value);
      });

      // Update bumpers on/off based on panel type
      panelTypeSelect.addEventListener('change', function() {
        if(this.value === '__ADD_CUSTOM__') return;
        updateBumpersForPanelType(this.value);
      });

      // Auto-switch to Floor structure for floor panels (like BM4)
      panelTypeSelect.addEventListener('change', function() {
        if(this.value === '__ADD_CUSTOM__') return;
        const allPanels = getAllPanels();
        const p = allPanels[this.value];
        if(p && p.is_floor_panel) {
          const structureSelect = document.getElementById('structureType');
          if(structureSelect) {
            structureSelect.value = 'floor';
            // Trigger change event to update UI
            structureSelect.dispatchEvent(new Event('change'));
          }
        }
      });

      // Recalculate (keeping dimensions) when panel type changes, once the panel-dependent
      // defaults above (circuit/data limits, bumpers, plates, structure) have been applied.
      panelTypeSelect.addEventListener('change', function() {
        if(isLoadingScreenData || this.value === '__ADD_CUSTOM__') return;

        // The wall size and pixel fields describe the OLD panel, so re-derive both from the
        // panel counts, which are the source of truth and stay exactly as the user left them.
        syncFromPanels();

        // The standard/power/data edits were made against the old panel's grid and its
        // circuit/data limits, so they can't carry over to a different panel.
        deletedPanels.clear();
        selectedPanels.clear();
        customCircuitAssignments.clear();
        customSocaAssignments.clear();
        customDataLineAssignments.clear();
        customDataDestinations.clear();
        removeScreenFromJoinedRuns(currentScreenId);

        // Typed limits belong to the old panel - fall back to the new panel's suggestions.
        document.getElementById('maxPanelsPerCircuit').value = '';
        document.getElementById('maxPanelsPerData').value = '';
        updateSuggestedCircuitLimit();
        updateSuggestedDataLimit();

        // Structure view: drop the manual bumper edits and re-auto-distribute.
        resetStructureEditingState();
        initializeBumpers();
        updateWeightDisplay();

        saveCurrentScreenData();
        calculate();
      });

      // Initial update for connecting plates
      updateConnectingPlatesVisibility(panelTypeSelect.value);

      // Initial update for bumpers based on panel type
      updateBumpersForPanelType(panelTypeSelect.value);
    }

    // Connection method radio buttons listener (reusing existing connectionRadios)
    // Already declared above, so we can just add another listener to the same elements
    document.querySelectorAll('input[name="connectionMethod"]').forEach(radio => {
      radio.addEventListener('change', function() {
        // Connection method changed - just recalculate
        calculate();
      });
    });

    // Bumper distribution mode toggle
    const bumperDistSelect = document.getElementById('bumperDistribution');
    if(bumperDistSelect) {
      bumperDistSelect.addEventListener('change', function() {
        const autoControls = document.getElementById('autoBumperControls');
        const manualControls = document.getElementById('manualBumperControls');

        if(this.value === 'auto') {
          if(autoControls) autoControls.style.display = 'block';
          if(manualControls) manualControls.style.display = 'none';
        } else {
          if(autoControls) autoControls.style.display = 'none';
          if(manualControls) manualControls.style.display = 'block';
        }
      });
    }

    // Structure type change - automatically set bumpers based on hanging/ground
    const structureTypeSelect = document.getElementById('structureType');
    if(structureTypeSelect) {
      structureTypeSelect.addEventListener('change', function() {
        updateBumpersBasedOnStructureType();
        // Recalculate to update weight breakdown in specs (panels vs structure)
        calculate();
      });
      // Initialize on load
      updateBumpersBasedOnStructureType();
    }

    // Listen to panel dimension changes to update weight display, reinitialize bumpers, and apply aspect ratio
    const panelsWideInput = document.getElementById('panelsWide');
    const panelsHighInput = document.getElementById('panelsHigh');
    const wallWidthInput = document.getElementById('wallWidth');
    const wallHeightInput = document.getElementById('wallHeight');

    if(panelsWideInput) {
      panelsWideInput.addEventListener('input', function() {
        lastDimensionDriver = 'width'; // Anchor the aspect ratio lock on this field
        applyAspectRatioLock('width'); // Apply aspect ratio lock
        syncFromPanels(); // Panel counts -> wall size + pixels (they are derived, never the reverse)
        initializeBumpers(); // Reinitialize when width changes
        updateWeightDisplay();
        saveCurrentScreenData(); // Re-save with the synced wall size
        calculate();
      });
    }
    if(panelsHighInput) {
      panelsHighInput.addEventListener('input', function() {
        lastDimensionDriver = 'height'; // Anchor the aspect ratio lock on this field
        applyAspectRatioLock('height'); // Apply aspect ratio lock
        syncFromPanels(); // Panel counts -> wall size + pixels (they are derived, never the reverse)
        initializeBumpers(); // Reinitialize when height changes
        updateWeightDisplay();
        saveCurrentScreenData(); // Re-save with the synced wall size
        calculate();
      });
    }
    if(wallWidthInput) {
      wallWidthInput.addEventListener('input', function() {
        lastDimensionDriver = 'width'; // Anchor the aspect ratio lock on this field
        applyAspectToRow('size', 'width'); // Lock fills the other wall field, in feet/metres
        syncFromSize(); // Wall size -> panel counts, snapped; the typed size stays in the field
        initializeBumpers(); // Reinitialize when width changes
        updateWeightDisplay();
        saveCurrentScreenData(); // Re-save with the synced panel counts
        calculate();
      });
    }
    if(wallHeightInput) {
      wallHeightInput.addEventListener('input', function() {
        lastDimensionDriver = 'height'; // Anchor the aspect ratio lock on this field
        applyAspectToRow('size', 'height'); // Lock fills the other wall field, in feet/metres
        syncFromSize(); // Wall size -> panel counts, snapped; the typed size stays in the field
        initializeBumpers(); // Reinitialize when height changes
        updateWeightDisplay();
        saveCurrentScreenData(); // Re-save with the synced panel counts
        calculate();
      });
    }

    // Pixel dimension inputs: convert to nearest whole panels (bidirectional aspect fill)
    const pixelsWideInput = document.getElementById('pixelsWide');
    const pixelsHighInput = document.getElementById('pixelsHigh');
    if(pixelsWideInput) {
      pixelsWideInput.addEventListener('input', function() {
        lastDimensionDriver = 'width'; // Anchor the aspect ratio lock on this field
        applyPixelInput('width');
      });
    }
    if(pixelsHighInput) {
      pixelsHighInput.addEventListener('input', function() {
        lastDimensionDriver = 'height'; // Anchor the aspect ratio lock on this field
        applyPixelInput('height');
      });
    }

    // Listen to custom aspect ratio input changes
    const customARWidthInput = document.getElementById('customARWidth');
    const customARHeightInput = document.getElementById('customARHeight');
    if(customARWidthInput) {
      customARWidthInput.addEventListener('input', function() {
        if(currentAspectRatio === 'custom') {
          const driver = getAspectRatioDriver(); // Re-apply with new ratio
          if(driver) applyAspectRatioLock(driver);
          calculate();
        }
      });
    }
    if(customARHeightInput) {
      customARHeightInput.addEventListener('input', function() {
        if(currentAspectRatio === 'custom') {
          const driver = getAspectRatioDriver(); // Re-apply with new ratio
          if(driver) applyAspectRatioLock(driver);
          calculate();
        }
      });
    }

    // Cabling input listeners - save to active gear screen then update gear list
    const cablingInputIds = ['wallToFloor', 'distroToWall', 'processorToWall', 'cablePick', 'xdToProcessor', 'xdToWall'];
    cablingInputIds.forEach(id => {
      const el = document.getElementById(id);
      if(el) {
        const updateCabling = function() {
          // Save to the active gear screen when in gear view, otherwise current screen
          const targetScreenId = (typeof currentAppMode !== 'undefined' && currentAppMode === 'gear' && gearActiveScreenId && screens[gearActiveScreenId])
            ? gearActiveScreenId : currentScreenId;
          if(typeof saveGearCablingInputs === 'function' && targetScreenId === gearActiveScreenId) {
            saveGearCablingInputs(targetScreenId);
          } else {
            saveCurrentScreenData();
          }
          generateGearList();
        };
        el.addEventListener('input', updateCabling);
        el.addEventListener('keyup', updateCabling);
        el.addEventListener('change', updateCabling);
      }
    });
    // Source feed inputs write to the project-wide feed, never to screen data, so a bulk
    // screen save can't overwrite a feed edited in the Combined view with a stale value
    ['sourceFeedName', 'serverToProcessor'].forEach(id => {
      const el = document.getElementById(id);
      if(!el) return;
      el.addEventListener('input', function() {
        saveSourceFeedFromCableTab();
        generateGearList();
      });
    });
    updateWallSizeUnitLabels();
    syncFromPanels();
    updateSuggestedDataLimit();
    showSpecWarningIfNeeded();
    updateUndoRedoButtons(); // Initialize button states

    // Initialize custom panels and processors dropdowns
    updatePanelDropdowns();
    updateProcessorDropdowns();

    // Add event listener for processor dropdown
    const processorSelect = document.getElementById('processor');
    if(processorSelect) {
      // Handle "Add Custom Processor" selection
      processorSelect.addEventListener('change', function() {
        if(this.value === '__ADD_CUSTOM_PROCESSOR__') {
          openCustomProcessorModal();
          // Reset to previous value or first option
          const options = this.querySelectorAll('option:not([value="__ADD_CUSTOM_PROCESSOR__"])');
          if(options.length > 0) {
            this.value = options[0].value;
          }
          return;
        }
      });

      processorSelect.addEventListener('change', function() {
        // Show/hide MX40 mode toggle for MX40 Pro
        updateMX40ModeToggleVisibility();
      });
      // Initial check on page load
      updateMX40ModeToggleVisibility();
    }
  } catch(err) {
    console.error('DOMContentLoaded initialization error:', err);
    showAlert('Error initializing calculator: ' + err.message);
  }
});
