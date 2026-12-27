import React, { createContext, useContext } from 'react';
import type { LiveStream } from '../types';

export interface LivePresenceContextValue {
  liveByHostId: Map<string, LiveStream>;
  promptOpenLiveForAvatar: (
    stream: LiveStream,
    onViewProfile?: () => void
  ) => void;
}

const DEFAULT_VALUE: LivePresenceContextValue = {
  liveByHostId: new Map(),
  promptOpenLiveForAvatar: () => {},
};

const LivePresenceContext =
  createContext<LivePresenceContextValue>(DEFAULT_VALUE);

export function LivePresenceProvider({
  value,
  children,
}: {
  value: LivePresenceContextValue;
  children: React.ReactNode;
}) {
  return (
    <LivePresenceContext.Provider value={value}>
      {children}
    </LivePresenceContext.Provider>
  );
}

export function useLivePresence(): LivePresenceContextValue {
  return useContext(LivePresenceContext);
}
