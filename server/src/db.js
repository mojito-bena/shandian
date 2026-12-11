import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '..');

export const DATA_DIR = path.join(serverRoot, 'data');
export const STORAGE_DIR = path.join(serverRoot, 'storage');
export const UPLOADS_DIR = path.join(STORAGE_DIR, 'uploads');
export const OUTPUTS_DIR = path.join(STORAGE_DIR, 'outputs');

for (const dir of [DATA_DIR, STORAGE_DIR, UPLOADS_DIR, OUTPUTS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'studio.db');
export const db = new DatabaseSync(DB_PATH);

export const DEFAULT_ECOM_PROMPT =
  '主图是我自己的产品，请你按照参考图片，给我生成一张结构相似，风格相似，但是排版不同、配色不同的主图，相似度不能超过50%，文案与竞品图类似，但是不能一摸一样，要符合亚马逊电商文案的风格的图片。';

export const DEFAULT_MATERIAL_PROMPT = `# 任务：同款产品材质与颜色精准迁移

以 @图1 作为唯一的产品主体、结构和构图基础，以 @图2 仅作为材质、颜色及表面质感的参考来源。

## 一、核心替换要求

1. 识别 @图1 与 @图2 中相同产品或对应部件的材质区域，将 @图2 对应部位的材质特征、颜色和表面质感，真实、自然地迁移到 @图1 的对应部位。

2. 根据实际产品材质，准确迁移以下特征：
   - **颜色：** 主色、综合色调、明度、饱和度、色彩层次及颜色分布。
   - **材质：** 材料类型、纹理、纹路、颗粒、编织方式、表面细节。
   - **质感：** 光滑度、粗糙度、光泽度、哑光或亮面效果、反光特征。
   - **细节：** 材质纹理密度、纹理大小、材料粗细、表面肌理及细节表现。
   - **视觉效果：** 材质的自然明暗变化、层次感、真实感及光照下的表现。

3. 替换必须根据 @图1 中各个部件的实际材质区域进行识别，不局限于某一种材料，也不局限于某一个产品部位。

4. 如果 @图2 中存在多个不同材质或颜色区域，应分别识别，并按照对应部件进行匹配迁移，不能混淆不同材质。

## 二、产品结构与主体锁定

@图1 是唯一的产品结构依据，必须完整保留：

- 产品整体款式、设计、框架及结构。
- 产品轮廓、尺寸比例及各部件之间的相对位置。
- 产品的数量、座位数量、组件数量及配件数量。
- 产品的边缘、连接处、支撑结构及细节造型。
- 产品原有的透视关系、拍摄角度和镜头视角。
- 产品在画面中的摆放位置、大小和占比。

严禁借用 @图2 的产品造型、结构、尺寸、配件或设计元素。

无论 @图2 的产品与 @图1 存在多大外观差异，都只能提取其材质、颜色和表面质感，不能改变 @图1 的产品身份和原始设计。

## 三、材质替换与融合要求

1. 新材质必须准确贴合 @图1 对应部件的表面形状、透视关系、弧度、转角及空间结构。

2. 材质纹理必须符合真实材料的物理特征，保持自然、连续、合理的纹理走向和分布。

3. 材质在不同角度、不同光照区域下，应呈现合理的明暗变化和反光效果。

4. 产品边缘、接缝、转角、连接处及细节位置必须保持清晰，避免纹理错位、拉伸、模糊、断裂或不自然拼接。

5. 新材质应与 @图1 原有的光照方向、阴影、环境反射和整体曝光自然融合。

6. 保留真实产品摄影的视觉效果，避免出现明显的 AI 重绘感、塑料感、过度锐化或不真实的材质效果。

## 四、严格禁止修改的内容

除指定需要替换的材质和颜色以外，@图1 的其他内容全部保持原样。

禁止：
- 改变产品造型、结构、尺寸和比例。
- 改变产品部件数量或增减任何配件。
- 改变产品的拍摄角度、透视关系和摆放位置。
- 改变背景、地面、环境及其他场景元素。
- 修改原图中未指定替换的材质和颜色。
- 擅自添加装饰、文字、Logo、品牌标识或其他物品。
- 对产品进行重新设计、重新建模或整体重绘。
- 因材质替换而改变产品的厚度、形状、边缘和结构。

## 五、最终输出标准

- 以 @图1 为基础进行局部材质与颜色替换，而不是重新生成一款产品。
- 替换区域与参考图的材质、颜色及质感高度一致。
- 非替换区域尽可能保持原始像素和视觉表现。
- 产品结构、细节、光影和背景保持稳定。
- 输出具有真实商业产品摄影品质的图片。
- 保证材质细节清晰、自然、统一，不出现明显的 AI 生成痕迹。

**最终原则：只迁移材质、颜色和表面质感，不迁移产品设计；只修改指定区域，不改变原图其他内容。**`;

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS ecom_styles (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    badge TEXT NOT NULL DEFAULT '',
    prompt TEXT NOT NULL,
    is_default INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS providers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    base_url TEXT NOT NULL,
    api_key TEXT NOT NULL DEFAULT '',
    provider_type TEXT NOT NULL DEFAULT 'openai-compatible',
    custom_headers TEXT NOT NULL DEFAULT '{}',
    is_enabled INTEGER NOT NULL DEFAULT 1,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS models (
    id TEXT PRIMARY KEY,
    provider_id TEXT NOT NULL,
    display_name TEXT NOT NULL,
    model_key TEXT NOT NULL,
    media_type TEXT NOT NULL CHECK(media_type IN ('image', 'video')),
    adapter_type TEXT NOT NULL CHECK(adapter_type IN ('mock', 'openai-images', 'openai-chat-image', 'async-video')),
    supports_reference INTEGER NOT NULL DEFAULT 1,
    description TEXT NOT NULL DEFAULT '',
    config_json TEXT NOT NULL DEFAULT '{}',
    is_enabled INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS generations (
    id TEXT PRIMARY KEY,
    batch_id TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL CHECK(mode IN ('t2i', 'i2i', 'ecom', 'material', 't2v', 'i2v')),
    media_type TEXT NOT NULL CHECK(media_type IN ('image', 'video')),
    status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued', 'running', 'succeeded', 'failed')),
    progress INTEGER NOT NULL DEFAULT 0,
    remote_task_id TEXT NOT NULL DEFAULT '',
    remote_status TEXT NOT NULL DEFAULT '',
    provider_id TEXT NOT NULL,
    provider_name TEXT NOT NULL DEFAULT '',
    model_id TEXT NOT NULL,
    model_name TEXT NOT NULL DEFAULT '',
    model_key TEXT NOT NULL DEFAULT '',
    prompt TEXT NOT NULL,
    negative_prompt TEXT NOT NULL DEFAULT '',
    aspect_ratio TEXT NOT NULL DEFAULT '1:1',
    size TEXT NOT NULL DEFAULT '1024x1024',
    duration INTEGER DEFAULT NULL,
    seed TEXT NOT NULL DEFAULT '',
    reference_image_url TEXT NOT NULL DEFAULT '',
    main_image_url TEXT NOT NULL DEFAULT '',
    reference_images TEXT NOT NULL DEFAULT '[]',
    extra_params TEXT NOT NULL DEFAULT '{}',
    output_url TEXT NOT NULL DEFAULT '',
    remote_output_url TEXT NOT NULL DEFAULT '',
    mime_type TEXT NOT NULL DEFAULT '',
    width INTEGER DEFAULT NULL,
    height INTEGER DEFAULT NULL,
    error_message TEXT NOT NULL DEFAULT '',
    is_favorite INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    display_name TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),
    status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'disabled')),
    email_verified INTEGER NOT NULL DEFAULT 0,
    last_login_at TEXT DEFAULT NULL,
    last_login_ip TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS password_resets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level TEXT NOT NULL DEFAULT 'info' CHECK(level IN ('info', 'warn', 'error', 'security')),
    category TEXT NOT NULL DEFAULT 'system',
    action TEXT NOT NULL,
    actor_user_id TEXT DEFAULT NULL,
    actor_username TEXT NOT NULL DEFAULT '',
    target_type TEXT NOT NULL DEFAULT '',
    target_id TEXT NOT NULL DEFAULT '',
    ip_address TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_category ON audit_logs(category);
  CREATE INDEX IF NOT EXISTS idx_audit_logs_level ON audit_logs(level);

  CREATE INDEX IF NOT EXISTS idx_generations_created_at ON generations(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_generations_media_type ON generations(media_type);
  CREATE INDEX IF NOT EXISTS idx_generations_status ON generations(status);
`);

function migrateSchema() {
  const tableRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'generations'")
    .get();
  const cols = db.prepare('PRAGMA table_info(generations)').all().map((c) => c.name);
  const needsMigration =
    !cols.includes('main_image_url') ||
    !cols.includes('reference_images') ||
    (tableRow?.sql && (!tableRow.sql.includes("'ecom'") || !tableRow.sql.includes("'material'")));

  if (needsMigration) {
    db.exec('BEGIN TRANSACTION;');
    try {
      const hasMain = cols.includes('main_image_url');
      const hasRefs = cols.includes('reference_images');
      db.exec(`
        CREATE TABLE generations_v2 (
          id TEXT PRIMARY KEY,
          batch_id TEXT NOT NULL DEFAULT '',
          mode TEXT NOT NULL CHECK(mode IN ('t2i', 'i2i', 'ecom', 'material', 't2v', 'i2v')),
          media_type TEXT NOT NULL CHECK(media_type IN ('image', 'video')),
          status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued', 'running', 'succeeded', 'failed')),
          progress INTEGER NOT NULL DEFAULT 0,
          remote_task_id TEXT NOT NULL DEFAULT '',
          remote_status TEXT NOT NULL DEFAULT '',
          provider_id TEXT NOT NULL,
          provider_name TEXT NOT NULL DEFAULT '',
          model_id TEXT NOT NULL,
          model_name TEXT NOT NULL DEFAULT '',
          model_key TEXT NOT NULL DEFAULT '',
          prompt TEXT NOT NULL,
          negative_prompt TEXT NOT NULL DEFAULT '',
          aspect_ratio TEXT NOT NULL DEFAULT '1:1',
          size TEXT NOT NULL DEFAULT '1024x1024',
          duration INTEGER DEFAULT NULL,
          seed TEXT NOT NULL DEFAULT '',
          reference_image_url TEXT NOT NULL DEFAULT '',
          main_image_url TEXT NOT NULL DEFAULT '',
          reference_images TEXT NOT NULL DEFAULT '[]',
          extra_params TEXT NOT NULL DEFAULT '{}',
          output_url TEXT NOT NULL DEFAULT '',
          remote_output_url TEXT NOT NULL DEFAULT '',
          mime_type TEXT NOT NULL DEFAULT '',
          width INTEGER DEFAULT NULL,
          height INTEGER DEFAULT NULL,
          error_message TEXT NOT NULL DEFAULT '',
          is_favorite INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT INTO generations_v2 (
          id, batch_id, mode, media_type, status, progress, remote_task_id, remote_status,
          provider_id, provider_name, model_id, model_name, model_key,
          prompt, negative_prompt, aspect_ratio, size, duration, seed,
          reference_image_url, main_image_url, reference_images, extra_params, output_url, remote_output_url, mime_type,
          width, height, error_message, is_favorite, created_at, updated_at
        )
        SELECT
          id, batch_id, mode, media_type, status, progress, remote_task_id, remote_status,
          provider_id, provider_name, model_id, model_name, model_key,
          prompt, negative_prompt, aspect_ratio, size, duration, seed,
          reference_image_url, ${hasMain ? 'main_image_url' : "''"}, ${hasRefs ? 'reference_images' : "'[]'"}, extra_params, output_url, remote_output_url, mime_type,
          width, height, error_message, is_favorite, created_at, updated_at
        FROM generations;

        DROP TABLE generations;
        ALTER TABLE generations_v2 RENAME TO generations;
        CREATE INDEX IF NOT EXISTS idx_generations_created_at ON generations(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_generations_media_type ON generations(media_type);
        CREATE INDEX IF NOT EXISTS idx_generations_status ON generations(status);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  // Add user_id column to generations for strict per-user data isolation
  const genColsAfter = db.prepare('PRAGMA table_info(generations)').all().map((c) => c.name);
  if (!genColsAfter.includes('user_id')) {
    db.exec('ALTER TABLE generations ADD COLUMN user_id TEXT DEFAULT NULL;');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_generations_user_id ON generations(user_id);');

  // Ensure default ecom, material & site configuration settings exist
  const defaultSettings = [
    ['ecom_default_prompt', DEFAULT_ECOM_PROMPT],
    ['material_default_prompt', DEFAULT_MATERIAL_PROMPT],
    ['site_name', '闪电空间'],
    ['allow_registration', 'true'],
    ['site_announcement', ''],
    ['require_email_verification', 'false']
  ];
  const insertSetting = db.prepare(`
    INSERT OR IGNORE INTO app_settings (key, value)
    VALUES (?, ?)
  `);
  for (const [k, v] of defaultSettings) {
    insertSetting.run(k, v);
  }

  // Seed default e-commerce product style presets if empty
  const styleCount = db.prepare('SELECT COUNT(*) AS count FROM ecom_styles').get().count;
  if (styleCount === 0) {
    const insertStyle = db.prepare(`
      INSERT INTO ecom_styles (id, name, badge, prompt, is_default, sort_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    const savedDefault =
      db.prepare("SELECT value FROM app_settings WHERE key = 'ecom_default_prompt'").get()?.value ||
      DEFAULT_ECOM_PROMPT;

    const initialStyles = [
      {
        id: 'style-amazon-default',
        name: '亚马逊通用主图',
        badge: '默认',
        prompt: savedDefault,
        is_default: 1,
        sort_order: 1
      },
      {
        id: 'style-minimal-tech',
        name: '欧美极简科技风',
        badge: '科技极简',
        prompt:
          '主图是我自己的产品，请参考竞品图的结构与卖点表达，重新设计为欧美极简科技风格，采用高级冷灰与哑光纯白配色，留白干净克制，重新排版英文卖点标题与图标，相似度不超过50%，文案与竞品类似但不重复，符合亚马逊高端品牌风格。',
        is_default: 0,
        sort_order: 2
      },
      {
        id: 'style-warm-home',
        name: '温馨家居生活场景',
        badge: '生活场景',
        prompt:
          '主图是我自己的产品，请参考竞品图构图，将我的产品自然融入柔和自然光的欧美温馨家居生活场景中，更换全新暖色系配色与信息排版，突出日常使用氛围，英文文案符合亚马逊家居类目表达且不与竞品雷同，相似度不超过50%。',
        is_default: 0,
        sort_order: 3
      },
      {
        id: 'style-infographic',
        name: '高转化卖点信息图',
        badge: '卖点转化',
        prompt:
          '主图是我自己的产品，请参照参考图的信息层级重新制作高转化亚马逊卖点信息图，使用全新现代撞色方案与模块排版，清晰呈现产品核心卖点与参数标注，英文文案地道精炼且与竞品不同，整体相似度不超过50%。',
        is_default: 0,
        sort_order: 4
      },
      {
        id: 'style-luxury-studio',
        name: '高级轻奢质感棚拍',
        badge: '轻奢质感',
        prompt:
          '主图是我自己的产品，请参考竞品图的主体视角，打造高级轻奢商业棚拍质感，搭配精致光影反射、石材或金属质感点缀与优雅英文排版，采用全新配色和布局设计，相似度不超过50%，符合亚马逊高端精品定位。',
        is_default: 0,
        sort_order: 5
      }
    ];

    for (const s of initialStyles) {
      insertStyle.run(s.id, s.name, s.badge, s.prompt, s.is_default, s.sort_order);
    }
  }
}

migrateSchema();

function seedDefaults() {
  const providerCount = db.prepare('SELECT COUNT(*) AS count FROM providers').get().count;
  if (providerCount > 0) return;

  const insertProvider = db.prepare(`
    INSERT INTO providers (id, name, base_url, api_key, provider_type, custom_headers, is_enabled, is_builtin)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertProvider.run(
    'provider-demo',
    '本地演示引擎 (无需 Key)',
    'mock://local',
    'demo-mode',
    'mock',
    '{}',
    1,
    1
  );

  insertProvider.run(
    'provider-relay-example',
    '示例通用中转站 (请配置 Key)',
    'https://api.openai.com',
    '',
    'openai-compatible',
    '{}',
    1,
    0
  );

  const insertModel = db.prepare(`
    INSERT INTO models (id, provider_id, display_name, model_key, media_type, adapter_type, supports_reference, description, config_json, is_enabled, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertModel.run(
    'model-demo-image',
    'provider-demo',
    'Demo 画师 Pro (本地演示)',
    'demo-image-v1',
    'image',
    'mock',
    1,
    '无需 API Key，秒级生成高分辨率矢量艺术样图，方便快速体验完整创作流',
    JSON.stringify({}),
    1,
    1
  );

  insertModel.run(
    'model-demo-video',
    'provider-demo',
    'Demo 视频导演 (本地演示)',
    'demo-video-v1',
    'video',
    'mock',
    1,
    '模拟真实视频生成的异步任务进度轮询，并输出动态分镜预览',
    JSON.stringify({}),
    1,
    2
  );

  insertModel.run(
    'model-gpt-image-1',
    'provider-relay-example',
    'GPT Image 1 / Flux (标准生图接口)',
    'gpt-image-1',
    'image',
    'openai-images',
    1,
    '通过 /v1/images/generations 调用，兼容 One API / New API 的 DALL-E、Flux、GPT-Image 等',
    JSON.stringify({
      endpoint: '/v1/images/generations',
      editsEndpoint: '/v1/images/edits',
      passAspectRatio: false,
      extraBody: {}
    }),
    1,
    10
  );

  insertModel.run(
    'model-chat-image',
    'provider-relay-example',
    'Gemini / GPT-4o (对话式生图接口)',
    'gemini-2.5-flash-image-preview',
    'image',
    'openai-chat-image',
    1,
    '通过 /v1/chat/completions 调用，适合中转站里以对话协议封装的生图与垫图模型',
    JSON.stringify({
      endpoint: '/v1/chat/completions',
      extraBody: {}
    }),
    1,
    11
  );

  insertModel.run(
    'model-async-video',
    'provider-relay-example',
    'Veo / Sora / 可灵 (异步视频轮询)',
    'veo3-fast',
    'video',
    'async-video',
    1,
    '通用异步视频接口（提交任务 + 自动轮询状态），可在设置中自定义提交和查询路径',
    JSON.stringify({
      submitPath: '/v1/videos/generations',
      statusPath: '/v1/videos/generations/{task_id}',
      pollIntervalMs: 3000,
      maxPollAttempts: 120,
      extraBody: {}
    }),
    1,
    20
  );
}

seedDefaults();

export function isAdminInitialized() {
  const row = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get();
  return (row?.count || 0) > 0;
}

export function getSiteConfig() {
  const rows = db
    .prepare(
      "SELECT key, value FROM app_settings WHERE key IN ('site_name', 'allow_registration', 'site_announcement', 'require_email_verification')"
    )
    .all();
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    site_name: map.site_name || '闪电空间',
    allow_registration: map.allow_registration !== 'false',
    site_announcement: map.site_announcement || '',
    require_email_verification: map.require_email_verification === 'true',
    smtp_configured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER)
  };
}

export function serializeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    display_name: row.display_name || row.username,
    avatar_url: row.avatar_url || '',
    bio: row.bio || '',
    role: row.role,
    status: row.status,
    email_verified: Boolean(row.email_verified),
    last_login_at: row.last_login_at,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

export function maskApiKey(key) {
  if (!key) return '';
  if (key === 'demo-mode') return 'demo-mode';
  return '已配置';
}

export function safeJsonParse(str, fallback = {}) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

export function aspectRatioToSize(ratio) {
  const map = {
    '1:1': { size: '1024x1024', width: 1024, height: 1024 },
    '16:9': { size: '1792x1024', width: 1792, height: 1024 },
    '9:16': { size: '1024x1792', width: 1024, height: 1792 },
    '4:3': { size: '1344x1008', width: 1344, height: 1008 },
    '3:4': { size: '1008x1344', width: 1008, height: 1344 },
    '3:2': { size: '1536x1024', width: 1536, height: 1024 },
    '2:3': { size: '1024x1536', width: 1024, height: 1536 }
  };
  return map[ratio] || map['1:1'];
}
