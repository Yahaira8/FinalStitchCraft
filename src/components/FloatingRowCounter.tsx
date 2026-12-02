import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Minus, Plus, RotateCcw, Smartphone } from 'lucide-react';
import { Pattern, UserProject } from '../types';
import {
  calculateOverallProgress,
  formatPartLabel,
  parsePatternInstructionsToParts,
} from '../lib/amigurumiMath';
import { storageAdapter } from '../lib/storageAdapter';
import { useWakeLock } from '../hooks/useWakeLock';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';

interface FloatingRowCounterProps {
  pattern: Pattern;
  matchingProjects: UserProject[];
  preferredProjectId?: string | null;
  onProjectUpdated: (project: UserProject) => void;
  onCounterChange?: (state: { partKey: string; currentRow: number }) => void;
}

export function FloatingRowCounter({
  pattern,
  matchingProjects,
  preferredProjectId = null,
  onProjectUpdated,
  onCounterChange,
}: FloatingRowCounterProps) {
  const partKeys = useMemo(() => Object.keys(pattern.instructions), [pattern.instructions]);
  const parsedDefaultParts = useMemo(
    () => parsePatternInstructionsToParts(pattern.instructions),
    [pattern.instructions]
  );

  const [selectedPart, setSelectedPart] = useState<string>(partKeys[0] || '');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('standalone');
  const [sessionCount, setSessionCount] = useState<number>(0);
  const [stitchCount, setStitchCount] = useState<number>(0);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    if (partKeys.length > 0 && !partKeys.includes(selectedPart)) {
      setSelectedPart(partKeys[0]);
    }
  }, [partKeys, selectedPart]);

  useEffect(() => {
    if (preferredProjectId && matchingProjects.some((p) => p.id === preferredProjectId)) {
      setSelectedProjectId(preferredProjectId);
    }
  }, [preferredProjectId, matchingProjects]);

  useEffect(() => {
    if (
      selectedProjectId !== 'standalone' &&
      !matchingProjects.some((p) => p.id === selectedProjectId)
    ) {
      setSelectedProjectId(matchingProjects[0]?.id || 'standalone');
    }
  }, [matchingProjects, selectedProjectId]);

  const activeProject = useMemo(
    () => matchingProjects.find((p) => p.id === selectedProjectId) || null,
    [matchingProjects, selectedProjectId]
  );

  useEffect(() => {
    if (!selectedPart) return;
    const stitchKey = `stitchcraft_stitch_${pattern.id}_${selectedPart}`;
    const storedStitches = sessionStorage.getItem(stitchKey);
    setStitchCount(storedStitches ? Math.max(0, parseInt(storedStitches, 10) || 0) : 0);

    if (activeProject) return;
    const key = `stitchcraft_row_${pattern.id}_${selectedPart}`;
    const stored = sessionStorage.getItem(key);
    setSessionCount(stored ? Math.max(0, parseInt(stored, 10) || 0) : 0);
  }, [activeProject, pattern.id, selectedPart]);

  const activePartProgress = activeProject?.part_progress[selectedPart];
  const totalRows =
    activePartProgress?.total_rows ?? parsedDefaultParts[selectedPart]?.total_rows ?? 1;
  const currentRow = activeProject ? activePartProgress?.current_row ?? 0 : sessionCount;

  useEffect(() => {
    if (!selectedPart) return;
    onCounterChange?.({ partKey: selectedPart, currentRow });
  }, [selectedPart, currentRow, onCounterChange]);

  const updateStitches = useCallback(
    (delta: number | 'reset') => {
      if (!selectedPart) return;
      setStitchCount((prev) => {
        const next = delta === 'reset' ? 0 : Math.max(0, prev + delta);
        sessionStorage.setItem(`stitchcraft_stitch_${pattern.id}_${selectedPart}`, String(next));
        return next;
      });
    },
    [pattern.id, selectedPart]
  );

  const scheduleProjectSave = useCallback(
    (projectToSave: UserProject) => {
      if (debounceRef.current) {
        window.clearTimeout(debounceRef.current);
      }
      setSaveState('saving');
      debounceRef.current = window.setTimeout(async () => {
        try {
          const updated = await storageAdapter.updateProject(projectToSave.id, {
            part_progress: projectToSave.part_progress,
            overall_completion: projectToSave.overall_completion,
            status: projectToSave.status,
          });
          onProjectUpdated(updated);
          setSaveState('saved');
          window.setTimeout(() => setSaveState('idle'), 1200);
        } catch {
          setSaveState('idle');
        }
      }, 500);
    },
    [onProjectUpdated]
  );

  useEffect(() => {
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
    };
  }, []);

  const updateRow = useCallback(
    (delta: number | 'reset') => {
      if (!selectedPart) return;

      if (!activeProject) {
        setSessionCount((prev) => {
          const nextVal = delta === 'reset' ? 0 : Math.max(0, prev + delta);
          sessionStorage.setItem(`stitchcraft_row_${pattern.id}_${selectedPart}`, String(nextVal));
          return nextVal;
        });
        return;
      }

      const existingPart = activeProject.part_progress[selectedPart] || {
        current_row: 0,
        total_rows: totalRows,
        completed: false,
      };
      const nextRow =
        delta === 'reset' ? 0 : Math.max(0, existingPart.current_row + delta);
      const nextPartProgress = {
        ...activeProject.part_progress,
        [selectedPart]: {
          ...existingPart,
          current_row: nextRow,
          completed: nextRow >= existingPart.total_rows,
        },
      };
      const nextOverall = calculateOverallProgress(nextPartProgress);
      const nextStatus =
        activeProject.status === 'Frogged'
          ? 'Frogged'
          : nextOverall === 100
          ? 'Completed'
          : nextRow > 0 && activeProject.status === 'Planning'
          ? 'In Progress'
          : activeProject.status === 'Completed' && nextOverall < 100
          ? 'In Progress'
          : activeProject.status;

      const optimistic: UserProject = {
        ...activeProject,
        part_progress: nextPartProgress,
        overall_completion: nextOverall,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      };

      onProjectUpdated(optimistic);
      scheduleProjectSave(optimistic);
    },
    [activeProject, onProjectUpdated, pattern.id, scheduleProjectSave, selectedPart, totalRows]
  );

  const wakeLock = useWakeLock();
  const speech = useSpeechRecognition({
    onNext: () => updateRow(1),
    onBack: () => updateRow(-1),
  });

  return (
    <aside
      aria-label="Hands-free row counter"
      className="sticky bottom-0 z-30 border-t border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-lg"
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        {/* Selectors */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-start">
          <div className="flex flex-wrap items-center gap-2">
            <div>
              <label htmlFor="counter-part-select" className="sr-only">
                Body part
              </label>
              <select
                id="counter-part-select"
                value={selectedPart}
                onChange={(e) => setSelectedPart(e.target.value)}
                className="h-9 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 text-xs font-semibold text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              >
                {partKeys.map((key) => (
                  <option key={key} value={key}>
                    {formatPartLabel(key)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="counter-project-select" className="sr-only">
                Linked project
              </label>
              <select
                id="counter-project-select"
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="h-9 max-w-[180px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 text-xs font-medium text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              >
                <option value="standalone">Standalone (Session Only)</option>
                {matchingProjects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.project_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {saveState !== 'idle' && (
            <span className="text-xs font-medium text-[var(--color-secondary)]">
              {saveState === 'saving' ? 'Syncing...' : 'Synced'}
            </span>
          )}
        </div>

        {/* 64x64 Row Counter + Secondary Stitch Tally */}
        <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-center">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => updateRow(-1)}
              aria-label="Decrement row"
              className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] text-[var(--text-primary)] hover:border-[var(--color-accent)] active:scale-95 transition-all cursor-pointer"
            >
              <Minus className="h-5 w-5 sm:h-6 sm:w-6" />
            </button>

            <div className="min-w-[76px] text-center">
              <div className="text-xl sm:text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                {currentRow}
                <span className="text-sm font-medium text-[var(--text-muted)]"> / {totalRows}</span>
              </div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {currentRow >= totalRows ? 'Part complete' : 'Row'}
              </div>
            </div>

            <button
              type="button"
              onClick={() => updateRow(1)}
              aria-label="Increment row"
              className="flex h-14 w-14 sm:h-16 sm:w-16 items-center justify-center rounded-xl bg-[var(--color-accent)] text-white dark:text-[#1A1D20] hover:bg-[var(--color-accent-hover)] active:scale-95 transition-all cursor-pointer"
            >
              <Plus className="h-5 w-5 sm:h-6 sm:w-6" />
            </button>

            <button
              type="button"
              onClick={() => updateRow('reset')}
              aria-label="Reset row counter"
              title="Reset part row counter"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-color)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-primary)] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Secondary Stitch Counter */}
          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-primary)] px-2.5 py-1.5">
            <span className="text-[11px] font-medium text-[var(--text-muted)] mr-0.5">
              Stitches
            </span>
            <button
              type="button"
              onClick={() => updateStitches(-1)}
              aria-label="Decrement stitch count"
              className="flex h-7 w-7 items-center justify-center rounded border border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--color-accent)] cursor-pointer"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="min-w-[26px] text-center text-xs font-bold tabular-nums text-[var(--text-primary)]">
              {stitchCount}
            </span>
            <button
              type="button"
              onClick={() => updateStitches(1)}
              aria-label="Increment stitch count"
              className="flex h-7 w-7 items-center justify-center rounded bg-[var(--color-secondary)] text-white dark:text-[#1A1D20] hover:opacity-90 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => updateStitches('reset')}
              aria-label="Reset stitch count"
              title="Reset stitch count"
              className="flex h-7 w-7 items-center justify-center rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* Hands-free Voice & Wake Lock Toggles (Visible on Mobile & Desktop) */}
        <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-end">
          {speech.supported ? (
            <button
              type="button"
              onClick={speech.toggle}
              title='Say "Next" or "Count" to add a row, "Back" or "Previous" to subtract'
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                speech.listening
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                  : 'border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-primary)]'
              }`}
            >
              {speech.listening ? <Mic className="h-3.5 w-3.5" /> : <MicOff className="h-3.5 w-3.5" />}
              <span>{speech.listening ? 'Listening' : 'Voice'}</span>
            </button>
          ) : (
            <span className="text-[11px] text-[var(--text-muted)]">Voice unsupported</span>
          )}

          <button
            type="button"
            onClick={wakeLock.toggle}
            title={
              wakeLock.unavailableReason ||
              'Keep screen awake while crocheting'
            }
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              wakeLock.active
                ? 'border-[var(--color-secondary)] bg-[var(--color-secondary)]/15 text-[var(--color-secondary)]'
                : 'border-[var(--border-color)] text-[var(--text-primary)] hover:bg-[var(--bg-primary)]'
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            <span>{wakeLock.active ? 'Screen Awake' : 'Keep Awake'}</span>
          </button>
        </div>
      </div>

      <div className="border-t border-[var(--border-color)] bg-[var(--bg-primary)] px-4 py-1.5 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
        {(speech.listening || speech.heardText || speech.lastCommand || speech.error || wakeLock.unavailableReason) && (
          <div className="mb-0.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5">
            {speech.listening && (
              <span className="font-semibold text-[var(--color-accent)]">
                Mic active{speech.heardText ? ` — heard "${speech.heardText}"` : ' — waiting for command...'}
              </span>
            )}
            {!speech.listening && speech.heardText && (
              <span>Last heard: &ldquo;{speech.heardText}&rdquo;</span>
            )}
            {speech.lastCommand && (
              <span className="font-semibold text-[var(--color-secondary)]">
                Ran: {speech.lastCommand}
              </span>
            )}
            {speech.error && (
              <span className="font-medium text-red-600 dark:text-red-400">{speech.error}</span>
            )}
            {wakeLock.unavailableReason && <span>{wakeLock.unavailableReason}</span>}
          </div>
        )}
        <p>
          <span className="font-semibold text-[var(--text-primary)]">Voice rules:</span> Tap{' '}
          <span className="font-medium text-[var(--text-primary)]">Voice</span>, allow mic access, and speak clearly after a short pause — say{' '}
          <span className="font-medium text-[var(--text-primary)]">&ldquo;Next&rdquo;</span>,{' '}
          <span className="font-medium text-[var(--text-primary)]">&ldquo;Count&rdquo;</span>, or{' '}
          <span className="font-medium text-[var(--text-primary)]">&ldquo;Add&rdquo;</span> (+1 row), or{' '}
          <span className="font-medium text-[var(--text-primary)]">&ldquo;Back&rdquo;</span>,{' '}
          <span className="font-medium text-[var(--text-primary)]">&ldquo;Previous&rdquo;</span>, or{' '}
          <span className="font-medium text-[var(--text-primary)]">&ldquo;Undo&rdquo;</span> (-1 row). Works best in Chrome or Edge in a standalone tab.
        </p>
      </div>
    </aside>
  );
}
