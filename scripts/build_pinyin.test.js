import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildPinyinIndex,
  enrichEmojiData,
  compactEmojiData,
  expandEmojiData,
  formatEmojiDataModule,
  writeFileAtomically
} from './build_pinyin.js';

const cases = [
  {
    input: '笑哭了',
    expected: {
      text: 'xiao ku le',
      compact: 'xiaokule',
      initials: 'xkl',
      syllables: ['xiao', 'ku', 'le']
    }
  },
  {
    input: '睡着了',
    expected: {
      text: 'shui zhao le',
      compact: 'shuizhaole',
      initials: 'szl',
      syllables: ['shui', 'zhao', 'le']
    }
  },
  {
    input: '乐谱',
    expected: {
      text: 'yue pu',
      compact: 'yuepu',
      initials: 'yp',
      syllables: ['yue', 'pu']
    }
  },
  {
    input: '音乐键盘',
    expected: {
      text: 'yin yue jian pan',
      compact: 'yinyuejianpan',
      initials: 'yyjp',
      syllables: ['yin', 'yue', 'jian', 'pan']
    }
  },
  {
    input: '银行',
    expected: {
      text: 'yin hang',
      compact: 'yinhang',
      initials: 'yh',
      syllables: ['yin', 'hang']
    }
  },
  {
    input: '重复按钮',
    expected: {
      text: 'chong fu an niu',
      compact: 'chongfuanniu',
      initials: 'cfan',
      syllables: ['chong', 'fu', 'an', 'niu']
    }
  },
  {
    input: '旅行与地点',
    expected: {
      text: 'lv xing yu di dian',
      compact: 'lvxingyudidian',
      initials: 'lxydd',
      syllables: ['lv', 'xing', 'yu', 'di', 'dian']
    }
  },
  {
    input: '浅肤色',
    expected: {
      text: 'qian fu se',
      compact: 'qianfuse',
      initials: 'qfs',
      syllables: ['qian', 'fu', 'se']
    }
  },
  {
    input: '拿白手杖',
    expected: {
      text: 'na bai shou zhang',
      compact: 'nabaishouzhang',
      initials: 'nbsz',
      syllables: ['na', 'bai', 'shou', 'zhang']
    }
  }
];

describe('buildPinyinIndex', () => {
  it('returns null for non-Chinese text', () => {
    assert.strictEqual(buildPinyinIndex('hello'), null);
    assert.strictEqual(buildPinyinIndex(''), null);
    assert.strictEqual(buildPinyinIndex(null), null);
  });

  it('returns null for mixed text without Chinese characters', () => {
    assert.strictEqual(buildPinyinIndex('hello123'), null);
  });

  for (const { input, expected } of cases) {
    it(`generates correct pinyin index for "${input}"`, () => {
      const result = buildPinyinIndex(input);
      assert.notStrictEqual(result, null);
      assert.deepStrictEqual(result, expected);
    });
  }
});

describe('compactEmojiData / expandEmojiData', () => {
  it('deduplicates categories and subCategories and round-trips losslessly', () => {
    const raw = {
      smileys: [
        { emoji: '😀', keywords: '嘿嘿', category: '表情与情感', subCategory: '笑脸' },
        { emoji: '😃', keywords: '哈哈', category: '表情与情感', subCategory: '笑脸' }
      ],
      people: [
        { emoji: '👋', keywords: '挥手', category: '人物', subCategory: 'hand-fingers-open' }
      ]
    };

    const count = enrichEmojiData(raw);
    assert.strictEqual(count, 3);

    const compact = compactEmojiData(raw);
    assert.strictEqual(compact.version, 2);
    assert.deepStrictEqual(compact.categories, {
      smileys: ['表情与情感', 'biao qing yu qing gan'],
      people: ['人物', 'ren wu']
    });
    assert.deepStrictEqual(compact.subCategories, [
      ['笑脸', 'xiao lian'],
      ['hand-fingers-open', null]
    ]);
    assert.deepStrictEqual(compact.items, {
      smileys: [
        ['😀', '嘿嘿', 0, 'hei hei'],
        ['😃', '哈哈', 0, 'ha ha']
      ],
      people: [
        ['👋', '挥手', 1, 'hui shou']
      ]
    });

    const formatted = formatEmojiDataModule(compact, '2026-01-01T00:00:00.000Z');
    const parsed = JSON.parse(formatted.slice(formatted.indexOf('{'), formatted.lastIndexOf('}') + 1));
    assert.deepStrictEqual(parsed, compact);

    const expanded = expandEmojiData(parsed);
    assert.deepStrictEqual(expanded, {
      smileys: [
        { emoji: '😀', keywords: '嘿嘿', category: '表情与情感', subCategory: '笑脸' },
        { emoji: '😃', keywords: '哈哈', category: '表情与情感', subCategory: '笑脸' }
      ],
      people: [
        { emoji: '👋', keywords: '挥手', category: '人物', subCategory: 'hand-fingers-open' }
      ]
    });
  });
});

describe('writeFileAtomically', () => {
  it('replaces target file atomically without leaving temporary files behind', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emoji-cn-atomic-'));
    const targetFile = path.join(tmpDir, 'emoji-data.js');

    try {
      fs.writeFileSync(targetFile, 'old content', 'utf8');
      writeFileAtomically(targetFile, 'new content');

      assert.strictEqual(fs.readFileSync(targetFile, 'utf8'), 'new content');
      assert.deepStrictEqual(fs.readdirSync(tmpDir), ['emoji-data.js']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('preserves existing file and removes temporary file when write fails midway', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emoji-cn-atomic-fail-'));
    const targetFile = path.join(tmpDir, 'emoji-data.js');

    try {
      fs.writeFileSync(targetFile, 'original intact content', 'utf8');

      assert.throws(
        () => writeFileAtomically(targetFile, 'partial content', {
          writeFileSync(tempPath) {
            fs.writeFileSync(tempPath, 'truncated', 'utf8');
            throw new Error('EFBIG: file too large');
          },
          renameSync: fs.renameSync,
          rmSync: fs.rmSync
        }),
        /EFBIG/
      );

      assert.strictEqual(fs.readFileSync(targetFile, 'utf8'), 'original intact content');
      assert.deepStrictEqual(fs.readdirSync(tmpDir), ['emoji-data.js']);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
