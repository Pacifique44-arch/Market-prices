export default function PageHeader({ title, description, action }) {
  return (
    <div className="flex flex-col gap-[14px] md:flex-row md:items-end md:justify-between">
      <div className="space-y-[6px]">
        <h1 className="text-[28px] font-light leading-[1.2] tracking-[-0.02em] text-[#0E0E0E] md:text-[34px]">
          {title}
        </h1>
        {description && (
          <p className="text-[16px] font-normal leading-[1.6] text-[#505050]">
            {description}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  )
}

