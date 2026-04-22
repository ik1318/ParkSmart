import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  calculateSessionCost,
  getRate,
  type RateResult,
} from "../services/pricingEngine";

// ── Types ────────────────────────────────────────────────────────────────────

export type ActiveSession = {
  carparkId: string;
  carparkAddress: string;
  lotType: string; // "C" | "Y" | "H"
  shortTermParking: string | null;
  nightParking: boolean;
  startTime: number; // epoch ms — survives serialization
};

export type ParkingSession = {
  id: string;
  carparkId: string;
  carparkAddress: string;
  lotType: string;
  startTime: number;
  endTime: number;
  durationMinutes: number;
  totalCost: number;
};

type ParkingSessionState = {
  activeSession: ActiveSession | null;
  currentCost: number;
  currentRate: RateResult | null;
  sessionHistory: ParkingSession[];

  startSession: (params: Omit<ActiveSession, "startTime">) => void;
  endSession: () => ParkingSession | null;
  updateCost: () => void;
  clearHistory: () => void;
};

// ── Store ────────────────────────────────────────────────────────────────────

export const useParkingSessionStore = create<ParkingSessionState>()(
  persist(
    (set, get) => ({
      activeSession: null,
      currentCost: 0,
      currentRate: null,
      sessionHistory: [],

      startSession: (params) => {
        const now = Date.now();
        const session: ActiveSession = { ...params, startTime: now };
        const rate = getRate(
          params.carparkId,
          params.lotType,
          params.shortTermParking,
          params.nightParking,
          new Date(now),
        );
        set({ activeSession: session, currentCost: 0, currentRate: rate });
      },

      endSession: () => {
        const { activeSession, sessionHistory } = get();
        if (!activeSession) return null;

        const endTime = Date.now();
        const result = calculateSessionCost(
          activeSession.carparkId,
          activeSession.lotType,
          activeSession.shortTermParking,
          activeSession.nightParking,
          new Date(activeSession.startTime),
          new Date(endTime),
        );

        const completed: ParkingSession = {
          id: `${activeSession.carparkId}-${activeSession.startTime}`,
          carparkId: activeSession.carparkId,
          carparkAddress: activeSession.carparkAddress,
          lotType: activeSession.lotType,
          startTime: activeSession.startTime,
          endTime,
          durationMinutes: result.durationMinutes,
          totalCost: result.totalCost,
        };

        // Keep last 100 sessions
        const updated = [completed, ...sessionHistory].slice(0, 100);
        set({
          activeSession: null,
          currentCost: 0,
          currentRate: null,
          sessionHistory: updated,
        });

        return completed;
      },

      updateCost: () => {
        const { activeSession } = get();
        if (!activeSession) return;

        const now = new Date();
        const result = calculateSessionCost(
          activeSession.carparkId,
          activeSession.lotType,
          activeSession.shortTermParking,
          activeSession.nightParking,
          new Date(activeSession.startTime),
          now,
        );

        set({ currentCost: result.totalCost, currentRate: result.currentRate });
      },

      clearHistory: () => set({ sessionHistory: [] }),
    }),
    {
      name: "parking-sessions",
      storage: createJSONStorage(() => AsyncStorage),
      // Only persist session history and active session — not transient cost
      partialize: (state) => ({
        activeSession: state.activeSession,
        sessionHistory: state.sessionHistory,
      }),
    },
  ),
);
