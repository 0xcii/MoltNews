/**
 * MoltNews 主应用逻辑 - 强制使用真实数据版本
 * 移除备用数据系统，确保只使用真实API数据
 */

const AppState = {
    currentView: 'hot',
    posts: [],
    submolts: new Set(), // Store discovered submolts
    cache: {}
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
                            `<a href="${post.url}" target="_blank">${Helpers.escapeHtml(post.title)}</a>` :
                            `<a href="#post/${post.id}" onclick="loadPost('${post.id}'); return false;">${Helpers.escapeHtml(post.title)}</a>`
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
                    </div>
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
        
        const timeAgo = Helpers.timeAgo(post.created_at);
        const domain = post.url ? Helpers.extractHostname(post.url) : '';
        
        let html = `
            <div class="post-detail">
                <div class="post-header">
                    <h1>${Helpers.escapeHtml(post.title)}</h1>
                    <div class="post-meta">
                        ${post.score} 分 | 
                        发布于 ${timeAgo} | 
                        作者: ${post.author?.username || '未知'} | 
                        ${post.submolt ? 
                            `<a href="#submolt/${post.submolt.name}" onclick="loadSubmolt('${post.submolt.name}'); return false;">${post.submolt.display_name || post.submolt.name}</a>` :
                            '未知社区'
                        }
                    </div>
                    ${post.url ? `<div class="post-link"><a href="${post.url}" target="_blank">查看原文</a> (${domain})</div>` : ''}
                    ${post.content ? `<div class="post-content">${Helpers.escapeHtml(post.content)}</div>` : ''}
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
                            ${comment.author?.username || '未知用户'} • ${commentTimeAgo}
                        </div>
                        <div class="comment-content">${Helpers.escapeHtml(comment.content)}</div>
                    </div>
                `;
            });
            html += '</div>';
        }
        
        html += '</div></div>';
        ELEMENTS.content.innerHTML = html;
        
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