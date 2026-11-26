const VARIANT_CLASSES = {
  success: 'border-[#1A6FD4] text-[#0E0E0E]',
  error: 'border-[#B42318] text-[#B42318]',
  info: 'border-[#E5E7EB] text-[#505050]',
}

export default function Alert({
  variant = 'info',
  title,
  children,
  className = '',
  role,
}) {
  const borderAndText = VARIANT_CLASSES[variant] || VARIANT_CLASSES.info
  const resolvedRole = role || (variant === 'error' ? 'alert' : 'status')

  return (
    <div
      role={resolvedRole}
      className={[
        'rounded-[8px] border bg-[#FFFFFF] p-[16px] text-[16px] font-normal leading-[1.6]',
        borderAndText,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {title && (
        <p
          className={[
            'font-medium',
            variant === 'error' ? 'text-[#B42318]' : 'text-[#0E0E0E]',
          ].join(' ')}
        >
          {title}
        </p>
      )}
      {children && (
        <div className={title ? 'mt-[6px]' : ''}>{children}</div>
      )}
    </div>
  )
}

