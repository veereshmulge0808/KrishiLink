import React from 'react';

/** Every crop drawing, once per page. Screens show them with <use href="#crop-tomato" />. */
export const CropSprite: React.FC = React.memo(() => (
  <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }}>
    <symbol id="crop-tomato" viewBox="0 0 100 100">
      <path fill="#e23a25" d="M50 30C41 22 11 24 9 53c-1 26 19 41 41 41s42-15 41-41C89 24 59 22 50 30z" />
      <path fill="#b8231a" d="M91 53c1 26-19 41-41 41-13 0-24-5-32-13 38 6 62-18 62-49 6 5 10 12 11 21z" />
      <path d="M20 52c1-9 6-14 12-16" stroke="#ff9a82" strokeWidth="6" strokeLinecap="round" fill="none" />
      <path fill="#2c7a35" d="M50 33c-4-7-14-10-22-7 5 3 8 6 12 8-5 3-7 8-7 14 7-3 12-7 16-12 4 6 9 10 17 12 0-7-3-11-8-14 5-1 9-4 13-8-9-2-16 1-21 7z" />
      <path d="M50 32c-1-7 1-13 6-18" stroke="#1f5c27" strokeWidth="5" strokeLinecap="round" fill="none" />
    </symbol>
    <symbol id="crop-beans" viewBox="0 0 100 100">
      <g fill="none" strokeLinecap="round">
        <path d="M12 62C28 82 62 74 82 30" stroke="#2f8a2f" strokeWidth="13" /><path d="M14 60C30 77 60 70 79 31" stroke="#7cc653" strokeWidth="4" />
        <path d="M22 84c26 8 56-6 68-34" stroke="#246f27" strokeWidth="13" /><path d="M24 82c25 6 51-6 63-31" stroke="#5fb045" strokeWidth="4" />
        <path d="M10 40C24 56 48 48 62 16" stroke="#3b9c37" strokeWidth="13" /><path d="M12 39C25 51 46 45 59 17" stroke="#93d667" strokeWidth="4" />
        <path d="M62 16l5-9M82 30l6-8M90 50l6-7" stroke="#1d5a21" strokeWidth="4" />
      </g>
    </symbol>
    <symbol id="crop-carrot" viewBox="0 0 100 100">
      <g transform="rotate(24 50 50)">
        <g fill="none" strokeLinecap="round" strokeWidth="6"><path d="M50 32C49 20 44 10 36 4" stroke="#2c7a35" /><path d="M50 32c1-12 0-20 2-30" stroke="#3f9b3a" /><path d="M50 32c3-12 8-19 16-24" stroke="#2c7a35" /></g>
        <path fill="#f5831f" d="M33 36c4-9 30-9 34 0 5 14-5 45-14 60-1 3-5 3-6 0-9-15-19-46-14-60z" />
        <path fill="#cf5f0e" d="M67 36c5 14-5 45-14 60-1 3-5 3-6 0 11-18 17-44 11-66 5 1 8 3 9 6z" />
        <path d="M35 46h11M38 60h8M56 53h9M53 72h6" stroke="#a84a08" strokeWidth="3" strokeLinecap="round" />
      </g>
    </symbol>
    <symbol id="crop-brinjal" viewBox="0 0 100 100">
      <path fill="#5d2a8c" d="M59 31c15 4 27 20 25 39-2 17-18 27-35 26-19-1-32-14-29-31 3-14 15-17 22-27 4-5 9-9 17-7z" />
      <path fill="#3d1762" d="M84 70c-2 17-18 27-35 26-10 0-18-4-23-10 32 4 50-20 42-51 10 7 17 20 16 35z" />
      <path d="M31 66c2-8 8-11 13-16" stroke="#a77bd0" strokeWidth="6" strokeLinecap="round" fill="none" />
      <path fill="#3f9b3a" d="M40 40c0-11 12-18 24-13 7 3 10 9 9 16-5-4-9-3-12 2-4-5-8-5-11 0-3-4-6-5-10-5z" />
      <path d="M58 27c0-7 3-13 9-17" stroke="#2c7a35" strokeWidth="7" strokeLinecap="round" fill="none" />
    </symbol>
    <symbol id="crop-cabbage" viewBox="0 0 100 100">
      <path fill="#5d9c3c" d="M50 8c26-2 44 18 43 43S74 94 50 93 6 76 7 50 26 9 50 8z" />
      <path fill="#86c257" d="M50 14c20 0 33 14 33 33 0 24-15 40-34 40S15 72 16 48s14-34 34-34z" />
      <path fill="#b9e08a" d="M54 22c15 4 21 16 18 31-3 17-14 27-27 26S25 65 28 48c3-18 13-29 26-26z" />
      <g fill="none" stroke="#f2fbe2" strokeLinecap="round"><path d="M45 78c1-20 4-36 9-52" strokeWidth="4.5" /><path d="M48 58c-5-5-10-8-16-8M50 45c6-2 11-6 14-12M47 68c8-2 14-6 19-12" strokeWidth="3" /><path d="M14 62c6 12 16 21 28 25M86 38c3 14 0 26-8 36" strokeWidth="3" /></g>
    </symbol>
    <symbol id="crop-cauliflower" viewBox="0 0 100 100">
      <path fill="#4d8f35" d="M50 94C24 96 6 78 8 48c10 2 16 8 20 18 2-6 3-10 2-16h40c-1 6 0 10 2 16 4-10 10-16 20-18 2 30-16 48-42 46z" />
      <g fill="#f4ecd2"><circle cx="30" cy="42" r="15" /><circle cx="70" cy="42" r="15" /><circle cx="42" cy="28" r="15" /><circle cx="60" cy="28" r="15" /><circle cx="50" cy="46" r="18" /></g>
      <g fill="#dccfa3"><circle cx="38" cy="50" r="5" /><circle cx="62" cy="51" r="5" /><circle cx="51" cy="35" r="5" /><circle cx="74" cy="46" r="4" /><circle cx="27" cy="46" r="4" /><circle cx="50" cy="59" r="4" /></g>
      <path fill="#7ab650" d="M50 94C38 86 30 74 30 58c10 2 17 8 20 18 3-10 10-16 20-18 0 16-8 28-20 36z" />
      <path d="M50 92V77M22 60c3 12 10 22 20 29M78 60c-3 12-10 22-20 29" stroke="#d3ecb4" strokeWidth="3" strokeLinecap="round" fill="none" />
    </symbol>
    <symbol id="crop-onion" viewBox="0 0 100 100">
      <path fill="#c04a78" d="M50 18c4 11 13 15 23 22 12 8 18 18 17 30-2 16-20 24-40 24S12 86 10 70c-1-12 5-22 17-30 10-7 19-11 23-22z" />
      <path fill="#8f2b57" d="M90 70c-2 16-20 24-40 24-9 0-17-1-24-4 34-1 48-24 38-55l9 5c12 8 18 18 17 30z" />
      <g fill="none" stroke="#e58fb0" strokeWidth="3" strokeLinecap="round"><path d="M47 30C31 42 25 58 31 80" /><path d="M50 30c-6 16-7 32-3 56" /><path d="M54 32c12 14 16 30 13 48" /></g>
      <path d="M50 20c0-6-2-10-5-14M51 20c1-6 4-10 8-13" stroke="#c99a5b" strokeWidth="4" strokeLinecap="round" fill="none" />
      <path d="M44 94l-3 4M50 94v5M56 94l3 4" stroke="#c99a5b" strokeWidth="3" strokeLinecap="round" />
    </symbol>
    <symbol id="crop-potato" viewBox="0 0 100 100">
      <path fill="#c99654" d="M22 34C34 14 62 12 78 28c18 18 18 44 0 56-16 11-42 9-56-6-12-13-10-30 0-44z" />
      <path fill="#a87838" d="M78 28c18 18 18 44 0 56-13 9-32 9-46 1 34-2 54-26 43-60z" />
      <path d="M26 46c3-9 9-14 17-17" stroke="#ecc68d" strokeWidth="6" strokeLinecap="round" fill="none" />
      <g fill="none" stroke="#7d5522" strokeWidth="4" strokeLinecap="round"><path d="M52 40c4-2 7-2 10 0M34 64c4-2 7-2 10 0M62 66c4-2 7-1 9 1M70 46c2 0 4 1 5 2" /></g>
    </symbol>
    <symbol id="crop-chilli" viewBox="0 0 100 100">
      <g fill="none" strokeLinecap="round">
        <path fill="#3f9b3a" stroke="none" d="M66 22c12 3 15 14 10 27C67 71 42 88 10 92c-3 0-4-3-1-4 24-10 36-28 42-48 3-11 7-19 15-18z" />
        <path fill="#27742a" stroke="none" d="M76 49C67 71 42 88 10 92c34-12 54-34 62-66 6 5 7 14 4 23z" />
        <path d="M58 34C54 50 47 62 37 72" stroke="#9bd676" strokeWidth="4" />
        <path fill="#1f5c27" stroke="none" d="M58 24c3-7 16-6 20 3-6 2-13 1-20-3z" /><path d="M68 21c1-7 6-12 14-14" stroke="#1f5c27" strokeWidth="5" />
      </g>
    </symbol>
    <symbol id="crop-capsicum" viewBox="0 0 100 100">
      <path fill="#3d9a3b" d="M50 30c8-9 24-9 32 1 9 12 5 32-3 48-5 11-16 15-29 11-13 4-24 0-29-11C13 63 9 43 18 31c8-10 24-10 32-1z" />
      <path fill="#26752b" d="M82 31c9 12 5 32-3 48-5 11-16 15-29 11 18-12 24-36 16-65 6 0 12 2 16 6zM50 30c-6 18-6 40 0 60-3 1-5 1-8 1-7-20-7-44 1-66 3 1 5 3 7 5z" />
      <path d="M23 42c1-4 4-7 8-8" stroke="#a6dd86" strokeWidth="6" strokeLinecap="round" fill="none" />
      <path d="M50 30c-1-8 1-14 8-20" stroke="#1d5a21" strokeWidth="7" strokeLinecap="round" fill="none" />
    </symbol>
    <symbol id="crop-leaves" viewBox="0 0 100 100">
      <path fill="#2c7a35" d="M48 72C20 66 8 44 14 16c24 4 38 22 36 54z" /><path fill="#3f9b3a" d="M52 72c28-6 40-28 34-56-24 4-38 22-36 54z" /><path fill="#66b548" d="M50 74C32 56 32 26 50 6c18 20 18 50 0 68z" />
      <g fill="none" stroke="#cfeeb2" strokeWidth="3" strokeLinecap="round"><path d="M50 20v50M23 28c6 16 14 28 25 40M77 28c-6 16-14 28-25 40" /></g>
      <path d="M50 70c-4 10-7 17-12 26M50 70v27M50 70c4 10 7 17 12 26" stroke="#8cc665" strokeWidth="5" strokeLinecap="round" fill="none" />
      <path d="M38 82h24" stroke="#c51d1a" strokeWidth="6" strokeLinecap="round" />
    </symbol>
    <symbol id="crop-gourd" viewBox="0 0 100 100">
      <g transform="rotate(-38 50 50)">
        <path fill="#3f9b3a" d="M14 38c12-12 62-14 76 2 8 10 6 22-3 27-18 10-60 9-74-3-8-7-7-18 1-26z" /><path fill="#26752b" d="M90 40c8 10 6 22-3 27-18 10-60 9-74-3 30 6 66 0 72-29z" />
        <path d="M20 42c14-6 34-8 52-5M24 54h12M46 52h12M66 54h10" stroke="#a6dd86" strokeWidth="4" strokeLinecap="round" fill="none" /><path d="M12 50C6 50 3 46 2 41" stroke="#1d5a21" strokeWidth="5" strokeLinecap="round" fill="none" />
      </g>
    </symbol>
    <symbol id="crop-other" viewBox="0 0 100 100">
      <use href="#crop-leaves" x="24" y="0" width="52" height="52" /><use href="#crop-tomato" x="6" y="22" width="44" height="44" /><use href="#crop-carrot" x="46" y="16" width="50" height="50" />
      <path fill="#1d3bb8" d="M4 52h92l-5 44H9z" /><path fill="#4766ea" d="M2 50h96v9H2z" /><path fill="#101f6b" d="M16 66h18v8H17zM41 66h18v8H41zM66 66h18l-1 8H66zM18 80h17v8H19zM41 80h18v8H41zM65 80h17l-1 8H65z" />
    </symbol>
    <symbol id="crate-front" viewBox="0 0 172 78">
      <path d="M2 14h168l-7 62H9z" fill="#1d3bb8" /><path d="M0 8h172v13H0z" fill="#4766ea" />
      <path fill="#101f6b" d="M18 30h36l2 12H20zM68 30h36v12H68zM118 30h36l-2 12h-34zM22 52h33l2 12H24zM68 52h36v12H68zM118 52h32l-2 12h-30z" />
    </symbol>
  </svg>
));
