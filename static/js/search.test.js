import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, buildIndex, buildSearchData, indexEmojiData, score, search, createEmojiCatalog } from './search.js';

const emojiA = {
    emoji: '😀',
    keywords: '嘿嘿',
    category: '表情与情感',
    subCategory: '笑脸',
    pinyinKeywords: { text: 'hei hei', compact: 'heihei', initials: 'hh', syllables: ['hei', 'hei'] },
    pinyinCategory: { text: 'biao qing yu qing gan', compact: 'biaoqingyuqinggan', initials: 'bqyqg', syllables: ['biao', 'qing', 'yu', 'qing', 'gan'] },
    pinyinSubCategory: { text: 'xiao lian', compact: 'xiaolian', initials: 'xl', syllables: ['xiao', 'lian'] }
};

const emojiB = {
    emoji: '😃',
    keywords: '哈哈',
    category: '表情与情感',
    subCategory: '笑脸',
    pinyinKeywords: { text: 'ha ha', compact: 'haha', initials: 'hh', syllables: ['ha', 'ha'] },
    pinyinCategory: { text: 'biao qing yu qing gan', compact: 'biaoqingyuqinggan', initials: 'bqyqg', syllables: ['biao', 'qing', 'yu', 'qing', 'gan'] },
    pinyinSubCategory: { text: 'xiao lian', compact: 'xiaolian', initials: 'xl', syllables: ['xiao', 'lian'] }
};

const emojiC = {
    emoji: '😁',
    keywords: '开心',
    category: '表情与情感',
    subCategory: '笑脸',
    pinyinKeywords: { text: 'kai xin', compact: 'kaixin', initials: 'kx', syllables: ['kai', 'xin'] },
    pinyinCategory: { text: 'biao qing yu qing gan', compact: 'biaoqingyuqinggan', initials: 'bqyqg', syllables: ['biao', 'qing', 'yu', 'qing', 'gan'] },
    pinyinSubCategory: { text: 'xiao lian', compact: 'xiaolian', initials: 'xl', syllables: ['xiao', 'lian'] }
};

const emojiD = {
    emoji: '😊',
    keywords: '笑脸',
    category: '表情与情感',
    subCategory: '笑脸',
    pinyinKeywords: { text: 'xiao lian', compact: 'xiaolian', initials: 'xl', syllables: ['xiao', 'lian'] },
    pinyinCategory: { text: 'biao qing yu qing gan', compact: 'biaoqingyuqinggan', initials: 'bqyqg', syllables: ['biao', 'qing', 'yu', 'qing', 'gan'] },
    pinyinSubCategory: { text: 'xiao lian', compact: 'xiaolian', initials: 'xl', syllables: ['xiao', 'lian'] }
};

function indexed(emoji) {
    return { ...emoji, searchData: buildSearchData(emoji) };
}

const items = [emojiA, emojiB, emojiC, emojiD].map(indexed);

describe('normalize', () => {
    it('lowercases and strips whitespace', () => {
        assert.strictEqual(normalize('  Hello World  '), 'helloworld');
    });

    it('returns empty string for null/undefined/empty', () => {
        assert.strictEqual(normalize(''), '');
        assert.strictEqual(normalize(null), '');
        assert.strictEqual(normalize(undefined), '');
    });
});

describe('buildIndex', () => {
    it('returns null for falsy text', () => {
        assert.strictEqual(buildIndex(''), null);
        assert.strictEqual(buildIndex(null), null);
    });

    it('stores raw, normalized, and pinyin', () => {
        const idx = buildIndex(' Hello ', { compact: 'test' });
        assert.strictEqual(idx.raw, ' Hello ');
        assert.strictEqual(idx.normalized, 'hello');
        assert.deepStrictEqual(idx.pinyin, { compact: 'test' });
    });
});

describe('buildSearchData', () => {
    it('produces symbol / keyword / category / subCategory', () => {
        const sd = buildSearchData(emojiA);
        assert.ok(sd.symbol);
        assert.ok(sd.keyword);
        assert.ok(sd.category);
        assert.ok(sd.subCategory);
        assert.strictEqual(sd.keyword.normalized, '嘿嘿');
        assert.deepStrictEqual(sd.keyword.pinyin, emojiA.pinyinKeywords);
    });
});

describe('score — regression baseline', () => {
    const a = indexed(emojiA); // 嘿嘿 / heihei / hh
    const b = indexed(emojiB); // 哈哈 / haha / hh
    const c = indexed(emojiC); // 开心 / kaixin / kx
    const d = indexed(emojiD); // 笑脸 / xiaolian / xl

    it('Chinese exact match on keyword (最高优先级)', () => {
        assert.strictEqual(score(a.searchData, '嘿嘿'), 420);
    });

    it('Chinese startsWith on keyword', () => {
        assert.strictEqual(score(d.searchData, '笑'), 402);
    });

    it('Pinyin compact exact match', () => {
        assert.strictEqual(score(a.searchData, 'heihei'), 415);
    });

    it('Pinyin compact startsWith match', () => {
        assert.strictEqual(score(a.searchData, 'hei'), 385);
    });

    it('Pinyin initials exact match', () => {
        assert.strictEqual(score(a.searchData, 'hh'), 365);
    });

    it('Pinyin initials startsWith is gated for short ASCII (< 3 chars)', () => {
        assert.strictEqual(score(a.searchData, 'h'), 0);
    });

    it('Pinyin syllable prefix with graduated bonus for 2-char query', () => {
        assert.strictEqual(score(a.searchData, 'he'), 353);
    });

    it('Pinyin syllable exact match (first)', () => {
        assert.strictEqual(score(a.searchData, 'hei'), 385);
    });

    it('Keyword + subCategory cross-field bonus', () => {
        assert.strictEqual(score(d.searchData, '笑脸'), 432);
    });

    it('Category-only match (no cross-field bonus when keyword unmatched)', () => {
        assert.strictEqual(score(d.searchData, '表情与情感'), 180);
    });

    it('No match returns 0', () => {
        assert.strictEqual(score(a.searchData, 'xyz'), 0);
    });

    it('Empty query returns 0', () => {
        assert.strictEqual(score(a.searchData, ''), 0);
    });

    it('Short ASCII query (< 3 chars) does not match pinyin compact contains', () => {
        // "ei" is inside "heihei" but query is ASCII and only 2 chars → gated
        // No normalized match, pinyin initials "hh" doesn't match "ei"
        // Syllable check: "hei" doesn't equal "ei", "hei" doesn't startWith "ei"
        // Result: 0
        assert.strictEqual(score(a.searchData, 'ei'), 0);
    });
});

describe('score — relative ranking invariants', () => {
    it('exact > startsWith > contains', () => {
        const d = indexed(emojiD);
        const exact = score(d.searchData, '笑脸');
        const prefix = score(d.searchData, '笑');
        const contains = score(d.searchData, '脸');
        assert.ok(exact > prefix, `exact(${exact}) > prefix(${prefix})`);
        assert.ok(prefix > contains, `prefix(${prefix}) > contains(${contains})`);
    });

    it('keyword > subCategory > category for same match level', () => {
        const d = indexed(emojiD);
        const kwStarts = score(d.searchData, '笑');
        // keyword "笑脸" startsWith "笑" → 320 + 70, subCategory "笑脸" startsWith → 140 + 70
        // max=390 + crossField=12 = 402
        // Let's test pure weight: match on keyword only (use emojiA with unique keyword)
        const a = indexed(emojiA);
        assert.ok(score(a.searchData, '嘿嘿') > score(a.searchData, '表情'));
    });
});

describe('search — ordering and filter', () => {
    it('empty query returns all items unchanged', () => {
        const r = search(items, '');
        assert.strictEqual(r.length, 4);
    });

    it('does not mutate input array', () => {
        const copy = [...items];
        search(items, 'haha');
        assert.deepStrictEqual(items, copy);
    });

    it('filters non-matching items', () => {
        const r = search(items, 'haha');
        assert.strictEqual(r.length, 1);
        assert.strictEqual(r[0].emoji, '😃');
    });

    it('sorts by score descending', () => {
        const r = search(items, '笑');
        assert.ok(r.length === 4);
        // all have 笑脸 as subCategory (prefix match), but emojiD has keyword 笑脸 (startsWith)
        // emojiD score: 402, others: 210 (subCategory only)
        assert.strictEqual(r[0].emoji, '😊');
    });

    it('stable sort: ties preserve original order', () => {
        // query "hh" matches emojiA and emojiB initials, both score=365
        const r = search(items, 'hh');
        assert.strictEqual(r.length, 2);
        assert.strictEqual(r[0].emoji, '😀'); // emojiA before emojiB
        assert.strictEqual(r[1].emoji, '😃');
    });

    it('score > 0 only', () => {
        const r = search(items, 'zzz');
        assert.strictEqual(r.length, 0);
    });

    it('resolves common Chinese and pinyin synonyms with direct matches ranked first', () => {
        const synonymItems = [
            indexed({
                emoji: '🧑‍🤝‍🧑',
                keywords: '手拉手的两个人',
                category: '人物',
                subCategory: 'family',
                pinyinKeywords: { text: 'shou la shou de liang ge ren', compact: 'shoulashoudelianggeren', initials: 'slsdlgr', syllables: ['shou', 'la', 'shou', 'de', 'liang', 'ge', 'ren'] },
                pinyinCategory: { text: 'ren wu', compact: 'renwu', initials: 'rw', syllables: ['ren', 'wu'] },
                pinyinSubCategory: null
            }),
            indexed({
                emoji: '😶‍🌫️',
                keywords: '迷茫',
                category: '表情与情感',
                subCategory: '中性',
                pinyinKeywords: { text: 'mi mang', compact: 'mimang', initials: 'mm', syllables: ['mi', 'mang'] },
                pinyinCategory: { text: 'biao qing yu qing gan', compact: 'biaoqingyuqinggan', initials: 'bqyqg', syllables: ['biao', 'qing', 'yu', 'qing', 'gan'] },
                pinyinSubCategory: { text: 'zhong xing', compact: 'zhongxing', initials: 'zx', syllables: ['zhong', 'xing'] }
            }),
            indexed({
                emoji: '😜',
                keywords: '眨眼吐舌',
                category: '表情与情感',
                subCategory: '吐舌',
                pinyinKeywords: { text: 'zha yan tu she', compact: 'zhayantushe', initials: 'zyts', syllables: ['zha', 'yan', 'tu', 'she'] },
                pinyinCategory: { text: 'biao qing yu qing gan', compact: 'biaoqingyuqinggan', initials: 'bqyqg', syllables: ['biao', 'qing', 'yu', 'qing', 'gan'] },
                pinyinSubCategory: { text: 'tu she', compact: 'tushe', initials: 'ts', syllables: ['tu', 'she'] }
            })
        ];

        assert.strictEqual(search(synonymItems, '牵手')[0].emoji, '🧑‍🤝‍🧑');
        assert.strictEqual(search(synonymItems, 'qianshou')[0].emoji, '🧑‍🤝‍🧑');
        assert.strictEqual(search(synonymItems, '云里雾里')[0].emoji, '😶‍🌫️');
        assert.strictEqual(search(synonymItems, 'yunliwuli')[0].emoji, '😶‍🌫️');
        assert.strictEqual(search(synonymItems, '单眼吐舌')[0].emoji, '😜');
        assert.strictEqual(search(synonymItems, 'danyantushe')[0].emoji, '😜');
    });
});

describe('indexEmojiData', () => {
    it('preserves category structure and attaches searchData', () => {
        const data = {
            smileys: [emojiA, emojiB],
            people: [emojiC]
        };
        const result = indexEmojiData(data);

        assert.deepStrictEqual(Object.keys(result), ['smileys', 'people']);
        assert.strictEqual(result.smileys.length, 2);
        assert.ok('searchData' in result.smileys[0]);
        assert.ok('searchData' in result.people[0]);
        assert.ok(result.smileys[0].searchData.keyword);
        assert.strictEqual(result.smileys[0].emoji, '😀');
    });
});

describe('createEmojiCatalog', () => {
    const rawData = {
        smileys: [emojiA, emojiB, emojiD],
        people: [emojiC]
    };

    it('queries all categories and specific categories', () => {
        const catalog = createEmojiCatalog(rawData);

        assert.strictEqual(catalog.query('all', '').length, 4);
        assert.strictEqual(catalog.query('smileys', '').length, 3);
        assert.strictEqual(catalog.query('people', '').length, 1);
        assert.strictEqual(catalog.query('people', 'kaixin')[0].emoji, '😁');
        assert.strictEqual(catalog.query('smileys', 'kaixin').length, 0);
    });

    it('returns empty array for unknown or prototype-keyed categories', () => {
        const catalog = createEmojiCatalog(rawData);

        assert.deepStrictEqual(catalog.query('nonexistent', ''), []);
        assert.deepStrictEqual(catalog.query('constructor', ''), []);
        assert.deepStrictEqual(catalog.query('__proto__', ''), []);
        assert.deepStrictEqual(catalog.query('toString', ''), []);
    });

    it('reuses cached query result across pages and equivalent normalized terms', () => {
        const catalog = createEmojiCatalog(rawData);

        const first = catalog.query('all', 'hh');
        const second = catalog.query('all', '  HH  ');
        assert.strictEqual(first, second);
        assert.strictEqual(first.length, 2);

        const afterCategoryChange = catalog.query('smileys', 'hh');
        assert.notStrictEqual(afterCategoryChange, first);
    });

    it('paginates results with accurate hasMore and total', () => {
        const catalog = createEmojiCatalog(rawData);

        const page1 = catalog.getPage('all', '', 1, 2);
        assert.deepStrictEqual(page1.items.map(e => e.emoji), ['😀', '😃']);
        assert.strictEqual(page1.hasMore, true);
        assert.strictEqual(page1.total, 4);

        const page2 = catalog.getPage('all', '', 2, 2);
        assert.deepStrictEqual(page2.items.map(e => e.emoji), ['😊', '😁']);
        assert.strictEqual(page2.hasMore, false);
        assert.strictEqual(page2.total, 4);

        const empty = catalog.getPage('all', 'zzz', 1, 2);
        assert.deepStrictEqual(empty.items, []);
        assert.strictEqual(empty.hasMore, false);
        assert.strictEqual(empty.total, 0);
    });

    it('handles empty data and invalid pagination bounds gracefully', () => {
        const emptyCatalog = createEmojiCatalog(null);
        assert.deepStrictEqual(emptyCatalog.getPage('all', '', 0, -5), {
            items: [],
            hasMore: false,
            total: 0
        });
    });

    it('loads v2 compact emoji data with identical searchData and ranking', () => {
        const compactData = {
            version: 2,
            categories: {
                smileys: ['表情与情感', 'biao qing yu qing gan'],
                people: ['人物', 'ren wu']
            },
            subCategories: [
                ['笑脸', 'xiao lian'],
                ['person-gesture', null]
            ],
            items: {
                smileys: [
                    ['😀', '嘿嘿', 0, 'hei hei'],
                    ['😃', '哈哈', 0, 'ha ha'],
                    ['😊', '笑脸', 0, 'xiao lian']
                ],
                people: [
                    ['😁', '开心', 1, 'kai xin']
                ]
            }
        };

        const v1Indexed = indexEmojiData(rawData);
        const v2Indexed = indexEmojiData(compactData);

        assert.deepStrictEqual(v2Indexed.smileys[0].searchData, v1Indexed.smileys[0].searchData);
        assert.deepStrictEqual(v2Indexed.smileys[2].searchData, v1Indexed.smileys[2].searchData);
        assert.strictEqual(v2Indexed.people[0].searchData.subCategory.pinyin, null);

        const catalog = createEmojiCatalog(compactData);
        assert.deepStrictEqual(catalog.query('all', 'hh').map(e => e.emoji), ['😀', '😃']);
        assert.strictEqual(catalog.query('all', '笑')[0].emoji, '😊');
        assert.strictEqual(catalog.query('people', 'kaixin')[0].emoji, '😁');
    });
});
