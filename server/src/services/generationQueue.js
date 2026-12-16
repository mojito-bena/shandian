import { db, safeJsonParse } from '../db.js';
import { getAdapter } from '../adapters/index.js';
import {
  downloadScapiOutput,
  queryScapiTaskStatus,
  submitScapiTask
} from '../adapters/scapiAdapter.js';
import { decryptSecret, sanitizeLogText } from '../utils/security.js';
import { writeAuditLog } from '../utils/audit.js';
import { refundGenerationCredits } from './credits.js';

const MAX_CONCURRENCY = Math.max(1, Math.min(12, Number(process.env.MAX_CONCURRENT_GENERATIONS) || 4));
const SCAPI_POLL_INTERVAL_MS = Math.max(1500, Number(process.env.SCAPI_POLL_INTERVAL_MS) || 2500);
const SCAPI_MAX_POLL_ATTEMPTS = Math.max(20, Number(process.env.SCAPI_MAX_POLL_ATTEMPTS) || 140);

const pendingQueue = [];
const queuedSet = new Set();
const activeJobs = new Set();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function updateJobProgress(jobId, { progress, remote_status, remote_task_id, status }) {
  const updates = [];
  const params = [];
  if (typeof status === 'string' && status) {
    updates.push('status = ?');
    params.push(status);
  }
  if (typeof progress === 'number') {
    updates.push('progress = ?');
    params.push(Math.max(0, Math.min(99, Math.round(progress))));
  }
  if (typeof remote_status === 'string') {
    updates.push('remote_status = ?');
    params.push(remote_status);
  }
  if (typeof remote_task_id === 'string' && remote_task_id) {
    updates.push('remote_task_id = ?');
    params.push(remote_task_id);
  }
  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    params.push(jobId);
    db.prepare(`UPDATE generations SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }
}

function computeElapsedMs(job) {
  const now = Date.now();
  if (job?.started_at_ms && Number(job.started_at_ms) > 0) {
    return Math.max(100, now - Number(job.started_at_ms));
  }
  if (job?.created_at) {
    const raw = String(job.created_at);
    const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw) ? raw.replace(' ', 'T') + 'Z' : raw;
    const t = Date.parse(iso);
    if (!Number.isNaN(t)) return Math.max(100, now - t);
  }
  return null;
}

function markJobSucceeded(jobId, job, result) {
  const elapsedMs = computeElapsedMs(job);
  db.prepare(`
    UPDATE generations
    SET status = 'succeeded',
        progress = 100,
        remote_status = '已完成',
        output_url = ?,
        remote_output_url = ?,
        mime_type = ?,
        width = ?,
        height = ?,
        duration_ms = ?,
        error_message = '',
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    result.outputUrl || '',
    result.remoteOutputUrl || '',
    result.mimeType || '',
    result.width || job.width,
    result.height || job.height,
    elapsedMs,
    jobId
  );

  writeAuditLog({
    level: 'info',
    category: 'generation',
    action: 'generation_succeeded',
    actorUser: job.user_id ? { id: job.user_id, username: '' } : null,
    targetType: 'generation',
    targetId: jobId,
    details: {
      model: job.model_name,
      mode: job.mode,
      aspect_ratio: job.aspect_ratio,
      resolution: job.resolution || '',
      output_format: job.output_format || '',
      remote_task_id: job.remote_task_id || ''
    }
  });
}

function markJobFailed(jobId, job, errorMessage) {
  const safeError = sanitizeLogText(errorMessage || '未知生成错误');
  const elapsedMs = computeElapsedMs(job);
  db.prepare(`
    UPDATE generations
    SET status = 'failed',
        remote_status = '生成失败',
        error_message = ?,
        duration_ms = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(safeError, elapsedMs, jobId);

  // Automatically refund charged credits if the generation failed (idempotent, at most once)
  const refundRes = refundGenerationCredits(jobId, `${job.model_name || 'AI 生图'} 任务失败自动退还积分`);

  writeAuditLog({
    level: 'error',
    category: 'generation',
    action: 'generation_failed',
    actorUser: job.user_id ? { id: job.user_id, username: '' } : null,
    targetType: 'generation',
    targetId: jobId,
    details: {
      model: job.model_name,
      mode: job.mode,
      remote_task_id: job.remote_task_id || '',
      error: safeError,
      credits_refunded: refundRes.refunded ? refundRes.amount : 0
    }
  });
}

/**
 * Execute a SCAPI generation job with strict two-phase persistence:
 *   Phase 1: Submit to SCAPI only if remote_task_id is empty, then immediately persist remote_task_id.
 *   Phase 2: Poll GET /api/async/detail?id=<remote_task_id> until status=2 (success) or status=3 (failed).
 * This guarantees no duplicate submission or duplicate billing on retries/restarts.
 */
async function executeScapiJob(job, provider, model, modelConfig) {
  let taskId = String(job.remote_task_id || '').trim();
  const isVideo = job.media_type === 'video';

  if (!taskId) {
    updateJobProgress(job.id, {
      status: 'running',
      progress: 12,
      remote_status: isVideo ? '正在向 SCAPI 提交异步视频任务...' : '正在向 SCAPI 提交异步生图任务...'
    });

    const submitted = await submitScapiTask({ job, provider, model, modelConfig });
    taskId = submitted.taskId;
    job.remote_task_id = taskId;

    // Immediately persist remote_task_id so any restart resumes polling instead of re-submitting
    updateJobProgress(job.id, {
      status: 'running',
      progress: 20,
      remote_task_id: taskId,
      remote_status: `任务已提交 (${taskId.slice(0, 18)}...)，等待云端处理...`
    });

    writeAuditLog({
      level: 'info',
      category: 'generation',
      action: 'scapi_task_submitted',
      actorUser: job.user_id ? { id: job.user_id, username: '' } : null,
      targetType: 'generation',
      targetId: job.id,
      details: {
        model: job.model_name,
        endpoint: submitted.endpoint,
        remote_task_id: taskId
      }
    });
  } else {
    updateJobProgress(job.id, {
      status: 'running',
      progress: Math.max(25, Number(job.progress) || 25),
      remote_status: `恢复查询任务状态 (${taskId.slice(0, 18)}...)...`
    });
  }

  const pollIntervalMs = Number(modelConfig.pollIntervalMs) || (isVideo ? 3500 : SCAPI_POLL_INTERVAL_MS);
  const maxAttempts = Number(modelConfig.maxPollAttempts) || (isVideo ? 260 : SCAPI_MAX_POLL_ATTEMPTS);

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await sleep(pollIntervalMs);

    // Stop polling if the user deleted the job while it was running
    const stillExists = db.prepare('SELECT id, status FROM generations WHERE id = ?').get(job.id);
    if (!stillExists || stillExists.status === 'succeeded' || stillExists.status === 'failed') {
      return null;
    }

    const status = await queryScapiTaskStatus({ taskId, provider, model, modelConfig });

    if (status.state === 'succeeded') {
      updateJobProgress(job.id, {
        progress: 92,
        remote_status: isVideo ? '云端视频渲染完成，正在下载保存 MP4...' : '云端生图完成，正在下载保存高清图像...'
      });
      const saved = await downloadScapiOutput(status.urls[0], job.output_format, job.media_type);
      return {
        ...saved,
        width: job.width,
        height: job.height
      };
    }

    if (status.state === 'failed') {
      throw new Error(status.errorMessage || 'SCAPI 任务生成失败');
    }

    const nextProgress = Math.min(89, 22 + Math.round((attempt / maxAttempts) * 67));
    updateJobProgress(job.id, {
      progress: nextProgress,
      remote_status: status.remoteStatus || '云端渲染中...'
    });
  }

  throw new Error('SCAPI 任务轮询超时，请稍后重试或联系管理员查看任务日志');
}

async function runSingleJob(jobId) {
  const rawJob = db.prepare('SELECT * FROM generations WHERE id = ?').get(jobId);
  if (!rawJob) return;
  if (rawJob.status === 'succeeded' || rawJob.status === 'failed') return;

  const job = {
    ...rawJob,
    reference_images_list: safeJsonParse(rawJob.reference_images, [])
  };

  const model = db.prepare('SELECT * FROM models WHERE id = ?').get(job.model_id);
  const provider = db.prepare('SELECT * FROM providers WHERE id = ?').get(job.provider_id);

  if (!model || !provider) {
    markJobFailed(jobId, job, '对应的模型或中转站渠道已被删除');
    return;
  }

  const providerWithHeaders = {
    ...provider,
    api_key: provider.provider_type === 'scapi-env' ? '' : decryptSecret(provider.api_key),
    custom_headers_obj: safeJsonParse(provider.custom_headers, {})
  };
  const modelConfig = safeJsonParse(model.config_json, {});

  try {
    let result;
    if (model.adapter_type === 'scapi') {
      result = await executeScapiJob(job, providerWithHeaders, model, modelConfig);
      if (!result) return; // Job was deleted or finalized externally
    } else {
      updateJobProgress(jobId, {
        status: 'running',
        progress: 8,
        remote_status: '任务已启动...'
      });

      const adapterFn = getAdapter(model.adapter_type);
      result = await adapterFn({
        job,
        provider: providerWithHeaders,
        model,
        modelConfig,
        onProgress: (patch) => updateJobProgress(jobId, patch)
      });
    }

    // Re-check existence before persisting result
    const stillExists = db.prepare('SELECT id FROM generations WHERE id = ?').get(jobId);
    if (!stillExists) return;
    markJobSucceeded(jobId, job, result);
  } catch (err) {
    const stillExists = db.prepare('SELECT id FROM generations WHERE id = ?').get(jobId);
    if (!stillExists) return;
    markJobFailed(jobId, job, err?.message || '未知生成错误');
  }
}

function pumpQueue() {
  while (activeJobs.size < MAX_CONCURRENCY && pendingQueue.length > 0) {
    const jobId = pendingQueue.shift();
    queuedSet.delete(jobId);
    if (!jobId || activeJobs.has(jobId)) continue;

    activeJobs.add(jobId);
    runSingleJob(jobId)
      .catch((err) => {
        console.error('[GenerationQueue Error]', sanitizeLogText(err?.message || String(err)));
      })
      .finally(() => {
        activeJobs.delete(jobId);
        pumpQueue();
      });
  }
}

/**
 * Safely enqueue a generation job. Prevents duplicate concurrent execution.
 */
export function enqueueGenerationJob(jobId) {
  if (!jobId || activeJobs.has(jobId) || queuedSet.has(jobId)) {
    return false;
  }
  queuedSet.add(jobId);
  pendingQueue.push(jobId);
  setImmediate(pumpQueue);
  return true;
}

/**
 * Recover unfinished jobs after a server restart WITHOUT double-submitting paid tasks.
 */
export function recoverPendingJobs() {
  const unfinished = db
    .prepare("SELECT id, status, remote_task_id, model_name, mode, user_id, started_at_ms, created_at FROM generations WHERE status IN ('queued', 'running') ORDER BY created_at ASC")
    .all();

  if (unfinished.length === 0) return { resumed: 0, interrupted: 0 };

  let resumed = 0;
  let interrupted = 0;

  for (const job of unfinished) {
    if (job.remote_task_id) {
      // Already submitted to remote API -> safely resume status polling only!
      enqueueGenerationJob(job.id);
      resumed++;
    } else if (job.status === 'queued') {
      // Never left queue -> safe to run
      enqueueGenerationJob(job.id);
      resumed++;
    } else {
      // Was in-flight before remote_task_id could be saved -> do NOT auto-resubmit to prevent double billing
      markJobFailed(
        job.id,
        job,
        '服务重启时该任务处于提交中，为避免重复扣费已停止自动重试，请确认后手动重试'
      );
      interrupted++;
    }
  }

  return { resumed, interrupted };
}

export function getQueueStats() {
  return {
    activeCount: activeJobs.size,
    pendingCount: pendingQueue.length,
    maxConcurrency: MAX_CONCURRENCY
  };
}
