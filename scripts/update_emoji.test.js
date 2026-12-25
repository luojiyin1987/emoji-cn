import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  decodeXmlEntities,
  stripVariationSelectors,
  parseChineseAnnotations,
  parseEmojiDescription,
  translateKeywords,
  getChineseDescription,
  processUnicodeData,
  updateEmojiData
} from './update_emoji.js';
import { enrichEmojiData, compactEmojiData } from './build_pinyin.js';
import { createEmojiCatalog } from '../static/js/search.js';

const SAMPLE_CLDR_XML = `
<ldml>
  <annotations>
    <annotation cp="😀">笑脸 | 咧嘴笑</annotation>
    <annotation cp="😀" type="tts">嘿嘿</annotation>
    <annotation cp="❤" type="tts">红心</annotation>
    <annotation cp="🤝">握手 | 合作 &amp; 协议</annotation>
  </annotations>
</ldml>
`;

const SAMPLE_CLDR_DERIVED_XML = `
<ldml>
  <annotations>
    <annotation cp="#️⃣" type="tts">按键: #</annotation>
    <annotation cp="🤳🏻" type="tts">自拍: 较浅肤色</annotation>
  </annotations>
</ldml>
`;

const SAMPLE_UNICODE_TXT = `
# group: Smileys & Emotion
# subgroup: face-smiling
1F600                                                  ; fully-qualified     # 😀 E1.0 grinning face
1F60D                                                  ; fully-qualified     # 😍 E0.6 smiling face with heart-eyes
1F600                                                  ; minimally-qualified # 😀 E1.0 ignored non-fully-qualified

# group: People & Body
# subgroup: person-fantasy
1F9DC 200D 2640 FE0F                                   ; fully-qualified     # 🧜‍♀️ E5.0 woman: mermaid

# group: People & Body
# subgroup: hand-fingers-open
1F91D                                                  ; fully-qualified     # 🤝 E3.0 handshake

# group: Symbols
# subgroup: keycap
0023 FE0F 20E3                                         ; fully-qualified     # #️⃣ E0.6 keycap: #
`;

describe('update_emoji helpers', () => {
  it('decodes XML entities', () => {
    assert.strictEqual(decodeXmlEntities('A &amp; B &lt;C&gt; &quot;D&quot; &apos;E&apos;'), 'A & B <C> "D" \'E\'');
  });

  it('parses CLDR Chinese annotations including TTS, keywords, and entities', () => {
    const map = parseChineseAnnotations(SAMPLE_CLDR_XML);
    assert.deepStrictEqual(map.get('😀'), { tts: '嘿嘿', keywords: ['笑脸', '咧嘴笑'] });
    assert.deepStrictEqual(map.get('🤝'), { tts: '', keywords: ['握手', '合作 & 协议'] });
  });

  it('extracts clean English description after Unicode version tag', () => {
    assert.strictEqual(parseEmojiDescription('😍 E0.6 smiling face with heart-eyes'), 'smiling face with heart-eyes');
    assert.strictEqual(parseEmojiDescription('plain description'), 'plain description');
  });

  it('prefers CLDR annotations, then exact match, then longest substring match', () => {
    const annotations = parseChineseAnnotations(SAMPLE_CLDR_XML);

    // CLDR TTS takes precedence
    assert.strictEqual(getChineseDescription('😀', '😀 E1.0 grinning face', 'face-smiling', annotations), '嘿嘿');
    // CLDR keywords fallback when TTS is absent
    assert.strictEqual(getChineseDescription('🤝', '🤝 E3.0 handshake', 'hands', annotations), '握手、合作 & 协议');
    // Exact/longest match beats shorter prefix ("smiling face")
    assert.strictEqual(
      getChineseDescription('😍', '😍 E0.6 smiling face with heart-eyes', 'face-affection', annotations),
      '爱心眼'
    );
    assert.strictEqual(
      getChineseDescription('🐱', '🐱 E0.6 cat face', 'cat-face', annotations),
      '猫脸'
    );
  });

  it('matches CLDR annotations after stripping U+FE0F variation selectors', () => {
    const annotations = parseChineseAnnotations(SAMPLE_CLDR_XML);
    assert.strictEqual(stripVariationSelectors('❤️'), '❤');
    assert.strictEqual(getChineseDescription('❤️', '❤️ E0.6 red heart', 'heart', annotations), '红心');
  });

  it('uses word-boundary translation and longest-first skin tone matching', () => {
    const empty = new Map();
    // "man" must not corrupt "mermaid"
    assert.strictEqual(
      getChineseDescription('🧜‍♀️', '🧜‍♀️ E5.0 mermaid', 'person-fantasy', empty),
      '美人鱼'
    );
    // "elf" must not corrupt "selfie", and "medium-light skin tone" must beat "light skin tone"
    assert.strictEqual(
      translateKeywords('selfie: medium-light skin tone'),
      'selfie: 中浅肤色'
    );
    // Untranslated English falls back using raw subgroup name
    assert.strictEqual(
      getChineseDescription('🖐️', '🖐️ E0.7 splayed fingers', 'hand-fingers-open', empty),
      '张开手指'
    );
  });
});

describe('processUnicodeData and atomic update pipeline', () => {
  it('parses Unicode emoji-test lines and integrates cleanly with search catalog', () => {
    const annotations = parseChineseAnnotations(SAMPLE_CLDR_XML);
    const parsed = processUnicodeData(SAMPLE_UNICODE_TXT, annotations);

    assert.strictEqual(parsed.smileys.length, 2);
    assert.strictEqual(parsed.smileys[0].keywords, '嘿嘿');
    assert.strictEqual(parsed.smileys[1].keywords, '爱心眼');
    assert.strictEqual(parsed.people.length, 2);
    assert.strictEqual(parsed.people[0].keywords, '女性: 美人鱼');
    assert.strictEqual(parsed.people[1].keywords, '握手、合作 & 协议');
    assert.strictEqual(parsed.symbols.length, 1);
    assert.strictEqual(parsed.symbols[0].emoji, '#️⃣');
    assert.strictEqual(parsed.symbols[0].keywords, 'keycap: #');

    enrichEmojiData(parsed);
    const compact = compactEmojiData(parsed);
    const catalog = createEmojiCatalog(compact);

    assert.strictEqual(catalog.query('all', 'aixinyan')[0].emoji, '😍');
    assert.strictEqual(catalog.query('people', 'meirenyu')[0].emoji, '🧜‍♀️');
  });

  it('writes complete compacted pinyin-enriched output atomically via updateEmojiData', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emoji-cn-test-'));
    const outputFile = path.join(tmpDir, 'emoji-data.js');

    try {
      const count = await updateEmojiData({
        outputFile,
        fetchTextImpl: async (url) => {
          if (url.includes('annotationsDerived')) return SAMPLE_CLDR_DERIVED_XML;
          if (url.endsWith('.xml')) return SAMPLE_CLDR_XML;
          return SAMPLE_UNICODE_TXT;
        }
      });

      assert.strictEqual(count, 5);
      const written = fs.readFileSync(outputFile, 'utf8');
      assert.ok(written.includes('"version": 2'));
      assert.ok(written.includes('hei hei'));
      assert.ok(written.includes('ai xin yan'));
      assert.ok(written.includes('按键: #'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('fails fast without writing output when fetch fails', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emoji-cn-test-'));
    const outputFile = path.join(tmpDir, 'emoji-data.js');

    try {
      await assert.rejects(
        () => updateEmojiData({
          outputFile,
          fetchTextImpl: async () => {
            throw new Error('network error');
          }
        }),
        /network error/
      );
      assert.strictEqual(fs.existsSync(outputFile), false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('rejects malformed HTTP 200 HTML responses without overwriting existing data', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'emoji-cn-html-'));
    const outputFile = path.join(tmpDir, 'emoji-data.js');
    fs.writeFileSync(outputFile, 'existing emoji data', 'utf8');

    try {
      await assert.rejects(
        () => updateEmojiData({
          outputFile,
          fetchTextImpl: async () => '<html><body>502 Bad Gateway</body></html>'
        }),
        /No Chinese annotations parsed/
      );
      assert.strictEqual(fs.readFileSync(outputFile, 'utf8'), 'existing emoji data');

      await assert.rejects(
        () => updateEmojiData({
          outputFile,
          fetchTextImpl: async (url) => (
            url.includes('annotationsDerived')
              ? '<html><body>502 Bad Gateway</body></html>'
              : url.endsWith('.xml')
                ? SAMPLE_CLDR_XML
                : SAMPLE_UNICODE_TXT
          )
        }),
        /No Chinese annotations parsed from CLDR derived response/
      );
      assert.strictEqual(fs.readFileSync(outputFile, 'utf8'), 'existing emoji data');

      await assert.rejects(
        () => updateEmojiData({
          outputFile,
          fetchTextImpl: async (url) => (
            url.includes('annotationsDerived')
              ? SAMPLE_CLDR_DERIVED_XML
              : url.endsWith('.xml')
                ? SAMPLE_CLDR_XML
                : '<html><body>Maintenance</body></html>'
          )
        }),
        /No emojis parsed/
      );
      assert.strictEqual(fs.readFileSync(outputFile, 'utf8'), 'existing emoji data');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
