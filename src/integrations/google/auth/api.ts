/**
 * @file api.ts
 * @description Google Calendar API functions for fetching calendar lists and events.
 */

import { request } from 'obsidian';
import FullCalendarPlugin from '../../../main';
import { GoogleAccount } from '../../../types/settings';

/**
 * Fetches the list of calendars associated with a specific Google account.
 * @param plugin The plugin instance.
 * @param accountId The ID of the Google account.
 * @returns A promise that resolves to an array of calendar objects.
 */
export async function getCalendarsForAccount(plugin: FullCalendarPlugin, accountId: string): Promise<any[]> {
    const account = plugin.settings.googleAccounts.find(acc => acc.id === accountId);
    if (!account || !account.accessToken) {
        throw new Error("Account not found or not authorized.");
    }

    const url = `https://www.googleapis.com/calendar/v3/users/me/calendarList`;
    
    try {
        const response = await request({
            url: url,
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${account.accessToken}`,
                'Content-Type': 'application/json'
            }
        });

        const data = JSON.parse(response);
        return data.items || [];
    } catch (e) {
        console.error("Obsidian Fellow: Error fetching Google Calendar list", e);
        throw e;
    }
}

/**
 * Helper to make authorized requests to Google API (placeholder for other calls).
 */
export async function googleRequest(url: string, method: string, account: GoogleAccount) {
    return await request({
        url,
        method,
        headers: {
            'Authorization': `Bearer ${account.accessToken}`,
            'Content-Type': 'application/json'
        }
    });
}