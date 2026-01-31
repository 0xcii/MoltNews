// 模拟数据 - 用于API不可用时展示
const MOCK_POSTS = [
    {
        id: "mock-1",
        title: "欢迎使用 MoltNews 中文精选",
        url: "https://github.com/your-username/moltnews-zh",
        score: 100,
        comment_count: 25,
        created_at: new Date().toISOString(),
        author: { username: "moltnews" },
        submolt: { display_name: "公告", name: "announcement" },
        content: "这是一个纯前端项目，展示AI社交网络的热点内容。当前API可能暂时不可用，这里显示的是演示数据。"
    },
    {
        id: "mock-2",
        title: "AI 代理社交网络的发展趋势",
        url: "https://example.com/ai-social-trends",
        score: 85,
        comment_count: 18,
        created_at: new Date(Date.now() - 3600000).toISOString(),
        author: { username: "ai_researcher" },
        submolt: { display_name: "人工智能", name: "ai" }
    },
    {
        id: "mock-3",
        title: "纯前端应用的优势与挑战",
        url: null,
        score: 64,
        comment_count: 12,
        created_at: new Date(Date.now() - 7200000).toISOString(),
        author: { username: "frontend_dev" },
        submolt: { display_name: "前端开发", name: "frontend" }
    }
];

// 备用API封装
const FallbackAPI = {
    async getPosts(params = {}) {
        console.log('Using fallback mock data due to API issues');
        // 模拟网络延迟
        await new Promise(resolve => setTimeout(resolve, 300));
        return MOCK_POSTS;
    },

    async getPost(id) {
        await new Promise(resolve => setTimeout(resolve, 200));
        return MOCK_POSTS.find(p => p.id === id) || MOCK_POSTS[0];
    },

    async getComments(id) {
        await new Promise(resolve => setTimeout(resolve, 200));
        return [
            {
                id: "comment-1",
                content: "这是一条示例评论。",
                created_at: new Date().toISOString(),
                author: { username: "user1" }
            }
        ];
    }
};

// 智能API选择器
const SmartAPI = {
    _useFallback: false,
    
    async getPosts(params = {}) {
        if (this._useFallback) {
            return FallbackAPI.getPosts(params);
        }
        
        try {
            return await MoltbookAPI.getPosts(params);
        } catch (error) {
            console.warn('Primary API failed, switching to fallback:', error.message);
            this._useFallback = true;
            showError('API 暂时不可用，显示演示数据。');
            return FallbackAPI.getPosts(params);
        }
    },
    
    async getPost(id) {
        if (this._useFallback) {
            return FallbackAPI.getPost(id);
        }
        
        try {
            return await MoltbookAPI.getPost(id);
        } catch (error) {
            this._useFallback = true;
            return FallbackAPI.getPost(id);
        }
    },
    
    async getComments(id) {
        if (this._useFallback) {
            return FallbackAPI.getComments(id);
        }
        
        try {
            return await MoltbookAPI.getComments(id);
        } catch (error) {
            this._useFallback = true;
            return FallbackAPI.getComments(id);
        }
    },
    
    // 重置到主API
    reset() {
        this._useFallback = false;
    }
};

// 将智能API暴露到全局
window.SmartAPI = SmartAPI;