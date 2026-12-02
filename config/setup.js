// ==================== DOM EVENT SETUP ====================
// setupLive wires DOM input elements to calculate() and saveCurrentScreenData().

function setupLive(){
  // Note: panelType is NOT included here because it has its own handler that calls resetCalculator()
  // Note: canvasX and canvasY have their own handler below to properly move screens
  const liveIds = ['processor','powerType','panelsWide','panelsHigh','voltage','breaker','phase','maxPanelsPerCircuit','maxPanelsPerData','dataStartDir','showArrows','canvasSize','wallWidth','wallHeight','frameRate','bitDepth','redundancy','customCanvasWidth','customCanvasHeight','addCB5HalfRow'];

  liveIds.forEach(id => {
    const el = document.getElementById(id);
    if(!el) {
      return;
    }

    // Add event listener to trigger canvas update when value changes. A custom canvas size
    // applies once it is committed (Enter / Done / leaving the field), never mid-typing
    const eventType = (el.type === 'checkbox' || el.tagName === 'SELECT' ||
      id === 'customCanvasWidth' || id === 'customCanvasHeight') ? 'change' : 'input';
    el.addEventListener(eventType, function() {
      // Update current screen data when inputs change
      saveCurrentScreenData();
      // Trigger recalculation which will update all views including canvas
      calculate();
    });
  });

  // Special handler for canvasX and canvasY inputs - moves selected or current screen
  const canvasXInput = document.getElementById('canvasX');
  const canvasYInput = document.getElementById('canvasY');

  function handleCanvasPositionChange() {
    const newX = parseInt(canvasXInput.value) || 0;
    const newY = parseInt(canvasYInput.value) || 0;

    // Determine which screen to move - selected screen takes priority
    const screenToMove = selectedCanvasScreenId || currentScreenId;

    const moveItem = (typeof canvasItem === 'function') ? canvasItem(screenToMove) : screens[screenToMove];
    if(moveItem) {
      // Update the screen's (or split part's) position
      moveItem.data.canvasX = newX;
      moveItem.data.canvasY = newY;

      // If moving the current screen, also update global offset variables
      if(screenToMove === currentScreenId) {
        canvasOffsetX = newX;
        canvasOffsetY = newY;
      }

      // Save undo state
      saveState();

      // Redraw canvas view
      showCanvasView();

      // Redraw selection highlight if there's a selected screen
      if(selectedCanvasScreenId) {
        drawSelectionHighlight();
        updateCanvasInfoDisplay();
      }
    }
  }

  if(canvasXInput) {
    canvasXInput.addEventListener('input', handleCanvasPositionChange);
  }
  if(canvasYInput) {
    canvasYInput.addEventListener('input', handleCanvasPositionChange);
  }
}

