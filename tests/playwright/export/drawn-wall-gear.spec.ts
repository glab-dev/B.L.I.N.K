import { test, expect } from '../fixtures/base';
import { AppHelpers } from '../helpers/app-helpers';

/**
 * A wall drawn by hand lists its panels in every gear export (export/pdf.js): the PDF gear
 * lists, the gear text (.txt and email) and the inventory file, as the Gear tab does.
 */
test.describe('Drawn wall gear in exports', () => {
  const evalIn = (page, code: string) => page.evaluate(code => (window as any).eval(code), code);

  test('lists the drawn wall\'s panels in the PDF, text and inventory gear', async ({ page }) => {
    await AppHelpers.setupApp(page, 'complex');
    // Three columns of two CB5 panels, the middle one a cell lower, so it can't be a grid
    await evalIn(page, `(async () => {
      document.getElementById('panelType').value = 'CB5_MKII';
      calculate();
      await setWallBuild('draw');
      const data = screens[currentScreenId].data;
      const c = freeCells(getAllPanels()[data.panelType], data.freeCell_mm);
      const list = [];
      for (let x = 0; x < 3; x++) for (let y = 0; y < 2; y++) list.push({ type: data.panelType, gx: x * c.cw, gy: y * c.ch + (x === 1 ? 1 : 0) });
      commitFreePanels(list);
    })()`);
    expect(await evalIn(page, 'isFreeCurrentScreen()')).toBe(true);

    const r = await evalIn(page, `(() => {
      const d = buildGearListData(getScreenIdsInOrder());
      const sd = d.screens[0];
      return {
        pdf: gearScreenItems(sd).eqItems,
        rows: pdfBuildGearRows(sd).filter(row => !row.isHeader).map(row => row.qty + ' ' + row.item),
        text: buildGearListText(d),
        inventory: buildGearInventoryContent(d)
      };
    })()`);
    expect(r.pdf).toEqual([{ qty: 6, item: 'ROE Visual CB5 MKII' }]);
    expect(r.rows).toContain('6 ROE Visual CB5 MKII');
    expect(r.text).toContain('6 x ROE Visual CB5 MKII');
    expect(r.text).not.toContain('0 x');
    expect(r.inventory).toMatch(/ROE Visual CB5 MKII\t6\t/);
  });
});
