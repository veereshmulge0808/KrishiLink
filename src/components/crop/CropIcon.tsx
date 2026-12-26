import React from 'react';

export type CropArt =
  | 'tomato' | 'beans' | 'carrot' | 'brinjal' | 'cabbage' | 'cauliflower' | 'onion' | 'potato'
  | 'chilli' | 'capsicum' | 'leaves' | 'gourd' | 'other';

// The order matters: "cauliflower" before "flower", "capsicum" before "pepper", and so on.
const RULES: [RegExp, CropArt][] = [
  [/tomato/i, 'tomato'],
  [/onion|garlic|shallot/i, 'onion'],
  [/potato|ginger|yam|tapioca/i, 'potato'],
  [/carrot|radish/i, 'carrot'],
  [/bean|pea\b|peas/i, 'beans'],
  [/cauliflower|broccoli/i, 'cauliflower'],
  [/cabbage|knol/i, 'cabbage'],
  [/brinjal|eggplant|aubergine|beet/i, 'brinjal'],
  [/capsicum|bell pepper/i, 'capsicum'],
  [/chilli|chili|okra|drumstick/i, 'chilli'],
  [/coriander|spinach|palak|lettuce|mint|curry|methi|amaranth|dill|herb|greens|leaf/i, 'leaves'],
  [/cucumber|gourd|pumpkin|zucchini/i, 'gourd'],
];

/** The picture that fits a crop. New crops without a picture get a mixed basket. */
export const cropArt = (name = '', id = ''): CropArt =>
  RULES.find(([pattern]) => pattern.test(name) || pattern.test(id.replace(/_/g, ' ')))?.[1] ?? 'other';

const SIZES = { sm: 'h-9 w-9', md: 'h-11 w-11', lg: 'h-14 w-14', xl: 'h-20 w-20' };

interface CropIconProps {
  cropId?: string;
  name?: string;
  size?: keyof typeof SIZES;
  className?: string;
}

export const CropIcon: React.FC<CropIconProps> = ({ cropId, name, size = 'md', className = '' }) => (
  <svg viewBox="0 0 100 100" aria-hidden="true" className={`shrink-0 ${SIZES[size]} ${className}`}>
    <use href={`#crop-${cropArt(name, cropId)}`} />
  </svg>
);

/** A crop standing on the ground. It lands with its weight, and lifts off when it is touched. */
export const StandingCrop: React.FC<{ name?: string; cropId?: string; className?: string }> = ({ name, cropId, className = '' }) => (
  <span aria-hidden="true" className={`standing ${className}`}>
    <span className="standing-shadow" />
    <svg viewBox="0 0 100 100"><use href={`#crop-${cropArt(name, cropId)}`} /></svg>
  </span>
);
