import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Board, ShopBanner, type Place } from "./components/Board";
import { AnalyticsView } from "./components/AnalyticsView";
import { BattleView } from "./components/BattleView";
import { HeroView } from "./components/HeroView";
import { ItemManager } from "./components/ItemManager";
import { MonsterManager } from "./components/MonsterManager";
import { PopupLayer } from "./components/PopupLayer";
import { AskHost } from "./ask";
import { aiSettings } from "./ai/jobs";
import { openShared } from "./ai/shared";
import { AiWatcher } from "./components/AiHero";
import { CharacterCreation } from "./components/CharacterCreation";
import { CompanionsView } from "./components/CompanionsView";
import { StatusView } from "./components/StatusView";
import { GalleryView } from "./components/GalleryView";
import { FxLayer } from "./components/FxLayer";
import { Header, NAV, Ribbon, type View } from "./components/Header";
import { SettingsView } from "./components/SettingsView";
import { TutorialView } from "./components/TutorialView";
import { Game } from "./context";
import { gameToday } from "./game";
import { makeInitialState } from "./seed";
import { loadRaw, normalize, saveRaw, serialize } from "./storage";
import { step, type SyncAction } from "./sync/merge";
import { useSync } from "./sync/run";
import type { AiSettings } from "./types";

export default function App() {
  const [state, send] = useReducer(step, undefined, makeInitialState);
  const dispatch = useCallback((action: SyncAction) => send({ id: crypto.randomUUID(), ts: Date.now(), action }), []);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [view, setView] = useState<View>(() => {
    const h = location.hash.slice(1);
    return (NAV.some(([v]) => v === h) ? h : "dailies") as View;
  });

  const [place, setPlace] = useState<Place | null>(null);
  const go = (v: View) => {
    setView(v);
    setPlace(null); // the Shop tab always opens on the map
  };

  // Load once, then settle any day change since last launch.
  useEffect(() => {
    let cancelled = false;
    loadRaw()
      .then(async (raw) => {
        const saved = raw ? normalize(JSON.parse(raw)) : makeInitialState();
        const shared = await openShared(aiSettings(saved));
        if (cancelled) return;
        // Missing AI settings follow the defaults (see aiSettings), so only the shared ones are added.
        if (shared) saved.settings.ai = { ...saved.settings.ai, ...shared } as AiSettings;
        dispatch({ type: "load", state: saved });
        dispatch({ type: "cron", now: Date.now() });
        setLoaded(true);
      })
      .catch((e) => {
        if (cancelled) return;
        // Never autosave over a save we couldn't read.
        setLoadError(e instanceof Error ? e.message : String(e));
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Day rollover while the app stays open.
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
      dispatch({ type: "cron", now: Date.now() });
    }, 30_000);
    return () => clearInterval(id);
  }, []);

  // Debounced autosave.
  const timer = useRef<number | undefined>(undefined);
  const json = useMemo(() => (loaded && !loadError ? serialize(state) : null), [state, loaded, loadError]);
  const lastSaved = useRef<string | null>(null);
  useEffect(() => {
    if (json === null || json === lastSaved.current) return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      saveRaw(json)
        .then(() => (lastSaved.current = json))
        .catch((e) => console.error("save failed", e));
    }, 250);
  }, [json]);

  useSync(state, dispatch, loaded && !loadError);

  const today = gameToday(state.settings, now);
  const ctx = useMemo(() => ({ state, dispatch, today }), [state, today]);

  if (!loaded) return <div className="loading">Loading your adventure…</div>;

  // a fresh game opens on its own page; a save that failed to load keeps the app so its error stays visible
  if (state.newGame && !loadError)
    return (
      <Game.Provider value={ctx}>
        <CharacterCreation />
        <AiWatcher />
        <AskHost />
      </Game.Provider>
    );

  return (
    <Game.Provider value={ctx}>
      <div className="app">
        <Ribbon view={view} setView={go} />
        <div className="main-col">
          {loadError && (
            <div className="error-banner">
              Couldn't read your save file ({loadError}). Autosave is <b>off</b> so nothing gets overwritten. Fix or
              restore <code>save.bak.json</code>, then restart.
            </div>
          )}
          {view === "rewards" ? <ShopBanner place={place} /> : view !== "hero" && <Header setView={go} />}
          <main className="content">
            {(view === "dailies" || view === "todos" || view === "rewards") && <Board key={view} page={view} place={place} setPlace={setPlace} />}
            {view === "hero" && <HeroView setView={go} />}
            {view === "companions" && <CompanionsView />}
            {view === "items" && <ItemManager />}
            {view === "monsters" && <MonsterManager />}
            {view === "battle" && <BattleView />}
            {view === "status" && <StatusView />}
            {view === "analytics" && <AnalyticsView />}
            {view === "gallery" && <GalleryView />}
            {view === "tutorial" && <TutorialView />}
            {view === "settings" && <SettingsView />}
          </main>
        </div>
        <FxLayer />
        <PopupLayer />
        <AiWatcher />
        <AskHost />
      </div>
    </Game.Provider>
  );
}
