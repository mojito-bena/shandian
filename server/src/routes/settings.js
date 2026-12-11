import { Router } from 'express';
import { db, DEFAULT_ECOM_PROMPT, DEFAULT_MATERIAL_PROMPT } from '../db.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

function readAllSettings() {
  const ecomRow = db.prepare("SELECT value FROM app_settings WHERE key = 'ecom_default_prompt'").get();
  const matRow = db.prepare("SELECT value FROM app_settings WHERE key = 'material_default_prompt'").get();
  return {
    ecom_default_prompt: ecomRow?.value ?? DEFAULT_ECOM_PROMPT,
    initial_ecom_default_prompt: DEFAULT_ECOM_PROMPT,
    material_default_prompt: matRow?.value ?? DEFAULT_MATERIAL_PROMPT,
    initial_material_default_prompt: DEFAULT_MATERIAL_PROMPT
  };
}

router.get('/', (_req, res) => {
  res.json(readAllSettings());
});

router.put('/', (req, res) => {
  const { ecom_default_prompt, material_default_prompt } = req.body || {};

  if (ecom_default_prompt !== undefined) {
    if (typeof ecom_default_prompt !== 'string' || !ecom_default_prompt.trim()) {
      return res.status(400).json({ error: '电商默认提示词不能为空' });
    }
    db.prepare(`
      INSERT INTO app_settings (key, value, updated_at)
      VALUES ('ecom_default_prompt', ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `).run(ecom_default_prompt.trim());
  }

  if (material_default_prompt !== undefined) {
    if (typeof material_default_prompt !== 'string' || !material_default_prompt.trim()) {
      return res.status(400).json({ error: '材质替换默认提示词不能为空' });
    }
    db.prepare(`
      INSERT INTO app_settings (key, value, updated_at)
      VALUES ('material_default_prompt', ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `).run(material_default_prompt.trim());
  }

  res.json(readAllSettings());
});

export default router;
