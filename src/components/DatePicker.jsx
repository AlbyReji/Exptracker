import { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { todayISO } from '../utils/format';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parseDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  if (!match) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth(), day: now.getDate() };
  }
  return {
    year: parseInt(match[1], 10),
    month: parseInt(match[2], 10) - 1,
    day: parseInt(match[3], 10),
  };
}

function formatReadable(iso) {
  if (!iso) return 'Select date';
  const { year, month, day } = parseDate(iso);
  return `${MONTHS[month].slice(0, 3)} ${day}, ${year}`;
}

export default function DatePicker({ value, onChange, ariaLabel = 'Select date' }) {
  const [open, setOpen] = useState(false);
  const initial = parseDate(value || todayISO());
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const wrapRef = useRef(null);

  useEffect(() => {
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    if (open) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const toggleOpen = () => {
    if (!open) {
      const parsed = parseDate(value || todayISO());
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
    }
    setOpen((prev) => !prev);
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const today = todayISO();

  const cells = [];
  for (let i = 0; i < firstDayOfWeek; i++) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(viewMonth + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    cells.push({ day: d, iso: `${viewYear}-${mm}-${dd}` });
  }

  return (
    <div className="cal-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`cal-trigger ${open ? 'is-open' : ''}`}
        onClick={toggleOpen}
        aria-label={ariaLabel}
        aria-expanded={open}
      >
        <Calendar size={15} className="cal-icon" />
        <span className="cal-value">{formatReadable(value)}</span>
      </button>

      {open && (
        <div className="cal-popover" role="dialog" aria-label="Calendar">
          <div className="cal-header">
            <button type="button" className="cal-nav-btn" onClick={prevMonth} aria-label="Previous month">
              <ChevronLeft size={16} />
            </button>
            <span className="cal-month-title">
              {MONTHS[viewMonth]} {viewYear}
            </span>
            <button type="button" className="cal-nav-btn" onClick={nextMonth} aria-label="Next month">
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="cal-weekdays">
            {WEEKDAYS.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>

          <div className="cal-grid">
            {cells.map((cell, idx) =>
              cell ? (
                <button
                  key={cell.iso}
                  type="button"
                  className={`cal-day ${cell.iso === value ? 'is-selected' : ''} ${
                    cell.iso === today ? 'is-today' : ''
                  }`}
                  onClick={() => {
                    onChange(cell.iso);
                    setOpen(false);
                  }}
                >
                  {cell.day}
                </button>
              ) : (
                <span key={`empty-${idx}`} className="cal-empty" />
              )
            )}
          </div>

          <div className="cal-footer">
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                onChange(today);
                setOpen(false);
              }}
            >
              Today
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
