/**
 * MediaPipe Hands 手势追踪模块
 * 精确检测21个手部关键点，使用食指指尖控制光标
 */

// MediaPipe 手势追踪器
class MediaPipeHandTracker {
    constructor(videoElement, onHandMove) {
        this.video = videoElement;
        this.onHandMove = onHandMove;
        this.hands = null;
        this.camera = null;
        this.isRunning = false;
        this.lastHandData = null;
        this.smoothedPos = null;
        this.smoothFactor = 0.4;  // 平滑因子
        this.initialized = false;

        // 错误计数
        this.errorCount = 0;
        this.maxErrors = 3;
        this.lastFrameTime = 0;
        this.frameInterval = 30; // 最小帧间隔(ms)
        this.lastValidTime = 0;  // 最后有效数据时间
        this.isMotionMode = false; // 是否是运动检测模式
    }

    async init() {
        // 检查 MediaPipe 是否可用
        if (typeof mp === 'undefined' && typeof Hands === 'undefined') {
            console.log('MediaPipe Hands not available');
            return false;
        }

        try {
            // 初始化 MediaPipe Hands
            this.hands = new Hands({
                locateFile: (file) => {
                    return `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`;
                }
            });

            // 设置配置
            this.hands.setOptions({
                maxNumHands: 1,           // 只检测一只手
                modelComplexity: 0,       // 使用轻量模型减少崩溃概率
                minDetectionConfidence: 0.7,
                minTrackingConfidence: 0.5
            });

            // 设置结果回调
            this.hands.onResults((results) => this.onResults(results));

            this.initialized = true;
            console.log('MediaPipe Hands initialized');
            return true;
        } catch (error) {
            console.error('MediaPipe init failed:', error);
            return false;
        }
    }

    async startCamera() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    width: 640,
                    height: 480,
                    facingMode: 'user'
                }
            });

            this.video.srcObject = stream;
            await this.video.play();

            // 初始化 CameraUtils
            this.camera = new Camera(this.video, {
                onFrame: async () => {
                    if (!this.isRunning) return;

                    // 限制帧率，防止过快处理导致崩溃
                    const now = Date.now();
                    if (now - this.lastFrameTime < this.frameInterval) return;
                    this.lastFrameTime = now;

                    if (this.hands) {
                        try {
                            await this.hands.send({ image: this.video });
                        } catch (e) {
                            this.errorCount++;
                            console.warn('MediaPipe frame error:', e.message);
                            if (this.errorCount >= this.maxErrors) {
                                console.log('Too many MediaPipe errors, will fallback');
                                // 停止 MediaPipe 以便回退
                                this.isRunning = false;
                            }
                        }
                    }
                },
                width: 640,
                height: 480
            });

            await this.camera.start();

            this.isRunning = true;
            this.errorCount = 0;
            console.log('MediaPipe camera started');

            // 隐藏原始视频元素
            this.video.style.display = 'none';

            // 创建可见的视频预览（镜像）
            this.createVideoPreview();

            return true;
        } catch (error) {
            console.error('Camera start failed:', error);
            return false;
        }
    }

    createVideoPreview() {
        let preview = document.getElementById('webcam-preview');
        if (!preview) {
            preview = document.createElement('video');
            preview.id = 'webcam-preview';
            preview.autoplay = true;
            preview.playsInline = true;
            preview.style.cssText = `
                position: fixed;
                bottom: 20px;
                right: 20px;
                width: 200px;
                height: 150px;
                border-radius: 10px;
                border: 2px solid rgba(107, 203, 119, 0.8);
                transform: scaleX(-1);
                opacity: 0.9;
                z-index: 100;
                box-shadow: 0 0 20px rgba(107, 203, 119, 0.5);
            `;
            document.body.appendChild(preview);
        }
        preview.srcObject = this.video.srcObject;
        preview.style.display = 'block';
    }

    onResults(results) {
        if (!this.isRunning) {
            this.hideHandCursor();
            return;
        }

        // 没有检测到手
        if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
            this.hideHandCursor();
            this.lastHandData = null;
            this.trail = []; // 清空轨迹
            return;
        }

        // 获取第一只手的21个关键点
        const landmarks = results.multiHandLandmarks[0];

        // 食指指尖 (landmark 8)
        const indexTip = landmarks[8];
        // 大拇指指尖 (landmark 4)
        const thumbTip = landmarks[4];
        // 食指根部 (landmark 5) - 用于计算方向
        const indexBase = landmarks[5];
        // 中指指尖 (landmark 12) - 用于检测捏合
        const middleTip = landmarks[12];

        // 计算屏幕坐标（镜像翻转X）
        const screenX = (1 - indexTip.x) * window.innerWidth;
        const screenY = indexTip.y * window.innerHeight;

        // 平滑处理
        if (!this.smoothedPos) {
            this.smoothedPos = { x: screenX, y: screenY };
        } else {
            this.smoothedPos.x = this.smoothedPos.x * (1 - this.smoothFactor) + screenX * this.smoothFactor;
            this.smoothedPos.y = this.smoothedPos.y * (1 - this.smoothFactor) + screenY * this.smoothFactor;
        }

        // 更新轨迹
        this.trail = this.trail || [];
        this.trail.unshift({ x: this.smoothedPos.x, y: this.smoothedPos.y });
        if (this.trail.length > 10) {
            this.trail.pop();
        }

        // 计算捏合手势（切割动作）
        // 检测食指和大拇指的距离
        const pinchDistance = this.distance(landmarks[8], landmarks[4]);
        // 检测食指和中指的距离
        const fingerDistance = this.distance(landmarks[8], landmarks[12]);

        // 切割条件：食指和大拇指分开，或食指和中指分开（只要有一只手指伸出）
        const isIndexExtended = indexTip.y < landmarks[6].y;  // 食指指尖比指根高
        const isCutting = isIndexExtended && pinchDistance > 0.05;

        // 计算食指移动方向
        let direction = null;
        if (this.lastHandData) {
            const dx = this.smoothedPos.x - this.lastHandData.x;
            const dy = this.smoothedPos.y - this.lastHandData.y;
            if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
                direction = { x: dx, y: dy };
            }
        }

        // 发送数据
        this.onHandMove({
            indexTip: { x: this.smoothedPos.x, y: this.smoothedPos.y },
            isCutting: isCutting,
            direction: direction,
            confidence: results.multiHandedness?.[0]?.[0]?.score || 1.0,
            landmarks: landmarks,
            trail: [...this.trail] // 复制轨迹数组
        });

        // 记录有效数据时间
        this.lastValidTime = Date.now();
        this.errorCount = 0; // 重置错误计数

        // 显示手部光标
        this.showHandCursor(this.smoothedPos.x, this.smoothedPos.y, isCutting);

        this.lastHandData = { x: this.smoothedPos.x, y: this.smoothedPos.y };
    }

    // 计算两点距离
    distance(p1, p2) {
        return Math.sqrt(
            Math.pow(p1.x - p2.x, 2) +
            Math.pow(p1.y - p2.y, 2) +
            Math.pow(p1.z - p2.z, 2)
        );
    }

    hideHandCursor() {
        const cursor = document.getElementById('hand-cursor');
        if (cursor) cursor.style.display = 'none';
    }

    showHandCursor(x, y, isCutting) {
        const cursor = document.getElementById('hand-cursor');
        const mouseCursor = document.getElementById('mouse-cursor');

        // 隐藏鼠标光标
        if (mouseCursor) mouseCursor.style.display = 'none';

        if (cursor) {
            cursor.style.display = 'block';
            cursor.style.left = x + 'px';
            cursor.style.top = y + 'px';

            if (isCutting) {
                cursor.classList.add('cutting');
            } else {
                cursor.classList.remove('cutting');
            }
        }
    }

    stop() {
        this.isRunning = false;

        if (this.video && this.video.srcObject) {
            this.video.srcObject.getTracks().forEach(track => track.stop());
        }

        const cursor = document.getElementById('hand-cursor');
        if (cursor) cursor.style.display = 'none';

        const preview = document.getElementById('webcam-preview');
        if (preview) preview.style.display = 'none';
    }
}


/**
 * 简单摄像头运动检测模块（备用方案）
 * 通过检测画面变化来模拟手势追踪
 */

class SimpleMotionTracker {
    constructor(videoElement, onMotionDetected) {
        this.video = videoElement;
        this.onMotionDetected = onMotionDetected;
        this.canvas = null;
        this.ctx = null;
        this.prevFrame = null;
        this.isRunning = false;
        this.lastMotionPos = null;
        this.lastRawPos = null;

        // 运动检测参数
        this.motionThreshold = 30;
        this.motionCountThreshold = 15;
        this.smoothFactor = 0.35;

        this.motionFramesRequired = 2;
        this.currentMotionFrames = 0;
    }

    async init() {
        try {
            this.canvas = document.createElement('canvas');
            this.canvas.width = 320;
            this.canvas.height = 240;
            this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });

            console.log('SimpleMotionTracker initialized');
            return true;
        } catch (error) {
            console.error('Motion tracker init failed:', error);
            return false;
        }
    }

    async startCamera() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    width: 640,
                    height: 480,
                    facingMode: 'user'
                }
            });

            this.video.srcObject = stream;
            await this.video.play();

            this.isRunning = true;
            this.detectLoop();

            this.video.style.display = 'none';
            this.createVideoPreview();

            return true;
        } catch (error) {
            console.error('Camera start failed:', error);
            return false;
        }
    }

    createVideoPreview() {
        let preview = document.getElementById('webcam-preview');
        if (!preview) {
            preview = document.createElement('video');
            preview.id = 'webcam-preview';
            preview.autoplay = true;
            preview.playsInline = true;
            preview.style.cssText = `
                position: fixed;
                bottom: 20px;
                right: 20px;
                width: 200px;
                height: 150px;
                border-radius: 10px;
                border: 2px solid rgba(255, 107, 107, 0.8);
                transform: scaleX(-1);
                opacity: 0.9;
                z-index: 100;
                box-shadow: 0 0 20px rgba(255, 107, 107, 0.5);
            `;
            document.body.appendChild(preview);
        }
        preview.srcObject = this.video.srcObject;
        preview.style.display = 'block';
    }

    detectLoop() {
        if (!this.isRunning) return;

        if (this.video.readyState >= 2) {
            this.ctx.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height);
            const currentFrame = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);

            if (this.prevFrame) {
                const motion = this.detectMotion(this.prevFrame, currentFrame);

                if (motion.found) {
                    this.currentMotionFrames++;
                } else {
                    this.currentMotionFrames = 0;
                }

                if (motion.found && this.currentMotionFrames >= this.motionFramesRequired) {
                    const rawX = motion.x * (window.innerWidth / this.canvas.width);
                    const rawY = motion.y * (window.innerHeight / this.canvas.height);

                    if (!this.smoothedPos) {
                        this.smoothedPos = { x: rawX, y: rawY };
                    } else {
                        this.smoothedPos.x = this.smoothedPos.x * (1 - this.smoothFactor) + rawX * this.smoothFactor;
                        this.smoothedPos.y = this.smoothedPos.y * (1 - this.smoothFactor) + rawY * this.smoothFactor;
                    }

                    const mirroredX = window.innerWidth - this.smoothedPos.x;

                    // 更新轨迹
                    this.trail = this.trail || [];
                    this.trail.unshift({ x: mirroredX, y: this.smoothedPos.y });
                    if (this.trail.length > 10) {
                        this.trail.pop();
                    }

                    this.onMotionDetected({
                        indexTip: { x: mirroredX, y: this.smoothedPos.y },
                        isCutting: true,
                        direction: motion.direction,
                        trail: [...this.trail]
                    });

                    this.showHandCursor(mirroredX, this.smoothedPos.y, true);
                } else {
                    if (this.currentMotionFrames < this.motionFramesRequired) {
                        this.smoothedPos = null;
                        this.hideHandCursor();
                    }
                }
            }

            this.prevFrame = currentFrame;
        }

        requestAnimationFrame(() => this.detectLoop());
    }

    detectMotion(prev, curr) {
        const width = curr.width;
        const height = curr.height;

        let minX = width, minY = height, maxX = 0, maxY = 0;
        let motionCount = 0;
        let totalX = 0, totalY = 0;

        for (let y = 0; y < height; y += 4) {
            for (let x = 0; x < width; x += 4) {
                const i = (y * width + x) * 4;

                const diff = Math.abs(curr.data[i] - prev.data[i]) +
                           Math.abs(curr.data[i + 1] - prev.data[i + 1]) +
                           Math.abs(curr.data[i + 2] - prev.data[i + 2]);

                if (diff > this.motionThreshold) {
                    motionCount++;
                    totalX += x;
                    totalY += y;
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }

        if (motionCount > this.motionCountThreshold) {
            const bboxCenterX = (minX + maxX) / 2;
            const bboxCenterY = (minY + maxY) / 2;

            let fingerX = bboxCenterX + (bboxCenterX - (width / 2)) * 0.25;
            let fingerY = bboxCenterY + (bboxCenterY - (height / 2)) * 0.25;

            fingerX = Math.max(10, Math.min(width - 10, fingerX));
            fingerY = Math.max(10, Math.min(height - 10, fingerY));

            let direction = null;
            if (this.lastRawPos) {
                const dx = fingerX - this.lastRawPos.x;
                const dy = fingerY - this.lastRawPos.y;
                if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                    direction = { x: dx, y: dy };
                }
            }
            this.lastRawPos = { x: fingerX, y: fingerY };

            return {
                found: true,
                x: fingerX,
                y: fingerY,
                direction: direction
            };
        }

        this.lastRawPos = null;
        return { found: false };
    }

    hideHandCursor() {
        const cursor = document.getElementById('hand-cursor');
        if (cursor) cursor.style.display = 'none';
    }

    showHandCursor(x, y, isCutting) {
        const cursor = document.getElementById('hand-cursor');
        const mouseCursor = document.getElementById('mouse-cursor');

        if (mouseCursor) mouseCursor.style.display = 'none';

        if (cursor) {
            cursor.style.display = 'block';
            cursor.style.left = x + 'px';
            cursor.style.top = y + 'px';

            if (isCutting) {
                cursor.classList.add('cutting');
            } else {
                cursor.classList.remove('cutting');
            }
        }
    }

    stop() {
        this.isRunning = false;

        if (this.video.srcObject) {
            this.video.srcObject.getTracks().forEach(track => track.stop());
        }

        const cursor = document.getElementById('hand-cursor');
        if (cursor) cursor.style.display = 'none';

        const preview = document.getElementById('webcam-preview');
        if (preview) preview.style.display = 'none';
    }
}

// 触摸/鼠标追踪回退方案
class TouchTracker {
    constructor(onMove) {
        this.onMove = onMove;
        this.trail = [];
        this.maxTrailLength = 10;
        this.lastPos = null;
        this.currentPos = null;
        this.isMouseDown = false;
        this.cursorElement = null;
    }

    init() {
        const canvas = document.getElementById('game-canvas');
        this.cursorElement = document.getElementById('mouse-cursor');

        if (this.cursorElement) {
            this.cursorElement.style.display = 'block';
        }

        canvas.style.cursor = 'none';

        canvas.addEventListener('mousemove', (e) => this.onPointerMove(e));
        canvas.addEventListener('mousedown', () => {
            this.isMouseDown = true;
            this.updateCursorStyle(true);
        });
        canvas.addEventListener('mouseup', () => {
            this.isMouseDown = false;
            this.updateCursorStyle(false);
        });
        canvas.addEventListener('mouseleave', () => {
            this.isMouseDown = false;
            this.updateCursorStyle(false);
        });

        // 触摸事件
        canvas.addEventListener('touchstart', (e) => {
            this.isMouseDown = true;
            if (e.touches.length > 0) {
                this.onPointerMove(e.touches[0]);
            }
        });
        canvas.addEventListener('touchend', () => {
            this.isMouseDown = false;
            this.updateCursorStyle(false);
        });
        canvas.addEventListener('touchmove', (e) => {
            e.preventDefault();
            if (e.touches.length > 0) {
                this.onPointerMove(e.touches[0]);
            }
        }, { passive: false });

        console.log('TouchTracker initialized');
    }

    updateCursorStyle(isCutting) {
        if (this.cursorElement) {
            if (isCutting) {
                this.cursorElement.classList.add('cutting');
            } else {
                this.cursorElement.classList.remove('cutting');
            }
        }
    }

    onPointerMove(e) {
        const x = e.clientX;
        const y = e.clientY;

        if (this.cursorElement) {
            this.cursorElement.style.left = x + 'px';
            this.cursorElement.style.top = y + 'px';
        }

        this.lastPos = this.currentPos;
        this.currentPos = { x, y };

        this.trail.push(this.currentPos);
        if (this.trail.length > this.maxTrailLength) {
            this.trail.shift();
        }

        const direction = this.lastPos ? {
            x: x - this.lastPos.x,
            y: y - this.lastPos.y
        } : null;

        const speed = this.lastPos ?
            Math.sqrt(Math.pow(x - this.lastPos.x, 2) + Math.pow(y - this.lastPos.y, 2)) : 0;

        const isFastMovement = speed > 8;
        const isCutting = this.isMouseDown || isFastMovement;
        this.updateCursorStyle(isCutting);

        this.onMove({
            indexTip: this.currentPos,
            isCutting: isCutting,
            direction: direction,
            trail: this.trail,
            speed: speed
        });
    }
}
