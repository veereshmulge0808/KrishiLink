import React from 'react';

interface CropIconProps {
  emoji?: string;
  cropId?: string;
  name?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const CROP_EMOJIS: Record<string, string> = {
  c_tomato: '🍅',
  c_tomato_org: '🍅',
  c_onion: '🧅',
  c_potato: '🥔',
  c_carrot: '🥕',
  c_beans: '🫘',
  c_cabbage: '🥬',
  c_cauliflower: '🥦',
  c_brinjal: '🍆',
  c_green_chilli: '🌶️',
  c_capsicum: '🫑',
  c_coriander: '🌿',
  c_spinach: '🥬',
};

const NAME_EMOJI_RULES: [RegExp, string][] = [
  [/tomato/i, '🍅'],
  [/onion/i, '🧅'],
  [/potato/i, '🥔'],
  [/carrot/i, '🥕'],
  [/bean/i, '🫘'],
  [/cauliflower|broccoli/i, '🥦'],
  [/cabbage|spinach|palak|lettuce/i, '🥬'],
  [/brinjal|eggplant|aubergine/i, '🍆'],
  [/chilli|chili/i, '🌶️'],
  [/capsicum|pepper/i, '🫑'],
  [/coriander|cilantro|mint|curry|herb/i, '🌿'],
  [/cucumber/i, '🥒'],
  [/garlic/i, '🧄'],
  [/ginger/i, '🫚'],
  [/corn|maize/i, '🌽'],
  [/pea/i, '🫛'],
  [/banana/i, '🍌'],
  [/mango/i, '🥭'],
  [/apple/i, '🍎'],
  [/grape/i, '🍇'],
  [/orange/i, '🍊'],
  [/lemon|lime/i, '🍋'],
  [/watermelon|melon/i, '🍉'],
  [/coconut/i, '🥥'],
  [/pumpkin|gourd/i, '🎃'],
  [/ragi|millet|wheat|rice/i, '🌾'],
];

export function resolveCropEmoji(cropId?: string, name?: string): string {
  if (cropId && CROP_EMOJIS[cropId]) {
    return CROP_EMOJIS[cropId];
  }
  if (name) {
    for (const [pattern, icon] of NAME_EMOJI_RULES) {
      if (pattern.test(name)) return icon;
    }
  }
  return '🥗';
}

export const CropIcon: React.FC<CropIconProps> = ({
  emoji,
  cropId,
  name,
  size = 'md',
  className = '',
}) => {
  const iconEmoji = emoji || resolveCropEmoji(cropId, name);

  const sizeStyles = {
    sm: 'text-xl w-8 h-8',
    md: 'text-2xl w-10 h-10',
    lg: 'text-4xl w-14 h-14',
    xl: 'text-5xl w-20 h-20',
  };

  return (
    <div
      className={`inline-flex items-center justify-center rounded-2xl bg-slate-100/80 dark:bg-slate-800 select-none shadow-sm ${sizeStyles[size]} ${className}`}
    >
      <span>{iconEmoji}</span>
    </div>
  );
};
