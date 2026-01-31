/**
 * 工具函数集合
 */

const Helpers = {
    /**
     * 格式化时间为 "多久前"
     * @param {string|number} date - 日期字符串或时间戳
     * @returns {string}
     */
    timeAgo(date) {
        const seconds = Math.floor((new Date() - new Date(date)) / 1000);
        
        let interval = seconds / 31536000;
        if (interval > 1) return Math.floor(interval) + " 年前";
        
        interval = seconds / 2592000;
        if (interval > 1) return Math.floor(interval) + " 个月前";
        
        interval = seconds / 86400;
        if (interval > 1) return Math.floor(interval) + " 天前";
        
        interval = seconds / 3600;
        if (interval > 1) return Math.floor(interval) + " 小时前";
        
        interval = seconds / 60;
        if (interval > 1) return Math.floor(interval) + " 分钟前";
        
        return Math.floor(seconds) + " 秒前";
    },

    /**
     * 从URL提取域名
     * @param {string} url 
     * @returns {string}
     */
    extractHostname(url) {
        try {
            const hostname = new URL(url).hostname;
            return hostname.replace('www.', '');
        } catch (e) {
            return '';
        }
    },

    /**
     * HTML转义，防止XSS
     * @param {string} str 
     * @returns {string}
     */
    escapeHTML(str) {
        if (!str) return '';
        return str
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    },
    
    escapeHtml(str) {
        return Helpers.escapeHTML(str);
    },

    googleTranslateUrl(url, targetLang = 'zh-CN', sourceLang = 'auto') {
        if (!url) return '';
        const u = encodeURIComponent(url);
        const sl = encodeURIComponent(sourceLang);
        const tl = encodeURIComponent(targetLang);
        return `https://translate.google.com/translate?sl=${sl}&tl=${tl}&u=${u}`;
    },

    googleTranslateText(text, targetLang = 'zh-CN', sourceLang = 'auto') {
        const t = String(text || '').trim();
        if (!t) return '';
        const sl = encodeURIComponent(sourceLang);
        const tl = encodeURIComponent(targetLang);
        const encoded = encodeURIComponent(t);
        return `https://translate.google.com/?sl=${sl}&tl=${tl}&text=${encoded}&op=translate`;
    },

    getTranslateEndpoint() {
        const saved = (typeof localStorage !== 'undefined')
            ? localStorage.getItem('moltnews_translate_endpoint')
            : null;
        return saved || 'https://api.mymemory.translated.net/get';
    },

    setTranslateEndpoint(url) {
        const u = String(url || '').trim();
        if (!u) return;
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('moltnews_translate_endpoint', u);
        }
    },

    isProbablyChinese(text) {
        const t = String(text || '');
        const cjk = t.match(/[\u4E00-\u9FFF]/g) || [];
        const letters = t.match(/[A-Za-z]/g) || [];
        return cjk.length >= Math.max(6, letters.length);
    },

    async translateTextToZh(text, { source = 'en', target = 'zh-CN' } = {}) {
        const input = String(text || '').trim();
        if (!input) return '';
        if (Helpers.isProbablyChinese(input)) return input;

        const endpoint = Helpers.getTranslateEndpoint();

        if (/mymemory\.translated\.net\/get/i.test(endpoint)) {
            const url = new URL(endpoint);
            url.searchParams.set('q', input);
            url.searchParams.set('langpair', `${source}|${target}`);

            const response = await fetch(url.toString(), {
                headers: { Accept: 'application/json' }
            });
            if (!response.ok) {
                const raw = await response.text().catch(() => '');
                throw new Error(`翻译服务错误：${response.status} ${response.statusText}${raw ? ` - ${raw}` : ''}`);
            }

            const data = await response.json();
            const translatedText = data?.responseData?.translatedText;
            if (typeof translatedText !== 'string') {
                throw new Error('翻译服务返回格式不正确');
            }
            return translatedText;
        }

        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json'
            },
            body: JSON.stringify({
                q: input,
                source,
                target,
                format: 'text'
            })
        });

        if (!response.ok) {
            const raw = await response.text().catch(() => '');
            throw new Error(`翻译服务错误：${response.status} ${response.statusText}${raw ? ` - ${raw}` : ''}`);
        }

        const data = await response.json();
        const translatedText = data?.translatedText;
        if (typeof translatedText !== 'string') {
            throw new Error('翻译服务返回格式不正确');
        }
        return translatedText;
    },

    /**
     * 获取URL参数
     * @param {string} name 
     * @returns {string|null}
     */
    getUrlParam(name) {
        const urlParams = new URLSearchParams(window.location.search);
        return urlParams.get(name);
    }
};

window.Helpers = Helpers;
