import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALL_CATEGORY, CATEGORIES, FILTER_CATEGORIES } from './categories.js';
import { emojiData } from './emoji-data.js';
import { mapCategory, getCategoryKey } from '../../scripts/update_emoji.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.join(__dirname, '../..');

describe('categories single source of truth', () => {
    it('defines unique keys and Unicode groups with non-empty labels', () => {
        const keys = new Set();
        const groups = new Set();

        assert.strictEqual(ALL_CATEGORY.key, 'all');
        assert.strictEqual(FILTER_CATEGORIES[0], ALL_CATEGORY);
        assert.strictEqual(FILTER_CATEGORIES.length, CATEGORIES.length + 1);

        for (const cat of CATEGORIES) {
            assert.ok(cat.key && !keys.has(cat.key));
            assert.ok(cat.unicodeGroup && !groups.has(cat.unicodeGroup));
            assert.ok(cat.shortLabel);
            assert.ok(cat.label);
            keys.add(cat.key);
            groups.add(cat.unicodeGroup);
        }
    });

    it('matches index.html category buttons in exact key and label order', () => {
        const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
        const buttonRegex = /<button[^>]*class="category-btn[^"]*"[^>]*data-category="([^"]+)"[^>]*>([^<]+)<\/button>/g;
        const buttons = [];
        let match;

        while ((match = buttonRegex.exec(html)) !== null) {
            buttons.push({ key: match[1], shortLabel: match[2].trim() });
        }

        assert.deepStrictEqual(
            buttons,
            FILTER_CATEGORIES.map(({ key, shortLabel }) => ({ key, shortLabel }))
        );
    });

    it('matches emoji-data.js categories and non-empty items keys', () => {
        const dataCategories = Object.entries(emojiData.categories).map(([key, [label]]) => ({
            key,
            label
        }));

        assert.deepStrictEqual(
            dataCategories,
            CATEGORIES.map(({ key, label }) => ({ key, label }))
        );
        assert.deepStrictEqual(
            Object.keys(emojiData.items),
            CATEGORIES.map(({ key }) => key)
        );
        for (const { key } of CATEGORIES) {
            assert.ok(Array.isArray(emojiData.items[key]) && emojiData.items[key].length > 0);
        }
    });

    it('maps every Unicode group consistently in update_emoji.js', () => {
        for (const cat of CATEGORIES) {
            assert.strictEqual(getCategoryKey(cat.unicodeGroup), cat.key);
            assert.strictEqual(mapCategory(cat.unicodeGroup), cat.label);
        }
    });

    it('keeps every modulepreload and module script in index.html precached by sw.js', () => {
        const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
        const sw = fs.readFileSync(path.join(ROOT_DIR, 'sw.js'), 'utf8');
        const assetRegex = /(?:rel="modulepreload"\s+href|type="module"\s+src)="([^"]+)"/g;
        const assets = new Set();
        let match;

        while ((match = assetRegex.exec(html)) !== null) {
            assets.add(match[1].replace(/^\.\//, ''));
        }

        assert.ok(assets.has('static/js/categories.js'));
        for (const asset of assets) {
            assert.ok(
                sw.includes(`./${asset}`),
                `sw.js STATIC_CACHE_URLS is missing ./${asset}`
            );
        }
    });
});
