import { create } from "zustand";
import type { UserProfile } from "../api/users";

type UserState = {
  profile: UserProfile | null;
  setProfile: (p: UserProfile | null) => void;
};

export const useUserStore = create<UserState>((set) => ({
  profile: null,
  setProfile: (p) => set({ profile: p }),
}));
