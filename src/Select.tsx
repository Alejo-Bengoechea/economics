import { Children, isValidElement, type ComponentProps, type ReactNode } from 'react'

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true })
export const compareLabels = (first: string, second: string) => collator.compare(first, second)
export const byName = <T extends { name: string }>(first: T, second: T) =>
  compareLabels(first.name, second.name)

function optionText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  return Children.toArray(node)
    .map((child) =>
      isValidElement<{ children?: ReactNode; label?: string }>(child)
        ? (child.props.label ?? optionText(child.props.children))
        : String(child),
    )
    .join('')
}

/** Use for every dropdown. Empty-value prompts stay above the alphabetical options. */
export function Select({ children, ...props }: ComponentProps<'select'>) {
  const options = Children.toArray(children).sort((a, b) => {
    const placeholder = (node: ReactNode) =>
      isValidElement<{ value?: string }>(node) && node.props.value === ''
    return Number(placeholder(b)) - Number(placeholder(a)) || compareLabels(optionText(a), optionText(b))
  })
  return <select {...props}>{options}</select>
}
