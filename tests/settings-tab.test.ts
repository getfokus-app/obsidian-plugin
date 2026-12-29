import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FokusSettingTab } from '@/settings/settings-tab';
import { DEFAULT_API_URL, withDefaults, type PluginData } from '@/sync/state';

/** Records what each row says and which callbacks its controls were given. */
const ui = vi.hoisted(() => ({ rows: [] as any[], modern: true }));

vi.mock('obsidian', () => {
  const control = (row: any, kind: string) => {
    const c: any = { kind, inputEl: {} };
    for (const name of ['setValue', 'setPlaceholder', 'setButtonText', 'setDisabled', 'setCta']) {
      c[name] = () => c;
    }
    c.onChange = c.onClick = (handler: unknown) => ((c.fire = handler), c);
    row.controls.push(c);
    return c;
  };
  class Setting {
    name = '';
    desc = '';
    controls: any[] = [];
    constructor() {
      ui.rows.push(this);
    }
    setName = (name: string) => ((this.name = name), this);
    setDesc = (desc: string) => ((this.desc = desc), this);
    addToggle = (cb: (c: any) => void) => (cb(control(this, 'toggle')), this);
    addText = (cb: (c: any) => void) => (cb(control(this, 'text')), this);
    addTextArea = (cb: (c: any) => void) => (cb(control(this, 'textarea')), this);
    addButton = (cb: (c: any) => void) => (cb(control(this, 'button')), this);
  }
  class PluginSettingTab {
    containerEl = { empty: () => void (ui.rows.length = 0) };
  }
  return {
    Setting,
    PluginSettingTab,
    Notice: class {},
    debounce: (fn: () => void) => fn,
    normalizePath: (path: string) => path,
    requireApiVersion: () => ui.modern,
  };
});

let data: PluginData;
let connected: boolean;

const makeTab = () => {
  const plugin = {
    data,
    token: undefined,
    saveData: vi.fn(),
    setToken: vi.fn(),
    get connected() {
      return connected;
    },
    connect: async () => ((connected = true), { workspaceName: 'Home' }),
  };
  return new FokusSettingTab({} as never, plugin as never);
};

/** The rows Obsidian 1.13 draws from the definitions. */
const drawDeclarative = async (tab: any) => {
  const { Setting } = (await import('obsidian')) as any;
  ui.rows.length = 0;
  for (const definition of tab.getSettingDefinitions()) {
    if (definition.visible?.() === false) continue;
    definition.render(new Setting().setName(definition.name));
  }
  return ui.rows.map((row) => row.name);
};

beforeEach(() => {
  data = withDefaults(null);
  connected = false;
  ui.modern = true;
  ui.rows.length = 0;
});

describe('settings search (Obsidian 1.13)', () => {
  it('declares every setting by name so Obsidian can find it', () => {
    const names = (makeTab() as any).getSettingDefinitions().map((d: any) => d.name);

    expect(names).toEqual([
      'Developer mode',
      'Fokus server',
      'Access token',
      'Connect',
      'Folders to sync',
      'Status',
    ]);
  });

  it('draws the same rows from the definitions as on an older Obsidian', async () => {
    const tab = makeTab();
    const declarative = await drawDeclarative(tab);
    (tab as any).display();

    expect(ui.rows.map((row) => row.name)).toEqual(declarative);
    expect(declarative).toEqual([
      'Developer mode',
      'Access token',
      'Connect',
      'Folders to sync',
      'Not connected yet.',
    ]);
  });

  it('shows the address row once the server is not the live one', async () => {
    data.settings.apiUrl = 'http://localhost:3000';

    expect(await drawDeclarative(makeTab())).toContain('Fokus server');
    expect(data.settings.apiUrl).not.toBe(DEFAULT_API_URL);
  });

  it.each([true, false])('redraws after connecting (1.13 or later: %s)', async (modern) => {
    ui.modern = modern;
    const tab = makeTab() as any;
    tab.update = vi.fn();
    tab.display();
    const redraw = vi.spyOn(tab, 'draw');

    await ui.rows.find((row) => row.name === 'Connect').controls[0].fire();

    expect(tab.update).toHaveBeenCalledTimes(modern ? 1 : 0);
    expect(redraw).toHaveBeenCalledTimes(modern ? 0 : 1);
  });
});
