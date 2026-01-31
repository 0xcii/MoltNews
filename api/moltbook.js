/**
 * Moltbook API 封装
 * Base URL: https://www.moltbook.com/api/v1
 */

const API_BASE_URL = 'https://www.moltbook.com/api/v1';

function normalizeAuthor(author) {
    if (!author || typeof author !== 'object') return author;
    if (!author.username && author.name) author.username = author.name;
    return author;
}

function computeScore(item) {
    if (!item || typeof item !== 'object') return 0;
    if (typeof item.score === 'number') return item.score;
    const up = typeof item.upvotes === 'number' ? item.upvotes : 0;
    const down = typeof item.downvotes === 'number' ? item.downvotes : 0;
    if (up || down) return up - down;
    return 0;
}

function normalizeComment(comment) {
    if (!comment || typeof comment !== 'object') return comment;
    comment.author = normalizeAuthor(comment.author);
    if (typeof comment.score !== 'number') comment.score = computeScore(comment);
    if (Array.isArray(comment.replies)) {
        comment.replies = comment.replies.map(normalizeComment);
    }
    return comment;
}

function normalizePost(post) {
    if (!post || typeof post !== 'object') return post;
    post.author = normalizeAuthor(post.author);
    if (typeof post.score !== 'number') post.score = computeScore(post);
    return post;
}

function extractPostsArray(payload) {
    if (Array.isArray(payload)) return payload;
    if (payload && typeof payload === 'object') {
        if (Array.isArray(payload.posts)) return payload.posts;
        if (Array.isArray(payload.data)) return payload.data;
        if (payload.result && Array.isArray(payload.result.posts)) return payload.result.posts;
    }
    return [];
}

const MoltbookAPI = {
    /**
     * 获取帖子列表
     * @param {Object} params - 查询参数
     * @param {string} params.sort - 排序方式 (hot, new, top)
     * @param {string} params.submolt - 社区名称 (可选)
     * @param {number} params.limit - 数量限制
     * @returns {Promise<Array>}
     */
    async getPosts({ sort = 'hot', submolt = null, limit = 30 } = {}) {
        try {
            const params = new URLSearchParams({
                sort,
                limit
            });
            
            if (submolt) {
                params.append('submolt', submolt);
            }

            const response = await fetch(`${API_BASE_URL}/posts?${params.toString()}`, {
                headers: {
                    Accept: 'application/json'
                }
            });
            console.log('API Response Status:', response.status);
            console.log('API Response Headers:', response.headers);
            
            if (!response.ok) {
                throw new Error(`API Error: ${response.status} - ${response.statusText}`);
            }
            
            const data = await response.json();
            console.log('API Response Data:', data);
            const posts = extractPostsArray(data).map(normalizePost);
            return posts;
        } catch (error) {
            console.error('Failed to fetch posts:', error);
            throw error;
        }
    },

    /**
     * 获取帖子详情
     * @param {string} id - 帖子ID
     * @returns {Promise<Object>}
     */
    async getPost(id) {
        try {
            const response = await fetch(`${API_BASE_URL}/posts/${id}`, {
                headers: {
                    Accept: 'application/json'
                }
            });
            if (!response.ok) {
                throw new Error(`API Error: ${response.status}`);
            }
            const data = await response.json();
            const post = data && typeof data === 'object' && data.post ? data.post : data;
            return normalizePost(post);
        } catch (error) {
            console.error(`Failed to fetch post ${id}:`, error);
            throw error;
        }
    },

    /**
     * 获取帖子评论
     * @param {string} id - 帖子ID
     * @returns {Promise<Array>}
     */
    async getComments(id) {
        try {
            const response = await fetch(`${API_BASE_URL}/posts/${id}`, {
                headers: {
                    Accept: 'application/json'
                }
            });
            if (!response.ok) {
                throw new Error(`API Error: ${response.status}`);
            }
            const data = await response.json();
            const comments = (data && typeof data === 'object' && Array.isArray(data.comments)) ? data.comments : [];
            return comments.map(normalizeComment);
        } catch (error) {
            console.error(`Failed to fetch comments for ${id}:`, error);
            throw error;
        }
    },

    /**
     * 搜索帖子 (如果API支持搜索，假设有一个 search 端点或者通过 posts 过滤)
     * 根据用户描述 "GET /api/v1/posts?sort=hot&limit=50"，并没有明确提到 search 端点。
     * 暂时假设搜索可能是客户端过滤或者后续补充。
     * 如果有 search query 参数，可以添加。
     */
    search(posts, query) {
        const q = String(query || '').trim().toLowerCase();
        if (!q) return [];
        if (!Array.isArray(posts)) return [];
        return posts.filter(p => {
            const title = String(p?.title || '').toLowerCase();
            const content = String(p?.content || '').toLowerCase();
            return title.includes(q) || content.includes(q);
        });
    }
};

// 导出到全局 window 对象，因为是纯前端无模块打包
window.MoltbookAPI = MoltbookAPI;
