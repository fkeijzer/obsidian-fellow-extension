/**
 * @file event_modal.ts
 * @description Provides the function to launch the read-only event details modal.
 * Creation and edit modals have been removed for the Obsidian Fellow extension.
 */

import * as React from 'react';
import ReactModal from './ReactModal'; 
import { Notice } from 'obsidian';
import { EventDetails } from './EventDetails';
import FullCalendarPlugin from '../../main';
import { openFileForEvent } from '../../fellow/notes';

export function launchEventDetailsModal(plugin: FullCalendarPlugin, eventId: string) {
  const event = plugin.cache.getEventById(eventId);
  if (!event) {
    new Notice('Event not found.');
    return;
  }
  const eventDetails = plugin.cache.store.getEventDetails(eventId);
  if (!eventDetails) {
    new Notice('Event details not found.');
    return;
  }

  const calendarId = eventDetails.calendarId;
  const calendar = plugin.providerRegistry.getSource(calendarId);
  const calendarName = calendar && calendar.name ? calendar.name : 'Unknown Calendar';

  new ReactModal(plugin.app, closeModal => {
    return Promise.resolve(
      React.createElement(EventDetails, {
        event,
        calendarName,
        onClose: () => closeModal(),
        onOpenNote: () => {
          void (async () => {
            // Dit activeert jouw Fellow.app notitie-logica!
            await openFileForEvent(
              plugin.cache,
              {
                workspace: plugin.app.workspace,
                vault: plugin.app.vault,
                metadataCache: plugin.app.metadataCache,
                settings: plugin.settings
              },
              eventId
            );
            closeModal();
          })();
        }
      })
    );
  }).open();
}