import {
  createEmptyEvolutionState, fetchMyEvolutionStateFromServer, fetchPublicOrenBotFromServer,
  flushOfflineEvolutionQueue, loadLocalEvolutionState, mergeEvolutionStates,
  saveLocalEvolutionState, syncEvolutionStateToServer, type UserEvolutionState,
} from './evolution-store.js';
import { loadMicroLoopState, saveMicroLoopState, toggleMicroStep } from './training-modes.js';

export function usePlayerEvolution(userId: string | null, dnaOwnerRef: {current: string | null}) {
  const { useState, useEffect, useRef } = (globalThis as any).React;
  const [orenBaselineProfile, setOrenBaselineProfile] = useState(null);
  const [publicOrenBot, setPublicOrenBot] = useState(null);
  const [monthlyOwnerId, setMonthlyOwnerId] = useState(null);
  const [isOwnerAccount, setIsOwnerAccount] = useState(false);
  const [evolutionState, setEvolutionState] = useState(null as UserEvolutionState | null);
  const evolutionStateRef = useRef(null as UserEvolutionState | null);
  const [microLoop, setMicroLoop] = useState(() => loadMicroLoopState(null));
  const microLoopRef = useRef(microLoop);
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
    evolutionStateRef.current = local;
    setEvolutionState(local);
    const initialMicroLoop = Object.keys(local?.microLoop?.byDate || {}).length ? local.microLoop : loadMicroLoopState(userId);
    microLoopRef.current = initialMicroLoop;
    setMicroLoop(initialMicroLoop);
    if (!userId) return;
    let current = true;
    fetchMyEvolutionStateFromServer(userId).then(result => {
      if (!current) return;
      if (!result.ok) {
        flushOfflineEvolutionQueue(userId).catch(() => {});
        return;
      }
      setIsOwnerAccount(Boolean(result.isOwner));
      setMonthlyOwnerId(result.isMonthlyOwner ? userId : null);
      // A local update can happen while the initial server read is in flight.
      // Merge with the latest ref, not the stale snapshot captured at effect start.
      const latestLocal = evolutionStateRef.current?.userId === userId ? evolutionStateRef.current : local;
      const merged = mergeEvolutionStates(latestLocal, result.state, userId);
      saveLocalEvolutionState(merged);
      evolutionStateRef.current = merged;
      setEvolutionState(merged);
      if (Object.keys(merged.microLoop?.byDate || {}).length) {
        microLoopRef.current = merged.microLoop;
        setMicroLoop(merged.microLoop);
        saveMicroLoopState(merged.microLoop, userId);
      }
      if ((latestLocal?.revision || 0) > (result.revision || 0)) syncEvolutionStateToServer(merged);
    }).catch(() => {});
    return () => { current = false; };
  }, [userId]);

  function updateEvolutionState(updater: (prev: UserEvolutionState) => UserEvolutionState) {
    if (!userId || dnaOwnerRef.current !== userId) return;
    const current = evolutionStateRef.current;
    const base = current?.userId === userId ? current : createEmptyEvolutionState(userId);
    // Run the updater before scheduling React state. Errors can then be handled
    // by the caller instead of escaping a deferred React state updater into the error boundary.
    const changed = updater(base);
    if (changed === base) return;
    const next = { ...changed, revision: Math.max(changed.revision, base.revision + 1) };
    evolutionStateRef.current = next;
    setEvolutionState(next);
    void syncEvolutionStateToServer(next);
  }

  function getCurrentEvolution() { return evolutionStateRef.current; }

  // Accept only a server-confirmed DNA evolution result; retain local course activity.
  function acceptEvolutionState(next: UserEvolutionState) {
    if (!userId || dnaOwnerRef.current !== userId || next?.userId !== userId) return;
    const current = evolutionStateRef.current;
    const merged = mergeEvolutionStates(current, next, userId);
    const localIsNewer = current?.userId === userId &&
      (current.revision > next.revision || (current.revision === next.revision && Date.parse(current.updatedAt) > Date.parse(next.updatedAt)));
    const accepted = { ...next, revision: Math.max(current?.userId === userId ? current.revision : 0, next.revision),
      courseProgress: merged.courseProgress, microLoop: merged.microLoop,
      lessonFollowUps: merged.lessonFollowUps, courseGames: merged.courseGames,
      inProgressLesson: localIsNewer ? current.inProgressLesson : next.inProgressLesson };
    evolutionStateRef.current = accepted;
    saveLocalEvolutionState(accepted);
    setEvolutionState(accepted);
  }

  function acceptPublicOrenBot(next) {
    setPublicOrenBot(next || null);
  }

  function handleToggleMicroStep(stepId, forceComplete = undefined) {
    const next = toggleMicroStep(microLoopRef.current, stepId, undefined, forceComplete);
    microLoopRef.current = next;
    setMicroLoop(next);
    saveMicroLoopState(next, userId);
    if (userId) updateEvolutionState(state => ({...state, microLoop: next, updatedAt: new Date().toISOString()}));
  }

  return { orenBaselineProfile, publicOrenBot, monthlyOwnerId, isOwnerAccount, evolutionState,
    isBrowserOffline, microLoop, updateEvolutionState, getCurrentEvolution, acceptEvolutionState, acceptPublicOrenBot, handleToggleMicroStep };
}
