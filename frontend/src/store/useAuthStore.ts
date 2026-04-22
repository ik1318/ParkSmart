import { create } from "zustand";
import axios from "axios";

type AuthState = {
  isAuthenticated: boolean;
  isGuest: boolean;
  token: string | null;
  setAuthenticated: (value: boolean) => void;
  setToken: (token: string) => void;
  continueAsGuest: () => void;
  logout: () => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  isAuthenticated: false,
  isGuest: false,
  token: null,

  setAuthenticated: (value) => set({ isAuthenticated: value, isGuest: false }),

  // Call this right after login to store the JWT and attach it to axios
  setToken: (token) => {
    axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    set({ token, isAuthenticated: true, isGuest: false });
  },

  continueAsGuest: () => set({ isAuthenticated: false, isGuest: true }),

  logout: () => {
    delete axios.defaults.headers.common["Authorization"];
    set({ isAuthenticated: false, isGuest: false, token: null });
  },
}));
