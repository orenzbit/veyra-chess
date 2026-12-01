import {
  createEmptyEvolutionState, fetchMyEvolutionStateFromServer, fetchPublicOrenBotFromServer,
  flushOfflineEvolutionQueue, loadLocalEvolutionState, mergeEvolutionStates,
  saveLocalEvolutionState, syncEvolutionStateToServer, type UserEvolutionState,
} from './evolution-store.js';
import { loadMicroLoopState, saveMicroLoopState, toggleMicroStep } from './training-modes.js';

export function usePlayerEvolution(userId: string | null, dnaOwnerRef: {current: string | null}) {
  const { useState, useEffect } = (globalThis as any).React;
  const [orenBaselineProfile, setOrenBaselineProfile] = useState(null);
  const [publicOrenBot, setPublicOrenBot] = useState(null);
  const [monthlyOwnerId, setMonthlyOwnerId] = useState(null);
  const [isOwnerAccount, setIsOwnerAccount] = useState(false);
  const [evolutionState, setEvolutionState] = useState(null as UserEvolutionState | null);
  const [microLoop, setMicroLoop] = useState(() => loadMicroLoopState(null));
  const [isBrowserOffline, setIsBrowserOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);

  useEffect(() => {
    fetch('/data/bots/orenzbit.json').then(r => r.ok ? r.json() : null).then(profile => {
      if (profile) setOrenBaselineProfile(profile);
    }).catch(() => {});
    fetchPublicOrenBotFromServer().then(result => {
      if (result.ok && result.bot) setPublicOrenBot(result.bot);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    function online() {
      setIsBrowserOffline(false);
      if (userId) flushOfflineEvolutionQueue(userId).catch(() => {});
    }
    const offline = () => setIsBrowserOffline(true);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, [userId]);

  useEffect(() => {
    setIsOwnerAccount(false);
    setMonthlyOwnerId(null);
    const local = userId ? loadLocalEvolutionState(userId) : null;
    setEvolutionState(local);
    setMicroLoop(Object.keys(local?.microLoop?.byDate || {}).length ? local.microLoop : loadMicroLoopState(userId));
    if (!userId) return;
    let current = true;
    fetchMyEvolutionStateFromServer().then(result => {
      if (!current) return;
      if (!result.ok) {
        flushOfflineEvolutionQueue(userId).catch(() => {});
        return;
      }
      setIsOwnerAccount(Boolean(result.isOwner));
      setMonthlyOwnerId(result.isMonthlyOwner ? userId : null);
      const merged = mergeEvolutionStates(local, result.state, userId);
      saveLocalEvolutionState(merged);
      setEvolutionState(merged);
      if (Object.keys(merged.microLoop?.byDate || {}).length) {
        setMicroLoop(merged.microLoop);
        saveMicroLoopState(merged.microLoop, userId);
      }
      if ((local?.revision || 0) > (result.revision || 0)) syncEvolutionStateToServer(merged);
    }).catch(() => {});
    return () => { current = false; };
  }, [userId]);

  function updateEvolutionState(updater: (prev: UserEvolutionState) => UserEvolutionState) {
    setEvolutionState(prev => {
      if (!userId || dnaOwnerRef.current !== userId) return prev;
      const base = prev?.userId === userId ? prev : createEmptyEvolutionState(userId);
      const changed = updater(base);
      if (changed === base) return prev;
      const next = { ...changed, revision: Math.max(changed.revision, base.revision + 1) };
      syncEvolutionStateToServer(next);
      return next;
    });
  }

  function handleToggleMicroStep(stepId, forceComplete = undefined) {
    setMicroLoop(prev => {
      const next = toggleMicroStep(prev, stepId, undefined, forceComplete);
      saveMicroLoopState(next, userId);
      if (userId) updateEvolutionState(state => ({...state, microLoop: next, updatedAt: new Date().toISOString()}));
      return next;
    });
  }

  return { orenBaselineProfile, publicOrenBot, monthlyOwnerId, isOwnerAccount, evolutionState,
    isBrowserOffline, microLoop, updateEvolutionState, handleToggleMicroStep };
}
