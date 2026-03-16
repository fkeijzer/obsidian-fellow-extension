/**
 * @file settings.ts
 * @description Defines the settings structure and default values for the Obsidian Fellow Extension.
 * This stripped-down version focuses strictly on read-only calendar viewing and Fellow.app integration.
 */

import { CalendarInfo } from '../types/calendar_settings';

export interface GoogleAccount {
  id: string;
  email: string;
  refreshToken: string | null;
  accessToken: string | null;
  expiryDate: number | null;
}

export interface FullCalendarSettings {
  // --- Fellow.app Integration Settings ---
  /** The folder path in Obsidian where new meeting notes will be created */
  meetingNoteFolder: string;
  /** The template used for creating new meeting notes */
  meetingNoteTemplate: string;

  // --- Calendar Source Settings ---
  /** Array of configured calendar sources (e.g., Google, ICS, CalDAV) */
  calendarSources: CalendarInfo[];
  /** Index of the default calendar to display */
  defaultCalendar: number;
  /** 0 = Sunday, 1 = Monday, etc. */
  firstDay: number;
  /** true = 24h format, false = 12h (AM/PM) format */
  timeFormat24h: boolean;
  /** Force a specific timezone for display, or null to use system default */
  displayTimezone: string | null;

  // --- Google Calendar Specifics ---
  useCustomGoogleClient: boolean;
  googleClientId: string;
  googleClientSecret: string;
  googleAccounts: GoogleAccount[];

  // --- View Appearance Options ---
  /** Format: 'HH:mm' - earliest time to display on the calendar grid */
  slotMinTime?: string;
  /** Format: 'HH:mm' - latest time to display on the calendar grid */
  slotMaxTime?: string;
  /** Whether to show weekends in the calendar views */
  weekends?: boolean;
  /** Array of days to hide (0=Sunday, 1=Monday, etc.) */
  hiddenDays?: number[];
  
  /** Used for internal migration tracking */
  currentVersion: string | null;
}

/**
 * Default settings applied when the user installs the plugin for the first time.
 */
export const DEFAULT_SETTINGS: FullCalendarSettings = {
  meetingNoteFolder: '00_Meetings',
  meetingNoteTemplate: '',
  calendarSources: [],
  defaultCalendar: 0,
  firstDay: 1, // Start the week on Monday by default
  timeFormat24h: true, // Use 24-hour clock by default
  displayTimezone: null,
  useCustomGoogleClient: false,
  googleClientId: '',
  googleClientSecret: '',
  googleAccounts: [],
  slotMinTime: '00:00',
  slotMaxTime: '24:00',
  weekends: true,
  hiddenDays: [],
  currentVersion: null
};