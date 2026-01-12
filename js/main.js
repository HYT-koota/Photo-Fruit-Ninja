/**
 * 主入口文件
 * 整合所有模块，处理UI交互
 */

let game = null;
let reportGenerator = null;
let animationFrameId = null;
let isPaused = false;

// 图片缓存（避免重复处理HEIC等格式）
let cachedPhotoData = [];
let cachedPhotos = [];
let photoCacheReady = false;

// BGM系统
let bgmPlayer = null;

// DOM元素
const startScreen = document.getElementById('start-screen');
const gameScreen = document.getElementById('game-screen');
const reportScreen = document.getElementById('report-screen');
const photoUpload = document.getElementById('photo-upload');
const startGameBtn = document.getElementById('start-game-btn');
const restartBtn = document.getElementById('restart-btn');
const exportBtn = document.getElementById('export-btn');
const loading = document.getElementById('loading');
const achievementPopup = document.getElementById('achievement-popup');
const pauseOverlay = document.getElementById('pause-overlay');


// 初始化
document.addEventListener('DOMContentLoaded', () => {
    initApp();
});

function initApp() {
    console.log('initApp called');

    // 事件监听
    setupEventListeners();
    console.log('Event listeners set up');

    // 初始化报告生成器
    reportGenerator = new ReportGenerator();
    console.log('Report generator initialized');

    // 初始化BGM和音效
    bgmPlayer = new BGMPlayer();
    window.soundManager = new SoundManager();
    console.log('Audio systems initialized');
}

function setupEventListeners() {
    // 文件上传
    photoUpload.addEventListener('change', handlePhotoUpload);

    // 开始游戏
    startGameBtn.addEventListener('click', startGame);

    // 重新开始
    restartBtn.addEventListener('click', restartGame);

    // 导出报告
    exportBtn.addEventListener('click', () => {
        reportGenerator.exportAsImage();
    });

    // 游戏控制按钮
    document.getElementById('pause-btn').addEventListener('click', togglePause);
    document.getElementById('quit-btn').addEventListener('click', quitGame);
    document.getElementById('bgm-btn').addEventListener('click', toggleBGM);
    // 报告页面音乐按钮
    document.getElementById('report-bgm-btn').addEventListener('click', toggleBGM);

    // 暂停弹窗按钮
    document.getElementById('resume-btn').addEventListener('click', togglePause);
    document.getElementById('restart-from-pause-btn').addEventListener('click', restartGameFromPause);
    document.getElementById('quit-from-pause-btn').addEventListener('click', quitGame);
}

// 处理照片上传
async function handlePhotoUpload(e) {
    const files = Array.from(e.target.files);

    if (files.length === 0) return;

    // 如果已有缓存，询问用户是追加还是替换
    if (photoCacheReady && cachedPhotoData.length > 0) {
        const choice = confirm(
            `已有 ${cachedPhotoData.length} 张缓存的照片。\n\n` +
            `点击"确定"：追加新照片（保留之前的）\n` +
            `点击"取消"：替换所有照片（重新选择）`
        );

        if (!choice) {
            // 用户选择替换，重新触发文件选择
            photoUpload.value = '';
            // 延迟再次触发让用户重新选择
            setTimeout(() => {
                photoUpload.click();
            }, 100);
            return;
        }
        // 用户选择追加，继续处理
    }

    if (files.length < 9 && cachedPhotoData.length === 0) {
        alert('请至少上传9张照片！');
        photoUpload.value = '';
        startGameBtn.disabled = true;
        return;
    }

    const totalAfterAdd = cachedPhotoData.length + files.length;
    if (totalAfterAdd > 50) {
        alert(`最多支持50张照片。当前已选 ${cachedPhotoData.length} 张，新选 ${files.length} 张，合计 ${totalAfterAdd} 张。已自动截取前 ${50 - cachedPhotoData.length} 张新照片。`);
    }

    // 检测是否有 HEIC/LIVP 格式
    const hasSpecialFormat = files.some(f =>
        f.name.toLowerCase().endsWith('.heic') ||
        f.name.toLowerCase().endsWith('.livp')
    );

    const loadingMessage = hasSpecialFormat
        ? '正在处理 HEIC/LIVE 格式照片，请耐心等待...'
        : '加载中，手指热个身吧~';

    showLoading(true, loadingMessage);

    try {
        game = new Game();
        const canvas = document.getElementById('game-canvas');
        const videoElement = document.getElementById('webcam');

        // 设置准备阶段的手部光标回调
        game.onHandMovePreview = (data) => {
            if (data && data.indexTip) {
                const cursor = document.getElementById('hand-cursor');
                const mouseCursor = document.getElementById('mouse-cursor');

                // 隐藏鼠标光标
                if (mouseCursor) mouseCursor.style.display = 'none';

                if (cursor) {
                    cursor.style.display = 'block';
                    cursor.style.left = data.indexTip.x + 'px';
                    cursor.style.top = data.indexTip.y + 'px';
                }
            }
        };

        await game.init(canvas, videoElement);

        // 加载新照片
        const newFiles = files.slice(0, 50 - cachedPhotoData.length);
        await game.loadPhotos(newFiles);

        // 合并缓存和新照片
        const startId = cachedPhotoData.length;
        game.photoData.forEach((photo, idx) => {
            photo.id = startId + idx;
            cachedPhotoData.push(photo);
        });
        cachedPhotos = [...cachedPhotos, ...game.photos];

        photoCacheReady = true;

        updatePhotoCountDisplay();
        updateClearCacheButton();
    } catch (error) {
        console.error('初始化失败:', error);
        alert('初始化失败，请重试');
    } finally {
        showLoading(false);
    }
}

// 更新照片数量显示
function updatePhotoCountDisplay() {
    if (photoCacheReady && cachedPhotoData.length > 0) {
        startGameBtn.disabled = false;
        startGameBtn.textContent = '开始游戏 (' + cachedPhotoData.length + '张照片)';
    }
}

// 开始游戏
async function startGame() {
    console.log('startGame called');

    // 如果没有 game 对象但有缓存，直接初始化
    if ((!game || game.photoData.length === 0) && photoCacheReady && cachedPhotoData.length > 0) {
        console.log('使用缓存的照片初始化游戏');
        game = new Game();
        const canvas = document.getElementById('game-canvas');
        const videoElement = document.getElementById('webcam');

        // 设置准备阶段的手部光标回调
        game.onHandMovePreview = (data) => {
            if (data && data.indexTip) {
                const cursor = document.getElementById('hand-cursor');
                const mouseCursor = document.getElementById('mouse-cursor');
                if (mouseCursor) mouseCursor.style.display = 'none';
                if (cursor) {
                    cursor.style.display = 'block';
                    cursor.style.left = data.indexTip.x + 'px';
                    cursor.style.top = data.indexTip.y + 'px';
                }
            }
        };

        // 等待 tracker 初始化完成
        try {
            await game.init(canvas, videoElement);
            // 如果摄像头追踪失败，初始化鼠标/触摸追踪
            if (!game.tracker) {
                game.initMouseTracker(canvas);
            }
        } catch (e) {
            console.error('初始化 tracker 失败:', e);
            game.initMouseTracker(canvas);
        }

        // 使用缓存的照片数据（需要深拷贝以重置 cutTimes）
        game.photoData = cachedPhotoData.map(p => ({...p, cutTimes: 0}));
        game.photos = cachedPhotos;
    }

    if (!game || game.photoData.length === 0) {
        console.log('startGame early return - no game or no photos');
        return;
    }

    // 获取游戏选项
    const requireAllPhotos = document.getElementById('require-all-photos').checked;
    const sortByDate = document.getElementById('sort-by-date').checked;

    // 初始化音效系统（需要用户交互才能播放）
    console.log('Initializing audio...');
    if (soundManager) {
        soundManager.init();
    }
    if (bgmPlayer) {
        bgmPlayer.init();
    }

    // 切换屏幕
    console.log('Switching screens...');
    startScreen.classList.remove('active');
    gameScreen.classList.add('active');

    // 设置回调
    game.onPhotoCut = showAchievement;
    game.onGameComplete = showReport;

    // 开始BGM
    console.log('Starting BGM...');
    bgmPlayer.play();

    // 开始游戏
    console.log('Starting game...');
    game.start(requireAllPhotos, sortByDate);

    // 启动游戏循环
    console.log('Starting game loop...');
    gameLoop();
}

// 游戏主循环
function gameLoop() {
    try {
        if (game && !isPaused) {
            game.update();
        }
    } catch (error) {
        console.error('Game loop error:', error);
    }
    animationFrameId = requestAnimationFrame(gameLoop);
}

// 暂停/继续游戏
function togglePause() {
    isPaused = !isPaused;

    if (isPaused) {
        pauseOverlay.classList.remove('hidden');
        bgmPlayer.pause();
        if (game) {
            game.pauseSpawn();
        }
    } else {
        pauseOverlay.classList.add('hidden');
        bgmPlayer.play();
        if (game) {
            game.resumeSpawn();
        }
    }
}

// 从暂停菜单重新开始游戏
function restartGameFromPause() {
    // 隐藏暂停弹窗
    pauseOverlay.classList.add('hidden');
    isPaused = false;

    // 重置游戏（保留缓存照片）
    if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
    }

    if (game) {
        game.destroy();
    }
    game = null;
    reportGenerator = new ReportGenerator();

    // 重置UI
    const handCursor = document.getElementById('hand-cursor');
    const mouseCursor = document.getElementById('mouse-cursor');
    if (handCursor) handCursor.style.display = 'none';
    if (mouseCursor) mouseCursor.style.display = 'none';

    // 继续播放BGM
    bgmPlayer.play();

    // 直接调用 startGame（会使用缓存的照片）
    startGame();
}

// 退出游戏
function quitGame() {
    // 停止游戏
    if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
    }

    if (game) {
        game.destroy();
    }

    bgmPlayer.stop();

    // 重置状态
    isPaused = false;
    pauseOverlay.classList.add('hidden');

    // 重置游戏
    game = null;

    // 恢复鼠标光标并隐藏自定义光标
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
        canvas.style.cursor = 'default';
    }
    const handCursor = document.getElementById('hand-cursor');
    const mouseCursor = document.getElementById('mouse-cursor');
    const video = document.getElementById('webcam');
    const preview = document.getElementById('webcam-preview');
    if (handCursor) handCursor.style.display = 'none';
    if (mouseCursor) mouseCursor.style.display = 'none';
    if (video) video.style.display = 'none';
    if (preview) preview.style.display = 'none';

    // 保留缓存，不重置文件输入
    if (photoCacheReady && cachedPhotoData.length > 0) {
        startGameBtn.disabled = false;
        startGameBtn.textContent = '开始游戏 (' + cachedPhotoData.length + '张照片)';
        updateClearCacheButton();
    } else {
        photoUpload.value = '';
        startGameBtn.disabled = true;
        startGameBtn.textContent = '开始游戏';
    }

    // 切换到开始屏幕
    gameScreen.classList.remove('active');
    reportScreen.classList.remove('active');
    startScreen.classList.add('active');
}

// 切换BGM
function toggleBGM() {
    const gameBgmBtn = document.getElementById('bgm-btn');
    const reportBgmBtn = document.getElementById('report-bgm-btn');

    if (bgmPlayer.toggle()) {
        // 开启
        if (gameBgmBtn) {
            gameBgmBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg> 音乐';
            gameBgmBtn.classList.remove('muted');
        }
        if (reportBgmBtn) {
            reportBgmBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg> 音乐';
            reportBgmBtn.classList.remove('muted');
        }
    } else {
        // 关闭
        if (gameBgmBtn) {
            gameBgmBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="1" x2="23" y1="1" y2="23"/><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg> 静音';
            gameBgmBtn.classList.add('muted');
        }
        if (reportBgmBtn) {
            reportBgmBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="1" x2="23" y1="1" y2="23"/><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg> 静音';
            reportBgmBtn.classList.add('muted');
        }
    }
}

// 显示成就卡片
function showAchievement(fruitData, cutTimes, combo = 0) {
    const popup = document.getElementById('achievement-popup');
    const img = document.getElementById('achievement-img');
    const title = document.getElementById('achievement-title');
    const desc = document.getElementById('achievement-desc');

    // 检查是照片水果还是普通水果
    if (fruitData.photoData) {
        // 照片水果
        img.src = fruitData.photoData.src;
        img.style.display = 'block';
        title.textContent = fruitData.photoData.title || fruitData.title;

        // 显示连击信息
        if (combo >= 5) {
            desc.textContent = `🔥 超神连击 x${combo}！`;
        } else if (combo >= 3) {
            desc.textContent = `✨ 精彩连击 x${combo}！`;
        } else {
            desc.textContent = fruitData.photoData.description || fruitData.description || '切开了照片';
        }
    } else {
        // 普通水果
        img.style.display = 'none';
        title.textContent = fruitData.title || '切开了水果！';
        desc.textContent = fruitData.description || '美味多汁！';
    }

    // 移除之前的定时器
    if (achievementTimer) {
        clearTimeout(achievementTimer);
        achievementTimer = null;
    }

    popup.classList.remove('hidden');

    // 快速消失（1秒后自动隐藏）
    achievementTimer = setTimeout(() => {
        popup.classList.add('hidden');
    }, 1000);
}

let achievementTimer = null;

// 显示报告页面
async function showReport(stats) {
    console.log('showReport 被调用');
    // 停止游戏循环
    if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
    }

    // BGM继续播放（不停止）

    // 清理游戏（game.destroy() 会调用 cleanupPhotoEffects）
    if (game) {
        console.log('showReport: 调用 game.destroy()');
        game.destroy();
    }

    // 播放完成音效
    if (soundManager) {
        soundManager.playGameCompleteSound();
    }

    // 生成报告
    reportGenerator.generate(stats);

    // 切换屏幕
    gameScreen.classList.remove('active');
    reportScreen.classList.add('active');
}

// 重新开始
function restartGame() {
    // 停止BGM
    bgmPlayer.stop();

    // 重置游戏
    game = null;
    reportGenerator = new ReportGenerator();

    // 保留缓存，不重置文件输入
    // 如果有缓存，直接显示开始按钮
    if (photoCacheReady && cachedPhotoData.length > 0) {
        startGameBtn.disabled = false;
        startGameBtn.textContent = '开始游戏 (' + cachedPhotoData.length + '张照片)';
        updateClearCacheButton();
        // 显示提示
        alert(`已缓存 ${cachedPhotoData.length} 张照片。点击"开始游戏"即可继续游玩！`);
    } else {
        // 没有缓存时才重置文件输入
        photoUpload.value = '';
        startGameBtn.disabled = true;
        startGameBtn.textContent = '开始游戏';
    }

    // 切换屏幕
    reportScreen.classList.remove('active');
    startScreen.classList.add('active');
}

// 清空照片缓存（用户想要重新选择所有照片时调用）
function clearPhotoCache() {
    cachedPhotoData = [];
    cachedPhotos = [];
    photoCacheReady = false;
    photoUpload.value = '';
    startGameBtn.disabled = true;
    startGameBtn.textContent = '开始游戏';
    document.getElementById('clear-cache-btn').style.display = 'none';
    console.log('照片缓存已清空');
}

// 更新清空缓存按钮显示状态
function updateClearCacheButton() {
    const btn = document.getElementById('clear-cache-btn');
    if (btn && photoCacheReady && cachedPhotoData.length > 0) {
        btn.style.display = 'inline-block';
    }
}

// 显示/隐藏加载
function showLoading(show, message = '加载中，手指热个身吧~') {
    if (show) {
        loading.classList.remove('hidden');
        const loadingText = loading.querySelector('p');
        if (loadingText) {
            loadingText.textContent = message;
        }
    } else {
        loading.classList.add('hidden');
    }
}

/**
 * BGM播放器 - 支持自定义音频文件或程序生成音乐
 * 自定义音乐放置位置: audio/bgm.mp3
 */
class BGMPlayer {
    constructor() {
        this.audioContext = null;
        this.isPlaying = false;
        this.isMuted = false;
        this.useCustomAudio = false;
        this.audioElement = null;
        this.sourceNode = null;
        this.gainNode = null;
        // 程序生成音乐相关
        this.noteTimeout = null;
        this.bassTimeout = null;
        this.drumTimeout = null;
    }

    init() {
        if (this.audioContext) return;

        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();

        // 主音量控制
        this.gainNode = this.audioContext.createGain();
        this.gainNode.gain.value = 0.25;
        this.gainNode.connect(this.audioContext.destination);
    }

    async play() {
        if (this.isMuted || this.isPlaying) return;

        this.init();

        if (this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }

        this.isPlaying = true;

        // 先尝试使用自定义音乐
        const audio = new Audio('audio/bgm.mp3');
        audio.loop = true;
        audio.volume = 0.25;

        let audioTried = false;

        // 文件协议下直接播放，不用 AudioContext
        const tryPlayAudio = () => {
            if (audioTried) return;
            audioTried = true;

            this.useCustomAudio = true;
            this.audioElement = audio;

            // file:// 协议下直接播放，不连接 AudioContext
            audio.play().then(() => {
                console.log('自定义音乐开始播放');
            }).catch(e => {
                console.log('播放自定义音乐失败:', e);
                this.useCustomAudio = false;
                this.playGeneratedMusic();
            });
        };

        // metadata 加载后尝试播放
        audio.addEventListener('loadedmetadata', () => {
            console.log('音频 metadata 加载完成');
            tryPlayAudio();
        });

        // 加载完成后也尝试
        audio.addEventListener('canplaythrough', () => {
            console.log('音频 canplaythrough');
            tryPlayAudio();
        });

        // 加载失败
        audio.addEventListener('error', () => {
            if (!audioTried) {
                console.log('自定义音乐加载失败，使用默认音乐');
                this.playGeneratedMusic();
            }
        });

        audio.load();

        // 2秒后强制检查
        setTimeout(() => {
            if (this.isPlaying && !audioTried && audio.readyState < 3) {
                console.log('自定义音乐加载超时，使用默认音乐');
                this.playGeneratedMusic();
            }
        }, 2000);
    }

    // 播放程序生成音乐
    playGeneratedMusic() {
        if (this.isMuted) return;
        this.useCustomAudio = false;
        console.log('使用程序生成音乐');
        this.startSurfMelody();
        this.startSurfBass();
        this.startDrumBeat();
    }

    // 冲浪音乐主旋律 - 快速活力的吉他风格
    startSurfMelody() {
        // 典型的 I-IV-V 进行，加上切分节奏
        const chordProgression = [
            261.63, 329.63, 392.00,  // C (root, major third, fifth)
            293.66, 349.23, 440.00,  // Dm
            261.63, 329.63, 392.00,  // C
            196.00, 246.94, 293.66,  // G
        ];

        let noteIndex = 0;
        let beat = 0;

        const playSurfNote = () => {
            if (!this.isPlaying || this.isMuted) return;

            // 切分节奏：强弱拍交替
            const isOffBeat = beat % 2 === 1;
            const duration = isOffBeat ? 0.15 : 0.2;
            const chord = chordProgression[Math.floor(noteIndex / 3) % 4];
            const noteInChord = chordProgression[noteIndex % 3];

            // 使用sawtooth模拟电吉他
            this.playGuitarTone(noteInChord, duration, 0.12);

            noteIndex = (noteIndex + 1) % 12;
            beat++;

            this.noteTimeout = setTimeout(playSurfNote, 150);
        };

        playSurfNote();
    }

    // 冲浪贝斯 - 行走低音
    startSurfBass() {
        const bassLine = [130.81, 130.81, 196.00, 174.61, 146.83, 164.81, 130.81, 98.00]; // C-C-G-F-D-G-C-G

        let noteIndex = 0;

        const playBassNote = () => {
            if (!this.isPlaying || this.isMuted) return;

            const freq = bassLine[noteIndex];
            this.playTone(freq, 0.4, 'sine', 0.15);

            noteIndex = (noteIndex + 1) % bassLine.length;

            this.bassTimeout = setTimeout(playBassNote, 400);
        };

        playBassNote();
    }

    // 鼓点 - 简单的滚奏
    startDrumBeat() {
        const playDrum = () => {
            if (!this.isPlaying || this.isMuted) return;

            // 每两拍踩镲
            this.playHihat();

            // 强拍军鼓
            this.playSnare();

            this.drumTimeout = setTimeout(playDrum, 500);
        };

        playDrum();
    }

    playHihat() {
        const now = this.audioContext.currentTime;

        // 高频噪声模拟踩镲
        const bufferSize = this.audioContext.sampleRate * 0.05;
        const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < bufferSize; i++) {
            data[i] = Math.random() * 2 - 1;
        }

        const noise = this.audioContext.createBufferSource();
        noise.buffer = buffer;

        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.value = 8000;

        const gain = this.audioContext.createGain();
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.gainNode);

        noise.start(now);
    }

    playSnare() {
        const now = this.audioContext.currentTime;

        // 噪声 + 低频脉冲
        const bufferSize = this.audioContext.sampleRate * 0.1;
        const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
        }

        const noise = this.audioContext.createBufferSource();
        noise.buffer = buffer;

        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1500;

        const gain = this.audioContext.createGain();
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.gainNode);

        noise.start(now);
    }

    playGuitarTone(frequency, duration, volume) {
        const now = this.audioContext.currentTime;
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        // 使用sawtooth模拟电吉他，添加轻微 vibrato
        osc.type = 'sawtooth';
        osc.frequency.value = frequency;

        // 吉他式的包络：快速起音，轻微衰减
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(volume, now + 0.02);
        gain.gain.linearRampToValueAtTime(volume * 0.7, now + duration * 0.5);
        gain.gain.linearRampToValueAtTime(0, now + duration);

        osc.connect(gain);
        gain.connect(this.gainNode);

        osc.start(now);
        osc.stop(now + duration);
    }

    playTone(frequency, duration, type = 'sine', volume = 0.2) {
        const now = this.audioContext.currentTime;
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.type = type;
        osc.frequency.value = frequency;

        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(volume, now + 0.02);
        gain.gain.linearRampToValueAtTime(0, now + duration);

        osc.connect(gain);
        gain.connect(this.gainNode);

        osc.start(now);
        osc.stop(now + duration);
    }

    pause() {
        this.isPlaying = false;

        if (this.useCustomAudio && this.audioElement) {
            this.audioElement.pause();
        } else if (this.audioContext) {
            // 程序生成音乐
            if (this.noteTimeout) clearTimeout(this.noteTimeout);
            if (this.bassTimeout) clearTimeout(this.bassTimeout);
            if (this.drumTimeout) clearTimeout(this.drumTimeout);
        }
    }

    stop() {
        this.pause();

        // 停止自定义音频
        if (this.audioElement) {
            this.audioElement.pause();
            this.audioElement = null;
        }
        if (this.sourceNode) {
            this.sourceNode.disconnect();
            this.sourceNode = null;
        }

        if (this.audioContext) {
            this.audioContext.close();
            this.audioContext = null;
        }
    }

    toggle() {
        this.isMuted = !this.isMuted;

        if (this.isMuted) {
            if (this.useCustomAudio && this.audioElement) {
                this.audioElement.pause();
            }
            this.pause();
        } else {
            if (this.useCustomAudio && this.audioElement) {
                this.audioElement.play().catch(() => {});
            } else if (this.audioContext && !this.isPlaying) {
                // 重新开始程序生成音乐
                this.isPlaying = true;
                this.startSurfMelody();
                this.startSurfBass();
                this.startDrumBeat();
            }
        }
        return !this.isMuted;
    }
}

// 从文件读取照片日期

/**
 * 音效管理器
 * 使用 Web Audio API 生成程序化音效，无需音频文件
 */
class SoundManager {
    constructor() {
        this.audioContext = null;
        this.isMuted = false;
        this.lastThrowTime = 0;
        this.lastComboTime = 0;
    }

    init() {
        if (this.audioContext) return;

        try {
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        } catch (e) {
            console.log('Web Audio API not supported');
        }
    }

    // 确保 AudioContext 处于运行状态
    resumeIfNeeded() {
        if (this.audioContext && this.audioContext.state === 'suspended') {
            this.audioContext.resume().catch(() => {});
        }
    }

    toggle() {
        this.isMuted = !this.isMuted;
        if (this.isMuted && this.audioContext) {
            this.audioContext.suspend();
        } else if (!this.isMuted && this.audioContext) {
            this.audioContext.resume();
        }
        return !this.isMuted;
    }

    // ========== 切割音效 ==========
    playCutSound(combo = 0) {
        if (this.isMuted || !this.audioContext) return;
        this.resumeIfNeeded();

        const baseFreq = combo >= 5 ? 900 : combo >= 3 ? 700 : 500;
        const variation = Math.random() * 100;

        // 多层音效：快速扫频产生"唰"的效果
        const now = this.audioContext.currentTime;

        // 主切割声
        this.playSweepTone(baseFreq + variation, 0.08, 'sine', 0.25);

        // 高频泛音（增加清脆感）
        if (combo >= 2) {
            setTimeout(() => {
                this.playTone(1200 + Math.random() * 200, 0.05, 'triangle', 0.15);
            }, 20);
        }

        // 连击音效
        if (combo >= 3 && Date.now() - this.lastComboTime > 500) {
            this.playComboSound(combo);
            this.lastComboTime = Date.now();
        }
    }

    // ========== 投掷音效（水果飞出） ==========
    playThrowSound() {
        if (this.isMuted || !this.audioContext) return;
        this.resumeIfNeeded();

        // 滑音效果：从低到高再回落
        const now = this.audioContext.currentTime;
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(200, now);
        osc.frequency.exponentialRampToValueAtTime(400, now + 0.1);
        osc.frequency.exponentialRampToValueAtTime(150, now + 0.2);

        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);

        osc.connect(gain);
        gain.connect(this.audioContext.destination);

        osc.start(now);
        osc.stop(now + 0.2);
    }

    // ========== 爆炸音效（水果完全切开） ==========
    playExplosionSound(isPhoto = false) {
        if (this.isMuted || !this.audioContext) return;
        this.resumeIfNeeded();

        const now = this.audioContext.currentTime;

        // 噪声发生器创建"砰"的效果
        const bufferSize = this.audioContext.sampleRate * 0.3;
        const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
        }

        const noise = this.audioContext.createBufferSource();
        noise.buffer = buffer;

        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1000, now);
        filter.frequency.exponentialRampToValueAtTime(100, now + 0.2);

        const gain = this.audioContext.createGain();
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.audioContext.destination);

        noise.start(now);
        noise.stop(now + 0.3);

        // 照片爆炸更响亮
        if (isPhoto) {
            setTimeout(() => {
                this.playTone(300, 0.15, 'sine', 0.2);
            }, 50);
        }
    }

    // ========== 连击音效 ==========
    playComboSound(combo) {
        if (this.isMuted || !this.audioContext) return;
        this.resumeIfNeeded();

        const baseFreq = 400 + combo * 50;

        // 连击：多个音快速递增
        for (let i = 0; i < Math.min(combo, 5); i++) {
            setTimeout(() => {
                this.playTone(baseFreq + i * 100, 0.1, 'triangle', 0.2 - i * 0.03);
            }, i * 40);
        }
    }

    // ========== 游戏完成音效 ==========
    playGameCompleteSound() {
        if (this.isMuted || !this.audioContext) return;
        this.resumeIfNeeded();

        const now = this.audioContext.currentTime;

        // 胜利旋律：琶音效果
        const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
        notes.forEach((freq, i) => {
            setTimeout(() => {
                this.playTone(freq, 0.3, 'sine', 0.2);
            }, i * 150);
        });
    }

    // ========== 基础工具方法 ==========
    playTone(frequency, duration, type = 'sine', volume = 0.2) {
        if (this.isMuted || !this.audioContext) return;

        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.type = type;
        osc.frequency.value = frequency;

        const now = this.audioContext.currentTime;
        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + duration);

        osc.connect(gain);
        gain.connect(this.audioContext.destination);

        osc.start(now);
        osc.stop(now + duration);
    }

    playSweepTone(startFreq, duration, type = 'sine', volume = 0.2) {
        if (this.isMuted || !this.audioContext) return;

        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.type = type;

        const now = this.audioContext.currentTime;
        osc.frequency.setValueAtTime(startFreq, now);
        osc.frequency.exponentialRampToValueAtTime(startFreq * 0.5, now + duration);

        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + duration);

        osc.connect(gain);
        gain.connect(this.audioContext.destination);

        osc.start(now);
        osc.stop(now + duration);
    }

    // ========== 照片展示音效（撑满屏幕的"唰"声） ==========
    playPhotoRevealSound() {
        if (this.isMuted || !this.audioContext) return;
        this.resumeIfNeeded();

        const now = this.audioContext.currentTime;

        // 扫频效果：模拟照片展开
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(200, now);
        osc.frequency.exponentialRampToValueAtTime(800, now + 0.15);

        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(0.25, now + 0.05);
        gain.gain.linearRampToValueAtTime(0.2, now + 0.1);
        gain.gain.linearRampToValueAtTime(0, now + 0.3);

        osc.connect(gain);
        gain.connect(this.audioContext.destination);

        osc.start(now);
        osc.stop(now + 0.3);

        // 添加高频"嘶"声增强展开感
        setTimeout(() => {
            const noiseBufferSize = this.audioContext.sampleRate * 0.1;
            const noiseBuffer = this.audioContext.createBuffer(1, noiseBufferSize, this.audioContext.sampleRate);
            const noiseData = noiseBuffer.getChannelData(0);
            for (let i = 0; i < noiseBufferSize; i++) {
                noiseData[i] = (Math.random() * 2 - 1) * (1 - i / noiseBufferSize);
            }

            const noise = this.audioContext.createBufferSource();
            noise.buffer = noiseBuffer;

            const noiseFilter = this.audioContext.createBiquadFilter();
            noiseFilter.type = 'bandpass';
            noiseFilter.frequency.value = 2000;

            const noiseGain = this.audioContext.createGain();
            noiseGain.gain.setValueAtTime(0.08, now);
            noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);

            noise.connect(noiseFilter);
            noiseFilter.connect(noiseGain);
            noiseGain.connect(this.audioContext.destination);

            noise.start(now);
        }, 50);
    }

    // ========== 烟花绽放音效 ==========
    playFireworkSound() {
        if (this.isMuted || !this.audioContext) return;
        this.resumeIfNeeded();

        const now = this.audioContext.currentTime;

        // 1. 爆炸"嘭"声
        this.playExplosionEffect(0.4);

        // 2. 烟花上升的啸叫声
        const whistleOsc = this.audioContext.createOscillator();
        const whistleGain = this.audioContext.createGain();

        whistleOsc.type = 'sine';
        whistleOsc.frequency.setValueAtTime(150, now);
        whistleOsc.frequency.exponentialRampToValueAtTime(800, now + 0.3);
        whistleOsc.frequency.exponentialRampToValueAtTime(200, now + 0.8);

        whistleGain.gain.setValueAtTime(0, now);
        whistleGain.gain.linearRampToValueAtTime(0.15, now + 0.1);
        whistleGain.gain.exponentialRampToValueAtTime(0.01, now + 0.8);

        whistleOsc.connect(whistleGain);
        whistleGain.connect(this.audioContext.destination);

        whistleOsc.start(now);
        whistleOsc.stop(now + 0.8);

        // 3. 粒子散开的声音
        for (let i = 0; i < 5; i++) {
            setTimeout(() => {
                this.playSparkleEffect(100 + Math.random() * 200);
            }, 100 + i * 50);
        }
    }

    // 爆炸声（内部用）
    playExplosionEffect(volume = 0.3) {
        if (this.isMuted || !this.audioContext) return;

        const now = this.audioContext.currentTime;
        const bufferSize = this.audioContext.sampleRate * 0.3;
        const buffer = this.audioContext.createBuffer(1, bufferSize, this.audioContext.sampleRate);
        const data = buffer.getChannelData(0);

        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
        }

        const noise = this.audioContext.createBufferSource();
        noise.buffer = buffer;

        const filter = this.audioContext.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1000, now);
        filter.frequency.exponentialRampToValueAtTime(100, now + 0.2);

        const gain = this.audioContext.createGain();
        gain.gain.setValueAtTime(volume, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.audioContext.destination);

        noise.start(now);
        noise.stop(now + 0.3);
    }

    // 火花声（内部用）
    playSparkleEffect(frequency = 200) {
        if (this.isMuted || !this.audioContext) return;

        const now = this.audioContext.currentTime;
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();

        osc.type = 'triangle';
        osc.frequency.value = frequency + Math.random() * 100;

        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);

        osc.connect(gain);
        gain.connect(this.audioContext.destination);

        osc.start(now);
        osc.stop(now + 0.1);
    }

    // ========== 超神连击音效（combo>=5） ==========
    playSuperComboSound(combo) {
        if (this.isMuted || !this.audioContext) return;
        this.resumeIfNeeded();

        const now = this.audioContext.currentTime;

        const intensity = Math.min(combo, 10) / 10;
        const layers = 3 + Math.floor(combo / 2);
        const baseFreq = 440 + combo * 40;

        for (let i = 0; i < layers; i++) {
            setTimeout(() => {
                const osc = this.audioContext.createOscillator();
                const gain = this.audioContext.createGain();

                osc.type = i % 2 === 0 ? 'sine' : 'triangle';
                osc.frequency.value = baseFreq + i * 100 + Math.random() * 50;

                const vol = (0.15 + intensity * 0.1) / layers;
                gain.gain.setValueAtTime(vol, now);
                gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2 - i * 0.02);

                osc.connect(gain);
                gain.connect(this.audioContext.destination);

                osc.start(now);
                osc.stop(now + 0.2);
            }, i * 40);
        }

        // 低频震撼
        if (combo >= 7) {
            const bassOsc = this.audioContext.createOscillator();
            const bassGain = this.audioContext.createGain();

            bassOsc.type = 'sine';
            bassOsc.frequency.value = 80;

            bassGain.gain.setValueAtTime(0.2, now);
            bassGain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);

            bassOsc.connect(bassGain);
            bassGain.connect(this.audioContext.destination);

            bassOsc.start(now);
            bassOsc.stop(now + 0.4);
        }
    }

    // ========== 切割音效增强版 ==========
    playCutSoundEnhanced(combo = 0) {
        if (this.isMuted || !this.audioContext) return;
        this.resumeIfNeeded();

        const baseFreq = combo >= 5 ? 900 : combo >= 3 ? 700 : 500;
        const variation = Math.random() * 100;

        this.playSweepTone(baseFreq + variation, 0.08, 'sine', 0.25);

        if (combo >= 2) {
            setTimeout(() => {
                this.playTone(1200 + Math.random() * 200, 0.05, 'triangle', 0.15);
            }, 20);
        }

        if (combo >= 3 && Date.now() - this.lastComboTime > 500) {
            if (combo >= 5) {
                this.playSuperComboSound(combo);
            } else {
                this.playComboSound(combo);
            }
            this.lastComboTime = Date.now();
        }
    }
}

/**
 * 从文件读取EXIF日期
 * 支持 JPEG, PNG, HEIC, LIVP 格式
 */
async function getPhotoDate(file) {
    const fileName = file.name.toLowerCase();
    const fileType = file.type;

    // 检查是否为 HEIC 格式
    if (fileName.endsWith('.heic') || fileType === 'image/heic' || fileType === 'image/x-heic') {
        console.log('检测到 HEIC 格式，尝试转换...');
        try {
            const blob = await window.convertHEICtoJPEG(file);
            // 转换后从 JPEG 提取日期
            return await getDateFromBlob(blob, file.lastModified);
        } catch (err) {
            console.log('HEIC 转换失败:', err);
            return new Date(file.lastModified);
        }
    }

    // 检查是否为 LIVP 格式（实况照片）
    if (fileName.endsWith('.livp') || fileType === 'image/x-apple-livephoto') {
        console.log('检测到 LIVP 格式，尝试解压...');
        try {
            const blob = await window.extractLIVPImage(file);
            return await getDateFromBlob(blob, file.lastModified);
        } catch (err) {
            console.log('LIVP 解压失败:', err);
            return new Date(file.lastModified);
        }
    }

    // 其他格式：直接从 ArrayBuffer 读取
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = function(e) {
            const view = new DataView(e.target.result);
            let date = null;

            const firstTwoBytes = view.getUint16(0, false);

            if (firstTwoBytes === 0xFFD8) {
                // JPEG格式
                try {
                    date = extractEXIFDate(view);
                } catch (err) {
                    console.log('EXIF解析错误:', err);
                }
            } else if (firstTwoBytes === 0x8950) {
                // PNG格式
                date = new Date(file.lastModified);
            }

            if (!date) {
                date = new Date(file.lastModified);
            }

            if (date && !isNaN(date.getTime())) {
                resolve(date);
            } else {
                resolve(null);
            }
        };
        reader.onerror = () => resolve(null);
        reader.readAsArrayBuffer(file);
    });
}

// 从 Blob 提取日期
async function getDateFromBlob(blob, fallbackTime) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = function(e) {
            const view = new DataView(e.target.result);
            let date = null;

            if (view.getUint16(0, false) === 0xFFD8) {
                try {
                    date = extractEXIFDate(view);
                } catch (err) {
                    console.log('EXIF解析错误:', err);
                }
            }

            if (!date) {
                date = new Date(fallbackTime);
            }

            resolve(date);
        };
        reader.onerror = () => resolve(new Date(fallbackTime));
        reader.readAsArrayBuffer(blob);
    });
}

// HEIC 转 JPEG（挂载到全局以便其他模块使用）
window.convertHEICtoJPEG = async function(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = async function(e) {
            try {
                const blob = new Blob([e.target.result], { type: 'image/heic' });
                const jpegBlob = await heic2any({
                    blob: blob,
                    toType: 'image/jpeg',
                    quality: 0.9
                });
                resolve(jpegBlob);
            } catch (err) {
                reject(err);
            }
        };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
};

// 从 LIVP 提取图片（LIVP 是 ZIP 压缩包，包含一张图片和一个视频）
window.extractLIVPImage = async function(file) {
    return new Promise(async (resolve, reject) => {
        try {
            const zip = await JSZip.loadAsync(file);
            const imageFiles = Object.keys(zip.files).filter(name => {
                const lower = name.toLowerCase();
                return (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.heic')) &&
                       !lower.includes('video') && !lower.includes('_v');
            });

            if (imageFiles.length === 0) {
                throw new Error('未找到图片文件');
            }

            // 优先使用 .heic 文件
            const imageFile = imageFiles.find(f => f.toLowerCase().endsWith('.heic')) || imageFiles[0];
            const blob = await zip.file(imageFile).async('blob');

            // 如果提取的是 HEIC，需要再转换
            if (imageFile.toLowerCase().endsWith('.heic')) {
                const jpegBlob = await window.convertHEICtoJPEG(blob);
                resolve(jpegBlob);
            } else {
                resolve(blob);
            }
        } catch (err) {
            reject(err);
        }
    });
};

// 从EXIF数据中提取日期
function extractEXIFDate(view) {
    let offset = 2;
    const length = view.byteLength;

    while (offset < length) {
        const marker = view.getUint16(offset, false);

        // 检查是否是APP1段 (EXIF)
        if (marker === 0xFFE1) {
            const segmentLength = view.getUint16(offset + 2, false);

            // 检查EXIF标识
            const exifHeader = String.fromCharCode(
                view.getUint8(offset + 4),
                view.getUint8(offset + 5),
                view.getUint8(offset + 6),
                view.getUint8(offset + 7)
            );

            if (exifHeader === 'Exif') {
                // 查找DateTimeOriginal标签 (0x9003)
                return findDateTimeOriginal(view, offset + 10, segmentLength - 8);
            }
        }

        if (marker === 0xFFD9) {
            break; // EOI标记
        }

        // 跳过段长度
        const segmentSize = view.getUint16(offset + 2, false);
        offset += segmentSize + 2;

        // 安全检查
        if (offset >= length) break;
    }

    return null;
}

// 查找日期时间标签
function findDateTimeOriginal(view, start, length) {
    try {
        // TIFF头位置
        const tiffOffset = view.getUint32(start + 4, false);
        const ifdOffset = view.getUint32(start + 8, false);

        // IFD表位置
        const ifdStart = start + tiffOffset + ifdOffset;
        const numEntries = view.getUint16(ifdStart, false);

        for (let i = 0; i < numEntries; i++) {
            const entryOffset = ifdStart + 2 + i * 12;
            const tag = view.getUint16(entryOffset, false);
            const count = view.getUint32(entryOffset + 4, false);

            // 0x9003 = DateTimeOriginal
            if (tag === 0x9003) {
                const valueOffset = entryOffset + 8;
                let dateStr = '';

                // 读取ASCII字符串
                for (let j = 0; j < 19 && j < count; j++) {
                    const char = view.getUint8(valueOffset + j);
                    if (char >= 32 && char <= 126) {
                        dateStr += String.fromCharCode(char);
                    }
                }

                // 解析日期 "YYYY:MM:DD HH:MM:SS"
                const match = dateStr.match(/(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
                if (match) {
                    const [, year, month, day, hour, min, sec] = match;
                    return new Date(year, month - 1, day, hour, min, sec);
                }
            }
        }
    } catch (e) {
        // 解析失败
    }

    return null;
}
