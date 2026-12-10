import { useCallback, useEffect, useState } from 'react'
import { isLens, type Lens } from '../render/lens.ts'
import type { SimConfig } from '../sim/config.ts'
import { SCENARIOS, findScenario } from '../sim/scenarios.ts'
import type { RunSummary } from '../sim/summary.ts'
import { Controls } from './Controls.tsx'
import { EndDialog } from './EndDialog.tsx'
import { EnvironmentPanel } from './EnvironmentPanel.tsx'
import { CloseIcon, MenuIcon } from './icons.tsx'
import { Inspector } from './Inspector.tsx'
import { LensLegend } from './Lens.tsx'
import { FloatingButtons, MobileMenu } from './MobileMenu.tsx'
import { ScenarioPicker } from './ScenarioPicker.tsx'
import { SimulationCanvas } from './SimulationCanvas.tsx'
import { SourceLink } from './SourceLink.tsx'
import { StartDialog, type StartOptions } from './StartDialog.tsx'
import { StatsPanel } from './StatsPanel.tsx'
import { ToolPicker, type Tool } from './ToolPicker.tsx'
import { randomSeed } from './seed.ts'
import { SimulationClient } from './simulationClient.ts'
import { useLensShortcut } from './useLensShortcut.ts'
import { useMediaQuery } from './useMediaQuery.ts'
import { useSimControls } from './useSimControls.ts'
import { useStoredChoice } from './useStoredChoice.ts'
import { useStoredFlag } from './useStoredFlag.ts'

const FIRST_SCENARIO = SCENARIOS[0]

/**
 * The phone layout (a full-screen dish, everything else in a menu) for narrow screens, and for short
 * ones: a phone held sideways is ~850 px wide but only ~390 px tall, too short for the desktop layout.
 */
const NARROW = '(max-width: 800px), (max-height: 500px)'
const PORTRAIT = '(orientation: portrait)'

/**
 * Root component. Owns the SimulationClient (shared by everything that talks to the worker), the
 * chosen scenario, the config the sliders edit, and the run controls' state.
 *
 * Two layouts of the same components (D24):
 *   - wide:   dish, controls and charts on the left, scenario and environment on the right;
 *   - narrow: the dish fills the screen; play/pause and a menu button float over it; the menu holds
 *             everything else.
 * Switching between them (rotating a tablet, resizing a window) remounts components, but loses
 * nothing: the state they show lives here, in useSimControls, or in the worker.
 */
export function App() {
  // useState with an initializer: created once, and the same object on every render.
  // Creating it has no side effects; the effect below starts and stops the worker.
  const [client] = useState(() => new SimulationClient())
  const [scenarioId, setScenarioId] = useState(FIRST_SCENARIO.id)
  const [config, setConfig] = useState<SimConfig>(FIRST_SCENARIO.config)
  const scenario = findScenario(scenarioId)
  const controls = useSimControls(client, config)

  const narrow = useMediaQuery(NARROW)
  // A phone held upright: the (landscape) world is drawn turned, to fill the screen's height (D25).
  // Decided by the screen, not by the space the dish happens to have: opening the menu must not turn
  // the world under your eyes.
  const portrait = useMediaQuery(PORTRAIT)
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuSection, setMenuSection] = useState('charts')
  // useCallback: the same function every render, so the menu's Escape listener isn't re-attached each time.
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  // Desktop: the side panel and the charts fold away to give the dish more room (remembered).
  const [panelFolded, setPanelFolded] = useStoredFlag('tinylife.panelFolded', false)
  const [chartsFolded, setChartsFolded] = useStoredFlag('tinylife.chartsFolded', true)
  // What a click on the dish does: select an organism, or drop food.
  const [tool, setTool] = useState<Tool>('select')
  // What an organism's colour shows: its family, or one trait (D33). Remembered.
  const [lens, setLens] = useStoredChoice<Lens>('tinylife.lens', 'family', isLens)
  useLensShortcut(lens, setLens)

  // The page opens on the start window (D38): an empty dish behind it, and no world yet. The worker
  // starts on Start, so nothing runs behind the window and the run begins at tick 0 in front of you.
  const [started, setStarted] = useState(false)
  useEffect(() => {
    client.preview(FIRST_SCENARIO.config)
    return () => client.stop()
  }, [client])
  // A random seed, like Reset and the scenarios: every visit grows a different world. The start
  // window shows it (Settings) and the seed stays shown above the dish, so a run can be reproduced (D3).
  // A new one each time the start window comes back.
  const [firstSeed, setFirstSeed] = useState(randomSeed)

  // Once nothing is left alive, the worker stops the world and reports a summary (D46). Polled like the
  // inspector: React only needs to notice once, not per frame. Kept with the seed of the world it ends.
  const [ended, setEnded] = useState<{ summary: RunSummary; seed: number } | null>(null)
  useEffect(() => {
    if (!started) return
    const timer = setInterval(() => {
      const summary = client.run.ended
      if (summary) setEnded((previous) => previous ?? { summary, seed: client.latest?.seed ?? 0 })
    }, 250)
    return () => clearInterval(timer)
  }, [client, started])
  /**
   * From the end window back to the start window: the dead world goes, an empty dish shows behind, and
   * the settings go back to the scenario's own (a fresh start; the scenario itself is kept).
   */
  const backToStart = () => {
    setEnded(null)
    setStarted(false)
    setFirstSeed(randomSeed())
    setConfig(scenario.config)
    client.stop()
    client.preview(scenario.config)
  }
  const endDialog = started && ended && (
    <EndDialog summary={ended.summary} scenarioName={scenario.name} seed={ended.seed} onBack={backToStart} />
  )
  // Behind either window the page can be seen but not used.
  const blocked = !started || ended !== null
  const start = ({ seed, population }: StartOptions) => {
    setStarted(true)
    // Every simulation starts the same way: the side panel open, the charts folded (D43). The visitor
    // can change both from there; these folds are remembered like any other.
    setPanelFolded(false)
    setChartsFolded(true)
    // The population chosen in the start window is the config's: the New world slider shows it,
    // and Reset keeps it. Unchanged, the config stays the scenario's own object, so the panel doesn't
    // offer "Scenario defaults" for a change nobody made (it compares by identity).
    const first = population === config.initialPopulation ? config : { ...config, initialPopulation: population }
    setConfig(first)
    client.start(first, seed)
    // The controls' state may have moved behind the window (the Space key works anywhere): resend it,
    // so the new world runs at the speed the controls show.
    controls.changeSpeed(controls.speedIndex)
  }
  // Until then the page can be seen but not used (inert: no clicks, no focus, hidden from screen readers).
  // Choosing a scenario in the start window: its settings, shown in the panel behind, but no world
  // yet (unlike chooseScenario below, which starts one). Create life then starts from this config.
  const previewScenario = (id: string) => {
    setScenarioId(id)
    setConfig(findScenario(id).config)
  }
  const startDialog = !started && (
    <StartDialog
      initial={{ seed: firstSeed, population: config.initialPopulation }}
      scenario={scenario}
      onScenarioChange={previewScenario}
      onStart={start}
    />
  )

  // Same pattern as the controls (D15): the handler updates the state AND tells the worker.
  const changeConfig = (next: SimConfig) => {
    setConfig(next)
    client.send({ type: 'setConfig', config: next })
  }

  /** A scenario is a fresh start: its settings, its timeline from tick 0, a new world. */
  const chooseScenario = (id: string) => {
    const next = findScenario(id)
    setScenarioId(id)
    setConfig(next.config)
    client.send({ type: 'init', config: next.config, seed: randomSeed() })
  }

  // Behind the start window both the side panel and the charts are shown folded: nothing there can be
  // used yet (the scenario is chosen in the window's Settings). Create life then opens the panel and
  // leaves the charts folded (start, above).
  const showPanelFolded = panelFolded || !started
  const showChartsFolded = chartsFolded || !started

  const scenarioPicker = <ScenarioPicker scenario={scenario} onChoose={chooseScenario} />
  const environment = <EnvironmentPanel config={config} baseline={scenario.config} onChange={changeConfig} />

  if (narrow) {
    return (
      <>
        <main className="app app-narrow" inert={blocked}>
          <SimulationCanvas client={client} rotate={portrait} tool={tool} lens={lens} />
          {!menuOpen && <ToolPicker tool={tool} onChange={setTool} />}
          {!menuOpen && <LensLegend client={client} lens={lens} />}
          {/* Hidden while the menu is open (they'd overlap); the selection itself lives in the client. */}
          {!menuOpen && <Inspector client={client} lens={lens} />}
          {started && <FloatingButtons controls={controls} menuOpen={menuOpen} onToggleMenu={() => setMenuOpen(!menuOpen)} />}
          {menuOpen && (
            <MobileMenu
              top={<Controls controls={controls} />}
              active={menuSection}
              onSelect={setMenuSection}
              onClose={closeMenu}
              sections={[
                { id: 'charts', label: 'Charts', content: <StatsPanel client={client} lens={lens} onLensChange={setLens} /> },
                { id: 'scenario', label: 'Scenario', content: (
                    <div className="panel">
                      {scenarioPicker}
                      <SourceLink />
                    </div>
                  ),
                },
                { id: 'environment', label: 'Environment', content: <div className="panel">{environment}</div> },
              ]}
            />
          )}
        </main>
        {startDialog}
      {endDialog}
      </>
    )
  }

  return (
    <>
      <main className={showPanelFolded ? 'app panel-folded' : 'app'} inert={blocked}>
        <SimulationCanvas client={client} tool={tool} lens={lens} />
        <ToolPicker tool={tool} onChange={setTool} />
        <LensLegend client={client} lens={lens} />
        <Inspector client={client} lens={lens} />
        {/* Hidden behind the start window, but still holding its place: the dish keeps its size on Create life. */}
        <div className="stage-controls" style={started ? undefined : { visibility: 'hidden' }}>
          <Controls controls={controls} />
        </div>
        <StatsPanel client={client} folded={showChartsFolded} onToggleFold={() => setChartsFolded(!chartsFolded)} lens={lens} onLensChange={setLens} />
        {showPanelFolded ? (
          // Folded: a thin strip; the whole strip is the button that unfolds it.
          <aside className="panel folded" aria-label="Scenario and environment">
            <button type="button" className="panel-unfold" onClick={() => setPanelFolded(false)} aria-expanded={false} aria-label="Open the menu: scenario and environment">
              <MenuIcon />
              <span aria-hidden="true">Tiny Life</span>
            </button>
            <SourceLink compact />
          </aside>
        ) : (
          <aside className="panel" aria-label="Scenario and environment">
            <div className="brand-row">
              <h1 className="brand">Tiny Life</h1>
              <button type="button" className="menu-button" onClick={() => setPanelFolded(true)} aria-expanded={true} aria-label="Close the menu: a bigger dish">
                <CloseIcon />
              </button>
            </div>
            {scenarioPicker}
            {environment}
            <SourceLink />
          </aside>
        )}
      </main>
      {startDialog}
      {endDialog}
    </>
  )
}
