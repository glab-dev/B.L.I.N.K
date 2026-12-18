import { test, expect } from '../fixtures/base';
import { AppHelpers } from '../helpers/app-helpers';
import { CanvasHelpers } from '../helpers/canvas-helpers';

// From 1100px wide the Combined layouts sit behind tabs, one showing at a time: open the one a
// test uses. Narrower windows show them all and have no tab bar.
async function openCombinedTab(page: any, tab: string) {
  const tabs = page.locator('#combinedLayoutTabs');
  if (await tabs.isVisible()) await tabs.locator(`[data-tab="${tab}"]`).click();
}

/**
 * Comprehensive Test: Combined View
 * Tests combined view interactions: screen toggles, canvases, zoom, cabling, specs, gear list.
 */
test.describe('Combined View @comprehensive @desktop', () => {
  test.beforeEach(async ({ page, navigation }) => {
    // Set up with 2 screens
    await AppHelpers.setupAppWithDimensions(page, 4, 3);
    // Add second screen via evaluate (more reliable than clicking button)
    await page.evaluate('addNewScreen()');
    await page.waitForTimeout(300);
    await page.locator('#panelsWide').fill('3');
    await page.locator('#panelsHigh').fill('2');
    await page.locator('#panelsHigh').blur();
    await page.waitForTimeout(500);

    await navigation.switchToCombined();
    await page.waitForTimeout(500);

    // Screens start unselected — select all so combined view renders
    await page.evaluate(() => {
      Object.keys(screens).forEach(id => {
        if (!combinedSelectedScreens.has(id)) {
          toggleCombinedScreen(id);
        }
      });
    });
    await page.waitForTimeout(500);
  });

  test('should display combined view with screen toggles', async ({ page }) => {
    await expect(page.locator('#combinedContainer')).toBeVisible();
    await expect(page.locator('#combinedScreenToggles')).toBeVisible();
    // Should have toggle buttons for screens
    const toggles = page.locator('#combinedScreenToggles button');
    const count = await toggles.count();
    expect(count).toBeGreaterThanOrEqual(2);
  });

  test('should render combined standard canvas', async ({ page }) => {
    const canvas = page.locator('#combinedStandardCanvas');
    await canvas.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const drawn = await CanvasHelpers.isCanvasDrawn(canvas);
    expect(drawn).toBe(true);
  });

  test('should render combined power canvas', async ({ page }) => {
    const canvas = page.locator('#combinedPowerCanvas');
    await canvas.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const drawn = await CanvasHelpers.isCanvasDrawn(canvas);
    expect(drawn).toBe(true);
  });

  test('should render combined data canvas', async ({ page }) => {
    const canvas = page.locator('#combinedDataCanvas');
    await canvas.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const drawn = await CanvasHelpers.isCanvasDrawn(canvas);
    expect(drawn).toBe(true);
  });

  test('should render combined structure canvas', async ({ page }) => {
    const canvas = page.locator('#combinedStructureCanvas');
    await canvas.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    const drawn = await CanvasHelpers.isCanvasDrawn(canvas);
    expect(drawn).toBe(true);
  });

  test('should toggle screen visibility in combined view', async ({ page }) => {
    // Get the screen ID from the first toggle button
    const firstToggle = page.locator('#combinedScreenToggles button').first();
    const screenId = await firstToggle.getAttribute('data-screen-id');
    expect(screenId).toBeTruthy();

    // Screens are selected in beforeEach — verify it starts selected
    const startSelected = await page.evaluate(`combinedSelectedScreens.has('${screenId}')`);
    expect(startSelected).toBe(true);

    // Toggle OFF (deselect)
    await page.evaluate(`toggleCombinedScreen('${screenId}')`);
    await page.waitForTimeout(500);

    // Verify screen was removed from selection
    const isSelected = await page.evaluate(`combinedSelectedScreens.has('${screenId}')`);
    expect(isSelected).toBe(false);

    // Toggle back ON (re-select)
    await page.evaluate(`toggleCombinedScreen('${screenId}')`);
    await page.waitForTimeout(500);
    const isSelectedAgain = await page.evaluate(`combinedSelectedScreens.has('${screenId}')`);
    expect(isSelectedAgain).toBe(true);
  });

  test('should reset positions', async ({ page, combinedView }) => {
    await combinedView.resetPositions();
    // Should not error
    await page.waitForTimeout(300);
    const canvas = page.locator('#combinedStandardCanvas');
    const drawn = await CanvasHelpers.isCanvasDrawn(canvas);
    expect(drawn).toBe(true);
  });

  test('should toggle manual adjust mode', async ({ page, combinedView }) => {
    await combinedView.toggleManualAdjust(true);
    await expect(page.locator('#manualAdjustBtn')).toHaveClass(/active/);

    await combinedView.toggleManualAdjust(false);
    await expect(page.locator('#manualAdjustBtn')).not.toHaveClass(/active/);
  });

  test('should zoom combined view via input', async ({ page, combinedView }) => {
    await combinedView.setZoom(150);
    await expect(combinedView.zoomInput).toHaveValue('150');
  });

  test('should display combined cabling section', async ({ page }) => {
    await openCombinedTab(page, 'cabling');
    await expect(page.locator('#combinedCablingContainer')).toBeVisible();
    // The combined cabling view is read-only now — its own inputs were removed, cabling is
    // edited per screen on the Cable tab — so assert the assembled content instead.
    await expect(page.locator('#combinedCablingContent')).toBeVisible();
  });

  test('should display combined specs section', async ({ page }) => {
    const specsContainer = page.locator('#combinedSpecsContainer');
    await specsContainer.scrollIntoViewIfNeeded();
    await expect(specsContainer).toBeVisible();
    // Wait for specs content to be populated
    await page.waitForFunction(
      () => (document.getElementById('combinedSpecsContent')?.innerHTML.length ?? 0) > 0,
      null,
      { timeout: 5000 }
    );
    const html = await page.locator('#combinedSpecsContent').innerHTML();
    expect(html.length).toBeGreaterThan(0);
  });

  test('should toggle combined power type', async ({ page }) => {
    const avgBtn = page.locator('#combinedPowerAvgBtn');
    const maxBtn = page.locator('#combinedPowerMaxBtn');

    // Check if the buttons exist (they may be conditionally shown)
    if (await avgBtn.isVisible()) {
      await avgBtn.click();
      await page.waitForTimeout(200);
      await expect(avgBtn).toHaveClass(/active/);

      await maxBtn.click();
      await page.waitForTimeout(200);
      await expect(maxBtn).toHaveClass(/active/);
    }
  });

  test('should display combined gear list', async ({ page }) => {
    const gearContent = page.locator('#combinedGearListContent');
    await gearContent.scrollIntoViewIfNeeded();
    // Wait for gear list to be populated
    await page.waitForFunction(
      () => (document.getElementById('combinedGearListContent')?.innerHTML.length ?? 0) > 0,
      null,
      { timeout: 5000 }
    );
    const html = await gearContent.innerHTML();
    expect(html.length).toBeGreaterThan(0);
  });

  test.describe('arranged screens', () => {
    // Each screen's place in panel units, as drawn on the standard layout
    const placesOf = (page) => page.evaluate(() =>
      Object.fromEntries(combinedHitGeometry.combinedStandardCanvas.map(e => [e.screenId, [
        Math.round((e.screenX - 20) / e.panelWidth * 100) / 100,
        Math.round((e.screenY - combinedTopPadding) / e.panelWidth * 100) / 100
      ]])));

    test.beforeEach(async ({ page }) => {
      await page.evaluate(() => toggleManualAdjust());
      const canvas = page.locator('#combinedStandardCanvas');
      await canvas.scrollIntoViewIfNeeded();
      const from = await page.evaluate(() => {
        const c = document.getElementById('combinedStandardCanvas') as HTMLCanvasElement;
        const r = c.getBoundingClientRect();
        const e = combinedHitGeometry.combinedStandardCanvas[1];
        const scale = r.width / c.width;
        return { x: r.left + (e.screenX + 6) * scale, y: r.top + (e.screenY + 6) * scale };
      });
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 50, from.y + 60, { steps: 5 });
      await page.mouse.up();
    });

    test('stay put when a screen is added, with Manual Adjust on or off', async ({ page }) => {
      const before = await placesOf(page);
      expect(before.screen_2[1]).toBeGreaterThan(0);

      for (const manual of [true, false]) {
        await page.evaluate((m) => {
          if (combinedManualAdjust !== m) toggleManualAdjust();
          const id = 'screen_' + (screenIdCounter + 1);
          addNewScreen();
          document.getElementById('panelsWide').value = '30';
          document.getElementById('panelsHigh').value = '2';
          saveCurrentScreenData();
          toggleCombinedScreen(id);
        }, manual);
        const after = await placesOf(page);
        expect(after.screen_1).toEqual(before.screen_1);
        expect(after.screen_2).toEqual(before.screen_2);
      }
    });

    test('keep their places through save and reload', async ({ page }) => {
      const before = await placesOf(page);
      await page.evaluate(() => {
        const config = JSON.parse(JSON.stringify(buildCurrentConfig()));
        resetCombinedPositions();
        applyConfiguration(config, undefined, { quiet: true });
      });
      await expect.poll(() => placesOf(page)).toEqual(before);
    });

    test('are drawn in the same place on the power and data layouts', async ({ page }) => {
      const same = await page.evaluate(() => {
        const at = (id) => JSON.stringify(combinedHitGeometry[id].map(e => [e.screenId, e.screenX, e.screenY]));
        return at('combinedStandardCanvas') === at('combinedPowerCanvas') && at('combinedPowerCanvas') === at('combinedDataCanvas');
      });
      expect(same).toBe(true);
    });
  });

  test.describe('block tabs', () => {
    const tabs = (page) => page.locator('#combinedTabsContainer .screen-tab');

    test('start with one block and leave the screen tabs ungrouped', async ({ page }) => {
      await expect(tabs(page)).toHaveCount(1);
      await expect(tabs(page).first()).toContainText('Block 1');
      await expect(page.locator('.screen-tab-group')).toHaveCount(0);
    });

    test('move a screen between blocks, and keep its ports when switching tabs', async ({ page }) => {
      const ports = () => page.evaluate(() =>
        JSON.stringify([...buildDataPortPlan().perScreen].map(([id, lines]) => [id, [...lines]]).sort()));

      await page.locator('#combinedTabsContainer .screen-tab-add').click();
      await expect(tabs(page)).toHaveCount(2);
      const second = page.locator('#combinedScreenToggles button[data-screen-id="screen_2"]');
      await expect(second).toContainText('Block 1');
      await second.click();

      expect(await page.evaluate(() => combinedBlocks.map(b => [...b.selected]))).toEqual([['screen_1'], ['screen_2']]);
      const before = await ports();
      await tabs(page).first().locator('.screen-tab-name').click();
      expect(await page.evaluate(() => currentCombinedBlockId)).toBe('block_1');
      expect(await ports()).toBe(before);
    });

    test('keep Share Distro on for every block', async ({ page }) => {
      await page.evaluate(() => {
        addCombinedBlock();
        toggleCombinedScreen('screen_2');
        toggleCombinedShareDistro();
      });
      expect(await page.evaluate(() => Object.values(screens).every((s: any) => s.data.sharedDistro))).toBe(true);
    });

    test('survive save and reload, and undo', async ({ page }) => {
      await page.evaluate(() => { addCombinedBlock(); toggleCombinedScreen('screen_2'); combinedBlocks[1].name = 'North Scaff'; });
      const saved = await page.evaluate(() => JSON.stringify(buildCurrentConfig().combinedView));
      await page.evaluate(() => {
        const config = JSON.parse(JSON.stringify(buildCurrentConfig()));
        resetCombinedBlocks();
        applyConfiguration(config, undefined, { quiet: true });
      });
      expect(await page.evaluate(() => JSON.stringify(buildCurrentConfig().combinedView))).toBe(saved);

      await page.evaluate(() => deleteCombinedBlock('block_2'));
      await expect(tabs(page)).toHaveCount(1);
      await page.evaluate(() => undo());
      await expect(tabs(page)).toHaveCount(2);
      await expect(tabs(page).nth(1)).toContainText('North Scaff');
    });

    test('group the Complex screen tabs, folded except the open screen', async ({ page, navigation }) => {
      await page.evaluate(() => { addCombinedBlock(); toggleCombinedScreen('screen_2'); switchAppMode('complex'); switchToScreen('screen_1'); });
      const groups = page.locator('#screenTabsContainer .screen-tab-group');
      await expect(groups).toHaveCount(2);
      await expect(page.locator('#screenTabsContainer .screen-tab')).toHaveCount(1);
      await groups.nth(1).click();
      await expect(page.locator('#screenTabsContainer .screen-tab')).toHaveCount(2);
      await groups.nth(1).click();
      await expect(page.locator('#screenTabsContainer .screen-tab')).toHaveCount(1);
    });

    test('group the Cable tab screens the same way', async ({ page }) => {
      await page.evaluate(() => { addCombinedBlock(); toggleCombinedScreen('screen_2'); switchAppMode('complex'); switchToScreen('screen_1'); switchAppMode('gear'); });
      const strip = page.locator('#gearScreenToggles');
      await expect(strip.locator('.screen-tab-group')).toHaveCount(2);
      await expect(strip.locator('.screen-tab')).toHaveCount(1);
      await strip.locator('.screen-tab-group').nth(1).click();
      await strip.locator('.screen-tab').nth(1).click();
      expect(await page.evaluate(() => (window as any).eval('gearActiveScreenId'))).toBe('screen_2');
      await strip.locator('.screen-tab-group').nth(1).click();
      await expect(strip.locator('.screen-tab-group').nth(1)).toHaveAttribute('aria-expanded', 'false');
      await page.evaluate(() => switchAppMode('complex'));
      await expect(strip).toBeHidden();
    });

    test('close the block holding the open screen', async ({ page }) => {
      await page.evaluate(() => { addCombinedBlock(); toggleCombinedScreen('screen_2'); switchAppMode('complex'); switchToScreen('screen_2'); });
      const group = page.locator('#screenTabsContainer .screen-tab-group').nth(1);
      await expect(group).toHaveAttribute('aria-expanded', 'true');
      await group.click();
      await expect(group).toHaveAttribute('aria-expanded', 'false');
      await group.click();
      await expect(group).toHaveAttribute('aria-expanded', 'true');
      await group.click();
      await expect(group).toHaveAttribute('aria-expanded', 'false');
    });

    test('put the open block on the bottom row on phones', async ({ page, isMobile }) => {
      await page.evaluate(() => { addCombinedBlock(); toggleCombinedScreen('screen_2'); switchAppMode('complex'); switchToScreen('screen_1'); });
      const groups = page.locator('#screenTabsContainer .screen-tab-group');
      const top = async (i: number) => (await groups.nth(i).boundingBox())!.y;
      if (isMobile) expect(await top(0)).toBeGreaterThan(await top(1));
      else expect(await top(0)).toBe(await top(1));
      await groups.nth(0).click(); // all closed: back in order
      expect(await top(0)).toBe(await top(1));
      expect((await groups.nth(0).boundingBox())!.x).toBeLessThan((await groups.nth(1).boundingBox())!.x);
    });

    test('put the Complex screen tabs under the block names, with no group for screens in no block', async ({ page }) => {
      await page.evaluate(() => {
        addCombinedBlock();
        toggleCombinedScreen('screen_2');
        switchAppMode('complex');
        addNewScreen(); // screen_3, in no block
        switchToScreen('screen_1');
      });
      const strip = page.locator('#screenTabsContainer');
      await expect(strip.locator('.screen-tab-group')).toHaveCount(2);
      await expect(strip.locator('[data-screen-id="screen_3"]')).toBeVisible();
      const lastGroup = await strip.locator('.screen-tab-group').last().boundingBox();
      const tabs = await strip.locator('.screen-tab').all();
      expect(tabs.length).toBe(2);
      for (const tab of tabs) expect((await tab.boundingBox())!.y).toBeGreaterThan(lastGroup!.y + 20);
    });
  });

  for (const layout of ['Power', 'Data', 'Structure']) {
    test(`should zoom the ${layout} layout on its own`, async ({ page }) => {
      const widths = () => page.evaluate(() => ['Standard', 'Power', 'Data', 'Structure']
        .map(k => (document.getElementById(`combined${k}Canvas`) as HTMLCanvasElement).width));
      const index = ['Standard', 'Power', 'Data', 'Structure'].indexOf(layout);
      const before = await widths();
      await openCombinedTab(page, layout.toLowerCase());
      await page.locator(`#combined${layout}ZoomInput`).fill('150');
      await page.locator(`#combined${layout}ZoomInput`).press('Tab');
      const after = await widths();
      expect(after[index]).toBeCloseTo(before[index] * 1.5, -1);
      after.forEach((w, i) => { if (i !== index) expect(w).toBe(before[i]); });
    });
  }

  test('should move a screen down on Power and Data when its name would sit on the one above', async ({ page }) => {
    const tops = (id: string) => page.evaluate(id => {
      const g = (window as any).eval('combinedHitGeometry')[id];
      return g.map((e: any) => ({ top: e.screenY, bottom: e.screenY + e.geo.totalH, left: e.screenX }));
    }, id);
    const place = (x: number) => page.evaluate(x => {
      (window as any).eval(`combinedScreenPositions = { screen_1: { x: 0, y: 0 }, screen_2: { x: ${x}, y: combinedBoxUnits('screen_1').h + 0.1 } }; renderCombinedView()`);
    }, x);
    // Screen 2 goes just under screen 1 (4 panels wide), then at the same height but clear of it
    await place(0);
    for (const id of ['combinedPowerCanvas', 'combinedDataCanvas']) {
      const [a, b] = await tops(id);
      expect(b.top - a.bottom).toBeGreaterThanOrEqual(23.9);
      expect(b.left).toBe(a.left);
    }
    const [sa, sb] = await tops('combinedStandardCanvas');
    expect(sb.top - sa.bottom).toBeLessThan(10);
    await place(5);
    for (const id of ['combinedPowerCanvas', 'combinedDataCanvas']) {
      const [a, b] = await tops(id);
      expect(b.top - a.bottom).toBeLessThan(10);
    }
  });

  test.describe('circuits joined across screens', () => {
    // Circuit and SOCA numbers as drawn, and what each screen counts
    const power = (page) => page.evaluate(() => (window as any).eval(`({
      one: joinedPowerMaps('screen_1') ? joinedPowerMaps('screen_1').circuit.get('0,0') : null,
      two: joinedPowerMaps('screen_2') ? joinedPowerMaps('screen_2').circuit.get('0,0') : null,
      runs: circuitRuns.length,
      socas: ['screen_1', 'screen_2'].map(id => screens[id].calculatedData.socaCount),
      shared: ['screen_1', 'screen_2'].map(id => !!screens[id].data.sharedDistro)
    })`));
    const select = (page, refs: string[]) => page.evaluate(refs => {
      const w = window as any;
      w.useCombinedSelection('combinedPowerCanvas');
      w.eval(`combinedSelectedPanels.clear(); ${JSON.stringify(refs)}.forEach(r => combinedSelectedPanels.add(r))`);
    }, refs);
    const menuOnPanel = async (page, screenId: string) => {
      const canvas = page.locator('#combinedPowerCanvas');
      await canvas.scrollIntoViewIfNeeded();
      await page.evaluate(id => {
        const w = window as any;
        const entry = w.eval('combinedHitGeometry').combinedPowerCanvas.find((e: any) => e.screenId === id);
        w.showCombinedPanelContextMenu(200, 200, { screenId: id, screen: entry.screen, data: entry.data, col: 0, row: 0, key: '0,0' }, 'power');
      }, screenId);
    };
    const refs = ['screen_1:0,0', 'screen_1:0,1', 'screen_2:0,0'];

    test('should join panels on two screens, undo it and reset it', async ({ page }) => {
      expect((await power(page)).runs).toBe(0);
      await select(page, refs);
      await menuOnPanel(page, 'screen_1');
      await page.getByText('Join as One Circuit').click();
      let now = await power(page);
      expect(now.runs).toBe(1);
      expect(now.one).toBe(now.two);
      expect(now.shared).toEqual([true, true]);
      expect(now.socas).toEqual([1, 0]); // one SOCA feeds both, counted once

      await page.waitForTimeout(600);
      await page.evaluate(() => (window as any).undo());
      await page.waitForTimeout(1000);
      now = await power(page);
      expect(now.runs).toBe(0);
      expect(now.socas).toEqual([1, 1]);

      await page.evaluate(() => (window as any).redo());
      await page.waitForTimeout(1000);
      expect((await power(page)).runs).toBe(1);

      await select(page, refs);
      await menuOnPanel(page, 'screen_1');
      await page.getByText('Reset selected panels').click();
      now = await power(page);
      expect(now.runs).toBe(0);
      expect(now.socas).toEqual([1, 1]);
    });

    test('should refuse more panels than a circuit holds', async ({ page }) => {
      await page.evaluate(() => (window as any).eval(`Object.values(screens).forEach(s => { s.data.maxPanelsPerCircuit = '2'; });
        document.getElementById('maxPanelsPerCircuit').value = '2'; calculate()`));
      await select(page, refs);
      await menuOnPanel(page, 'screen_1');
      await page.getByText('Join as One Circuit').click();
      await expect(page.getByText('max per circuit is 2')).toBeVisible();
      expect((await power(page)).runs).toBe(0);
    });

    test('should start each block on a fresh SOCA and survive save and load', async ({ page }) => {
      await page.evaluate(() => {
        const w = window as any;
        w.eval(`joinCombinedPanels(['screen_1:0,0', 'screen_1:1,0'], null, null)`);
        w.addCombinedBlock();
        w.toggleCombinedScreen('screen_2'); // moves it to Block 2
      });
      const socas = () => page.evaluate(() => (window as any).eval(`['screen_1', 'screen_2'].map(id => joinedPowerMaps(id).soca.get('0,0'))`));
      expect(await socas()).toEqual([1, 2]);
      await page.evaluate(() => (window as any).eval('applyConfiguration(JSON.parse(JSON.stringify(buildCurrentConfig())))'));
      await page.waitForTimeout(1000);
      expect(await socas()).toEqual([1, 2]);
    });
  });

  test.describe('data lines drawn across screens', () => {
    const evalIn = (page, code: string) => page.evaluate(code => (window as any).eval(code), code);
    // Where a panel is on the page, scrolled into view
    const panelAt = (page, screenId: string, col: number, row: number) => page.evaluate(([id, c, r]) => {
      const canvas = document.getElementById('combinedDataCanvas') as HTMLCanvasElement;
      canvas.scrollIntoView({ block: 'center' });
      const rect = canvas.getBoundingClientRect();
      const scale = rect.width / canvas.width;
      const e = (window as any).eval('combinedHitGeometry').combinedDataCanvas.find((x: any) => x.screenId === id);
      return { x: rect.left + (e.screenX + (Number(c) + 0.5) * e.panelWidth) * scale,
               y: rect.top + (e.screenY + e.geo.rowY(r) + e.geo.rowH(r) / 2) * scale };
    }, [screenId, col, row] as [string, number, number]);
    // Drawn lines run on screens set to Manual on the Combined data layout
    const manual = (page) => evalIn(page, `['screen_1', 'screen_2'].forEach(id => { screens[id].data.combinedDataManual = true; }); invalidateJoinedRuns()`);

    test('should draw one line through two screens on one port', async ({ page, isMobile }) => {
      test.skip(!!isMobile, 'mouse drawing');
      await openCombinedTab(page, 'data');
      await page.locator('#combinedDataManualBtn').click();
      const down = await panelAt(page, 'screen_1', 0, 0);
      const to = await panelAt(page, 'screen_1', 0, 2);
      await page.mouse.move(down.x, down.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y); // one jump: the panel between is filled in
      await page.mouse.up();
      await page.waitForTimeout(300);
      const next = await panelAt(page, 'screen_2', 0, 0);
      await page.mouse.click(next.x, next.y);
      await page.waitForTimeout(300);
      expect(await evalIn(page, `dataRuns.map(r => r.panels.join(' '))`)).toEqual(['screen_1:0,0 screen_1:0,1 screen_1:0,2 screen_2:0,0']);
      await expect(page.locator('#combinedDrawInfo')).toContainText('4 of');

      // Both screens are on the same port, and only the first counts the line. The panels not
      // drawn through keep each screen's own lines from its Data layout
      const state = await evalIn(page, `(() => {
        const plan = buildDataPortPlan();
        const dest = id => { const d = plan.perScreen.get(id).get([...drawnLineNumbers(id).keys()][0]); return [d.proc, d.box, d.port].join(); };
        return { same: dest('screen_1') === dest('screen_2'),
                 lines: ['screen_1', 'screen_2'].map(id => screens[id].calculatedData.dataLines) };
      })()`);
      expect(state).toEqual({ same: true, lines: [2, 1] });

      await page.waitForTimeout(500);
      await evalIn(page, 'undo()');
      await page.waitForTimeout(1000);
      expect(await evalIn(page, 'dataRuns[0].panels.length')).toBe(3);
    });

    test('should draw each line on the picked port, and start the next on another port', async ({ page, isMobile }) => {
      test.skip(!!isMobile, 'mouse drawing');
      await openCombinedTab(page, 'data');
      const ports = `['screen_1', 'screen_2'].map(id => [...buildDataPortPlan().perScreen.get(id).values()].map(d => d.port).join())`;
      const before = await evalIn(page, ports);
      await page.locator('#combinedDataManualBtn').click();
      await expect(page.locator('#combinedDataLinePicker')).toBeVisible();
      // Ports 1 and 2 carry the screens' own lines: they can't be picked, so drawing starts on 3
      await expect(page.locator('#combinedDataLineChips button', { hasText: /^1$/ })).toBeDisabled();
      await expect(page.locator('#combinedDataLineChips button', { hasText: /^2$/ })).toBeDisabled();
      await expect(page.locator('#combinedDataLineChips button.active')).toHaveText('3');

      let p = await panelAt(page, 'screen_1', 0, 0);
      await page.mouse.click(p.x, p.y);
      p = await panelAt(page, 'screen_1', 0, 1);
      await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(300);
      await page.locator('#combinedDataLineChips button', { hasText: /^4$/ }).click();
      p = await panelAt(page, 'screen_2', 0, 0);
      await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(300);

      expect(await evalIn(page, `dataRuns.map(r => [r.panels.join(' '), r.dest && r.dest.port])`)).toEqual([
        ['screen_1:0,0 screen_1:0,1', 3], ['screen_2:0,0', 4]
      ]);
      // The screens' own lines stay on their ports
      expect((await evalIn(page, ports)).map((list: string) => list.split(',')[0])).toEqual(before.map((list: string) => list.split(',')[0]));
      // Each port shows its count, and each screen's own lines cover the rest
      await expect(page.locator('#combinedDataLineChips .free-data-port-count').nth(2)).toHaveText(/^2\//);
      expect(await evalIn(page, `['screen_1', 'screen_2'].map(id => screens[id].calculatedData.dataLines)`)).toEqual([2, 2]);

      // Clear Line takes the picked port's line off
      await page.locator('#combinedDataPathClearBtn').click();
      expect(await evalIn(page, `dataRuns.length`)).toBe(1);
    });

    test('should fill the panels a drag skips and snake up the next column', async ({ page, isMobile }) => {
      test.skip(!!isMobile, 'mouse drawing');
      await openCombinedTab(page, 'data');
      await page.locator('#combinedDataManualBtn').click();
      // One quick move down column 1 of screen 1, then across into column 2
      let p = await panelAt(page, 'screen_1', 0, 0);
      await page.mouse.move(p.x, p.y);
      await page.mouse.down();
      p = await panelAt(page, 'screen_1', 0, 2);
      await page.mouse.move(p.x, p.y);
      p = await panelAt(page, 'screen_1', 1, 2);
      await page.mouse.move(p.x, p.y, { steps: 3 });
      await page.mouse.up();
      await page.waitForTimeout(300);
      expect(await evalIn(page, `dataRuns.map(r => r.panels.join(' '))`)).toEqual([
        'screen_1:0,0 screen_1:0,1 screen_1:0,2 screen_1:1,2 screen_1:1,1 screen_1:1,0'
      ]);

      // A press away from the line's end starts the next line on the next free port
      p = await panelAt(page, 'screen_1', 3, 0);
      await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(300);
      expect(await evalIn(page, `dataRuns.map(r => [r.panels.length, r.dest.port])`)).toEqual([[6, 3], [1, 4]]);
    });

    test('should keep drawn lines but not use them on Automatic', async ({ page }) => {
      await manual(page);
      await evalIn(page, `startDataRun(['screen_1:0,0', 'screen_1:0,1', 'screen_2:0,0'], null); recalculateCombinedScreens(Object.keys(screens))`);
      const drawn = `[[...drawnLineNumbers('screen_1').keys()].length, dataRuns.length]`;
      expect(await evalIn(page, drawn)).toEqual([1, 1]);

      await openCombinedTab(page, 'data');
      await page.locator('#combinedDataAutoBtn').click();
      expect(await evalIn(page, drawn)).toEqual([0, 1]);
      expect(await evalIn(page, `screens.screen_1.calculatedData.dataLines`)).toBeGreaterThan(0); // the app's lines
      await expect(page.locator('#combinedDataLinePicker')).toBeHidden();

      await page.locator('#combinedDataManualBtn').click();
      expect(await evalIn(page, drawn)).toEqual([1, 1]);
    });

    test('should cable a whole line once and keep it through save and load', async ({ page }) => {
      await manual(page);
      const everything = `(() => { const keys = id => { const d = screens[id].data; const out = [];
        for(let c = 0; c < d.panelsWide; c++) for(let r = 0; r < d.panelsHigh; r++) out.push(id + ':' + c + ',' + (c % 2 ? d.panelsHigh - 1 - r : r)); return out; };
        startDataRun(keys('screen_1').concat(keys('screen_2')), null); recalculateCombinedScreens(Object.keys(screens)); })()`;
      const cables = `['screen_1', 'screen_2'].map(id => { const c = calculateCabling(id);
        return [c.dataCables.filter(x => !x.backup).length, c.dataCables.filter(x => x.backup).length]; })`;
      await evalIn(page, everything);
      const before = await evalIn(page, cables);
      expect(before[0][0]).toBe(1); // main at the start
      expect(before[1][0]).toBe(0);
      expect(before[0][1]).toBe(0); // backup, if any, at the end

      // One cable from screen to screen, listed on its own and editable
      const links = `buildGearListData(Object.keys(screens)).betweenScreens.items.map(i => [i.qty, i.kind])`;
      expect(await evalIn(page, links)).toEqual([[1, 'data']]);
      const input = page.locator('#combinedGearListContent input[data-spare-key^="link:block_1:cat6:"]').first();
      await expect(input).toHaveCount(1);
      await input.evaluate((el: HTMLInputElement) => { el.value = '4'; (window as any).updateSpareOverride(el); });
      expect(await evalIn(page, `buildGearListData(Object.keys(screens)).betweenScreens.items.reduce((s, i) => s + i.qty, 0)`)).toBe(5);
      await evalIn(page, 'applyConfiguration(JSON.parse(JSON.stringify(buildCurrentConfig())))');
      await page.waitForTimeout(1000);
      expect(await evalIn(page, cables)).toEqual(before);
      expect(await evalIn(page, `buildGearListData(Object.keys(screens)).betweenScreens.items.reduce((s, i) => s + i.qty, 0)`)).toBe(5);
    });

    test('should turn a drawn line round with Flip, keeping its number and port', async ({ page }) => {
      await manual(page);
      await evalIn(page, `Object.values(screens).forEach(s => { s.data.redundancy = true; }); redundancyEnabled = true;
        startDataRun(['screen_1:0,0', 'screen_1:0,1', 'screen_2:0,0', 'screen_2:0,1'], null); recalculateCombinedScreens(Object.keys(screens))`);
      const state = `['screen_1', 'screen_2'].map(id => {
        const [line] = [...drawnLineNumbers(id).keys()];
        const ep = screenDataLineDestinations(screens[id].data).endpoints.find(e => e.line === line);
        const at = p => p ? p.c + ',' + p.r : null;
        return { main: at(ep.main), backup: at(ep.backup), number: dataLineDisplayNumber(id, line), port: dataPortLinePortMap(id).get(line), flip: !!screens[id].data.dataFlip };
      })`;
      const drawn = await evalIn(page, state);
      expect(drawn.map((s: any) => [s.main, s.backup])).toEqual([['0,0', null], [null, '0,1']]);
      const flipped = drawn.map((s: any) => ({ ...s, main: s.backup, backup: s.main, flip: true }));

      await openCombinedTab(page, 'data');
      await page.locator('#combinedDataFlipBtn').click();
      expect(await evalIn(page, state)).toEqual(flipped);
      await page.locator('#combinedDataFlipBtn').click();
      expect(await evalIn(page, state)).toEqual(drawn);

      // In Complex, from either of its screens
      await evalIn(page, `switchAppMode('complex'); switchToScreen('screen_2'); toggleDataFlip()`);
      expect(await evalIn(page, state)).toEqual(flipped);
      await evalIn(page, `switchToScreen('screen_1'); toggleDataFlip()`);
      expect(await evalIn(page, state)).toEqual(drawn);
    });

    test('should label the panels with ports, in one size on every screen and with redundancy on or off', async ({ page }) => {
      await manual(page);
      const labels = (redundancy: boolean) => evalIn(page, `(() => {
        Object.values(screens).forEach(s => Object.assign(s.data, { processor: 'Brompton_S8', redundancy: ${redundancy}, dataLineLabels: true }));
        document.getElementById('processor').value = 'Brompton_S8';
        redundancyEnabled = ${redundancy};
        dataLineLabelsEnabled = true;
        dataUnitLabelsEnabled = false;
        calculate();
        const ctx = document.getElementById('combinedDataCanvas').getContext('2d');
        const seen = [];
        ctx.strokeText = function(text) { if(/^[0-9]+B?$/.test(text)) seen.push([text, ctx.font]); };
        redrawCombinedCanvas('combinedDataCanvas');
        delete ctx.strokeText;
        return { texts: seen.map(s => s[0]).sort(), fonts: [...new Set(seen.map(s => s[1]))] };
      })()`);
      await evalIn(page, `dataRuns = []; ['screen_1', 'screen_2'].forEach(id => { const d = screens[id].data; const keys = [];
        for(let c = 0; c < d.panelsWide; c++) for(let r = 0; r < d.panelsHigh; r++) keys.push(id + ':' + c + ',' + (c % 2 ? d.panelsHigh - 1 - r : r));
        startDataRun(keys, null); }); recalculateCombinedScreens(Object.keys(screens))`);
      // An S8 loops each main back to the port after it
      const on = await labels(true);
      expect(on.texts).toEqual(['1', '2B', '3', '4B']);
      expect(on.fonts.length).toBe(1);
      const off = await labels(false);
      expect(off.texts).toEqual(['1', '2']);
      expect(off.fonts).toEqual(on.fonts);
    });

    test('should let each block follow its own redundancy setting', async ({ page }) => {
      await manual(page);
      // Two lines on each screen, on S8s: four mains with backups fit on one
      await evalIn(page, `Object.values(screens).forEach(s => Object.assign(s.data, { processor: 'Brompton_S8', redundancy: true }));
        document.getElementById('processor').value = 'Brompton_S8'; redundancyEnabled = true;
        ['screen_1', 'screen_2'].forEach(id => [0, 1].forEach(c => startDataRun([id + ':' + c + ',0', id + ':' + c + ',1'], null)));
        ['screen_1', 'screen_2'].forEach(id => { const d = screens[id].data; const keys = new Set();
          for(let c = 0; c < d.panelsWide; c++) for(let r = 0; r < d.panelsHigh; r++) if(c > 1 || r > 1) keys.add(c + ',' + r);
          d.deletedPanels = keys; if(id === currentScreenId) deletedPanels = new Set(keys); });
        recalculateCombinedScreens(Object.keys(screens)); addCombinedBlock(); toggleCombinedScreen('screen_2')`);
      const ports = `['screen_1', 'screen_2'].map(id => [...buildDataPortPlan().perScreen.get(id).values()].map(d => [d.proc, d.port, d.backup && d.backup.port]))`;
      const processors = `buildGearListData(Object.keys(screens)).processorGroups.Brompton_S8.processorCount`;
      const bothOn = [[[1, 1, 2], [1, 3, 4]], [[1, 5, 6], [1, 7, 8]]];
      expect(await evalIn(page, ports)).toEqual(bothOn);

      await openCombinedTab(page, 'data');
      await page.locator('#combinedDataRedundancyBtn').click(); // the open block: screen_2
      expect(await evalIn(page, ports)).toEqual([[[1, 1, 2], [1, 3, 4]], [[2, 1, null], [2, 2, null]]]);
      expect(await evalIn(page, processors)).toBe(2);
      expect(await evalIn(page, `cachedDataPortPlan().perScreen.get('screen_2').values().next().value.proc`)).toBe(2); // and so on the drawing
      await page.locator('#combinedDataRedundancyBtn').click();
      expect(await evalIn(page, ports)).toEqual(bothOn);
      expect(await evalIn(page, processors)).toBe(1);
    });

    test('should turn redundancy off for a whole drawn line from one of its screens', async ({ page }) => {
      await manual(page);
      await evalIn(page, `Object.values(screens).forEach(s => { s.data.redundancy = true; }); redundancyEnabled = true;
        startDataRun(['screen_1:0,0', 'screen_1:0,1', 'screen_2:0,0', 'screen_2:0,1'], null); recalculateCombinedScreens(Object.keys(screens));
        switchAppMode('complex'); switchToScreen('screen_2'); toggleRedundancy()`);
      expect(await evalIn(page, `['screen_1', 'screen_2'].map(id => screens[id].data.redundancy)`)).toEqual([false, false]);
    });

    test('should start each block on its own distribution box', async ({ page }) => {
      const boxes = `['screen_1', 'screen_2'].map(id => { const d = [...buildDataPortPlan().perScreen.get(id).values()][0]; return [d.proc, d.box, d.port]; })`;
      await evalIn(page, `Object.values(screens).forEach(s => { s.data.processor = 'Brompton_SX40'; s.data.redundancy = true; });
        document.getElementById('processor').value = 'Brompton_SX40'; redundancyEnabled = true; calculate()`);
      const together = await evalIn(page, boxes);
      expect(together[0].slice(0, 2)).toEqual(together[1].slice(0, 2));
      await page.evaluate(() => { const w = window as any; w.addCombinedBlock(); w.toggleCombinedScreen('screen_2'); });
      const apart = await evalIn(page, boxes);
      expect(apart[0]).toEqual([1, 1, 1]);
      expect(apart[1]).toEqual([1, 3, 1]); // the next XD pair, from port 1
    });
  });

  test('should draw data lines behind the port numbers and processor labels', async ({ page }) => {
    const order = await page.evaluate(() => (window as any).eval(`(() => {
      startDataRun(['screen_1:0,0', 'screen_1:0,1', 'screen_2:0,1', 'screen_2:0,0']);
      calculate();
      Object.values(screens).forEach(s => { s.data.dataLineLabels = true; s.data.showArrows = true; });
      const ctx = document.getElementById('combinedDataCanvas').getContext('2d');
      const calls = [], arrow = drawArrowPath, text = ctx.strokeText, fill = ctx.fillText;
      const isLabel = t => !Object.values(screens).some(s => s.name === t) && !/^\d+\.\d+$/.test(t);
      drawArrowPath = function() { calls.push('line'); return arrow.apply(this, arguments); };
      // Port numbers are stroked; the processor tag's text is filled
      ctx.strokeText = function(t) { if(isLabel(t)) calls.push('label'); return text.apply(this, arguments); };
      ctx.fillText = function(t) { if(isLabel(t)) calls.push('label'); return fill.apply(this, arguments); };
      try { renderCombinedView(); } finally { drawArrowPath = arrow; delete ctx.strokeText; delete ctx.fillText; }
      return calls;
    })()`));
    // Screen by screen: its lines, then its labels
    expect(order).toContain('line');
    expect(order[order.length - 1]).toBe('label');
    expect(order.filter((c: string, i: number) => c === 'label' && order[i - 1] === 'line').length).toBe(2);
  });

  test('should keep the processor label off the port numbers', async ({ page }) => {
    const r = await page.evaluate(() => (window as any).eval(`(() => {
      const rect = { left: 0, top: 0, right: 104, bottom: 52 }; // 4 panels by 1
      const ports = [{ left: 40, right: 64, top: 16, bottom: 36 }]; // a port number in the middle
      return { spot: placeTagClearOf(30, 20, rect, ports), clear: placeTagClearOf(30, 20, rect, []) };
    })()`));
    expect(r.clear).toEqual({ x: 52, y: 26 }); // nothing in the way: the middle
    const tag = { left: r.spot.x - 15, right: r.spot.x + 15, top: r.spot.y - 10, bottom: r.spot.y + 10 };
    expect(tag.left).toBeGreaterThanOrEqual(0);
    expect(tag.right).toBeLessThanOrEqual(104);
    expect(tag.right <= 40 || tag.left >= 64 || tag.bottom <= 16 || tag.top >= 36).toBe(true);
  });

  test('should snap a dragged screen to the one above it, and leave it alone with Snap off', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'mouse dragging');
    // Screen 2 (3 wide) under screen 1 (4 wide), a little out of line
    const place = () => page.evaluate(() => (window as any).eval(`combinedManualAdjust = true; updateManualAdjustButton();
      combinedScreenPositions = { screen_1: { x: 1, y: 0 }, screen_2: { x: 6, y: combinedBoxUnits('screen_1').h + 1 } }; renderCombinedView()`));
    const drag = async (dx: number) => {
      const from = await page.evaluate(dx => {
        const canvas = document.getElementById('combinedStandardCanvas') as HTMLCanvasElement;
        canvas.scrollIntoView({ block: 'center' });
        const rect = canvas.getBoundingClientRect(), scale = rect.width / canvas.width;
        const e = (window as any).eval('combinedHitGeometry').combinedStandardCanvas.find((x: any) => x.screenId === 'screen_2');
        return { x: rect.left + (e.screenX + e.panelWidth / 2) * scale, y: rect.top + (e.screenY + 10) * scale, move: dx * e.panelWidth * scale };
      }, dx);
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + from.move / 2, from.y + 3);
      await page.mouse.move(from.x + from.move, from.y + 3);
      const guides = await page.evaluate(() => (window as any).eval('combinedSnapGuides.length'));
      await page.waitForTimeout(50);
      const shown = Math.max(guides, await page.evaluate(() => (window as any).eval('combinedSnapGuides.length')));
      await page.mouse.up();
      return { x: await page.evaluate(() => (window as any).eval('combinedScreenPositions.screen_2.x - combinedScreenPositions.screen_1.x')), shown };
    };

    await expect(page.locator('#combinedSnapBtn')).toHaveClass(/active/);
    await place();
    const snapped = await drag(-4.9); // 5 would be exactly under the first column
    expect(snapped.x).toBeCloseTo(0, 5);
    expect(snapped.shown).toBeGreaterThan(0);
    expect(await page.evaluate(() => (window as any).eval('combinedSnapGuides.length'))).toBe(0);

    await page.evaluate(() => (window as any).eval('captureHistory()'));
    await page.locator('#combinedSnapBtn').click();
    await place();
    expect((await drag(-4.9)).x).toBeCloseTo(0.1, 1);
    expect(await page.evaluate(() => (window as any).eval('buildCurrentConfig().combinedView.snap'))).toBe(false);

    // Undo takes back the move, not the Snap setting
    await page.waitForTimeout(600);
    await page.evaluate(() => (window as any).eval('undo()'));
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => (window as any).eval('combinedScreenPositions.screen_2.x - combinedScreenPositions.screen_1.x'))).toBeCloseTo(0, 5);
    await expect(page.locator('#combinedSnapBtn')).not.toHaveClass(/active/);
  });

  test('should set the processor for all screens, or per screen from the list', async ({ page }) => {
    const all = page.locator('#combinedDataProcessorAll');
    // Each row's processor type (its Processor # dropdown is .cdp-unit)
    const rows = page.locator('#combinedDataProcessorList .cdp-row select:not(.cdp-unit)');
    const processors = () => page.evaluate(() => (window as any).eval('[...combinedSelectedScreens].map(id => screens[id].data.processor)'));
    await openCombinedTab(page, 'data');

    await expect(all).toHaveValue('Brompton_SX40');
    await expect(rows).toHaveCount(0);

    // Per Screen swaps the dropdown for one row per screen
    await page.locator('#combinedDataPerScreenBtn').click();
    await expect(rows).toHaveCount(2);
    await expect(all).toBeHidden();
    await rows.nth(1).selectOption('Brompton_S8');
    expect(await processors()).toEqual(['Brompton_SX40', 'Brompton_S8']);
    await expect(rows).toHaveCount(2); // still open after the redraw

    await page.locator('#combinedDataPerScreenBtn').click();
    await expect(rows).toHaveCount(0);
    await expect(all.locator('option:checked')).toHaveText('Mixed');
    await all.selectOption('Brompton_S8');
    await expect(all).toHaveValue('Brompton_S8');
    expect(await processors()).toEqual(['Brompton_S8', 'Brompton_S8']);
  });

  test('should show the processor # each screen landed on until one is picked', async ({ page }) => {
    const units = page.locator('#combinedDataProcessorList .cdp-unit');
    const picked = () => page.evaluate(() => (window as any).eval('[...combinedSelectedScreens].map(id => screens[id].data.processorUnit || 0)'));
    await openCombinedTab(page, 'data');
    await page.locator('#combinedDataPerScreenBtn').click();

    // Nothing picked: both read #1, where their lines landed
    await expect(units).toHaveCount(2);
    await expect(units.nth(0)).toHaveValue('1');
    await expect(units.nth(1)).toHaveValue('1');
    expect(await picked()).toEqual([0, 0]);

    await units.nth(1).selectOption('2');
    await expect(units.nth(1)).toHaveValue('2');
    expect(await picked()).toEqual([0, 2]);

    // Auto lets it go again, and it shows where it lands: #2 took it to processor 2's canvas,
    // so that is where its canvas puts it
    await units.nth(1).selectOption('0');
    await expect(units.nth(1)).toHaveValue('2');
    expect(await picked()).toEqual([0, 0]);
  });

  test('should move a screen\'s hand-assigned ports with its processor #', async ({ page }) => {
    const evalIn = (code: string) => page.evaluate(c => (window as any).eval(c), code);
    // Screen 1's lines assigned by hand to processor 1, box 1, port 3
    await evalIn(`saveCurrentScreenData(); screens.screen_1.data.customDataDestinations = new Map([['0,0', { proc: 1, box: 1, port: 3 }]]); calculate(); renderCombinedView();`);
    await openCombinedTab(page, 'data');
    await page.locator('#combinedDataPerScreenBtn').click();
    const dest = page.locator('#combinedDataProcessorList .cdp-dest').first();
    await expect(dest).toContainText('SX40 1');

    await page.locator('#combinedDataProcessorList .cdp-unit').first().selectOption('2');
    await expect(dest).toContainText('SX40 2');
    expect(await evalIn(`[...screens.screen_1.data.customDataDestinations.values()]`)).toEqual([{ proc: 2, box: 1, port: 3 }]);

    // Auto lets the port follow the screen again, keeping its box and port: it stays on processor 2,
    // whose canvas #2 moved the screen to
    await page.locator('#combinedDataProcessorList .cdp-unit').first().selectOption('0');
    expect(await evalIn(`[...screens.screen_1.data.customDataDestinations.values()]`)).toEqual([{ proc: null, box: 1, port: 3 }]);
    await expect(dest).toContainText('SX40 2');
  });

  test('should put a screen on the canvas of the processor # picked for it', async ({ page }) => {
    const evalIn = (code: string) => page.evaluate(c => (window as any).eval(c), code);
    const where = `[getCanvasIdsInOrder().length, screenCanvasId('screen_1'), screenCanvasId('screen_2')]`;
    const [count, first] = await evalIn(where);
    expect(count).toBe(1);
    await openCombinedTab(page, 'data');
    await page.locator('#combinedDataPerScreenBtn').click();

    // Processor 2 has no canvas yet: screen 2 gets a new one, and its lines land there
    await page.locator('#combinedDataProcessorList .cdp-unit').nth(1).selectOption('2');
    const [twoCanvases, s1, s2] = await evalIn(where);
    expect(twoCanvases).toBe(2);
    expect(s1).toBe(first);
    expect(s2).not.toBe(first);
    await expect(page.locator('#combinedDataProcessorList .cdp-dest').nth(1)).toContainText('SX40 2');

    // Back on processor 1, it goes back to the first canvas
    await page.locator('#combinedDataProcessorList .cdp-unit').nth(1).selectOption('1');
    expect((await evalIn(where))[2]).toBe(first);
  });

  test('should put a block that lands on processor 2 on its own canvas', async ({ page }) => {
    const evalIn = (code: string) => page.evaluate(c => (window as any).eval(c), code);
    // Screen 1 fills processor 1, so a second block's screen goes on processor 2
    await evalIn(`screens.screen_1.data.maxPanelsPerData = 1; invalidateDataPortPlan()`);
    await evalIn(`addCombinedBlock(); toggleCombinedScreen('screen_2')`);
    const state = await evalIn(`(() => {
      const plan = buildDataPortPlan();
      return { procs: [...new Set([...plan.perScreen.get('screen_2').values()].map(d => d.proc))],
               canvases: getCanvasIdsInOrder().length,
               apart: screenCanvasId('screen_1') !== screenCanvasId('screen_2') };
    })()`);
    expect(state).toEqual({ procs: [2], canvases: 2, apart: true });
  });

  test('should keep the lines drawn on a screen\'s Data layout on Automatic and Manual', async ({ page }) => {
    const evalIn = (code: string) => page.evaluate(c => (window as any).eval(c), code);
    await evalIn(`Object.assign(screens.screen_1.data, { freeDataMode: 'manual', freeDataPaths: [{ line: 1, panels: ['0,0', '0,1'] }] }); invalidateDataPortPlan()`);
    const lines = `[...buildDataPortPlan().perScreen.get('screen_1').keys()]`;
    await openCombinedTab(page, 'data');
    expect(await evalIn(lines)).toEqual([1]);
    await page.locator('#combinedDataManualBtn').click();
    expect(await evalIn(lines)).toEqual([1]);
  });

  test('should set cable distances for all screens, or per screen from the list', async ({ page }) => {
    const cell = (screen: string, field: string) => page.locator(`#combinedScreenCabling [data-screen="${screen}"][data-field="${field}"]`);
    const stored = (field: string) => page.evaluate(f => (window as any).eval('[...combinedSelectedScreens].map(id => screens[id].data)').map((d: any) => d[f]), field);
    await openCombinedTab(page, 'cabling');

    await expect(page.locator('#combinedScreenCabling .screen-cable-row')).toHaveCount(1);
    await cell('all', 'distroToWall').fill('30');
    await page.keyboard.press('Enter');
    expect(await stored('distroToWall')).toEqual([30, 30]);

    // Per Screen swaps the shared fields for one row per screen
    const perScreen = page.locator('#combinedCablingPerScreenBtn');
    await perScreen.click();
    await expect(page.locator('#combinedScreenCabling .screen-cable-name')).toHaveCount(2);
    await expect(cell('all', 'distroToWall')).toHaveCount(0);
    await cell('screen_2', 'distroToWall').fill('45');
    await page.keyboard.press('Enter');
    expect(await stored('distroToWall')).toEqual([30, 45]);
    await expect(cell('screen_2', 'xdToWall')).toBeHidden(); // only shown once a box is Remote
    await cell('screen_2', 'xdPlacement').selectOption('remote');
    await expect(cell('screen_2', 'xdToWall')).toBeVisible();

    await perScreen.click();
    await expect(cell('all', 'distroToWall')).toHaveValue('');
    await expect(cell('all', 'distroToWall')).toHaveAttribute('placeholder', 'Mixed');
    await expect(cell('all', 'xdPlacement').locator('option:checked')).toHaveText('Mixed');
    const before = await stored('xdToWall');
    await cell('all', 'xdToWall').fill('60');
    await page.keyboard.press('Enter');
    expect(await stored('xdToWall')).toEqual([before[0], 60]); // only the Remote screen
  });

  test('should keep a separate zoom for each layout in each block', async ({ page }) => {
    const ids = ['#combinedZoomInput', '#combinedPowerZoomInput', '#combinedDataZoomInput', '#combinedStructureZoomInput'];
    const tabs = ['standard', 'power', 'data', 'structure'];
    const values = async () => Promise.all(ids.map(id => page.locator(id).inputValue()));
    const set = async (levels: string[]) => {
      for (let i = 0; i < ids.length; i++) {
        await openCombinedTab(page, tabs[i]);
        await page.locator(ids[i]).fill(levels[i]);
        await page.locator(ids[i]).press('Tab');
      }
    };
    await set(['110', '120', '130', '140']);
    await page.locator('#combinedTabsContainer .screen-tab-add').click();
    expect(await values()).toEqual(['100', '100', '100', '100']);
    await page.evaluate(() => (window as any).toggleCombinedScreen('screen_1'));
    await set(['150', '160', '170', '180']);
    await page.locator('#combinedTabsContainer [data-block-id="block_1"] .screen-tab-name').click();
    expect(await values()).toEqual(['110', '120', '130', '140']);
    await page.locator('#combinedTabsContainer [data-block-id="block_2"] .screen-tab-name').click();
    expect(await values()).toEqual(['150', '160', '170', '180']);
  });
});
