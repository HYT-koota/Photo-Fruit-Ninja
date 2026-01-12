/**
 * 游戏主逻辑
 * 管理游戏流程、状态和数据
 */

class Game {
    constructor() {
        this.photos = [];
        this.photoData = [];
        this.currentPhotoIndex = 0;
        this.cutCount = 0;
        this.maxCombo = 0;
        this.combo = 0;
        this.comboTimeout = null;
        this.totalAttempts = 0;
        this.hitCount = 0;  // 切中次数（连击只算1次）
        this.isGameOver = false;
        this.isGameStarted = false;
        this.isMotionMode = false;  // 是否是运动检测模式
        this.requireAllPhotos = false;  // 全照片模式
        this.isWaitingForParticles = false;  // 是否正在等待粒子完成
        this.isPaused = false;  // 暂停状态

        // 连击追踪 - 跟踪当前正在切的水果
        this.currentFruitId = null;
        this.lastHitFruitId = null;  // 上次切中的水果ID（用于连击去重）
        this.comboStartTime = 0;
        this.comboDisplayTimeout = null;

        this.threeScene = null;
        this.tracker = null;
        this.spawnIntervalId = null;  // 水果生成定时器ID

        this.onPhotoCut = null;
        this.onGameComplete = null;
        this.onHandMovePreview = null;  // 准备阶段的手部移动回调
    }

    // 初始化游戏
    async init(canvas, videoElement) {
        console.log('Game.init starting...');

        // 初始化Three.js场景
        console.log('Creating ThreeScene...');
        this.threeScene = new ThreeScene(canvas);
        console.log('ThreeScene created');

        // 初始化手势追踪（优先使用摄像头）
        console.log('Initializing tracker...');
        const trackerSuccess = await this.initTracker(videoElement);
        console.log('Tracker initialized, success:', trackerSuccess);

        // 如果摄像头追踪失败，初始化鼠标/触摸追踪作为备用
        if (!trackerSuccess) {
            this.initMouseTracker(canvas);
        }

        console.log('Game.init complete');
    }

    // 初始化摄像头追踪（优先尝试 MediaPipe）
    async initTracker(videoElement) {
        // 检查是否支持摄像头
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            console.log('不支持摄像头，使用鼠标/触摸');
            return false;
        }

        try {
            // 1. 优先尝试 MediaPipe Hands（精确手势识别）
            console.log('Trying MediaPipe Hands...');
            this.tracker = new MediaPipeHandTracker(videoElement, (data) => this.onHandMove(data));

            const mpInitSuccess = await this.tracker.init();
            console.log('MediaPipe init result:', mpInitSuccess);

            if (mpInitSuccess) {
                const mpCameraSuccess = await this.tracker.startCamera();
                console.log('MediaPipe camera start result:', mpCameraSuccess);
                if (mpCameraSuccess) {
                    console.log('Using MediaPipe Hands - precise finger tracking');
                    return true;
                }
            }

            // 2. MediaPipe 失败，尝试运动检测
            console.log('Falling back to SimpleMotionTracker...');
            this.tracker = new SimpleMotionTracker(videoElement, (data) => this.onHandMove(data));

            const motionInitSuccess = await this.tracker.init();
            console.log('SimpleMotionTracker init result:', motionInitSuccess);

            if (motionInitSuccess) {
                const cameraSuccess = await this.tracker.startCamera();
                console.log('Camera start result:', cameraSuccess);
                if (cameraSuccess) {
                    console.log('Using SimpleMotionTracker - motion detection fallback');
                    return true;
                }
            }

            return false;
        } catch (error) {
            console.log('摄像头不可用，使用鼠标/触摸:', error);
            return false;
        }
    }

    // 初始化鼠标/触摸追踪（备用方式）
    initMouseTracker() {
        const canvas = document.getElementById('game-canvas');
        // 隐藏摄像头相关元素
        const video = document.getElementById('webcam');
        const preview = document.getElementById('webcam-preview');
        if (video) video.style.display = 'none';
        if (preview) preview.style.display = 'none';
        const handCursor = document.getElementById('hand-cursor');
        if (handCursor) handCursor.style.display = 'none';

        this.tracker = new TouchTracker((data) => this.onHandMove(data));
        this.tracker.init();
        console.log('Mouse/touch tracker initialized (fallback mode)');
    }

    // 切换到鼠标模式（当摄像头追踪失败时）
    switchToMouseMode() {
        console.log('switchToMouseMode called');

        // 显示状态提示
        this.showStatusMessage('摄像头识别失败，已切换到鼠标模式');

        // 停止当前的摄像头追踪
        if (this.tracker && this.tracker.stop) {
            this.tracker.stop();
        }

        // 隐藏摄像头相关元素
        const video = document.getElementById('webcam');
        const preview = document.getElementById('webcam-preview');
        const handCursor = document.getElementById('hand-cursor');
        if (video) video.style.display = 'none';
        if (preview) preview.style.display = 'none';
        if (handCursor) handCursor.style.display = 'none';

        // 初始化鼠标追踪
        this.tracker = new TouchTracker((data) => this.onHandMove(data));
        this.tracker.init();
        console.log('Switched to mouse mode');
    }

    // 检测是否应该回退到运动检测
    shouldFallbackToMotion() {
        // 如果 MediaPipe 错误次数过多
        if (this.tracker && this.tracker.errorCount >= 3) {
            return true;
        }
        // 如果长时间没有有效手部数据
        if (this.tracker && this.tracker.lastHandData) {
            const timeSinceLastValid = Date.now() - (this.tracker.lastValidTime || 0);
            if (timeSinceLastValid > 3000) { // 3秒无有效数据就回退
                return true;
            }
        }
        return false;
    }

    // 切换到运动检测模式
    switchToMotionMode() {
        if (this.isMotionMode) return; // 已经是运动检测模式

        console.log('Switching to motion detection...');

        // 停止当前 tracker
        if (this.tracker && this.tracker.stop) {
            this.tracker.stop();
        }

        // 创建运动检测 tracker
        const videoElement = document.getElementById('webcam');
        this.tracker = new SimpleMotionTracker(videoElement, (data) => this.onHandMove(data));
        this.tracker.init().then(() => {
            this.tracker.startCamera();
            this.isMotionMode = true;

            // 更新预览颜色
            const preview = document.getElementById('webcam-preview');
            if (preview) {
                preview.style.borderColor = 'rgba(255, 107, 107, 0.8)';
                preview.style.boxShadow = '0 0 20px rgba(255, 107, 107, 0.5)';
            }

            this.showStatusMessage('已切换到运动检测模式');
        });

        console.log('Switched to motion detection');
    }

    // 显示状态消息
    showStatusMessage(text) {
        let statusEl = document.getElementById('game-status-message');
        if (!statusEl) {
            statusEl = document.createElement('div');
            statusEl.id = 'game-status-message';
            statusEl.style.cssText = `
                position: fixed;
                top: 50%;
                left: 50%;
                transform: translate(-50%, -50%);
                background: rgba(0, 0, 0, 0.8);
                color: #fff;
                padding: 15px 30px;
                border-radius: 10px;
                font-size: 1.2rem;
                z-index: 2000;
                text-align: center;
                border: 2px solid #ff6b6b;
            `;
            document.body.appendChild(statusEl);
        }
        statusEl.textContent = text;
        statusEl.style.display = 'block';

        // 3秒后隐藏
        setTimeout(() => {
            statusEl.style.display = 'none';
        }, 3000);
    }

    // 加载照片
    loadPhotos(files) {
        return new Promise(async (resolve) => {
            this.photos = [];
            this.photoData = [];

            // 辅助函数：File 转 DataURL
            const fileToDataURL = (file) => {
                return new Promise((res, rej) => {
                    const reader = new FileReader();
                    reader.onload = () => res(reader.result);
                    reader.onerror = rej;
                    reader.readAsDataURL(file);
                });
            };

            // 辅助函数：Blob 转 DataURL
            const blobToDataURL = (blob) => {
                return new Promise((res, rej) => {
                    const reader = new FileReader();
                    reader.onload = () => res(reader.result);
                    reader.onerror = rej;
                    reader.readAsDataURL(blob);
                });
            };

            const fileArray = Array.from(files);

            for (let i = 0; i < fileArray.length; i++) {
                const file = fileArray[i];
                const fileName = file.name.toLowerCase();

                try {
                    // 先读取EXIF日期
                    const date = await getPhotoDate(file);

                    // 读取图片为DataURL
                    await new Promise(async (imgResolve, imgReject) => {
                        let dataUrl = null;

                        // 如果是 HEIC/LIVV，需要转换后读取
                        if (fileName.endsWith('.heic') || file.type === 'image/heic' || file.type === 'image/x-heic') {
                            console.log('加载 HEIC 图片，转换中...');
                            try {
                                const jpegBlob = await window.convertHEICtoJPEG(file);
                                dataUrl = await blobToDataURL(jpegBlob);
                            } catch (err) {
                                console.log('HEIC 转换失败，使用原文件:', err);
                                dataUrl = await fileToDataURL(file);
                            }
                        } else if (fileName.endsWith('.livp') || file.type === 'image/x-apple-livephoto') {
                            console.log('加载 LIVP 图片，解压中...');
                            try {
                                const blob = await window.extractLIVPImage(file);
                                dataUrl = await blobToDataURL(blob);
                            } catch (err) {
                                console.log('LIVP 解压失败，使用原文件:', err);
                                dataUrl = await fileToDataURL(file);
                            }
                        } else {
                            dataUrl = await fileToDataURL(file);
                        }

                        const img = new Image();

                        img.onload = () => {
                            // 根据日期生成标题，如果无法确定日期则不显示月份
                            const monthName = date ? this.getMonthName(date.getMonth()) : null;

                            this.photoData.push({
                                id: i,
                                src: dataUrl,
                                date: date,
                                month: date ? date.getMonth() + 1 : null,  // 数字月份 1-12
                                monthName: monthName,
                                title: monthName ? monthName : '精彩时刻',
                                description: monthName ? this.getMonthDescription(date.getMonth()) : '切开了回忆',
                                cutTimes: 0
                            });
                            this.photos.push(img);
                            imgResolve();
                        };

                        img.onerror = imgReject;
                        img.src = dataUrl;
                    });
                } catch (error) {
                    console.error('加载照片失败:', error);
                }
            }

            resolve(this.photoData);
        });
    }

    getMonthName(month) {
        const months = ['一月', '二月', '三月', '四月', '五月', '六月',
                       '七月', '八月', '九月', '十月', '十一月', '十二月'];
        return months[month];
    }

    getMonthDescription(month) {
        const descriptions = [
            '你迈出了新年的第一步',
            '每一天都在变得更好',
            '突破自我，超越极限',
            '所有的努力开始有了回报',
            '你是最闪耀的那颗星',
            '精彩的瞬间值得铭记',
            '梦想正在照进现实',
            '拼搏是最美的风景',
            '收获的季节充满了喜悦',
            '这是属于你的荣耀时刻',
            '最后冲刺，全力以赴',
            '完美收官，期待来年'
        ];
        return descriptions[month];
    }

    generateTitle(index) {
        const titles = [
            '一月：新起点',
            '二月：成长季',
            '三月：突破月',
            '四月：收获时',
            '五月：闪耀日',
            '六月：精彩篇',
            '七月：梦想起航',
            '八月：拼搏季',
            '九月：收获月',
            '十月：荣耀时刻',
            '十一月：冲刺期',
            '十二月：完美收官'
        ];
        return titles[index % titles.length];
    }

    generateDescription(index) {
        const descriptions = [
            '你迈出了新年的第一步',
            '每一天都在变得更好',
            '突破自我，超越极限',
            '所有的努力开始有了回报',
            '你是最闪耀的那颗星',
            '精彩的瞬间值得铭记',
            '梦想正在照进现实',
            '拼搏是最美的风景',
            '收获的季节充满了喜悦',
            '这是属于你的荣耀时刻',
            '最后冲刺，全力以赴',
            '完美收官，期待来年'
        ];
        return descriptions[index % descriptions.length];
    }

    // 开始游戏
    start(requireAllPhotos = false, sortByDate = false) {
        console.log('Game.start called, requireAllPhotos:', requireAllPhotos, 'sortByDate:', sortByDate);
        this.isGameStarted = true;
        this.currentPhotoIndex = 0;
        this.cutCount = 0;
        this.maxCombo = 0;
        this.combo = 0;
        this.totalAttempts = 0;
        this.hitCount = 0;
        this.isGameOver = false;
        this.requireAllPhotos = requireAllPhotos;
        this.popupTimer = null;
        this.canCut = true;  // 允许切割
        this.startTime = Date.now();  // 记录开始时间

        // 如果需要按时间排序，先排序照片数组
        if (sortByDate) {
            this.photoData.sort((a, b) => {
                if (!a.date && !b.date) return 0;
                if (!a.date) return 1;
                if (!b.date) return -1;
                return a.date - b.date;
            });
            console.log('Photos sorted by date:', this.photoData.map(p => p.date));
        }

        // 重置连击追踪
        this.lastHitFruitId = null;
        this.currentFruitId = null;

        // 初始化全局连击数
        window.gameCombo = 0;

        this.updateUI();
        console.log('UI updated, spawning photos...');

        // 逐步生成照片水果和普通水果
        this.spawnPhotos();
    }

    spawnPhotos() {
        console.log('spawnPhotos called, photoData length:', this.photoData.length, 'requireAllPhotos:', this.requireAllPhotos);

        this.spawnIntervalId = setInterval(() => {
            if (this.isGameOver || this.isPaused) {
                return;
            }

            let spawnPhoto = false;

            if (this.requireAllPhotos) {
                // 全照片模式
                if (this.currentPhotoIndex < this.photoData.length) {
                    // 第一轮：按顺序生成
                    spawnPhoto = Math.random() < 0.4;
                } else {
                    // 后续轮次：从未划过的照片中随机选择
                    const unhitPhotos = this.photoData.filter(p => p.cutTimes === 0);
                    if (unhitPhotos.length > 0) {
                        spawnPhoto = Math.random() < 0.4;
                    }
                }
            } else {
                // 普通模式：只生成一次
                spawnPhoto = this.currentPhotoIndex < this.photoData.length && Math.random() < 0.4;
            }

            if (spawnPhoto) {
                let photoData;

                if (this.requireAllPhotos && this.currentPhotoIndex >= this.photoData.length) {
                    // 后续轮次：从从未划过的照片中随机选择一个
                    const unhitPhotos = this.photoData.filter(p => p.cutTimes === 0);
                    if (unhitPhotos.length > 0) {
                        const randomIndex = Math.floor(Math.random() * unhitPhotos.length);
                        photoData = unhitPhotos[randomIndex];
                    }
                } else if (this.currentPhotoIndex < this.photoData.length) {
                    // 按顺序选择
                    photoData = this.photoData[this.currentPhotoIndex];
                    this.currentPhotoIndex++;
                }

                if (photoData) {
                    console.log('Creating photo fruit:', photoData.id);
                    this.createPhotoFruit(photoData);
                }
            } else {
                // 生成普通水果
                this.createNormalFruit();
            }

            this.updateUI();

        }, 1500); // 每1.5秒生成
    }

    // 暂停水果生成
    pauseSpawn() {
        this.isPaused = true;
    }

    // 恢复水果生成
    resumeSpawn() {
        this.isPaused = false;
    }

    // 停止水果生成
    stopSpawn() {
        if (this.spawnIntervalId) {
            clearInterval(this.spawnIntervalId);
            this.spawnIntervalId = null;
        }
    }

    createPhotoFruit(photoData) {
        const img = new Image();
        img.src = photoData.src;

        img.onload = () => {
            // 从屏幕下方飞上来
            const position = new THREE.Vector3(
                (Math.random() - 0.5) * window.innerWidth * 0.6,
                -window.innerHeight / 2 - 100,  // 从屏幕下方开始
                (Math.random() - 0.5) * 150
            );

            const fruit = this.threeScene.createPhotoFruit(img, position, photoData.id);
            fruit.userData.photoData = photoData;
            if (window.soundManager) window.soundManager.playThrowSound();
            console.log('Photo fruit created at:', position.x, position.y);
        };

        // 重置该照片的切割次数（每次新出现都从0开始）
        photoData.cutTimes = 0;
    }

    createNormalFruit() {
        const position = new THREE.Vector3(
            (Math.random() - 0.5) * window.innerWidth * 0.6,
            -window.innerHeight / 2 - 100,  // 从屏幕下方开始
            (Math.random() - 0.5) * 150
        );

        this.threeScene.createRandomFruit(position);
        if (window.soundManager) window.soundManager.playThrowSound();
        console.log('Normal fruit created at:', position.x, position.y);
    }

    // 手部移动处理
    onHandMove(data) {
        if (!data) {
            console.log('onHandMove: no data');
            return;
        }

        // 游戏未开始时（准备阶段），只更新预览光标
        if (!this.isGameStarted) {
            if (this.onHandMovePreview) {
                this.onHandMovePreview(data);
            }
            return;
        }

        if (this.isGameOver) return;

        // 检测是否需要回退到运动检测
        if (data.needsFallback || this.shouldFallbackToMotion()) {
            console.log('Switching to motion detection due to errors');
            this.switchToMotionMode();
            return;
        }

        // 调试日志：每30帧输出一次
        if (Math.random() < 0.02) {
            console.log('Hand data:', {
                x: data.indexTip?.x?.toFixed(0),
                y: data.indexTip?.y?.toFixed(0),
                isCutting: data.isCutting
            });
        }

        // 更新光标位置到ThreeScene
        if (this.threeScene && data.indexTip) {
            this.threeScene.updateCursor(data.indexTip.x, data.indexTip.y);
        }

        // 切割检测 - 始终允许切割
        if (data.isCutting && data.indexTip) {
            this.totalAttempts++;
            // 传递切割轨迹用于线段碰撞检测
            const collisions = this.threeScene.checkCollision(data.indexTip, data.trail || []);

            if (collisions.length > 0) {
                // 处理每个碰撞的水果
                collisions.forEach(collision => {
                    const direction = data.direction ?
                        new THREE.Vector3(data.direction.x, data.direction.y, 0).normalize() :
                        new THREE.Vector3(0, -1, 0);

                    const result = this.threeScene.cutFruit(collision.fruit, direction);

                    if (result) {
                        // 获取水果ID
                        const fruitId = collision.fruit.userData.id;
                        const now = Date.now();

                        // 检查是否是新水果（用于连击去重和命中计数）
                        const isNewFruit = fruitId !== this.lastHitFruitId;

                        // 连击逻辑：连续切同一个水果才算连击
                        if (fruitId === this.currentFruitId) {
                            // 是同一个水果，增加连击
                            this.combo++;

                            // 更新最大连击
                            if (this.combo > this.maxCombo) {
                                this.maxCombo = this.combo;
                            }

                            // 显示连击（应用水果颜色）
                            this.showCombo(collision.color);

                            // 记录切割时间
                            this.comboStartTime = now;
                        } else {
                            // 是不同的水果，重置连击
                            this.currentFruitId = fruitId;
                            this.combo = 1;
                            this.comboStartTime = now;
                            // 首次切割也显示连击
                            if (this.combo >= 2) {
                                this.showCombo(collision.color);
                            }
                        }

                        // 新水果命中：增加命中计数（连击只算1次）
                        if (isNewFruit) {
                            this.hitCount++;
                            this.lastHitFruitId = fruitId;
                        }

                        // 更新全局连击数（用于烟花效果判断）
                        window.gameCombo = this.combo;

                        // 获取水果数据
                        const fruitData = collision.fruit.userData;

                        // 如果是照片水果，更新切割次数
                        if (fruitData.photoData) {
                            const photo = this.photoData.find(p => p.id === fruitData.photoData.id);
                            if (photo) {
                                photo.cutTimes = collision.cutTimes;
                            }
                        }

                        // 触发回调（只在完全切掉时显示弹窗）
                        if (result.isFinalCut && this.onPhotoCut) {
                            this.onPhotoCut(fruitData, collision.cutTimes, this.combo);
                        }

                        // 播放切割音效（每次都播放）
                        if (window.soundManager) {
                            window.soundManager.playCutSoundEnhanced(this.combo);
                        }

                        // 只有完全切掉才增加计数
                        if (result.isFinalCut) {
                            this.cutCount++;
                            // 播放爆炸音效
                            if (window.soundManager) {
                                const isPhoto = fruitData.photoData !== undefined;
                                window.soundManager.playExplosionSound(isPhoto);
                            }
                        }
                        this.updateUI();
                    }
                });
            }

            // 检查连击是否超时（2秒没有切割则重置）
            if (this.combo > 0 && (Date.now() - this.comboStartTime > 2000)) {
                this.combo = 0;
                window.gameCombo = 0;  // 重置全局连击数
                this.hideCombo();
            }

            // 隐藏连击显示的定时器
            if (this.comboDisplayTimeout) {
                clearTimeout(this.comboDisplayTimeout);
            }
            // 1.5秒后隐藏连击显示
            this.comboDisplayTimeout = setTimeout(() => {
                this.hideCombo();
            }, 1500);
        }
    }

    showCombo(color = '#f8c4d8') {
        const comboDisplay = document.getElementById('combo-display');
        const comboCount = document.getElementById('combo-count');
        const comboText = document.getElementById('combo-text');

        if (this.combo >= 2) {
            comboDisplay.classList.add('show');
            comboCount.textContent = this.combo + 'x';

            // 应用水果颜色
            comboCount.style.background = `linear-gradient(135deg, ${color}, ${this.lightenColor(color, 30)})`;
            comboCount.style.webkitBackgroundClip = 'text';
            comboCount.style.webkitTextFillColor = 'transparent';
            comboCount.style.backgroundClip = 'text';
            comboCount.style.filter = `drop-shadow(0 0 20px ${this.addAlpha(color, 0.5)})`;

            comboText.style.color = color;
        }
    }

    // 颜色工具：提亮颜色
    lightenColor(color, percent) {
        const rgb = this.parseColor(color);
        const amt = Math.round(2.55 * percent);
        return `rgb(${Math.min(255, rgb.r + amt)}, ${Math.min(255, rgb.g + amt)}, ${Math.min(255, rgb.b + amt)})`;
    }

    // 颜色工具：添加透明度
    addAlpha(color, alpha) {
        const rgb = this.parseColor(color);
        return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
    }

    // 颜色工具：解析rgb颜色
    parseColor(color) {
        const match = color.match(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/);
        if (match) {
            return { r: parseInt(match[1]), g: parseInt(match[2]), b: parseInt(match[3]) };
        }
        return { r: 248, g: 196, b: 216 };
    }

    hideCombo() {
        const comboDisplay = document.getElementById('combo-display');
        comboDisplay.classList.remove('show');
    }

    updateUI() {
        // 更新切割计数
        const cutCountEl = document.getElementById('cut-count');
        const totalCountEl = document.getElementById('total-count');

        console.log('updateUI called, cutCountEl:', cutCountEl, 'totalCountEl:', totalCountEl);
        console.log('cutCount:', this.cutCount, 'photoData.length:', this.photoData.length);

        if (cutCountEl && totalCountEl) {
            cutCountEl.textContent = this.cutCount;
            totalCountEl.textContent = this.photoData.length;
        }
    }

    // 游戏主循环
    update() {
        if (!this.isGameOver) {
            this.threeScene.update();

            // 如果正在等待粒子完成，跳过检查
            if (this.isWaitingForParticles) return;

            // 全照片模式：统计有多少照片被切到过（cutTimes > 0）
            if (this.requireAllPhotos) {
                const hitPhotos = this.photoData.filter(p => p.cutTimes > 0).length;
                if (hitPhotos >= this.photoData.length) {
                    // 等粒子落出屏幕后再结束
                    this.waitForParticlesComplete();
                }
            } else {
                // 普通模式：检查是否所有照片都已处理
                if (this.cutCount >= this.photoData.length) {
                    this.waitForParticlesComplete();
                }
            }
        }
    }

    // 等待粒子落出屏幕后完成游戏
    waitForParticlesComplete() {
        this.isWaitingForParticles = true;
        console.log('开始等待粒子完成...');

        const checkParticles = () => {
            const hasParticles = this.threeScene.hasActiveParticles();
            console.log('检查粒子:', hasParticles);

            if (hasParticles) {
                requestAnimationFrame(checkParticles);
            } else {
                console.log('粒子完成，结束游戏');
                this.gameComplete();
            }
        };

        // 延迟一点再检查，让动画有时间继续
        setTimeout(checkParticles, 500);
    }

    gameComplete() {
        this.isGameOver = true;

        // 立即触发完成回调（不再延迟）
        if (this.onGameComplete) {
            this.onGameComplete(this.getStats());
        }
    }

    getStats() {
        const totalCuts = this.photoData.reduce((sum, p) => sum + p.cutTimes, 0);
        const playTime = this.startTime ? Math.round((Date.now() - this.startTime) / 1000) : 0;

        return {
            totalPhotos: this.photoData.length,
            totalCuts: totalCuts,
            hitCount: this.hitCount,
            maxCombo: this.maxCombo,
            accuracy: this.totalAttempts > 0 ?
                Math.round((this.hitCount / this.totalAttempts) * 100) : 0,
            playTime: playTime,
            requireAllPhotos: this.requireAllPhotos,
            photoData: this.photoData
        };
    }

    // 清理
    destroy() {
        console.log('Game.destroy() 被调用');
        if (this.tracker) {
            this.tracker.stop();
        }
        if (this.threeScene) {
            console.log(`Game.destroy: threeScene 实例 ID = ${this.threeScene.instanceId}`);
            console.log('调用 threeScene.cleanupPhotoEffects()');
            this.threeScene.cleanupPhotoEffects();
            console.log('调用 threeScene.clear()');
            this.threeScene.clear();
        }
    }
}