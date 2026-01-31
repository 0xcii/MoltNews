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
