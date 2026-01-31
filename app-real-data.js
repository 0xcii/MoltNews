/**
 * MoltNews 主应用逻辑 - 强制使用真实数据版本
 * 移除备用数据系统，确保只使用真实API数据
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
 * @param {boolean} updateHistory 
 */
async function switchView(viewName, params = {}, updateHistory = true) {
    try {
        // 更新导航状态
        ELEMENTS.navLinks.forEach(link => {
            link.classList.toggle('active', link.dataset.view === viewName);
        });

        // 显示加载状态
        showLoading(true);
        showError('');

        // 更新历史记录
        if (updateHistory) {
            const url = viewName === 'hot' ? '/' : `#${viewName}`;
            history.pushState({ view: viewName, params }, '', url);
        }

        AppState.currentView = viewName;

        // 根据视图渲染内容
        switch (viewName) {
            case 'hot':
            case 'new':
                await loadAndRenderPosts(viewName);
                break;
            case 'submolts':
                await renderSubmoltsList();
                break;
            case 'search':
                renderSearchView();
                break;
            case 'post':
                await renderPostDetail(params.id);
                break;
            case 'about':
                renderAboutView();
                break;
            default:
                if (params.name) {
                    await loadAndRenderPosts('hot', params.name);
                } else {
                    await loadAndRenderPosts('hot');
                }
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

function getCommentById(comments, id) {
    if (!Array.isArray(comments) || !id) return null;
    for (const c of comments) {
        if (c && c.id === id) return c;
        const children = Array.isArray(c?.children) ? c.children : (Array.isArray(c?.replies) ? c.replies : []);
        const found = getCommentById(children, id);
        if (found) return found;
    }
    return null;
}

async function togglePostTranslation(id) {
    const container = document.getElementById(`translation-${id}`);
    const button = document.getElementById(`translate-btn-${id}`);
    if (!container || !button) return;

    const isOpen = container.style.display !== 'none' && container.style.display !== '';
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
                <div style="font-weight:600; margin-bottom:6px;">${Helpers.escapeHtml(titleZh)}</div>
                ${contentZh ? `<div style="white-space:pre-wrap;">${Helpers.escapeHtml(contentZh)}</div>` : ''}
            </div>
        `;
        AppState.cache.translations.posts[id] = html;
        container.innerHTML = html;
    } catch (e) {
        container.innerHTML = `
            <div style="color:#b00;">
                翻译失败：${Helpers.escapeHtml(e.message || String(e))}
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

    const comment = getCommentById(AppState.cache.currentComments, commentId);
    if (!comment) {
        container.innerHTML = '<div style="color:#b00;">无法找到该评论</div>';
        return;
    }

    container.innerHTML = '<div>正在翻译…</div>';
    try {
        const textZh = await Helpers.translateTextToZh(comment.content || '');
        const html = `
            <div style="margin-top:6px; padding:8px; background:#fff8e6; border:1px solid #ffd08a; border-radius:4px; white-space:pre-wrap;">
                ${Helpers.escapeHtml(textZh)}
            </div>
        `;
        AppState.cache.translations.comments[commentId] = html;
        container.innerHTML = html;
    } catch (e) {
        container.innerHTML = `<div style="color:#b00;">翻译失败：${Helpers.escapeHtml(e.message || String(e))}</div>`;
    }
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

/**
 * 加载并渲染帖子列表 - 强制使用真实API
 * @param {string} sort 
 * @param {string} submolt 
 */
async function loadAndRenderPosts(sort, submolt = null) {
    let data;
    try {
        console.log(`Loading posts with sort: ${sort}, submolt: ${submolt}`);
        console.log('强制使用真实Moltbook API数据...');
        
        // 直接使用真实的MoltbookAPI，不经过备用数据系统
        data = await MoltbookAPI.getPosts({ sort, submolt });
        console.log('成功获取真实数据:', data);
        
        AppState.posts = data;
        
        // 收集 submolts
        if (Array.isArray(data)) {
            data.forEach(post => {
                if (post.submolt && post.submolt.name) {
                    AppState.submolts.add(post.submolt);
                }
            });
        }
        
        renderPostList(data);
        autoTranslatePostsInList(data);
    } catch (error) {
        console.error('获取真实数据失败:', error);
        showError(`获取真实数据失败: ${error.message}`);
        
        // 显示详细的错误信息
        ELEMENTS.content.innerHTML = `
            <div style="padding: 20px; text-align: center;">
                <h3>❌ 无法获取真实数据</h3>
                <p>错误详情: ${error.message}</p>
                <p>请检查:</p>
                <ul style="text-align: left; display: inline-block;">
                    <li>网络连接是否正常</li>
                    <li>Moltbook API是否可访问</li>
                    <li>是否存在CORS跨域问题</li>
                </ul>
                <br><br>
                <button onclick="retryLoadData()" style="background: #ff6600; color: white; border: none; padding: 10px 20px; border-radius: 4px; cursor: pointer;">
                    🔄 重新尝试连接
                </button>
            </div>
        `;
    } finally {
        showLoading(false);
    }
}

/**
 * 重新尝试加载数据
 */
window.retryLoadData = async function() {
    showLoading(true);
    showError('');
    
    try {
        console.log('重新尝试连接Moltbook API...');
        const data = await MoltbookAPI.getPosts({ sort: AppState.currentView });
        AppState.posts = data;
        renderPostList(data);
        showError('');
    } catch (error) {
        console.error('重试失败:', error);
        showError(`重试失败: ${error.message}`);
    } finally {
        showLoading(false);
    }
};

/**
 * 渲染帖子列表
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

    let html = '<div class="posts-list">';
    posts.forEach((post, index) => {
        const rank = index + 1;
        const domain = post.url ? Helpers.extractHostname(post.url) : '';
        const timeAgo = Helpers.timeAgo(post.created_at);
        
        html += `
            <div class="post-item">
                <div class="post-rank">${rank}.</div>
                <div class="post-content">
                    <div class="post-title">
                        ${post.url ? 
                            `<a id="post-title-${post.id}" href="${post.url}" target="_blank">${Helpers.escapeHtml(post.title)}</a>` :
                            `<a id="post-title-${post.id}" href="#post/${post.id}" onclick="loadPost('${post.id}'); return false;">${Helpers.escapeHtml(post.title)}</a>`
                        }
                        ${domain ? `<span class="domain">(${domain})</span>` : ''}
                    </div>
                    <div class="post-meta">
                        ${post.score} 分 | 
                        <a href="#post/${post.id}" onclick="loadPost('${post.id}'); return false;">${post.comment_count} 评论</a> | 
                        发布于 ${timeAgo} | 
                        作者: ${post.author?.username || '未知'} | 
                        ${post.submolt ? 
                            `<a href="#submolt/${post.submolt.name}" onclick="loadSubmolt('${post.submolt.name}'); return false;">${post.submolt.display_name || post.submolt.name}</a>` :
                            '未知社区'
                        }
                        | <button id="translate-btn-${post.id}" onclick="togglePostTranslation('${post.id}')" style="border:0; background:none; color:#ff6600; cursor:pointer; padding:0;">显示译文</button>
                    </div>
                    <div id="translation-${post.id}" style="display:none;"></div>
                </div>
            </div>
        `;
    });
    html += '</div>';
    
    ELEMENTS.content.innerHTML = html;
}

/**
 * 渲染社区列表
 */
async function renderSubmoltsList() {
    if (AppState.posts.length === 0) {
        await loadAndRenderPosts('hot');
    }
    
    let html = '<h2>社区分类</h2><div class="submolts-list">';
    const submoltsArray = Array.from(AppState.submolts);
    
    if (submoltsArray.length === 0) {
        html += '<p style="padding: 20px;">暂无社区数据。</p>';
    } else {
        submoltsArray.forEach(submolt => {
            html += `
                <div class="submolt-item">
                    <a href="#submolt/${submolt.name}" onclick="loadSubmolt('${submolt.name}'); return false;">
                        ${submolt.display_name || submolt.name}
                    </a>
                    <span class="submolt-stats">(${submolt.post_count || 0} 帖子)</span>
                </div>
            `;
        });
    }
    
    html += '</div>';
    ELEMENTS.content.innerHTML = html;
}

/**
 * 渲染搜索视图
 */
function renderSearchView() {
    let html = `
        <h2>搜索</h2>
        <div class="search-container">
            <input type="text" id="search-input" placeholder="输入关键词搜索..." 
                   onkeypress="if(event.key==='Enter') performSearch()">
            <button onclick="performSearch()">搜索</button>
        </div>
        <div id="search-results"></div>
    `;
    ELEMENTS.content.innerHTML = html;
    document.getElementById('search-input').focus();
}

/**
 * 执行搜索
 */
window.performSearch = async function() {
    const query = document.getElementById('search-input').value.trim();
    if (!query) return;
    
    showLoading(true);
    
    try {
        // 如果本地没有数据，先加载
        if (AppState.posts.length === 0) {
            await loadAndRenderPosts('hot');
        }
        
        // 在前端搜索
        const results = MoltbookAPI.search(AppState.posts, query);
        
        const resultsDiv = document.getElementById('search-results');
        if (results.length === 0) {
            resultsDiv.innerHTML = '<p style="padding: 20px;">没有找到相关内容。</p>';
        } else {
            resultsDiv.innerHTML = `<p style="padding: 10px;">找到 ${results.length} 个结果：</p>`;
            renderPostList(results);
            // 将结果插入到搜索结果区域
            resultsDiv.appendChild(document.querySelector('.posts-list'));
        }
    } catch (error) {
        showError('搜索失败：' + error.message);
    } finally {
        showLoading(false);
    }
};

/**
 * 渲染帖子详情
 * @param {string} postId 
 */
async function renderPostDetail(postId) {
    showLoading(true);
    
    try {
        // 直接从真实API获取数据
        const post = await MoltbookAPI.getPost(postId);
        const comments = await MoltbookAPI.getComments(postId);
        AppState.cache.currentPost = post;
        AppState.cache.currentComments = comments;
        
        const timeAgo = Helpers.timeAgo(post.created_at);
        const domain = post.url ? Helpers.extractHostname(post.url) : '';
        
        let html = `
            <div class="post-detail">
                <div class="post-header">
                    <h1 id="post-detail-title-${post.id}">${Helpers.escapeHtml(post.title)}</h1>
                    <div class="post-meta">
                        ${post.score} 分 | 
                        发布于 ${timeAgo} | 
                        作者: ${post.author?.username || '未知'} | 
                        ${post.submolt ? 
                            `<a href="#submolt/${post.submolt.name}" onclick="loadSubmolt('${post.submolt.name}'); return false;">${post.submolt.display_name || post.submolt.name}</a>` :
                            '未知社区'
                        }
                        | <button id="translate-btn-${post.id}" onclick="togglePostTranslation('${post.id}')" style="border:0; background:none; color:#ff6600; cursor:pointer; padding:0;">显示译文</button>
                    </div>
                    ${post.url ? `<div class="post-link"><a href="${post.url}" target="_blank">查看原文</a> (${domain})</div>` : ''}
                    ${post.content ? `<div id="post-detail-content-${post.id}" class="post-content">${Helpers.escapeHtml(post.content)}</div>` : ''}
                    <div id="translation-${post.id}" style="display:none;"></div>
                </div>
                
                <div class="comments-section">
                    <h3>评论 (${comments.length})</h3>
        `;
        
        if (comments.length === 0) {
            html += '<p style="padding: 20px;">暂无评论。</p>';
        } else {
            html += '<div class="comments-list">';
            comments.forEach(comment => {
                const commentTimeAgo = Helpers.timeAgo(comment.created_at);
                html += `
                    <div class="comment-item">
                        <div class="comment-meta">
                            ${comment.author?.username || '未知用户'} • ${commentTimeAgo} • <button id="translate-comment-btn-${comment.id}" onclick="toggleCommentTranslation('${comment.id}'); return false;" style="border:0; background:none; color:#ff6600; cursor:pointer; padding:0;">译</button>
                        </div>
                        <div class="comment-content">${Helpers.escapeHtml(comment.content)}</div>
                        <div id="comment-translation-${comment.id}" style="display:none;"></div>
                    </div>
                `;
            });
            html += '</div>';
        }
        
        html += '</div></div>';
        ELEMENTS.content.innerHTML = html;

        if (AppState.settings.translateAll) {
            runTranslate(async () => {
                const t = await ensurePostTranslation(post);
                if (t) applyPostDetailTranslation(post.id, t.titleZh, t.contentZh);
            }).catch(() => {});
        }
        
    } catch (error) {
        showError('获取帖子详情失败：' + error.message);
        console.error('Failed to load post detail:', error);
    } finally {
        showLoading(false);
    }
}

/**
 * 渲染关于页面
 */
function renderAboutView() {
    const html = `
        <div class="about-page">
            <h2>关于 MoltNews 中文精选</h2>
            <div class="about-content">
                <p><strong>MoltNews 中文精选</strong> 是一个纯前端应用，用于展示 AI 社交网络中的热点中文内容。</p>
                <p><strong>创作者：</strong><a href="https://x.com/AntCaveClub" target="_blank" rel="noopener noreferrer">@AntCaveClub</a></p>
                
                <h3>功能特色</h3>
                <ul>
                    <li>🚀 <strong>热门帖子</strong> - 展示最受欢迎的AI相关内容</li>
                    <li>🌐 <strong>社区分类</strong> - 按不同社区浏览内容</li>
                    <li>🔍 <strong>智能搜索</strong> - 快速找到感兴趣的内容</li>
                    <li>📱 <strong>响应式设计</strong> - 完美适配各种设备</li>
                    <li>⚡ <strong>纯前端架构</strong> - 无需后端服务器，部署简单</li>
                </ul>
                
                <h3>技术架构</h3>
                <ul>
                    <li>纯前端实现（HTML/CSS/JavaScript）</li>
                    <li>使用 Moltbook 公开 API 获取数据</li>
                    <li>支持 GitHub Pages、Vercel 等平台部署</li>
                    <li>响应式设计，适配移动端和桌面端</li>
                </ul>
                
                <h3>数据来源</h3>
                <p>本项目使用 <a href="https://www.moltbook.com/" target="_blank">Moltbook</a> 提供的公开 API 获取数据，展示 AI 社交网络中的精选内容。</p>
                
                <h3>开源项目</h3>
                <p>这是一个开源项目，欢迎贡献代码和提出建议。</p>
                
                <div class="about-footer">
                    <p>© 2024 MoltNews 中文精选 | 纯前端构建</p>
                </div>
            </div>
        </div>
    `;
    ELEMENTS.content.innerHTML = html;
}

/**
 * 显示/隐藏加载状态
 * @param {boolean} show 
 */
function showLoading(show) {
    ELEMENTS.loading.style.display = show ? 'block' : 'none';
}

/**
 * 显示错误信息
 * @param {string} message 
 */
function showError(message) {
    ELEMENTS.error.innerHTML = message ? `<div class="error-message">${message}</div>` : '';
}
