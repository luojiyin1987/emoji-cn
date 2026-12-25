export const ALL_CATEGORY = { key: 'all', shortLabel: '全部', label: '全部' };

export const CATEGORIES = [
    { key: 'smileys', unicodeGroup: 'Smileys & Emotion', shortLabel: '表情', label: '表情与情感' },
    { key: 'people', unicodeGroup: 'People & Body', shortLabel: '人物', label: '人物' },
    { key: 'nature', unicodeGroup: 'Animals & Nature', shortLabel: '动物', label: '动物与自然' },
    { key: 'food', unicodeGroup: 'Food & Drink', shortLabel: '食物', label: '食物与饮料' },
    { key: 'activities', unicodeGroup: 'Activities', shortLabel: '活动', label: '活动' },
    { key: 'travel', unicodeGroup: 'Travel & Places', shortLabel: '旅行', label: '旅行与地点' },
    { key: 'objects', unicodeGroup: 'Objects', shortLabel: '物品', label: '物品' },
    { key: 'symbols', unicodeGroup: 'Symbols', shortLabel: '符号', label: '符号' }
];

export const FILTER_CATEGORIES = [ALL_CATEGORY, ...CATEGORIES];
