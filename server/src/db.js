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
    mode TEXT NOT NULL CHECK(mode IN ('t2i', 'i2i', 'ecom', 'material', 'suite', 't2v', 'i2v')),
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
    name TEXT NOT NULL,
    badge TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    slots_json TEXT NOT NULL DEFAULT '[]',
    is_system INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_suite_templates_user_id ON suite_templates(user_id);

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
        !tableRow.sql.includes("'suite'")));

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
        CREATE TABLE generations_v3 (
          id TEXT PRIMARY KEY,
          user_id TEXT DEFAULT NULL,
          batch_id TEXT NOT NULL DEFAULT '',
          mode TEXT NOT NULL CHECK(mode IN ('t2i', 'i2i', 'ecom', 'material', 'suite', 't2v', 'i2v')),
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

        INSERT INTO generations_v3 (${copyCols.join(', ')})
        SELECT ${copyCols.join(', ')} FROM generations;

        DROP TABLE generations;
        ALTER TABLE generations_v3 RENAME TO generations;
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

  // Seed built-in 8-slot Main Image Suite templates if empty
  const suiteTplCount = db.prepare('SELECT COUNT(*) AS count FROM suite_templates').get().count;
  if (suiteTplCount === 0) {
    const insertSuiteTpl = db.prepare(`
      INSERT INTO suite_templates (id, user_id, name, badge, description, slots_json, is_system, sort_order)
      VALUES (?, NULL, ?, ?, ?, ?, 1, ?)
    `);

    const defaultSuiteTemplates = [
      {
        id: 'suite-tpl-amazon-8',
        name: '亚马逊全套 8 张主附图模板',
        badge: '官方推荐',
        description: '覆盖纯白主图、核心卖点、生活场景、工艺细节、尺寸参数、多角度、使用对比与品牌氛围完整 8 图体系',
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
        ]
      },
      {
        id: 'suite-tpl-lifestyle-warm',
        name: '温馨家居生活氛围套图',
        badge: '家居爆款',
        description: '主打欧美自然光家居与庭院生活感，柔和暖色调统一全套 8 张主附图视觉调性',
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
        ]
      },
      {
        id: 'suite-tpl-tech-minimal',
        name: '3C 极简科技风套图',
        badge: '科技极简',
        description: '冷灰纯白与金属光影基调，适合数码、小家电与现代工业设计类产品 8 张套图',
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
        ]
      }
    ];

    for (const tpl of defaultSuiteTemplates) {
      insertSuiteTpl.run(
        tpl.id,
        tpl.name,
        tpl.badge,
        tpl.description,
        JSON.stringify(tpl.slots),
        tpl.sort_order
      );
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
    VALUES (?, 'provider-scapi', ?, ?, 'image', 'scapi', 1, ?, ?, 1, ?)
  `);

  for (const spec of SCAPI_MODEL_SPECS) {
    insertModel.run(
      spec.id,
      spec.displayName,
      spec.modelKey,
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
  }
}

ensureScapiCatalog();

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
    '2:3': { size: '1024x1536', width: 1024, height: 1536 }
  };
  return map[ratio] || map['1:1'];
}
