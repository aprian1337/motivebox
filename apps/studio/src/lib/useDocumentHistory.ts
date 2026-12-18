import { useCallback, useState } from "react";
import type { SceneDocumentV1 } from "@motivebox/contracts";

interface HistoryState {
  past: SceneDocumentV1[];
  present: SceneDocumentV1;
  future: SceneDocumentV1[];
}

const MAX_HISTORY_STEPS = 50;

/**
 * 50-step Undo/Redo history stack for SceneDocumentV1 edits across Timeline Studio,
 * Style Overrides, Caption finishing, and AI Co-Editor proposals.
 */
export function useDocumentHistory(initialDocument: SceneDocumentV1) {
  const [state, setState] = useState<HistoryState>({
    past: [],
    present: initialDocument,
    future: [],
  });

  const push = useCallback((next: SceneDocumentV1) => {
    setState((prev) => {
      if (prev.present === next) return prev;
      const trimmedPast =
        prev.past.length >= MAX_HISTORY_STEPS
          ? [...prev.past.slice(prev.past.length - MAX_HISTORY_STEPS + 1), prev.present]
          : [...prev.past, prev.present];
      return {
        past: trimmedPast,
        present: next,
        future: [],
      };
    });
  }, []);

  const undo = useCallback(() => {
    setState((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future.slice(0, MAX_HISTORY_STEPS - 1)],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setState((prev) => {
      if (prev.future.length === 0) return prev;
      const [next, ...rest] = prev.future;
      return {
        past: [...prev.past.slice(-(MAX_HISTORY_STEPS - 1)), prev.present],
        present: next,
        future: rest,
      };
    });
  }, []);

  const reset = useCallback((next: SceneDocumentV1) => {
    setState({
      past: [],
      present: next,
      future: [],
    });
  }, []);

  return {
    document: state.present,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    undoCount: state.past.length,
    redoCount: state.future.length,
    push,
    undo,
    redo,
    reset,
  };
}
