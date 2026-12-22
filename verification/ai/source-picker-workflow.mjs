import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function checkSourcePickers(page, chat, output, engine) {
  await page.getByTestId('mobile-ai-chat-button').click();
  const input = chat.getByTestId('chat-panel-input');
  await input.waitFor();
  const content = chat.locator('ai-chat-content');
  const configuration = await content.evaluateHandle(element => element.searchMenuConfig);
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const drawing = canvas.getContext('2d');
    drawing.fillStyle = '#ff0000';
    drawing.fillRect(0, 0, 1, 1);
    window.sourcePickerFixture = { descriptor: Object.getOwnPropertyDescriptor(window, 'showOpenFilePicker'), getFileCalls: 0 };
    Object.defineProperty(window, 'showOpenFilePicker', { configurable: true, writable: true, value: undefined });
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
  const openMenu = async () => {
    const button = chat.getByRole('button', { name: 'Add context', exact: true });
    try {
      await button.click({ timeout: 10000 });
      await page.getByTestId('ai-add-popover').waitFor({ timeout: 10000 });
    } catch (error) {
      const state = await chat.getByTestId('chat-panel-input-container').evaluate(element => {
        const owner = element.querySelector('ai-chat-add-context');
        return {
          inputConnected: element.isConnected,
          runtimeStatus: element.runtime?.getSnapshot().status,
          contextAborted: element.contextSignal?.aborted,
          ownerConnected: owner?.isConnected,
          ownerContextAborted: owner?.contextSignal?.aborted,
          menuEnabled: owner?.searchMenuConfig?.addContextAvailable,
          popupControllerExists: !!owner?.abortController,
          popupControllerAborted: owner?.abortController?.signal.aborted,
          portalCount: document.querySelectorAll('.blocksuite-portal').length,
          focusedTag: document.activeElement?.tagName,
          buttonDisabled: owner?.addButton?.disabled,
          ancestors: (() => {
            const result = [];
            let current = owner?.addButton;
            while (current) {
              result.push({ tag: current.tagName, role: current.getAttribute('role'), ariaDisabled: current.getAttribute('aria-disabled'), disabled: current.hasAttribute('disabled'), inert: current.hasAttribute('inert') });
              current = current.parentElement ?? current.getRootNode()?.host;
            }
            return result;
          })(),
        };
      }).catch(() => ({ inputUnavailable: true }));
      console.log(JSON.stringify({ engine, stage: 'source-picker-open-failed', state }));
      await page.screenshot({ path: join(output, `${engine}-source-picker-open-failed.png`), animations: 'disabled' });
      throw error;
    }
  };
  try {
    await content.evaluate(async element => {
      const fixture = window.sourcePickerFixture;
      fixture.ownConfiguration = Object.getOwnPropertyDescriptor(element, 'searchMenuConfig');
      let owner = element;
      let descriptor;
      while (owner && !descriptor) {
        descriptor = Object.getOwnPropertyDescriptor(owner, 'searchMenuConfig');
        owner = Object.getPrototypeOf(owner);
      }
      if (!descriptor?.get || !descriptor?.set) throw new Error('Expected reactive search configuration accessor');
      fixture.latestConfiguration = element.searchMenuConfig;
      fixture.availabilityOverrides = 0;
      Object.defineProperty(element, 'searchMenuConfig', {
        configurable: true,
        get() { return descriptor.get.call(this); },
        set(configuration) {
          fixture.latestConfiguration = configuration;
          if (!configuration.addContextAvailable) fixture.availabilityOverrides += 1;
          descriptor.set.call(this, { ...configuration, addContextAvailable: true });
        },
      });
      element.searchMenuConfig = fixture.latestConfiguration;
      await element.updateComplete;
    });
    await openMenu();
    const navigationPopup = page.locator('chat-panel-add-popover');
    await navigationPopup.evaluate(async element => {
      window.sourcePickerFixture.menuSelections = [];
      const entries = ['alpha', 'beta', 'gamma'].map(key => ({
        key, name: key, icon: '',
        action: () => { window.sourcePickerFixture.menuSelections.push(key); },
      }));
      window.sourcePickerFixture.menuEntries = entries;
      element.searchMenuConfig = {
        ...element.searchMenuConfig,
        getTagMenuGroup: () => ({ name: 'QA sources', items: entries }),
      };
      await element.updateComplete;
    });
    await page.getByTestId('ai-chat-with-tags').click();
    const search = navigationPopup.locator('.search-input');
    await search.focus();
    await search.press('ArrowDown');
    await navigationPopup.evaluate(async element => {
      const [alpha, beta, gamma] = window.sourcePickerFixture.menuEntries;
      element._searchGroups = [{ name: 'QA sources', items: [gamma, alpha, beta] }];
      await element.updateComplete;
    });
    await search.press('Enter');
    assert.deepEqual(await page.evaluate(() => window.sourcePickerFixture.menuSelections), ['beta']);
    await navigationPopup.evaluate(async element => {
      const [alpha, , gamma] = window.sourcePickerFixture.menuEntries;
      element._searchGroups = [{ name: 'QA sources', items: [gamma, alpha] }];
      await element.updateComplete;
    });
    await search.press('Enter');
    assert.deepEqual(await page.evaluate(() => window.sourcePickerFixture.menuSelections), ['beta']);
    await search.press('ArrowDown');
    await search.press('Enter');
    assert.deepEqual(await page.evaluate(() => window.sourcePickerFixture.menuSelections), ['beta', 'gamma']);
    await navigationPopup.evaluate(async element => {
      const stale = element.querySelector('[data-id="alpha"]');
      element._searchGroups = [{ name: 'QA sources', items: [] }];
      stale.click();
      await element.updateComplete;
    });
    await search.press('Enter');
    assert.deepEqual(await page.evaluate(() => window.sourcePickerFixture.menuSelections), ['beta', 'gamma']);
    await page.evaluate(() => {
      const outside = document.createElement('input');
      outside.dataset.testid = 'source-picker-outside-keyboard';
      document.body.append(outside);
      outside.focus();
    });
    const outside = page.getByTestId('source-picker-outside-keyboard');
    await outside.press('ArrowDown');
    await outside.press('Enter');
    await outside.press('Escape');
    assert.equal(await navigationPopup.evaluate(element => element.abortController.signal.aborted), false);
    await outside.evaluate(element => element.remove());
    await search.focus();
    await search.press('Escape');
    await page.getByTestId('ai-add-popover').waitFor({ state: 'detached' });
    assert(await chat.isVisible(), 'Closing the picker must not close the chat');

    await openMenu();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByTestId('ai-chat-with-images').click(),
    ]);
    assert(await chooser.element().evaluate(element => element.isConnected), 'Opening the standard picker must not trigger popup click-away');
    await chooser.setFiles({ name: 'picked.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => document.querySelector('ai-chat-content')?.chatContextValue.images.length === 1);
    const saved = await content.evaluate(async element => {
      const draft = await element.aiDraftService.getDraft();
      return draft.images.map(image => ({ name: image.name, size: image.size, type: image.type }));
    });
    assert.deepEqual(saved, [{ name: 'picked.png', size: png.length, type: 'image/png' }]);
    const image = chat.locator('image-preview-grid img').first();
    await image.evaluate(image => image.decode());
    await page.screenshot({ path: join(output, `${engine}-source-picker.png`), animations: 'disabled' });
    await chat.getByRole('button', { name: 'Remove image: picked.png', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('ai-chat-content')?.chatContextValue.images.length === 0);

    await openMenu();
    const [cancelledChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByTestId('ai-chat-with-images').click(),
    ]);
    const oldInput = cancelledChooser.element();
    await content.evaluate(async element => { await element.runtime.dispatch({ type: 'initialize' }); });
    await page.getByTestId('ai-add-popover').waitFor({ state: 'detached' });
    assert.equal(await page.locator('input.affine-upload-input').count(), 0);
    await oldInput.evaluate(input => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(['obsolete'], 'obsolete.png', { type: 'image/png' }));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(await content.evaluate(element => element.chatContextValue.images.length), 0);
    await oldInput.dispose();

    await page.evaluate(() => {
      window.showOpenFilePicker = () => {
        window.sourcePickerFixture.pending = Promise.withResolvers();
        return window.sourcePickerFixture.pending.promise;
      };
    });
    await openMenu();
    await page.getByTestId('ai-chat-with-files').click();
    await page.waitForFunction(() => !!window.sourcePickerFixture.pending);
    const popover = await page.locator('chat-panel-add-popover').elementHandle();
    await content.evaluate(async element => { await element.runtime.dispatch({ type: 'initialize' }); });
    await page.getByTestId('ai-add-popover').waitFor({ state: 'detached' });
    await page.waitForFunction(element => !element.picker, popover);
    await page.evaluate(() => {
      window.sourcePickerFixture.pending.resolve([{
        getFile: async () => {
          window.sourcePickerFixture.getFileCalls++;
          return new File(['obsolete'], 'obsolete.txt');
        },
      }]);
    });
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => window.sourcePickerFixture.getFileCalls), 0);
    assert.deepEqual(await content.evaluate(async element => {
      const draft = await element.aiDraftService.getDraft();
      return { images: element.chatContextValue.images.length, savedImages: draft.images.length, selectors: element.runtime.getSnapshot().composer.scopeSelection.items.length };
    }), { images: 0, savedImages: 0, selectors: 0 });
    await popover.dispose();
    const availabilityOverrides = await page.evaluate(() => window.sourcePickerFixture.availabilityOverrides);
    const evidence = { engine, actualMobileComposerAndPopup: true, stableKeyboardSelectionAcrossReorder: true, removedSelectionRequiresNavigation: true, emptyEnterAndStaleClickAreInert: true, outsideKeyboardIsNotIntercepted: true, searchResults: 'synthetic entries in actual bundled popup', standardInputChooserUploadsAndPersists: true, ownerInvalidationRemovesPendingInputAndPopup: true, detachedInputCannotAppendImages: true, cancelledNativeResponseCannotReadFiles: true, nativePickerResponse: 'synthetic delayed File System Access API', localContextMenuEnabledForFixture: true, availabilityOverrides, realProvider: false };
    await writeFile(join(output, `${engine}-source-picker.json`), JSON.stringify(evidence, null, 2) + '\n');
    console.log(JSON.stringify(evidence));
  } finally {
    await content.evaluate((element, configuration) => {
      const fixture = window.sourcePickerFixture;
      if (fixture?.ownConfiguration) Object.defineProperty(element, 'searchMenuConfig', fixture.ownConfiguration);
      else delete element.searchMenuConfig;
      element.searchMenuConfig = fixture?.latestConfiguration ?? configuration;
    }, configuration).catch(() => {});
    await configuration.dispose();
    await page.evaluate(() => {
      const fixture = window.sourcePickerFixture;
      if (fixture?.descriptor) Object.defineProperty(window, 'showOpenFilePicker', fixture.descriptor);
      else delete window.showOpenFilePicker;
      document.querySelector('[data-testid="source-picker-outside-keyboard"]')?.remove();
      delete window.sourcePickerFixture;
    });
    if (await chat.isVisible()) await chat.getByRole('button', { name: 'Close', exact: true }).click();
    await chat.waitFor({ state: 'detached' });
  }
}
