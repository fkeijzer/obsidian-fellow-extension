/**
 * @file ProviderRegistry.ts
 * @description Manages all calendar providers (sources). 
 * Stripped down to enforce a strictly READ-ONLY environment.
 */

import { Notice } from 'obsidian';
import { CalendarProvider, CalendarProviderCapabilities } from '../integrations/Provider';
import { CalendarInfo, EventLocation, OFCEvent } from '../types';
import EventCache from '../core/EventCache';
import FullCalendarPlugin from '../main';
import { ObsidianIO, ObsidianInterface } from '../ObsidianAdapter';
import { t } from '../features/i18n/i18n';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const MILLICONDS_BETWEEN_REVALIDATIONS = 5 * MINUTE;

export type CalendarProviderClass = new (
  config: CalendarInfo,
  plugin: FullCalendarPlugin,
  app?: ObsidianInterface
) => CalendarProvider<unknown>;

type ProviderLoader = () => Promise<Record<string, unknown>>;

export class ProviderRegistry {
  private providers = new Map<string, ProviderLoader>();
  private instances = new Map<string, CalendarProvider<unknown>>();
  private sources: CalendarInfo[] = [];

  private plugin: FullCalendarPlugin;
  private cache: EventCache | null = null;
  private pkCounter = 0;
  private identifierToSessionIdMap: Map<string, string> = new Map();
  private identifierMapPromise: Promise<void> | null = null;

  constructor(plugin: FullCalendarPlugin) {
    this.plugin = plugin;
  }

  public registerBuiltInProviders(): void {
    this.register('ical', () => import('./ics/ICSProvider'));
    this.register('caldav', () => import('./caldav/CalDAVProvider'));
    this.register('google', () => import('./google/GoogleProvider'));
    this.register('bases', () => import('./bases/BasesProvider'));
  }

  public register(type: string, loader: ProviderLoader): void {
    this.providers.set(type, loader);
  }

  public setCache(cache: EventCache): void {
    this.cache = cache;
  }

  public updateSources(newSources: CalendarInfo[]): void {
    this.sources = [...newSources];
  }

  public getSource(id: string): CalendarInfo | undefined {
    return this.sources.find(s => s.id === id);
  }

  public getAllSources(): CalendarInfo[] {
    return this.sources;
  }

  public async getProviderForType(type: string): Promise<CalendarProviderClass | undefined> {
    const loader = this.providers.get(type);
    if (!loader) return undefined;
    try {
      const module = await loader();
      const ProviderClass = Object.values(module).find(
        (exported: unknown): exported is CalendarProviderClass =>
          typeof exported === 'function' && (exported as { type?: string }).type === type
      );
      return ProviderClass;
    } catch (err) {
      return undefined;
    }
  }

  // --- DEZE FUNCTIE IS TERUGGEPLAATST ---
  public async addInstance(source: CalendarInfo): Promise<void> {
    const settingsId = source.id;
    if (!settingsId || this.instances.has(settingsId)) return;

    const ProviderClass = await this.getProviderForType(source.type);
    if (ProviderClass) {
      const app = new ObsidianIO(this.plugin.app);
      const instance = new ProviderClass(source, this.plugin, app);
      this.instances.set(settingsId, instance);
      this.sources.push(source);

      if (instance.initialize) instance.initialize();

      if (this.cache) {
        try {
          const rawEvents = await instance.getEvents();
          for (const [rawEvent, location] of rawEvents) {
            const event = this.cache.enhancer.enhance(rawEvent);
            const id = this.generateId();
            this.cache.store.add({ calendarId: settingsId, location, id, event });
            this.addMapping(event, settingsId, id);
          }
          (this.cache as any).calendars.set(settingsId, instance);
          this.cache.populate();
        } catch (error) {
          console.error("Failed to fetch events from new provider:", error);
        }
      }
    }
  }
  // --------------------------------------

  public async initializeInstances(): Promise<void> {
    this.instances.clear();
    const sources = this.plugin.settings.calendarSources;

    for (const source of sources) {
      const settingsId = source.id;
      if (!settingsId) continue;

      const ProviderClass = await this.getProviderForType(source.type);

      if (ProviderClass) {
        const app = new ObsidianIO(this.plugin.app);
        const instance = new ProviderClass(source, this.plugin, app);
        this.instances.set(settingsId, instance);

        if (instance.initialize) instance.initialize();
      }
    }
  }

  public generateId(): string { return `${this.pkCounter++}`; }

  public async getSessionId(globalIdentifier: string): Promise<string | null> {
    if (this.identifierMapPromise) await this.identifierMapPromise;
    return this.identifierToSessionIdMap.get(globalIdentifier) || null;
  }

  public getGlobalIdentifier(event: OFCEvent, calendarId: string): string | null {
    const instance = this.instances.get(calendarId);
    if (!instance) return null;
    const handle = instance.getEventHandle(event);
    if (!handle) return null;
    return `${calendarId}::${handle.persistentId}`;
  }

  public buildMap(store: { getAllEvents(): { event: OFCEvent; calendarId: string; id: string }[]; }): void {
    if (!this.cache) return;
    this.identifierMapPromise = (() => {
      this.identifierToSessionIdMap.clear();
      for (const storedEvent of store.getAllEvents()) {
        const globalIdentifier = this.getGlobalIdentifier(storedEvent.event, storedEvent.calendarId);
        if (globalIdentifier) {
          this.identifierToSessionIdMap.set(globalIdentifier, storedEvent.id);
        }
      }
      return Promise.resolve();
    })();
  }

  public addMapping(event: OFCEvent, calendarId: string, sessionId: string): void {
    const globalIdentifier = this.getGlobalIdentifier(event, calendarId);
    if (globalIdentifier) {
      this.identifierToSessionIdMap.set(globalIdentifier, sessionId);
    }
  }

  public async fetchAllByPriority(
    onProviderComplete?: (calendarId: string, events: { event: OFCEvent; location: EventLocation | null }[]) => void,
    onAllComplete?: () => void
  ): Promise<{ event: OFCEvent; location: EventLocation | null; calendarId: string }[]> {
    if (!this.cache) throw new Error('Cache not set');

    const results: { event: OFCEvent; location: EventLocation | null; calendarId: string }[] = [];
    const providers = Array.from(this.instances.entries());

    if (providers.length > 0) {
      (async () => {
        const promises = providers.map(async ([settingsId, instance]) => {
          try {
            const rawEvents = await instance.getEvents();
            const events = rawEvents.map(([rawEvent, location]) => ({
              event: this.cache!.enhancer.enhance(rawEvent), location
            }));
            if (onProviderComplete) onProviderComplete(settingsId, events);
          } catch (e) {
            console.warn(`Obsidian Fellow: Failed to load calendar source`, e);
          }
        });
        await Promise.all(promises);
        if (onAllComplete) onAllComplete();
      })();
    } else {
      if (onAllComplete) onAllComplete();
    }

    return results;
  }

  public async createEventInProvider(): Promise<[OFCEvent, EventLocation | null]> {
    throw new Error("Read-only mode: Cannot create events.");
  }

  public async updateEventInProvider(): Promise<EventLocation | null> {
     throw new Error("Read-only mode: Cannot update events.");
  }

  public async deleteEventInProvider(): Promise<void> {
     throw new Error("Read-only mode: Cannot delete events.");
  }

  private revalidating = false;
  private lastRevalidation = 0;

  public revalidateRemoteCalendars(force = false): void {
    if (!this.cache || this.revalidating) return;
    const now = Date.now();
    if (!force && now - this.lastRevalidation < MILLICONDS_BETWEEN_REVALIDATIONS) return;

    const remoteInstances = Array.from(this.instances.entries());
    if (remoteInstances.length === 0) return;

    this.revalidating = true;
    new Notice(t('notices.revalidatingRemotes'));

    const promises = remoteInstances.map(([settingsId, instance]) => {
      return instance.getEvents().then(events => {
        this.cache!.populate();
      });
    });

    void Promise.allSettled(promises).then(() => {
      this.revalidating = false;
      this.lastRevalidation = Date.now();
    });
  }

  public getInstance(id: string): CalendarProvider<unknown> | undefined {
    return this.instances.get(id);
  }

  public getCapabilities(id: string): CalendarProviderCapabilities | null {
    return null; 
  }

  private onSourcesChanged = (): void => {
    void (async () => {
      if (!this.cache) return;
      await this.initializeInstances();
      await this.cache.populate();
      this.revalidateRemoteCalendars();
    })();
  };

  public listenForSourceChanges(): void {
    (this.plugin.app.workspace as any).on('full-calendar:sources-changed', this.onSourcesChanged);
  }

  public stopListening(): void {
    (this.plugin.app.workspace as any).off('full-calendar:sources-changed', this.onSourcesChanged);
  }

  public async processProviderUpdates(calendarId: string, updates: any): Promise<void> {
     if (!this.cache) return;
     await this.cache.populate();
  }
}