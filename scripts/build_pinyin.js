import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pinyin } from 'pinyin-pro';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CONFIG = {
  emojiDataFile: path.join(__dirname, '../static/js/emoji-data.js'),
  hanRegex: /[\u3400-\u9fff]/,
  syllableRegex: /^[a-zv]+$/,
  pinyinOptions: {
    toneType: 'none',
    type: 'array',
    nonZh: 'consecutive'
  },
  pinyinFields: ['keywords', 'category', 'subCategory']
};

export function normalizeSyllable(token) {
  return token.toLowerCase().replace(/ü/g, 'v');
}

export function toPinyinTokens(text) {
  return pinyin(text, CONFIG.pinyinOptions);
}

export function extractSyllables(tokens) {
  return tokens
    .map(normalizeSyllable)
    .filter((token) => CONFIG.syllableRegex.test(token));
}

function assembleIndex(syllables) {
  return {
    text: syllables.join(' '),
    compact: syllables.join(''),
    initials: syllables.map((s) => s[0] || '').join(''),
    syllables
  };
}

export function buildPinyinIndex(text) {
  if (!text || !CONFIG.hanRegex.test(text)) return null;

  const syllables = extractSyllables(toPinyinTokens(text));
  if (syllables.length === 0) return null;

  return assembleIndex(syllables);
}

export function expandEmojiData(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid emoji data payload');
  }

  if (raw.version === 2 && raw.items && raw.categories && Array.isArray(raw.subCategories)) {
    return Object.fromEntries(
      Object.entries(raw.items).map(([categoryKey, entries]) => {
        const [categoryName] = Object.prototype.hasOwnProperty.call(raw.categories, categoryKey)
          ? raw.categories[categoryKey]
          : [categoryKey, null];
        return [
          categoryKey,
          entries.map(([emoji, keywords, subCategoryId]) => {
            const [subCategoryName] = raw.subCategories[subCategoryId] || ['', null];
            return {
              emoji,
              keywords,
              category: categoryName,
              subCategory: subCategoryName
            };
          })
        ];
      })
    );
  }

  return Object.fromEntries(
    Object.entries(raw).map(([categoryKey, emojis]) => [
      categoryKey,
      emojis.map(({ emoji, keywords, category, subCategory }) => ({
        emoji,
        keywords,
        category,
        subCategory
      }))
    ])
  );
}

export function readEmojiData(filePath = CONFIG.emojiDataFile) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1) {
    throw new Error(`Invalid emoji data file: ${filePath}`);
  }
  return expandEmojiData(JSON.parse(raw.slice(start, end + 1)));
}

export function enrichEmojiData(emojiData) {
  const cache = new Map();
  const cachedPinyin = (text) => {
    if (!text) return null;
    if (!cache.has(text)) {
      cache.set(text, buildPinyinIndex(text));
    }
    return cache.get(text);
  };

  let count = 0;
  for (const emojis of Object.values(emojiData)) {
    for (const emoji of emojis) {
      for (const field of CONFIG.pinyinFields) {
        const key = 'pinyin' + field[0].toUpperCase() + field.slice(1);
        emoji[key] = field === 'keywords'
          ? buildPinyinIndex(emoji[field])
          : cachedPinyin(emoji[field]);
      }
      count++;
    }
  }
  return count;
}

export function compactEmojiData(enrichedData) {
  const categories = {};
  const subCategories = [];
  const subCategoryIndexByName = new Map();
  const items = {};

  for (const [categoryKey, emojis] of Object.entries(enrichedData)) {
    const first = emojis[0];
    categories[categoryKey] = first
      ? [first.category, first.pinyinCategory ? first.pinyinCategory.text : null]
      : [categoryKey, null];

    items[categoryKey] = emojis.map((emoji) => {
      const subName = emoji.subCategory || '';
      let subId = subCategoryIndexByName.get(subName);
      if (subId === undefined) {
        subId = subCategories.length;
        subCategoryIndexByName.set(subName, subId);
        subCategories.push([subName, emoji.pinyinSubCategory ? emoji.pinyinSubCategory.text : null]);
      }

      return [
        emoji.emoji,
        emoji.keywords,
        subId,
        emoji.pinyinKeywords ? emoji.pinyinKeywords.text : null
      ];
    });
  }

  return {
    version: 2,
    categories,
    subCategories,
    items
  };
}

export function formatEmojiDataModule(compactData, timestamp = new Date().toISOString()) {
  const categoryLines = Object.entries(compactData.categories).map(
    ([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`
  );
  const subCategoryLines = compactData.subCategories.map(
    (entry) => `    ${JSON.stringify(entry)}`
  );
  const itemBlocks = Object.entries(compactData.items).map(([key, list]) => {
    if (list.length === 0) {
      return `    ${JSON.stringify(key)}: []`;
    }
    const rows = list.map((row) => `      ${JSON.stringify(row)}`).join(',\n');
    return `    ${JSON.stringify(key)}: [\n${rows}\n    ]`;
  });

  return [
    `// 自动生成的emoji数据 - ${timestamp}`,
    'export const emojiData = {',
    `  "version": ${compactData.version},`,
    '  "categories": {',
    categoryLines.join(',\n'),
    '  },',
    '  "subCategories": [',
    subCategoryLines.join(',\n'),
    '  ],',
    '  "items": {',
    itemBlocks.join(',\n'),
    '  }',
    '};',
    ''
  ].join('\n');
}

export function writeFileAtomically(filePath, content, fsOps = fs) {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath);
  const tempPath = path.join(dir, `.${base}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);

  try {
    fsOps.writeFileSync(tempPath, content, 'utf8');
    fsOps.renameSync(tempPath, filePath);
  } catch (error) {
    try {
      fsOps.rmSync(tempPath, { force: true });
    } catch {
      // Preserve original write/rename error.
    }
    throw error;
  }
}

export function writeEmojiData(enrichedData, filePath = CONFIG.emojiDataFile) {
  const compact = compactEmojiData(enrichedData);
  const output = formatEmojiDataModule(compact);
  writeFileAtomically(filePath, output);
}

function main() {
  try {
    const emojiData = readEmojiData();
    const count = enrichEmojiData(emojiData);
    writeEmojiData(emojiData);
    console.log(`Pinyin index built for ${count} emojis.`);
  } catch (err) {
    console.error('Error building pinyin index:', err.message);
    process.exit(1);
  }
}

function isMainModule(metaUrl) {
  return Boolean(process.argv[1]) && pathToFileURL(path.resolve(process.argv[1])).href === metaUrl;
}

if (isMainModule(import.meta.url)) {
  main();
}
