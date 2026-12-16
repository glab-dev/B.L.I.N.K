// ==================== MOBILE-SPECIFIC JAVASCRIPT ====================

// Mobile Menu Functions
function toggleMobileMenu() {
  const overlay = document.getElementById('mobileMenuOverlay');
  overlay.classList.toggle('active');
  document.body.style.overflow = overlay.classList.contains('active') ? 'hidden' : '';
}

function closeMobileMenu() {
  const overlay = document.getElementById('mobileMenuOverlay');
  overlay.classList.remove('active');
  document.body.style.overflow = '';
}

function reopenMenuIfNeeded() {
  // Modal-to-modal return: if a parent modal is waiting, fall back to it
  // (X / Back / Cancel on a child returns to the modal it was opened from).
  if (modalReturnTo) {
    const returnFn = modalReturnTo;
    modalReturnTo = null;
    returnFn();
    return;
  }
  if (modalOpenedFromMenu) {
    modalOpenedFromMenu = false;
    const overlay = document.getElementById('mobileMenuOverlay');
    // Add instant class to disable transitions
    overlay.classList.add('instant');
    // Reopen menu instantly
    toggleMobileMenu();
    // Remove instant class after menu is open (next frame)
    requestAnimationFrame(() => {
      overlay.classList.remove('instant');
    });
  }
}

// Applies a pending update: hands over to the new service worker as soon as it
// has finished installing, so one tap is enough. Never deletes the offline
// cache — the incoming worker clears the old one itself when it activates.
function hardRefreshApp() {
  // Get the version we're updating to from the banner
  const banner = document.getElementById('updateBanner');
  const targetVersion = banner && banner.dataset.version;

  // Set dismissed version to target so banner won't reappear during refresh cycle
  if (targetVersion) {
    localStorage.setItem('dismissedUpdateVersion', targetVersion);
  }

  // Offline an update can only lose the cached app, never fetch a newer one
  if (!navigator.onLine) {
    showAlert('You are offline. The app will update the next time you have a connection.', 'No Connection');
    return;
  }

  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) {
    window.location.reload();
    return;
  }

  navigator.serviceWorker.getRegistration().then(function(reg) {
    if (!reg) {
      window.location.reload();
      return;
    }

    // Already downloaded and waiting — hand over straight away
    if (reg.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      return; // controllerchange listener will reload
    }

    // Otherwise wait for the new worker to install, then hand over to it.
    // reg.update() resolves before the worker reaches installing/waiting, so
    // the updatefound listener has to be attached before update() is called.
    var installStarted = false;
    var handedOver = false;

    function takeOver(worker) {
      if (handedOver) return;
      handedOver = true;
      worker.postMessage({ type: 'SKIP_WAITING' });
    }

    reg.addEventListener('updatefound', function() {
      var installing = reg.installing;
      if (!installing) return;
      installStarted = true;
      installing.addEventListener('statechange', function() {
        if (installing.state === 'installed') {
          takeOver(installing);
        } else if (installing.state === 'redundant') {
          window.location.reload(); // install failed — stay on the current version
        }
      });
    });

    reg.update().then(function() {
      if (reg.waiting) takeOver(reg.waiting);
    }).catch(function() {
      // Network hiccup — the safety net below reloads on the current version
    });

    // Safety net: if no new worker ever starts installing there is nothing to
    // hand over to, so just reload. A slow install is left alone to finish.
    setTimeout(function() {
      if (!handedOver && !installStarted) window.location.reload();
    }, 8000);
  });
}

// Reset the app: clear every cached file and re-download from the network.
// Wired to the refresh button in the menu header.
function forceClearAndReload() {
  // Offline this would delete the cached app with no way to fetch it back
  if (!navigator.onLine) {
    showAlert('You are offline. Connect to the internet before resetting the app.', 'No Connection');
    return;
  }
  var cleared = ('caches' in window)
    ? caches.keys().then(function(names) {
        return Promise.all(names.map(function(name) { return caches.delete(name); }));
      })
    : Promise.resolve();

  // Unregister too, so the reload installs a fresh service worker. Clearing the
  // cache alone leaves the current one active and it never re-runs its install,
  // so pre-cached files nothing on the page requests would stay missing.
  cleared.then(function() {
    if (!navigator.serviceWorker) return;
    return navigator.serviceWorker.getRegistration().then(function(reg) {
      if (reg) return reg.unregister();
    }).catch(function() {});
  }).then(function() {
    window.location.reload(true);
  });
}

// Mobile View Switching
let currentMobileView = 'simple';
let currentAppMode = 'simple'; // Track complex vs simple mode
let currentMobileLayout = 'standard'; // Track which layout is showing in layouts view

// ==================== COMPLEX VIEW ACTIVATION ====================
// Shows the full complex mode: all config sections, layouts, and toggles.
function activateComplexView() {
  // Show full app - all sections visible
  const mainContainer = document.querySelector('.main-container');
  const resultsEl = document.getElementById('results');
  const specWarningEl = document.getElementById('specWarning');
  const screenTabsContainer = document.getElementById('screenTabsContainer');
  const powerSection = document.getElementById('powerSection');
  const structureSection = document.getElementById('structureSection');
  const dataDirectionRow = document.getElementById('dataDirectionRow');
  const dataTogglesRow = document.getElementById('dataTogglesRow');

  if(mainContainer) mainContainer.style.display = 'block';
  if(resultsEl) resultsEl.style.display = 'block';
  if(specWarningEl) specWarningEl.style.display = 'block';
  if(screenTabsContainer) screenTabsContainer.style.display = 'flex';
  // Show all config sections
  const dimensionsSection = document.getElementById('dimensionsSection');
  if(dimensionsSection) dimensionsSection.style.display = 'block';
  if(powerSection) powerSection.style.display = 'block';
  if(structureSection) structureSection.style.display = 'block';
  if(dataDirectionRow) dataDirectionRow.style.display = 'block';
  if(dataTogglesRow) dataTogglesRow.style.display = 'flex';
}

// ==================== SIMPLE VIEW ACTIVATION ====================
// Shows the simplified mode: config + specs only, no layouts or structure.
function activateSimpleView() {
  // Simple mode - show config, specs, canvas. No layouts, no cabling, no structure
  const mainContainer = document.querySelector('.main-container');
  const resultsEl = document.getElementById('results');
  const specWarningEl = document.getElementById('specWarning');
  const screenTabsContainer = document.getElementById('screenTabsContainer');
  const powerSection = document.getElementById('powerSection');
  const structureSection = document.getElementById('structureSection');
  const dataDirectionRow = document.getElementById('dataDirectionRow');
  const dataTogglesRow = document.getElementById('dataTogglesRow');

  if(mainContainer) mainContainer.style.display = 'block';
  if(resultsEl) resultsEl.style.display = 'block';
  if(specWarningEl) specWarningEl.style.display = 'block';
  if(screenTabsContainer) screenTabsContainer.style.display = 'flex';
  const dimensionsSection = document.getElementById('dimensionsSection');
  if(dimensionsSection) dimensionsSection.style.display = 'block';
  // Show power section
  if(powerSection) powerSection.style.display = 'block';
  // Hide structure
  if(structureSection) structureSection.style.display = 'none';
  // Simplify data section
  if(dataDirectionRow) dataDirectionRow.style.display = 'none';
  if(dataTogglesRow) dataTogglesRow.style.display = 'none';
  // No layouts in simple mode (standardContainer, powerContainer, dataContainer, structureContainer already hidden)
}

// Switch between Complex, Simple, and Combined app modes
function switchAppMode(mode) {
  currentAppMode = mode;

  // Update mobile header title
  var headerTitle = document.querySelector('.mobile-header h1');
  if (headerTitle) {
    headerTitle.textContent = (mode === 'raster') ? 'RASTER' : 'CALCULATOR';
  }

  // Update toggle button states
  document.querySelectorAll('.nav-toggle-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });

  // Switch to the appropriate view
  if(mode === 'complex') {
    switchMobileView('complex');
  } else if(mode === 'simple') {
    switchMobileView('simple');
  } else if(mode === 'combined') {
    switchMobileView('combined');
  } else if(mode === 'gear') {
    switchMobileView('gear');
  } else if(mode === 'raster') {
    switchMobileView('raster');
  }
}

function switchMobileView(view) {
  currentMobileView = view;

  // Update all toggle buttons - match by data-mode or data-view
  document.querySelectorAll('.nav-toggle-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === view || btn.dataset.view === view);
  });

  // Get all containers
  const mainContainer = document.querySelector('.main-container');
  const resultsEl = document.getElementById('results');
  const specWarningEl = document.getElementById('specWarning');
  const screenTabsContainer = document.getElementById('screenTabsContainer');
  const layoutsTogglesContainer = document.getElementById('layoutsTogglesContainer');
  const canvasContainer = document.getElementById('canvasContainer');
  const canvasTabsEl = document.getElementById('canvasTabsContainer');
  const combinedContainer = document.getElementById('combinedContainer');
  const combinedTabsEl = document.getElementById('combinedTabsContainer');
  const gearListContainer = document.getElementById('gearListContainer');
  const rasterScreenTableContainer = document.getElementById('rasterScreenTableContainer');

  // Layout containers
  const standardContainer = document.getElementById('standardContainer');
  const powerContainer = document.getElementById('powerContainer');
  const dataContainer = document.getElementById('dataContainer');
  const structureContainer = document.getElementById('structureContainer');

  // Config sections (for simple mode hiding)
  const powerSection = document.getElementById('powerSection');
  const structureSection = document.getElementById('structureSection');
  const dataDirectionRow = document.getElementById('dataDirectionRow');
  const dataTogglesRow = document.getElementById('dataTogglesRow');

  // Hide all first
  if(mainContainer) mainContainer.style.display = 'none';
  if(resultsEl) resultsEl.style.display = 'none';
  if(specWarningEl) specWarningEl.style.display = 'none';
  if(screenTabsContainer) screenTabsContainer.style.display = 'none';
  if(layoutsTogglesContainer) layoutsTogglesContainer.style.display = 'none';
  if(standardContainer) standardContainer.style.display = 'none';
  if(powerContainer) powerContainer.style.display = 'none';
  if(dataContainer) dataContainer.style.display = 'none';
  if(structureContainer) structureContainer.style.display = 'none';
  if(canvasContainer) canvasContainer.style.display = 'none';
  if(canvasTabsEl) canvasTabsEl.style.display = 'none';
  if(combinedContainer) combinedContainer.style.display = 'none';
  if(combinedTabsEl) combinedTabsEl.style.display = 'none';
  if(gearListContainer) gearListContainer.style.display = 'none';
  document.getElementById('gearScreenToggles').style.display = 'none';
  if(rasterScreenTableContainer) rasterScreenTableContainer.style.display = 'none';

  switch(view) {
    case 'complex':
      activateComplexView();
      break;

    case 'simple':
      activateSimpleView();
      break;

    case 'combined':
      activateCombinedView();
      break;

    case 'gear':
      activateGearView();
      break;

    case 'canvas':
      activateCanvasView();
      break;

    case 'raster':
      activateRasterView();
      break;
  }

  // Simple shows grid screens only: land on one that fits
  if((view === 'complex' || view === 'simple') && typeof ensureScreenForMode === 'function') {
    ensureScreenForMode(false);
    // The Wall switch and the blank screen's message differ between Complex and Simple
    updateFreeDrawRow();
    if(standardContainer.classList.contains('wall-empty')) showEmptyWall();
  }
  placeLayoutOptions();

  // Trigger recalculation to ensure canvases render
  if(typeof calculate === 'function') {
    calculate();
  }
}

// ==================== LAYOUT OPTIONS (DESKTOP) ====================
// On desktop in Complex, the Power / Data / Structure option boxes sit inside their own
// layout, beside its canvas, and take that layout's own toggles (the row above the canvas)
// in with them. Until the layout shows (a screen with no size yet) the box is hidden.
// The Specs box moves up beside the form (in Simple too), into the form's right-hand column.
// On wide desktops (1100px+) Complex (and Simple, without the tabs) is laid out as a sidebar
// instead: the form, Power, Data
// and Structure boxes included, stack on the left, and the layouts sit on the right behind
// tabs, Specs being one of them, each layout keeping its own toggles above its canvas. The
// Cable view gets the same sidebar for its Cabling box, the diagram and gear list on the
// right, and the Canvas view (and the Raster page, which is built from the same parts) for
// Canvas Options and Header/Footer, the canvas and Screens table on the right. The project name moves up into the header there, in every view.
// On mobile and in Simple everything stays where the page puts it. Elements are moved, not
// copied, so every control keeps its id and handlers.
const LAYOUT_OPTIONS = [
  {section: 'powerSection', content: 'powerContent', toggles: ['#powerContent > .layout-toggle-row']},
  {section: 'dataSection', content: 'dataContent', toggles: ['#dataContent > .layout-toggle-row']},
  {section: 'structureSection', content: 'structureContent', toggles: ['#structureContent > .structure-mode-toggle', '#structureSelectModeRow']}
];

// The Combined settings that move into its sidebar on wide desktops, box by box, in order
const COMBINED_SETTINGS = [
  {box: 'combinedScreensSettings', moves: ['.combined-options-col > .combined-hint-box', '#combinedScreenToggles']},
  {box: 'combinedDataSettings', moves: ['#combinedDataProcessorGroup', '#combinedDataProcessorList', '#combinedDataRedundancyGroup']},
  {box: 'combinedCablingSettings', moves: ['#combinedCablingContent > .combined-cabling-top', '#combinedScreenCabling', '#combinedCablingContent > .combined-hint-box']}
];

// Puts el in `home` (at its start, or its end), or back after the marker left where it began
function moveLayoutOption(el, home, atStart) {
  if(!el.layoutOptionAnchor) {
    el.layoutOptionAnchor = document.createComment('layout option');
    el.parentNode.insertBefore(el.layoutOptionAnchor, el);
  }
  if(!home) home = el.layoutOptionAnchor.parentNode;
  else if(el.parentNode === home) return;
  if(home === el.layoutOptionAnchor.parentNode) home.insertBefore(el, el.layoutOptionAnchor.nextSibling);
  else if(atStart) home.insertBefore(el, home.firstChild);
  else home.appendChild(el);
}

// The between-screens cable length sits in the Combined sidebar's Between Screens box on wide
// desktops. The gear list draws a new one each time it renders, so after a render the old one
// is dropped from the box and the new one placed.
function placeLinkCableStart(redrawn) {
  const box = document.querySelector('#combinedGearSettings .section-content');
  if(!box) return;
  if(redrawn) box.replaceChildren();
  const row = box.querySelector('.link-start-row') || document.querySelector('#combinedGearListContent .link-start-row');
  if(row) moveLayoutOption(row, document.body.classList.contains('combined-sidebar') ? box : null, false);
}

function placeLayoutOptions() {
  const desktop = window.matchMedia('(min-width: 768px)').matches;
  const wide = window.matchMedia('(min-width: 1100px)').matches;
  const sidebar = wide && currentMobileView === 'complex';
  const formSidebar = wide && (currentMobileView === 'complex' || currentMobileView === 'simple');
  document.body.classList.toggle('complex-sidebar', sidebar);
  document.body.classList.toggle('form-sidebar', formSidebar);
  document.body.classList.toggle('cable-sidebar', wide && currentMobileView === 'gear');
  document.body.classList.toggle('canvas-sidebar', wide && (currentMobileView === 'canvas' || currentMobileView === 'raster'));
  document.body.classList.toggle('raster-sidebar', wide && currentMobileView === 'raster');
  document.body.classList.toggle('combined-sidebar', wide && currentMobileView === 'combined');
  const beside = desktop && !sidebar && currentMobileView === 'complex';
  const specsBeside = desktop && !formSidebar && (currentMobileView === 'complex' || currentMobileView === 'simple');
  // The project name sits in the header on wide desktops
  const nameInput = document.getElementById('configName');
  const nameSlot = document.getElementById('headerProjectSlot');
  if(nameInput && nameSlot && wide !== (nameInput.parentNode === nameSlot)) {
    moveLayoutOption(nameInput, wide ? nameSlot : null, false);
  }
  // Combined Specs sits in the Combined sidebar, under the screen buttons
  const combinedSpecs = document.getElementById('combinedSpecsContainer');
  const combinedCol = document.querySelector('.combined-options-col');
  if(combinedSpecs && combinedCol && wide !== (combinedSpecs.parentNode === combinedCol)) {
    moveLayoutOption(combinedSpecs, wide ? combinedCol : null, false);
  }
  // So do the Combined Data and Cabling settings, each in a box that shows with its tab; the
  // switches that only change the drawing stay above it
  COMBINED_SETTINGS.forEach(o => {
    const box = document.querySelector('#' + o.box + ' .section-content');
    if(!box) return;
    if(!o.els) o.els = o.moves.map(sel => document.querySelector(sel)).filter(Boolean);
    o.els.forEach(el => {
      if(wide !== (el.parentNode === box)) moveLayoutOption(el, wide ? box : null, false);
    });
  });
  placeLinkCableStart(false);
  // The Specs box takes the form's empty right-hand column
  const results = document.getElementById('results');
  const columns = document.querySelector('.two-column-layout');
  if(results && columns) {
    moveLayoutOption(results, specsBeside ? columns.lastElementChild : null, false);
    results.classList.toggle('specs-beside', specsBeside);
    columns.classList.toggle('has-specs-beside', specsBeside);
  }
  LAYOUT_OPTIONS.forEach(o => {
    const section = document.getElementById(o.section);
    const content = document.getElementById(o.content);
    if(!section || !content) return;
    if(!o.toggleEls) o.toggleEls = o.toggles.map(sel => document.querySelector(sel)).filter(Boolean);
    const showing = content.parentNode.style.display !== 'none';
    const inside = beside && showing;
    section.classList.toggle('layout-options-waiting', beside && !showing);
    if(inside === (section.parentNode === content)) return;
    moveLayoutOption(section, inside ? content : null, true);
    const box = section.querySelector('.section-content') || section;
    o.toggleEls.forEach(el => moveLayoutOption(el, inside ? box : null, false));
    content.classList.toggle('has-layout-options', inside);
  });
}

// Follows the layouts as calculate() shows and hides them, and the window crossing the
// desktop width
function setupLayoutOptions() {
  const observer = new MutationObserver(placeLayoutOptions);
  LAYOUT_OPTIONS.forEach(o => {
    const content = document.getElementById(o.content);
    if(content) observer.observe(content.parentNode, {attributes: true, attributeFilter: ['style']});
  });
  window.matchMedia('(min-width: 768px)').addEventListener('change', placeLayoutOptions);
  window.matchMedia('(min-width: 1100px)').addEventListener('change', placeLayoutOptions);
  // Wide-desktop sidebars scroll on their own: the wheel over one never scrolls the page
  // behind it, even once the sidebar reaches its end or has nothing to scroll
  document.addEventListener('wheel', e => {
    const bar = e.target.closest && e.target.closest('body.form-sidebar .two-column-layout, body.cable-sidebar .cable-options-col, body.canvas-sidebar .canvas-options-row, body.combined-sidebar .combined-options-col');
    if(!bar) return;
    const atTop = bar.scrollTop <= 0;
    const atBottom = bar.scrollTop + bar.clientHeight >= bar.scrollHeight - 1;
    if((e.deltaY < 0 && atTop) || (e.deltaY > 0 && atBottom)) e.preventDefault();
  }, {passive: false});
  placeLayoutOptions();
}

// Track collapsed state of layout containers
const collapsedLayouts = new Set();

// Toggle collapse/expand state of a layout container
function toggleLayoutCollapse(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  // Find the .layout-content child directly instead of relying on ID map
  const content = container.querySelector('.layout-content');
  const btn = container.querySelector('.layout-collapse-btn');

  if (!content) return;

  if (collapsedLayouts.has(containerId)) {
    // Expand
    collapsedLayouts.delete(containerId);
    content.classList.remove('collapsed');
    container.classList.remove('collapsed');
    if (btn) btn.classList.remove('collapsed');
  } else {
    // Collapse
    collapsedLayouts.add(containerId);
    content.classList.add('collapsed');
    container.classList.add('collapsed');
    if (btn) btn.classList.add('collapsed');
  }
}

// Wide-desktop Combined: the layout shown behind the tabs. The others stay laid out at full
// width, only hidden, so their drawings keep sizing to it and the PDF can still capture them.
function showCombinedTab(tab) {
  document.getElementById('combinedContainer').dataset.combinedTab = tab;
  document.querySelectorAll('#combinedLayoutTabs .toggle-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
}

// Switch between layouts within the Layouts view
function showMobileLayout(layout) {
  currentMobileLayout = layout;

  // Update toggle buttons
  document.querySelectorAll('#layoutsTogglesContainer .toggle-btn').forEach(btn => {
    btn.classList.remove('active');
  });
  const activeBtn = document.getElementById('layoutToggle' + layout.charAt(0).toUpperCase() + layout.slice(1));
  if(activeBtn) activeBtn.classList.add('active');

  // Wide desktop sidebar layout: the tab only picks which one shows (styles.css hides the
  // rest), so calculate() can keep showing every layout as it does elsewhere. A layout is
  // redrawn at its now-visible size only once calculate() has shown it (a blank wall has none).
  if(document.body.classList.contains('complex-sidebar')) {
    document.getElementById('complexMain').dataset.layoutTab = layout;
    const shown = document.getElementById(layout + 'Container');
    if(shown && shown.style.display !== 'none') {
      if(layout === 'structure') generateStructureLayout();
      else generateLayout(layout);
    }
    return;
  }

  // Hide all layout containers
  const standardContainer = document.getElementById('standardContainer');
  const powerContainer = document.getElementById('powerContainer');
  const dataContainer = document.getElementById('dataContainer');
  const structureContainer = document.getElementById('structureContainer');

  if(standardContainer) standardContainer.style.display = 'none';
  if(powerContainer) powerContainer.style.display = 'none';
  if(dataContainer) dataContainer.style.display = 'none';
  if(structureContainer) structureContainer.style.display = 'none';

  // Show the selected layout
  switch(layout) {
    case 'standard':
      if(standardContainer) standardContainer.style.display = 'block';
      break;
    case 'power':
      if(powerContainer) powerContainer.style.display = 'block';
      break;
    case 'data':
      if(dataContainer) dataContainer.style.display = 'block';
      break;
    case 'structure':
      if(structureContainer) structureContainer.style.display = 'block';
      break;
  }

  // Regenerate the layout
  if(typeof generateLayout === 'function') {
    generateLayout(layout);
  }
}

// PWA Install Prompt
let deferredPrompt;

window.addEventListener('beforeinstallprompt', function(e) {
  e.preventDefault();
  deferredPrompt = e;
  // Show install buttons (menu + welcome page)
  var installBtn = document.getElementById('installPwaBtn');
  if (installBtn) installBtn.style.display = 'block';
  var installBtnWelcome = document.getElementById('installPwaBtnWelcome');
  if (installBtnWelcome) installBtnWelcome.style.display = 'inline-flex';
});

// Show the custom styled install modal
function installPwa() {
  if (deferredPrompt) {
    var modal = document.getElementById('pwaInstallModal');
    if (modal) modal.classList.add('active');
  }
}

// User confirmed install from our modal — trigger the native prompt
function confirmPwaInstall() {
  closePwaInstallModal();
  if (deferredPrompt) {
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(function(choiceResult) {
      if (choiceResult.outcome === 'accepted') {
        console.log('User accepted PWA install');
      }
      deferredPrompt = null;
      var installBtn = document.getElementById('installPwaBtn');
      if (installBtn) installBtn.style.display = 'none';
      var installBtnWelcome = document.getElementById('installPwaBtnWelcome');
      if (installBtnWelcome) installBtnWelcome.style.display = 'none';
    });
  }
}

// Close the install modal without installing
function closePwaInstallModal() {
  var modal = document.getElementById('pwaInstallModal');
  if (modal) modal.classList.remove('active');
}

// Register service worker for offline support
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').then(function(reg) {
    console.log('SW registered, scope:', reg.scope);

    // Check for SW updates every 30 minutes while the app is open
    setInterval(function() { reg.update(); }, 30 * 60 * 1000);

    // Detect when a new SW version is found and installed
    reg.addEventListener('updatefound', function() {
      var newWorker = reg.installing;
      newWorker.addEventListener('statechange', function() {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          // A new version is ready — fetch actual version and show banner
          if (typeof checkForUpdates === 'function') {
            checkForUpdates();
          }
        }
      });
    });
  }).catch(function(err) {
    console.log('SW registration failed:', err);
  });

  // When a new SW takes control, reload to get fresh assets
  navigator.serviceWorker.addEventListener('controllerchange', function() {
    window.location.reload();
  });
}

// Collapsible Sections - runs after page fully loads
function initMobileUI() {
  console.log('Initializing mobile UI...');

  // Add section-content wrapper to all section boxes that don't have one
  document.querySelectorAll('.section-box').forEach(box => {
    const title = box.querySelector('.section-title');
    if(title && !box.querySelector('.section-content')) {
      // Wrap non-title children in section-content
      const children = Array.from(box.children).filter(child => !child.classList.contains('section-title'));
      if(children.length > 0) {
        const content = document.createElement('div');
        content.className = 'section-content';
        children.forEach(child => content.appendChild(child));
        box.appendChild(content);
      }
    }

    // Add click/touch handler for collapsing
    if(title) {
      title.addEventListener('click', function(e) {
        e.stopPropagation();
        box.classList.toggle('collapsed');
      });
    }
  });

  setupLayoutOptions();

  // Show welcome page on load, or fall back to simple view
  if(typeof isWelcomePageVisible !== 'undefined' && isWelcomePageVisible) {
    showWelcomePage();
  } else {
    switchMobileView('simple');
    if(typeof calculate === 'function') {
      setTimeout(calculate, 100);
    }
  }

  // Setup Combined canvas handlers for panel selection and screen dragging
  if(typeof setupCombinedCanvasHandlers === 'function') {
    setupCombinedCanvasHandlers();
  }
  if(typeof setupCombinedDragHandlers === 'function') {
    setupCombinedDragHandlers();
  }

  // Check for updates after UI loads, then every 15 minutes
  setTimeout(checkForUpdates, 500);
  setInterval(checkForUpdates, 15 * 60 * 1000);

  console.log('Mobile UI initialized');
}

// Run initialization when DOM is ready.
// All deferred scripts finish executing before DOMContentLoaded fires, so
// listening for it guarantees siblings like nav/welcome.js have defined
// their globals (e.g., showWelcomePage) before initMobileUI runs.
document.addEventListener('DOMContentLoaded', initMobileUI);
