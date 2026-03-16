import * as React from 'react';
import { OFCEvent } from '../../types';
import { DateTime } from 'luxon';
import { setIcon } from 'obsidian';

interface EventDetailsProps {
  event: OFCEvent;
  calendarName: string;
  onClose: () => void;
  onOpenNote?: () => void;
}

const Icon = ({ name }: { name: string }) => {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (ref.current) setIcon(ref.current, name);
  }, [name]);
  return <div ref={ref} className="event-details-icon" />;
};

export const EventDetails: React.FC<EventDetailsProps> = ({
  event,
  calendarName,
  onClose,
  onOpenNote
}) => {
  const formatDate = (dateStr: string) => {
    return DateTime.fromISO(dateStr).toLocaleString({ weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit' });
  };

  const formatTime = (timeStr: string) => {
    return DateTime.fromFormat(timeStr, 'HH:mm').toLocaleString(DateTime.TIME_SIMPLE);
  };

  const dateString = event.type === 'single' ? formatDate(event.date) : (event.type === 'recurring' && event.startRecur ? formatDate(event.startRecur) : '');
  const timeString = event.allDay ? 'All Day' : `${event.startTime ? formatTime(event.startTime) : ''} - ${event.endTime ? formatTime(event.endTime) : ''}`;

  return (
    <div className="full-calendar-event-details">
      <div className="event-details-header">
        <div className="event-details-icon-box">
          <Icon name="calendar" />
        </div>
        <h2 className="event-details-title">{event.title || 'Untitled Event'}</h2>
      </div>

      <div className="event-details-row">
        <Icon name="clock" />
        <div className="event-details-content">
          <span>{dateString} {timeString}</span>
        </div>
      </div>

      {event.description && (
        <div className="event-details-row">
          <Icon name="align-left" />
          <div className="event-details-content description">
            {event.description.split('\n').map((line, i) => (
              <React.Fragment key={i}>{line}<br /></React.Fragment>
            ))}
          </div>
        </div>
      )}

      <div className="event-details-row">
        <Icon name="calendar-days" />
        <div className="event-details-content">
          <span className="u-muted">{calendarName}</span>
        </div>
      </div>

      <hr className="modal-hr" />

      <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
        <button
          type="button"
          className="mod-cta"
          onClick={onOpenNote}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}
        >
          <Icon name="pencil" />
          Meeting Notes
        </button>

        <button type="button" onClick={onClose} style={{ cursor: 'pointer' }}>
          Close
        </button>
      </div>
    </div>
  );
};