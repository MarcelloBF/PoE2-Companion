/** Barra de sub-abas usada dentro das abas principais. */
export function SubTabs<T extends string>(props: {
  tabs: ReadonlyArray<{ id: T; label: string }>
  value: T
  onChange: (id: T) => void
}): React.JSX.Element {
  return (
    <nav className="flex flex-wrap items-center gap-1 border-b border-poe-border pb-2">
      {props.tabs.map((t) => (
        <button
          key={t.id}
          className={`subtab ${props.value === t.id ? 'subtab-active' : ''}`}
          onClick={() => props.onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </nav>
  )
}
