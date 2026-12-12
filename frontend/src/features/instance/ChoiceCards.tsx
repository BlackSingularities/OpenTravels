/** One of a few described options, as radio cards. */
export default function ChoiceCards<T extends string>({ label, value, options, onChange }: {
  label: string
  value: T
  options: { id: T; title: string; text: string }[]
  onChange: (value: T) => void
}) {
  return (
    <fieldset className="choice-cards">
      <legend>{label}</legend>
      {options.map(option => (
        <label key={option.id} className={value === option.id ? 'is-on' : undefined}>
          <input type="radio" name={label} checked={value === option.id} onChange={() => onChange(option.id)} />
          <span><strong>{option.title}</strong><small>{option.text}</small></span>
        </label>
      ))}
    </fieldset>
  )
}
