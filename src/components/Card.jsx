export default function Card({
  children,
  className = '',
  noPadding = false,
  as: Component = 'div',
  ...rest
}) {
  const paddingClass = noPadding ? '' : 'p-[16px] md:p-[24px]'
  return (
    <Component
      className={['card-surface', paddingClass, className]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {children}
    </Component>
  )
}

