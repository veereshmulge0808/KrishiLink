import type { KeyboardEvent } from 'react';

/** Makes a whole card work like a button, for the keyboard and screen readers too. */
export const clickable = (action: (() => void) | undefined) =>
  action && {
    role: 'button',
    tabIndex: 0,
    onClick: action,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.target !== event.currentTarget || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      action();
    },
  };
