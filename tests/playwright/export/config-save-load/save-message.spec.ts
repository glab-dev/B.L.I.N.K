import { test, expect } from '../../fixtures/base';
import { AppHelpers } from '../../helpers/app-helpers';

/**
 * "Saved successfully" only shows when the app knows the file was saved
 */
test.describe('Save As message', () => {
  test.beforeEach(async ({ page }) => {
    await AppHelpers.setupAppWithDimensions(page, 4, 3);
    await page.evaluate(() => { (window as any)._blinkIsMobileDevice = () => false; });
  });

  test('stays quiet when the browser takes over the download, as Safari does', async ({ page }) => {
    await page.evaluate(() => { (window as any).showSaveFilePicker = undefined; });
    const download = page.waitForEvent('download');
    await page.evaluate(() => (window as any).saveConfiguration());
    expect((await download).suggestedFilename()).toContain('.blinkled');
    await page.waitForTimeout(300);
    await expect(page.getByText('saved successfully')).toHaveCount(0);
  });

  test('shows once the file is written', async ({ page }) => {
    await page.evaluate(() => {
      const w = window as any;
      w.steps = [];
      w.showSaveFilePicker = async () => {
        await new Promise(r => setTimeout(r, 200));
        w.steps.push('picked');
        return { createWritable: async () => ({ write: async () => {}, close: async () => { w.steps.push('written'); } }) };
      };
      const alert = w.showAlert;
      w.showAlert = (...args: any[]) => { w.steps.push('message'); return alert(...args); };
      return w.saveConfiguration();
    });
    expect(await page.evaluate(() => (window as any).steps)).toEqual(['picked', 'written', 'message']);
    await expect(page.getByText('saved successfully')).toBeVisible();
  });
});
