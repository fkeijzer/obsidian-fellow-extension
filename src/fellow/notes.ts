/**
 * @file eventActions.ts
 * @description
 * Handles user actions triggered from the UI, specifically the Fellow.app integration.
 * It checks if a meeting note exists based on the unique event ID. If not, it creates a new
 * note using the configured template and opens it on the screen.
 */

import EventCache from '../core/EventCache';
import { TFile, Vault, Workspace, Notice, MetadataCache } from 'obsidian';

export async function openFileForEvent(
  cache: EventCache,
  {
    workspace,
    vault,
    metadataCache,
    settings
  }: {
    workspace: Workspace;
    vault: Vault;
    metadataCache: MetadataCache;
    settings: any;
  },
  id: string
) {
  const details = cache.store.getEventDetails(id);

  // Fallback to the internal ID if the calendar doesn't provide a specific UID
  const stableId = details?.event?.uid || id;
  const title = details?.event?.title || 'Untitled Meeting';

  if (!stableId) {
    console.error('No stable ID found in event details!', details);
    new Notice('Error: This event does not have a unique ID.');
    return;
  }

  // Search for an existing note with this event ID
  const markdownFiles = vault.getMarkdownFiles();
  let targetFile = markdownFiles.find(file => {
    const fileCache = metadataCache.getFileCache(file);
    // Support both the universal 'event-id' and the legacy 'outlook-id'
    return fileCache?.frontmatter?.['event-id'] === stableId || 
           fileCache?.frontmatter?.['outlook-id'] === stableId;
  });

  // If the file exists, just open it in a new pane
  if (targetFile) {
    const leaf = workspace.getLeaf(true);
    await leaf.openFile(targetFile);
  } else {
    // File does not exist, let's create a new one
    const folderPath = settings.meetingNoteFolder || '00_Meetings';

    if (!(await vault.adapter.exists(folderPath))) {
      await vault.createFolder(folderPath);
    }

    // Extract the event date (yyyy-mm-dd) for both the filename prefix and the
    // template placeholder.
    const rawDate = (details.event as any).date || (details.event as any).start || new Date().toISOString();
    const eventDateStr = typeof rawDate === 'string' ? rawDate.split('T')[0] : new Date(rawDate).toISOString().split('T')[0];

    // Create a safe filename in the form "yyyy-mm-dd - meeting_name" by removing
    // illegal characters from the title.
    const safeTitle = title.replace(/[\\/:*?"<>|]/g, '').trim();
    const filePath = `${folderPath}/${eventDateStr} - ${safeTitle}.md`;

    let fileContent = '';

    // Apply the template if one is configured
    if (settings.meetingNoteTemplate && settings.meetingNoteTemplate.trim() !== '') {
      const templateFile = vault.getAbstractFileByPath(settings.meetingNoteTemplate);

      if (templateFile instanceof TFile) {
        let rawContent = await vault.read(templateFile);

        // Replace placeholders (Supporting both new and legacy tags)
        rawContent = rawContent.replace(/{ outlookId }/g, stableId);
        rawContent = rawContent.replace(/{ eventId }/g, stableId);
        rawContent = rawContent.replace(/{ outlookMeetingDate }/g, eventDateStr);
        rawContent = rawContent.replace(/{ eventDate }/g, eventDateStr);
        
        fileContent = rawContent;
      }
    }

    // Fallback content if no template is found
    if (!fileContent) {
      fileContent = `---
event-id: ${stableId}
type: meeting
date: ${(details.event as any).date || new Date().toISOString()}
---

# ${title}

## Notes
- `;
    }

    try {
      const newFile = await vault.create(filePath, fileContent);
      const leaf = workspace.getLeaf(true);
      await leaf.openFile(newFile);

      // Trigger Templater plugin if it's installed to process dynamic tags
      const templaterPlugin = (workspace as any).app.plugins.plugins['templater-obsidian'];
      if (templaterPlugin) {
        setTimeout(() => {
          (workspace as any).app.commands.executeCommandById('templater-obsidian:replace-in-file-templater');
        }, 150);
      }
    } catch (error) {
      console.error('Error creating note:', error);
      const existingFile = vault.getAbstractFileByPath(filePath);
      if (existingFile instanceof TFile) {
        await workspace.getLeaf(true).openFile(existingFile);
      }
    }
  }
}