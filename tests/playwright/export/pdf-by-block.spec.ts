import { test, expect } from '../fixtures/base';
import { AppHelpers } from '../helpers/app-helpers';

/**
 * The PDF report by block (export/pdf-blocks.js)
 */
test.describe('PDF report by block', () => {
  const evalIn = (page, code: string) => page.evaluate(code => (window as any).eval(code), code);

  // Two screens, each in its own block when `blocks` is 2
  const setup = async (page, blocks: number) => {
    await AppHelpers.setupAppWithDimensions(page, 4, 3);
    await evalIn(page, `addNewScreen(); document.getElementById('panelsWide').value = 3; document.getElementById('panelsHigh').value = 2;
      syncFromPanels(); calculate(); switchAppMode('combined'); toggleCombinedScreen('screen_1');`);
    if (blocks === 2) await evalIn(page, 'addCombinedBlock()');
    await evalIn(page, `toggleCombinedScreen('screen_2')`);
  };

  // The report's pages as text, and how many it meant to have
  const report = (page, opts: string) => evalIn(page, `(async () => {
    const opts = ${opts};
    pdfPageOrientation = 'l';
    const doc = pdfReportDocument(opts, pdfReportCapture(opts));
    const planned = doc.content.length;
    const blob = await new Promise(resolve => pdfMake.createPdf(doc).getBlob(resolve));
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) pages.push((await (await pdf.getPage(i)).getTextContent()).items.map(t => t.str).join(' ').replace(/\\s+/g, ' '));
    return { planned, pages };
  })()`);

  test('starts by block once a block has screens, and by screen when none has', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'phones export without the preview');
    await setup(page, 2);
    await evalIn(page, 'openPrintPreview()');
    await expect(page.locator('#ppReportBySection')).toBeVisible();
    await expect(page.locator('#ppByBlock')).toHaveClass(/active/);
    await expect(page.locator('#ppOrientLandscape')).toHaveClass(/active/);
    await expect(page.locator('#ppTablesRow')).toBeVisible();
    await page.locator('#ppByScreen').click();
    await expect(page.locator('#ppTablesRow')).toBeHidden();
    await expect(page.locator('#ppOrientPortrait')).toHaveClass(/active/);
    // One block with screens in it still starts by block
    await evalIn(page, `closePrintPreview(); deleteCombinedBlock('block_2'); openPrintPreview()`);
    await expect(page.locator('#ppReportBySection')).toBeVisible();
    expect(await evalIn(page, 'pdfReportBy')).toBe('block');
    // With no screen in any block it starts by screen
    await evalIn(page, `closePrintPreview(); combinedBlocks.forEach(b => b.selected.clear()); openPrintPreview()`);
    await expect(page.locator('#ppReportBySection')).toBeHidden();
    expect(await evalIn(page, 'pdfReportBy')).toBe('screen');
  });

  test('gives each block its drawings and gear list, and the show its own page', async ({ page }) => {
    await setup(page, 2);
    const view = `JSON.stringify([combinedBlocks.map(b => [...b.selected]), currentCombinedBlockId, combinedSelectedScreens.size, pdfWhiteBgMode, combinedPrintScale])`;
    const before = await evalIn(page, view);
    const r = await report(page, '{ byBlock: true, specs: true, gearList: true, standard: true, power: true, data: true, structure: true, cabling: true, tables: false }');
    expect(r.pages.length).toBe(r.planned); // nothing ran over onto a page of its own
    expect(r.pages.length).toBe(2 + 2 * 6 + 1); // summary and screens, six per block, the show's gear
    for (const name of ['Block 1', 'Block 2']) {
      for (const label of ['OVERVIEW', 'STANDARD', 'POWER', 'DATA', 'STRUCTURE', 'CABLING']) {
        expect(r.pages.filter((t: string) => t.includes(name) && t.includes(label)).length).toBeGreaterThan(0);
      }
    }
    // Each block's gear list sits under its overview when it fits there
    const overviews = r.pages.filter((t: string) => t.includes('OVERVIEW'));
    for (const t of overviews) expect(t).toContain('POWER CABLES');
    const show = r.pages[r.pages.length - 1];
    for (const title of ['PROCESSORS', 'DISTRO', 'SPARES']) expect(show).toContain(title);
    expect(overviews.some((t: string) => t.includes('SPARES'))).toBe(false);
    expect(await evalIn(page, view)).toBe(before); // the Combined view is left as it was
  });

  test('shows the preview pages at exactly the size they are drawn, so text stays sharp', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'phones export without the preview');
    await setup(page, 2);
    await evalIn(page, 'openPrintPreview()');
    await expect(page.locator('#pdfPreviewPages canvas').first()).toBeVisible({ timeout: 30000 });
    const pages = await evalIn(page, `[...document.querySelectorAll('#pdfPreviewPages canvas')].map(c => [c.clientWidth * devicePixelRatio - c.width, c.clientHeight * devicePixelRatio - c.height])`);
    for (const off of pages) expect(off).toEqual([0, 0]);
  });

  test('draws the Standard layout for print in as much detail as the Power layout', async ({ page, isMobile }) => {
    test.skip(!!isMobile, 'phones draw at half the detail');
    await setup(page, 1);
    const widths = await evalIn(page, `(() => { const images = Object.values(pdfCaptureBlocks())[0]; return [images.standard.width, images.power.width]; })()`);
    expect(Math.abs(widths[0] - widths[1])).toBeLessThan(20);
  });

  test('lists screens by name within each block, wherever they are placed', async ({ page }) => {
    await AppHelpers.setupAppWithDimensions(page, 4, 3);
    await evalIn(page, `['screen_2', 'screen_3', 'screen_4'].forEach(() => addNewScreen());
      ['B1-B', 'B2-A', 'B1-A', 'B1-J'].forEach((name, i) => { const s = screens['screen_' + (i + 1)]; s.name = name; s.data.panelsWide = 3; s.data.panelsHigh = 2; });
      loadScreenData(currentScreenId); switchAppMode('combined');
      ['screen_1', 'screen_3', 'screen_4'].forEach(id => toggleCombinedScreen(id));
      addCombinedBlock(); toggleCombinedScreen('screen_2');
      combinedScreenPositions = { screen_1: { x: 0, y: 0 }, screen_3: { x: 5, y: 0 }, screen_4: { x: 2, y: 9 } };`);
    expect(await evalIn(page, 'pdfScreenOrder().map(id => screens[id].name)')).toEqual(['B1-A', 'B1-B', 'B1-J', 'B2-A']);
    expect(await evalIn(page, 'pdfReportBlocks().map(b => b.screenIds.map(id => screens[id].name).join(" "))')).toEqual(['B1-A B1-B B1-J', 'B2-A']);
  });

  test('puts the next screens of a long gear list on the next sheet', async ({ page }) => {
    await AppHelpers.setupAppWithDimensions(page, 4, 3);
    await evalIn(page, `for (let i = 0; i < 9; i++) { addNewScreen(); document.getElementById('panelsWide').value = 3; document.getElementById('panelsHigh').value = 2; syncFromPanels(); calculate(); } saveCurrentScreenData();`);
    const text = await evalIn(page, `(async () => {
      pdfPageOrientation = 'p';
      const opts = Object.assign(_viewExportBaseMask(), { gearList: true, summary: false });
      const blob = await new Promise(resolve => pdfMake.createPdf(buildComplexPdf(opts, {})).getBlob(resolve));
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
      const width = (await pdf.getPage(1)).view[2];
      const seen = [];
      for (let i = 1; i <= pdf.numPages; i++) (await (await pdf.getPage(i)).getTextContent()).items.forEach(t => { if (t.transform[4] + t.width <= width) seen.push(t.str); });
      return seen.join('').replace(/\\s+/g, '');
    })()`);
    for (let i = 1; i <= 10; i++) expect(text).toContain('SCREEN' + i);
  });
});
