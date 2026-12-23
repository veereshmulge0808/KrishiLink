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

/** The drawing that fits a crop. New crops without a drawing get a mixed crate. */
export const cropArt = (name = '', id = ''): CropArt =>
  RULES.find(([pattern]) => pattern.test(name) || pattern.test(id.replace(/_/g, ' ')))?.[1] ?? 'other';

const SIZES = { sm: 'h-9 w-9', md: 'h-11 w-11', lg: 'h-14 w-14', xl: 'h-20 w-20' };

interface CropIconProps {
  /** Until every screen has moved to the new look */
  emoji?: string;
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
