const FIELD_WEIGHT = {
    symbol: 500,
    keyword: 320,
    subCategory: 140,
    category: 80
};

const SCORE_BONUS = {
    match: 100,
    startsWith: 70,
    contains: 40,
    pinyinExact: 95,
    pinyinStartsWith: 65,
    pinyinContains: 20,
    initialsExact: 45,
    initialsStartsWith: 25,
    syllableExactFirst: 55,
    syllableExactOther: 45,
    syllablePrefixFirst: 40,
    syllablePrefixOther: 32,
    crossFieldKeyword: 20,
    crossFieldSubCategory: 12,
    crossFieldCategory: 6
};

const QUERY_SYNONYMS = {
    '牵手': ['手拉手'],
    'qianshou': ['shoulashou'],
    '握拳': ['拳头', '出拳'],
    'woquan': ['quantou', 'chuquan'],
    '云里雾里': ['迷茫'],
    'yunliwuli': ['mimang'],
    '单眼吐舌': ['眨眼吐舌'],
    'danyantushe': ['zhayantushe']
};

function expandQueryTerms(normalizedQuery) {
    if (!Object.prototype.hasOwnProperty.call(QUERY_SYNONYMS, normalizedQuery)) {
        return [normalizedQuery];
    }
    return [normalizedQuery, ...QUERY_SYNONYMS[normalizedQuery]];
}

export function normalize(text) {
    return String(text || '').toLowerCase().replace(/\s+/g, '');
}

export function buildIndex(text, pinyinData) {
    if (!text) return null;

    return {
        raw: text,
        normalized: normalize(text),
        pinyin: pinyinData || null
    };
}

export function buildSearchData(emoji) {
    return {
        symbol: buildIndex(emoji.emoji),
        keyword: buildIndex(emoji.keywords, emoji.pinyinKeywords),
        category: buildIndex(emoji.category, emoji.pinyinCategory),
        subCategory: buildIndex(emoji.subCategory, emoji.pinyinSubCategory)
    };
}

function prefixMultiplier(query) {
    if (!/^[a-z]+$/.test(query)) return 1;
    if (query.length >= 3) return 1;
    if (query.length === 2) return 0.5;
    return 0;
}

function containsMultiplier(query) {
    if (!/^[a-z]+$/.test(query)) return 1;
    if (query.length >= 3) return 1;
    return 0;
}

function scoreField(query, textIndex, weight) {
    if (!query || !textIndex) return 0;

    let max = 0;
    const { normalized, pinyin: pinyinIndex } = textIndex;
    const pfxMult = prefixMultiplier(query);
    const ctnMult = containsMultiplier(query);

    if (normalized) {
        if (normalized === query) {
            max = Math.max(max, weight + SCORE_BONUS.match);
        } else if (normalized.startsWith(query)) {
            max = Math.max(max, weight + SCORE_BONUS.startsWith);
        } else if (normalized.includes(query)) {
            max = Math.max(max, weight + SCORE_BONUS.contains);
        }
    }

    if (!pinyinIndex) return max;

    if (pinyinIndex.compact === query) {
        max = Math.max(max, weight + SCORE_BONUS.pinyinExact);
    } else if (pfxMult > 0 && pinyinIndex.compact.startsWith(query)) {
        max = Math.max(max, weight + Math.round(SCORE_BONUS.pinyinStartsWith * pfxMult));
    } else if (ctnMult > 0 && pinyinIndex.compact.includes(query)) {
        max = Math.max(max, weight + Math.round(SCORE_BONUS.pinyinContains * ctnMult));
    }

    if (query.length >= 2) {
        if (pinyinIndex.initials === query) {
            max = Math.max(max, weight + SCORE_BONUS.initialsExact);
        } else if (pfxMult > 0 && pinyinIndex.initials.startsWith(query)) {
            max = Math.max(max, weight + Math.round(SCORE_BONUS.initialsStartsWith * pfxMult));
        }
    }

    const syllableScore = pinyinIndex.syllables.reduce((best, syllable, index) => {
        if (syllable === query) {
            return Math.max(best, weight + (index === 0
                ? SCORE_BONUS.syllableExactFirst
                : SCORE_BONUS.syllableExactOther));
        }

        if (pfxMult > 0 && query.length >= 2 && syllable.startsWith(query)) {
            return Math.max(best, weight + Math.round((index === 0
                ? SCORE_BONUS.syllablePrefixFirst
                : SCORE_BONUS.syllablePrefixOther) * pfxMult));
        }

        return best;
    }, 0);

    return Math.max(max, syllableScore);
}

export function score(searchData, query) {
    if (!query) return 0;

    const symbolScore = scoreField(query, searchData.symbol, FIELD_WEIGHT.symbol);
    const keywordScore = scoreField(query, searchData.keyword, FIELD_WEIGHT.keyword);
    const subCategoryScore = scoreField(query, searchData.subCategory, FIELD_WEIGHT.subCategory);
    const categoryScore = scoreField(query, searchData.category, FIELD_WEIGHT.category);

    let total = Math.max(symbolScore, keywordScore, subCategoryScore, categoryScore);

    if (symbolScore && keywordScore) total += SCORE_BONUS.crossFieldKeyword;
    if (keywordScore && subCategoryScore) total += SCORE_BONUS.crossFieldSubCategory;
    if (keywordScore && categoryScore) total += SCORE_BONUS.crossFieldCategory;

    return total;
}

export function search(items, term) {
    const q = normalize(term);
    if (!q) return items;

    const queryTerms = expandQueryTerms(q);

    return items
        .map((item, index) => {
            let bestScore = score(item.searchData, queryTerms[0]);
            for (let i = 1; i < queryTerms.length; i++) {
                const candidate = score(item.searchData, queryTerms[i]);
                const synonymScore = candidate > 0 ? candidate - 1 : 0;
                if (synonymScore > bestScore) {
                    bestScore = synonymScore;
                }
            }
            return { item, index, score: bestScore };
        })
        .filter(({ score }) => score > 0)
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .map(({ item }) => item);
}

function expandPinyin(pinyinData) {
    if (!pinyinData) return null;
    if (typeof pinyinData !== 'string') return pinyinData;

    const syllables = pinyinData.split(' ');
    return {
        text: pinyinData,
        compact: syllables.join(''),
        initials: syllables.map((s) => s[0] || '').join(''),
        syllables
    };
}

export function indexEmojiData(data) {
    if (!data) return {};

    if (data.version === 2 && data.items && data.categories && Array.isArray(data.subCategories)) {
        const subCategoryEntries = data.subCategories.map(([name, pinyinText]) => ({
            name,
            index: buildIndex(name, expandPinyin(pinyinText))
        }));

        return Object.fromEntries(
            Object.entries(data.items).map(([categoryKey, entries]) => {
                const [categoryName, categoryPinyinText] = Object.prototype.hasOwnProperty.call(data.categories, categoryKey)
                    ? data.categories[categoryKey]
                    : [categoryKey, null];
                const categoryIndex = buildIndex(categoryName, expandPinyin(categoryPinyinText));

                return [
                    categoryKey,
                    entries.map(([emoji, keywords, subCategoryId, pinyinKeywordsText]) => {
                        const subEntry = subCategoryEntries[subCategoryId] || { name: '', index: null };
                        return {
                            emoji,
                            keywords,
                            category: categoryName,
                            subCategory: subEntry.name,
                            searchData: {
                                symbol: buildIndex(emoji),
                                keyword: buildIndex(keywords, expandPinyin(pinyinKeywordsText)),
                                category: categoryIndex,
                                subCategory: subEntry.index
                            }
                        };
                    })
                ];
            })
        );
    }

    return Object.fromEntries(
        Object.entries(data).map(([category, emojis]) => [
            category,
            emojis.map(emoji => ({
                ...emoji,
                searchData: buildSearchData(emoji)
            }))
        ])
    );
}

export function createEmojiCatalog(data) {
    const byCategory = indexEmojiData(data || {});
    const all = Object.values(byCategory).flat();

    let cachedCategory = null;
    let cachedQuery = null;
    let cachedResults = null;

    function getCategoryItems(category) {
        if (!category || category === 'all') return all;
        return Object.prototype.hasOwnProperty.call(byCategory, category) ? byCategory[category] : [];
    }

    function query(category = 'all', term = '') {
        const normalizedCategory = category || 'all';
        const normalizedQuery = normalize(term);

        if (normalizedCategory === cachedCategory && normalizedQuery === cachedQuery) {
            return cachedResults;
        }

        const source = getCategoryItems(normalizedCategory);
        const results = normalizedQuery ? search(source, normalizedQuery) : source;

        cachedCategory = normalizedCategory;
        cachedQuery = normalizedQuery;
        cachedResults = results;

        return results;
    }

    function getPage(category = 'all', term = '', page = 1, pageSize = 50) {
        const safePage = Number.isInteger(page) && page > 0 ? page : 1;
        const safePageSize = Number.isInteger(pageSize) && pageSize > 0 ? pageSize : 50;
        const results = query(category, term);
        const startIndex = (safePage - 1) * safePageSize;
        const endIndex = startIndex + safePageSize;

        return {
            items: results.slice(startIndex, endIndex),
            hasMore: endIndex < results.length,
            total: results.length
        };
    }

    return { query, getPage };
}
