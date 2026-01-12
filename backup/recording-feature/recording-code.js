/**
 * 录屏功能代码备份
 * 此功能暂时搁置，因为 MediaRecorder + captureStream 在某些浏览器上存在兼容性问题
 * 问题：ondataavailable 事件触发次数过少，导致视频只有 1-2 秒或更短
 * 备注：即使设置了 timeslice=10ms，MediaRecorder 仍可能不会按预期频率触发事件
 */

// ===== 录屏相关变量 (在 main.js 顶部) =====
/*
// 录屏相关
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;
let hasRecording = false;
let recordedBlob = null;
*/

// ===== startRecording 函数 =====
/*
function startRecording() {
    const canvas = document.getElementById('game-canvas');
    const stream = canvas.captureStream(30); // 30fps

    // 尝试添加音频
    if (soundManager && soundManager.audioContext) {
        try {
            const dest = soundManager.audioContext.createMediaStreamDestination();
            soundManager.audioContext.createGain().connect(dest);
            stream.addTrack(dest.stream.getAudioTracks()[0]);
        } catch (e) {
            console.log('无法添加音频到录屏:', e);
        }
    }

    // 重置录屏状态
    recordedChunks = [];
    isRecording = true;

    // 尝试多种 mimeType 格式，优先 MP4
    const mimeTypes = [
        'video/mp4',
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm'
    ];

    let mimeType = mimeTypes.find(mt => MediaRecorder.isTypeSupported(mt)) || 'video/webm';
    console.log('使用 mimeType:', mimeType);

    // 移除 timeslice 参数，改为请求固定间隔的数据
    mediaRecorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8000000 });

    let dataCount = 0;
    let totalDataSize = 0;

    mediaRecorder.ondataavailable = (e) => {
        console.log(`ondataavailable 触发, e.data.size: ${e.data.size}, state: ${mediaRecorder.state}, timecode: ${e.data.timestamp}`);
        if (e.data.size > 0) {
            recordedChunks.push(e.data);
            dataCount++;
            totalDataSize += e.data.size;
            console.log(`ondataavailable #${dataCount}, 大小: ${e.data.size}, 总计: ${(totalDataSize/1024/1024).toFixed(2)}MB, recordedChunks.length: ${recordedChunks.length}`);
        }
    };

    // 请求更高的数据频率
    mediaRecorder.start(10); // 每10ms请求一次数据

    mediaRecorder.onstop = () => {
        console.log('onstop 被调用, recordedChunks.length:', recordedChunks.length);
        isRecording = false;
    };

    console.log('录屏开始, stream tracks:', stream.getTracks().length);
}
*/

// ===== stopRecording 函数 =====
/*
function stopRecording() {
    return new Promise((resolve) => {
        console.log('stopRecording 被调用, isRecording:', isRecording, 'recordedChunks:', recordedChunks.length);

        // 如果正在录制，需要停止录制器来触发 ondataavailable
        if (isRecording && mediaRecorder && mediaRecorder.state !== 'inactive') {
            console.log('正在录制，调用 stop()...');

            // 创建一个临时的 ondataavailable 来收集最后的数据
            const finalHandler = (e) => {
                if (e.data.size > 0) {
                    recordedChunks.push(e.data);
                    console.log('收集最后数据:', e.data.size);
                }
                // 移除这个一次性处理器
                mediaRecorder.ondataavailable = null;
            };
            mediaRecorder.ondataavailable = finalHandler;

            // 调用 stop() 会触发最后一次 ondataavailable
            mediaRecorder.stop();
            isRecording = false;
            console.log('stop() 已调用，等待数据...');

            // 等待数据收集完成
            setTimeout(() => {
                console.log('最终收集到的数据:', recordedChunks.length, '个块');
                const blob = new Blob(recordedChunks, { type: recordedChunks[0]?.type || 'video/webm' });
                console.log('合并后的 blob 大小:', blob.size);
                recordedBlob = blob;
                hasRecording = blob.size > 0;
                console.log('stopRecording 设置: hasRecording =', hasRecording);
                recordedChunks = [];  // 清空临时数据
                resolve(blob);
            }, 200);
        } else if (recordedChunks.length > 0) {
            // 如果已经停止，直接返回已有数据
            const blob = new Blob(recordedChunks, { type: recordedChunks[0]?.type || 'video/webm' });
            console.log('返回已有数据, blob 大小:', blob.size);
            recordedBlob = blob;
            hasRecording = blob.size > 0;
            console.log('stopRecording 设置: hasRecording =', hasRecording);
            recordedChunks = [];
            resolve(blob);
        } else {
            console.log('没有录制数据，返回null');
            resolve(null);
        }
    });
}
*/

// ===== exportVideo 函数 =====
/*
async function exportVideo() {
    console.log('exportVideo 被调用, hasRecording:', hasRecording, 'recordedBlob:', recordedBlob?.size);

    // 如果已经有录制的 blob，直接使用
    let blob = recordedBlob;
    if (!blob || blob.size === 0) {
        // 尝试从 recordedChunks 获取（如果还有的话）
        if (recordedChunks.length > 0) {
            blob = new Blob(recordedChunks, { type: recordedChunks[0]?.type || 'video/webm' });
        }
    }

    if (!blob || blob.size === 0) {
        console.log('没有录制的视频');
        alert('没有录制到视频，请重试');
        return;
    }

    console.log('导出视频，大小:', blob.size, '类型:', blob.type);
    const isMp4 = blob.type.includes('mp4');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `2025年度回忆.${isMp4 ? 'mp4' : 'webm'}`;
    a.click();
    URL.revokeObjectURL(url);
}
*/

// ===== index.html 中需要添加的 UI =====
/*
<!-- 首页选项 -->
<label class="option-checkbox">
    <input type="checkbox" id="enable-recording">
    <span>录屏（生成游戏视频）</span>
</label>

<!-- 报告页面按钮 -->
<button id="export-video-btn" class="export-btn" style="display:none;">导出视频</button>
*/

// ===== startGame 中的调用 =====
/*
// 获取游戏选项
const requireAllPhotos = document.getElementById('require-all-photos').checked;
const enableRecording = document.getElementById('enable-recording').checked;

// 开始录屏
if (enableRecording) {
    startRecording();
}
*/

// ===== showReport 中的调用 =====
/*
// 停止录屏（等待完成后显示报告）
await stopRecording();

// 如果有录屏，显示导出按钮
const exportVideoBtn = document.getElementById('export-video-btn');
if (exportVideoBtn && hasRecording) {
    exportVideoBtn.style.display = 'inline-block';
}
*/

// ===== 事件监听 =====
/*
// 导出视频
document.getElementById('export-video-btn').addEventListener('click', exportVideo);
*/

// ===== restartGame 中的重置 =====
/*
// 重置录屏状态
hasRecording = false;
recordedBlob = null;
*/
