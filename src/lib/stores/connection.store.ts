import { create } from 'zustand';

/** True when live updates have been down long enough that people should know. */
export const useConnectionStore = create<{ lost: boolean }>(() => ({ lost: false }));
