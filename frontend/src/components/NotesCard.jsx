import React, { useState } from 'react';

const NotesCard = ({
  title = 'Notes',
  note = '',
  timestamp,
  icon = '📝',
  linesToShow = 3,
  containerClassName = 'bg-white border border-gray-200',
  source, // e.g. '👤 Executive' or 'Customer'
  subtitle, // small helper text like '(Provided by customer)'
}) => {
  if (!note) return null;

  const raw = String(note);
  const lines = raw.split(/\r?\n/);
  const isLongByLines = lines.length > linesToShow;
  const isLongByChars = raw.length > 400;
  const initiallyCollapsed = isLongByLines || isLongByChars;

  const [expanded, setExpanded] = useState(!initiallyCollapsed);

  const previewText = () => {
    if (expanded) return raw;
    if (isLongByLines) return lines.slice(0, linesToShow).join('\n');
    if (isLongByChars) return raw.slice(0, 400) + '...';
    return raw;
  };

  return (
    <div className={`w-full rounded-xl p-4 shadow-sm ${containerClassName}`}>
      <div className="flex items-start gap-3">
        <div className="text-2xl" aria-hidden>{icon}</div>
        <div className="flex-1">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h4 className="text-sm font-semibold text-gray-800">{title}</h4>
              {subtitle && <div className="text-xs text-gray-500">{subtitle}</div>}
            </div>
            <div className="flex items-center gap-2">
              {source && <div className="text-xs text-gray-600">{source}</div>}
              {timestamp && (
                <div className="text-xs text-gray-500">{new Date(timestamp).toLocaleString()}</div>
              )}
            </div>
          </div>
          <div className="mt-2 text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">
            {previewText()}
          </div>

          {(isLongByLines || isLongByChars) && (
            <button
              type="button"
              onClick={() => setExpanded(!expanded)}
              className="mt-3 text-xs text-blue-600 font-medium hover:underline"
            >
              {expanded ? 'Show less' : 'Show more'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default NotesCard;
