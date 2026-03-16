/**
 * @file GoogleConfigComponent.tsx
 * @description Fixes the Google Calendar selection and color assignment.
 */

import * as React from 'react';
import { Notice } from 'obsidian';
// Adjust these paths if your code editor shows a red underline:
import FullCalendarPlugin from '../../../main'; 
import { getCalendarsForAccount } from '../auth/api';
// 1. IMPORT THE CORRECT FUNCTION NAME
import { startGoogleLogin } from '../auth/auth';

export interface GoogleAccount {
  id: string;
  email: string;
}

interface GoogleConfigComponentProps {
  plugin: FullCalendarPlugin;
  onSave: (finalConfigs: any[], accountId: string) => void;
}

export const GoogleConfigComponent: React.FC<GoogleConfigComponentProps> = ({
  plugin,
  onSave
}) => {
  const [accounts, setAccounts] = React.useState<GoogleAccount[]>(plugin.settings.googleAccounts || []);
  const [selectedAccount, setSelectedAccount] = React.useState<string>(
    plugin.settings.googleAccounts && plugin.settings.googleAccounts.length > 0 
      ? plugin.settings.googleAccounts[0].id 
      : ""
  );
  const [calendars, setCalendars] = React.useState<any[]>([]);
  const [selectedCalendarIds, setSelectedCalendarIds] = React.useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = React.useState(false);

  // Refresh accounts if they change in the background
  React.useEffect(() => {
    const update = () => setAccounts([...(plugin.settings.googleAccounts || [])]);
    (plugin.app.workspace as any).on('full-calendar:settings-updated', update);
    return () => { (plugin.app.workspace as any).off('full-calendar:settings-updated', update); };
  }, [plugin]);

  // Fetch calendars when an account is selected
  const fetchCalendars = React.useCallback(async (accountId: string) => {
    if (!accountId) return;
    setIsLoading(true);
    try {
      const fetched = await getCalendarsForAccount(plugin, accountId);
      setCalendars(fetched);
    } catch (e) {
      new Notice("Error fetching calendars from Google.");
      console.error("Google fetch error:", e);
    } finally {
      setIsLoading(false);
    }
  }, [plugin]);

  React.useEffect(() => {
    if (selectedAccount) fetchCalendars(selectedAccount);
  }, [selectedAccount, fetchCalendars]);

  return (
    <div className="google-config-container" style={{ padding: '10px' }}>
      <h2>Google Calendar Setup</h2>
      
      <div className="setting-item">
        <div className="setting-item-info">
          <div className="setting-item-name">Select Google Account</div>
        </div>
        <div className="setting-item-control">
          <select 
            value={selectedAccount} 
            onChange={(e) => setSelectedAccount(e.target.value)}
          >
            <option value="">-- Choose an account --</option>
            {accounts.map(acc => <option key={acc.id} value={acc.id}>{acc.email}</option>)}
          </select>
          {/* 2. CALL THE CORRECT FUNCTION NAME */}
          <button onClick={() => startGoogleLogin(plugin)}>
            Login New
          </button>
        </div>
      </div>

      {selectedAccount && (
        <div style={{ marginTop: '20px' }}>
          <h4>Available Calendars</h4>
          {isLoading ? <p>Fetching list...</p> : (
            <div style={{ border: '1px solid var(--background-modifier-border)', borderRadius: '4px', maxHeight: '200px', overflowY: 'auto' }}>
              {calendars.map(cal => (
                <div key={cal.id} style={{ display: 'flex', alignItems: 'center', padding: '8px', gap: '10px', borderBottom: '1px solid var(--background-modifier-border-loader)' }}>
                  <input 
                    type="checkbox" 
                    checked={selectedCalendarIds.has(cal.id)}
                    onChange={(e) => {
                      const next = new Set(selectedCalendarIds);
                      if (e.target.checked) next.add(cal.id); else next.delete(cal.id);
                      setSelectedCalendarIds(next);
                    }}
                  />
                  <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: cal.backgroundColor }}></div>
                  <span>{cal.summary}</span>
                </div>
              ))}
            </div>
          )}
          
          <button 
            className="mod-cta" 
            style={{ marginTop: '15px', width: '100%' }}
            disabled={selectedCalendarIds.size === 0}
            onClick={() => {
              const selected = calendars
                .filter(c => selectedCalendarIds.has(c.id))
                .map(c => ({
                  type: 'google',
                  name: c.summary,
                  color: c.backgroundColor, 
                  id: c.id
                }));
              onSave(selected, selectedAccount);
            }}
          >
            Add Selected Calendars to Obsidian
          </button>
        </div>
      )}
    </div>
  );
};