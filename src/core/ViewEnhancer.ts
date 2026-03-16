import { FullCalendarSettings } from './settings';
import { EventSourceInput } from '@fullcalendar/core';
import { toEventInput } from './interop';

export class ViewEnhancer {
  private settings: FullCalendarSettings;

  constructor(settings: FullCalendarSettings) {
    this.settings = settings;
  }

  public updateSettings(newSettings: FullCalendarSettings): void {
    this.settings = newSettings;
  }

  // We gebruiken hier 'any[]' voor allSources zodat hij niet meer zoekt naar de missende import
  public getEnhancedData(allSources: any[]): {
    sources: EventSourceInput[];
    config: Partial<FullCalendarSettings>;
  } {
    // Map de events direct klaar voor de weergave
    const sources: EventSourceInput[] = allSources.map(source => ({
      id: source.id,
      color: source.color,
      events: source.events.map((e: any) => toEventInput(e.id, e.event, this.settings)).filter((e: any) => !!e) as any
    }));

    const config: Partial<FullCalendarSettings> = {
      firstDay: this.settings.firstDay,
      timeFormat24h: this.settings.timeFormat24h,
      slotMinTime: this.settings.slotMinTime,
      slotMaxTime: this.settings.slotMaxTime,
      weekends: this.settings.weekends,
      hiddenDays: this.settings.hiddenDays,
    };
    return { sources, config };
  }

  public getFilteredSources(allSources: any[]): any[] {
    return allSources;
  }

  public getActiveWorkspace(): null {
    return null;
  }
}