import { ALL_CATEGORY, FILTER_CATEGORIES } from './categories.js';
import { emojiData } from './emoji-data.js';
import { createEmojiCatalog } from './search.js';

document.addEventListener('DOMContentLoaded', () => {
    const emojiContainer = document.getElementById('emoji-container');
    const searchInput = document.getElementById('searchEmoji');
    const copyNotification = document.getElementById('copy-notification');
    const categoriesContainer = document.querySelector('.categories');
    const loadingIndicator = document.getElementById('loading-indicator');

    const PAGE_SIZE = 50;
    const catalog = createEmojiCatalog(emojiData);

    let currentPage = 1;
    let currentCategory = ALL_CATEGORY.key;
    let currentSearchTerm = '';
    let isLoading = false;
    let hasMoreEmojis = true;
    let renderFrameId = null;
    let searchTimeout = null;
    let hideNotificationTimer = null;
    let fadeNotificationTimer = null;

    const scrollSentinel = document.createElement('div');
    scrollSentinel.setAttribute('aria-hidden', 'true');
    emojiContainer.after(scrollSentinel);

    const scrollObserver = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
            loadNextPage();
        }
    }, { rootMargin: '200px 0px' });

    function categoryButtonsMatchConfig() {
        const existingButtons = categoriesContainer.querySelectorAll('.category-btn');
        if (existingButtons.length !== FILTER_CATEGORIES.length) return false;
        return FILTER_CATEGORIES.every(({ key, shortLabel }, index) => {
            const button = existingButtons[index];
            return button.dataset.category === key && button.textContent.trim() === shortLabel;
        });
    }

    function initializeCategoryButtons() {
        if (!categoriesContainer) return;

        if (!categoryButtonsMatchConfig()) {
            const fragment = document.createDocumentFragment();
            FILTER_CATEGORIES.forEach(({ key, shortLabel }) => {
                const isActive = key === currentCategory;
                const button = document.createElement('button');
                button.type = 'button';
                button.className = isActive ? 'category-btn active' : 'category-btn';
                button.dataset.category = key;
                button.setAttribute('aria-pressed', String(isActive));
                button.textContent = shortLabel;
                fragment.appendChild(button);
            });
            categoriesContainer.innerHTML = '';
            categoriesContainer.appendChild(fragment);
        }

        categoriesContainer.addEventListener('click', (e) => {
            const button = e.target.closest('.category-btn');
            if (!button || !categoriesContainer.contains(button)) return;

            const nextCategory = button.dataset.category;
            if (!nextCategory || nextCategory === currentCategory) return;

            const activeButton = categoriesContainer.querySelector('.category-btn.active');
            if (activeButton) {
                activeButton.classList.remove('active');
                activeButton.setAttribute('aria-pressed', 'false');
            }
            button.classList.add('active');
            button.setAttribute('aria-pressed', 'true');
            currentCategory = nextCategory;
            resetAndDisplay();
        });
    }

    function cancelPendingRender() {
        if (renderFrameId !== null) {
            cancelAnimationFrame(renderFrameId);
            renderFrameId = null;
        }
        isLoading = false;
        loadingIndicator.classList.add('hidden');
    }

    function resetAndDisplay() {
        cancelPendingRender();
        scrollObserver.unobserve(scrollSentinel);
        currentPage = 1;
        hasMoreEmojis = true;
        emojiContainer.innerHTML = '';
        displayEmojis();
    }

    function loadNextPage() {
        if (isLoading || !hasMoreEmojis) return;
        currentPage++;
        displayEmojis();
    }

    function createEmojiElement(item) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'emoji-item';
        button.dataset.emoji = item.emoji;
        button.setAttribute(
            'aria-label',
            item.keywords ? `复制 ${item.emoji} ${item.keywords}` : `复制 ${item.emoji}`
        );

        const emojiSpan = document.createElement('span');
        emojiSpan.className = 'emoji-char';
        emojiSpan.setAttribute('aria-hidden', 'true');
        emojiSpan.textContent = item.emoji;

        const keywordSpan = document.createElement('span');
        keywordSpan.className = 'emoji-keyword';
        keywordSpan.textContent = item.keywords;

        button.appendChild(emojiSpan);
        button.appendChild(keywordSpan);
        return button;
    }

    function displayEmojis() {
        if (isLoading || !hasMoreEmojis) return;

        isLoading = true;
        scrollObserver.unobserve(scrollSentinel);
        loadingIndicator.classList.remove('hidden');

        const page = currentPage;
        const { items: pageEmojis, hasMore, total } = catalog.getPage(
            currentCategory,
            currentSearchTerm,
            page,
            PAGE_SIZE
        );

        hasMoreEmojis = hasMore;

        renderFrameId = requestAnimationFrame(() => {
            renderFrameId = null;

            if (total === 0) {
                const emptyState = document.createElement('div');
                emptyState.className = 'empty-state';
                emptyState.setAttribute('role', 'status');
                emptyState.textContent = '没有找到匹配的表情符号';
                emojiContainer.appendChild(emptyState);
            } else {
                const fragment = document.createDocumentFragment();
                pageEmojis.forEach((item) => {
                    fragment.appendChild(createEmojiElement(item));
                });
                emojiContainer.appendChild(fragment);
            }

            isLoading = false;
            loadingIndicator.classList.add('hidden');

            if (hasMoreEmojis) {
                scrollObserver.observe(scrollSentinel);
            } else if (total > 0 && page > 1) {
                const endMessage = document.createElement('div');
                endMessage.className = 'end-message';
                endMessage.textContent = '已经到底啦 ~';
                emojiContainer.appendChild(endMessage);
            }
        });
    }

    function copyEmoji(emoji) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(emoji).then(() => {
                onCopySuccess();
            }).catch((err) => {
                console.error('Clipboard API failed: ', err);
                fallbackCopy(emoji);
            });
        } else {
            fallbackCopy(emoji);
        }
    }

    function fallbackCopy(text) {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        try {
            document.execCommand('copy');
            onCopySuccess();
        } catch (err) {
            console.error('Fallback copy failed: ', err);
        }
        document.body.removeChild(textarea);
    }

    function onCopySuccess() {
        showCopyNotification();
        if (navigator.vibrate) {
            navigator.vibrate(50);
        }
    }

    function showCopyNotification() {
        clearTimeout(hideNotificationTimer);
        clearTimeout(fadeNotificationTimer);

        copyNotification.classList.remove('hidden');
        copyNotification.classList.add('show');

        hideNotificationTimer = setTimeout(() => {
            copyNotification.classList.remove('show');
            fadeNotificationTimer = setTimeout(() => {
                copyNotification.classList.add('hidden');
            }, 300);
        }, 1000);
    }

    searchInput.addEventListener('input', (e) => {
        clearTimeout(searchTimeout);
        const nextSearchTerm = e.target.value.trim();
        searchTimeout = setTimeout(() => {
            if (nextSearchTerm === currentSearchTerm) return;
            currentSearchTerm = nextSearchTerm;
            resetAndDisplay();
        }, 300);
    });

    emojiContainer.addEventListener('click', (e) => {
        const item = e.target.closest('.emoji-item');
        if (item && item.dataset.emoji) {
            copyEmoji(item.dataset.emoji);
        }
    });

    initializeCategoryButtons();
    displayEmojis();
});
