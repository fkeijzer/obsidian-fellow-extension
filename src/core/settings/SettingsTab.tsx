/**
 * @file SettingsTab.tsx
 * @description Settings tab UI for the Obsidian Fellow Extension.
 */

import FullCalendarPlugin from '../../main';
import { App, DropdownComponent, Notice, PluginSettingTab, Setting } from 'obsidian';
import ReactModal from '../../calendar/modals/ReactModal';
import * as ReactDOM from 'react-dom/client';
import React, { createElement, createRef } from 'react';
import { CalendarSettingsRef } from './sections/calendars/CalendarSetting';
import { CalendarInfo, generateCalendarId, makeDefaultPartialCalendarSource } from '../../types/calendar_settings';
import { ProviderRegistry } from '../../integrations/Registry';
import { t } from '../../features/i18n/i18n';
import './changelogs/changelog.css';

export function addCalendarButton(plugin: FullCalendarPlugin, containerEl: HTMLElement, submitCallback: (setting: CalendarInfo) => void) {
  let dropdown: DropdownComponent;
  return new Setting(containerEl)
    .setName(t('settings.calendars.title'))
    .setDesc(t('settings.calendars.addCalendar'))
    .addDropdown(d => (dropdown = d.addOptions({
      ical: t('settings.calendars.types.ical'),
      caldav: t('settings.calendars.types.caldav'),
      google: t('settings.calendars.types.google'),
      bases: t('settings.calendars.types.bases')
    })))
    .addExtraButton(button => {
      button.setTooltip(t('settings.calendars.addCalendarTooltip'));
      button.setIcon('plus-with-circle');
      button.onClick(async () => {
        const sourceType = dropdown.getValue();
        const providerType = sourceType === 'icloud' ? 'caldav' : sourceType;
        const providerClass = await plugin.providerRegistry.getProviderForType(providerType);
        
        if (!providerClass) {
          new Notice(t('notices.providerNotRegistered', { providerType }));
          return;
        }

        const ConfigComponent = (providerClass as any).getConfigurationComponent();
        const modal = new ReactModal(plugin.app, async () => {
          await plugin.loadSettings();
          const existingCalendarColors = plugin.settings.calendarSources.map(s => s.color);
          const initialConfig = sourceType === 'icloud' ? { url: 'https://caldav.icloud.com' } : {};

          const componentProps = {
            plugin: plugin,
            config: initialConfig,
            context: { allDirectories: [], usedDirectories: [], headings: [] },
            onClose: () => modal.close(),
            onConfigChange: () => {},
            onSave: (finalConfigs: any, accountId?: string) => {
              void (async () => {
                const configs = Array.isArray(finalConfigs) ? finalConfigs : [finalConfigs];
                const existingIds = plugin.settings.calendarSources.map(s => s.id);

                for (const finalConfig of configs) {
                  const newSettingsId = generateCalendarId(providerType as CalendarInfo['type'], existingIds);
                  existingIds.push(newSettingsId);

                  const partialSource = makeDefaultPartialCalendarSource(providerType as CalendarInfo['type'], existingCalendarColors);
                  const finalSource = {
                    ...partialSource,
                    ...finalConfig,
                    id: newSettingsId,
                    ...(accountId && { googleAccountId: accountId }),
                    ...(providerType === 'google' && { calendarId: finalConfig.id as string })
                  } as CalendarInfo;

                  // --- HIER IS HIJ WEER! ---
                  await plugin.providerRegistry.addInstance(finalSource);
                  
                  submitCallback(finalSource);
                  existingCalendarColors.push(finalSource.color);
                }
                modal.close();
              })();
            }
          };

          return createElement(ConfigComponent, componentProps as any);
        });
        modal.open();
      });
    });
}

export class FullCalendarSettingTab extends PluginSettingTab {
  plugin: FullCalendarPlugin;
  private showFullChangelog = false;
  private calendarSettingsRef: React.RefObject<CalendarSettingsRef | null> = createRef<CalendarSettingsRef>();
  registry: ProviderRegistry;

  constructor(app: App, plugin: FullCalendarPlugin, registry: ProviderRegistry) {
    super(app, plugin);
    this.plugin = plugin;
    this.registry = registry;
  }

  display(): void {
    void (async () => {
      this.containerEl.empty();
      if (this.showFullChangelog) {
        await this._renderFullChangelog();
      } else {
        await this._renderMainSettings();
      }
    })();
  }

  public showChangelog(): void {
    this.showFullChangelog = true;
    void this.display();
  }

  private async _renderFullChangelog(): Promise<void> {
    const root = ReactDOM.createRoot(this.containerEl);
    const { Changelog } = await import('./changelogs/Changelog');
    root.render(
      createElement(Changelog, {
        onBack: () => {
          this.showFullChangelog = false;
          void this.display();
        }
      })
    );
  }

  private async _renderMainSettings(): Promise<void> {
    const [
      renderGeneralSettings,
      renderAppearanceSettings,
      renderWhatsNew,
      renderCalendarManagement,
      renderGoogleSettings,
      renderFooter
    ] = await Promise.all([
      import('./sections/renderGeneral').then(m => m.renderGeneralSettings),
      import('./sections/renderAppearance').then(m => m.renderAppearanceSettings),
      import('./changelogs/renderWhatsNew').then(m => m.renderWhatsNew),
      import('./sections/renderCalendars').then(m => m.renderCalendarManagement),
      import('../../integrations/google/ui/renderGoogle').then(m => m.renderGoogleSettings),
      import('./sections/calendars/renderFooter').then(m => m.renderFooter)
    ]);

    renderGeneralSettings(this.containerEl, this.plugin, () => this.display());
    renderAppearanceSettings(this.containerEl, this.plugin, () => this.display());
 // WhatsNew has been shut down
    renderCalendarManagement(this.containerEl, this.plugin, this.calendarSettingsRef as any);
    renderGoogleSettings(this.containerEl, this.plugin, () => this.display());
    this._renderInitialSetupNotice();
    renderFooter(this.containerEl);
  }

  private _renderInitialSetupNotice(): void {
    if (this.plugin.settings.calendarSources.length === 0) {
      const notice = this.containerEl.createDiv('full-calendar-initial-setup-notice');
      new Setting(notice).setName('').setHeading();
      notice.createEl('p', { text: t('settings.quickStart.description') });
    }
  }
}