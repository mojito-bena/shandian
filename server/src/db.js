import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCAPI_BASE_URL, SCAPI_MODEL_SPECS } from './config/scapiModels.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverRoot = path.resolve(__dirname, '..');

export const DATA_DIR = path.join(serverRoot, 'data');
export const STORAGE_DIR = path.join(serverRoot, 'storage');
export const UPLOADS_DIR = path.join(STORAGE_DIR, 'uploads');
export const OUTPUTS_DIR = path.join(STORAGE_DIR, 'outputs');
export const AVATARS_DIR = path.join(STORAGE_DIR, 'avatars');

for (const dir of [DATA_DIR, STORAGE_DIR, UPLOADS_DIR, OUTPUTS_DIR, AVATARS_DIR]) {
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
    adapter_type TEXT NOT NULL CHECK(adapter_type IN ('mock', 'scapi', 'openai-images', 'openai-chat-image', 'async-video')),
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
    mode TEXT NOT NULL CHECK(mode IN ('t2i', 'i2i', 'ecom', 'material', 'suite', 'aplus', 't2v', 'i2v')),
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

  CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT 'indigo',
    sort_order INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS credit_transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('consume', 'refund', 'admin_grant', 'admin_deduct', 'signup_bonus')),
    amount INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    model_id TEXT NOT NULL DEFAULT '',
    model_name TEXT NOT NULL DEFAULT '',
    resolution TEXT NOT NULL DEFAULT '',
    mode TEXT NOT NULL DEFAULT '',
    generation_id TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    operator_id TEXT DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS suite_templates (
    id TEXT PRIMARY KEY,
    user_id TEXT DEFAULT NULL,
    template_type TEXT NOT NULL DEFAULT 'suite',
    name TEXT NOT NULL,
    badge TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT '通用爆款',
    cover_url TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    slots_json TEXT NOT NULL DEFAULT '[]',
    aplus_slots_json TEXT NOT NULL DEFAULT '[]',
    is_system INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_suite_templates_user_id ON suite_templates(user_id);

  CREATE TABLE IF NOT EXISTS asset_items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '产品素材',
    image_url TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    default_template_id TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_asset_items_user_id ON asset_items(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS announcements (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    tag TEXT NOT NULL DEFAULT '站点公告',
    content TEXT NOT NULL DEFAULT '',
    is_pinned INTEGER NOT NULL DEFAULT 0,
    author_id TEXT DEFAULT NULL,
    author_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_announcements_pinned_updated ON announcements(is_pinned DESC, updated_at DESC);

  CREATE INDEX IF NOT EXISTS idx_credit_tx_user_created ON credit_transactions(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_credit_tx_user_type ON credit_transactions(user_id, type);
  CREATE INDEX IF NOT EXISTS idx_credit_tx_gen_id ON credit_transactions(generation_id);

  CREATE INDEX IF NOT EXISTS idx_categories_user_id ON categories(user_id);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_user_name ON categories(user_id, name COLLATE NOCASE);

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
    (tableRow?.sql &&
      (!tableRow.sql.includes("'ecom'") ||
        !tableRow.sql.includes("'material'") ||
        !tableRow.sql.includes("'suite'") ||
        !tableRow.sql.includes("'aplus'")));

  if (needsMigration) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN TRANSACTION;');
    try {
      const targetCols = [
        'id', 'user_id', 'batch_id', 'mode', 'media_type', 'status', 'progress',
        'remote_task_id', 'remote_status', 'provider_id', 'provider_name', 'model_id',
        'model_name', 'model_key', 'prompt', 'negative_prompt', 'aspect_ratio',
        'resolution', 'output_format', 'size', 'duration', 'seed',
        'reference_image_url', 'main_image_url', 'reference_images', 'extra_params',
        'output_url', 'remote_output_url', 'mime_type', 'width', 'height',
        'error_message', 'is_favorite', 'idempotency_key', 'retry_count', 'category_id',
        'credits_cost', 'credits_refunded', 'started_at_ms', 'duration_ms',
        'created_at', 'updated_at'
      ];
      const existingSet = new Set(cols);
      const copyCols = targetCols.filter((c) => existingSet.has(c));

      db.exec(`
        CREATE TABLE generations_v4 (
          id TEXT PRIMARY KEY,
          user_id TEXT DEFAULT NULL,
          batch_id TEXT NOT NULL DEFAULT '',
          mode TEXT NOT NULL CHECK(mode IN ('t2i', 'i2i', 'ecom', 'material', 'suite', 'aplus', 't2v', 'i2v')),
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
          resolution TEXT NOT NULL DEFAULT '',
          output_format TEXT NOT NULL DEFAULT '',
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
          idempotency_key TEXT NOT NULL DEFAULT '',
          retry_count INTEGER NOT NULL DEFAULT 0,
          category_id TEXT DEFAULT NULL,
          credits_cost INTEGER NOT NULL DEFAULT 0,
          credits_refunded INTEGER NOT NULL DEFAULT 0,
          started_at_ms INTEGER DEFAULT NULL,
          duration_ms INTEGER DEFAULT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        INSERT INTO generations_v4 (${copyCols.join(', ')})
        SELECT ${copyCols.join(', ')} FROM generations;

        DROP TABLE generations;
        ALTER TABLE generations_v4 RENAME TO generations;
        CREATE INDEX IF NOT EXISTS idx_generations_created_at ON generations(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_generations_media_type ON generations(media_type);
        CREATE INDEX IF NOT EXISTS idx_generations_status ON generations(status);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Add user_id, resolution, output_format, idempotency_key, retry_count columns to generations
  const genColsAfter = db.prepare('PRAGMA table_info(generations)').all().map((c) => c.name);
  if (!genColsAfter.includes('user_id')) {
    db.exec('ALTER TABLE generations ADD COLUMN user_id TEXT DEFAULT NULL;');
  }
  if (!genColsAfter.includes('resolution')) {
    db.exec("ALTER TABLE generations ADD COLUMN resolution TEXT NOT NULL DEFAULT '';");
  }
  if (!genColsAfter.includes('output_format')) {
    db.exec("ALTER TABLE generations ADD COLUMN output_format TEXT NOT NULL DEFAULT '';");
  }
  if (!genColsAfter.includes('idempotency_key')) {
    db.exec("ALTER TABLE generations ADD COLUMN idempotency_key TEXT NOT NULL DEFAULT '';");
  }
  if (!genColsAfter.includes('retry_count')) {
    db.exec('ALTER TABLE generations ADD COLUMN retry_count INTEGER NOT NULL DEFAULT 0;');
  }
  if (!genColsAfter.includes('category_id')) {
    db.exec('ALTER TABLE generations ADD COLUMN category_id TEXT DEFAULT NULL;');
  }
  if (!genColsAfter.includes('credits_cost')) {
    db.exec('ALTER TABLE generations ADD COLUMN credits_cost INTEGER NOT NULL DEFAULT 0;');
  }
  if (!genColsAfter.includes('credits_refunded')) {
    db.exec('ALTER TABLE generations ADD COLUMN credits_refunded INTEGER NOT NULL DEFAULT 0;');
  }
  if (!genColsAfter.includes('started_at_ms')) {
    db.exec('ALTER TABLE generations ADD COLUMN started_at_ms INTEGER DEFAULT NULL;');
  }
  if (!genColsAfter.includes('duration_ms')) {
    db.exec('ALTER TABLE generations ADD COLUMN duration_ms INTEGER DEFAULT NULL;');
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_generations_user_id ON generations(user_id);');
  db.exec('CREATE INDEX IF NOT EXISTS idx_generations_category_id ON generations(category_id);');
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_generations_user_idempotency ON generations(user_id, idempotency_key) WHERE idempotency_key != '';"
  );

  // Add credits column to users table
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  if (!userCols.includes('credits')) {
    db.exec('ALTER TABLE users ADD COLUMN credits INTEGER NOT NULL DEFAULT 0;');
  }

  // Migrate models table CHECK constraint if 'scapi' adapter_type is not yet allowed
  const modelsTableRow = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'models'")
    .get();
  if (modelsTableRow?.sql && !modelsTableRow.sql.includes("'scapi'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN TRANSACTION;');
    try {
      db.exec(`
        CREATE TABLE models_v2 (
          id TEXT PRIMARY KEY,
          provider_id TEXT NOT NULL,
          display_name TEXT NOT NULL,
          model_key TEXT NOT NULL,
          media_type TEXT NOT NULL CHECK(media_type IN ('image', 'video')),
          adapter_type TEXT NOT NULL CHECK(adapter_type IN ('mock', 'scapi', 'openai-images', 'openai-chat-image', 'async-video')),
          supports_reference INTEGER NOT NULL DEFAULT 1,
          description TEXT NOT NULL DEFAULT '',
          config_json TEXT NOT NULL DEFAULT '{}',
          is_enabled INTEGER NOT NULL DEFAULT 1,
          sort_order INTEGER NOT NULL DEFAULT 100,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (provider_id) REFERENCES providers(id) ON DELETE CASCADE
        );

        INSERT INTO models_v2 (
          id, provider_id, display_name, model_key, media_type, adapter_type,
          supports_reference, description, config_json, is_enabled, sort_order, created_at, updated_at
        )
        SELECT
          id, provider_id, display_name, model_key, media_type, adapter_type,
          supports_reference, description, config_json, is_enabled, sort_order, created_at, updated_at
        FROM models;

        DROP TABLE models;
        ALTER TABLE models_v2 RENAME TO models;
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  // Ensure default ecom, material & site configuration settings exist
  const defaultSettings = [
    ['ecom_default_prompt', DEFAULT_ECOM_PROMPT],
    ['material_default_prompt', DEFAULT_MATERIAL_PROMPT],
    ['site_name', '闪电空间'],
    ['allow_registration', 'true'],
    ['site_announcement', ''],
    ['require_email_verification', 'false'],
    ['new_user_signup_credits', '0']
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

  // Ensure suite_templates has template_type, category, cover_url, and aplus_slots_json columns
  const suiteTplCols = db.prepare('PRAGMA table_info(suite_templates)').all().map((c) => c.name);
  if (!suiteTplCols.includes('template_type')) {
    db.exec("ALTER TABLE suite_templates ADD COLUMN template_type TEXT NOT NULL DEFAULT 'suite';");
  }
  if (!suiteTplCols.includes('category')) {
    db.exec("ALTER TABLE suite_templates ADD COLUMN category TEXT NOT NULL DEFAULT '通用爆款';");
  }
  if (!suiteTplCols.includes('cover_url')) {
    db.exec("ALTER TABLE suite_templates ADD COLUMN cover_url TEXT NOT NULL DEFAULT '';");
  }
  if (!suiteTplCols.includes('aplus_slots_json')) {
    db.exec("ALTER TABLE suite_templates ADD COLUMN aplus_slots_json TEXT NOT NULL DEFAULT '[]';");
  }

  // Seed / backfill built-in Main Image Suite & 21:9 A+ templates
  const defaultAplusGeneral = [
    {
      name: 'A+模块1 · 品牌旗舰头图横幅',
      prompt:
        '21:9超宽亚马逊高级A+品牌头图横幅。以参考图中的产品为核心视觉焦点置于黄金分割位，保持产品外观、颜色、结构100%忠实原图，左侧或右侧留出大气简洁的英文品牌主张与副标题视觉空间，电影级商业光影与高级质感背景。'
    },
    {
      name: 'A+模块2 · 四大核心卖点总览横幅',
      prompt:
        '21:9超宽亚马逊A+卖点总览模块。左侧高清展示参考图产品主体（保持原貌不变），右侧采用4列现代极简信息卡片排版，搭配精致线性图标与简短英文核心卖点标题，版式整洁对称，高转化商业详情页设计。'
    },
    {
      name: 'A+模块3 · 沉浸式生活使用场景横幅',
      prompt:
        '21:9超宽电影感生活场景A+横幅。将参考图中的产品自然融入真实欧美高端现代生活空间中，温暖自然阳光与细腻环境景深，展现产品在实际使用中的高级氛围与空间美感，产品细节与比例完全不变。'
    },
    {
      name: 'A+模块4 · 匠心材质与精密工艺横幅',
      prompt:
        '21:9超宽亚马逊A+工艺细节拆解横幅。以参考图产品为基准，采用左大图+右双微距特写分栏构图，突出产品的核心材质肌理、边缘倒角与严丝合缝的做工细节，搭配极简英文工艺说明排版。'
    },
    {
      name: 'A+模块5 · 升级对比与优势解析横幅',
      prompt:
        '21:9超宽亚马逊A+优势对比横幅。画面凸显参考图产品的核心设计优势（保持产品外观完全一致），采用清爽直观的左右视觉对比或优势高亮指示线布局，传达更高品质、更人性化的产品体验。'
    },
    {
      name: 'A+模块6 · 多场景全天候适用横幅',
      prompt:
        '21:9超宽三联画风格亚马逊A+多场景横幅。在同一超宽画幅中以干净现代的三分屏构图展示参考图产品在三种不同日常场景下的协调表现，色调统一高级，产品主体保持一致。'
    },
    {
      name: 'A+模块7 · 尺寸规格与包装清单横幅',
      prompt:
        '21:9超宽亚马逊A+参数规格横幅。左侧为参考图产品的干净正面立体棚拍图并附清晰几何尺寸引导线，右侧为极简现代的参数规格表格区与配件清单视觉留白，专业严谨的商业工业设计感。'
    },
    {
      name: 'A+模块8 · 品牌理念与品质承诺收尾横幅',
      prompt:
        '21:9超宽亚马逊A+品牌故事收尾横幅。参考图产品优雅陈列于质感展台之上，柔和高级轮廓光与舒展留白空间，搭配简洁英文品质承诺徽章与品牌格调排版，营造值得信赖的国际品牌形象。'
    }
  ];

  const defaultSuiteTemplates = [
    {
      id: 'suite-tpl-amazon-8',
      name: '亚马逊全套 8 张主附图 + A+ 旗舰模板',
      badge: '官方推荐',
      category: '通用爆款',
      description: '同时包含 8 张高转化主附图与 8 个 21:9 亚马逊高级 A+ 横幅模块，一键覆盖完整 Listing 视觉体系',
      sort_order: 1,
      slots: [
        {
          name: '主图 · 纯白棚拍',
          prompt:
            '以参考图中的产品为唯一主体，保持产品造型、颜色、比例与全部细节完全一致，制作一张符合亚马逊标准的纯白背景(#FFFFFF)高清商业棚拍主图，产品居中占画面约85%，柔和自然底部阴影，光线通透有立体质感，无任何文字水印。'
        },
        {
          name: '附图1 · 核心卖点信息图',
          prompt:
            '以参考图中的产品为主体，保持产品原始外观不变，制作一张高转化亚马逊电商卖点信息图，干净高级浅灰白背景，搭配3-4个简洁英文核心卖点图标与精炼标题排版，构图平衡清晰，商业广告级质感。'
        },
        {
          name: '附图2 · 生活使用场景',
          prompt:
            '将参考图中的产品自然融入欧美现代明亮家居生活使用场景中，真实自然阳光透过窗户洒在产品表面，保持产品原始结构、比例与材质细节完全不变，营造温馨高级的日常使用氛围，商业摄影景深。'
        },
        {
          name: '附图3 · 材质与工艺细节特写',
          prompt:
            '基于参考图中的产品，制作一张产品局部工艺与材质细节微距特写图，突出表面肌理、边缘做工、接缝结构与细腻光泽，画面配有1-2个简洁放大细节圆框标注，整体呈现高端品质感。'
        },
        {
          name: '附图4 · 尺寸规格标注图',
          prompt:
            '以参考图中的产品为主体，正面清晰摆放在极简浅色商业棚拍背景中，制作一张亚马逊规范尺寸参数图，搭配清晰简洁的辅助测量线条与留白比例标注区域，产品结构与比例100%忠实原图。'
        },
        {
          name: '附图5 · 多角度展示图',
          prompt:
            '严格保持参考图产品的造型、配色与全部部件一致，生成一张商业棚拍三视角/45度立体展示图，展现产品侧面与背面轮廓层次，干净明亮渐变背景，专业影棚轮廓光勾勒质感。'
        },
        {
          name: '附图6 · 场景搭配与户外氛围',
          prompt:
            '将参考图中的产品自然摆放在精致现代室内或庭院休闲空间中，周围搭配协调的绿植、木质或石材装饰元素，光线通透柔和，突出产品百搭设计与高颜值视觉吸引力，保持产品主体完全一致。'
        },
        {
          name: '附图7 · 品牌海报氛围主视觉',
          prompt:
            '以参考图中的产品为视觉焦点，打造一张高级轻奢电商旗舰品牌主视觉海报，精致台面与戏剧化高级光影层次，柔和景深背景，留出顶部简洁英文品牌口号排版空间，高级商业广告摄影质感。'
        }
      ],
      aplus_slots: defaultAplusGeneral
    },
    {
      id: 'suite-tpl-lifestyle-warm',
      name: '温馨家居生活氛围全套素材',
      badge: '家居爆款',
      category: '家居生活',
      description: '主打欧美自然光原木与亚麻温馨调性，配套 8 张家居主附图 + 8 张 21:9 杂志风 A+ 生活横幅',
      sort_order: 2,
      slots: [
        {
          name: '主图 · 暖光纯白主图',
          prompt:
            '严格保留参考图产品的完整外形与颜色，纯白背景高质感商业主图，自然柔和棚拍光影与淡淡投影，清晰利落，适合家居类目高点击主图。'
        },
        {
          name: '附图1 · 客厅自然光场景',
          prompt:
            '将参考图产品放置在欧美原木风温馨客厅中，午后暖阳透过白纱窗帘照亮产品，搭配亚麻地毯与绿植，保持产品原貌不变，真实杂志级家居摄影。'
        },
        {
          name: '附图2 · 卖点拆解图',
          prompt:
            '保持参考图产品原貌，在米白暖灰背景中设计温馨杂志风卖点介绍图，搭配3组极简线条图标与英文卖点短句，配色柔和协调高级。'
        },
        {
          name: '附图3 · 局部质感特写',
          prompt:
            '对参考图产品的核心材质与触感细节进行近距离特写拍摄，暖调侧逆光勾勒细腻纹理与扎实做工，浅景深凸显品质细节。'
        },
        {
          name: '附图4 · 空间尺寸示意',
          prompt:
            '以参考图产品为中心，摆放在清爽米色墙面前的极简空间中，搭配干净利落的线条尺寸标注布局，直观展现体量与比例。'
        },
        {
          name: '附图5 · 庭院/阳台休闲场景',
          prompt:
            '将参考图产品融入阳光明媚的欧美庭院或露台休闲角落，周围有温暖木地板与绿植点缀，画面松弛惬意，产品结构完全一致。'
        },
        {
          name: '附图6 · 搭配组合展示',
          prompt:
            '围绕参考图产品打造精致的家居软装搭配场景，柔和暖光、自然阴影与协调的抱枕/茶几/绿植陪衬，凸显产品的空间融入度。'
        },
        {
          name: '附图7 · 品牌生活美学收尾图',
          prompt:
            '以参考图产品为主角，暖金黄昏室内灯光氛围，呈现高端温馨家居品牌广告大片感，构图克制有留白，质感真实自然。'
        }
      ],
      aplus_slots: [
        {
          name: 'A+模块1 · 北欧暖阳家居旗舰横幅',
          prompt: '21:9超宽家居品牌A+头图横幅。参考图产品置于阳光洒满的欧美原木客厅中心（产品外观100%忠实原图），亚麻窗帘与绿植柔和虚化，右侧预留温暖优雅的英文家居美学标题排版区。'
        },
        {
          name: 'A+模块2 · 舒适体验四大亮点横幅',
          prompt: '21:9超宽米白暖灰杂志风A+信息横幅。左侧展示参考图产品高清主体，右侧排列4个温馨家居卖点圆角卡片与极简英文短句，色调柔和治愈。'
        },
        {
          name: 'A+模块3 · 午后家庭休闲全景横幅',
          prompt: '21:9超宽电影宽银幕家居生活场景图。将参考图产品自然融入宽敞通透的现代美式起居室中，自然采光丰富，展现温馨惬意的居家生活方式。'
        },
        {
          name: 'A+模块4 · 亲肤环保材质特写横幅',
          prompt: '21:9超宽材质细节A+横幅。近景与微距双视角呈现参考图产品的表面肌理、环保用料与精细缝线/边角工艺，暖光勾勒真实触感。'
        },
        {
          name: 'A+模块5 · 客厅/卧室/阳台三场景横幅',
          prompt: '21:9超宽三分屏家居A+横幅。并列展示参考图产品在客厅、卧室、阳光露台三个空间的百搭效果，光线温暖统一，产品造型完全一致。'
        },
        {
          name: 'A+模块6 · 人性化结构设计解析横幅',
          prompt: '21:9超宽结构亮点A+横幅。以清爽奶油白空间为背景展示参考图产品，配合细腻柔和的指示线标注产品的稳固支撑与贴心细节设计。'
        },
        {
          name: 'A+模块7 · 居家空间尺寸对照横幅',
          prompt: '21:9超宽尺寸规格A+横幅。左侧为参考图产品正面标准视角与简洁尺寸线，右侧为清爽的规格参数信息排版区，一目了然。'
        },
        {
          name: 'A+模块8 · 温暖家装品牌故事收尾横幅',
          prompt: '21:9超宽暖调黄昏居家氛围A+收尾大片。参考图产品在柔和室内暖灯下静谧呈现，高级留白与品牌承诺徽章质感。'
        }
      ]
    },
    {
      id: 'suite-tpl-tech-minimal',
      name: '3C 极简科技风全套素材',
      badge: '科技极简',
      category: '3C数码',
      description: '冷灰纯白与暗夜钛金光影，适合数码电子、桌面外设、智能小家电的主图与 21:9 科技感 A+',
      sort_order: 3,
      slots: [
        {
          name: '主图 · 极简纯白主图',
          prompt:
            '严格锁定参考图产品的外观、结构与表面材质，纯白背景高精度工业级商业棚拍主图，锐利清晰的轮廓高光与克制底部阴影，苹果风极简质感。'
        },
        {
          name: '附图1 · 核心性能参数图',
          prompt:
            '以参考图产品为核心，浅冷灰渐变极简科技风背景，搭配清晰模块化英文性能卖点卡片与图标，现代网格排版，锐利精准。'
        },
        {
          name: '附图2 · 现代桌面办公场景',
          prompt:
            '将参考图产品摆放在极简现代设计师工作台或科技桌面场景中，利落柔和漫反射光线，干净高级冷暖对比，产品外观100%忠实原图。'
        },
        {
          name: '附图3 · 精密细节与接口特写',
          prompt:
            '近距离微距展示参考图产品的精密工业设计、表面磨砂/金属质感与边缘倒角工艺，影棚轮廓光突出高级材质表现力。'
        },
        {
          name: '附图4 · 尺寸与便携示意',
          prompt:
            '参考图产品正面居中呈现于极简冷灰背景，搭配精密工程感线条尺寸标注，直观传达紧凑比例与人体工学设计。'
        },
        {
          name: '附图5 · 暗调质感高光大片',
          prompt:
            '将参考图产品置于深灰曜石质感台面上，精准顶光与柔和边缘轮廓光勾勒产品立体线条，极具科技旗舰质感，不改变产品原有颜色与造型。'
        },
        {
          name: '附图6 · 多场景适用展示',
          prompt:
            '以干净现代的分屏或组合构图展示参考图产品在居家、办公、出行等多场景下的优雅实用表现，保持产品外观高度统一。'
        },
        {
          name: '附图7 · 极简品牌视觉海报',
          prompt:
            '以参考图产品为绝对主角，打造极简工业风旗舰品牌海报，干净建筑感几何光影背景，高级克制构图，呈现国际一线品牌视觉水准。'
        }
      ],
      aplus_slots: [
        {
          name: 'A+模块1 · 旗舰科技发布会级头图横幅',
          prompt: '21:9超宽科技旗舰A+头图横幅。参考图产品悬浮或陈列于暗夜钛金极简几何台面，冷白边缘轮廓光精准勾勒机身线条（保持产品外观100%不变），留出左侧极简英文Slogan排版位。'
        },
        {
          name: 'A+模块2 · 核心技术Bento网格横幅',
          prompt: '21:9超宽苹果风Bento网格科技A+横幅。中心或左侧高清展示参考图产品，周围模块化排布4项核心性能参数卡片与精密图标，冷灰纯白现代工业排版。'
        },
        {
          name: 'A+模块3 · 极简现代桌面工作流横幅',
          prompt: '21:9超宽桌面美学A+横幅。将参考图产品自然摆放在极简设计师桌搭空间中，柔和漫射自然光与整洁桌面配件，凸显高效科技生活方式。'
        },
        {
          name: 'A+模块4 · 工业级机身工艺微距横幅',
          prompt: '21:9超宽精密工艺A+横幅。近距离特写参考图产品的金属/磨砂表面纹理、按键接口与CNC级利落边角，光影锐利高级。'
        },
        {
          name: 'A+模块5 · 性能效率代际升级对比横幅',
          prompt: '21:9超宽科技性能升级A+横幅。以参考图产品为主体，搭配干净的科技感蓝青光效数据流视觉元素与简洁优势对比模块，科技感十足但克制不浮夸。'
        },
        {
          name: 'A+模块6 · 办公/居家/差旅全场景横幅',
          prompt: '21:9超宽三分屏科技场景A+横幅。展示参考图产品在现代办公室、居家书房与移动差旅三种场景下的便捷使用体验，产品外观严格统一。'
        },
        {
          name: 'A+模块7 · 工程级尺寸规格与清单横幅',
          prompt: '21:9超宽工程制图风A+参数横幅。左侧为参考图产品高清正侧视图与精准尺寸标线，右侧为极简冷灰技术规格参数栏。'
        },
        {
          name: 'A+模块8 · 极简科技品牌宣言收尾横幅',
          prompt: '21:9超宽极简纯白/银灰建筑光影A+收尾横幅。参考图产品静置中央，纯粹干净的高级工业美学构图与品牌品质保障标识。'
        }
      ]
    },
    {
      id: 'suite-tpl-beauty-luxury',
      name: '美妆个护水润高奢全套素材',
      badge: '高颜美妆',
      category: '美妆个护',
      description: '水波光影、大理石与植萃纯净质感，适用于护肤美妆、香氛洗护与健康个护类目主图及 21:9 A+',
      sort_order: 4,
      slots: [
        {
          name: '主图 · 纯白高透商业主图',
          prompt: '严格保持参考图产品瓶身/外观、标签结构与配色完全一致，纯白背景高透商业美妆棚拍主图，瓶身光泽通透细腻，轻柔底部倒影。'
        },
        {
          name: '附图1 · 核心成分与功效信息图',
          prompt: '参考图产品居中陈列于清透水润浅香槟色背景，周围点缀纯净水珠或柔和植萃视觉元素，搭配3个优雅英文核心功效图标排版。'
        },
        {
          name: '附图2 · 阳光浴室洗漱台场景',
          prompt: '将参考图产品放置在晨光通透的白色大理石浴室洗漱台上，柔和阳光与水波折射光斑，干净高级SPA级护肤氛围，产品外观不变。'
        },
        {
          name: '附图3 · 质地与瓶身细节特写',
          prompt: '微距特写参考图产品的精致外观材质与旁侧丝滑水润质地一抹展示，晶莹光影凸显高奢护肤品质。'
        },
        {
          name: '附图4 · 容量规格与便携展示',
          prompt: '参考图产品摆放在极简奶油白石材台面上，搭配优雅纤细线条标注尺寸与容量视觉区域，清爽极简。'
        },
        {
          name: '附图5 · 水波光影艺术大片',
          prompt: '参考图产品置于清澈浅水面微澜之上，阳光穿透水面形成灵动波光倒影，高级香氛护肤杂志广告质感，保持产品原貌。'
        },
        {
          name: '附图6 · 日常早晚护理搭配场景',
          prompt: '打造精致梳妆台日常护理氛围，参考图产品搭配干净棉柔巾与极简玻璃器皿，柔和暖白光线，温馨优雅。'
        },
        {
          name: '附图7 · 轻奢美妆旗舰主视觉',
          prompt: '以参考图产品为绝对焦点，丝绸质感背景褶皱与柔和戏剧高光，国际一线美妆大牌旗舰海报视觉。'
        }
      ],
      aplus_slots: [
        {
          name: 'A+模块1 · 丝绸水光旗舰品牌头图横幅',
          prompt: '21:9超宽美妆高奢A+头图横幅。参考图产品置于温润大理石与柔滑丝绸光影背景中（外观100%忠实原图），灵动水光折射，预留优雅英文主标题排版空间。'
        },
        {
          name: 'A+模块2 · 核心植萃/科技成分解析横幅',
          prompt: '21:9超宽纯净实验室风美妆A+横幅。左侧展示参考图产品主体，右侧以晶莹水滴与4列极简英文成分功效模块清晰排版。'
        },
        {
          name: 'A+模块3 · 晨光SPA级洗漱台氛围横幅',
          prompt: '21:9超宽电影感浴室护肤场景A+横幅。参考图产品摆放在阳光明媚的轻奢大理石台面，营造放松愉悦的日常护理仪式感。'
        },
        {
          name: 'A+模块4 · 细腻质地与包装工艺特写横幅',
          prompt: '21:9超宽微距质感A+横幅。特写参考图产品精致外观细节与清透柔和的质地纹理艺术背景，光线通透纯净。'
        },
        {
          name: 'A+模块5 · 使用步骤与护理周期横幅',
          prompt: '21:9超宽清爽护肤流程A+横幅。以参考图产品为核心，搭配干净现代的3步使用指引模块化视觉布局，色调柔美高级。'
        },
        {
          name: 'A+模块6 · 多肤质/四季全场景适用横幅',
          prompt: '21:9超宽美妆多场景A+横幅。展现参考图产品在晨间唤醒、夜间修护与差旅随行中的精致陪伴，产品保持完全一致。'
        },
        {
          name: 'A+模块7 · 产品规格参数与安心承诺横幅',
          prompt: '21:9超宽极简美妆参数A+横幅。左侧为参考图产品高清立体棚拍，右侧为纯净温和配方承诺图标与规格留白区。'
        },
        {
          name: 'A+模块8 · 水韵高奢品牌美学收尾横幅',
          prompt: '21:9超宽水波微澜光影A+收尾大片。参考图产品倒映于清澈浅水光影中，极简高级留白与品牌美学格调。'
        }
      ]
    },
    {
      id: 'suite-tpl-outdoor-pro',
      name: '户外运动探险自然大片素材',
      badge: '户外爆款',
      category: '户外运动',
      description: '阳光山野、露营草地与硬核耐用质感，适用于户外装备、运动水具、车载与庭院工具主图及 21:9 A+',
      sort_order: 5,
      slots: [
        {
          name: '主图 · 纯白锐利户外棚拍',
          prompt: '严格保持参考图产品外观、结构与颜色一致，纯白背景高对比度商业棚拍主图，清晰展现扎实耐用的户外装备材质细节。'
        },
        {
          name: '附图1 · 硬核防护与核心卖点图',
          prompt: '以参考图产品为主体，清爽浅岩灰背景，搭配4个硬朗现代的英文户外性能卖点图标模块排版，专业运动品牌风。'
        },
        {
          name: '附图2 · 阳光山野露营实景图',
          prompt: '将参考图产品自然放置在阳光灿烂的森林草地露营木桌或岩石上，远景雪山松林自然虚化，真实户外探险摄影大片感，产品原貌不变。'
        },
        {
          name: '附图3 · 耐用材质与防水耐磨特写',
          prompt: '微距特写参考图产品的坚固材质、卡扣/接缝工艺细节，表面点缀细微清爽水珠展现全天候耐用质感。'
        },
        {
          name: '附图4 · 尺寸容量与便携标注图',
          prompt: '参考图产品正面摆放在干净浅色棚拍背景中，搭配利落现代的工程尺寸标线与容量示意留白区。'
        },
        {
          name: '附图5 · 多角度立体结构展示',
          prompt: '45度立体商业棚拍视角展示参考图产品的结构层次与人体工学细节，专业轮廓光凸显硬朗质感，产品与原图完全一致。'
        },
        {
          name: '附图6 · 徒步/自驾/庭院多场景',
          prompt: '将参考图产品融入金秋阳光自驾露营后备箱或户外野餐场景中，色彩明快自然，充满活力与探索感。'
        },
        {
          name: '附图7 · 户外品牌探险精神海报',
          prompt: '以参考图产品为视觉英雄主角，晨曦金色山野自然岩石台面与史诗级逆光氛围，国际户外大牌旗舰海报质感。'
        }
      ],
      aplus_slots: [
        {
          name: 'A+模块1 · 史诗山野晨曦品牌头图横幅',
          prompt: '21:9超宽电影宽银幕户外A+头图横幅。参考图产品稳固置于金色晨光下的山野岩石台面（产品外观100%忠实原图），壮阔山林云海浅景深背景，留出大气英文探险口号位。'
        },
        {
          name: 'A+模块2 · 全天候硬核性能四宫格横幅',
          prompt: '21:9超宽专业户外性能A+横幅。左侧高清展示参考图产品主体，右侧排布4项硬朗现代的性能卖点信息模块与线性图标。'
        },
        {
          name: 'A+模块3 · 森林湖畔露营生活全景横幅',
          prompt: '21:9超宽户外露营实景A+横幅。将参考图产品自然融入阳光通透的湖畔草地露营场景中，色彩自然鲜活，真实商业户外摄影。'
        },
        {
          name: 'A+模块4 · 强悍材质与防护工艺微距横幅',
          prompt: '21:9超宽户外工艺细节A+横幅。双微距分栏展示参考图产品的耐磨表面结构、精密连接处与全天候可靠做工。'
        },
        {
          name: 'A+模块5 · 便携收纳与人性化设计横幅',
          prompt: '21:9超宽结构优势A+横幅。清爽岩白棚拍背景下展示参考图产品，搭配清晰简洁的功能指示线展现人体工学与便携优势。'
        },
        {
          name: 'A+模块6 · 露营/徒步/自驾三大场景横幅',
          prompt: '21:9超宽三分屏户外场景A+横幅。并列呈现参考图产品在山野徒步、周末露营与自驾旅行中的多用途表现，产品造型严格一致。'
        },
        {
          name: 'A+模块7 · 装备规格尺寸与配置清单横幅',
          prompt: '21:9超宽户外装备规格A+横幅。左侧为参考图产品标准正面图与尺寸引导线，右侧为专业清爽的规格参数表留白区。'
        },
        {
          name: 'A+模块8 · 探索自然品牌精神收尾横幅',
          prompt: '21:9超宽日落余晖户外品牌A+收尾横幅。参考图产品剪影与金色轮廓光交织，传递自由可靠的户外品牌格调。'
        }
      ]
    }
  ];

  const upsertSystemSuiteTpl = db.prepare(`
    INSERT OR IGNORE INTO suite_templates (
      id, user_id, template_type, name, badge, category, cover_url, description, slots_json, aplus_slots_json, is_system, sort_order
    )
    VALUES (?, NULL, ?, ?, ?, ?, '', ?, ?, ?, 1, ?)
  `);
  const syncSystemSuiteTpl = db.prepare(`
    UPDATE suite_templates
    SET template_type = ?,
        category = CASE WHEN category = '' OR category = '通用爆款' OR category IS NULL THEN ? ELSE category END
    WHERE id = ? AND is_system = 1
  `);

  for (const tpl of defaultSuiteTemplates) {
    // 1. Dedicated Main Image Suite Template (template_type = 'suite')
    const mainName = tpl.name
      .replace(/\s*\+\s*A\+\s*旗舰模板$/, '')
      .replace(/全套素材$/, '主图模板');
    const mainDesc = `【主图模板 · 8 窗口 1:1】${tpl.description.replace(/，?同时包含.*$|，?配套.*A\+.*$|的主图与.*$/, '')}`;
    upsertSystemSuiteTpl.run(
      tpl.id,
      'suite',
      mainName,
      tpl.badge,
      tpl.category,
      mainDesc,
      JSON.stringify(tpl.slots),
      '[]',
      tpl.sort_order
    );
    syncSystemSuiteTpl.run('suite', tpl.category, tpl.id);

    // 2. Dedicated Separate A+ 21:9 Template (template_type = 'aplus')
    const aplusId = tpl.id.replace(/^suite-tpl-/, 'aplus-tpl-');
    const aplusName = `${tpl.category} · 21:9 品牌 A+ 详情模板`;
    const aplusDesc = `【A+ 模板 · 21:9 超宽横幅】覆盖旗舰头图、卖点总览、生活场景、工艺微距、多场景与规格清单共 ${tpl.aplus_slots.length} 个模块`;
    upsertSystemSuiteTpl.run(
      aplusId,
      'aplus',
      aplusName,
      'A+ 官方',
      tpl.category,
      aplusDesc,
      '[]',
      JSON.stringify(tpl.aplus_slots),
      tpl.sort_order
    );
    syncSystemSuiteTpl.run('aplus', tpl.category, aplusId);
  }

  // Dedicated Locked Official Premium A+ Template: Outdoor Modular Luxury (6 Modules, 1464x600)
  const officialOutdoorAplusSlots = [
    {
      name: 'Module 1: 品牌全景首图 (Hero Banner)',
      prompt: `A high-end Amazon Premium A+ Content brand hero banner (1464x600 px widescreen banner) for [BRAND_NAME] [PRODUCT_TITLE] ([e.g., 7-Piece Outdoor Modular Patio Conversation Set]).

The visual features a wide, breathtaking commercial lifestyle photograph of the full [PRODUCT_TITLE] arranged symmetrically on an outdoor [setting, e.g., sunlit Mediterranean sea-view terrace / backyard stone patio / modern deck].

The complete set is styled naturally:
- Fully assembled [PRODUCT_TITLE] with [e.g., natural tan woven PE wicker, cream-white cushions, champagne-gold tapered metal legs, and square tempered-glass coffee table] positioned on a neutral textured outdoor area rug.
- Bright, natural outdoor sunlight, subtle architectural surroundings [e.g., warm stucco walls, potted olive trees/plants, glass railings, pergola].
- Styled with minimal, tasteful props [e.g., decorative ceramic vases, folded throws, beverage glasses on the coffee table].

Typography & Copy Overlay:
- Top center prominent typography in elegant dark espresso/charcoal serif lettering:
  "[BRAND_NAME] / [MODULAR LUXURY / CUSTOM_TITLE]"
- Centered Subtitle in clean tracked uppercase sans-serif:
  "[e.g., 7-Piece All-Weather PE Wicker Outdoor Conversation Set]"
- Secondary Tagline in small spaced uppercase:
  "[e.g., ENDLESS VERSATILITY • PREMIUM COMFORT • YEAR-ROUND DURABILITY]"

Bottom Trust Ribbon (thin horizontal warm-sand/light-cream bar across the full bottom width):
- Four evenly spaced minimal icons with text:
  [Icon 1] [e.g., 2 Corner Chairs] | [Icon 2] [e.g., 4 Armless Chairs] | [Icon 3] [e.g., 1 Tempered Glass Table] | [Icon 4] [e.g., 350 lbs Capacity]

High-end commercial catalog photography, expansive luxury setting, cinematic natural daylight, crisp typography, 100% English, zero Chinese text, zero typos, no watermarks.`
    },
    {
      name: 'Module 2: 工艺与材质细节 (Craftsmanship & Details)',
      prompt: `A high-end Amazon Premium A+ Content material and craftsmanship details infographic banner (1464x600 px widescreen layout) for [BRAND_NAME] [PRODUCT_TITLE].

Background: Clean, bright alabaster off-white studio/lifestyle setting with subtle natural ambient outdoor light.

Top Centered Typography (Dark charcoal serif):
- Main Title: "[ENGINEERED FOR OUTDOOR LIVING / CRAFTSMANSHIP TITLE]"
- Subtitle: "[Artisan Craftsmanship & All-Weather Durability / SUBTITLE]"

Center Composition:
- Sharp commercial catalog view of the complete [PRODUCT_TITLE] arranged neatly on a neutral outdoor rug, showing all main furniture components.

Five (5) Round Macro Detail Inset Circles with thin, elegant pointer lines connecting to specific features on the product:
1. Top-Left Inset: Macro close-up of [Material 1, e.g., Handwoven PE Wicker - UV & weather-resistant dual-tone basketweave PE rattan].
2. Top-Center Inset: Cross-section close-up of [Material 2, e.g., 3.1" Thick Cushions - High-density quick-rebound foam with removable zippered covers].
3. Top-Right Inset: Macro close-up of [Material 3, e.g., Water-Resistant Fabric - Washable zippered cushion cover].
4. Center-Bottom Inset: Macro close-up of [Feature 4, e.g., Adjustable Leveling Feet - Champagne-gold tapered feet with non-slip levelers].
5. Bottom-Right Inset: Close-up of [Feature 5, e.g., Non-Slip Suction Cups - Secure tempered-glass tabletop attachment].

Each inset has clear typography underneath:
- Bold title (14pt): "[FEATURE_TITLE]"
- Regular subtext (12pt): "[Benefit/specification copy]"

Bottom Summary Bar (thin warm-sand horizontal ribbon):
- "[e.g., Heavy-Duty Powder-Coated Steel Frame • Rust-Resistant & Built for All-Weather Longevity]"

Pristine editorial clarity, balanced diagram layout, authentic macro photography, 100% English, zero Chinese text, zero typos.`
    },
    {
      name: 'Module 3: 模块化多形态摆放 (Multi-Configuration Layouts)',
      prompt: `A high-end Amazon Premium A+ Content multi-configuration layout infographic banner (1464x600 px widescreen layout) for [BRAND_NAME] [PRODUCT_TITLE].

Background: Clean, bright, natural off-white canvas with subtle warm sand dividing lines.

Top Centered Typography (Dark charcoal-espresso):
- Main Title: "[INFINITE LAYOUT POSSIBILITIES / VERSATILITY TITLE]"
- Subtitle: "[Modular Design Tailored to Your Outdoor Space / SUBTITLE]"

Three (3) balanced, evenly spaced rectangular lifestyle cards side-by-side with thin rounded borders and soft shadows:

Left Card:
- Photo: [PRODUCT_TITLE] configured in [Layout 1, e.g., L-SHAPE SECTIONAL - cozy family lounging corner layout on a sunlit terrace].
- Blueprint: Minimalist architectural top-view line diagram of the L-shape arrangement directly below the photo.
- Label: "L-SHAPE SECTIONAL" (bold uppercase)
- Caption: "Cozy Family Lounging"

Center Card:
- Photo: [PRODUCT_TITLE] configured in [Layout 2, e.g., U-SHAPE CONVERSATION - symmetrical gathering layout on patio].
- Blueprint: Minimalist architectural top-view line diagram of the U-shape arrangement directly below the photo.
- Label: "U-SHAPE CONVERSATION" (bold uppercase)
- Caption: "Ideal for Hosting & Entertaining"

Right Card:
- Photo: [PRODUCT_TITLE] configured in [Layout 3, e.g., SEPARATE SEATING - dispersed armchair and loveseat layout].
- Blueprint: Minimalist architectural top-view line diagram of the separate seating arrangement directly below the photo.
- Label: "SEPARATE SEATING" (bold uppercase)
- Caption: "Flexible Open-Space Flow"

Bottom Summary Bar:
- "[e.g., Modular Pieces • Rearrange Effortlessly to Fit Any Patio, Deck, or Yard]"

Crisp e-commerce catalog aesthetic, 100% English, zero Chinese text, zero typos.`
    },
    {
      name: 'Module 4: 多场景展示 (Multi-Scene Lifestyle Carousel)',
      prompt: `A high-end Amazon Premium A+ Content 4-scene lifestyle banner (1464x600 px multi-environment infographic) for [BRAND_NAME] [PRODUCT_TITLE].

Background: Clean alabaster off-white e-commerce layout with natural light.

Top Centered Typography:
- Main Title: "[SCENIC LIVING IN EVERY ENVIRONMENT / SCENE_TITLE]"
- Subtitle: "[4 Scenic Layouts Tailored to Your Outdoor Space / SUBTITLE]"

Navigation Bar (Subtle pill-shaped tabs with navigation arrows '<' and '>'):
- [Oceanfront Terrace] | [Backyard Garden] | [Sunlit Porch] | [Poolside Oasis]

Four (4) side-by-side vertical environmental lifestyle photo cards with rounded corners:
1. Panel 1 (Left):
   - Tag badge: "Oceanfront Terrace"
   - Scene: [PRODUCT_TITLE] on a sunny sea-view terrace with glass railings, olive trees, and blue ocean vista.
2. Panel 2 (Center-Left):
   - Tag badge: "Backyard Garden"
   - Scene: [PRODUCT_TITLE] on a natural stone backyard patio surrounded by lush green lawn, flowers, and mature trees.
3. Panel 3 (Center-Right):
   - Tag badge: "Covered Porch"
   - Scene: [PRODUCT_TITLE] under a covered timber porch/veranda with white columns, sheer curtains, and warm lighting.
4. Panel 4 (Right):
   - Tag badge: "Poolside Oasis"
   - Scene: [PRODUCT_TITLE] on a sunlit stone pool deck next to a turquoise swimming pool with sun loungers and villa architecture.

Bottom Summary Ribbon:
- "[e.g., All-Weather Materials • UV-Resistant • Designed for Seamless Outdoor Living]"

Cohesive daylighting across all four scenes, luxury lifestyle photography, 100% English, zero Chinese text, zero typos.`
    },
    {
      name: 'Module 5: 尺寸规格与包装运输 (Dimensions & Shipping)',
      prompt: `A high-end Amazon Premium A+ Content dimensions and shipping specification infographic banner (1464x600 px widescreen layout) for [BRAND_NAME] [PRODUCT_TITLE].

Background: Clean, bright, airy off-white technical diagram canvas.

Top Centered Typography:
- Main Title: "[DIMENSIONS & 2-BOX SHIPPING / DIMENSIONS_TITLE]"
- Subtitle: "[Designed to Fit Your Space • Delivered Conveniently / SUBTITLE]"

Left Section (~62% width - Product Piece Dimensions):
Individual isometric product drawings of each piece with neat measurement lines, arrows, and precise imperial dimensions:
- [Piece 1, e.g., Corner Chair]: "26.0\\"H × 28.7\\"W × 28.7\\"D", labeled "Corner Chair"
- [Piece 2, e.g., Armless Chair]: "26.0\\"H × 25.2\\"W × 28.7\\"D", labeled "Armless Chair"
- [Piece 3, e.g., Coffee Table]: "13.8\\"H × 25.2\\"W × 25.2\\"D", labeled "Coffee Table"
- [Piece 4, e.g., Cushion]: "3.1\\" Thickness", labeled "Cushion High-Density Foam"
- Capacity Badge: Circular/shield icon "350 lbs Capacity Per Seat"

Right Section (~38% width - Shipping & Assembly Card inside a rounded cream/kraft box):
- Top header: "SHIPPED IN [e.g., 2] PACKAGES"
- Realistic 3D illustration of [e.g., two heavy-duty corrugated shipping cartons labeled BOX 1 and BOX 2] with parcel handling icons.
- Bulleted specifications with clean icons:
  * "Box Dimensions: [e.g., 31.1\\" × 26.4\\" × 18.1\\"]"
  * "Total Weight: [e.g., 157 lbs (71.16 kg)]"
  * "[e.g., 350 lbs Capacity Per Seat]"
  * "All Hardware & Tools Included"
  * "Note: Packages may arrive on different days"

Bottom Summary Ribbon:
- "[e.g., Complete Set Includes: 2 Corner Chairs • 4 Armless Chairs • 1 Coffee Table • All Cushions]"

Precision engineering blueprint style, accurate measurement indicators, 100% English, zero Chinese text, zero typos.`
    },
    {
      name: 'Module 6: 情感生活收尾 (Lifestyle Closing Banner)',
      prompt: `A high-end Amazon Premium A+ Content lifestyle closing banner (1464x600 px widescreen campaign photograph) for [BRAND_NAME] [PRODUCT_TITLE].

The visual features a candid, emotional, medium-format commercial lifestyle photograph of a group of family and friends ([e.g., 4 to 5 adults]) relaxing, chatting, and enjoying refreshments on [PRODUCT_TITLE] at golden hour sunset on an outdoor [setting, e.g., coastal villa terrace / modern patio].

The people are casually interacting, laughing, holding drinks, completely relaxed and unposed, creating a warm, inviting, welcoming atmosphere.

The fully assembled [PRODUCT_TITLE] is shown comfortably arranged on an outdoor rug with soft throw cushions and minimal styling.
Setting: Expansive outdoor environment [e.g., sea view, glowing late-afternoon sun, greenery, warm ambient light].

Typography & Copy Overlay (upper center/left in warm-white and soft ivory editorial lettering):
- Main Title: "[YOUR OUTDOOR SANCTUARY / EMOTIONAL_HOOK]" in bold, elegant serif uppercase
- Subtitle: "[Where Memories Gather & Conversations Unwind / SUBTITLE]" in tracked sans-serif

Bottom Trust Banner (thin semi-transparent frosted bar across bottom):
- "[e.g., Rust-Resistant Frame  •  All-Weather Wicker  •  Easy 1-Person Assembly  •  1-Year Warranty]"

Warm, radiant daylight, rich candid human connection, high-end lifestyle catalog aesthetic, 100% English, zero Chinese text, zero typos.`
    }
  ];

  db.prepare(`
    INSERT INTO suite_templates (
      id, user_id, template_type, name, badge, category, cover_url, description, slots_json, aplus_slots_json, is_system, sort_order
    )
    VALUES (?, NULL, 'aplus', ?, ?, ?, ?, ?, '[]', ?, 1, 1)
    ON CONFLICT(id) DO UPDATE SET
      template_type = excluded.template_type,
      name = excluded.name,
      badge = excluded.badge,
      category = excluded.category,
      cover_url = excluded.cover_url,
      description = excluded.description,
      aplus_slots_json = excluded.aplus_slots_json,
      is_system = 1,
      sort_order = excluded.sort_order,
      updated_at = datetime('now')
  `).run(
    'aplus-tpl-outdoor-luxury',
    '亚马逊高级 A+ · 户外轻奢 6 模块（1464×600）',
    '官方模板',
    '家居生活',
    '/tpl-aplus-outdoor-luxury.jpg',
    '官方锁定模板（不可修改）：涵盖品牌全景首图、工艺材质微距、多形态摆放、4 场景展示、尺寸包装运输与情感生活收尾共 6 个 1464×600 高级 A+ 模块',
    JSON.stringify(officialOutdoorAplusSlots)
  );

  // Dedicated Locked Official Main Image Suite Template: Outdoor Modular Luxury (7 Images, 1:1 2000x2000)
  const officialOutdoorMainSlots = [
    {
      name: '图 1：无文字全景场景主图 (Main Lifestyle Hero)',
      prompt: `A high-end Amazon main lifestyle photograph (1:1 square, 2000x2000 px) showcasing the complete [PRODUCT_NAME] ([e.g., 7-Piece Modular Outdoor Patio Conversation Set]) arranged on a sunlit Mediterranean coastal villa terrace.

Product Details:
- Complete set featuring [e.g., handwoven natural tan PE wicker, cream-white cushions, champagne-gold tapered metal legs, and a tempered-glass coffee table], placed neatly on a neutral textured outdoor area rug.
- Styled minimally with a casually draped linen throw blanket, white ceramic vases, a coffee cup, and a hardcover book on the coffee table.

Environment & Lighting:
- Bright, warm late-afternoon sunlight casting soft natural shadows across pale stone tiles.
- Expansive panoramic blue ocean view behind frameless glass railings, modern white stucco villa architecture with black-framed glass doors, and potted olive trees and greenery.

Composition:
- Slightly elevated 3/4 wide-angle perspective showing every piece clearly without overlapping or cropping.
- Clean, text-free, no logos, no watermarks, ultra-sharp commercial catalog photography, photorealistic.`
    },
    {
      name: '图 2：坐垫回弹与防滑细节图 (Cushion Resilience & Anti-Slip)',
      prompt: `An Amazon secondary infographic image (1:1 square, 2000x2000 px) highlighting cushion bounce and anti-slip design for [PRODUCT_NAME].

Main Scene:
- On a bright, sunlit coastal stone terrace overlooking the sea, a happy young child in neutral beige casual clothes is captured mid-jump with arms raised joyfully above the sofa section of the [PRODUCT_NAME] ([MATERIAL & COLOR]).

Top-Left Typography (Dark espresso serif headline + clean sans-serif subtitle):
- Headline: "High-Resilience Cushioning"
- Subtitle: "Engineered for Lasting Bounce & Support"

Top-Right Inset Card:
- A clean vertical rounded-rectangle inset photo with a thin white border showing a close-up of the child's feet pressing into the plush cushion, visibly demonstrating soft compression and strong support.

Bottom-Left Callout:
- A circular macro close-up inset with a thin gold-beige border showing [e.g., dotted anti-slip cushion base fabric], connected by a subtle dotted pointer line to the underside of the seat cushion.
- Extending from the right side of the circle is a semi-transparent white pill-shaped banner with clean dark text:
  Title: "[e.g., Anti-Slip Base]"
  Subtext: "[e.g., Keeps cushions securely in place]"

Bright natural daylight, warm coastal luxury aesthetic, 100% English, crisp typography, zero typos, photorealistic.`
    },
    {
      name: '图 3：核心材质与坐垫厚度拼图 (Material & Thickness Split-Screen)',
      prompt: `An Amazon secondary split-screen material infographic (1:1 square, 2000x2000 px) for [PRODUCT_NAME].

Layout: Vertical split-screen composition (~58% left side, ~42% right side).

Left Section:
- A rounded-corner close-up lifestyle photograph of the [PRODUCT_NAME] armrest, seat cushion, and tapered leg bathed in warm golden-hour sunlight on a coastal terrace.
- A crisp white double-headed measurement arrow pointing to the side edge of the seat cushion with bold stylized callout text: "[e.g., 4\\" THICK CUSHION]".

Right Section:
- Full-height vertical macro close-up photograph of [e.g., natural tan handwoven PE rattan basketweave texture] showing intricate, durable craftsmanship.
- Top-right elegant white script/italic serif typography with soft drop shadow: "[e.g., Premium Handwoven Rattan]".

Bottom Overlay Typography (Spanning across the lower-left and center-bottom):
- Bold uppercase white sans-serif lettering with subtle warm-brown outline/shadow:
  "[e.g., ALL-WEATHER • UV RESISTANT • TEAR RESISTANT]"

Warm editorial lighting, high-contrast macro detail, 100% English, zero typos, photorealistic.`
    },
    {
      name: '图 4：承重结构与工艺卖点图 (Heavy-Duty Structure & Craftsmanship)',
      prompt: `An Amazon secondary structural craftsmanship infographic (1:1 square, 2000x2000 px) for [PRODUCT_NAME].

Background: Bright, sunlit Mediterranean stone terrace with soft ocean view and olive tree branches in the upper right, softly fading into a clean warm-ivory gradient on the right side for text legibility.

Left Column (~48% width):
- Top-Left Badge: A dark taupe circular emblem with a subtle dashed inner ring, shield-checkmark icon, and uppercase text "HEAVY DUTY".
- Mid-Left: A crisp 3/4 view of a single [e.g., corner chair] from the [PRODUCT_NAME] sitting on the stone patio.
- Bottom-Left Inset: A large circular macro close-up with a dark bronze border showing [e.g., the tapered champagne-gold steel leg and woven wicker corner], with clean white text at the bottom of the circle: "[e.g., Champagne-Gold Steel Legs]".

Right Column (~52% width):
- Top Headline (Dark charcoal serif): "Built Strong. Built for Living."
- Subtitle (Clean sans-serif): "Thoughtful craftsmanship for daily outdoor comfort."
- Four (4) stacked feature rows separated by thin horizontal lines, each with a translucent white circular icon on the left and bold title + 2-line description on the right:
  1. [Steel Profile Icon] "[e.g., Alloy Steel Base]" — "[e.g., Heavy-duty steel legs finished in rust-proof champagne-gold for lasting outdoor wear.]"
  2. [Weight/Stability Icon] "[e.g., Robust Stability]" — "[e.g., Modular frame designed to resist shifting and wobbling on uneven ground.]"
  3. [Foot Pad Icon] "[e.g., Surface-Safe Glides]" — "[e.g., Fitted with non-marking foot caps that protect your patio and deck from scratches.]"
  4. [Capacity Icon labeled '[e.g., 350 lbs]'] "[e.g., Heavy-Duty Capacity]" — "[e.g., Artisan-engineered frame built to support guests with reliable durability.]"

Clean luxury catalog layout, 100% English, crisp vector icons, zero typos.`
    },
    {
      name: '图 5：模块化自由组合图 (Modular Versatility & Layouts)',
      prompt: `An Amazon secondary modular layout infographic (1:1 square, 2000x2000 px) for [PRODUCT_NAME].

Layout: Two-column grid with a clean warm-cream sidebar on the left (~36% width) and three (3) equal-height horizontal lifestyle photos stacked vertically on the right (~64% width), separated by thin white borders.

Left Sidebar (Warm off-white background):
- Top Title (Dark taupe serif): "MODULAR VERSATILITY"
- Subtitle (Clean sans-serif): "Create Your Ideal Outdoor Setup"
- Three (3) numbered layout blocks aligned with the right-side photos, each featuring a large serif number ("01", "02", "03") with a vertical accent line, uppercase layout name, and a clean minimalist black-line top-view architectural blueprint:
  * "01  [e.g., L-SHAPE]" + [Top-view L-shape diagram]
  * "02  [e.g., U-SHAPE]" + [Top-view U-shape diagram]
  * "03  [e.g., SEPARATE]" + [Top-view separate seating diagram]

Right Column (3 Stacked Lifestyle Photos of [PRODUCT_NAME]):
- Top Photo: [PRODUCT_NAME] arranged in an L-shape sectional on a sunlit sea-view terrace with decorative throw pillows.
- Middle Photo: [PRODUCT_NAME] arranged in a U-shape conversation layout with 3 friends casually relaxing, chatting, and holding drinks on a bright terrace.
- Bottom Photo: [PRODUCT_NAME] arranged as separate loveseats and armchairs beside a turquoise infinity pool with ocean view.

Cohesive golden-hour Mediterranean lighting across all three scenes, crisp architectural diagrams, 100% English, zero typos.`
    },
    {
      name: '图 6：产品尺寸与规格参数图 (Dimensions & Specifications)',
      prompt: `An Amazon secondary dimensions and specifications infographic (1:1 square, 2000x2000 px) for [PRODUCT_NAME].

Background: Clean, airy warm-beige studio patio backdrop with soft natural botanical sunlight shadows.

Header Section:
- Top-Left: Bold dark navy/charcoal sans-serif title "DIMENSIONS & SPECIFICATIONS", subtitle "[e.g., 7-PIECE MODULAR OUTDOOR PATIO SET]", and a small sand-colored pill badge "[e.g., 7 PCS COMPLETE SET]".
- Top-Right: Two rounded translucent white info cards side-by-side:
  * Card 1: Box icon + "SHIPPED IN [e.g., 2] PACKAGES" + subtext "Hardware & guide included"
  * Card 2: Weight icon ("LB") + "[e.g., 350 LBS] WEIGHT CAPACITY" + subtext "Per seat - Heavy-duty steel frame"

Middle Section:
- Clean 3/4 view of the full [PRODUCT_NAME] set arranged neatly with dark thin double-headed overall dimension arrows above the sections: "[e.g., Approx. 82.6\\"]" and "[e.g., Approx. 50.4\\"]".

Bottom Section (Three equal-width white rounded cards side-by-side):
- Card 1: Header "[e.g., 2 × CORNER SOFA]" with dark circular badge "×2". Isometric cutout of the corner chair with precise W×D×H arrows ([e.g., 28.7\\" W, 28.7\\" D, 26\\" H]). Bottom caption: "[e.g., Seat Width: 25.2\\" | Cushion: 3.1\\"]".
- Card 2: Header "[e.g., 4 × ARMLESS SOFA]" with dark circular badge "×4". Isometric cutout of the armless chair with precise W×D×H arrows ([e.g., 25.2\\" W, 28.7\\" D, 26\\" H]). Bottom caption: "[e.g., Thick High-Density Foam]".
- Card 3: Header "[e.g., 1 × COFFEE TABLE]" with dark circular badge "×1". Isometric cutout of the coffee table with precise W×D×H arrows ([e.g., 25.2\\" W, 25.2\\" D, 13.8\\" H]). Bottom caption: "[e.g., Tempered Glass Top]".

Ultra-clean technical e-commerce layout, accurate arrow alignments, 100% English, zero spelling errors.`
    },
    {
      name: '图 7：品牌氛围场景收尾图 (Brand Lifestyle & Atmosphere)',
      prompt: `A high-end Amazon brand lifestyle closing image (1:1 square, 2000x2000 px) for [PRODUCT_NAME].

Scene & Styling:
- The complete [PRODUCT_NAME] ([MATERIAL & COLOR]) arranged in an inviting L-shape with a separate armchair on a textured woven jute rug under a sunlit Mediterranean wooden pergola terrace.
- Styled warmly with earthy accent throw pillows (olive green, terracotta, warm taupe, and striped), a draped knitted throw blanket, rustic ceramic vases, and a bowl of fresh lemons on the coffee table.
- Architectural background: Textured warm stucco wall with recessed niches holding firewood, potted olive trees and flowering plants in terracotta planters, and a bright coastal ocean view opening on the right.
- Golden-hour sunlight filtering through the overhead wooden beams, casting rich architectural shadows across the wall and patio.

Top-Left Typography Overlay:
- Large, elegant white serif headline: "[e.g., MODULAR LUXURY]"
- Clean white sans-serif subtitle: "[e.g., 7-Piece All-Weather Wicker Patio Set]"
- Dark charcoal sans-serif tagline: "[e.g., Flexible Arrangements • Premium Comfort • Timeless Design]"

Editorial interior-design magazine quality, warm natural sunlight, 100% English, zero typos, photorealistic.`
    },
    {
      name: '预留附图 8（选填）',
      prompt: ''
    }
  ];

  db.prepare(`
    INSERT INTO suite_templates (
      id, user_id, template_type, name, badge, category, cover_url, description, slots_json, aplus_slots_json, is_system, sort_order
    )
    VALUES (?, NULL, 'suite', ?, ?, ?, ?, ?, ?, '[]', 1, 1)
    ON CONFLICT(id) DO UPDATE SET
      template_type = excluded.template_type,
      name = excluded.name,
      badge = excluded.badge,
      category = excluded.category,
      cover_url = excluded.cover_url,
      description = excluded.description,
      slots_json = excluded.slots_json,
      is_system = 1,
      sort_order = excluded.sort_order,
      updated_at = datetime('now')
  `).run(
    'suite-tpl-outdoor-luxury',
    '亚马逊轻奢户外 · 7 张完整主附图模板（1:1）',
    '官方模板',
    '家居生活',
    '/tpl-suite-outdoor-luxury.webp',
    '官方锁定模板（不可修改）：涵盖无文字全景主图、坐垫回弹防滑、材质厚度分屏、承重工艺卖点、模块化组合、尺寸参数与品牌氛围收尾共 7 张 2000×2000 主附图',
    JSON.stringify(officialOutdoorMainSlots)
  );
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

/**
 * Idempotently ensure built-in SCAPI provider (env-key managed) & Phase-1 SCAPI models exist.
 * Does NOT overwrite user/admin customizations if already present.
 */
function ensureScapiCatalog() {
  db.prepare(`
    INSERT OR IGNORE INTO providers (id, name, base_url, api_key, provider_type, custom_headers, is_enabled, is_builtin)
    VALUES (?, ?, ?, '', 'scapi-env', '{}', 1, 1)
  `).run('provider-scapi', 'SCAPI 官方中转站 (环境变量密钥)', SCAPI_BASE_URL);

  const insertModel = db.prepare(`
    INSERT OR IGNORE INTO models (
      id, provider_id, display_name, model_key, media_type, adapter_type,
      supports_reference, description, config_json, is_enabled, sort_order
    )
    VALUES (?, 'provider-scapi', ?, ?, ?, 'scapi', 1, ?, ?, 1, ?)
  `);

  const syncMediaType = db.prepare(`
    UPDATE models SET media_type = ?, updated_at = datetime('now')
    WHERE id = ? AND provider_id = 'provider-scapi' AND media_type != ?
  `);

  for (const spec of SCAPI_MODEL_SPECS) {
    const targetMedia = spec.mediaType || 'image';
    insertModel.run(
      spec.id,
      spec.displayName,
      spec.modelKey,
      targetMedia,
      spec.description,
      JSON.stringify({
        endpoint: spec.endpoint,
        statusEndpoint: spec.statusEndpoint,
        docId: spec.docId,
        referenceField: spec.referenceField,
        referenceFormat: spec.referenceFormat
      }),
      spec.sortOrder
    );
    syncMediaType.run(targetMedia, spec.id, targetMedia);
  }
}

ensureScapiCatalog();

function ensureDefaultAnnouncement() {
  const row = db.prepare('SELECT COUNT(*) AS count FROM announcements').get();
  if ((row?.count || 0) === 0) {
    db.prepare(`
      INSERT INTO announcements (id, title, tag, content, is_pinned, author_name)
      VALUES (?, ?, ?, ?, 1, '系统管理员')
    `).run(
      'ann-welcome-default',
      '【站点上新】欢迎使用闪电空间 AI 创作工作台',
      '重要通知 · 置顶',
      '「闪电空间」现已全面支持多引擎 AI 生图、画笔多部位局部精修、一套主图 (1:1)、一套 A+ (21:9) 及多款云端视频生成模型。\n\n管理员可在本页面直接新增、修改、置顶或删除站点公告，方便向全体成员同步最新模型动态、活动通知与使用提醒。'
    );
  }
}

ensureDefaultAnnouncement();

export function isAdminInitialized() {
  const row = db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get();
  return (row?.count || 0) > 0;
}

export function getSiteConfig() {
  const rows = db
    .prepare(
      "SELECT key, value FROM app_settings WHERE key IN ('site_name', 'allow_registration', 'site_announcement', 'require_email_verification', 'new_user_signup_credits')"
    )
    .all();
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    site_name: map.site_name || '闪电空间',
    allow_registration: map.allow_registration !== 'false',
    site_announcement: map.site_announcement || '',
    require_email_verification: map.require_email_verification === 'true',
    new_user_signup_credits: Math.max(0, Math.round(Number(map.new_user_signup_credits || 0) || 0)),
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
    credits: Number(row.credits || 0),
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
    '2:3': { size: '1024x1536', width: 1024, height: 1536 },
    '21:9': { size: '1456x624', width: 1456, height: 624 }
  };
  return map[ratio] || map['1:1'];
}
