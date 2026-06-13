/**
 * @file view.ts
 * @description The main calendar component for Obsidian Fellow.
 * Stripped down to a strictly read-only view. Drag-and-drop, context menus,
 * and event creation have been explicitly disabled.
 */

import { ItemView, WorkspaceLeaf } from 'obsidian';
import type { Calendar } from '@fullcalendar/core';
import FullCalendarPlugin from '../main';
import { renderOnboarding } from './onboard';
import { PLUGIN_SLUG, CalendarInfo } from '../types';
import { UpdateViewCallback } from '../core/EventCache';
import { ViewEnhancer } from '../core/ViewEnhancer';
import { createDateNavigation, DateNavigation } from '../features/navigation/DateNavigation';
import { t } from '../features/i18n/i18n';

// --- TERUGGEPLAATST: Helper functie voor de kleuren van afspraken ---
export function getCalendarColors(color: string | null | undefined): {
  color: string;
  textColor: string;
} {
  let textVar = getComputedStyle(document.body).getPropertyValue('--text-on-accent');
  if (color) {
    const m = color.slice(1).match(color.length == 7 ? /(\S{2})/g : /(\S{1})/g);
    if (m) {
      const r = parseInt(m[0], 16),
        g = parseInt(m[1], 16),
        b = parseInt(m[2], 16);
      const brightness = (r * 299 + g * 587 + b * 114) / 1000;
      if (brightness > 150) {
        textVar = 'black';
      }
    }
  }

  return {
    color: color || getComputedStyle(document.body).getPropertyValue('--interactive-accent'),
    textColor: textVar
  };
}
// ----------------------------------------------------------------------

export const FULL_CALENDAR_VIEW_TYPE = 'full-calendar-view';
export const FULL_CALENDAR_SIDEBAR_VIEW_TYPE = 'full-calendar-sidebar-view';

export class CalendarView extends ItemView {
  plugin: FullCalendarPlugin;
  inSidebar: boolean;
  fullCalendarView: Calendar | null = null;
  callback: UpdateViewCallback | null = null;
  private viewEnhancer: ViewEnhancer | null = null;
  private dateNavigation: DateNavigation | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: FullCalendarPlugin, inSidebar = false) {
    super(leaf);
    this.plugin = plugin;
    this.inSidebar = inSidebar;
  }

  getIcon(): string { return 'calendar-glyph'; }
  getViewType() { return this.inSidebar ? FULL_CALENDAR_SIDEBAR_VIEW_TYPE : FULL_CALENDAR_VIEW_TYPE; }
  getDisplayText() { return this.inSidebar ? 'Calendar' : 'Obsidian Fellow'; }

  onOpen(): Promise<void> {
    const container = this.containerEl.children[1];
    container.empty();

    // If Obsidian is still starting up (the view is being restored from the
    // previous session), defer the heavy work — populating the cache, loading
    // FullCalendar and rendering — until Obsidian has finished the rest of its
    // layout. This keeps the calendar from blocking startup so Obsidian appears
    // immediately.
    if (!this.app.workspace.layoutReady) {
      container.createDiv({ cls: 'full-calendar-loading', text: t('view.loading') });
      this.app.workspace.onLayoutReady(() => {
        void this.renderCalendarView().then(() => {
          // On a normal (synchronous) open, Obsidian fires onResize() itself
          // after restoring the layout, which sets the correct height and — in a
          // narrow sidebar — switches to day view. After a deferred render that
          // moment has already passed, so we apply that responsive layout once
          // here ourselves.
          requestAnimationFrame(() => this.onResize());
        });
      });
      return Promise.resolve();
    }

    return this.renderCalendarView();
  }

  private renderCalendarView(): Promise<void> {
    return (async () => {
      await this.plugin.loadSettings();
      if (!this.plugin.cache) return;
      if (!this.plugin.cache.initialized) await this.plugin.cache.populate();

      this.viewEnhancer = new ViewEnhancer(this.plugin.settings);

      const container = this.containerEl.children[1];
      container.empty();
      const calendarEl = container.createEl('div', { cls: 'full-calendar-container' });

      if (this.plugin.settings.calendarSources.filter((s: CalendarInfo) => s.type !== 'FOR_TEST_ONLY').length === 0) {
        renderOnboarding(this.plugin, calendarEl);
        return;
      }

      const allSources = this.plugin.cache.getAllEvents();
      const { sources, config: calendarConfig } = this.viewEnhancer.getEnhancedData(allSources);

      if (this.fullCalendarView) {
        this.fullCalendarView.destroy();
        this.fullCalendarView = null;
      }

      const { renderCalendar } = await import('./engine');
      
      this.fullCalendarView = await renderCalendar(calendarEl, sources, {
        forceNarrow: this.inSidebar,
        initialView: (this.inSidebar ? 'timeGridDay' : 'timeGridWeek') as any,
        firstDay: calendarConfig.firstDay,
        timeFormat24h: calendarConfig.timeFormat24h,
        slotMinTime: calendarConfig.slotMinTime,
        slotMaxTime: calendarConfig.slotMaxTime,
        weekends: calendarConfig.weekends,
        hiddenDays: calendarConfig.hiddenDays,
        
        eventClick: info => {
          void (async () => {
            try {
              // Cmd/Ctrl + Klik opent de notitie direct zonder pop-up (snelle actie)
              if (info.jsEvent.getModifierState('Control') || info.jsEvent.getModifierState('Meta')) {
                const { openFileForEvent } = await import('../fellow/notes');
                await openFileForEvent(
                  this.plugin.cache,
                  {
                    workspace: this.app.workspace,
                    vault: this.app.vault,
                    metadataCache: this.app.metadataCache,
                    settings: this.plugin.settings
                  },
                  info.event.id
                );
                return;
              }

              // Normale klik toont jouw overzichtelijke read-only pop-up
              const { launchEventDetailsModal } = await import('./modals/event_modal');
              launchEventDetailsModal(this.plugin, info.event.id);
            } catch (e) {
              if (e instanceof Error) console.warn(e);
            }
          })();
        },

        eventMouseEnter: info => {
          try {
            const location = this.plugin.cache.store.getEventDetails(info.event.id)?.location;
            if (location) {
              this.app.workspace.trigger('hover-link', {
                event: info.jsEvent,
                source: PLUGIN_SLUG,
                hoverParent: calendarEl,
                targetEl: info.jsEvent.target,
                linktext: location.path,
                sourcePath: location.path
              });
            }
          } catch {}
        },
        
        // Rechtermuisklik menu's gedeactiveerd
        openContextMenuForEvent: async () => {},
        dateRightClick: () => {},
        viewRightClick: () => {}
      });

      window.fc = this.fullCalendarView ?? undefined;

      if (this.fullCalendarView && !this.dateNavigation) {
        this.dateNavigation = createDateNavigation(this.fullCalendarView, calendarEl);
      }

      if (this.callback) {
        this.plugin.cache.off('update', this.callback);
        this.callback = null;
      }

      this.callback = this.plugin.cache.on('update', info => {
        if (!this.viewEnhancer || !this.fullCalendarView) return;

        this.viewEnhancer.updateSettings(this.plugin.settings);
        const allCachedSources = this.plugin.cache.getAllEvents();
        const { sources } = this.viewEnhancer.getEnhancedData(allCachedSources);

        requestAnimationFrame(() => {
          if (this.fullCalendarView) {
            this.fullCalendarView.removeAllEventSources();
            sources.forEach(source => this.fullCalendarView!.addEventSource(source));
          }
        });
      });
    })();
  }

  onResize(): void {
    if (this.fullCalendarView) {
      const isNarrow = this.containerEl.clientWidth < 500;
      const currentView = this.fullCalendarView.view.type;
      
      // Wissel automatisch tussen Dag en Week afhankelijk van breedte
      if (isNarrow && currentView !== 'timeGridDay') {
        this.fullCalendarView.changeView('timeGridDay');
      } else if (!isNarrow && currentView === 'timeGridDay') {
        this.fullCalendarView.changeView('timeGridWeek');
      }
      requestAnimationFrame(() => this.fullCalendarView!.render());
    }
  }

  onunload(): void {
    if (this.fullCalendarView) {
      this.fullCalendarView.destroy();
      this.fullCalendarView = null;
    }
    if (this.dateNavigation) {
      this.dateNavigation.destroy();
      this.dateNavigation = null;
    }
    if (this.callback) {
      this.plugin.cache.off('update', this.callback);
      this.callback = null;
    }
  }
}