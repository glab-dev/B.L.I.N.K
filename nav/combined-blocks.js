// ==================== COMBINED BLOCKS ====================
// The tabs at the top of the Combined view. Each block is its own Combined page showing its own
// screens, for shows built in sections. A screen is in one block at most. Blocks only change
// what is shown: the distro group covers every block. Data lines are numbered block by block,
// and each block has its own distribution boxes (buildDataPortPlan, layouts/data-ports.js).
// Depends on globals: combinedBlocks, currentCombinedBlockId (index.html);
// combinedSelectedScreens, combinedScreenPositions (nav/combined.js).
// combinedSelectedScreens is always the open block's own Set, not a copy.

// Back to a single empty block, for a new project
function resetCombinedBlocks() {
  combinedBlocks = [{ id: 'block_1', name: 'Block 1', selected: new Set() }];
  combinedScreenPositions = {};
  useCombinedBlock('block_1');
}

// Point the Combined view at a block, without drawing it
function useCombinedBlock(blockId) {
  currentCombinedBlockId = blockId;
  combinedSelectedScreens = combinedBlocks.find(b => b.id === blockId).selected;
  combinedLayoutZoom = combinedZoomForBlock(blockId);
  updateCombinedZoomDisplay();
}

function combinedBlockOf(screenId) {
  return combinedBlocks.find(b => b.selected.has(screenId)) || null;
}

// Every screen in a block: block by block in tab order, and in the order they were added
// within each
function combinedBlockScreenIds() {
  return combinedBlocks.flatMap(b => [...b.selected]).filter(id => screens[id]);
}

// Screens in the order a show in several blocks is listed: block by block, then by name
// (B1-A, B1-B, ... B1-J), with the screens in no block last
function screensByBlockAndName(screenIds) {
  const rank = id => { const i = combinedBlocks.findIndex(b => b.selected.has(id)); return i === -1 ? combinedBlocks.length : i; };
  return screenIds.slice().sort((a, b) => (rank(a) - rank(b)) || screens[a].name.localeCompare(screens[b].name, undefined, { numeric: true }));
}

// Take a screen out of whichever block it is in, along with its place there
function removeScreenFromCombinedBlocks(screenId) {
  combinedBlocks.forEach(b => b.selected.delete(screenId));
  delete combinedScreenPositions[screenId];
}

function renderCombinedTabs() {
  const container = document.getElementById('combinedTabsContainer');
  if(!container) return;

  let html = '<div class="screen-tabs">';
  combinedBlocks.forEach(block => {
    html += `
      <div class="screen-tab ${block.id === currentCombinedBlockId ? 'active' : ''}" data-block-id="${block.id}" onclick="switchToCombinedBlock('${block.id}')">
        <span class="screen-tab-name">${escapeHtml(block.name)}</span>
        <button class="screen-tab-edit" onclick="event.stopPropagation(); renameCombinedBlock('${block.id}')" title="Rename block">✎</button>
        <button class="screen-tab-close" onclick="event.stopPropagation(); deleteCombinedBlock('${block.id}')" title="Delete block" style="${combinedBlocks.length <= 1 ? 'visibility: hidden;' : ''}">×</button>
      </div>`;
  });
  html += '</div>';
  html += '<div class="screen-tab-add" onclick="addCombinedBlock()" title="Add new block">+</div>';

  container.innerHTML = html;
}

function switchToCombinedBlock(blockId) {
  if(blockId === currentCombinedBlockId) return;
  clearAllCombinedSelections();
  combinedDrawRunId = null;
  useCombinedBlock(blockId);
  initCombinedView();
}

function addCombinedBlock() {
  const number = Math.max(...combinedBlocks.map(b => parseInt(b.id.split('_')[1]))) + 1;
  const block = { id: `block_${number}`, name: `Block ${combinedBlocks.length + 1}`, selected: new Set() };
  saveState();
  // Left by a deleted block that had this id
  delete combinedZoomByBlock[block.id];
  Object.keys(projectSpareOverrides).filter(key => key.startsWith(`link:${block.id}:`)).forEach(key => setSpareOverride(key, ''));
  combinedBlocks.push(block);
  switchToCombinedBlock(block.id);
  renderScreenTabs();
}

// Deleting a block leaves its screens in the project, in no block
function deleteCombinedBlock(blockId) {
  const index = combinedBlocks.findIndex(b => b.id === blockId);
  if(index === -1 || combinedBlocks.length <= 1) return;
  saveState();
  [...combinedBlocks[index].selected].forEach(removeScreenFromCombinedBlocks);
  combinedBlocks.splice(index, 1);
  if(currentCombinedBlockId === blockId) {
    clearAllCombinedSelections();
    useCombinedBlock(combinedBlocks[Math.max(0, index - 1)].id);
  }
  reapplyCombinedPowerFlags();
  renderScreenTabs();
  initCombinedView();
}

async function renameCombinedBlock(blockId) {
  const block = combinedBlocks.find(b => b.id === blockId);
  if(!block) return;
  const newName = await showPrompt('Rename block:', block.name);
  if(!newName || !newName.trim()) return;
  saveState();
  block.name = newName.trim().substring(0, 50);
  renderScreenTabs();
  initCombinedView();
}

// Ports are numbered block by block, so a new order has to recalculate
function reorderCombinedBlocks(orderedIds) {
  saveState();
  combinedBlocks.sort((a, b) => orderedIds.indexOf(a.id) - orderedIds.indexOf(b.id));
  renderScreenTabs();
  calculate();
  initCombinedView();
}

// ---- Project file ----

function getCombinedBlocksSaveState() {
  return combinedBlocks.map(b => ({ id: b.id, name: b.name, selected: [...b.selected].filter(id => screens[id]) }));
}

// Restore blocks from a project file (untrusted input). Files from before blocks existed have
// one list of selected screens, which becomes Block 1.
function applyCombinedBlocksSaveState(state) {
  resetCombinedBlocks();
  const seenScreens = new Set();
  const readSelected = list => new Set((Array.isArray(list) ? list : []).filter(id => {
    if(typeof id !== 'string' || !/^screen_\d+$/.test(id) || !screens[id] || seenScreens.has(id)) return false;
    seenScreens.add(id);
    return true;
  }));

  if(!Array.isArray(state.blocks)) {
    combinedBlocks[0].selected = readSelected(state.selected);
    useCombinedBlock('block_1');
    return;
  }

  const blocks = [];
  state.blocks.forEach(saved => {
    if(!saved || typeof saved.id !== 'string' || !/^block_\d+$/.test(saved.id) || blocks.some(b => b.id === saved.id)) return;
    const name = (typeof saved.name === 'string' && saved.name.trim()) ? saved.name.substring(0, 50) : `Block ${blocks.length + 1}`;
    blocks.push({ id: saved.id, name: name, selected: readSelected(saved.selected) });
  });
  if(blocks.length === 0) return;
  combinedBlocks = blocks;
  useCombinedBlock(blocks.some(b => b.id === state.currentBlockId) ? state.currentBlockId : blocks[0].id);
}

resetCombinedBlocks();
