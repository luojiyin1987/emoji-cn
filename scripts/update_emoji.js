import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { enrichEmojiData, writeEmojiData } from './build_pinyin.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const OUTPUT_FILE = path.join(__dirname, '../static/js/emoji-data.js');
const UNICODE_URL = 'https://unicode.org/Public/emoji/latest/emoji-test.txt';
const CLDR_ZH_URL = 'https://raw.githubusercontent.com/unicode-org/cldr/main/common/annotations/zh.xml';
const CLDR_ZH_DERIVED_URL = 'https://raw.githubusercontent.com/unicode-org/cldr/main/common/annotationsDerived/zh.xml';
const FETCH_TIMEOUT_MS = 30_000;

const CATEGORY_DEFINITIONS = {
    'Smileys & Emotion': { key: 'smileys', label: '表情与情感' },
    'People & Body': { key: 'people', label: '人物' },
    'Animals & Nature': { key: 'nature', label: '动物与自然' },
    'Food & Drink': { key: 'food', label: '食物与饮料' },
    'Activities': { key: 'activities', label: '活动' },
    'Travel & Places': { key: 'travel', label: '旅行与地点' },
    'Objects': { key: 'objects', label: '物品' },
    'Symbols': { key: 'symbols', label: '符号' }
};

const SUB_CATEGORY_MAP = {
    'face-smiling': '笑脸',
    'face-affection': '喜爱',
    'face-tongue': '吐舌',
    'face-hand': '捂脸',
    'face-neutral-skeptical': '中性',
    'face-sleepy': '困倦',
    'face-unwell': '不适',
    'face-hat': '帽子',
    'face-glasses': '眼镜',
    'face-concerned': '担心',
    'face-negative': '消极',
    'face-costume': '装扮',
    'cat-face': '猫脸',
    'monkey-face': '猴脸',
    'emotion': '情感',
    'hand-fingers-open': '张开手指',
    'hand-fingers-partial': '手指手势',
    'hand-single-finger': '单指手势',
    'hand-fingers-closed': '握拳',
    'hands': '双手手势'
};

const englishToChinese = {
    'smiling face': '笑脸',
    'grinning face': '咧嘴笑脸',
    'face with tears of joy': '笑哭',
    'rolling on the floor laughing': '笑得在地上打滚',
    'face with hand over mouth': '捂嘴',
    'face savoring food': '馋嘴',
    'winking face': '眨眼',
    'smiling face with smiling eyes': '眯眼笑',
    'smiling face with halo': '天使笑脸',
    'smiling face with hearts': '爱心笑脸',
    'smiling face with heart-eyes': '爱心眼',
    'star-struck': '星星眼',
    'face blowing a kiss': '飞吻',
    'kissing face': '亲吻',
    'smiling face with tear': '破涕为笑',
    'face with tongue': '吐舌',
    'winking face with tongue': '眨眼吐舌',
    'zany face': '疯狂',
    'squinting face with tongue': '眯眼吐舌',
    'money-mouth face': '财迷',
    'smiling face with open hands': '笑脸张开双手',
    'thinking face': '思考',
    'zipper-mouth face': '拉链嘴',
    'face with raised eyebrow': '挑眉',
    'neutral face': '中性表情',
    'expressionless face': '面无表情',
    'face without mouth': '无嘴脸',
    'face in clouds': '云里雾里',
    'smirking face': '得意',
    'unamused face': '不爽',
    'face with rolling eyes': '翻白眼',
    'grimacing face': '扭曲',
    'lying face': '说谎',
    'relieved face': '如释重负',
    'pensive face': '沉思',
    'sleepy face': '困',
    'drooling face': '流口水',
    'sleeping face': '睡觉',
    'face with medical mask': '戴口罩',
    'face with thermometer': '发烧',
    'face with head-bandage': '受伤',
    'nauseated face': '恶心',
    'face vomiting': '呕吐',
    'sneezing face': '打喷嚏',
    'hot face': '热',
    'cold face': '冷',
    'woozy face': '晕',
    'face with crossed-out eyes': '晕厥',
    'face with exploding head': '头炸了',
    'face with monocle': '戴单片眼镜',
    'confused face': '困惑',
    'worried face': '担心',
    'slightly frowning face': '轻皱眉',
    'frowning face': '皱眉',
    'face with open mouth': '张嘴',
    'hushed face': '安静',
    'astonished face': '惊讶',
    'flushed face': '脸红',
    'pleading face': '恳求',
    'face holding back tears': '忍住眼泪',
    'crying face': '哭泣',
    'loudly crying face': '大哭',
    'face screaming in fear': '尖叫',
    'fearful face': '害怕',
    'anxious face with sweat': '焦虑出汗',
    'sad but relieved face': '如释重负的悲伤',
    'downcast face with sweat': '沮丧出汗',
    'hugging face': '拥抱',
    'face with steam from nose': '生气',
    'pouting face': '噘嘴',
    'angry face': '生气',
    'face with symbols on mouth': '脏话',
    'smiling face with horns': '笑脸恶魔',
    'angry face with horns': '生气恶魔',
    'skull': '骷髅',
    'pile of poo': '便便',
    'clown face': '小丑',
    'ogre': '怪物',
    'goblin': '妖精',
    'ghost': '鬼魂',
    'alien': '外星人',
    'robot': '机器人',
    'cat face': '猫脸',
    'cat': '猫',
    'dog face': '狗脸',
    'dog': '狗',
    'mouse face': '老鼠脸',
    'mouse': '老鼠',
    'hamster': '仓鼠',
    'rabbit face': '兔子脸',
    'rabbit': '兔子',
    'fox': '狐狸',
    'bear': '熊',
    'panda': '熊猫',
    'koala': '考拉',
    'tiger face': '老虎脸',
    'tiger': '老虎',
    'lion': '狮子',
    'cow face': '牛脸',
    'cow': '牛',
    'pig face': '猪脸',
    'pig': '猪',
    'boar': '野猪',
    'monkey face': '猴子脸',
    'monkey': '猴子',
    'see-no-evil monkey': '非礼勿视猴子',
    'hear-no-evil monkey': '非礼勿听猴子',
    'speak-no-evil monkey': '非礼勿言猴子'
};

// Sort longest phrases first so specific names win over shorter prefixes
// (e.g. "smiling face with heart-eyes" before "smiling face").
const sortedEnglishEntries = Object.entries(englishToChinese)
    .sort(([a], [b]) => b.length - a.length);

const skinToneMap = {
    'medium-light skin tone': '中浅肤色',
    'medium-dark skin tone': '中深肤色',
    'light skin tone': '浅肤色',
    'medium skin tone': '中等肤色',
    'dark skin tone': '深肤色'
};

const genderMap = {
    'man': '男性',
    'woman': '女性',
    'person': '人',
    'people': '人们',
    'baby': '婴儿',
    'child': '儿童',
    'boy': '男孩',
    'girl': '女孩'
};

const actionMap = {
    'holding hands': '牵手',
    'walking': '走路',
    'running': '跑步',
    'standing': '站立',
    'kneeling': '跪着',
    'sitting': '坐着',
    'facing right': '向右',
    'facing left': '向左',
    'bouncing ball': '拍球',
    'lifting weights': '举重',
    'biking': '骑自行车',
    'surfing': '冲浪',
    'swimming': '游泳',
    'dancing': '跳舞',
    'bowing': '鞠躬',
    'tipping hand': '伸手',
    'raising hand': '举手',
    'pouting': '撅嘴',
    'frowning': '皱眉',
    'gesturing': '做手势',
    'getting massage': '按摩',
    'getting haircut': '理发',
    'juggling': '杂耍',
    'cartwheeling': '侧手翻',
    'rowing boat': '划船',
    'in steamy room': '在蒸汽房',
    'in lotus position': '盘腿而坐'
};

const roleMap = {
    'police officer': '警察',
    'guard': '守卫',
    'construction worker': '建筑工人',
    'prince': '王子',
    'princess': '公主',
    'fairy': '仙子',
    'vampire': '吸血鬼',
    'mermaid': '美人鱼',
    'merman': '人鱼',
    'elf': '精灵',
    'genie': '精灵',
    'zombie': '僵尸',
    'superhero': '超级英雄',
    'supervillain': '超级反派',
    'health worker': '医护人员',
    'student': '学生',
    'teacher': '老师',
    'judge': '法官',
    'farmer': '农民',
    'cook': '厨师',
    'mechanic': '机械师',
    'factory worker': '工厂工人',
    'office worker': '办公室职员',
    'scientist': '科学家',
    'technologist': '技术人员',
    'singer': '歌手',
    'artist': '艺术家',
    'pilot': '飞行员',
    'astronaut': '宇航员',
    'firefighter': '消防员',
    'with veil': '戴面纱',
    'with headscarf': '戴头巾',
    'with white cane': '拿白手杖',
    'in motorized wheelchair': '坐电动轮椅',
    'in manual wheelchair': '坐手动轮椅',
    'pregnant': '孕'
};

const subCategoryFallback = {
    'hand-fingers-open': '张开手指',
    'hand-fingers-partial': '手指手势',
    'hand-single-finger': '单指手势',
    'hand-fingers-closed': '握拳',
    'hands': '双手手势',
    'body-parts': '身体部位',
    'person': '人物',
    'person-gesture': '人物手势',
    'person-role': '职业角色',
    'person-fantasy': '幻想角色',
    'person-activity': '人物活动',
    'person-sport': '运动人物',
    'person-resting': '休息',
    'family': '家庭'
};

const XML_ENTITIES = {
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&apos;': "'"
};

function hasEnglish(text) {
    return /[a-zA-Z]/.test(text);
}

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function decodeXmlEntities(text) {
    return String(text || '').replace(/&(amp|lt|gt|quot|apos);/g, (entity) => XML_ENTITIES[entity] || entity);
}

function translateWithWordBoundary(text, map) {
    let result = text;
    for (const [eng, chn] of Object.entries(map)) {
        const regex = new RegExp(`\\b${escapeRegex(eng)}\\b`, 'gi');
        result = result.replace(regex, chn);
    }
    return result;
}

export function parseEmojiDescription(descriptionPart) {
    const trimmed = String(descriptionPart || '').trim();
    const versionMatch = trimmed.match(/\bE\d+\.\d+\s+(.*)$/);
    if (versionMatch) {
        return versionMatch[1].trim();
    }
    return trimmed;
}

function cleanupKeywords(text) {
    return text
        .split(/\s+/)
        .filter((word) => {
            if (/^E\d+\.\d+$/.test(word)) return false;
            if (/^[➡👨👩🧑🏻🏼🏽🏾🏿]/.test(word)) return false;
            return true;
        })
        .join(' ');
}

export function stripVariationSelectors(emoji) {
    return String(emoji || '').replace(/\uFE0F/g, '');
}

function translateSkinTone(text) {
    let result = text;
    for (const [eng, chn] of Object.entries(skinToneMap)) {
        result = result.replace(new RegExp(`\\b${escapeRegex(eng)}\\b`, 'gi'), chn);
    }
    return result;
}

export function translateKeywords(englishDesc, rawSubGroup = '') {
    let text = cleanupKeywords(englishDesc.toLowerCase().trim());

    text = translateSkinTone(text);
    text = translateWithWordBoundary(text, genderMap);
    text = translateWithWordBoundary(text, actionMap);
    text = translateWithWordBoundary(text, roleMap);

    if (!hasEnglish(text)) return text;

    for (const [key, fallback] of Object.entries(subCategoryFallback)) {
        if (rawSubGroup && rawSubGroup.includes(key)) {
            return fallback;
        }
    }

    return text;
}

export function getChineseDescription(emoji, englishDescription, rawSubGroup = '', annotations = new Map()) {
    const annotation = annotations.get(emoji) || annotations.get(stripVariationSelectors(emoji));
    if (annotation) {
        const desc = annotation.tts || annotation.keywords.join('、');
        if (desc) return desc;
    }

    const normalized = parseEmojiDescription(englishDescription).toLowerCase().trim();
    if (Object.prototype.hasOwnProperty.call(englishToChinese, normalized)) {
        return englishToChinese[normalized];
    }

    for (const [eng, chn] of sortedEnglishEntries) {
        if (normalized.includes(eng)) {
            return chn;
        }
    }

    return translateKeywords(normalized, rawSubGroup);
}

export function parseChineseAnnotations(xml) {
    const annotations = new Map();
    const annotationRegex = /<annotation cp="([^"]+)"(?:\s+type="tts")?>(.*?)<\/annotation>/g;
    let match;

    while ((match = annotationRegex.exec(xml)) !== null) {
        const [fullMatch, rawEmoji, rawDescription] = match;
        const emoji = decodeXmlEntities(rawEmoji);
        const description = decodeXmlEntities(rawDescription);

        if (!annotations.has(emoji)) {
            annotations.set(emoji, {
                tts: '',
                keywords: []
            });
        }

        const entry = annotations.get(emoji);
        if (fullMatch.includes('type="tts"')) {
            entry.tts = description;
        } else {
            entry.keywords = description.split('|').map((k) => k.trim()).filter(Boolean);
        }
    }

    return annotations;
}

export function mapCategory(unicodeCategory) {
    return Object.prototype.hasOwnProperty.call(CATEGORY_DEFINITIONS, unicodeCategory)
        ? CATEGORY_DEFINITIONS[unicodeCategory].label
        : unicodeCategory;
}

export function mapSubCategory(subCategory) {
    return Object.prototype.hasOwnProperty.call(SUB_CATEGORY_MAP, subCategory)
        ? SUB_CATEGORY_MAP[subCategory]
        : subCategory;
}

export function getCategoryKey(unicodeCategory) {
    return Object.prototype.hasOwnProperty.call(CATEGORY_DEFINITIONS, unicodeCategory)
        ? CATEGORY_DEFINITIONS[unicodeCategory].key
        : undefined;
}

export function processUnicodeData(data, annotations = new Map()) {
    if (!data) {
        throw new Error('No Unicode data provided');
    }

    const emojiData = Object.fromEntries(
        Object.values(CATEGORY_DEFINITIONS).map(({ key }) => [key, []])
    );

    const lines = data.split('\n');
    let currentGroup = '';
    let currentSubGroup = '';

    for (const line of lines) {
        if (!line || line.trim() === '') continue;

        if (line.startsWith('# group:')) {
            currentGroup = line.replace('# group:', '').trim();
            continue;
        }

        if (line.startsWith('# subgroup:')) {
            currentSubGroup = line.replace('# subgroup:', '').trim();
            continue;
        }

        if (!line.includes('; fully-qualified')) continue;

        const parts = line.split(';');
        if (parts.length < 2) continue;

        const codePointPart = parts[0].trim();
        const hashIndex = parts[1].indexOf('#');
        const descriptionPart = hashIndex === -1 ? '' : parts[1].slice(hashIndex + 1);
        if (!codePointPart || !descriptionPart.trim()) continue;

        const codePoints = codePointPart
            .split(' ')
            .filter((cp) => cp.trim() !== '')
            .map((cp) => parseInt(cp, 16));

        if (codePoints.length === 0 || codePoints.some((cp) => Number.isNaN(cp))) continue;

        const emoji = String.fromCodePoint(...codePoints);
        const englishName = parseEmojiDescription(descriptionPart);
        const subCategory = mapSubCategory(currentSubGroup);
        const keywords = getChineseDescription(emoji, englishName, currentSubGroup, annotations);
        const category = mapCategory(currentGroup);

        const categoryKey = getCategoryKey(currentGroup);
        if (categoryKey && Object.prototype.hasOwnProperty.call(emojiData, categoryKey)) {
            emojiData[categoryKey].push({
                emoji,
                keywords,
                category,
                subCategory
            });
        }
    }

    return emojiData;
}

async function fetchText(url) {
    const response = await fetch(url, {
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
    });
    if (!response.ok) {
        throw new Error(`Failed to fetch ${url}: HTTP ${response.status}`);
    }
    return response.text();
}

export async function updateEmojiData({
    fetchTextImpl = fetchText,
    outputFile = OUTPUT_FILE
} = {}) {
    console.log('Fetching Chinese annotations and Unicode emoji data...');
    const [cldrXml, cldrDerivedXml, unicodeData] = await Promise.all([
        fetchTextImpl(CLDR_ZH_URL),
        fetchTextImpl(CLDR_ZH_DERIVED_URL),
        fetchTextImpl(UNICODE_URL)
    ]);

    const annotations = parseChineseAnnotations(cldrXml);
    if (annotations.size === 0) {
        throw new Error('No Chinese annotations parsed from CLDR base response');
    }
    const baseCount = annotations.size;
    const derivedAnnotations = parseChineseAnnotations(cldrDerivedXml);
    if (derivedAnnotations.size === 0) {
        throw new Error('No Chinese annotations parsed from CLDR derived response');
    }
    for (const [emoji, derivedEntry] of derivedAnnotations.entries()) {
        const existing = annotations.get(emoji);
        if (!existing) {
            annotations.set(emoji, derivedEntry);
        } else {
            if (!existing.tts && derivedEntry.tts) existing.tts = derivedEntry.tts;
            if (existing.keywords.length === 0 && derivedEntry.keywords.length > 0) {
                existing.keywords = derivedEntry.keywords;
            }
        }
    }
    console.log(`Loaded ${annotations.size} Chinese annotations (${baseCount} base + ${derivedAnnotations.size} derived)`);

    console.log('Processing emoji data and building pinyin index...');
    const processedData = processUnicodeData(unicodeData, annotations);
    const count = enrichEmojiData(processedData);
    if (count === 0) {
        throw new Error('No emojis parsed from Unicode response');
    }

    writeEmojiData(processedData, outputFile);
    console.log(`Updated ${count} emojis with pinyin index successfully!`);
    return count;
}

function isMainModule(metaUrl) {
    return Boolean(process.argv[1]) && pathToFileURL(path.resolve(process.argv[1])).href === metaUrl;
}

if (isMainModule(import.meta.url)) {
    updateEmojiData().catch((error) => {
        console.error('Error updating emoji data:', error.message);
        process.exit(1);
    });
}
