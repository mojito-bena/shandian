<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import {
  ArrowUpRight,
  Bookmark,
  Brush,
  Check,
  CheckCircle2,
  Crop,
  Download,
  Eraser,
  Highlighter,
  ImagePlus,
  Layers,
  LayoutGrid,
  Loader2,
  MessageSquarePlus,
  Paintbrush,
  Redo2,
  RotateCcw,
  Save,
  ShoppingBag,
  Square,
  Trash2,
  Undo2,
  X
} from 'lucide-vue-next';
import { api } from '../api/client';
import type { BrushDraftItem, BrushRegionAnnotation, BrushReuseTarget } from '../types';

type BrushTool = 'region' | 'brush' | 'highlighter' | 'rect' | 'arrow' | 'eraser';

interface RegionColorMeta {
  hex: string;
  name: string;
}

const REGION_PALETTE: RegionColorMeta[] = [
  { hex: '#ef4444', name: '红框' },
  { hex: '#f59e0b', name: '黄框' },
  { hex: '#10b981', name: '绿框' },
  { hex: '#3b82f6', name: '蓝框' },
  { hex: '#a855f7', name: '紫框' },
  { hex: '#06b6d4', name: '青框' }
];

const props = defineProps<{
  open: boolean;
  imageUrl: string;
  imageTitle?: string;
  drafts: BrushDraftItem[];
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'saveDraft', draft: BrushDraftItem): void;
  (e: 'reuseDraft', payload: { draft: BrushDraftItem; target: BrushReuseTarget }): void;
  (e: 'deleteDraft', draftId: string): void;
  (e: 'notify', payload: { type: 'success' | 'error' | 'info'; message: string }): void;
}>();

const baseCanvasRef = ref<HTMLCanvasElement | null>(null);
const drawCanvasRef = ref<HTMLCanvasElement | null>(null);
const liveCanvasRef = ref<HTMLCanvasElement | null>(null);
const inlineInputRef = ref<HTMLInputElement | null>(null);

// Default to 'region' (局部框选编辑) when entering Brush Modal
const activeTool = ref<BrushTool>('region');
const strokeColor = ref<string>('#ef4444');
const brushSize = ref<number>(16);
const draftTitle = ref<string>('');

const loadingImage = ref<boolean>(false);
const loadError = ref<string>('');
const saving = ref<boolean>(false);
const savingTarget = ref<BrushReuseTarget | 'temp' | 'complete' | null>(null);

const canvasWidth = ref<number>(1024);
const canvasHeight = ref<number>(1024);

// Multi-region box annotations state
const regions = ref<BrushRegionAnnotation[]>([]);
const activeRegionId = ref<string>('');
const showInlinePopover = ref<boolean>(false);
const draftRegionBox = ref<{ x: number; y: number; w: number; h: number; color: string } | null>(null);

// Undo / Redo stacks of drawCanvas ImageData
const undoStack = ref<ImageData[]>([]);
const redoStack = ref<ImageData[]>([]);
const MAX_HISTORY = 24;

// Pointer drawing state
const isDrawing = ref<boolean>(false);
let startX = 0;
let startY = 0;
let lastX = 0;
let lastY = 0;
let strokePoints: { x: number; y: number }[] = [];

const colorSwatches = [
  { hex: '#ef4444', label: '醒目红' },
  { hex: '#f59e0b', label: '闪电黄' },
  { hex: '#10b981', label: '翡翠绿' },
  { hex: '#3b82f6', label: '科技蓝' },
  { hex: '#a855f7', label: '幻影紫' },
  { hex: '#ffffff', label: '纯白' },
  { hex: '#0f172a', label: '深黑' }
];

const sizePresets = [6, 14, 26, 44];

const secondaryReuseTargets: { id: BrushReuseTarget; label: string; icon: any; accent: string }[] = [
  { id: 'suite', label: '用于一套主图', icon: Layers, accent: 'bg-amber-500 hover:bg-amber-400 text-slate-950' },
  { id: 'aplus', label: '用于一套A+', icon: LayoutGrid, accent: 'bg-indigo-600 hover:bg-indigo-500 text-white' },
  { id: 'ecom', label: '用于电商主图', icon: ShoppingBag, accent: 'bg-violet-600 hover:bg-violet-500 text-white' },
  { id: 'material', label: '用于材质替换', icon: Paintbrush, accent: 'bg-cyan-600 hover:bg-cyan-500 text-white' }
];

const canUndo = computed(() => undoStack.value.length > 1);
const canRedo = computed(() => redoStack.value.length > 0);

const activeRegion = computed(() => regions.value.find((r) => r.id === activeRegionId.value) || null);

function getRegionColorName(hex: string): string {
  return REGION_PALETTE.find((p) => p.hex.toLowerCase() === hex.toLowerCase())?.name || '框选';
}

const compiledRegionalPrompt = computed(() => {
  const filled = regions.value.filter((r) => r.prompt.trim().length > 0);
  if (filled.length === 0) return '';
  const lines = filled.map(
    (r) => `${r.index}. 【部位 #${r.index}（${getRegionColorName(r.color)} #${r.index} 标注位置）】：${r.prompt.trim()}`
  );
  return [
    '请以参考垫图为基础进行精准局部编辑，严格按照图中彩色框选与编号位置修改对应部位；除标注框选的部位外，原图其余主体结构、未框选区域、构图比例与光影背景全部保持不变，且最终生成图片中必须去除所有辅助标注框与编号标记：',
    ...lines
  ].join('\n');
});

watch(
  () => [props.open, props.imageUrl] as const,
  async ([isOpen, url]) => {
    if (isOpen && url) {
      activeTool.value = 'region';
      regions.value = [];
      activeRegionId.value = '';
      showInlinePopover.value = false;
      draftRegionBox.value = null;
      draftTitle.value =
        (props.imageTitle || '').trim().slice(0, 36) || `局部标注_${new Date().toTimeString().slice(0, 5)}`;
      await nextTick();
      loadBaseImage(url);
    }
  },
  { immediate: true }
);

function loadBaseImage(rawUrl: string) {
  loadingImage.value = true;
  loadError.value = '';
  undoStack.value = [];
  redoStack.value = [];

  const img = new Image();
  img.crossOrigin = 'use-credentials';
  const sep = rawUrl.includes('?') ? '&' : '?';
  img.src = `${rawUrl}${sep}_brush=${Date.now()}`;

  img.onload = () => {
    const maxSide = 1920;
    let w = img.naturalWidth || 1024;
    let h = img.naturalHeight || 1024;
    if (Math.max(w, h) > maxSide) {
      const ratio = maxSide / Math.max(w, h);
      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }
    canvasWidth.value = w;
    canvasHeight.value = h;

    nextTick(() => {
      const baseCanvas = baseCanvasRef.value;
      const drawCanvas = drawCanvasRef.value;
      const liveCanvas = liveCanvasRef.value;
      if (!baseCanvas || !drawCanvas || !liveCanvas) return;

      baseCanvas.width = w;
      baseCanvas.height = h;
      drawCanvas.width = w;
      drawCanvas.height = h;
      liveCanvas.width = w;
      liveCanvas.height = h;

      const baseCtx = baseCanvas.getContext('2d');
      baseCtx?.clearRect(0, 0, w, h);
      baseCtx?.drawImage(img, 0, 0, w, h);

      const drawCtx = drawCanvas.getContext('2d');
      drawCtx?.clearRect(0, 0, w, h);

      const liveCtx = liveCanvas.getContext('2d');
      liveCtx?.clearRect(0, 0, w, h);

      pushSnapshot();
      loadingImage.value = false;
    });
  };

  img.onerror = () => {
    loadingImage.value = false;
    loadError.value = '图片读取失败，请点击下方「重新读取」后再试';
  };
}

function pushSnapshot() {
  const drawCanvas = drawCanvasRef.value;
  if (!drawCanvas) return;
  const ctx = drawCanvas.getContext('2d');
  if (!ctx) return;
  const snap = ctx.getImageData(0, 0, drawCanvas.width, drawCanvas.height);
  const next = [...undoStack.value, snap];
  if (next.length > MAX_HISTORY) next.shift();
  undoStack.value = next;
  redoStack.value = [];
}

function handleUndo() {
  if (!canUndo.value) return;
  const drawCanvas = drawCanvasRef.value;
  const ctx = drawCanvas?.getContext('2d');
  if (!drawCanvas || !ctx) return;

  const popped = undoStack.value[undoStack.value.length - 1];
  undoStack.value = undoStack.value.slice(0, -1);
  redoStack.value = [...redoStack.value, popped];

  const prev = undoStack.value[undoStack.value.length - 1];
  if (prev) {
    ctx.putImageData(prev, 0, 0);
  }
}

function handleRedo() {
  if (!canRedo.value) return;
  const drawCanvas = drawCanvasRef.value;
  const ctx = drawCanvas?.getContext('2d');
  if (!drawCanvas || !ctx) return;

  const next = redoStack.value[redoStack.value.length - 1];
  redoStack.value = redoStack.value.slice(0, -1);
  undoStack.value = [...undoStack.value, next];
  ctx.putImageData(next, 0, 0);
}

function handleClearAll() {
  const drawCanvas = drawCanvasRef.value;
  const ctx = drawCanvas?.getContext('2d');
  if (drawCanvas && ctx) {
    ctx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
    pushSnapshot();
  }
  regions.value = [];
  activeRegionId.value = '';
  showInlinePopover.value = false;
  draftRegionBox.value = null;
}

function reindexRegions() {
  regions.value = regions.value.map((r, i) => {
    const meta = REGION_PALETTE[i % REGION_PALETTE.length];
    return {
      ...r,
      index: i + 1,
      color: meta.hex,
      colorName: meta.name
    };
  });
}

function selectRegion(regionId: string, openInline = true) {
  activeRegionId.value = regionId;
  showInlinePopover.value = openInline;
  if (openInline) {
    nextTick(() => {
      inlineInputRef.value?.focus();
    });
  }
}

function removeRegion(regionId: string) {
  regions.value = regions.value.filter((r) => r.id !== regionId);
  reindexRegions();
  if (activeRegionId.value === regionId) {
    activeRegionId.value = regions.value[regions.value.length - 1]?.id || '';
    showInlinePopover.value = false;
  }
}

function getRegionBoxStyle(box: { x: number; y: number; w: number; h: number }) {
  const cw = Math.max(1, canvasWidth.value);
  const ch = Math.max(1, canvasHeight.value);
  return {
    left: `${(box.x / cw) * 100}%`,
    top: `${(box.y / ch) * 100}%`,
    width: `${(box.w / cw) * 100}%`,
    height: `${(box.h / ch) * 100}%`
  };
}

function getInlinePopoverStyle(r: BrushRegionAnnotation) {
  const cw = Math.max(1, canvasWidth.value);
  const ch = Math.max(1, canvasHeight.value);
  const leftPct = Math.min(62, Math.max(2, (r.x / cw) * 100));
  const bottomPct = ((r.y + r.h) / ch) * 100;
  // Place below box unless box reaches bottom 24% of image
  if (bottomPct < 76) {
    return {
      left: `${leftPct}%`,
      top: `calc(${bottomPct}% + 8px)`
    };
  }
  const topPct = Math.max(4, (r.y / ch) * 100);
  return {
    left: `${leftPct}%`,
    bottom: `calc(${100 - topPct}% + 8px)`
  };
}

function clampCoord(val: number, max: number): number {
  return Math.max(0, Math.min(max, val));
}

function getCanvasCoords(e: PointerEvent): { x: number; y: number } {
  const canvas = liveCanvasRef.value;
  if (!canvas) return { x: 0, y: 0 };
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / Math.max(1, rect.width);
  const scaleY = canvas.height / Math.max(1, rect.height);
  return {
    x: clampCoord((e.clientX - rect.left) * scaleX, canvas.width),
    y: clampCoord((e.clientY - rect.top) * scaleY, canvas.height)
  };
}

function scaledStrokeWidth(): number {
  const factor = Math.max(1, Math.max(canvasWidth.value, canvasHeight.value) / 1024);
  return Math.round(brushSize.value * factor);
}

function drawArrowShape(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, width: number) {
  const headLen = Math.max(18, width * 3.2);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(angle - Math.PI / 6), y2 - headLen * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - headLen * Math.cos(angle + Math.PI / 6), y2 - headLen * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
}

function onPointerDown(e: PointerEvent) {
  if (loadingImage.value || loadError.value) return;
  const canvas = liveCanvasRef.value;
  if (!canvas) return;
  canvas.setPointerCapture(e.pointerId);

  const pt = getCanvasCoords(e);
  isDrawing.value = true;
  startX = pt.x;
  startY = pt.y;
  lastX = pt.x;
  lastY = pt.y;
  strokePoints = [pt];

  if (activeTool.value === 'region') {
    showInlinePopover.value = false;
    const nextColor = REGION_PALETTE[regions.value.length % REGION_PALETTE.length].hex;
    draftRegionBox.value = { x: pt.x, y: pt.y, w: 0, h: 0, color: nextColor };
    return;
  }

  if (activeTool.value === 'brush' || activeTool.value === 'eraser') {
    const drawCtx = drawCanvasRef.value?.getContext('2d');
    if (!drawCtx) return;
    drawCtx.save();
    drawCtx.lineCap = 'round';
    drawCtx.lineJoin = 'round';
    drawCtx.lineWidth = scaledStrokeWidth();
    if (activeTool.value === 'eraser') {
      drawCtx.globalCompositeOperation = 'destination-out';
      drawCtx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      drawCtx.globalCompositeOperation = 'source-over';
      drawCtx.strokeStyle = strokeColor.value;
    }
    drawCtx.beginPath();
    drawCtx.moveTo(pt.x, pt.y);
    drawCtx.lineTo(pt.x + 0.01, pt.y + 0.01);
    drawCtx.stroke();
    drawCtx.restore();
  }
}

function onPointerMove(e: PointerEvent) {
  if (!isDrawing.value) return;
  const pt = getCanvasCoords(e);
  const lineW = scaledStrokeWidth();

  if (activeTool.value === 'region') {
    const rx = Math.min(startX, pt.x);
    const ry = Math.min(startY, pt.y);
    const rw = Math.abs(pt.x - startX);
    const rh = Math.abs(pt.y - startY);
    const nextColor = REGION_PALETTE[regions.value.length % REGION_PALETTE.length].hex;
    draftRegionBox.value = { x: rx, y: ry, w: rw, h: rh, color: nextColor };
    lastX = pt.x;
    lastY = pt.y;
    return;
  }

  if (activeTool.value === 'brush' || activeTool.value === 'eraser') {
    const drawCtx = drawCanvasRef.value?.getContext('2d');
    if (!drawCtx) return;
    drawCtx.save();
    drawCtx.lineCap = 'round';
    drawCtx.lineJoin = 'round';
    drawCtx.lineWidth = lineW;
    if (activeTool.value === 'eraser') {
      drawCtx.globalCompositeOperation = 'destination-out';
      drawCtx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      drawCtx.globalCompositeOperation = 'source-over';
      drawCtx.strokeStyle = strokeColor.value;
    }
    drawCtx.beginPath();
    drawCtx.moveTo(lastX, lastY);
    drawCtx.lineTo(pt.x, pt.y);
    drawCtx.stroke();
    drawCtx.restore();
    lastX = pt.x;
    lastY = pt.y;
    return;
  }

  const liveCanvas = liveCanvasRef.value;
  const liveCtx = liveCanvas?.getContext('2d');
  if (!liveCanvas || !liveCtx) return;

  liveCtx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
  liveCtx.save();
  liveCtx.lineCap = 'round';
  liveCtx.lineJoin = 'round';
  liveCtx.strokeStyle = strokeColor.value;
  liveCtx.fillStyle = strokeColor.value;

  if (activeTool.value === 'highlighter') {
    strokePoints.push(pt);
    liveCtx.globalAlpha = 0.38;
    liveCtx.lineWidth = lineW * 1.4;
    liveCtx.beginPath();
    liveCtx.moveTo(strokePoints[0].x, strokePoints[0].y);
    for (let i = 1; i < strokePoints.length; i++) {
      liveCtx.lineTo(strokePoints[i].x, strokePoints[i].y);
    }
    liveCtx.stroke();
  } else if (activeTool.value === 'rect') {
    liveCtx.lineWidth = Math.max(3, Math.round(lineW * 0.45));
    const rx = Math.min(startX, pt.x);
    const ry = Math.min(startY, pt.y);
    const rw = Math.abs(pt.x - startX);
    const rh = Math.abs(pt.y - startY);
    liveCtx.strokeRect(rx, ry, rw, rh);
  } else if (activeTool.value === 'arrow') {
    liveCtx.lineWidth = Math.max(3, Math.round(lineW * 0.45));
    drawArrowShape(liveCtx, startX, startY, pt.x, pt.y, liveCtx.lineWidth);
  }

  liveCtx.restore();
  lastX = pt.x;
  lastY = pt.y;
}

function onPointerUp(e: PointerEvent) {
  if (!isDrawing.value) return;
  isDrawing.value = false;

  try {
    liveCanvasRef.value?.releasePointerCapture(e.pointerId);
  } catch {
    // ignore
  }

  if (activeTool.value === 'region') {
    const box = draftRegionBox.value;
    draftRegionBox.value = null;
    const minSide = Math.max(16, Math.round(Math.min(canvasWidth.value, canvasHeight.value) * 0.02));
    if (box && box.w >= minSide && box.h >= minSide) {
      const nextIdx = regions.value.length + 1;
      const meta = REGION_PALETTE[(nextIdx - 1) % REGION_PALETTE.length];
      const newRegion: BrushRegionAnnotation = {
        id: `reg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        index: nextIdx,
        x: Math.round(box.x),
        y: Math.round(box.y),
        w: Math.round(box.w),
        h: Math.round(box.h),
        color: meta.hex,
        colorName: meta.name,
        prompt: ''
      };
      regions.value = [...regions.value, newRegion];
      activeRegionId.value = newRegion.id;
      showInlinePopover.value = true;
      nextTick(() => {
        inlineInputRef.value?.focus();
      });
    }
    return;
  }

  const liveCanvas = liveCanvasRef.value;
  const drawCanvas = drawCanvasRef.value;
  const liveCtx = liveCanvas?.getContext('2d');
  const drawCtx = drawCanvas?.getContext('2d');

  if (
    liveCanvas &&
    drawCanvas &&
    liveCtx &&
    drawCtx &&
    (activeTool.value === 'highlighter' || activeTool.value === 'rect' || activeTool.value === 'arrow')
  ) {
    drawCtx.save();
    drawCtx.globalCompositeOperation = 'source-over';
    drawCtx.drawImage(liveCanvas, 0, 0);
    drawCtx.restore();
    liveCtx.clearRect(0, 0, liveCanvas.width, liveCanvas.height);
  }

  strokePoints = [];
  pushSnapshot();
}

function drawRegionsOntoCanvas(ctx: CanvasRenderingContext2D, w: number, h: number) {
  if (regions.value.length === 0) return;
  const scale = Math.max(1, Math.max(w, h) / 1024);
  const borderW = Math.max(3, Math.round(4 * scale));
  const fontSize = Math.max(14, Math.round(18 * scale));
  const padX = Math.round(8 * scale);
  const badgeH = Math.round(26 * scale);

  for (const r of regions.value) {
    ctx.save();
    // Subtle translucent fill so model sees exact region bounds
    ctx.fillStyle = `${r.color}18`;
    ctx.fillRect(r.x, r.y, r.w, r.h);

    // Crisp colored bounding rectangle
    ctx.lineWidth = borderW;
    ctx.strokeStyle = r.color;
    ctx.strokeRect(r.x, r.y, r.w, r.h);

    // Top-left numbered corner tag (#1, #2...)
    const label = `#${r.index}`;
    ctx.font = `bold ${fontSize}px Inter, "Microsoft YaHei", sans-serif`;
    const textW = ctx.measureText(label).width;
    const badgeW = Math.round(textW + padX * 2);
    const bx = r.x;
    const by = r.y >= badgeH + 2 ? r.y - badgeH : r.y;

    ctx.fillStyle = r.color;
    ctx.fillRect(bx, by, badgeW, badgeH);

    ctx.fillStyle = r.color === '#f59e0b' ? '#0f172a' : '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + padX, by + badgeH / 2);
    ctx.restore();
  }
}

async function buildCompositeBlob(): Promise<Blob> {
  const baseCanvas = baseCanvasRef.value;
  const drawCanvas = drawCanvasRef.value;
  if (!baseCanvas || !drawCanvas) {
    throw new Error('画布尚未就绪');
  }

  const out = document.createElement('canvas');
  out.width = baseCanvas.width;
  out.height = baseCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('浏览器不支持 Canvas 导出');

  ctx.drawImage(baseCanvas, 0, 0);
  ctx.drawImage(drawCanvas, 0, 0);
  drawRegionsOntoCanvas(ctx, out.width, out.height);

  return new Promise<Blob>((resolve, reject) => {
    out.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('导出编辑图片失败'));
      },
      'image/png',
      0.95
    );
  });
}

async function handleDownloadEdited() {
  try {
    const blob = await buildCompositeBlob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = `${(draftTitle.value || 'brush-edit').replace(/[\\/:*?"<>|]/g, '_')}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(objUrl), 3000);
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '下载失败' });
  }
}

async function saveEditedAsDraft(reuseTarget?: BrushReuseTarget, fromCompleteBtn = false) {
  if (saving.value || loadingImage.value || loadError.value) return;

  if (fromCompleteBtn && regions.value.length > 0 && !compiledRegionalPrompt.value) {
    const firstEmpty = regions.value.find((r) => !r.prompt.trim());
    if (firstEmpty) {
      selectRegion(firstEmpty.id, true);
    }
    emit('notify', { type: 'error', message: '请为框选的局部部位输入修改提示词后再点击完成标注' });
    return;
  }

  saving.value = true;
  savingTarget.value = fromCompleteBtn ? 'complete' : reuseTarget || 'temp';
  try {
    const blob = await buildCompositeBlob();
    const cleanTitle = draftTitle.value.trim() || `局部标注_${new Date().toTimeString().slice(0, 5)}`;
    const file = new File([blob], `brush-${Date.now()}.png`, { type: 'image/png' });
    const uploaded = await api.uploadReferenceImage(file);

    const draft: BrushDraftItem = {
      id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: cleanTitle,
      url: uploaded.url,
      sourceUrl: props.imageUrl,
      createdAt: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      compiledPrompt: compiledRegionalPrompt.value || undefined,
      regions: regions.value.length > 0 ? regions.value.map((r) => ({ ...r })) : undefined
    };

    emit('saveDraft', draft);

    if (reuseTarget) {
      emit('reuseDraft', { draft, target: reuseTarget });
      emit('close');
    } else {
      emit('notify', {
        type: 'success',
        message: `已临时保存「${draft.title}」，可在任意生图面板直接点选复用`
      });
    }
  } catch (err: any) {
    emit('notify', { type: 'error', message: err.message || '保存画笔标注图失败' });
  } finally {
    saving.value = false;
    savingTarget.value = null;
  }
}

function handleCompleteAnnotationToI2i() {
  saveEditedAsDraft('i2i', true);
}

function handleKeydown(e: KeyboardEvent) {
  if (!props.open) return;
  const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
  const isTyping = tag === 'input' || tag === 'textarea';
  if (e.key === 'Escape') {
    if (showInlinePopover.value) {
      showInlinePopover.value = false;
      return;
    }
    emit('close');
    return;
  }
  if (!isTyping && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) handleRedo();
    else handleUndo();
  } else if (!isTyping && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    handleRedo();
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="props.open"
      @click.self="emit('close')"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-md lg:p-5"
    >
      <div
        class="flex h-[93vh] w-full max-w-[1380px] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-white/[0.12] dark:bg-[#0e121c]"
      >
        <!-- Top Toolbar Header -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/90 bg-slate-50/90 px-4 py-3 dark:border-white/[0.08] dark:bg-[#131826]"
        >
          <div class="flex items-center gap-2.5">
            <div class="flex h-8.5 w-8.5 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-xs">
              <Brush class="h-4.5 w-4.5" />
            </div>
            <div>
              <div class="flex items-center gap-2">
                <h3 class="text-sm font-bold text-slate-900 dark:text-white">画笔与局部框选编辑器</h3>
                <span class="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200">
                  支持多部位框选 + 独立提示词 → 完成标注直接用于参考图垫图
                </span>
              </div>
              <p class="text-[11px] text-slate-500 dark:text-slate-400">
                在画面上拖拽框选多个需要修改的部位，为每个部位输入独立提示词，点击「完成标注」即可自动载入图生图参考垫图与提示词
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <input
              v-model="draftTitle"
              type="text"
              maxlength="36"
              placeholder="标注草稿名称..."
              class="w-40 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-indigo-400 dark:border-white/[0.1] dark:bg-[#182032] dark:text-slate-100"
            />
            <button
              type="button"
              @click="handleDownloadEdited"
              class="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-white/[0.1]"
            >
              <Download class="h-3.5 w-3.5" />
              <span>下载图片</span>
            </button>
            <button
              type="button"
              :disabled="saving || loadingImage || Boolean(loadError)"
              @click="handleCompleteAnnotationToI2i"
              class="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-sm shadow-indigo-500/20 transition hover:brightness-110 disabled:opacity-50"
            >
              <Loader2 v-if="saving && savingTarget === 'complete'" class="h-3.5 w-3.5 animate-spin" />
              <CheckCircle2 v-else class="h-3.5 w-3.5" />
              <span>完成标注 · 用于参考图垫图</span>
            </button>
            <button
              type="button"
              @click="emit('close')"
              class="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-800 dark:hover:bg-white/[0.08] dark:hover:text-white"
            >
              <X class="h-4 w-4" />
            </button>
          </div>
        </div>

        <!-- Drawing Tool Strip -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-2.5 dark:border-white/[0.07] dark:bg-[#0e121c]"
        >
          <!-- Tool Buttons -->
          <div class="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              @click="activeTool = 'region'"
              class="flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition"
              :class="
                activeTool === 'region'
                  ? 'border-indigo-500 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm'
                  : 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-400/30 dark:bg-indigo-500/15 dark:text-indigo-200'
              "
            >
              <Crop class="h-3.5 w-3.5" />
              <span>局部框选提示词 ({{ regions.length }})</span>
            </button>

            <div class="mx-0.5 h-4 w-px bg-slate-200 dark:bg-white/[0.1]" />

            <button
              type="button"
              @click="activeTool = 'brush'"
              class="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition"
              :class="
                activeTool === 'brush'
                  ? 'border-indigo-500 bg-indigo-500 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-200'
              "
            >
              <Brush class="h-3.5 w-3.5" />
              <span>自由画笔</span>
            </button>

            <button
              type="button"
              @click="activeTool = 'highlighter'"
              class="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition"
              :class="
                activeTool === 'highlighter'
                  ? 'border-indigo-500 bg-indigo-500 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-200'
              "
            >
              <Highlighter class="h-3.5 w-3.5" />
              <span>半透明涂抹</span>
            </button>

            <button
              type="button"
              @click="activeTool = 'rect'"
              class="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition"
              :class="
                activeTool === 'rect'
                  ? 'border-indigo-500 bg-indigo-500 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-200'
              "
            >
              <Square class="h-3.5 w-3.5" />
              <span>普通矩形</span>
            </button>

            <button
              type="button"
              @click="activeTool = 'arrow'"
              class="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition"
              :class="
                activeTool === 'arrow'
                  ? 'border-indigo-500 bg-indigo-500 text-white shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-200'
              "
            >
              <ArrowUpRight class="h-3.5 w-3.5" />
              <span>箭头</span>
            </button>

            <button
              type="button"
              @click="activeTool = 'eraser'"
              title="仅擦除自由画笔痕迹，不破坏底图"
              class="flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition"
              :class="
                activeTool === 'eraser'
                  ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-xs'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-white/[0.09] dark:bg-white/[0.04] dark:text-slate-200'
              "
            >
              <Eraser class="h-3.5 w-3.5" />
              <span>橡皮擦</span>
            </button>
          </div>

          <!-- Color & Thickness (for freehand brush tools) + Undo/Clear -->
          <div class="flex flex-wrap items-center gap-3">
            <template v-if="activeTool !== 'region'">
              <div class="flex items-center gap-1.5">
                <button
                  v-for="sw in colorSwatches"
                  :key="sw.hex"
                  type="button"
                  :title="sw.label"
                  @click="strokeColor = sw.hex; activeTool === 'eraser' && (activeTool = 'brush')"
                  class="flex h-5.5 w-5.5 items-center justify-center rounded-full border transition-transform"
                  :class="
                    strokeColor === sw.hex && activeTool !== 'eraser'
                      ? 'scale-115 border-indigo-500 ring-2 ring-indigo-400/50'
                      : 'border-slate-300 dark:border-white/25'
                  "
                  :style="{ backgroundColor: sw.hex }"
                >
                  <Check
                    v-if="strokeColor === sw.hex && activeTool !== 'eraser'"
                    class="h-3 w-3"
                    :class="sw.hex === '#ffffff' || sw.hex === '#f59e0b' ? 'text-slate-900' : 'text-white'"
                  />
                </button>
                <input
                  v-model="strokeColor"
                  type="color"
                  title="自定义颜色"
                  @input="activeTool === 'eraser' && (activeTool = 'brush')"
                  class="h-6 w-6 cursor-pointer rounded-md border border-slate-200 bg-transparent p-0 dark:border-white/20"
                />
              </div>

              <div class="h-4 w-px bg-slate-200 dark:bg-white/[0.1]" />

              <div class="flex items-center gap-1.5">
                <span class="text-[11px] font-medium text-slate-500 dark:text-slate-400">粗细</span>
                <button
                  v-for="sz in sizePresets"
                  :key="sz"
                  type="button"
                  @click="brushSize = sz"
                  class="rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold transition"
                  :class="
                    brushSize === sz
                      ? 'bg-indigo-500 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300'
                  "
                >
                  {{ sz }}
                </button>
                <input
                  v-model.number="brushSize"
                  type="range"
                  min="2"
                  max="72"
                  class="w-20 accent-indigo-500"
                />
                <span class="w-7 font-mono text-[10px] text-slate-600 dark:text-slate-300">{{ brushSize }}px</span>
              </div>

              <div class="h-4 w-px bg-slate-200 dark:bg-white/[0.1]" />
            </template>

            <span v-else class="text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
              提示：按住鼠标左键在图片任意位置拖拽，即可框选多个部位并分别输入修改提示词
            </span>

            <div class="flex items-center gap-1">
              <button
                type="button"
                :disabled="!canUndo"
                @click="handleUndo"
                title="撤销画笔 (Ctrl+Z)"
                class="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-35 dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-white/[0.08]"
              >
                <Undo2 class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                :disabled="!canRedo"
                @click="handleRedo"
                title="重做画笔 (Ctrl+Y)"
                class="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-100 disabled:opacity-35 dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-white/[0.08]"
              >
                <Redo2 class="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                @click="handleClearAll"
                title="清空所有标注框与画笔痕迹"
                class="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-white/[0.1] dark:text-slate-300 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
              >
                <RotateCcw class="h-3 w-3" />
                <span>清空全部</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Center Split Workspace: Left Interactive Canvas Stage + Right Multi-Region Prompt Inspector -->
        <div class="flex flex-1 min-h-0 flex-col lg:flex-row">
          <!-- Left: Interactive Canvas + Live Region Boxes Overlay -->
          <div
            class="relative flex flex-1 min-h-0 items-center justify-center overflow-auto bg-slate-100/90 p-4 dark:bg-[#07090f]"
          >
            <div v-if="loadingImage" class="flex flex-col items-center gap-2 text-slate-500 dark:text-slate-300">
              <Loader2 class="h-7 w-7 animate-spin text-indigo-500" />
              <span class="text-xs">正在载入高清画布...</span>
            </div>

            <div
              v-else-if="loadError"
              class="flex flex-col items-center gap-3 rounded-2xl border border-rose-200 bg-white p-6 text-center dark:border-rose-500/30 dark:bg-[#131826]"
            >
              <p class="text-xs font-medium text-rose-600 dark:text-rose-300">{{ loadError }}</p>
              <button
                type="button"
                @click="loadBaseImage(props.imageUrl)"
                class="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                重新读取图片
              </button>
            </div>

            <div
              v-show="!loadingImage && !loadError"
              class="relative inline-flex max-h-full max-w-full items-center justify-center rounded-xl border border-slate-300/90 bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#ffffff_0%_50%)] bg-[length:18px_18px] shadow-xl dark:border-white/[0.15] dark:bg-[repeating-conic-gradient(#141925_0%_25%,#0d111a_0%_50%)]"
              :style="{ aspectRatio: `${canvasWidth} / ${canvasHeight}` }"
            >
              <canvas ref="baseCanvasRef" class="block max-h-[58vh] max-w-full rounded-xl object-contain" />
              <canvas
                ref="drawCanvasRef"
                class="pointer-events-none absolute inset-0 h-full w-full rounded-xl"
              />
              <canvas
                ref="liveCanvasRef"
                @pointerdown="onPointerDown"
                @pointermove="onPointerMove"
                @pointerup="onPointerUp"
                @pointercancel="onPointerUp"
                class="absolute inset-0 h-full w-full touch-none rounded-xl cursor-crosshair"
              />

              <!-- Live Rubber-Band Dragging Region Box -->
              <div
                v-if="draftRegionBox && draftRegionBox.w > 2 && draftRegionBox.h > 2"
                class="pointer-events-none absolute z-10 rounded-md border-2 border-dashed"
                :style="{
                  ...getRegionBoxStyle(draftRegionBox),
                  borderColor: draftRegionBox.color,
                  backgroundColor: `${draftRegionBox.color}22`
                }"
              />

              <!-- Committed Multi-Region Boxes Overlay -->
              <div
                v-for="reg in regions"
                :key="reg.id"
                @click.stop="selectRegion(reg.id, true)"
                class="absolute z-10 rounded-md border-2 transition-shadow"
                :class="activeRegionId === reg.id ? 'ring-2 ring-white/90 shadow-lg' : 'hover:ring-1 hover:ring-white/70'"
                :style="{
                  ...getRegionBoxStyle(reg),
                  borderColor: reg.color,
                  backgroundColor: activeRegionId === reg.id ? `${reg.color}26` : `${reg.color}14`
                }"
              >
                <!-- Top-Left Number & Short Prompt Tag -->
                <div
                  class="absolute -top-6 left-0 flex max-w-[200px] items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-[10px] font-extrabold shadow-sm"
                  :style="{
                    backgroundColor: reg.color,
                    color: reg.color === '#f59e0b' ? '#0f172a' : '#ffffff'
                  }"
                >
                  <span>#{{ reg.index }}</span>
                  <span v-if="reg.prompt.trim()" class="truncate font-medium opacity-95">
                    {{ reg.prompt.trim() }}
                  </span>
                  <span v-else class="opacity-85">待输入提示词</span>
                </div>

                <!-- Top-Right Remove Region Button -->
                <button
                  type="button"
                  title="删除此框选部位"
                  @click.stop="removeRegion(reg.id)"
                  class="absolute -right-2.5 -top-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/90 text-white shadow-sm transition hover:bg-rose-600"
                >
                  <X class="h-3 w-3" />
                </button>
              </div>

              <!-- Inline Floating Prompt Input Popover for Active Region -->
              <div
                v-if="activeRegion && showInlinePopover"
                @pointerdown.stop
                @click.stop
                class="absolute z-20 w-72 rounded-2xl border border-slate-200 bg-white/98 p-3 shadow-2xl backdrop-blur-md dark:border-white/[0.16] dark:bg-[#141b2d]/96"
                :style="getInlinePopoverStyle(activeRegion)"
              >
                <div class="mb-1.5 flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5">
                    <span
                      class="rounded px-1.5 py-0.5 font-mono text-[10px] font-extrabold"
                      :style="{
                        backgroundColor: activeRegion.color,
                        color: activeRegion.color === '#f59e0b' ? '#0f172a' : '#ffffff'
                      }"
                    >
                      部位 #{{ activeRegion.index }}
                    </span>
                    <span class="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                      输入该部位修改提示词
                    </span>
                  </div>
                  <button
                    type="button"
                    @click="showInlinePopover = false"
                    class="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  >
                    <X class="h-3.5 w-3.5" />
                  </button>
                </div>

                <input
                  ref="inlineInputRef"
                  v-model="activeRegion.prompt"
                  type="text"
                  placeholder="例如：把此处材质换成胡桃木 / 添加金色Logo..."
                  @keydown.enter.prevent="showInlinePopover = false"
                  class="w-full rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-white/[0.15] dark:bg-[#0e1422] dark:text-white"
                />

                <div class="mt-2 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                  <span>按 Enter 确认后可继续框选下一部位</span>
                  <button
                    type="button"
                    @click="showInlinePopover = false"
                    class="rounded-lg bg-indigo-600 px-2.5 py-1 font-bold text-white hover:bg-indigo-500"
                  >
                    确定
                  </button>
                </div>
              </div>
            </div>
          </div>

          <!-- Right Sidebar: Multi-Region Prompts List & Compiled Prompt Preview -->
          <div
            class="flex w-full shrink-0 flex-col border-t border-slate-200/90 bg-white dark:border-white/[0.08] dark:bg-[#101522] lg:w-[340px] lg:border-l lg:border-t-0"
          >
            <div class="flex items-center justify-between border-b border-slate-200/80 px-4 py-3 dark:border-white/[0.07]">
              <div class="flex items-center gap-1.5">
                <MessageSquarePlus class="h-4 w-4 text-indigo-500" />
                <h4 class="text-xs font-bold text-slate-900 dark:text-white">
                  局部编辑部位列表 ({{ regions.length }})
                </h4>
              </div>
              <button
                v-if="regions.length > 0"
                type="button"
                @click="regions = []; activeRegionId = ''; showInlinePopover = false"
                class="text-[11px] font-medium text-rose-500 hover:text-rose-600"
              >
                清空框选
              </button>
            </div>

            <div class="flex-1 space-y-2.5 overflow-y-auto p-3.5">
              <div
                v-if="regions.length === 0"
                class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center dark:border-white/[0.1] dark:bg-white/[0.02]"
              >
                <Crop class="mb-2 h-6 w-6 text-indigo-500" />
                <p class="text-xs font-bold text-slate-800 dark:text-slate-100">尚未框选局部部位</p>
                <p class="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  在左侧图片上拖拽鼠标框选任意位置，可同时框选多个部位并为每个部位填写独立修改提示词
                </p>
              </div>

              <div
                v-for="reg in regions"
                :key="reg.id"
                @click="selectRegion(reg.id, false)"
                class="space-y-1.5 rounded-2xl border p-3 transition"
                :class="
                  activeRegionId === reg.id
                    ? 'border-indigo-400 bg-indigo-50/50 ring-1 ring-indigo-300/50 dark:border-indigo-400/70 dark:bg-indigo-500/12'
                    : 'border-slate-200/90 bg-slate-50/70 hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#151c2e]'
                "
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5">
                    <span
                      class="rounded-md px-2 py-0.5 font-mono text-[10px] font-extrabold"
                      :style="{
                        backgroundColor: reg.color,
                        color: reg.color === '#f59e0b' ? '#0f172a' : '#ffffff'
                      }"
                    >
                      部位 #{{ reg.index }} · {{ getRegionColorName(reg.color) }}
                    </span>
                  </div>
                  <button
                    type="button"
                    title="删除该框选部位"
                    @click.stop="removeRegion(reg.id)"
                    class="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                  >
                    <Trash2 class="h-3.5 w-3.5" />
                  </button>
                </div>

                <textarea
                  v-model="reg.prompt"
                  rows="2"
                  :placeholder="`输入部位 #${reg.index} 的修改提示词，例如：将该区域替换为磨砂金属质感...`"
                  class="w-full resize-none rounded-xl border border-slate-200 bg-white p-2 text-xs leading-relaxed text-slate-900 placeholder-slate-400 outline-none focus:border-indigo-500 dark:border-white/[0.1] dark:bg-[#0e1422] dark:text-slate-100"
                />
              </div>
            </div>

            <!-- Live Compiled Prompt Summary & Quick Complete CTA -->
            <div class="space-y-2.5 border-t border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-white/[0.08] dark:bg-[#131929]">
              <div v-if="compiledRegionalPrompt" class="space-y-1">
                <div class="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                  自动汇总垫图生图指令预览：
                </div>
                <div class="max-h-24 overflow-y-auto rounded-xl border border-slate-200/80 bg-white p-2 text-[10px] leading-relaxed text-slate-600 whitespace-pre-line dark:border-white/[0.08] dark:bg-[#0e1320] dark:text-slate-300">
                  {{ compiledRegionalPrompt }}
                </div>
              </div>

              <button
                type="button"
                :disabled="saving || loadingImage || Boolean(loadError)"
                @click="handleCompleteAnnotationToI2i"
                class="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-cyan-600 py-2.5 text-xs font-extrabold text-white shadow-md shadow-indigo-500/20 transition hover:brightness-110 disabled:opacity-50"
              >
                <Loader2 v-if="saving && savingTarget === 'complete'" class="h-4 w-4 animate-spin" />
                <ImagePlus v-else class="h-4 w-4" />
                <span>完成标注 · 用于参考图垫图</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Bottom Temporary Save & Secondary Reuse Footer -->
        <div
          class="space-y-2.5 border-t border-slate-200/90 bg-slate-50/95 px-4 py-3 dark:border-white/[0.08] dark:bg-[#121724]"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <!-- Left: Temporary Save Button -->
            <div class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                :disabled="saving || loadingImage || Boolean(loadError)"
                @click="saveEditedAsDraft()"
                class="flex items-center gap-1.5 rounded-xl border-2 border-amber-400 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 shadow-xs transition hover:bg-amber-100 disabled:opacity-50 dark:border-amber-400/60 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25"
              >
                <Loader2 v-if="saving && savingTarget === 'temp'" class="h-3.5 w-3.5 animate-spin" />
                <Save v-else class="h-3.5 w-3.5" />
                <span>临时保存草稿</span>
              </button>
              <span class="hidden text-[11px] text-slate-500 dark:text-slate-400 xl:inline">
                也可一键复用至其他工作台：
              </span>
            </div>

            <!-- Right: Secondary Reuse Targets + Complete Annotation CTA -->
            <div class="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                :disabled="saving || loadingImage || Boolean(loadError)"
                @click="handleCompleteAnnotationToI2i"
                class="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-50"
              >
                <Loader2 v-if="saving && (savingTarget === 'complete' || savingTarget === 'i2i')" class="h-3.5 w-3.5 animate-spin" />
                <ImagePlus v-else class="h-3.5 w-3.5" />
                <span>完成标注（参考图垫图）</span>
              </button>

              <button
                v-for="target in secondaryReuseTargets"
                :key="target.id"
                type="button"
                :disabled="saving || loadingImage || Boolean(loadError)"
                @click="saveEditedAsDraft(target.id)"
                class="flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold shadow-xs transition disabled:opacity-50"
                :class="target.accent"
              >
                <Loader2 v-if="saving && savingTarget === target.id" class="h-3.5 w-3.5 animate-spin" />
                <component :is="target.icon" v-else class="h-3.5 w-3.5" />
                <span>{{ target.label }}</span>
              </button>
            </div>
          </div>

          <!-- Saved Temporary Drafts Quick Strip -->
          <div
            v-if="props.drafts.length > 0"
            class="flex items-center gap-2 overflow-x-auto border-t border-slate-200/80 pt-2 dark:border-white/[0.07]"
          >
            <span class="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              <Bookmark class="h-3.5 w-3.5 text-amber-500" />
              <span>已存临时草稿 ({{ props.drafts.length }})：</span>
            </span>

            <div
              v-for="d in props.drafts"
              :key="d.id"
              class="group flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white p-1 pr-2 text-[11px] shadow-2xs dark:border-white/[0.09] dark:bg-[#171d2c]"
            >
              <img :src="d.url" :alt="d.title" class="h-7 w-7 rounded-lg object-cover" />
              <span class="max-w-[96px] truncate font-medium text-slate-800 dark:text-slate-200">{{ d.title }}</span>
              <button
                type="button"
                @click="emit('reuseDraft', { draft: d, target: 'i2i' }); emit('close')"
                class="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300"
              >
                参考垫图
              </button>
              <button
                type="button"
                @click="emit('reuseDraft', { draft: d, target: 'suite' }); emit('close')"
                class="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 hover:bg-amber-100 dark:bg-amber-500/20 dark:text-amber-300"
              >
                主图
              </button>
              <button
                type="button"
                @click="emit('reuseDraft', { draft: d, target: 'aplus' }); emit('close')"
                class="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-300"
              >
                A+
              </button>
              <button
                type="button"
                title="移除草稿"
                @click="emit('deleteDraft', d.id)"
                class="text-slate-400 hover:text-rose-500"
              >
                <Trash2 class="h-3 w-3" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
