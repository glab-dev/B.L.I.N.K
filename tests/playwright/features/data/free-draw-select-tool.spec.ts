import { test, expect } from '../../fixtures/base';
import { Page } from '@playwright/test';
import { AppHelpers } from '../../helpers/app-helpers';

// App globals, read inside page.evaluate (several are `let`, so not on window)
declare const screens: any, currentScreenId: string, deletedPanels: Set<string>;
declare const freeView: any, freeSelected: Set<string>, customCircuitAssignments: Map<string, any>;
declare function calculate(): void;
declare function setWallBuild(mode: string): Promise<void>;
declare function showMobileLayout(layout: string): void;
declare function freeEditData(): any;
declare function undo(): void;

/**
 * Feature Test: The Select tool on a wall drawn by hand (layouts/free.js)
 * Draw and Select share the drawing grid, so picking Select leaves the view as it is.
 */

async function setupDrawnWall(page: Page, panelType?: string) {
  await AppHelpers.setupAppWithDimensions(page, 6, 4);
  await page.evaluate(async (type) => {
    if(type) {
      (document.getElementById('panelType') as HTMLSelectElement).value = type;
      calculate();
    }
    await setWallBuild('draw');
    showMobileLayout('standard');
  }, panelType);
  await page.locator('#standardCanvas').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
}

// Middle of the top-left cell of a grid panel ("c,r") on screen, or `dx`,`dy` cells from it
async function panelPoint(page: Page, key: string, dx = 0, dy = 0) {
  return page.evaluate(({ k, dx, dy }) => {
    const [gx, gy] = freeEditData().moved.get(k).split(',').map(Number);
    const c = document.getElementById('standardCanvas') as HTMLCanvasElement;
    const b = c.getBoundingClientRect();
    const at = (v: number, v0: number) => (v - v0 + 0.5) * freeView.cellPx;
    return { x: b.left + at(gx + dx, freeView.gx0) * b.width / c.width, y: b.top + at(gy + dy, freeView.gy0) * b.height / c.height };
  }, { k: key, dx, dy });
}

const view = (page: Page) => page.evaluate(() => {
  const c = document.getElementById('standardCanvas') as HTMLCanvasElement;
  return { ...freeView, w: c.width, h: c.height };
});
const pixels = (page: Page) => page.evaluate(() => (document.getElementById('standardCanvas') as HTMLCanvasElement).toDataURL());

async function dragBox(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(200);
}

test.describe('Select tool on a drawn wall @desktop', () => {
  test.skip(({ isMobile }) => !!isMobile, 'mouse gestures');

  test('should keep the drawing grid as it is when Select is picked', async ({ page }) => {
    await setupDrawnWall(page);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(100);
    const before = { view: await view(page), pixels: await pixels(page) };
    await page.locator('#freeToolSelectBtn').click();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(200);
    expect(await view(page)).toEqual(before.view);
    expect(await pixels(page)).toBe(before.pixels);
  });

  for (const type of ['', 'CB5_MKII']) {
    test(`should assign a circuit to the panels boxed, on the right panels ${type}`, async ({ page }) => {
      await setupDrawnWall(page, type);
      await page.locator('#freeToolSelectBtn').click();
      await dragBox(page, await panelPoint(page, '0,0', -1, -1), await panelPoint(page, '1,1'));
      expect(await page.evaluate(() => freeSelected.size)).toBe(4);
      const p = await panelPoint(page, '1,1');
      await page.mouse.click(p.x, p.y, { button: 'right' });
      await page.locator('#panelContextMenu').getByText('Assign Circuit # to 4 panel(s)').click();
      await page.locator('#customAlertInput2').fill('3');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => [...customCircuitAssignments.keys()].sort())).toEqual(['0,0', '0,1', '1,0', '1,1']);
    });
  }

  test('should delete the selected panel once with the Delete key, with the menu open', async ({ page }) => {
    await setupDrawnWall(page);
    await page.locator('#freeToolSelectBtn').click();
    const p = await panelPoint(page, '2,1');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await expect(page.locator('#panelContextMenu')).toBeVisible();
    await page.keyboard.press('Delete');
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => [...deletedPanels])).toEqual(['2,1']);
    await page.evaluate(() => undo());
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => deletedPanels.size)).toBe(0);
  });

  test('should shrink the wall when its last column is deleted from the menu', async ({ page }) => {
    await setupDrawnWall(page);
    await page.locator('#freeToolSelectBtn').click();
    await dragBox(page, await panelPoint(page, '5,0', 1, -1), await panelPoint(page, '5,3'));
    const p = await panelPoint(page, '5,0');
    await page.mouse.click(p.x, p.y, { button: 'right' });
    await page.locator('#panelContextMenu').getByText('Delete 4 panel(s)').click();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => ({ w: screens[currentScreenId].data.panelsWide, d: deletedPanels.size }))).toEqual({ w: 5, d: 0 });
  });

  test('should move a selected panel and drop the selection when another screen opens', async ({ page }) => {
    await setupDrawnWall(page);
    await page.locator('#freeToolSelectBtn').click();
    await dragBox(page, await panelPoint(page, '5,3'), await panelPoint(page, '5,3', 1, 0));
    expect(await page.evaluate(() => freeEditData().freePanels.length)).toBe(24);
    expect(await page.evaluate(() => freeEditData().freePanels.some((f: any) => f.gx === 6 && f.gy === 3))).toBe(true);
    await page.evaluate(() => undo());
    await page.waitForTimeout(200);
    const p = await panelPoint(page, '0,0');
    await page.mouse.click(p.x, p.y);
    expect(await page.evaluate(() => freeSelected.size)).toBe(1);
    await page.evaluate(() => (window as any).addNewScreen());
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => { calculate(); return freeSelected.size; })).toBe(0);
  });
});
