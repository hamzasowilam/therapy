import { create } from "zustand";

/** The window with emergency numbers. Any page, and any other dialog, can open it. */
export const useCrisis = create<{ open: boolean }>(() => ({ open: false }));
export const openCrisis = (): void => useCrisis.setState({ open: true });
export const closeCrisis = (): void => useCrisis.setState({ open: false });
