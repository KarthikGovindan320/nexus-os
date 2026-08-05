import { create } from "zustand";
import { api, ApiError } from "@/lib/api";
import { wsClient } from "@/lib/ws";
import { useWorkspaceStore } from "@/stores/workspace";
import { useUndoStore } from "@/stores/undo";

interface User {
  id: string;
  email: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  avatar_color: string;
}

interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;

  login: (email: string, password: string) => Promise<void>;
  register: (email: string, username: string, displayName: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  fetchUser: () => Promise<void>;
  updateProfile: (data: Partial<User>) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,

  login: async (email, password) => {
    const data = await api.post<{
      user: User;
      access_token: string;
      refresh_token: string;
    }>("/api/v1/auth/login", { email, password });

    api.setTokens(data.access_token, data.refresh_token);
    set({ user: data.user, isAuthenticated: true, isLoading: false });
  },

  register: async (email, username, displayName, password) => {
    const data = await api.post<{
      user: User;
      access_token: string;
      refresh_token: string;
    }>("/api/v1/auth/register", {
      email,
      username,
      display_name: displayName,
      password,
    });

    api.setTokens(data.access_token, data.refresh_token);
    set({ user: data.user, isAuthenticated: true, isLoading: false });
  },

  logout: async () => {
    const refreshToken =
      typeof window !== "undefined" ? localStorage.getItem("refresh_token") : null;
    if (refreshToken) {
      try {
        await api.post("/api/v1/auth/logout", { refresh_token: refreshToken });
      } catch {
        // ignore
      }
    }
    api.clearTokens();
    wsClient.disconnect();
    useWorkspaceStore.getState().reset();
    useUndoStore.getState().clear();
    set({ user: null, isAuthenticated: false, isLoading: false });
  },

  fetchUser: async () => {
    const { user, isLoading } = get();
    if (user) {
      if (isLoading) set({ isLoading: false });
      return;
    }
    const token = api.getAccessToken();
    if (!token) {
      set({ user: null, isAuthenticated: false, isLoading: false });
      return;
    }
    try {
      const fetched = await api.get<User>("/api/v1/auth/me");
      set({ user: fetched, isAuthenticated: true, isLoading: false });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        api.clearTokens();
      }
      set({ user: null, isAuthenticated: false, isLoading: false });
    }
  },

  updateProfile: async (data) => {
    const user = await api.put<User>("/api/v1/auth/me", data);
    set({ user });
  },
}));
