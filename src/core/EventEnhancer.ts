import { OFCEvent } from '../types';
import { FullCalendarSettings } from '../core/settings';
import { convertEvent } from '../features/Timezone';

export class EventEnhancer {
  private settings: FullCalendarSettings;

  constructor(settings: FullCalendarSettings) {
    this.settings = settings;
  }

  public updateSettings(newSettings: FullCalendarSettings): void {
    this.settings = newSettings;
  }

  public enhance(rawEvent: OFCEvent): OFCEvent {
    const displayZone = this.settings.displayTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const sourceZone = rawEvent.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;

    if (sourceZone === displayZone) {
      return rawEvent; 
    }

    return convertEvent(rawEvent, sourceZone, displayZone);
  }

  public prepareForStorage(structuredEvent: OFCEvent): OFCEvent {
    const displayZone = this.settings.displayTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const targetZone = structuredEvent.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;

    let eventForStorage = { ...structuredEvent };

    if (displayZone !== targetZone) {
      eventForStorage = convertEvent(structuredEvent, displayZone, targetZone);
    }

    if (!eventForStorage.allDay) {
      eventForStorage.timezone = targetZone;
    } else {
      delete eventForStorage.timezone;
    }

    return eventForStorage;
  }
}