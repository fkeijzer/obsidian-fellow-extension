/**
 * @file parser.ts
 * @brief Handles the transformation of Google Calendar API event data into OFCEvents.
 *
 * @description
 * This module is the data translation layer for Google Calendar. It takes a JSON
 * object from the Google API and maps its fields to the plugin's internal OFCEvent
 * format, handling all-day events, timed events, and recurrence rules.
 *
 * @license See LICENSE.md
 */
import { DateTime } from 'luxon';
import { OFCEvent } from '../../../types/schema';
import { rrulestr } from 'rrule';

export interface GoogleEventLike {
  id?: string;
  status?: string;
  summary?: string;
  recurringEventId?: string;
  originalStartTime?: { date?: string; dateTime?: string; timeZone?: string; } | null;
  start?: { date?: string; dateTime?: string; timeZone?: string; } | null;
  end?: { date?: string; dateTime?: string; timeZone?: string; } | null;
  recurrence?: string[];
}

export function fromGoogleEvent(gEvent: GoogleEventLike): OFCEvent | null {
  if (gEvent.status === 'cancelled') return null;
  if (!gEvent.id || !gEvent.summary || (!gEvent.start && !gEvent.end)) return null;

  const uid = gEvent.id;
  const recurringEventId = gEvent.recurringEventId;
  const eventData: Record<string, unknown> = { uid, recurringEventId };
  eventData.title = gEvent.summary;

  if (gEvent.start && gEvent.start.date) {
    eventData.allDay = true;
    eventData.date = gEvent.start.date;
    if (gEvent.end && gEvent.end.date && gEvent.end.date !== gEvent.start.date) {
      eventData.endDate = DateTime.fromISO(gEvent.end.date).minus({ days: 1 }).toISODate();
    } else {
      eventData.endDate = null;
    }
  } else if (gEvent.start && gEvent.start.dateTime && gEvent.end && gEvent.end.dateTime) {
    eventData.allDay = false;
    const eventTimezone = gEvent.start.timeZone || 'utc';
    const start = DateTime.fromISO(gEvent.start.dateTime, { setZone: true }).setZone(eventTimezone);
    const end = DateTime.fromISO(gEvent.end.dateTime, { setZone: true }).setZone(gEvent.end.timeZone || eventTimezone);
    eventData.date = start.toISODate();
    eventData.startTime = start.toFormat('HH:mm');
    if (end.toISODate() !== start.toISODate()) {
      eventData.endDate = end.toISODate();
    } else {
      eventData.endDate = null;
    }
    eventData.endTime = end.toFormat('HH:mm');
    eventData.timezone = gEvent.start.timeZone;
  } else {
    return null;
  }

  if (Array.isArray(gEvent.recurrence) && gEvent.recurrence.length > 0) {
    const rruleString = gEvent.recurrence.find((r: string) => r.startsWith('RRULE:'));
    if (rruleString) {
      const rrule = rrulestr(rruleString);
      const exdates = gEvent.recurrence
        .filter((r: string) => r.startsWith('EXDATE'))
        .flatMap((r: string) => {
          const timezone = r.includes('TZID=') ? r.split('TZID=')[1].split(':')[0] : 'UTC';
          const dateStr = r.split(':')[1];
          return DateTime.fromISO(dateStr, { zone: timezone }).toISODate();
        })
        .filter((d: string | null): d is string => !!d);

      const rruleEvent: Partial<OFCEvent> = {
        type: 'rrule',
        startDate: eventData.date as string,
        rrule: rrule.toString(),
        skipDates: exdates,
        isTask: false
      };
      return { ...eventData, ...rruleEvent } as OFCEvent;
    }
  }

  const singleEvent: Partial<OFCEvent> = { type: 'single' };
  return { ...eventData, ...singleEvent } as OFCEvent;
}

export function toGoogleEvent(event: OFCEvent): object {
  const gEvent: Record<string, unknown> = {};
  
  // GEWIJZIGD: Geen categoryParser meer!
  gEvent.summary = event.title || '';

  const recurrence: string[] = [];
  if (event.type === 'rrule' && event.rrule) {
    recurrence.push(`RRULE:${event.rrule}`);
  } else if (event.type === 'recurring') {
    const weekdays = { U: 'SU', M: 'MO', T: 'TU', W: 'WE', R: 'TH', F: 'FR', S: 'SA' };
    if (event.daysOfWeek && event.daysOfWeek.length > 0) {
      const byday = event.daysOfWeek.map((c: keyof typeof weekdays) => weekdays[c]);
      let rrule = `RRULE:FREQ=WEEKLY;BYDAY=${byday.join(',')}`;
      if (event.endRecur) {
        const until = DateTime.fromISO(event.endRecur).endOf('day').toUTC().toFormat("yyyyMMdd'T'HHmmss'Z'");
        rrule += `;UNTIL=${until}`;
      }
      recurrence.push(rrule);
    }
  }

  if (recurrence.length > 0) {
    gEvent.recurrence = recurrence;
  }

  if (event.recurringEventId && event.type === 'single') {
    gEvent.recurringEventId = event.recurringEventId;
    const timeZone = event.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (event.allDay === false) {
      const originalStartTime = DateTime.fromISO(`${event.date}T${event.startTime}`);
      gEvent.originalStartTime = { dateTime: originalStartTime.toISO(), timeZone: timeZone };
    } else {
      gEvent.originalStartTime = { date: event.date };
    }
  }

  if (event.allDay === false) {
    const timeZone = event.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    let startDate: string | undefined;
    let endDate: string | undefined;

    if (event.type === 'single') {
      startDate = event.date;
      endDate = event.endDate || undefined;
    } else if (event.type === 'rrule') {
      startDate = event.startDate;
    } else if (event.type === 'recurring') {
      startDate = event.startRecur;
      endDate = event.endRecur;
    }

    if (!startDate) throw new Error('Cannot create a timed Google event without a start date.');

    const startDateTime = DateTime.fromISO(`${startDate}T${event.startTime}`);
    gEvent.start = { dateTime: startDateTime.toISO(), timeZone: timeZone };

    if (event.endTime) {
      const endDateTime = DateTime.fromISO(`${endDate || startDate}T${event.endTime}`);
      gEvent.end = { dateTime: endDateTime.toISO(), timeZone: timeZone };
    }
  } else {
    if (event.type === 'single') {
      gEvent.start = { date: event.date };
      const inclusiveEndDate = event.endDate || event.date;
      const exclusiveEndDate = DateTime.fromISO(inclusiveEndDate).plus({ days: 1 }).toISODate();
      gEvent.end = { date: exclusiveEndDate };
    } else {
      throw new Error('Creating/modifying recurring all-day Google events is not yet supported.');
    }
  }

  return gEvent;
}