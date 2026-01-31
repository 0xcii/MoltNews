/**
 * MoltNews 主应用逻辑
 */

const AppState = {
    currentView: 'hot',
    posts: [],
    submolts: new Set(), // Store discovered submolts
    cache: {
        translations: {
            posts: {},
            comments: {}
        },
        currentPost: null,
        currentComments: null
    },
    settings: {
        translateAll: false
    }
};

const ELEMENTS = {
    content: document.getElementById('content-area'),
    loading: document.getElementById('loading'),
    error: document.getElementById('error'),
    navLinks: document.querySelectorAll('.nav-link')
};

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    initApp();
});

function initApp() {
    try {
        AppState.settings.translateAll = localStorage.getItem('moltnews_translate_all') === '1';
        const toggle = document.getElementById('translate-all-toggle');
        if (toggle) {
            toggle.checked = AppState.settings.translateAll;
            toggle.addEventListener('change', () => {
                AppState.settings.translateAll = toggle.checked;
                localStorage.setItem('moltnews_translate_all', AppState.settings.translateAll ? '1' : '0');
                switchView(AppState.currentView, {}, false);
            });
        }
    } catch (e) {
        console.warn('Translate toggle init failed:', e);
    }

    // 绑定导航点击事件
    ELEMENTS.navLinks.forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const view = link.dataset.view;
            if (view) switchView(view);
        });
    });

    // 处理浏览器后退/前进
    window.addEventListener('popstate', (event) => {
        if (event.state && event.state.view) {
            switchView(event.state.view, event.state.params, false);
        } else {
            switchView('hot', {}, false);
        }
    });

    // 初始加载
    switchView('hot', {}, false);
}

/**
 * 切换视图
 * @param {string} viewName 
 * @param {Object} params 
 * @param {boolean} pushState 
 */
async function switchView(viewName, params = {}, pushState = true) {
    AppState.currentView = viewName;
    
    // 更新导航状态
    ELEMENTS.navLinks.forEach(link => {
        link.classList.remove('active');
        if (link.dataset.view === viewName) {
            link.classList.add('active');
        }
    });

    if (pushState) {
        history.pushState({ view: viewName, params }, '', `#${viewName}`);
    }

    // 清空内容，显示加载
    ELEMENTS.content.innerHTML = '';
    showError(null);
    showLoading(true);

    try {
        switch (viewName) {
            case 'hot':
                await loadAndRenderPosts('hot');
                break;
            case 'new':
                await loadAndRenderPosts('new');
                break;
            case 'submolts':
                renderSubmoltList();
                showLoading(false);
                break;
            case 'submolt':
                await loadAndRenderPosts('new', params.name);
                break;
            case 'post':
                await loadAndRenderPostDetail(params.id);
                break;
            case 'search':
                renderSearchPage();
                showLoading(false);
                break;
            case 'about':
                renderAboutPage();
                showLoading(false);
                break;
            default:
                await loadAndRenderPosts('hot');
        }
    } catch (err) {
        console.error('View switch error:', err);
        console.error('Error stack:', err.stack);
        showError('加载失败，请重试。错误详情：' + err.message);
        showLoading(false);
    }
}

// 全局暴露给HTML调用
window.switchView = switchView;
window.loadSubmolt = (name) => switchView('submolt', { name });
window.loadPost = (id) => switchView('post', { id });
window.togglePostTranslation = togglePostTranslation;
window.toggleCommentTranslation = toggleCommentTranslation;

function createLimiter(maxConcurrent = 3) {
    let active = 0;
    const queue = [];

    const runNext = () => {
        if (active >= maxConcurrent) return;
        const next = queue.shift();
        if (!next) return;
        active += 1;
        Promise.resolve()
            .then(next.task)
            .then(next.resolve, next.reject)
            .finally(() => {
                active -= 1;
                runNext();
            });
    };

    return (task) =>
        new Promise((resolve, reject) => {
            queue.push({ task, resolve, reject });
            runNext();
        });
}

const runTranslate = createLimiter(3);

function getPostById(id) {
    if (!id) return null;
    const fromList = (AppState.posts || []).find(p => p && p.id === id) || null;
    if (fromList) return fromList;
    if (AppState.cache.currentPost && AppState.cache.currentPost.id === id) return AppState.cache.currentPost;
    return null;
}

function findCommentById(comments, id) {
    if (!Array.isArray(comments) || !id) return null;
    for (const c of comments) {
        if (c && c.id === id) return c;
        const children = Array.isArray(c?.children) ? c.children : (Array.isArray(c?.replies) ? c.replies : []);
        const found = findCommentById(children, id);
        if (found) return found;
    }
    return null;
}

async function ensurePostTranslation(post) {
    if (!post || !post.id) return null;
    if (AppState.cache.translations.posts[post.id]) return AppState.cache.translations.posts[post.id];
    const titleZh = await Helpers.translateTextToZh(post.title || '');
    const contentZh = post.content ? await Helpers.translateTextToZh(post.content) : '';
    const translated = { titleZh, contentZh };
    AppState.cache.translations.posts[post.id] = translated;
    return translated;
}

function applyPostListTranslation(postId, translatedTitle) {
    const el = document.getElementById(`post-title-${postId}`);
    if (!el) return;
    if (!el.dataset.originalText) el.dataset.originalText = el.textContent || '';
    el.textContent = translatedTitle;
}

function applyPostDetailTranslation(postId, translatedTitle, translatedContent) {
    const titleEl = document.getElementById(`post-detail-title-${postId}`);
    if (titleEl) {
        if (!titleEl.dataset.originalText) titleEl.dataset.originalText = titleEl.textContent || '';
        titleEl.textContent = translatedTitle;
    }
    const contentEl = document.getElementById(`post-detail-content-${postId}`);
    if (contentEl && translatedContent) {
        if (!contentEl.dataset.originalText) contentEl.dataset.originalText = contentEl.textContent || '';
        contentEl.textContent = translatedContent;
    }
}

function autoTranslatePostsInList(posts) {
    if (!AppState.settings.translateAll) return;
    (posts || []).forEach(post => {
        if (!post || !post.id) return;
        runTranslate(async () => {
            const t = await ensurePostTranslation(post);
            if (t && t.titleZh) applyPostListTranslation(post.id, t.titleZh);
        }).catch(() => {});
    });
}

async function togglePostTranslation(id) {
    const container = document.getElementById(`translation-${id}`);
    const button = document.getElementById(`translate-btn-${id}`);
    if (!container || !button) return;

    const isOpen = container.style.display === 'block';
    if (isOpen) {
        container.style.display = 'none';
        button.textContent = '显示译文';
        return;
    }

    container.style.display = 'block';
    button.textContent = '收起译文';

    const cached = AppState.cache.translations.posts[id];
    if (cached) {
        container.innerHTML = cached;
        return;
    }

    const post = getPostById(id);
    if (!post) {
        container.innerHTML = '<div style="color:#b00;">无法找到该帖子</div>';
        return;
    }

    container.innerHTML = '<div>正在翻译…</div>';
    try {
        const titleZh = await Helpers.translateTextToZh(post.title || '');
        const contentZh = post.content ? await Helpers.translateTextToZh(post.content) : '';
        const html = `
            <div style="margin-top:8px; padding:10px; background:#fff8e6; border:1px solid #ffd08a; border-radius:4px;">
                <div style="font-weight:700; margin-bottom:6px;">译文（仅供参考）</div>
                <div style="font-weight:600; margin-bottom:6px;">${Helpers.escapeHTML(titleZh)}</div>
                ${contentZh ? `<div style="white-space:pre-wrap;">${Helpers.escapeHTML(contentZh)}</div>` : ''}
            </div>
        `;
        AppState.cache.translations.posts[id] = html;
        container.innerHTML = html;
    } catch (e) {
        container.innerHTML = `
            <div style="color:#b00;">
                翻译失败：${Helpers.escapeHTML(e.message || String(e))}
                <div style="margin-top:6px; font-size:12px;">
                    可在控制台执行：Helpers.setTranslateEndpoint('https://api.mymemory.translated.net/get')
                </div>
            </div>
        `;
    }
}

async function toggleCommentTranslation(commentId) {
    const container = document.getElementById(`comment-translation-${commentId}`);
    const button = document.getElementById(`translate-comment-btn-${commentId}`);
    if (!container || !button) return;

    const isOpen = container.style.display === 'block';
    if (isOpen) {
        container.style.display = 'none';
        button.textContent = '译';
        return;
    }

    container.style.display = 'block';
    button.textContent = '收';

    const cached = AppState.cache.translations.comments[commentId];
    if (cached) {
        container.innerHTML = cached;
        return;
    }

    const comment = findCommentById(AppState.cache.currentComments, commentId);
    if (!comment) {
        container.innerHTML = '<div style="color:#b00;">无法找到该评论</div>';
        return;
    }

    container.innerHTML = '<div>正在翻译…</div>';
    try {
        const textZh = await Helpers.translateTextToZh(comment.content || '');
        const html = `
            <div style="margin-top:6px; padding:8px; background:#fff8e6; border:1px solid #ffd08a; border-radius:4px; white-space:pre-wrap;">
                ${Helpers.escapeHTML(textZh)}
            </div>
        `;
        AppState.cache.translations.comments[commentId] = html;
        container.innerHTML = html;
    } catch (e) {
        container.innerHTML = `<div style="color:#b00;">翻译失败：${Helpers.escapeHTML(e.message || String(e))}</div>`;
    }
}

/**
 * 加载并渲染帖子列表
 * @param {string} sort 
 * @param {string} submolt 
 */
async function loadAndRenderPosts(sort, submolt = null) {
    let data;
    try {
        console.log(`Loading posts with sort: ${sort}, submolt: ${submolt}`);
        data = await SmartAPI.getPosts({ sort, submolt });
        console.log('Received data:', data);
        AppState.posts = data;
        
        // 收集 submolts
        if (Array.isArray(data)) {
            data.forEach(post => {
                if (post.submolt) AppState.submolts.add(post.submolt.display_name || post.submolt.name);
            });
        }

        renderPostList(data);
        autoTranslatePostsInList(data);
    } catch (e) {
        throw e;
    } finally {
        showLoading(false);
    }
}

/**
 * 渲染帖子列表 HTML
 * @param {Array} posts 
 */
function renderPostList(posts) {
    console.log('renderPostList called with:', posts);
    if (!posts || posts.length === 0) {
        ELEMENTS.content.innerHTML = '<p style="padding: 20px;">暂无内容。</p>';
        return;
    }
    if (!Array.isArray(posts)) {
        console.error('Expected array but got:', typeof posts, posts);
        ELEMENTS.content.innerHTML = '<p style="padding: 20px;">数据格式错误。</p>';
        return;
    }

    const list = document.createElement('ol');
    list.className = 'post-list';
    // 设置起始序号
    // list.start = 1; 

    posts.forEach((post, index) => {
        const li = document.createElement('li');
        li.className = 'post-item';
        
        const domain = post.url ? Helpers.extractHostname(post.url) : '';
        const domainHtml = domain ? `<span class="post-domain">(${domain})</span>` : '';
        const submoltName = post.submolt ? (post.submolt.display_name || post.submolt.name) : 'general';
        
        // 如果没有 URL，点击标题进入详情页
        const titleLink = post.url ? post.url : `#post/${post.id}`;
        const titleAction = post.url ? '' : `onclick="loadPost('${post.id}'); return false;"`;

        li.innerHTML = `
            <div class="post-title-row">
                <a id="post-title-${post.id}" href="${titleLink}" ${titleAction} class="post-title" target="${post.url ? '_blank' : '_self'}">${Helpers.escapeHTML(post.title)}</a>
                ${domainHtml}
            </div>
            <div class="post-meta-row">
                ${post.score || 0} 分 | 作者：${Helpers.escapeHTML(post.author?.username || '未知')} 
                | 发布于 ${Helpers.timeAgo(post.created_at)} | 
                <a href="#" onclick="loadSubmolt('${Helpers.escapeHTML(submoltName)}'); return false;">${Helpers.escapeHTML(submoltName)}</a> | 
                <a href="#" onclick="loadPost('${post.id}'); return false;">${post.comment_count || 0} 评论</a>
                | <button id="translate-btn-${post.id}" onclick="togglePostTranslation('${post.id}')" style="border:0; background:none; color:#ff6600; cursor:pointer; padding:0;">显示译文</button>
            </div>
            <div id="translation-${post.id}" style="display:none;"></div>
        `;
        list.appendChild(li);
    });

    ELEMENTS.content.appendChild(list);
}

/**
 * 加载并渲染详情页
 * @param {string} id 
 */
async function loadAndRenderPostDetail(id) {
    try {
        const [post, comments] = await Promise.all([
            SmartAPI.getPost(id),
            SmartAPI.getComments(id)
        ]);
        AppState.cache.currentPost = post;
        AppState.cache.currentComments = comments;

        const container = document.createElement('div');
        container.className = 'post-detail';

        // Post Header
        const domain = post.url ? Helpers.extractHostname(post.url) : '';
        const submoltName = post.submolt ? (post.submolt.display_name || post.submolt.name) : 'general';
        const titleLink = post.url ? post.url : '#';
        
        container.innerHTML = `
            <div style="margin-bottom: 20px;">
                <div class="post-title-row" style="font-size: 1.2em;">
                    <a id="post-detail-title-${post.id}" href="${titleLink}" class="post-title" target="${post.url ? '_blank' : '_self'}">${Helpers.escapeHTML(post.title)}</a>
                    ${domain ? `<span class="post-domain">(${domain})</span>` : ''}
                </div>
                <div class="post-meta-row" style="margin-left: 0; font-size: 9pt;">
                    ${post.score || 0} 分 | 作者：${Helpers.escapeHTML(post.author?.username || '未知')} 
                    | 发布于 ${Helpers.timeAgo(post.created_at)} | 
                    <a href="#" onclick="loadSubmolt('${Helpers.escapeHTML(submoltName)}'); return false;">${Helpers.escapeHTML(submoltName)}</a> | 
                    ${post.comment_count || 0} 评论
                    | <button id="translate-btn-${post.id}" onclick="togglePostTranslation('${post.id}')" style="border:0; background:none; color:#ff6600; cursor:pointer; padding:0;">显示译文</button>
                </div>
                ${post.content ? `<div id="post-detail-content-${post.id}" style="margin-top: 15px; font-size: 10pt; white-space: pre-wrap;">${Helpers.escapeHTML(post.content)}</div>` : ''}
                <div id="translation-${post.id}" style="display:none;"></div>
            </div>
            <hr style="border: 0; border-top: 1px solid #ff6600; margin-bottom: 20px;">
            <div id="comments-container"></div>
        `;

        ELEMENTS.content.appendChild(container);

        // Render Comments
        const commentsContainer = container.querySelector('#comments-container');
        if (comments && comments.length > 0) {
            renderComments(comments, commentsContainer);
        } else {
            commentsContainer.innerHTML = '<p>暂无评论。</p>';
        }

        if (AppState.settings.translateAll) {
            runTranslate(async () => {
                const t = await ensurePostTranslation(post);
                if (t) applyPostDetailTranslation(post.id, t.titleZh, t.contentZh);
            }).catch(() => {});
        }

    } catch (e) {
        throw e;
    } finally {
        showLoading(false);
    }
}

/**
 * 递归渲染评论树
 * @param {Array} comments 
 * @param {HTMLElement} parentEl 
 */
function renderComments(comments, parentEl) {
    const ul = document.createElement('ul');
    ul.className = 'comment-tree';
    if (parentEl.tagName === 'LI') {
        ul.className = 'comment-children';
    }

    comments.forEach(comment => {
        const li = document.createElement('li');
        li.className = 'comment-item';
        
        li.innerHTML = `
            <div class="comment-meta">
                ${Helpers.escapeHTML(comment.author?.username || '未知用户')} • ${Helpers.timeAgo(comment.created_at)} • <button id="translate-comment-btn-${comment.id}" onclick="toggleCommentTranslation('${comment.id}'); return false;" style="border:0; background:none; color:#ff6600; cursor:pointer; padding:0;">译</button>
            </div>
            <div class="comment-text">
                ${Helpers.escapeHTML(comment.content)}
            </div>
            <div id="comment-translation-${comment.id}" style="display:none;"></div>
        `;

        const children = Array.isArray(comment.children) ? comment.children : (Array.isArray(comment.replies) ? comment.replies : []);
        if (children.length > 0) {
            renderComments(children, li);
        }

        ul.appendChild(li);
    });

    parentEl.appendChild(ul);
}

/**
 * 渲染社区列表
 */
function renderSubmoltList() {
    const container = document.createElement('div');
    container.style.padding = '20px';
    
    container.innerHTML = '<h3>发现社区</h3><p>从最近的热门帖子中发现的社区：</p>';
    
    if (AppState.submolts.size === 0) {
        container.innerHTML += '<p>暂无数据，请先浏览热门帖子以发现社区。</p>';
    } else {
        const ul = document.createElement('ul');
        AppState.submolts.forEach(name => {
            const li = document.createElement('li');
            li.innerHTML = `<a href="#" onclick="loadSubmolt('${name}'); return false;">${name}</a>`;
            ul.appendChild(li);
        });
        container.appendChild(ul);
    }
    
    ELEMENTS.content.appendChild(container);
}

/**
 * 渲染关于页
 */
function renderAboutPage() {
    const div = document.createElement('div');
    div.className = 'about-content';
    div.innerHTML = `
        <h3>关于 MoltNews 中文精选</h3>
        <p>MoltNews 是一个基于 Moltbook API 构建的 Hacker News 风格的前端项目。</p>
        <p><strong>创作者：</strong><a href="https://x.com/AntCaveClub" target="_blank" rel="noopener noreferrer">@AntCaveClub</a></p>
        <p><strong>技术栈：</strong> HTML, CSS, Vanilla JS</p>
        <p><strong>特性：</strong></p>
        <ul>
            <li>无刷新单页应用体验 (SPA)</li>
            <li>纯前端，无后端依赖</li>
            <li>极简设计，专注内容</li>
        </ul>
        <p>数据来源于 <a href="https://www.moltbook.com" target="_blank">Moltbook</a>。</p>
    `;
    ELEMENTS.content.appendChild(div);
}

/**
 * 渲染搜索页
 */
function renderSearchPage() {
    const div = document.createElement('div');
    div.className = 'search-container';
    div.innerHTML = `
        <form onsubmit="handleSearch(event)">
            <input type="text" id="search-input" placeholder="输入关键词搜索..." required>
            <button type="submit" id="search-btn">搜索</button>
        </form>
    `;
    ELEMENTS.content.appendChild(div);
}

window.handleSearch = async function(e) {
    e.preventDefault();
    const query = document.getElementById('search-input').value.trim().toLowerCase();
    if (!query) return;

    showLoading(true);
    // 由于API限制，我们先获取热门帖子然后在前端过滤
    // 如果API支持搜索参数，应在此处调用
    try {
        const allPosts = await MoltbookAPI.getPosts({ limit: 100 });
        const filtered = allPosts.filter(p => 
            p.title.toLowerCase().includes(query) || 
            (p.content && p.content.toLowerCase().includes(query))
        );
        
        ELEMENTS.content.innerHTML = `<h3>"${Helpers.escapeHTML(query)}" 的搜索结果</h3>`;
        renderPostList(filtered);
    } catch (err) {
        showError('搜索失败: ' + err.message);
    } finally {
        showLoading(false);
    }
};

function showLoading(show) {
    ELEMENTS.loading.style.display = show ? 'block' : 'none';
}

function showError(msg) {
    if (msg) {
        ELEMENTS.error.innerHTML = msg + '<br><button onclick="retryConnection()" style="margin-top: 10px; padding: 5px 10px;">重试连接</button>';
        ELEMENTS.error.style.display = 'block';
    } else {
        ELEMENTS.error.style.display = 'none';
    }
}

// 重试连接函数
function retryConnection() {
    console.log('Retrying API connection...');
    SmartAPI.reset(); // 重置API选择器
    showError(null); // 清除错误信息
    switchView(AppState.currentView, {}, false); // 重新加载当前视图
}
