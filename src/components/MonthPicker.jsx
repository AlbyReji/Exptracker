import { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatMonthLabel(ym) {
  const match = /^(\d{4})-(\d{2})$/.exec(ym || '');
  if (!match) return 'All Months';
  const y = match[1];
  const mIdx = Math.max(0, Math.min(11, parseInt(match[2], 10) - 1));
  return `${SHORT_MONTHS[mIdx]} ${y}`;
}

export default function MonthPicker({ value, onChange, ariaLabel = 'Filter by month' }) {
  const [open, setOpen] = useState(false);
  const currentYear = new Date().getFullYear();
  const [viewYear, setViewYear] = useState(() => {
    const match = /^(\d{4})-/.exec(value || '');
    return match ? parseInt(match[1], 10) : currentYear;
  });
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
      const match = /^(\d{4})-/.exec(value || '');
      setViewYear(match ? parseInt(match[1], 10) : currentYear);
    }
    setOpen((prev) => !prev);
  };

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
        <span className="cal-value">{formatMonthLabel(value)}</span>
      </button>

      {open && (
        <div className="cal-popover cal-popover-sm" role="dialog" aria-label="Month picker">
          <div className="cal-header">
            <button
              type="button"
              className="cal-nav-btn"
              onClick={() => setViewYear((y) => y - 1)}
              aria-label="Previous year"
            >
              <ChevronLeft size={16} />
            </button>
            <span className="cal-month-title">{viewYear}</span>
            <button
              type="button"
              className="cal-nav-btn"
              onClick={() => setViewYear((y) => y + 1)}
              aria-label="Next year"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="cal-month-grid">
            {SHORT_MONTHS.map((label, idx) => {
              const ym = `${viewYear}-${String(idx + 1).padStart(2, '0')}`;
              return (
                <button
                  key={ym}
                  type="button"
                  className={`cal-month-cell ${ym === value ? 'is-selected' : ''}`}
                  onClick={() => {
                    onChange(ym);
                    setOpen(false);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="cal-footer">
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
            >
              All Months
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
