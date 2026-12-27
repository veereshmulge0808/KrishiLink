import React from 'react';

/** Real vegetables, cut out of public domain photos. Each one stands on the lower edge of its picture. */
const PHOTOS = Object.entries(import.meta.glob<string>('../../assets/crops/*.webp', { eager: true, query: '?url', import: 'default' }))
  .map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -5), url]);

/** Every crop picture, once per page. Screens show them with <use href="#crop-tomato" />. */
export const CropSprite: React.FC = React.memo(() => (
  <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
    {PHOTOS.map(([name, url]) => <symbol key={name} id={`crop-${name}`} viewBox="0 0 100 100"><image href={url} width="100" height="100" /></symbol>)}
  </svg>
));
