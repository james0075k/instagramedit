import { TopBar } from './components/TopBar'

function AmbientBackground() {
  return (
    <div className="ambient" aria-hidden="true">
      <div className="ambient__blob ambient__blob--a" />
      <div className="ambient__blob ambient__blob--b" />
      <div className="ambient__blob ambient__blob--c" />
    </div>
  )
}

export default function App() {
  return (
    <>
      <AmbientBackground />
      <TopBar onDownload={() => {}} downloadDisabled downloadLabel="Download video" />
      <main />
    </>
  )
}
