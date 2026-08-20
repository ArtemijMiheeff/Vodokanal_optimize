import React, { useState, useCallback, useRef } from 'react';
import { Upload, Check, X, AlertTriangle, RotateCcw, FileText } from 'lucide-react';

import './App.css'
// ---------- Описание интерфейсов (типов) ----------

interface ReferenceItem {
  id: string;
  label: string;
  slug: string;
}

interface AlignmentOp {
  type: 'match' | 'sub' | 'del' | 'ins';
  top: string | null;
  bottom: string | null;
}

interface LevenshteinResult {
  distance: number;
  ops: AlignmentOp[];
}

interface SlotEntry {
  filename: string;
  distance: number;
  ops: AlignmentOp[];
  recognized: boolean;
}

interface BestMatchResult {
  ref: ReferenceItem;
  distance: number;
  ops: AlignmentOp[];
}

interface BatchFileResult {
  id: number;
  filename: string;
  recognized: boolean;
  ref: ReferenceItem;
  distance: number;
  ops: AlignmentOp[];
}

// ---------- эталоны ----------

const REFERENCES = [
  { id: 'zayavlenie', label: 'Заявка на подключение', slug: 'заявканаподключение' },
  { id: 'doverennost', label: 'Документ о полномочиях', slug: 'документополномочиях' },
  { id: 'pravouch', label: 'Право на земельный участок', slug: 'правоназемельныйучасток' },
  { id: 'granitsy', label: 'Границы участка', slug: 'границыучастка' },
  //точно такое название (не "разрешение на использование"?)?
  { id: 'razreshenie', label: 'Разрешённое использование', slug: 'разрешённоеиспользование' },
  { id: 'pravoobekt', label: 'Право на объект', slug: 'правонаобъект' },
  { id: 'balans', label: 'Баланс водопотребления', slug: 'балансводопотребления' },
  { id: 'gradplan', label: 'Градостроительный план', slug: 'градостроительныйплан' },
];

function normalize(filename: string) {
  return filename
    .replace(/\.[^/.]+$/, '')
    .toLowerCase()
    .replace(/[\s_\-.]+/g, '');
}

// Levenshtein distance with full backtrace, so we can render the alignment.
function levenshteinAlign(a: string, b: string): LevenshteinResult {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  let i = m, j = n;
  const ops: AlignmentOp[] = [];
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && dp[i][j] === dp[i - 1][j - 1]) {
      ops.push({ type: 'match', top: a[i - 1], bottom: b[j - 1] }); i--; j--;
    } else if (i > 0 && j > 0 && dp[i][j] === dp[i - 1][j - 1] + 1) {
      ops.push({ type: 'sub', top: a[i - 1], bottom: b[j - 1] }); i--; j--;
    } else if (i > 0 && dp[i][j] === dp[i - 1][j] + 1) {
      ops.push({ type: 'del', top: a[i - 1], bottom: null }); i--;
    } else {
      ops.push({ type: 'ins', top: null, bottom: b[j - 1] }); j--;
    }
  }
  ops.reverse();
  return { distance: dp[m][n], ops };
}

function bestMatch(filename: string, threshold: number) {
  const norm = normalize(filename);
  let best: BestMatchResult | null = null;

  for (const ref of REFERENCES) {
    const { distance, ops } = levenshteinAlign(norm, ref.slug);
    if (!best || distance < best.distance) {
      best = { ref, distance, ops };
    }
  }

  if (!best) {
    return {
      recognized: false,
      ref: { id: '', label: 'Неизвестно', slug: '' },
      distance: Infinity,
      ops: [] as AlignmentOp[],
    };
  }

  return { ...best, recognized: best.distance <= threshold };
}

// ---------- small presentational pieces ----------

interface AlignmentStripProps {
  ops: AlignmentOp[];
}

function AlignmentStrip({ ops }: AlignmentStripProps) {
  return (
    <div className="align-strip">
      <div className="align-row">
        {ops.map((op, idx) => (
          <span key={idx} className={`align-cell align-${op.type}`}>
            {op.top ?? '·'}
          </span>
        ))}
      </div>
      <div className="align-row">
        {ops.map((op, idx) => (
          <span key={idx} className={`align-cell align-${op.type}`}>
            {op.bottom ?? '·'}
          </span>
        ))}
      </div>
    </div>
  );
}

interface ThresholdControlProps {
  threshold: number;
  setThreshold: (value: number) => void;
}

export function ThresholdControl({ threshold, setThreshold }: ThresholdControlProps) {
  return (
    <div className="threshold-box">
      <div className="threshold-label">
        Порог&nbsp;T <span className="threshold-value">{threshold}</span>
      </div>
      <input
        type="range"
        min={0}
        max={8}
        value={threshold}
        onChange={(e) => setThreshold(Number(e.target.value))}
        className="threshold-slider"
      />
      <div className="threshold-hint">максимальное расстояние Левенштейна для распознавания</div>
    </div>
  );
}

// ---------- Variant 1: strict per-field validation ----------

interface VariantProps {
  threshold: number;
}

export function Variant1({ threshold }: VariantProps) {
  const [slots, setSlots] = useState<Record<string, SlotEntry>>({});

  const handleFile = (ref: ReferenceItem, file: File | undefined) => {
    if (!file) return;
    const { distance, ops } = levenshteinAlign(normalize(file.name), ref.slug);
    setSlots((s) => ({
      ...s,
      [ref.id]: { filename: file.name, distance, ops, recognized: distance <= threshold },
    }));
  };

  const reset = () => setSlots({});

  return (
    <div>
      <div className="section-head">
        <div>
          <h2>Вариант 1 — строгая валидация полей</h2>
          <p className="section-sub">Восемь отдельных полей. Файл сравнивается только с эталоном своего поля.</p>
        </div>
        <button className="btn-ghost" onClick={reset}><RotateCcw size={14} /> Сбросить</button>
      </div>

      <div className="slot-grid">
        {REFERENCES.map((ref) => {
          const entry = slots[ref.id];
          const inputId = `file-${ref.id}`;
          return (
            <div
              key={ref.id}
              className={
                'slot-card' +
                (entry ? (entry.recognized ? ' slot-ok' : ' slot-fail') : '')
              }
            >
              <div className="slot-top">
                <span className="slot-label">{ref.label}</span>
                <span className="slot-ref">{ref.slug}</span>
              </div>

              <label htmlFor={inputId} className="slot-drop">
                {entry ? (
                  entry.recognized ? <Check size={16} /> : <X size={16} />
                ) : (
                  <Upload size={16} />
                )}
                <span className="slot-filename">{entry ? entry.filename : 'Выбрать файл'}</span>
              </label>
              <input
                id={inputId}
                type="file"
                className="sr-only"
                onChange={(e) => handleFile(ref, e.target.files?.[0])}
              />

              {entry && (
                <div className="slot-detail">
                  <span className="dist-chip">L = {entry.distance}</span>
                  <span className={entry.recognized ? 'status-ok' : 'status-fail'}>
                    {entry.recognized ? 'принят' : 'отклонён, требуется переименование'}
                  </span>
                  <AlignmentStrip ops={entry.ops} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
// ---------- Variant 2: single field, batch auto-sort ----------

export function Variant2({ threshold }: VariantProps) {
  // Явно указываем TypeScript тип для массива файлов
  const [files, setFiles] = useState<BatchFileResult[]>([]);
  const [dragOver, setDragOver] = useState<boolean>(false);
  const idRef = useRef<number>(0);

  // 1. Оборачиваем addFiles в useCallback
  const addFiles = useCallback((fileList: FileList) => {
    const additions = Array.from(fileList).map((f) => {
      const m = bestMatch(f.name, threshold);
      idRef.current += 1;
      return { id: idRef.current, filename: f.name, ...m };
    });
    setFiles((prev) => [...prev, ...additions]);
  }, [threshold]); // Зависит от изменения threshold

  // 2. Теперь в onDrop можно безопасно передать addFiles
  const onDrop = useCallback(
    (e: React.DragEvent<HTMLLabelElement>) => {
      e.preventDefault();
      setDragOver(false);
      if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
    },
    [addFiles] // threshold убираем, так как от него теперь зависит сама addFiles
  );

  const reset = () => setFiles([]);

  // Конфликты: объявляем объект-индекс со строгими типами для ключей и значений
  const counts: Record<string, number> = {};
  files.forEach((f) => {
    if (f.recognized) counts[f.ref.id] = (counts[f.ref.id] || 0) + 1;
  });

  return (
    <div>
      <div className="section-head">
        <div>
          <h2>Вариант 2 — единое поле, пакетная сортировка</h2>
          <p className="section-sub">Один приём файлов. Каждый сравнивается со всеми восемью эталонами, выбирается минимум.</p>
        </div>
        <button className="btn-ghost" onClick={reset}><RotateCcw size={14} /> Сбросить</button>
      </div>

      <label
        htmlFor="batch-input"
        className={'batch-drop' + (dragOver ? ' batch-drop-active' : '')}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <Upload size={22} />
        <span>Перетащите файлы сюда или нажмите, чтобы выбрать сразу несколько</span>
      </label>
      <input
        id="batch-input"
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => e.target.files?.length && addFiles(e.target.files)}
      />

      {files.length > 0 && (
        <div className="result-table">
          <div className="result-row result-head">
            <span>Файл</span>
            <span>Распознан как</span>
            <span>L</span>
            <span>Статус</span>
          </div>
          {files.map((f) => {
            const conflict = f.recognized && counts[f.ref.id] > 1;
            return (
              <div key={f.id} className="result-row">
                <span className="result-file"><FileText size={13} />{f.filename}</span>
                <span>{f.ref.label}</span>
                <span className="dist-chip">{f.distance}</span>
                <span>
                  {conflict ? (
                    <span className="status-warn"><AlertTriangle size={13} /> конфликт полей</span>
                  ) : f.recognized ? (
                    <span className="status-ok"><Check size={13} /> распознан</span>
                  ) : (
                    <span className="status-fail"><X size={13} /> не распознан</span>
                  )}
                </span>
                <div className="result-align"><AlignmentStrip ops={f.ops} /></div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
// ---------- root ----------

export default function LevenshteinDemo() {
  const [threshold, setThreshold] = useState(3);

  return (
    <div className="lev-demo">

      <div className="header-row">
        <div>
          <h1>Автоматическая сортировка документов заявителя</h1>
        </div>
        <ThresholdControl threshold={threshold} setThreshold={setThreshold} />
      </div>

      <Variant2 threshold={threshold} />
    </div>
  );
}
