import { Events, Notice } from 'obsidian';
import EventStore, { StoredEvent } from './EventStore';
import { TimeEngine } from './TimeEngine';
import FullCalendarPlugin from '../main';
import { OFCEvent } from '../types';
import { EventEnhancer } from './EventEnhancer';

export default class EventCache extends Events {
  public store: EventStore;
  public plugin: FullCalendarPlugin;
  public timeEngine: TimeEngine;
  public enhancer: EventEnhancer;
  
  public isBulkUpdating = false;
  public updateQueue = {
    toRemove: new Set<string>(),
    toAdd: new Map<string, any>()
  };

  constructor(plugin: FullCalendarPlugin, enhancer: EventEnhancer) {
    super();
    this.plugin = plugin;
    this.enhancer = enhancer;
    this.store = new EventStore();
    this.timeEngine = new TimeEngine(this as any);
  }

  public init() {
    // We checken veilig of de functies bestaan voordat we ze aanroepen
    if (this.timeEngine && (this.timeEngine as any).init) {
        (this.timeEngine as any).init();
    }
  }

  public destroy() {
    if (this.timeEngine && (this.timeEngine as any).destroy) {
        (this.timeEngine as any).destroy();
    }
  }

  public getAllEvents(): any[] {
    console.log("📤 Calendar View asked for events! Sending payload...");
    return (this as any).readOnlySources || [];
  }

  public getEventById(id: string): OFCEvent | null {
    const details = this.store.getEventDetails(id);
    return details ? details.event : null;
  }

  public getEventsInFile(file: { path: string }): StoredEvent[] {
    return this.store.getEventsInFile(file);
  }

public async getSessionId(globalIdentifier: string): Promise<string | null> {
    const event = this.store.getAllEvents().find(e => {
        // Door 'as any' te gebruiken, stopt TypeScript met zeuren over de interne structuur van location
        const location = e.location as any;
        const path = location && location.file ? location.file.path : null;
        
        if (path) {
             return `${e.calendarId}::${path}` === globalIdentifier;
        }
        return false;
    });
    return event ? event.id : null;
  }

  public getGlobalIdentifier(event: OFCEvent, calendarId: string): string | null {
    return null; 
  }

  public generateId(): string {
    return Math.random().toString(36).substring(2, 11);
  }

  public async addEvent(calendarId: string, event: OFCEvent): Promise<boolean> {
    console.log("📥 addEvent received a single event!", calendarId, event.title);
    
    // Add event to the in-memory store
    const id = this.generateId();
    this.store.add({
      id: id,
      calendarId: calendarId,
      event: event,
      location: null as any
    });
    
    // Notify the UI
    this.trigger('update', { toRemove: [], toAdd: [{id, event, calendarId}] });
    return true;
  }

  public async deleteEvent(id: string): Promise<boolean> {
    new Notice('Read-Only: Verwijderen van afspraken is uitgeschakeld.');
    return false;
  }

  private isPopulating = false;

  public async populate(): Promise<void> {
    // Prevent overlapping refresh actions
    if (this.isPopulating) return; 
    this.isPopulating = true;
    
    try {
      console.log("🚀 Populate called! Fetching events directly from instances...");
      
      const registry = (this.plugin.providerRegistry as any);
      if (!registry || !registry.instances) return;

      const instances = Array.from(registry.instances.entries());
      
      (this as any).readOnlySources = []; 
      const toAdd: any[] = [];

      // Clear the working memory for a clean start (prevents "ID already exists" errors)
      this.store.clear();

      for (const [sourceId, inst] of instances) {
        try {
          // Retrieve the configured color from settings
          const config = this.plugin.settings.calendarSources.find((s: any) => s.id === sourceId);
          const calendarColor = config ? (config as any).color : undefined;

          const events = await (inst as any).getEvents();
          
          if (Array.isArray(events)) {
            const formattedEvents = events.map((item) => {
              // Handle different data packaging formats (Google vs ICS)
              const eventData = Array.isArray(item) ? item[0] : item;
              
              // PRIORITY FIX: Use eventData.id first! 
              // ICS generates unique 'id's for recurring instances. If we use 'uid' first, they overwrite each other!
              const stableId = eventData.id || eventData.uid || this.generateId(); 
              
              // Ensure the ID and color are attached to the event for FullCalendar
              eventData.id = stableId; 
              eventData.color = calendarColor; 

              return {
                id: stableId,
                event: eventData
              };
            });

            // Add to UI sources
            (this as any).readOnlySources.push({
              id: sourceId,
              color: calendarColor,
              events: formattedEvents
            });

            // Queue for the internal store
            formattedEvents.forEach((e: any) => toAdd.push({ 
              id: e.id, 
              calendarId: sourceId, 
              event: e.event 
            }));
          }
        } catch (error) {
          console.error(`❌ Failed to fetch events for ${sourceId}:`, error);
        }
      }

      console.log(`✅ Built sources for UI with ${toAdd.length} total events!`);
      
      // Populate the internal store safely
      toAdd.forEach(item => {
        if (!this.store.getEventById(item.id)) {
            this.store.add({ 
                id: item.id, 
                calendarId: item.calendarId, 
                event: item.event, 
                location: null as any 
            });
        }
      });

      // Trigger calendar re-render
      this.trigger('update', { toRemove: [], toAdd: toAdd });
      
    } finally {
      // Release the lock
      this.isPopulating = false; 
    }
  }
  
  public async processEvent(id: string, modifier: (e: OFCEvent) => OFCEvent): Promise<boolean> {
    return false;
  }

  public async updateEventWithId(id: string, event: OFCEvent): Promise<boolean> {
    return false;
  }

  public flushUpdateQueue(toRemove: string[], toAdd: { id: string; event: OFCEvent; calendarId: string }[]) {
    console.log("📥 Bulk update received!", toAdd.length, "new events.");
    
    // Add all new events to the in-memory store
    toAdd.forEach(item => {
      this.store.add({
        id: item.id || this.generateId(),
        calendarId: item.calendarId,
        event: item.event,
        location: null as any // No physical file representation
      });
    });

    this.trigger('update', { toRemove, toAdd });
  }

  public updateCalendar(calendarSource: any) {
    console.log("📥 Calendar update received from source:", calendarSource);
    this.trigger('calendar-updated', calendarSource);
  }
}