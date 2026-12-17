import { test, expect } from '../../fixtures/base';
import { Page } from '@playwright/test';
import { AppHelpers } from '../../helpers/app-helpers';

// App globals, read inside page.evaluate (several are `let`, so not on window)
declare const screens: any, currentScreenId: string, deletedPanels: Set<string>;
declare const gridDataLayoutView: any, freeDataPathPort: any, customDataDestinations: Map<string, any>;
declare function calculate(): void;
declare function setWallBuild(mode: string): Promise<void>;
declare function showMobileLayout(layout: string): void;
declare function gridDataPathRect(view: any, key: string): { x: number; y: number; w: number; h: number };
declare function undo(): void;
declare function setMX40Mode(mode: string): void;
declare function applyConfiguration(config: any, name?: string): void;
declare function buildCurrentConfig(): any;

/**
 * Feature Test: Drawing data lines by hand on a drawn screen (interact/free-data-path.js)
 * Manual data on a grid built in Draw: pick a port, drag across the panels. The line
 * steps panel to panel, fills panels a fast drag skips, snakes into the next column,
 * jumps holes, stops at the port's limit, and the next drag starts the next free port.
 */

// A 6 x 4 grid (built in Draw unless draw: false), on Manual data, with the Data layout in view
async function setupDrawnGrid(page: Page, opts: { processor?: string; max?: number; holes?: string[]; draw?: boolean } = {}) {
  await AppHelpers.setupAppWithDimensions(page, 6, 4);
  await page.evaluate(async (o) => {
    (document.getElementById('processor') as HTMLSelectElement).value = o.processor;
    (document.getElementById('maxPanelsPerData') as HTMLInputElement).value = o.max ? String(o.max) : '';
    o.holes.forEach((k: string) => deletedPanels.add(k));
    calculate();
    if(o.draw) await setWallBuild('draw');
    showMobileLayout('data');
  }, { processor: opts.processor || 'Brompton_SX40', max: opts.max || 0, holes: opts.holes || [], draw: opts.draw !== false });
  await page.locator('#freeDataManualBtn').click();
  await page.locator('#dataCanvas').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
}

// Where a grid panel ("c,r") sits on screen
async function panelCentre(page: Page, key: string) {
  return page.evaluate((k) => {
    const r = gridDataPathRect(gridDataLayoutView, k);
    const c = document.getElementById('dataCanvas') as HTMLCanvasElement;
    const b = c.getBoundingClientRect();
    return { x: b.left + (r.x + r.w / 2) * b.width / c.width, y: b.top + (r.y + r.h / 2) * b.height / c.height };
  }, key);
}

// Press on the first panel, move through the rest (a few steps each, like a quick drag), release
async function dragThrough(page: Page, keys: string[]) {
  await page.locator('#dataCanvas').scrollIntoViewIfNeeded();
  let p = await panelCentre(page, keys[0]);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  for (const k of keys.slice(1)) {
    p = await panelCentre(page, k);
    await page.mouse.move(p.x, p.y, { steps: 3 });
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
}

async function drawnLines(page: Page) {
  return page.evaluate(() => (screens[currentScreenId].data.freeDataPaths || [])
    .map((p: { panels: string[] }) => p.panels));
}

async function chipTexts(page: Page, containerId: string) {
  return page.locator(`#${containerId} button`).allTextContents();
}

test.describe('Free-draw data lines @desktop', () => {
  test('should fill skipped panels and snake up the next column when dragging down then across', async ({ page }) => {
    await setupDrawnGrid(page);

    // One fast move from the top to the bottom of column 1, then into column 2
    await dragThrough(page, ['0,0', '0,3', '1,3']);

    expect(await drawnLines(page)).toEqual([
      ['0,0', '0,1', '0,2', '0,3', '1,3', '1,2', '1,1', '1,0']
    ]);
    // Every panel is pinned to the picked port: SX40 XD A port 1
    const pins = await page.evaluate(() => [...customDataDestinations.values()]);
    expect(pins).toHaveLength(8);
    pins.forEach((d: { proc: number; box: number; port: number }) => expect(d).toEqual({ proc: 1, box: 1, port: 1 }));
  });

  test('should jump a hole when filling a column', async ({ page }) => {
    await setupDrawnGrid(page, { holes: ['1,1'] });

    await dragThrough(page, ['0,0', '0,3', '1,3']);

    expect(await drawnLines(page)).toEqual([
      ['0,0', '0,1', '0,2', '0,3', '1,3', '1,2', '1,0']
    ]);
  });

  test('should step across a hole to a panel touching the end only at its corner when dragging', async ({ page }) => {
    await setupDrawnGrid(page, { holes: ['0,1'] });

    // Straight to the corner panel past the hole, then up
    await dragThrough(page, ['0,0', '1,1', '1,0']);

    expect(await drawnLines(page)).toEqual([['0,0', '1,1', '1,0']]);
  });

  test('should carry the line on to a panel touching its end at a corner by a hole when clicking', async ({ page }) => {
    await setupDrawnGrid(page, { holes: ['0,1'] });

    for (const k of ['0,0', '1,1', '1,0']) {
      const p = await panelCentre(page, k);
      await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(200);
    }

    expect(await drawnLines(page)).toEqual([['0,0', '1,1', '1,0']]);
    expect(await page.evaluate(() => freeDataPathPort)).toEqual({ proc: 1, box: 1, port: 1 });
  });

  test('should stop at the line limit and start the next free port on a new drag', async ({ page }) => {
    await setupDrawnGrid(page, { max: 5 });

    await dragThrough(page, ['0,0', '0,3', '1,3', '2,0']);
    expect(await drawnLines(page)).toEqual([['0,0', '0,1', '0,2', '0,3', '1,3']]);
    await expect(page.locator('#freeDataPathWarning')).toContainText('XD A port 1 is full');

    await dragThrough(page, ['3,0', '3,3']);
    const lines = await drawnLines(page);
    expect(lines[1]).toEqual(['3,0', '3,1', '3,2', '3,3']);
    expect(await page.evaluate(() => freeDataPathPort)).toEqual({ proc: 1, box: 1, port: 2 });
    await expect(page.locator('#freeDataLineChips button.active')).toHaveText('2');
  });

  test('should take the last panel off when it is clicked', async ({ page }) => {
    await setupDrawnGrid(page);
    await dragThrough(page, ['0,0', '0,2']);

    const p = await panelCentre(page, '0,2');
    await page.mouse.click(p.x, p.y);
    await page.waitForTimeout(300);

    expect(await drawnLines(page)).toEqual([['0,0', '0,1']]);
  });

  test('should remove the whole drawn line with one Undo', async ({ page }) => {
    await setupDrawnGrid(page);
    await page.waitForTimeout(600);

    await dragThrough(page, ['0,0', '0,3', '1,3']);
    expect((await drawnLines(page))[0]).toHaveLength(8);
    await page.waitForTimeout(600);

    await page.evaluate(() => undo());
    await page.waitForTimeout(500);
    expect(await drawnLines(page)).toEqual([]);
  });

  test('should draw lines on a grid sized in Dimensions and keep them through Draw and back', async ({ page }) => {
    await setupDrawnGrid(page, { draw: false });
    expect(await page.evaluate(() => screens[currentScreenId].data.wallBuild)).toBeUndefined();
    // Data Direction has no say over drawn lines, so it greys out in Manual
    await expect(page.locator('#dataStartDir')).toBeDisabled();

    await dragThrough(page, ['0,0', '0,3', '1,3']);
    expect(await drawnLines(page)).toEqual([['0,0', '0,1', '0,2', '0,3', '1,3', '1,2', '1,1', '1,0']]);

    await page.evaluate(async () => { await setWallBuild('draw'); });
    expect((await drawnLines(page))[0]).toHaveLength(8);
    await page.evaluate(async () => { await setWallBuild('grid'); });
    expect((await drawnLines(page))[0]).toHaveLength(8);

    await page.evaluate(() => showMobileLayout('data'));
    await page.locator('#freeDataAutoBtn').click();
    await expect(page.locator('#dataStartDir')).toBeEnabled();
  });

  test('should keep lines drawn on a grid sized in Dimensions through an Undo and a save and open', async ({ page }) => {
    await setupDrawnGrid(page, { draw: false });
    await dragThrough(page, ['0,0', '0,3', '1,3']);
    const lines = await drawnLines(page);
    expect(lines[0]).toHaveLength(8);
    await page.waitForTimeout(600);

    // Undo a later change: the lines stay
    await page.locator('#frameRate').selectOption('50');
    await page.waitForTimeout(600);
    await page.evaluate(() => undo());
    await page.waitForTimeout(500);
    expect(await drawnLines(page)).toEqual(lines);

    // Save and open the project again
    await page.evaluate(() => applyConfiguration(JSON.parse(JSON.stringify(buildCurrentConfig())), 'Reopened'));
    await page.waitForTimeout(500);
    expect(await drawnLines(page)).toEqual(lines);
    expect(await page.evaluate(() => screens[currentScreenId].data.freeDataMode)).toBe('manual');
  });

  test('should show a drawn wall\'s size read-only in Dimensions', async ({ page }) => {
    await setupDrawnGrid(page);
    await expect(page.locator('#drawnWallSize')).toBeVisible();
    await expect(page.locator('#panelsWide')).toBeHidden();
    await expect(page.locator('#drawnPanelsWide')).toHaveValue('6');
    await expect(page.locator('#drawnPanelsHigh')).toHaveValue('4');
    // The same pixels the grid's own (hidden) inputs hold
    await expect(page.locator('#drawnPixelsWide')).toHaveValue(await page.locator('#pixelsWide').inputValue());
    await expect(page.locator('#drawnPanelsWide')).toHaveAttribute('readonly', '');
    await expect(page.locator('#wallBuildGridBtn')).toHaveText('Automatic');
  });

  test('should offer only the main boxes and ports of the processor', async ({ page }) => {
    // SX40 with data redundancy (on by default): XD B and D carry the backups
    await setupDrawnGrid(page);
    await expect(page.locator('#redundancyBtn')).toHaveClass(/active/);
    await expect(page.locator('#freeDataBoxRow')).toBeVisible();
    expect(await chipTexts(page, 'freeDataBoxChips')).toEqual(['A', 'C']);
    expect(await chipTexts(page, 'freeDataLineChips')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    await expect(page.locator('#freeDataProcRow')).toBeHidden();
  });

  test('should offer odd ports only on an S8 with redundancy, and every port without it', async ({ page }) => {
    await setupDrawnGrid(page, { processor: 'Brompton_S8' });
    await expect(page.locator('#freeDataBoxRow')).toBeHidden();
    expect(await chipTexts(page, 'freeDataLineChips')).toEqual(['1', '3', '5', '7']);

    await page.locator('#redundancyBtn').click();
    await page.waitForTimeout(300);
    expect(await chipTexts(page, 'freeDataLineChips')).toEqual(['1', '2', '3', '4', '5', '6', '7', '8']);
  });

  test('should offer the MX40 Pro its own ports direct and its CVT boxes indirect', async ({ page }) => {
    await setupDrawnGrid(page, { processor: 'NovaStar_MX40_Pro' });
    // Direct, redundancy on: the processor's 20 ports pair up, mains on the odd ones
    await expect(page.locator('#freeDataBoxRow')).toBeHidden();
    await expect(page.locator('#freeDataPortLabel')).toContainText('Processor Port');
    expect(await chipTexts(page, 'freeDataLineChips')).toEqual(['1', '3', '5', '7', '9', '11', '13', '15', '17', '19']);

    // Indirect: four CVT boxes, numbered, each with 10 ports pairing up
    await page.evaluate(() => setMX40Mode('indirect'));
    await page.waitForTimeout(300);
    await expect(page.locator('#freeDataBoxRow')).toBeVisible();
    expect(await chipTexts(page, 'freeDataBoxChips')).toEqual(['1', '2', '3', '4']);
    await expect(page.locator('#freeDataPortLabel')).toContainText('CVT Port');
    expect(await chipTexts(page, 'freeDataLineChips')).toEqual(['1', '3', '5', '7', '9']);

    // A line drawn on CVT 3 is pinned there
    await page.locator('#freeDataBoxChips button', { hasText: '3' }).click();
    await dragThrough(page, ['0,0', '0,3']);
    const pins = await page.evaluate(() => [...customDataDestinations.values()]);
    expect(pins).toHaveLength(4);
    pins.forEach((d: { proc: number; box: number; port: number }) => expect(d).toEqual({ proc: 1, box: 3, port: 1 }));
  });

  test('should count each port\'s panels against the line limit under its button', async ({ page }) => {
    await setupDrawnGrid(page, { max: 10 });
    await expect(page.locator('#freeDataPortLabel')).toHaveText('XD Port');
    const counts = page.locator('#freeDataLineChips .free-data-port-count');
    await expect(counts.first()).toHaveText('0/10');

    await dragThrough(page, ['0,0', '0,3', '1,3']);
    await expect(counts.first()).toHaveText('8/10');
    await expect(counts.nth(1)).toHaveText('0/10');
  });
});
