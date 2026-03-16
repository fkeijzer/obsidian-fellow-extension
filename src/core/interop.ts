/**
 * @file interop.ts
 * @brief Provides data conversion functions between OFCEvent and FullCalendar's EventInput.
 *
 * @description
 * This module acts as a data-translation layer between the plugin's internal `OFCEvent` format and FullCalendar's `EventInput` format.
 * It ensures correct INTEROPerability for displaying events and handling user interactions such as dragging and resizing.
 * The conversion logic supports single, recurring, and rrule-based events, including timezone-aware processing and category coloring.
 *
 * @packageDocumentation
 * @module interop
 *
 * @exports toEventInput
 * @exports fromEventApi
 * @exports dateEndpointsToFrontmatter
 *
 * @license See LICENSE.md
 */

import { rrulestr } from 'rrule';
import { DateTime, Duration } from 'luxon';

import { OFCEvent } from '../types';
import { getCalendarColors } from '../calendar/view';
import { FullCalendarSettings } from '../core/settings';

import { EventApi, EventInput } from '@fullcalendar/core';

/**
 * Functions for converting between the types used by the FullCalendar view plugin and
 * types used internally by Obsidian Full Calendar.
 *
 */
const parseTime = (time: string): Duration | null => {
  let parsed = DateTime.fromFormat(time, 'h:mm a');
  if (parsed.invalidReason) {
    parsed = DateTime.fromFormat(time, 'HH:mm');
  }
  if (parsed.invalidReason) {
    parsed = DateTime.fromFormat(time, 'HH:mm:ss');
  }

  if (parsed.invalidReason) {
    console.error(`FC: Error parsing time string '${time}': ${parsed.invalidReason}'`);
    return null;
  }

  const isoTime = parsed.toISOTime({
    includeOffset: false,
    includePrefix: false
  });

  if (!isoTime) {
    console.error(`FC: Could not convert parsed time to ISO for '${time}'`);
    return null;
  }

  return Duration.fromISOTime(isoTime);
};

const add = (date: DateTime, time: Duration): DateTime => {
  const hours = time.hours;
  const minutes = time.minutes;
  return date.set({ hour: hours, minute: minutes });
};

const getTime = (date: Date): string => {
  const isoTime = DateTime.fromJSDate(date).toISOTime({
    suppressMilliseconds: true,
    includeOffset: false,
    suppressSeconds: true
  });
  if (!isoTime) {
    console.error('FC: Invalid time conversion from date:', date);
    return '';
  }
  return isoTime;
};

const getDate = (date: Date): string => DateTime.fromJSDate(date).toISODate() ?? '';

const combineDateTimeStrings = (date: string, time: string): string | null => {
  const parsedDate = DateTime.fromISO(date);
  if (parsedDate.invalidReason) {
    console.error(`FC: Error parsing time string '${date}': ${parsedDate.invalidReason}`);
    return null;
  }

  const parsedTime = parseTime(time);
  if (!parsedTime) {
    return null;
  }

  return add(parsedDate, parsedTime).toISO({
    includeOffset: false,
    suppressMilliseconds: true
  });
};

const DAYS = 'UMTWRFS';

export function dateEndpointsToFrontmatter(
  start: Date,
  end: Date,
  allDay: boolean
): Partial<OFCEvent> {
  const date = getDate(start);
  const endDate = getDate(end);
  return {
    type: 'single',
    date,
    endDate: date !== endDate ? endDate : undefined,
    allDay,
    ...(allDay
      ? {}
      : {
          startTime: getTime(start),
          endTime: getTime(end)
        })
  };
}

/**
 * Converts an OFCEvent from the cache into an EventInput object that FullCalendar can render.
 * This function handles all event types (single, recurring, rrule) and correctly
 * formats dates, times, and recurrence rules.
 *
 * @param id The unique ID of the event.
 * @param frontmatter The OFCEvent object from the cache. Its dates/times have already been
 *                    converted to the display timezone by the `convertEvent` function.
 * @param settings The plugin settings, used for category coloring.
 * @returns An `EventInput` object, or `null` if the event data is invalid.
 */

export function toEventInput(id: string, event: any, settings: any): any {
  if (!event) return null;

  try {
    const isAllDay = event.allDay || (!event.startTime && !event.endTime);
    
    // Determine correct start and end dates
    const baseDate = event.date || event.startDate || event.startRecur;
    let startStr = baseDate;
    
    if (event.startTime && !isAllDay) {
      startStr = `${baseDate}T${event.startTime}`;
    }

    const baseEndDate = event.endDate || event.endRecur || baseDate;
    let endStr = baseEndDate;
    
    if (event.endTime && !isAllDay) {
      endStr = `${baseEndDate}T${event.endTime}`;
    }

    // Default payload structure
    const payload: any = {
      id: id,
      title: event.title || '(No title)',
      allDay: isAllDay,
      backgroundColor: event.color || undefined,
      extendedProps: {
        originalEvent: event
      }
    };

    // By default, assign start and end (used by SINGLE events)
    payload.start = startStr;
    if (startStr !== endStr || !isAllDay) {
      payload.end = endStr; 
    }

    // --- RECURRING EVENTS (RRULE) ---
    if (event.type === 'rrule' && event.rrule) {
      // CRITICAL: FullCalendar strictly forbids 'start' and 'end' when using RRULE
      delete payload.start;
      delete payload.end;

      let rruleStr = event.rrule.replace(/DTSTART.*?\n/g, '').replace(/DTSTART.*?(;|$)/g, '').trim();
      
      // Ensure the RRULE string is properly prefixed
      if (!rruleStr.startsWith('RRULE:')) {
        rruleStr = `RRULE:${rruleStr}`;
      }
      
      const datePart = baseDate.replace(/-/g, ''); 
      
      if (isAllDay) {
        // All-day uses VALUE=DATE
        rruleStr = `DTSTART;VALUE=DATE:${datePart}\n${rruleStr}`;
      } else {
        // Timed uses TZID to protect against timezone shifts when traveling
        const timePart = event.startTime.replace(/:/g, '') + '00'; 
        const tzid = event.timezone || 'UTC';
        rruleStr = `DTSTART;TZID=${tzid}:${datePart}T${timePart}\n${rruleStr}`;
      }
      
      payload.rrule = rruleStr;

      // Handle exceptions (moved/deleted instances)
      if (event.skipDates && event.skipDates.length > 0) {
        payload.exdate = event.skipDates.map((d: string) => {
          return isAllDay ? d : `${d}T${event.startTime || '00:00'}`;
        });
      }

      // Calculate explicit duration 
      if (event.startTime && event.endTime && !isAllDay) {
        const startDt = new Date(`1970-01-01T${event.startTime}Z`);
        const endDt = new Date(`1970-01-01T${event.endTime}Z`);
        let diffMs = endDt.getTime() - startDt.getTime();
        
        if (diffMs < 0) diffMs += 24 * 60 * 60 * 1000; 
        
        const diffMins = Math.floor(diffMs / 60000);
        const h = Math.floor(diffMins / 60).toString().padStart(2, '0');
        const m = (diffMins % 60).toString().padStart(2, '0');
        payload.duration = `${h}:${m}`;
      }
    }

    // --- RECURRING EVENTS (SIMPLE / DAILY NOTES) ---
    if (event.type === 'recurring' && event.daysOfWeek) {
      // CRITICAL: FullCalendar strictly forbids 'start' and 'end' when using simple recurring
      delete payload.start;
      delete payload.end;

      const daysMap: Record<string, number> = { 'U': 0, 'M': 1, 'T': 2, 'W': 3, 'R': 4, 'F': 5, 'S': 6 };
      payload.daysOfWeek = event.daysOfWeek.map((d: string) => daysMap[d]);
      
      if (!isAllDay) {
        payload.startTime = event.startTime;
        payload.endTime = event.endTime;
      }
      payload.startRecur = event.startRecur;
      payload.endRecur = event.endRecur;

      if (event.skipDates && event.skipDates.length > 0) {
        payload.exdate = event.skipDates.map((d: string) => {
          return isAllDay ? d : `${d}T${event.startTime || '00:00'}`;
        });
      }
    }

    return payload;
  } catch (error) {
    console.error("Error translating event:", id, error);
    return null;
  }
}

/**
 * Converts an `EventApi` object from FullCalendar back into an `OFCEvent`.
 * This is typically used after a user interaction, like dragging or resizing an event,
 * to get the new event data in a format that can be saved back to the cache and disk.
 *
 * @param event The `EventApi` object from FullCalendar.
 * @returns An `OFCEvent` object.
 */
export function fromEventApi(event: EventApi, newResource?: string): OFCEvent {
  let category: string | undefined = (event.extendedProps as { category?: string }).category;
  let subCategory: string | undefined = (event.extendedProps as { subCategory?: string })
    .subCategory;

  // Check for resource ID safely - resource property may be added by FullCalendar resource plugin
  const resourceId =
    newResource ||
    (() => {
      const eventWithResource = event as EventApi & { resource?: { id: string } };
      return eventWithResource.resource?.id;
    })();

  if (resourceId) {
    const parts = resourceId.split('::');
    if (parts.length === 2) {
      // This is a sub-category resource, e.g., "Work::Project"
      category = parts[0];
      subCategory = parts[1] === '__NONE__' ? undefined : parts[1];
    } else {
      // This is a top-level category resource, e.g., "Work"
      category = resourceId;
      subCategory = undefined; // Dropped on a parent, so it has no sub-category.
    }
  }

  const isRecurring: boolean = event.extendedProps.daysOfWeek !== undefined;
  const startDate = getDate(event.start as Date);
  // Correctly calculate endDate for multi-day events.
  // FullCalendar's end date is exclusive, so we might need to subtract a day.
  const endDate = event.end ? getDate(new Date(event.end.getTime() - 1)) : startDate;

  const extendedProps = (event.extendedProps || {}) as Record<string, unknown>;
  const taskCompleted = extendedProps.taskCompleted as string | boolean | null | undefined;
  return {
    uid: extendedProps.uid as string | undefined,
    title: (extendedProps.cleanTitle as string | undefined) || event.title,
    category,
    subCategory, // Add subCategory here
    recurringEventId: extendedProps.recurringEventId as string | undefined,
    ...(event.allDay
      ? { allDay: true }
      : {
          allDay: false,
          startTime: getTime(event.start!),
          endTime: getTime(event.end!)
        }),

    ...(isRecurring
      ? {
          type: 'recurring' as const,
          endDate: null,
          daysOfWeek: (extendedProps.daysOfWeek as number[]).map((i: number) => DAYS[i]) as (
            | 'U'
            | 'M'
            | 'T'
            | 'W'
            | 'R'
            | 'F'
            | 'S'
          )[],
          startRecur: extendedProps.startRecur
            ? getDate(extendedProps.startRecur as Date)
            : undefined,
          endRecur: extendedProps.endRecur ? getDate(extendedProps.endRecur as Date) : undefined,
          skipDates: [], // Default to empty as exception info is unavailable
          isTask: extendedProps.isTask as boolean | undefined
        }
      : {
          type: 'single',
          date: startDate,
          ...(startDate !== endDate ? { endDate } : { endDate: null }),
          completed: extendedProps.isTask
            ? ((taskCompleted as unknown as string | false | null | undefined) ?? false)
            : (taskCompleted as unknown as string | false | null | undefined)
        })
  };
}
