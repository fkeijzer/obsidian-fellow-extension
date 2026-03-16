/**
 * @file renderGeneral.ts
 * @description Renders the general settings section for the Fellow.app integration.
 */

import { Setting, TFolder } from 'obsidian';
import FullCalendarPlugin from '../../../main';

export function renderGeneralSettings(
  containerEl: HTMLElement,
  plugin: FullCalendarPlugin,
  rerender: () => void
): void {
  // --- FELLOW.APP INTEGRATION SETTINGS ---
  
  // 1. Meeting Notes Folder Selection
  const directories = plugin.app.vault
    .getAllLoadedFiles()
    .filter((f): f is TFolder => f instanceof TFolder)
    .map(f => f.path)
    .sort();

  const folderOptions: Record<string, string> = {};
  directories.forEach(path => {
    folderOptions[path] = path;
  });

  new Setting(containerEl)
    .setName('Meeting notes folder')
    .setDesc('Choose the folder where new meeting notes will be saved.')
    .addDropdown(dropdown => {
      dropdown
        .addOptions(folderOptions)
        .setValue(plugin.settings.meetingNoteFolder || '00_Meetings')
        .onChange(async value => {
          plugin.settings.meetingNoteFolder = value;
          await plugin.saveSettings();
        });
    });

  // 2. Meeting Note Template Selection
  const allFiles = plugin.app.vault.getMarkdownFiles();
  const templateOptions: Record<string, string> = { '': 'No template' };
  allFiles.forEach(file => {
    templateOptions[file.path] = file.path;
  });

  new Setting(containerEl)
    .setName('Meeting note template')
    .setDesc('Choose a template to use when creating a new meeting note.')
    .addDropdown(dropdown => {
      dropdown
        .addOptions(templateOptions)
        .setValue(plugin.settings.meetingNoteTemplate || '')
        .onChange(async value => {
          plugin.settings.meetingNoteTemplate = value;
          await plugin.saveSettings();
        });
    });

  // --- CALENDAR DISPLAY SETTINGS ---
  new Setting(containerEl)
    .setName('Time format')
    .setDesc('Use 24-hour clock instead of AM/PM.')
    .addToggle(toggle => {
      toggle.setValue(plugin.settings.timeFormat24h);
      toggle.onChange(async val => {
        plugin.settings.timeFormat24h = val;
        await plugin.saveSettings();
      });
    });
}