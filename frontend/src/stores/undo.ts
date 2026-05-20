import { create } from "zustand";
import { api } from "@/lib/api";

interface UndoAction {
  id: string;
  eventId?: string;
  label: string;
  timestamp: number;
  localUndo?: () => void;
}

interface UndoState {
  actions: UndoAction[];
  push: (action: Omit<UndoAction, "id" | "timestamp">) => void;
  undo: (id: string) => Promise<void>;
  dismiss: (id: string) => void;
}

let _counter = 0;

export const useUndoStore = create<UndoState>((set, get) => ({
  actions: [],

  push: (action) => {
    const id = `undo-${++_counter}`;
    const entry: UndoAction = { ...action, id, timestamp: Date.now() };
    set((s) => ({ actions: [...s.actions.slice(-9), entry] }));

    setTimeout(() => {
      set((s) => ({ actions: s.actions.filter((a) => a.id !== id) }));
    }, 8000);
  },

  undo: async (id) => {
    const action = get().actions.find((a) => a.id === id);
    if (!action) return;
    set((s) => ({ actions: s.actions.filter((a) => a.id !== id) }));

    if (action.localUndo) {
      action.localUndo();
    }

    if (action.eventId) {
      const wsId = window.location.pathname.split("/")[1];
      if (wsId) {
        await api.post(`/api/v1/workspaces/${wsId}/activity/${action.eventId}/undo`).catch(() => {});
      }
    }
  },

  dismiss: (id) => {
    set((s) => ({ actions: s.actions.filter((a) => a.id !== id) }));
  },
}));
