import React from 'react';

/** Text whose digits roll into place like a lorry's odometer. It reads and copies as normal text. */
export const Odometer: React.FC<{ children: string; className?: string }> = ({ children, className = '' }) => (
  <span className={`whitespace-nowrap tabular-nums ${className}`}>
    {[...children].map((character, i, all) => {
      const key = all.length - i; // counted from the right, so tens stay tens when a number grows
      return /\d/.test(character)
        ? <span key={key} className="digit" style={{ '--d': character } as React.CSSProperties}>{character}</span>
        : <React.Fragment key={key}>{character}</React.Fragment>;
    })}
  </span>
);
