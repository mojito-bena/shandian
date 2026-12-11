# 闪电空间 · Lightning Space

基于 **Vue 3 + TypeScript + Tailwind CSS + Node.js + SQLite** 的 AI 生图与生视频创作工坊（表单参数式 + 作品画廊架构），专为对接各类第三方中转站 API 设计。

## 核心特性

- **创作工坊 UI**：支持「文生图 / 图生图 / 文生视频 / 图生视频」四种模式切换、画幅比例可视化选择、批量出图、参考垫图拖拽上传、AI 提示词润色、高级参数（反向词 / Seed）。
- **实时作品画廊**：任务队列实时轮询进度条、一键复用参数（做同款）、一键「图转视频」、收藏/搜索/筛选、全屏高清预览与下载。
- **后端代理保护 Key**：所有中转站 API Key 仅存储在本地 `server/data/studio.db`（SQLite）中，由 Node.js 后端转发调用，不会暴露在浏览器网络请求中；生成的远程图片/视频自动下载并持久化到本地 `server/storage/outputs/`，防止中转站临时链接过期。
- **通用可扩展中转站适配**：
  - `openai-images`：兼容 `/v1/images/generations` 与 `/v1/images/edits`（适合 One API / New API 的 GPT-Image-1、DALL-E 3、Flux、Ideogram、Kolors 等）。
  - `openai-chat-image`：兼容 `/v1/chat/completions` 对话出图协议（适合 Gemini 2.5 Flash Image、GPT-4o Image、Sora Image 等），自动解析 Markdown 链接与 Base64。
  - `async-video`：通用异步视频任务提交 + 进度轮询适配器（适合 Veo、Sora、可灵、Runway、Luma 等中转接口），可在界面直接自定义 `submitPath`、`statusPath`、`taskIdPath`、`resultUrlPath` 与 `extraBody`。
  - `mock`：内置零配置本地演示引擎，未填 API Key 也能完整体验生图与异步生视频流程。

## 快速启动

环境要求：Node.js `>= 22.5`（已验证兼容 Node 26，使用内置 `node:sqlite`，无需 C++ 编译环境）。

### 1. 安装依赖

```bash
cd vision-studio
npm --prefix server install
npm --prefix client install
```

### 2. 开发模式运行（推荐）

打开两个终端分别启动后端与前端：

```bash
# 终端 1：启动 Node.js 后端 (默认 http://localhost:3001)
npm --prefix server run dev

# 终端 2：启动 Vue 3 前端 (默认 http://localhost:5173)
npm --prefix client run dev
```

浏览器打开 `http://localhost:5173` 即可使用。

### 3. 生产单进程模式运行

```bash
npm --prefix client run build
npm --prefix server run start
```

构建完成后，后端会自动托管前端静态页面，直接访问 `http://localhost:3001` 即可。

## 如何对接你的中转站

1. 点击页面右上角 **「中转站与模型」**。
2. 在 **「1. 中转站渠道」** 中添加或编辑你的中转站，填入 `Base URL`（例如 `https://your-relay.com`）与 `API Key`，点击 **「测试连接」** 验证连通性并自动拉取可用模型列表。
3. 切换到 **「2. 模型与协议适配」**，选择对应渠道、模型标识（`model_key`）以及协议适配器，点击保存即可在左侧创作面板中使用。
