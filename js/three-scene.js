/**
 * Three.js 3D场景管理
 * 处理粒子系统、物理效果和照片水果
 */

class ThreeScene {
    constructor(canvas) {
        this.canvas = canvas;
        this.scene = new THREE.Scene();
        this.camera = null;
        this.renderer = null;
        this.photoFruits = [];
        this.particles = [];
        this.photoReveals = [];  // 照片展示效果
        this.photoPreviews = []; // 照片预览（小图，跟随被切的水果）
        this.clock = new THREE.Clock();
        this.pendingTimeouts = [];  // 保存待执行的 setTimeout ID
        this.isCleanupCalled = false;  // 标记 cleanup 是否已调用
        this.instanceId = Date.now() + Math.random();  // 唯一实例ID，用于追踪
        this.droppedRevealedPhotoIds = new Set();  // 已掉出屏幕展示过的照片ID（防止掉落时重复）

        // 调试：记录所有创建的实例
        window.threeSceneInstances = window.threeSceneInstances || new Map();
        window.threeSceneInstances.set(this.instanceId, this);
        console.log(`ThreeScene 实例创建: ${this.instanceId}`);

        // 照片颜色缓存（预加载）
        this.photoColorCache = new Map(); // key: src, value: colors array

        // 粒子光标系统
        this.cursorParticles = [];
        this.cursorTrail = [];
        this.maxTrailLength = 15; // 减少拖尾长度，提高响应感
        this.cursorSize = 12;
        this.cursorSpeed = 0.25; // 提高光标跟随速度（0.25比0.15更跟手）

        this.init();
    }

    // 预加载照片颜色（切碎水果前调用）
    preloadPhotoColors(photoData) {
        if (!photoData || !photoData.src) return;
        if (this.photoColorCache.has(photoData.src)) return; // 已缓存

        const img = new Image();
        img.crossOrigin = 'Anonymous';
        const instanceId = this.instanceId;

        img.onload = () => {
            // 检查实例是否仍然有效
            if (!this.isInstanceValid()) {
                console.log(`preloadPhotoColors onload: 实例 ${instanceId} 已无效，跳过`);
                return;
            }
            const colors = this.extractColorsFromPhoto(img);
            this.photoColorCache.set(photoData.src, colors);
            console.log('Photo colors preloaded:', photoData.src);
        };
        img.onerror = () => {
            if (!this.isInstanceValid()) {
                console.log(`preloadPhotoColors onerror: 实例 ${instanceId} 已无效，跳过`);
                return;
            }
            // 使用默认颜色
            this.photoColorCache.set(photoData.src, [
                { r: 1, g: 0.8, b: 0.2 },
                { r: 1, g: 0.3, b: 0.1 },
                { r: 0.2, g: 0.8, b: 1 },
                { r: 0.8, g: 0.2, b: 1 }
            ]);
        };
        img.src = photoData.src;
    }

    init() {
        console.log('ThreeScene.init starting...');

        try {
            // 设置相机
            const aspect = window.innerWidth / window.innerHeight;
            this.camera = new THREE.PerspectiveCamera(75, aspect, 0.1, 1000);
            this.camera.position.z = 500;
            console.log('Camera created');

            // 设置渲染器
            console.log('Creating WebGL renderer...');
            this.renderer = new THREE.WebGLRenderer({
                canvas: this.canvas,
                antialias: true,
                alpha: true
            });
            console.log('WebGL renderer created');

            this.renderer.setSize(window.innerWidth, window.innerHeight);
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            this.renderer.setClearColor(0x000000, 0);

            // 添加灯光
            this.addLights();

            // 添加背景粒子
            this.addBackgroundParticles();

            // 初始化粒子光标
            this.initCursorTrail();

            // 窗口大小调整
            window.addEventListener('resize', () => this.onResize());

            console.log('ThreeScene.init complete');
        } catch (error) {
            console.error('ThreeScene init error:', error);
        }
    }

    // 初始化粒子光标拖尾系统
    initCursorTrail() {
        // 创建粒子几何体
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(this.maxTrailLength * 3);

        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

        // 创建渐变色材质
        const material = new THREE.PointsMaterial({
            size: this.cursorSize,
            vertexColors: true,
            transparent: true,
            opacity: 0.8,
            sizeAttenuation: true
        });

        // 添加颜色属性
        const colors = new Float32Array(this.maxTrailLength * 3);
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        this.cursorTrail = new THREE.Points(geometry, material);
        this.cursorTrail.visible = false;
        this.scene.add(this.cursorTrail);

        // 当前光标位置
        this.currentCursorPos = new THREE.Vector3(0, 0, 0);
        this.targetCursorPos = new THREE.Vector3(0, 0, 0);
    }

    // 更新光标位置
    updateCursor(x, y) {
        // 将屏幕坐标转换为3D坐标
        this.targetCursorPos.set(
            (x / window.innerWidth) * 2 - 1,
            -(y / window.innerHeight) * 2 + 1,
            0
        );
        this.targetCursorPos.unproject(this.camera);
        this.targetCursorPos.z = 0;

        this.cursorTrail.visible = true;
    }

    // 更新粒子拖尾
    updateCursorTrail() {
        if (!this.cursorTrail.visible) return;

        // 平滑移动到目标位置
        this.currentCursorPos.lerp(this.targetCursorPos, this.cursorSpeed);

        // 更新轨迹
        const positions = this.cursorTrail.geometry.attributes.position.array;
        const colors = this.cursorTrail.geometry.attributes.color.array;

        // 将当前位置加入轨迹开头
        for (let i = this.maxTrailLength - 1; i > 0; i--) {
            positions[i * 3] = positions[(i - 1) * 3];
            positions[i * 3 + 1] = positions[(i - 1) * 3 + 1];
            positions[i * 3 + 2] = positions[(i - 1) * 3 + 2];
        }

        // 设置当前位置
        positions[0] = this.currentCursorPos.x;
        positions[1] = this.currentCursorPos.y;
        positions[2] = this.currentCursorPos.z;

        // 设置渐变色（从亮到暗）
        for (let i = 0; i < this.maxTrailLength; i++) {
            const life = 1 - (i / this.maxTrailLength);
            const colorMix = life * 0.8 + 0.2;

            // 火焰/能量颜色渐变
            colors[i * 3] = 1.0 * colorMix;     // R
            colors[i * 3 + 1] = 0.5 * life;      // G
            colors[i * 3 + 2] = 0.2 * life;      // B
        }

        this.cursorTrail.geometry.attributes.position.needsUpdate = true;
        this.cursorTrail.geometry.attributes.color.needsUpdate = true;

        // 更新粒子大小效果
        const sizes = [];
        for (let i = 0; i < this.maxTrailLength; i++) {
            const life = 1 - (i / this.maxTrailLength);
            sizes.push(this.cursorSize * (0.3 + life * 0.7));
        }
    }

    addLights() {
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
        this.scene.add(ambientLight);

        const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8);
        directionalLight.position.set(100, 100, 100);
        this.scene.add(directionalLight);

        const pointLight = new THREE.PointLight(0xff6b6b, 0.5, 1000);
        pointLight.position.set(-200, 200, 200);
        this.scene.add(pointLight);
    }

    addBackgroundParticles() {
        const particleCount = 200;
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);

        for (let i = 0; i < particleCount * 3; i += 3) {
            positions[i] = (Math.random() - 0.5) * 2000;
            positions[i + 1] = (Math.random() - 0.5) * 2000;
            positions[i + 2] = (Math.random() - 0.5) * 1000 - 500;
        }

        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

        const material = new THREE.PointsMaterial({
            color: 0xffffff,
            size: 2,
            transparent: true,
            opacity: 0.3
        });

        this.backgroundParticles = new THREE.Points(geometry, material);
        this.scene.add(this.backgroundParticles);
    }

    // 水果颜色配置
    fruitColors = {
        apple: { r: 0.9, g: 0.2, b: 0.2 },
        orange: { r: 1.0, g: 0.6, b: 0.0 },
        watermelon: { r: 0.9, g: 0.3, b: 0.3 },
        lemon: { r: 1.0, g: 0.9, b: 0.2 },
        grape: { r: 0.5, g: 0.2, b: 0.8 },
        peach: { r: 1.0, g: 0.7, b: 0.5 },
        kiwi: { r: 0.4, g: 0.6, b: 0.3 },
        blueberry: { r: 0.3, g: 0.3, b: 0.7 }
    };

    // 获取水果主色
    getFruitDominantColor(fruit) {
        const type = fruit.userData.type;

        if (type === 'photo') {
            // 照片水果：取缓存的主导色
            const cachedColors = this.photoColorCache.get(fruit.userData.photoData?.src);
            if (cachedColors && cachedColors.length > 0) {
                // 返回主色
                const mainColor = cachedColors[0];
                return `rgb(${Math.round(mainColor.r * 255)}, ${Math.round(mainColor.g * 255)}, ${Math.round(mainColor.b * 255)})`;
            }
            return '#ffffff';
        } else {
            // 普通水果：使用预设颜色
            const color = this.fruitColors[type] || this.fruitColors.apple;
            return `rgb(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)})`;
        }
    }

    // 创建照片水果（粒子簇）
    createPhotoFruit(img, position, id, type = 'photo') {
        const particleCount = type === 'photo' ? 500 : 400;
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);
        const colors = new Float32Array(particleCount * 3);

        const fruitSize = type === 'photo' ? 80 + Math.random() * 30 : 50 + Math.random() * 20;

        let baseColors = [];

        if (type === 'photo') {
            // 从图片采样颜色
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, 64, 64);
            const imageData = ctx.getImageData(0, 0, 64, 64).data;

            // 提取图片的主要颜色
            for (let i = 0; i < particleCount; i++) {
                const angle = Math.random() * Math.PI * 2;
                const r = Math.random() * fruitSize;
                const imgX = Math.floor((Math.cos(angle) * 0.5 + 0.5) * 63);
                const imgY = Math.floor((Math.sin(angle) * 0.5 + 0.5) * 63);
                const pixelIndex = (imgY * 64 + imgX) * 4;
                baseColors.push({
                    r: imageData[pixelIndex] / 255,
                    g: imageData[pixelIndex + 1] / 255,
                    b: imageData[pixelIndex + 2] / 255
                });
            }
        } else {
            // 普通水果使用预设颜色
            const fruitColor = this.fruitColors[type] || this.fruitColors.apple;
            for (let i = 0; i < particleCount; i++) {
                const variation = 0.8 + Math.random() * 0.4;
                baseColors.push({
                    r: fruitColor.r * variation,
                    g: fruitColor.g * variation,
                    b: fruitColor.b * variation
                });
            }
        }

        for (let i = 0; i < particleCount; i++) {
            // 圆形分布 - 略微扁平的球形
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const r = Math.pow(Math.random(), 0.5) * fruitSize;

            positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
            positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
            positions[i * 3 + 2] = r * Math.cos(phi) * 0.5;

            colors[i * 3] = baseColors[i].r;
            colors[i * 3 + 1] = baseColors[i].g;
            colors[i * 3 + 2] = baseColors[i].b;
        }

        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        // 根据水果类型调整粒子大小
        const particleSize = type === 'photo' ? 8 : 6;

        const material = new THREE.PointsMaterial({
            size: particleSize,
            vertexColors: true,
            transparent: true,
            opacity: 0.9,
            sizeAttenuation: true
        });

        const particleSystem = new THREE.Points(geometry, material);
        particleSystem.position.copy(position);

        const baseVelocity = new THREE.Vector3(
            (Math.random() - 0.5) * 4,
            Math.random() * 3 + 4,
            (Math.random() - 0.5) * 2
        );

        particleSystem.userData = {
            id: id,
            type: type,
            baseVelocity: baseVelocity,      // 原始速度（用于恢复）
            velocity: baseVelocity.clone(),   // 当前速度
            rotationSpeed: new THREE.Vector3(
                (Math.random() - 0.5) * 0.05,
                (Math.random() - 0.5) * 0.05,
                (Math.random() - 0.5) * 0.05
            ),
            baseRotationSpeed: null,          // 原始旋转速度
            isCut: false,
            cutTimes: 0,
            hovering: false,                  // 是否悬浮中
            hoverTimer: 0                     // 悬浮计时器
        };

        this.scene.add(particleSystem);
        this.photoFruits.push(particleSystem);

        return particleSystem;
    }

    // 创建随机普通水果
    createRandomFruit(position) {
        const fruitTypes = ['apple', 'orange', 'watermelon', 'lemon', 'grape', 'peach', 'kiwi', 'blueberry'];
        const type = fruitTypes[Math.floor(Math.random() * fruitTypes.length)];
        const id = 'fruit_' + Date.now() + '_' + Math.random();

        const fruit = this.createPhotoFruit(null, position, id, type);
        fruit.userData.title = this.getFruitTitle(type);
        fruit.userData.description = '切开了美味的' + type + '！';
        fruit.userData.isNormalFruit = true;

        return fruit;
    }

    getFruitTitle(type) {
        const titles = {
            apple: '红苹果',
            orange: '甜橙子',
            watermelon: '西瓜',
            lemon: '柠檬',
            grape: '葡萄',
            peach: '桃子',
            kiwi: '猕猴桃',
            blueberry: '蓝莓'
        };
        return titles[type] || '水果';
    }

    // 检查是否还有活跃的粒子（在屏幕上）
    hasActiveParticles() {
        // 检查 photoReveals（照片展示动画）
        for (const reveal of this.photoReveals) {
            if (reveal.life > 0.3) return true; // 还有动画在进行
        }
        // 检查 extra fireworks（额外烟花）
        for (const particle of this.particles) {
            if (particle.userData.isExtraFirework && particle.userData.life > 0.2) {
                return true;
            }
        }
        return false;
    }

    // 创建爆炸粒子效果
    createExplosion(position, colors, direction) {
        const particleCount = 100;
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);
        const velocities = [];

        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] = position.x;
            positions[i * 3 + 1] = position.y;
            positions[i * 3 + 2] = position.z;

            velocities.push({
                x: direction.x * (0.5 + Math.random() * 2) + (Math.random() - 0.5) * 3,
                y: direction.y * (0.5 + Math.random() * 2) + (Math.random() - 0.5) * 3,
                z: direction.z * (0.5 + Math.random() * 2) + (Math.random() - 0.5) * 3
            });
        }

        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

        const material = new THREE.PointsMaterial({
            size: 10,
            vertexColors: true,
            transparent: true,
            opacity: 1
        });

        const explosion = new THREE.Points(geometry, material);
        explosion.userData = {
            velocities: velocities,
            life: 1.0
        };

        this.scene.add(explosion);
        this.particles.push(explosion);

        return explosion;
    }

    // 检测切割 - 使用线段碰撞检测（需要完整划过水果面积）
    checkCollision(handPosition, trail = []) {
        const collisionResults = [];

        // 如果没有轨迹数据，降级为点检测
        if (!trail || trail.length < 2) {
            return this.checkCollisionPoint(handPosition);
        }

        // 构建线段：从轨迹的最后一个点到当前位置
        const segments = [];
        for (let i = Math.max(0, trail.length - 5); i < trail.length - 1; i++) {
            segments.push({
                x1: trail[i].x,
                y1: trail[i].y,
                x2: trail[i + 1].x,
                y2: trail[i + 1].y
            });
        }
        // 添加当前位置到最后一个轨迹点的线段
        const lastTrail = trail[trail.length - 1];
        if (lastTrail) {
            segments.push({
                x1: lastTrail.x,
                y1: lastTrail.y,
                x2: handPosition.x,
                y2: handPosition.y
            });
        }

        // 遍历所有水果
        for (let i = this.photoFruits.length - 1; i >= 0; i--) {
            const fruit = this.photoFruits[i];
            if (fruit.userData.isCut) continue;

            // 投影到屏幕坐标
            const screenPos = fruit.position.clone();
            screenPos.project(this.camera);

            const screenX = (screenPos.x * 0.5 + 0.5) * window.innerWidth;
            const screenY = (-screenPos.y * 0.5 + 0.5) * window.innerHeight;

            // 水果半径（约80-100像素，基于fruitSize）
            const fruitRadius = 70;

            // 检查每个线段是否与水果相交
            let hasIntersection = false;
            for (const seg of segments) {
                if (this.lineCircleIntersect(
                    seg.x1, seg.y1, seg.x2, seg.y2,
                    screenX, screenY, fruitRadius
                )) {
                    hasIntersection = true;
                    break;
                }
            }

            if (hasIntersection) {
                console.log('Line collision detected!');
                fruit.userData.cutTimes++;
                // 获取水果主色
                const dominantColor = this.getFruitDominantColor(fruit);
                collisionResults.push({
                    fruit: fruit,
                    cutTimes: fruit.userData.cutTimes,
                    color: dominantColor
                });
            }
        }

        return collisionResults;
    }

    // 点碰撞检测（降级方案）
    checkCollisionPoint(handPosition) {
        const collisionResults = [];

        for (let i = this.photoFruits.length - 1; i >= 0; i--) {
            const fruit = this.photoFruits[i];
            if (fruit.userData.isCut) continue;

            const screenPos = fruit.position.clone();
            screenPos.project(this.camera);

            const screenX = (screenPos.x * 0.5 + 0.5) * window.innerWidth;
            const screenY = (-screenPos.y * 0.5 + 0.5) * window.innerHeight;

            const dx = handPosition.x - screenX;
            const dy = handPosition.y - screenY;
            const distance = Math.sqrt(dx * dx + dy * dy);

            // 点碰撞阈值
            if (distance < 50) {
                fruit.userData.cutTimes++;
                // 获取水果主色
                const dominantColor = this.getFruitDominantColor(fruit);
                collisionResults.push({
                    fruit: fruit,
                    cutTimes: fruit.userData.cutTimes,
                    color: dominantColor
                });
            }
        }

        return collisionResults;
    }

    // 线段与圆相交检测
    lineCircleIntersect(x1, y1, x2, y2, cx, cy, r) {
        // 检查端点是否在圆内
        const d1 = Math.sqrt((x1 - cx) ** 2 + (y1 - cy) ** 2);
        const d2 = Math.sqrt((x2 - cx) ** 2 + (y2 - cy) ** 2);
        if (d1 <= r || d2 <= r) return true;

        // 计算线段长度
        const len = Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
        if (len === 0) return false;

        // 计算圆心到线段的距离
        // 使用向量叉积公式
        const dot = ((cx - x1) * (x2 - x1) + (cy - y1) * (y2 - y1)) / (len * len);
        const closestX = x1 + dot * (x2 - x1);
        const closestY = y1 + dot * (y2 - y1);

        // 检查垂足是否在线段上
        if (dot < 0 || dot > 1) {
            // 垂足不在线段上，最近点是端点（已检查过）
            return false;
        }

        // 计算距离
        const dist = Math.sqrt((cx - closestX) ** 2 + (cy - closestY) ** 2);
        return dist <= r;
    }

    // 切割照片水果 - 支持多次切割
    cutFruit(fruit, cutDirection) {
        const colors = fruit.geometry.attributes.color.array;

        // 创建爆炸效果
        const explosion = this.createExplosion(
            fruit.position.clone(),
            colors,
            cutDirection
        );

        // 注意：cutTimes 已在 checkCollision 中增加，这里不再重复增加

        // 普通水果切3次完成，照片水果划到过就算完成
        const maxCuts = fruit.userData.type === 'photo' ? Infinity : 3;

        const wasFirstCut = fruit.userData.cutTimes === 1;
        const isFinalCut = fruit.userData.cutTimes >= maxCuts;
        const currentCombo = window.gameCombo || 0;

        // 如果是照片水果
        if (fruit.userData.photoData) {
            // 首次切中：创建预览并放大，标记为已划过
            if (wasFirstCut) {
                this.createPhotoPreview(fruit);
                fruit.userData.hasHit = true; // 标记已划过
            }

            // 每次切中都闪烁
            this.flashPhotoPreview(fruit.userData.id);

            // 连击 >= 10 且是5的倍数时触发烟花效果（避免过于频繁）
            if (currentCombo >= 10 && currentCombo % 5 === 0) {
                this.preloadPhotoColors(fruit.userData.photoData);
                this.createFireworkEffect(fruit);
            }

            // 照片不立即完成，等掉出屏幕才算完成（在边界检测中处理）
            this.triggerHover(fruit);
        } else {
            // 普通水果
            if (isFinalCut) {
                fruit.userData.isCut = true;
                this.scene.remove(fruit);
                this.photoFruits = this.photoFruits.filter(f => f !== fruit);
            } else {
                const scale = 1 - (fruit.userData.cutTimes / maxCuts) * 0.5;
                fruit.scale.setScalar(scale);
                this.triggerHover(fruit);
            }
        }

        return {
            explosion: explosion,
            colors: colors,
            cutTimes: fruit.userData.cutTimes,
            isFinalCut: isFinalCut
        };
    }

    // 检查实例是否仍然有效（未被销毁）
    isInstanceValid() {
        if (this.isCleanupCalled) {
            return false;
        }
        if (window.threeSceneInstances) {
            return window.threeSceneInstances.has(this.instanceId);
        }
        return true;
    }

    // 加载照片并获取尺寸比例
    loadPhotoWithRatio(src, onLoad) {
        const img = new Image();
        img.crossOrigin = 'Anonymous';

        // 保存实例ID用于回调
        const instanceId = this.instanceId;

        img.onload = () => {
            // 检查实例是否仍然有效
            if (!this.isInstanceValid()) {
                console.log(`loadPhotoWithRatio onload: 实例 ${instanceId} 已无效，跳过`);
                return;
            }
            // 如果已清理，不执行回调
            if (this.isCleanupCalled) {
                console.log('loadPhotoWithRatio onload: isCleanupCalled=true，跳过');
                return;
            }
            console.log(`loadPhotoWithRatio onload: 实例 ${instanceId} 继续`);
            onLoad(img.width, img.height);
        };
        img.onerror = () => {
            if (!this.isInstanceValid()) {
                console.log(`loadPhotoWithRatio onerror: 实例 ${instanceId} 已无效，跳过`);
                return;
            }
            if (this.isCleanupCalled) {
                console.log('loadPhotoWithRatio onerror: isCleanupCalled=true，跳过');
                return;
            }
            onLoad(1, 1); // 默认正方形
        };
        img.src = src;
    }

    // 创建照片预览（大图，首次切中时显示）
    createPhotoPreview(fruit) {
        const userData = fruit.userData;
        if (!userData.photoData || !userData.photoData.src) return;

        // 移除已存在的该水果预览
        this.removePhotoPreview(fruit.userData.id);

        const photoSrc = userData.photoData.src;
        const previewSize = 500; // 预览尺寸（放大的照片）

        this.loadPhotoWithRatio(photoSrc, (width, height) => {
            const photoAspect = width / height;
            let planeWidth, planeHeight;

            if (photoAspect > 1) {
                planeWidth = previewSize;
                planeHeight = previewSize / photoAspect;
            } else {
                planeHeight = previewSize;
                planeWidth = previewSize * photoAspect;
            }

            const texture = new THREE.TextureLoader().load(photoSrc);
            const material = new THREE.MeshBasicMaterial({
                map: texture,
                transparent: true,
                opacity: 0,
                side: THREE.DoubleSide
            });

            const mesh = new THREE.Mesh(
                new THREE.PlaneGeometry(planeWidth, planeHeight),
                material
            );
            mesh.position.copy(fruit.position);
            mesh.position.z = 50; // 放在前景
            this.scene.add(mesh);

            this.photoPreviews.push({
                mesh: mesh,
                fruitId: fruit.userData.id,
                targetPosition: fruit.position.clone(),
                opacity: 0,
                scale: 0.1, // 从小开始放大
                flashIntensity: 0,
                lastCutTimes: userData.cutTimes,
                isExpanding: false,
                expandProgress: 0
            });
        });
    }

    // 移除照片预览
    removePhotoPreview(fruitId) {
        const idx = this.photoPreviews.findIndex(p => p.fruitId === fruitId);
        if (idx > -1) {
            this.scene.remove(this.photoPreviews[idx].mesh);
            this.photoPreviews.splice(idx, 1);
        }
    }

    // 闪烁照片预览（连击时调用）
    flashPhotoPreview(fruitId) {
        const preview = this.photoPreviews.find(p => p.fruitId === fruitId);
        if (preview) {
            preview.flashIntensity = 1;
        }
    }

    // 创建照片展示效果 - 半透明放大后消失（保持比例）
    createPhotoRevealEffect(fruit, isFirework = false) {
        const userData = fruit.userData;
        if (!userData.photoData || !userData.photoData.src) return;

        const photoSrc = userData.photoData.src;
        const photoId = userData.photoData.id;

        // 防止重复创建：检查该照片是否已经掉落展示过
        if (this.droppedRevealedPhotoIds.has(photoId)) {
            console.log(`createPhotoRevealEffect 跳过: photoId=${photoId} 已展示过`);
            return;
        }

        console.log(`createPhotoRevealEffect 开始: photoId=${photoId}, isFirework=${isFirework}, 当前时间=${Date.now()}`);

        const maxWidth = 700;
        const maxHeight = 700;

        // 加载照片获取比例
        this.loadPhotoWithRatio(photoSrc, (width, height) => {
            if (!this.isInstanceValid()) {
                console.log(`createPhotoRevealEffect onload: 实例无效，跳过 photoId=${photoId}`);
                return;
            }
            if (this.isCleanupCalled) {
                console.log(`createPhotoRevealEffect onload: isCleanupCalled=true，跳过 photoId=${photoId}`);
                return;
            }

            console.log(`createPhotoRevealEffect onload 完成: photoId=${photoId}`);
            const photoAspect = width / height;
            let planeWidth, planeHeight;

            if (photoAspect > 1) {
                // 宽图
                planeWidth = maxWidth;
                planeHeight = maxWidth / photoAspect;
            } else {
                // 高图或正方形
                planeHeight = maxHeight;
                planeWidth = maxHeight * photoAspect;
            }

            const texture = new THREE.TextureLoader().load(photoSrc);
            const geometry = new THREE.PlaneGeometry(planeWidth, planeHeight);
            const material = new THREE.MeshBasicMaterial({
                map: texture,
                transparent: true,
                opacity: 0,
                side: THREE.DoubleSide
            });

            const mesh = new THREE.Mesh(geometry, material);
            mesh.position.set(0, 0, 100);
            this.scene.add(mesh);

            // 标记该照片已展示过（防止掉落时重复）
            this.droppedRevealedPhotoIds.add(photoId);

            this.photoReveals.push({
                mesh: mesh,
                life: 1.0,
                maxScale: 1.0,
                isFirework: isFirework,
                photoData: userData.photoData
            });
        });
    }

    // 创建烟花效果 - 照片放大+缩小+粒子炸裂 合并为一个流畅动画
    createFireworkEffect(fruit, fromDrop = false) {
        const userData = fruit.userData;
        if (!userData.photoData || !userData.photoData.src) return;

        const startPos = fruit.position.clone();
        const photoSrc = userData.photoData.src;
        const photoId = userData.photoData.id;
        const maxWidth = 700;
        const maxHeight = 700;

        console.log(`createFireworkEffect 开始: photoId=${photoId}, fromDrop=${fromDrop}, 当前时间=${Date.now()}`);

        // 获取预加载的颜色（如果没有则使用默认颜色）
        let cachedColors = this.photoColorCache.get(photoSrc);
        if (!cachedColors) {
            cachedColors = [
                { r: 1, g: 0.8, b: 0.2 },
                { r: 1, g: 0.3, b: 0.1 },
                { r: 0.2, g: 0.8, b: 1 },
                { r: 0.8, g: 0.2, b: 1 }
            ];
        }

        // 加载照片获取比例
        const isFromDrop = fromDrop; // 保存到闭包
        this.loadPhotoWithRatio(photoSrc, (width, height) => {
            // 最终检查：确保实例仍然有效且游戏未结束
            if (!this.isInstanceValid()) {
                console.log(`createFireworkEffect onload: 实例无效，跳过 photoId=${photoId}`);
                return;
            }
            if (this.isCleanupCalled) {
                console.log(`createFireworkEffect onload: isCleanupCalled=true，跳过 photoId=${photoId}`);
                return;
            }

            // 如果是掉落触发的，检查是否已展示过
            if (isFromDrop && this.droppedRevealedPhotoIds.has(photoId)) {
                console.log(`createFireworkEffect onload 跳过: photoId=${photoId} 掉落已展示过`);
                return;
            }

            console.log(`createFireworkEffect onload 完成: photoId=${photoId}, 尺寸=${width}x${height}`);
            const photoAspect = width / height;
            let planeWidth, planeHeight;

            if (photoAspect > 1) {
                planeWidth = maxWidth;
                planeHeight = maxWidth / photoAspect;
            } else {
                planeHeight = maxHeight;
                planeWidth = maxHeight * photoAspect;
            }

            const texture = new THREE.TextureLoader().load(photoSrc);
            const geometry = new THREE.PlaneGeometry(planeWidth, planeHeight);
            const material = new THREE.MeshBasicMaterial({
                map: texture,
                transparent: true,
                opacity: 0,
                side: THREE.DoubleSide
            });

            const mesh = new THREE.Mesh(geometry, material);
            mesh.position.set(0, 0, 100);
            mesh.scale.set(0.1, 0.1, 1); // 从小开始
            this.scene.add(mesh);

            // 标记该照片已展示过（防止掉落时重复）
            this.droppedRevealedPhotoIds.add(photoId);

            // 创建粒子系统（立即创建，初始隐藏）
            const particleCount = 400;
            const particleGeometry = new THREE.BufferGeometry();
            const particlePositions = new Float32Array(particleCount * 3);
            const particleSizes = new Float32Array(particleCount);
            const particleColors = new Float32Array(particleCount * 3);
            const velocities = [];

            for (let i = 0; i < particleCount; i++) {
                // 粒子从照片中心出发
                particlePositions[i * 3] = 0;
                particlePositions[i * 3 + 1] = 0;
                particlePositions[i * 3 + 2] = 120;

                const theta = Math.random() * Math.PI * 2;
                const phi = Math.random() * Math.PI;
                const speed = 8 + Math.random() * 12;

                velocities.push({
                    x: Math.sin(phi) * Math.cos(theta) * speed,
                    y: Math.sin(phi) * Math.sin(theta) * speed,
                    z: Math.cos(phi) * speed * 0.2,
                    gravity: 0.15 + Math.random() * 0.1
                });

                particleSizes[i] = 4 + Math.random() * 6;
                const color = cachedColors[i % cachedColors.length];
                particleColors[i * 3] = color.r;
                particleColors[i * 3 + 1] = color.g;
                particleColors[i * 3 + 2] = color.b;
            }

            particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
            particleGeometry.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
            particleGeometry.setAttribute('size', new THREE.BufferAttribute(particleSizes, 1));

            const particleMaterial = new THREE.PointsMaterial({
                size: 4,
                vertexColors: true,
                transparent: true,
                opacity: 0,
                sizeAttenuation: true
            });

            const particles = new THREE.Points(particleGeometry, particleMaterial);
            particles.userData = {
                velocities: velocities,
                explosionProgress: 0,
                isPhotoFirework: true
            };
            this.scene.add(particles);

            // 创建统一的动画对象
            const photoReveal = {
                mesh: mesh,
                particles: particles,
                life: 1.0,
                phase: 'expand',      // expand -> shrink-explode -> fade
                photoSrc: photoSrc,
                startPos: startPos,
                planeWidth: planeWidth,
                planeHeight: planeHeight,
                maxOpacity: 0.9,
                hasStartedExploding: false
            };
            this.photoReveals.push(photoReveal);

            // 播放烟花音效
            if (window.soundManager) {
                window.soundManager.playFireworkSound();
            }

            // 创建满屏额外烟花（2-4个，随机位置）
            const extraFireworks = 2 + Math.floor(Math.random() * 3);
            for (let i = 0; i < extraFireworks; i++) {
                const timeoutId = setTimeout(() => {
                    if (this.isCleanupCalled) return;
                    const randomX = (Math.random() - 0.5) * window.innerWidth * 0.6;
                    const randomY = (Math.random() - 0.5) * window.innerHeight * 0.4;
                    const randomPos = new THREE.Vector3(randomX, randomY, 50);
                    this.createExtraFirework(randomPos, cachedColors);
                }, 100 + i * 150); // 错开时间
                this.pendingTimeouts.push(timeoutId);
            }
        });
    }

    // 创建额外满屏烟花 - 更像真实烟花
    createExtraFirework(startPos, colors) {
        if (this.isCleanupCalled) return;

        const particleCount = 150;
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);
        const velocities = [];
        const particleColors = new Float32Array(particleCount * 3);

        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] = startPos.x;
            positions[i * 3 + 1] = startPos.y;
            positions[i * 3 + 2] = startPos.z;

            // 真实烟花：向四周 + 向下的抛物线效果
            const angle = Math.random() * Math.PI * 2;
            const spread = Math.random() * Math.PI * 0.8; // 只向下半球扩散
            const speed = 8 + Math.random() * 12;

            // 初始向上喷射，然后散开
            const initialUp = 2 + Math.random() * 8;
            velocities.push({
                x: Math.cos(angle) * speed * (0.5 + Math.random() * 0.5),
                y: initialUp - Math.sin(spread) * speed * 0.3, // 初始向上
                z: Math.sin(angle) * speed * (0.5 + Math.random() * 0.5),
                gravity: 0.2 + Math.random() * 0.15 // 较强的重力，让下落更明显
            });

            // 颜色从照片颜色中选
            const color = colors[i % colors.length];
            particleColors[i * 3] = color.r;
            particleColors[i * 3 + 1] = color.g;
            particleColors[i * 3 + 2] = color.b;
        }

        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));

        const material = new THREE.PointsMaterial({
            size: 6,
            vertexColors: true,
            transparent: true,
            opacity: 0.9,
            sizeAttenuation: true
        });

        const particles = new THREE.Points(geometry, material);
        particles.userData = {
            velocities: velocities,
            life: 1.0,
            isExtraFirework: true
        };

        this.scene.add(particles);
        this.particles.push(particles);
    }

    // 创建照片烟花粒子（异步加载颜色）
    createPhotoFirework(startPos, photoSrc) {
        const img = new Image();
        img.crossOrigin = 'Anonymous';
        img.onload = () => {
            const colors = this.extractColorsFromPhoto(img);
            // 缓存起来
            this.photoColorCache.set(photoSrc, colors);
            // 800ms 后创建烟花（等待照片展示）
            const timeoutId = setTimeout(() => {
                if (this.isCleanupCalled) return;
                this.doCreateFirework(startPos, colors, photoSrc);
            }, 800);
            this.pendingTimeouts.push(timeoutId);
        };
        img.onerror = () => {
            const timeoutId = setTimeout(() => {
                if (this.isCleanupCalled) return;
                this.doCreateFirework(startPos, [], photoSrc);
            }, 800);
            this.pendingTimeouts.push(timeoutId);
        };
        img.src = photoSrc;
    }

    // 实际创建烟花粒子
    doCreateFirework(startPos, colors, photoSrc) {
        if (this.isCleanupCalled) return;

        const particleCount = 400; // 更多粒子
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);
        const sizes = new Float32Array(particleCount);
        const colorsArray = new Float32Array(particleCount * 3);
        const velocities = [];

        for (let i = 0; i < particleCount; i++) {
            // 从屏幕中心炸开
            positions[i * 3] = 0;
            positions[i * 3 + 1] = 0;
            positions[i * 3 + 2] = 120;

            // 烟花效果：初始高速 + 向四周 + 重力
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.random() * Math.PI;
            const speed = 8 + Math.random() * 12; // 更高的初始速度

            velocities.push({
                x: Math.sin(phi) * Math.cos(theta) * speed,
                y: Math.sin(phi) * Math.sin(theta) * speed,
                z: Math.cos(phi) * speed * 0.2,
                // 额外的重力加速度
                gravity: 0.15 + Math.random() * 0.1
            });

            // 更小的粒子
            sizes[i] = 4 + Math.random() * 6;

            // 使用照片颜色
            const color = colors[i % Math.max(colors.length, 1)] || { r: 1, g: 0.8, b: 0.2 };
            colorsArray[i * 3] = color.r;
            colorsArray[i * 3 + 1] = color.g;
            colorsArray[i * 3 + 2] = color.b;
        }

        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colorsArray, 3));
        geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

        // 使用 ShaderMaterial 支持大小变化
        const material = new THREE.PointsMaterial({
            size: 4,
            vertexColors: true,
            transparent: true,
            opacity: 0,
            sizeAttenuation: true
        });

        const particles = new THREE.Points(geometry, material);
        particles.userData = {
            velocities: velocities,
            life: 1.0,
            isPhotoFirework: true,
            photoSrc: photoSrc,
            hasExploded: false,
            explosionProgress: 0
        };

        this.scene.add(particles);

        this.photoReveals.push({
            mesh: particles,
            life: 1.0,
            isPhotoFirework: true,
            photoSrc: photoSrc,
            startPos: startPos
        });

        // 播放烟花音效
        if (window.soundManager) {
            window.soundManager.playFireworkSound();
        }
    }

    // 从照片提取多个颜色（用于烟花）
    extractColorsFromPhoto(img) {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 32;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, 32, 32);

        const imageData = ctx.getImageData(0, 0, 32, 32).data;
        const colors = [];

        // 采样多个区域
        for (let y = 0; y < 4; y++) {
            for (let x = 0; x < 4; x++) {
                const idx = ((y * 8 + 4) * 32 + (x * 8 + 4)) * 4;
                colors.push({
                    r: imageData[idx] / 255,
                    g: imageData[idx + 1] / 255,
                    b: imageData[idx + 2] / 255
                });
            }
        }
        return colors;
    }

    // 从照片提取主色调（保留用于其他功能）
    extractColorFromPhoto(src) {
        return new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'Anonymous';
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = 32;
                canvas.height = 32;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, 32, 32);

                const imageData = ctx.getImageData(0, 0, 32, 32).data;
                let r = 0, g = 0, b = 0;

                // 采样中心区域
                for (let i = 8; i < 24; i += 4) {
                    for (let j = 8; j < 24; j += 4) {
                        const idx = (j * 32 + i) * 4;
                        r += imageData[idx];
                        g += imageData[idx + 1];
                        b += imageData[idx + 2];
                    }
                }

                const count = 64;
                resolve({
                    r: r / count / 255,
                    g: g / count / 255,
                    b: b / count / 255
                });
            };
            img.onerror = () => {
                resolve({ r: 1, g: 0.5, b: 0 });
            };
            img.src = src;
        });
    }

    // 清理所有照片效果（游戏结束时调用）- 只清理 pendingTimeouts，其他由 clear() 处理
    cleanupPhotoEffects() {
        // 强制清理：即使之前已经清理过，也重新清理
        // 这是为了处理刷新页面后残留的旧实例
        this.isCleanupCalled = true;
        console.log(`cleanupPhotoEffects: 实例 ${this.instanceId} 设置 isCleanupCalled = true (旧实例清理)`);

        // 从全局实例映射中移除，标记为无效（也要清理其他可能存在的旧实例）
        if (window.threeSceneInstances) {
            // 清理所有其他旧实例（只保留当前实例）
            const currentId = this.instanceId;
            for (const [id, instance] of window.threeSceneInstances) {
                if (id !== currentId) {
                    console.log(`cleanupPhotoEffects: 清理旧实例 ${id}`);
                    instance.isCleanupCalled = true;
                    // 清理该旧实例的 timeouts
                    for (const timeoutId of instance.pendingTimeouts) {
                        clearTimeout(timeoutId);
                    }
                    instance.pendingTimeouts = [];
                }
            }
            window.threeSceneInstances.delete(currentId);
            console.log(`cleanupPhotoEffects: 从全局映射中移除当前实例 ${currentId}`);
        }

        // 清理所有待执行的 timeout
        console.log('清理 pendingTimeouts，数量:', this.pendingTimeouts.length);
        for (const timeoutId of this.pendingTimeouts) {
            clearTimeout(timeoutId);
        }
        this.pendingTimeouts = [];

        // 清空已展示照片ID集合
        this.droppedRevealedPhotoIds.clear();
    }

    // 触发悬浮效果
    triggerHover(fruit) {
        const userData = fruit.userData;

        // 保存原始速度和旋转速度
        if (!userData.baseRotationSpeed) {
            userData.baseRotationSpeed = userData.rotationSpeed.clone();
        }

        // 悬浮状态：速度大幅降低，向上浮动
        userData.velocity.set(
            (Math.random() - 0.5) * 0.5,   // 几乎没有水平移动
            1,                              // 向上浮动
            (Math.random() - 0.5) * 0.5
        );
        userData.rotationSpeed.multiplyScalar(0.3);  // 慢速旋转

        userData.hovering = true;
        userData.hoverTimer = 60;  // 悬浮约1秒（60帧）
    }

    update() {
        // 如果已清理，不执行更新
        if (this.isCleanupCalled) {
            return;
        }

        try {
            const delta = this.clock.getDelta();

            // 更新背景粒子
            if (this.backgroundParticles) {
                this.backgroundParticles.rotation.y += 0.001;
            }

            // 更新粒子光标拖尾
            this.updateCursorTrail();

            // 更新照片水果
            this.photoFruits.forEach(fruit => {
                const userData = fruit.userData;

                // 处理悬浮状态
                if (userData.hovering) {
                    userData.hoverTimer--;

                    // 悬浮结束时，恢复正常运动
                    if (userData.hoverTimer <= 0) {
                        userData.hovering = false;
                        // 恢复基础速度，但保留向下的趋势
                        userData.velocity.set(
                            (Math.random() - 0.5) * 3,
                            -2,
                            (Math.random() - 0.5) * 2
                        );
                        // 恢复旋转速度
                        if (userData.baseRotationSpeed) {
                            userData.rotationSpeed = userData.baseRotationSpeed.clone();
                        }
                    }
                }

                // 正常物理运动
                fruit.position.add(userData.velocity);
                fruit.rotation.x += userData.rotationSpeed.x;
                fruit.rotation.y += userData.rotationSpeed.y;
                fruit.rotation.z += userData.rotationSpeed.z;

                // 悬浮时不应用重力，正常时应用
                if (!userData.hovering) {
                    userData.velocity.y -= 0.015;
                }

                // 边界检测 - 只在非常远的地方才移除（允许掉落时继续切割）
                if (fruit.position.y < -window.innerHeight / 2 - 300) {
                    // 如果是照片水果且曾被划到过，触发展开效果
                    if (fruit.userData.photoData && fruit.userData.hasHit && !fruit.userData.revealTriggered) {
                        fruit.userData.isCut = true;
                        fruit.userData.revealTriggered = true;  // 防止重复触发

                        // 找到预览并启动展开动画
                        const preview = this.photoPreviews.find(p => p.fruitId === fruit.userData.id);
                        if (preview) {
                            preview.isExpanding = true;
                            preview.cutTimes = fruit.userData.cutTimes;

                            // 停留时间
                            const stayDuration = 500 + (fruit.userData.cutTimes - 1) * 300;
                            const photoId = fruit.userData.photoData?.id;
                            const cutTimes = fruit.userData.cutTimes;

                            console.log(`[setTimeout 计划] photoId=${photoId}, stayDuration=${stayDuration}ms, cutTimes=${cutTimes}, 当前时间=${Date.now()}`);

                            // 保存 timeout ID 以便清理
                            const timeoutId = setTimeout(() => {
                                console.log(`[setTimeout 触发] photoId=${photoId}, isCleanupCalled=${this.isCleanupCalled}, 当前时间=${Date.now()}`);
                                // 检查是否已清理，如果是则不执行
                                if (this.isCleanupCalled) {
                                    console.log(`[setTimeout 跳过] photoId=${photoId}, 已清理`);
                                    return;
                                }

                                // 立即标记为已展示，防止多个 setTimeout 重复触发
                                if (this.droppedRevealedPhotoIds.has(photoId)) {
                                    console.log(`[setTimeout 跳过] photoId=${photoId} 已被展示过`);
                                    this.removePhotoPreview(fruit.userData.id);
                                    return;
                                }
                                this.droppedRevealedPhotoIds.add(photoId);

                                // 掉出屏幕后直接用预览展开效果，不再检查 combo
                                // 烟花效果已在切割时触发过了
                                console.log(`[setTimeout 执行] photoId=${photoId}, 使用预览展开效果`);
                                this.preloadPhotoColors(fruit.userData.photoData);
                                this.createPhotoRevealEffect(fruit, false);
                                if (window.soundManager) {
                                    window.soundManager.playPhotoRevealSound();
                                }

                                this.removePhotoPreview(fruit.userData.id);
                            }, stayDuration);

                            this.pendingTimeouts.push(timeoutId);
                        } else {
                            // 没有预览时直接创建效果（用展开效果，不用烟花）
                            // 烟花效果已在切割 combo >= 10 时触发过了
                            const photoId = fruit.userData.photoData?.id;
                            // 立即标记为已展示，防止重复
                            if (this.droppedRevealedPhotoIds.has(photoId)) {
                                console.log(`[else 分支 跳过] photoId=${photoId} 已被展示过`);
                            } else {
                                this.droppedRevealedPhotoIds.add(photoId);
                                console.log(`[else 分支] photoId=${photoId}, 使用展开效果`);
                                this.preloadPhotoColors(fruit.userData.photoData);
                                this.createPhotoRevealEffect(fruit, false);
                                if (window.soundManager) {
                                    window.soundManager.playPhotoRevealSound();
                                }
                            }
                        }
                    } else if (fruit.userData.photoData && !fruit.userData.hasHit) {
                        // 照片从未被划到过，移除预览（全照片模式下会重新出现）
                        this.removePhotoPreview(fruit.userData.id);
                    }

                    // 移除水果（已完成或不需要继续）
                    this.scene.remove(fruit);
                    this.photoFruits = this.photoFruits.filter(f => f !== fruit);
                }
            });

            // 更新爆炸粒子
            for (let i = this.particles.length - 1; i >= 0; i--) {
                const explosion = this.particles[i];
                const positions = explosion.geometry.attributes.position.array;
                const velocities = explosion.userData.velocities;

                for (let j = 0; j < velocities.length; j++) {
                    positions[j * 3] += velocities[j].x;
                    positions[j * 3 + 1] += velocities[j].y;
                    positions[j * 3 + 2] += velocities[j].z;

                    // 使用保存的重力值
                    const gravity = velocities[j].gravity || 0.1;
                    velocities[j].y -= gravity;
                }

                explosion.geometry.attributes.position.needsUpdate = true;

                // 淡出
                explosion.userData.life -= 0.02;
                explosion.material.opacity = explosion.userData.life;

                if (explosion.userData.life <= 0) {
                    this.scene.remove(explosion);
                    this.particles.splice(i, 1);
                }
            }

            // 更新照片预览
            for (let i = this.photoPreviews.length - 1; i >= 0; i--) {
                const preview = this.photoPreviews[i];
                const mesh = preview.mesh;

                // 找到对应的水果，更新目标位置
                const fruit = this.photoFruits.find(f => f.userData.id === preview.fruitId);
                if (!preview.isExpanding) {
                    if (fruit) {
                        // 水果还在屏幕内，跟随移动
                        preview.targetPosition.copy(fruit.position);
                    }
                    // 水果掉出屏幕后，保持最后位置不动
                }

                // 平滑移动到目标位置
                mesh.position.x += (preview.targetPosition.x - mesh.position.x) * 0.1;
                mesh.position.y += (preview.targetPosition.y - mesh.position.y) * 0.1;
                mesh.position.z = 50; // 保持在前景

                // 渐显效果
                if (preview.opacity < 0.9) {
                    preview.opacity += 0.08;
                    mesh.material.opacity = Math.min(preview.opacity, 0.9);
                }

                // 闪烁效果衰减
                if (preview.flashIntensity > 0) {
                    preview.flashIntensity -= 0.08;
                    mesh.material.opacity = Math.min(1, preview.opacity + preview.flashIntensity * 0.5);
                }

                // 放大动画（首次切中后逐渐放大到正常尺寸）
                if (!preview.isExpanding) {
                    // 目标尺寸从 0.1 逐渐增加到 1.0
                    if (preview.scale < 1.0) {
                        preview.scale = Math.min(1.0, preview.scale + 0.05);
                    }
                    mesh.scale.setScalar(preview.scale);

                    // 切中时的脉冲效果
                    if (preview.flashIntensity > 0.5) {
                        mesh.scale.setScalar(preview.scale * 1.1);
                    }
                }

                // 展开动画（最后炸开）
                if (preview.isExpanding) {
                    preview.expandProgress += 0.02;

                    // 放大效果
                    const expandScale = 1.0 + preview.expandProgress * 0.3;
                    mesh.scale.setScalar(expandScale);

                    // 渐隐效果（最后消失）
                    if (preview.expandProgress > 0.8) {
                        mesh.material.opacity = (1 - preview.expandProgress) * preview.opacity;
                    }
                }
            }

            // 更新照片展示效果（不影响游戏）
            for (let i = this.photoReveals.length - 1; i >= 0; i--) {
                const reveal = this.photoReveals[i];
                const mesh = reveal.mesh;

                // ========== 烟花效果：照片放大+缩小+粒子炸裂 统一动画 ==========
                if (reveal.phase === 'expand' || reveal.phase === 'shrink-explode') {
                    const meshMaterial = mesh.material;
                    const particles = reveal.particles;

                    if (reveal.phase === 'expand') {
                        // 阶段1：照片放大 (0-800ms)
                        reveal.life -= 0.025;
                        const progress = Math.min(1 - reveal.life, 1); // 0-1

                        // 照片放大：0.1 -> 1.0
                        const scale = 0.1 + progress * 0.9;
                        mesh.scale.set(scale, scale, 1);

                        // 立即100%显示，不淡入
                        meshMaterial.opacity = reveal.maxOpacity;

                        // 800ms后进入下一阶段
                        if (progress >= 1.0) {
                            reveal.phase = 'shrink-explode';
                            reveal.life = 1.0;
                        }
                    } else if (reveal.phase === 'shrink-explode') {
                        // 阶段2：照片缩小 + 粒子炸裂 (800-1200ms)
                        reveal.life -= 0.025;
                        const progress = Math.min(1 - reveal.life, 1); // 0-1

                        // 照片缩小：1.0 -> 0
                        const scale = 1.0 - progress;
                        mesh.scale.set(scale, scale, 1);

                        // 照片淡出
                        meshMaterial.opacity = reveal.maxOpacity * (1 - progress);

                        // 粒子开始爆炸（逐渐显现）
                        if (progress > 0.1 && particles.material.opacity < 0.9) {
                            particles.material.opacity = Math.min((progress - 0.1) * 2, 0.9);
                        }

                        // 粒子运动
                        if (particles.userData.isPhotoFirework) {
                            const pPositions = particles.geometry.attributes.position.array;
                            const pVelocities = particles.userData.velocities;
                            particles.userData.explosionProgress += 0.025;

                            const gravityEffect = Math.min(particles.userData.explosionProgress * 0.5, 1);

                            for (let j = 0; j < pVelocities.length; j++) {
                                const vel = pVelocities[j];
                                pPositions[j * 3] += vel.x;
                                pPositions[j * 3 + 1] += vel.y;
                                pPositions[j * 3 + 2] += vel.z;
                                vel.y -= vel.gravity * gravityEffect;
                                vel.x *= 0.96;
                                vel.y *= 0.98;
                                vel.z *= 0.96;
                            }
                            particles.geometry.attributes.position.needsUpdate = true;
                        }

                        // 400ms后进入淡出阶段
                        if (progress >= 1.0) {
                            reveal.phase = 'fade';
                            reveal.life = 0.6;
                        }
                    }
                } else if (reveal.phase === 'fade') {
                    // 阶段3：粒子继续运动并淡出
                    reveal.life -= 0.015;

                    if (reveal.particles && reveal.particles.userData.isPhotoFirework) {
                        const particles = reveal.particles;
                        const pPositions = particles.geometry.attributes.position.array;
                        const pVelocities = particles.userData.velocities;
                        particles.userData.explosionProgress += 0.02;

                        const gravityEffect = Math.min(particles.userData.explosionProgress * 0.5, 1);

                        for (let j = 0; j < pVelocities.length; j++) {
                            const vel = pVelocities[j];
                            pPositions[j * 3] += vel.x;
                            pPositions[j * 3 + 1] += vel.y;
                            pPositions[j * 3 + 2] += vel.z;
                            vel.y -= vel.gravity * gravityEffect;
                            vel.x *= 0.96;
                            vel.y *= 0.98;
                            vel.z *= 0.96;
                        }
                        particles.geometry.attributes.position.needsUpdate = true;

                        // 粒子淡出
                        particles.material.opacity = reveal.life * 0.8;
                    }

                    // 隐藏照片
                    reveal.mesh.visible = false;

                    if (reveal.life <= 0) {
                        // 清理
                        this.scene.remove(reveal.mesh);
                        if (reveal.mesh.material.map) reveal.mesh.material.map.dispose();
                        reveal.mesh.material.dispose();
                        if (reveal.particles) {
                            this.scene.remove(reveal.particles);
                            if (reveal.particles.geometry) reveal.particles.geometry.dispose();
                            if (reveal.particles.material) reveal.particles.material.dispose();
                        }
                        this.photoReveals.splice(i, 1);
                    }
                } else if (reveal.phase === 'expand' && reveal.isPhotoFirework) {
                    // 旧版兼容：独立的粒子烟花
                    reveal.life -= 0.02;

                    // 粒子淡入
                    if (mesh.material.opacity < 0.9) {
                        mesh.material.opacity += 0.1;
                    }

                    // 粒子运动
                    if (mesh.userData.isPhotoFirework) {
                        const positions = mesh.geometry.attributes.position.array;
                        const velocities = mesh.userData.velocities;

                        mesh.userData.explosionProgress += 0.02;

                        for (let j = 0; j < velocities.length; j++) {
                            const vel = velocities[j];
                            const gravityEffect = Math.min(mesh.userData.explosionProgress * 0.5, 1);
                            positions[j * 3] += vel.x;
                            positions[j * 3 + 1] += vel.y;
                            positions[j * 3 + 2] += vel.z;
                            vel.y -= vel.gravity * gravityEffect;
                            vel.x *= 0.96;
                            vel.y *= 0.98;
                            vel.z *= 0.96;
                        }
                        mesh.geometry.attributes.position.needsUpdate = true;
                    }

                    reveal.life -= 0.012;
                    mesh.material.opacity = reveal.life * 0.8;

                    if (reveal.life <= 0) {
                        this.scene.remove(mesh);
                        mesh.geometry.dispose();
                        mesh.material.dispose();
                        this.photoReveals.splice(i, 1);
                    }
                } else if (reveal.phase === 'expand') {
                    // ========== 烟花照片放大阶段 ==========
                    reveal.life -= 0.03;

                    const progress = 1 - reveal.life / 0.7;
                    mesh.material.opacity = Math.min(progress * 0.9, 0.9);

                    if (reveal.life <= 0) {
                        reveal.phase = 'wait';
                        reveal.life = 0.3;
                    }
                } else if (reveal.phase === 'wait') {
                    // ========== 照片等待阶段 ==========
                    reveal.life -= 0.03;
                    mesh.material.opacity = 0.7;

                    if (reveal.life <= 0) {
                        reveal.phase = 'fade';
                        reveal.life = 0.5;
                    }
                } else if (mesh.material.opacity !== undefined && mesh.material.map) {
                    // ========== 普通照片全屏效果 ==========
                    reveal.life -= 0.012;

                    if (reveal.life > 0.7) {
                        const progress = (1.0 - reveal.life) / 0.3;
                        mesh.material.opacity = progress * 0.9;
                    } else if (reveal.life > 0.3) {
                        mesh.material.opacity = 0.7;
                    } else {
                        const progress = reveal.life / 0.3;
                        mesh.material.opacity = 0.7 * progress;
                    }

                    if (reveal.life <= 0) {
                        this.scene.remove(mesh);
                        if (mesh.material.map) mesh.material.map.dispose();
                        mesh.material.dispose();
                        this.photoReveals.splice(i, 1);
                    }
                } else {
                    // 其他效果
                    reveal.life -= 0.02;
                    if (reveal.life <= 0) {
                        this.scene.remove(mesh);
                        if (mesh.material.map) mesh.material.map.dispose();
                        mesh.material.dispose();
                        this.photoReveals.splice(i, 1);
                    }
                }
            }

            // 渲染
            this.renderer.render(this.scene, this.camera);
        } catch (error) {
            console.error('ThreeScene update error:', error);
        }
    }

    onResize() {
        const width = window.innerWidth;
        const height = window.innerHeight;

        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
    }

    getCutCount() {
        return this.photoFruits.filter(f => f.userData.isCut).length;
    }

    getTotalFruits() {
        return this.photoFruits.length;
    }

    clear() {
        // 清理所有照片水果
        this.photoFruits.forEach(fruit => this.scene.remove(fruit));
        this.photoFruits = [];

        // 清理所有粒子
        this.particles.forEach(p => this.scene.remove(p));
        this.particles = [];

        // 清理所有照片展示效果
        this.photoReveals.forEach(reveal => {
            this.scene.remove(reveal.mesh);
            if (reveal.mesh.material.map) {
                reveal.mesh.material.map.dispose();
            }
            reveal.mesh.material.dispose();
        });
        this.photoReveals = [];
    }
}