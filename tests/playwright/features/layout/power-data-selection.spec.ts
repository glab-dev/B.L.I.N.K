import { test, expect } from '../../fixtures/base';
import { Page } from '@playwright/test';
import { AppHelpers } from '../../helpers/app-helpers';

// App globals, read inside page.evaluate (several are `let`, so not on window)
declare const selectedPanels: Set<string>;
declare const customCircuitAssignments: Map<string, number>, customDataDestinations: Map<string, any>;
declare const screens: any, currentScreenId: string;
declare function gridLayerView(canvasId: string): any;
declare function gridLayerRect(view: any, key: string): { x: number; y: number; w: number; h: number };
declare function generateLayout(mode: string): void;
declare function setDataView(view: string): void;
declare const freeLayerSel: { powerCanvas: Set<string>; dataCanvas: Set<string> };
declare function calculate(): void;
declare function setWallBuild(mode: string): Promise<void>;
declare function freeCells(panel: any, cellMm: number): { cw: number; ch: number };
declare function getAllPanels(): any;
declare function commitFreePanels(list: any[]): void;
declare function isFreeCurrentScreen(): boolean;
declare function freeLayerRect(canvasId: string, gx: number, gy: number, cells: any): { x: number; y: number; w: number; h: number };

/**
 * Feature Test: selecting panels on a grid screen's Power and Data layouts
 * (interact/standard-canvas.js). They select like the Standard layout, into the same
 * selection, and right-click shows only that layout's options.
 */

type Canvas = 'powerCanvas' | 'dataCanvas';

async function setup(page: Page, layout: 'power' | 'data') {
  await AppHelpers.setupAppWithDimensions(page, 4, 3);
  await AppHelpers.openLayoutTab(page, layout);
  await page.evaluate((l) => generateLayout(l), layout);
  await page.locator(layout === 'power' ? '#powerCanvas' : '#dataCanvas').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
}

// Where a panel ("c,r") sits on screen
async function panelCentre(page: Page, canvasId: Canvas, key: string) {
  return page.evaluate(([id, k]) => {
    const r = gridLayerRect(gridLayerView(id), k);
    const c = document.getElementById(id) as HTMLCanvasElement;
    const b = c.getBoundingClientRect();
    return { x: b.left + (r.x + r.w / 2) * b.width / c.width, y: b.top + (r.y + r.h / 2) * b.height / c.height };
  }, [canvasId, key]);
}

async function selection(page: Page) {
  return page.evaluate(() => [...selectedPanels].sort());
}

async function menuItems(page: Page) {
  return page.locator('#panelContextMenu > div').allTextContents();
}

test.describe('Power and Data layout selection @desktop', () => {
  test.skip(({ isMobile }) => !!isMobile, 'mouse gestures');

  test('should select panels on the Power layout by click, Shift-click and drag box', async ({ page }) => {
    await setup(page, 'power');

    let p = await panelCentre(page, 'powerCanvas', '0,0');
    await page.mouse.click(p.x, p.y);
    p = await panelCentre(page, 'powerCanvas', '2,1');
    await page.keyboard.down('Shift');
    await page.mouse.click(p.x, p.y);
    await page.keyboard.up('Shift');
    expect(await selection(page)).toEqual(['0,0', '2,1']);

    // A box from 1,1 to 2,2 replaces the selection
    const a = await panelCentre(page, 'powerCanvas', '1,1');
    const b = await panelCentre(page, 'powerCanvas', '2,2');
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    expect(await selection(page)).toEqual(['1,1', '1,2', '2,1', '2,2']);

    // The selected panels are outlined in green on the Power canvas
    const px = await page.evaluate(() => {
      const r = gridLayerRect(gridLayerView('powerCanvas'), '1,1');
      const ctx = (document.getElementById('powerCanvas') as HTMLCanvasElement).getContext('2d')!;
      return [...ctx.getImageData(Math.round(r.x + 3), Math.round(r.y + r.h / 2), 1, 1).data];
    });
    expect(px.slice(0, 3)).toEqual([0, 255, 0]);
  });

  test('should show only the power options when right-clicking the Power layout', async ({ page }) => {
    await setup(page, 'power');
    const a = await panelCentre(page, 'powerCanvas', '0,0');
    const b = await panelCentre(page, 'powerCanvas', '1,1');
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();

    await page.mouse.click(b.x, b.y, { button: 'right' });
    expect(await menuItems(page)).toEqual(['Assign Circuit # to 4 panel(s)', 'Assign SOCA # to 4 panel(s)']);
  });

  test('should show only the data options when right-clicking the Data layout', async ({ page }) => {
    await setup(page, 'data');
    const p = await panelCentre(page, 'dataCanvas', '1,0');
    await page.mouse.click(p.x, p.y, { button: 'right' });

    expect(await selection(page)).toEqual(['1,0']);
    expect(await menuItems(page)).toEqual(['Assign Data Port to 1 panel(s)']);
  });

  test('should reset only power on the Power layout and only data on the Data layout', async ({ page }) => {
    await setup(page, 'power');
    await page.evaluate(() => {
      customCircuitAssignments.set('0,0', 5);
      customDataDestinations.set('0,0', { proc: 1, box: 1, port: 3 });
      generateLayout('power');
    });

    let p = await panelCentre(page, 'powerCanvas', '0,0');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    expect(await menuItems(page)).toContain('Reset all modified panels');
    await page.locator('#panelContextMenu').getByText('Reset 1 panel(s) to original').click();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => [customCircuitAssignments.has('0,0'), customDataDestinations.has('0,0')])).toEqual([false, true]);

    await AppHelpers.openLayoutTab(page, 'data');
    await page.evaluate(() => generateLayout('data'));
    await page.locator('#dataCanvas').scrollIntoViewIfNeeded();
    p = await panelCentre(page, 'dataCanvas', '0,0');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.locator('#panelContextMenu').getByText('Reset 1 panel(s) to original').click();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => customDataDestinations.has('0,0'))).toBe(false);
  });

  test('should pick the mirrored panel on the Data layout in Rear View', async ({ page }) => {
    await setup(page, 'data');
    await page.evaluate(() => setDataView('rear'));
    await page.waitForTimeout(200);

    // The panel drawn at the top left in Rear View is the wall's top right one
    const box = await page.locator('#dataCanvas').boundingBox();
    const view = await page.evaluate(() => {
      const v = gridLayerView('dataCanvas');
      const c = document.getElementById('dataCanvas') as HTMLCanvasElement;
      return { cellW: v.colGeo.w(0) * c.getBoundingClientRect().width / c.width, cellH: v.rowGeo.h(0) * c.getBoundingClientRect().height / c.height };
    });
    await page.mouse.click(box!.x + view.cellW / 2, box!.y + view.cellH / 2);
    expect(await selection(page)).toEqual(['3,0']);
  });

  test('should clear the Power layout selection with Escape', async ({ page }) => {
    await setup(page, 'power');
    const p = await panelCentre(page, 'powerCanvas', '0,0');
    await page.mouse.click(p.x, p.y);
    expect(await selection(page)).toEqual(['0,0']);

    await page.keyboard.press('Escape');
    expect(await selection(page)).toEqual([]);
  });

  test('should draw lines on Manual data, and select once the Data Select Mode is on', async ({ page }) => {
    await setup(page, 'data');
    await page.locator('#freeDataManualBtn').click();
    await page.waitForTimeout(300);
    await expect(page.locator('#freeDataSelectModeRow')).toBeVisible();
    await expect(page.locator('#freePowerSelectModeRow')).toBeHidden();

    let p = await panelCentre(page, 'dataCanvas', '0,0');
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (screens[currentScreenId].data.freeDataPaths || []).length)).toBe(1);
    expect(await selection(page)).toEqual([]);

    await page.locator('#freeDataSelectModeBtn').click();
    p = await panelCentre(page, 'dataCanvas', '2,2');
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(300);
    expect(await selection(page)).toEqual(['2,2']);
    expect(await page.evaluate(() => screens[currentScreenId].data.freeDataPaths.length)).toBe(1);
  });
});

// A wall drawn by hand (Wall: Manual), staggered so it can't be a grid: three columns of two
// CB5 panels, the middle one a cell lower (layouts/free.js)
async function setupDrawnWall(page: Page, layout: 'power' | 'data') {
  await AppHelpers.setupApp(page, 'complex');
  await page.evaluate(async () => {
    (document.getElementById('panelType') as HTMLSelectElement).value = 'CB5_MKII';
    calculate();
    await setWallBuild('draw');
    const data = screens[currentScreenId].data;
    const c = freeCells(getAllPanels()[data.panelType], data.freeCell_mm);
    const list: any[] = [];
    for (let x = 0; x < 3; x++) for (let y = 0; y < 2; y++) list.push({ type: data.panelType, gx: x * c.cw, gy: y * c.ch + (x === 1 ? 1 : 0) });
    commitFreePanels(list);
  });
  await AppHelpers.openLayoutTab(page, layout);
  await page.evaluate((l) => generateLayout(l), layout);
  await page.locator(layout === 'power' ? '#powerCanvas' : '#dataCanvas').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
}

// Where a drawn panel ("gx,gy") sits on screen
async function drawnPanelCentre(page: Page, canvasId: Canvas, key: string) {
  return page.evaluate(([id, k]) => {
    const data = screens[currentScreenId].data;
    const fp = data.freePanels.find((p: any) => `${p.gx},${p.gy}` === k);
    const r = freeLayerRect(id, fp.gx, fp.gy, freeCells(getAllPanels()[fp.type], data.freeCell_mm));
    const c = document.getElementById(id) as HTMLCanvasElement;
    const b = c.getBoundingClientRect();
    return { x: b.left + (r.x + r.w / 2) * b.width / c.width, y: b.top + (r.y + r.h / 2) * b.height / c.height };
  }, [canvasId, key]);
}

test.describe('Power and Data layout selection on a drawn wall @desktop', () => {
  test.skip(({ isMobile }) => !!isMobile, 'mouse gestures');

  test('should select by click and box on the Power layout without Select Mode', async ({ page }) => {
    await setupDrawnWall(page, 'power');
    await expect(page.locator('#freePowerSelectModeRow')).toBeHidden();
    expect(await page.evaluate(() => isFreeCurrentScreen())).toBe(true);

    let p = await drawnPanelCentre(page, 'powerCanvas', '0,0');
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => [...freeLayerSel.powerCanvas])).toEqual(['0,0']);

    const a = await drawnPanelCentre(page, 'powerCanvas', '0,0');
    const b = await drawnPanelCentre(page, 'powerCanvas', '1,3');
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => [...freeLayerSel.powerCanvas].sort())).toEqual(['0,0', '0,2', '1,1', '1,3']);

    await page.mouse.click(b.x, b.y, { button: 'right' });
    expect(await menuItems(page)).toEqual(['Assign Circuit # to 4 panel(s)', 'Assign SOCA # to 4 panel(s)']);
  });

  test('should show only the data options when right-clicking the Data layout', async ({ page }) => {
    await setupDrawnWall(page, 'data');
    await page.locator('#freeDataAutoBtn').click();
    await page.waitForTimeout(300);
    await expect(page.locator('#freeDataSelectModeRow')).toBeHidden();

    const p = await drawnPanelCentre(page, 'dataCanvas', '2,0');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    const items = await menuItems(page);
    expect(items[0]).toBe('Assign Data Port to 1 panel(s)');
    expect(items.some(t => /Circuit|Delete/.test(t))).toBe(false);
  });

  test('should offer Reset all on the Power layout once a circuit is assigned, and reset only power', async ({ page }) => {
    await setupDrawnWall(page, 'power');
    await page.evaluate(() => {
      customCircuitAssignments.set('0,0', 5);
      customDataDestinations.set('0,0', { proc: 1, box: 1, port: 3 });
      generateLayout('power');
    });

    const p = await drawnPanelCentre(page, 'powerCanvas', '2,0');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.locator('#panelContextMenu').getByText('Reset all modified panels').click();
    await expect(page.locator('#customAlertTitle')).toHaveText('Reset all power');
    await page.locator('#customAlertOkBtn').click();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => [customCircuitAssignments.has('0,0'), customDataDestinations.has('0,0')])).toEqual([false, true]);
  });
});

test.describe('Power and Data layout selection by touch @mobile', () => {
  test.skip(({ hasTouch }) => !hasTouch, 'touch gestures');

  test('should select by tap with Select Mode on and open the power options on a second tap', async ({ page }) => {
    await setup(page, 'power');
    await expect(page.locator('#freePowerSelectModeRow')).toBeVisible();

    // With Select Mode off a tap leaves the selection alone, so the page can scroll
    let p = await panelCentre(page, 'powerCanvas', '1,1');
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(800);
    expect(await selection(page)).toEqual([]);

    await page.locator('#freePowerSelectModeBtn').click();
    await page.locator('#powerCanvas').scrollIntoViewIfNeeded();
    p = await panelCentre(page, 'powerCanvas', '1,1');
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(800);
    expect(await selection(page)).toEqual(['1,1']);

    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(300);
    expect(await menuItems(page)).toEqual(['Assign Circuit # to 1 panel(s)']);
  });
});
