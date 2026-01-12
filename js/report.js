/**
 * 年终报告生成器
 * 生成互动式年终总结报告
 */

class ReportGenerator {
    constructor() {
        this.stats = null;
        this.currentWallMode = 'scatter';  // 与HTML中第一个active按钮一致
        this.initWallTabListeners();
        this.initRandomQuote();
    }

    // 随机语录
    initRandomQuote() {
        const quotes = [
            'combo最多的是那个转折点吗',
            '划过的每一刀都是时间的刻度',
            '有些瞬间值得被反复拆开回味',
            '你的记忆在这个年份闪光',
            '每一帧都是独一无二的瞬间',
            '用切割记住每一次心动',
            '时间被切成碎片散落成诗'
        ];
        const quoteEl = document.getElementById('photo-wall-quote');
        if (quoteEl) {
            quoteEl.textContent = quotes[Math.floor(Math.random() * quotes.length)];
        }
    }

    // 初始化标签切换事件
    initWallTabListeners() {
        const tabs = document.querySelectorAll('.wall-tab');
        tabs.forEach(tab => {
            tab.addEventListener('click', () => {
                const mode = tab.dataset.mode;
                if (mode === this.currentWallMode) return;

                // 更新标签状态
                tabs.forEach(t => t.classList.remove('active'));
                tab.classList.add('active');

                // 切换模式并重新渲染
                this.currentWallMode = mode;
                if (this.stats) {
                    this.showPhotoWall();
                }
            });
        });
    }

    generate(stats) {
        this.stats = stats;
        this.showStats();
        this.showPhotoWall();
        this.drawChart();
        this.generateWish();
    }

    showStats() {
        document.getElementById('total-photos').textContent = this.stats.totalPhotos;
        document.getElementById('total-cuts').textContent = this.stats.totalCuts;
        document.getElementById('max-combo').textContent = this.stats.maxCombo + 'x';
        document.getElementById('accuracy').textContent = this.stats.accuracy + '%';

        // 添加图标（通过data-icon属性）
        const photoCard = document.getElementById('total-photos').parentElement;
        const cutCard = document.getElementById('total-cuts').parentElement;
        const comboCard = document.getElementById('max-combo').parentElement;
        const accuracyCard = document.getElementById('accuracy').parentElement;

        photoCard.setAttribute('data-icon', '📸');
        cutCard.setAttribute('data-icon', '🔪');
        comboCard.setAttribute('data-icon', '🔥');
        accuracyCard.setAttribute('data-icon', '🎯');

        // 显示通关时间（全照片模式）
        const playTimeCard = document.getElementById('play-time-card');
        if (this.stats.requireAllPhotos && this.stats.playTime > 0) {
            playTimeCard.style.display = 'block';
            const minutes = Math.floor(this.stats.playTime / 60);
            const seconds = this.stats.playTime % 60;
            document.getElementById('play-time').textContent =
                `${minutes}:${seconds.toString().padStart(2, '0')}`;
            playTimeCard.setAttribute('data-icon', '⏱️');
        }

        // 添加数字跳动动画
        this.animateNumbers();
    }

    animateNumbers() {
        const numbers = document.querySelectorAll('.stat-number');
        numbers.forEach(el => {
            const finalValue = el.textContent;
            const isPercent = finalValue.includes('%');
            const numericValue = parseInt(finalValue.replace(/[^0-9]/g, ''));

            // 如果目标值是 0，直接显示，跳过动画
            if (numericValue === 0) {
                return;
            }

            let current = 0;
            const increment = Math.max(1, Math.ceil(numericValue / 30));
            const timer = setInterval(() => {
                current += increment;
                if (current >= numericValue) {
                    current = numericValue;
                    clearInterval(timer);
                }
                el.textContent = current + (isPercent ? '%' : '');
            }, 30);
        });
    }

    showPhotoGrid() {
        const grid = document.getElementById('photo-grid');
        grid.innerHTML = '';

        this.stats.photoData.forEach((photo, index) => {
            const img = document.createElement('img');
            img.src = photo.src;
            img.alt = photo.title;
            img.style.animationDelay = `${index * 0.1}s`;
            grid.appendChild(img);
        });
    }

    showPhotoWall() {
        const wall = document.getElementById('photo-wall');
        wall.innerHTML = '';
        wall.className = 'photo-wall';

        // 根据模式渲染
        switch(this.currentWallMode) {
            case 'wordcloud':  // 随机（简单flex分布）
                this.renderWordCloud(wall);
                break;
            case 'polaroid':   // 拍立得
                this.renderPolaroid(wall);
                break;
            case 'scatter':    // 散落（随机位置）
                this.renderScatter(wall);
                break;
        }

        // 添加关键帧动画
        if (!document.getElementById('wall-animation-style')) {
            const style = document.createElement('style');
            style.id = 'wall-animation-style';
            style.textContent = `
                @keyframes wallFadeIn {
                    from {
                        opacity: 0;
                        transform: scale(0.8) rotate(5deg);
                    }
                    to {
                        opacity: 1;
                    }
                }
                @keyframes polaroidDrop {
                    from {
                        opacity: 0;
                        transform: scale(0.9) translateY(-20px);
                    }
                    to {
                        opacity: 1;
                        transform: scale(1) translateY(0);
                    }
                }
                @keyframes scatterPop {
                    from {
                        opacity: 0;
                        transform: scale(0.5) translateY(30px);
                    }
                    60% {
                        transform: scale(1.1) translateY(-10px);
                    }
                    to {
                        opacity: 1;
                        transform: scale(1) translateY(0);
                    }
                }
            `;
            document.head.appendChild(style);
        }

        // 添加上升粒子动画
        this.createParticles();
    }

    // 创建上升粒子 - 统一为星星
    createParticles() {
        const wallSection = document.querySelector('.photo-wall-card');
        if (!wallSection || wallSection.querySelector('.particles-container')) return;

        const container = document.createElement('div');
        container.className = 'particles-container';
        container.style.cssText = 'position: absolute; top: 0; left: 0; right: 0; bottom: 0; pointer-events: none; overflow: hidden;';
        wallSection.insertBefore(container, wallSection.firstChild);

        // 创建星星粒子
        const particleCount = 25;
        for (let i = 0; i < particleCount; i++) {
            const particle = document.createElement('div');
            particle.className = 'particle';
            particle.style.cssText = 'position: absolute; top: 0;';

            // 随机属性
            const delay = Math.random() * 8;
            const duration = 6 + Math.random() * 4;
            const left = 5 + Math.random() * 90;
            const size = 4 + Math.random() * 6;

            particle.style.left = `${left}%`;
            particle.style.width = `${size}px`;
            particle.style.height = `${size}px`;
            particle.style.animationDelay = `${delay}s`;
            particle.style.animationDuration = `${duration}s`;
            particle.style.opacity = 0.2 + Math.random() * 0.6;

            container.appendChild(particle);
        }
    }

    // 词云模式
    renderWordCloud(wall) {
        wall.classList.add('wordcloud');
        const sortedPhotos = [...this.stats.photoData].sort((a, b) => b.cutTimes - a.cutTimes);
        const maxCuts = Math.max(...sortedPhotos.map(p => p.cutTimes), 1);
        const wallWidth = wall.clientWidth || 700;
        const wallHeight = 400;
        const usedAreas = [];

        function overlaps(x, y, w, h) {
            const padding = 10;
            for (const area of usedAreas) {
                if (x < area.x + area.w + padding &&
                    x + w + padding > area.x &&
                    y < area.y + area.h + padding &&
                    y + h + padding > area.y) {
                    return true;
                }
            }
            return false;
        }

        let minX = wallWidth, maxX = 0;
        const photoElements = [];

        sortedPhotos.forEach((photo, index) => {
            const img = document.createElement('img');
            img.src = photo.src;
            img.alt = photo.title;
            const location = photo.location || '未知地点';
            const month = photo.month ? `${photo.month}月` : '';
            img.title = `${photo.title}\n切了 ${photo.cutTimes} 次${month ? ' | ' + month : ''}${location !== '未知地点' ? ' | ' + location : ''}`;

            const sizeRatio = photo.cutTimes / maxCuts;
            const baseSize = 50;
            const size = baseSize + sizeRatio * 100;

            let x, y, rotation;
            let attempts = 0;
            const maxAttempts = 100;

            do {
                x = Math.random() * (wallWidth - size);
                y = Math.random() * (wallHeight - size);
                rotation = (Math.random() - 0.5) * 30;
                attempts++;
            } while (overlaps(x, y, size, size) && attempts < maxAttempts);

            if (attempts >= maxAttempts) {
                const cols = Math.ceil(Math.sqrt(sortedPhotos.length));
                const col = index % cols;
                const row = Math.floor(index / cols);
                x = col * (wallWidth / cols) + Math.random() * 20;
                y = row * (wallHeight / Math.ceil(sortedPhotos.length / cols)) + Math.random() * 20;
                rotation = (Math.random() - 0.5) * 20;
            }

            photoElements.push({ img, x, y, size, rotation, index, photo });
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x + size);
        });

        // 计算居中偏移
        const contentWidth = maxX - minX;
        const offsetX = (wallWidth - contentWidth) / 2 - minX;

        photoElements.forEach(({ img, x, y, size, rotation, index, photo }) => {
            img.style.width = `${size}px`;
            img.style.height = `${size}px`;
            img.style.left = `${x + offsetX}px`;
            img.style.top = `${y}px`;
            img.style.transform = `rotate(${rotation}deg)`;
            img.style.zIndex = Math.round(photo.cutTimes);

            usedAreas.push({ x: x + offsetX, y, w: size, h: size });

            const delay = Math.min(index * 0.1, 2);
            img.style.animation = `wallFadeIn 0.6s ease ${delay}s both`;
            img.style.opacity = '0';

            wall.appendChild(img);
        });
    }

    // 拍立得模式
    renderPolaroid(wall) {
        wall.classList.add('polaroid');

        this.stats.photoData.forEach((photo, index) => {
            const img = document.createElement('img');
            img.src = photo.src;
            img.alt = photo.title;
            const location = photo.location || '未知地点';
            const month = photo.month ? `${photo.month}月` : '';
            img.title = `${photo.title}\n切了 ${photo.cutTimes} 次${month ? ' | ' + month : ''}${location !== '未知地点' ? ' | ' + location : ''}`;

            const delay = index * 0.08;
            img.style.animation = `polaroidDrop 0.5s ease ${delay}s both`;
            img.style.opacity = '0';

            wall.appendChild(img);
        });
    }

    // 散落模式 - 梦幻散落风
    renderScatter(wall) {
        wall.classList.add('scatter');
        const wallWidth = wall.clientWidth || 800;
        const wallHeight = wall.clientHeight || 450;
        const photos = this.stats.photoData;

        let minX = wallWidth, maxX = 0;
        const photoElements = [];

        photos.forEach((photo, index) => {
            const img = document.createElement('img');
            img.src = photo.src;
            img.alt = photo.title;
            const location = photo.location || '未知地点';
            const month = photo.month ? `${photo.month}月` : '';
            img.title = `${photo.title}\n切了 ${photo.cutTimes} 次${month ? ' | ' + month : ''}${location !== '未知地点' ? ' | ' + location : ''}`;

            // 随机位置和旋转
            const size = 120 + Math.random() * 40;
            const x = Math.random() * (wallWidth - size - 40) + 20;
            const y = Math.random() * (wallHeight - size - 40) + 20;
            const rotation = (Math.random() - 0.5) * 25;

            photoElements.push({ img, x, y, size, rotation, index, photo });
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x + size);
        });

        // 计算居中偏移
        const contentWidth = maxX - minX;
        const offsetX = (wallWidth - contentWidth) / 2 - minX;

        photoElements.forEach(({ img, x, y, size, rotation, index, photo }) => {
            img.style.width = `${size}px`;
            img.style.height = `${size}px`;
            img.style.left = `${x + offsetX}px`;
            img.style.top = `${y}px`;
            img.style.transform = `rotate(${rotation}deg)`;

            // 按切割次数决定z-index，多的在上面
            img.style.zIndex = Math.floor(photo.cutTimes * 10 + Math.random() * 5);

            // 延迟动画
            const delay = 0.1 + index * 0.08;
            img.style.animation = `scatterPop 0.6s ease ${delay}s both`;
            img.style.opacity = '0';

            wall.appendChild(img);
        });
    }

    // 层叠模式 - 层叠相框风
    renderFrames(wall) {
        wall.classList.add('frames');

        this.stats.photoData.forEach((photo, index) => {
            const img = document.createElement('img');
            img.src = photo.src;
            img.alt = photo.title;
            img.title = `${photo.title} (${photo.cutTimes}次)`;

            // 延迟动画，瀑布流效果
            const delay = index * 0.1;
            img.style.animation = `frameReveal 0.5s ease ${delay}s both`;
            img.style.opacity = '0';

            wall.appendChild(img);
        });
    }

    drawChart() {
        const canvas = document.getElementById('cut-chart');
        const ctx = canvas.getContext('2d');

        // 设置画布大小
        canvas.width = 600;
        canvas.height = 220;

        // 按月份聚合数据
        const monthlyData = new Array(12).fill(0);
        const monthlyPhotos = new Array(12).fill(0);
        const monthNames = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];

        this.stats.photoData.forEach(photo => {
            const month = photo.month - 1; // month是1-12，数组是0-11
            if (month >= 0 && month < 12) {
                monthlyData[month] += photo.cutTimes;
                monthlyPhotos[month]++;
            }
        });

        const maxValue = Math.max(...monthlyData, 1);
        const hasDataMonths = monthlyData.filter(v => v > 0).length;

        const padding = 45;
        const chartWidth = canvas.width - padding * 2;
        const chartHeight = canvas.height - padding * 2;

        // 清除画布
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // 绘制背景
        ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.fillRect(padding, padding, chartWidth, chartHeight);

        // 绘制网格线
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1;

        for (let i = 0; i <= 4; i++) {
            const y = padding + (chartHeight / 4) * i;
            ctx.beginPath();
            ctx.moveTo(padding, y);
            ctx.lineTo(canvas.width - padding, y);
            ctx.stroke();
        }

        // 马卡龙配色 - 12个月份
        const colors = [
            '#f8c4d8', '#fcd0e0', '#b6e0f5', '#c8ecfa',
            '#d0f0c0', '#dcf5d8', '#ffe8a3', '#fff3c8',
            '#e1d5f0', '#ede5f6', '#ffd9bf', '#ffebdf'
        ];

        const barWidth = Math.max(chartWidth / 12 - 12, 18);

        monthlyData.forEach((value, index) => {
            const x = padding + (chartWidth / 12) * index + 6;
            const barHeight = Math.max((value / maxValue) * chartHeight, 8);
            const y = canvas.height - padding - barHeight;

            // 绘制渐变柱状图
            const gradient = ctx.createLinearGradient(x, y, x, canvas.height - padding);
            const color = colors[index];
            gradient.addColorStop(0, color);
            gradient.addColorStop(1, color + '60');

            ctx.fillStyle = gradient;
            ctx.beginPath();
            ctx.roundRect(x, y, barWidth, barHeight, 4);
            ctx.fill();

            // 绘制发光边框
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(x, y, barWidth, barHeight, 4);
            ctx.stroke();

            // 绘制数值
            if (value > 0) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
                ctx.font = 'bold 12px -apple-system, BlinkMacSystemFont, sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(value.toString(), x + barWidth / 2, y - 6);

                // 显示照片数量
                if (monthlyPhotos[index] > 0) {
                    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
                    ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif';
                    ctx.fillText(`(${monthlyPhotos[index]}张)`, x + barWidth / 2, y + barHeight + 14);
                }
            }
        });

        // 绘制X轴标签（月份）
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.font = '11px -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';

        for (let i = 0; i < 12; i++) {
            const x = padding + (chartWidth / 12) * i + barWidth / 2 + 6;
            ctx.fillText(monthNames[i], x, canvas.height - 10);
        }
    }

    generateWish() {
        const wishes = [
            '2026年，愿你切出更多精彩！',
            '新的一年，继续闪闪发光！',
            '你的年度故事还在继续！',
            '每一次切割都是成长的印记！',
            '2026，创造更多不可能！',
            '愿你的努力都被看见！',
            '新的一年，更加耀眼！',
            '继续切出属于你的精彩！'
        ];

        const wishEl = document.getElementById('year-wish');
        const randomWish = wishes[Math.floor(Math.random() * wishes.length)];

        wishEl.textContent = randomWish;
    }

    // 导出报告为图片
    async exportAsImage() {
        const container = document.querySelector('.report-container');

        // 隐藏不需要的元素
        const actions = document.querySelector('.report-actions');
        const wallTabs = document.querySelector('.wall-tabs');
        const originalActionsDisplay = actions ? actions.style.display : '';
        const originalTabsDisplay = wallTabs ? wallTabs.style.display : '';

        if (actions) actions.style.display = 'none';
        if (wallTabs) wallTabs.style.display = 'none';

        try {
            // 等待渲染
            await new Promise(resolve => setTimeout(resolve, 500));

            // 使用 html-to-image
            const dataUrl = await htmlToImage.toPng(container, {
                backgroundColor: '#0A0A0A',
                pixelRatio: 2,
                style: {
                    transform: 'none'
                },
                filter: (node) => {
                    // 过滤掉不需要的元素
                    if (node.classList && node.classList.contains('report-actions')) {
                        return false;
                    }
                    if (node.classList && node.classList.contains('wall-tabs')) {
                        return false;
                    }
                    return true;
                }
            });

            // 恢复显示
            if (wallTabs) wallTabs.style.display = originalTabsDisplay;
            if (actions) actions.style.display = originalActionsDisplay;

            const link = document.createElement('a');
            link.download = `2025年度总结-${Date.now()}.png`;
            link.href = dataUrl;
            link.click();
        } catch (err) {
            console.error('导出失败:', err);
            if (wallTabs) wallTabs.style.display = originalTabsDisplay;
            if (actions) actions.style.display = originalActionsDisplay;

            alert('自动导出失败。请使用浏览器自带截图：\n\nWindows: Win + Shift + S\nMac: Cmd + Shift + 4');
        }
    }

    // 分享到社交媒体
    shareToSocial(platform) {
        const text = `我的2025年度总结：切了${this.stats.totalCuts}次，最高连击${this.stats.maxCombo}x，准确率${this.stats.accuracy}%！`;
        const url = window.location.href;

        let shareUrl = '';

        switch (platform) {
            case 'twitter':
                shareUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
                break;
            case 'facebook':
                shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
                break;
            case 'weibo':
                shareUrl = `http://service.weibo.com/share/share.php?url=${encodeURIComponent(url)}&title=${encodeURIComponent(text)}`;
                break;
        }

        if (shareUrl) {
            window.open(shareUrl, '_blank');
        }
    }
}