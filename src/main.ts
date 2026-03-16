/**
 * @file main.ts
 * @description Main plugin entry point for Obsidian Fellow Extension.
 * Handles lifecycle events (loading, unloading), view registration, 
 * and wires up the event cache with the Obsidian workspace.
 */

import { StatusBarManager } from './features/statusbar/StatusBarManager';
import { ensureCalendarIds, migrateAndSanitizeSettings } from './core/settings/utilsSettings';
import { PLUGIN_SLUG } from './types';
import EventCache from './core/EventCache';
import { toEventInput } from './core/interop';
import { manageTimezone } from './features/Timezone';
import { Notice, Plugin, App, EventRef, Workspace } from 'obsidian';
import { initializeI18n, t } from './features/i18n/i18n';
import './styles.css';

import type { CalendarView } from './calendar/view';
import { FullCalendarSettings, DEFAULT_SETTINGS } from './core/settings';
import { ProviderRegistry } from './integrations/Registry';
import { LazySettingsTab } from './core/settings/LazySettingsTab';

const FULL_CALENDAR_VIEW_TYPE = 'full-calendar-view';
const FULL_CALENDAR_SIDEBAR_VIEW_TYPE = 'full-calendar-sidebar-view';

export default class FullCalendarPlugin extends Plugin {
  private _settings: FullCalendarSettings = DEFAULT_SETTINGS;

  statusBarManager!: StatusBarManager;

  get settings(): FullCalendarSettings {
    return this._settings;
  }

  set settings(newSettings: FullCalendarSettings) {
    this._settings = newSettings;
    if (this.providerRegistry && (this.providerRegistry as any).updateSources) {
      (this.providerRegistry as any).updateSources(this._settings.calendarSources);
    }
  }

  isMobile: boolean = false;
  settingsTab?: LazySettingsTab;
  providerRegistry!: ProviderRegistry;
  // We geven 'null as any' mee omdat de cache de enhancer toch niet meer gebruikt in Read-Only
  cache: EventCache = new EventCache(this, null as any); 
  private _loadedSettings: string = '';
  processFrontmatter = toEventInput;

  async activateView() {
    const leaves = this.app.workspace
      .getLeavesOfType(FULL_CALENDAR_VIEW_TYPE)
      .filter(l => (l.view as CalendarView).inSidebar === false);
    if (leaves.length === 0) {
      const leaf = this.app.workspace.getLeaf('tab');
      await leaf.setViewState({ type: FULL_CALENDAR_VIEW_TYPE, active: true });
    } else {
      await Promise.all(leaves.map(l => (l.view as CalendarView).onOpen()));
    }
  }

  async onload() {
    await initializeI18n(this.app);

    this.isMobile = (this.app as App & { isMobile: boolean }).isMobile;
    this.providerRegistry = new ProviderRegistry(this);
    
    // Register external calendar sources (ICS, Google, CalDAV)
    if ((this.providerRegistry as any).registerBuiltInProviders) {
      (this.providerRegistry as any).registerBuiltInProviders();
    }

    await this.loadSettings();
    
    if ((this.providerRegistry as any).initializeInstances) {
      await (this.providerRegistry as any).initializeInstances();
    }
    await manageTimezone(this);

    if ((this.providerRegistry as any).setCache) {
      (this.providerRegistry as any).setCache(this.cache);
    }
    if ((this.providerRegistry as any).listenForSourceChanges) {
      (this.providerRegistry as any).listenForSourceChanges();
    }

    this.statusBarManager = new StatusBarManager(this);
    this.statusBarManager.update(this.settings);
    
    // Setup event listeners for settings updates
    type WorkspaceEvents = Workspace & {
      on: ((name: 'full-calendar:settings-updated', cb: (settings: FullCalendarSettings) => unknown) => EventRef) &
          ((name: string, cb: (...args: unknown[]) => unknown) => EventRef);
      trigger: (name: string, ...data: unknown[]) => void;
      registerHoverLinkSource?: (id: string, def: { display: string; defaultMod: boolean }) => void;
    };

    const workspaceEvents = this.app.workspace as WorkspaceEvents;
    
    this.registerEvent(workspaceEvents.on('full-calendar:settings-updated', this.statusBarManager.update.bind(this.statusBarManager)));

    (window as any).cache = this.cache;

    // Register UI Views
    const { CalendarView } = await import('./calendar/view');

    this.registerView(FULL_CALENDAR_VIEW_TYPE, leaf => new CalendarView(leaf, this, false));
    this.registerView(FULL_CALENDAR_SIDEBAR_VIEW_TYPE, leaf => new CalendarView(leaf, this, true));

    // Add UI Ribbon Icon (Left sidebar in Obsidian)
    this.addRibbonIcon('calendar-glyph', t('ribbon.openCalendar'), async (_: MouseEvent) => {
      await this.activateView();
    });

    this.settingsTab = new LazySettingsTab(this.app, this, this.providerRegistry);
    this.addSettingTab(this.settingsTab);

    // Register Command Palette commands
    this.addCommand({
      id: 'full-calendar-reset',
      name: t('commands.resetCache'),
      callback: () => {
        // Cache reset is overbodig in Read-Only, we sluiten alleen de schermen om te verversen
        this.app.workspace.detachLeavesOfType(FULL_CALENDAR_VIEW_TYPE);
        this.app.workspace.detachLeavesOfType(FULL_CALENDAR_SIDEBAR_VIEW_TYPE);
        new Notice(t('notices.cacheReset'));
      }
    });

    this.addCommand({
      id: 'full-calendar-revalidate',
      name: t('commands.revalidateRemote'),
      callback: () => {
        if ((this.providerRegistry as any).revalidateRemoteCalendars) {
           (this.providerRegistry as any).revalidateRemoteCalendars(true);
        }
      }
    });

    this.addCommand({
      id: 'full-calendar-open',
      name: t('commands.openCalendar'),
      callback: () => {
        void this.activateView();
      }
    });

    this.addCommand({
      id: 'full-calendar-open-sidebar',
      name: t('commands.openSidebar'),
      callback: () => {
        if (this.app.workspace.getLeavesOfType(FULL_CALENDAR_SIDEBAR_VIEW_TYPE).length) return;
        const targetLeaf = this.app.workspace.getRightLeaf(false);
        if (targetLeaf) {
          void targetLeaf.setViewState({ type: FULL_CALENDAR_SIDEBAR_VIEW_TYPE });
          void this.app.workspace.revealLeaf(targetLeaf);
        }
      }
    });

    workspaceEvents.registerHoverLinkSource?.(PLUGIN_SLUG, { display: 'Obsidian Fellow', defaultMod: true });

    // Handle Google Calendar Authentication callback
    this.registerObsidianProtocolHandler('full-calendar-google-auth', async params => {
      if (params.code && params.state) {
        const { exchangeCodeForToken } = await import('./integrations/google/auth/auth');
        await exchangeCodeForToken(params.code, params.state, this);
        if (this.settingsTab) this.settingsTab.display();
      }
    });
  }

  onunload() {
    // Veilig afsluiten met optionele chaining en casten om crashen te voorkomen
    if (this.statusBarManager && (this.statusBarManager as any).unload) {
        (this.statusBarManager as any).unload();
    }
    if (this.providerRegistry && (this.providerRegistry as any).stopListening) {
        (this.providerRegistry as any).stopListening();
    }
    if (this.cache && typeof this.cache.destroy === 'function') {
        this.cache.destroy(); // Dit is de nieuwe 'stopknop'
    }
  }

  async loadSettings() {
    const loadedData = Object.assign({}, DEFAULT_SETTINGS, (await this.loadData()) as unknown);
    const { settings: migratedSettings, needsSave } = migrateAndSanitizeSettings(loadedData);
    this.settings = migratedSettings;
    this._loadedSettings = JSON.stringify(this.settings);
    
    // Verwijderd: this.cache.enhancer.updateSettings (veroorzaakte de crash)

    if (needsSave) await this.saveData(this.settings);
  }

  async saveSettings() {
    const oldSettings = JSON.parse(JSON.stringify(this.settings)) as FullCalendarSettings;
    const newSettings = { ...this.settings };
    
    const { sources } = ensureCalendarIds(newSettings.calendarSources);
    newSettings.calendarSources = sources;
    this.settings = newSettings;

    await this.saveData(this.settings);
    this.app.workspace.trigger('full-calendar:settings-updated', this.settings);

    const newSettingsString = JSON.stringify(this.settings);
    const oldSettingsObj: FullCalendarSettings = this._loadedSettings ? (JSON.parse(this._loadedSettings) as FullCalendarSettings) : oldSettings;
    
    if (JSON.stringify(newSettings.calendarSources) !== JSON.stringify(oldSettingsObj.calendarSources)) {
      this.app.workspace.trigger('full-calendar:sources-changed');
    }

    const viewSettingsChanged =
      oldSettingsObj.firstDay !== newSettings.firstDay ||
      oldSettingsObj.timeFormat24h !== newSettings.timeFormat24h;

    if (viewSettingsChanged) {
      this.app.workspace.trigger('full-calendar:view-config-changed');
    }

    this._loadedSettings = newSettingsString;
  }
}