# 录屏功能备份

## 状态
此功能暂时搁置 (2025-01-09)

## 搁置原因
MediaRecorder API 配合 Canvas captureStream() 在某些浏览器环境下存在兼容性问题：
- `ondataavailable` 事件触发次数过少
- 即使设置 `timeslice=10ms`，MediaRecorder 仍不会按预期频率触发
- 导致最终视频只有 1-2 秒或更短，数据量极小（36 bytes）

## 问题分析
根据日志：
```
ondataavailable 只触发 1 次
收集到的数据只有 36 bytes
stop() 调用后才触发最后一次事件
```

## 可能的解决方案（未来参考）
1. 使用 `MediaRecorder` 的 `requestData()` 方法主动请求数据
2. 改用 Web Audio API + MediaStream Recording API
3. 使用第三方库如 `ffmpeg.wasm` 进行服务端录制
4. 等待浏览器对 MediaRecorder 的更好支持

## 恢复方法
如需恢复此功能，参考 `recording-code.js` 中的注释代码。
