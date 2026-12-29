import {
  App,
  Notice,
  PluginSettingTab,
  Setting,
  debounce,
  normalizePath,
  requireApiVersion,
  type SettingDefinitionRender,
} from 'obsidian';

import type FokusSyncPlugin from '@/main';
import { DEFAULT_API_URL, showsCustomServer } from '@/sync/state';

/**
 * Settings.
 *
 * The token is pasted rather than obtained through a sign-in flow: Obsidian has
 * no secure storage, so the fewer credentials this plugin holds the better. A
 * Fokus access token is scoped, expires, and can be revoked on its own without
 * touching the user's password or their other sessions.
 */
export class FokusSettingTab extends PluginSettingTab {
  constructor(
    app: App,
    private plugin: FokusSyncPlugin,
  ) {
    super(app, plugin);
  }

  /**
   * Saving on every keystroke wrote data.json once per character — and
   * persisted every partial prefix of the token to disk along the way.
   */
  private readonly save = debounce(() => void this.plugin.saveData(this.plugin.data), 600, true);

  /**
   * One list of rows for both renderers. Obsidian 1.13 draws it itself and reads
   * the names into its settings search; older versions go through `display()`.
   */
  getSettingDefinitions(): SettingDefinitionRender[] {
    const settings = this.plugin.data.settings;

    return [
      {
        name: 'Developer mode',
        desc: 'Point the plugin at a local or staging Fokus server instead of the live one.',
        render: (setting) => {
          setting.addToggle((toggle) =>
            toggle.setValue(showsCustomServer(settings)).onChange((value) => {
              settings.customServer = value;
              // Turning it off returns to Fokus rather than keeping the old URL out
              // of sight, which would leave the plugin pointed somewhere the
              // settings screen no longer admits to.
              if (!value) settings.apiUrl = DEFAULT_API_URL;
              this.save();
              this.redraw();
            }),
          );
        },
      },
      {
        name: 'Fokus server',
        desc: 'The address of your Fokus API.',
        // Forced on whenever the stored URL is not the default, so a non-live
        // server can never sit hidden behind a toggle that is off. Hidden
        // configuration that still takes effect is how "it points at the wrong
        // server" becomes impossible to diagnose from the screen.
        visible: () => showsCustomServer(settings),
        render: (setting) => {
          setting.addText((text) =>
            text
              .setPlaceholder(DEFAULT_API_URL)
              .setValue(settings.apiUrl)
              .onChange((value) => {
                settings.apiUrl = value.trim() || DEFAULT_API_URL;
                this.save();
              }),
          );
        },
      },
      {
        name: 'Access token',
        desc: 'Create one in Fokus, under Settings → Integrations → Obsidian.',
        // An ordinary password field, not Obsidian's own secret picker. That
        // component makes the user name the secret so it can be shared between
        // plugins — pointless for a token that is ours alone, and it turns pasting
        // a token into inventing an id. The value still goes to the OS keychain;
        // the id is a constant the user never sees.
        render: (setting) => {
          setting.addText((text) => {
            text.inputEl.type = 'password';
            text
              .setPlaceholder('Paste your token')
              .setValue(this.plugin.token ?? '')
              .onChange((value) => {
                this.plugin.setToken(value);
              });
          });
        },
      },
      {
        name: 'Connect',
        aliases: ['Connection', 'Reconnect'],
        render: (setting) => this.renderConnection(setting),
      },
      {
        name: 'Folders to sync',
        desc: 'One vault folder per line. Nothing syncs until you list at least one.',
        render: (setting) => {
          setting.addTextArea((area) =>
            area
              .setPlaceholder('Work\nAreas/Projects')
              .setValue(settings.folders.join('\n'))
              .onChange(async (value) => {
                // normalizePath so a pasted './Work', 'Work\\Sub' or a trailing
                // space does not silently match nothing.
                settings.folders = value
                  .split('\n')
                  .map((line) => line.trim())
                  .filter(Boolean)
                  .map((line) => normalizePath(line));
                this.save();
              }),
          );
        },
      },
      {
        name: 'Status',
        render: (setting) => this.renderStatus(setting),
      },
    ];
  }

  display(): void {
    this.draw();
  }

  private draw(): void {
    this.containerEl.empty();
    for (const row of this.getSettingDefinitions()) {
      if (typeof row.visible === 'function' && !row.visible()) continue;
      const setting = new Setting(this.containerEl).setName(row.name);
      if (row.desc) setting.setDesc(row.desc);
      row.render(setting, undefined as never);
    }
  }

  /** Obsidian 1.13 ignores `display()` once there are definitions. */
  private redraw(): void {
    if (requireApiVersion('1.13.0')) this.update();
    else this.draw();
  }

  /**
   * The row has to say which state it is in. Reading "Connect" under a line
   * that already says "Connected" invites the user to press it again to find
   * out which one is lying.
   */
  private renderConnection(setting: Setting): void {
    const connected = this.plugin.connected;
    setting
      .setName(connected ? 'Connection' : 'Connect')
      .setDesc(
        connected
          ? 'This vault is registered with Fokus. Reconnect after changing the token or the server.'
          : 'Registers this vault with Fokus and picks a workspace.',
      )
      .addButton((button) => {
        button.setButtonText(connected ? 'Reconnect' : 'Connect');
        // Only the primary action gets CTA styling; once connected it is a
        // rarely-needed repair, not the thing to do next.
        if (!connected) button.setCta();
        return button.onClick(async () => {
          button.setDisabled(true);
          try {
            const status = await this.plugin.connect();
            new Notice(`Connected to ${status.workspaceName}.`);
            this.redraw();
          } catch (error) {
            new Notice(`Could not connect: ${describe(error)}`);
          } finally {
            button.setDisabled(false);
          }
        });
      });
  }

  private renderStatus(setting: Setting): void {
    const connected = this.plugin.connected;
    const linked = Object.keys(this.plugin.data.entries).length;
    setting.setName(connected ? `Connected. ${linked} note(s) linked.` : 'Not connected yet.');
    // Connecting registers the vault; it does not sync anything. Without this
    // line the reasonable conclusion from "Connected. 0 note(s) linked." is that
    // something is broken, when in fact nothing has been asked for yet.
    if (connected && linked === 0) {
      setting.setDesc(
        'Nothing has synced yet. Edit a note in one of these folders, or run "Sync every note in the selected folders" from the command palette.',
      );
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
